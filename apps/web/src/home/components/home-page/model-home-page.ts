import { IconName } from '@filecab/ui';
import type { MessageKey } from '@filecab/library';

/** Names the title and the text of one numbered step or one feature card. */
export interface HomeItem {
  title: MessageKey;
  text: MessageKey;
}

/** Adds the icon of a feature card. */
export interface HomeFeature extends HomeItem {
  icon: IconName;
}

/** The steps of How it works, in order. */
export const HOME_STEPS = [
  { title: 'homeStepInstallTitle', text: 'homeStepInstallText' },
  { title: 'homeStepOpenTitle', text: 'homeStepOpenText' },
  { title: 'homeStepTrackTitle', text: 'homeStepTrackText' },
] as const satisfies readonly HomeItem[];

/** The feature cards, in order. */
export const HOME_FEATURES = [
  { icon: IconName.Eye, title: 'homeFeaturePageTitle', text: 'homeFeaturePageText' },
  { icon: IconName.StarOutline, title: 'homeFeatureStatusTitle', text: 'homeFeatureStatusText' },
  { icon: IconName.Play, title: 'homeFeatureProgressTitle', text: 'homeFeatureProgressText' },
  { icon: IconName.Offline, title: 'homeFeatureOfflineTitle', text: 'homeFeatureOfflineText' },
  { icon: IconName.Refresh, title: 'homeFeatureSyncTitle', text: 'homeFeatureSyncText' },
  { icon: IconName.Download, title: 'homeFeatureImportTitle', text: 'homeFeatureImportText' },
] as const satisfies readonly HomeFeature[];
