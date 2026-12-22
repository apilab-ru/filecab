/** Encodes bytes as base64url without padding. */
function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

/** Returns 32 random bytes as 43 base64url characters. */
function randomValue(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** Creates a website link attempt with its PKCE verifier and S256 challenge. Never stored. */
export async function createLinkAttempt() {
  const verifier = randomValue();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));

  return { attempt: randomValue(), verifier, challenge: base64url(new Uint8Array(digest)) };
}
