import type { IconName } from '@filecab/ui';

/** Selects the icon circle color of a results notice. */
export enum ResultsNoticeTone {
  Danger = 'danger',
  Accent = 'accent',
}

/** Describes a state that takes the place of the results, with one action. */
export interface ResultsNoticeProps {
  icon: IconName;
  tone: ResultsNoticeTone;
  title: string;
  text: string;
  action: { icon: IconName; label: string; onClick(): void };
  /** `alert` announces a failure at once; `status` announces a calm state. */
  role: 'alert' | 'status';
}
