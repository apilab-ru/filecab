import type { ReactNode } from 'react';

export interface AccountCardProps {
  signedIn: boolean;
  busy: boolean;
  signIn: () => void;
  /** Set only when the extension account can sign in a signed-out website. */
  signInWithExtension?: () => void;
  signOut: () => void;
  signOutAll: () => void;
  children?: ReactNode;
}
