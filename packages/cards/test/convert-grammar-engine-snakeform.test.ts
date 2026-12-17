// Snakeform: the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction.
// "Until end of turn, target creature loses all abilities and becomes a green Snake with base power and toughness 1/1." is four continuous effects of one target, with the duration
// said first: layer 4 (a creature type replaces the creature types, CR 205.1a, 613.1d), layer 5 (green replaces the colors, CR 613.1e), layer 6 (abilities, CR 613.1f) and layer 7b
// (base power and toughness, CR 613.4b): counters and later pumps still apply (CR 613.4c), and it ends in the cleanup step (CR 514.2).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const SNAKEFORM = real('Snakeform');
// SYNTHETIC: a 2/2 Bear with changeling and flying, abilities to lose; a pump to cast after.
const SHIFTER = parsed('SYNTHETIC Parsed Shifter', 'Creature — Bear', 'Changeling\nFlying', {
  manaCost: '{1}{W}',
  power: '2',
  toughness: '2',
  colors: ['W'],
});
const PUMP = parsed(
  'SYNTHETIC Parsed Pump',
  'Instant',
  'Target creature gets +3/+3 until end of turn.',
  {
    manaCost: '{G}',
    colors: ['G'],
  },
);

function board() {
  return scenario()
    .define(SNAKEFORM)
    .define(SHIFTER)
    .define(PUMP)
    .seat(0)
    .hand(SNAKEFORM.name, PUMP.name)
    .battlefield('Forest', { count: 4 })
    .battlefield(SHIFTER.name, { label: 'target', counters: { '+1/+1': 2 } })
    .library('Island', 'Island', 'Island')
    .seat(1)
    .library('Island', 'Island', 'Island')
    .at('precombatMain', { active: 0 })
    .build();
}

test('the card is valid and its spell is the four effects of one target until end of turn, then a draw', () => {
  expect(validateCard(SNAKEFORM)).toEqual([]);
  const t1 = { kind: 'target', id: 't1' };
  const end = 'untilEndOfTurn';
  expect(SNAKEFORM.faces[0]?.spell?.effect).toEqual({
    kind: 'sequence',
    effects: [
      { kind: 'loseAllAbilities', objects: t1, duration: end },
      { kind: 'setTypes', objects: t1, subtypes: ['Snake'], duration: end },
      { kind: 'setColors', objects: t1, colors: ['G'], duration: end },
      { kind: 'setPt', objects: t1, power: 1, toughness: 1, duration: end },
      { kind: 'draw', player: { kind: 'you' }, count: 1 },
    ],
  });
});

describe('Snakeform on a creature with two +1/+1 counters', () => {
  test('before: a 4/4 white Bear with changeling (every creature type) and flying', () => {
    const g = board();
    g.expect.pt('target', 4, 4);
    g.expect.derived('target', { colors: ['W'], keywords: ['changeling', 'flying'] });
  });

  test('a green Snake with base 1/1 plus its counters, no abilities, and a card drawn', () => {
    const g = board();
    g.act(0).cast(SNAKEFORM.name, { targets: ['target'], pay: true });
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.pt('target', 3, 3);
    // Changeling is lost, so it is no longer every creature type (ruling 2008-08-01, CR 702.73a).
    g.expect.derived('target', {
      types: ['creature'],
      subtypes: ['Snake'],
      colors: ['G'],
      keywords: [],
    });
    g.expect.invariants();
  });

  test('a pump after it still applies on top of the base 1/1 (CR 613.4b, 613.4c)', () => {
    const g = board();
    g.act(0).cast(SNAKEFORM.name, { targets: ['target'], pay: true });
    g.passAll();
    g.act(0).cast(PUMP.name, { targets: ['target'], pay: true });
    g.passAll();
    g.expect.pt('target', 6, 6);
  });

  test('it ends in the cleanup step: the creature is a 4/4 Bear with its abilities again (CR 514.2)', () => {
    const g = board();
    g.act(0).cast(SNAKEFORM.name, { targets: ['target'], pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt('target', 4, 4);
    g.expect.derived('target', { colors: ['W'], keywords: ['changeling', 'flying'] });
    g.expect.counters('target', { '+1/+1': 2 });
    g.expect.invariants();
  });
});
