// "At the beginning of your end step, each player loses 4 life unless they sacrifice a nontoken creature of their choice." (CR 118.12a, 101.4, 701.21a, 118.3): a `forEachPlayer`
// that runs as each with an `unlessPays` of "you", so every player in APNAP order decides for themselves. The card is SYNTHETIC (src/cards/fixtures/synthetic-unless-each.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const TITHE = 'SYNTHETIC Grim Tithe';
const PRESS = 'SYNTHETIC Token Press';
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

test('the cards are valid', () => {
  expect(validateCard(syntheticCard(TITHE))).toEqual([]);
  expect(validateCard(syntheticCard(PRESS))).toEqual([]);
});

describe('"each player loses 4 life unless they sacrifice a nontoken creature"', () => {
  // Seat 0 is active and owns the enchantment; each seat's creatures are given by `creatures`.
  const build = (creatures: readonly (readonly string[])[]) => {
    let b = scenario({ seats: creatures.length as 2 | 3 })
      .define(syntheticCard(TITHE))
      .define(syntheticCard(PRESS));
    creatures.forEach((cs, seat) => {
      b = b
        .seat(seat as 0 | 1 | 2)
        .library(...LIBRARY)
        .battlefield(...cs, ...(seat === 0 ? [TITHE] : []));
    });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('end');
    g.passAll();
    return g;
  };

  test('each player is asked in turn order, the controller first, and declining loses 4', () => {
    const g = build([[BEARS], [BEARS], [BEARS]]);
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.expect.pending('confirmOptional', 1);
    g.expect.life(0, 36);
    g.act(1).decline();
    g.expect.pending('confirmOptional', 2);
    g.act(2).decline();
    g.expect.life(1, 36);
    g.expect.life(2, 36);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('accepting sacrifices the creature and loses nothing; each player decides on their own', () => {
    const g = build([[BEARS], [BEARS], [BEARS]]);
    g.act(0).accept();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.act(1).decline();
    g.act(2).accept();
    g.expect.life(0, 40);
    g.expect.life(1, 36);
    g.expect.life(2, 40);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('a player with no creature is not asked and loses 4', () => {
    const g = build([[BEARS], [], [BEARS]]);
    g.act(0).accept();
    g.expect.pending('confirmOptional', 2);
    g.expect.life(1, 36);
    g.act(2).accept();
    g.expect.life(0, 40);
    g.expect.life(2, 40);
  });

  test('with several creatures the player chooses which to sacrifice', () => {
    const g = build([[BEARS, ANGEL], [], []]);
    g.act(0).accept();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents(ANGEL);
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.life(0, 40);
    g.expect.life(1, 36);
    g.expect.life(2, 36);
  });

  test('a token is not a valid choice: a player with only a token is not asked and loses 4', () => {
    const g = scenario({ seats: 2 })
      .define(syntheticCard(TITHE))
      .define(syntheticCard(PRESS))
      .seat(0)
      .library(...LIBRARY)
      .battlefield(TITHE, PRESS)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(PRESS, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Soldier', zone: 'battlefield', seat: 0 })).toHaveLength(1);
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 36);
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.expect.life(1, 40);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    expect(g.find({ name: 'Soldier', zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });

  test('a nontoken creature is offered even beside a token', () => {
    const g = scenario({ seats: 2 })
      .define(syntheticCard(TITHE))
      .define(syntheticCard(PRESS))
      .seat(0)
      .library(...LIBRARY)
      .battlefield(TITHE, PRESS, BEARS)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(PRESS, { pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.act(0).accept();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    expect(g.find({ name: 'Soldier', zone: 'battlefield', seat: 0 })).toHaveLength(1);
    g.expect.life(0, 40);
    g.expect.life(1, 36);
  });
});
