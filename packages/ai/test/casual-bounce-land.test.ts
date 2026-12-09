// A bounce land ("When this enters, return a land you control to its owner's hand") played with no
// other land on the battlefield can only return itself: the AI keeps it in hand until it has
// another land.
import type { GameView, ObjectView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { bouncesItself } from '../src/casual-priority';

const BOUNCE =
  "Carnarium enters tapped.\nWhen Carnarium enters, return a land you control to its owner's hand.";

const land = (id: string, text: string, controller = 0): ObjectView =>
  ({
    id,
    owner: 0,
    controller,
    zone: 'battlefield',
    name: 'Land',
    manaCost: null,
    supertypes: [],
    types: ['land'],
    subtypes: [],
    colors: [],
    power: null,
    toughness: null,
    oracleText: text,
    tapped: false,
    damage: 0,
    counters: {},
    isCommander: false,
    summoningSick: false,
    isToken: false,
    keywords: [],
    protector: null,
    support: 'supported',
    targets: [],
  }) as ObjectView;

const viewWith = (battlefield: ObjectView[]): GameView =>
  ({ viewer: 0, battlefield }) as unknown as GameView;

describe('bounce land', () => {
  test('is not played onto an empty battlefield', () => {
    expect(bouncesItself(viewWith([]), land('h1', BOUNCE))).toBe(true);
  });
  test('is played once the agent controls another land', () => {
    expect(bouncesItself(viewWith([land('b1', '')]), land('h1', BOUNCE))).toBe(false);
  });
  test("an opponent's land does not count", () => {
    expect(bouncesItself(viewWith([land('b1', '', 1)]), land('h1', BOUNCE))).toBe(true);
  });
  test('a plain land is always fine', () => {
    expect(bouncesItself(viewWith([]), land('h1', ''))).toBe(false);
  });
});
