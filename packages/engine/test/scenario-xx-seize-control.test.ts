// Seize Control deck, group A: the engine pieces of Aethersnatch, Blatant Thievery, Counterflux, Urza's Rage, Awaken the Sky Tyrant and Arjun, the Shifting Flame, on SYNTHETIC cards.
// Pins: CR 112.2 and 110.2b (control of a spell on the stack, and of the permanent it becomes), CR 115.7d (new targets), CR 601.2c, 115.1 and 608.2b (one target for each opponent),
// CR 702.96a (overload of a counterspell), CR 615.12 (damage that can't be prevented), CR 113.7a (the controller of a damage source) and CR 401.4 (the whole hand on the bottom).
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { controllerOf } from '../src/rules/control';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { targetsDecision } from './pending-helpers';
import { handNames, libraryNames } from './scry-helpers';

const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 10 }, () => 'Plains');
const YOU = { kind: 'you' } as const;
const T = { kind: 'target', id: 't1' } as const;
const mana = (...symbols: string[]) => [{ kind: 'mana', symbols }] as const;

const SNATCH = 'SYNTHETIC Spell Seizer';
const snatch = singleFaceCard({
  name: SNATCH,
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC: Gain control of target spell. You may choose new targets for it.',
  spell: {
    targets: [{ id: 't1', what: { kind: 'object', filter: { stackKind: 'spell' } } }],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'gainControl', objects: T, duration: 'permanent' },
        { kind: 'chooseNewTargets', spell: T },
      ],
    },
  },
});

const BOLT = 'SYNTHETIC Seize Bolt';
const bolt = singleFaceCard({
  name: BOLT,
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC: Deals 2 damage to any target. You gain 2 life.',
  spell: {
    targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'dealDamage', amount: 2, to: T },
        { kind: 'gainLife', player: YOU, amount: 2 },
      ],
    },
  },
});

const THIEF = 'SYNTHETIC Mass Heist';
const thief = singleFaceCard({
  name: THIEF,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'SYNTHETIC: For each opponent, gain control of target permanent that player controls.',
  spell: {
    targets: [
      {
        id: 't1',
        what: { kind: 'object', filter: { zone: 'battlefield', controller: 'opponent' } },
        onePerOpponent: true,
        everyController: true,
      },
    ],
    effect: { kind: 'gainControl', objects: T, duration: 'permanent' },
  },
});

const FLUX = 'SYNTHETIC Flux';
const flux = singleFaceCard({
  name: FLUX,
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: "SYNTHETIC: Counter target spell you don't control. Overload {1}{U}",
  alternativeCosts: [{ kind: 'overload', cost: mana('1', 'U') }],
  spell: {
    targets: [
      {
        id: 't1',
        what: { kind: 'object', filter: { stackKind: 'spell', controller: 'opponent' } },
      },
    ],
    effect: { kind: 'counter', objects: T },
  },
});

const RAGE = 'SYNTHETIC Rage';
const rage = singleFaceCard({
  name: RAGE,
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText:
    "SYNTHETIC: Kicker {2}. Deals 3 damage to any target. If kicked, instead 10 damage and it can't be prevented.",
  abilities: [{ kind: 'keyword', keyword: { kind: 'kicker', cost: [...mana('2')] } }],
  spell: {
    targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
    effect: {
      kind: 'conditional',
      condition: { kind: 'kicked' },
      effect: { kind: 'dealDamage', amount: 10, to: T, unpreventable: true },
      else: { kind: 'dealDamage', amount: 3, to: T },
    },
  },
});

const TYRANT = 'SYNTHETIC Sleeping Wyrm';
const tyrant = singleFaceCard({
  name: TYRANT,
  manaCost: ['R'],
  types: ['enchantment'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText:
    'SYNTHETIC: When a source an opponent controls deals damage to you, sacrifice this. If you do, you gain 7 life.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'dealtDamageToPlayer', who: 'you', sourceController: 'opponent' },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'sacrifice', objects: { kind: 'this' } },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: { kind: 'gainLife', player: YOU, amount: 7 },
          },
        ],
      },
    },
  ],
});

const PING = 'SYNTHETIC Self Ping';
const ping = singleFaceCard({
  name: PING,
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC: Deals 1 damage to you.',
  spell: { effect: { kind: 'dealDamage', amount: 1, to: YOU } },
});

const WHEEL = 'SYNTHETIC Flame Wheel';
const wheel = singleFaceCard({
  name: WHEEL,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'SYNTHETIC: Put the cards in your hand on the bottom of your library in any order, then draw that many cards.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'putFromHandOnBottom', all: true },
        { kind: 'draw', player: YOU, count: { kind: 'movedCount' } },
      ],
    },
  },
});

const giant = singleFaceCard({
  name: 'Hill Giant',
  manaCost: ['3'],
  types: ['creature'],
  colors: [],
  colorIdentity: [],
  power: 3,
  toughness: 3,
  oracleText: 'SYNTHETIC',
});

const SHIELD = 'SYNTHETIC Seize Shield';
const shield = singleFaceCard({
  name: SHIELD,
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC: Prevent the next 20 damage that would be dealt to you this turn.',
  spell: {
    effect: {
      kind: 'preventDamage',
      scope: 'all',
      amount: 20,
      to: YOU,
      duration: 'untilEndOfTurn',
    },
  },
});

const ALL = [giant, shield, snatch, bolt, thief, flux, rage, tyrant, ping, wheel];

const table = (seats: 2 | 3 | 4 = 3) => {
  let b = scenario({ seats });
  for (const c of ALL) b = b.define(c);
  return b;
};

const onBattlefield = (g: ScenarioGame, name: string) => g.find({ name, zone: 'battlefield' });
const controller = (g: ScenarioGame, name: string) => {
  const [id] = onBattlefield(g, name);
  if (id === undefined) throw new Error(`no ${name}`);
  return controllerOf(g.state, id);
};

test('every card of the file is valid', () => {
  for (const card of ALL) expect(validateCard(card)).toEqual([]);
});

describe('gain control of a spell', () => {
  const game = () => {
    let b = table()
      .seat(0)
      .hand(BOLT)
      .battlefield('Mountain')
      .library(...FILLER);
    b = b
      .seat(1)
      .hand(SNATCH)
      .battlefield('Island')
      .library(...FILLER);
    return b
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
  };

  test('the new controller aims the spell again and gets its "you"; the card goes to its owner', () => {
    const g = game();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(SNATCH, { targets: [BOLT], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).pass();
    const d = targetsDecision(g);
    expect(d.seat).toBe(1);
    g.act(1).chooseTargets({ player: 2 });
    g.passAll();
    expect(g.state.seats.map((s) => s.life)).toEqual([40, 42, 38]);
    expect(g.find({ name: BOLT, zone: 'graveyard', seat: 0 })).toHaveLength(1);
    g.expect.invariants();
  });

  test('a permanent spell enters under the control of the one who took it', () => {
    let b = table()
      .seat(0)
      .hand(BEARS)
      .battlefield('Forest', 'Forest')
      .library(...FILLER);
    b = b
      .seat(1)
      .hand(SNATCH)
      .battlefield('Island')
      .library(...FILLER);
    const g = b
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(BEARS, { pay: true });
    g.act(0).pass();
    g.act(1).cast(SNATCH, { targets: [BEARS], pay: true });
    g.passAll();
    expect(controller(g, BEARS)).toBe(1);
    g.expect.invariants();
  });
});

describe('for each opponent, gain control of target permanent', () => {
  const game = () => {
    let b = table(4)
      .seat(0)
      .hand(THIEF)
      .battlefield('Island', 'Forest')
      .library(...FILLER);
    b = b
      .seat(1)
      .battlefield(BEARS)
      .library(...FILLER);
    b = b
      .seat(2)
      .battlefield('Hill Giant', 'Mountain')
      .library(...FILLER);
    return b
      .seat(3)
      .library(...FILLER)
      .at('precombatMain')
      .build();
  };

  test('one target for each opponent who has a permanent, never fewer, never two of one player', () => {
    const g = game();
    g.act(0).cast(THIEF);
    const d = targetsDecision(g);
    expect(d.specs[0]?.min).toBe(2);
    expect(() => g.act(0).chooseTargets(BEARS)).toThrow();
    expect(() => g.act(0).chooseTargets('Hill Giant', 'Mountain')).toThrow();
  });

  test('both targets change controller', () => {
    const g = game();
    g.act(0).cast(THIEF, { targets: [BEARS, 'Mountain'], pay: true });
    g.passAll();
    expect(controller(g, BEARS)).toBe(0);
    expect(controller(g, 'Mountain')).toBe(0);
    expect(controller(g, 'Hill Giant')).toBe(2);
    g.expect.invariants();
  });
});

describe('overloaded counterspell', () => {
  test('counters each spell of the others, not its own', () => {
    let b = table()
      .seat(0)
      .hand(BOLT)
      .battlefield('Mountain')
      .library(...FILLER);
    b = b
      .seat(1)
      .hand(FLUX, BOLT)
      .battlefield('Island', 'Island', 'Mountain')
      .library(...FILLER);
    const g = b
      .seat(2)
      .hand(BOLT)
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.act(1).pass();
    g.act(2).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.act(2).pass();
    g.act(0).pass();
    g.act(1).cast(FLUX, { alternative: 'overload', pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).pass();
    // The other two players' spells are gone; the caster's own bolt is still on the stack.
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    expect(g.state.seats.map((s) => s.life)).toEqual([40, 42, 38]);
    g.expect.invariants();
  });
});

describe('damage that cannot be prevented', () => {
  const game = (kicked: boolean) => {
    let b = table()
      .seat(0)
      .hand(RAGE)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .library(...FILLER);
    b = b
      .seat(1)
      .hand(SHIELD)
      .battlefield('Plains')
      .library(...FILLER);
    const g = b
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).pass();
    g.act(1).cast(SHIELD, { pay: true });
    g.passAll();
    g.act(0).cast(RAGE, { targets: [{ player: 1 }], kicked, pay: true });
    g.passAll();
    return g;
  };

  test('a prevention shield stops the plain damage', () => {
    expect(game(false).state.seats[1]?.life).toBe(40);
  });

  test('the kicked damage goes through, and the rest of the turn is not changed', () => {
    const g = game(true);
    expect(g.state.seats[1]?.life).toBe(30);
    expect(g.state.turn.damageUnpreventable).toBeUndefined();
    g.expect.invariants();
  });
});

describe('a source an opponent controls deals damage to you', () => {
  const game = (attacker: 0 | 1) => {
    let b = table()
      .seat(0)
      .hand(PING)
      .battlefield(TYRANT, 'Mountain')
      .library(...FILLER);
    b = b
      .seat(1)
      .hand(BOLT)
      .battlefield('Mountain')
      .library(...FILLER);
    const g = b
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    if (attacker === 0) g.act(0).cast(PING, { pay: true });
    else {
      g.act(0).pass();
      g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    }
    g.passAll();
    return g;
  };

  test('an opponent source sacrifices it for the payoff', () => {
    const g = game(1);
    expect(onBattlefield(g, TYRANT)).toHaveLength(0);
    expect(g.state.seats[0]?.life).toBe(45);
    g.expect.invariants();
  });

  test('your own source does not', () => {
    const g = game(0);
    expect(onBattlefield(g, TYRANT)).toHaveLength(1);
    expect(g.state.seats[0]?.life).toBe(39);
  });
});

describe('the whole hand to the bottom, then that many cards', () => {
  const game = (hand: readonly string[]) => {
    let b = table()
      .seat(0)
      .hand(WHEEL, ...hand)
      .battlefield('Island');
    b = b
      .library('Forest', 'Swamp', 'Mountain', 'Island')
      .seat(1)
      .library(...FILLER);
    const g = b
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(WHEEL, { pay: true });
    g.passAll();
    return g;
  };

  test('the controller orders them and draws as many', () => {
    const g = game(['Plains', BEARS]);
    g.act(0).chooseCards(g.id({ name: 'Plains', seat: 0, zone: 'hand' }), g.id(BEARS));
    expect(handNames(g).sort()).toEqual(['Forest', 'Swamp']);
    expect(libraryNames(g).slice(-2)).toEqual([BEARS, 'Plains']);
    g.expect.invariants();
  });

  test('an empty hand draws nothing', () => {
    const g = game([]);
    expect(g.state.seats[0]?.hand).toHaveLength(0);
    expect(g.state.stack).toHaveLength(0);
  });
});
