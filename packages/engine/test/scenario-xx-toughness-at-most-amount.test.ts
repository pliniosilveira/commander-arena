// "Return each creature your opponents control with toughness X or less to its owner's hand, where X is the number of Islands you control." (Spectral Deluge; `ObjectFilter.toughnessAtMost`).
// Pins: CR 208.1 (toughness), CR 608.2h (the amount is worked out as the effect resolves), CR 400.7 (a creature returned to hand is a new object), and that a creature of an
// opponent only is returned, not your own. Cards: a SYNTHETIC sorcery defined here, the real Island and Grizzly Bears (2/2).
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const DELUGE = 'SYNTHETIC Islands Flood';

const deluge = singleFaceCard({
  name: DELUGE,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Return each creature your opponents control with toughness X or less ...',
  abilities: [],
  spell: {
    effect: {
      kind: 'moveToZone',
      objects: {
        kind: 'each',
        filter: {
          zone: 'battlefield',
          types: ['creature'],
          controller: 'opponent',
          toughnessAtMost: { kind: 'countOf', filter: { subtypes: ['Island'], controller: 'you' } },
        },
      },
      to: 'hand',
    },
  },
});

const BIG = 'SYNTHETIC Big Body';
const big = singleFaceCard({
  name: BIG,
  manaCost: ['3'],
  types: ['creature'],
  subtypes: ['Giant'],
  colors: [],
  colorIdentity: [],
  oracleText: '',
  abilities: [],
  power: 3,
  toughness: 3,
});

const play = (islands: number) => {
  const g = scenario()
    .define(deluge)
    .define(big)
    .seat(0)
    .hand(DELUGE)
    .battlefield('Island', { count: islands })
    .battlefield('Grizzly Bears', { label: 'mine' })
    .seat(1)
    .battlefield('Grizzly Bears', { label: 'small' })
    .battlefield(BIG, { label: 'big' })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(DELUGE, { pay: true });
  g.passAll();
  return g;
};

const zoneOf = (g: ReturnType<typeof play>, label: string) => g.state.objects[g.id(label)]?.zone;

describe('"each creature your opponents control with toughness X or less, where X is the number of Islands you control"', () => {
  test('the card is valid', () => {
    expect(validateCard(deluge)).toEqual([]);
  });

  test('a filter with both a toughness comparison and a toughness limit is refused (SYNTHETIC)', () => {
    const bad = JSON.parse(JSON.stringify(deluge));
    bad.faces[0].spell.effect.objects.filter.toughness = { cmp: 'atMost', value: 2 };
    expect(
      validateCard(bad)
        .map((i) => i.message)
        .join(' '),
    ).toContain('one toughness limit');
  });

  test('with three Islands the 2/2 and the 3/3 of the opponent return, a creature of yours stays', () => {
    const g = play(3);
    expect(zoneOf(g, 'small')).toBe('hand');
    expect(zoneOf(g, 'big')).toBe('hand');
    expect(zoneOf(g, 'mine')).toBe('battlefield');
    g.expect.invariants();
  });

  test('with two Islands (one tapped to cast) the limit is the number of Islands, not the untapped ones', () => {
    // CR 608.2h: both Islands are still Islands you control as the spell resolves.
    const g = play(2);
    expect(zoneOf(g, 'small')).toBe('hand');
    expect(zoneOf(g, 'big')).toBe('battlefield');
  });

  test('an Island count of 1 returns neither creature', () => {
    const g = play(1);
    expect(zoneOf(g, 'small')).toBe('battlefield');
    expect(zoneOf(g, 'big')).toBe('battlefield');
  });
});
