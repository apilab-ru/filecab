import './popup-preview.scss';

import { WorkspaceProvider, useTranslation } from '@filecab/library';
import { API_ORIGIN } from '../../../auth/session';
import { PopupPreviewContent } from '../popup-preview-content/popup-preview-content';

/**
 * Shows the real popup with sample data. Its own workspace keeps the sample out of the visitor's
 * library. The popup is inert: it takes no focus and no clicks.
 */
export function PopupPreview() {
  const { t } = useTranslation();

  return (
    <figure className="popup-preview" aria-label={t('homePreview')}>
      <div className="popup-preview__popup" inert>
        <WorkspaceProvider origin={API_ORIGIN}>
          <PopupPreviewContent />
        </WorkspaceProvider>
      </div>
    </figure>
  );
}
