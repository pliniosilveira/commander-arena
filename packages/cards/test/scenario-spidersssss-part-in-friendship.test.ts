// Spidersssss deck (issue 1201): Part in Friendship, "Whenever a nontoken creature you control dies, reveal cards from the top of your library until you reveal a creature card. If its
// mana value is less than or equal to the number of lands you control, put it onto the battlefield. Otherwise, put it into your hand. Put the rest on the bottom of your library in a
// random order. This ability triggers only once each turn." The real card of the golden corpus, played through applyAction at a table of three. CR 700.4 (dies), CR 701.20 (Reveal),
// CR 202.3 and 202.3e (Mana Value: {X} is 0 outside the stack), CR 608.2c (the test is read as the ability resolves), CR 401.4 (the rest on the bottom), CR 603.2 (a trigger limited to
// once each turn). The X card is SYNTHETIC (named so).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const PART = real('Part in Friendship');
const OOZE = parsed('SYNTHETIC Friendship Ooze', 'Creature — Ooze', '', {
  manaCost: '{X}{G}{G}',
  colors: ['G'],
  power: '3',
  toughness: '3',
});
const FILLER = ['Island', 'Island', 'Island'] as const;

/** Seat 0 controls Part in Friendship, Grizzly Bears, Llanowar Elves and `swamps` Swamps, with two Murders; `library` is its top first. Seat 1 controls a Giant Spider. */
function game(swamps: number, library: readonly string[]) {
  const b = scenario({ seats: 3 })
    .define(PART)
    .define(OOZE)
    .seat(0)
    .hand('Murder', 'Murder')
    .battlefield(PART.name, 'Grizzly Bears', 'Llanowar Elves')
    .battlefield('Swamp', { count: swamps });
  for (const [i, name] of library.entries()) b.library(name, { label: `top${i}` });
  b.library(...FILLER);
  return b
    .seat(1)
    .battlefield('Giant Spider')
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
}

function murder(g: ReturnType<typeof game>, name: string, seat: 0 | 1) {
  g.act(0).cast(
    { name: 'Murder', seat: 0, zone: 'hand', nth: 0 },
    { targets: [{ name, seat, zone: 'battlefield' }], pay: true },
  );
  g.passAll();
}

describe('the lowering of Part in Friendship', () => {
  test('is a once-each-turn dies trigger of your nontoken creatures: a reveal until a creature card, then a test of its mana value against your lands', () => {
    const trigger = PART.faces[0]?.abilities?.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'dies', what: { types: ['creature'], token: false, controller: 'you' } },
      oncePerTurn: true,
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'revealUntil', filter: { types: ['creature'] }, put: 'none' },
          {
            kind: 'conditional',
            condition: {
              kind: 'manaValueAtMostAmount',
              of: { kind: 'moved' },
              amount: { kind: 'countOf', filter: { types: ['land'], controller: 'you' } },
            },
            effect: { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'battlefield' },
            else: { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'hand' },
          },
        ],
      },
    });
  });
});

describe('Part in Friendship in play', () => {
  test('a creature card with mana value at most your lands enters; the rest go to the bottom; it triggers only once each turn', () => {
    // Six Swamps: Giant Spider (mana value 4) enters.
    const g = game(6, ['Island', 'Giant Spider', 'Grizzly Bears']);
    murder(g, 'Grizzly Bears', 0);
    g.expect.zone('Giant Spider', 'battlefield', { seat: 0, count: 1 });
    const library = g.state.seats[0]?.library ?? [];
    expect(library[0]).toBe(g.id('top2'));
    expect(library.at(-1)).toBe(g.id('top0'));
    // A second creature of seat 0 dies the same turn: no trigger, the Grizzly Bears card stays on top.
    murder(g, 'Llanowar Elves', 0);
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.library[0]).toBe(g.id('top2'));
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0, count: 0 });
    g.expect.invariants();
  });

  test('a creature card with greater mana value goes into the hand', () => {
    // Three Swamps: Giant Spider (mana value 4) goes to the hand.
    const g = game(3, ['Island', 'Giant Spider']);
    murder(g, 'Grizzly Bears', 0);
    g.expect.zone('Giant Spider', 'hand', { seat: 0, count: 1 });
    g.expect.zone('Giant Spider', 'battlefield', { seat: 0, count: 0 });
    expect(g.state.seats[0]?.library.at(-1)).toBe(g.id('top0'));
  });

  test('{X} in the cost of the card revealed is 0: an {X}{G}{G} creature card has mana value 2', () => {
    const g = game(3, [OOZE.name]);
    murder(g, 'Grizzly Bears', 0);
    g.expect.zone(OOZE.name, 'battlefield', { seat: 0, count: 1 });
  });

  test("an opponent's creature dying does not trigger it, and a library with no creature card is revealed to its end and stays", () => {
    const g = game(6, ['Island']);
    murder(g, 'Giant Spider', 1);
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
    expect(g.state.seats[0]?.library[0]).toBe(g.id('top0'));
    murder(g, 'Grizzly Bears', 0);
    g.expect.librarySize(0, 4);
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });
});
