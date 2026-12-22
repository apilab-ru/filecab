import { completeLibraryDeletion } from '../library/library-lifecycle';

/** Reads the account of the website library binding, or undefined for an unbound library. */
export async function websiteBindingOwner(): Promise<string | undefined> {
  await completeLibraryDeletion();
  const { openLocalDatabase, closeLocalDatabase, readCollection } =
    await import('@filecab/local-library');
  const database = await openLocalDatabase();

  try {
    const [binding] = await readCollection(database.binding);

    return binding?.ownerId;
  } finally {
    await closeLocalDatabase();
  }
}
