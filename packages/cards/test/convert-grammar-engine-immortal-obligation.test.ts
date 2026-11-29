// Immortal Obligation: "Return target creature card from an opponent's graveyard to the battlefield under their control with a duty counter on it. For as long as that creature has a duty
// counter on it, it is goaded, can't attack you or a permanent you control, and can't block creatures you control." Stored SYNTHETIC copy of the printed text through the grammar, at
// three and four seats (the creature is the card of one opponent; "you" is the caster, not "the opponent").
// Pins: CR 110.2a (the card enters under its owner's control), CR 122.6 (with the counter), CR 611.2b (for as long as it has the counter), CR 701.15b (goaded), CR 508.1a and 506.3, CR 509.1a.
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TEXT =
  "Return target creature card from an opponent's graveyard to the battlefield under their control with a duty counter on it. For as long as that creature has a duty counter on it, it is goaded, can't attack you or a permanent you control, and can't block creatures you control.";
const OBLIGATION = parsed('SYNTHETIC Parsed Obligation', 'Instant', TEXT, { manaCost: '{1}{W}' });
const WALKER = parsed('SYNTHETIC Test Walker', 'Planeswalker — Test', '', {
  manaCost: '{2}',
  loyalty: '4',
});
const ANGEL = 'Serra Angel'; // vigilance: it stays untapped after it attacks, so it can block
const ELVES = 'Llanowar Elves';
const FILLER = Array.from({ length: 14 }, () => 'Plains');
const duty = (seat: number) => ({ name: ANGEL, zone: 'battlefield' as const, seat });

/** Seat 0 casts the spell on the angel in the graveyard of seat 2 (`victim`), and has a walker and a bear; the other seats have Elves. */
function board(seats: 3 | 4, victim = 2): ScenarioGame {
  const b = scenario({ seats }).define(OBLIGATION).define(WALKER);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  b.seat(0)
    .hand(OBLIGATION.name)
    .battlefield('Plains', 'Plains', 'Plains')
    .battlefield(WALKER.name, { label: 'walker' })
    .battlefield(ELVES, { label: 'mine' });
  for (let seat = 1; seat < seats; seat += 1) {
    b.seat(seat).battlefield(ELVES, { label: `e${seat}` });
    if (seat === victim) b.seat(seat).graveyard(ANGEL);
  }
  const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
  g.act(0).cast(OBLIGATION.name, {
    pay: true,
    targets: [{ name: ANGEL, zone: 'graveyard', seat: victim }],
  });
  g.passAll();
  return g;
}

function skipOwnCombat(g: ScenarioGame): void {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([]);
  g.advanceTo('declareAttackers', { turn: 'next', attack: false });
}

describe('Immortal Obligation (from the Oracle text)', () => {
  test('reads as a return with a counter and a bond held while it has the counter', () => {
    expect(validateCard(OBLIGATION)).toEqual([]);
    expect(JSON.stringify(OBLIGATION.faces[0]?.spell)).toContain('heldByCounter');
  });

  test('three seats: the creature enters under its owner control with the counter, not under the caster', () => {
    const g = board(3);
    g.expect.zone(ANGEL, 'battlefield', { seat: 2 });
    g.expect.noObject(ANGEL, { zone: 'battlefield', seat: 0 });
    g.expect.counters(duty(2), { duty: 1 });
  });

  test('three seats: on its owner turn it must attack, not the caster nor their planeswalker, and another player instead', () => {
    const g = board(3);
    skipOwnCombat(g);
    g.act(1).declareAttackers([]);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.expect.step('declareAttackers', { active: 2 });
    g.expect.illegal(2, { declareAttackers: [{ attacker: duty(2), target: { player: 0 } }] });
    g.expect.illegal(2, { declareAttackers: [{ attacker: duty(2), target: 'walker' }] });
    g.expect.illegal(2, { declareAttackers: [] });
    g.expect.legal(2, { declareAttackers: [{ attacker: duty(2), target: { player: 1 } }] });
    g.expect.invariants();
  });

  test('four seats: the same, with a third opponent to attack', () => {
    const g = board(4, 3);
    skipOwnCombat(g);
    g.act(1).declareAttackers([]);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.act(2).declareAttackers([]);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.expect.step('declareAttackers', { active: 3 });
    g.expect.illegal(3, { declareAttackers: [{ attacker: duty(3), target: { player: 0 } }] });
    g.expect.legal(3, { declareAttackers: [{ attacker: duty(3), target: { player: 1 } }] });
    g.expect.legal(3, { declareAttackers: [{ attacker: duty(3), target: { player: 2 } }] });
    g.expect.illegal(3, { declareAttackers: [] });
  });

  test("it can't block the caster's creatures, and blocks the creatures of the other players", () => {
    const g = board(3);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'mine', target: { player: 2 } }]);
    g.advanceTo('declareBlockers', { block: false });
    g.expect.illegal(2, { declareBlockers: [{ blocker: duty(2), attacker: 'mine' }] });
  });

  test('a creature of another player attacking its owner can be blocked by it', () => {
    const g = board(3);
    skipOwnCombat(g);
    g.act(1).declareAttackers([{ attacker: 'e1', target: { player: 2 } }]);
    g.advanceTo('declareBlockers', { block: false });
    g.expect.legal(2, { declareBlockers: [{ blocker: duty(2), attacker: 'e1' }] });
  });
});
