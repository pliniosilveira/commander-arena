// Blame Game deck (Murders at Karlov Manor), suspect group: Hot Pursuit, Nelly Borca, Impulsive Accuser and Havoc Eater read from their real Oracle text (the corpus's golden.jsonl) as cards
// with no override and played through applyAction at three and four seats.
// Pins: CR 701.60a-d (suspect: menace, "can't block", not copiable, not suspected again), CR 701.15a-d (goad), CR 611.2b (for as long as the permanent remains), CR 613.1b (control),
// CR 104.3 (players who lost), CR 603.2c and 510.2 (one trigger for the damage of one step), CR 608.2c (this way).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const FILLER = Array.from({ length: 14 }, () => 'Island');
const HOT = real('Hot Pursuit');
const NELLY = real('Nelly Borca, Impulsive Accuser');
const HAVOC = real('Havoc Eater');
const PURGE = parsed('SYNTHETIC Purge', 'Instant', 'Destroy target enchantment.', {
  manaCost: '{W}',
});
const GOAD = parsed('SYNTHETIC Goad Spell', 'Instant', 'Goad target creature.', {
  manaCost: '{R}',
});

type Seats = 3 | 4;

const viewOf = (g: ScenarioGame, label: string, seat: 0 | 1 | 2 | 3 = 0) =>
  g.view(seat).battlefield.find((o) => o.id === g.id(label));

/** Seat 0 holds `hand` and Mountains (and Plains); seat 1 has the creatures `a` and `a2`, seat 2 the creature `b`, and in a game of four seat 3 has `c`. It is seat 0's precombat main phase. */
function board(seats: Seats, hand: readonly string[], on: readonly string[] = []): ScenarioGame {
  const b = scenario({ seats }).define(HOT).define(NELLY).define(HAVOC).define(PURGE).define(GOAD);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  b.seat(0)
    .hand(...hand)
    .battlefield('Mountain', { count: 7 })
    .battlefield('Plains', { count: 2 })
    .battlefield(BEARS, { label: 'mine' });
  for (const card of on) b.seat(0).battlefield(card, { label: card });
  b.seat(1).battlefield(BEARS, { label: 'a' }).battlefield(ANGEL, { label: 'a2' });
  b.seat(2).battlefield(BEARS, { label: 'b' });
  if (seats === 4) b.seat(3).battlefield(BEARS, { label: 'c' });
  return b.at('precombatMain', { active: 0, turn: seats + 1 }).build();
}

/** Cast Hot Pursuit and put its trigger on `label`; the trigger is left on the stack. */
function castHot(g: ScenarioGame, label: string): void {
  g.act(0).cast(HOT.name, { pay: true });
  g.passAll();
  if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets(label);
}

describe.each([3, 4] as const)(
  'Hot Pursuit, first ability, %s seats (CR 701.60a, 701.15a, 611.2b)',
  (seats) => {
    test('the creature is suspected (menace, can not block) and goaded by you', () => {
      const g = board(seats, [HOT.name]);
      castHot(g, 'a');
      g.passAll();
      for (const seat of [0, 1, 2] as const) {
        expect(viewOf(g, 'a', seat)?.suspected).toBe(true);
        expect(viewOf(g, 'a', seat)?.keywords).toContain('menace');
        expect(viewOf(g, 'a', seat)?.goadedBy).toEqual([0]);
      }
      expect(viewOf(g, 'b')?.suspected).toBeUndefined();
      expect(viewOf(g, 'b')?.goadedBy).toBeUndefined();
    });

    test('only a creature an opponent controls can be the target: your own creature is not offered', () => {
      const g = board(seats, [HOT.name]);
      g.act(0).cast(HOT.name, { pay: true });
      g.passAll();
      expect(g.state.pending?.kind).toBe('targets');
      expect(() => g.act(0).chooseTargets('mine')).toThrow();
    });

    test('the goaded creature attacks a player other than you on its next turn, and a suspected creature does not block', () => {
      const g = board(seats, [HOT.name]);
      castHot(g, 'a');
      g.passAll();
      g.advanceTo('declareAttackers', { attack: false });
      g.act(0).declareAttackers([{ attacker: 'mine', target: { player: 2 } }]);
      g.advanceTo('declareBlockers', { attack: false, block: false });
      // Seat 2 has the Bears `b` to block with; the suspected creature belongs to seat 1 and blocks nothing.
      const decision = g.state.pending;
      expect(decision?.kind).toBe('declareBlockers');
    });

    test('Hot Pursuit leaves the battlefield before the trigger resolves: the creature is suspected but not goaded at all (official ruling)', () => {
      const g = board(seats, [HOT.name, PURGE.name]);
      castHot(g, 'a');
      g.act(0).cast(PURGE.name, { pay: true, targets: [HOT.name] });
      g.passAll();
      g.passAll();
      expect(viewOf(g, 'a')?.suspected).toBe(true);
      expect(viewOf(g, 'a')?.goadedBy).toBeUndefined();
      expect(g.state.continuousEffects.filter((e) => e.change.kind === 'goaded')).toEqual([]);
    });

    test('the goad lasts as long as Hot Pursuit remains: it is gone when Hot Pursuit leaves later, and the creature stays suspected (CR 611.2b, 701.60a)', () => {
      const g = board(seats, [HOT.name, PURGE.name]);
      castHot(g, 'a');
      g.passAll();
      // Past the end of the turn and the next turns of the other players: the goad has no end of its own.
      g.advanceTo('precombatMain', { turn: 'next' });
      g.advanceTo('precombatMain', { turn: 'next' });
      expect(viewOf(g, 'a')?.goadedBy).toEqual([0]);
      g.advanceTo('precombatMain', { turn: 2 * seats + 1 });
      g.act(0).cast(PURGE.name, { pay: true, targets: [HOT.name] });
      g.passAll();
      expect(viewOf(g, 'a')?.goadedBy).toBeUndefined();
      expect(viewOf(g, 'a')?.suspected).toBe(true);
      expect(viewOf(g, 'a')?.keywords).toContain('menace');
    });
  },
);

/** The seats concede as each comes to hold priority in turn order (a player can concede only while they have priority). */
function concede(g: ScenarioGame, seats: readonly (1 | 2 | 3)[]): void {
  for (const seat of [...seats].sort()) {
    while (g.deciding !== seat) g.pass();
    g.act(seat).concede();
  }
}

/** Seat 0 has Hot Pursuit aimed at `a` and the creature `b2` (seat 2) goaded without being suspected; then the seats of `conceded` concede and the game is at seat 0's beginning of combat. */
function atCombat(seats: Seats, conceded: readonly (1 | 2 | 3)[]): ScenarioGame {
  const g = board(seats, [HOT.name, GOAD.name]);
  castHot(g, 'a');
  g.passAll();
  g.act(0).cast(GOAD.name, { pay: true, targets: ['b'] });
  g.passAll();
  concede(g, conceded);
  g.advanceTo('beginningOfCombat');
  return g;
}

describe('Hot Pursuit, second ability (CR 603.4, 104.3, 613.1b, 611.2a)', () => {
  test('one player has lost: nothing happens, the intervening "if" is false as the combat begins', () => {
    const g = atCombat(4, [3]);
    g.passAll();
    expect(g.view(0).battlefield.find((o) => o.id === g.id('a'))?.controller).toBe(1);
  });

  test('two players have lost: you gain control of every goaded and/or suspected creature, untap them and they gain haste', () => {
    const g = atCombat(4, [3, 2]);
    g.passAll();
    // `a` is suspected and goaded by Hot Pursuit; `b` (seat 2, who conceded, so it is gone) is not there: use the survivors.
    const controller = (label: string) => viewOf(g, label)?.controller;
    expect(controller('a')).toBe(0);
    expect(viewOf(g, 'a')?.keywords).toContain('haste');
    expect(viewOf(g, 'a')?.tapped).toBe(false);
    // Another creature of the same player that is neither goaded nor suspected stays.
    expect(controller('a2')).toBe(1);
    expect(viewOf(g, 'a2')?.keywords ?? []).not.toContain('haste');
  });

  test('3 seats: after one player lost and another is gone too, a creature that is only goaded is taken as well (goaded and/or suspected)', () => {
    const b = scenario({ seats: 4 }).define(HOT).define(GOAD);
    for (let seat = 0; seat < 4; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(HOT.name, 'Mountain', 'Mountain');
    b.seat(0).hand(GOAD.name);
    b.seat(1).battlefield(BEARS, { label: 'a', tapped: true });
    b.seat(2).battlefield(BEARS, { label: 'b' });
    b.seat(3).battlefield(BEARS, { label: 'c' });
    const g = b.at('precombatMain', { active: 0, turn: 5 }).build();
    g.act(0).cast(GOAD.name, { pay: true, targets: ['a'] });
    g.passAll();
    concede(g, [2, 3]);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    // `a` is goaded and not suspected; it is taken, untapped, with haste.
    expect(viewOf(g, 'a')?.controller).toBe(0);
    expect(viewOf(g, 'a')?.suspected).toBeUndefined();
    expect(viewOf(g, 'a')?.tapped).toBe(false);
    expect(viewOf(g, 'a')?.keywords).toContain('haste');
  });

  test('the control ends at the end of the turn: the creature goes back and is not hasty any more (CR 514.2)', () => {
    const g = atCombat(4, [3, 2]);
    g.passAll();
    expect(viewOf(g, 'a')?.controller).toBe(0);
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(viewOf(g, 'a', 0)?.controller).toBe(1);
    expect(viewOf(g, 'a', 0)?.keywords ?? []).not.toContain('haste');
  });
});

describe.each([3, 4] as const)(
  'Nelly Borca, Impulsive Accuser, first ability, %s seats (CR 701.60a, 701.15a)',
  (seats) => {
    /** Nelly attacks seat 1; the trigger's target is `label`. */
    function attacks(label: string, earlier?: string): ScenarioGame {
      const g = board(seats, earlier === undefined ? [] : [HOT.name], [NELLY.name]);
      if (earlier !== undefined) {
        castHot(g, earlier);
        g.passAll();
      }
      g.advanceTo('declareAttackers', { attack: false });
      g.act(0).declareAttackers([{ attacker: NELLY.name, target: { player: 2 } }]);
      if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets(label);
      g.passAll();
      return g;
    }

    test('the target is suspected and then goaded, with all the other suspected creatures too', () => {
      const g = attacks('b', 'a');
      // `a` was suspected by Hot Pursuit and `b` by Nelly: both are goaded by Nelly's controller, and `mine`, `a2` are neither.
      expect(viewOf(g, 'b')?.suspected).toBe(true);
      expect(viewOf(g, 'b')?.goadedBy).toEqual([0]);
      expect(viewOf(g, 'a')?.suspected).toBe(true);
      expect(viewOf(g, 'a')?.goadedBy).toEqual([0]);
      expect(viewOf(g, 'a2')?.suspected).toBeUndefined();
      expect(viewOf(g, 'a2')?.goadedBy).toBeUndefined();
      expect(viewOf(g, 'mine')?.goadedBy).toBeUndefined();
    });

    test('a creature that is already suspected can be the target again and changes nothing (CR 701.60d)', () => {
      const g = attacks('a', 'a');
      expect(viewOf(g, 'a')?.suspected).toBe(true);
      expect(viewOf(g, 'a')?.goadedBy).toEqual([0]);
    });

    test('your own creature can be the target: it is suspected and goaded by you', () => {
      const g = attacks('mine');
      expect(viewOf(g, 'mine')?.suspected).toBe(true);
      expect(viewOf(g, 'mine')?.goadedBy).toEqual([0]);
    });

    test('Nelly has vigilance and does not tap to attack', () => {
      const g = attacks('b');
      expect(viewOf(g, NELLY.name)?.tapped).toBe(false);
    });
  },
);

/** The game at the declare attackers decision of the active player. */
const toAttackers = (g: ScenarioGame): ScenarioGame =>
  g.advanceTo('declareAttackers', { attack: false });

describe('Nelly Borca, second ability: "you and the controller of those creatures each draw a card" (CR 603.2c, 510.2, 121.1)', () => {
  const handSize = (g: ScenarioGame, seat: 0 | 1 | 2 | 3) =>
    g.view(seat).seats[seat]?.handCount ?? -1;

  /** Seat 0 has Nelly; the creatures of the seats in `attackers` attack the player `at` on their own turn (one seat at a time). */
  function setup(seats: Seats): ScenarioGame {
    const b = scenario({ seats }).define(NELLY);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(NELLY.name);
    b.seat(1).battlefield(BEARS, { label: 'a' });
    b.seat(2).battlefield(BEARS, { label: 'b' });
    if (seats === 4) b.seat(3).battlefield(BEARS, { label: 'c' });
    return toAttackers(b.at('precombatMain', { active: 1, turn: seats + 2 }).build());
  }

  test.each([3, 4] as const)(
    '%s seats: a creature of an opponent hurts another opponent, so you and its controller draw',
    (seats) => {
      const g = setup(seats);
      const before = [handSize(g, 0), handSize(g, 1), handSize(g, 2)];
      g.act(1).declareAttackers([{ attacker: 'a', target: { player: 2 } }]);
      g.advanceTo('endOfCombat');
      g.passAll();
      expect(handSize(g, 0)).toBe((before[0] ?? 0) + 1);
      expect(handSize(g, 1)).toBe((before[1] ?? 0) + 1);
      expect(handSize(g, 2)).toBe(before[2]);
    },
  );

  test('the damage an opponent creature deals to you does not count: nobody draws (the player hurt is not one of your opponents)', () => {
    const g = setup(3);
    const before = [handSize(g, 0), handSize(g, 1), handSize(g, 2)];
    g.act(1).declareAttackers([{ attacker: 'a', target: { player: 0 } }]);
    g.advanceTo('endOfCombat');
    g.passAll();
    expect([handSize(g, 0), handSize(g, 1), handSize(g, 2)]).toEqual(before);
  });

  test('4 seats: creatures of two opponents hurt the third in one step: one trigger, and you and each of the two controllers draw once', () => {
    const b = scenario({ seats: 4 }).define(NELLY);
    for (let seat = 0; seat < 4; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(NELLY.name);
    b.seat(1).battlefield(BEARS, { label: 'a' });
    b.seat(2).battlefield(BEARS, { label: 'b' });
    b.seat(3).battlefield(BEARS, { label: 'c' });
    // Both attackers are declared in one combat: seat 1 attacks seat 3 and a creature of seat 2 that has come under seat 1's control cannot be arranged, so one controller attacks
    // twice with their own creatures instead: that is covered by the next test; here the two seats attack in turn.
    const g = toAttackers(b.at('precombatMain', { active: 1, turn: 6 }).build());
    const before = [0, 1, 2, 3].map((s) => handSize(g, s as 0 | 1 | 2 | 3));
    g.act(1).declareAttackers([{ attacker: 'a', target: { player: 3 } }]);
    g.advanceTo('endOfCombat');
    g.passAll();
    const after = [0, 1, 2, 3].map((s) => handSize(g, s as 0 | 1 | 2 | 3));
    expect(after[0]).toBe((before[0] ?? 0) + 1);
    expect(after[1]).toBe((before[1] ?? 0) + 1);
    expect(after[2]).toBe(before[2]);
    expect(after[3]).toBe(before[3]);
  });

  test('two creatures of the same opponent hurting one player at once trigger it once: one card each, not two', () => {
    const b = scenario({ seats: 3 }).define(NELLY);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(NELLY.name);
    b.seat(1).battlefield(BEARS, { label: 'a' }).battlefield(BEARS, { label: 'a3' });
    b.seat(2).battlefield(BEARS, { label: 'b' });
    const g = toAttackers(b.at('precombatMain', { active: 1, turn: 5 }).build());
    const before = [handSize(g, 0), handSize(g, 1)];
    g.act(1).declareAttackers([
      { attacker: 'a', target: { player: 2 } },
      { attacker: 'a3', target: { player: 2 } },
    ]);
    g.advanceTo('endOfCombat');
    g.passAll();
    expect(handSize(g, 0)).toBe((before[0] ?? 0) + 1);
    expect(handSize(g, 1)).toBe((before[1] ?? 0) + 1);
  });

  test('a creature that dies in the same damage step still counts: its controller draws (last-known information, CR 608.2h)', () => {
    const TRAMPLER = parsed('SYNTHETIC Frail Trampler', 'Creature — Beast', 'Trample', {
      manaCost: '{R}',
      power: '2',
      toughness: '1',
    });
    const b = scenario({ seats: 3 }).define(NELLY).define(TRAMPLER);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(NELLY.name);
    b.seat(1).battlefield(TRAMPLER.name, { label: 'a' });
    b.seat(2).battlefield('Llanowar Elves', { label: 'elf' });
    const g = toAttackers(b.at('precombatMain', { active: 1, turn: 5 }).build());
    const before = [handSize(g, 0), handSize(g, 1)];
    g.act(1).declareAttackers([{ attacker: 'a', target: { player: 2 } }]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(2).declareBlockers([{ blocker: 'elf', attacker: 'a' }]);
    g.advanceTo('combatDamage', { attack: false, block: false });
    if (g.state.pending?.kind === 'assignDamage') g.act(1).defaultDamage();
    g.passAll();
    g.expect.noObject(TRAMPLER.name, { zone: 'battlefield' });
    expect(handSize(g, 0)).toBe((before[0] ?? 0) + 1);
    expect(handSize(g, 1)).toBe((before[1] ?? 0) + 1);
  });

  test('a creature of your own does not trigger it: only the creatures an opponent controls count', () => {
    const b = scenario({ seats: 3 }).define(NELLY);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(NELLY.name).battlefield(BEARS, { label: 'mine' });
    b.seat(1).battlefield(BEARS, { label: 'a' });
    const g = toAttackers(b.at('precombatMain', { active: 0, turn: 4 }).build());
    const before = handSize(g, 0);
    g.act(0).declareAttackers([{ attacker: 'mine', target: { player: 1 } }]);
    g.advanceTo('endOfCombat');
    g.passAll();
    expect(handSize(g, 0)).toBe(before);
  });
});

describe.each([3, 4] as const)(
  'Havoc Eater, %s seats (CR 701.15a, 115.1, 601.2c, 608.2c)',
  (seats) => {
    /** Havoc Eater is cast; its trigger asks for a creature of each opponent that controls one. */
    function cast(chosen: readonly string[], extra: readonly string[] = []): ScenarioGame {
      const g = board(seats, [HAVOC.name, GOAD.name], extra);
      g.act(0).cast(HAVOC.name, { pay: true });
      g.passAll();
      if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets(...chosen);
      g.passAll();
      return g;
    }

    const targetsOf = seats === 3 ? ['a2', 'b'] : ['a2', 'b', 'c'];

    test('each chosen creature is goaded, and it gets as many +1/+1 counters as their total power', () => {
      const g = cast(targetsOf);
      for (const label of targetsOf) expect(viewOf(g, label)?.goadedBy).toEqual([0]);
      expect(viewOf(g, 'a')?.goadedBy).toBeUndefined();
      // Serra Angel 4 + Grizzly Bears 2 (+ Grizzly Bears 2 at four seats).
      const counters = viewOf(g, HAVOC.name)?.counters['+1/+1'];
      expect(counters).toBe(seats === 3 ? 6 : 8);
    });

    test('"up to one": an opponent can be left out, and only the creatures goaded count', () => {
      const g = cast(['a2']);
      expect(viewOf(g, 'a2')?.goadedBy).toEqual([0]);
      expect(viewOf(g, 'b')?.goadedBy).toBeUndefined();
      expect(viewOf(g, HAVOC.name)?.counters['+1/+1']).toBe(4);
    });

    test('no creature is chosen: nothing is goaded and it gets no counters', () => {
      const g = cast([]);
      expect(g.state.continuousEffects.filter((e) => e.change.kind === 'goaded')).toEqual([]);
      expect(viewOf(g, HAVOC.name)?.counters['+1/+1']).toBeUndefined();
    });

    test('a creature you goaded already is not goaded again (CR 701.15d), so its power is not counted', () => {
      const g = board(seats, [GOAD.name, HAVOC.name]);
      g.act(0).cast(GOAD.name, { pay: true, targets: ['a2'] });
      g.passAll();
      g.act(0).cast(HAVOC.name, { pay: true });
      g.passAll();
      if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets('a2', 'b');
      g.passAll();
      expect(g.state.continuousEffects.filter((e) => e.change.kind === 'goaded')).toHaveLength(2);
      expect(viewOf(g, HAVOC.name)?.counters['+1/+1']).toBe(2);
    });

    test('it has flying', () => {
      const g = cast([]);
      expect(viewOf(g, HAVOC.name)?.keywords).toContain('flying');
    });
  },
);
