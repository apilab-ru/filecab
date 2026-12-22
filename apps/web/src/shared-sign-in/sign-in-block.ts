/** Keeps a flag and a time after a manual sign-out. It is not a credential. */
const STORAGE_KEY = 'filecab.sign-in-block';

/** Tells whether a manual sign-out blocks automatic sharing to the website. */
export function signInBlocked(): boolean {
  try {
    return !!localStorage.getItem(STORAGE_KEY);
  } catch {
    // Without storage the website cannot remember a sign-out, so it never signs in by itself.
    return true;
  }
}

/** Removes the block after the user asks for a sign-in. */
export function clearSignInBlock(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // The block stays. The user can still sign in.
  }
}

/** Blocks automatic sharing. Returns a function that restores the earlier state. */
export function setSignInBlock(): () => void {
  let previous: string | null = null;

  try {
    previous = localStorage.getItem(STORAGE_KEY);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ blocked: true, at: Date.now() }));
  } catch {
    // Unavailable storage already reads as blocked.
  }

  return () => {
    if (previous === null) clearSignInBlock();
  };
}
