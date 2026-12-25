import { readLimitedBody } from '../http/read-limited-body';
import type { PosterImage } from './models/catalog-poster';

/** The image size of all poster links. See specs/catalog-posters.md#poster-links. */
export const IMAGE_PATH = '/t/p/w342/';

/** The only permitted TMDB file names. */
export const TMDB_FILE_NAME = /^[A-Za-z0-9]+\.(jpg|png)$/;

/** The largest accepted image: 1 MB. */
const MAX_IMAGE_BYTES = 1_000_000;

/** One download, including the body, takes at most 10 s. It must be shorter than a claim. */
const DOWNLOAD_TIMEOUT_MS = 10_000;

/** The accepted content types. */
export const POSTER_CONTENT_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

/** The results of one image request. */
export enum PosterFetchStatus {
  Image = 'image',
  /** The origin has no such file, or the file broke the type or size rules. */
  Rejected = 'rejected',
  /** The origin answered 429 or 403. */
  Refused = 'refused',
  /** An outage, a timeout or an unexpected answer. A later request can succeed. */
  Failed = 'failed',
}

/** The result of one image request. `image` is present only for the status `image`. */
export type PosterFetchResult =
  | { status: PosterFetchStatus.Image; image: PosterImage }
  | { status: Exclude<PosterFetchStatus, PosterFetchStatus.Image>; upstreamStatus?: number };

/** Downloads posters from the configured TMDB image origin and from no other origin. */
export class PosterSource {
  private readonly prefix: string;

  constructor(
    imageOrigin: string,
    private readonly request: typeof fetch = fetch,
  ) {
    this.prefix = `${new URL(imageOrigin).origin}${IMAGE_PATH}`;
  }

  /** Returns the file name of a permitted TMDB poster link, or null for any other link. */
  fileName(link: string | null | undefined): string | null {
    if (!link?.startsWith(this.prefix)) return null;

    const name = link.slice(this.prefix.length);

    return TMDB_FILE_NAME.test(name) ? name : null;
  }

  /** Downloads one image. It follows no redirect and checks the type and the size. */
  async download(fileName: string): Promise<PosterFetchResult> {
    if (!TMDB_FILE_NAME.test(fileName)) return { status: PosterFetchStatus.Rejected };

    try {
      const response = await this.request(`${this.prefix}${fileName}`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
        headers: { Accept: [...POSTER_CONTENT_TYPES].join(', ') },
      });
      const contentType = (response.headers.get('content-type') ?? '')
        .split(';')[0]!
        .trim()
        .toLowerCase();
      const problem = this.problem(response, contentType);

      if (problem) {
        await response.body?.cancel();

        return { status: problem, upstreamStatus: response.status };
      }

      const bytes = await readLimitedBody(response, MAX_IMAGE_BYTES);

      if (!bytes?.byteLength) return { status: PosterFetchStatus.Rejected };

      return { status: PosterFetchStatus.Image, image: { bytes, contentType } };
    } catch {
      // A network failure or a timeout. The error can hold the address, so it is not kept.
      return { status: PosterFetchStatus.Failed };
    }
  }

  /** Checks the status and the headers before the body. Returns null for an acceptable answer. */
  private problem(
    response: Response,
    contentType: string,
  ): Exclude<PosterFetchStatus, PosterFetchStatus.Image> | null {
    if (response.status === 429 || response.status === 403) return PosterFetchStatus.Refused;

    if (response.status === 404 || response.status === 410) return PosterFetchStatus.Rejected;

    if (response.status !== 200) return PosterFetchStatus.Failed;

    if (
      !POSTER_CONTENT_TYPES.has(contentType) ||
      Number(response.headers.get('content-length') ?? 0) > MAX_IMAGE_BYTES
    )
      return PosterFetchStatus.Rejected;

    return null;
  }
}
