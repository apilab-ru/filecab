import { POPUP_PLACEHOLDERS, type PopupSkeletonProps } from './model-popup-skeleton';
import './popup-skeleton.scss';

/** Shows skeleton popup cards and announces the loading status. */
export function PopupSkeleton({ label, count = POPUP_PLACEHOLDERS }: PopupSkeletonProps) {
  const placeholders = Array.from({ length: count }, (_, index) => index);

  return (
    <div role="status" aria-label={label}>
      <ul className="popup-skeleton" aria-hidden="true">
        {placeholders.map((index) => (
          <li key={index} className="popup-skeleton__card">
            <span className="popup-skeleton__poster" />
            <span className="popup-skeleton__body">
              <span className="popup-skeleton__line popup-skeleton__title" />
              <span className="popup-skeleton__line popup-skeleton__year" />
              <span className="popup-skeleton__line popup-skeleton__action" />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
