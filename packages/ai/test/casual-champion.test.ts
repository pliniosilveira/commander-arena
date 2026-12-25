// The CasualAgent's champion (CR 702.72a; Wren's Run Packmaster, casual-champion.ts): it exiles the permanent it values least to keep the creature, and does not cast the creature
// with nothing to champion. The views are SYNTHETIC.
import type { ChoosePermanentDecision, GameView, ObjectView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { championWorthCasting, chooseChampion } from '../src/casual-champion';

const object = (id: string, controller: number, subtypes: string[], value: number, text = '') => ({
  id,
  controller,
  owner: controller,
  types: ['creature'],
  subtypes,
  supertypes: [],
  keywords: [],
  counters: {},
  manaCost: [String(value)],
  power: value,
  toughness: value,
  oracleText: text,
  isToken: false,
  isCommander: false,
  tapped: false,
  summoningSick: false,
});

const TEXT = 'Champion an Elf (When this creature enters, sacrifice it unless you exile another.)';
const champion = object('c', 0, ['Elf'], 5, TEXT);
const view = (battlefield: unknown[]) =>
  ({
    viewer: 0,
    exile: [],
    hand: [],
    battlefield,
    stack: [{ id: 's', oracleText: TEXT, abilitySource: 'c' }],
    seats: [{ id: 0, graveyard: [], command: [] }],
  }) as unknown as GameView;
const decision = (legal: string[]) =>
  ({ source: 's', purpose: 'effect', min: 0, max: 1, legal }) as unknown as ChoosePermanentDecision;

describe('casual champion', () => {
  test('it exiles the permanent it values least', () => {
    const v = view([champion, object('a', 0, ['Elf'], 3), object('b', 0, ['Elf'], 1)]);
    expect(chooseChampion(v, decision(['a', 'b']))).toEqual({
      kind: 'choosePermanents',
      objects: ['b'],
    });
  });

  test('it keeps a permanent worth more than the creature, and any permanent when the creature has left', () => {
    const big = object('a', 0, ['Elf'], 12);
    expect(chooseChampion(view([champion, big]), decision(['a']))).toEqual({
      kind: 'choosePermanents',
      objects: [],
    });
    expect(chooseChampion(view([big]), decision(['a']))).toEqual({
      kind: 'choosePermanents',
      objects: [],
    });
  });

  test('another choice is not its business', () => {
    const v = { ...view([champion]), stack: [{ id: 's', oracleText: 'Return a land.' }] };
    expect(chooseChampion(v as unknown as GameView, decision(['c']))).toBeNull();
  });

  test('it casts the creature only with something to champion', () => {
    const spell = champion as unknown as ObjectView;
    expect(championWorthCasting(view([]), spell)).toBe(false);
    expect(championWorthCasting(view([object('x', 0, ['Goblin'], 1)]), spell)).toBe(false);
    expect(championWorthCasting(view([object('x', 1, ['Elf'], 1)]), spell)).toBe(false);
    expect(championWorthCasting(view([object('x', 0, ['Elf'], 1)]), spell)).toBe(true);
    const any = object('y', 0, [], 5, 'Champion a creature') as unknown as ObjectView;
    expect(championWorthCasting(view([object('x', 0, ['Goblin'], 1)]), any)).toBe(true);
    expect(championWorthCasting(view([]), object('z', 0, [], 1) as unknown as ObjectView)).toBe(
      true,
    );
  });
});
