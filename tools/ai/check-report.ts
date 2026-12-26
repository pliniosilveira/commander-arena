// The engine check of the AI coach (issue 627): what the engine can PROVE about a reported AI decision.
//
//   node tools/ai/check-report.ts --body <issue description file> [--options] [--steps <n>]
//
// Rebuilds the reported position (tools/ai/report-replay.ts) and asks the detectors of the blunder rate
// (tools/ai/blunders/) about two answers to it: the move the report is about, followed by the AI seat's own
// recorded actions for as long as the engine accepts them, and the move this tree's HeuristicAgent makes there now.
//   an attack declaration: a win missed, a suicidal attack, an attacker lost for nothing;
//   a block declaration: a fatal block (it loses in this combat, and another block survives) and a dominated
//   block (another block ends the turn the same with more left for the agent);
//   a play at priority (a spell, an ability, a land): a play that only cost something, or was wasted by the end of the turn.
// Nothing is played out to a result and no evaluator is read: a verdict is a line of play the engine carried
// through, or "undecided". Any other kind of decision (a target, a mode) has no detector: the coach
// judges it by the cards and the rules and writes the position as a blunder-suite test.
//
// --options  list the legal actions of the reported decision as JSON lines, and stop
// --steps    the engine actions a proof may use (default: the detectors' own)
//
// Exit 0 when the position was checked, 1 when the report does not replay, 2 on bad arguments.

import '../corpus/register.ts';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import type { Action } from '@commander-arena/engine';

const { values } = parseArgs({
  options: {
    body: { type: 'string' },
    options: { type: 'boolean', default: false },
    steps: { type: 'string' },
  },
});
const fail = (message: string): never => {
  process.stderr.write(`${message}\n`);
  process.exit(2);
};
if (values.body === undefined)
  fail('usage: node tools/ai/check-report.ts --body <file> [--options] [--steps <n>]');
const steps = values.steps === undefined ? undefined : Number(values.steps);
if (steps !== undefined && (!Number.isInteger(steps) || steps < 1))
  fail('--steps must be a whole number >= 1');

const { reportOfBody, replayReport } = await import('./report-replay.ts');
const { scryfallLookup } = await import('./report-cards.ts');
const { applyAction, getLegalActions, getView } = await import('@commander-arena/engine');
const { HeuristicAgent, summarizeAction } = await import('@commander-arena/ai');
const { decideWith, judgeBlockWith, judgePlayWith, judgeWith } = await import('./blunders/rate.ts');

const report = reportOfBody(await readFile(path.resolve(values.body as string), 'utf8'));
const replay = await replayReport(report, scryfallLookup);
if (!replay.ok) {
  process.stdout.write(`The report does not replay: ${replay.reason}\n`);
  process.exit(1);
}
const state = replay.position;
const seat = report.aiSeat;
const view = getView(state, seat);

if (values.options) {
  for (const [index, action] of getLegalActions(state, seat).entries()) {
    process.stdout.write(
      `${JSON.stringify({ index, summary: summarizeAction(view, action), action })}\n`,
    );
  }
  process.exit(0);
}

const now = () => decideWith(new HeuristicAgent({ seed: 1 }));

/** The recorded actions of the AI seat from the reported one on, while the engine accepts them; then this tree's agent. */
function recorded(): ReturnType<typeof decideWith> {
  const queue = report.actions
    .slice(report.reported)
    .filter((entry) => entry.seat === seat)
    .map((entry) => entry.action as Action);
  const after = now();
  let following = true;
  return async (s, who) => {
    const next = queue[0];
    if (following && who === seat && next !== undefined && applyAction(s, who, next).ok) {
      queue.shift();
      return next;
    }
    following = false;
    return after(s, who);
  };
}

const position = { label: 'the reported decision', state, seat };
const answers = [
  ['reported', recorded],
  ['this tree now', now],
] as const;
const kind = state.pending?.kind;
const lines: string[] = [];
if (kind === 'declareAttackers') {
  for (const [label, decide] of answers) {
    const row = await judgeWith({ ...position, kind: 'attack' }, decide(), steps);
    lines.push(
      `${label}: ${row.summary}`,
      `  win missed: ${row.lethal}; suicidal attack: ${row.suicide}; attacker lost for nothing: ${row.waste}`,
      ...(row.proof === undefined ? [] : [`  proof: ${row.proof}`]),
    );
  }
} else if (kind === 'declareBlockers') {
  for (const [label, decide] of answers) {
    const row = await judgeBlockWith({ ...position, kind: 'block' }, decide(), steps);
    lines.push(
      `${label}: ${row.summary}`,
      `  fatal block: ${row.block}`,
      `  dominated block: ${row.dominated}`,
      ...(row.proof === undefined ? [] : [`  proof: ${row.proof}`]),
    );
  }
} else if (kind === 'priority') {
  for (const [label, decide] of answers) {
    const row = await judgePlayWith({ ...position, kind: 'play' }, decide(), steps);
    lines.push(
      `${label}: ${row.summary}`,
      `  play that did nothing for the agent: ${row.harm}`,
      ...(row.proof === undefined ? [] : [`  proof: ${row.proof}`]),
    );
  }
} else {
  lines.push(
    `No detector covers a "${kind ?? 'no'}" decision: judge it by the cards and the rules, and write the position as a blunder-suite test.`,
  );
}
process.stdout.write(`${lines.join('\n')}\n`);
