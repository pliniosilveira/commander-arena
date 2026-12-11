// Combat requirements obeyed as far as the restrictions and the costs let them be (the CR audit, combat area).
// Pins: CR 508.1d (Declare Attackers Step: the number of requirements obeyed must be the most that could be obeyed without disobeying a restriction; a player is
// never required to pay a cost to attack; the rule's own example of one creature that attacks if able, one plain creature and a limit of one attacker),
// CR 509.1c (Declare Blockers Step: the same for blocking requirements, and no player is required to pay a cost to block), CR 508.1c and 509.1b (a limit on how
// many creatures attack or block is a restriction), CR 701.15b (Goad: attacks each combat if able, and attacks a player other than the goader if able),
// CR 702.141a (Encore: the token attacks that opponent if able).
// Cards are SYNTHETIC (defined here, or src/cards/fixtures) or real fixtures.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { ObjectId, SeatId } from '../src/index';
import { applyAction, getLegalActions } from '../src/index';
import { attackCandidates, requiredAttackers } from '../src/rules/combat-legality';
import type { GameState } from '../src/state/types';
import { type ScenarioGame, scenario } from '../src/testing/index';

const BEARS = 'Grizzly Bears';
const BERSERKER = 'SYNTHETIC Berserker'; // 3/3, attacks each combat if able
const BRIDGE = 'SYNTHETIC Toll Bridge'; // creatures can't block unless their controller pays {1} for each
const GATE = 'SYNTHETIC Tax Gate'; // creatures can't attack you unless their controller pays {2} for each
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const mustBlock: Ability = {
  kind: 'static',
  static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'mustBlock' },
};
const blocker = (name: string) =>
  singleFace({
    name,
    manaCost: ['1', 'G'],
    types: ['creature'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 2,
    toughness: 2,
    oracleText: 'This creature blocks each combat if able.',
    abilities: [mustBlock],
  });
const OWL = blocker('SYNTHETIC Dutiful Owl');
const FOX = blocker('SYNTHETIC Dutiful Fox');

const limiter = (name: string, what: 'attack' | 'block') =>
  singleFace({
    name,
    manaCost: ['4'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: `No more than one creature can ${what} each combat.`,
    abilities: [{ kind: 'static', static: { kind: 'combatCreatureLimit', what, max: 1 } }],
  });
const BLOCK_LIMIT = limiter('SYNTHETIC Lone Guard Sigil', 'block');
const ATTACK_LIMIT = limiter('SYNTHETIC Lone Charge Sigil', 'attack');

const GOAD = singleFace({
  name: 'SYNTHETIC Goading Taunt',
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'Goad target creature.',
  spell: {
    targets: [
      {
        id: 't1',
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
      },
    ],
    effect: { kind: 'goad', objects: { kind: 'target', id: 't1' } },
  },
});

/** Whether the engine accepts the declaration of attackers, without playing it: each attacker at the player given. */
const attacks = (
  state: GameState,
  seat: SeatId,
  list: readonly { attacker: ObjectId; player: SeatId }[],
): boolean =>
  applyAction(state, seat, {
    kind: 'declareAttackers',
    attacks: list.map((a) => ({
      attacker: a.attacker,
      target: { kind: 'player', seat: a.player },
    })),
  }).ok;

/** Whether the engine accepts the declaration of blockers, without playing it. */
const blocks = (
  state: GameState,
  seat: SeatId,
  list: readonly { blocker: ObjectId; attacker: ObjectId }[],
): boolean => applyAction(state, seat, { kind: 'declareBlockers', blocks: list }).ok;

/** Every declaration that `getLegalActions` lists for `seat` is accepted by `applyAction`. */
function listedAreLegal(
  g: ScenarioGame,
  seat: SeatId,
  kind: 'declareAttackers' | 'declareBlockers',
) {
  const listed = getLegalActions(g.state, seat).filter((a) => a.kind === kind);
  expect(listed.length).toBeGreaterThan(0);
  for (const action of listed) {
    expect(applyAction(g.state, seat, action).ok, JSON.stringify(action)).toBe(true);
  }
  return listed;
}

describe('CR 509.1c with a limit on blockers: the requirements are counted among the declarations the limit allows', () => {
  const build = () => {
    const g = scenario()
      .define(OWL)
      .define(FOX)
      .define(BLOCK_LIMIT)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BLOCK_LIMIT.name, OWL.name, FOX.name)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers', { block: false });
    return g;
  };

  test('one of the two creatures that must block, blocking alone, is legal', () => {
    const g = build();
    const bears = g.id(BEARS);
    expect(blocks(g.state, 1, [{ blocker: g.id(OWL.name), attacker: bears }])).toBe(true);
    expect(blocks(g.state, 1, [{ blocker: g.id(FOX.name), attacker: bears }])).toBe(true);
  });

  test('blocking with neither obeys fewer requirements than one could: refused', () => {
    const g = build();
    expect(blocks(g.state, 1, [])).toBe(false);
  });

  test('both would break the limit: refused', () => {
    const g = build();
    const bears = g.id(BEARS);
    expect(
      blocks(g.state, 1, [
        { blocker: g.id(OWL.name), attacker: bears },
        { blocker: g.id(FOX.name), attacker: bears },
      ]),
    ).toBe(false);
  });

  test('the listed declarations are all accepted, each with one blocker', () => {
    const g = build();
    const listed = listedAreLegal(g, 1, 'declareBlockers');
    for (const a of listed) if (a.kind === 'declareBlockers') expect(a.blocks).toHaveLength(1);
  });
});

describe('CR 509.1c: no player is required to pay a cost to block', () => {
  const build = (lands: readonly string[]) => {
    const g = scenario()
      .define(OWL)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BRIDGE, OWL.name, ...lands)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers', { block: false });
    return g;
  };

  test('without the mana to pay, the creature that must block need not: no block is legal', () => {
    const g = build([]);
    expect(blocks(g.state, 1, [])).toBe(true);
    listedAreLegal(g, 1, 'declareBlockers');
  });

  test('with the mana, paying is still not forced: no block is legal, and blocking asks for the payment', () => {
    const g = build(['Plains']);
    expect(blocks(g.state, 1, [])).toBe(true);
    const listed = listedAreLegal(g, 1, 'declareBlockers');
    expect(listed.some((a) => a.kind === 'declareBlockers' && a.blocks.length === 0)).toBe(true);
    g.act(1).declareBlockers([{ blocker: OWL.name, attacker: BEARS }]);
    g.expect.pending('payMana', 1);
  });
});

describe('CR 508.1d, its example: a creature that attacks if able, a plain creature, and "No more than one creature can attack each combat"', () => {
  const build = (mine: readonly string[]) => {
    const g = scenario()
      .define(ATTACK_LIMIT)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ATTACK_LIMIT.name, ...mine)
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    return g;
  };

  test('the only legal attack is the creature that attacks if able, alone', () => {
    const g = build([BERSERKER, BEARS]);
    const berserker = g.id(BERSERKER);
    const bears = g.id(BEARS);
    expect(attacks(g.state, 0, [{ attacker: berserker, player: 1 }])).toBe(true);
    expect(attacks(g.state, 0, [{ attacker: bears, player: 1 }])).toBe(false);
    expect(
      attacks(g.state, 0, [
        { attacker: berserker, player: 1 },
        { attacker: bears, player: 1 },
      ]),
    ).toBe(false);
    expect(attacks(g.state, 0, [])).toBe(false);
  });

  test('the listed declarations are the required creature alone', () => {
    const g = build([BERSERKER, BEARS]);
    const listed = listedAreLegal(g, 0, 'declareAttackers');
    for (const a of listed) {
      if (a.kind !== 'declareAttackers') continue;
      expect(a.attacks.map((x) => x.attacker)).toEqual([g.id(BERSERKER)]);
    }
  });

  test('two creatures that attack if able: either one attacks, none is refused, and a legal one is listed', () => {
    const g = build([BERSERKER, BERSERKER]);
    const first = g.id({ name: BERSERKER, seat: 0, nth: 0 });
    const second = g.id({ name: BERSERKER, seat: 0, nth: 1 });
    expect(attacks(g.state, 0, [{ attacker: first, player: 1 }])).toBe(true);
    expect(attacks(g.state, 0, [{ attacker: second, player: 1 }])).toBe(true);
    expect(attacks(g.state, 0, [])).toBe(false);
    listedAreLegal(g, 0, 'declareAttackers');
  });

  test('walking the turn declares as many required creatures as the limit allows', () => {
    const g = build([BERSERKER, BERSERKER]);
    g.advanceTo('declareBlockers');
    expect(g.state.combat?.attackers).toHaveLength(1);
  });
});

describe('CR 508.1d with goad (CR 701.15b): a player is not required to pay a cost to attack the player the goad prefers', () => {
  /** Seat 0 goads seat 1's Bears; seat 2 has `seat2`; it is seat 1's declaration of attackers. */
  const build = (seat1Lands: readonly string[], seat2: readonly string[] = [GATE]) => {
    const g = scenario({ seats: 3 })
      .define(GOAD)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Mountain')
      .hand(GOAD.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, ...seat1Lands)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(...seat2)
      .build();
    g.act(0).cast(GOAD.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.state.turn.activeSeat).toBe(1);
    return g;
  };

  test('attacking the goader for free obeys a requirement: legal, and not attacking is not', () => {
    const g = build([]);
    const bears = g.id(BEARS);
    expect(attacks(g.state, 1, [{ attacker: bears, player: 0 }])).toBe(true);
    expect(attacks(g.state, 1, [])).toBe(false);
    const d = g.state.pending;
    if (d?.kind !== 'declareAttackers')
      throw new Error(`expected declareAttackers, got ${d?.kind}`);
    expect([...d.mustAttack]).toEqual([bears]);
    listedAreLegal(g, 1, 'declareAttackers');
  });

  test('with the mana, attacking the other player by paying obeys both requirements: legal too', () => {
    const g = build(['Plains', 'Plains']);
    const bears = g.id(BEARS);
    expect(attacks(g.state, 1, [{ attacker: bears, player: 2 }])).toBe(true);
    expect(attacks(g.state, 1, [{ attacker: bears, player: 0 }])).toBe(true);
    expect(attacks(g.state, 1, [])).toBe(false);
  });

  test('without a tax the goaded creature attacks only the other player', () => {
    const g = build([], ['Plains']);
    const bears = g.id(BEARS);
    expect(attacks(g.state, 1, [{ attacker: bears, player: 0 }])).toBe(false);
    expect(attacks(g.state, 1, [{ attacker: bears, player: 2 }])).toBe(true);
    expect(attacks(g.state, 1, [])).toBe(false);
  });
});

describe('CR 508.1d with "attacks that opponent if able" (Encore, CR 702.141a): a taxed opponent is no requirement', () => {
  /** Seat 0's Bears must attack seat `forced` this turn; seat 2 has the Tax Gate. */
  const build = (forced: 1 | 2) => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(GATE)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    const bears = g.id(BEARS);
    const state: GameState = {
      ...g.state,
      continuousEffects: [
        ...g.state.continuousEffects,
        {
          id: 'ce-test',
          timestamp: 9999,
          objects: [bears],
          until: 'endOfTurn',
          change: { kind: 'mustAttackPlayer', seat: forced },
        },
      ],
    };
    return { state, bears };
  };

  test('an untaxed opponent: it must attack, and only that opponent', () => {
    const { state, bears } = build(1);
    const candidates = attackCandidates(state, 0);
    expect(candidates.find((c) => c.attacker === bears)?.targets).toEqual([
      { kind: 'player', seat: 1 },
    ]);
    expect(requiredAttackers(state, candidates)).toEqual([bears]);
    expect(attacks(state, 0, [])).toBe(false);
  });

  test('a taxed opponent: it is not required to attack, and may attack the other opponent instead', () => {
    const { state, bears } = build(2);
    const candidates = attackCandidates(state, 0);
    expect(requiredAttackers(state, candidates)).toEqual([]);
    expect(attacks(state, 0, [])).toBe(true);
    expect(attacks(state, 0, [{ attacker: bears, player: 1 }])).toBe(true);
  });
});
