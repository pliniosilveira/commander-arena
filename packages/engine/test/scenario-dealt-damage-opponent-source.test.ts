// "Whenever a source an opponent controls deals damage to ~, that source's controller loses that much life unless they sacrifice that many permanents of their choice." (Archfiend of
// Spite): the `dealtDamage` trigger with `sourceController: 'opponent'`, and an `unlessPays` whose cost is a `sacrifice` with `countAmount` `triggerDamage`.
// Pins: CR 120.3 and 603.2 (one trigger for each source that damages the creature, for damage that kills it too), CR 603.2c, CR 113.7a (the player is the controller of the source), CR 118.12a
// (the player either sacrifices all of them or loses the life: no mix, and they may refuse), CR 118.3 (a player who controls too few permanents cannot pay and loses the life without being
// asked), CR 701.21a (the permanents are of the payer's choice), CR 608.2c (the amount is read as the ability resolves). Games of 2, 3 and 4 seats: the source of one opponent makes only that
// opponent pay, a source of the controller of the ability does not trigger it. The card is SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { isFeatureSupported } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { choosePermanentDecision } from './pending-helpers';

const DEMON = 'SYNTHETIC Spite Demon';
const BOLT = 'Lightning Bolt'; // {R} instant, 3 damage to any target
const BEARS = 'Grizzly Bears';

const demon = (toughness = 6, extra: Partial<Parameters<typeof singleFace>[0]> = {}) =>
  singleFace({
    name: DEMON,
    manaCost: ['5', 'B', 'B'],
    types: ['creature'],
    subtypes: ['Demon'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 6,
    toughness,
    oracleText: 'test',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'dealtDamage', what: { kind: 'this' }, sourceController: 'opponent' },
        effect: {
          kind: 'unlessPays',
          player: { kind: 'triggerPlayer' },
          cost: [{ kind: 'sacrifice', what: {}, countAmount: { kind: 'triggerDamage' } }],
          effect: {
            kind: 'loseLife',
            player: { kind: 'triggerPlayer' },
            amount: { kind: 'triggerDamage' },
          },
        },
      },
    ],
    ...extra,
  });

const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

/** Seat 0 controls the Demon; every other seat has a Bolt and `permanents` permanents (the first is a Mountain). */
const table = (seats: 2 | 3 | 4, permanents: number, toughness = 6): ScenarioGame => {
  let b = scenario({ seats })
    .define(demon(toughness))
    .seat(0)
    .library(...LIBRARY);
  b = b.battlefield(DEMON, 'Mountain').hand(BOLT);
  for (let seat = 1; seat < seats; seat += 1) {
    const lands = Array.from({ length: Math.max(0, permanents - 1) }, () => 'Plains');
    b = b
      .seat(seat as 1 | 2 | 3)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain', ...lands);
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

/** `seat` casts a Bolt at the Demon and it resolves: the trigger of the damage is on the stack or already resolved. */
const bolt = (g: ScenarioGame, seat: 0 | 1 | 2 | 3): void => {
  for (let k = 0; k < seat; k += 1) g.act(k as 0 | 1 | 2 | 3).pass();
  g.act(seat).cast(BOLT, { targets: [DEMON], pay: true });
  g.passAll();
};

describe('the card is valid and the features are supported', () => {
  test('valid', () => {
    expect(validateCard(demon())).toEqual([]);
  });
  test('features', () => {
    expect(isFeatureSupported('trigger:dealtDamageOpponentSource')).toBe(true);
    expect(isFeatureSupported('ability:unlessSacrificeAmount')).toBe(true);
  });
});

describe('"unless they sacrifice that many permanents of their choice" (CR 118.12a, 701.21a, 118.3)', () => {
  test('the opponent declines: they lose that much life and keep every permanent', () => {
    const g = table(2, 5);
    bolt(g, 1);
    g.expect.pending('confirmOptional', 1);
    g.act(1).decline();
    g.expect.life(1, 37);
    g.expect.life(0, 40);
    expect(
      Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.owner === 1),
    ).toHaveLength(5);
    g.expect.invariants();
  });

  test('the opponent accepts: they choose that many permanents, which are sacrificed, and lose no life', () => {
    const g = table(2, 5);
    bolt(g, 1);
    g.act(1).accept();
    const d = choosePermanentDecision(g);
    expect([d.min, d.max]).toEqual([3, 3]);
    g.act(1).choosePermanents('Plains[0]', 'Plains[1]', 'Plains[2]');
    g.expect.life(1, 40);
    const left = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.owner === 1,
    );
    expect(left).toHaveLength(2);
    g.expect.invariants();
  });

  test('with exactly that many permanents they are all sacrificed without a choice', () => {
    const g = table(2, 3);
    bolt(g, 1);
    g.act(1).accept();
    g.expect.life(1, 40);
    expect(
      Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.owner === 1),
    ).toHaveLength(0);
  });

  test('with fewer permanents than the damage they cannot pay: they are not asked and lose the life', () => {
    const g = table(2, 2);
    bolt(g, 1);
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.life(1, 37);
    expect(
      Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.owner === 1),
    ).toHaveLength(2);
  });

  test('it triggers for damage that kills the creature too', () => {
    const g = table(2, 5, 3);
    bolt(g, 1);
    g.expect.zone(DEMON, 'graveyard');
    g.expect.pending('confirmOptional', 1);
    g.act(1).decline();
    g.expect.life(1, 37);
  });
});

describe('"a source an opponent controls" with more than one opponent (CR 102.2, 603.2)', () => {
  test('a source of the controller of the ability does not trigger it', () => {
    const g = table(3, 5);
    bolt(g, 0);
    g.expect.life(0, 40);
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.invariants();
  });

  test.each([3, 4] as const)('with %i seats only the controller of the source pays', (seats) => {
    const g = table(seats, 5);
    bolt(g, 2);
    g.expect.pending('confirmOptional', 2);
    g.act(2).decline();
    g.expect.life(2, 37);
    g.expect.life(1, 40);
    g.expect.life(0, 40);
    if (seats === 4) g.expect.life(3, 40);
    g.expect.invariants();
  });

  test('each opponent who damages it pays for their own damage', () => {
    const g = table(3, 5);
    bolt(g, 1);
    g.act(1).decline();
    bolt(g, 2);
    g.act(2).decline();
    g.expect.life(1, 37);
    g.expect.life(2, 37);
  });
});

describe('the amount is the damage that was dealt', () => {
  test('combat damage of an opponent creature that the Demon blocks', () => {
    let b = scenario({ seats: 2 }).define(demon()).seat(0).battlefield(DEMON);
    b = b.seat(1).battlefield(BEARS, 'Plains', 'Plains', 'Plains');
    const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
    g.advanceTo('declareAttackers');
    g.act(1).attack([BEARS], { player: 0 });
    g.advanceTo('declareBlockers');
    g.act(0).declareBlockers([{ blocker: DEMON, attacker: BEARS }]);
    g.advanceTo('combatDamage');
    g.passAll();
    // 2 damage from the Bears: sacrifice 2 permanents or lose 2 life.
    g.expect.pending('confirmOptional', 1);
    g.act(1).decline();
    g.expect.life(1, 38);
  });
});

describe('validation', () => {
  const withCost = (cost: object, effect: Partial<object> = {}) =>
    demon(6, {
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'dealtDamage', what: { kind: 'this' } },
          effect: {
            kind: 'unlessPays',
            player: { kind: 'triggerPlayer' },
            cost: [cost],
            effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
            ...effect,
          },
        },
      ],
    } as never) as CardDefinition;

  test('an amount of permanents only reads the damage of the trigger', () => {
    expect(
      validateCard(
        withCost({ kind: 'sacrifice', what: {}, countAmount: { kind: 'triggerDamage' } }),
      ),
    ).toEqual([]);
    expect(
      validateCard(withCost({ kind: 'sacrifice', what: {}, countAmount: 2 })).length,
    ).toBeGreaterThan(0);
  });

  test('it does not go with another count, nor the permanent itself', () => {
    const amount = { kind: 'triggerDamage' } as const;
    for (const extra of [{ count: 2 }, { countX: true }, { anyNumber: true }]) {
      expect(
        validateCard(withCost({ kind: 'sacrifice', what: {}, countAmount: amount, ...extra }))
          .length,
      ).toBeGreaterThan(0);
    }
    expect(
      validateCard(withCost({ kind: 'sacrifice', what: { kind: 'this' }, countAmount: amount }))
        .length,
    ).toBeGreaterThan(0);
  });

  test('the damage must be the trigger of the ability', () => {
    const card = singleFace({
      name: 'SYNTHETIC No Damage',
      manaCost: ['B'],
      types: ['creature'],
      colors: ['B'],
      colorIdentity: ['B'],
      power: 1,
      toughness: 1,
      oracleText: 'test',
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'dies', what: { kind: 'this' } },
          effect: {
            kind: 'unlessPays',
            player: { kind: 'you' },
            cost: [{ kind: 'sacrifice', what: {}, countAmount: { kind: 'triggerDamage' } }],
            effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
          },
        },
      ],
    });
    expect(validateCard(card).length).toBeGreaterThan(0);
  });

  test('an amount of permanents is not read in a "you may pay"', () => {
    const card = demon(6, {
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'dealtDamage', what: { kind: 'this' } },
          effect: {
            kind: 'mayPay',
            cost: [{ kind: 'sacrifice', what: {}, countAmount: { kind: 'triggerDamage' } }],
            effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
          },
        },
      ],
    } as never);
    expect(validateCard(card).length).toBeGreaterThan(0);
  });

  test('sourceController is the opponent only', () => {
    const card = demon(6, {
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'dealtDamage', what: { kind: 'this' }, sourceController: 'you' },
          effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
        },
      ],
    } as never);
    expect(validateCard(card).length).toBeGreaterThan(0);
  });
});
