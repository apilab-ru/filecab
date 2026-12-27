import './admin-error.scss';

import { Button } from '@filecab/ui';
import { useTranslation } from '@filecab/library';
import { OperatorApiError } from '../../models/operator-api-error';
import type { AdminErrorProps } from './model-admin-error';

/** Shows the message and the correlation ID of a failed request. */
export function AdminError({ error, message, onRetry }: AdminErrorProps) {
  const { t } = useTranslation();
  const failure = error instanceof OperatorApiError ? error : undefined;

  return (
    <div className="admin-error" role="alert">
      <span className="admin-error__message">
        {message ?? failure?.message ?? t('adminRequestFailed')}
      </span>
      {failure?.correlationId && (
        <span className="admin-error__correlation">
          {t('Request')} {failure.correlationId}
        </span>
      )}
      {onRetry && <Button onClick={onRetry}>{t('retry')}</Button>}
    </div>
  );
}
