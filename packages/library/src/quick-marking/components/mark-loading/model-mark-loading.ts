/** Names the marking view that the skeleton stands in for. */
export enum MarkLoadingView {
  Grid = 'grid',
  Cards = 'cards',
}

/** Selects the skeleton of a marking view. */
export interface MarkLoadingProps {
  view: MarkLoadingView;
}
