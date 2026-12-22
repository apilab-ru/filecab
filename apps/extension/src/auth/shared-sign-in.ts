import { WebsiteMessageType, type WebsiteMessage } from '@filecab/contracts';

/** Matches attempts, challenges and exchange codes: 256-bit base64url values. */
const OPAQUE_VALUE = /^[A-Za-z0-9_-]{43}$/;

/** The time that a website hint stays fresh: 7 days. */
export const WEBSITE_HINT_MS = 7 * 24 * 60 * 60 * 1000;

/** The lifetime of an extension link attempt, the default of AUTH_LOGIN_SECONDS. */
export const LINK_ATTEMPT_MS = 600 * 1000;

/** Describes the fields of a runtime message sender that the external check reads. */
export interface ExternalSender {
  id?: string;
  origin?: string;
  url?: string;
}

/** Holds an open extension link attempt; the verifier never leaves the worker. */
export interface LinkAttempt {
  attempt: string;
  verifier: string;
  challenge: string;
  expiresAt: number;
}

/**
 * Accepts only a web page (no extension ID) whose exact origin is allowlisted. A missing or
 * malformed origin is rejected.
 */
export function trustedWebsite(sender: ExternalSender, allowed: readonly string[]): boolean {
  if (sender.id) return false;

  let origin = sender.origin;

  if (!origin && sender.url)
    try {
      origin = new URL(sender.url).origin;
    } catch {
      return false;
    }

  return typeof origin === 'string' && allowed.includes(origin);
}

/** Tests one opaque value field without trusting its type. */
function opaque(value: unknown): value is string {
  return typeof value === 'string' && OPAQUE_VALUE.test(value);
}

/**
 * Reads a website message of a known type and copies only its known fields. Returns
 * `undefined` for an unknown type and `null` for a known type with invalid fields.
 */
export function readWebsiteMessage(message: unknown): WebsiteMessage | null | undefined {
  if (typeof message !== 'object' || message === null || !('type' in message)) return undefined;

  const input = message as Record<string, unknown>;

  if (input.type === WebsiteMessageType.Ping)
    return {
      type: WebsiteMessageType.Ping,
      ...(typeof input.websiteSignedIn === 'boolean'
        ? { websiteSignedIn: input.websiteSignedIn }
        : {}),
    };

  if (input.type === WebsiteMessageType.LinkRequest)
    return { type: WebsiteMessageType.LinkRequest };

  if (input.type === WebsiteMessageType.Link)
    return opaque(input.attempt) && opaque(input.code)
      ? { type: WebsiteMessageType.Link, attempt: input.attempt, code: input.code }
      : null;

  if (input.type === WebsiteMessageType.WebsiteLink)
    return opaque(input.attempt) && opaque(input.challenge)
      ? { type: WebsiteMessageType.WebsiteLink, attempt: input.attempt, challenge: input.challenge }
      : null;

  return undefined;
}

/** Encodes random bytes or a digest in URL-safe base64. */
export function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** Creates a random attempt, a PKCE verifier and its S256 challenge. */
export async function createLinkAttempt(now = Date.now()): Promise<LinkAttempt> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const attempt = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
  );

  return { attempt, verifier, challenge, expiresAt: now + LINK_ATTEMPT_MS };
}

/** Builds the connect page address; the attempt values stay in the fragment only. */
export function connectPageUrl(websiteOrigin: string, link: LinkAttempt): string {
  const url = new URL('/connect-extension', websiteOrigin);
  url.hash = new URLSearchParams({ attempt: link.attempt, challenge: link.challenge }).toString();

  return url.href;
}
