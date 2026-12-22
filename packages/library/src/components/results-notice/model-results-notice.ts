import type { IconName } from '@filecab/ui';

/** Selects the icon circle color of a results notice. */
export enum ResultsNoticeTone {
  Danger = 'danger',
  Accent = 'accent',
}

/** Describes a button of a results notice. */
export interface ResultsNoticeAction {
  icon: IconName;
  label: string;
  onClick(): void;
}

/** Describes a state that takes the place of the results, with one action. */
export interface ResultsNoticeProps {
  icon: IconName;
  tone: ResultsNoticeTone;
  title: string;
  text: string;
  action: ResultsNoticeAction;
  /** A second choice below the main action. */
  secondaryAction?: ResultsNoticeAction;
  /** `alert` announces a failure at once; `status` announces a calm state. */
  role: 'alert' | 'status';
}
