import { useTranslation } from 'react-i18next';
import { Status } from '@filecab/contracts';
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
          aria-pressed={value === status}
          disabled={disabled}
          onClick={() => {
            if (status !== value) onChange(status);
          }}
        >
          <span className={`status-chips__dot status-chips__dot--${status ?? 'none'}`} />
          {status ? t(status) : t('No status')}
        </button>
      ))}
    </div>
  );
}
