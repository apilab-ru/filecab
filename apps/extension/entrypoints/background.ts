import { defineBackground } from 'wxt/utils/define-background';

import { registerAuthWorker } from '../src/auth/worker';
import { startErrorReporting } from '../src/instrumentation/sentry';

export default defineBackground(() => {
  startErrorReporting();
  registerAuthWorker();
});
