import { useEffect, useState } from 'react';
import { useAuth } from './use-auth';

/** Reads the public library username of an account. Returns null without one or after a failure. */
export function useUsername(ownerId: string): string | null {
  const { publicLibrary } = useAuth();
  const [result, setResult] = useState<{ ownerId: string; username: string | null } | null>(null);

  useEffect(() => {
    let active = true;

    publicLibrary
      .read(ownerId)
      .then((username) => {
        if (active) setResult({ ownerId, username });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [ownerId, publicLibrary]);

  // A username of a previous account must not show for another account.
  return result?.ownerId === ownerId ? result.username : null;
}
