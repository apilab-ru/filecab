import { defineConfig } from 'wxt';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import { readFileSync } from 'node:fs';

/**
 * Public key of development builds. It fixes the development extension ID
 * (eoejmalflofghlmffkkcogahnjmkminj) for the website and the browser tests. The private key is
 * not kept. Production builds have no key: the Chrome Web Store assigns their ID.
 */
const DEVELOPMENT_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAwaVI5J/KVTWzZE3DlwHq9xjSyQ6MfYP63bfVz1T2UZbbuYouQRxPF/K4DqjaF7MWNe1IQpUJrC9NBS1nkwgKwhp5Zf1Wr896+GoNFDjPyJFuevVjmlSN4qPZ/LIogFwhozsI+PRL2PmEbrec+HRTn+dYVOirADX8/9//BGoprmizw7n7pqG6fqwWGdlVLkAmMmm9kgLI7STKePJHSwHqeLWrsJH0c24ct5ybXGOp5zUWYScSF2IN5uOUqG+L9XgQ4IgbvAywdPGg3OPGOXe0A2WYJ9P3fxT4QsGzJiPbVd2ZbpMoWpKrfCZMVE2z+B1Pd/LB2Xo+vtO33a3rf1aOBwIDAQAB';

// Source maps are built and uploaded only when a Sentry token is present. The upload deletes
// them, so the store archive never contains them.
const SENTRY_AUTH_TOKEN = process.env.SENTRY_AUTH_TOKEN?.trim() || undefined;

const VERSION: string = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
).version;

export default defineConfig({
  outDir: 'output',
  modules: ['@wxt-dev/module-react'],
  vite: ({ mode }) => {
    const upload = Boolean(SENTRY_AUTH_TOKEN) && mode === 'production';

    return {
      plugins: upload
        ? [
            sentryVitePlugin({
              org: 'apilab',
              project: 'filecab-front',
              authToken: SENTRY_AUTH_TOKEN,
              telemetry: false,
              release: { name: `extension@${VERSION}` },
              sourcemaps: { filesToDeleteAfterUpload: ['./output/**/*.map'] },
            }),
          ]
        : [],
      build: { sourcemap: upload ? ('hidden' as const) : false },
    };
  },
  // WXT loads .env.[mode] files after it evaluates this file, so read env vars lazily.
  manifest: ({ mode }) => {
    const apiOrigin = process.env.WXT_PUBLIC_API_ORIGIN ?? 'http://127.0.0.1:3001';
    const website = new URL(process.env.WXT_PUBLIC_WEBSITE_ORIGIN ?? 'http://127.0.0.1:5173');
    // The pattern has no port; the worker still checks the exact origin, port included.
    const websitePattern = `${website.protocol}//${website.hostname}/*`;
    const development = mode === 'development';
    const icon = development ? 'icon-dev.png' : 'wish-list-icon.png';

    return {
      name: development ? 'Filecab (dev)' : '__MSG_extensionName__',
      default_locale: 'en',
      permissions: ['identity', 'storage', 'activeTab', 'scripting'],
      host_permissions: [`${new URL(apiOrigin).origin}/*`],
      description: '__MSG_extensionDescription__',
      icons: { 48: icon },
      action: { default_icon: icon },
      // Only the website may message the worker. Development builds add the local website.
      externally_connectable: {
        matches: [
          ...new Set(['https://filecab.apilab.ru/*', ...(development ? [websitePattern] : [])]),
        ],
      },
      ...(development ? { key: DEVELOPMENT_KEY } : {}),
    };
  },
});
