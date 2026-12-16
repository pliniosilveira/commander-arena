// "As an additional cost to cast this spell, sacrifice two creatures. Draw three cards." (Bankrupt in Blood) and "As an additional cost to cast this spell, sacrifice a creature. Draw two
// cards. If the sacrificed creature was legendary, draw three cards instead." (Nasty End; CR 118.8, 601.2b, 701.21a, 608.2h, 113.7a): a count of permanents sacrificed as the cost is paid,
// and the spell reading the creature it sacrificed as it last was. The cards are SYNTHETIC (src/cards/fixtures/synthetic-sacrifice-cost-count.ts). Pins: exactly two are sacrificed and
// only two, the cost cannot be paid with fewer, a legendary creature draws three and another two, and the answer to the question does not depend on the seat or on the number of opponents.
import { describe, expect, test } from 'vitest';
import { type CardFace, type Cost, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const DOUBLE = 'SYNTHETIC Double Offering';
const LEGEND = 'SYNTHETIC Legend Offering';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const ISAMARU = 'Isamaru, Hound of Konda';

describe('the cards are valid', () => {
  test.each([DOUBLE, LEGEND])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });

  test('the condition needs a cost that sacrificed something (CR 118.8)', () => {
    const card = syntheticCard(LEGEND);
    const { additionalCosts: _cost, ...face } = card.faces[0] as CardFace;
    expect(validateCard({ ...card, faces: [face] })).not.toEqual([]);
  });

  test.each([
    ['one', { count: 1 }],
    ['zero', { count: 0 }],
    ['X', { count: 2, countX: true }],
    ['any number', { count: 2, anyNumber: true }],
  ] as const)('a count of %s is refused for a spell', (_what, extra) => {
    const card = syntheticCard(DOUBLE);
    const face = card.faces[0] as CardFace;
    const cost: Cost = { kind: 'sacrifice', what: { types: ['creature'] }, ...extra };
    expect(validateCard({ ...card, faces: [{ ...face, additionalCosts: [cost] }] })).not.toEqual(
      [],
    );
  });
});

describe('"sacrifice two creatures"', () => {
  const build = (seats: 2 | 3 = 2) => {
    let b = scenario({ seats })
      .seat(0)
      .library(...LIBRARY)
      .hand(DOUBLE)
      .battlefield('Swamp', 'Swamp')
      .battlefield(BEARS, SPIDER, ISAMARU);
    for (let s = 1; s < seats; s++) b = b.seat(s).library(...LIBRARY);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('the caster chooses exactly two creatures, which are sacrificed, then three cards are drawn', () => {
    const g = build();
    g.act(0).cast(DOUBLE, { pay: true });
    expect(g.state.pending).toMatchObject({
      kind: 'choosePermanent',
      purpose: 'sacrifice',
      forCost: true,
      min: 2,
      max: 2,
    });
    g.act(0).choosePermanents(BEARS, SPIDER);
    g.passAll();
    g.expect.handSize(0, 3);
    g.expect.librarySize(0, 9);
    g.expect.invariants();
  });

  test('the creature left alone stays on the battlefield', () => {
    const g = build();
    g.act(0).cast(DOUBLE, { pay: true });
    g.act(0).choosePermanents(BEARS, ISAMARU);
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(ISAMARU, 'graveyard', { seat: 0 });
  });

  test('one creature is too few: the spell cannot be cast', () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .hand(DOUBLE)
      .battlefield('Swamp', 'Swamp')
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    expect(() => g.act(0).cast(DOUBLE, { pay: true })).toThrow();
  });

  test('with exactly two creatures nothing is asked', () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .hand(DOUBLE)
      .battlefield('Swamp', 'Swamp')
      .battlefield(BEARS, SPIDER)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(DOUBLE, { pay: true });
    g.passAll();
    g.expect.handSize(0, 3);
  });

  test('with 3 seats the caster alone pays and draws', () => {
    const g = build(3);
    g.act(0).cast(DOUBLE, { pay: true });
    g.act(0).choosePermanents(BEARS, SPIDER);
    g.passAll();
    g.expect.handSize(0, 3);
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 0);
  });
});

describe('"if the sacrificed creature was legendary, draw three cards instead"', () => {
  const build = (creature: string, seats: 2 | 3 = 2) => {
    let b = scenario({ seats })
      .seat(0)
      .library(...LIBRARY)
      .hand(LEGEND)
      .battlefield('Swamp', 'Swamp')
      .battlefield(creature);
    for (let s = 1; s < seats; s++) b = b.seat(s).library(...LIBRARY);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('a legendary creature: three cards', () => {
    const g = build(ISAMARU);
    g.act(0).cast(LEGEND, { pay: true });
    g.passAll();
    g.expect.handSize(0, 3);
  });

  test('another creature: two cards', () => {
    const g = build(BEARS);
    g.act(0).cast(LEGEND, { pay: true });
    g.passAll();
    g.expect.handSize(0, 2);
  });

  test('a legendary creature of the second seat, with 3 seats', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .hand(LEGEND)
      .battlefield('Swamp', 'Swamp')
      .battlefield(ISAMARU)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(LEGEND, { pay: true });
    g.passAll();
    g.expect.handSize(1, 3);
    g.expect.handSize(0, 0);
    g.expect.handSize(2, 0);
  });
});
