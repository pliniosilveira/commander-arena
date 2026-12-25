// "Creatures your opponents control block this turn if able, and you choose how those creatures block." (Brutal Hordechief): a `restrictGroup` of `mustBlock` plus `controlBlocks` of
// the opponents only. Pins CR 509.1a (who declares), 509.1b and 509.1c (restrictions and requirements still bind), 611.2c (a later creature is bound too). SYNTHETIC cards.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type ScenarioGame, scenario } from '../src/testing/index';

const CHIEF = 'SYNTHETIC Chief';
const BEAR = 'Grizzly Bears';
const LATE = 'SYNTHETIC Late 2/2';
const late: CardDefinition = singleFace({
  name: LATE,
  manaCost: ['B'],
  types: ['creature'],
  power: 2,
  toughness: 2,
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'Flash',
  abilities: [{ kind: 'keyword', keyword: { kind: 'flash' } }],
});
const ODRIC = 'SYNTHETIC Marshal';
const FRENZY = 'SYNTHETIC Wild';

const chooser = (name: string, duration?: 'combat'): CardDefinition =>
  singleFace({
    name,
    manaCost: ['B'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'test',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['B'] }],
        effect: { kind: 'controlBlocks', ...(duration === undefined ? {} : { duration }) },
      },
    ],
  });

const chief: CardDefinition = singleFace({
  name: CHIEF,
  manaCost: ['B'],
  types: ['creature'],
  power: 3,
  toughness: 3,
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'test',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['B'] }],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'restrictGroup',
            creatures: { types: ['creature'], controller: 'opponent' },
            restriction: 'mustBlock',
            duration: 'untilEndOfTurn',
          },
          { kind: 'controlBlocks', defenders: 'opponents' },
        ],
      },
    },
  ],
});

const build = (
  seats: 2 | 3,
  mine: (seat: number) => readonly string[] = () => [],
): ScenarioGame => {
  let b = scenario({ seats })
    .define(chief)
    .define(late)
    .define(chooser(ODRIC, 'combat'))
    .define(chooser(FRENZY))
    .seed(1);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b
      .seat(seat as 0 | 1 | 2)
      .library(...Array.from({ length: 10 }, () => 'Plains'))
      .battlefield('Swamp', ...mine(seat));
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

const activate = (g: ScenarioGame, seat: 0 | 1) => {
  g.act(seat).activate(CHIEF, { pay: true });
  g.passAll();
};

const blockDecision = (g: ScenarioGame) => {
  const d = g.state.pending;
  if (d?.kind !== 'declareBlockers') throw new Error(`pending is ${d?.kind}`);
  return d;
};

describe('Creatures your opponents control block this turn if able, and you choose how', () => {
  test('the card is valid', () => {
    expect(validateCard(chief)).toEqual([]);
  });

  test("each opposing creature must block, and the controller declares each defender's", () => {
    const g = build(3, (s) => (s === 0 ? [CHIEF, BEAR] : [BEAR]));
    activate(g, 0);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: { name: CHIEF, seat: 0 }, target: { player: 1 } },
      { attacker: { name: BEAR, seat: 0 }, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    g.passAll();
    const first = blockDecision(g);
    expect([first.seat, first.defender]).toEqual([0, 1]);
    expect(first.candidates.every((c) => c.mustBlock === true)).toBe(true);
    expect(g.act(0).try.declareBlockers([]).ok).toBe(false);
    g.choose(0, {
      kind: 'declareBlockers',
      blocks: [
        {
          blocker: first.candidates[0]?.blocker as never,
          attacker: first.attackers[0]?.attacker as never,
        },
      ],
    });
    const second = blockDecision(g);
    expect([second.seat, second.defender]).toEqual([0, 2]);
  });

  test('the controller of the ability declares their own blocks, and each activator chooses for the others (ruling)', () => {
    const g = build(3, (s) => (s === 2 ? [BEAR] : [CHIEF, BEAR]));
    activate(g, 0);
    g.act(0).pass();
    activate(g, 1);
    expect(g.state.turnLog.blockChooserFor).toEqual({ 0: 1, 1: 0, 2: 1 });
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: { name: CHIEF, seat: 0 }, target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.passAll();
    // seat 1's creatures: seat 1 did not resolve an ability that names its own creatures, so seat 0 (the other activator) chooses.
    const d = blockDecision(g);
    expect(d.seat).toBe(0);
    expect(d.defender).toBe(1);
  });

  test('a creature that enters after the ability resolved must block as well (ruling, CR 611.2c)', () => {
    const g = scenario({ seats: 2 })
      .define(chief)
      .define(late)
      .seed(1)
      .seat(0)
      .library('Plains', 'Plains')
      .battlefield('Swamp', CHIEF)
      .seat(1)
      .library('Plains', 'Plains')
      .battlefield('Swamp')
      .hand(LATE)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    activate(g, 0);
    g.advanceTo('declareAttackers');
    g.act(0).attack(CHIEF);
    g.act(0).pass();
    g.act(1).cast(LATE, { pay: true });
    g.passAll();
    g.advanceTo('declareBlockers');
    g.passAll();
    const d = blockDecision(g);
    expect(d.candidates.map((c) => c.mustBlock)).toEqual([true]);
  });

  test('the latest effect decides between a choice of this combat and the Hordechief', () => {
    // Seat 1 takes this combat's blocks first, then seat 0 activates: seat 0's opponents' blocks are seat 0's again.
    for (const [first, second, expected] of [
      ['combat', 'chief', 0],
      ['chief', 'combat', 1],
    ] as const) {
      const g = build(2, (s) => (s === 0 ? [CHIEF] : [ODRIC, BEAR]));
      g.advanceTo('declareAttackers');
      g.act(0).declareAttackers([{ attacker: { name: CHIEF, seat: 0 }, target: { player: 1 } }]);
      const use = (which: 'combat' | 'chief') => {
        if (which === 'chief') {
          if (g.state.pending?.seat !== 0) g.act(1).pass();
          activate(g, 0);
        } else {
          if (g.state.pending?.seat !== 1) g.act(0).pass();
          g.act(1).activate(ODRIC, { pay: true });
          g.passAll();
        }
      };
      use(first);
      use(second);
      g.advanceTo('declareBlockers');
      g.passAll();
      expect(blockDecision(g).seat).toBe(expected);
    }
  });

  test('a later effect that names everyone replaces the choice for the opponents', () => {
    const g = build(2, (s) => (s === 0 ? [CHIEF] : [FRENZY, BEAR]));
    activate(g, 0);
    g.act(0).pass();
    g.act(1).activate(FRENZY, { pay: true });
    g.passAll();
    expect(g.state.turnLog.blocksChosenBy).toBe(1);
    expect(g.state.turnLog.blockChooserFor).toBeUndefined();
  });

  test('the effect ends with the turn', () => {
    const g = build(2, (s) => (s === 0 ? [CHIEF] : [BEAR]));
    activate(g, 0);
    g.advanceTo('postcombatMain');
    g.advanceTo('precombatMain', { turn: 4 });
    expect(g.state.turnLog.blockChooserFor).toBeUndefined();
  });
});
