import { initErrorReporting } from '@filecab/library/error-reporting';

initErrorReporting({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  environment: import.meta.env.MODE,
  application: 'web',
});
