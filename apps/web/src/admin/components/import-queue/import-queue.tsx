import './import-queue.scss';

import { useTranslation } from '@filecab/library';
import { useImportQueue } from '../../use-admin';
import { AdminError } from '../admin-error/admin-error';
import { QUEUE_COLUMNS, type ImportQueueProps } from './model-import-queue';

/** Shows the TMDB import queue counts of each category. */
export function ImportQueue({ active }: ImportQueueProps) {
  const { t } = useTranslation();
  const queue = useImportQueue(active);

  return (
    <section className="import-queue">
      {queue.isPending && <p className="import-queue__message">{t('adminLoading')}</p>}
      {queue.isError && <AdminError error={queue.error} onRetry={() => void queue.refetch()} />}
      {queue.data && (
        <table className="import-queue__table">
          <caption className="import-queue__caption">{t('adminQueue')}</caption>
          <thead>
            <tr>
              <th className="import-queue__cell" scope="col">
                {t('adminQueueCategory')}
              </th>
              {QUEUE_COLUMNS.map(({ count, label }) => (
                <th className="import-queue__cell" scope="col" key={count}>
                  {t(label)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {queue.data.categories.map((row) => (
              <tr key={row.category}>
                <th className="import-queue__cell" scope="row">
                  {t(row.category)}
                </th>
                {QUEUE_COLUMNS.map(({ count }) => (
                  <td className="import-queue__cell" key={count}>
                    {row[count]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
