// Creative Energy deck, group D (issue 114): Aurora Shifter and Satya, Aetherflux Genius, read from their real Oracle text and played through applyAction.
// - "At the beginning of combat on your turn, you may pay {E}{E}. When you do, ~ becomes a copy of another target creature you control, except it has this ability and
//   \"Whenever ~ deals combat damage to a player, you get that many {E}.\"" (CR 603.12 reflexive ability; CR 707.2, 707.9b, 613.2a: a copy with exceptions, for good).
// - "Whenever ~ attacks, create a tapped and attacking token that's a copy of up to one other target nontoken creature you control. You get {E}{E}. At the beginning of the next
//   end step, sacrifice that token unless you pay an amount of {E} equal to its mana value." (CR 508.4, 707.2, 603.7c, 118.12a, 107.14, 608.2c).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';
import { read, readAll } from './parser-p5-helpers';

const AURORA = real('Aurora Shifter');
const SATYA = real('Satya, Aetherflux Genius');
const SPIDER = 'Giant Spider'; // 2/4 reach, mana value 4
const BEARS = 'Grizzly Bears'; // 2/2, mana value 2

const ENERGY_ON_DAMAGE = {
  kind: 'triggered',
  trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
  effect: { kind: 'gainEnergy', player: { kind: 'you' }, amount: { kind: 'triggerDamage' } },
};

describe('the real cards import as supported, with these nodes', () => {
  test('Aurora Shifter: a paid reflexive copy that keeps this ability and the quoted one', () => {
    expect(AURORA.faces[0]?.abilities).toMatchObject([
      ENERGY_ON_DAMAGE,
      {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'beginCombat', whose: 'you' },
        effect: {
          kind: 'mayPay',
          cost: [{ kind: 'energy', count: 2 }],
          effect: {
            kind: 'reflexive',
            afterPayment: true,
            targets: [
              {
                id: 't1',
                what: { filter: { types: ['creature'], other: true, controller: 'you' } },
              },
            ],
            effect: {
              kind: 'becomeCopy',
              objects: { kind: 'this' },
              of: { kind: 'target', id: 't1' },
              duration: 'permanent',
              abilities: [ENERGY_ON_DAMAGE],
              withThisAbility: true,
            },
          },
        },
      },
    ]);
  });

  test('Satya: a tapped and attacking token copy, two energy, and a delayed sacrifice unless the energy is paid', () => {
    const trigger = SATYA.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      targets: [
        {
          id: 't1',
          min: 0,
          max: 1,
          what: { filter: { types: ['creature'], token: false, other: true, controller: 'you' } },
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'createToken',
            token: { kind: 'copyOf', object: { kind: 'target', id: 't1' } },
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
                { kind: 'energyAmount', amount: { kind: 'manaValueOf', of: { kind: 'moved' } } },
              ],
              effect: { kind: 'sacrifice', objects: { kind: 'moved' } },
            },
          },
        ],
      },
    });
  });
});

describe('the wordings, and their near misses', () => {
  test('"tapped and attacking" before the token is the same as after the copied permanent', () => {
    const before = readAll(
      "Whenever this creature attacks, create a tapped and attacking token that's a copy of target creature you control.",
      'creature',
    ).abilities;
    const after = readAll(
      "Whenever this creature attacks, create a token that's a copy of target creature you control and that's tapped and attacking.",
      'creature',
    ).abilities;
    expect(before).toEqual(after);
  });

  test('"sacrifice it unless you pay {E}{E}" after a token is made is the energy payment', () => {
    const [ability] = readAll(
      "Whenever this creature attacks, create a token that's a copy of target creature you control. At the beginning of the next end step, sacrifice it unless you pay {E}{E}.",
      'creature',
    ).abilities;
    expect(ability).toMatchObject({
      effect: {
        effects: [
          { kind: 'createToken' },
          {
            kind: 'delayedTrigger',
            effect: { kind: 'unlessPays', cost: [{ kind: 'energy', count: 2 }] },
          },
        ],
      },
    });
  });

  test('"except it has this ability" alone keeps the resolving ability only', () => {
    const [ability] = readAll(
      'At the beginning of combat on your turn, you may pay {E}{E}. When you do, this creature becomes a copy of another target creature you control, except it has this ability.',
      'creature',
    ).abilities;
    expect(ability).toMatchObject({
      effect: { effect: { effect: { kind: 'becomeCopy', withThisAbility: true } } },
    });
    expect(JSON.stringify(ability)).not.toContain('"abilities"');
  });

  test('in an activated ability, "this ability" is the activated ability (CR 707.9b): the land that becomes a copy can do it again', () => {
    const STAGE = parsed(
      'SYNTHETIC Copy Stage',
      'Land',
      '{T}: Add {C}.\n{2}, {T}: ~ becomes a copy of target land, except it has this ability.',
      { manaCost: '', colors: [] },
    );
    const g = scenario()
      .define(STAGE)
      .seat(0)
      .library('Plains', { count: 4 })
      .battlefield(STAGE.name, 'Forest', 'Forest', 'Island')
      .seat(1)
      .library('Plains', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    const stage = g.object(STAGE.name).id;
    g.act(0).activate(STAGE.name, { ability: 1 }).targets(['Island']).pay();
    g.passAll();
    expect(g.find({ name: 'Island', zone: 'battlefield', seat: 0 }).map((o) => o.id)).toContain(
      stage,
    );
    // Untapped on its controller's next turn, the copy of the Island has the ability again.
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0 });
    g.expect.legal(0, { activate: stage, ability: 1 });
    g.expect.invariants();
  });

  test('near misses are not read', () => {
    const lines = [
      // Not after a token was made: "that token" names nothing.
      'Whenever this creature attacks, draw a card. At the beginning of the next end step, sacrifice that token unless you pay an amount of {E} equal to its mana value.',
      // Another amount.
      "Whenever this creature attacks, create a token that's a copy of target creature you control. At the beginning of the next end step, sacrifice that token unless you pay an amount of {E} equal to its power.",
      // Another exception.
      'At the beginning of combat on your turn, you may pay {E}{E}. When you do, this creature becomes a copy of another target creature you control, except it has haste and this ability.',
      // "Tapped and attacking" said twice.
      "Whenever this creature attacks, create a tapped and attacking token that's a copy of target creature you control and that's tapped and attacking.",
    ];
    for (const text of lines) {
      expect(read(text, 'creature').unparsed.length, text).toBeGreaterThan(0);
    }
  });
});

describe('Aurora Shifter, played', () => {
  const combat = (energy: number) => {
    const g = scenario({ seats: 3 })
      .define(AURORA)
      .seat(0)
      .energy(energy)
      .library('Island', { count: 6 })
      .battlefield(AURORA.name, SPIDER)
      .seat(1)
      .library('Island', { count: 6 })
      .seat(2)
      .library('Island', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('beginningOfCombat');
    return g;
  };

  test('paying {E}{E}: it becomes a copy of the creature and keeps both abilities', () => {
    const g = combat(4);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    const shifter = g.object(AURORA.name).id;
    g.expect.energy(0, 2);
    g.expect.pt(shifter, 2, 4);
    g.expect.derived(shifter, { subtypes: ['Spider'], keywords: ['reach'] });
    // The quoted ability: combat damage to a player gives that much energy.
    g.advanceTo('declareAttackers');
    g.act(0).attack(shifter, { player: 2 });
    g.advanceTo('end');
    g.expect.life(2, 38);
    g.expect.energy(0, 4);
    // This ability: at the next beginning of combat of its controller it asks again.
    g.advanceTo('beginningOfCombat', { turn: 'next' });
    g.advanceTo('beginningOfCombat', { turn: 'next' });
    g.advanceTo('beginningOfCombat', { turn: 'next' });
    g.expect.step('beginningOfCombat', { active: 0 });
    g.passAll();
    g.act(0).accept();
    g.expect.energy(0, 2);
    g.passAll();
    g.expect.invariants();
  });

  test('declining keeps it a 1/3 Shapeshifter', () => {
    const g = combat(2);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.pt(AURORA.name, 1, 3);
    g.expect.energy(0, 2);
  });
});

describe('Satya, Aetherflux Genius, played (four seats)', () => {
  const attack = (energy: number) => {
    const g = scenario({ seats: 4 })
      .define(SATYA)
      .seat(0)
      .energy(energy)
      .library('Island', { count: 6 })
      .battlefield(SATYA.name, SPIDER, BEARS)
      .seat(1)
      .library('Island', { count: 6 })
      .seat(2)
      .library('Island', { count: 6 })
      .seat(3)
      .library('Island', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(SATYA.name, { player: 1 });
    return g;
  };

  const tokensOf = (g: ReturnType<typeof attack>, name: string) =>
    g.find({ name, zone: 'battlefield', seat: 0 }).filter((o) => o.token !== null);

  test('the token copy attacks the opponent chosen for it; paying its mana value in energy keeps it', () => {
    const g = attack(2);
    g.act(0).chooseTargets(SPIDER);
    g.passAll();
    g.act(0).chooseOption('player:3');
    g.passAll();
    const [token] = tokensOf(g, SPIDER);
    const id = token?.id ?? '';
    g.expect.tapped(id, true);
    g.expect.combat({
      targets: [
        { attacker: SATYA.name, target: { player: 1 } },
        { attacker: id, target: { player: 3 } },
      ],
    });
    g.expect.energy(0, 4);
    g.advanceTo('end');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.energy(0, 0);
    expect(tokensOf(g, SPIDER)).toHaveLength(1);
    g.expect.invariants();
  });

  test('without the energy the token is sacrificed at the end step', () => {
    const g = attack(0);
    g.act(0).chooseTargets(SPIDER);
    g.passAll();
    g.act(0).chooseOption('player:2');
    g.passAll();
    g.expect.energy(0, 2);
    g.advanceTo('end');
    g.passAll();
    expect(tokensOf(g, SPIDER)).toHaveLength(0);
    g.expect.energy(0, 2);
  });

  test('a copy of a two-mana creature costs two energy to keep', () => {
    const g = attack(0);
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    g.act(0).chooseOption('player:1');
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.energy(0, 0);
    expect(tokensOf(g, BEARS)).toHaveLength(1);
  });
});
