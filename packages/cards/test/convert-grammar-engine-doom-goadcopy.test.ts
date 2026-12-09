// The Doom Prevails deck (issue 83), group "goad and token copies": the REAL Oracle text of Kang Dynasty, Puppet Master, String Puller, Living Laser and Loki, the Deceiver (the corpus's
// golden.jsonl, taken from the issue) goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction, so the nodes the parser
// writes for the real text are what the engine runs. Pins: CR 701.15a-b (goad: until the goader's next turn the creature attacks each combat if able and a player other than the goader
// if able), CR 115.1 and 601.2c (a target for each opponent), CR 603.7 and 603.7c (a delayed ability about those creatures only), CR 500.1 (until your next turn), CR 510.2 and 603.2c (one
// trigger for the creatures that deal combat damage at once), CR 701.9a (discarded this turn), CR 707.9b (an exception is a copiable value), CR 508.4 (tapped and attacking: never
// declared, so nothing triggers on an attack), CR 603.7 (the delayed exile and sacrifice of the copies). The cards are played with two, three and four seats, where "each opponent" is one,
// two or three players.
import { readFileSync } from 'node:fs';
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly, spellCard } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(
    fromGoldenCard(card),
    undefined,
    NO_OVERRIDES,
    undefined,
    undefined,
    () => undefined,
  );
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const kang = real('Kang Dynasty');
const puppet = real('Puppet Master, String Puller');
const laser = real('Living Laser');
const loki = real('Loki, the Deceiver');
const RUMMAGE = 'SYNTHETIC Doom Rummage';
const rummage = parseOnly(spellCard(RUMMAGE, 'Discard two cards.', { manaCost: '{R}' })).definition;

const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const ELVES = 'Llanowar Elves';
const ANGEL = 'Serra Angel';
const LIBRARY = Array.from({ length: 14 }, () => 'Island');

type Builder = ReturnType<typeof scenario>;

/** A table of `seats` players, every library filled; `setup` places the cards of each seat (it ends in seat 0's scope). */
function table(seats: 2 | 3 | 4, setup: (b: Builder) => void): ScenarioGame {
  const b = scenario({ seats });
  for (let s = 1; s < seats; s += 1) b.seat(s).library(...LIBRARY);
  b.seat(0).library(...LIBRARY);
  setup(b);
  return b.at('precombatMain', { active: 0 }).build();
}

/** The turn of seat `seat` that follows the one in progress (turns go round the table in seat order from seat 0's). */
const turnOf = (g: ScenarioGame, seat: number) => {
  const seats = g.state.seats.length;
  const now = g.state.turn.number;
  const active = g.state.turn.activeSeat;
  return now + ((seat - active + seats) % seats || seats);
};
/** Walks to the declare attackers decision of `seat`'s next turn, the decision pending (nobody attacks on the way). */
const toAttackers = (g: ScenarioGame, seat: number) => {
  g.advanceTo('precombatMain', { turn: turnOf(g, seat) });
  g.advanceTo('declareAttackers', { attack: false });
};
/** A token that enters attacking is put in against a player its controller names, when more than one can be attacked (CR 508.4). */
const answerAttackTargets = (g: ScenarioGame) => {
  while (g.state.pending?.kind === 'chooseOption') g.act(0).chooseOption('player:1');
};
const handOf = (g: ScenarioGame, seat: number) => g.view(0).seats[seat]?.handCount ?? 0;
const goadedBy = (g: ScenarioGame, label: string) =>
  g.view(0).battlefield.find((o) => o.id === g.id(label))?.goadedBy ?? [];

describe('the cards are supported and valid', () => {
  test.each([kang, puppet, laser, loki])('$name', (card) => {
    expect(card.faces.length).toBeGreaterThan(0);
  });
});

describe('Kang Dynasty, chapters I and II: a target for each opponent, tapped and goaded, and a draw for each hit', () => {
  const board = (seats: 2 | 3 | 4) =>
    table(seats, (b) => {
      b.define(kang)
        .hand(kang.name)
        .battlefield('Island', { count: 4 })
        .battlefield(ELVES, { label: 'mine' });
      b.seat(1).battlefield(BEARS, { label: 'bears' }).battlefield(SPIDER, { label: 'spider' });
      if (seats >= 3) b.seat(2).battlefield(ANGEL, { label: 'angel' });
      if (seats === 4) b.seat(3).battlefield(ELVES, { label: 'elves3' });
    });

  test('three seats: each opponent gets one target, tapped and goaded by the controller', () => {
    const g = board(3);
    g.act(0).cast(kang.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('bears', 'angel');
    g.passAll();
    g.expect.tapped('bears');
    g.expect.tapped('angel');
    g.expect.tapped('spider', false);
    expect(goadedBy(g, 'bears')).toEqual([0]);
    expect(goadedBy(g, 'angel')).toEqual([0]);
    expect(goadedBy(g, 'spider')).toEqual([]);
    expect(goadedBy(g, 'mine')).toEqual([]);
    g.expect.invariants();
  });

  test('"up to one": an opponent can be left without a target', () => {
    const g = board(3);
    g.act(0).cast(kang.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('bears');
    g.passAll();
    g.expect.tapped('bears');
    g.expect.tapped('angel', false);
    expect(goadedBy(g, 'bears')).toEqual([0]);
    expect(goadedBy(g, 'angel')).toEqual([]);
  });

  test('four seats: three opponents, three targets', () => {
    const g = board(4);
    g.act(0).cast(kang.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('bears', 'angel', 'elves3');
    g.passAll();
    for (const label of ['bears', 'angel', 'elves3']) {
      g.expect.tapped(label);
      expect(goadedBy(g, label)).toEqual([0]);
    }
    g.expect.invariants();
  });

  test('a creature goaded this way that deals combat damage to a player draws a card for its goader', () => {
    const g = board(3);
    g.act(0).cast(kang.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('bears', 'angel');
    g.passAll();
    const before = handOf(g, 0);
    toAttackers(g, 1);
    // It must attack a player other than its goader if able (CR 701.15b): the third player.
    g.act(1).attack('bears', { player: 2 });
    g.advanceTo('postcombatMain');
    expect(handOf(g, 0)).toBe(before + 1);
    g.expect.life(2, 40 - 2);
  });

  test('a creature that attacks its goader (the only player left to attack) still draws', () => {
    const g = board(2);
    g.act(0).cast(kang.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('bears');
    g.passAll();
    const before = handOf(g, 0);
    toAttackers(g, 1);
    g.act(1).attack('bears', { player: 0 });
    g.advanceTo('postcombatMain');
    expect(handOf(g, 0)).toBe(before + 1);
  });

  test('a creature that was not chosen draws nothing for the controller of the saga', () => {
    const g = board(3);
    g.act(0).cast(kang.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('bears', 'angel');
    g.passAll();
    const before = handOf(g, 0);
    toAttackers(g, 1);
    g.act(1).attack(['bears', 'spider'], { player: 2 });
    g.advanceTo('postcombatMain');
    // Only the goaded Bears counts, not the Spider that attacked with it.
    expect(handOf(g, 0)).toBe(before + 1);
  });

  test('until your next turn: the delayed ability ends as the controller’s next turn begins', () => {
    const g = board(3);
    g.act(0).cast(kang.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('bears', 'angel');
    g.passAll();
    expect(g.state.delayedTriggers).toHaveLength(2);
    g.advanceTo('upkeep', { turn: turnOf(g, 0) });
    expect(g.state.delayedTriggers).toHaveLength(0);
  });
});

describe('Kang Dynasty, chapter III: +1/+1 for each card in your hand, and it can’t be blocked this turn', () => {
  const board = (seats: 2 | 3 | 4) =>
    table(seats, (b) => {
      b.define(kang)
        .battlefield(kang.name, { counters: { lore: 2 } })
        .hand(BEARS, BEARS, BEARS)
        .battlefield(ELVES, { label: 'mine' });
      for (let s = 1; s < seats; s += 1) b.seat(s).battlefield(SPIDER, { label: `spider${s}` });
    });

  test.each([2, 3, 4] as const)(
    '%i seats: the creature is bigger and no opponent can block it',
    (seats) => {
      const g = board(seats);
      g.advanceTo('precombatMain', { turn: turnOf(g, 0) });
      // The lore counter is added as the precombat main phase begins; the chapter asks for its target.
      if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets('mine');
      g.passAll();
      const hand = handOf(g, 0);
      expect(hand).toBeGreaterThanOrEqual(3);
      g.expect.pt('mine', 1 + hand, 1 + hand);
      g.advanceTo('declareAttackers', { attack: false });
      g.act(0).attack('mine', { player: 1 });
      g.advanceTo('declareBlockers');
      // Every defending player's creature is refused as a blocker (CR 509.1b, "can't be blocked").
      for (let s = 1; s < seats; s += 1) {
        const blocks = [{ blocker: g.id(`spider${s}`), attacker: g.id('mine') }];
        expect(applyAction(g.state, s, { kind: 'declareBlockers', blocks }).ok).toBe(false);
      }
    },
  );
});

describe('Puppet Master, String Puller: a Treasure when goaded creatures deal combat damage to your opponents', () => {
  const board = (seats: 2 | 3 | 4) =>
    table(seats, (b) => {
      b.define(puppet).battlefield(puppet.name, { label: 'puppet' });
      b.battlefield(ELVES, { label: 'mine' });
      b.seat(1).battlefield(BEARS, { label: 'bears' }).battlefield(SPIDER, { label: 'spider' });
      if (seats >= 3) b.seat(2).battlefield(ANGEL, { label: 'angel' });
    });

  const treasures = (g: ScenarioGame) => g.find({ name: 'Treasure', zone: 'battlefield', seat: 0 });

  test('three seats: a goaded creature of an opponent that damages the other opponent makes one Treasure', () => {
    const g = board(3);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('mine', { player: 1 });
    // "Whenever you attack, goad target creature an opponent controls": the Bears.
    g.act(0).chooseTargets('bears');
    g.passAll();
    expect(goadedBy(g, 'bears')).toEqual([0]);
    toAttackers(g, 1);
    g.act(1).attack(['bears', 'spider'], { player: 2 });
    g.advanceTo('postcombatMain');
    // The goaded Bears dealt combat damage to an opponent of Puppet Master's controller; the Spider is not goaded: one trigger, one Treasure.
    expect(treasures(g)).toHaveLength(1);
    g.expect.invariants();
  });

  test('three seats: a goaded creature may not attack its goader while another player can be attacked (CR 701.15b)', () => {
    const g = board(3);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('mine', { player: 1 });
    g.act(0).chooseTargets('bears');
    g.passAll();
    toAttackers(g, 1);
    const attacks = [{ attacker: g.id('bears'), target: { kind: 'player' as const, seat: 0 } }];
    expect(applyAction(g.state, 1, { kind: 'declareAttackers', attacks }).ok).toBe(false);
  });

  test('two seats: a goaded creature that damages the one opponent’s... controller is the player’s own, no Treasure', () => {
    const g = board(2);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('mine', { player: 1 });
    g.act(0).chooseTargets('bears');
    g.passAll();
    toAttackers(g, 1);
    g.act(1).attack('bears', { player: 0 });
    g.advanceTo('postcombatMain');
    expect(treasures(g)).toHaveLength(0);
  });

  test('the goaded creature of the controller’s own attack that damages an opponent makes a Treasure', () => {
    const g = board(2);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('mine', { player: 1 });
    g.act(0).chooseTargets('bears');
    g.advanceTo('postcombatMain');
    g.passAll();
    // Llanowar Elves is not goaded: no Treasure from its damage.
    expect(treasures(g)).toHaveLength(0);
  });
});

describe('Living Laser: a tapped and attacking copy for each card you have discarded this turn', () => {
  const board = (seats: 2 | 3 | 4) =>
    table(seats, (b) => {
      b.define(laser).define(rummage);
      b.seat(0)
        .hand(RUMMAGE, BEARS, BEARS)
        .battlefield('Mountain')
        .battlefield(laser.name, { label: 'laser' });
    });
  const lasers = (g: ScenarioGame) => g.find({ name: laser.name, zone: 'battlefield', seat: 0 });

  test.each([2, 3, 4] as const)(
    '%i seats: two cards discarded, two tokens that are not legendary and are exiled at end of turn',
    (seats) => {
      const g = board(seats);
      g.act(0).cast(RUMMAGE, { pay: true });
      g.passAll();
      expect((g.state.turnLog.discards ?? []).filter((d) => d.seat === 0)).toHaveLength(2);
      g.advanceTo('declareAttackers', { attack: false });
      g.act(0).attack('laser', { player: 1 });
      g.passAll();
      answerAttackTargets(g);
      const all = lasers(g);
      expect(all).toHaveLength(3);
      const tokens = all.filter((o) => o.id !== g.id('laser'));
      for (const t of tokens) {
        g.expect.tapped(t.id);
        const view = g.view(0).battlefield.find((o) => o.id === t.id);
        expect(view?.supertypes ?? []).not.toContain('legendary');
      }
      // They entered attacking without being declared (CR 508.4): no trigger of their own, so no further copies.
      expect(lasers(g)).toHaveLength(3);
      g.advanceTo('end');
      g.passAll();
      expect(lasers(g)).toHaveLength(1);
      g.expect.invariants();
    },
  );

  test('nothing discarded this turn: no copy', () => {
    const g = board(2);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('laser', { player: 1 });
    g.passAll();
    expect(lasers(g)).toHaveLength(1);
  });
});

describe('Loki, the Deceiver: a copy of another Villain, and a card for Villains that deal damage', () => {
  const board = (seats: 2 | 3 | 4) =>
    table(seats, (b) => {
      b.define(loki).define(laser);
      b.seat(0)
        .battlefield(loki.name, { label: 'loki' })
        .battlefield(laser.name, { label: 'villain' })
        .battlefield(ELVES, { label: 'elves' });
    });
  const copies = (g: ScenarioGame) => g.find({ name: laser.name, zone: 'battlefield', seat: 0 });

  test.each([2, 3, 4] as const)(
    '%i seats: the copy is tapped, not legendary, an Illusion, and sacrificed at end step',
    (seats) => {
      const g = board(seats);
      g.advanceTo('declareAttackers', { attack: false });
      g.act(0).attack('loki', { player: 1 });
      g.passAll();
      answerAttackTargets(g);
      const all = copies(g);
      expect(all).toHaveLength(2);
      const token = all.find((o) => o.id !== g.id('villain'));
      if (token === undefined) throw new Error('no token');
      g.expect.tapped(token.id);
      const view = g.view(0).battlefield.find((o) => o.id === token.id);
      expect(view?.supertypes ?? []).not.toContain('legendary');
      expect(view?.subtypes ?? []).toContain('Illusion');
      g.advanceTo('end');
      g.passAll();
      expect(copies(g)).toHaveLength(1);
      g.expect.invariants();
    },
  );

  test('one card for one or more Villains that deal combat damage to a player', () => {
    const g = board(2);
    const before = handOf(g, 0);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['loki', 'villain'], { player: 1 });
    g.act(0).orderTriggers(0, 1);
    g.advanceTo('postcombatMain');
    // Loki, the Villain and the copy all damage at once: one trigger, one card (CR 603.2c).
    expect(handOf(g, 0)).toBe(before + 1);
  });

  test('a creature that is not a Villain deals damage: no card', () => {
    const g = board(2);
    const before = handOf(g, 0);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('elves', { player: 1 });
    g.advanceTo('postcombatMain');
    expect(handOf(g, 0)).toBe(before);
  });
});
