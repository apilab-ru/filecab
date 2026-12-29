import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import type { LibraryMenuProps } from './model-library-menu';
import './library-menu.scss';

const LIST_LABELS = {
  skipped: 'quickMarkingListsSkipped',
  unsure: 'quickMarkingListsUnsure',
} as const;

/** Shows the menu at the end of the category row. Escape, an outside click or a choice closes it. */
export function LibraryMenu({ unrated, onRateWatched, onOpenList }: LibraryMenuProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const pointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('keydown', key);

    return () => {
      document.removeEventListener('pointerdown', pointer);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  return (
    <div className="library-menu" ref={root}>
      <Button
        className="library-menu__toggle"
        aria-label={t('quickMarkingPageMenu')}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name={IconName.More} />
      </Button>
      {open && (
        <div className="library-menu__list">
          {onOpenList &&
            (['skipped', 'unsure'] as const).map((list) => (
              <Button
                key={list}
                className="library-menu__item"
                onClick={() => {
                  setOpen(false);
                  onOpenList(list);
                }}
              >
                {t(LIST_LABELS[list])}
              </Button>
            ))}
          <Button
            className="library-menu__item"
            onClick={() => {
              setOpen(false);
              onRateWatched();
            }}
          >
            <Icon name={IconName.Star} />
            <span className="library-menu__label">{t('quickMarkingPageMenuRateWatched')}</span>
            <span className="library-menu__count">
              {t('quickMarkingPageMenuUnrated', { count: unrated })}
            </span>
          </Button>
        </div>
      )}
    </div>
  );
}
