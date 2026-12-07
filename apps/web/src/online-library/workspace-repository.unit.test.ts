import { beforeEach, expect, test, vi } from 'vitest';
import type { ServerEntry } from '@filecab/contracts';
import type { WorkspaceRow } from '@filecab/library';

const requests: { path: string; method: string; body: { expectedVersion?: string } }[] = [];
const responses: ((entry: ServerEntry) => void)[] = [];

vi.mock('../auth/session', async () => {
  const { QueryClient } = await import('@tanstack/react-query');

  return {
    queryClient: new QueryClient(),
    fetchOwnerRequest: (_ownerId: string, path: string, method: string, body: never) => {
      requests.push({ path, method, body });

      return new Promise((resolve) =>
        responses.push((entry) => resolve(new Response(JSON.stringify(entry)))),
      );
    },
  };
});

const { onlineWorkspaceRepository } = await import('./workspace-repository');
const { queryClient } = await import('../auth/session');

/** Builds an acknowledged entry with a version. */
function entry(serverVersion: string, deleted = false): ServerEntry {
  return { entryId: 'a', serverVersion, deleted } as ServerEntry;
}

/** Waits until queued requests reach the server. */
async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const row: WorkspaceRow = { entry: entry('3'), version: '3' };

beforeEach(() => {
  requests.length = 0;
  responses.length = 0;
  queryClient.clear();
});

test('a second change waits for the first and uses its acknowledged version', async () => {
  const repository = onlineWorkspaceRepository('owner');
  const first = repository.save('a', row.entry.category, { rating: 7 }, row);
  const second = repository.save('a', row.entry.category, { rating: 8 }, row);
  await flush();

  expect(requests).toHaveLength(1);

  responses[0]!(entry('4'));
  await first;
  await flush();

  expect(requests[1]).toMatchObject({ method: 'PATCH', body: { expectedVersion: '4' } });

  responses[1]!(entry('5'));
  await second;
});

test('an Undo before the delete is acknowledged restores the acknowledged tombstone', async () => {
  const repository = onlineWorkspaceRepository('owner');
  const removed = repository.remove(row);
  const restored = repository.restore({ entry: { ...row.entry, deleted: true }, version: '3' });
  await flush();
  responses[0]!(entry('4', true));
  await removed;
  await flush();

  expect(requests[1]).toMatchObject({
    path: '/library/entries/a/restore',
    body: { expectedVersion: '4' },
  });

  responses[1]!(entry('5'));
  await restored;
});
