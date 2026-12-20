// What `validateCard` allows of the static `boastActivationLimit` (Birgi, God of Storytelling; CR 702.142a, 602.5b). The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type StaticEffect, validateCard } from '../src/index';

const messages = (ability: unknown) =>
  validateCard(
    singleFace({
      name: 'SYNTHETIC Test Storyteller',
      manaCost: ['2', 'R'],
      types: ['creature'],
      colors: ['R'],
      colorIdentity: ['R'],
      power: 3,
      toughness: 3,
      oracleText: 'Test.',
      abilities: [{ kind: 'static', static: ability as StaticEffect }],
    }),
  )
    .map((i) => i.message)
    .join(' | ');

describe('boastActivationLimit', () => {
  test('the creatures of the controller, twice, during their turns', () => {
    expect(
      messages({
        kind: 'boastActivationLimit',
        creatures: { types: ['creature'], controller: 'you' },
        timesEachTurn: 2,
        yourTurnsOnly: true,
      }),
    ).toBe('');
  });

  test('once is no change, and the creatures are battlefield permanents', () => {
    expect(
      messages({
        kind: 'boastActivationLimit',
        creatures: { types: ['creature'] },
        timesEachTurn: 1,
      }),
    ).toMatch(/timesEachTurn/);
    expect(
      messages({
        kind: 'boastActivationLimit',
        creatures: { types: ['creature'], zone: 'graveyard' },
        timesEachTurn: 2,
      }),
    ).toMatch(/battlefield permanents/);
    expect(
      messages({
        kind: 'boastActivationLimit',
        creatures: { types: ['creature'] },
        timesEachTurn: 2,
        yourTurnsOnly: false,
      }),
    ).toMatch(/yourTurnsOnly/);
  });
});
