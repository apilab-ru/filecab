import { Format, MarkDecisionKind } from '@filecab/contracts';
import type { MessageKey } from '../../models/message-key';

/** Maps a format to the message key of its label. */
export const MARK_FORMAT_LABEL_KEYS = {
  [Format.Movie]: 'quickMarkingGridFormatMovie',
  [Format.Tv]: 'quickMarkingGridFormatTv',
  [Format.Special]: 'quickMarkingGridFormatSpecial',
  [Format.Ova]: 'quickMarkingGridFormatOva',
  [Format.Ona]: 'quickMarkingGridFormatOna',
  [Format.Music]: 'quickMarkingGridFormatMusic',
  [Format.Cartoon]: 'quickMarkingGridFormatCartoon',
  [Format.TvSeries]: 'quickMarkingGridFormatTvSeries',
  [Format.AnimatedSeries]: 'quickMarkingGridFormatAnimatedSeries',
  [Format.Unknown]: 'quickMarkingGridFormatUnknown',
} as const satisfies Record<Format, MessageKey>;

/** Maps a private decision to the message key of its label. */
export const MARK_DECISION_LABEL_KEYS = {
  [MarkDecisionKind.Skipped]: 'quickMarkingGridNotSeen',
  [MarkDecisionKind.Unsure]: 'quickMarkingGridDontRemember',
} as const satisfies Record<MarkDecisionKind, MessageKey>;
