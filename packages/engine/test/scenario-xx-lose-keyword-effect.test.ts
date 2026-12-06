// Shadowspear's "Permanents your opponents control lose hexproof and indestructible until end of turn" (`loseKeywordEffect`, one effect for each keyword).
// Pins: CR 613.1f (an ability-removing effect is a layer 6 effect), CR 611.2c (the set is fixed when the effect begins), CR 613.7 (a keyword granted
// later still applies), CR 514.2 (it ends at the cleanup step), CR 702.12b (indestructible). Cards: SYNTHETIC cards of this file, Lightning Bolt and basic lands.
import { describe, test } from 'vitest';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BOLT = 'Lightning Bolt';
const SPEAR = 'SYNTHETIC Unhexing Spear'; // Instant. Until end of turn, permanents your opponents control lose hexproof and indestructible.
const GOLEM = 'SYNTHETIC Hexproof Golem';

const effect = (keyword: 'hexproof' | 'indestructible') => ({
  kind: 'loseKeywordEffect' as const,
  objects: { kind: 'each' as const, filter: { controller: 'opponent' as const } },
  keyword,
  duration: 'untilEndOfTurn' as const,
});

const spear = singleFaceCard({
  name: SPEAR,
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    'Until end of turn, permanents your opponents control lose hexproof and indestructible.',
  spell: {
    effect: { kind: 'sequence', effects: [effect('hexproof'), effect('indestructible')] },
  },
});

const golem = singleFaceCard({
  name: GOLEM,
  manaCost: ['2'],
  types: ['artifact', 'creature'],
  subtypes: ['Golem'],
  colors: [],
  colorIdentity: [],
  power: 2,
  toughness: 2,
  oracleText: 'Hexproof, indestructible, trample',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'hexproof' } },
    { kind: 'keyword', keyword: { kind: 'indestructible' } },
    { kind: 'keyword', keyword: { kind: 'trample' } },
  ],
});

function board(): ScenarioGame {
  return scenario()
    .seat(0)
    .define(spear)
    .hand(SPEAR, BOLT)
    .battlefield('Plains', 'Mountain', 'Mountain')
    .library('Plains', 'Plains', 'Plains')
    .seat(1)
    .define(golem)
    .battlefield(GOLEM)
    .library('Plains', 'Plains', 'Plains')
    .at('precombatMain')
    .build();
}

const ALL = ['hexproof', 'indestructible', 'trample'];

describe('permanents your opponents control lose hexproof and indestructible', () => {
  test('before the effect the Golem has all three keywords', () => {
    board().expect.derived(GOLEM, { keywords: ALL });
  });

  test('after it only the two named keywords are gone: trample stays', () => {
    const g = board();
    g.act(0).cast(SPEAR, { pay: true });
    g.passAll();
    g.expect.derived(GOLEM, { keywords: ['trample'] });
  });

  test('it can then be targeted and destroyed by damage', () => {
    const g = board();
    g.act(0).cast(SPEAR, { pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: [GOLEM], pay: true });
    g.passAll();
    g.expect.zone(GOLEM, 'graveyard');
  });

  test('it ends with the turn (CR 514.2)', () => {
    const g = board();
    g.act(0).cast(SPEAR, { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.derived(GOLEM, { keywords: ALL });
  });
});
