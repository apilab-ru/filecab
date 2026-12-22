import { SharingAction } from './models/sharing';

/** The facts that the website knows about both sessions. */
export interface SharingInput {
  websiteSignedIn: boolean;
  /** Null when the extension is not installed. */
  extensionSignedIn: boolean | null;
  websiteBlocked: boolean;
}

/**
 * Applies the sharing rules. The website cannot see the library bindings: the worker and the API
 * refuse a session for another account than the bound one.
 */
export function selectSharingAction({
  websiteSignedIn,
  extensionSignedIn,
  websiteBlocked,
}: SharingInput): SharingAction {
  if (extensionSignedIn === null || websiteSignedIn === extensionSignedIn)
    return SharingAction.None;

  if (websiteSignedIn) return SharingAction.ExtensionLink;

  return websiteBlocked ? SharingAction.OfferExtensionSignIn : SharingAction.WebsiteLink;
}
