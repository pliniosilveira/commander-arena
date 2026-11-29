// Duelist's Heritage: "Whenever one or more creatures attack, you may have target attacking creature gain double strike until end of turn." Stored SYNTHETIC copy of the printed text
// (CR 603.2c: one trigger for the whole declaration; CR 603.5: the controller chooses on resolution; CR 611.2a, 613.1f: a keyword granted until end of turn). The ability
// triggers when any player attacks (ruling 2016-11-08), here at four seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const HERITAGE = parsed(
  'SYNTHETIC Duelist Heritage',
  'Enchantment',
  'Whenever one or more creatures attack, you may have target attacking creature gain double strike until end of turn.',
  { manaCost: '{2}{W}' },
);
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const FILLER = Array.from({ length: 10 }, () => 'Island');

function board() {
  const g = scenario({ seats: 4 })
    .define(HERITAGE)
    .define(BEAR)
    .seat(0)
    .battlefield(HERITAGE.name)
    .library(...FILLER)
    .seat(1)
    .battlefield(BEAR.name, { label: 'a' })
    .battlefield(BEAR.name, { label: 'b' })
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .seat(3)
    .library(...FILLER)
    .at('precombatMain', { active: 1, turn: 2 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  return g;
}

describe("Duelist's Heritage", () => {
  test('reads as one attackBatch trigger of any player with an optional grant on a target attacking creature', () => {
    expect(HERITAGE.faces[0]?.abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'attackBatch', who: 'any', atLeast: 1 },
        optional: true,
        effect: { kind: 'grantKeyword', keyword: { kind: 'doubleStrike' } },
      },
    ]);
  });

  test("another player's attack triggers it once, however many creatures; the controller gives one attacker double strike", () => {
    const g = board();
    g.act(1).attack(['a', 'b'], { player: 2 });
    g.act(0).chooseTargets('a');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.derived('a', { keywords: ['doubleStrike'] });
    g.expect.derived('b', { keywords: [] });
    g.expect.invariants();
  });

  test('declining leaves the creature as it was', () => {
    const g = board();
    g.act(1).attack(['a', 'b'], { player: 3 });
    g.act(0).chooseTargets('b');
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.derived('b', { keywords: [] });
  });

  test('the double strike ends with the turn', () => {
    const g = board();
    g.act(1).attack(['a'], { player: 2 });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.derived('a', { keywords: [] });
  });

  test('no attack, no trigger', () => {
    const g = board();
    g.act(1).noAttackers();
    expect(g.state.stack.length).toBe(0);
  });
});
