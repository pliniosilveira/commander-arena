// Adaptive Enchantment deck (issue 206), Estrid's Invocation read from its real Oracle text and run by the engine at three seats. Pins: CR 614.12 and 707.9a-b (the permanent enters as a
// copy of an enchantment its controller has, and the quoted ability is part of its copiable values), CR 400.7 (a flickered permanent is a new object, so it chooses again), CR 603.7
// (the upkeep trigger of the copy), and the rulings of the card: only an enchantment already on the battlefield, no copy of itself, nothing is copied from another player's board.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const INVOCATION = real("Estrid's Invocation");
const PLAIN = 'SYNTHETIC Plain Enchantment';
const SHRINE = 'SYNTHETIC Legendary Shrine';
const FILLER = Array.from({ length: 14 }, () => 'Island');

function library(b: ReturnType<typeof scenario>): void {
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
}

describe("Estrid's Invocation", () => {
  /** Seat 0 holds the Invocation with Islands, a plain enchantment and a shrine; seat 1 controls a plain enchantment too. */
  function board(): ScenarioGame {
    const b = scenario({ seats: 3 }).define(INVOCATION);
    library(b);
    b.seat(0)
      .hand(INVOCATION.name)
      .battlefield('Island', { count: 3 })
      .battlefield(PLAIN, { label: 'mine' })
      .battlefield(SHRINE, { label: 'shrine' });
    b.seat(1).battlefield(PLAIN, { label: 'theirs' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('the lowering is an optional copy of an enchantment its controller has, with the upkeep trigger as part of the copy', () => {
    const replacement = INVOCATION.faces[0]?.abilities.find((a) => a.kind === 'replacement');
    expect(replacement).toMatchObject({
      kind: 'replacement',
      replacement: {
        kind: 'entersAsCopy',
        what: { types: ['enchantment'], controller: 'you' },
        optional: true,
        duration: 'permanent',
        addTriggered: [
          {
            kind: 'triggered',
            trigger: { kind: 'upkeep' },
          },
        ],
      },
    });
  });

  test('it may copy only an enchantment its controller has, and is the copy with the upkeep ability besides (CR 707.9b)', () => {
    const g = board();
    g.act(0).cast(INVOCATION.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('choosePermanent');
    if (d?.kind !== 'choosePermanent') return;
    expect(d.purpose).toBe('entersCopy');
    // The plain enchantment and the shrine of seat 0, not seat 1's, and not the Invocation itself (it is not on the battlefield yet).
    expect(d.legal).toHaveLength(2);
    g.act(0).choosePermanents('shrine');
    const copy = { name: SHRINE, zone: 'battlefield' as const, seat: 0 };
    expect(g.find(copy)).toHaveLength(2);
    expect(g.events.some((e) => e.kind === 'enteredAsCopy')).toBe(true);
    g.expect.invariants();
  });

  test('at the beginning of its controller upkeep it may exile itself and return, a new object that chooses again (CR 400.7)', () => {
    const g = board();
    g.act(0).cast(INVOCATION.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents('mine');
    expect(g.find({ name: PLAIN, zone: 'battlefield', seat: 0 })).toHaveLength(2);
    // Not at the opponents' upkeep: the next upkeep of seat 0 is turn 6 at the table of three.
    g.advanceTo('upkeep', { turn: 6 });
    g.passAll();
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.act(0).accept();
    g.passAll();
    // It came back under its owner's control and asks what to copy again: now the shrine.
    expect(g.state.pending?.kind).toBe('choosePermanent');
    g.act(0).choosePermanents('shrine');
    expect(g.find({ name: SHRINE, zone: 'battlefield', seat: 0 })).toHaveLength(2);
    g.expect.invariants();
  });

  test('declining the upkeep ability leaves the copy where it is', () => {
    const g = board();
    g.act(0).cast(INVOCATION.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents('mine');
    g.advanceTo('upkeep', { turn: 6 });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(g.find({ name: PLAIN, zone: 'battlefield', seat: 0 })).toHaveLength(2);
    g.expect.invariants();
  });

  test('with no enchantment of its own to copy it enters as itself, with no upkeep ability (ruling 2018-07-13)', () => {
    const b = scenario({ seats: 3 }).define(INVOCATION);
    library(b);
    b.seat(0).hand(INVOCATION.name).battlefield('Island', { count: 3 });
    b.seat(1).battlefield(PLAIN);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(INVOCATION.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.zone(INVOCATION.name, 'battlefield', { seat: 0 });
    g.advanceTo('upkeep', { turn: 6 });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.invariants();
  });
});
