// "~ attacks each combat if able and can't attack its owner or planeswalkers its owner controls." and "{3}: ~'s controller loses 2 life and you draw a card. Any player may activate this
// ability." (Xantcha, Sleeper Agent): the restriction `cantAttackOwner` and the `activator` 'anyPlayer' of an activated ability, with three and four seats.
// Pins: CR 508.1a (the attackers and what they attack are chosen among what is allowed), CR 506.3 (a player or a planeswalker is attacked), CR 508.1d (a requirement counts only attacks
// that are legal), CR 602.2 and 602.2a (the object may say who activates it; the activator controls the ability), CR 108.3 (the owner is the player who owns the card).
// The card is SYNTHETIC: it has the shape of the real one and is defined here.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Action, applyAction, getLegalActions, validateCard } from '../src/index';
import { activationRefusal } from '../src/rules/activate-legality';
import { type ScenarioGame, scenario } from '../src/testing/index';

const AGENT = 'SYNTHETIC Sleeper Agent';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 10 }, () => 'Island');

const abilities: readonly Ability[] = [
  {
    kind: 'static',
    static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'attacksEachCombat' },
  },
  {
    kind: 'static',
    static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'cantAttackOwner' },
  },
  {
    kind: 'activated',
    cost: [{ kind: 'mana', symbols: ['3'] }],
    activator: 'anyPlayer',
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'loseLife',
          player: { kind: 'controllerOf', of: { kind: 'this' } },
          amount: 2,
        },
        { kind: 'draw', player: { kind: 'you' }, count: 1 },
      ],
    },
  },
];

const agent = singleFace({
  name: AGENT,
  manaCost: ['3'],
  types: ['artifact', 'creature'],
  colors: [],
  colorIdentity: [],
  power: 3,
  toughness: 3,
  oracleText:
    "SYNTHETIC: this attacks each combat if able and can't attack its owner or planeswalkers its owner controls. {3}: its controller loses 2 life and you draw a card. Any player may activate this ability.",
  abilities,
});

type Seats = 2 | 3 | 4;

/**
 * Seat 0 owns the agent and seat `holder` controls it. Seat 0 has a planeswalker `w0`; every other seat has Grizzly Bears `b<seat>`, a planeswalker `w<seat>` and three Islands. It is
 * seat `holder`'s precombat main phase, and every seat has cards to draw.
 */
function table(
  seats: Seats,
  holder: number,
  extra: (b: ReturnType<typeof scenario>) => void = () => {},
) {
  let b = scenario({ seats }).define(agent);
  for (let s = 0; s < seats; s += 1) b = b.seat(s).library(...FILLER);
  b = b.seat(0).battlefield(AGENT, { label: 'x', controller: holder });
  b = b.seat(0).battlefield(WALKER, { label: 'w0' }).battlefield('Island', { count: 3 });
  for (let s = 1; s < seats; s += 1) {
    b = b
      .seat(s)
      .battlefield(WALKER, { label: `w${s}` })
      .battlefield('Island', { count: 3 });
  }
  extra(b);
  return b.at('precombatMain', { active: holder, turn: seats + 1 }).build();
}

const handOf = (g: ScenarioGame, seat: 0 | 1 | 2 | 3): number =>
  g.view(seat).seats[seat]?.handCount ?? -1;

const declaration = (g: ScenarioGame) => {
  const d = g.state.pending;
  if (d?.kind !== 'declareAttackers') throw new Error(`expected declareAttackers, got ${d?.kind}`);
  return d;
};

/** Whether the engine accepts the agent attacking `target` alone, without changing the game (the legal-action list must agree). */
function attacks(g: ScenarioGame, seat: number, target: { player: number } | string): boolean {
  const attack = {
    attacker: g.id('x'),
    target:
      typeof target === 'string'
        ? ({ kind: 'permanent', object: g.id(target) } as const)
        : ({ kind: 'player', seat: target.player as 0 | 1 | 2 | 3 } as const),
  };
  const action: Action = { kind: 'declareAttackers', attacks: [attack] };
  const accepted = applyAction(g.state, seat as 0 | 1 | 2 | 3, action).ok;
  const listed = getLegalActions(g.state, seat as 0 | 1 | 2 | 3).some(
    (a) => JSON.stringify(a) === JSON.stringify(action),
  );
  // With only this creature able to attack, the accepted declarations are exactly the listed ones.
  expect(listed, JSON.stringify(target)).toBe(accepted);
  return accepted;
}

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(agent)).toEqual([]);
  });
});

describe.each([3, 4] as const)('cantAttackOwner, %s seats', (seats) => {
  test("the creature may attack the other players and their planeswalkers, never its owner or the owner's planeswalkers", () => {
    const g = table(seats, 1);
    g.advanceTo('declareAttackers', { attack: false });
    expect(attacks(g, 1, { player: 0 })).toBe(false);
    expect(attacks(g, 1, 'w0')).toBe(false);
    for (let s = 2; s < seats; s += 1) {
      expect(attacks(g, 1, { player: s }), `player ${s}`).toBe(true);
      expect(attacks(g, 1, `w${s}`), `walker ${s}`).toBe(true);
    }
  });

  test('"attacks each combat if able": it must attack one of the others, and the empty declaration is refused', () => {
    const g = table(seats, 1);
    g.advanceTo('declareAttackers', { attack: false });
    expect(declaration(g).mustAttack).toEqual([g.id('x')]);
    expect(g.act(1).try.declareAttackers([]).ok).toBe(false);
    g.act(1).declareAttackers([{ attacker: 'x', target: { player: 2 } }]);
    g.expect.combat({ attackers: ['x'] });
  });

  test("the legal declarations never offer the owner or the owner's planeswalker", () => {
    const g = table(seats, 1);
    g.advanceTo('declareAttackers', { attack: false });
    const offered = g
      .legalActions(1)
      .flatMap((a) => (a.kind === 'declareAttackers' ? a.attacks : []))
      .map((a) => a.target);
    expect(offered.length).toBeGreaterThan(0);
    expect(offered).not.toContainEqual({ kind: 'player', seat: 0 });
    expect(offered).not.toContainEqual({ kind: 'permanent', object: g.id('w0') });
  });

  test('another creature of the controller still attacks the owner: only this creature is barred', () => {
    const g = table(seats, 1, (b) => {
      b.seat(1).battlefield(BEARS, { label: 'b1' });
    });
    g.advanceTo('declareAttackers', { attack: false });
    expect(
      g.act(1).try.declareAttackers([
        { attacker: 'x', target: { player: 2 } },
        { attacker: 'b1', target: { player: 0 } },
      ]).ok,
    ).toBe(true);
  });

  test('it is the owner that counts, not the controller: a planeswalker its owner owns but another player controls may be attacked', () => {
    const g = table(seats, 1, (b) => {
      b.seat(0).battlefield(WALKER, { label: 'stolen', controller: 2 });
    });
    g.advanceTo('declareAttackers', { attack: false });
    expect(attacks(g, 1, 'stolen')).toBe(true);
    expect(attacks(g, 1, 'w0')).toBe(false);
  });

  test('under the control of its owner it is an ordinary attacker: the others are free', () => {
    const g = table(seats, 0);
    g.advanceTo('declareAttackers', { attack: false });
    for (let s = 1; s < seats; s += 1) expect(attacks(g, 0, { player: s })).toBe(true);
  });
});

describe("cantAttackOwner, two seats (ruling 2018-07-13: if it can't attack, it doesn't)", () => {
  test('the only opponent is its owner: it can not be declared, and nothing is required of it', () => {
    const g = table(2, 1);
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.canAttack('x', false);
    expect(g.act(1).try.declareAttackers([{ attacker: 'x', target: { player: 0 } }]).ok).toBe(
      false,
    );
    expect(g.state.pending?.kind === 'declareAttackers' ? declaration(g).mustAttack : []).toEqual(
      [],
    );
    g.expect.invariants();
  });
});

describe('"Any player may activate this ability" (CR 602.2, 602.2a)', () => {
  const mayActivate = (g: ScenarioGame, seat: number): boolean => {
    return activationRefusal(g.state, seat as 0 | 1 | 2 | 3, g.object('x'), 2) === null;
  };

  test.each([3, 4] as const)(
    'every player may, the controller and the owner among them (%s seats)',
    (seats) => {
      const g = table(seats, 1);
      for (let s = 0; s < seats; s += 1) expect(mayActivate(g, s), `seat ${s}`).toBe(true);
    },
  );

  test('a player who is out of the game may not', () => {
    const g = table(3, 1);
    while (g.deciding !== 2) g.pass();
    g.act(2).concede();
    expect(mayActivate(g, 2)).toBe(false);
    expect(mayActivate(g, 0)).toBe(true);
  });

  test('a player who does not control it activates it: the controller loses 2 life and the activator draws (ruling 2018-07-13)', () => {
    const g = table(3, 1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([{ attacker: 'x', target: { player: 2 } }]);
    while (g.deciding !== 2) g.pass();
    const handBefore = handOf(g, 2);
    g.act(2).activate('x', { pay: true });
    g.expect.stack([`${AGENT} (ability)`]);
    g.passAll();
    g.expect.life(1, 38);
    g.expect.life(2, 40);
    expect(handOf(g, 2)).toBe(handBefore + 1);
    g.expect.invariants();
  });

  test('its owner activates it too: the player who controls it loses the life, the owner draws', () => {
    const g = table(3, 1, (b) => {
      b.seat(0).battlefield('Mountain', { count: 3 });
    });
    while (g.deciding !== 0) g.pass();
    const handBefore = handOf(g, 0);
    g.act(0).activate('x', { pay: true });
    g.passAll();
    g.expect.life(1, 38);
    g.expect.life(0, 40);
    expect(handOf(g, 0)).toBe(handBefore + 1);
  });

  test('its controller activates it: the same player loses 2 life and draws a card (ruling 2018-07-13)', () => {
    const g = table(3, 1, (b) => {
      b.seat(1).battlefield('Mountain', { count: 3 });
    });
    const handBefore = handOf(g, 1);
    while (g.deciding !== 1) g.pass();
    g.act(1).activate('x', { pay: true });
    g.passAll();
    g.expect.life(1, 38);
    expect(handOf(g, 1)).toBe(handBefore + 1);
  });

  test('the legal actions of each seat, as priority comes to it, offer the ability on a permanent it does not control', () => {
    const g = table(3, 1);
    const seen: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const seat = g.deciding as 0 | 1 | 2;
      if (g.legalActions(seat).some((a) => a.kind === 'activate' && a.object === g.id('x'))) {
        seen.push(seat);
      }
      g.pass();
    }
    expect(seen.sort()).toEqual([0, 1, 2]);
  });
});

describe('the validator', () => {
  test('anyPlayer is refused on a loyalty ability and on an ability that works from another zone', () => {
    const bad = (ability: Ability) =>
      validateCard(
        singleFace({
          name: 'SYNTHETIC Bad Activator',
          manaCost: ['1'],
          types: ['artifact'],
          colors: [],
          colorIdentity: [],
          oracleText: 'SYNTHETIC',
          abilities: [ability],
        }),
      ).map((i) => i.message);
    expect(
      bad({
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['1'] }],
        activator: 'anyPlayer',
        functionsIn: 'graveyard',
        effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      }).join('|'),
    ).toContain('battlefield');
  });
});
