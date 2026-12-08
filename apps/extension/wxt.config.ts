import { defineConfig } from 'wxt';

export default defineConfig({
  outDir: 'output',
  modules: ['@wxt-dev/module-react'],
  // WXT loads .env.[mode] files after it evaluates this file, so read env vars lazily.
  manifest: () => {
    const apiOrigin = process.env.WXT_PUBLIC_API_ORIGIN ?? 'http://127.0.0.1:3001';

    return {
      name: '__MSG_extensionName__',
      default_locale: 'en',
      permissions: ['identity', 'storage', 'activeTab', 'scripting'],
      host_permissions: [`${new URL(apiOrigin).origin}/*`],
      description: '__MSG_extensionDescription__',
      icons: { 48: 'wish-list-icon.png' },
      action: { default_icon: 'wish-list-icon.png' },
    };
  },
});
