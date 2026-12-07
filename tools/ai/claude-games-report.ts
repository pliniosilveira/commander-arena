// The report of tools/ai/claude-games.ts: each setup's score against the offline AI over its pairs (benchmark-stats.ts: the pair is
// the unit, a 95% interval, a verdict), what its games cost and how its calls went, and each setup set against the first one on the
// pairs both played. A pair with a game the spending cap cut is left out of everything and counted apart.

import { type PairRecord, pairScore, summarize, Z95 } from './benchmark-stats.ts';
import { emptyUse, type GameRecord, type ModelUse, type PairResult } from './claude-games-core.ts';

const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
const usd = (x: number) => `$${x.toFixed(x < 1 ? 4 : 2)}`;
const points = (x: number) => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)}`;
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const total = (r: Readonly<Record<string, number>>) => sum(Object.values(r));

/**
 * Fewer pairs than this get no verdict: the interval is the normal approximation over the pair scores, which is sound for many pairs
 * and far too sure of itself for a handful.
 */
export const MIN_PAIRS = 10;
const FEW = `fewer than ${MIN_PAIRS} pairs: no verdict`;

const whole = (pair: PairResult) => !pair.games.some((g) => g.capped);

const recordOf = (pair: PairResult): PairRecord => ({
  seed: pair.seed,
  deck: pair.index,
  games: [pair.games[0].outcome, pair.games[1].outcome],
  turns: [pair.games[0].turns, pair.games[1].turns],
});

function addInto(into: Record<string, number>, from: Readonly<Record<string, number>>): void {
  for (const [key, n] of Object.entries(from)) into[key] = (into[key] ?? 0) + n;
}

const listed = (r: Readonly<Record<string, number>>) =>
  Object.keys(r).length === 0
    ? 'none'
    : Object.entries(r)
        .sort((a, b) => b[1] - a[1])
        .map(([key, n]) => `${n} ${key}`)
        .join(', ');

/** The mean of the paired gaps (setup minus reference, in score) with its 95% half-width; null with fewer than two pairs. */
export function pairedGap(
  setup: readonly PairResult[],
  reference: readonly PairResult[],
): { pairs: number; mean: number; half: number } | null {
  const other = new Map(reference.map((p) => [p.index, p]));
  const gaps = setup.flatMap((p) => {
    const ref = other.get(p.index);
    return ref === undefined ? [] : [pairScore(recordOf(p)) - pairScore(recordOf(ref))];
  });
  const n = gaps.length;
  if (n < 2) return null;
  const mean = sum(gaps) / n;
  const variance = sum(gaps.map((g) => (g - mean) ** 2)) / (n - 1);
  return { pairs: n, mean, half: Z95 * Math.sqrt(variance / n) };
}

export interface ReportOptions {
  readonly setups: readonly string[];
  readonly spentUsd: number;
  readonly capUsd: number;
  readonly notStarted: number;
}

export function gamesText(all: readonly PairResult[], options: ReportOptions): string {
  const of = (name: string) => all.filter((p) => p.setup === name && whole(p));
  const cut = all.filter((p) => !whole(p)).length;
  const lines: string[] = [
    `Each setup against the offline AI, in pairs of games (one seed, two precons, the seats swapped). Spent ${usd(options.spentUsd)} of a cap of ${usd(options.capUsd)}.`,
  ];
  if (cut > 0 || options.notStarted > 0) {
    lines.push(
      `The spending cap stopped the run early: ${options.notStarted} pairs were not started and ${cut} were cut and are left out.`,
    );
  }
  lines.push(
    '',
    'Score: a win 1, a loss 0, a draw or a game without a result 1/2; 50% is the offline AI itself.',
    '',
    '| Setup | Pairs | Wins | Losses | Draws | Unfinished | Score | 95% interval | Against the offline AI | Turns |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  );
  for (const name of options.setups) {
    const s = summarize(of(name).map(recordOf));
    const verdict =
      s.pairs < MIN_PAIRS ? FEW : s.verdict === 'inconclusive' ? 'no difference found' : s.verdict;
    lines.push(
      `| ${name} | ${s.pairs} | ${s.wins} | ${s.losses} | ${s.draws} | ${s.unfinished} | ${pct(s.score)} | ${pct(s.low)} to ${pct(s.high)} | ${verdict} | ${s.averageTurns.toFixed(1)} |`,
    );
  }

  lines.push(
    '',
    'A game, on average (differs: the share of the decisions a plan made where the offline AI would have done something else):',
    '',
    '| Setup | Cost | Calls | Plans and replans | Checks | Failed calls | Went offline | Wait a call | Longest wait | Differs |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  );
  const failures: [string, Record<string, number>][] = [];
  const models: [string, Record<string, ModelUse>][] = [];
  for (const name of options.setups) {
    const games: GameRecord[] = of(name).flatMap((p) => [...p.games]);
    const n = games.length;
    const calls = sum(games.map((g) => total(g.calls)));
    if (n === 0 || calls === 0) {
      lines.push(`| ${name} | ${usd(0)} | 0 | - | - | - | - | - | - | - |`);
      continue;
    }
    const kind = (k: string) => sum(games.map((g) => g.calls[k] ?? 0));
    const failed: Record<string, number> = {};
    const used: Record<string, ModelUse> = {};
    for (const g of games) {
      addInto(failed, g.failures);
      for (const [model, use] of Object.entries(g.models)) {
        const into = used[model] ?? emptyUse();
        used[model] = into;
        for (const key of Object.keys(into) as (keyof ModelUse)[]) into[key] += use[key];
      }
    }
    failures.push([name, failed]);
    models.push([name, used]);
    const decided = sum(games.map((g) => g.agreed + g.disagreed));
    lines.push(
      `| ${name} | ${usd(sum(games.map((g) => g.costUsd)) / n)} | ${(calls / n).toFixed(1)} | ${((kind('plan') + kind('replan')) / n).toFixed(1)} | ${(kind('check') / n).toFixed(1)} | ${(total(failed) / n).toFixed(1)} | ${(sum(games.map((g) => g.wentOffline)) / n).toFixed(1)} | ${(sum(games.map((g) => g.waitMs)) / calls / 1000).toFixed(1)} s | ${(Math.max(...games.map((g) => g.longestWaitMs)) / 1000).toFixed(1)} s | ${decided === 0 ? '-' : pct(sum(games.map((g) => g.disagreed)) / decided)} |`,
    );
  }

  if (models.length > 0) {
    lines.push(
      '',
      'Tokens by the model that answered (from the cache: the share of the input read from the prompt cache):',
      '',
      '| Setup | Model | Calls | Input | Cache read | Cache write | Output | From the cache | Cost |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    );
    for (const [name, used] of models) {
      for (const [model, u] of Object.entries(used).sort((a, b) => b[1].costUsd - a[1].costUsd)) {
        const sent = u.input + u.cacheRead + u.cacheWrite;
        lines.push(
          `| ${name} | ${model} | ${u.calls} | ${u.input} | ${u.cacheRead} | ${u.cacheWrite} | ${u.output} | ${sent === 0 ? '-' : pct(u.cacheRead / sent)} | ${usd(u.costUsd)} |`,
        );
      }
    }
    lines.push('', 'Failed calls:', '');
    for (const [name, failed] of failures) lines.push(`- ${name}: ${listed(failed)}`);
  }

  const [first, ...rest] = options.setups;
  if (first !== undefined && rest.length > 0) {
    lines.push(
      '',
      `Against ${first}, on the pairs both played (score points, the setup minus ${first}, with the 95% interval):`,
      '',
    );
    for (const name of rest) {
      const gap = pairedGap(of(name), of(first));
      if (gap === null) {
        lines.push(`- ${name}: fewer than two pairs in common`);
        continue;
      }
      const verdict =
        gap.pairs < MIN_PAIRS
          ? FEW
          : gap.mean - gap.half > 0
            ? `${name} better`
            : gap.mean + gap.half < 0
              ? `${name} worse`
              : 'no difference found';
      lines.push(
        `- ${name}: ${points(gap.mean)} (${points(gap.mean - gap.half)} to ${points(gap.mean + gap.half)}) over ${gap.pairs} pairs: ${verdict}`,
      );
    }
  }
  lines.push(
    '',
    '"No difference found" is not "the same": the interval says how large a difference this many pairs could still hide.',
  );
  return lines.join('\n');
}
