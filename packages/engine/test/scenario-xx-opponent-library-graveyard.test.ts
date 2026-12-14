// Undead Alchemist, second ability (deck-support issue 181): "Whenever a creature card is put into an opponent's graveyard from their library, exile that card and create a 2/2 black Zombie
// creature token." A `putIntoGraveyard` trigger of `who` `opponent` and `from` `library`, with a creature filter, whose effect exiles the `triggerSubject` card and creates a token.
// Pins: CR 603.2 (a trigger for each card put there), CR 404.1 (the graveyard of the card's owner), CR 701.17a (milling puts cards from the library into the graveyard), CR 603.10a (the
// card is found where it went), CR 101.4 (every opponent of the controller, with any number of seats), rulings 2011-09-22 (two Alchemists: the first ability to resolve exiles the card,
// each makes a token).
// Cards: the SYNTHETIC cards of this file, the real Grizzly Bears, Serra Angel, Lightning Bolt, Plains and Island.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { settle } from './meld-helpers';

const ALCHEMIST = 'SYNTHETIC Library Alchemist';
const RITE = 'SYNTHETIC Mill Everyone Rite';
const OPP_RITE = 'SYNTHETIC Mill Opponents Rite';
const DISCARD_RITE = 'SYNTHETIC Discard Opponents Rite';
const BEARS = 'Grizzly Bears';
const SERRA = 'Serra Angel';
const BOLT = 'Lightning Bolt';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const ZOMBIE_TOKEN = {
  name: 'Zombie',
  manaCost: null,
  supertypes: [],
  types: ['creature'],
  subtypes: ['Zombie'],
  colors: ['B'],
  power: 2,
  toughness: 2,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
} as const;

const alchemist = singleFace({
  name: ALCHEMIST,
  manaCost: ['3', 'U'],
  types: ['creature'],
  subtypes: ['Zombie'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 4,
  toughness: 2,
  oracleText: 'SYNTHETIC text of the second ability of Undead Alchemist',
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'putIntoGraveyard',
        who: 'opponent',
        from: 'library',
        filter: { types: ['creature'] },
      },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exile', objects: { kind: 'triggerSubject' } },
          {
            kind: 'createToken',
            token: { kind: 'custom', definition: ZOMBIE_TOKEN },
            count: 1,
          },
        ],
      },
    },
  ],
} as never);

const rite = (name: string, effect: Effect, text: string) =>
  singleFace({
    name,
    manaCost: ['B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: text,
    spell: { effect },
  });

const millEveryone = rite(
  RITE,
  { kind: 'mill', player: { kind: 'eachPlayer' }, count: 3 },
  'SYNTHETIC: each player mills three cards.',
);
const millOpponents = rite(
  OPP_RITE,
  { kind: 'mill', player: { kind: 'eachOpponent' }, count: 3 },
  'SYNTHETIC: each opponent mills three cards.',
);
const discardOpponents = rite(
  DISCARD_RITE,
  { kind: 'discard', player: { kind: 'eachOpponent' }, count: 0, hand: true },
  'SYNTHETIC: each opponent discards their hand.',
);

type Builder = ReturnType<typeof scenario>;

/** Seat 0 at its main phase with `mine`; each other seat is stocked by `others[seat - 1]`. */
function game(
  mine: (b: Builder) => Builder,
  others: readonly ((b: Builder) => Builder)[] = [(b) => b],
): ScenarioGame {
  let b: Builder = scenario({ seats: (others.length + 1) as 2 | 3 })
    .define(alchemist)
    .define(millEveryone)
    .define(millOpponents)
    .define(discardOpponents);
  b = mine(b.seat(0).life(20)).library(...FILLER);
  others.forEach((stock, i) => {
    b = stock(b.seat((i + 1) as 1 | 2).life(20)).library(...FILLER);
  });
  return b.at('precombatMain', { active: 0, turn: 2 }).build();
}

const cast = (g: ScenarioGame, name: string) => {
  g.act(0).cast(name, { pay: true });
  settle(g);
};

const zombies = (g: ScenarioGame, seat: number) =>
  Object.values(g.state.objects).filter(
    (o) =>
      o.zone === 'battlefield' &&
      o.token?.characteristics.name === 'Zombie' &&
      o.controller === seat,
  );

describe('the card validates', () => {
  test('a trigger for a creature card put into an opponent’s graveyard from their library', () => {
    expect(validateCard(alchemist)).toEqual([]);
  });
});

describe('"Whenever a creature card is put into an opponent\'s graveyard from their library" (CR 603.2, 404.1)', () => {
  test('a creature card milled from an opponent’s library is exiled, and a 2/2 black Zombie comes', () => {
    const g = game(
      (b) => b.hand(OPP_RITE).battlefield('Swamp').battlefield(ALCHEMIST),
      [(b) => b.library(BEARS, 'Island', 'Island')],
    );
    cast(g, OPP_RITE);
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone('Island', 'graveyard', { seat: 1 });
    const tokens = zombies(g, 0);
    expect(tokens).toHaveLength(1);
    g.expect.pt(tokens[0]?.id ?? '', 2, 2);
    g.expect.derived(tokens[0]?.id ?? '', { colors: ['B'], subtypes: ['Zombie'] });
    g.expect.invariants();
  });

  test('one Zombie for each creature card, and none for the others', () => {
    const g = game(
      (b) => b.hand(OPP_RITE).battlefield('Swamp').battlefield(ALCHEMIST),
      [(b) => b.library(BEARS, SERRA, BOLT)],
    );
    cast(g, OPP_RITE);
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(SERRA, 'exile', { seat: 1 });
    g.expect.zone(BOLT, 'graveyard', { seat: 1 });
    expect(zombies(g, 0)).toHaveLength(2);
  });

  test('your own library does not trigger it: a creature card you mill stays in your graveyard', () => {
    const g = game((b) =>
      b.hand(RITE).battlefield('Swamp').battlefield(ALCHEMIST).library(BEARS, 'Island', 'Island'),
    );
    cast(g, RITE);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    expect(zombies(g, 0)).toHaveLength(0);
  });

  test('a card that reaches the graveyard another way does not trigger it: discarded from the hand', () => {
    const g = game(
      (b) => b.hand(DISCARD_RITE).battlefield('Swamp').battlefield(ALCHEMIST),
      [(b) => b.hand(BEARS)],
    );
    cast(g, DISCARD_RITE);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    expect(zombies(g, 0)).toHaveLength(0);
  });

  test('with three seats, the cards milled from each opponent’s library trigger it for the controller of the Alchemist', () => {
    const g = game(
      (b) =>
        b.hand(RITE).battlefield('Swamp').battlefield(ALCHEMIST).library(BEARS, 'Island', 'Island'),
      [(b) => b.library(BEARS, 'Island', 'Island'), (b) => b.library(SERRA, BOLT, 'Island')],
    );
    cast(g, RITE);
    // Seat 0's own Bears stays; the Bears of seat 1 and the Serra Angel of seat 2 are exiled.
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    expect(zombies(g, 0)).toHaveLength(2);
    expect(zombies(g, 1)).toHaveLength(0);
    expect(zombies(g, 2)).toHaveLength(0);
    g.expect.invariants();
  });

  test('a library milled by its own owner does not trigger that player’s Alchemist, and does trigger another seat’s', () => {
    const g = game(
      (b) => b.hand(OPP_RITE).battlefield('Swamp').battlefield(ALCHEMIST),
      [(b) => b.battlefield(ALCHEMIST).library(BEARS, 'Island', 'Island'), (b) => b],
    );
    // Seat 1 has an Alchemist and its own library is milled: that is its own graveyard, so it does not trigger it, and seat 0's one does.
    cast(g, OPP_RITE);
    expect(zombies(g, 1)).toHaveLength(0);
    expect(zombies(g, 0)).toHaveLength(1);
  });

  test('two Alchemists (rulings 2011-09-22): each makes a Zombie, the card is exiled once', () => {
    const g = game(
      (b) => b.hand(OPP_RITE).battlefield('Swamp').battlefield(ALCHEMIST, { count: 2 }),
      [(b) => b.library(BEARS, 'Island', 'Island')],
    );
    cast(g, OPP_RITE);
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    expect(zombies(g, 0)).toHaveLength(2);
  });
});
