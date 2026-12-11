// "As an additional cost to cast this spell, you may waterbend {N}" (Avatar): an optional additional cost whose generic mana may be paid by tapping untapped artifacts and creatures.
// Cards are SYNTHETIC. The CR text of waterbend was not available: the behavior follows the Scryfall rulings of Spirit Water Revival (unverified): up to N taps, summoning sickness
// does not matter. Pins: CR 118.8 and 601.2b (an optional additional cost is announced as the spell is cast), CR 608.2c ("if the additional cost was paid"), CR 733 (cancel).
import { describe, expect, test } from 'vitest';
import { isFeatureSupported, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { confirmOptionalDecision } from './pending-helpers';

function choosePayOptionsDecision(g: ScenarioGame) {
  const d = g.state.pending;
  if (d?.kind !== 'choosePayOptions') throw new Error(`expected choosePayOptions, got ${d?.kind}`);
  return d;
}

const SPELL = 'SYNTHETIC Waterbend Study';
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const ELVES = 'Llanowar Elves';
const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

const study = singleFaceCard({
  name: SPELL,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    "As an additional cost to cast this spell, you may waterbend {2}. Draw a card. If this spell's additional cost was paid, draw three cards instead.",
  additionalCosts: [{ kind: 'waterbend', amount: 2, optional: true }],
  spell: {
    effect: {
      kind: 'conditional',
      condition: { kind: 'additionalCostPaid' },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 3 },
      else: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  },
});

function start(...mine: readonly string[]) {
  return scenario()
    .define(study)
    .seat(0)
    .hand(SPELL, { label: 'study' })
    .library(...LIBRARY)
    .battlefield('Island', ...mine)
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}
const handSize = (g: ReturnType<typeof start>) => g.state.seats[0]?.hand.length ?? 0;

describe('the card is valid and supported', () => {
  test('validate', () => expect(validateCard(study)).toEqual([]));
  test.each([
    'cost:waterbend',
    'ability:optionalWaterbend',
    'condition:additionalCostPaid',
  ] as const)('%s', (ref) => expect(isFeatureSupported(ref)).toBe(true));
});

describe('"you may waterbend {2}"', () => {
  test('accepted: tap two creatures for the generic mana, then the spell draws three', () => {
    const g = start(BEARS, SPIDER);
    const before = handSize(g);
    g.act(0).cast('study');
    confirmOptionalDecision(g);
    g.act(0).accept();
    const d = choosePayOptionsDecision(g);
    expect(d.mechanism).toBe('waterbend');
    expect(d.maxUsable).toBe(2);
    g.act(0).choose({
      kind: 'choosePayOptions',
      objects: [BEARS, SPIDER].map((n) => g.id({ name: n, zone: 'battlefield', seat: 0 })),
    });
    g.act(0).payAuto();
    g.expect.tapped({ name: BEARS, seat: 0, zone: 'battlefield', nth: 0 }, true);
    g.expect.tapped({ name: SPIDER, seat: 0, zone: 'battlefield', nth: 0 }, true);
    g.passAll();
    expect(handSize(g)).toBe(before - 1 + 3);
    g.expect.invariants();
  });

  test('declined: the spell costs {U} only and draws one', () => {
    const g = start(BEARS, SPIDER);
    const before = handSize(g);
    g.act(0).cast('study');
    g.act(0).decline();
    g.act(0).payAuto();
    g.expect.tapped({ name: BEARS, seat: 0, zone: 'battlefield', nth: 0 }, false);
    g.passAll();
    expect(handSize(g)).toBe(before - 1 + 1);
  });

  test('at most {2} may be tapped for it, however many could', () => {
    const g = start(BEARS, SPIDER, ELVES);
    g.act(0).cast('study');
    g.act(0).accept();
    const d = choosePayOptionsDecision(g);
    expect(d.maxUsable).toBe(2);
    expect(() =>
      g.act(0).choose({
        kind: 'choosePayOptions',
        objects: [BEARS, SPIDER, ELVES].map((n) => g.id({ name: n, zone: 'battlefield', seat: 0 })),
      }),
    ).toThrow();
  });

  test('mana can pay for it too: the creatures are optional', () => {
    const g = start('Island', 'Island', BEARS);
    g.act(0).cast('study');
    g.act(0).accept();
    g.act(0).choose({ kind: 'choosePayOptions', objects: [] });
    g.expect.pending('payMana', 0);
  });

  test('not asked when the whole cost with it cannot be paid', () => {
    const g = start();
    g.act(0).cast('study');
    g.expect.pending('payMana', 0);
  });

  test('cancel rewinds the cast', () => {
    const g = start(BEARS, SPIDER);
    g.act(0).cast('study');
    g.act(0).cancel();
    g.expect.pending('priority', 0);
    g.expect.stack([]);
  });
});

describe('what validateCard refuses', () => {
  test('a mandatory waterbend and a zero amount', () => {
    for (const cost of [
      { kind: 'waterbend', amount: 2 },
      { kind: 'waterbend', amount: 0, optional: true },
    ] as const) {
      expect(
        validateCard({ ...study, faces: [{ ...study.faces[0], additionalCosts: [cost] }] } as never)
          .length,
      ).toBeGreaterThan(0);
    }
  });
});
