import { useTranslation } from 'react-i18next';
import { MarkAccessNotice } from '../components/mark-access-notice/mark-access-notice';
import { MarkReady } from '../components/mark-ready/mark-ready';
import { MarkAccess } from '../models/mark-page-model';
import type { MarkPageProps } from './model-mark-page';
import './mark-page.scss';

/** Shows quick marking of one category, or the reason why the device cannot mark. */
export function MarkPage({ category, access, data, onRetry, onSwitch }: MarkPageProps) {
  const { t } = useTranslation();

  return (
    <section className="mark-page" aria-label={t('quickMarkingPageSidebar')}>
      {access === MarkAccess.Ready && data ? (
        <MarkReady category={category} data={data} />
      ) : (
        <MarkAccessNotice access={access} onRetry={onRetry} onSwitch={onSwitch} />
      )}
    </section>
  );
}
