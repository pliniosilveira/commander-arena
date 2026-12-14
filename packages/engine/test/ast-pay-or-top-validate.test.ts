// "Choose two cards in your hand drawn this turn. For each of those cards, pay 4 life or put the card on top of your library." (Sylvan Library; CR 121.1, 608.2d, 118.1, 119.4): the filter
// flag `drawnThisTurn` reads the cards a player drew, which only a card of a hand can be; `handCards.filter` chooses among cards of the hand; `payLifeOrPutOnTop` pays a whole number of life for the
// cards an earlier effect chose (`moved`). The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';

const cardOf = (effects: readonly Effect[]) =>
  singleFace({
    name: 'SYNTHETIC Library Check',
    manaCost: ['1', 'G'],
    types: ['enchantment'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'SYNTHETIC',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'draw', whose: 'you' },
        effect: { kind: 'sequence', effects },
      },
    ],
  });

const choose = (filter: Record<string, unknown>): Effect =>
  ({ kind: 'handCards', player: { kind: 'you' }, count: 2, filter }) as Effect;
const pay = (life: number): Effect => ({
  kind: 'payLifeOrPutOnTop',
  objects: { kind: 'moved' },
  life,
});

describe('handCards.filter and drawnThisTurn', () => {
  test('cards of the hand drawn this turn, then the payment, are valid', () => {
    expect(
      validateCard(
        cardOf([choose({ zone: 'hand', controller: 'you', drawnThisTurn: true }), pay(4)]),
      ),
    ).toEqual([]);
  });

  test('drawnThisTurn is only for a card of a hand', () => {
    const issues = validateCard(
      cardOf([choose({ zone: 'graveyard', controller: 'you', drawnThisTurn: true })]),
    );
    expect(issues.map((i) => i.message).join('\n')).toMatch(/only a card in a hand was drawn/);
  });

  test('the cards are chosen from a hand: a filter of another zone is refused', () => {
    const issues = validateCard(cardOf([choose({ zone: 'battlefield', controller: 'you' })]));
    expect(issues.map((i) => i.message).join('\n')).toMatch(/zone is 'hand'/);
  });

  test('the cards are those of the hand of the player: the opponents are refused', () => {
    const issues = validateCard(
      cardOf([choose({ zone: 'hand', controller: 'opponent', drawnThisTurn: true })]),
    );
    expect(issues.length).toBeGreaterThan(0);
  });
});

describe('payLifeOrPutOnTop', () => {
  test.each([0, -1, 2.5])('a payment of %s life is refused', (life) => {
    const issues = validateCard(
      cardOf([choose({ zone: 'hand', controller: 'you', drawnThisTurn: true }), pay(life)]),
    );
    expect(issues.map((i) => i.message).join('\n')).toMatch(/whole number of life/);
  });

  test('without a card chosen before it there is nothing for `moved` to name', () => {
    const issues = validateCard(cardOf([pay(4)]));
    expect(issues.map((i) => i.message).join('\n')).toMatch(/'moved' needs/);
  });
});
