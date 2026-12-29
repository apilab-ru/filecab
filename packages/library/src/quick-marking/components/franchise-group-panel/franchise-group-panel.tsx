import { ConfirmDialog } from '@filecab/ui';
import { FranchiseGroupContent } from '../franchise-group-content/franchise-group-content';
import type { FranchiseGroupContentProps } from '../../models/franchise-group-content-props';
import './franchise-group-panel.scss';

/**
 * Shows the panel of an anime franchise or a film collection: a sheet on mobile and a dialog on
 * desktop. It has no rating control.
 */
export function FranchiseGroupPanel(content: FranchiseGroupContentProps) {
  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => {
        if (!next) content.onClose();
      }}
      className="franchise-group-panel"
      title={content.title}
      focusPopup
    >
      {/* The dialog unmounts its content when it closes, so the content state starts again. */}
      <FranchiseGroupContent {...content} />
    </ConfirmDialog>
  );
}
