// Corrupting Influence deck, group 3: what `validateCard` allows of the combat damage batch to "one or more players" (CR 603.2c), of the intervening "if" that reads the poisoned players an
// attack declared at (CR 508.1b, 603.4), of the trigger of an Equipment that becomes unattached (CR 701.3d) and of the delayed ability about each blocker of the turn (CR 603.7, 509.1g).
// The rules run in packages/cards/test/scenario-corrupting-influence-g3.test.ts, with the real cards.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type Effect, validateCard } from '../src/index';

const permanent = (abilities: readonly Ability[]) =>
  singleFace({
    name: 'SYNTHETIC Test Permanent',
    manaCost: ['1'],
    types: ['enchantment'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Test.',
    abilities,
  });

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

describe('combatDamageBatch to players (CR 603.2c)', () => {
  const batch = (to: string): Ability =>
    ({
      kind: 'triggered',
      trigger: { kind: 'combatDamageBatch', what: { types: ['creature'], controller: 'you' }, to },
      effect: DRAW,
    }) as Ability;

  test('is a recipient the engine knows', () => {
    expect(messages(permanent([batch('players')]))).toEqual([]);
  });

  test('another recipient word is refused', () => {
    expect(messages(permanent([batch('everyone')])).length).toBeGreaterThan(0);
  });

  test('the effect of a trigger for the whole event has no "that player"', () => {
    const triggerPlayer: Ability = {
      kind: 'triggered',
      trigger: {
        kind: 'combatDamageBatch',
        what: { types: ['creature'], controller: 'you' },
        to: 'players',
      },
      effect: { kind: 'loseLife', player: { kind: 'triggerPlayer' }, amount: 1 },
    };
    expect(messages(permanent([triggerPlayer])).length).toBeGreaterThan(0);
  });
});

describe('attackedPlayerPoisoned (CR 508.1b, 603.4)', () => {
  const attack = (trigger: object): Ability =>
    ({
      kind: 'triggered',
      trigger,
      interveningIf: { kind: 'attackedPlayerPoisoned' },
      effect: DRAW,
    }) as Ability;

  test('is the intervening "if" of an attackBatch trigger', () => {
    expect(messages(permanent([attack({ kind: 'attackBatch', who: 'any', atLeast: 1 })]))).toEqual(
      [],
    );
  });

  test('is refused with any other trigger', () => {
    expect(
      messages(permanent([attack({ kind: 'upkeep', whose: 'you' })])).some((m) =>
        m.includes('attackedPlayerPoisoned'),
      ),
    ).toBe(true);
  });
});

describe('becomesUnattached (CR 701.3d)', () => {
  test('its effect may sacrifice the permanent the Equipment came loose from', () => {
    const ability: Ability = {
      kind: 'triggered',
      trigger: { kind: 'becomesUnattached' },
      effect: { kind: 'sacrifice', objects: { kind: 'triggerSubject' } },
    };
    expect(messages(permanent([ability]))).toEqual([]);
  });
});

describe('delayedBlocksTurn (CR 603.7, 509.1g)', () => {
  test('the delayed ability may name the blocker and no target', () => {
    const effect: Effect = {
      kind: 'delayedBlocksTurn',
      filter: { types: ['creature'] },
      effect: {
        kind: 'givePoison',
        player: { kind: 'controllerOf', of: { kind: 'triggerSubject' } },
        amount: 1,
      },
    };
    expect(messages(sorcery(effect))).toEqual([]);
  });

  test('a filter with a zone is refused: the blockers are read on the battlefield', () => {
    const effect: Effect = {
      kind: 'delayedBlocksTurn',
      filter: { types: ['creature'], zone: 'graveyard' },
      effect: DRAW,
    };
    expect(messages(sorcery(effect)).length).toBeGreaterThan(0);
  });
});
