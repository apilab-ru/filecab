/** Supplies the library owner and the optional way back to the public libraries. */
export interface PublicLibraryHeadingProps {
  username: string;
  /** Opens the public libraries. Without it, the heading shows no Back button. */
  onBack?: () => void;
}
