// "As an additional cost to cast this spell, you may exile any number of creature cards from your graveyard. This spell costs {2} less to cast for each card exiled this way." (Undead Unleashed
// deck, group 13: Gorex, the Tombshell): the caster chooses the cards before the cost is worked out (CR 601.2b, 601.2f), the cards are exiled as the cost is paid (CR 601.2h) with the
// permanent the spell becomes remembering them (CR 607.2a), the reduction takes only generic mana off (CR 601.2f, the ruling: never below {B}{B}), and a spell that could be paid for only by
// exiling some cards can still be cast.
// Pins: CR 118.8 (additional costs), CR 601.2b, CR 601.2f, CR 601.2h, CR 607.2a (linked abilities), CR 733 (cancel rewinds a cast), CR 404.1 (graveyard).
// All cards are SYNTHETIC (src/cards/fixtures/synthetic-undead-unleashed-f.ts) or basic lands and real fixtures. The tests hold with two and with three seats.
import { describe, expect, test } from 'vitest';
import {
  applyAction,
  type CardDefinition,
  getLegalActions,
  legalActionsForDecision,
  validateCard,
} from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';
import { graveyardNames } from './scry-helpers';

const TURTLE = 'SYNTHETIC Tomb Turtle';

const messages = (card: CardDefinition) => validateCard(card).map((i) => i.message);

interface Layout {
  readonly seats: 2 | 3;
  readonly swamps: number;
  /** Seat 0's graveyard, labelled `a`, `b`, `c`, ...; the other seats' graveyards are `x1`, `x2`, ... and `y1`, ... */
  readonly graveyard: readonly string[];
}

function game(layout: Layout): ScenarioGame {
  let b = scenario({ seats: layout.seats }).seat(0).hand(TURTLE);
  for (let i = 0; i < layout.swamps; i++) b = b.battlefield('Swamp');
  for (const [i, name] of layout.graveyard.entries()) {
    b = b.graveyard(name, { label: 'abcdefg'[i] ?? `g${i}` });
  }
  b = b
    .seat(1)
    .graveyard('Giant Spider', { label: 'x1' })
    .graveyard('Llanowar Elves', { label: 'x2' });
  if (layout.seats === 3) b = b.seat(2).graveyard('Serra Angel', { label: 'y1' });
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
}

const CREATURES = [
  'Grizzly Bears',
  'Llanowar Elves',
  'Serra Angel',
  'Giant Spider',
  'Grizzly Bears',
];

describe('the fixture is a valid card, and the validator holds the limits of the cost', () => {
  test('the validator accepts it', () => {
    const def = Object.values(game({ seats: 2, swamps: 0, graveyard: [] }).state.definitions).find(
      (d) => d.name === TURTLE,
    );
    expect(def).toBeDefined();
    expect(messages(def as CardDefinition)).toEqual([]);
  });

  test('the cards come from the graveyard, and the cost is not one of the ways of a choice', () => {
    const def = Object.values(game({ seats: 2, swamps: 0, graveyard: [] }).state.definitions).find(
      (d) => d.name === TURTLE,
    ) as CardDefinition;
    const [face] = def.faces;
    if (face === undefined) throw new Error('no face');
    const cost = (patch: Record<string, unknown>) =>
      ({
        ...def,
        faces: [
          {
            ...face,
            additionalCosts: [
              { kind: 'exileAnyFromGraveyard', filter: { types: ['creature'] }, ...patch },
            ],
          },
        ],
      }) as unknown as CardDefinition;
    expect(messages(cost({}))).toEqual([]);
    expect(messages(cost({ filter: { zone: 'hand' } })).join('|')).toContain('graveyard');
    expect(messages(cost({ linked: false })).length).toBeGreaterThan(0);
    const choice = {
      ...def,
      faces: [
        {
          ...face,
          additionalCosts: undefined,
          additionalCostChoice: [
            [{ kind: 'exileAnyFromGraveyard', filter: { types: ['creature'] } }],
            [{ kind: 'payLife', amount: 3 }],
          ],
        },
      ],
    } as unknown as CardDefinition;
    expect(messages(choice).length).toBeGreaterThan(0);
  });
});

describe('the cards are chosen before the cost is worked out', () => {
  test("two seats: only the caster's own creature cards are offered, any number of them", () => {
    const g = game({ seats: 2, swamps: 8, graveyard: [...CREATURES, 'Lightning Bolt'] });
    g.act(0).cast(TURTLE);
    const d = chooseCardsDecision(g);
    expect(d.purpose).toBe('additionalExile');
    expect(d.zone).toBe('graveyard');
    expect(d.seat).toBe(0);
    expect(d.min).toBe(0);
    expect(d.max).toBe(5);
    expect(d.forCost).toBe(true);
    expect([...d.legal].sort()).toEqual(['a', 'b', 'c', 'd', 'e'].map((l) => g.id(l)).sort());
  });

  test('three seats: the graveyards of the opponents are not offered', () => {
    const g = game({ seats: 3, swamps: 8, graveyard: CREATURES.slice(0, 3) });
    g.act(0).cast(TURTLE);
    const d = chooseCardsDecision(g);
    expect([...d.legal].sort()).toEqual(['a', 'b', 'c'].map((l) => g.id(l)).sort());
  });

  test('each card exiled takes {2} off the generic mana', () => {
    for (const [count, cost] of [
      [0, ['6', 'B', 'B']],
      [1, ['4', 'B', 'B']],
      [2, ['2', 'B', 'B']],
      [3, ['B', 'B']],
    ] as const) {
      const g = game({ seats: 2, swamps: 8, graveyard: CREATURES });
      g.act(0).cast(TURTLE);
      g.act(0).chooseCards(...['a', 'b', 'c'].slice(0, count));
      g.expect.pending('payMana', 0);
      expect(g.state.casting?.totalCost, `${count} cards`).toEqual(cost);
    }
  });

  test('the reduction takes no colored mana: five cards leave {B}{B} (the ruling)', () => {
    const g = game({ seats: 2, swamps: 2, graveyard: CREATURES });
    g.act(0).cast(TURTLE);
    g.act(0).chooseCards('a', 'b', 'c', 'd', 'e');
    expect(g.state.casting?.totalCost).toEqual(['B', 'B']);
    g.act(0).payAuto();
    g.expect.pending('priority', 0);
    g.passAll();
    g.expect.zone(TURTLE, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

describe('the cards are exiled as the cost is paid, with the permanent remembering them', () => {
  test('two seats: the cards chosen are in exile, the others are not, and the permanent remembers them', () => {
    const g = game({ seats: 2, swamps: 4, graveyard: CREATURES });
    g.act(0).cast(TURTLE);
    g.act(0).chooseCards('b', 'c');
    // Chosen, but not yet exiled: the cost is paid when the mana is.
    expect(graveyardNames(g, 0)).toContain('Serra Angel');
    g.act(0).payAuto();
    expect(graveyardNames(g, 0).sort()).toEqual(['Giant Spider', 'Grizzly Bears', 'Grizzly Bears']);
    expect(g.state.exile.length).toBe(2);
    g.passAll();
    g.expect.zone(TURTLE, 'battlefield', { seat: 0 });
    const turtle = g.state.battlefield
      .map((id) => g.state.objects[id])
      .find((o) => o !== undefined && g.state.objects[o.id]?.linkedExile !== undefined);
    expect([...(turtle?.linkedExile ?? [])].sort()).toEqual([...g.state.exile].sort());
    g.expect.invariants();
  });

  test('three seats: the cards of the other graveyards stay put', () => {
    const g = game({ seats: 3, swamps: 4, graveyard: CREATURES });
    g.act(0).cast(TURTLE);
    g.act(0).chooseCards('a', 'b');
    g.act(0).payAuto();
    expect(graveyardNames(g, 1).sort()).toEqual(['Giant Spider', 'Llanowar Elves']);
    expect(graveyardNames(g, 2)).toEqual(['Serra Angel']);
    expect(g.state.exile.length).toBe(2);
  });

  test('choosing none: the full cost, nothing exiled', () => {
    const g = game({ seats: 2, swamps: 8, graveyard: CREATURES });
    g.act(0).cast(TURTLE);
    g.act(0).chooseCards();
    expect(g.state.casting?.totalCost).toEqual(['6', 'B', 'B']);
    g.act(0).payAuto();
    g.passAll();
    expect(g.state.exile).toEqual([]);
    expect(graveyardNames(g, 0).length).toBe(5);
  });

  test('with no creature card in the graveyard nothing is asked', () => {
    const g = game({ seats: 2, swamps: 8, graveyard: ['Lightning Bolt', 'Island'] });
    g.act(0).cast(TURTLE);
    g.expect.pending('payMana', 0);
    expect(g.state.casting?.totalCost).toEqual(['6', 'B', 'B']);
  });

  test('cancelling the cast puts nothing back wrong: the cards were never exiled (CR 733)', () => {
    const g = game({ seats: 2, swamps: 4, graveyard: CREATURES });
    g.act(0).cast(TURTLE);
    g.act(0).chooseCards('a', 'b');
    g.act(0).cancel();
    expect(graveyardNames(g, 0).length).toBe(5);
    expect(g.state.exile).toEqual([]);
    g.expect.zone(TURTLE, 'hand', { seat: 0 });
    g.expect.invariants();
  });
});

describe('the spell can be cast when exiling cards would make it affordable', () => {
  const castable = (g: ScenarioGame) =>
    getLegalActions(g.state, 0).some((a) => a.kind === 'castSpell');

  test('four lands and three creature cards: castable; four lands and none: not', () => {
    expect(castable(game({ seats: 2, swamps: 4, graveyard: CREATURES.slice(0, 3) }))).toBe(true);
    expect(castable(game({ seats: 2, swamps: 4, graveyard: [] }))).toBe(false);
    expect(castable(game({ seats: 2, swamps: 4, graveyard: ['Lightning Bolt'] }))).toBe(false);
  });

  test('the colored mana is still needed: one land and many cards is not enough', () => {
    expect(castable(game({ seats: 2, swamps: 1, graveyard: CREATURES }))).toBe(false);
    expect(castable(game({ seats: 2, swamps: 2, graveyard: CREATURES }))).toBe(true);
  });

  test("three seats: only the caster's own graveyard counts", () => {
    expect(castable(game({ seats: 3, swamps: 2, graveyard: CREATURES.slice(0, 2) }))).toBe(false);
    expect(castable(game({ seats: 3, swamps: 2, graveyard: CREATURES }))).toBe(true);
  });

  test('the question asks for no fewer cards than leave a cost that can be paid', () => {
    // Four lands: {6}{B}{B} takes two cards ({2} each) down to {2}{B}{B}, so one card is not enough and none is not.
    const g = game({ seats: 2, swamps: 4, graveyard: CREATURES.slice(0, 3) });
    g.act(0).cast(TURTLE);
    const d = chooseCardsDecision(g);
    expect(d.min).toBe(2);
    expect(d.max).toBe(3);
    // Fewer cards are refused where they are chosen, not left to fail at payment (CR 601.2b, 601.2h).
    expect(applyAction(g.state, 0, { kind: 'chooseCards', objects: [] }).ok).toBe(false);
    expect(applyAction(g.state, 0, { kind: 'chooseCards', objects: [g.id('a')] }).ok).toBe(false);
    g.act(0).chooseCards('a', 'b');
    g.expect.pending('payMana', 0);
    expect(applyAction(g.state, 0, { kind: 'payAuto' }).ok).toBe(true);
  });

  test('every answer the question lists leaves a cost that can be paid', () => {
    const g = game({ seats: 2, swamps: 6, graveyard: CREATURES });
    g.act(0).cast(TURTLE);
    const d = chooseCardsDecision(g);
    expect(d.min).toBe(1);
    for (const action of legalActionsForDecision(d)) {
      if (action.kind !== 'chooseCards') continue;
      const chosen = applyAction(g.state, 0, action);
      expect(chosen.ok, JSON.stringify(action)).toBe(true);
      if (!chosen.ok) continue;
      expect(applyAction(chosen.state, 0, { kind: 'payAuto' }).ok, JSON.stringify(action)).toBe(
        true,
      );
    }
  });
});
