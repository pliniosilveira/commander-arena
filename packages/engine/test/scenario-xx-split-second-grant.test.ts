// Samut, Tyrant of Naktamun: "Instant and sorcery spells you control have split second." (`grantKeywordToSpells` of `splitSecond` with `controlled`).
// Pins: CR 702.61a (while a spell with split second is on the stack, players can't cast spells or activate abilities that aren't mana abilities), CR 702.61b (mana abilities still work),
// CR 613.1f and 604.2 (a static ability of a permanent gives the keyword to the spells it names), "you control" (the spells of an opponent and a creature spell get nothing, with three
// seats), CR 707.10 (a copy of a spell is a spell its controller controls, so it has split second too, though it was not cast).
// Cards: the SYNTHETIC "Tyrant", SYNTHETIC Plain Instant ({U}), SYNTHETIC Blue Bears ({U}) and SYNTHETIC Pinging Rod of this file, SYNTHETIC Twin Spell
// (src/cards/fixtures/synthetic-copies.ts) and the basic lands.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const TYRANT = 'SYNTHETIC Hushing Tyrant';
const INSTANT = 'SYNTHETIC Plain Instant';
const BEARS = 'SYNTHETIC Blue Bears';
const ROD = 'SYNTHETIC Pinging Rod';
const TWIN = 'SYNTHETIC Twin Spell';
const LIBRARY = Array.from({ length: 10 }, () => 'Island');
/** The engine's refusal of the action, not a test reference that names no card. */
const REFUSED = /engine rejected|cannot|not legal|no legal/i;

const tyrant = singleFaceCard({
  name: TYRANT,
  manaCost: ['1', 'U'],
  types: ['creature'],
  subtypes: ['Human', 'Wizard'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 2,
  toughness: 1,
  oracleText: 'Instant and sorcery spells you control have split second.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'grantKeywordToSpells',
        what: {
          controller: 'you',
          anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
        },
        keyword: { kind: 'splitSecond' },
        controlled: true,
      },
    },
  ],
});

const instant = singleFaceCard({
  name: INSTANT,
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC: you gain 1 life.',
  abilities: [],
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
});

const bears = singleFaceCard({
  name: BEARS,
  manaCost: ['U'],
  types: ['creature'],
  subtypes: ['Bear'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 2,
  toughness: 2,
  oracleText: 'Flash',
  abilities: [{ kind: 'keyword', keyword: { kind: 'flash' } }],
});

const rod = singleFaceCard({
  name: ROD,
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: '{1}, {T}: ~ deals 1 damage to target player.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['1'] }, { kind: 'tap' }],
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
    },
  ],
});

/** Seat 0 (active) has the Tyrant; every seat has an instant, the Bears, a Rod and three Islands. */
function board() {
  let b = scenario({ seats: 3 })
    .define(tyrant)
    .define(instant)
    .define(bears)
    .define(rod)
    .define(syntheticCard(TWIN));
  for (const seat of [0, 1, 2] as const) {
    b = b
      .seat(seat)
      .library(...LIBRARY)
      .hand(INSTANT, BEARS, TWIN)
      .battlefield(ROD, 'Island', 'Island', 'Island');
  }
  return b.seat(0).battlefield(TYRANT).at('precombatMain', { active: 0 }).build();
}

test('the card is valid', () => {
  expect(validateCard(tyrant)).toEqual([]);
  expect(
    validateCard({
      ...tyrant,
      faces: [
        {
          ...tyrant.faces[0],
          abilities: [
            {
              kind: 'static',
              static: {
                kind: 'grantKeywordToSpells',
                what: { controller: 'you' },
                keyword: { kind: 'convoke' },
                controlled: true,
              },
            },
          ],
        },
      ],
    } as never).length,
  ).toBeGreaterThan(0);
});

describe('"Instant and sorcery spells you control have split second." (CR 702.61a)', () => {
  test('while its instant is on the stack, no other player can cast a spell or activate a non-mana ability', () => {
    const g = board();
    g.act(0).cast({ name: INSTANT, seat: 0, zone: 'hand' }, { pay: true });
    g.act(0).pass();
    const mine = (name: string) => ({ name, seat: 1 as const, zone: 'hand' as const });
    expect(() => g.act(1).cast(mine(INSTANT), { pay: true })).toThrow(REFUSED);
    expect(() => g.act(1).cast(mine(BEARS), { pay: true })).toThrow(REFUSED);
    expect(() =>
      g.act(1).activate({ name: ROD, seat: 1 }, { targets: [{ player: 0 }], pay: true }),
    ).toThrow(REFUSED);
    // CR 702.61b: a mana ability is still activated.
    g.act(1).tapForMana({ name: 'Island', seat: 1, nth: 0 });
    g.passAll();
    g.expect.life(0, 41);
    g.expect.invariants();
  });

  test('once the spell has left the stack, players may act again', () => {
    const g = board();
    g.act(0).cast({ name: INSTANT, seat: 0, zone: 'hand' }, { pay: true });
    g.passAll();
    g.act(0).pass();
    g.act(1).cast({ name: INSTANT, seat: 1, zone: 'hand' }, { pay: true });
    g.passAll();
    g.expect.life(1, 41);
  });

  test("a creature spell of its controller and an opponent's instant get nothing, with three seats", () => {
    const g = board();
    g.act(0).cast({ name: BEARS, seat: 0, zone: 'hand' }, { pay: true });
    g.act(0).pass();
    g.act(1).cast({ name: INSTANT, seat: 1, zone: 'hand' }, { pay: true });
    g.act(1).pass();
    // Seat 1's instant has no split second: seat 2 may still respond.
    g.act(2).cast({ name: INSTANT, seat: 2, zone: 'hand' }, { pay: true });
    g.passAll();
    g.expect.life(2, 41);
  });

  test("a copy of a spell, controlled by the Tyrant's controller, has split second too (CR 707.10)", () => {
    const g = board();
    g.act(0).pass();
    g.act(1).cast({ name: INSTANT, seat: 1, zone: 'hand' }, { pay: true });
    g.act(1).pass();
    g.act(2).pass();
    // Seat 0 copies seat 1's instant; the Twin Spell itself has split second while it is on the stack.
    g.act(0).cast(
      { name: TWIN, seat: 0, zone: 'hand' },
      {
        targets: [{ name: INSTANT, zone: 'stack' }],
        pay: true,
      },
    );
    g.act(0).pass();
    expect(() => g.act(1).cast({ name: BEARS, seat: 1, zone: 'hand' }, { pay: true })).toThrow(
      REFUSED,
    );
    g.act(1).pass();
    g.act(2).pass();
    // Now the stack holds the copy (seat 0's) above seat 1's instant: the copy alone stops the others.
    g.expect.stack([INSTANT, INSTANT]);
    g.act(0).pass();
    expect(() => g.act(1).cast({ name: BEARS, seat: 1, zone: 'hand' }, { pay: true })).toThrow(
      REFUSED,
    );
    g.passAll();
    g.expect.life(0, 41);
    g.expect.life(1, 41);
  });
});
