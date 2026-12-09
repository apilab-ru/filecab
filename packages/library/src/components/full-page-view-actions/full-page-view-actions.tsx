import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import { useWorkspace } from '../../hooks/use-workspace';
import { LibraryLayout } from '../../models/library-layout';
import type { FullPageViewActionsProps } from './model-full-page-view-actions';
import './full-page-view-actions.scss';

/** Shows the list and grid switch and, in a public library, the Copy link button. */
export function FullPageViewActions({
  layout,
  onLayoutChange,
  username,
}: FullPageViewActionsProps) {
  const { t } = useTranslation();
  const { toast } = useWorkspace();

  const copyLink = (owner: string) => {
    navigator.clipboard
      .writeText(`${window.location.origin}/u/${encodeURIComponent(owner)}`)
      .then(() => toast(t('publicLibraryLinkCopied')))
      .catch(() => toast(t('publicLibraryLinkCopyFailed'), true));
  };

  return (
    <div className="full-page-view-actions">
      {username !== undefined && (
        <Button
          className="full-page-view-actions__copy"
          aria-label={t('publicLibraryCopyLink')}
          title={t('publicLibraryCopyLink')}
          onClick={() => copyLink(username)}
        >
          <Icon name={IconName.Copy} />
        </Button>
      )}
      <span className="full-page-view-actions__switch">
        <Button
          aria-label={t('listView')}
          aria-pressed={layout === LibraryLayout.List}
          onClick={() => onLayoutChange(LibraryLayout.List)}
        >
          <Icon name={IconName.List} />
        </Button>
        <Button
          aria-label={t('gridView')}
          aria-pressed={layout === LibraryLayout.Grid}
          onClick={() => onLayoutChange(LibraryLayout.Grid)}
        >
          <Icon name={IconName.Grid} />
        </Button>
      </span>
    </div>
  );
}
