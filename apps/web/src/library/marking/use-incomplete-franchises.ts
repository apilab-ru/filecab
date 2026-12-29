import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { IncompleteFranchiseList } from '@filecab/contracts';
import { storedIncompleteEntryIds, storeIncompleteEntryIds } from './incomplete-franchises';
import { subscribeSyncPhase } from '../sync-phase';
import { markRequest } from './mark-request';

/**
 * A loaded list stays fresh for an hour. An add or a delete in Anime or Films changes the
 * membership key. The key that the query uses changes when the library sync next reaches idle,
 * so the server has the change before the list loads again.
 */
const INCOMPLETE_FRANCHISES_STALE_TIME = 60 * 60 * 1000;

/**
 * Returns the entry IDs of the incomplete franchises of the owner: the server result, or before it,
 * offline and after a failed request the last stored one. Null for a guest and while nothing is
 * loaded or stored, which hides the filter. The request waits until `wanted` is true, for example
 * while the filter panel is open or the filter is active. `membership` names the titles of the
 * franchise categories, as `franchiseMembership` gives it.
 */
export function useIncompleteFranchises(
  ownerId: string | null,
  wanted: boolean,
  membership: string,
): ReadonlySet<string> | null {
  // The owner of this render. A response that arrives after a sign-out or a switch stores nothing.
  const currentOwner = useRef(ownerId);
  currentOwner.current = ownerId;
  const latestMembership = useRef(membership);
  latestMembership.current = membership;
  const [syncedMembership, setSyncedMembership] = useState(membership);

  useEffect(
    () =>
      subscribeSyncPhase((phase) => {
        if (phase === 'idle') setSyncedMembership(latestMembership.current);
      }),
    [],
  );

  const { data } = useQuery({
    queryKey: ['incompleteFranchises', ownerId, syncedMembership],
    enabled: ownerId !== null && wanted,
    staleTime: INCOMPLETE_FRANCHISES_STALE_TIME,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const list = await markRequest<IncompleteFranchiseList>(
        ownerId!,
        '/library/incomplete-franchises',
        'GET',
        undefined,
        signal,
      );
      const entryIds = list.franchises.flatMap((franchise) => franchise.entryIds);

      if (!signal.aborted && currentOwner.current === ownerId)
        storeIncompleteEntryIds(ownerId!, entryIds);

      return entryIds;
    },
  });

  return useMemo(() => {
    if (!ownerId) return null;

    const entryIds = data ?? storedIncompleteEntryIds(ownerId);

    return entryIds ? new Set(entryIds) : null;
  }, [ownerId, data]);
}
