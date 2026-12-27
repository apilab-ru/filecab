import './posters-section.scss';

import { useTranslation } from '@filecab/library';
import { usePosterStatus } from '../../use-admin';
import { AdminError } from '../admin-error/admin-error';
import { KinopoiskChart } from '../kinopoisk-chart/kinopoisk-chart';
import { PosterDetails } from '../poster-details/poster-details';
import { PosterStoreChart } from '../poster-store-chart/poster-store-chart';

/** Shows the state of the poster worker and the poster store. */
export function PostersSection() {
  const { t } = useTranslation();
  const posters = usePosterStatus();

  return (
    <div className="posters-section">
      {posters.isPending && <p className="posters-section__message">{t('adminLoading')}</p>}
      {posters.isError && (
        <AdminError error={posters.error} onRetry={() => void posters.refetch()} />
      )}
      {posters.data && <PosterDetails status={posters.data} />}
      <PosterStoreChart />
      <KinopoiskChart />
    </div>
  );
}
