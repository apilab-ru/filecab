import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import { FULL_MODES, MODE_LABELS, NAV_ICONS } from '../application-shell/model-application-shell';
import { LibraryMode } from '../../models/library-mode';
import type { FullPageNavigationProps } from './model-full-page-navigation';
import './full-page-navigation.scss';

/** The workspace screens before the separator. Settings follows it. */
const SCREEN_MODES = FULL_MODES.filter((mode) => mode !== LibraryMode.Settings);

/** Shows the full-page screens in the sidebar, or in the bottom tab bar of the mobile layout. */
export function FullPageNavigation({
  mobile,
  mode,
  publicMode,
  onNavigate,
  onOpen,
  homePath,
  publicLibrariesPath,
  adminMode,
  adminPath,
}: FullPageNavigationProps) {
  const { t, i18n } = useTranslation();
  const iconsOnly = mobile && Boolean(homePath) && i18n.language.startsWith('ru');

  return (
    <nav
      className={mobile ? 'full-page-tabs' : 'full-page-navigation'}
      aria-label={t('navigation')}
      data-icons-only={iconsOnly || undefined}
    >
      {homePath && (
        <Button onClick={() => onOpen(homePath)}>
          <Icon name={IconName.Home} />
          <span className="full-page-tabs__label">{t('navHome')}</span>
        </Button>
      )}
      {SCREEN_MODES.map((nextMode) => (
        <Button
          key={nextMode}
          aria-current={!publicMode && !adminMode && mode === nextMode ? 'page' : undefined}
          onClick={() => onNavigate(nextMode)}
        >
          <Icon name={NAV_ICONS[nextMode]} />
          <span className="full-page-tabs__label">{t(MODE_LABELS[nextMode])}</span>
        </Button>
      ))}
      {publicLibrariesPath && (
        <Button
          aria-current={publicMode ? 'page' : undefined}
          onClick={() => onOpen(publicLibrariesPath)}
        >
          <Icon name={IconName.Users} />
          <span className="full-page-tabs__label">{t('navUsers')}</span>
        </Button>
      )}
      {adminPath && (
        <Button aria-current={adminMode ? 'page' : undefined} onClick={() => onOpen(adminPath)}>
          <Icon name={IconName.Filters} />
          <span className="full-page-tabs__label">{t('navAdmin')}</span>
        </Button>
      )}
      <span className="full-page-navigation__separator" aria-hidden="true" />
      <Button
        aria-current={mode === LibraryMode.Settings ? 'page' : undefined}
        onClick={() => onNavigate(LibraryMode.Settings)}
      >
        <Icon name={NAV_ICONS[LibraryMode.Settings]} />
        <span className="full-page-tabs__label">{t(MODE_LABELS[LibraryMode.Settings])}</span>
      </Button>
    </nav>
  );
}
