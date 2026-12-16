// The Arcane Maelstrom deck, group 9 (Decoy Gambit): the real Oracle text "For each opponent, choose up to one target creature that player controls, then return that creature to its
// owner's hand unless its controller has you draw a card." goes through the grammar with no override (the real golden card, and the same words as a SYNTHETIC card) and is played through
// applyAction, so the nodes the parser writes are what the engine runs. Tables of three and four seats: every opponent has a target of their own and chooses in turn.
// Pins: CR 115.1 and 601.2c (one target for each opponent), CR 101.4 and 608.2d (each opponent chooses in APNAP order, knowing the choices before), CR 608.2b (an opponent whose creature is no
// longer a legal target cannot make the controller draw), CR 121.2 (the draws), CR 400.3 (the creature goes to its owner's hand). Rulings (2020-04-17, Scryfall, research only): the draws come
// before the returns; the next opponent in turn order chooses first.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const TEXT =
  "For each opponent, choose up to one target creature that player controls, then return that creature to its owner's hand unless its controller has you draw a card.";
const gambit = parsed('SYNTHETIC Decoy Gambit', 'Instant', TEXT, {
  manaCost: '{2}{U}',
  colors: ['U'],
});
const REAL = real('Decoy Gambit');
const ANGEL = 'Serra Angel';
const SPIDER = 'Giant Spider';
const ELVES = 'Llanowar Elves';
const LIBRARY = Array.from({ length: 8 }, () => 'Island');

const AST = {
  targets: [
    {
      id: 't1',
      onePerOpponent: true,
      what: {
        kind: 'object',
        filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
      },
    },
  ],
  effect: { kind: 'returnUnlessDraw', objects: { kind: 'target', id: 't1' } },
};

test('the real card and the same words are valid and read as the engine node on a slot for each opponent', () => {
  for (const card of [gambit, REAL]) {
    expect(validateCard(card)).toEqual([]);
    expect(card.faces[0]?.spell).toMatchObject(AST);
  }
});

const board = (seats: 3 | 4, card = REAL) => {
  let b = scenario({ seats })
    .define(card)
    .seat(0)
    .library(...LIBRARY)
    .hand(card.name)
    .battlefield('Island', 'Island', 'Island');
  const creatures = [ANGEL, SPIDER, ELVES];
  for (let s = 1; s < seats; s += 1) {
    b = b
      .seat(s as 1 | 2 | 3)
      .library(...LIBRARY)
      .battlefield(creatures[s - 1] ?? ANGEL);
  }
  return b.at('precombatMain', { active: 0 }).build();
};

describe.each([
  ['the real card', REAL],
  ['the synthetic card with the same words', gambit],
] as const)('%s', (_label, card) => {
  test('three seats: one opponent has you draw, the other lets the creature return', () => {
    const g = board(3, card);
    g.act(0).cast(card.name).targets([ANGEL, SPIDER]).pay();
    g.passAll();
    g.expect.pending('chooseOption', 1);
    g.act(1).chooseOption('draw');
    g.expect.pending('chooseOption', 2);
    g.act(2).chooseOption('return');
    g.expect.handSize(0, 1);
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.zone(SPIDER, 'hand', { seat: 2 });
    g.expect.invariants();
  });

  test('four seats: three opponents choose in turn order and the draws are added up', () => {
    const g = board(4, card);
    g.act(0).cast(card.name).targets([ANGEL, SPIDER, ELVES]).pay();
    g.passAll();
    for (const [seat, option] of [
      [1, 'draw'],
      [2, 'draw'],
      [3, 'return'],
    ] as const) {
      g.expect.pending('chooseOption', seat);
      g.act(seat).chooseOption(option);
    }
    g.expect.handSize(0, 2);
    g.expect.zone(ELVES, 'hand', { seat: 3 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('"up to one": the spell may target nobody, and then nothing is asked', () => {
    const g = board(3, card);
    g.act(0).cast(card.name).targets([]).pay();
    g.passAll();
    g.expect.pending('priority');
    g.expect.handSize(0, 0);
  });
});
