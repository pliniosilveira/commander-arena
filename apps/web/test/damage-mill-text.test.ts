/**
 * The web side of the replacement of damage by milling (CR 614.1a, 701.17a, 120.3; Undead Alchemist): the log line of the replaced damage and the "Then:" line of a question whose
 * choice mills the cards in place of the damage.
 */
import type { ChooseOptionDecision, GameState } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { describeEvent } from '../src/game/describe';
import { namedOptionRows } from '../src/ui/decisions/option-names';

const state = {
  pending: null,
  objects: {},
  lki: { o7: { characteristics: { name: 'Undead Alchemist' } } },
} as unknown as GameState;
const event = (seat: number, amount: number) =>
  ({ kind: 'damageMilled', source: 'o7', seat, amount, combat: true }) as never;

test('the log line names the source, the damage that is not dealt and the player who mills', () => {
  expect(describeEvent(event(0, 4), state, state, 0)?.text).toBe(
    "Undead Alchemist's 4 combat damage to you is replaced: you mill 4 cards instead.",
  );
  expect(describeEvent(event(1, 1), state, state, 0)?.text).toBe(
    "Undead Alchemist's 1 combat damage to Opponent is replaced: Opponent mills a card instead.",
  );
  expect(describeEvent(event(0, 4), state, state, 0)?.rule).toBe('CR 614.1a');
});

test('the rows of a question with a mill: the shield says what is dealt, the mill says what is milled', () => {
  const d = {
    id: 'd1',
    kind: 'chooseOption',
    seat: 1,
    purpose: 'replacement',
    options: ['shield:ce1', 'mill:o7:0'],
    source: 'o7',
    sourceName: 'Undead Alchemist',
    sourceOracleText: '',
    replacement: {
      event: {
        source: 'o7',
        sourceName: 'Undead Alchemist',
        to: { kind: 'player', seat: 1 },
        amount: 4,
        combat: true,
      },
      choices: [
        {
          option: 'shield:ce1',
          kind: 'prevent',
          text: 'Prevent the next 5 damage that would be dealt to you this turn',
          outcome: { to: { kind: 'player', seat: 1 }, amount: 0, prevented: 4 },
        },
        {
          option: 'mill:o7:0',
          kind: 'mill',
          text: 'Mill that many cards instead (Undead Alchemist)',
          object: 'o7',
          objectName: 'Undead Alchemist',
          outcome: { to: { kind: 'player', seat: 1 }, amount: 0, prevented: 0, milled: 4 },
        },
      ],
    },
  } as unknown as ChooseOptionDecision;
  expect(namedOptionRows(d)).toEqual([
    {
      option: 'shield:ce1',
      label: 'Prevent the next 5 damage that would be dealt to you this turn',
      detail: 'Then: 0 damage',
    },
    {
      option: 'mill:o7:0',
      label: 'Mill that many cards instead (Undead Alchemist)',
      detail: 'Then: you mill 4 cards',
    },
  ]);
});
