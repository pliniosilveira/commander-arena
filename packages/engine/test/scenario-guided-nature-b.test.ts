// Guided by Nature deck (issue 219): "each player chooses a creature type and returns ... of that type" (`eachPlayerReturnsFromGraveyard`, CR 101.4, 205.3m, 608.2d), "for each land
// sacrificed this way, its controller may search" (`search.perSacrificedLand`, CR 701.21a, 701.23, 701.24) and Reinforce (CR 702.77a). All cards are SYNTHETIC; defined here.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SIFT = 'SYNTHETIC Sift';
const WAVE = 'SYNTHETIC Wave';
const TRIAD = 'SYNTHETIC Reinforcer';
const ELF = 'SYNTHETIC Elf';
const GOBLIN = 'SYNTHETIC Goblin';
const RELIC = 'SYNTHETIC Relic';
const SHRINE = 'SYNTHETIC Shrine';
const KARST = 'SYNTHETIC Karst';
const BEARS = 'Grizzly Bears';

const creature = (name: string, subtype: 'Elf' | 'Goblin') =>
  singleFaceCard({
    name,
    manaCost: ['G'],
    types: ['creature'],
    subtypes: [subtype],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: '',
  });
const permanent = (name: string, types: readonly ('artifact' | 'enchantment' | 'land')[]) =>
  singleFaceCard({
    name,
    manaCost: types.includes('land') ? null : ['1'],
    types,
    colors: [],
    colorIdentity: [],
    oracleText: '',
  });

const SIFT_CARD = singleFaceCard({
  name: SIFT,
  manaCost: ['G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText:
    'Each player chooses a creature type and returns any number of cards of that type from their graveyard to their hand.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'chooseCreatureType', players: { kind: 'eachPlayer' } },
        {
          kind: 'eachPlayerReturnsFromGraveyard',
          players: { kind: 'eachPlayer' },
          filter: { zone: 'graveyard', chosenType: true },
        },
      ],
    },
  },
});

const WAVE_CARD = singleFaceCard({
  name: WAVE,
  manaCost: ['G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: 'SYNTHETIC: the shape of a wave of sacrifices with a search for each land.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'sacrifice',
          objects: {
            kind: 'each',
            filter: {
              anyOf: [
                { types: ['artifact'] },
                { types: ['enchantment'] },
                { types: ['land'], notSupertypes: ['basic'] },
              ],
            },
          },
        },
        {
          kind: 'search',
          player: { kind: 'eachPlayer' },
          optional: true,
          filter: { types: ['land'], supertypes: ['basic'] },
          max: 1,
          perSacrificedLand: true,
          destinations: [{ zone: 'battlefield', tapped: true, count: 'rest' }],
          reveal: false,
          shuffle: true,
        },
      ],
    },
  },
});

const TRIAD_CARD = singleFaceCard({
  name: TRIAD,
  manaCost: ['3', 'G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: 'Draw a card.\nReinforce 3—{3}{G}',
  spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
  abilities: [
    {
      kind: 'keyword',
      keyword: { kind: 'reinforce', count: 3, cost: [{ kind: 'mana', symbols: ['3', 'G'] }] },
    },
  ],
});

const DEFS = [
  SIFT_CARD,
  WAVE_CARD,
  TRIAD_CARD,
  creature(ELF, 'Elf'),
  creature(GOBLIN, 'Goblin'),
  permanent(RELIC, ['artifact']),
  permanent(SHRINE, ['enchantment']),
  permanent(KARST, ['land']),
];
const base = () => DEFS.reduce((b, d) => b.define(d), scenario({ seats: 3 }));

describe('the cards used here validate', () => {
  test('each definition is valid', () => {
    for (const d of DEFS) expect(validateCard(d)).toEqual([]);
  });
});

describe('each player chooses a creature type and returns cards of it (CR 101.4, 205.3m, 608.2d)', () => {
  const board = () => {
    const b = base();
    b.seat(0).hand(SIFT).graveyard(ELF, ELF, GOBLIN).pool('G');
    b.seat(1).graveyard(ELF, GOBLIN, GOBLIN);
    b.seat(2).graveyard(GOBLIN, ELF);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('each player returns only the cards of the type they chose, all at once', () => {
    const g = board();
    g.act(0).cast(SIFT, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('Elf');
    g.act(1).chooseOption('Goblin');
    g.act(2).chooseOption('Elf');
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards({ name: ELF, seat: 0, nth: 0 }, { name: ELF, seat: 0, nth: 1 });
    // The cards move together once the last player has chosen (CR 101.4).
    g.expect.zone(ELF, 'graveyard', { seat: 0, count: 2 });
    g.act(1).chooseCards({ name: GOBLIN, seat: 1, nth: 0 });
    g.act(2).chooseCards();
    g.expect.zone(ELF, 'hand', { seat: 0, count: 2 });
    g.expect.zone(GOBLIN, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone(GOBLIN, 'hand', { seat: 1, count: 1 });
    g.expect.zone(GOBLIN, 'graveyard', { seat: 1, count: 1 });
    g.expect.zone(ELF, 'graveyard', { seat: 1, count: 1 });
    g.expect.zone(ELF, 'graveyard', { seat: 2, count: 1 });
    g.expect.invariants();
  });

  test('a player with no card of the chosen type is asked nothing', () => {
    const b = base();
    b.seat(0).hand(SIFT).graveyard(ELF).pool('G');
    b.seat(1).graveyard(ELF);
    b.seat(2).graveyard(GOBLIN);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(SIFT, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Elf');
    g.act(1).chooseOption('Goblin');
    g.act(2).chooseOption('Goblin');
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards({ name: ELF, seat: 0 });
    g.expect.pending('chooseCards', 2);
    g.act(2).chooseCards({ name: GOBLIN, seat: 2 });
    g.expect.zone(ELF, 'graveyard', { seat: 1, count: 1 });
    g.expect.zone(GOBLIN, 'hand', { seat: 2, count: 1 });
    g.expect.invariants();
  });
});

describe('for each land sacrificed this way, its controller may search (CR 701.21a, 701.23, 701.24)', () => {
  test('each player sacrifices everything named and searches once for their own lands', () => {
    const b = base();
    b.seat(0)
      .hand(WAVE)
      .battlefield(RELIC, KARST, KARST, 'Forest')
      .library('Forest', 'Forest', 'Forest')
      .pool('G');
    b.seat(1).battlefield(SHRINE, BEARS).library('Island');
    b.seat(2).battlefield(KARST).library('Swamp');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(WAVE, { pay: true });
    g.passAll();
    g.expect.zone(RELIC, 'graveyard', { seat: 0 });
    g.expect.zone(KARST, 'graveyard', { seat: 0, count: 2 });
    g.expect.zone(SHRINE, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone('Forest', 'battlefield', { seat: 0, count: 1 });
    // Seat 1 sacrificed no land and is not asked; seat 0 may find two, seat 2 one.
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.act(0).chooseCards(
      { name: 'Forest', seat: 0, zone: 'library', nth: 0 },
      { name: 'Forest', seat: 0, zone: 'library', nth: 1 },
    );
    g.expect.pending('confirmOptional', 2);
    g.act(2).accept();
    g.act(2).chooseCards({ name: 'Swamp', seat: 2 });
    g.expect.zone('Forest', 'battlefield', { seat: 0, count: 3 });
    g.expect.zone('Swamp', 'battlefield', { seat: 2 });
    const tapped = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.tapped,
    );
    expect(tapped).toHaveLength(3);
    g.expect.invariants();
  });

  test('a player who declines neither finds nor shuffles', () => {
    const b = base();
    b.seat(0).hand(WAVE).pool('G');
    b.seat(1).battlefield(KARST).library('Island');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(WAVE, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 1);
    g.act(1).decline();
    g.expect.zone('Island', 'library', { seat: 1 });
    g.expect.invariants();
  });
});

describe('Reinforce N (CR 702.77a)', () => {
  test('from the hand: pay, discard this card, put N +1/+1 counters on target creature', () => {
    const b = base();
    b.seat(0).hand(TRIAD).pool('GGGG');
    b.seat(1).battlefield(BEARS);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).activate(TRIAD, { targets: [{ name: BEARS }], pay: true });
    g.expect.zone(TRIAD, 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 3 });
    g.expect.invariants();
  });

  test('it is not an ability of the permanent or of a card outside the hand', () => {
    const b = base();
    b.seat(0).graveyard(TRIAD).pool('GGGG');
    b.seat(1).battlefield(BEARS);
    const g = b.at('precombatMain', { active: 0 }).build();
    expect(() => g.act(0).activate(TRIAD, { targets: [{ name: BEARS }], pay: true })).toThrow();
  });
});
