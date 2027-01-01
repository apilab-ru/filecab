/** Names what follows filters without titles. */
export enum MarkNextKind {
  Period = 'period',
  Category = 'category',
}

/** The next step that the exhausted state offers. */
export interface MarkNext {
  kind: MarkNextKind;
  /** The localized name of the next period or category. */
  label: string;
}
