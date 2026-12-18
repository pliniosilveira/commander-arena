// Tectonic Hellion (Primal Genesis deck, issue 205, group 6), read from its real Oracle text and run by the engine at three seats: "Whenever this creature attacks, each player who controls
// the most lands sacrifices two lands of their choice." Pins: CR 102.1 and 101.4 (every player with the most lands, ties included, chooses in APNAP order), CR 701.21a (sacrifice), CR 608.2c
// (the lands are counted as the ability resolves, ruling of the card), and that a player with fewer lands is not touched. Several seats: the controller of the Hellion sacrifices too when
// it is tied for the most.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const HELLION = real('Tectonic Hellion');
const FILLER = Array.from({ length: 14 }, () => 'Island');

/** Seat i holds `lands[i]` Forests; seat 0 also has the Hellion. */
function board(lands: readonly number[]): ScenarioGame {
  const b = scenario({ seats: lands.length }).define(HELLION);
  lands.forEach((n, seat) => {
    b.seat(seat).library(...FILLER);
    if (n > 0) b.seat(seat).battlefield('Forest', { count: n });
  });
  b.seat(0).battlefield(HELLION.name);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

const forests = (g: ScenarioGame, seat: number) =>
  g.find({ name: 'Forest', zone: 'battlefield', seat }).length;

/** Seat 0 attacks seat 1 with the Hellion; the trigger resolves; each sacrifice decision is answered by the first two lands offered. */
function attack(g: ScenarioGame, seen: (seat: number) => void = () => {}): readonly number[] {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: HELLION.name, target: { player: 1 } }]);
  const asked: number[] = [];
  for (let guard = 0; guard < 6; guard += 1) {
    const d = g.state.pending;
    if (d?.kind === 'choosePermanent') {
      asked.push(d.seat);
      seen(d.seat);
      g.choose({ kind: 'choosePermanents', objects: d.legal.slice(0, 2) });
    } else if (d?.kind === 'priority') {
      if (g.state.stack.length === 0) break;
      g.pass();
    } else break;
  }
  return asked;
}

describe('Tectonic Hellion', () => {
  test('lowers to a sacrifice of two lands for each player who controls the most lands', () => {
    const triggered = HELLION.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(JSON.stringify(triggered)).toContain('eachPlayerWithMost');
    expect(JSON.stringify(triggered)).toContain('"stat":"lands"');
  });

  test('lands 5, 5, 3: the two players with five each sacrifice two, the third does not', () => {
    const g = board([5, 5, 3]);
    attack(g);
    g.passAll();
    expect([0, 1, 2].map((s) => forests(g, s))).toEqual([3, 3, 3]);
    g.expect.invariants();
  });

  test('the players choose in APNAP order: the controller of the Hellion first', () => {
    const g = board([5, 5, 3]);
    expect(attack(g)).toEqual([0, 1]);
  });

  test('a player with fewer lands than another is untouched, the controller of the Hellion included', () => {
    const g = board([2, 6, 6]);
    expect(attack(g)).toEqual([1, 2]);
    g.passAll();
    expect([0, 1, 2].map((s) => forests(g, s))).toEqual([2, 4, 4]);
  });

  test('two seats with equal lands: both players sacrifice', () => {
    const g = board([4, 4]);
    attack(g);
    g.passAll();
    expect([0, 1].map((s) => forests(g, s))).toEqual([2, 2]);
  });

  test('the lands are sacrificed together: nobody chooses after seeing the other player lose theirs (CR 101.4)', () => {
    const g = board([5, 5, 3]);
    const counts: number[] = [];
    attack(g, () => counts.push(forests(g, 0)));
    expect(counts).toEqual([5, 5]);
  });
});
