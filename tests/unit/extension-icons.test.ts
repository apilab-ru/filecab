import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';

const SHARED = resolve('packages/ui/src/assets/icons');
const EXTENSION = resolve('apps/extension/public/icons');

/** Reads every SVG of a folder by file name. */
async function icons(folder: string): Promise<Record<string, string>> {
  const names = (await readdir(folder)).filter((name) => name.endsWith('.svg')).sort();

  return Object.fromEntries(
    await Promise.all(
      names.map(async (name) => [name, await readFile(resolve(folder, name), 'utf8')]),
    ),
  );
}

// The extension loads its icons from its public folder, not from the shared UI assets.
test('the extension icons are copies of the shared UI icons', async () => {
  expect(await icons(EXTENSION)).toEqual(await icons(SHARED));
});
