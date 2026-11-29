// "Face-down creatures you control enter with a flying counter on them." (Veiled Ascension shape; CR 614.12, 122.6, 122.1b, 708.3): a group replacement whose
// filter reads the status the permanent has as it enters (`facing: 'down'`). The counter is on it as it enters, so it is a flying creature at once, whether it
// was cloaked, manifested or cast face down. A face-up creature, and a face-down creature under another player's control, are not given one. The cards are
// SYNTHETIC, defined in this file.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const VEIL = 'SYNTHETIC Veil Enchantment';
const CLOAKER = 'SYNTHETIC Veil Cloaker'; // sorcery: each player manifests the top card of their library
const BRUTE = 'SYNTHETIC Veil Brute';
const FILLER = ['Plains', 'Plains', 'Plains'] as const;

const veil = singleFaceCard({
  name: VEIL,
  manaCost: ['1', 'W'],
  types: ['enchantment'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Face-down creatures you control enter with a flying counter on them.',
  abilities: [
    {
      kind: 'replacement',
      replacement: {
        kind: 'othersEnterWithCounters',
        what: { types: ['creature'], controller: 'you', facing: 'down' },
        counter: 'flying',
        count: 1,
      },
    },
  ],
});
const cloaker = singleFaceCard({
  name: CLOAKER,
  manaCost: ['1'],
  types: ['sorcery'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Each player manifests the top card of their library.',
  spell: { effect: { kind: 'manifest', player: { kind: 'eachPlayer' } } },
});
const brute = singleFaceCard({
  name: BRUTE,
  manaCost: ['3', 'G'],
  types: ['creature'],
  subtypes: ['Beast'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 4,
  toughness: 4,
  oracleText: '',
});

function game(): ScenarioGame {
  return scenario({ seats: 3 })
    .define(veil)
    .define(cloaker)
    .define(brute)
    .seat(0)
    .hand(CLOAKER, BRUTE)
    .battlefield(VEIL, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
    .library(BRUTE, ...FILLER)
    .seat(1)
    .library(BRUTE, ...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain')
    .build();
}

const faceDownOf = (g: ScenarioGame, seat: number) =>
  Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && o.faceDown !== undefined && o.controller === seat,
  );

describe('face-down creatures enter with a counter', () => {
  test('the card is valid', () => {
    expect(validateCard(veil)).toEqual([]);
  });

  test('only the face-down creature of its controller gets the flying counter', () => {
    const g = game();
    g.act(0).cast(CLOAKER, { pay: true });
    g.passAll();
    const mine = faceDownOf(g, 0);
    expect(mine).toHaveLength(1);
    expect(mine[0]?.counters.flying).toBe(1);
    // A creature that enters face down under another player's control is not "you control".
    const theirs = faceDownOf(g, 1);
    expect(theirs).toHaveLength(1);
    expect(theirs[0]?.counters.flying).toBeUndefined();
    g.expect.invariants();
  });

  test('a creature that enters face up gets none', () => {
    const g = game();
    g.act(0).cast(BRUTE, { pay: true });
    g.passAll();
    expect(g.object({ name: BRUTE, zone: 'battlefield' }).counters.flying).toBeUndefined();
  });

  test('the counter gives it flying (CR 122.1b)', () => {
    const g = game();
    g.act(0).cast(CLOAKER, { pay: true });
    g.passAll();
    const mine = faceDownOf(g, 0)[0];
    expect(mine).toBeDefined();
    g.expect.derived(mine?.id ?? 'none', { keywords: ['flying'] });
  });
});
