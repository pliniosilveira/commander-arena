// Open Hostility deck (issue 225), group b: Divergent Transformations (`exileThenControllersRevealUntil`, undaunted), Evolutionary Escalation (two targets of different players), Grab the
// Reins (entwine: steal, then sacrifice) and Tymna the Weaver (`opponentsCombatDamagedThisTurn`). The cards are SYNTHETIC: they carry the AST the parser writes for those texts.
import { describe, expect, test } from 'vitest';
import type { Ability, SpellText } from '../src/ast/types';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { controllerOf } from '../src/rules/control';
import { type ScenarioGame, scenario } from '../src/testing/index';

const BEARS = 'Grizzly Bears';
const GIANT = 'SYNTHETIC Test Giant';
const LANDS = Array.from({ length: 4 }, () => 'Plains');
const GIANT_CARD = singleFace({
  name: GIANT,
  manaCost: ['3', 'R'],
  types: ['creature'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 3,
  toughness: 3,
  oracleText: '',
});

const DIVERGENT = singleFace({
  name: 'SYNTHETIC Divergent',
  manaCost: ['6', 'R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'Exile two target creatures, and their controllers replace them.',
  abilities: [{ kind: 'keyword', keyword: { kind: 'undaunted' } }],
  spell: {
    targets: [
      {
        id: 't1',
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        min: 2,
        max: 2,
      },
    ],
    effect: {
      kind: 'exileThenControllersRevealUntil',
      objects: { kind: 'target', id: 't1' },
      reveal: { types: ['creature'] },
    },
  },
});

const counters = (id: string) => ({
  kind: 'addCounters' as const,
  objects: { kind: 'target' as const, id },
  counter: '+1/+1' as const,
  count: 3,
});
const ESCALATION = singleFace({
  name: 'SYNTHETIC Escalation',
  manaCost: ['1', 'G'],
  types: ['enchantment'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: 'At the beginning of your upkeep, put counters on two creatures.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'upkeep', whose: 'you' },
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
          },
        },
        {
          id: 't2',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
          },
        },
      ],
      effect: { kind: 'sequence', effects: [counters('t1'), counters('t2')] },
    } satisfies Ability,
  ],
});

const stolen = { kind: 'target' as const, id: 't1' };
const reins: SpellText = {
  chooseModes: { min: 1, max: 1 },
  modes: [
    {
      text: 'Gain control.',
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'gainControl', objects: stolen, duration: 'untilEndOfTurn' },
          {
            kind: 'grantKeyword',
            objects: stolen,
            keyword: { kind: 'haste' },
            duration: 'untilEndOfTurn',
          },
        ],
      },
    },
    {
      text: 'Sacrifice and deal damage.',
      targets: [{ id: 't2', what: { kind: 'anyTarget' } }],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'sacrifice', objects: { kind: 'choose', filter: { types: ['creature'] } } },
          {
            kind: 'dealDamage',
            amount: { kind: 'powerOf', of: { kind: 'sacrificed' } },
            to: { kind: 'target', id: 't2' },
          },
        ],
      },
    },
  ],
};
const REINS = singleFace({
  name: 'SYNTHETIC Reins',
  manaCost: ['3', 'R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'Choose one. Steal, or sacrifice to deal damage. Entwine {2}{R}',
  abilities: [
    {
      kind: 'keyword',
      keyword: { kind: 'entwine', cost: [{ kind: 'mana', symbols: ['2', 'R'] }] },
    },
  ],
  spell: reins,
});

const paid = { kind: 'opponentsCombatDamagedThisTurn' as const };
const WEAVER = singleFace({
  name: 'SYNTHETIC Weaver',
  manaCost: ['1', 'W', 'B'],
  types: ['creature'],
  colors: ['W', 'B'],
  colorIdentity: ['W', 'B'],
  power: 2,
  toughness: 2,
  oracleText: 'At each of your postcombat main phases, you may pay life to draw.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'step', step: 'main2', whose: 'you' },
      effect: {
        kind: 'mayPay',
        cost: [{ kind: 'payLife', amount: paid }],
        effect: { kind: 'draw', player: { kind: 'you' }, count: paid },
      },
    } satisfies Ability,
  ],
});

test.each<[string, CardDefinition]>([DIVERGENT, ESCALATION, REINS, WEAVER].map((c) => [c.name, c]))(
  '%s is valid',
  (_name, card) => {
    expect(validateCard(card)).toEqual([]);
  },
);

const revealedBy = (g: ScenarioGame): number[] =>
  g.events.flatMap((e) => (e.kind === 'cardsRevealed' ? [e.seat] : []));
const onBattlefield = (g: ScenarioGame, seat: number, name: string): number =>
  g.find({ name, zone: 'battlefield' }).filter((o) => o.owner === seat).length;

describe('Divergent Transformations', () => {
  /** Seat 0 casts it, in a 3-seat game, on the creatures `picks` names; seat `active` has the turn. */
  function transform(
    boards: readonly (readonly string[])[],
    picks: readonly { seat: number; name: string }[],
    libraries: readonly (readonly string[])[],
  ): ScenarioGame {
    let b = scenario({ seats: 3 }).define(DIVERGENT).define(GIANT_CARD).seed(5);
    boards.forEach((perms, i) => {
      b = b.seat(i);
      if (i === 0) b = b.hand(DIVERGENT.name).pool('RRRRRRR');
      if (perms.length > 0) b = b.battlefield(...perms);
      b = b.library(...(libraries[i] ?? LANDS));
    });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0)
      .cast(DIVERGENT.name)
      .targets(picks.map((p) => ({ ...p, zone: 'battlefield' as const })))
      .pay();
    g.passAll();
    return g;
  }

  test('costs {2} less with two opponents (CR 702.125a)', () => {
    const g = transform(
      [[BEARS], [GIANT], []],
      [
        { seat: 0, name: BEARS },
        { seat: 1, name: GIANT },
      ],
      [],
    );
    expect(g.state.seats[0]?.manaPool.length).toBe(2);
  });

  test('each controller replaces their creature, in turn order from the active player; lands stay in the library, shuffled', () => {
    const g = transform(
      [[BEARS], [], [GIANT]],
      [
        { seat: 2, name: GIANT },
        { seat: 0, name: BEARS },
      ],
      [[...LANDS, GIANT], [...LANDS], [...LANDS, BEARS]],
    );
    expect(revealedBy(g)).toEqual([0, 2]);
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    expect(onBattlefield(g, 0, GIANT)).toBe(1);
    expect(onBattlefield(g, 2, BEARS)).toBe(1);
    expect(g.state.seats[0]?.library.length).toBe(4);
    expect(g.state.seats[2]?.library.length).toBe(4);
    // CR 701.24a: the rest of the revealed cards are shuffled into their library, once for each creature replaced.
    expect(g.events.filter((e) => e.kind === 'libraryShuffled').map((e) => e.seat)).toEqual([0, 2]);
    g.expect.invariants();
  });

  test('a player with both creatures repeats the process twice', () => {
    const g = transform(
      [[], [BEARS, GIANT], []],
      [
        { seat: 1, name: BEARS },
        { seat: 1, name: GIANT },
      ],
      [[...LANDS], [...LANDS, BEARS, BEARS]],
    );
    expect(revealedBy(g)).toEqual([1, 1]);
    expect(onBattlefield(g, 1, BEARS)).toBe(2);
    g.expect.invariants();
  });

  test('a library with no creature card is revealed and shuffled, and nothing enters', () => {
    const g = transform(
      [[BEARS], [GIANT], []],
      [
        { seat: 0, name: BEARS },
        { seat: 1, name: GIANT },
      ],
      [[...LANDS], [...LANDS]],
    );
    expect(g.state.battlefield.length).toBe(0);
    expect(g.state.seats[0]?.library.length).toBe(4);
    expect(g.state.seats[1]?.library.length).toBe(4);
  });
});

describe('Divergent Transformations: a target that became illegal (CR 608.2b)', () => {
  test('only the controller of the creature still there replaces one', () => {
    const bolt = singleFace({
      name: 'SYNTHETIC Zap',
      manaCost: ['R'],
      types: ['instant'],
      colors: ['R'],
      colorIdentity: ['R'],
      oracleText: 'Destroy target creature.',
      spell: {
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          },
        ],
        effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
      },
    });
    const g = scenario({ seats: 3 })
      .define(DIVERGENT)
      .define(GIANT_CARD)
      .define(bolt)
      .seat(0)
      .hand(DIVERGENT.name, bolt.name)
      .pool('RRRRRRR')
      .battlefield(BEARS)
      .library(...LANDS)
      .seat(1)
      .battlefield(GIANT)
      .library(...LANDS, BEARS)
      .seat(2)
      .library(...LANDS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0)
      .cast(DIVERGENT.name)
      .targets([
        { name: BEARS, zone: 'battlefield' },
        { name: GIANT, zone: 'battlefield' },
      ])
      .pay();
    g.act(0)
      .cast(bolt.name)
      .targets([{ name: BEARS, zone: 'battlefield' }])
      .pay();
    g.passAll();
    expect(revealedBy(g)).toEqual([1]);
    expect(onBattlefield(g, 1, BEARS)).toBe(1);
  });
});

describe('Evolutionary Escalation (CR 115.3, 603.3d)', () => {
  const upkeep = (mine: readonly string[], theirs: readonly string[]): ScenarioGame => {
    let b = scenario({ seats: 3 }).define(ESCALATION).define(GIANT_CARD);
    b = b
      .seat(0)
      .battlefield(ESCALATION.name, ...mine)
      .library(...LANDS);
    b = b.seat(1).library(...LANDS);
    b = b.seat(2);
    if (theirs.length > 0) b = b.battlefield(...theirs);
    return b
      .library(...LANDS)
      .at('end', { active: 2, turn: 3 })
      .build();
  };

  test('three counters go on a creature of yours and on one of an opponent', () => {
    const g = upkeep([BEARS], [GIANT]);
    g.advanceTo('upkeep');
    g.passAll();
    for (const [seat, name] of [
      [0, BEARS],
      [2, GIANT],
    ] as const) {
      expect(g.find({ name, zone: 'battlefield' }).find((o) => o.owner === seat)?.counters).toEqual(
        {
          '+1/+1': 3,
        },
      );
    }
  });

  test('with no creature of an opponent the ability is removed and nobody gets counters', () => {
    const g = upkeep([BEARS], []);
    g.advanceTo('upkeep');
    expect(g.state.stack.length).toBe(0);
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield' })[0]?.counters).toEqual({});
  });
});

describe('Grab the Reins (CR 702.42a)', () => {
  const game = (mine: readonly string[]) => {
    let b = scenario().define(REINS).define(GIANT_CARD).seat(0).hand(REINS.name).pool('RRRRRRR');
    if (mine.length > 0) b = b.battlefield(...mine);
    return b
      .library(...LANDS)
      .seat(1)
      .battlefield(GIANT)
      .library(...LANDS)
      .build();
  };

  test('entwined, the stolen creature can be the one sacrificed, dealing its power', () => {
    const g = game([]);
    g.act(0)
      .cast(REINS.name)
      .modes(0, 1)
      .targets([{ name: GIANT, seat: 1 }, { player: 1 }])
      .pay();
    g.passAll();
    g.expect.zone(GIANT, 'graveyard', { seat: 1 });
    g.expect.life(1, 37);
  });

  test('the first mode alone gives control and haste until end of turn', () => {
    const g = game([]);
    const controlled = (): number => {
      const obj = g.find({ name: GIANT, zone: 'battlefield' })[0];
      return obj === undefined ? -1 : controllerOf(g.state, obj);
    };
    g.act(0)
      .cast(REINS.name)
      .modes(0)
      .targets([{ name: GIANT, seat: 1 }])
      .pay();
    g.passAll();
    expect(controlled()).toBe(0);
    g.advanceTo('upkeep', { turn: 2 });
    expect(controlled()).toBe(1);
  });

  test('the second mode with no creature to sacrifice deals no damage', () => {
    const g = game([]);
    g.act(0)
      .cast(REINS.name)
      .modes(1)
      .targets([{ player: 1 }])
      .pay();
    g.passAll();
    g.expect.life(1, 40);
  });
});

describe('Tymna the Weaver', () => {
  /** Seat 0 attacks each of the `attacked` seats with a Bears and reaches the postcombat main phase. */
  function weave(attacked: readonly number[], life = 40, theirLife = 40): ScenarioGame {
    let b = scenario({ seats: 4 }).define(WEAVER);
    b = b
      .seat(0)
      .life(life)
      .battlefield(WEAVER.name, ...attacked.map(() => BEARS))
      .library(...LANDS);
    for (const s of [1, 2, 3])
      b = b
        .seat(s)
        .life(s === 1 ? theirLife : 40)
        .library(...LANDS);
    const g = b.at('beginningOfCombat', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers(
      attacked.map((player, i) => ({ attacker: { name: BEARS, nth: i }, target: { player } })),
    );
    g.advanceTo('postcombatMain');
    g.passAll();
    return g;
  }

  test('pays one life for each opponent dealt combat damage and draws as many', () => {
    const g = weave([1, 3]);
    g.act(0).accept();
    g.passAll();
    g.expect.life(0, 38);
    g.expect.handSize(0, 2);
  });

  test('an opponent who lost the game to that damage still counts (ruling of 2020-11-10)', () => {
    const g = weave([1], 40, 2);
    expect(g.state.seats[1]?.hasLost).toBe(true);
    g.act(0).accept();
    g.passAll();
    g.expect.life(0, 39);
    g.expect.handSize(0, 1);
  });

  test('two creatures hitting the same opponent count that opponent once', () => {
    const g = weave([1, 1]);
    g.act(0).accept();
    g.passAll();
    g.expect.life(0, 39);
    g.expect.handSize(0, 1);
  });

  test('declining pays and draws nothing', () => {
    const g = weave([2]);
    g.act(0).decline();
    g.passAll();
    g.expect.life(0, 40);
    g.expect.handSize(0, 0);
  });

  test('with less life than X nothing is offered', () => {
    const g = weave([1, 2], 1);
    expect(g.state.pending?.kind).not.toBe('mayPay');
    g.expect.handSize(0, 0);
  });
});
