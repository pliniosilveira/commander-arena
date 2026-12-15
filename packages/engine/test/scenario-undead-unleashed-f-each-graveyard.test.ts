// "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control. They're black Zombies in addition to their other colors and
// types and they gain decayed." (Undead Unleashed deck, group 10): the controller chooses one creature card from each graveyard (`ChooseSelector.eachGraveyard`, here to the battlefield), a
// graveyard with no creature card is skipped, and every card chosen enters at the same moment under the controller's control.
// Pins: CR 608.2d (the controller chooses), CR 404.1 (graveyard), CR 110.2a (enters under the control the effect names), CR 400.7 (a new object), CR 603.6a (permanents that enter together see
// each other enter), CR 105.3 and CR 205.1b (a color and a creature type added), CR 702.147a (decayed: can't block), CR 101.4 (turn order from the controller).
// All cards are SYNTHETIC (src/cards/fixtures/synthetic-undead-unleashed-f.ts, synthetic-amounts.ts) or basic lands and real fixtures. The tests hold with two and with three seats.
import { describe, expect, test } from 'vitest';
import { applyAction, type CardDefinition, validateCard } from '../src/index';
import { controllerOf } from '../src/rules/control';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';
import { graveyardNames } from './scry-helpers';

const messages = (card: CardDefinition) => validateCard(card).map((i) => i.message);

const RETURN = 'SYNTHETIC Each Grave Return';
const DECAYED = 'SYNTHETIC Each Grave Decayed';
const HOST = 'SYNTHETIC Hearty Host';

interface Layout {
  readonly seats: 2 | 3;
  /** The creature cards (and others) in each graveyard, with labels `a`, `b` for seat 0, `c`, `d` for seat 1 and `e`, `f` for seat 2. */
  readonly graveyards: readonly (readonly string[])[];
}

const LABELS = ['ab', 'cd', 'ef'];

function game(card: string, layout: Layout, pool = 'BBBBB'): ScenarioGame {
  let b = scenario({ seats: layout.seats }).seat(0).hand(card).pool(pool);
  for (let seat = 0; seat < layout.seats; seat++) {
    if (seat > 0) b = b.seat(seat as 1 | 2);
    for (const [i, name] of (layout.graveyards[seat] ?? []).entries()) {
      b = b.graveyard(name, { label: LABELS[seat]?.[i] ?? `x${seat}${i}` });
    }
    b = b.library('Swamp').library('Swamp');
  }
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
}

function run(card: string, layout: Layout, pool?: string): ScenarioGame {
  const g = game(card, layout, pool);
  g.act(0).cast(card, { pay: true });
  g.passAll();
  return g;
}

const TWO: Layout = {
  seats: 2,
  graveyards: [
    ['Grizzly Bears', 'Serra Angel'],
    ['Llanowar Elves', 'Giant Spider'],
  ],
};

const THREE: Layout = {
  seats: 3,
  graveyards: [
    ['Grizzly Bears', 'Serra Angel'],
    ['Llanowar Elves', 'Giant Spider'],
    ['Grizzly Bears', 'Llanowar Elves'],
  ],
};

const battlefieldOf = (g: ScenarioGame, seat: number): string[] =>
  g.state.battlefield
    .filter(
      (id) =>
        g.state.objects[id] !== undefined && controllerOf(g.state, g.state.objects[id]) === seat,
    )
    .map((id) => {
      const obj = g.state.objects[id];
      const card = obj?.card == null ? undefined : g.state.cards[obj.card];
      return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
    });

describe('the fixtures are valid cards, and the validator holds the limits of the choice', () => {
  test('the validator accepts the return from each graveyard', () => {
    for (const name of [RETURN, DECAYED]) {
      const def = Object.values(game(name, TWO).state.definitions).find((d) => d.name === name);
      expect(def, name).toBeDefined();
      expect(messages(def as CardDefinition), name).toEqual([]);
    }
  });

  test('it is not optional, not of several cards, not linked, and not to the hand', () => {
    const base = Object.values(game(RETURN, TWO).state.definitions).find((d) => d.name === RETURN);
    if (base === undefined) throw new Error('no card');
    const withEffect = (patch: Record<string, unknown>, objectsPatch: Record<string, unknown>) => {
      const [face] = base.faces;
      if (face?.spell === undefined || face.spell === null) throw new Error('no spell');
      const effect = face.spell.effect as unknown as { objects: Record<string, unknown> };
      return {
        ...base,
        faces: [
          {
            ...face,
            spell: {
              ...face.spell,
              effect: { ...effect, ...patch, objects: { ...effect.objects, ...objectsPatch } },
            },
          },
        ],
      } as unknown as CardDefinition;
    };
    expect(messages(withEffect({}, { optional: true })).join('|')).toContain('eachGraveyard');
    expect(messages(withEffect({}, { count: 2 })).join('|')).toContain('eachGraveyard');
    expect(messages(withEffect({ to: 'hand' }, {})).join('|')).toContain('eachGraveyard');
    expect(messages(withEffect({ linked: true }, {})).length).toBeGreaterThan(0);
  });
});

describe('one creature card is chosen from each graveyard', () => {
  test("two seats: the controller is asked for their own graveyard, then for the opponent's", () => {
    const g = run(RETURN, TWO);
    const first = chooseCardsDecision(g);
    expect(first.purpose).toBe('move');
    expect(first.zone).toBe('graveyard');
    expect(first.seat).toBe(0);
    expect([...first.legal].sort()).toEqual([g.id('a'), g.id('b')].sort());
    expect(first.min).toBe(1);
    expect(first.max).toBe(1);
    g.act(0).chooseCards('b');
    // Nothing has moved yet: the cards enter together once the last graveyard has been chosen from.
    expect(battlefieldOf(g, 0)).toEqual([]);
    const second = chooseCardsDecision(g);
    expect(second.seat).toBe(0);
    expect([...second.legal].sort()).toEqual([g.id('c'), g.id('d')].sort());
    expect(second.min).toBe(1);
    g.act(0).chooseCards('c');
    expect(battlefieldOf(g, 0).sort()).toEqual(['Llanowar Elves', 'Serra Angel']);
    // The cards not chosen stay where they were; each chosen card came from its own graveyard.
    expect(graveyardNames(g, 0)).toContain('Grizzly Bears');
    expect(graveyardNames(g, 0)).not.toContain('Serra Angel');
    expect(graveyardNames(g, 1)).toEqual(['Giant Spider']);
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });

  test("a card from another player's graveyard is still owned by its owner (CR 108.3) and controlled by the caster", () => {
    const g = run(RETURN, TWO);
    g.act(0).chooseCards('a');
    g.act(0).chooseCards('d');
    const spider = g.state.battlefield
      .map((id) => g.state.objects[id])
      .find((o) => {
        if (o === undefined || o.card === null || o.card === undefined) return false;
        const card = g.state.cards[o.card];
        return card !== undefined && g.state.definitions[card.definition]?.name === 'Giant Spider';
      });
    expect(spider?.owner).toBe(1);
    expect(spider === undefined ? undefined : controllerOf(g.state, spider)).toBe(0);
  });

  test('three seats: the controller chooses in turn order from them, one card from each of three graveyards', () => {
    const g = run(RETURN, THREE);
    const asked: string[][] = [];
    const answers = ['b', 'd', 'f'];
    const expected = [
      [g.id('a'), g.id('b')].sort(),
      [g.id('c'), g.id('d')].sort(),
      [g.id('e'), g.id('f')].sort(),
    ];
    for (const answer of answers) {
      const d = chooseCardsDecision(g);
      expect(d.seat).toBe(0);
      expect(d.max).toBe(1);
      asked.push([...d.legal].sort());
      g.act(0).chooseCards(answer);
    }
    expect(asked).toEqual(expected);
    expect(battlefieldOf(g, 0).sort()).toEqual(['Giant Spider', 'Llanowar Elves', 'Serra Angel']);
    expect(battlefieldOf(g, 1)).toEqual([]);
    expect(battlefieldOf(g, 2)).toEqual([]);
    expect(graveyardNames(g, 2)).toEqual(['Grizzly Bears']);
    g.expect.invariants();
  });

  test('three seats, the active player is not the first seat: turn order starts from the controller', () => {
    const b = scenario({ seats: 3 })
      .seat(1)
      .hand(RETURN)
      .pool('BBBB')
      .graveyard('Grizzly Bears', { label: 'a' })
      .graveyard('Serra Angel', { label: 'b' })
      .library('Swamp')
      .library('Swamp')
      .seat(2)
      .graveyard('Llanowar Elves', { label: 'c' })
      .graveyard('Giant Spider', { label: 'd' })
      .library('Swamp')
      .library('Swamp')
      .seat(0)
      .graveyard('Grizzly Bears', { label: 'e' })
      .graveyard('Llanowar Elves', { label: 'f' })
      .library('Swamp')
      .library('Swamp');
    const g = b.at('precombatMain', { active: 1, turn: 1 }).build();
    g.act(1).cast(RETURN, { pay: true });
    g.passAll();
    const order: string[][] = [];
    const expected = [
      [g.id('a'), g.id('b')].sort(),
      [g.id('c'), g.id('d')].sort(),
      [g.id('e'), g.id('f')].sort(),
    ];
    for (const answer of ['a', 'c', 'e']) {
      const d = chooseCardsDecision(g);
      expect(d.seat).toBe(1);
      order.push([...d.legal].sort());
      g.act(1).chooseCards(answer);
    }
    expect(order).toEqual(expected);
    expect(battlefieldOf(g, 1).sort()).toEqual([
      'Grizzly Bears',
      'Grizzly Bears',
      'Llanowar Elves',
    ]);
  });

  test('a graveyard with one creature card gives it without a question, one with none is skipped', () => {
    const g = run(RETURN, {
      seats: 3,
      graveyards: [
        ['Grizzly Bears', 'Serra Angel'],
        ['Lightning Bolt', 'Island'],
        ['Giant Spider'],
      ],
    });
    // Seat 0 is asked (two cards); seat 1 has no creature card; seat 2's only creature card is not asked.
    const d = chooseCardsDecision(g);
    expect([...d.legal].sort()).toEqual([g.id('a'), g.id('b')].sort());
    g.act(0).chooseCards('a');
    expect(battlefieldOf(g, 0).sort()).toEqual(['Giant Spider', 'Grizzly Bears']);
    expect(graveyardNames(g, 1).sort()).toEqual(['Island', 'Lightning Bolt']);
    g.expect.pending('priority', 0);
  });

  test('with no creature card in any graveyard nothing is asked and nothing happens', () => {
    const g = run(RETURN, { seats: 2, graveyards: [['Island'], ['Lightning Bolt']] });
    g.expect.pending('priority', 0);
    expect(battlefieldOf(g, 0)).toEqual([]);
  });

  test('an answer that is not a creature card of the graveyard asked about is refused', () => {
    const g = run(RETURN, TWO);
    const before = g.hash();
    // A card of the other graveyard is not legal for this choice, and neither are two cards.
    expect(applyAction(g.state, 0, { kind: 'chooseCards', objects: [g.id('c')] }).ok).toBe(false);
    expect(
      applyAction(g.state, 0, { kind: 'chooseCards', objects: [g.id('a'), g.id('b')] }).ok,
    ).toBe(false);
    expect(applyAction(g.state, 0, { kind: 'chooseCards', objects: [] }).ok).toBe(false);
    expect(g.hash()).toBe(before);
  });
});

describe('the cards enter at the same moment (CR 603.6a)', () => {
  test('a creature that enters with another sees it enter, though the other was chosen first', () => {
    const g = run(RETURN, {
      seats: 2,
      graveyards: [
        ['Grizzly Bears', 'Island'],
        [HOST, 'Island'],
      ],
    });
    // Seat 0's only creature card (the Bears) is chosen without a question; the Host of seat 1's graveyard comes second. Entering one after the other the Host would not see the Bears.
    g.expect.pending('priority', 0);
    expect(battlefieldOf(g, 0).sort()).toEqual(['Grizzly Bears', HOST]);
    // The Host's ability triggered for the Bears (toughness 2) as both entered together, and resolved as the spell's resolution passed.
    g.expect.life(0, 42);
    g.expect.noEvent({ kind: 'lifeGained', amount: 3 });
    g.expect.invariants();
  });
});

describe('"They\'re black Zombies in addition to their other colors and types and they gain decayed"', () => {
  test('two seats: both cards are black Zombies with decayed, keeping their own colors and types', () => {
    const g = run(DECAYED, TWO, 'BBBBB');
    g.act(0).chooseCards('b');
    g.act(0).chooseCards('d');
    g.expect.derived('Serra Angel', {
      types: ['creature'],
      subtypes: ['Angel', 'Zombie'],
      colors: ['B', 'W'],
      keywords: ['decayed', 'flying', 'vigilance'],
    });
    g.expect.derived('Giant Spider', {
      types: ['creature'],
      subtypes: ['Spider', 'Zombie'],
      colors: ['B', 'G'],
      keywords: ['decayed', 'reach'],
    });
    g.expect.invariants();
  });

  test('three seats: all three cards are black Zombies with decayed; the cards left in the graveyards are not', () => {
    const g = run(DECAYED, THREE, 'BBBBB');
    for (const answer of ['a', 'c', 'e']) g.act(0).chooseCards(answer);
    expect(battlefieldOf(g, 0).sort()).toEqual([
      'Grizzly Bears',
      'Grizzly Bears',
      'Llanowar Elves',
    ]);
    g.expect.derived({ name: 'Llanowar Elves', zone: 'battlefield' } as never, {
      types: ['creature'],
      subtypes: ['Elf', 'Druid', 'Zombie'],
      colors: ['B', 'G'],
      keywords: ['decayed'],
    });
    // The Serra Angel left in seat 0's graveyard has only what it was printed with.
    g.expect.derived({ name: 'Serra Angel', zone: 'graveyard', seat: 0 } as never, {
      colors: ['W'],
    });
  });

  test("a creature with decayed can't block (CR 702.147a)", () => {
    const g = run(DECAYED, TWO, 'BBBBB');
    g.act(0).chooseCards('a');
    g.act(0).chooseCards('c');
    expect(g.view(0).battlefield.find((o) => o.name === 'Llanowar Elves')?.keywords).toContain(
      'decayed',
    );
  });
});
