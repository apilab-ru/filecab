import {
  SharedSignInCode,
  WebsiteMessageType,
  type LinkAttemptReply,
  type LinkSuccess,
  type SharedSignInFailure,
  type WebsiteLinkSuccess,
  type WebsiteMessage,
  type WebsitePingReply,
} from '@filecab/contracts';
import { EXTENSION_ID } from './models/extension';

/** A ping only waits for the worker to start. */
const PING_TIMEOUT_MS = 3000;

/** A link step also waits for the API requests of the worker. */
const LINK_TIMEOUT_MS = 20_000;

/** The part of the Chrome messaging API that an allowlisted website page has. */
interface ExternalRuntime {
  lastError?: unknown;
  sendMessage(id: string, message: WebsiteMessage, reply: (value: unknown) => void): void;
}

/** Sends one message. Resolves null when the extension is not installed or does not reply. */
function send(message: WebsiteMessage, timeout: number): Promise<unknown> {
  const runtime = (globalThis as { chrome?: { runtime?: ExternalRuntime } }).chrome?.runtime;

  if (!EXTENSION_ID || !runtime?.sendMessage) return Promise.resolve(null);

  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeout);
    const finish = (value: unknown) => {
      clearTimeout(timer);
      resolve(value);
    };

    try {
      runtime.sendMessage(EXTENSION_ID, message, (reply) =>
        finish(runtime.lastError ? null : reply),
      );
    } catch {
      finish(null);
    }
  });
}

/** Narrows a reply to an object, so that its fields can be checked. */
function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

/** Recognizes a refusal with a known code. */
function isFailure(value: unknown): value is SharedSignInFailure {
  const { ok, code } = fields(value);

  return ok === false && Object.values(SharedSignInCode).includes(code as SharedSignInCode);
}

/** Asks whether the extension is installed and signed in, and reports the website session. */
export async function pingExtension(websiteSignedIn?: boolean): Promise<WebsitePingReply | null> {
  const reply = await send(
    {
      type: WebsiteMessageType.Ping,
      ...(websiteSignedIn === undefined ? {} : { websiteSignedIn }),
    },
    PING_TIMEOUT_MS,
  );
  const { installed, signedIn } = fields(reply);

  return installed === true && typeof signedIn === 'boolean' ? (reply as WebsitePingReply) : null;
}

/** Asks the worker to open a link attempt. */
export async function requestLinkAttempt(): Promise<LinkAttemptReply | SharedSignInFailure | null> {
  const reply = await send({ type: WebsiteMessageType.LinkRequest }, LINK_TIMEOUT_MS);
  const { attempt, challenge } = fields(reply);

  if (typeof attempt === 'string' && typeof challenge === 'string') return { attempt, challenge };

  return isFailure(reply) ? reply : null;
}

/** Gives the worker the exchange code of its open attempt. */
export async function sendLinkCode(
  attempt: string,
  code: string,
): Promise<LinkSuccess | SharedSignInFailure | null> {
  const reply = await send({ type: WebsiteMessageType.Link, attempt, code }, LINK_TIMEOUT_MS);

  if (fields(reply).ok === true) return { ok: true };

  return isFailure(reply) ? reply : null;
}

/** Asks the worker for a website exchange code bound to the challenge of this page. */
export async function requestWebsiteCode(
  attempt: string,
  challenge: string,
): Promise<WebsiteLinkSuccess | SharedSignInFailure | null> {
  const reply = await send(
    { type: WebsiteMessageType.WebsiteLink, attempt, challenge },
    LINK_TIMEOUT_MS,
  );
  const { ok, code } = fields(reply);

  if (ok === true && typeof code === 'string') return { ok, code };

  return isFailure(reply) ? reply : null;
}
