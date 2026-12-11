// "~ costs {1} less to cast for each counter among players and permanents." (Lumbering Megasloth): a `costReduction` of the spell itself whose amount is the `sum` of an `aggregate`
// of the counters on the battlefield permanents and `countersOnPlayers`. Pins: CR 122.1 (counters of every kind, on permanents and on players: poison, energy, experience, rad),
// CR 601.2f (the cost is determined as the spell is cast, never below the colored part; the mana value stays the same). Four seats; the cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const MEGA = 'SYNTHETIC Lumbering Heap';
const BEARS = 'Grizzly Bears';

const mega = singleFace({
  name: MEGA,
  manaCost: ['8', 'G'],
  types: ['creature'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 7,
  toughness: 7,
  oracleText: 'test',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'costReduction',
        spells: { kind: 'this' },
        amount: {
          kind: 'sum',
          of: [
            { kind: 'aggregate', how: 'total', stat: 'counters', filter: {} },
            { kind: 'countersOnPlayers' },
          ],
        },
      },
    },
  ],
});

const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

/** Seat 0 holds the spell and `lands` Forests; the counters are set by `setup`. */
const table = (
  lands: number,
  setup: {
    poison?: number;
    rad?: number;
    energy?: number;
    experience?: number;
    mine?: Record<string, number>;
    theirs?: Record<string, number>;
  } = {},
) => {
  let b = scenario({ seats: 4 })
    .define(mega)
    .seat(0)
    .library(...LIBRARY)
    .hand(MEGA)
    .battlefield(...Array.from({ length: lands }, () => 'Forest'));
  if (setup.mine !== undefined) b = b.battlefield(BEARS, { counters: setup.mine });
  b = b.seat(0);
  if (setup.energy !== undefined) b = b.energy(setup.energy);
  if (setup.experience !== undefined) b = b.experience(setup.experience);
  b = b.seat(1).library(...LIBRARY);
  if (setup.poison !== undefined) b = b.poison(setup.poison);
  if (setup.theirs !== undefined) b = b.battlefield(BEARS, { counters: setup.theirs });
  b = b.seat(2).library(...LIBRARY);
  if (setup.rad !== undefined) b = b.rad(setup.rad);
  b = b.seat(3).library(...LIBRARY);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('the card is valid', () => {
  test('validates', () => {
    expect(validateCard(mega)).toEqual([]);
  });
});

describe('"for each counter among players and permanents"', () => {
  test('no counters: it costs its full {8}{G}', () => {
    table(8).expect.illegal(0, { cast: MEGA });
    table(9).expect.legal(0, { cast: MEGA });
  });

  test('counters on permanents of every controller and of every kind count', () => {
    // 2 +1/+1 on my creature and 3 charge counters on an opponent's creature: 5 less, {3}{G}.
    const g = table(4, { mine: { '+1/+1': 2 }, theirs: { charge: 3 } });
    g.expect.legal(0, { cast: MEGA });
    table(3, { mine: { '+1/+1': 2 }, theirs: { charge: 3 } }).expect.illegal(0, { cast: MEGA });
  });

  test('poison, energy, experience and rad counters on the players count too', () => {
    // poison 2 (seat 1), rad 3 (seat 2), energy 1 and experience 1 (seat 0): 7 less, {1}{G}.
    const set = { poison: 2, rad: 3, energy: 1, experience: 1 };
    table(2, set).expect.legal(0, { cast: MEGA });
    table(1, set).expect.illegal(0, { cast: MEGA });
  });

  test('both together, and it resolves: the reduction never goes below the colored mana', () => {
    // 4 on permanents + 6 on players = 10 more than the {8} generic: only {G} is left.
    const g = table(1, { mine: { '+1/+1': 4 }, poison: 3, rad: 3 });
    g.expect.legal(0, { cast: MEGA });
    g.act(0).cast(MEGA, { pay: true });
    g.passAll();
    g.expect.zone(MEGA, 'battlefield', { seat: 0 });
  });
});
