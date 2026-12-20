// Issue 1130 (Obeka deck): Obeka, Splitter of Seconds, read from its real Oracle text and run by the engine.
// "Menace / Whenever Obeka deals combat damage to a player, you get that many additional upkeep steps after this phase."
// Pins: CR 500.10 (an added step outside its phase is the phase that contains it, whose other steps are skipped; the rule's own example is Obeka), CR 500.11 (a skipped step does not
// begin), CR 500.8 (added phases come directly after the phase, the most recently created first), CR 503.1 and 603.2 ("at the beginning of your upkeep" triggers in each upkeep step),
// CR 510.2 and 603.2 (the combat damage the trigger is about).
// The rulings of Scryfall are in the comments of the tests they decide.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const OBEKA = real('Obeka, Splitter of Seconds'); // 2/5, menace
const TYRANT = real('Blood Tyrant'); // "At the beginning of your upkeep, each player loses 1 life. ..."

type Game = ReturnType<ReturnType<typeof scenario>['build']>;

/** The steps that began since `from`, in order. */
const stepsSince = (g: Game, from: number): string[] =>
  g.events.slice(from).flatMap((e) => (e.kind === 'stepBegan' ? [e.step] : []));

function board(seats: number, mine: readonly string[] = [OBEKA.name]) {
  let b = scenario({ seats }).define(OBEKA).define(TYRANT);
  for (let s = 0; s < seats; s += 1) {
    b = b.seat(s).library('Island', { count: 8 });
    if (s === 0) b = b.battlefield(...mine);
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

/** Obeka attacks seat `defender` unblocked and its trigger resolves; returns the index of the events where the damage step began. */
function connect(g: Game, defender = 1): number {
  g.advanceTo('declareAttackers');
  g.act(0).attack(OBEKA.name, { player: defender });
  g.advanceTo('combatDamage', { block: false });
  return g.events.length;
}

describe('Obeka: added upkeep steps after the combat phase', () => {
  test('2 damage: two beginning phases with only an upkeep step, then the second main phase (CR 500.10, rulings 2024-04-12)', () => {
    const g = board(2);
    const from = connect(g);
    g.advanceTo('postcombatMain');
    // The beginning phases come after the end of combat step, the last step of the combat phase; their untap and draw steps are skipped.
    expect(stepsSince(g, from)).toEqual(['endOfCombat', 'upkeep', 'upkeep', 'postcombatMain']);
    g.expect.life(1, 40 - 2);
    g.expect.step('postcombatMain', { active: 0 });
    expect(g.state.turn.number).toBe(3);
    expect(g.state.turn.addedPhases).toBeUndefined();
    expect(g.state.turn.addedAfter).toBeUndefined();
    expect(g.state.turn.upkeepOnly).toBeUndefined();
    g.expect.invariants();
  });

  test('no untap and no draw: Obeka stays tapped and the hand does not grow (CR 500.11)', () => {
    const g = board(2);
    connect(g);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.advanceTo('postcombatMain');
    g.expect.tapped(OBEKA.name, true);
    g.expect.handSize(0, hand);
  });

  test('"at the beginning of your upkeep" triggers in each added upkeep step (ruling 2024-04-12)', () => {
    const g = board(3, [OBEKA.name, TYRANT.name]);
    connect(g, 2);
    g.advanceTo('postcombatMain');
    // Two upkeep steps: Blood Tyrant drained each of the three players twice.
    g.expect.life(0, 40 - 2);
    g.expect.life(1, 40 - 2);
    g.expect.life(2, 40 - 2 - 2);
    g.expect.counters(TYRANT.name, { '+1/+1': 6 });
  });

  test('the view and the legal actions during an added upkeep step', () => {
    const g = board(2);
    connect(g);
    g.advanceTo('upkeep');
    const view = g.view(0);
    expect(view.step).toBe('upkeep');
    expect(view.phase).toBe('beginning');
    expect(view.addedPhase).toBe(true);
    expect(view.upkeepOnly).toBe(true);
    // one more upkeep step waits, then the turn goes on
    expect(view.nextAddedPhase).toBe('beginning');
    g.expect.legal(0, 'pass');
    expect(g.view(1).upkeepOnly).toBe(true);
  });

  test('blocked, it deals no combat damage to a player: no upkeep step is added', () => {
    let b = scenario({ seats: 2 }).define(OBEKA);
    b = b.seat(0).library('Island', { count: 8 }).battlefield(OBEKA.name);
    b = b.seat(1).library('Island', { count: 8 }).battlefield('Grizzly Bears', 'Grizzly Bears');
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(OBEKA.name);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers(
      [0, 1].map((nth) => ({ blocker: { name: 'Grizzly Bears', nth }, attacker: OBEKA.name })),
    );
    const from = g.events.length;
    g.advanceTo('combatDamage');
    g.act(0).defaultDamage();
    g.advanceTo('postcombatMain');
    expect(stepsSince(g, from)).not.toContain('upkeep');
    g.expect.life(1, 40);
  });
});
