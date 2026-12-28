/** Tells the private quick marking decision of an owner. Library statuses stay in entries. */
export enum MarkDecisionKind {
  /** Not seen. The item is in the Skipped list. */
  Skipped = 'skipped',
  /** Don't remember. The item is in the Don't remember list. */
  Unsure = 'unsure',
}
