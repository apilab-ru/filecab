import { LibraryLayout } from '../../models/library-layout';
import { DEFAULT_PLACEHOLDERS } from '../catalog-skeleton/model-catalog-skeleton';
import type { MobileSkeletonProps } from './model-mobile-skeleton';
import '../catalog-skeleton/catalog-skeleton.scss';
import '../mobile-results/mobile-results.scss';
import './mobile-skeleton.scss';

/** Shows skeleton cards or rows in the shape of the mobile results. */
export function MobileSkeleton({ layout, count = DEFAULT_PLACEHOLDERS }: MobileSkeletonProps) {
  const placeholders = Array.from({ length: count }, (_, index) => index);

  return (
    <ul className={`mobile-results mobile-results--${layout}`} aria-hidden="true">
      {placeholders.map((index) =>
        layout === LibraryLayout.List ? (
          <li key={index} className="mobile-skeleton">
            <span className="mobile-skeleton__poster" />
            <span className="mobile-skeleton__body">
              <span className="mobile-skeleton__line mobile-skeleton__title" />
              <span className="mobile-skeleton__line mobile-skeleton__meta" />
            </span>
          </li>
        ) : (
          <li key={index} className="catalog-skeleton">
            <div className="catalog-skeleton__cover" />
            <div className="catalog-skeleton__body">
              <span className="catalog-skeleton__line catalog-skeleton__title" />
              <span className="catalog-skeleton__line catalog-skeleton__subtitle" />
              <span className="catalog-skeleton__line catalog-skeleton__year" />
              <span className="catalog-skeleton__line catalog-skeleton__rating" />
            </div>
          </li>
        ),
      )}
    </ul>
  );
}
