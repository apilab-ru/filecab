import './history-section.scss';

import { useState } from 'react';
import { CatalogJobType } from '@filecab/contracts';
import { Select } from '@filecab/ui';
import { useTranslation } from '@filecab/library';
import { DurationChart } from '../duration-chart/duration-chart';
import { EntriesChart } from '../entries-chart/entries-chart';
import { OutcomesChart } from '../outcomes-chart/outcomes-chart';
import { RunsChart } from '../runs-chart/runs-chart';
import {
  ALL_PROVIDERS,
  hasProviderLabel,
  HISTORY_PROVIDER_LABELS,
  HISTORY_PROVIDERS,
  JOB_TYPE_LABELS,
} from './model-history-section';

/** Shows the history charts of one job type, of one or all providers. */
export function HistorySection() {
  const { t } = useTranslation();
  const [type, setType] = useState(CatalogJobType.Import);
  const [provider, setProvider] = useState(ALL_PROVIDERS);
  const filter = { type, provider: provider === ALL_PROVIDERS ? undefined : provider };
  const providers = HISTORY_PROVIDERS[type];

  return (
    <div className="history-section">
      <div className="history-section__filters">
        <Select
          aria-label={t('adminJobType')}
          value={type}
          options={Object.values(CatalogJobType).map((value) => ({
            value,
            label: t(JOB_TYPE_LABELS[value]),
          }))}
          onValueChange={(value) => {
            setType(value);
            setProvider(ALL_PROVIDERS);
          }}
        />
        {providers.length > 0 && (
          <Select
            aria-label={t('catalogProvider')}
            value={provider}
            options={[
              { value: ALL_PROVIDERS, label: t('adminAllProviders') },
              ...providers.map((value) => ({
                value,
                label: hasProviderLabel(value) ? t(HISTORY_PROVIDER_LABELS[value]) : value,
              })),
            ]}
            onValueChange={setProvider}
          />
        )}
      </div>
      <OutcomesChart filter={filter} />
      <RunsChart filter={filter} />
      <DurationChart filter={filter} />
      <EntriesChart filter={filter} />
    </div>
  );
}
