// validateCard for "exile two creature cards from a single graveyard" (CR 404.1) and a doubling of every player's tokens (CR 614.1a). SYNTHETIC cards defined here.
import { describe, expect, test } from 'vitest';
import type { Ability, Cost } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const issues = (abilities: Ability[]) =>
  validateCard(
    singleFace({
      name: 'SYNTHETIC Test Soil',
      manaCost: ['G'],
      types: ['enchantment'],
      colors: ['G'],
      colorIdentity: ['G'],
      oracleText: 'test',
      abilities,
    }),
  ).map((i) => `${i.path}: ${i.message}`);

const exile = (extra: object): Cost =>
  ({
    kind: 'exileFromGraveyard',
    filter: { types: ['creature'] },
    count: 2,
    singleGraveyard: true,
    ...extra,
  }) as Cost;
const activated = (cost: Cost): Ability => ({
  kind: 'activated',
  cost: [cost],
  effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
});

describe('from a single graveyard', () => {
  test('in an activated ability it is valid', () => {
    expect(issues([activated(exile({}))])).toEqual([]);
  });

  test.each([
    { count: 1 },
    { countX: true, count: 1 },
    { linked: true },
    { optional: true },
    { singleGraveyard: false },
  ])('%j is refused', (extra) => {
    expect(issues([activated(exile(extra))]).join()).toContain('singleGraveyard');
  });

  test('in a mana ability it is refused', () => {
    const mana: Ability = {
      kind: 'mana',
      cost: [exile({})],
      production: { kind: 'fixed', mana: ['G'] },
    } as unknown as Ability;
    expect(issues([mana]).join()).toContain('single graveyard');
  });
});

describe('every player’s tokens', () => {
  const doubling = (mode: string, everyPlayer: unknown): Ability =>
    ({
      kind: 'replacement',
      replacement: { kind: 'tokensInstead', what: { token: true }, mode, everyPlayer },
    }) as unknown as Ability;

  test('a doubling may name every player', () => {
    expect(issues([doubling('double', true)])).toEqual([]);
  });

  test('another mode or another value is refused', () => {
    expect(issues([doubling('triple', true)]).join()).toContain('everyPlayer');
    expect(issues([doubling('double', false)]).join()).toContain('everyPlayer');
  });
});
