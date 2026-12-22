/** The extension that the website shares its sign-in with. Empty when the build sets none. */
export const EXTENSION_ID: string = import.meta.env.VITE_EXTENSION_ID ?? '';

/** What the last ping told the website about the extension. */
export interface ExtensionStatus {
  installed: boolean;
  /** The website can offer a sign-in with the extension account. */
  offerSignIn: boolean;
}
