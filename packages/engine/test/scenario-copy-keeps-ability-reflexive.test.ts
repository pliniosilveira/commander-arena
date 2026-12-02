// Two primitives of the Creative Energy deck, group D, played through applyAction with SYNTHETIC cards (src/cards/fixtures helpers):
// - "You may pay {E}{E}. When you do, ~ becomes a copy of another target creature you control, except it has this ability and \"...\"" (CR 603.12: a reflexive triggered
//   ability; CR 707.9b: the exceptions are part of the copiable values; CR 707.2, 613.2a: a layer 1 effect). "This ability", said inside the reflexive ability, is the ability
//   whose resolution created it, so the copy keeps the whole "At the beginning of combat ..." ability.
// - "At the beginning of the next end step, sacrifice that token unless you pay an amount of {E} equal to its mana value" (CR 603.7c: the delayed ability is about the token the
//   effect before it made; CR 118.12a, 107.14: the controller may pay the energy, worked out as the ability resolves, CR 608.2c).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability, CardDefinition, Effect } from '../src/index';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SHIFTER = 'SYNTHETIC Reflexive Shifter';
const COPIER = 'SYNTHETIC Energy Token Copier';
const SPIDER = 'Giant Spider'; // 2/4 reach, mana value 4
const BEARS = 'Grizzly Bears'; // 2/2, mana value 2

const ENERGY_ON_DAMAGE: Ability = {
  kind: 'triggered',
  trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
  effect: { kind: 'gainEnergy', player: { kind: 'you' }, amount: { kind: 'triggerDamage' } },
};

const shifterCopy: Effect = {
  kind: 'becomeCopy',
  objects: { kind: 'this' },
  of: { kind: 'target', id: 't1' },
  duration: 'permanent',
  abilities: [ENERGY_ON_DAMAGE],
  withThisAbility: true,
};

const SHIFTER_CARD: CardDefinition = singleFace({
  name: SHIFTER,
  manaCost: ['1', 'U'],
  types: ['creature'],
  subtypes: ['Shapeshifter'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 1,
  toughness: 3,
  oracleText: 'SYNTHETIC',
  abilities: [
    ENERGY_ON_DAMAGE,
    {
      kind: 'triggered',
      trigger: { kind: 'step', step: 'beginCombat', whose: 'you' },
      effect: {
        kind: 'mayPay',
        cost: [{ kind: 'energy', count: 2 }],
        effect: {
          kind: 'reflexive',
          targets: [
            {
              id: 't1',
              what: {
                kind: 'object',
                filter: {
                  zone: 'battlefield',
                  types: ['creature'],
                  other: true,
                  controller: 'you',
                },
              },
            },
          ],
          effect: shifterCopy,
          afterPayment: true,
        },
      },
    },
  ],
});

const COPIER_CARD: CardDefinition = singleFace({
  name: COPIER,
  manaCost: ['1', 'U', 'R', 'W'],
  supertypes: ['legendary'],
  types: ['creature'],
  subtypes: ['Human', 'Artificer'],
  colors: ['U', 'R', 'W'],
  colorIdentity: ['U', 'R', 'W'],
  power: 3,
  toughness: 5,
  oracleText: 'SYNTHETIC',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'battlefield',
              types: ['creature'],
              token: false,
              other: true,
              controller: 'you',
            },
          },
          min: 0,
          max: 1,
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'createToken',
            token: { kind: 'copyOf', object: { kind: 'target', id: 't1' } },
            count: 1,
            tapped: true,
          },
          { kind: 'enterAttacking', objects: { kind: 'moved' } },
          { kind: 'gainEnergy', player: { kind: 'you' }, amount: 2 },
          {
            kind: 'delayedTrigger',
            at: { step: 'endStep', whose: 'each' },
            effect: {
              kind: 'unlessPays',
              player: { kind: 'you' },
              cost: [
                {
                  kind: 'energyAmount',
                  amount: { kind: 'manaValueOf', of: { kind: 'moved' } },
                },
              ],
              effect: { kind: 'sacrifice', objects: { kind: 'moved' } },
            },
          },
        ],
      },
    },
  ],
});

describe('the cards validate', () => {
  test('a reflexive copy that keeps this ability, and a delayed energy payment worked out from the token', () => {
    expect(validateCard(SHIFTER_CARD)).toEqual([]);
    expect(validateCard(COPIER_CARD)).toEqual([]);
  });
});

describe('"When you do, ~ becomes a copy ..., except it has this ability" (CR 603.12, 707.9b)', () => {
  const combat = (energy: number) => {
    const g = scenario({ seats: 3 })
      .define(SHIFTER_CARD)
      .seat(0)
      .energy(energy)
      .library('Island', { count: 6 })
      .battlefield(SHIFTER, SPIDER)
      .seat(1)
      .library('Island', { count: 6 })
      .seat(2)
      .library('Island', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('beginningOfCombat');
    return g;
  };

  test('paying: the reflexive ability makes it a copy of the target with the quoted ability and the beginning of combat ability', () => {
    const g = combat(3);
    g.passAll();
    g.act(0).accept();
    g.expect.energy(0, 1);
    g.passAll();
    const shifter = g.object(SHIFTER);
    const copies = g.find({ name: SPIDER, zone: 'battlefield', seat: 0 });
    expect(copies).toHaveLength(2);
    expect(copies.map((o) => o.id)).toContain(shifter.id);
    g.expect.pt(shifter.id, 2, 4);
    g.expect.derived(shifter.id, {
      types: ['creature'],
      subtypes: ['Spider'],
      keywords: ['reach'],
    });
    g.expect.invariants();
  });

  test('the copy keeps the whole ability: next turn it triggers again and can pay again', () => {
    const g = combat(4);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    const shifter = g.object(SHIFTER).id;
    g.expect.energy(0, 2);
    g.advanceTo('beginningOfCombat', { turn: 'next' });
    g.advanceTo('beginningOfCombat', { turn: 'next' });
    g.advanceTo('beginningOfCombat', { turn: 'next' });
    g.expect.step('beginningOfCombat', { active: 0 });
    g.passAll();
    g.act(0).accept();
    g.expect.energy(0, 0);
    g.passAll();
    g.expect.pt(shifter, 2, 4);
    g.expect.invariants();
  });

  test('the quoted ability is the copy’s: combat damage to a player gives that much energy', () => {
    const g = combat(2);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    const shifter = g.object(SHIFTER).id;
    g.expect.energy(0, 0);
    g.advanceTo('declareAttackers');
    g.act(0).attack(shifter, { player: 1 });
    g.passAll();
    g.advanceTo('end');
    g.expect.energy(0, 2);
    g.expect.life(1, 38);
  });

  test('declining: nothing is paid and it stays as it is', () => {
    const g = combat(2);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.energy(0, 2);
    g.expect.pt(SHIFTER, 1, 3);
  });

  test('with less energy than it asks, nothing is offered', () => {
    const g = combat(1);
    g.passAll();
    g.expect.energy(0, 1);
    g.expect.pt(SHIFTER, 1, 3);
    g.expect.stack([]);
  });
});

describe('"sacrifice that token unless you pay an amount of {E} equal to its mana value" (CR 603.7c, 118.12a, 608.2c)', () => {
  const attack = (energy: number) => {
    const g = scenario({ seats: 4 })
      .define(COPIER_CARD)
      .seat(0)
      .energy(energy)
      .library('Island', { count: 6 })
      .battlefield(COPIER, SPIDER, BEARS)
      .seat(1)
      .library('Island', { count: 6 })
      .seat(2)
      .library('Island', { count: 6 })
      .seat(3)
      .library('Island', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(COPIER, { player: 2 });
    return g;
  };

  const spiderTokens = (g: ReturnType<typeof attack>) =>
    g.find({ name: SPIDER, zone: 'battlefield', seat: 0 }).filter((o) => o.token !== null);

  /** The trigger targets `card`; its token copy attacks seat 3, not the player the copier attacks (CR 508.4: its controller chooses). */
  const made = (g: ReturnType<typeof attack>, card: string) => {
    g.act(0).chooseTargets(card);
    g.passAll();
    g.act(0).chooseOption('player:3');
    g.passAll();
  };

  test('the token copy enters tapped and attacking the opponent its controller chooses, and two energy are got', () => {
    const g = attack(0);
    made(g, SPIDER);
    const [token] = spiderTokens(g);
    expect(token).toBeDefined();
    const id = token?.id ?? '';
    g.expect.tapped(id, true);
    g.expect.combat({
      attackers: [COPIER, id],
      targets: [
        { attacker: COPIER, target: { player: 2 } },
        { attacker: id, target: { player: 3 } },
      ],
    });
    g.expect.energy(0, 2);
    g.expect.invariants();
  });

  test('at the end step, paying its mana value in energy keeps the token', () => {
    const g = attack(3);
    made(g, SPIDER);
    g.expect.energy(0, 5);
    g.advanceTo('end');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.energy(0, 1);
    expect(spiderTokens(g)).toHaveLength(1);
    g.expect.invariants();
  });

  test('declining: the token is sacrificed and the energy stays', () => {
    const g = attack(3);
    made(g, SPIDER);
    g.advanceTo('end');
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.energy(0, 5);
    expect(spiderTokens(g)).toHaveLength(0);
  });

  test('with less energy than the mana value, nothing is asked and the token is sacrificed', () => {
    const g = attack(0);
    made(g, SPIDER);
    g.expect.energy(0, 2);
    g.advanceTo('end');
    g.passAll();
    g.expect.energy(0, 2);
    expect(spiderTokens(g)).toHaveLength(0);
  });

  test('the amount is the mana value of the copied creature: a copy of a 2-mana creature costs two', () => {
    const g = attack(0);
    made(g, BEARS);
    g.advanceTo('end');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.energy(0, 0);
    expect(
      g.find({ name: BEARS, zone: 'battlefield', seat: 0 }).filter((o) => o.token !== null),
    ).toHaveLength(1);
  });
});
