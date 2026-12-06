import { useTranslation } from 'react-i18next';
import { Icon, IconName } from '@filecab/ui';
import { useSwipeActions } from '../../hooks/use-swipe-actions';
import type { SwipeActionsProps } from './model-swipe-actions';
import './swipe-actions.scss';

/**
 * Shows a mobile list item that moves to the left with a swipe and shows Edit and Delete behind
 * it. A tap outside the item or on its content closes the actions.
 */
export function SwipeActions({
  edit,
  remove,
  enabled,
  className = '',
  children,
}: SwipeActionsProps) {
  const { t } = useTranslation();
  const swipe = useSwipeActions(enabled && Boolean(remove));

  return (
    <li
      ref={swipe.root}
      className={`swipe-actions ${className}`}
      data-swiped={swipe.open ? '' : undefined}
    >
      {/* The actions render only while the content moves, so no color shows at its corners. */}
      {enabled && remove && swipe.offset !== 0 && (
        <div className="swipe-actions__actions" aria-hidden={!swipe.open}>
          {edit && (
            <button
              type="button"
              className="swipe-actions__action swipe-actions__action--edit"
              tabIndex={swipe.open ? 0 : -1}
              onClick={() => {
                swipe.close();
                edit();
              }}
            >
              <Icon name={IconName.Edit} />
              {t('Edit')}
            </button>
          )}
          <button
            type="button"
            className="swipe-actions__action swipe-actions__action--delete"
            tabIndex={swipe.open ? 0 : -1}
            onClick={() => {
              swipe.close();
              remove();
            }}
          >
            <Icon name={IconName.Trash} />
            {t('Delete')}
          </button>
        </div>
      )}
      <div
        className="swipe-actions__content"
        style={{ transform: swipe.offset ? `translateX(${swipe.offset}px)` : undefined }}
        data-dragging={swipe.dragging ? '' : undefined}
        {...swipe.handlers}
      >
        {children}
      </div>
    </li>
  );
}
