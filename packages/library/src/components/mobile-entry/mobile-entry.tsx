import { LibraryLayout } from '../../models/library-layout';
import { LibraryCard } from '../library-card/library-card';
import { MobileRow } from '../mobile-row/mobile-row';
import { SwipeActions } from '../swipe-actions/swipe-actions';
import type { MobileEntryProps } from './model-mobile-entry';

/**
 * Shows a saved entry or a catalog result in the mobile layout: the shared library card, or a
 * compact row in list mode. A swipe to the left shows Edit and Delete.
 */
export function MobileEntry({ layout, ...card }: MobileEntryProps) {
  const list = layout === LibraryLayout.List;
  const swipe = !card.readOnly && Boolean(card.remove);

  return (
    <SwipeActions
      edit={card.edit}
      remove={card.remove}
      enabled={swipe}
      className={`mobile-entry mobile-entry--${layout}${list ? '' : ' swipe-actions--card'}`}
    >
      {list ? (
        <MobileRow {...card} />
      ) : (
        // The swipe deletes on mobile, so the card has no trash button.
        <LibraryCard {...card} element="div" remove={undefined} progressHint />
      )}
    </SwipeActions>
  );
}
