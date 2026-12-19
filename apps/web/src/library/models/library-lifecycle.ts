/** Keeps the website library generation and a recorded deletion outside the library database. */
export interface LibraryLifecycle {
  generation: number;
  /** The library must be deleted before any tab opens it again. */
  deletionPending: boolean;
}

/** Tells the other tabs that the library closes for deletion, or that a new library is ready. */
export interface LibraryEvent {
  type: 'closing' | 'deleted';
  generation: number;
}
