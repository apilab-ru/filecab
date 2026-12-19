import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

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

export default defineConfig({
  plugins: [react()],
  optimizeDeps: { include: LOCAL_LIBRARY_DEPENDENCIES },
});
