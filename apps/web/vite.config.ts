import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import { execSync } from 'node:child_process';

// The owner library loads the storage package lazily. Prebundling its dependencies at startup
// keeps the dev server from reloading the page when the library opens for the first time.
const LOCAL_LIBRARY_DEPENDENCIES = [
  'rxdb/plugins/core',
  'rxdb/plugins/storage-dexie',
  'rxdb/plugins/migration-schema',
  'rxdb/plugins/replication',
  'rxdb/plugins/utils',
  'ajv/dist/runtime/ucs2length.js',
  'ajv-formats/dist/formats.js',
].map((name) => `@filecab/local-library > ${name}`);

// Source maps are built and uploaded only when a Sentry token is present. The upload deletes
// them, so the published website never serves them.
const SENTRY_AUTH_TOKEN = process.env.SENTRY_AUTH_TOKEN?.trim() || undefined;

/** Returns the commit of the build, or undefined outside a git checkout. */
function commitSha(): string | undefined {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;

  try {
    return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return undefined;
  }
}

export default defineConfig(() => {
  const sha = SENTRY_AUTH_TOKEN ? commitSha() : undefined;

  return {
    plugins: [
      react(),
      ...(SENTRY_AUTH_TOKEN
        ? [
            sentryVitePlugin({
              org: 'apilab',
              project: 'filecab-front',
              authToken: SENTRY_AUTH_TOKEN,
              telemetry: false,
              release: { name: sha ? `web@${sha}` : undefined },
              sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
            }),
          ]
        : []),
    ],
    build: { sourcemap: SENTRY_AUTH_TOKEN ? ('hidden' as const) : false },
    optimizeDeps: { include: LOCAL_LIBRARY_DEPENDENCIES },
  };
});
