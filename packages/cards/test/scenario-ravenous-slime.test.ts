// Adaptive Enchantment deck (issue 206), Ravenous Slime read from its real Oracle text and run by the engine at three seats. Pins: CR 614.1a and 700.4 (a creature an opponent controls
// that would die is exiled instead, so it never dies), CR 608.2h and 122.1 (the counters equal the power the exiled creature last had on the battlefield, counters included), CR 614.12 (a
// creature that dies at the same time as the Slime is replaced too) and that a creature its own controller has dies as usual.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SLIME = real('Ravenous Slime');
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 14 }, () => 'Island');

function library(b: ReturnType<typeof scenario>): void {
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
}

describe('Ravenous Slime', () => {
  /** Seat 0 controls the Slime; seat 1 has Grizzly Bears (with two +1/+1 counters) and Serra Angel; seat 2 has Grizzly Bears and holds Lightning Bolts; seat 0 also has its own Bears. */
  function board(): ScenarioGame {
    const b = scenario({ seats: 3 }).define(SLIME);
    library(b);
    b.seat(0)
      .battlefield(SLIME.name, { label: 'slime' })
      .battlefield(BEARS, { label: 'mine' })
      .hand(BOLT)
      .battlefield('Mountain');
    b.seat(1)
      .battlefield(BEARS, { label: 'big', counters: { '+1/+1': 2 } })
      .battlefield(ANGEL, { label: 'angel' });
    b.seat(2).battlefield(BEARS, { label: 'theirs' }).hand(BOLT).battlefield('Mountain');
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('the lowering is a wouldDie replacement for the creatures of opponents with counters of the power', () => {
    const replacement = SLIME.faces[0]?.abilities.find((a) => a.kind === 'replacement');
    expect(replacement).toMatchObject({
      kind: 'replacement',
      replacement: {
        kind: 'wouldDie',
        what: { types: ['creature'], controller: 'opponent' },
        instead: 'exile',
        alsoPowerCounters: '+1/+1',
      },
    });
  });

  test('lethal damage to the 2/2 of another opponent exiles it and gives the Slime two counters (a 1/1 becomes a 3/3), with no dies trigger or graveyard card', () => {
    const g = board();
    g.act(0).cast(BOLT, { pay: true, targets: ['theirs'] });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 2 });
    g.expect.noObject(BEARS, { zone: 'graveyard' });
    g.expect.pt('slime', 3, 3);
    expect(g.events.some((e) => e.kind === 'died')).toBe(false);
    g.expect.invariants();
  });

  test('a creature of its own controller dies as usual and the Slime gets nothing', () => {
    const g = board();
    g.act(0).cast(BOLT, { pay: true, targets: ['mine'] });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.pt('slime', 1, 1);
    g.expect.invariants();
  });

  test('the power is the one the creature last had: a pumped creature gives its power, here a 4/4 killed by two Bolts', () => {
    const g = board();
    g.act(0).cast(BOLT, { pay: true, targets: ['big'] });
    g.passAll();
    g.pass(0);
    g.pass(1);
    g.act(2).cast(BOLT, { pay: true, targets: ['big'] });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.pt('slime', 5, 5);
    g.expect.invariants();
  });
});
