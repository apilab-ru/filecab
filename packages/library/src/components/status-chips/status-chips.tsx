import { useTranslation } from 'react-i18next';
import { Status } from '@filecab/contracts';
import { StatusDot } from '../status-dot/status-dot';
import type { StatusChipsProps } from './model-status-chips';
import './status-chips.scss';

/** The choices in display order. `null` is No status. */
const CHOICES: (Status | null)[] = [null, ...Object.values(Status)];

/** Shows each status as a toggle chip with a colored dot. One chip is pressed. */
export function StatusChips({ value, disabled, onChange }: StatusChipsProps) {
  const { t } = useTranslation();

  return (
    <div className="status-chips" role="group" aria-label={t('Status')}>
      {CHOICES.map((status) => (
        <button
          key={status ?? 'none'}
          type="button"
          className="status-chips__chip"
          data-status={status ?? 'none'}
          aria-pressed={value === status}
          disabled={disabled}
          onClick={() => {
            if (status !== value) onChange(status);
          }}
        >
          <StatusDot status={status} />
          {status ? t(status) : t('No status')}
        </button>
      ))}
    </div>
  );
}
