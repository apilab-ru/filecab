import { TitleResults } from '../title-results/title-results';
import { LibraryLayout } from '../../models/library-layout';
import { CatalogResult } from '../catalog-result/catalog-result';
import { MobileResults } from '../mobile-results/mobile-results';
import { useTranslation } from 'react-i18next';
import type { CatalogResultsProps } from './model-catalog-results';

/** Renders catalog and search results with one item component in either layout. */
export function CatalogResults({
  records,
  view,
  columns,
  readOnly,
  mobile = false,
}: CatalogResultsProps) {
  const { t } = useTranslation();
  const layout = view === 'list' ? LibraryLayout.List : LibraryLayout.Grid;

  if (mobile) {
    return (
      <MobileResults layout={layout} label={t('catalog')}>
        {records.map((record) => (
          <CatalogResult
            key={record.catalogId}
            record={record}
            readOnly={readOnly}
            mobileLayout={layout}
          />
        ))}
      </MobileResults>
    );
  }

  return (
    <div className="title-results-region">
      <TitleResults columns={columns} layout={layout}>
        {records.map((record) => (
          <CatalogResult key={record.catalogId} record={record} readOnly={readOnly} />
        ))}
      </TitleResults>
    </div>
  );
}
