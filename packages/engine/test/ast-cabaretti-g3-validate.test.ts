// Cabaretti Cacophony deck, group 3: what `validateCard` allows of the delayed ability about each attacker of the turn (CR 603.7, 508.1; Indulge) and of the count of creatures that
// dealt combat damage to a player this turn (CR 510.2; Excess). The rules run in packages/cards/test/scenario-cabaretti-g3.test.ts, with the real cards.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Effect, validateCard } from '../src/index';

const sorcery = (effect: Effect) =>
  singleFace({
    name: 'SYNTHETIC Test Sorcery',
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Test.',
    spell: { targets: [], effect },
  });

const messages = (card: Parameters<typeof validateCard>[0]) =>
  validateCard(card).map((i) => i.message);

const DRAW: Effect = { kind: 'draw', player: { kind: 'you' }, count: 1 };
const ENTER: Effect = { kind: 'enterAttacking', objects: { kind: 'moved' } };
const TREASURE: Effect = {
  kind: 'createToken',
  token: { kind: 'preset', preset: 'Treasure' },
  count: 1,
  tapped: true,
};

describe('delayedAttacksTurn (CR 603.7, 508.1)', () => {
  test('the delayed ability may make a token tapped and attacking', () => {
    const effect: Effect = {
      kind: 'delayedAttacksTurn',
      filter: { types: ['creature'], controller: 'you' },
      effect: { kind: 'sequence', effects: [TREASURE, ENTER] },
    };
    expect(messages(sorcery(effect))).toEqual([]);
  });

  test('a filter with a zone is refused: the attackers are read on the battlefield', () => {
    const effect: Effect = {
      kind: 'delayedAttacksTurn',
      filter: { types: ['creature'], zone: 'graveyard' },
      effect: DRAW,
    };
    expect(messages(sorcery(effect)).length).toBeGreaterThan(0);
  });

  test('a creature may not enter attacking from the delayed ability of a blocker', () => {
    const effect: Effect = {
      kind: 'delayedBlocksTurn',
      filter: { types: ['creature'] },
      effect: { kind: 'sequence', effects: [TREASURE, ENTER] },
    };
    expect(messages(sorcery(effect)).length).toBeGreaterThan(0);
  });
});

describe('creaturesDealtCombatDamageThisTurn (CR 510.2)', () => {
  test('it is an amount of a spell', () => {
    const effect: Effect = {
      kind: 'draw',
      player: { kind: 'you' },
      count: { kind: 'creaturesDealtCombatDamageThisTurn' },
    };
    expect(messages(sorcery(effect))).toEqual([]);
  });
});
