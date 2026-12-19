// Four cards of the Obeka deck (issue 1130), read from their real Oracle text and run by the engine at three seats:
// - Security Bypass: "As long as enchanted creature is attacking alone, it can't be blocked." (CR 506.5: attacking alone is attacking while no other creature is; CR 509.1b) and
//   the granted "Whenever this creature deals combat damage to a player, it connives." (CR 701.50a);
// - Sword Coast Sailor: commander creatures you own have an attack trigger whose intervening "if" (CR 603.4) compares the attacked player's life with the other opponents' only
//   (the ruling of 2022-06-10: the attacking player's life total is not included; a tie holds);
// - Rilsa Rael, Kingpin: "Whenever you attack" gives the target deathtouch, and also +5/+0, first strike and menace once its controller has completed a dungeon (CR 309.7);
// - Tomb of Horrors Adventurer: the second spell each turn is copied once, or twice once its controller has completed a dungeon (CR 707.10, 608.2c).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const BYPASS = real('Security Bypass');
const SAILOR = real('Sword Coast Sailor');
const RILSA = real('Rilsa Rael, Kingpin');
const TOMB = real('Tomb of Horrors Adventurer');
const BEARS = 'Grizzly Bears';
const RATS = 'Typhoid Rats';
const FILLER = Array.from({ length: 10 }, () => 'Island');

/**
 * Answers every question with its first choice and passes until the stack is empty, or, with `blocks`, until the declare blockers step: the blockers' decision, or the
 * step itself when the engine asked none (no creature could block).
 */
function settle(g: ScenarioGame, blocks = false): void {
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (blocks && d?.kind === 'declareBlockers') return;
    if (blocks && g.state.turn.step === 'declareBlockers' && d?.kind === 'priority') return;
    if (d?.kind === 'chooseCards') {
      g.act(d.seat).choose({ kind: 'chooseCards', objects: d.legal.slice(0, Math.max(d.min, 1)) });
    } else if (d?.kind === 'targets') {
      const first = d.specs[0]?.legal[0];
      if (first === undefined || first.kind === 'player') throw new Error('no object target');
      g.act(d.seat).choose({
        kind: 'chooseTargets',
        targets: [{ kind: 'object', id: first.id, specId: d.specs[0]?.specId ?? 't1' }],
      });
    } else if (d?.kind === 'confirmOptional') g.act(d.seat).decline();
    else if (g.state.stack.length === 0 && d?.kind === 'priority' && !blocks) return;
    else g.pass();
  }
  throw new Error('the game did not settle');
}

/** Whether `blocker` may block `attacker` now: false when the engine asked no blockers' decision at all (no creature could block). */
function canBlock(g: ScenarioGame, blocker: string, attacker: string): boolean {
  const d = g.state.pending;
  if (d?.kind !== 'declareBlockers') return false;
  return (
    d.candidates.find((c) => c.blocker === g.id(blocker))?.canBlock.includes(g.id(attacker)) ??
    false
  );
}

describe('Security Bypass', () => {
  function board(top = 'Island'): ScenarioGame {
    const b = scenario({ seats: 3 }).define(BYPASS);
    b.seat(0)
      .battlefield(BEARS, { label: 'bears' })
      .battlefield('Llanowar Elves', { label: 'elves' })
      .battlefield(BYPASS.name, { attachedTo: 'bears' })
      .library(top, ...FILLER);
    b.seat(1)
      .battlefield(RATS, { label: 'rats' })
      .library(...FILLER);
    b.seat(2).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('attacking alone, the enchanted creature cannot be blocked', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bears', target: { player: 1 } }]);
    settle(g, true);
    expect(canBlock(g, 'rats', 'bears')).toBe(false);
  });

  test('attacking with another creature, it can be blocked (it is not attacking alone)', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'bears', target: { player: 1 } },
      { attacker: 'elves', target: { player: 2 } },
    ]);
    settle(g, true);
    expect(canBlock(g, 'rats', 'bears')).toBe(true);
  });

  test('combat damage to a player: it connives, and a nonland discard puts a +1/+1 counter on it', () => {
    const g = board(BEARS);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bears', target: { player: 1 } }]);
    // Attacking alone, nothing can block it: the engine asks no blockers' decision.
    g.advanceTo('combatDamage');
    settle(g);
    g.expect.life(1, 38);
    // Drew the Grizzly Bears card and discarded it (the only card in hand): a nonland card.
    g.expect.handSize(0, 0);
    g.expect.counters('bears', { '+1/+1': 1 });
    g.expect.invariants();
  });
});

describe('Sword Coast Sailor', () => {
  function board(lives: readonly [number, number, number]): ScenarioGame {
    const b = scenario({ seats: 3 }).define(SAILOR);
    b.seat(0)
      .life(lives[0])
      .battlefield(SAILOR.name)
      .battlefield(BEARS, { label: 'commander', commander: true })
      .battlefield('Llanowar Elves', { label: 'elves' })
      .library(...FILLER);
    b.seat(1)
      .life(lives[1])
      .battlefield(RATS, { label: 'rats1' })
      .library(...FILLER);
    b.seat(2)
      .life(lives[2])
      .battlefield(RATS, { label: 'rats2' })
      .library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  function attack(g: ScenarioGame, attacker: string, seat: number): void {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker, target: { player: seat } }]);
    settle(g, true);
  }

  test('the commander attacks the player with the most life: it cannot be blocked', () => {
    const g = board([20, 40, 30]);
    attack(g, 'commander', 1);
    expect(canBlock(g, 'rats1', 'commander')).toBe(false);
  });

  test('another opponent has more life than the attacked player: it can be blocked', () => {
    const g = board([20, 40, 30]);
    attack(g, 'commander', 2);
    expect(canBlock(g, 'rats2', 'commander')).toBe(true);
  });

  test("a tie holds, and the attacking player's own life is not compared", () => {
    const g = board([50, 30, 30]);
    attack(g, 'commander', 2);
    expect(canBlock(g, 'rats2', 'commander')).toBe(false);
  });

  test('a creature that is not a commander does not have the ability', () => {
    const g = board([20, 40, 30]);
    attack(g, 'elves', 1);
    expect(canBlock(g, 'rats1', 'elves')).toBe(true);
  });
});

describe('Rilsa Rael, Kingpin', () => {
  function board(completed: number): ScenarioGame {
    const b = scenario({ seats: 3 }).define(RILSA);
    b.seat(0)
      .dungeonsCompleted(completed)
      .battlefield(RILSA.name)
      .battlefield(BEARS, { label: 'bears' })
      .library(...FILLER);
    b.seat(1).library(...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bears', target: { player: 2 } }]);
    settle(g, true);
    return g;
  }

  test('without a completed dungeon: the attacking creature gains deathtouch only', () => {
    const g = board(0);
    g.expect.derived('bears', { keywords: ['deathtouch'] });
    g.expect.pt('bears', 2, 2);
  });

  test('with a completed dungeon: also +5/+0, first strike and menace', () => {
    const g = board(1);
    g.expect.derived('bears', { keywords: ['deathtouch', 'firstStrike', 'menace'] });
    g.expect.pt('bears', 7, 2);
  });
});

describe('Tomb of Horrors Adventurer', () => {
  const GAIN = 'SYNTHETIC Small Blessing';
  const gain = parsed(GAIN, 'Instant', 'You gain 1 life.', { manaCost: '{W}' });

  function board(completed: number): ScenarioGame {
    const b = scenario({ seats: 3 }).define(TOMB).define(gain);
    b.seat(0)
      .dungeonsCompleted(completed)
      .battlefield(TOMB.name)
      .battlefield('Plains', { count: 3 })
      .hand(GAIN, { label: 'g1' })
      .hand(GAIN, { label: 'g2' })
      .hand(GAIN, { label: 'g3' })
      .library(...FILLER);
    b.seat(1).library(...FILLER);
    b.seat(2).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  function castAndResolve(g: ScenarioGame, label: string): void {
    g.act(0).cast(label, { pay: true });
    settle(g);
  }

  test('the first spell is not copied; the second is copied once', () => {
    const g = board(0);
    castAndResolve(g, 'g1');
    g.expect.life(0, 41);
    castAndResolve(g, 'g2');
    g.expect.life(0, 43);
    // The third spell of the turn is not the second.
    castAndResolve(g, 'g3');
    g.expect.life(0, 44);
  });

  test('with a completed dungeon the second spell is copied twice', () => {
    const g = board(1);
    castAndResolve(g, 'g1');
    castAndResolve(g, 'g2');
    g.expect.life(0, 44);
    expect(g.state.stack).toEqual([]);
  });
});
