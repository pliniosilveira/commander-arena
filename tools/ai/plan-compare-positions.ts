// Where the positions of tools/ai/plan-compare.ts come from, shared with tools/ai/plan-review.ts (which rebuilds the positions of an
// older --out file that did not save them): self-play games of two HeuristicAgents on the precons, or the AI seats of a
// "Share my games" file. Both are deterministic, so the same arguments give the same positions.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { DeckConfig } from '@commander-arena/engine';
import { incompatibility, messageOf, readHistoryFile } from './human-compare-core.ts';
import { type Position, recordedPositions, selfPlayPositions } from './plan-compare-core.ts';
import { buildDeck, readSnapshots } from './precons.ts';

/** The plan moments of `games` self-play games, each on two different precons chosen from the seed. Throws when none can be played. */
export async function selfPlayCandidates(
  games: number,
  seed: number,
  progress: (message: string) => void,
): Promise<Position[]> {
  const { snapshots } = readSnapshots();
  if (snapshots.length < 2) throw new Error('self-play needs at least two precon snapshots');
  const deckAt = async (start: number): Promise<{ name: string; deck: DeckConfig }> => {
    for (let k = 0; k < snapshots.length; k += 1) {
      const snapshot = snapshots[(start + k) % snapshots.length];
      if (snapshot === undefined) continue;
      const built = await buildDeck(snapshot);
      if (built.ok) return { name: snapshot.name, deck: built.deck };
    }
    throw new Error('no precon can be played');
  };
  const all: Position[] = [];
  for (let g = 0; g < games; g += 1) {
    const first = (seed * 7 + g * 13) % snapshots.length;
    const a = await deckAt(first);
    const b = await deckAt(first + 1 + ((seed + g * 5) % (snapshots.length - 1)));
    progress(`self-play game ${g + 1}/${games}: ${a.name} against ${b.name}`);
    all.push(
      ...(await selfPlayPositions(
        [a.deck, b.deck],
        seed * 1000 + g,
        `self-play ${g + 1} (${a.name} against ${b.name})`,
      )),
    );
  }
  return all;
}

/** The plan moments of the AI seats of the games of a "Share my games" file; a game that cannot be used is skipped, saying why. */
export async function fileCandidates(
  file: string,
  progress: (message: string) => void,
): Promise<Position[]> {
  const parsed = readHistoryFile(new Uint8Array(await readFile(path.resolve(file))));
  const all: Position[] = [];
  for (const [i, entry] of parsed.entries()) {
    const n = i + 1;
    if (!entry.ok) {
      progress(`game ${n}: skipped, it is damaged: ${entry.reason}`);
      continue;
    }
    const skip = incompatibility(entry.game);
    if (skip !== null) {
      progress(`game ${n}: skipped, ${skip}`);
      continue;
    }
    try {
      all.push(...(await recordedPositions(entry.game, `game ${n} (seed ${entry.game.seed})`)));
    } catch (error) {
      progress(`game ${n}: does not replay: ${messageOf(error)}`);
    }
  }
  return all;
}
