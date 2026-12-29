/** Names what follows the current quick marking session. */
export enum MarkNextKind {
  /** The next session of the same filters. */
  Session = 'session',
  Period = 'period',
  Category = 'category',
}

/** The next step that the summary and the exhausted state offer. */
export interface MarkNext {
  kind: MarkNextKind;
  /** The localized name of the next period or category. Empty for a next session. */
  label: string;
}
