import { defineConfig } from 'wxt';

/**
 * Public key of development builds. It fixes the development extension ID
 * (eoejmalflofghlmffkkcogahnjmkminj) for the website and the browser tests. The private key is
 * not kept. Production builds have no key: the Chrome Web Store assigns their ID.
 */
const DEVELOPMENT_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAwaVI5J/KVTWzZE3DlwHq9xjSyQ6MfYP63bfVz1T2UZbbuYouQRxPF/K4DqjaF7MWNe1IQpUJrC9NBS1nkwgKwhp5Zf1Wr896+GoNFDjPyJFuevVjmlSN4qPZ/LIogFwhozsI+PRL2PmEbrec+HRTn+dYVOirADX8/9//BGoprmizw7n7pqG6fqwWGdlVLkAmMmm9kgLI7STKePJHSwHqeLWrsJH0c24ct5ybXGOp5zUWYScSF2IN5uOUqG+L9XgQ4IgbvAywdPGg3OPGOXe0A2WYJ9P3fxT4QsGzJiPbVd2ZbpMoWpKrfCZMVE2z+B1Pd/LB2Xo+vtO33a3rf1aOBwIDAQAB';

export default defineConfig({
  outDir: 'output',
  modules: ['@wxt-dev/module-react'],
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
