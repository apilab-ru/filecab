import { useTranslation } from 'react-i18next';
import { Icon, IconName } from '@filecab/ui';
import { FranchisePoster } from '../franchise-poster/franchise-poster';
import { FranchiseSelectionMark } from '../franchise-selection-mark/franchise-selection-mark';
import type { FranchiseGroupHeaderProps } from './model-franchise-group-header';
import './franchise-group-header.scss';

/** Shows the group poster, name, selected series and title counts, and Close. */
export function FranchiseGroupHeader({
  title,
  snapshot,
  seriesCount,
  titleCount,
  onClose,
}: FranchiseGroupHeaderProps) {
  const { t } = useTranslation();
  const { selected, total } = seriesCount;

  return (
    <div className="franchise-group-header">
      <FranchisePoster snapshot={snapshot} />
      <div className="franchise-group-header__body">
        {/* The dialog title names the panel for screen readers. */}
        <p className="franchise-group-header__title" aria-hidden="true">
          {title}
        </p>
        <p className="franchise-group-header__counts">
          {total > 0 && <FranchiseSelectionMark selected={selected} total={total} />}
          {total > 0 && (
            <span>{t('quickMarkingGroupSeriesCount', { selected, count: total })}</span>
          )}
          {total > 0 && <span aria-hidden="true">·</span>}
          <span>{t('quickMarkingGroupTitleCount', { count: titleCount })}</span>
        </p>
      </div>
      <button
        type="button"
        className="franchise-group-header__close"
        aria-label={t('close')}
        onClick={onClose}
      >
        <Icon name={IconName.Close} />
      </button>
    </div>
  );
}
