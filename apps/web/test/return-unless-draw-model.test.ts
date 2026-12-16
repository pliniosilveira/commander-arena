/**
 * The web side of "return that creature to its owner's hand unless its controller has you draw a card" (Decoy Gambit, CR 101.4, 608.2d) as pure models: the prompt, the choices made
 * before, the two buttons, the words of an answer and the log line. No DOM.
 */
import type { ChooseOptionDecision, GameEvent, GameState } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { optionText } from '../src/game/chosen';
import { describeEvent } from '../src/game/describe';
import { optionPrompt } from '../src/ui/decisions/option-picker';
import {
  returnUnlessDrawEarlier,
  returnUnlessDrawPrompt,
  returnUnlessDrawRows,
} from '../src/ui/decisions/return-unless-draw-words';

const asked: ChooseOptionDecision = {
  kind: 'chooseOption',
  id: 'd1',
  seat: 2,
  source: 'o9',
  sourceName: 'Decoy Gambit',
  sourceOracleText: '',
  purpose: 'returnUnlessDraw',
  options: ['draw', 'return'],
  punisher: { object: 'o5', earlier: [{ seat: 1, draw: true }] },
} as unknown as ChooseOptionDecision;

// The viewer is seat 2, an opponent of the caster (seat 0), with two other seats at the table.
const names = { creature: 'Serra Angel', caster: 0, viewer: 2, seatCount: 3 };

describe('the question', () => {
  test('the prompt names the creature and who draws', () => {
    expect(returnUnlessDrawPrompt(asked, names)).toBe(
      'Decoy Gambit: Serra Angel returns to its owner’s hand unless you have Opponent 1 draw a card.',
    );
  });

  test('the choices of the opponents before are told, in order', () => {
    expect(returnUnlessDrawEarlier(asked, names)).toEqual([
      'Opponent 2 had Opponent 1 draw a card.',
    ]);
    const second: Pick<ChooseOptionDecision, 'punisher'> = {
      punisher: {
        object: 'o5',
        earlier: [
          { seat: 1, draw: true },
          { seat: 3, draw: false },
        ],
      },
    };
    expect(returnUnlessDrawEarlier(second, { ...names, seatCount: 4 })).toHaveLength(2);
    const none: Pick<ChooseOptionDecision, 'punisher'> = {
      punisher: { object: 'o5', earlier: [] },
    };
    expect(returnUnlessDrawEarlier(none, names)).toEqual([]);
  });

  test('two buttons: the engine options draw and return', () => {
    const rows = returnUnlessDrawRows(names);
    expect(rows.map((r) => r.option)).toEqual(['draw', 'return']);
    expect(rows[0]?.label).toBe('Opponent 1 draws a card');
    expect(rows[1]?.label).toBe('Return Serra Angel');
  });

  test('the bar prompt names the spell', () => {
    expect(optionPrompt(asked)).toContain('Decoy Gambit');
    expect(optionText('returnUnlessDraw', 'draw')).toBe('to have a card drawn');
    expect(optionText('returnUnlessDraw', 'return')).toBe('to let the creature return');
  });
});

describe('the log', () => {
  const view = (id: string, name: string) => ({ [id]: { characteristics: { name } } });
  const state = {
    objects: {},
    lki: { ...view('o5', 'Serra Angel'), ...view('o9', 'Decoy Gambit') },
    seats: [{}, {}, {}],
    pending: asked,
  } as unknown as GameState;
  const line = (event: GameEvent, viewer = 0) => describeEvent(event, state, state, viewer);
  const chosen = (option: string): GameEvent => ({
    kind: 'optionChosen',
    seat: 2,
    source: 'o9',
    purpose: 'returnUnlessDraw',
    option,
  });

  test('the choice is public and names the creature', () => {
    expect(line(chosen('return'))?.text).toBe(
      "Opponent 2 lets Serra Angel return to its owner's hand (Decoy Gambit).",
    );
    expect(line(chosen('draw'))?.text).toBe(
      'Opponent 2 has a card drawn instead of returning Serra Angel (Decoy Gambit).',
    );
    expect(line(chosen('draw'), 2)?.text).toBe(
      'You have a card drawn instead of returning Serra Angel (Decoy Gambit).',
    );
  });
});
