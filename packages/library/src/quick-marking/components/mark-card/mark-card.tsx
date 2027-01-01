import { Category, MarkSubjectKind, descriptionFor } from '@filecab/contracts';
import { Button, Icon, IconName } from '@filecab/ui';
import { useTranslation } from 'react-i18next';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { PosterImage } from '../../../components/poster-image/poster-image';
import { markCardName } from '../../domain/session-views';
import { markCardBadge, markCardTitles } from './mark-card-text';
import { MarkCardBadge } from '../mark-card-badge/mark-card-badge';
import type { MarkCardProps } from './model-mark-card';
import '../../../components/library-card/library-card.scss';
import './mark-card.scss';

/** A tap on these elements is not a tap on the card. */
const MARK_CARD_CONTROL_SELECTOR = 'button, a, [role="menu"]';

/** The kind label of a title after its year, by category. */
const MARK_CARD_KIND_KEY = {
  [Category.Films]: 'quickMarkingCardsKindFilm',
  [Category.Tv]: 'quickMarkingCardsKindTv',
  [Category.Anime]: 'quickMarkingCardsKindAnime',
} as const;

/**
 * Shows one item of the Cards feed as the Cards variant of the library card: the poster at the full
 * card height with the decision badge, then the title, the alternate title, the year and a short
 * description. A decision changes only the badge, never the size or the position of the card.
 */
export function MarkCard({ card, onOpen, onRetry, children }: MarkCardProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const { title, alternate } = markCardTitles(card.snapshot, locale, t('Untitled'));
  const name = markCardName(title, card.year);
  const group = card.subjectKind === MarkSubjectKind.Franchise;
  const badge = markCardBadge(card);
  const description = card.snapshot
    ? descriptionFor(card.snapshot, locale, '', t('noDescription'))
    : null;
  const kind = group ? t('quickMarkingCardsKindFranchise') : t(MARK_CARD_KIND_KEY[card.category]);
  const metadata = [card.year, kind].filter((part) => part !== null).join(' · ');
  const series = card.seriesCount;

  return (
    <div
      className="library-card mark-card"
      data-resolved={card.outcome.resolved ? '' : undefined}
      onClick={(event) => {
        if (event.target instanceof Element && !event.target.closest(MARK_CARD_CONTROL_SELECTOR)) {
          onOpen();
        }
      }}
    >
      <div className="library-card__artwork">
        <PosterImage
          snapshot={card.snapshot}
          className="library-card__poster"
          fallback={
            <div className="library-card__placeholder">
              <Icon name={IconName.Library} />
              <span className="library-card__placeholder-label">{t('noPoster')}</span>
            </div>
          }
        />
        {badge && <MarkCardBadge badge={badge} />}
        {series && (
          <span className="mark-card__series">
            {series.selected > 0
              ? t('quickMarkingCardsSelectedSeries', {
                  selected: series.selected,
                  count: series.total,
                })
              : t('quickMarkingCardsSeries', { count: series.total })}
          </span>
        )}
      </div>
      <div className="mark-card__body">
        <button
          type="button"
          className="mark-card__title"
          data-row-focus=""
          aria-label={t(group ? 'quickMarkingCardsChooseTitlesOf' : 'quickMarkingCardsDetailsOf', {
            name,
          })}
          onClick={onOpen}
        >
          {title}
        </button>
        <div className="mark-card__menu">{children}</div>
        {alternate && <span className="mark-card__alternate">{alternate}</span>}
        {metadata && <span className="mark-card__metadata">{metadata}</span>}
        {description && description.origin !== 'fallback' && (
          <p className="mark-card__description">{description.text}</p>
        )}
        {card.outcome.failed && (
          <p className="mark-card__failure" role="alert">
            <Icon name={IconName.Alert} />
            {t('quickMarkingCardsNotSaved')}
            <Button className="mark-card__retry" onClick={onRetry}>
              {t('quickMarkingCardsRetry')}
            </Button>
          </p>
        )}
      </div>
    </div>
  );
}
