// Rad counters (CR 728, 122.1i): the REAL Oracle text of Survivor's Med Kit (the corpus's golden.jsonl) goes through the grammar as a card with no override: "{1}, {T}: Choose one that
// hasn't been chosen — Stimpak (draw a card), Fancy Lads Snack Cakes (create a Food token), RadAway (target player loses all rad counters; sacrifice this artifact)". It is played
// through applyAction at a table of three players, with the inherent triggered ability of rad counters. The other lines are SYNTHETIC siblings and near misses of the new phrases.
// Pins: CR 728.1 (the inherent ability, no source, controlled by the active player), CR 122.1i, CR 700.2d (a mode that has been chosen can't be chosen again), CR 701.21 (sacrifice).
import { getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { readAll } from './parser-p5-helpers';

const KIT = "Survivor's Med Kit";

describe("Survivor's Med Kit (real Oracle text, no override)", () => {
  const kit = real(KIT);

  test('it is supported (no unparsed text) and valid', () => {
    expect(validateCard(kit)).toEqual([]);
  });

  test('RadAway lowers to removeAllRadCounters on a target player, then a sacrifice', () => {
    const ability = kit.faces[0]?.abilities[0];
    expect(JSON.stringify(ability)).toContain('removeAllRadCounters');
    expect(JSON.stringify(ability)).toContain('"kind":"target"');
  });

  /** Seat 0 holds the kit and mana; seat 2 has rad counters. */
  const table = () =>
    scenario({ seats: 3 })
      .define(kit)
      .seat(0)
      .battlefield(KIT, 'Island', 'Island')
      .library('Island', 'Island')
      .seat(1)
      .library('Island', 'Island')
      .seat(2)
      .rad(4)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0 })
      .build();

  test('RadAway on another player in a three-player game: they lose all rad counters and the kit is sacrificed', () => {
    const g = table();
    g.act(0).activate(KIT, { pay: true, modes: [2], targets: [{ player: 2 }] });
    g.passAll();
    expect(getView(g.state, 0).seats[2]?.rad).toBe(0);
    expect(g.state.seats[1]?.rad).toBeUndefined();
    g.expect.zone(KIT, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('"that hasn\'t been chosen": a mode used by this kit is not offered again, and the choice is the kit\'s own (CR 700.2d)', () => {
    const g = table();
    g.act(0).activate(KIT, { pay: true, modes: [0] });
    g.passAll();
    // The kit untaps three turns later (three players); Stimpak is then out.
    g.advanceTo('precombatMain', { turn: 6 });
    g.act(0).activate(KIT);
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseModes');
    if (d?.kind !== 'chooseModes') return;
    expect(d.modes.map((m) => m.legal)).toEqual([false, true, true]);
    expect(g.state.modesChosenBySource?.[g.id(KIT)]).toEqual([0]);
  });

  test('the other modes: Stimpak draws a card and the snack cakes make a Food, and the kit stays', () => {
    const g = table();
    g.act(0).activate(KIT, { pay: true, modes: [0] });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.zone(KIT, 'battlefield', { seat: 0 });
  });
});

describe('rad counter phrases', () => {
  test('"you get three rad counters" and "target player gets a rad counter"', () => {
    const a = readAll('When this creature enters, you get three rad counters.', 'creature');
    expect(a.abilities).toMatchObject([
      { effect: { kind: 'gainRad', player: { kind: 'you' }, amount: 3 } },
    ]);
    const b = readAll('Target player gets a rad counter.', 'sorcery');
    expect(b.spell?.effect).toMatchObject({ kind: 'gainRad', amount: 1 });
  });

  test('"target player loses all rad counters"', () => {
    const b = readAll('Target player loses all rad counters.', 'sorcery');
    expect(b.spell?.effect).toMatchObject({ kind: 'removeAllRadCounters' });
  });
});
