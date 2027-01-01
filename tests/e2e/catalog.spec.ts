import { expect, test, type BrowserContext } from '@playwright/test';
import {
  emptySnapshot,
  Category,
  CatalogMatchJobState,
  CatalogMatchOutcome,
  Granularity,
  Status,
  type CatalogMatchJob,
  type CatalogRecord,
  type Entry,
  type Genre,
} from '../../packages/contracts/src/index';
import { cardAction } from './fixtures/library';
import { choose } from './fixtures/select';

const timestamp = '2026-11-14T00:00:00.000Z';
const catalogId = 'ab13b77a-a016-4fe7-a0d8-25c1119af301';
const manualId = 'ab13b77a-a016-4fe7-a0d8-25c1119af302';

/** Builds a fixed UUID for fixture entries and catalog items. Storage accepts only UUIDs. */
function fixtureId(group: number, index: number): string {
  return `ab13b77a-a016-4fe7-a0d${group}-${String(index).padStart(12, '0')}`;
}

/** Builds a provider-neutral result without a synthetic exact page count. */
function record(title = 'Catalog title'): CatalogRecord {
  return {
    schemaVersion: 1,
    catalogId,
    category: Category.Films,
    granularity: Granularity.Film,
    snapshot: {
      ...emptySnapshot(),
      titles: { en: title },
    },
  };
}

/** Creates realistic saved private data for identity and merge assertions. */
function saved(entryId = manualId, catalog: string | null = null): Entry {
  return {
    schemaVersion: 1,
    entryId,
    catalogId: catalog,
    category: Category.Films,
    userTitle: 'Catalog title',
    status: Status.Process,
    rating: 9,
    progress: 12,
    comment: 'Keep private notes',
    sources: [
      {
        originalUrl: `https://watch.test/${entryId}`,
        normalizedUrl: `https://watch.test/${entryId}`,
        policyVersion: 'generic-v1',
      },
    ],
    snapshot: record().snapshot,
    createdAt: timestamp,
    updatedAt: timestamp,
    serverVersion: '1',
    deleted: false,
  };
}

/** Intercepts only the API boundary while exercising the actual shared website UI and adapters. */
async function backend(context: BrowserContext, initial: Entry[] = []) {
  const state = {
    entries: initial,
    records: null as CatalogRecord[] | null,
    ordering: ['year-desc'],
    searchOrdering: [] as string[],
    searches: [] as URL[],
    /** Counts the entries that replication created on the server. */
    saves: 0,
    /** Replication pushes fail with a server error. */
    failSave: false,
    /** Replication pushes wait for this promise before the server handles them. */
    hold: null as Promise<void> | null,
    conflictOnce: false,
    reads: 0,
    lostCreateResponse: false,
    failSearch: false,
    holdCapabilities: null as Promise<void> | null,
    holdSearch: null as Promise<void> | null,
    matchJobs: [] as CatalogMatchJob[],
    genres: [] as Genre[],
    /** The server revision of the library. Each accepted change gets the next revision. */
    revision: 1,
    changed: new Map<string, number>(initial.map((entry) => [entry.entryId, 1])),
  };
  /** Stores a server change with the next library revision. */
  const store = (entry: Entry) => {
    state.revision += 1;
    state.changed.set(entry.entryId, state.revision);
    state.entries = [...state.entries.filter((item) => item.entryId !== entry.entryId), entry];
  };
  await context.route('http://127.0.0.1:3001/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const headers = {
      'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'X-Filecab-Request,X-Filecab-Owner,Content-Type',
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    };
    const json = (body: unknown, status = 200) => route.fulfill({ headers, status, json: body });

    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });

    if (url.pathname.endsWith('/auth/me'))
      return json({ schemaVersion: 1, ownerId: '0f1e2d3c-0000-4000-8000-000000000007' });

    if (url.pathname.endsWith('/catalog/capabilities')) {
      await state.holdCapabilities;

      return json({
        schemaVersion: 1,
        defaults: { films: 'fixture', tv: 'fixture', anime: 'fixture' },
        providers: [
          {
            provider: 'fixture',
            categories: ['films', 'tv', 'anime'],
            operations: ['search'],
            filters: ['year'],
            searchFilters: [],
            ordering: state.ordering,
            searchOrdering: state.searchOrdering,
            languages: ['en', 'ru'],
            referenceSources: [],
            browse: true,
          },
        ],
      });
    }

    if (url.pathname.endsWith('/catalog/genres'))
      return json({ schemaVersion: 1, genres: state.genres });

    if (url.pathname.endsWith('/catalog/search')) {
      state.searches.push(url);
      await state.holdSearch;

      if (state.failSearch) return json({ code: 'PROVIDER_UNAVAILABLE' }, 503);

      const query = url.searchParams.get('query') ?? '';

      if (query === 'older') await new Promise((resolve) => setTimeout(resolve, 700));

      return json({
        schemaVersion: 1,
        locale: url.searchParams.get('locale'),
        page: Number(url.searchParams.get('page')),
        results: state.records ?? [record(query || 'Catalog title')],
        hasMore: url.searchParams.get('page') === '1',
      });
    }

    if (url.pathname.endsWith('/library/catalog-match'))
      return json({ schemaVersion: 1, jobs: state.matchJobs });

    if (url.pathname.endsWith('/replication/pull')) {
      const input = route.request().postDataJSON();
      const since = Number(input.checkpoint?.cursor ?? 0);
      const documents = state.entries
        .filter((entry) => (state.changed.get(entry.entryId) ?? 0) > since)
        .sort((a, b) => state.changed.get(a.entryId)! - state.changed.get(b.entryId)!)
        .slice(0, input.limit);
      const last = documents.at(-1);

      return json({
        schemaVersion: 1,
        documents,
        checkpoint: {
          cursor: String(last ? state.changed.get(last.entryId) : since),
          entryId: last?.entryId ?? null,
        },
        hasMore: false,
      });
    }

    if (url.pathname.endsWith('/replication/push')) {
      await state.hold;

      if (state.failSave) return json({ code: 'SERVICE_UNAVAILABLE' }, 503);

      const input = route.request().postDataJSON();
      const conflicts: unknown[] = [];

      for (const { assumedMaster, proposed } of input.rows as {
        assumedMaster: Entry | null;
        proposed: Entry;
      }[]) {
        const current = state.entries.find((entry) => entry.entryId === proposed.entryId);

        if (state.conflictOnce && current) {
          state.conflictOnce = false;
          store({ ...current, serverVersion: String(Number(current.serverVersion) + 1) });
          conflicts.push({
            entryId: current.entryId,
            reason: 'VERSION',
            serverDocument: state.entries.at(-1),
          });
          continue;
        }

        if (current && assumedMaster?.serverVersion !== current.serverVersion) {
          conflicts.push({ entryId: current.entryId, reason: 'VERSION', serverDocument: current });
          continue;
        }

        if (!current) state.saves += 1;

        store({
          ...proposed,
          snapshot: proposed.snapshot ?? current?.snapshot ?? record().snapshot,
          serverVersion: String(Number(current?.serverVersion ?? 0) + 1),
        });
      }

      // The server stores the rows, but the response never reaches the client.
      if (state.lostCreateResponse) {
        state.lostCreateResponse = false;

        return route.abort('failed');
      }

      return json({ schemaVersion: 1, conflicts });
    }

    if (url.pathname.endsWith('/library')) {
      state.reads += 1;

      return json({
        schemaVersion: 1,
        revision: String(state.revision),
        entries: state.entries.filter((entry) => !entry.deleted),
      });
    }

    return json({}, 404);
  });

  return state;
}

test('website editor saves on the device, removes the link, deletes with Undo and uploads each change', async ({
  page,
  context,
}) => {
  const state = await backend(context, [saved()]);
  await page.goto('/library/films');
  await expect(page.locator('.library-card__title:visible')).toHaveText('Catalog title');
  const card = page.locator('.library-card:visible').first();
  await expect(card.locator('summary')).toHaveCount(0);
  const trash = card.getByRole('button', { name: 'Delete', exact: true });
  await expect(trash.locator('[data-icon="trash"]')).toBeVisible();
  await card.locator('.library-card__artwork').click();
  const editor = page.getByRole('dialog', { name: 'Edit entry', exact: true });
  await expect(
    editor
      .getByRole('group', { name: 'Status', exact: true })
      .getByRole('button', { pressed: true }),
  ).toHaveText('Watching');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await expect(page.getByText('Episode total unknown')).toBeVisible();
  // A click on the pressed score clears the rating.
  const score = editor
    .getByRole('group', { name: 'Rating', exact: true })
    .getByRole('button', { name: '9', exact: true });
  await expect(score).toHaveAttribute('aria-pressed', 'true');
  await score.click();
  await expect(score).toHaveAttribute('aria-pressed', 'false');
  await expect(editor.getByText('Unrated', { exact: true })).toBeVisible();
  await expect(save).toBeEnabled();
  expect(state.entries[0].rating).toBe(9);
  await page.getByLabel('Comment', { exact: true }).fill('Changed on the website');
  await save.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect
    .poll(() => state.entries[0])
    .toMatchObject({ comment: 'Changed on the website', rating: 0, serverVersion: '2' });
  // Saves, deletes and Undo write the device library. Replication uploads them without a read.
  const readsAfterSave = state.reads;
  await card.getByRole('button', { name: 'Edit', exact: true }).press('Enter');
  await expect(page.getByRole('link', { name: `https://watch.test/${manualId}` })).toBeVisible();
  await page.getByRole('button', { name: 'Remove link', exact: true }).click();
  await expect(page.getByText('No link', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => state.entries[0].sources).toEqual([]);
  await cardAction(page, 'Delete');
  await expect(page.getByRole('status').filter({ hasText: 'Deleted:' })).toHaveText(
    /Deleted: Catalog title/,
  );
  await expect(page.locator('.library-card:visible')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.library-card__title:visible')).toHaveText('Catalog title');
  await expect.poll(() => state.entries[0]).toMatchObject({ deleted: false, sources: [] });
  await page.waitForTimeout(300);
  expect(state.reads).toBe(readsAfterSave);
});

test('a server conflict keeps the server copy and the rejected edit for review in Settings', async ({
  page,
  context,
}) => {
  const state = await backend(context, [saved()]);
  await page.goto('/library/films');
  const card = page.locator('.library-card:visible').first();
  await card.locator('.library-card__artwork').click();
  const editor = page.getByRole('dialog', { name: 'Edit entry', exact: true });
  await editor.getByLabel('Comment', { exact: true }).fill('Rejected by the server');
  state.conflictOnce = true;
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect
    .poll(() => state.entries[0])
    .toMatchObject({
      comment: 'Keep private notes',
      serverVersion: '2',
    });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByText('1 saved edit needs review.')).toBeVisible();
  await page.getByText('Rejected local edit:', { exact: false }).click();
  await page.getByRole('button', { name: 'Reapply this saved edit', exact: true }).click();
  await expect.poll(() => state.entries[0].comment).toBe('Rejected by the server');
});

test('website changes save on the device at once and upload after the server answers or recovers', async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
  const state = await backend(context, [saved()]);
  await page.goto('/library/films');
  const card = page.locator('.library-card:visible').first();
  const trigger = card.getByRole('button', { name: 'Rating', exact: true });
  const picker = page.getByRole('dialog', { name: 'Your rating', exact: true });
  await expect(trigger).toHaveText('9 / 10');
  let release = () => {};
  state.hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await trigger.click();
  await picker.getByRole('button', { name: '8', exact: true }).click();
  await expect(trigger).toHaveText('8 / 10');
  await trigger.click();
  await picker.getByRole('button', { name: '7', exact: true }).click();
  await expect(trigger).toHaveText('7 / 10');
  expect(state.entries[0].rating).toBe(9);
  state.hold = null;
  release();
  await expect.poll(() => state.entries[0].rating).toBe(7);
  await expect(trigger).toHaveText('7 / 10');

  // A failed upload keeps the saved change on the device and retries it.
  state.failSave = true;
  await card.locator('.library-card__artwork').click();
  const editor = page.getByRole('dialog', { name: 'Edit entry', exact: true });
  await editor.getByLabel('Comment', { exact: true }).fill('Kept after a failure');
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(state.entries[0].comment).toBe('Keep private notes');
  state.failSave = false;
  await expect
    .poll(() => state.entries[0].comment, { timeout: 30000 })
    .toBe('Kept after a failure');
});

test('entry editor stacks its fields and keeps actions visible in a short viewport', async ({
  page,
  context,
}) => {
  await backend(context, [saved()]);
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto('/library/films');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit entry', exact: true });
  await expect(dialog.getByRole('textbox', { name: 'Title', exact: true })).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Status', exact: true })).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Rating', exact: true })).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Progress', exact: true })).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: 'Category' })).toHaveCount(0);
  await expect(dialog.getByText('Films', { exact: true })).toBeVisible();
  // The progress is next to the poster, above Status. The mobile editor keeps it below Rating.
  const box = async (name: string, role: 'group' | 'textbox') =>
    (await dialog.getByRole(role, { name, exact: true }).boundingBox())!;
  // The dialog can still move while it opens, so the positions are read until they settle.
  await expect
    .poll(async () => {
      const poster = (await dialog.locator('.workspace-editor__poster').boundingBox())!;
      const progress = await box('Progress', 'textbox');

      return progress.x > poster.x + poster.width && progress.y < (await box('Status', 'group')).y;
    })
    .toBe(true);

  // The mobile layout shows the editor on the full screen.
  await page.setViewportSize({ width: 360, height: 320 });
  await expect
    .poll(async () => (await box('Progress', 'textbox')).y > (await box('Rating', 'group')).y)
    .toBe(true);
  const save = dialog.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeInViewport({ ratio: 1 });
  const comment = dialog.getByRole('textbox', { name: 'Comment', exact: true });
  await comment.scrollIntoViewIfNeeded();
  await expect(comment).toBeInViewport({ ratio: 1 });
  await expect(save).toBeInViewport({ ratio: 1 });
});

test('catalog skeletons cover the initial capabilities request and the first result page', async ({
  page,
  context,
}) => {
  const state = await backend(context);
  let releaseCapabilities!: () => void;
  let releaseSearch!: () => void;
  state.holdCapabilities = new Promise<void>((resolve) => {
    releaseCapabilities = resolve;
  });
  state.holdSearch = new Promise<void>((resolve) => {
    releaseSearch = resolve;
  });
  try {
    await page.goto('/catalog/films');
    const skeleton = page.locator('.catalog-page .catalog-skeleton').first();
    await expect(skeleton).toBeVisible();
    expect(state.searches).toHaveLength(0);

    releaseCapabilities();
    await expect.poll(() => state.searches.length).toBe(1);
    await expect(skeleton).toBeVisible();

    releaseSearch();
    await expect(page.locator('.catalog-page .library-card__title:visible')).toHaveText(
      'Catalog title',
    );
    await expect(skeleton).toHaveCount(0);
  } finally {
    releaseCapabilities();
    releaseSearch();
  }
});

test('catalog debounce, late responses, errors and hasMore retain the latest search', async ({
  page,
  context,
}) => {
  const state = await backend(context);
  await page.goto('/catalog/films');
  await expect(page.locator('.library-card__title:visible')).toHaveText('Catalog title');
  const query = page.getByRole('searchbox', { name: 'Search catalog' });
  const baseline = state.searches.length;
  await query.fill('a');
  await query.fill('ab');
  await page.waitForTimeout(100);
  expect(state.searches).toHaveLength(baseline);
  await query.fill('older');
  await expect
    .poll(() => state.searches.some((url) => url.searchParams.get('query') === 'older'))
    .toBe(true);
  await query.fill('newest');
  await expect(page.locator('.library-card__title:visible')).toHaveText('newest');
  await page.waitForTimeout(800);
  await expect(page.locator('.library-card__title:visible')).toHaveText('newest');
  await expect(page.getByRole('button', { name: 'Last page' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(page.locator('.catalog-page .library-browser__pagination')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous page', exact: true })).toBeDisabled();
  await expect.poll(() => state.searches.at(-1)?.searchParams.get('page')).toBe('2');
  await expect(page.getByRole('button', { name: 'Next page', exact: true })).toBeDisabled();
  state.failSearch = true;
  await query.fill('failure');
  await expect(page.getByRole('alert')).toContainText('Can’t load data');
  await expect(query).toHaveValue('failure');
  state.failSearch = false;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.locator('.library-card__title:visible')).toHaveText('failure');
});

test('selecting a result prepares an unsaved editor, changes the status and saves only after Save', async ({
  page,
  context,
}) => {
  const state = await backend(context);
  const result = record();
  result.snapshot.titles.ru = 'Название';
  result.snapshot.titles.ja = '作品名';
  state.records = [result];
  await page.goto('/catalog/films');
  const card = page.locator('.catalog-page .library-card');
  await expect(card).toBeVisible();
  await expect(card.locator('summary')).toHaveCount(0);
  // The card opens the editor only after the local library opens and enables Add.
  await expect(card.getByRole('button', { name: 'Add title', exact: true })).toBeEnabled();
  await card.locator('.library-card__artwork').click();
  const editor = page.getByRole('dialog', { name: 'Add title' });
  // A catalog draft shows the catalog title as read-only text, without a Title field.
  const title = editor.getByText('Catalog title', { exact: true });
  await expect(title).toBeVisible();
  await expect(editor.getByLabel('Title', { exact: true })).toHaveCount(0);
  await title.hover();
  const titles = page.getByRole('tooltip');
  await expect(titles.getByText('en: Catalog title', { exact: true })).toBeVisible();
  await expect(titles.getByText('ru: Название', { exact: true })).toBeVisible();
  await expect(titles.getByText('ja: 作品名', { exact: true })).toBeVisible();
  // The editor shows each status as a chip, with No status to clear the status.
  const status = editor.getByRole('group', { name: 'Status', exact: true });
  await status.hover();
  await expect(titles).toBeHidden();
  await expect(status.getByRole('button', { pressed: true })).toHaveText('Planned');
  await expect(editor.getByText('Viewing link')).toHaveCount(0);
  expect(state.saves).toBe(0);
  await editor.getByLabel('Progress', { exact: true }).fill('3');
  await expect(status.getByRole('button')).toHaveText([
    'No status',
    'Planned',
    'Watching',
    'Watched',
    'Dropped',
    'Hidden',
  ]);
  await status.getByRole('button', { name: 'Watching', exact: true }).click();
  await expect(status.getByRole('button', { pressed: true })).toHaveText('Watching');
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => state.entries).toHaveLength(1);
  expect(state.entries[0]).toMatchObject({ status: Status.Process, progress: 3, sources: [] });
});

test('an editor score marks a planned title as watched and Clear restores the draft', async ({
  page,
  context,
}) => {
  const entry = { ...saved(), status: Status.Planned, rating: 0, progress: 3 };
  entry.snapshot = { ...entry.snapshot, episodeCount: 12 };
  const state = await backend(context, [entry]);
  await page.goto('/library/films');
  await page.locator('.library-card:visible .library-card__artwork').click();
  const editor = page.getByRole('dialog', { name: 'Edit entry', exact: true });
  const status = editor
    .getByRole('group', { name: 'Status', exact: true })
    .getByRole('button', { pressed: true });
  const progress = editor.getByRole('textbox', { name: 'Progress' });
  const score = editor
    .getByRole('group', { name: 'Rating', exact: true })
    .getByRole('button', { name: '8', exact: true });
  await expect(status).toHaveText('Planned');
  await score.click();
  await expect(status).toHaveText('Watched');
  await expect(progress).toHaveValue('12');
  // The second click clears the score, so a mistaken click loses nothing.
  await score.click();
  await expect(status).toHaveText('Planned');
  await expect(progress).toHaveValue('3');
  await score.click();
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(() => state.entries[0])
    .toMatchObject({ rating: 8, status: Status.Complete, progress: 12 });
});

test('direct Add saves on the device, switches the result to personal rating controls and uploads after a failure', async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
  const state = await backend(context);
  state.failSave = true;
  await page.goto('/catalog/films');
  const card = page.locator('.catalog-page .library-card');
  await card.getByRole('button', { name: 'Add title', exact: true }).click();
  await expect(card.getByLabel('Rating', { exact: true })).toHaveText('Unrated');
  await expect(card.getByRole('button', { name: 'Add title', exact: true })).toHaveCount(0);
  await expect(card.locator('.library-card__title')).toHaveText('Catalog title');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(state.entries).toHaveLength(0);
  state.failSave = false;
  await expect.poll(() => state.entries, { timeout: 30000 }).toHaveLength(1);
  expect(state.entries[0]).toMatchObject({ status: Status.Planned, rating: 0, progress: 0 });
  await card.getByLabel('Rating', { exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Your rating', exact: true });
  await picker.getByRole('button', { name: '8', exact: true }).click();
  await expect(picker).toHaveCount(0);
  await expect(card.getByLabel('Rating', { exact: true })).toHaveText('8 / 10');
  // A score on a planned title also marks it as watched.
  await expect(card.getByRole('combobox', { name: 'Status' })).toContainText('Watched');
  await expect.poll(() => state.entries[0]).toMatchObject({ rating: 8, status: Status.Complete });
  expect(state.entries).toHaveLength(1);
});

test('a saved catalog result can be deleted and restored in place', async ({ page, context }) => {
  const state = await backend(context);
  await page.goto('/catalog/films');
  const card = page.locator('.catalog-page .library-card');
  const trash = card.getByRole('button', { name: 'Delete', exact: true });
  const add = card.getByRole('button', { name: 'Add title', exact: true });
  await expect(trash).toHaveCount(0);
  await add.click();
  await expect(trash.locator('[data-icon="trash"]')).toBeVisible();
  // The card shows each change before the server stores it.
  await expect.poll(() => state.entries).toHaveLength(1);
  const entryId = state.entries[0].entryId;
  await trash.click();
  await expect(add).toBeVisible();
  await expect(trash).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => state.entries[0].deleted).toBe(true);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(trash).toBeVisible();
  await expect(add).toHaveCount(0);
  await expect.poll(() => state.entries[0]).toMatchObject({ entryId, deleted: false });
  await trash.click();
  await add.click();
  await expect(trash).toBeVisible();
  const active = () => state.entries.filter((entry) => !entry.deleted);
  await expect.poll(() => active().map((entry) => entry.entryId === entryId)).toEqual([false]);
});

test('manual-to-saved catalog merge requires preview, keeps the manual UUID and the latest link', async ({
  page,
  context,
}) => {
  const manual = { ...saved(), userTitle: 'Manual title', snapshot: emptySnapshot() };
  const donor = {
    ...saved('ab13b77a-a016-4fe7-a0d8-25c1119af303', catalogId),
    userTitle: 'Other title',
    comment: 'Other note',
    updatedAt: '2026-11-15T00:00:00.000Z',
  };
  const state = await backend(context, [manual, donor]);
  await page.goto('/library/films');
  const manualCard = page.locator('.library-card:visible').filter({ hasText: manual.userTitle });
  await manualCard.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Find catalog title' }).click();
  await page.getByRole('button', { name: 'Associate this title' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const preview = page.getByRole('region', { name: 'Association preview' });
  await expect(preview).toBeVisible();
  await expect(preview.getByText(donor.sources[0]!.originalUrl).first()).toBeVisible();
  await page.getByRole('button', { name: 'Confirm association' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // The merge runs on the device. Replication uploads the survivor and the deleted donor.
  const active = () => state.entries.filter((entry) => !entry.deleted);
  await expect.poll(() => active().length).toBe(1);
  await expect
    .poll(() => state.entries.find((entry) => entry.entryId === donor.entryId)?.deleted)
    .toBe(true);
  // The survivor can upload in a later push than the donor tombstone.
  await expect
    .poll(() => active()[0])
    .toMatchObject({
      entryId: manual.entryId,
      createdAt: manual.createdAt,
      comment: manual.comment,
      progress: 12,
      rating: 9,
      catalogId,
      sources: donor.sources,
    });
});

test('a catalog data item opens a dialog that links the entry through the editor', async ({
  page,
  context,
}, testInfo) => {
  const manual = { ...saved(), userTitle: 'Двойник', snapshot: emptySnapshot() };
  const state = await backend(context, [manual]);
  const result = record('Двойник');
  result.snapshot.posterUrl = 'https://posters.test/match.svg';
  result.snapshot.descriptions = {
    en: 'A catalog description longer than the card. '.repeat(20).trim(),
  };
  state.records = [result];
  await context.route(result.snapshot.posterUrl, (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="#7297dd"/></svg>',
    }),
  );
  state.matchJobs = [
    {
      jobId: 'job-1',
      provider: 'kinopoisk',
      state: CatalogMatchJobState.Succeeded,
      progress: { done: 1, total: 1 },
      counts: { [CatalogMatchOutcome.Ambiguous]: 1 },
      items: [
        { entryId: manual.entryId, title: 'Двойник', outcome: CatalogMatchOutcome.Ambiguous },
      ],
      pause: null,
      resumeAt: null,
      createdAt: timestamp,
      finishedAt: timestamp,
    },
  ];
  await page.goto('/settings');
  const item = page.getByRole('button', { name: 'Двойник', exact: true });
  await item.click();
  const dialog = page.getByRole('dialog', { name: 'Link a catalog title' });
  const header = dialog.locator('.fc-dialog__header');
  const search = header.getByRole('searchbox');
  const deleteEntry = header.getByRole('button', { name: 'Delete library entry' });
  await expect(deleteEntry).toBeVisible();
  // The dialog searches the catalog for the entry title.
  await expect(search).toHaveValue('Двойник');
  await expect.poll(() => state.searches.at(-1)?.searchParams.get('query')).toBe('Двойник');
  // The first results move the focus to the first Link, not to the search field.
  const link = dialog.getByRole('button', { name: 'Link', exact: true });
  await expect(link).toBeFocused();
  await header.getByRole('button', { name: 'Clear search' }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await search.fill('Двойник');
  await expect(link).toBeVisible();
  // Later results keep the focus in the search field.
  await expect(search).toBeFocused();
  const grid = dialog.locator('.title-results--grid');
  const poster = grid.locator('.library-card__poster');
  await expect(poster).toHaveJSProperty('naturalWidth', 400);
  // The link dialog uses the shared card with the year and category, the description and Link.
  const dialogCard = grid.locator('.library-card');
  await expect(dialogCard.locator('.library-card__year')).toContainText('Films');
  await expect(dialogCard.locator('.library-card__description')).toContainText(
    'A catalog description',
  );
  await expect(dialogCard.getByRole('button', { name: 'Details' })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('link-dialog-cards.png') });
  await header.getByRole('button', { name: 'Close dialog' }).click();
  await expect(dialog).toHaveCount(0);
  await item.click();
  await dialog.getByRole('button', { name: 'Link', exact: true }).click();
  // The shared editor replaces the dialog. Save links at once, without a preview step.
  await expect(dialog).toHaveCount(0);
  // The editor shows the poster of the catalog title, not the empty one of the manual entry.
  await expect(page.locator('.workspace-editor__poster-image')).toHaveJSProperty(
    'naturalWidth',
    400,
  );
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Association preview' })).toHaveCount(0);
  await expect.poll(() => state.entries[0]).toMatchObject({ entryId: manual.entryId, catalogId });
  // A linked entry leaves the list.
  await expect(item).toHaveCount(0);
});

test('the catalog data dialog deletes the title with Undo', async ({ page, context }, testInfo) => {
  const manual = { ...saved(), userTitle: 'Мусор', snapshot: emptySnapshot() };
  const state = await backend(context, [manual]);
  state.matchJobs = [
    {
      jobId: 'job-1',
      provider: 'kinopoisk',
      state: CatalogMatchJobState.Succeeded,
      progress: { done: 1, total: 1 },
      counts: { [CatalogMatchOutcome.NotFound]: 1 },
      items: [{ entryId: manual.entryId, title: 'Мусор', outcome: CatalogMatchOutcome.NotFound }],
      pause: null,
      resumeAt: null,
      createdAt: timestamp,
      finishedAt: timestamp,
    },
  ];
  // The search finds nothing. A tablet shows the dialog on the full window.
  state.records = [];
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/settings');
  const item = page.getByRole('button', { name: /^Мусор: not found in the catalog/ });
  await item.click();
  const dialog = page.getByRole('dialog', { name: 'Link a catalog title' });
  // Without results, the dialog keeps the focus, so a touch screen opens no keyboard.
  await expect(dialog.getByText('No catalog titles found.')).toBeVisible();
  await expect(dialog).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath('link-dialog-tablet.png') });
  await dialog
    .locator('.fc-dialog__header')
    .getByRole('button', { name: 'Delete library entry' })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => state.entries[0]!.deleted).toBe(true);
  await expect(item).toHaveCount(0);
  // Undo restores the entry, and the item can be resolved again.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(item).toBeVisible();
  await expect.poll(() => state.entries[0]!.deleted).toBe(false);
});

test('a lost create response and duplicate submit do not create duplicate entries', async ({
  page,
  context,
}) => {
  const state = await backend(context);
  await page.goto('/catalog/films');
  state.lostCreateResponse = true;
  await page
    .getByRole('button', { name: 'Add title', exact: true })
    .evaluate<void, void, HTMLButtonElement>((button) => {
      button.click();
      button.click();
    });
  await expect(page.locator('.catalog-page .fc-rating-picker__trigger')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => state.entries).toHaveLength(1);
  await page.waitForTimeout(500);
  expect(state.saves).toBe(1);
  expect(state.entries).toHaveLength(1);
  // A film has no episodes, so its saved card has no progress control.
  await expect(page.locator('.catalog-page .progress-control__row')).toHaveCount(0);
});

test('search omits removed controls and ignores their saved URL parameters', async ({
  page,
  context,
}) => {
  const state = await backend(context);
  await page.goto(
    '/catalog/films?provider=obsolete&season=winter&myAnimeListId=12&providerRating=9',
  );
  await expect(page.locator('.library-card__title:visible')).toHaveText('Catalog title');
  for (const label of ['Provider', 'Release season', 'MyAnimeList ID', 'Provider rating']) {
    await expect(page.getByLabel(label, { exact: true })).toHaveCount(0);
  }
  const request = state.searches.at(-1)!;
  expect(request.searchParams.has('provider')).toBe(false);
  expect(request.searchParams.has('filters')).toBe(false);
  await expect(page.locator('.catalog-page .library-browser__search-input')).toBeVisible();
});

test('library and catalog cards share progress, status and category view controls', async ({
  page,
  context,
}, testInfo) => {
  await page.setViewportSize({ width: 1660, height: 950 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const entries = Array.from({ length: 9 }, (_, index) => ({
    ...saved(fixtureId(1, index), fixtureId(2, index)),
    // TV series track episodes. Films have no progress control.
    category: Category.Tv,
    userTitle: [
      'Frieren: Beyond Journey’s End',
      'Delicious in Dungeon',
      'Jujutsu Kaisen',
      'Violet Evergarden',
      'Spy x Family',
      'A Silent Voice',
      'Steins;Gate',
      'Mob Psycho 100',
      'Terror in Resonance',
    ][index],
    snapshot: { ...record().snapshot, year: 2023, episodeCount: 28 },
  }));
  const state = await backend(context, entries);
  state.records = entries.map((entry) => ({
    ...record(),
    category: Category.Tv,
    catalogId: entry.catalogId!,
    snapshot: entry.snapshot,
  }));
  await page.goto('/library/tv');
  await expect(page.locator('.library-card:visible')).toHaveCount(9);
  await page.screenshot({ path: testInfo.outputPath('library-cards.png') });
  await page.goto('/catalog/tv');
  await expect(page.locator('.library-card:visible')).toHaveCount(9);
  const firstCard = page.locator('.library-card:visible').first();
  await expect(firstCard.locator('.progress-control__row')).toContainText('/ 28');
  await expect(page.locator('.progress-control__count:visible').first()).toHaveValue('12');
  // A click on the progress bar sets the episode at the click position and saves it.
  const track = page.locator('.progress-control__track:visible').first();
  const trackBox = await track.boundingBox();
  await track.click({ position: { x: trackBox!.width * 0.75, y: trackBox!.height / 2 } });
  await expect(page.locator('.progress-control__count:visible').first()).toHaveValue('21');
  await expect.poll(() => state.entries.find((entry) => entry.progress === 21)).toBeTruthy();
  // A drag shows each episode under the pointer and saves once, on release.
  const count = page.locator('.progress-control__count:visible').first();
  const middle = trackBox!.y + trackBox!.height / 2;
  await page.mouse.move(trackBox!.x + trackBox!.width * 0.25, middle);
  await page.mouse.down();
  await expect(count).toHaveValue('7');
  await page.mouse.move(trackBox!.x + trackBox!.width * 0.5, middle, { steps: 4 });
  await expect(count).toHaveValue('14');
  expect(state.entries.some((entry) => entry.progress === 7 || entry.progress === 14)).toBe(false);
  // The end of the bar and the area after it select the total.
  await page.mouse.move(trackBox!.x + trackBox!.width - 4, middle, { steps: 4 });
  await expect(count).toHaveValue('28');
  await page.mouse.up();
  await expect.poll(() => state.entries.find((entry) => entry.progress === 28)).toBeTruthy();
  expect(state.entries.some((entry) => entry.progress === 7 || entry.progress === 14)).toBe(false);
  await track.click({ position: { x: trackBox!.width * 0.75, y: trackBox!.height / 2 } });
  await expect(count).toHaveValue('21');
  // The card status uses the shared status dropdown and saves at once.
  await choose(page, 'Status', 'Dropped', firstCard);
  await expect(firstCard.getByRole('combobox', { name: 'Status' })).toContainText('Dropped');
  await expect.poll(() => state.entries.some((entry) => entry.status === Status.Drop)).toBe(true);
  // Watched fills the progress to the total and hides the progress control of the card.
  await choose(page, 'Status', 'Watched', firstCard);
  await expect(firstCard.getByRole('textbox', { name: 'Progress' })).toHaveCount(0);
  await expect
    .poll(() =>
      state.entries.some((entry) => entry.status === Status.Complete && entry.progress === 28),
    )
    .toBe(true);
  await page.screenshot({ path: testInfo.outputPath('catalog-cards.png') });
  await page.getByRole('button', { name: 'List view', exact: true }).click();
  await expect(page.locator('.title-results:visible')).toHaveClass(/title-results--list/);
  await firstCard.locator('.library-card__year').click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('catalog shows a bottom Add button, hides unknown years and averages provider scores', async ({
  page,
  context,
}) => {
  const state = await backend(context);
  const provenance = { source: 'fixture', retrievedAt: timestamp, verified: true };
  const result = record();
  result.snapshot.providerRatings = [
    { value: 80, scale: 100, provenance },
    { value: 6, scale: 10, provenance },
    { value: 0, scale: 10, provenance },
  ];
  state.records = [result];
  await page.goto('/catalog/films');
  const card = page.locator('.catalog-page .library-card');
  await expect(card.getByTitle('Approximate provider rating')).toHaveText('≈ 7 / 10');
  await expect(card.locator('.library-card__year')).toHaveCount(0);
  await expect(card.locator('.library-card__primary-action')).toHaveText('Add title');
  await expect(card.locator('.progress-control')).toHaveCount(0);
  await card.getByRole('button', { name: 'Add title', exact: true }).click();
  await expect(card.getByLabel('Rating', { exact: true })).toHaveText('Unrated');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => state.saves).toBe(1);
});

test('a linked entry shows the catalog title in the interface language and the editor shows it and the description read-only', async ({
  page,
  context,
}) => {
  const entry = {
    ...saved(manualId, catalogId),
    // An earlier save stored the Russian title as the user title.
    userTitle: 'Фрирен',
    snapshot: {
      ...emptySnapshot(),
      titles: { en: 'Frieren', ru: 'Фрирен' },
      descriptions: { en: 'An elf mage outlives her party.' },
    },
  };
  await backend(context, [entry]);
  await page.goto('/library/films');
  const card = page.locator('.library-card:visible');
  await expect(card.locator('.library-card__title')).toHaveText('Frieren');
  await card.getByRole('button', { name: 'Edit', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit entry' });
  const title = editor.getByText('Frieren', { exact: true });
  await expect(title).toBeVisible();
  await editor.getByRole('button', { name: 'Close', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(title).toBeFocused();
  await expect(page.getByRole('tooltip')).toContainText('ru: Фрирен');
  await expect(title).toHaveAccessibleDescription(/ru: Фрирен/);
  await expect(editor.getByLabel('Title', { exact: true })).toHaveCount(0);
  await expect(editor.getByRole('region', { name: 'Description' })).toHaveText(
    /An elf mage outlives her party\./,
  );
  await expect(editor.getByRole('textbox', { name: 'Description' })).toHaveCount(0);
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await choose(page, 'Language', 'Русский');
  await expect(card.locator('.library-card__title')).toHaveText('Фрирен');
  await card.getByRole('button', { name: 'Изменить', exact: true }).click();
  await expect(page.locator('.catalog-title')).toHaveText('Фрирен');
});

test('library list headers sort all rows and stay in sync with pagination controls', async ({
  page,
  context,
}, testInfo) => {
  await page.setViewportSize({ width: 1660, height: 950 });
  await page.emulateMedia({ colorScheme: 'light' });
  const entries = ['Zulu', 'Alpha', 'Bravo'].map((title, index) => ({
    ...saved(fixtureId(1, index), fixtureId(2, index)),
    // A linked entry shows the catalog title, so the sort uses the snapshot titles.
    snapshot: { ...record(title).snapshot, year: 2024 - index, episodeCount: 24 },
  }));
  await backend(context, entries);
  await page.goto('/library/films?view=list');
  const region = page.getByRole('region', { name: 'Library', exact: true });
  const header = region.locator('.title-collection__header');
  await header.getByRole('button', { name: 'Title', exact: true }).click();
  await expect(region.locator('.library-card__title')).toHaveText(['Alpha', 'Bravo', 'Zulu']);
  await expect(region.getByRole('combobox', { name: 'Sort by', exact: true })).toContainText(
    'Title',
  );
  await expect(region.getByRole('combobox', { name: 'Order', exact: true })).toContainText('A–Z');
  await header.getByRole('button', { name: 'Title', exact: true }).click();
  await expect(region.locator('.library-card__title')).toHaveText(['Zulu', 'Bravo', 'Alpha']);
  await expect(region.getByRole('combobox', { name: 'Order', exact: true })).toContainText('Z–A');
  await header.getByRole('button', { name: 'Year', exact: true }).click();
  await expect(region.locator('.library-card__title')).toHaveText(['Bravo', 'Alpha', 'Zulu']);
  await page.screenshot({ path: testInfo.outputPath('library-list-light.png') });
});

test('catalog list headers expose only supported directions and update the provider order', async ({
  page,
  context,
}, testInfo) => {
  const state = await backend(context);
  state.ordering = ['title-asc', 'title-desc', 'year-desc'];
  await page.goto('/catalog/films?view=list');
  const header = page.locator('.catalog-page .title-collection__header');
  await expect(header.getByRole('button', { name: 'Rating', exact: true })).toHaveCount(0);
  await expect(header.getByRole('button', { name: 'Status', exact: true })).toHaveCount(0);
  await expect(
    header.locator('.title-collection__column--year .title-collection__arrows'),
  ).toHaveText('▾');
  await header.getByRole('button', { name: 'Title', exact: true }).click();
  await expect.poll(() => state.searches.at(-1)?.searchParams.get('order')).toBe('title-asc');
  await expect(
    page.locator('.catalog-page').getByRole('combobox', { name: 'Order', exact: true }),
  ).toContainText('A–Z');
  await header.getByRole('button', { name: 'Title', exact: true }).click();
  await expect.poll(() => state.searches.at(-1)?.searchParams.get('order')).toBe('title-desc');
  await header.getByRole('button', { name: 'Year', exact: true }).click();
  await expect.poll(() => state.searches.at(-1)?.searchParams.get('order')).toBe('year-desc');
  await page.screenshot({ path: testInfo.outputPath('catalog-list.png') });
  await page.getByRole('searchbox', { name: 'Search catalog', exact: true }).fill('new query');
  await expect(header.getByRole('button')).toHaveCount(0);
  await expect(header.getByText('Title', { exact: true })).toBeVisible();
});

test('library rating popup selects, highlights, clears and restores focus in grid and list mode', async ({
  page,
  context,
}, testInfo) => {
  const state = await backend(context, [saved(manualId, catalogId)]);
  await page.setViewportSize({ width: 1660, height: 950 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/library/films');
  const card = page.locator('.library-card:visible');
  const trigger = card.getByRole('button', { name: 'Rating', exact: true });
  await expect(trigger).toHaveText('9 / 10');
  await trigger.focus();
  await trigger.press('Enter');
  const picker = page.getByRole('dialog', { name: 'Your rating', exact: true });
  await expect(picker.getByRole('button', { name: '9', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(picker.locator('.fc-rating-picker__score')).toHaveCount(10);
  await picker.getByRole('button', { name: '8', exact: true }).click();
  await expect(picker).toHaveCount(0);
  await expect(trigger).toHaveText('8 / 10');
  await expect(trigger).toBeFocused();
  await expect.poll(() => state.entries[0].rating).toBe(8);
  await trigger.click();
  await expect(picker.getByRole('button', { name: '8', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.screenshot({ path: testInfo.outputPath('library-rating-picker-light.png') });
  await picker.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(trigger).toHaveText('Unrated');
  await expect.poll(() => state.entries[0].rating).toBe(0);
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.locator('.full-page-sidebar__brand').click();
  await expect(picker).toHaveCount(0);
  await expect.poll(() => state.entries[0].rating).toBe(0);
  await page.getByRole('button', { name: 'List view', exact: true }).click();
  await trigger.click();
  await picker.getByRole('button', { name: '7', exact: true }).click();
  await expect(trigger).toHaveText('7 / 10');
  await expect.poll(() => state.entries[0].rating).toBe(7);
});

test('card details cover the grid card and keep list controls available', async ({
  page,
  context,
}) => {
  const entry = saved(manualId, catalogId);
  entry.snapshot.year = 2024;
  entry.snapshot.episodeCount = 24;
  await backend(context, [entry]);
  await page.goto('/library/films');
  const card = page.locator('.library-card:visible');
  const toggle = card.getByRole('button', { name: 'Details' });
  const details = card.locator('.title-details');
  const rating = card.getByRole('button', { name: 'Rating', exact: true });
  await expect(card).toBeVisible();

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(details).toContainText('Catalog title');
  await expect(details).toContainText('2024');
  await expect(details).toContainText('24');
  await expect(details).toContainText('Keep private notes');
  await expect(details.getByRole('link')).toHaveAttribute('href', entry.sources[0].originalUrl);
  await expect(rating).toBeHidden();

  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await expect(rating).toBeVisible();

  await toggle.click();
  await page.getByRole('button', { name: 'List view', exact: true }).click();
  await expect(details).toBeHidden();
  await expect(rating).toBeVisible();
});

test('card details show genre labels from the genre list', async ({ page, context }) => {
  const entry = saved();
  entry.userTitle = 'Delicious in Dungeon';
  entry.comment = '';
  entry.sources = [];
  entry.snapshot.year = 1995;
  entry.snapshot.episodeCount = 1;
  const labels = [
    ['Приключения', 'Adventure'],
    ['Комедия', 'Comedy'],
    ['Фэнтези', 'Fantasy'],
  ];
  entry.snapshot.genres = labels.map((_, index) => `genre-${index}`);
  const state = await backend(context, [entry]);
  // The snapshot keeps only keys. The genre list API supplies the labels.
  state.genres = labels.map(([ru, en], index) => ({
    genreId: `genre-id-${index}`,
    key: `genre-${index}`,
    labels: { ru, en },
  }));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/library/films');
  await page.getByRole('button', { name: 'Details', exact: true }).click();
  const details = page.locator('.title-details');
  await expect(details).toContainText('No description');
  await expect(details.locator('.title-details__genre')).toHaveText(labels.map(([, en]) => en));
});

test('library details open and close for bright, dark, missing and failed posters', async ({
  page,
  context,
}, testInfo) => {
  const posterHost = 'https://posters.test';
  const posters = [
    { title: 'Bright poster', url: `${posterHost}/bright.svg`, color: '#fff' },
    { title: 'Dark poster', url: `${posterHost}/dark.svg`, color: '#121923' },
    { title: 'Missing poster', url: null, color: null },
    { title: 'Failed poster', url: `${posterHost}/failed.svg`, color: null },
  ];
  for (const { url, color } of posters) {
    if (!url) continue;

    await context.route(url, (route) =>
      color
        ? route.fulfill({
            contentType: 'image/svg+xml',
            body: `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="100%" height="100%" fill="${color}"/></svg>`,
          })
        : route.fulfill({ status: 404 }),
    );
  }

  await backend(
    context,
    posters.map(({ title, url }, index) => {
      const entry = saved(fixtureId(3, index));
      entry.userTitle = title;
      entry.snapshot.posterUrl = url;
      entry.snapshot.descriptions = {
        en: 'A synopsis with enough text to scroll. '.repeat(50).trim(),
      };

      return entry;
    }),
  );
  await page.setViewportSize({ width: 1660, height: 950 });
  await page.goto('/library/films');
  const cards = page.locator('.library-card:visible');
  await expect(cards).toHaveCount(posters.length);
  for (const { title, color } of posters) {
    const card = cards.filter({ hasText: title });
    const image = card.locator('.library-card__poster');
    const details = card.locator('.title-details');
    const toggle = card.getByRole('button', { name: 'Details' });

    if (color) {
      await expect(image).toHaveJSProperty('naturalWidth', 400);
    } else {
      await expect(card.locator('.library-card__placeholder')).toBeVisible();
    }

    await toggle.click();
    await expect(details).toBeVisible();
    await expect(card.locator('.library-card__title')).toBeHidden();

    if (color) {
      await expect(image).toBeVisible();
    } else {
      await expect(image).toHaveCount(0);
    }
  }

  await page.screenshot({ path: testInfo.outputPath('expanded-library-posters.png') });
  for (const card of await cards.all()) {
    await card.getByRole('button', { name: 'Details' }).click();
  }

  await expect(page.locator('.title-details')).toHaveCount(0);
});

test('an unsaved catalog card opens Add from its poster and shows Add on mobile', async ({
  page,
  context,
}) => {
  const state = await backend(context);
  const result = record();
  result.snapshot.year = 2023;
  result.snapshot.posterUrl = 'https://posters.test/portrait.svg';
  state.records = [result];
  await context.route('https://posters.test/portrait.svg', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="#7297dd"/><rect y="200" width="400" height="200" fill="#3253ab"/></svg>',
    }),
  );
  await page.setViewportSize({ width: 1662, height: 946 });
  await page.goto('/catalog/films');
  const card = page.locator('.catalog-page .library-card');
  await expect(card).toBeVisible();
  await expect(card.locator('.library-card__poster')).toHaveJSProperty('naturalWidth', 400);
  await card.locator('.library-card__poster').click();
  await expect(page.getByRole('dialog', { name: 'Add title', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');

  // The mobile layout shows the result as the same horizontal card as a library entry.
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileCard = page.locator('.catalog-page .mobile-entry');
  await expect(mobileCard.locator('.library-card__year')).toHaveText('2023');
  await expect(mobileCard.getByRole('button', { name: 'Add title', exact: true })).toBeVisible();
});

test('catalog separates sort field and supported direction and can restore provider order', async ({
  page,
  context,
}) => {
  const state = await backend(context);
  state.ordering = ['year-asc', 'year-desc', 'rating-desc'];
  await page.goto('/catalog/films');
  const catalog = page.locator('.catalog-page');
  const sort = catalog.getByRole('combobox', { name: 'Sort by', exact: true });
  const direction = catalog.getByRole('combobox', { name: 'Order', exact: true });
  await expect(direction).toBeDisabled();
  await sort.click();
  await page.getByRole('option', { name: 'Year', exact: true }).click();
  await expect.poll(() => state.searches.at(-1)?.searchParams.get('order')).toBe('year-asc');
  await direction.click();
  await page.getByRole('option', { name: 'Newest first', exact: true }).click();
  await expect.poll(() => state.searches.at(-1)?.searchParams.get('order')).toBe('year-desc');
  await sort.click();
  await page.getByRole('option', { name: 'Rating', exact: true }).click();
  await expect.poll(() => state.searches.at(-1)?.searchParams.get('order')).toBe('rating-desc');
  await direction.click();
  await expect(page.getByRole('option', { name: 'Lowest first', exact: true })).toHaveCount(0);
  await page.getByRole('option', { name: 'Highest first', exact: true }).click();
  await sort.click();
  await page.getByRole('option', { name: 'Default', exact: true }).click();
  await expect.poll(() => state.searches.at(-1)?.searchParams.has('order')).toBe(false);
  await expect(direction).toBeDisabled();
});

test('catalog loading skeletons match grid and list layouts and keep pagination visible', async ({
  page,
  context,
}) => {
  await backend(context);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1312, height: 610 });
  for (const view of ['grid', 'list']) {
    await page.goto(`/catalog/films?q=older&view=${view}`);

    if (view === 'list') await page.reload();

    // The skeletons fill one page of the selected size.
    const skeletons = page.locator('.catalog-skeleton');
    const size = page.getByRole('combobox', { name: 'Per page', exact: true });
    // The select text also has its arrow, so read the number from it.
    const count = Number((await size.textContent())?.match(/\d+/)?.[0]);
    await expect(skeletons).toHaveCount(count);
    const pagination = page.locator('.catalog-page .library-browser__pagination');
    await expect(pagination).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next page', exact: true })).toBeDisabled();
    await expect(page.locator('.catalog-page .library-card')).toHaveCount(0);
    await expect(page.locator('.catalog-page .library-card__title')).toHaveText('older');
    await expect(skeletons).toHaveCount(0);
  }
});

test('a mobile card uses the shared card without a trash button', async ({
  page,
  context,
}, testInfo) => {
  const entry = saved();
  await backend(context, [entry]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/library/films');
  const card = page.locator('.mobile-entry .library-card');
  await expect(card).toBeVisible();
  // The swipe deletes on mobile, so the card has no trash button. Genres and Details stay.
  await expect(card.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Details', exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('mobile-card.png') });
});

test('the mobile search bar stays above the card buttons that scroll under it', async ({
  page,
  context,
}) => {
  const entries = Array.from({ length: 10 }, (_, index) => ({
    ...saved(`5c0a2b1e-7d43-4a8e-9f10-${String(index).padStart(12, '0')}`),
    userTitle: `Layered title ${index + 1}`,
    createdAt: `2026-10-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
  }));
  await backend(context, entries);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/library/films');
  const search = page.getByRole('searchbox', { name: 'Search your library' });
  const details = page
    .locator('.mobile-entry')
    .nth(1)
    .getByRole('button', { name: 'Details', exact: true });
  const region = page.locator('.title-results-region');
  await expect(details).toBeVisible();
  // Move the Details button under the search field. A scroll down hides the controls, and a
  // short scroll up shows them again.
  const offset = (await details.boundingBox())!.y - (await search.boundingBox())!.y;
  await region.evaluate((element, distance) => element.scrollBy(0, distance + 60), offset);
  await region.evaluate((element) => element.scrollBy(0, -60));
  await expect(page.locator('.results-region__controls')).not.toHaveAttribute('data-hidden');
  const target = (await details.boundingBox())!;
  await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
  await expect(search).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the mobile layout has a tab bar, loads on scroll, filters in a sheet and deletes by swipe and from the editor', async ({
  page,
  context,
}) => {
  const entries = Array.from({ length: 25 }, (_, index) => ({
    ...saved(`ab13b77a-a016-4fe7-a0d8-${String(index).padStart(12, '0')}`),
    userTitle: `Mobile title ${index + 1}`,
    status: index < 5 ? Status.Process : Status.Planned,
    createdAt: `2026-10-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
    snapshot: { ...emptySnapshot(), episodeCount: 24 },
  }));
  await backend(context, entries);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/library/films');
  const tabs = page.getByRole('navigation', { name: 'Main navigation' });
  const items = page.locator('.mobile-entry');
  await expect(tabs.getByRole('button', { name: 'Library' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.locator('.full-page-sidebar')).toHaveCount(0);
  await expect(page.locator('.library-browser__pagination')).toHaveCount(0);

  // The first 20 entries show, and the next ones load at the end of the list.
  await expect(items).toHaveCount(20);
  await expect(page.locator('.results-summary')).toContainText('25 titles');

  // The toolbar and the summary hide on a scroll down and return on a scroll up.
  const controls = page.locator('.results-region__controls');
  const region = page.locator('.title-results-region');
  await region.evaluate((element) => element.scrollBy(0, 600));
  await expect(controls).toHaveAttribute('data-hidden', '');
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).not.toBeInViewport();
  await region.evaluate((element) => element.scrollBy(0, -60));
  await expect(controls).not.toHaveAttribute('data-hidden');
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeInViewport();
  await page.screenshot({ path: 'test-results/mobile-headroom.png' });
  await region.evaluate((element) => element.scrollTo(0, 0));
  await page.getByRole('status', { name: 'Loading more titles…' }).scrollIntoViewIfNeeded();
  await expect(items).toHaveCount(25);
  await expect(page.getByRole('status', { name: 'Loading more titles…' })).toHaveCount(0);

  // The filter sheet counts the matches of its draft and applies it on Show.
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Filters & sort' });
  await page.screenshot({ path: 'test-results/mobile-filters.png' });
  await sheet
    .getByRole('group', { name: 'Status' })
    .getByRole('button', { name: 'Watching' })
    .click();
  await sheet.getByRole('button', { name: 'Show 5 titles', exact: true }).click();
  await expect(items).toHaveCount(5);
  await expect(page.locator('.results-summary')).toContainText('5 titles · Watching');
  await expect(page.locator('.filters-button__badge')).toHaveText('1');

  // A second tap on a status excludes it. A third tap clears it.
  const watching = sheet.getByRole('group', { name: 'Status' }).getByRole('button', {
    name: 'Watching',
  });
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await watching.click();
  await expect(watching).toHaveAttribute('data-state', 'excluded');
  await sheet.getByRole('button', { name: 'Show 20 titles', exact: true }).click();
  await expect(page.locator('.results-summary')).toContainText('20 titles · not Watching');
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await watching.click();
  await watching.click();
  await sheet.getByRole('button', { name: 'Show 5 titles', exact: true }).click();
  await expect(items).toHaveCount(5);

  // A swipe to the left shows Edit and Delete. Delete has Undo.
  const first = items.first();
  await expect(first).toContainText('Mobile title 5');
  const box = (await first.boundingBox())!;
  await page.mouse.move(box.x + box.width - 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 200, box.y + 22, { steps: 8 });
  await page.mouse.up();
  await first.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(items).toHaveCount(4);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(items).toHaveCount(5);

  // The editor fills the screen and deletes from its header.
  await items.first().getByRole('button', { name: 'Edit', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit entry' });
  await expect(editor.getByRole('button', { name: 'Close', exact: true })).toHaveCount(0);
  // The comment field shows at once, 3 lines high, without the Add comment button.
  const comment = editor.getByRole('textbox', { name: 'Comment', exact: true });
  await expect(comment).toHaveAttribute('rows', '3');
  await expect(comment).toHaveAttribute('placeholder', 'Add a note');
  await expect(comment).not.toBeFocused();
  await expect(editor.getByRole('button', { name: 'Add comment' })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/mobile-editor.png' });
  await editor.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(items).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/mobile-library.png' });

  // Settings groups its cards and has the language in Appearance.
  await tabs.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Account & sync' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Language' })).toBeVisible();
  await page.screenshot({ path: 'test-results/mobile-settings.png' });

  // The mobile layout has no list view. A list view URL still shows cards.
  await tabs.getByRole('button', { name: 'Library' }).click();
  await page.getByRole('button', { name: 'Films', exact: true }).click();
  await expect(page.getByRole('button', { name: 'List view', exact: true })).toHaveCount(0);
  await page.goto('/library/films?view=list');
  await expect(page.locator('.mobile-entry .library-card')).toHaveCount(20);
});

test('the catalog uses the shared filter sheet and, on mobile, the library cards with loading on scroll', async ({
  page,
  context,
}) => {
  const state = await backend(context);
  state.ordering = ['year-asc', 'year-desc'];
  state.records = Array.from({ length: 12 }, (_, index) => ({
    ...record(`Catalog ${index + 1}`),
    catalogId: `ab13b77a-a016-4fe7-a0d8-1000000000${String(index).padStart(2, '0')}`,
  }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/catalog/films');
  const items = page.locator('.catalog-page .mobile-entry');
  const results = page.locator('.catalog-page .title-results-region');
  await expect(items).toHaveCount(12);
  await expect(page.locator('.catalog-page .library-browser__pagination')).toHaveCount(0);
  await expect(page.locator('.catalog-page .results-summary__sort')).toHaveCount(0);

  // The sheet applies the filters and the order together.
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Filters & sort' });
  await sheet.getByRole('textbox', { name: 'Release year' }).fill('2020');
  await sheet.getByRole('group', { name: 'Sort by' }).getByRole('button', { name: 'Year' }).click();
  await sheet.getByRole('button', { name: 'Newest first', exact: true }).click();
  await sheet.getByRole('button', { name: 'Show results', exact: true }).click();
  await expect.poll(() => state.searches.at(-1)?.searchParams.get('order')).toBe('year-desc');
  await expect(items).toHaveCount(12);
  expect(JSON.parse(state.searches.at(-1)!.searchParams.get('filters')!)).toEqual({ year: 2020 });
  await expect(page.locator('.filters-button__badge')).toHaveText('1');
  await expect(page.locator('.catalog-page .results-summary')).toContainText('2020');

  // Reapplying the same filters resets scroll even when the result list stays mounted.
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await results.evaluate((element) => element.scrollTo({ top: 300, behavior: 'instant' }));
  await expect.poll(() => results.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await sheet.getByRole('button', { name: 'Show results', exact: true }).click();
  await expect.poll(() => results.evaluate((element) => element.scrollTop)).toBe(0);

  // The end of the list loads the next page.
  await page.getByRole('status', { name: 'Loading more titles…' }).scrollIntoViewIfNeeded();
  await expect.poll(() => state.searches.at(-1)?.searchParams.get('page')).toBe('2');
  await expect(items).toHaveCount(12);
  await page.screenshot({ path: 'test-results/mobile-catalog.png' });
});

test('the search field keeps the text, the caret and the focus while results load, and Clear empties it', async ({
  page,
  context,
}) => {
  const state = await backend(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/catalog/films');
  await expect(page.locator('.catalog-page .library-card__title')).toHaveText(['Catalog title']);
  const query = page.getByRole('searchbox', { name: 'Search catalog' });
  await query.click();
  await page.keyboard.type('hello world', { delay: 20 });
  await expect(page.locator('.catalog-page .library-card__title')).toHaveText(['hello world']);

  // Deletions in the middle of the text stay at the caret while the results update.
  await query.evaluate((element: HTMLInputElement) => element.setSelectionRange(5, 5));

  for (let index = 0; index < 5; index += 1) await page.keyboard.press('Backspace');

  await expect(page.locator('.catalog-page .library-card__title')).toHaveText([' world']);
  await expect(query).toBeFocused();
  await expect(query).toHaveValue(' world');
  expect(await query.evaluate((element: HTMLInputElement) => element.selectionStart)).toBe(0);

  // Clear empties the field, keeps the focus and searches again.
  const searches = state.searches.length;
  await page.getByRole('button', { name: 'Clear search', exact: true }).click();
  await expect(query).toHaveValue('');
  await expect(query).toBeFocused();
  await expect(page.getByRole('button', { name: 'Clear search', exact: true })).toHaveCount(0);
  await expect.poll(() => state.searches.length).toBeGreaterThan(searches);
  await expect(page.locator('.catalog-page .library-card__title')).toHaveText(['Catalog title']);
});

test('a failed mobile catalog search does not display titles from the previous query', async ({
  page,
  context,
}) => {
  const state = await backend(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/catalog/films');
  const titles = page.locator('.catalog-page .library-card__title');
  await expect(titles).toHaveText(['Catalog title']);

  state.failSearch = true;
  await page.getByRole('searchbox', { name: 'Search catalog' }).fill('Different search');
  await expect(page.getByRole('alert')).toContainText('Can’t load data');
  await expect(titles).toHaveCount(0);

  state.failSearch = false;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(titles).toHaveText(['Different search']);
});

test('navigation keeps the supported filters in the URL and starts at page one in the default order', async ({
  page,
  context,
}) => {
  const entries = Array.from({ length: 12 }, (_, index) => ({
    ...saved(`ab13b77a-a016-4fe7-a0d8-25c1119af4${String(index).padStart(2, '0')}`),
    userTitle: `Diaries ${index + 1}`,
    status: Status.Complete,
  }));
  const state = await backend(context, entries);
  await page.goto('/library/films?q=diaries&status=complete&sort=title&page=2');
  const library = page.getByRole('region', { name: 'Library', exact: true });
  await expect(library.getByRole('searchbox')).toHaveValue('diaries');
  await expect(page.getByRole('button', { name: '2', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );

  await page.getByRole('button', { name: 'Catalog', exact: true }).click();
  await expect(page).toHaveURL(/\/catalog\/films\?q=diaries(&page=1)?$/);
  await expect(page.getByRole('searchbox', { name: 'Search catalog', exact: true })).toHaveValue(
    'diaries',
  );
  await expect.poll(() => state.searches.at(-1)?.searchParams.get('query')).toBe('diaries');
  expect(state.searches.at(-1)?.searchParams.get('page')).toBe('1');
  expect(state.searches.at(-1)?.searchParams.get('order')).toBeNull();

  // The provider supports only the year filter, and films have no `tv` format.
  await page.goto('/catalog/films?year=2015&format=tv');
  await expect(page).toHaveURL(/\/catalog\/films\?year=2015&page=1$/);

  // The catalog year is not the year range of the library.
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page).toHaveURL(/\/library\/films$/);

  await page.goto('/library/films?status=complete&genre=unknown-genre');
  await expect(page).toHaveURL(/\/library\/films\?status=complete$/);
});
