// Blitz given to a spell by a static ability as it is cast (`grantAlternativeCostToSpells` `blitz`): "Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is
// equal to its mana cost." and "Blitz costs you pay cost {1} less for each time you've cast your commander from the command zone this game." (`costReduction` `forAlternative: 'blitz'`).
// Pins: CR 702.152a (Blitz: the alternative cost, haste, the dies trigger, the sacrifice at the next end step), CR 118.9 (an alternative cost), CR 601.2b and 601.2f (the cost is chosen as the
// spell is cast; the total cost is the cost plus increases less reductions), CR 118.7 (a reduction takes generic mana only), CR 903.8 (the commander cast count), CR 107.3a ({X} of a cost is
// announced), CR 613.1f (a static ability gives an ability), CR 707.10 and 707.2 (a copy is not cast; a copy has none of it), CR 712 (the back face of a modal double-faced card is cast as
// itself). Cards are SYNTHETIC (src/cards/fixtures/synthetic-blitz-grant.ts).
import { describe, expect, test } from 'vitest';
import { getLegalActions, getView, syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const GRANTER = 'SYNTHETIC Blitz Granter';
const GRANT_ONLY = 'SYNTHETIC Blitz Grant Only';
const FIVE = 'SYNTHETIC Granted Five'; // {3}{R}{R}
const FOUR = 'SYNTHETIC Granted Four'; // {3}{R}
const THREE = 'SYNTHETIC Granted Three'; // {2}{R}
const XEROX = 'SYNTHETIC Granted Xerox'; // {X}{3}{R}
const SORCERY = 'SYNTHETIC Granted Sorcery'; // {4}{R}
const PRINTED = 'SYNTHETIC Granted Printed'; // {3}{R}, blitz {1}{R}
const CLONER = 'SYNTHETIC Granted Cloner'; // {3}{R}
const COMMANDER = 'SYNTHETIC Granted Commander'; // {2}{R}{R}
const MODAL = 'SYNTHETIC Granted Modal // SYNTHETIC Granted Modal Back';
const MODAL_BACK = 'SYNTHETIC Granted Modal Back'; // {3}{R}{R}
const FILLER = ['Island', 'Island', 'Island', 'Island', 'Island'] as const;

const blitzOptions = (g: ScenarioGame, name: string, seat: 0 | 1 | 2 = 0) => {
  const card = g.find({ name, zone: 'hand', seat })[0];
  return getLegalActions(g.state, seat).filter(
    (a) => a.kind === 'castSpell' && a.object === card?.id && a.alternative === 'blitz',
  );
};

/** Seat 0 has the granter, `hand` and `lands` Mountains; two other seats. */
function game(hand: readonly string[], lands: number, granter: string | null = GRANTER) {
  const b = scenario({ seats: 3 })
    .seat(0)
    .library(...FILLER)
    .battlefield('Mountain', { count: lands });
  if (granter !== null) b.battlefield(granter);
  for (const card of hand) b.hand(card);
  return b
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
}

describe('the cards are valid', () => {
  for (const name of [
    GRANTER,
    GRANT_ONLY,
    FIVE,
    FOUR,
    THREE,
    XEROX,
    SORCERY,
    PRINTED,
    CLONER,
    COMMANDER,
    MODAL,
  ]) {
    test(name, () => {
      const card = syntheticCard(name);
      expect(validateCard(card)).toEqual([]);
      expect(card.support).toBe('supported');
    });
  }

  test('a reduction for the blitz cost is a reduction of other spells, and the grant is for creature spells', () => {
    const granter = syntheticCard(GRANTER);
    const face = granter.faces[0];
    if (face === undefined) throw new Error('no face');
    const own = {
      ...granter,
      faces: [
        {
          ...face,
          abilities: [
            {
              kind: 'static' as const,
              static: {
                kind: 'costReduction' as const,
                spells: { kind: 'this' as const },
                amount: 1,
                forAlternative: 'blitz' as const,
              },
            },
          ],
        },
      ],
    };
    expect(JSON.stringify(validateCard(own))).toMatch(/forAlternative/);
    const noCreature = {
      ...granter,
      faces: [
        {
          ...face,
          abilities: [
            {
              kind: 'static' as const,
              static: {
                kind: 'grantAlternativeCostToSpells' as const,
                what: { controller: 'you' as const },
                from: 'hand' as const,
                alt: { kind: 'blitz' as const, manaCost: true as const },
              },
            },
          ],
        },
      ],
    };
    expect(JSON.stringify(validateCard(noCreature))).toMatch(/only creature spells/);
  });
});

describe('the creature spell is offered the blitz cost as it is cast (CR 702.152a, 118.9)', () => {
  test('a creature spell with mana value 4 or greater is cast for a blitz cost equal to its mana cost, and the view lists it', () => {
    const g = game([FIVE, FOUR], 5);
    g.expect.legal(0, { cast: FIVE });
    expect(blitzOptions(g, FIVE)).toHaveLength(1);
    expect(blitzOptions(g, FOUR)).toHaveLength(1);
    const hand = getView(g.state, 0).seats[0]?.hand ?? [];
    expect(hand.find((o) => o.name === FIVE)?.alternativeCosts).toEqual([
      { kind: 'blitz', cost: ['3', 'R', 'R'] },
    ]);
    expect(hand.find((o) => o.name === FOUR)?.alternativeCosts).toEqual([
      { kind: 'blitz', cost: ['3', 'R'] },
    ]);
  });

  test('mana value 3 gets none, and neither does a spell that is not a creature', () => {
    const g = game([THREE, SORCERY], 6);
    expect(blitzOptions(g, THREE)).toEqual([]);
    expect(blitzOptions(g, SORCERY)).toEqual([]);
    expect(getView(g.state, 0).seats[0]?.hand?.[0]?.alternativeCosts).toBeUndefined();
  });

  test('without the permanent there is no blitz', () => {
    const g = game([FIVE], 5, null);
    expect(blitzOptions(g, FIVE)).toEqual([]);
  });

  test('the permanent of an opponent gives nothing to the spells of this player (3 seats)', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...FILLER)
      .hand(FIVE)
      .battlefield('Mountain', { count: 5 })
      .seat(1)
      .library(...FILLER)
      .battlefield(GRANTER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    expect(blitzOptions(g, FIVE)).toEqual([]);
  });

  test('a spell of an opponent of the controller of the permanent gets none, whoever is the active player', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...FILLER)
      .battlefield(GRANTER)
      .seat(1)
      .library(...FILLER)
      .hand(FIVE)
      .battlefield('Mountain', { count: 5 })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1 })
      .build();
    expect(blitzOptions(g, FIVE, 1)).toEqual([]);
  });

  test('only from the hand or the command zone: a card in the graveyard is not offered it', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...FILLER)
      .graveyard(FIVE)
      .battlefield(GRANTER)
      .battlefield('Mountain', { count: 5 })
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
    const card = g.find({ name: FIVE, zone: 'graveyard', seat: 0 })[0];
    expect(
      getLegalActions(g.state, 0).filter((a) => a.kind === 'castSpell' && a.object === card?.id),
    ).toEqual([]);
  });

  test('the cost cannot be paid with less mana: nothing is offered', () => {
    const g = game([FIVE], 4);
    expect(blitzOptions(g, FIVE)).toEqual([]);
  });

  test('a card that prints a blitz cost is cast for that one, not for its mana cost', () => {
    const g = game([PRINTED], 2);
    expect(blitzOptions(g, PRINTED)).toHaveLength(1);
    expect(getView(g.state, 0).seats[0]?.hand?.[0]?.alternativeCosts).toEqual([
      { kind: 'blitz', cost: ['1', 'R'] },
    ]);
  });

  test('cancelling the cast restores everything (CR 733)', () => {
    const g = game([FIVE], 5);
    const before = g.positionHash();
    g.act(0).cast(FIVE, { alternative: 'blitz' }).cancel();
    g.expect.position(before);
  });
});

describe('what the blitzed creature has (CR 702.152a, 702.10)', () => {
  test('the blitz cost is paid, the spell is on the stack, and the creature has haste', () => {
    const g = game([FIVE], 5);
    g.act(0).cast(FIVE, { alternative: 'blitz', pay: true });
    expect(g.find({ name: 'Mountain', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(
      5,
    );
    expect(getView(g.state, 1).stack[0]?.alternative).toBe('blitz');
    g.expect.stack([FIVE]);
    g.passAll();
    g.expect.zone(FIVE, 'battlefield', { seat: 0 });
    expect(getView(g.state, 0).battlefield.find((o) => o.name === FIVE)?.keywords).toContain(
      'haste',
    );
    g.expect.invariants();
  });

  test('it is sacrificed at the beginning of the next end step and its dies trigger draws a card', () => {
    const g = game([FIVE], 5);
    g.act(0).cast(FIVE, { alternative: 'blitz', pay: true });
    g.passAll();
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(FIVE, 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.hand.length).toBe(hand + 1);
    expect(g.state.delayedTriggers).toEqual([]);
    g.expect.invariants();
  });

  test('the creature cast for its mana cost has none of it', () => {
    const g = game([FIVE], 5);
    g.act(0).cast(FIVE, { pay: true });
    g.passAll();
    expect(getView(g.state, 0).battlefield.find((o) => o.name === FIVE)?.keywords).not.toContain(
      'haste',
    );
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(FIVE, 'battlefield', { seat: 0 });
  });

  test('the granter leaves before the spell resolves: the permanent still has it and is sacrificed', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...FILLER)
      .hand(FIVE)
      .battlefield(GRANTER)
      .battlefield('Mountain', { count: 5 })
      .seat(1)
      .library(...FILLER)
      .hand('Murder')
      .battlefield('Swamp', { count: 3 })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(FIVE, { alternative: 'blitz', pay: true });
    g.pass(0);
    g.act(1).cast('Murder', { targets: [GRANTER], pay: true });
    g.passAll();
    g.expect.zone(GRANTER, 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.zone(FIVE, 'battlefield', { seat: 0 });
    const entered = g.state.objects[g.id({ name: FIVE, zone: 'battlefield', seat: 0 })];
    expect(entered?.alt).toBe('blitz');
    expect(entered?.blitzGranted).toBe(true);
    expect(getView(g.state, 0).battlefield.find((o) => o.name === FIVE)?.keywords).toContain(
      'haste',
    );
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(FIVE, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a copy of the permanent has none of it, and stays at the end step (CR 707.2)', () => {
    const g = game([CLONER], 5);
    g.act(0).cast(CLONER, { alternative: 'blitz', pay: true });
    g.passAll();
    g.act(0).activate(CLONER, { pay: true });
    g.passAll();
    const named = () => getView(g.state, 0).battlefield.filter((o) => o.name === CLONER);
    expect(named()).toHaveLength(2);
    expect(named().filter((o) => o.keywords.includes('haste'))).toHaveLength(1);
    g.advanceTo('end');
    g.passAll();
    expect(named()).toHaveLength(1);
    expect(named()[0]?.keywords).not.toContain('haste');
    g.expect.invariants();
  });

  test('a permanent that came from a blitz cast keeps no memory after a zone change (CR 400.7)', () => {
    const g = game([FIVE], 5);
    g.act(0).cast(FIVE, { alternative: 'blitz', pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    const gone = g.state.objects[g.id({ name: FIVE, zone: 'graveyard', seat: 0 })];
    expect(gone?.alt).toBeUndefined();
    expect(gone?.blitzGranted).toBeUndefined();
  });
});

describe('an {X} in the mana cost and the modal double-faced card', () => {
  test('mana value 4 in the hand: the blitz cost has the {X} of the mana cost, which is announced', () => {
    const g = game([XEROX], 6);
    expect(blitzOptions(g, XEROX)).toHaveLength(1);
    g.act(0).cast(XEROX, { alternative: 'blitz', x: 2, pay: true });
    expect(g.find({ name: 'Mountain', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(
      6,
    );
    g.passAll();
    g.expect.zone(XEROX, 'battlefield', { seat: 0 });
    expect(getView(g.state, 0).battlefield.find((o) => o.name === XEROX)?.keywords).toContain(
      'haste',
    );
  });

  test('the back face of a modal double-faced card that is a creature with mana value 4 or greater may be blitzed', () => {
    const g = game([MODAL], 5);
    const card = g.find({ name: MODAL, zone: 'hand', seat: 0 })[0];
    const options = getLegalActions(g.state, 0).filter(
      (a) => a.kind === 'castSpell' && a.object === card?.id && a.alternative === 'blitz',
    );
    // Only the back face: the front face is a sorcery of mana value 2.
    expect(options).toEqual([expect.objectContaining({ face: 1, alternative: 'blitz' })]);
    g.act(0).cast(MODAL, { face: 1, alternative: 'blitz', pay: true });
    g.passAll();
    g.expect.zone(MODAL_BACK, 'battlefield', { seat: 0 });
    expect(getView(g.state, 0).battlefield.find((o) => o.name === MODAL_BACK)?.keywords).toContain(
      'haste',
    );
  });
});

describe('blitz costs cost {1} less for each time the commander was cast from the command zone (CR 601.2f, 118.7, 903.8)', () => {
  function withCommander(casts: number, hand: readonly string[], lands: number) {
    const b = scenario({ seats: 3 })
      .seat(0)
      .library(...FILLER)
      .battlefield(GRANTER)
      .commander(COMMANDER, { casts, label: 'cmd' })
      .battlefield('Mountain', { count: lands });
    for (const card of hand) b.hand(card);
    return b
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  }
  const listed = (g: ScenarioGame, name: string) =>
    getView(g.state, 0).seats[0]?.hand?.find((o) => o.name === name)?.alternativeCosts;

  test('two casts take {2} off the generic mana of the blitz cost', () => {
    const g = withCommander(2, [FIVE], 3);
    expect(listed(g, FIVE)).toEqual([{ kind: 'blitz', cost: ['1', 'R', 'R'] }]);
    g.act(0).cast(FIVE, { alternative: 'blitz', pay: true });
    expect(g.find({ name: 'Mountain', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(
      3,
    );
    g.passAll();
    g.expect.zone(FIVE, 'battlefield', { seat: 0 });
  });

  test('it never takes colored mana: a reduction beyond the generic part leaves the colored mana', () => {
    const g = withCommander(5, [FIVE], 2);
    expect(listed(g, FIVE)).toEqual([{ kind: 'blitz', cost: ['R', 'R'] }]);
    g.expect.legal(0, { cast: FIVE, alternative: 'blitz' });
    const g1 = withCommander(5, [FIVE], 1);
    expect(blitzOptions(g1, FIVE)).toEqual([]);
  });

  test('the reduction is for the blitz cost only: the mana cost of the same spell is not reduced', () => {
    const g = withCommander(2, [FIVE], 3);
    g.expect.illegal(0, { cast: FIVE });
    g.expect.legal(0, { cast: FIVE, alternative: 'blitz' });
  });

  test('a printed blitz cost is reduced too ("Blitz costs you pay")', () => {
    const g = withCommander(1, [PRINTED], 1);
    expect(listed(g, PRINTED)).toEqual([{ kind: 'blitz', cost: ['R'] }]);
    g.expect.legal(0, { cast: PRINTED, alternative: 'blitz' });
  });

  test('the count is the controller’s: the commander of another player reduces nothing', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...FILLER)
      .battlefield(GRANTER)
      .hand(FIVE)
      .battlefield('Mountain', { count: 3 })
      .seat(1)
      .library(...FILLER)
      .commander(COMMANDER, { casts: 3, label: 'other' })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    expect(listed(g, FIVE)).toEqual([{ kind: 'blitz', cost: ['3', 'R', 'R'] }]);
    expect(blitzOptions(g, FIVE)).toEqual([]);
  });

  test('with no commander cast the cost is the mana cost', () => {
    const g = withCommander(0, [FIVE], 5);
    expect(listed(g, FIVE)).toEqual([{ kind: 'blitz', cost: ['3', 'R', 'R'] }]);
  });

  test('a commander that is itself blitzed from the command zone pays its tax and the reduction', () => {
    const g = withCommander(1, [], 6);
    // Mana value 4, cast once before: {2}{R}{R} + {2} tax - {1} (one cast) = {3}{R}{R}.
    const card = g.find({ name: COMMANDER, zone: 'command', seat: 0 })[0];
    const options = getLegalActions(g.state, 0).filter(
      (a) => a.kind === 'castSpell' && a.object === card?.id && a.alternative === 'blitz',
    );
    expect(options).toHaveLength(1);
    g.act(0).cast(COMMANDER, { alternative: 'blitz', pay: true });
    expect(g.find({ name: 'Mountain', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(
      5,
    );
    g.passAll();
    g.expect.zone(COMMANDER, 'battlefield', { seat: 0 });
    const cardId = g.find({ name: COMMANDER, zone: 'battlefield', seat: 0 })[0]?.card;
    expect(cardId === null || cardId === undefined ? 0 : g.state.commanderCasts[cardId]).toBe(2);
  });
});
