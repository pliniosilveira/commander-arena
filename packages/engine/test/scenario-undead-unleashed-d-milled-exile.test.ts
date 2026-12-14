// "Each player mills three cards. Exile up to two creature cards put into graveyards this way. Create an X/X blue Zombie creature token, where X is the total power of the cards
// exiled this way." and "You may exile a creature card from among the cards milled this way. If you do, ..." (Undead Unleashed deck, groups 7 and 8): the cards every player's mill put into
// a graveyard are the only candidates of a later choice into exile (`ChooseSelector.fromMoved` with `fromAnyGraveyard`), and the cards exiled are what the amount `movedTotal` adds.
// Pins: CR 701.17a (Mill), CR 400.7j (the cards milled are new objects in the graveyards), CR 608.2c (a later instruction reads what an earlier one did), CR 608.2d (the player who
// may do something chooses as the instruction comes up), CR 208.1 (power), CR 107.1b (a negative number is 0), CR 704.5f (a creature with toughness 0 is put into the graveyard).
// All cards are SYNTHETIC (src/cards/fixtures/synthetic-undead-unleashed-d.ts) or basic lands and real fixtures. The tests hold with two and with three seats.
import { describe, expect, test } from 'vitest';
import { applyAction, type CardDefinition, syntheticCard, validateCard } from '../src/index';
import { amountOf } from '../src/rules/amounts';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';
import { graveyardNames } from './scry-helpers';

const messages = (card: CardDefinition) => validateCard(card).map((i) => i.message);

function withAbility(ability: unknown): CardDefinition {
  const card = syntheticCard('SYNTHETIC Plain Zombie');
  const [face] = card.faces;
  if (face === undefined) throw new Error('no face');
  return { ...card, faces: [{ ...face, abilities: [ability] }] } as never;
}

const TOTAL = 'SYNTHETIC Mill Exile Total';
const ONE = 'SYNTHETIC Mill Exile One';

/** The names of the cards in exile (any owner). */
function exileNames(g: ScenarioGame): string[] {
  return g.state.exile.map((id) => {
    const obj = g.state.objects[id];
    const card = obj?.card == null ? undefined : g.state.cards[obj.card];
    return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
  });
}

interface Layout {
  readonly seats: 2 | 3;
  /** Seat 0's library (top first, labelled a, b, c), seat 1's (d, e, f) and seat 2's (g, h, i). */
  readonly libraries: readonly (readonly string[])[];
}

const LABELS = ['abc', 'def', 'ghi'];

function game(card: string, layout: Layout): ScenarioGame {
  let b = scenario({ seats: layout.seats }).seat(0).hand(card).pool('UUC');
  for (let seat = 0; seat < layout.seats; seat++) {
    if (seat > 0) b = b.seat(seat as 1 | 2);
    for (const [i, name] of (layout.libraries[seat] ?? []).entries()) {
      b = b.library(name, { label: LABELS[seat]?.[i] ?? `x${seat}${i}` });
    }
    b = b.library('Swamp', { label: `z${seat}` }).library('Swamp');
  }
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
}

function run(card: string, layout: Layout): ScenarioGame {
  const g = game(card, layout);
  g.act(0).cast(card, { pay: true });
  g.passAll();
  return g;
}

const TWO: Layout = {
  seats: 2,
  libraries: [
    ['Grizzly Bears', 'Island', 'Serra Angel'],
    ['Llanowar Elves', 'Lightning Bolt', 'Forest'],
  ],
};

const THREE: Layout = {
  seats: 3,
  libraries: [
    ['Grizzly Bears', 'Island', 'Serra Angel'],
    ['Llanowar Elves', 'Lightning Bolt', 'Forest'],
    ['Giant Spider', 'Plains', 'Mountain'],
  ],
};

describe('the fixtures are valid cards', () => {
  test('the validator accepts both (an exile of the cards among the moved ones from every graveyard)', () => {
    for (const name of [TOTAL, ONE]) {
      const def = game(name, TWO).state.definitions;
      const card = Object.values(def).find((d) => d.name === name);
      expect(card, name).toBeDefined();
      expect(messages(card as CardDefinition), name).toEqual([]);
    }
  });
});

describe('the cards milled by every player are the only candidates', () => {
  test('two seats: the question offers each creature card milled, from either graveyard, into exile', () => {
    const g = run(TOTAL, TWO);
    expect(graveyardNames(g, 0).sort()).toEqual(['Grizzly Bears', 'Island', 'Serra Angel']);
    expect(graveyardNames(g, 1).sort()).toEqual(['Forest', 'Lightning Bolt', 'Llanowar Elves']);
    const d = chooseCardsDecision(g);
    expect(d.purpose).toBe('move');
    expect(d.zone).toBe('graveyard');
    expect(d.seat).toBe(0);
    // Grizzly Bears, Serra Angel and Llanowar Elves: not the lands, not the Bolt, not the spell itself.
    expect([...d.legal].sort()).toEqual([g.id('a'), g.id('c'), g.id('d')].sort());
    expect(d.min).toBe(0);
    expect(d.max).toBe(2);
    expect(d.prompt).toContain('from among the cards put into a graveyard');
    expect(d.prompt).toContain('into exile');
  });

  test('three seats: the creature cards of the third graveyard are offered too', () => {
    const g = run(TOTAL, THREE);
    const d = chooseCardsDecision(g);
    expect([...d.legal].sort()).toEqual([g.id('a'), g.id('c'), g.id('d'), g.id('g')].sort());
    expect(d.max).toBe(2);
  });

  test('a creature card that was in a graveyard before the mill is not offered', () => {
    const b = scenario()
      .seat(0)
      .hand(TOTAL)
      .pool('UUC')
      .graveyard('Giant Spider', { label: 'old' });
    const g = b
      .library('Grizzly Bears', { label: 'a' })
      .library('Island')
      .library('Island')
      .library('Swamp')
      .seat(1)
      .library('Island')
      .library('Island')
      .library('Island')
      .library('Swamp')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(TOTAL, { pay: true });
    g.passAll();
    expect(chooseCardsDecision(g).legal).toEqual([g.id('a')]);
  });
});

describe('Stitcher Geralf: up to two creature cards, the token as big as their total power', () => {
  test('two seats: exiling the Angel and the Elves makes a 5/5 blue Zombie', () => {
    const g = run(TOTAL, TWO);
    g.act(0).chooseCards('c', 'd');
    expect(exileNames(g).sort()).toEqual(['Llanowar Elves', 'Serra Angel']);
    // The Bears stay in the graveyard (not chosen).
    expect(graveyardNames(g, 0)).toContain('Grizzly Bears');
    g.expect.pt('Zombie', 5, 5);
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });

  test('three seats: a card of each of three graveyards chosen is exiled from its own graveyard; only two may be chosen', () => {
    const g = run(TOTAL, THREE);
    const before = g.hash();
    // Three cards are more than "up to two" (CR 608.2d): not a legal answer.
    expect(
      applyAction(g.state, 0, { kind: 'chooseCards', objects: [g.id('a'), g.id('d'), g.id('g')] })
        .ok,
    ).toBe(false);
    // A card that was not milled is not a legal answer either.
    expect(applyAction(g.state, 0, { kind: 'chooseCards', objects: [g.id('z1')] }).ok).toBe(false);
    expect(g.hash()).toBe(before);
    g.act(0).chooseCards('d', 'g');
    expect(exileNames(g).sort()).toEqual(['Giant Spider', 'Llanowar Elves']);
    // Elves 1 + Giant Spider 2.
    g.expect.pt('Zombie', 3, 3);
    g.expect.invariants();
  });

  test('exiling none makes a 0/0 Zombie, which dies at once (CR 704.5f), and nothing is exiled', () => {
    const g = run(TOTAL, TWO);
    g.act(0).chooseCards();
    expect(exileNames(g)).toEqual([]);
    g.expect.noObject('Zombie', { zone: 'battlefield' });
    g.expect.invariants();
  });

  test('with no creature card milled nobody is asked and the token is a 0/0', () => {
    const g = run(TOTAL, {
      seats: 2,
      libraries: [
        ['Island', 'Island', 'Island'],
        ['Forest', 'Forest', 'Forest'],
      ],
    });
    g.expect.pending('priority', 0);
    expect(exileNames(g)).toEqual([]);
    g.expect.noObject('Zombie', { zone: 'battlefield' });
  });

  test('the power read is the cards in exile, as they are: the cards exiled by an earlier effect do not count', () => {
    // A creature card already in exile before the spell does not add to the total.
    const g = scenario()
      .seat(0)
      .hand(TOTAL)
      .pool('UUC')
      .exile('Serra Angel')
      .library('Grizzly Bears', { label: 'a' })
      .library('Island')
      .library('Island')
      .library('Swamp')
      .seat(1)
      .library('Island')
      .library('Island')
      .library('Island')
      .library('Swamp')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(TOTAL, { pay: true });
    g.passAll();
    g.act(0).chooseCards('a');
    g.expect.pt('Zombie', 2, 2);
  });
});

describe('"You may exile a creature card from among the cards milled this way. If you do, ..."', () => {
  test('exiling one creature card: it is exiled and "if you do" is true', () => {
    const g = run(ONE, TWO);
    const d = chooseCardsDecision(g);
    expect(d.min).toBe(0);
    expect(d.max).toBe(1);
    expect(d.legal).toHaveLength(3);
    g.act(0).chooseCards('d');
    expect(exileNames(g)).toEqual(['Llanowar Elves']);
    g.expect.life(0, 43);
    g.expect.invariants();
  });

  test('exiling none: "if you do" is false', () => {
    const g = run(ONE, THREE);
    g.act(0).chooseCards();
    expect(exileNames(g)).toEqual([]);
    g.expect.life(0, 40);
  });

  test('more than one card is not a legal answer', () => {
    const g = run(ONE, THREE);
    expect(
      applyAction(g.state, 0, { kind: 'chooseCards', objects: [g.id('a'), g.id('d')] }).ok,
    ).toBe(false);
    // Only the player who casts it answers.
    expect(applyAction(g.state, 1, { kind: 'chooseCards', objects: [g.id('d')] }).ok).toBe(false);
  });

  test('with no creature card milled nobody is asked and "if you do" is false', () => {
    const g = run(ONE, {
      seats: 2,
      libraries: [
        ['Island', 'Island', 'Island'],
        ['Forest', 'Forest', 'Forest'],
      ],
    });
    g.expect.pending('priority', 0);
    g.expect.life(0, 40);
  });
});

describe('the amount `movedTotal`', () => {
  const g = scenario({ seats: 2 })
    .seat(0)
    .battlefield('Serra Angel', { label: 'angel' })
    .battlefield('Wall of Stone', { label: 'wall' })
    .battlefield('Island', { label: 'land' })
    .seat(1)
    .at('precombatMain')
    .build();
  const read = (stat: 'power' | 'toughness' | 'manaValue', ...ids: string[]) =>
    amountOf(
      g.state,
      { kind: 'movedTotal', stat },
      { controller: 0, source: null, moved: ids.map((id) => g.id(id)) },
      [],
    );

  test('adds the stat of every object `moved` names; a card with no such stat counts 0; nothing moved is 0', () => {
    expect(read('power', 'angel', 'wall')).toBe(4);
    expect(read('toughness', 'angel', 'wall')).toBe(12);
    expect(read('power', 'angel', 'land')).toBe(4);
    expect(read('manaValue', 'angel', 'wall')).toBe(8);
    expect(read('power')).toBe(0);
  });

  test('is checked by the validator: the stats of the engine are accepted, another is refused', () => {
    const token = (stat: string) =>
      withAbility({
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'mill', player: { kind: 'you' }, count: 1 },
            {
              kind: 'createToken',
              count: 1,
              token: {
                kind: 'custom',
                definition: {
                  name: 'Zombie',
                  manaCost: null,
                  supertypes: [],
                  types: ['creature'],
                  subtypes: ['Zombie'],
                  colors: ['U'],
                  power: 0,
                  toughness: 0,
                  loyalty: null,
                  defense: null,
                  oracleText: '',
                  abilities: [],
                },
                ptAmount: { kind: 'movedTotal', stat },
              },
            },
          ],
        },
      });
    for (const stat of ['power', 'toughness', 'manaValue']) {
      expect(messages(token(stat)), stat).toEqual([]);
    }
    expect(messages(token('loyalty')).join(' | ')).toContain("stat is 'power'");
  });
});
