/** Tells what a quick marking item or decision is about. */
export enum MarkSubjectKind {
  /** One catalog title. The subject ID is the catalog ID. */
  Title = 'title',
  /** One anime franchise. The subject ID is the franchise key, for example `shikimori:naruto`. */
  Franchise = 'franchise',
}
