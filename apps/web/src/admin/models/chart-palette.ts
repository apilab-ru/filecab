import {
  CatalogEnrichmentOutcome,
  CatalogImportJobState,
  CatalogImportOutcome,
  Category,
  QuickMarkingOutcome,
} from '@filecab/contracts';

/** The colorblind-safe colors of the charts (Okabe-Ito and Tol colors). */
export const CHART_COLORS = {
  blue: '#0072b2',
  orange: '#e69f00',
  green: '#009e73',
  purple: '#cc79a7',
  sky: '#56b4e9',
  vermillion: '#d55e00',
  yellow: '#f0e442',
  grey: '#999999',
  wine: '#882255',
  teal: '#44aa99',
  indigo: '#332288',
  olive: '#999933',
  rose: '#cc6677',
  cyan: '#88ccee',
};

/** A color follows its outcome, whatever outcomes a chart shows. */
export const OUTCOME_COLORS = {
  [CatalogImportOutcome.MatchedKinopoisk]: CHART_COLORS.sky,
  [CatalogImportOutcome.Created]: CHART_COLORS.green,
  [CatalogImportOutcome.SkippedAnime]: CHART_COLORS.purple,
  [CatalogImportOutcome.Conflicts]: CHART_COLORS.orange,
  [CatalogImportOutcome.Failed]: CHART_COLORS.vermillion,
  [CatalogImportOutcome.Refreshed]: CHART_COLORS.blue,
  [CatalogImportOutcome.UpstreamMissing]: CHART_COLORS.grey,
  [CatalogEnrichmentOutcome.Enriched]: CHART_COLORS.yellow,
  [CatalogEnrichmentOutcome.NotFound]: CHART_COLORS.wine,
  [QuickMarkingOutcome.Updated]: CHART_COLORS.teal,
  [QuickMarkingOutcome.Missing]: CHART_COLORS.grey,
  [QuickMarkingOutcome.Skipped]: CHART_COLORS.purple,
  [QuickMarkingOutcome.Requests]: CHART_COLORS.indigo,
  [Category.Anime]: CHART_COLORS.rose,
  [Category.Films]: CHART_COLORS.olive,
  [Category.Tv]: CHART_COLORS.cyan,
} as const satisfies Record<
  CatalogImportOutcome | CatalogEnrichmentOutcome | QuickMarkingOutcome | Category,
  string
>;

/** The finished job states of the runs chart. */
export const RUN_STATE_COLORS = {
  [CatalogImportJobState.Succeeded]: CHART_COLORS.green,
  [CatalogImportJobState.Failed]: CHART_COLORS.vermillion,
  [CatalogImportJobState.Cancelled]: CHART_COLORS.grey,
} as const;
