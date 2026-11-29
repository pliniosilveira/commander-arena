// "The next face-down creature spell you cast this turn costs {3} less to cast." (Panoptic Projektor): the effect `nextSpellModifier` whose spell filter reads the face-down status
// of the spell being cast (`facing: 'down'`, CR 708.4, 702.37c: a card cast face down is turned face down before it is cast, so the cost, CR 601.2f, is that of a face-down
// creature spell). Pins: a face-down spell is reduced and uses the effect up; a face-up creature spell is not reduced and leaves it for later; the effect ends with the turn;
// the effect is the controller's own. Played with three seats. The cards are SYNTHETIC, defined in this file or fixtures of the morph tests.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BEAR = 'SYNTHETIC Morph Bear'; // {2}{G}{G} 4/4, morph {1}{G}; cast face down for {3}
const STUBBORN = 'SYNTHETIC Morph Stubborn'; // {4}{R} 5/5, morph {R}; cast face down for {3}
const BRUTE = 'SYNTHETIC Manifest Brute'; // {3}{G} 4/4, no morph
const DISCOUNT = 'SYNTHETIC Next Face-Down Discount';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const discount = singleFaceCard({
  name: DISCOUNT,
  manaCost: ['G'],
  types: ['instant'],
  colors: [],
  colorIdentity: [],
  oracleText: 'The next face-down creature spell you cast this turn costs {3} less to cast.',
  spell: {
    effect: {
      kind: 'nextSpellModifier',
      spells: { types: ['creature'], facing: 'down' },
      lessGeneric: 3,
    },
  },
});

const untappedForests = (g: ScenarioGame): number =>
  Object.values(g.state.objects).filter(
    (o) =>
      o.zone === 'battlefield' && o.card !== null && o.faceDown === undefined && o.tapped === false,
  ).length;

function game(hand: readonly string[], forests: number): ScenarioGame {
  const mine = scenario({ seats: 3 })
    .define(discount)
    .seat(0)
    .life(20)
    .hand(DISCOUNT, ...hand);
  return (forests === 0 ? mine : mine.battlefield('Forest', { count: forests }))
    .library(...FILLER)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .seat(2)
    .life(20)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

describe('the next face-down creature spell costs {3} less (CR 601.2f, 708.4)', () => {
  test('the card is valid', () => {
    expect(validateCard(discount)).toEqual([]);
  });

  test('a creature cast face down for {3} costs nothing', () => {
    const g = game([BEAR], 1);
    g.act(0).cast(DISCOUNT, { pay: true });
    g.passAll();
    g.expect.legal(0, { cast: BEAR, alternative: 'morph' });
    g.act(0).cast(BEAR, { alternative: 'morph', pay: true });
    expect(g.object(BEAR).faceDown?.by).toBe('morph');
    g.expect.invariants();
  });

  test('without the effect the same spell cannot be cast with no mana', () => {
    const g = game([BEAR], 0);
    g.expect.illegal(0, { cast: BEAR, alternative: 'morph' });
  });

  test('the effect is used up: the second face-down spell costs {3}', () => {
    const g = game([BEAR, STUBBORN], 4);
    g.act(0).cast(DISCOUNT, { pay: true });
    g.passAll();
    g.act(0).cast(BEAR, { alternative: 'morph', pay: true });
    g.passAll();
    expect(untappedForests(g)).toBe(3);
    g.act(0).cast(STUBBORN, { alternative: 'morph', pay: true });
    expect(untappedForests(g)).toBe(0);
  });

  test('a face-up creature spell is not reduced and leaves the effect for a later spell', () => {
    const g = game([BRUTE, BEAR], 5);
    g.act(0).cast(DISCOUNT, { pay: true });
    g.passAll();
    g.act(0).cast(BRUTE, { pay: true });
    expect(untappedForests(g)).toBe(0);
    g.passAll();
    // The effect is still there for the creature cast face down.
    g.act(0).cast(BEAR, { alternative: 'morph', pay: true });
    g.expect.invariants();
  });
});
