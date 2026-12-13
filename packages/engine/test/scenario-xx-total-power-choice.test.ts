// Moorland Rescuer: "When this creature dies, return any number of other creature cards with total power X or less from your graveyard to the battlefield, where X is this
// creature's power. Exile this card." (CR 208.1, 608.2d, 608.2h, 400.7, 603.10a). The choice is the engine's `ChooseSelector.totalPowerAtMost`, an amount read as the choice begins.
// The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getLegalActions } from '../src/index';
import { scenario } from '../src/testing/index';

const BODY = (name: string, power: number) =>
  singleFace({
    name,
    manaCost: ['1'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power,
    toughness: 1,
    oracleText: 'SYNTHETIC vanilla',
    abilities: [],
  });

const ONE = BODY('SYNTHETIC One', 1);
const TWO = BODY('SYNTHETIC Two', 2);
const THREE = BODY('SYNTHETIC Three', 3);
const SIX = BODY('SYNTHETIC Six', 6);
const FOUR_OTHER = BODY('SYNTHETIC Other Four', 4);

const RESCUER = singleFace({
  name: 'SYNTHETIC Rescuer',
  manaCost: ['5', 'W'],
  types: ['creature'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 4,
  toughness: 4,
  oracleText:
    'SYNTHETIC: when this dies, return any number of other creature cards with total power X or less (X is its power). Exile this card.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'moveToZone',
            objects: {
              kind: 'choose',
              filter: { zone: 'graveyard', controller: 'you', types: ['creature'], other: true },
              anyNumber: true,
              optional: true,
              totalPowerAtMost: { kind: 'powerOf', of: { kind: 'this' } },
            },
            to: 'battlefield',
            controller: 'you',
          },
          { kind: 'exile', objects: { kind: 'thisCard' } },
        ],
      },
    },
  ],
});

function game(seats: 2 | 3, rescuerCounters = 0) {
  let b = scenario({ seats })
    .define(ONE)
    .define(TWO)
    .define(THREE)
    .define(SIX)
    .define(FOUR_OTHER)
    .define(RESCUER);
  b = b
    .seat(0)
    .hand('Murder')
    .battlefield('Swamp', { count: 3 })
    .battlefield(
      RESCUER.name,
      rescuerCounters > 0 ? { counters: { '+1/+1': rescuerCounters } } : {},
    )
    .graveyard(ONE.name, TWO.name, THREE.name, SIX.name, FOUR_OTHER.name);
  for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2);
  return b.at('precombatMain', { active: 0 }).build();
}

function kill(g: ReturnType<typeof game>) {
  g.act(0).cast('Murder', { targets: [{ name: RESCUER.name, seat: 0 }], pay: true });
  g.passAll();
  g.passAll();
}

describe('any number of other creature cards with total power X or less', () => {
  test.each([2, 3] as const)('cards within the dying creature power return (%i seats)', (seats) => {
    const g = game(seats);
    kill(g);
    g.act(0).chooseCards(ONE.name, THREE.name);
    g.expect.zone(ONE.name, 'battlefield', { seat: 0 });
    g.expect.zone(THREE.name, 'battlefield', { seat: 0 });
    g.expect.zone(TWO.name, 'graveyard', { seat: 0 });
    // The card that died is exiled afterwards, and was not offered.
    expect(g.find({ name: RESCUER.name, zone: 'exile' })).toHaveLength(1);
    expect(g.find({ name: RESCUER.name, zone: 'graveyard' })).toHaveLength(0);
    g.expect.invariants();
  });

  test('a set above the total is refused; a card with too much power and the dying creature are not offered', () => {
    const g = game(2);
    kill(g);
    expect(() => g.act(0).chooseCards(TWO.name, THREE.name)).toThrow();
    expect(() => g.act(0).chooseCards(SIX.name)).toThrow();
    expect(() => g.act(0).chooseCards(RESCUER.name)).toThrow();
    expect(
      getLegalActions(g.state, 0).some((a) => a.kind === 'chooseCards' && a.objects.length === 0),
    ).toBe(true);
    g.act(0).chooseCards(FOUR_OTHER.name);
    g.expect.zone(FOUR_OTHER.name, 'battlefield', { seat: 0 });
  });

  test('X is the power the creature last had on the battlefield, counters included (CR 608.2h)', () => {
    const g = game(2, 2);
    kill(g);
    g.act(0).chooseCards(SIX.name);
    g.expect.zone(SIX.name, 'battlefield', { seat: 0 });
  });

  test('choosing none is allowed, and the dying creature is still exiled', () => {
    const g = game(2);
    kill(g);
    g.act(0).chooseCards();
    g.expect.zone(ONE.name, 'graveyard', { seat: 0 });
    expect(g.find({ name: RESCUER.name, zone: 'exile' })).toHaveLength(1);
  });
});
