import { Category, MarkDecisionKind } from '@filecab/contracts';
import { Button, Icon, IconName } from '@filecab/ui';
import { useTranslation } from 'react-i18next';
import { MarkPrivateTile } from '../mark-private-tile/mark-private-tile';
import type { MarkPrivateListProps } from './model-mark-private-list';
import './mark-private-list.scss';

/** Maps a private list to its heading and its empty text. */
const LIST_KEYS = {
  [MarkDecisionKind.Skipped]: {
    title: 'quickMarkingListsSkipped',
    empty: 'quickMarkingListsSkippedEmpty',
  },
  [MarkDecisionKind.Unsure]: {
    title: 'quickMarkingListsUnsure',
    empty: 'quickMarkingListsUnsureEmpty',
  },
} as const;

/** Maps a category to the plural key of its total. */
const TOTAL_KEYS = {
  [Category.Anime]: 'quickMarkingListsAnimeTotal',
  [Category.Films]: 'quickMarkingListsFilmTotal',
  [Category.Tv]: 'quickMarkingListsTvTotal',
} as const;

/** Shows the private decisions of one category with Restore. */
export function MarkPrivateList({
  kind,
  category,
  items,
  categoryControl,
  onBack,
  onDetails,
  onRestore,
}: MarkPrivateListProps) {
  const { t } = useTranslation();
  const keys = LIST_KEYS[kind];

  return (
    <section className="mark-private-list">
      <header className="mark-private-list__header">
        <Button
          className="mark-private-list__back"
          aria-label={t('quickMarkingListsBack')}
          onClick={onBack}
        >
          <Icon name={IconName.Back} />
        </Button>
        <h1 className="mark-private-list__heading">{t(keys.title)}</h1>
      </header>
      {categoryControl}
      <p className="mark-private-list__meta" role="status">
        {[
          t(TOTAL_KEYS[category], { count: items.length }),
          t('quickMarkingListsNewestFirst'),
          t('quickMarkingListsOnlyYou'),
        ].join(' · ')}
      </p>
      {items.length === 0 ? (
        <p className="mark-private-list__empty">{t(keys.empty)}</p>
      ) : (
        <ul className="mark-private-list__items">
          {items.map((item) => (
            <MarkPrivateTile
              key={item.key}
              item={item}
              onDetails={onDetails}
              onRestore={onRestore}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
