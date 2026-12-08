import { defineConfig } from 'wxt';

export default defineConfig({
  outDir: 'output',
  modules: ['@wxt-dev/module-react'],
  // WXT loads .env.[mode] files after it evaluates this file, so read env vars lazily.
  manifest: ({ mode }) => {
    const apiOrigin = process.env.WXT_PUBLIC_API_ORIGIN ?? 'http://127.0.0.1:3001';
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
    };
  },
});
