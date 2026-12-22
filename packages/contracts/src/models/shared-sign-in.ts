/** Names the website messages that the extension worker accepts from allowlisted website origins. */
export enum WebsiteMessageType {
  Ping = 'filecab.ping',
  LinkRequest = 'filecab.link-request',
  Link = 'filecab.link',
  WebsiteLink = 'filecab.website-link',
}

/** Identifies why the worker refused or could not complete a shared sign-in request. */
export enum SharedSignInCode {
  AlreadySignedIn = 'already-signed-in',
  SignedOut = 'signed-out',
  SignInBlocked = 'sign-in-blocked',
  AttemptExpired = 'attempt-expired',
  AccountMismatch = 'account-mismatch',
  InvalidRequest = 'invalid-request',
  ApiUnreachable = 'api-unreachable',
  ExchangeRejected = 'exchange-rejected',
}

/** Asks whether the extension is installed and reports the website session as a sign-in hint. */
export interface WebsitePingMessage {
  type: WebsiteMessageType.Ping;
  websiteSignedIn?: boolean;
}

/** Asks the worker to open a link attempt for the website session. */
export interface WebsiteLinkRequestMessage {
  type: WebsiteMessageType.LinkRequest;
}

/** Gives the worker the exchange code that the website approved for its open attempt. */
export interface WebsiteLinkMessage {
  type: WebsiteMessageType.Link;
  attempt: string;
  code: string;
}

/** Asks the worker for a website exchange code bound to a page-held verifier. */
export interface WebsiteSessionLinkMessage {
  type: WebsiteMessageType.WebsiteLink;
  attempt: string;
  challenge: string;
}

/** Lists every message that a website page can send to the extension. */
export type WebsiteMessage =
  WebsitePingMessage | WebsiteLinkRequestMessage | WebsiteLinkMessage | WebsiteSessionLinkMessage;

/** Reports only installation and session presence; never account data. */
export interface WebsitePingReply {
  installed: true;
  version: string;
  signedIn: boolean;
}

/** Carries a new extension link attempt; the challenge is not secret. */
export interface LinkAttemptReply {
  attempt: string;
  challenge: string;
}

/** Reports a refused or failed shared sign-in step without credentials. */
export interface SharedSignInFailure {
  ok: false;
  code: SharedSignInCode;
}

/** Confirms that the extension stored its own new session. */
export interface LinkSuccess {
  ok: true;
}

/** Carries a single-use website exchange code; useless without the page verifier. */
export interface WebsiteLinkSuccess {
  ok: true;
  code: string;
}

/** Approves an extension link attempt for the website session. */
export interface ExtensionLinkRequest {
  extensionId: string;
  attempt: string;
  challenge: string;
}

/** Approves a website link attempt for the extension session. */
export interface WebsiteLinkRequest {
  attempt: string;
  challenge: string;
}

/** Returns a single-use exchange code from a link endpoint. */
export interface LinkCodeResponse {
  code: string;
}

/** Redeems a website exchange code with the verifier that only the page holds. */
export interface WebsiteExchangeRequest {
  code: string;
  attempt: string;
  verifier: string;
  expectedOwnerId?: string;
}
