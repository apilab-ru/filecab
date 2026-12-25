import { Category, Format, Status, normalizeSourceUrl, type Entry } from '@filecab/contracts';
import { PageReadStatus, type PageReadResult, type WorkspaceRepository } from '@filecab/library';

/** The page that the sample reads. The sample entry holds its link. */
const SAMPLE_URL = 'https://streaming.example/frieren/episode-12';

/** The poster of the sample entry. The website serves it. */
const SAMPLE_POSTER_URL = new URL('../../assets/frieren-poster.webp', import.meta.url).href;

/** The saved sample entry. It is an illustration, not user data. */
export const SAMPLE_ENTRY: Entry = {
  schemaVersion: 1,
  entryId: 'preview-frieren',
  catalogId: null,
  category: Category.Anime,
  userTitle: '',
  status: Status.Process,
  rating: 9,
  progress: 12,
  comment: '',
  sources: [
    {
      originalUrl: SAMPLE_URL,
      normalizedUrl: normalizeSourceUrl(SAMPLE_URL),
      policyVersion: 'generic-v1',
    },
  ],
  snapshot: {
    titles: {
      en: 'Frieren: Beyond Journey’s End',
      ru: 'Провожающая в последний путь Фрирен',
      'ja-Latn': 'Sousou no Frieren',
    },
    descriptions: {},
    descriptionSources: null,
    posterUrl: SAMPLE_POSTER_URL,
    posterUrlRu: SAMPLE_POSTER_URL,
    year: 2023,
    genres: [],
    format: Format.Tv,
    episodeCount: 28,
    availableEpisodeCount: 28,
    providerRatings: [],
    references: [],
  },
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  serverVersion: null,
  deleted: false,
};

/** The result of the sample page read. */
export const SAMPLE_PAGE: PageReadResult = {
  status: PageReadStatus.Page,
  page: {
    url: SAMPLE_URL,
    title: 'Frieren: Beyond Journey’s End',
    category: Category.Anime,
    references: [],
    ruleId: null,
    searchOnly: false,
  },
};

/** Rejects every change. The preview is read-only. */
function rejectChange(): Promise<never> {
  return Promise.reject(new Error('The popup preview is read-only.'));
}

/** A repository that keeps the controls in their usual state but saves nothing. */
export const READ_ONLY_REPOSITORY: WorkspaceRepository = {
  save: rejectChange,
  preview: rejectChange,
  remove: rejectChange,
  restore: rejectChange,
  refresh: async () => {},
};
