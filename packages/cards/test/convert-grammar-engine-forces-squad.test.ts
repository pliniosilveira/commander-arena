// The Forces of the Imperium deck, group K: the six real Squad cards (CR 702.157a) go through the
// grammar with no override and are played through applyAction, so the nodes the parser writes for
// the real text are what the engine runs. Squad itself is pinned in
// packages/engine/test/scenario-xx-squad.test.ts; here each card's other lines run with it.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const LIB = Array.from({ length: 12 }, () => 'Mountain');

const ARCO = 'Arco-Flagellant';
const INFILTRATOR = 'Sicarian Infiltrator';
const DEVASTATOR = 'Space Marine Devastator';
const GUARD = 'Ultramarines Honour Guard';
const SUPPRESSOR = 'Vanguard Suppressor';
const ZEPHYRIM = 'Zephyrim';

describe('the six Squad cards parse as supported with a squad keyword', () => {
  for (const name of [ARCO, INFILTRATOR, DEVASTATOR, GUARD, SUPPRESSOR, ZEPHYRIM]) {
    test(name, () => {
      const def = real(name);
      expect(def.faces[0]?.abilities).toContainEqual(
        expect.objectContaining({
          kind: 'keyword',
          keyword: expect.objectContaining({ kind: 'squad' }),
        }),
      );
    });
  }
});

describe('Arco-Flagellant', () => {
  const arco = real(ARCO);

  test('with squad {2} paid once, a token copy enters', () => {
    const g = scenario()
      .define(arco)
      .seat(0)
      .library(...LIB)
      .hand(ARCO)
      .battlefield('Swamp', { count: 5 })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(ARCO, { squads: 1 });
    g.act(0).payAuto();
    g.passAll();
    expect(g.find({ name: ARCO, zone: 'battlefield' })).toHaveLength(2);
  });

  test("can't block (the original and a token copy alike)", () => {
    const g = scenario()
      .define(arco)
      .seat(0)
      .library(...LIB)
      .battlefield(ARCO, ARCO, 'Grizzly Bears')
      .seat(1)
      .library(...LIB)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).attack('Grizzly Bears', { player: 0 });
    g.advanceTo('declareBlockers');
    g.expect.illegal(0, {
      declareBlockers: [{ blocker: `${ARCO}[0]`, attacker: { name: 'Grizzly Bears', seat: 1 } }],
    });
    g.expect.illegal(0, {
      declareBlockers: [{ blocker: `${ARCO}[1]`, attacker: { name: 'Grizzly Bears', seat: 1 } }],
    });
    g.expect.legal(0, {
      declareBlockers: [
        {
          blocker: { name: 'Grizzly Bears', seat: 0 },
          attacker: { name: 'Grizzly Bears', seat: 1 },
        },
      ],
    });
  });

  test('Endurant: pay 3 life, gains indestructible until end of turn', () => {
    const g = scenario()
      .define(arco)
      .seat(0)
      .library(...LIB)
      .battlefield(ARCO)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.life(0, 40);
    g.act(0).activate(ARCO);
    g.passAll();
    g.expect.life(0, 37);
    g.expect.derived(ARCO, { keywords: ['squad', 'indestructible'] });
  });
});

describe('Sicarian Infiltrator', () => {
  const def = real(INFILTRATOR);
  test('flash, and every copy draws a card as it enters', () => {
    const g = scenario()
      .define(def)
      .seat(0)
      .library(...LIB)
      .hand(INFILTRATOR)
      .battlefield('Island', { count: 5 })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.derived(INFILTRATOR, { keywords: ['flash', 'squad'] });
    g.act(0).cast(INFILTRATOR, { squads: 1 });
    g.act(0).payAuto();
    g.passAll();
    // Squad and Benediction of the Omnissiah both trigger as the original enters (CR 603.3b).
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    expect(g.find({ name: INFILTRATOR, zone: 'battlefield' })).toHaveLength(2);
    // The original and the token copy each draw one.
    g.expect.handSize(0, 2);
  });
});

describe('Space Marine Devastator', () => {
  const def = real(DEVASTATOR);
  test('each copy destroys up to one target artifact or enchantment as it enters', () => {
    const g = scenario()
      .define(def)
      .seat(0)
      .library(...LIB)
      .hand(DEVASTATOR)
      .battlefield('Plains', { count: 6 })
      .seat(1)
      .library(...LIB)
      .battlefield('Sol Ring', 'SYNTHETIC Plain Enchantment')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(DEVASTATOR, { squads: 1 });
    g.act(0).payAuto();
    g.passAll();
    g.act(0).orderTriggers(0, 1);
    g.act(0).chooseTargets('Sol Ring');
    g.passAll();
    // The token copy enters and has its own Grav-cannon trigger.
    expect(g.find({ name: DEVASTATOR, zone: 'battlefield' })).toHaveLength(2);
    g.act(0).chooseTargets('SYNTHETIC Plain Enchantment');
    g.passAll();
    g.expect.zone('Sol Ring', 'graveyard');
    g.expect.zone('SYNTHETIC Plain Enchantment', 'graveyard');
  });
});

describe('Ultramarines Honour Guard', () => {
  const def = real(GUARD);
  test('other creatures get +1/+1, so two copies pump each other and a bystander', () => {
    const g = scenario()
      .define(def)
      .seat(0)
      .library(...LIB)
      .hand(GUARD)
      .battlefield('Plains', { count: 6 })
      .battlefield('Grizzly Bears')
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(GUARD, { squads: 1 });
    g.act(0).payAuto();
    g.passAll();
    g.expect.pt('Grizzly Bears', 4, 4);
    g.expect.pt(`${GUARD}[0]`, 3, 3);
    g.expect.pt(`${GUARD}[1]`, 3, 3);
  });
});

describe('Vanguard Suppressor', () => {
  const def = real(SUPPRESSOR);
  test('flying, and combat damage to a player draws a card', () => {
    const g = scenario()
      .define(def)
      .seat(0)
      .library(...LIB)
      .battlefield(SUPPRESSOR)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.derived(SUPPRESSOR, { keywords: ['squad', 'flying'] });
    g.advanceTo('declareAttackers');
    g.act(0).attack(SUPPRESSOR, { player: 1 });
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.life(1, 37);
    g.expect.handSize(0, 1);
  });
});

describe('Zephyrim', () => {
  const def = real(ZEPHYRIM);
  test('flying and vigilance, with squad copies', () => {
    const g = scenario()
      .define(def)
      .seat(0)
      .library(...LIB)
      .hand(ZEPHYRIM)
      .battlefield('Plains', { count: 6 })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(ZEPHYRIM, { squads: 1 });
    g.act(0).payAuto();
    g.passAll();
    const copies = g.find({ name: ZEPHYRIM, zone: 'battlefield' });
    expect(copies).toHaveLength(2);
    for (const i of [0, 1])
      g.expect.derived(`${ZEPHYRIM}[${i}]`, { keywords: ['squad', 'flying', 'vigilance'] });
  });
});
