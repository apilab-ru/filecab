import type { Worker } from '@playwright/test';

/** Marks the first-run view as shown, so the popup opens with its tabs. */
export async function skipWelcome(worker: Worker): Promise<void> {
  await worker.evaluate(async () => {
    const api = (
      globalThis as unknown as {
        chrome: { storage: { local: { set(value: unknown): Promise<void> } } };
      }
    ).chrome;
    await api.storage.local.set({ 'filecab-interface': { welcomeShown: true } });
  });
}
