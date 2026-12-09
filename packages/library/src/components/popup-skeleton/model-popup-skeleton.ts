/** Names the loading status and sets the number of skeleton cards in the popup. */
export interface PopupSkeletonProps {
  label: string;
  count?: number;
}

/** The popup shows two skeleton cards unless a screen asks for another number. */
export const POPUP_PLACEHOLDERS = 2;
