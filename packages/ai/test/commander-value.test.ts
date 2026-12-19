// What losing a commander costs (issue 1152, `lossValue`): its body, as any creature's, times what its owner pays to
// cast it again over its own cost, (mana value + tax) / mana value, with the tax of its next cast from the command
// zone (CR 903.8, `ObjectView.commanderTax`). A 4-drop cast once weighs as a 6-drop, cast twice as an 8-drop; one
// never cast, or put onto the battlefield without casting, as its body alone. On the board, and when the agent
// chooses what to cast, it is worth its body: the tax is its price, not its worth.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { creatureValue, lossValue } from '../src/evaluate';
import { creature } from './heuristic-helpers';

const BOSS = creature('SYNTHETIC Boss 4/4', 4, 4, [], { cost: ['4'] });
const PLAIN = creature('SYNTHETIC Plain 4/4', 4, 4, [], { cost: ['4'] });

/** The values, as seat 1 sees them, of seat 0's commander cast `casts` times and of the same body. */
function values(casts: number) {
  const g = scenario()
    .define(BOSS)
    .define(PLAIN)
    .seat(0)
    .battlefield(BOSS.name, { commander: true, casts })
    .battlefield(PLAIN.name)
    .seat(1)
    .build();
  const view = g.view(1);
  const of = (name: string) => {
    const o = view.battlefield.find((b) => b.name === name);
    if (o === undefined) throw new Error(`${name} is not on the battlefield`);
    return o;
  };
  return {
    commander: lossValue(of(BOSS.name)),
    plain: lossValue(of(PLAIN.name)),
    body: creatureValue(of(BOSS.name)),
    plainBody: creatureValue(of(PLAIN.name)),
  };
}

describe('a commander is worth its body times its cost to come back over its cost', () => {
  test.each([
    [0, 1],
    [1, 6 / 4],
    [2, 8 / 4],
    [3, 10 / 4],
  ])(
    'cast %i times: losing it costs %f times the body; on the board it is worth the body',
    (casts, factor) => {
      const { commander, plain, body, plainBody } = values(casts);
      expect(commander).toBeCloseTo(plain * factor, 6);
      expect(body).toBeCloseTo(plainBody, 6);
    },
  );
});
