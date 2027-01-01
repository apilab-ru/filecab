import { TMDB_IMAGE_HOST } from '@filecab/contracts';
import { config } from 'dotenv';
import { accessSync, constants, statSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';

type Environment = Readonly<Record<string, string | undefined>>;

/** Identifies invalid configuration fields without retaining their submitted values. */
export class EnvironmentValidationError extends Error {
  constructor(readonly fields: string[]) {
    super(`Invalid configuration fields: ${fields.join(', ')}`);
    this.name = 'EnvironmentValidationError';
  }
}

/** The default size cap of the poster store: 10 GB. */
const DEFAULT_POSTER_MAX_BYTES = 10_000_000_000;

/** A UTC time of day, `HH:MM`. */
const SCHEDULE_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Tells whether a path is an existing directory that the server can write. */
function isWritableDirectory(path: string): boolean {
  try {
    accessSync(path, constants.W_OK | constants.X_OK);

    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Validates server configuration without exposing secret values in failures. */
export function validateEnvironment(env: Environment) {
  const invalid = new Set<string>();
  const required = (key: string) => {
    const value = env[key]?.trim() ?? '';

    if (!value) invalid.add(key);

    return value;
  };
  const flag = (key: string) => {
    const value = env[key] ?? 'false';

    if (value !== 'true' && value !== 'false') invalid.add(key);

    return value === 'true';
  };
  const mode = env.NODE_ENV ?? 'development';
  const swaggerEnabled = flag('SWAGGER_ENABLED');

  if (!['development', 'test', 'production'].includes(mode)) invalid.add('NODE_ENV');

  const portText = env.PORT ?? '3001';
  const port = Number(portText);

  if (!/^\d+$/.test(portText) || !Number.isInteger(port) || port < 1 || port > 65535)
    invalid.add('PORT');

  const databaseUrl = required('DATABASE_URL');
  try {
    const parsed = new URL(databaseUrl);
    const name = decodeURIComponent(parsed.pathname.slice(1));

    if (
      !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
      !parsed.hostname ||
      !parsed.username ||
      !name ||
      name.includes('/')
    )
      invalid.add('DATABASE_URL');

    if (mode === 'test' && !name.endsWith('_test')) invalid.add('DATABASE_URL');

    if (mode === 'production' && /_(dev|test)$/.test(name)) invalid.add('DATABASE_URL');

    if (mode === 'development' && !name.endsWith('_dev')) invalid.add('DATABASE_URL');
  } catch {
    invalid.add('DATABASE_URL');
  }

  const httpUrl = (key: string, value: string, originOnly = false) => {
    try {
      const parsed = new URL(value);

      if (
        !['http:', 'https:'].includes(parsed.protocol) ||
        parsed.username ||
        parsed.password ||
        parsed.hash
      )
        invalid.add(key);

      if (mode === 'production' && parsed.protocol !== 'https:') invalid.add(key);

      if (originOnly && (parsed.pathname !== '/' || parsed.search)) invalid.add(key);

      return originOnly ? parsed.origin : parsed.href;
    } catch {
      invalid.add(key);

      return '';
    }
  };
  const websiteOrigins = required('WEBSITE_ORIGINS')
    .split(',')
    .map((value) => httpUrl('WEBSITE_ORIGINS', value.trim(), true));
  const extensionOrigins = (env.EXTENSION_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  for (const origin of extensionOrigins) {
    if (!/^chrome-extension:\/\/[a-p]{32}$/.test(origin)) invalid.add('EXTENSION_ORIGINS');
  }
  const catalogOperatorAccountIds = (env.CATALOG_OPERATOR_ACCOUNT_IDS ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const sentryDsn = env.SENTRY_DSN?.trim() || undefined;

  if (sentryDsn) {
    try {
      const parsed = new URL(sentryDsn);

      if (
        parsed.protocol !== 'https:' ||
        !parsed.username ||
        parsed.password ||
        !/^o\d+\.ingest(?:\.us)?\.sentry\.io$/.test(parsed.hostname) ||
        !/^\/\d+\/?$/.test(parsed.pathname)
      )
        invalid.add('SENTRY_DSN');
    } catch {
      invalid.add('SENTRY_DSN');
    }
  }

  if (
    catalogOperatorAccountIds.some(
      (id) =>
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id),
    )
  )
    invalid.add('CATALOG_OPERATOR_ACCOUNT_IDS');

  const secret = (key: string, needed: boolean) => {
    const value = env[key] ?? '';

    if (
      (needed || value) &&
      (!/^[A-Za-z0-9+/]{43}=$/.test(value) || Buffer.from(value, 'base64').length !== 32)
    )
      invalid.add(key);

    return value;
  };
  const googleEnabled = flag('GOOGLE_ENABLED');
  const shikimoriEnabled = flag('SHIKIMORI_ENABLED');
  const smotretEnabled = flag('SMOTRET_ENABLED');
  const kinopoiskEnabled = flag('KINOPOISK_ENABLED');
  const sessionSecret = secret('SESSION_SECRET', mode === 'production' || googleEnabled);
  const encryptionKey = secret(
    'PROVIDER_ENCRYPTION_KEY',
    mode === 'production' || shikimoriEnabled,
  );

  if (sessionSecret && encryptionKey && sessionSecret === encryptionKey) {
    invalid.add('SESSION_SECRET');
    invalid.add('PROVIDER_ENCRYPTION_KEY');
  }

  const integrationUrl = (key: string, fallback: string) => {
    const value = env[key] ?? fallback;
    const normalized = httpUrl(key, value, true);

    if (!value.startsWith('https://')) invalid.add(key);

    return normalized;
  };
  const duration = (key: string, fallback: number, maximum: number) => {
    const text = env[key] ?? String(fallback);
    const value = Number(text);

    if (!/^\d+$/.test(text) || !Number.isSafeInteger(value) || value < 1 || value > maximum)
      invalid.add(key);

    return value;
  };
  const boundedInteger = (key: string, fallback: number, minimum: number, maximum: number) => {
    const text = env[key] ?? String(fallback);
    const value = Number(text);

    if (!/^\d+$/.test(text) || !Number.isSafeInteger(value) || value < minimum || value > maximum)
      invalid.add(key);

    return value;
  };
  const tmdbEnabled = flag('TMDB_ENABLED');
  const posterDirectory = env.CATALOG_POSTER_DIR?.trim() || undefined;

  if (
    (tmdbEnabled || posterDirectory) &&
    (!posterDirectory || !isAbsolute(posterDirectory) || !isWritableDirectory(posterDirectory))
  )
    invalid.add('CATALOG_POSTER_DIR');

  const scheduleTime = env.CATALOG_SCHEDULE_TIME_UTC?.trim() || '22:00';
  const [, scheduleHour, scheduleMinute] = SCHEDULE_TIME.exec(scheduleTime) ?? [];

  if (scheduleHour === undefined) invalid.add('CATALOG_SCHEDULE_TIME_UTC');

  const catalog = {
    schedule: {
      enabled: flag('CATALOG_SCHEDULE_ENABLED'),
      hourUtc: Number(scheduleHour ?? 0),
      minuteUtc: Number(scheduleMinute ?? 0),
    },
    posters: {
      /** Required when TMDB is enabled. */
      directory: posterDirectory,
      maxBytes: boundedInteger(
        'CATALOG_POSTER_MAX_BYTES',
        DEFAULT_POSTER_MAX_BYTES,
        1_048_576,
        Number.MAX_SAFE_INTEGER,
      ),
      downloadsPerSecond: boundedInteger('CATALOG_POSTER_DOWNLOADS_PER_SECOND', 4, 1, 40),
      /** Percent of the Kinopoisk day budget that the poster worker can use. */
      kinopoiskSharePercent: boundedInteger('KINOPOISK_POSTER_SHARE', 50, 0, 100),
    },
    operatorAccountIds: catalogOperatorAccountIds,
    searchCacheTtlSeconds: duration('CATALOG_SEARCH_CACHE_TTL_SECONDS', 86_400, 2_592_000),
    refreshIntervalSeconds: boundedInteger(
      'CATALOG_REFRESH_INTERVAL_SECONDS',
      86_400,
      3_600,
      2_592_000,
    ),
    budgets: {
      timeoutMs: duration('CATALOG_PROVIDER_TIMEOUT_MS', 5000, 30000),
      maxResponseBytes: duration('CATALOG_PROVIDER_MAX_RESPONSE_BYTES', 262144, 1048576),
      maxGenres: duration('CATALOG_PROVIDER_MAX_GENRES', 500, 2000),
      concurrency: duration('CATALOG_PROVIDER_CONCURRENCY', 2, 8),
      retries: boundedInteger('CATALOG_PROVIDER_RETRIES', 2, 0, 5),
      maxRetryAfterSeconds: duration('CATALOG_PROVIDER_MAX_RETRY_AFTER_SECONDS', 60, 300),
    },
  };
  const auth = {
    accessSeconds: duration('AUTH_ACCESS_SECONDS', 900, 900),
    sessionSeconds: duration('AUTH_SESSION_SECONDS', 2592000, 2592000),
    idleSeconds: duration('AUTH_IDLE_SECONDS', 604800, 604800),
    loginSeconds: duration('AUTH_LOGIN_SECONDS', 600, 600),
    exchangeSeconds: duration('AUTH_EXCHANGE_SECONDS', 60, 60),
  };

  if (auth.accessSeconds > auth.idleSeconds || auth.idleSeconds > auth.sessionSeconds)
    invalid.add('AUTH_IDLE_SECONDS');

  if (auth.exchangeSeconds > auth.loginSeconds) invalid.add('AUTH_EXCHANGE_SECONDS');

  const google = {
    enabled: googleEnabled,
    clientId: googleEnabled ? required('GOOGLE_CLIENT_ID') : undefined,
    clientSecret: googleEnabled ? required('GOOGLE_CLIENT_SECRET') : undefined,
    callbackUrl: googleEnabled
      ? httpUrl('GOOGLE_CALLBACK_URL', required('GOOGLE_CALLBACK_URL'))
      : undefined,
  };

  if (google.callbackUrl) {
    const callback = new URL(google.callbackUrl);

    if (callback.pathname !== '/api/v1/auth/google/callback' || callback.search || callback.hash)
      invalid.add('GOOGLE_CALLBACK_URL');
  }

  const shikimori = {
    enabled: shikimoriEnabled,
    origin: integrationUrl('SHIKIMORI_API_ORIGIN', 'https://shikimori.io'),
    clientId: shikimoriEnabled ? required('SHIKIMORI_CLIENT_ID') : undefined,
    clientSecret: shikimoriEnabled ? required('SHIKIMORI_CLIENT_SECRET') : undefined,
    callbackUrl: shikimoriEnabled
      ? httpUrl('SHIKIMORI_CALLBACK_URL', required('SHIKIMORI_CALLBACK_URL'))
      : undefined,
    // List sync requires it. The quick marking Shikimori job uses it without list sync and does not
    // start without it.
    userAgent: shikimoriEnabled
      ? required('SHIKIMORI_USER_AGENT')
      : env.SHIKIMORI_USER_AGENT?.trim() || undefined,
  };
  const providers = {
    smotret: {
      enabled: smotretEnabled,
      origin: integrationUrl('SMOTRET_API_ORIGIN', 'https://smotret-anime.online'),
      importEnabled: flag('SMOTRET_IMPORT_ENABLED'),
    },
    tmdb: {
      enabled: tmdbEnabled,
      accessToken: tmdbEnabled ? required('TMDB_ACCESS_TOKEN') : undefined,
      origin: integrationUrl('TMDB_API_ORIGIN', 'https://api.themoviedb.org'),
      imageOrigin: integrationUrl('TMDB_IMAGE_ORIGIN', `https://${TMDB_IMAGE_HOST}`),
      requestsPerSecond: boundedInteger('TMDB_REQUESTS_PER_SECOND', 20, 1, 40),
      importMaxMovies: boundedInteger('TMDB_IMPORT_MAX_MOVIES', 100_000, 0, 1_000_000),
      importMaxTv: boundedInteger('TMDB_IMPORT_MAX_TV', 30_000, 0, 1_000_000),
      importDailyTitles: boundedInteger('TMDB_IMPORT_DAILY_TITLES', 5_000, 1_000, 10_000),
    },
    kinopoisk: {
      enabled: kinopoiskEnabled,
      origin: integrationUrl('KINOPOISK_API_ORIGIN', 'https://api.poiskkino.dev'),
      apiKey: kinopoiskEnabled ? required('KINOPOISK_API_KEY') : undefined,
      dailyRequests: boundedInteger('KINOPOISK_DAILY_REQUESTS', 200, 1, 1_000_000),
    },
    shikimori,
  };

  try {
    const smotretOrigin = new URL(providers.smotret.origin);

    if (
      !['smotret-anime.org', 'smotret-anime.online'].includes(smotretOrigin.hostname) ||
      smotretOrigin.port
    )
      invalid.add('SMOTRET_API_ORIGIN');
  } catch {
    invalid.add('SMOTRET_API_ORIGIN');
  }

  try {
    const shikimoriOrigin = new URL(shikimori.origin);

    if (
      !['shikimori.io', 'shikimori.one'].includes(shikimoriOrigin.hostname) ||
      shikimoriOrigin.protocol !== 'https:' ||
      shikimoriOrigin.port
    )
      invalid.add('SHIKIMORI_API_ORIGIN');
  } catch {
    invalid.add('SHIKIMORI_API_ORIGIN');
  }

  try {
    // Snapshot merge rules recognize TMDB posters by this host.
    const imageOrigin = new URL(providers.tmdb.imageOrigin);

    if (imageOrigin.hostname !== TMDB_IMAGE_HOST || imageOrigin.port)
      invalid.add('TMDB_IMAGE_ORIGIN');
  } catch {
    invalid.add('TMDB_IMAGE_ORIGIN');
  }

  if (invalid.size) throw new EnvironmentValidationError([...invalid].sort());

  return {
    mode,
    swaggerEnabled,
    port,
    databaseUrl,
    websiteOrigins,
    extensionOrigins,
    sessionSecret,
    encryptionKey,
    google,
    auth,
    catalog,
    providers,
    sentryDsn,
  };
}

/** Formats trusted configuration failures while suppressing arbitrary startup exception details. */
export function startupFailureMessage(error: unknown): string {
  if (!(error instanceof EnvironmentValidationError))
    return 'API startup failed; verify server configuration and availability';

  const guidance = error.fields.includes('EXTENSION_ORIGINS')
    ? ' EXTENSION_ORIGINS must be empty or contain chrome-extension://<extension-id>; put website URLs in WEBSITE_ORIGINS.'
    : '';

  return `API startup failed: ${error.message}. Check apps/api/.env.${guidance}`;
}

/** Loads the local environment file before validating effective process configuration. */
export function loadEnvironment() {
  config({ path: resolve(__dirname, '../../.env'), quiet: true });

  return validateEnvironment(process.env);
}

export type ApiEnvironment = ReturnType<typeof validateEnvironment>;
