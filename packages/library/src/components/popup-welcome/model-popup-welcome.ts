import { IconName } from '@filecab/ui';
import type { MessageKey } from '../../models/message-key';

/** The actions and the website of the first-run view. */
export interface PopupWelcomeProps {
  /** The host of the website. Without it, the note about the website sign-in is hidden. */
  websiteHost?: string;
  busy: boolean;
  onContinue: () => void;
  onSkip: () => void;
}

export const WELCOME_FEATURES = [
  { icon: IconName.Refresh, label: 'welcomeFeatureSync' },
  { icon: IconName.Cloud, label: 'welcomeFeatureBackup' },
  { icon: IconName.Share, label: 'welcomeFeatureShare' },
] as const satisfies readonly { icon: IconName; label: MessageKey }[];
