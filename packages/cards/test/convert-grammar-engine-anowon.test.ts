// Anowon, the Ruin Thief, read from its real Oracle text and run by the engine (Sneak Attack deck):
// "Other Rogues you control get +1/+1." and "Whenever one or more Rogues you control deal combat damage to a player, that player mills a card for each 1 damage dealt to them. If the player
// mills at least one creature card this way, you draw a card."
// Rulings (Wizards, 2020-09-25; the card page was not fetched here): the player mills only for the damage your Rogues dealt, not other combat damage dealt at the same time; you draw one
// card however many creature cards are milled; Rogues that damage two players at once trigger twice.
// Pins (the CR text was not available here: the numbers are those the repository's own comments cite): CR 603.2c (one trigger for a group of sources and each player damaged), CR 510.2
// (combat damage is dealt at once), CR 701.17a (mill), CR 608.2c (what "this way" reads), CR 101.4 (more than two players).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const ANOWON = real('Anowon, the Ruin Thief');
const ROGUE = parsed('SYNTHETIC Test Rogue', 'Creature — Human Rogue', '', {
  manaCost: '{1}{B}',
  power: '2',
  toughness: '2',
  colors: ['B'],
});
const KNIGHT = parsed('SYNTHETIC Test Knight', 'Creature — Human Knight', '', {
  manaCost: '{1}{W}',
  power: '2',
  toughness: '2',
  colors: ['W'],
});
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 10 }, () => 'Plains');

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(ANOWON as CardDefinition)).toEqual([]);
  });
});

describe('the parsed abilities', () => {
  test('a combat damage batch trigger of Rogues: that player mills for each damage, then the draw if a creature was milled', () => {
    expect(ANOWON.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'combatDamageBatch', what: { subtypes: ['Rogue'] }, to: 'player' },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'mill', player: { kind: 'triggerPlayer' }, count: { kind: 'triggerDamage' } },
          {
            kind: 'conditional',
            condition: { kind: 'objectMatches', of: { kind: 'moved' }, any: true },
            effect: { kind: 'draw' },
          },
        ],
      },
    });
  });
});

describe('Anowon, the Ruin Thief', () => {
  /** Seat 0 has Anowon, a Rogue (3/3 with Anowon) and a Knight; both attack seat 1 (and the third player when `split`). Up to the trigger resolved. */
  const hit = (top: readonly string[], options: { split?: boolean } = {}) => {
    const split = options.split === true;
    const g = scenario({ seats: 3 })
      .define(ANOWON)
      .define(ROGUE)
      .define(KNIGHT)
      .seat(0)
      .library(...FILLER)
      .battlefield(ROGUE.name)
      .battlefield(KNIGHT.name)
      .battlefield(ANOWON.name)
      .seat(1)
      .library(...top, ...FILLER)
      .seat(2)
      .library(BEARS, BEARS, BEARS, ...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.playCombat({
      attack: [
        { attacker: ROGUE.name, target: { player: 1 } },
        { attacker: KNIGHT.name, target: { player: 1 } },
        ...(split ? [{ attacker: ANOWON.name, target: { player: 2 } } as const] : []),
      ],
      until: split ? 'declareBlockers' : 'combatDamage',
    });
    if (split) {
      // Two players are damaged at once: the controller orders the two triggers (CR 603.3b).
      for (let i = 0; i < 8 && g.state.pending?.kind === 'priority'; i += 1) {
        g.act(g.state.pending.seat).pass();
      }
      g.act(0).orderTriggers(0, 1);
    }
    return g;
  };

  test('Anowon gives other Rogues +1/+1, not itself (CR 613.4c)', () => {
    const g = hit([BEARS]);
    g.expect.pt(ROGUE.name, 3, 3);
    g.expect.pt(ANOWON.name, Number(ANOWON.faces[0]?.power), Number(ANOWON.faces[0]?.toughness));
  });

  test('mills one card for each damage the Rogues dealt, not the other combat damage of the same step (ruling 2020-09-25)', () => {
    const g = hit([BEARS, BEARS, BEARS, BEARS, BEARS]);
    const before = g.state.seats[1]?.library.length ?? 0;
    g.passAll();
    // 3 from the Rogue (2 + 1); the Knight's 2 is not counted. Seat 1 took 5 in all (from 40).
    expect(g.state.seats[1]?.life).toBe(35);
    expect(g.state.seats[1]?.library.length).toBe(before - 3);
    g.expect.invariants();
  });

  test('a creature card milled draws one card, however many are milled (ruling 2020-09-25)', () => {
    const g = hit([BEARS, BEARS, BEARS, 'Plains']);
    const handBefore = g.state.seats[0]?.hand.length ?? 0;
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(handBefore + 1);
    g.expect.invariants();
  });

  test('no creature card milled: no draw (CR 608.2c)', () => {
    const g = hit(['Plains', 'Plains', 'Plains', BEARS]);
    const handBefore = g.state.seats[0]?.hand.length ?? 0;
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(handBefore);
    expect(g.state.seats[1]?.library.length).toBe(FILLER.length + 1);
  });

  test('Rogues that damage two players at once trigger twice, once for each (CR 603.2c)', () => {
    const g = hit([BEARS, 'Plains', 'Plains', 'Plains'], { split: true });
    g.expect.stack([`${ANOWON.name} (ability)`, `${ANOWON.name} (ability)`]);
    g.passAll();
    // Seat 2 was dealt Anowon's own damage and milled that many creature cards; seat 1 milled three.
    const power = Number(ANOWON.faces[0]?.power);
    expect(g.state.seats[2]?.library.length).toBe(13 - power);
    expect(g.state.seats[1]?.library.length).toBe(FILLER.length + 4 - 3);
    g.expect.invariants();
  });
});
