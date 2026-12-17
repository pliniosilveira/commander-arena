/**
 * The turn order can be reversed (Aeon Engine, `GameState.turnOrderReversed`): the rules read it through the helpers of `state/ops.ts` (`seatsInOrder`, `seatAfter`, `turnOrderRank`,
 * `turnOrderStep`, `apnapOrder`), never by counting seats themselves. This test reads the sources under `src/rules` and fails on a modulo over the number of seats outside the helpers,
 * and on a read of `turnOrderReversed` outside `state/ops.ts` and `rules/turn-order.ts`. A modulo that is meant (a seat numbering that is not an order of turns) says so with
 * the comment `physical seat` on the same line.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const SRC = join(__dirname, '..', 'src');
const RULES = join(SRC, 'rules');

const SEAT_MODULO = /%\s*(state\.seats\.length|count\b|n\b|seatCount|seats\.length)/;
const FLAG_READ = /\bturnOrderReversed\b/;

function lines(dir: string): { file: string; line: string; at: number }[] {
  const out: { file: string; line: string; at: number }[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.ts')) continue;
    readFileSync(join(dir, name), 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (!line.trimStart().startsWith('//') && !line.trimStart().startsWith('*')) {
          out.push({ file: name, line, at: i + 1 });
        }
      });
  }
  return out;
}

describe('turn order reads', () => {
  test('no rule counts seats with a modulo: it goes through the turn-order helpers', () => {
    const offenders = lines(RULES)
      .filter((l) => SEAT_MODULO.test(l.line) && !l.line.includes('physical seat'))
      .map((l) => `rules/${l.file}:${l.at}: ${l.line.trim()}`);
    expect(offenders).toEqual([]);
  });

  test('only the helpers and the effect read the flag', () => {
    const offenders = lines(RULES)
      .filter((l) => FLAG_READ.test(l.line) && l.file !== 'turn-order.ts')
      .map((l) => `rules/${l.file}:${l.at}: ${l.line.trim()}`);
    expect(offenders).toEqual([]);
  });
});
