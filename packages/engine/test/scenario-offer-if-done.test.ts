// "[That player] may X. If the player does, ...": a `playersMay` whose effect is a sequence of the offer and a `conditional` on `didPrevious` (Chain of Vapor's shape), and the
// validation of `nextSpellModifier.every` (Yidris). Pins: CR 608.2c, 608.2d, 702.85a. The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing';

const spellOf = (name: string, effect: Effect) =>
  singleFace({
    name,
    manaCost: ['U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'SYNTHETIC',
    spell: { effect },
  });

// Gaining life first is something done, which "if the player does" after the offer must not read.
const OFFER = spellOf('SYNTHETIC Offer Discard', {
  kind: 'sequence',
  effects: [
    { kind: 'draw', player: { kind: 'you' }, count: 1 },
    {
      kind: 'playersMay',
      players: { kind: 'eachOpponent' },
      runsAs: 'chooser',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'discard', player: { kind: 'you' }, count: 1 },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 5 },
          },
        ],
      },
    },
  ],
});

function cast(hand: readonly string[]) {
  const g = scenario({ seats: 3 })
    .define(OFFER)
    .seat(0)
    .hand(OFFER.name)
    .library('Island', 'Island')
    .battlefield('Island')
    .seat(1)
    .hand(...hand)
    .seat(2)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(OFFER.name, { pay: true });
  g.passAll();
  return g;
}

describe('an offer and what follows if the player does', () => {
  test('a discard with no card in hand is not "doing it", whatever the spell did before', () => {
    const g = cast([]);
    g.act(1).accept();
    g.act(2).accept();
    g.expect.life(1, 40);
    g.expect.life(2, 40);
  });

  test('a discard really made is', () => {
    const g = cast(['Forest']);
    g.act(1).accept();
    g.act(2).decline();
    g.passAll();
    g.expect.life(1, 45);
    g.expect.life(2, 40);
  });
});

describe('nextSpellModifier.every', () => {
  const card = (extra: object) =>
    spellOf('SYNTHETIC Every', {
      kind: 'nextSpellModifier',
      spells: { castFromHand: true },
      every: true,
      ...extra,
    } as Effect);

  test('only gives a keyword', () => {
    expect(validateCard(card({ grants: 'cascade' }))).toEqual([]);
    expect(validateCard(card({ lessGeneric: 1 }))).not.toEqual([]);
    expect(validateCard(card({ grants: 'cascade', flash: true }))).not.toEqual([]);
  });
});
