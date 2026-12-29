import type { LibraryEvent, LibraryLifecycle } from './models/library-lifecycle';
import { clearOwnerStorage } from './owner-storage';

const STORAGE_KEY = 'filecab.library';

const DELETION_LOCK = 'filecab-library-deletion';

const channel =
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('filecab-library');

const listeners = new Set<() => void>();

let closing = false;

/** Reads the library generation and the recorded deletion. */
export function libraryLifecycle(): LibraryLifecycle {
  try {
    const value = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? 'null',
    ) as LibraryLifecycle | null;

    if (value && Number.isSafeInteger(value.generation))
      return { generation: value.generation, deletionPending: value.deletionPending === true };
  } catch {
    // An unreadable record starts at the first generation.
  }

  return { generation: 0, deletionPending: false };
}

/** Stores the library generation and the recorded deletion. */
function store(value: LibraryLifecycle): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
}

/** Tells the library of this tab that the lifecycle changed. */
function notify(): void {
  listeners.forEach((listener) => listener());
}

/** Tells whether the library of this tab must stay closed until a deletion completes. */
export function libraryClosing(): boolean {
  return closing || libraryLifecycle().deletionPending;
}

/** Calls the listener when this tab or another tab closes, deletes or replaces the library. */
export function subscribeLibraryLifecycle(listener: () => void): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

if (channel)
  channel.onmessage = ({ data }: MessageEvent<LibraryEvent>) => {
    // A late event never closes or reopens a newer library.
    if (data.generation < libraryLifecycle().generation) return;

    notify();
  };

/** Deletes the recorded library and starts the next generation, while holding the deletion lock. */
async function deleteRecorded(): Promise<void> {
  const current = libraryLifecycle();

  if (!current.deletionPending) return;

  const { deleteLocalDatabase } = await import('@filecab/local-library');
  await deleteLocalDatabase();
  clearOwnerStorage();
  const next = { generation: current.generation + 1, deletionPending: false };
  store(next);
  closing = false;
  channel?.postMessage({ type: 'deleted', generation: next.generation } satisfies LibraryEvent);
  notify();
}

/**
 * Deletes the website library after a confirmed sign-out, an account deletion or a switch to
 * another account. All tabs close the library first. The deletion waits until they do.
 */
export async function forgetLibrary(): Promise<void> {
  if (!navigator.locks) return;

  await navigator.locks.request(DELETION_LOCK, async () => {
    const { generation } = libraryLifecycle();
    closing = true;
    store({ generation, deletionPending: true });
    channel?.postMessage({ type: 'closing', generation } satisfies LibraryEvent);
    notify();
    await deleteRecorded();
  });
}

/** Completes a deletion that another tab started or that a closed browser interrupted. */
export async function completeLibraryDeletion(): Promise<void> {
  if (!navigator.locks || !libraryLifecycle().deletionPending) return;

  await navigator.locks.request(DELETION_LOCK, deleteRecorded);
}
