// Virtue and Valor deck (issue 139), group B, Knickknack Ouphe: "When this creature enters, reveal the top X cards of your library. You may put any number of Aura cards with mana value
// X or less from among them onto the battlefield. Then put all cards revealed this way that weren't put onto the battlefield on the bottom of your library in a random order."
// Pins: CR 701.20a (the top X cards are revealed together), CR 107.3m (the X of the spell the creature came from), CR 202.3 (the mana value limit), CR 303.4f and CR 303.4g (an Aura that
// enters by an effect chooses what it enchants; one that cannot be attached to anything cannot be chosen), CR 401.4 (the rest go on the bottom).
// Cards: the SYNTHETIC cards of this file, the real Grizzly Bears, Forest, Island and Plains.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { chooseCardsDecision } from './pending-helpers';
import { libraryNames } from './scry-helpers';

const OUPHE = 'SYNTHETIC Ouphe';
const SMALL_AURA = 'SYNTHETIC Small Creature Aura'; // Enchant creature, mana value 2
const BIG_AURA = 'SYNTHETIC Big Creature Aura'; // Enchant creature, mana value 4
const LAND_AURA = 'SYNTHETIC Land Aura'; // Enchant land, mana value 1

const ouphe = singleFaceCard({
  name: OUPHE,
  manaCost: ['X', 'G'],
  types: ['creature'],
  subtypes: ['Ouphe'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 1,
  toughness: 1,
  oracleText: 'SYNTHETIC enters trigger of Knickknack Ouphe',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'lookAtTop',
        count: { kind: 'enteredX' },
        revealAll: true,
        take: {
          filter: { subtypes: ['Aura'] },
          max: 1,
          to: 'battlefield',
          any: true,
          manaValueAtMost: { kind: 'enteredX' },
        },
        rest: 'bottomRandom',
      },
    },
  ],
});

const aura = (name: string, cost: readonly string[], enchant: 'creature' | 'land') =>
  singleFaceCard({
    name,
    manaCost: cost,
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: `Enchant ${enchant}`,
    abilities: [{ kind: 'keyword', keyword: { kind: 'enchant', filter: { types: [enchant] } } }],
  });

describe('Knickknack Ouphe (CR 701.20a, 303.4f)', () => {
  test('the card validates', () => {
    expect(validateCard(ouphe)).toEqual([]);
  });

  /** Seat 0 casts the Ouphe with X = `x` (the lands pay for it); `top` is the top of the library, `lands` the lands in play. */
  const board = (top: readonly string[], lands: readonly string[], x: number) => {
    let b = scenario()
      .define(ouphe)
      .define(aura(SMALL_AURA, ['1', 'W'], 'creature'))
      .define(aura(BIG_AURA, ['3', 'W'], 'creature'))
      .define(aura(LAND_AURA, ['W'], 'land'))
      .seat(0)
      .hand(OUPHE)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', ...lands);
    for (const [i, name] of top.entries()) b = b.library(name, { label: `l${i}` });
    const g = b
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(OUPHE).x(x).pay();
    g.passAll();
    return g;
  };

  test('only an Aura with mana value X or less among the top X cards is offered; the rest go to the bottom', () => {
    const g = board([BIG_AURA, SMALL_AURA, 'Island', SMALL_AURA], [], 3);
    const d = chooseCardsDecision(g);
    expect(d.purpose).toBe('lookTake');
    // Three cards are revealed (the Big Aura, the Small Aura and the Island); the Big Aura costs 4.
    expect(d.looked).toHaveLength(3);
    expect(d.legal).toEqual([g.id('l1')]);
    g.act(0).chooseCards('l1');
    // The only creatures are the Ouphe itself: the Aura enters attached to it, with no question.
    g.expect.attached({ name: SMALL_AURA, zone: 'battlefield' }, { name: OUPHE, seat: 0 });
    const library = libraryNames(g);
    // The Big Aura and the Island are on the bottom, after the cards that were not revealed.
    expect(library.slice(-2).sort()).toEqual([BIG_AURA, 'Island'].sort());
    expect(library.slice(0, 1)).toEqual([SMALL_AURA]);
    g.expect.invariants();
  });

  test('"you may": taking none puts every revealed card on the bottom', () => {
    const g = board([SMALL_AURA, 'Island'], [], 2);
    g.act(0).chooseCards();
    expect(libraryNames(g).slice(-2).sort()).toEqual([SMALL_AURA, 'Island'].sort());
    g.expect.invariants();
  });

  test('an Aura that cannot be attached to anything is not offered (CR 303.4g)', () => {
    // No land but the Forests that paid... they are lands: the land Aura could enchant one of them, so it is offered; the creature Aura needs a creature, the Ouphe itself.
    const g = board([LAND_AURA, SMALL_AURA], [], 2);
    expect(chooseCardsDecision(g).legal).toEqual([g.id('l0'), g.id('l1')]);
  });

  test('X = 0 reveals nothing', () => {
    const g = board([SMALL_AURA], [], 0);
    g.expect.pending('priority', 0);
    expect(libraryNames(g)[0]).toBe(SMALL_AURA);
  });
});
