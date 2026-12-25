// Vindictive Lich. Pins: CR 700.2d ("choose one or more", "each mode must target a different player": no more modes than there are opponents, and at least one) and CR 603.3c
// (the modes of a triggered ability are chosen as it goes on the stack). The card is SYNTHETIC, with the abilities the parser reads from the real text.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const LICH = 'SYNTHETIC Lich';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Mountain');

const opponent = (id: string) => ({
  id,
  what: { kind: 'player' as const, filter: 'opponent' as const },
});

const lich = singleFaceCard({
  name: LICH,
  manaCost: ['3', 'B'],
  types: ['creature'],
  subtypes: ['Zombie', 'Wizard'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 4,
  toughness: 1,
  oracleText:
    'When this creature dies, choose one or more. Each mode must target a different player.\n• Target opponent sacrifices a creature of their choice.\n• Target opponent discards two cards.\n• Target opponent loses 5 life.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
      chooseModes: { min: 1, max: 3, differentTargets: true },
      modes: [
        {
          text: 'Target opponent sacrifices a creature of their choice.',
          targets: [opponent('t1')],
          effect: {
            kind: 'sacrifice',
            objects: { kind: 'choose', filter: { types: ['creature'] } },
            player: { kind: 'target', id: 't1' },
          },
        },
        {
          text: 'Target opponent discards two cards.',
          targets: [opponent('t2')],
          effect: { kind: 'discard', player: { kind: 'target', id: 't2' }, count: 2 },
        },
        {
          text: 'Target opponent loses 5 life.',
          targets: [opponent('t3')],
          effect: { kind: 'loseLife', player: { kind: 'target', id: 't3' }, amount: 5 },
        },
      ],
      effect: { kind: 'sequence', effects: [] },
    },
  ],
});

/** Seat 0 kills its own Lich with a Bolt, at a table of `seats` players. */
function lichDies(seats: 2 | 4): ScenarioGame {
  let b = scenario({ seats })
    .define(lich)
    .seat(0)
    .library(...LIBRARY)
    .hand(BOLT)
    .battlefield('Mountain', LICH);
  for (let s = 1; s < seats; s += 1) {
    b = b.seat(s as 1 | 2 | 3).library(...LIBRARY);
  }
  const g = b.build();
  g.act(0).cast(BOLT, { targets: [LICH], pay: true });
  g.passAll();
  return g;
}

const modeSets = (g: ScenarioGame) =>
  g.state.pending?.kind === 'chooseModes' ? g.state.pending.sets : undefined;

describe('choose one or more, each at a different player', () => {
  test('the card is valid', () => {
    expect(validateCard(lich)).toEqual([]);
  });

  test('with three opponents all three modes can be chosen, one for each', () => {
    const g = lichDies(4);
    expect(modeSets(g)).toContainEqual([0, 1, 2]);
    g.act(0).chooseModes(1, 2);
    g.act(0).chooseTargets({ player: 1 }, { player: 2 });
    g.passAll();
    g.expect.life(2, 35);
    g.expect.life(1, 40);
    g.expect.life(3, 40);
  });

  test('with one opponent only a single mode', () => {
    const g = lichDies(2);
    expect(modeSets(g)?.every((s) => s.length === 1)).toBe(true);
    g.act(0).chooseModes(2);
    g.passAll();
    g.expect.life(1, 35);
  });
});
