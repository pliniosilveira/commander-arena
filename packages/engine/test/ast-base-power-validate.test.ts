// `Amount` `basePowerOf` (Curie, Emergent Intelligence, CR 208.4b: "its base power", the power before any effect that is not a copy) and `ObjectRef` `movedFrom` as the `of` of a
// `becomeCopy` ("~ becomes a copy of the exiled creature", CR 707.2, 400.7). SYNTHETIC card definitions: the copy source is valid only after a cost that exiled a permanent.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type Effect, validateCard } from '../src/index';

const DRAW: Effect = {
  kind: 'draw',
  player: { kind: 'you' },
  count: { kind: 'basePowerOf', of: { kind: 'this' } },
};
const COPY: Effect = {
  kind: 'becomeCopy',
  objects: { kind: 'this' },
  of: { kind: 'movedFrom' },
  duration: 'permanent',
};

const card = (ability: Ability) =>
  singleFace({
    name: 'SYNTHETIC Base Power',
    manaCost: ['1', 'U'],
    types: ['artifact', 'creature'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 3,
    oracleText: 'SYNTHETIC',
    abilities: [ability],
  });

describe('basePowerOf validation', () => {
  test('is valid as an amount of this creature', () => {
    expect(
      validateCard(
        card({ kind: 'triggered', trigger: { kind: 'endStep', whose: 'you' }, effect: DRAW }),
      ),
    ).toEqual([]);
  });
});

describe('becomeCopy of movedFrom validation', () => {
  const exile = {
    kind: 'exilePermanent',
    filter: { types: ['artifact'], other: true, controller: 'you' },
  } as const;
  test('is valid when the cost exiled a permanent', () => {
    expect(validateCard(card({ kind: 'activated', cost: [exile], effect: COPY }))).toEqual([]);
  });

  test('is refused when nothing was exiled or moved before it', () => {
    expect(
      validateCard(
        card({ kind: 'triggered', trigger: { kind: 'endStep', whose: 'you' }, effect: COPY }),
      ).length,
    ).toBeGreaterThan(0);
  });
});
