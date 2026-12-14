// Lively Dirge: "Return up to two creature cards with total mana value 4 or less from your graveyard to the battlefield" (CR 202.3, 608.2d, 110.2a).
// The choice is `ChooseSelector.totalManaValueAtMost` with a `count` and `optional` instead of `anyNumber`. The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getLegalActions } from '../src/index';
import { scenario } from '../src/testing/index';

const BODY = (name: string, mv: number) =>
  singleFace({
    name,
    manaCost: [String(mv)],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'SYNTHETIC vanilla',
    abilities: [],
  });

const ONE_A = BODY('SYNTHETIC One A', 1);
const ONE_B = BODY('SYNTHETIC One B', 1);
const ONE_C = BODY('SYNTHETIC One C', 1);
const TWO = BODY('SYNTHETIC Two', 2);
const THREE = BODY('SYNTHETIC Three', 3);

const REANIMATE = singleFace({
  name: 'SYNTHETIC Reanimate Two',
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'SYNTHETIC: return up to two creature cards with total mana value 4 or less.',
  abilities: [],
  spell: {
    effect: {
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { zone: 'graveyard', controller: 'you', types: ['creature'] },
        count: 2,
        optional: true,
        totalManaValueAtMost: 4,
      },
      to: 'battlefield',
      controller: 'you',
    },
  },
});

function game(seats: 2 | 3) {
  let b = scenario({ seats })
    .define(ONE_A)
    .define(ONE_B)
    .define(ONE_C)
    .define(TWO)
    .define(THREE)
    .define(REANIMATE);
  b = b
    .seat(0)
    .hand(REANIMATE.name)
    .graveyard(ONE_A.name, ONE_B.name, ONE_C.name, TWO.name, THREE.name)
    .pool('B');
  for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('up to a number of cards with total mana value 4 or less', () => {
  test('the shape is a valid card', () => {
    expect(validateCard(REANIMATE)).toEqual([]);
  });

  test.each([2, 3] as const)('two cards within the total return (%i seats)', (seats) => {
    const g = game(seats);
    g.act(0).cast(REANIMATE.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(ONE_A.name, THREE.name);
    g.expect.zone(ONE_A.name, 'battlefield', { seat: 0 });
    g.expect.zone(THREE.name, 'battlefield', { seat: 0 });
    g.expect.zone(TWO.name, 'graveyard', { seat: 0 });
  });

  test('three cards are refused (the number), and so is a set above the total', () => {
    const g = game(2);
    g.act(0).cast(REANIMATE.name, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseCards(ONE_A.name, ONE_B.name, ONE_C.name)).toThrow();
    expect(() => g.act(0).chooseCards(TWO.name, THREE.name)).toThrow();
    expect(
      getLegalActions(g.state, 0).some((a) => a.kind === 'chooseCards' && a.objects.length === 0),
    ).toBe(true);
  });

  test('choosing one or none is allowed', () => {
    const g = game(2);
    g.act(0).cast(REANIMATE.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(THREE.name);
    g.expect.zone(THREE.name, 'battlefield', { seat: 0 });
    g.expect.zone(ONE_A.name, 'graveyard', { seat: 0 });
  });
});

describe('the shape is checked', () => {
  const withObjects = (extra: Record<string, unknown>) => {
    const spell = REANIMATE.faces[0]?.spell;
    const effect = spell?.effect as { objects: Record<string, unknown> } | undefined;
    const base = { ...(effect?.objects ?? {}) };
    return validateCard({
      ...REANIMATE,
      faces: [
        {
          ...REANIMATE.faces[0],
          spell: { effect: { ...effect, objects: { ...base, ...extra } } },
        },
      ],
    } as never);
  };

  test.each([
    ['no optional', { optional: undefined }],
    ['a count of zero', { count: 0 }],
    ['a count with anyNumber', { anyNumber: true }],
    ['a fraction as the count', { count: 1.5 }],
  ])('%s is refused', (_label, extra) => {
    expect(withObjects(extra)).not.toEqual([]);
  });
});
