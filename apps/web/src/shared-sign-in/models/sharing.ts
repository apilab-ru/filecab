/** Names what the website does after it knows both sessions. */
export enum SharingAction {
  None = 'none',
  ExtensionLink = 'extension-link',
  WebsiteLink = 'website-link',
  /** The website block keeps the extension account out until the user asks for it. */
  OfferExtensionSignIn = 'offer-extension-sign-in',
}

/** Names the result of an extension link. */
export enum LinkOutcome {
  Connected = 'connected',
  AlreadyConnected = 'already-connected',
  NotConnected = 'not-connected',
  Expired = 'expired',
  Failed = 'failed',
}

/** Names the states of the connect extension page. */
export enum ConnectState {
  Checking = 'checking',
  NoExtension = 'no-extension',
  AlreadyConnected = 'already-connected',
  SignedOut = 'signed-out',
  Connecting = 'connecting',
  Connected = 'connected',
  NotConnected = 'not-connected',
  Expired = 'expired',
  Failed = 'failed',
}
