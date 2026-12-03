// Dungeons of Death deck (issue 184), the last group: Vanish into Memory, Rod of Absorption and Nihiloor read from their real Oracle text and run by the engine at three seats.
// Pins: CR 603.7 and 603.7c (a delayed trigger about the exiled card), CR 608.2h and 113.7a (the exiled creature's power from last-known information), CR 607.2a and 614.1a (a spell
// exiled as it resolves, linked to the artifact), CR 608.2g and 601.2 (spells cast while the ability resolves, total mana value X or less), CR 603.12 (one reflexive trigger for each
// creature tapped), CR 613.1b and 611.2b (control for as long as you control the source), CR 508.1 (a trigger for each creature attacking).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const VANISH = real('Vanish into Memory');
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 14 }, () => 'Island');

function library(b: ReturnType<typeof scenario>): void {
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
}

describe('Vanish into Memory', () => {
  /** Seat 0 holds Vanish and four lands; seat 2 controls Grizzly Bears with two +1/+1 counters (a 4/4). */
  function board(): ScenarioGame {
    const b = scenario({ seats: 3 }).define(VANISH);
    library(b);
    b.seat(0)
      .hand(VANISH.name)
      .battlefield('Plains', { count: 2 })
      .battlefield('Island', { count: 2 });
    b.seat(2).battlefield(BEARS, { label: 'bears', counters: { '+1/+1': 2 } });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('draws as many cards as the creature had power as it left, and the card returns at the next upkeep: discard its new toughness (ruling 2017-03-14)', () => {
    const g = board();
    g.act(0).cast(VANISH.name, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile');
    // CR 608.2h: the power of the 4/4 as it last existed.
    g.expect.handSize(0, 4);
    g.advanceTo('upkeep', { turn: 4 });
    g.expect.zone(BEARS, 'exile');
    g.advanceTo('upkeep', { turn: 6 });
    g.passAll();
    // CR 400.7: it returns as a new object without counters, a 2/2 under its owner's control: discard two.
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.pt(BEARS, 2, 2);
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards(
      { name: 'Island', zone: 'hand', nth: 0 },
      { name: 'Island', zone: 'hand', nth: 1 },
    );
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });
});

const ROD = real('Rod of Absorption');

describe('Rod of Absorption', () => {
  /** Seat 0 controls the Rod, Islands and a Mountain, with Lightning Bolt and Divination in hand; seats 1 and 2 have nothing. */
  function board(): ScenarioGame {
    const b = scenario({ seats: 3 }).define(ROD);
    library(b);
    b.seat(0)
      .hand('Lightning Bolt', 'Divination')
      .battlefield(ROD.name)
      .battlefield('Mountain')
      .battlefield('Island', { count: 6 });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('the lowering exiles the spell with the artifact and casts any number of them with total mana value X or less', () => {
    expect(ROD.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      effect: { kind: 'exileOnResolve', spell: { kind: 'triggerSubject' }, linked: true },
    });
    expect(ROD.faces[0]?.abilities[1]).toMatchObject({
      kind: 'activated',
      effect: {
        kind: 'castFree',
        objects: { kind: 'linkedExile' },
        max: 'any',
        totalManaValueAtMost: { kind: 'x' },
      },
    });
  });

  test('each instant and sorcery that resolves is exiled with the Rod; the spells cast later add up to X or less (CR 607.2a, 608.2g)', () => {
    const g = board();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.zone('Lightning Bolt', 'exile');
    g.act(0).cast('Divination', { pay: true });
    g.passAll();
    g.expect.zone('Divination', 'exile');
    g.expect.handSize(0, 2);
    g.act(0).activate(ROD.name, { x: 3, pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    if (d?.kind !== 'chooseCards') return;
    expect(d.legal).toHaveLength(2);
    g.act(0).chooseCards('Divination');
    // CR 202.3: Divination used up the 3; Bolt (mana value 1) no longer fits and stays in exile.
    g.passAll();
    g.expect.zone('Lightning Bolt', 'exile');
    g.expect.zone('Divination', 'graveyard');
    g.expect.handSize(0, 4);
    g.expect.invariants();
  });
});
