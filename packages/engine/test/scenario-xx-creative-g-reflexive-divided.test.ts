// "Whenever ~ attacks, you get {E}{E}, then you may pay eight {E}. When you do, ~ deals 8 damage divided as you choose among up to eight targets." (Creative Energy deck,
// issue 114: Blaster Hulk). A reflexive triggered ability (CR 603.12) follows the rules of a triggered ability as it is put on the stack: its targets and the division of
// its damage are chosen then (CR 603.3d, 601.2d), each target getting at least 1. A target that became illegal gets nothing and its share is lost (CR 608.2b, the ruling).
// Cards are SYNTHETIC, written here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { CardDefinition, ChosenTarget, Effect } from '../src/index';
import { validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const HULK = 'SYNTHETIC Divided Reflexive Hulk';
const BEARS = 'Grizzly Bears'; // 2/2
const BOLT = 'Lightning Bolt';
const LIBRARY = ['Mountain', 'Mountain', 'Mountain', 'Mountain'] as const;

const reflexive: Effect = {
  kind: 'reflexive',
  targets: [{ id: 't1', what: { kind: 'anyTarget' }, min: 0, max: 8, divide: { total: 8 } }],
  effect: { kind: 'dealDividedDamage', to: { kind: 'target', id: 't1' } },
  afterPayment: true,
};

const HULK_CARD: CardDefinition = singleFace({
  name: HULK,
  manaCost: ['6', 'R', 'R'],
  types: ['artifact', 'creature'],
  subtypes: ['Pirate'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 8,
  toughness: 8,
  oracleText: 'SYNTHETIC',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'gainEnergy', player: { kind: 'you' }, amount: 2 },
          { kind: 'mayPay', cost: [{ kind: 'energy', count: 8 }], effect: reflexive },
        ],
      },
    },
  ],
});

const withReflexive = (changed: Effect): CardDefinition => {
  const face = HULK_CARD.faces[0];
  const ability = face?.abilities[0];
  if (face === undefined || ability?.kind !== 'triggered') throw new Error('no trigger');
  return {
    ...HULK_CARD,
    faces: [
      {
        ...face,
        abilities: [
          {
            ...ability,
            effect: {
              kind: 'sequence',
              effects: [
                { kind: 'gainEnergy', player: { kind: 'you' }, amount: 2 },
                { kind: 'mayPay', cost: [{ kind: 'energy', count: 8 }], effect: changed },
              ],
            },
          },
        ],
      },
    ],
  };
};

describe('the card validates', () => {
  test('a reflexive ability may divide its damage among its own targets (CR 603.12, 603.3d, 601.2d)', () => {
    expect(validateCard(HULK_CARD)).toEqual([]);
  });

  test('the division and the effect that deals it go together inside the reflexive ability', () => {
    expect(
      validateCard(
        withReflexive({
          ...reflexive,
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        } as Effect),
      ).length,
    ).toBeGreaterThan(0);
    const undivided: Effect = {
      ...reflexive,
      targets: [{ id: 't1', what: { kind: 'anyTarget' }, min: 0, max: 8 }],
    } as Effect;
    expect(validateCard(withReflexive(undivided)).length).toBeGreaterThan(0);
  });
});

const table = (seats: 3 | 4, energy: number) => {
  let b = scenario({ seats })
    .define(HULK_CARD)
    .seat(0)
    .energy(energy)
    .library(...LIBRARY)
    .battlefield(HULK)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .seat(2)
    .library(...LIBRARY);
  if (seats === 4) b = b.seat(3).library(...LIBRARY);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers');
  g.act(0).attack(HULK, { player: 2 });
  return g;
};

const answer = (
  g: ScenarioGame,
  picks: readonly (readonly [{ player: number } | string, number])[],
) =>
  g.act(0).try.action({
    kind: 'chooseTargets',
    targets: picks.map(
      ([who, share]): ChosenTarget =>
        typeof who === 'string'
          ? { kind: 'object', id: g.id(who), specId: 't1', share }
          : { kind: 'player', seat: who.player as 0 | 1 | 2 | 3, specId: 't1', share },
    ),
  });

describe('"When you do, ~ deals 8 damage divided as you choose among up to eight targets"', () => {
  test.each([3, 4] as const)(
    '%i seats: two energy, eight paid; the damage is divided among a creature and two opponents as the ability goes on the stack',
    (seats) => {
      const g = table(seats, 6);
      g.passAll();
      g.act(0).accept();
      g.expect.energy(0, 0);
      g.expect.pending('targets', 0);
      expect(
        answer(g, [
          [BEARS, 2],
          [{ player: 1 }, 3],
          [{ player: 2 }, 3],
        ]).ok,
      ).toBe(true);
      g.passAll();
      g.expect.zone(BEARS, 'graveyard', { seat: 1 });
      g.expect.life(1, 37);
      g.expect.life(2, 37);
      g.expect.life(0, 40);
      g.expect.invariants();
    },
  );

  test('the shares must add up to eight and each target gets at least 1 (CR 601.2d)', () => {
    const g = table(4, 6);
    g.passAll();
    g.act(0).accept();
    expect(answer(g, [[{ player: 1 }, 7]]).ok).toBe(false);
    expect(
      answer(g, [
        [{ player: 1 }, 8],
        [{ player: 2 }, 0],
      ]).ok,
    ).toBe(false);
    expect(answer(g, [[{ player: 3 }, 8]]).ok).toBe(true);
    g.passAll();
    g.expect.life(3, 32);
  });

  test('a target that became illegal gets nothing; its share is not given to another (CR 608.2b, the ruling)', () => {
    const g = scenario({ seats: 3 })
      .define(HULK_CARD)
      .seat(0)
      .energy(6)
      .library(...LIBRARY)
      .battlefield(HULK)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, 'Mountain')
      .hand(BOLT)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(HULK, { player: 1 });
    g.passAll();
    g.act(0).accept();
    expect(
      answer(g, [
        [BEARS, 5],
        [{ player: 2 }, 3],
      ]).ok,
    ).toBe(true);
    // Seat 1 gets priority with the reflexive ability on the stack and kills its own Bears in response.
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.life(1, 40);
  });

  test('declining the payment: the energy is kept and nothing is dealt', () => {
    const g = table(3, 6);
    g.passAll();
    g.act(0).decline();
    g.expect.energy(0, 8);
    g.expect.stack([]);
    g.expect.life(1, 40);
  });

  test('with fewer than eight energy after the two gained, nothing is offered', () => {
    const g = table(3, 5);
    g.passAll();
    g.expect.energy(0, 7);
    g.expect.stack([]);
  });
});
