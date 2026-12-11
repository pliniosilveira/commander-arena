// `ObjectRef` `movedFrom` (First Responder, CR 608.2h, 113.7a, 400.7): "that creature's power" after the creature was returned to its owner's hand, read from last-known information.
// SYNTHETIC card definitions: the reference is valid as the object of an amount after a moving effect, and nowhere else.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Effect, validateCard } from '../src/index';

const RETURN: Effect = {
  kind: 'may',
  effect: {
    kind: 'moveToZone',
    objects: { kind: 'choose', filter: { types: ['creature'], other: true, controller: 'you' } },
    to: 'hand',
  },
};
const COUNTERS: Effect = {
  kind: 'addCounters',
  objects: { kind: 'this' },
  counter: '+1/+1',
  count: { kind: 'powerOf', of: { kind: 'movedFrom' } },
};

const card = (effect: Effect) =>
  singleFace({
    name: 'SYNTHETIC Moved From',
    manaCost: ['1', 'G'],
    types: ['creature'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: 'SYNTHETIC',
    abilities: [{ kind: 'triggered', trigger: { kind: 'endStep', whose: 'you' }, effect }],
  });

describe('movedFrom validation', () => {
  test('is valid as the object of an amount after a moving effect', () => {
    expect(validateCard(card({ kind: 'sequence', effects: [RETURN, COUNTERS] }))).toEqual([]);
  });

  test('is refused with no moving effect before it', () => {
    expect(validateCard(card(COUNTERS)).length).toBeGreaterThan(0);
  });

  test('is refused as the object of an effect: only a value of it can be read', () => {
    const bad: Effect = {
      kind: 'sequence',
      effects: [RETURN, { kind: 'tap', objects: { kind: 'movedFrom' } }],
    };
    expect(validateCard(card(bad)).length).toBeGreaterThan(0);
  });
});
