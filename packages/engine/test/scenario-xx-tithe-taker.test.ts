// Tithe Taker (Virtue and Valor deck, issue 139): "During your turn, spells your opponents cast cost {1} more to cast and abilities your opponents activate cost {1} more to activate
// unless they're mana abilities." and Afterlife N.
// Pins: CR 601.2f (an increase of a cost), 602.2b (the cost of an activated ability), 605.1a (a mana ability is no activated ability to tax), 604.2 (a static ability), "during your turn" (the
// turn of the controller of the permanent), CR 702.135a, 702.135b (Afterlife: when the permanent dies, N 1/1 white and black Spirit creature tokens with flying; each instance triggers
// separately). Three seats: both opponents are taxed on the controller's turn and nobody on an opponent's turn. Cards are SYNTHETIC: the AST is written by hand.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const TAKER = 'SYNTHETIC Toll Taker'; // 1/2: the tax during its controller's turn, afterlife 1
const WELL = 'SYNTHETIC Life Well'; // artifact, {1}: you gain 1 life
const BOLT = 'Lightning Bolt'; // {R}: 3 damage to any target

const taker = singleFace({
  name: TAKER,
  manaCost: ['1', 'W'],
  types: ['creature'],
  subtypes: ['Human', 'Cleric'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 1,
  toughness: 2,
  oracleText: 'SYNTHETIC',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'costIncrease',
        spells: { controller: 'opponent' },
        amount: 1,
        duringYourTurn: true,
      },
    },
    {
      kind: 'static',
      static: {
        kind: 'abilityCostIncrease',
        activators: 'opponents',
        amount: 1,
        duringYourTurn: true,
      },
    },
    { kind: 'keyword', keyword: { kind: 'afterlife', count: 1 } },
  ],
});
const well = singleFace({
  name: WELL,
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['1'] }],
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
    },
  ],
});
const CARDS: readonly CardDefinition[] = [taker, well];

describe('the synthetic cards are valid', () => {
  test.each(CARDS.map((c) => [c.name, c] as const))('%s', (_name, card) => {
    const issues = validateCard(card);
    if (issues.length > 0) throw new Error(JSON.stringify(issues));
  });
});

/** Three seats: seat 0 has the Taker; seats 1 and 2 each have `lands` Mountains, a Well, and a Bolt in hand. `active` has the turn. */
function table(lands: number, active: number): ScenarioGame {
  const b = scenario({ seats: 3 });
  for (const card of CARDS) b.define(card);
  b.seat(0)
    .battlefield(TAKER, { label: 'taker' })
    .battlefield(WELL, { label: 'well0' })
    .battlefield('Mountain', { count: lands })
    .hand(BOLT)
    .library('Island', 'Island', 'Island');
  for (const seat of [1, 2]) {
    b.seat(seat)
      .battlefield(WELL, { label: `well${seat}` })
      .battlefield('Mountain', { count: lands })
      .hand(BOLT)
      .library('Island', 'Island', 'Island');
  }
  return b.at('precombatMain', { active }).build();
}

/** Gives priority to `seat` (the seats before it pass). */
function priorityTo(g: ScenarioGame, seat: number): void {
  for (let s = g.state.turn.activeSeat; s !== seat; s = (s + 1) % 3) g.pass(s);
}

describe('"During your turn, spells your opponents cast cost {1} more to cast" with three seats', () => {
  test.each([1, 2])(
    "seat %i pays {R}{1} for Lightning Bolt on the Taker controller's turn",
    (seat) => {
      const short = table(1, 0);
      priorityTo(short, seat);
      expect(() => short.act(seat).cast(BOLT, { targets: [{ player: 0 }], pay: true })).toThrow(
        /not a legal play|cannot pay/i,
      );
      const g = table(2, 0);
      priorityTo(g, seat);
      g.act(seat).cast(BOLT, { targets: [{ player: 0 }], pay: true });
      g.passAll();
      g.expect.life(0, 37);
      g.expect.invariants();
    },
  );

  test('the controller of the Taker is not taxed on its own turn', () => {
    const g = table(1, 0);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
  });

  test.each([
    [1, 2],
    [2, 1],
  ])(
    'on the turn of seat %i nobody is taxed: seat %i casts Lightning Bolt with one Mountain',
    (active, other) => {
      const g = table(1, active);
      priorityTo(g, other);
      g.act(other).cast(BOLT, { targets: [{ player: 0 }], pay: true });
      g.passAll();
      g.expect.life(0, 37);
    },
  );
});

describe('"... and abilities your opponents activate cost {1} more to activate unless they\'re mana abilities"', () => {
  test.each([1, 2])(
    "seat %i pays {2} for a {1} ability during the Taker controller's turn",
    (seat) => {
      const short = table(1, 0);
      priorityTo(short, seat);
      expect(() => short.act(seat).activate(`well${seat}`, { pay: true })).toThrow();
      const g = table(2, 0);
      priorityTo(g, seat);
      g.act(seat).activate(`well${seat}`, { pay: true });
      g.passAll();
      g.expect.life(seat, 41);
      g.expect.invariants();
    },
  );

  test('a mana ability is not taxed: a Mountain taps for mana', () => {
    const g = table(1, 0);
    priorityTo(g, 1);
    g.act(1).tapForMana('Mountain');
  });

  test('the controller of the Taker is not taxed for its own ability', () => {
    const g = table(1, 0);
    g.act(0).activate('well0', { pay: true });
    g.passAll();
    g.expect.life(0, 41);
  });

  test("nobody is taxed on an opponent's turn", () => {
    const g = table(1, 1);
    g.act(1).activate('well1', { pay: true });
    g.passAll();
    g.expect.life(1, 41);
    const h = table(1, 1);
    priorityTo(h, 2);
    h.act(2).activate('well2', { pay: true });
    h.passAll();
    h.expect.life(2, 41);
  });

  test('two Takers add up: {1} becomes {3}', () => {
    const b = scenario({ seats: 3 });
    for (const card of CARDS) b.define(card);
    b.seat(0).battlefield(TAKER).battlefield(TAKER).library('Island', 'Island', 'Island');
    b.seat(1)
      .battlefield(WELL, { label: 'well1' })
      .battlefield('Mountain', { count: 2 })
      .library('Island', 'Island', 'Island');
    b.seat(2).library('Island', 'Island', 'Island');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.pass(0);
    expect(() => g.act(1).activate('well1', { pay: true })).toThrow();
  });
});

describe('CR 702.135a (Afterlife): when this permanent dies, create N 1/1 white and black Spirit creature tokens with flying', () => {
  test('a Taker that dies leaves one Spirit under its controller', () => {
    const g = table(1, 0);
    g.act(0).cast(BOLT, { targets: ['taker'], pay: true });
    g.passAll();
    g.expect.noObject('taker', { zone: 'battlefield' });
    g.passAll();
    const spirits = g.find({ name: 'Spirit', zone: 'battlefield' });
    expect(spirits).toHaveLength(1);
    expect(spirits[0]?.controller).toBe(0);
    g.expect.invariants();
  });
});
