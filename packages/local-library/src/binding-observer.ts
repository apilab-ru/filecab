import type { LocalDatabase } from './database';

/**
 * Calls `onBindingChange` with the account ID of the device binding, or null for an unbound
 * library: one time at the start, then after each change of the account, also from another
 * surface. The extension pages use it to report the binding account ID to the worker. Returns a
 * function that stops the calls.
 */
export function observeBindingOwner(
  database: LocalDatabase,
  onBindingChange: (ownerId: string | null) => void,
): () => void {
  let reported: string | null | undefined;
  const subscription = database.binding.findOne('device').$.subscribe((binding) => {
    const ownerId = binding?.ownerId ?? null;

    if (ownerId === reported) return;

    reported = ownerId;
    onBindingChange(ownerId);
  });

  return () => subscription.unsubscribe();
}
