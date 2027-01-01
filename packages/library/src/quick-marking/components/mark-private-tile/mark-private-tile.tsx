import { titleFor } from '@filecab/contracts';
import { Button, Icon, IconName } from '@filecab/ui';
import { useTranslation } from 'react-i18next';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { PosterImage } from '../../../components/poster-image/poster-image';
import { markCardName } from '../../domain/session-views';
import type { MarkPrivateTileProps } from './model-mark-private-tile';
import './mark-private-tile.scss';

/** Shows the poster, title and year of a private decision with Details and Restore. */
export function MarkPrivateTile({ item, onDetails, onRestore }: MarkPrivateTileProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const title = titleFor(item.snapshot, locale, t('Untitled')).text;
  const name = markCardName(title, item.year);

  return (
    <li className="mark-private-tile">
      <div className="mark-private-tile__artwork">
        <PosterImage
          snapshot={item.snapshot}
          className="mark-private-tile__poster"
          fallback={
            <span className="mark-private-tile__placeholder">
              <Icon name={IconName.Library} />
            </span>
          }
        />
        <button
          type="button"
          className="mark-private-tile__details"
          aria-label={t('quickMarkingListsDetailsOf', { name })}
          onClick={() => onDetails(item.key)}
        >
          i
        </button>
      </div>
      <span className="mark-private-tile__title">{title}</span>
      <span className="mark-private-tile__year">{item.year}</span>
      <Button
        className="mark-private-tile__restore"
        aria-label={t('quickMarkingListsRestoreOf', { name })}
        onClick={() => onRestore(item.key)}
      >
        {t('quickMarkingListsRestore')}
      </Button>
    </li>
  );
}
