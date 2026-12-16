// "{2}: Put a +1/+1 counter on this creature, then you may reselect which player this creature is attacking. Only the player this creature is attacking may activate this ability and only
// during the declare attackers step." (Capricopian): the `activator` 'attackedPlayer' of an activated ability, `reselectAttack.playersOnly`, with two, three and four seats.
// Pins: CR 602.2 (the player who activates an ability controls it), CR 506.3 (only a player, a planeswalker or a battle can be attacked), CR 508.5 (the attacked player), CR 508.7, 508.7a,
// 508.7b, 508.7c (reselecting what a creature attacks), CR 603.4 is not involved (an activated ability), CR 602.5b (the activation test).
// The card is SYNTHETIC (src/cards/fixtures/synthetic-reselect.ts) and is the same text as the real one without its X counters.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { activationRefusal } from '../src/rules/activate-legality';
import { type ScenarioGame, scenario } from '../src/testing/index';

const HYDRA = 'SYNTHETIC Redirecting Hydra'; // 1/1: {2}: +1/+1 counter, then you may reselect which player it is attacking; only the attacked player, declare attackers only
const PW = 'SYNTHETIC Vanilla Planeswalker'; // loyalty 4
const FILLER = Array.from({ length: 10 }, () => 'Island');

/** `seats` seats; seat 0 attacks with the Hydra (`label` 'h') the player `at`; every other seat has two lands, and seat 2 a planeswalker when `walker`. */
function attack(seats: 2 | 3 | 4, at: number, walker = false): ScenarioGame {
  let b = scenario({ seats })
    .seat(0)
    .battlefield(HYDRA, { label: 'h' })
    .library(...FILLER);
  for (let s = 1; s < seats; s += 1) {
    b = b
      .seat(s)
      .battlefield('Island', { count: 3 })
      .library(...FILLER);
    if (walker && s === 2) b = b.battlefield(PW, { label: 'walker' });
  }
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: 'h', target: { player: at } }]);
  return g;
}

/** Whether `seat` may activate the Hydra's ability now, whoever has priority (the legality alone, `activationRefusal`). */
const mayActivate = (g: ScenarioGame, seat: number): boolean =>
  activationRefusal(g.state, seat as 0 | 1 | 2 | 3, g.object('h'), 0) === null;

const attackTarget = (g: ScenarioGame) => g.state.combat?.attackers[0]?.target;

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(syntheticCard(HYDRA))).toEqual([]);
  });
});

describe('who may activate it (CR 602.2, 506.3)', () => {
  test('the player attacked may, its controller and the other players may not', () => {
    const g = attack(3, 1);
    expect(mayActivate(g, 0)).toBe(false);
    expect(mayActivate(g, 2)).toBe(false);
    expect(mayActivate(g, 1)).toBe(true);
  });

  test('with four seats only the one attacked may', () => {
    const g = attack(4, 3);
    for (const seat of [0, 1, 2]) expect(mayActivate(g, seat)).toBe(false);
    expect(mayActivate(g, 3)).toBe(true);
  });

  test('the ability is offered to the attacked player only (legal actions)', () => {
    const g = attack(3, 2);
    g.act(0).pass();
    g.act(1).pass();
    const offered = (seat: number) =>
      g
        .legalActions(seat as 0 | 1 | 2)
        .some((a) => a.kind === 'activate' && a.object === g.id('h'));
    expect(offered(2)).toBe(true);
    expect(offered(0)).toBe(false);
    expect(offered(1)).toBe(false);
  });

  test('nobody may when the creature attacks a planeswalker', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(HYDRA, { label: 'h' })
      .library(...FILLER)
      .seat(1)
      .battlefield('Island', { count: 3 })
      .library(...FILLER)
      .seat(2)
      .battlefield('Island', { count: 3 })
      .battlefield(PW, { label: 'walker' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'h', target: 'walker' }]);
    for (const seat of [0, 1, 2]) expect(mayActivate(g, seat)).toBe(false);
  });

  test('nobody may when the creature is not attacking', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(HYDRA, { label: 'h' })
      .library(...FILLER)
      .seat(1)
      .battlefield('Island', { count: 3 })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    for (const seat of [0, 1, 2]) expect(mayActivate(g, seat)).toBe(false);
  });

  test('only during the declare attackers step', () => {
    const g = attack(2, 1);
    g.advanceTo('declareBlockers');
    expect(mayActivate(g, 1)).toBe(false);
  });
});

describe('what it does (CR 508.7)', () => {
  test('the activator pays, the creature gets the counter and the activator chooses among the players', () => {
    const g = attack(3, 1);
    g.act(0).pass();
    g.act(1).activate('h', { pay: true });
    g.expect.stack([`${HYDRA} (ability)`]);
    // "You" is the activator: the attacked player pays {2} and answers the question.
    g.passAll();
    g.act(1).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'attackTarget') {
      throw new Error(`expected the choice of what to attack, got ${d?.kind}`);
    }
    expect(d.seat).toBe(1);
    expect([...d.options].sort()).toEqual(['player:1', 'player:2']);
    g.act(1).chooseOption('player:2');
    g.expect.counters('h', { '+1/+1': 1 });
    expect(attackTarget(g)).toEqual({ kind: 'player', seat: 2 });
    g.expect.invariants();
    // The creature is still attacking, now the third player, who takes the damage.
    g.advanceTo('combatDamage');
    g.expect.life(1, 40);
    g.expect.life(2, 38);
  });

  test('a planeswalker of the third player is not offered', () => {
    const g = attack(3, 1, true);
    g.act(0).pass();
    g.act(1).activate('h', { pay: true });
    g.passAll();
    g.act(1).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('expected the choice of what to attack');
    expect(d.options.some((o) => o.startsWith('permanent:'))).toBe(false);
    expect([...d.options].sort()).toEqual(['player:1', 'player:2']);
  });

  test('declining the offer keeps the attack and the counter stays', () => {
    const g = attack(3, 1);
    g.act(0).pass();
    g.act(1).activate('h', { pay: true });
    g.passAll();
    g.act(1).decline();
    g.expect.counters('h', { '+1/+1': 1 });
    expect(attackTarget(g)).toEqual({ kind: 'player', seat: 1 });
  });

  test('the new player may activate it too, and may send it back (the rulings)', () => {
    const g = attack(3, 1);
    g.act(0).pass();
    g.act(1).activate('h', { pay: true });
    g.passAll();
    g.act(1).accept();
    g.act(1).chooseOption('player:2');
    // Seat 1 is no longer attacked and may not activate it again; seat 2 may, once the priority has come round to it.
    expect(mayActivate(g, 1)).toBe(false);
    expect(mayActivate(g, 2)).toBe(true);
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).activate('h', { pay: true });
    g.passAll();
    g.act(2).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('expected the choice of what to attack');
    expect(d.seat).toBe(2);
    g.act(2).chooseOption('player:1');
    g.expect.counters('h', { '+1/+1': 2 });
    expect(attackTarget(g)).toEqual({ kind: 'player', seat: 1 });
  });

  test('it never offers its own controller, with four seats the three others', () => {
    const g = attack(4, 1);
    g.act(0).pass();
    g.act(1).activate('h', { pay: true });
    g.passAll();
    g.act(1).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('expected the choice of what to attack');
    expect([...d.options].sort()).toEqual(['player:1', 'player:2', 'player:3']);
  });

  test('with two seats the only player is the one attacked, so nothing is asked', () => {
    const g = attack(2, 1);
    g.act(0).pass();
    g.act(1).activate('h', { pay: true });
    g.passAll();
    g.act(1).accept();
    expect(g.state.pending?.kind).not.toBe('chooseOption');
    g.expect.counters('h', { '+1/+1': 1 });
    expect(attackTarget(g)).toEqual({ kind: 'player', seat: 1 });
  });

  test('it is not declared again and still counts as having attacked the first player (CR 508.7a)', () => {
    const g = attack(3, 1);
    g.act(0).pass();
    g.act(1).activate('h', { pay: true });
    g.passAll();
    g.act(1).accept();
    g.act(1).chooseOption('player:2');
    expect(g.state.combat?.attackers).toHaveLength(1);
    expect(g.state.turnLog.attackedPlayers).toEqual([{ attacker: g.id('h'), player: 1 }]);
  });
});
