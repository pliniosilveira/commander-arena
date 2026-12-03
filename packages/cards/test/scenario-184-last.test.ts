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

const NIHILOOR = real('Nihiloor');
const ANGEL = 'Serra Angel';

describe('Nihiloor', () => {
  /** Seat 0 casts Nihiloor and controls Grizzly Bears (2/2) and Serra Angel (4/4); seat 1 controls Grizzly Bears, seat 2 Serra Angel. */
  function board(): ScenarioGame {
    const b = scenario({ seats: 3 }).define(NIHILOOR);
    library(b);
    b.seat(0)
      .hand(NIHILOOR.name)
      .battlefield('Plains', { count: 2 })
      .battlefield('Island', { count: 2 })
      .battlefield('Swamp')
      .battlefield(BEARS, { label: 'myBears' })
      .battlefield(ANGEL, { label: 'myAngel' });
    b.seat(1).battlefield(BEARS, { label: 'bears1' });
    b.seat(2).battlefield(ANGEL, { label: 'angel2' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  /** Casts Nihiloor and taps `forOne` for seat 1 and `forTwo` for seat 2 (null: none). */
  function enter(g: ScenarioGame, forOne: string | null, forTwo: string | null): void {
    g.act(0).cast(NIHILOOR.name, { pay: true });
    g.passAll();
    g.passAll();
    for (const [seat, pick] of [
      [1, forOne],
      [2, forTwo],
    ] as const) {
      const d = g.state.pending;
      expect(d?.kind).toBe('choosePermanent');
      if (d?.kind !== 'choosePermanent') return;
      expect(d.forPlayer).toBe(seat);
      if (pick === null) g.act(0).choosePermanents();
      else g.act(0).choosePermanents(pick);
    }
  }

  /** Orders the reflexive triggers and answers each target question: each offers only the creature of its own opponent. */
  function target(g: ScenarioGame): void {
    for (let i = 0; i < 4 && g.state.pending?.kind !== 'priority'; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
      else if (d?.kind === 'targets') {
        const legal = d.specs[0]?.legal ?? [];
        expect(legal).toHaveLength(1);
        const [only] = legal;
        g.act(0).chooseTargets(
          only?.kind === 'object' && only.id === g.id('bears1') ? 'bears1' : 'angel2',
        );
      } else return;
    }
  }

  test('one reflexive trigger for each creature tapped, each taking a creature of its own opponent with power no more than the tapped one (CR 603.12, rulings 2021-07-23)', () => {
    const g = board();
    enter(g, 'myBears', 'myAngel');
    g.expect.tapped('myBears');
    g.expect.tapped('myAngel');
    target(g);
    g.passAll();
    // CR 613.1b: seat 0 now controls both Bears and both Angels.
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 2 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 0, count: 2 });
    g.expect.invariants();
  });

  test('a creature with more power than the tapped one is not a legal target: the ability has none and is removed', () => {
    const g = board();
    enter(g, null, 'myBears');
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield', { seat: 2, count: 1 });
    g.expect.tapped('myBears');
    g.expect.tapped('myAngel', false);
  });

  test('whenever you attack with a creature an opponent owns, you gain 2 life and its owner loses 2 life, once for each such creature', () => {
    const g = board();
    enter(g, 'myBears', 'myAngel');
    target(g);
    g.passAll();
    g.advanceTo('declareAttackers', { turn: 6, attack: false });
    g.act(0).declareAttackers([
      { attacker: 'bears1', target: { player: 1 } },
      { attacker: 'angel2', target: { player: 1 } },
      { attacker: 'myBears', target: { player: 2 } },
    ]);
    // CR 508.2a: one trigger for each attacking creature an opponent owns (the Bears seat 0 owns makes none).
    expect(g.state.pending?.kind).toBe('orderTriggers');
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.life(0, 44);
    g.expect.life(1, 38);
    g.expect.life(2, 38);
  });
});
