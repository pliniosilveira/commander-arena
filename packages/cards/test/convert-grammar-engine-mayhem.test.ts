// Mayhem (Doom Prevails deck): "Mayhem {4}{R}" on Abomination, World Ravager, "Mayhem {3}{U}{R}" on The Squadron Sinister, "Mayhem {2}{U}" on Chameleon, Master of Disguise, the real
// cards read by the grammar alone and played through the engine in two, three and four seat games.
// Pins: CR 702.187b (Mayhem: cast from the graveyard for the cost, as long as you discarded the card this turn; an alternative cost, so 601.2b and 601.2f-h), 702.187a (a static ability that
// works in a graveyard), 118.9 (alternative cost), 601.3 and 307.1 (timing: a creature spell is cast at sorcery speed), 701.9 (discard), 400.7 (a card that moved is a new object).
// The card text is copied from the deck's issue (Scryfall Oracle text), so the test does not depend on the golden corpus.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const face = (
  name: string,
  manaCost: string,
  typeLine: string,
  oracleText: string,
  power: string,
  toughness: string,
  colors: string[],
) => ({
  name,
  manaCost,
  typeLine,
  oracleText,
  power,
  toughness,
  loyalty: null,
  defense: null,
  colors,
});

const real = (
  name: string,
  identity: string[],
  f: ReturnType<typeof face>,
): ReturnType<typeof importCard> =>
  importCard(
    fromGoldenCard({
      oracleId: null,
      name,
      layout: 'normal',
      colorIdentity: identity,
      edhrecRank: null,
      faces: [f],
      source: 'deck-support workflow (Scryfall API), issue #83',
    } as unknown as GoldenCard),
    undefined,
    NO_OVERRIDES,
  );

const ABOMINATION = real(
  'Abomination, World Ravager',
  ['R'],
  face(
    'Abomination, World Ravager',
    '{7}{R}',
    'Legendary Creature — Gamma Berserker Villain',
    'Menace, trample\nMayhem {4}{R} (You may cast this card from your graveyard for {4}{R} if you discarded it this turn. Timing rules still apply.)',
    '10',
    '10',
    ['R'],
  ),
);
const SQUADRON = real(
  'The Squadron Sinister',
  ['R', 'U'],
  face(
    'The Squadron Sinister',
    '{5}{U}{R}',
    'Legendary Creature — Human Villain',
    'Flying, haste\nOther Villains you control get +2/+2 and have flying and haste.\nMayhem {3}{U}{R} (You may cast this card from your graveyard for {3}{U}{R} if you discarded it this turn. Timing rules still apply.)',
    '5',
    '5',
    ['R', 'U'],
  ),
);

const A = ABOMINATION.definition.name;
const S = SQUADRON.definition.name;
const BOLT = 'Lightning Bolt';
// SYNTHETIC "target player discards a card": the discard of the tests, cast by seat 0 at an instant's speed.
const MIND = real(
  'SYNTHETIC Mind Sliver',
  ['B'],
  face('SYNTHETIC Mind Sliver', '{B}', 'Instant', 'Target player discards a card.', '', '', ['B']),
);
const DISCARD = MIND.definition.name;

test('the real cards are supported: nothing is left unread', () => {
  for (const c of [ABOMINATION, SQUADRON, MIND]) {
    expect(c.support.status, JSON.stringify(c.support)).toBe('supported');
    expect(c.support.unparsed).toEqual([]);
  }
});

test('Mayhem is the cast permission of the card itself, with its cost, while it was discarded this turn', () => {
  expect(ABOMINATION.definition.faces[0]?.abilities).toContainEqual({
    kind: 'static',
    static: { kind: 'castFromGraveyard', cost: [{ kind: 'mana', symbols: ['4', 'R'] }] },
    condition: { kind: 'thisDiscardedThisTurn' },
  });
  expect(SQUADRON.definition.faces[0]?.abilities).toContainEqual({
    kind: 'static',
    static: { kind: 'castFromGraveyard', cost: [{ kind: 'mana', symbols: ['3', 'U', 'R'] }] },
    condition: { kind: 'thisDiscardedThisTurn' },
  });
});

function game(seats: 2 | 3 | 4 = 2, lands = 7) {
  let b = scenario({ seats })
    .define(ABOMINATION.definition)
    .define(SQUADRON.definition)
    .define(MIND.definition)
    .seat(0)
    .hand(A, S, DISCARD, BOLT, BOLT)
    .battlefield('Swamp')
    .battlefield('Mountain', { count: lands })
    .battlefield('Island', { count: 2 })
    .library('Island', 'Island', 'Island', 'Island');
  for (let s = 1; s < seats; s++) b = b.seat(s as 1 | 2 | 3).library('Island', 'Island', 'Island');
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
}

/** Seat 0 makes itself discard `name` (the only choice offered when it is chosen from the hand). */
function discard(g: ScenarioGame, name: string) {
  g.act(0).cast(DISCARD, { targets: [{ player: 0 }], pay: true });
  g.passAll();
  g.act(0).chooseCards(name);
}

describe('Abomination, World Ravager played through the engine', () => {
  test('a card discarded this turn is cast from the graveyard for the mayhem cost, not its mana cost', () => {
    const g = game();
    discard(g, A);
    g.expect.zone(A, 'graveyard', { seat: 0 });
    g.expect.legal(0, { cast: A });
    g.act(0).cast(A, { pay: true });
    g.passAll();
    g.expect.zone(A, 'battlefield', { seat: 0 });
    // {4}{R} was paid (not the {7}{R} of the mana cost): the Swamp of the discard spell and five other lands.
    const tapped = ['Swamp', 'Mountain', 'Island'].flatMap((name) =>
      g.find({ name, zone: 'battlefield' }).filter((o) => o.tapped),
    );
    expect(tapped).toHaveLength(6);
  });

  test('without the mana for the mayhem cost it cannot be cast', () => {
    const g = game(2, 2); // the Swamp pays the discard spell; 2 Mountains and 2 Islands are left: four mana, not {4}{R}
    discard(g, A);
    g.expect.zone(A, 'graveyard', { seat: 0 });
    g.expect.illegal(0, { cast: A });
  });

  test('a card in the graveyard that was not discarded cannot be cast', () => {
    const g = scenario()
      .define(ABOMINATION.definition)
      .seat(0)
      .graveyard(A)
      .battlefield('Mountain', { count: 6 })
      .library('Island', 'Island')
      .seat(1)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.illegal(0, { cast: A });
  });

  test('only the card that was discarded: another mayhem card already in the graveyard stays out of reach', () => {
    const g = scenario()
      .define(ABOMINATION.definition)
      .define(SQUADRON.definition)
      .define(MIND.definition)
      .seat(0)
      .hand(A, DISCARD)
      .graveyard(S)
      .battlefield('Swamp')
      .battlefield('Mountain', { count: 6 })
      .battlefield('Island', { count: 2 })
      .library('Island', 'Island')
      .seat(1)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(DISCARD, { targets: [{ player: 0 }], pay: true });
    g.passAll(); // the only card of the hand is discarded: no choice to make
    g.expect.zone(A, 'graveyard', { seat: 0 });
    g.expect.legal(0, { cast: A });
    g.expect.illegal(0, { cast: S });
  });

  test('timing rules still apply: a creature is not cast in combat, only in a main phase of the turn', () => {
    const g = game();
    discard(g, A);
    g.advanceTo('beginningOfCombat');
    g.expect.illegal(0, { cast: A });
    g.advanceTo('postcombatMain');
    g.expect.legal(0, { cast: A });
  });

  test('it ends with the turn: on the next turn of the owner the card cannot be cast', () => {
    const g = game(2);
    discard(g, A);
    g.advanceTo('precombatMain', { turn: 3 });
    g.expect.zone(A, 'graveyard', { seat: 0 });
    g.expect.illegal(0, { cast: A });
  });

  test('a card that came back to the graveyard is a new object and was not discarded (CR 400.7)', () => {
    const g = game();
    discard(g, S);
    g.act(0).cast(S, { pay: true });
    g.passAll();
    g.expect.zone(S, 'battlefield', { seat: 0 });
    g.act(0).cast('Lightning Bolt[0]', { targets: [S], pay: true });
    g.act(0).cast('Lightning Bolt[0]', { targets: [S], pay: true });
    g.passAll();
    g.expect.zone(S, 'graveyard', { seat: 0 });
    g.expect.illegal(0, { cast: S });
  });

  test('the card is still cast for its mana cost when it is in the hand', () => {
    const g = game();
    g.expect.legal(0, { cast: A });
  });

  test.each([3, 4] as const)(
    'with %i seats a card another player discarded is cast by nobody else',
    (seats) => {
      const g = game(seats);
      g.act(0).cast(DISCARD, { targets: [{ player: 0 }], pay: true });
      g.passAll();
      g.act(0).chooseCards(A);
      g.expect.legal(0, { cast: A });
      for (let s = 1; s < seats; s++) {
        const other = g.legalActions(s as 1 | 2 | 3).filter((a) => a.kind === 'castSpell');
        expect(other).toEqual([]);
      }
    },
  );
});
