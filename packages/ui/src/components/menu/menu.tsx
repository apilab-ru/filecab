import './menu.scss';

import { useEffect, useRef, useState } from 'react';
import { Menu as BaseMenu } from '@base-ui/react/menu';
import { IconName } from '../../models/icon-name';
import { Icon } from '../icon/icon';
import type { MenuItem, MenuProps } from './model-menu';

const MENU_ITEM_SELECTOR = '[role^="menuitem"]';

/**
 * Shows a button and its menu, using Base UI. Escape, a press outside and a selection close the
 * menu. The first item gets the focus, and the arrow keys move between the items.
 */
export function Menu({
  'aria-label': ariaLabel,
  label,
  items,
  children,
  triggerClassName,
  popupClassName,
  align = 'end',
  openOnHover = false,
  disabled,
  side = 'bottom',
  closeOnScroll = false,
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const openedByHover = useRef(false);
  const popup = useRef<HTMLDivElement>(null);
  const choices = items.some((item) => item.checked !== undefined);

  useEffect(() => {
    if (!open || !closeOnScroll) return;

    const scroll = () => setOpen(false);

    window.addEventListener('scroll', scroll, { passive: true });

    return () => window.removeEventListener('scroll', scroll);
  }, [open, closeOnScroll]);

  /** Returns the focus to the button before the action, which may move it elsewhere. */
  function select(item: MenuItem) {
    trigger.current?.focus();
    item.onSelect();
  }

  return (
    <BaseMenu.Root
      open={open}
      // The menu does not lock the page scroll.
      modal={false}
      onOpenChange={(next, details) => {
        if (next) openedByHover.current = details.reason === 'trigger-hover';

        setOpen(next);
      }}
      onOpenChangeComplete={(opened) => {
        // A pointer open would otherwise leave the focus on the menu itself.
        if (
          opened &&
          !openedByHover.current &&
          !popup.current?.querySelector(`${MENU_ITEM_SELECTOR}:focus`)
        ) {
          popup.current?.querySelector<HTMLElement>(MENU_ITEM_SELECTOR)?.focus();
        }
      }}
    >
      <BaseMenu.Trigger
        ref={trigger}
        className={triggerClassName}
        aria-label={ariaLabel}
        disabled={disabled}
        openOnHover={openOnHover}
      >
        {children}
      </BaseMenu.Trigger>
      <BaseMenu.Portal>
        <BaseMenu.Positioner
          className="fc-menu__positioner"
          positionMethod="fixed"
          side={side}
          align={align}
          sideOffset={4}
          collisionPadding={8}
        >
          <BaseMenu.Popup
            ref={popup}
            className={popupClassName ? `fc-menu__popup ${popupClassName}` : 'fc-menu__popup'}
            aria-label={label}
            aria-labelledby={undefined}
          >
            <BaseMenu.RadioGroup
              className="fc-menu__list"
              role="presentation"
              value={items.find((item) => item.checked)?.id ?? null}
            >
              {items.map((item) => {
                const content = (
                  <>
                    {choices && (
                      <span className="fc-menu__check">
                        {item.checked && <Icon name={IconName.Check} />}
                      </span>
                    )}
                    {item.label}
                  </>
                );
                const shared = {
                  className: item.className ? `fc-menu__item ${item.className}` : 'fc-menu__item',
                  disabled: item.disabled,
                  nativeButton: true,
                  render: <button type="button" />,
                  onClick: () => select(item),
                };

                if (typeof item.checked === 'boolean') {
                  return (
                    <BaseMenu.RadioItem key={item.id} {...shared} value={item.id} closeOnClick>
                      {content}
                    </BaseMenu.RadioItem>
                  );
                }

                return (
                  <BaseMenu.Item key={item.id} {...shared}>
                    {content}
                  </BaseMenu.Item>
                );
              })}
            </BaseMenu.RadioGroup>
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}
