import { setFailed } from './actions.js';
import { run } from './run.js';

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  setFailed(message);
});
