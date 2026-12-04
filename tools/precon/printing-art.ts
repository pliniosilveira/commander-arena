// The part of the workflow "Precon printings" that stores the pictures of the listed printings: for each precon the app offers
// (`apps/web/src/precons/snapshots/*.json`), the links of every printing its decklist names (`1x Name (set) number`), asked of Scryfall by
// set and collector number (`fetchPrintingArt`, packages/cards), so the board draws them at once. Only the `printingArt` field of a snapshot is
// written: the stored card data is not touched, so no card needs support work. A snapshot whose requests failed is left as it was.

import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  fetchPrintingArt,
  listedPrintings,
  type RequestQueue,
  sortedPrintingArt,
} from '@commander-arena/cards';

export interface ArtOutcome {
  readonly id: string;
  readonly status: 'updated' | 'unchanged' | 'none' | 'failed';
  readonly detail: string;
}

/** Fill the `printingArt` of each snapshot in `snapshotsDir` from Scryfall's answers through `queue`. */
export async function refreshPrintingArt(
  snapshotsDir: string,
  queue: Pick<RequestQueue, 'request'>,
): Promise<ArtOutcome[]> {
  const outcomes: ArtOutcome[] = [];
  for (const file of (await readdir(snapshotsDir)).filter((f) => f.endsWith('.json')).sort()) {
    const full = path.join(snapshotsDir, file);
    const text = await readFile(full, 'utf8');
    const snapshot = JSON.parse(text) as Record<string, unknown>;
    const id = typeof snapshot.id === 'string' ? snapshot.id : file.replace(/\.json$/, '');
    if (typeof snapshot.decklist !== 'string') continue;
    const wanted = listedPrintings(snapshot.decklist);
    if (wanted.length === 0) {
      outcomes.push({ id, status: 'none', detail: 'the decklist names no printing' });
      continue;
    }
    const { art, failedRequests } = await fetchPrintingArt(queue, wanted);
    if (failedRequests > 0) {
      outcomes.push({
        id,
        status: 'failed',
        detail: `${failedRequests} request(s) to Scryfall failed; the file is left as it was`,
      });
      continue;
    }
    const { printingArt: _old, ...rest } = snapshot;
    const next = `${JSON.stringify({ ...rest, printingArt: sortedPrintingArt(art) }, null, 2)}\n`;
    const found = `${Object.keys(art).length} of ${wanted.length} printings`;
    if (next === text) {
      outcomes.push({ id, status: 'unchanged', detail: `already has the pictures (${found})` });
    } else {
      await writeFile(full, next);
      outcomes.push({ id, status: 'updated', detail: `pictures of ${found}` });
    }
  }
  return outcomes;
}
