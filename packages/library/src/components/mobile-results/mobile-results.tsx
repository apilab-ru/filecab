import type { MobileResultsProps } from './model-mobile-results';
import './mobile-results.scss';

/** Lists the mobile cards of the library and the catalog. */
export function MobileResults({ label, children }: MobileResultsProps) {
  return (
    <ul className="mobile-results" aria-label={label}>
      {children}
    </ul>
  );
}
