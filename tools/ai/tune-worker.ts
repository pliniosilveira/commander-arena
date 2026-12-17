// A worker process of `tools/ai/tune.ts --workers <n>`: started with `fork`, it loads the precon decks once,
// then plays the pairs the parent sends and replies with theta+'s score in each game. The parent sums the results, so
// the order in which workers finish never changes a run: `--workers` changes only how fast it goes.
//
// Message in:  { id, plus, minus, seats, pairs: [{ gameSeed, deck }], limits: { maxTurns, maxActions } }
// Message out: { id, scores: number[] }   (theta+'s score in each game, `pairScores`, in the order of `pairs`)

import '../corpus/register.ts';
import type { AgentFactory, PartialWeights } from '@commander-arena/ai';

export interface WorkRequest {
  readonly id: number;
  readonly plus: PartialWeights;
  readonly minus: PartialWeights;
  readonly seats: number;
  readonly pairs: readonly { readonly gameSeed: number; readonly deck: number }[];
  readonly limits: { readonly maxTurns: number; readonly maxActions: number };
}

export interface WorkReply {
  readonly id: number;
  readonly scores: readonly number[];
}

const { HeuristicAgent, withWeights } = await import('@commander-arena/ai');
const { loadPreconDecks, mirrorPairs, tableSets } = await import('./precons.ts');
const { pairScores } = await import('./table-duel.ts');
const loaded = (await loadPreconDecks()).decks;
const decks = mirrorPairs(loaded);
const fill: AgentFactory = { label: 'default', create: (s) => new HeuristicAgent({ seed: s }) };

const agentOf = (label: string, partial: PartialWeights): AgentFactory => {
  const weights = withWeights(partial);
  return { label, create: (s) => new HeuristicAgent({ seed: s, weights }) };
};

process.on('message', async (message: WorkRequest) => {
  const a = agentOf('theta+', message.plus);
  const b = agentOf('theta-', message.minus);
  const sets = message.seats > 2 ? tableSets(loaded, message.seats) : [];
  const scores: number[] = [];
  for (const pair of message.pairs) {
    const played = await pairScores({
      a,
      b,
      fill,
      seats: message.seats,
      decks: message.seats > 2 ? (sets[pair.deck] ?? []) : (decks[pair.deck] ?? []),
      seed: pair.gameSeed,
      limits: message.limits,
    });
    scores.push(...played);
  }
  process.send?.({ id: message.id, scores } satisfies WorkReply);
});
process.send?.({ ready: true });
