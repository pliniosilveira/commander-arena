// The default folder of the baseline agent code (git ignores it): `tools/ai/baseline.ts` writes it,
// `tools/ai/blunder-rate.ts` reads it.

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_BASELINE_FOLDER = join(dirname(fileURLToPath(import.meta.url)), '.baseline');
