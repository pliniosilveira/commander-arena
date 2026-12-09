// Group 3 of the Corrupting Influence deck (issue 152): the real text of Contaminant Grafter ("whenever one or more creatures you control deal combat damage to one or more players,
// proliferate"), Norn's Decree, Grafted Exoskeleton ("whenever this Equipment becomes unattached from a permanent, sacrifice that permanent") and Noxious Assault ("whenever a creature
// blocks this turn, its controller gets a poison counter"), played through the engine, for 2, 3 and 4 seats.
// Pins: CR 603.2c and 510.2 (one trigger for the whole combat damage event of "one or more players"; one for the creatures of each opponent), CR 701.34a (proliferate), CR 122.1 and
// 704.5c (poison counters), CR 508.1b and 603.4 (the players being attacked, read from the declaration), CR 701.3d (becoming unattached), CR 701.21a (only a permanent you control is
// sacrificed), CR 603.7 and 509.1g (a delayed ability for the turn about each blocker), CR 514.2 (it ends with the turn).
import { type ScenarioBuilder, type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const GRAFTER = real('Contaminant Grafter');
const DECREE = real("Norn's Decree");
const EXOSKELETON = real('Grafted Exoskeleton');
const ASSAULT = real('Noxious Assault');
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 14 }, () => 'Island');

function table(seats: 2 | 3 | 4): ScenarioBuilder {
  const b = scenario({ seats }).define(GRAFTER).define(DECREE).define(EXOSKELETON).define(ASSAULT);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  return b;
}

/** `attacker` declares `declared` (label, defender) and nobody blocks; combat damage is dealt and the triggers are put on the stack. */
function attackUnblocked(
  g: ScenarioGame,
  attacker: number,
  declared: readonly (readonly [label: string, defender: number])[],
): void {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(attacker).declareAttackers(
    declared.map(([label, player]) => ({ attacker: label, target: { player } })),
  );
  g.advanceTo('declareBlockers');
  if (g.state.pending?.kind === 'declareBlockers') g.act(g.deciding).declareBlockers([]);
  g.advanceTo('combatDamage');
}

const poison = (g: ScenarioGame, seat: number) => g.state.seats[seat]?.poison ?? -1;
const hand = (g: ScenarioGame, seat: number) => g.state.seats[seat]?.hand.length ?? -1;

describe('Contaminant Grafter: one proliferate for the whole combat damage event (CR 603.2c, 510.2, 701.34a)', () => {
  const grafterGame = (seats: 2 | 3 | 4) => {
    const b = table(seats);
    b.seat(0)
      .battlefield(GRAFTER.name, { label: 'grafter' })
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'carrier', counters: { '+1/+1': 1 } });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  /** Answers every proliferate prompt by choosing the carrier; returns how many there were. */
  const proliferations = (g: ScenarioGame): number => {
    let asked = 0;
    for (let i = 0; i < 6; i += 1) {
      if (g.state.pending === null || g.state.pending.kind === 'priority') g.passAll();
      const pending = g.state.pending;
      if (pending?.kind !== 'choosePermanent' || pending.purpose !== 'proliferate') break;
      asked += 1;
      g.choose({ kind: 'choosePermanents', objects: [g.id('carrier')], players: [] });
    }
    return asked;
  };

  test('2 seats: one creature hits the opponent: one proliferate', () => {
    const g = grafterGame(2);
    attackUnblocked(g, 0, [['a', 1]]);
    expect(proliferations(g)).toBe(1);
    g.expect.counters('carrier', { '+1/+1': 2 });
  });

  test('3 seats: two creatures hit two different opponents: still one proliferate', () => {
    const g = grafterGame(3);
    attackUnblocked(g, 0, [
      ['a', 1],
      ['grafter', 2],
    ]);
    expect(proliferations(g)).toBe(1);
    g.expect.counters('carrier', { '+1/+1': 2 });
  });

  test('4 seats: three creatures hit three opponents: still one proliferate', () => {
    const g = grafterGame(4);
    attackUnblocked(g, 0, [
      ['a', 1],
      ['grafter', 2],
      ['carrier', 3],
    ]);
    expect(proliferations(g)).toBe(1);
  });

  test('the creatures are blocked and deal damage to creatures only: no proliferate', () => {
    const b = table(2);
    b.seat(0)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'carrier', counters: { '+1/+1': 1 } });
    b.seat(1).battlefield(BEARS, { label: 'wall' });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'a', target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: 'wall', attacker: 'a' }]);
    g.advanceTo('combatDamage');
    expect(proliferations(g)).toBe(0);
    g.expect.counters('carrier', { '+1/+1': 1 });
  });
});

describe("Norn's Decree: an opponent whose creatures dealt combat damage to me gets a poison counter (CR 603.2c, 510.2, 122.1)", () => {
  const decreeGame = (seats: 2 | 3 | 4, setup?: (b: ScenarioBuilder) => void) => {
    const b = table(seats);
    b.seat(0).battlefield(DECREE.name);
    for (let seat = 1; seat < seats; seat += 1) {
      b.seat(seat)
        .battlefield(BEARS, { label: `bear${seat}a` })
        .battlefield(BEARS, { label: `bear${seat}b` });
    }
    setup?.(b);
    return (active: number) => b.at('precombatMain', { active, turn: 3 }).build();
  };

  test('2 seats: two creatures hit me: one poison counter, not two', () => {
    const g = decreeGame(2)(1);
    attackUnblocked(g, 1, [
      ['bear1a', 0],
      ['bear1b', 0],
    ]);
    g.passAll();
    expect([poison(g, 1), poison(g, 0)]).toEqual([1, 0]);
  });

  test('4 seats: one creature of an opponent hits me and another hits a third player: only that opponent gets a poison counter, and one', () => {
    const g = decreeGame(4)(1);
    attackUnblocked(g, 1, [
      ['bear1a', 0],
      ['bear1b', 2],
    ]);
    g.passAll();
    expect([poison(g, 0), poison(g, 1), poison(g, 2), poison(g, 3)]).toEqual([0, 1, 0, 0]);
  });

  test('3 seats: my own creature hitting an opponent gives nobody a poison counter', () => {
    const b = table(3);
    b.seat(0).battlefield(DECREE.name).battlefield(BEARS, { label: 'mine' });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    attackUnblocked(g, 0, [['mine', 1]]);
    g.passAll();
    expect([poison(g, 0), poison(g, 1), poison(g, 2)]).toEqual([0, 0, 0]);
  });

  test('3 seats: a creature of an opponent that hits another opponent gives nobody a poison counter', () => {
    const g = decreeGame(3)(1);
    attackUnblocked(g, 1, [['bear1a', 2]]);
    g.passAll();
    expect([poison(g, 0), poison(g, 1), poison(g, 2)]).toEqual([0, 0, 0]);
  });
});

describe("Norn's Decree: the attacking player draws when a player being attacked is poisoned (CR 508.1b, 603.4)", () => {
  const drawGame = (seats: 2 | 3 | 4, poisoned: readonly number[], active: number) => {
    const b = table(seats);
    b.seat(0).battlefield(DECREE.name);
    for (let seat = 0; seat < seats; seat += 1) {
      b.seat(seat).battlefield(BEARS, { label: `bear${seat}` });
    }
    for (const seat of poisoned) b.seat(seat).poison(1);
    return b.at('precombatMain', { active, turn: 3 }).build();
  };
  const declare = (g: ScenarioGame, attacker: number, defenders: readonly number[]) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(attacker).declareAttackers(
      defenders.map((player) => ({ attacker: `bear${attacker}`, target: { player } })),
    );
    g.passAll();
  };

  test('2 seats: an opponent attacks me, I am poisoned: they draw a card', () => {
    const g = drawGame(2, [0], 1);
    declare(g, 1, [0]);
    expect([hand(g, 1), hand(g, 0)]).toEqual([1, 0]);
  });

  test('2 seats: the player attacked is not poisoned: nobody draws', () => {
    const g = drawGame(2, [], 1);
    declare(g, 1, [0]);
    expect([hand(g, 1), hand(g, 0)]).toEqual([0, 0]);
  });

  test('3 seats: an opponent attacks another opponent who is poisoned: the attacker draws, not the controller of the Decree', () => {
    const g = drawGame(3, [2], 1);
    declare(g, 1, [2]);
    expect([hand(g, 0), hand(g, 1), hand(g, 2)]).toEqual([0, 1, 0]);
  });

  test('3 seats: only a player who is not attacked is poisoned: nobody draws', () => {
    const g = drawGame(3, [2], 1);
    declare(g, 1, [0]);
    expect([hand(g, 0), hand(g, 1), hand(g, 2)]).toEqual([0, 0, 0]);
  });

  test('4 seats: I attack a poisoned opponent: I draw one card', () => {
    const g = drawGame(4, [3], 0);
    declare(g, 0, [3]);
    expect([hand(g, 0), hand(g, 1), hand(g, 2), hand(g, 3)]).toEqual([1, 0, 0, 0]);
  });
});

describe('Grafted Exoskeleton: the permanent it comes loose from is sacrificed (CR 701.3d, 701.21a)', () => {
  const exoGame = (seats: 2 | 3 | 4 = 2) => {
    const b = table(seats);
    b.seat(0)
      .battlefield('Island', { count: 2 })
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .battlefield(EXOSKELETON.name, { label: 'exo', attachedTo: 'a' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('equipping another creature sacrifices the one it was on, and the new one is equipped', () => {
    const g = exoGame();
    g.expect.attached('exo', 'a');
    g.act(0).activate('exo', { targets: ['b'], pay: true });
    g.passAll();
    expect(g.state.objects[g.id('a')]?.zone).toBe('graveyard');
    g.expect.attached('exo', 'b');
    expect(g.state.objects[g.id('b')]?.zone).toBe('battlefield');
  });

  test('3 seats: the same, with other players at the table', () => {
    const g = exoGame(3);
    g.act(0).activate('exo', { targets: ['b'], pay: true });
    g.passAll();
    expect(g.state.objects[g.id('a')]?.zone).toBe('graveyard');
    expect(g.state.objects[g.id('b')]?.zone).toBe('battlefield');
  });
});

describe('Noxious Assault: each creature that blocks this turn gives its controller a poison counter (CR 603.7, 509.1g, 514.2)', () => {
  const assaultGame = (seats: 2 | 3 | 4) => {
    const b = table(seats);
    b.seat(0).hand(ASSAULT.name).battlefield('Forest', { count: 5 });
    b.seat(0).battlefield(BEARS, { label: 'mine' });
    for (let seat = 1; seat < seats; seat += 1) {
      b.seat(seat)
        .battlefield(BEARS, { label: `wall${seat}a` })
        .battlefield(BEARS, { label: `wall${seat}b` });
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('2 seats: my creatures get +2/+2 and each blocker of the opponent gets its controller a poison counter', () => {
    const g = assaultGame(2);
    g.act(0).cast(ASSAULT.name, { pay: true });
    g.passAll();
    expect(g.view(0).battlefield.find((o) => o.id === g.id('mine'))?.power).toBe(4);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'mine', target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: 'wall1a', attacker: 'mine' }]);
    g.passAll();
    expect([poison(g, 0), poison(g, 1)]).toEqual([0, 1]);
  });

  test('4 seats: blockers of two different players each give their own controller a counter, one for each blocker', () => {
    const b = table(4);
    b.seat(0).hand(ASSAULT.name).battlefield('Forest', { count: 5 });
    b.seat(0)
      .battlefield(BEARS, { label: 'm1' })
      .battlefield(BEARS, { label: 'm2' })
      .battlefield(BEARS, { label: 'm3' });
    for (let seat = 1; seat < 4; seat += 1) {
      b.seat(seat)
        .battlefield(BEARS, { label: `wall${seat}a` })
        .battlefield(BEARS, { label: `wall${seat}b` });
    }
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(ASSAULT.name, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'm1', target: { player: 1 } },
      { attacker: 'm2', target: { player: 2 } },
      { attacker: 'm3', target: { player: 3 } },
    ]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: 'wall1a', attacker: 'm1' }]);
    g.act(2).declareBlockers([
      { blocker: 'wall2a', attacker: 'm2' },
      { blocker: 'wall2b', attacker: 'm2' },
    ]);
    // The third defender does not block; the three blockers are three triggers of mine, and the order does not matter.
    for (let i = 0; i < 4; i += 1) {
      const pending = g.state.pending;
      if (pending?.kind === 'declareBlockers') g.act(pending.seat).declareBlockers([]);
      else if (pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1, 2);
    }
    g.passAll();
    expect([poison(g, 0), poison(g, 1), poison(g, 2), poison(g, 3)]).toEqual([0, 1, 2, 0]);
  });
});
