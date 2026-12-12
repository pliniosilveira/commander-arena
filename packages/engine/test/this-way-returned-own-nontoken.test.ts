// "Return all nonland permanents to their owners' hands. If you return four or more nontoken permanents you control this way, ..." (deck support issue 178; CR 608.2c, 111.7, 110.5,
// 400.7): the nontoken permanents the controller of the effect controlled as they went to a hand are counted as `thisWay` `returnedToHandOwnNontoken`. Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing';
import { singleFaceCard } from './dsl-helpers';

const RETURN_ALL = {
  kind: 'moveToZone',
  objects: { kind: 'each', filter: { notTypes: ['land'] } },
  to: 'hand',
} as const;

const AFTER = {
  kind: 'conditional',
  condition: { kind: 'thisWayAtLeast', what: 'returnedToHandOwnNontoken', count: 2 },
  effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 5 },
} as const;

const flood = (name: string, beforeEffects: readonly object[] = []) =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    spell: {
      effect: {
        kind: 'sequence',
        effects: [...beforeEffects, RETURN_ALL, AFTER],
      },
    },
  } as never);

const PLAIN = flood('SYNTHETIC Mass Return');
const WITH_CLUES = flood('SYNTHETIC Mass Return After Clues', [
  { kind: 'createToken', token: { kind: 'preset', preset: 'Clue' }, count: 3 },
]);

describe('validateCard', () => {
  test('the count is valid after a moveToZone to a hand', () => {
    expect(validateCard(PLAIN)).toEqual([]);
  });

  test('the count needs a moveToZone to a hand before it', () => {
    const bad = singleFaceCard({
      name: 'SYNTHETIC Mass Return Missing',
      manaCost: ['1'],
      types: ['sorcery'],
      colors: [],
      colorIdentity: [],
      oracleText: '',
      spell: { effect: AFTER },
    } as never);
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});

const game = (card: typeof PLAIN, mine: number, theirs: number, stolen = 0) => {
  const b = scenario().define(card).seat(0).hand(card.name).battlefield('Island');
  if (mine > 0) b.battlefield('Sol Ring', { count: mine });
  b.seat(1);
  if (theirs > 0) b.battlefield('Sol Ring', { count: theirs });
  if (stolen > 0) b.battlefield('Sol Ring', { count: stolen, controller: 0 });
  return b.at('precombatMain', { active: 0 }).build();
};

describe('"nontoken permanents you control returned this way"', () => {
  test('counts the nontoken permanents you controlled, so two of them are enough', () => {
    const g = game(PLAIN, 2, 0);
    g.act(0).cast(PLAIN.name, { pay: true });
    g.passAll();
    g.expect.life(0, 45);
    g.expect.invariants();
  });

  test('one is not enough', () => {
    const g = game(PLAIN, 1, 3);
    g.act(0).cast(PLAIN.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
  });

  test('the permanents of an opponent are returned but not counted', () => {
    const g = game(PLAIN, 0, 4);
    g.act(0).cast(PLAIN.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.zone('Sol Ring', 'hand', { seat: 1, count: 4 });
  });

  test('a permanent you control but do not own counts (controllerOf, CR 108.4)', () => {
    const g = game(PLAIN, 0, 0, 2);
    g.act(0).cast(PLAIN.name, { pay: true });
    g.passAll();
    g.expect.life(0, 45);
    g.expect.zone('Sol Ring', 'hand', { seat: 1, count: 2 });
  });

  test('tokens are returned but not counted', () => {
    const g = game(WITH_CLUES, 1, 0);
    g.act(0).cast(WITH_CLUES.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.zone('Sol Ring', 'hand', { seat: 0, count: 1 });
    g.expect.zone('Clue', 'battlefield', { count: 0 });
    g.expect.invariants();
  });
});
