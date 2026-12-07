// "Search your library for a legendary permanent card with mana value less than ~'s power, put that card onto the battlefield, then shuffle." (the From Cute to Brute deck, group C: the
// `search` effect with a filter `manaValueBelow` of the power of `this`, put onto the battlefield; a search of any filter that could find an Aura enters it through `withAuraEntries`).
// Pins: CR 701.23a and 701.23b (a search for a stated quality may find nothing), CR 202.3 (mana value), CR 208.1 (power), CR 205.4 (legendary), CR 303.4f and 303.4g (an Aura put onto the
// battlefield by an effect chooses what it enchants, and stays in the library with nothing to enchant), CR 701.24 (shuffle).
// Cards: the SYNTHETIC cards of this file, the real Grizzly Bears, Plains and Forest.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { chooseCardsDecision } from './pending-helpers';

const HOST = 'SYNTHETIC Weather Captain';
const CHEAP = 'SYNTHETIC Legendary One-Drop';
const EQUAL = 'SYNTHETIC Legendary Two-Drop';
const COMMON = 'SYNTHETIC Common One-Drop';
const LEGEND_AURA = 'SYNTHETIC Legendary Aura';
const BEARS = 'Grizzly Bears';

const legend = (name: string, cost: string[], legendary = true) =>
  singleFaceCard({
    name,
    manaCost: cost,
    supertypes: legendary ? ['legendary'] : [],
    types: ['creature'],
    subtypes: ['Elf'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: '',
    abilities: [],
  });

const legendAura = singleFaceCard({
  name: LEGEND_AURA,
  manaCost: ['W'],
  supertypes: ['legendary'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Enchant creature',
  abilities: [{ kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } }],
});

const host = singleFaceCard({
  name: HOST,
  manaCost: ['2', 'W'],
  supertypes: ['legendary'],
  types: ['creature'],
  subtypes: ['Human'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 2,
  oracleText: 'Whenever ~ attacks, ...',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: {
        kind: 'search',
        player: { kind: 'you' },
        filter: {
          supertypes: ['legendary'],
          manaValueBelow: { kind: 'powerOf', of: { kind: 'this' } },
        },
        max: 1,
        destinations: [{ zone: 'battlefield', count: 'rest' }],
        reveal: false,
        shuffle: true,
      },
    },
  ],
});

const attack = (library: readonly string[], extra: readonly string[] = []) => {
  const g = scenario()
    .seat(0)
    .define(host)
    .define(legend(CHEAP, ['G']))
    .define(legend(EQUAL, ['1', 'G']))
    .define(legend(COMMON, ['G'], false))
    .define(legendAura)
    .library(...library)
    .battlefield(HOST, ...extra)
    .seat(1)
    .library('Plains', 'Plains')
    .at('precombatMain')
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: HOST, target: { player: 1 } }]);
  g.passAll();
  return g;
};

describe('search for a legendary permanent card with mana value less than the source power', () => {
  test('only a legendary card of a lesser mana value is offered: not an equal one, not a card that is not legendary', () => {
    const g = attack([EQUAL, COMMON, CHEAP, 'Plains']);
    const d = chooseCardsDecision(g);
    expect(d.legal).toEqual([g.id(CHEAP)]);
    // CR 701.23b: a stated quality, so the player need not find a card.
    expect(d.min).toBe(0);
    g.act(0).chooseCards(g.id(CHEAP));
    g.expect.zone(CHEAP, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('with no card that fits nothing is offered', () => {
    const g = attack([EQUAL, COMMON, 'Plains']);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(EQUAL, 'library', { seat: 0 });
  });

  test('a legendary Aura found enters attached to a creature it may enchant (CR 303.4f)', () => {
    const g = attack([LEGEND_AURA, 'Plains'], [BEARS]);
    g.act(0).chooseCards(g.id(LEGEND_AURA));
    g.act(0).choosePermanents(BEARS);
    g.expect.attached(LEGEND_AURA, BEARS);
    g.expect.invariants();
  });
});
