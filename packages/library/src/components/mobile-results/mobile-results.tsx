import type { MobileResultsProps } from './model-mobile-results';
import './mobile-results.scss';

/** Lists the mobile cards or rows of the library and the catalog. */
export function MobileResults({ layout, label, children }: MobileResultsProps) {
  return (
    <ul className={`mobile-results mobile-results--${layout}`} aria-label={label}>
      {children}
    </ul>
  );
}
