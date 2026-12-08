// Plays whole games of the Claude opponent against the offline AI, to answer with a win rate what a planner setup is worth and what
// it costs: does Claude beat the offline AI at all, and does a cheaper setup score as well as the app's default?
//
//   node tools/ai/claude-games.ts --pairs 20 --setups tiers,haiku --dry-run
//   ANTHROPIC_API_KEY=... node tools/ai/claude-games.ts --pairs 20 --setups tiers,haiku --max-cost 5 --out games.json
//   node tools/ai/claude-games.ts --pairs 4 --setups offline        (no key, no call: the offline AI against itself, exactly 50%)
//   ANTHROPIC_API_KEY=... node tools/ai/claude-games.ts --pairs 20 --setups tiers,tiers+profile,tiers@medium --timeout-scale 2
//
// --setups     what plays against the offline AI, the first being the reference of the comparison between setups: tiers (the app's
//              default: Haiku checks, Sonnet plans, Opus for an escalation), haiku, sonnet, opus (that model in every role) and
//              offline (the offline AI itself, no call). Default tiers,haiku. A Claude setup may add a thinking effort for every
//              role, @low, @medium or @high (the app uses low), and +profile for the opponents' deck profiles in the prompt:
//              tiers@medium, sonnet+profile, tiers@medium+profile (tools/ai/claude-setup-spec.ts)
// --timeout-scale  multiply the app's time limit of each call by this (default 1); a higher effort thinks longer, and a call past
//              its limit counts as failed, as in the app
// --pairs      pairs of games for each setup: one seed on two different precons, played twice with the seats swapped (default 20)
// --seed       the first game seed (default 1); pair i plays seed + i
// --max-cost   the spending cap of the whole run in US dollars (default 5): no pair starts that would probably pass it, and once it
//              is reached no call goes out (a game cut this way is left out of the result)
// --parallel   pairs played at the same time (default 4); the games mostly wait on the API. With more than 1 the waits in the report
//              include time spent behind another game's thinking
// --max-turns  the turn limit of a game (default: the benchmark's)
// --dry-run    list the matchups, a guess of the cost and how wide the interval will be; no game is played, no call goes out
// --out        write every game as JSON, rewritten after each pair, so a run that is stopped keeps what it played
//
// The API key is read from the environment variable ANTHROPIC_API_KEY only; it is never an argument, never printed, never written.
// Calls cost money and the run is long: a game of a Claude setup takes a few minutes, mostly waiting. A win rate needs many games:
// 20 pairs tell a large difference only (the interval is about 15 points to each side), 100 pairs about 7 points.
// What a pair is, what the score means and what differs from the web game is in tools/ai/claude-games-core.ts.

import '../corpus/register.ts';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    setups: { type: 'string', default: 'tiers,haiku' },
    pairs: { type: 'string', default: '20' },
    seed: { type: 'string', default: '1' },
    'max-cost': { type: 'string', default: '5' },
    parallel: { type: 'string', default: '4' },
    'max-turns': { type: 'string' },
    'timeout-scale': { type: 'string', default: '1' },
    'dry-run': { type: 'boolean', default: false },
    out: { type: 'string' },
  },
});

const fail = (message: string): never => {
  process.stderr.write(`${message}\n`);
  process.exit(2);
};
const progress = (message: string) => process.stderr.write(`${message}\n`);
const whole = (name: string, text: string, min: number): number => {
  const n = Number(text);
  if (!Number.isInteger(n) || n < min) fail(`--${name} must be a whole number of at least ${min}`);
  return n;
};
const pairs = whole('pairs', values.pairs, 1);
const seed = whole('seed', values.seed, 0);
const parallel = whole('parallel', values.parallel, 1);
const maxTurns =
  values['max-turns'] === undefined ? null : whole('max-turns', values['max-turns'], 1);
const capUsd = Number(values['max-cost']);
if (!Number.isFinite(capUsd) || capUsd < 0) fail('--max-cost must be an amount in US dollars');
const timeoutScale = Number(values['timeout-scale']);
if (!Number.isFinite(timeoutScale) || timeoutScale < 1)
  fail('--timeout-scale must be a number of at least 1');
function apiKeyOf(): string {
  return process.env.ANTHROPIC_API_KEY?.trim() ?? '';
}

const { MATCH_LIMITS } = await import('@commander-arena/ai');
const { OFFLINE, runGames, schedule } = await import('./claude-games-core.ts');
const { gamesText } = await import('./claude-games-report.ts');
const { setupOf } = await import('./claude-games-setups.ts');
const { loadPreconDecks } = await import('./precons.ts');

const names = values.setups.split(',').map((s) => s.trim());
const setups = names.map((name) => {
  try {
    return setupOf(name, apiKeyOf(), undefined, timeoutScale);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
});
if (new Set(names).size !== names.length) fail('--setups names a setup twice');
const calling = names.filter((n) => n !== OFFLINE.name);
const apiKey = apiKeyOf();
if (!values['dry-run'] && calling.length > 0 && apiKey === '') {
  fail(
    'The setups that call Claude need your API key in the environment variable ANTHROPIC_API_KEY. Use --dry-run to see the matchups and a guess of the cost without a call.',
  );
}

const loaded = await loadPreconDecks();
for (const problem of loaded.problems) progress(`precon left out: ${problem}`);
if (loaded.decks.length < 2) fail('a game needs two precons that can be played');
const matchups = schedule(loaded.decks, pairs, seed);

if (values['dry-run']) {
  const lines = matchups.map(
    (m) => `${m.index + 1}. seed ${m.seed}: ${m.names[0]} against ${m.names[1]}`,
  );
  lines.push('', `${pairs} pairs, ${2 * pairs} games for each setup.`);
  let guess = 0;
  for (const setup of setups) {
    const cost = 2 * pairs * setup.guessUsd;
    guess += cost;
    lines.push(
      setup.advisor === null
        ? `${setup.name}: no call`
        : `${setup.name}: about $${cost.toFixed(2)} (a guess of $${setup.guessUsd.toFixed(2)} a game; the run reports the real cost)`,
    );
  }
  lines.push(
    `Guess for the run: $${guess.toFixed(2)}; the cap is $${capUsd.toFixed(2)}${guess > capUsd ? ', so the run would stop early' : ''}.`,
    `With ${pairs} pairs the 95% interval of a score is roughly ${Math.round((196 * 0.35) / Math.sqrt(pairs))} points to each side (it shrinks with the square root of the pairs).`,
  );
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exit(0);
}

const write = (all: readonly unknown[], spentUsd: number): void => {
  if (values.out === undefined) return;
  writeFileSync(
    path.resolve(values.out),
    JSON.stringify({ setups: names, seed, pairs, capUsd, spentUsd, results: all }, null, 1),
  );
};
const started = performance.now();
const result = await runGames(setups, matchups, {
  parallel,
  capUsd,
  now: () => performance.now(),
  ...(maxTurns === null ? {} : { limits: { ...MATCH_LIMITS, maxTurns } }),
  onPair: (pair, all, spentUsd) => {
    const cost = pair.games[0].costUsd + pair.games[1].costUsd;
    progress(
      `${all.length}/${setups.length * matchups.length} ${pair.setup}, pair ${pair.index + 1} (${pair.decks[0]} against ${pair.decks[1]}): ${pair.games[0].outcome}, ${pair.games[1].outcome}; $${cost.toFixed(3)}, $${spentUsd.toFixed(2)} spent, ${Math.round((performance.now() - started) / 60_000)} min`,
    );
    write(all, spentUsd);
  },
});
write(result.pairs, result.spentUsd);
process.stdout.write(
  `${gamesText(result.pairs, { setups: names, spentUsd: result.spentUsd, capUsd, notStarted: result.notStarted })}\n`,
);
if (values.out !== undefined) progress(`written: ${path.resolve(values.out)}`);
