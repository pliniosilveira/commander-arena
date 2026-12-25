// The CasualAgent's answers to Crosis's color and to Fortunate Few's spared permanent (casual-draconic.ts). The views are SYNTHETIC.
import type {
  ChooseOptionDecision,
  ChoosePermanentDecision,
  GameView,
} from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import {
  chooseBouncedColor,
  chooseDiscardColor,
  chooseSparedUnchosen,
} from '../src/casual-draconic';

const object = (id: string, controller: number, colors: string[], value: number) => ({
  id,
  controller,
  owner: controller,
  colors,
  types: ['creature'],
  subtypes: [],
  supertypes: [],
  keywords: [],
  counters: {},
  manaCost: [String(value)],
  power: value,
  toughness: value,
  oracleText: '',
  isToken: false,
  isCommander: false,
  tapped: false,
  summoningSick: false,
});

const view = {
  viewer: 0,
  battlefield: [object('a', 0, ['B'], 9), object('b', 1, ['G'], 5), object('c', 2, ['G'], 1)],
  stack: [
    {
      id: 's',
      oracleText:
        "Choose a nonland permanent you don't control, then each other player chooses a nonland permanent they don't control that hasn't been chosen this way. Destroy all other nonland permanents.",
    },
  ],
  seats: [
    { id: 0, graveyard: [], command: [] },
    { id: 1, graveyard: [object('d', 1, ['R'], 1)], command: [] },
    { id: 2, graveyard: [], command: [] },
  ],
} as unknown as GameView;

describe('casual-draconic', () => {
  test('the color of the opponents’ cards is named for the discard', () => {
    const d = {
      purpose: 'resolvingColor',
      options: ['W', 'U', 'B', 'R', 'G'],
      sourceOracleText:
        'choose a color, then that player reveals their hand and discards all cards of that color.',
    } as unknown as ChooseOptionDecision;
    expect(chooseDiscardColor(view, d)).toEqual({ kind: 'chooseOption', option: 'G' });
  });

  test('Wash Out returns the color that takes the most from the others and the least from itself', () => {
    const d = {
      seat: 0,
      purpose: 'resolvingColor',
      options: ['W', 'U', 'B', 'R', 'G'],
      sourceOracleText: "Return all permanents of the color of your choice to their owners' hands.",
    } as unknown as ChooseOptionDecision;
    const board = {
      viewer: 0,
      battlefield: [
        { controller: 0, colors: ['G'] },
        { controller: 0, colors: ['G'] },
        { controller: 1, colors: ['G'] },
        { controller: 2, colors: ['R'] },
      ],
    } as unknown as GameView;
    expect(chooseBouncedColor(board, d)).toEqual({ kind: 'chooseOption', option: 'R' });
    expect(chooseBouncedColor(board, { ...d, sourceOracleText: 'Choose a color.' })).toBeNull();
  });

  test('another color choice is left to the general answer', () => {
    const d = { purpose: 'resolvingColor', options: ['W'], sourceOracleText: 'Choose a color.' };
    expect(chooseDiscardColor(view, d as unknown as ChooseOptionDecision)).toBeNull();
  });

  test('the least valuable permanent is spared', () => {
    const d = { source: 's', legal: ['b', 'c'] } as unknown as ChoosePermanentDecision;
    expect(chooseSparedUnchosen(view, d)).toEqual({ kind: 'choosePermanents', objects: ['c'] });
  });
});
