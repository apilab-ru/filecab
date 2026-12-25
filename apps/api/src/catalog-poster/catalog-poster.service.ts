import { isStoredPosterPath, storedPosterPath, type Snapshot } from '@filecab/contracts';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { sleep } from '../catalog/provider-pause';
import type { ApiEnvironment } from '../config/environment';
import type { PrismaClient } from '../generated/prisma/client';
import {
  CatalogPosterOrigin,
  CatalogPosterState,
  PosterOutcomeStatus,
  type PosterImage,
  type PosterOutcome,
  type PosterStoreSize,
} from './models/catalog-poster';
import { PosterClaims } from './poster-claims';
import {
  PosterDownloadLimiter,
  PosterPriority,
  PosterSlotStatus,
  type PosterSlot,
} from './poster-download-limiter';
import { isCatalogId } from './poster-id';
import {
  DOWNLOAD_PAUSE,
  FULL_WARNING_PAUSE,
  pauseLeftMs,
  reportPosterWarning,
  startPause,
} from './poster-pause';
import { PosterFetchStatus, PosterSource } from './poster-source';
import { PosterSaveResult, PosterStore } from './poster-store';

/** A refusal of the TMDB image origin stops all downloads for 1 hour. */
const REFUSED_PAUSE_MS = 60 * 60 * 1000;

/** The full-store warning goes to Sentry at most once a day. */
const FULL_WARNING_MS = 24 * 60 * 60 * 1000;

/** After a full store, resolve requests start no download for 1 minute. */
const FULL_REST_MS = 60_000;

/** A queued client asks again after 5 s. */
const BUSY_RETRY_SECONDS = 5;

/** The first and the longest poll interval while another instance has the claim. */
const CLAIM_POLL_MS = { first: 200, longest: 1000 };

const BUSY: PosterOutcome = {
  status: PosterOutcomeStatus.Busy,
  retryAfterSeconds: BUSY_RETRY_SECONDS,
};

const UNAVAILABLE: PosterOutcome = { status: PosterOutcomeStatus.Unavailable };

const FULL: PosterOutcome = { status: PosterOutcomeStatus.Full };

/** The wait limits. Tests use shorter ones. */
export interface PosterWaitLimits {
  /** The longest wait of a resolve request for a claim and a slot. */
  routeWaitMs: number;
  /** The longest wait of the worker for a slot. */
  workerWaitMs: number;
  /** The number of resolve requests that can wait for a download at the same time. */
  maxWaiting: number;
}

/** The limits of specs/catalog-posters.md#server-limits. */
const DEFAULT_WAIT_LIMITS: PosterWaitLimits = {
  routeWaitMs: 10_000,
  workerWaitMs: 60_000,
  maxWaiting: 200,
};

/** The parts of the environment that the poster service uses. */
export type PosterEnvironment = Pick<ApiEnvironment, 'catalog' | 'providers'>;

/** The stored file of a catalog item, compared with its current TMDB file name. */
interface StoredFile {
  state: StoredFileState;
  /** Identifies the checked row of a stored file, or null without a stored row. */
  createdAt: string | null;
}

/** The states of a stored file. */
enum StoredFileState {
  Missing = 'missing',
  Current = 'current',
  /** The file is from another TMDB image. It stays in use until the new one is stored. */
  Stale = 'stale',
}

/** What to do for a catalog item: return a result at once, or download a TMDB file. */
type PosterPlan = { file: StoredFile } & (
  { outcome: PosterOutcome } | { outcome: null; fileName: string }
);

/** The file of an item that needs no store. */
const NO_FILE: StoredFile = { state: StoredFileState.Missing, createdAt: null };

/** Converts a refused slot to a result. */
function refusedSlot(slot: Exclude<PosterSlot, { status: PosterSlotStatus.Granted }>) {
  return slot.status === PosterSlotStatus.Paused ? paused(slot.leftMs) : BUSY;
}

/** Builds the result for a download pause. */
function paused(leftMs: number): PosterOutcome {
  return { status: PosterOutcomeStatus.Paused, retryAfterSeconds: Math.ceil(leftMs / 1000) };
}

/** Builds the result for a stored file. */
function stored(catalogId: string): PosterOutcome {
  return { status: PosterOutcomeStatus.Stored, link: storedPosterPath(catalogId) };
}

/** Runs one operation for each catalog item at a time. Later callers get the same result. */
function share<T>(
  operations: Map<string, Promise<T>>,
  catalogId: string,
  work: () => Promise<T>,
): Promise<T> {
  const running = operations.get(catalogId);

  if (running) return running;

  const promise = work().finally(() => operations.delete(catalogId));
  operations.set(catalogId, promise);

  return promise;
}

/** Waits for a download until the client disconnects. */
function untilAborted(
  download: Promise<PosterOutcome>,
  signal?: AbortSignal,
): Promise<PosterOutcome> {
  if (!signal) return download;

  return new Promise((resolve, reject) => {
    const stop = () => resolve(BUSY);
    signal.addEventListener('abort', stop, { once: true });
    void download.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/**
 * Gets, stores and deletes poster files for the resolve route and the poster worker. All
 * instances share the download limiter, the claims and the store. It never calls Kinopoisk and
 * never changes a snapshot.
 */
export class CatalogPosterService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly store: PosterStore | null;
  private readonly source: PosterSource;
  private readonly claims: PosterClaims;
  private readonly limiter: PosterDownloadLimiter;
  private readonly downloadsEnabled: boolean;
  private readonly limits: PosterWaitLimits;

  /** One download for each catalog item. Concurrent requests share it. */
  private readonly running = new Map<string, Promise<PosterOutcome>>();

  /** One check for each catalog item. Concurrent requests share it. */
  private readonly planning = new Map<string, Promise<PosterPlan>>();

  /** The open resolve requests that wait for a download, also for a shared one. */
  private waiting = 0;
  private fullUntil = 0;
  private stopped = false;
  private cleanup: Promise<void> = Promise.resolve();

  constructor(
    private readonly database: PrismaClient,
    environment: PosterEnvironment,
    request?: typeof fetch,
    limits: Partial<PosterWaitLimits> = {},
  ) {
    const { directory, maxBytes, downloadsPerSecond } = environment.catalog.posters;
    this.store = directory ? new PosterStore(database, directory, maxBytes) : null;
    this.source = new PosterSource(environment.providers.tmdb.imageOrigin, request);
    this.claims = new PosterClaims(database);
    this.limiter = new PosterDownloadLimiter(database, downloadsPerSecond);
    this.downloadsEnabled = environment.providers.tmdb.enabled;
    this.limits = { ...DEFAULT_WAIT_LIMITS, ...limits };
  }

  /** Cleans the store in the background, so that the API starts at once. */
  onApplicationBootstrap(): void {
    if (!this.store) return;

    this.cleanup = this.store.cleanUp().catch(() => {
      if (!this.stopped)
        reportPosterWarning('catalog-poster-cleanup-failed', 'Poster store cleanup failed');
    });
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    this.store?.stop();
    this.limiter.close();
    await this.cleanup;
  }

  /** Reads a stored file for the static route. */
  async file(catalogId: string): Promise<PosterImage | null> {
    return this.store && isCatalogId(catalogId) ? this.store.read(catalogId) : null;
  }

  /**
   * Gets the Russia link of a catalog item for a client, with the priority of the route. An old
   * file stays usable when its replacement is not available now. An abort of `signal` ends the
   * wait of this request, but not the shared download.
   */
  async resolve(catalogId: string, signal?: AbortSignal): Promise<PosterOutcome> {
    if (!isCatalogId(catalogId)) return UNAVAILABLE;

    const plan = await this.sharedPlan(catalogId);
    const outcome =
      plan.outcome ?? (await this.waitForDownload(catalogId, plan.fileName, plan.file, signal));

    return plan.file.state === StoredFileState.Stale && !('link' in outcome)
      ? stored(catalogId)
      : outcome;
  }

  /**
   * Downloads and stores the poster of a catalog item for the worker. Resolve requests go first.
   * It also replaces a file whose TMDB source changed. It deletes no other file and returns
   * `full` when the store is at the share of the worker, or at the cap for a replacement.
   */
  async downloadForWorker(catalogId: string): Promise<PosterOutcome> {
    if (!isCatalogId(catalogId)) return UNAVAILABLE;

    const plan = await this.plan(catalogId);

    if (plan.outcome) return plan.outcome;

    if (plan.file.state !== StoredFileState.Stale) {
      const { usedBytes, workerMaxBytes } = await this.requireStore().size();

      if (usedBytes >= workerMaxBytes) return FULL;
    }

    // The worker takes the slot before the claim, so no resolve request waits for its low priority.
    const slot = await this.limiter.acquire(PosterPriority.Worker, this.limits.workerWaitMs);

    if (slot.status !== PosterSlotStatus.Granted) return refusedSlot(slot);

    const running = this.running.get(catalogId);

    if (running) {
      await this.limiter.release(slot.id);

      return running;
    }

    return share(this.running, catalogId, async () => {
      let token: string | null = null;

      try {
        token = await this.claim(catalogId, CatalogPosterOrigin.Worker, plan.file);
      } finally {
        if (!token) await this.limiter.release(slot.id);
      }

      return token
        ? this.download(catalogId, plan.fileName, CatalogPosterOrigin.Worker, token, slot.id)
        : BUSY;
    });
  }

  /** Deletes the stored file of a catalog item, for example after a Kinopoisk link was found. */
  async deleteFile(catalogId: string): Promise<void> {
    if (this.store && isCatalogId(catalogId)) await this.store.remove(catalogId);
  }

  /** Reads the store size and the share of the worker. */
  storeSize(): Promise<PosterStoreSize> {
    return this.requireStore().size();
  }

  /** Returns the milliseconds until downloads can start again, or 0 without a pause. */
  downloadPauseMs(): Promise<number> {
    return pauseLeftMs(this.database, DOWNLOAD_PAUSE);
  }

  /** Tells whether this deployment has a poster directory and uses TMDB. */
  canDownload(): boolean {
    return this.store !== null && this.downloadsEnabled;
  }

  /** Checks a catalog item one time for all concurrent requests. */
  private sharedPlan(catalogId: string): Promise<PosterPlan> {
    return share(this.planning, catalogId, () => this.plan(catalogId));
  }

  /**
   * Starts or joins the download of a poster. Each open request takes one waiting place, also
   * when it joins. The number of downloads has the same limit, because a download continues
   * after its client disconnects.
   */
  private async waitForDownload(
    catalogId: string,
    fileName: string,
    file: StoredFile,
    signal?: AbortSignal,
  ): Promise<PosterOutcome> {
    const { maxWaiting } = this.limits;

    if (
      signal?.aborted ||
      this.waiting >= maxWaiting ||
      (!this.running.has(catalogId) && this.running.size >= maxWaiting)
    )
      return BUSY;

    this.waiting += 1;

    try {
      const download = share(this.running, catalogId, () =>
        this.resolveDownload(catalogId, fileName, file),
      );

      return await untilAborted(download, signal);
    } finally {
      this.waiting -= 1;
    }
  }

  /** Decides without a download when the item has a link or a current file, or no TMDB poster. */
  private async plan(catalogId: string): Promise<PosterPlan> {
    const item = await this.database.catalogItem.findUnique({
      where: { id: catalogId },
      select: { snapshot: true },
    });

    if (!item) return { outcome: UNAVAILABLE, file: NO_FILE };

    const { posterUrl, posterUrlRu } = item.snapshot as unknown as Partial<Snapshot>;

    if (!posterUrlRu) return { outcome: UNAVAILABLE, file: NO_FILE };

    if (!isStoredPosterPath(posterUrlRu))
      return {
        outcome: { status: PosterOutcomeStatus.Linked, link: posterUrlRu },
        file: NO_FILE,
      };

    if (!this.store) return { outcome: UNAVAILABLE, file: NO_FILE };

    const fileName = this.source.fileName(posterUrl);
    const file = await this.findFile(catalogId, fileName);

    if (file.state === StoredFileState.Current) return { outcome: stored(catalogId), file };

    if (!fileName || !this.canDownload()) return { outcome: UNAVAILABLE, file };

    const pauseMs = await this.downloadPauseMs();

    if (pauseMs > 0) return { outcome: paused(pauseMs), file };

    return { outcome: null, fileName, file };
  }

  /** Checks the row and the file. Without a current TMDB file name, a stored file is current. */
  private async findFile(catalogId: string, fileName: string | null): Promise<StoredFile> {
    const row = await this.claims.read(catalogId);

    if (row?.state !== CatalogPosterState.Stored) return NO_FILE;

    const { createdAt, sourceFile } = row;

    if (!(await this.requireStore().has(catalogId)))
      return { state: StoredFileState.Missing, createdAt };

    return {
      state: fileName && sourceFile !== fileName ? StoredFileState.Stale : StoredFileState.Current,
      createdAt,
    };
  }

  /** Claims a download. The claim of a stale file keeps the file in use. */
  private claim(
    catalogId: string,
    origin: CatalogPosterOrigin,
    file: StoredFile,
  ): Promise<string | null> {
    return file.state === StoredFileState.Stale && file.createdAt
      ? this.claims.claimStale(catalogId, file.createdAt)
      : this.claims.claim(catalogId, origin, file.createdAt);
  }

  /** Claims the poster, waits for a slot and downloads. The wait limits apply. */
  private async resolveDownload(
    catalogId: string,
    fileName: string,
    file: StoredFile,
  ): Promise<PosterOutcome> {
    if (Date.now() < this.fullUntil) return FULL;

    const deadline = Date.now() + this.limits.routeWaitMs;
    let token: string | null = null;
    let slot: PosterSlot | null = null;

    try {
      const claim = await this.waitForClaim(catalogId, fileName, file, deadline);

      if ('outcome' in claim) return claim.outcome;

      token = claim.token;
      slot = await this.limiter.acquire(PosterPriority.Route, deadline - Date.now());
    } finally {
      if (token && slot?.status !== PosterSlotStatus.Granted)
        await this.claims.release(catalogId, token);
    }

    if (slot.status !== PosterSlotStatus.Granted) return refusedSlot(slot);

    return this.download(catalogId, fileName, CatalogPosterOrigin.Resolve, token, slot.id);
  }

  /** Claims the poster, or waits for the instance that has a fresh claim and reads its result. */
  private async waitForClaim(
    catalogId: string,
    fileName: string,
    checked: StoredFile,
    deadline: number,
  ): Promise<{ token: string } | { outcome: PosterOutcome }> {
    let file = checked;

    for (let pollMs = CLAIM_POLL_MS.first; ; pollMs = Math.min(pollMs * 2, CLAIM_POLL_MS.longest)) {
      const token = await this.claim(catalogId, CatalogPosterOrigin.Resolve, file);

      if (token) return { token };

      const left = deadline - Date.now();

      if (left <= 0 || this.stopped) return { outcome: BUSY };

      await sleep(Math.min(pollMs, left));
      file = await this.findFile(catalogId, fileName);

      if (file.state === StoredFileState.Current) return { outcome: stored(catalogId) };
    }
  }

  /** Downloads and stores a claimed poster. It always ends the slot, and a claim without a file. */
  private async download(
    catalogId: string,
    fileName: string,
    origin: CatalogPosterOrigin,
    claimToken: string,
    slotId: string,
  ): Promise<PosterOutcome> {
    let token = claimToken;
    let saved = false;

    try {
      const image = await this.fetchImage(catalogId, fileName, token, slotId);

      if ('outcome' in image) {
        token = image.token;

        return image.outcome;
      }

      token = image.token;
      const result = await this.requireStore().save(
        catalogId,
        token,
        origin,
        fileName,
        image.image,
      );

      if (result === PosterSaveResult.Lost) return BUSY;

      if (result === PosterSaveResult.Full) {
        if (origin === CatalogPosterOrigin.Resolve) await this.noteFullStore();

        return FULL;
      }

      saved = true;

      return stored(catalogId);
    } finally {
      if (!saved) await this.claims.release(catalogId, token);
    }
  }

  /** Extends the claim and downloads the image. The slot ends with the download. */
  private async fetchImage(
    catalogId: string,
    fileName: string,
    claimToken: string,
    slotId: string,
  ): Promise<{ token: string; image: PosterImage } | { token: string; outcome: PosterOutcome }> {
    try {
      const token = await this.claims.renew(catalogId, claimToken);

      if (!token) return { token: claimToken, outcome: BUSY };

      const result = await this.source.download(fileName);

      if (result.status === PosterFetchStatus.Image) return { token, image: result.image };

      if (result.status === PosterFetchStatus.Refused) {
        if (await startPause(this.database, DOWNLOAD_PAUSE, REFUSED_PAUSE_MS))
          reportPosterWarning(
            'catalog-poster-downloads-refused',
            'TMDB image origin refused a poster download',
            { status: result.upstreamStatus },
          );

        return { token, outcome: paused(await this.downloadPauseMs()) };
      }

      return {
        token,
        outcome: result.status === PosterFetchStatus.Rejected ? UNAVAILABLE : BUSY,
      };
    } finally {
      await this.limiter.release(slotId);
    }
  }

  /** Stops new downloads for a short time and warns once a day. */
  private async noteFullStore(): Promise<void> {
    this.fullUntil = Date.now() + FULL_REST_MS;

    if (await startPause(this.database, FULL_WARNING_PAUSE, FULL_WARNING_MS))
      reportPosterWarning(
        'catalog-poster-store-full',
        'Posters of library titles fill the poster store',
      );
  }

  /** Returns the store of a deployment that has a poster directory. */
  private requireStore(): PosterStore {
    if (!this.store) throw new Error('CATALOG_POSTER_DIR is not set');

    return this.store;
  }
}
