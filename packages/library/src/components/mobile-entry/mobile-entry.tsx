import { LibraryCard } from '../library-card/library-card';
import type { LibraryCardProps } from '../library-card/model-library-card';
import { SwipeActions } from '../swipe-actions/swipe-actions';

/**
 * Shows a saved entry or a catalog result in the mobile layout with the shared library card. A
 * swipe to the left shows Edit and Delete.
 */
export function MobileEntry(card: LibraryCardProps) {
  const swipe = !card.readOnly && Boolean(card.remove);

  return (
    <SwipeActions
      edit={card.edit}
      remove={card.remove}
      enabled={swipe}
      className="mobile-entry swipe-actions--card"
    >
      {/* The swipe deletes on mobile, so the card has no trash button. */}
      <LibraryCard {...card} element="div" remove={undefined} progressHint />
    </SwipeActions>
  );
}
