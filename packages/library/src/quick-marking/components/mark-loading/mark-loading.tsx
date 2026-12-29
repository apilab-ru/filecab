import { useTranslation } from 'react-i18next';
import { MarkLoadingView, type MarkLoadingProps } from './model-mark-loading';
import './mark-loading.scss';

/** The number of placeholders of each view. */
const PLACEHOLDER_COUNTS: Record<MarkLoadingView, number> = {
  [MarkLoadingView.Grid]: 4,
  [MarkLoadingView.Cards]: 1,
};

/** Shows skeleton tiles or a skeleton card while the session loads. */
export function MarkLoading({ view }: MarkLoadingProps) {
  const { t } = useTranslation();
  const placeholders = Array.from({ length: PLACEHOLDER_COUNTS[view] }, (_, index) => index);

  return (
    <div
      className="mark-loading"
      data-view={view}
      role="status"
      aria-busy="true"
      aria-label={t('quickMarkingStateLoading')}
    >
      {placeholders.map((index) => (
        <div key={index} className="mark-loading__item" aria-hidden="true" />
      ))}
    </div>
  );
}
