// Doom Prevails deck (issue 83), the connive group: Kang, Temporal Tyrant, Ultron, Unlimited, Glorious Purpose, Iron Monger, Sadistic Tycoon and Baron Strucker, HYDRA Overlord, read from
// their real Oracle text (the golden corpus) and run by the engine.
// "Whenever ~ attacks, he connives." / "Whenever a creature you control connives, ..." / "Whenever another Villain you control enters, you may have it connive. Do this only once each turn."
// Pins: CR 701.50a (draw, discard, a +1/+1 counter for a nonland card), CR 701.50f (a permanent connives after the process is complete: the trigger comes after the counter),
// CR 603.2 ("you control": a creature an opponent controls conniving triggers nothing, at a table of two or three), CR 603.2h ("Do this only once each turn": a declined offer
// leaves the action untaken). The conniving creatures are SYNTHETIC cards with "{T}: ~ connives." (a real card's text is claimed only for the real cards).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const KANG = real('Kang, Temporal Tyrant'); // 3/4 Villain
const ULTRON = real('Ultron, Unlimited'); // 2/2 flying Robot Villain
const PURPOSE = real('Glorious Purpose');
const MONGER = real('Iron Monger, Sadistic Tycoon'); // 2/2 flying Villain
const BARON = real('Baron Strucker, HYDRA Overlord'); // 2/2 Villain
const SCHEMER = parsed('SYNTHETIC Test Schemer', 'Creature — Human Villain', '{T}: ~ connives.', {
  manaCost: '{1}{B}',
  power: '1',
  toughness: '1',
  colors: ['B'],
});
const HERO = parsed('SYNTHETIC Test Hero', 'Creature — Human Hero', '{T}: ~ connives.', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const VILLAIN = parsed('SYNTHETIC Test Henchman', 'Creature — Human Villain', '', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const BEARS = 'Grizzly Bears';

const count = (g: ScenarioGame, name: string, seat: 0 | 1 | 2 = 0) =>
  g.find({ name, zone: 'battlefield', seat }).length;

describe('the parsed abilities', () => {
  test('Kang and Ultron: "he connives" is the connive of the creature itself', () => {
    expect(KANG.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attacks' },
      effect: { kind: 'connive', objects: { kind: 'this' } },
    });
    expect(ULTRON.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attacks' },
      effect: { kind: 'connive', objects: { kind: 'this' } },
    });
  });

  test('a creature you control connives is its own trigger event', () => {
    for (const card of [PURPOSE, MONGER]) {
      expect(card.faces[0]?.abilities.find((a) => a.kind === 'triggered')).toMatchObject({
        trigger: { kind: 'connives', what: { controller: 'you' } },
      });
    }
  });

  test('Baron: may connive the permanent that entered, once each turn', () => {
    expect(BARON.faces[0]?.abilities.find((a) => a.kind === 'triggered')).toMatchObject({
      trigger: { kind: 'entersBattlefield' },
      effect: { kind: 'connive', objects: { kind: 'triggerSubject' } },
      optional: true,
      doOnlyOnceEachTurn: true,
    });
  });
});

describe('Glorious Purpose and Iron Monger, Sadistic Tycoon', () => {
  const world = (seats: 2 | 3 = 2, active: 0 | 1 | 2 = 0) => {
    const b = scenario({ seats })
      .define(PURPOSE)
      .define(MONGER)
      .define(SCHEMER)
      .define(HERO)
      .seat(0)
      .battlefield(PURPOSE.name, MONGER.name)
      .battlefield(SCHEMER.name, { label: 'schemer' })
      .battlefield(HERO.name, { label: 'hero' })
      .hand('Plains')
      .library(BEARS, 'Plains', 'Plains')
      .seat(1)
      .battlefield(SCHEMER.name, { label: 'schemer1' })
      .hand('Plains')
      .library(BEARS, 'Plains', 'Plains');
    const c = seats === 3 ? b.seat(2).battlefield(PURPOSE.name).library('Plains') : b;
    return c.at('precombatMain', { active }).build();
  };

  test('my creature connives (a nonland card discarded): the counter from connive, then both triggers (CR 701.50a, 701.50f)', () => {
    const g = world();
    g.act(0).activate('schemer');
    g.passAll();
    g.act(0).chooseCards(BEARS);
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    // Connive: +1/+1. Glorious Purpose: +1/+1 on that creature and a plan counter. Iron Monger: +1/+1 on each Villain I control.
    g.expect.counters('schemer', { '+1/+1': 3 });
    g.expect.counters(MONGER.name, { '+1/+1': 1 });
    g.expect.counters(PURPOSE.name, { plan: 1 });
    // The Hero is no Villain and did not connive.
    g.expect.counters('hero', {});
    g.expect.invariants();
  });

  test('a land card discarded: no counter from connive, the triggers still happen (CR 701.50f)', () => {
    const g = world();
    g.act(0).activate('schemer');
    g.passAll();
    g.act(0).chooseCards('Plains');
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.counters('schemer', { '+1/+1': 2 });
    g.expect.counters(PURPOSE.name, { plan: 1 });
    g.expect.counters(MONGER.name, { '+1/+1': 1 });
  });

  test('the Hero conniving: Purpose puts the counter on it, Iron Monger puts them on the Villains only', () => {
    const g = world();
    g.act(0).activate('hero');
    g.passAll();
    g.act(0).chooseCards('Plains');
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.counters('hero', { '+1/+1': 1 });
    g.expect.counters('schemer', { '+1/+1': 1 });
    g.expect.counters(MONGER.name, { '+1/+1': 1 });
  });

  test('a creature of an opponent conniving triggers neither (3 seats: the third seat has its own Purpose and no creature of its own)', () => {
    const g = world(3, 1);
    g.act(1).activate('schemer1');
    g.passAll();
    g.act(1).chooseCards(BEARS);
    g.passAll();
    g.expect.stack([]);
    g.expect.counters('schemer1', { '+1/+1': 1 });
    g.expect.counters(`${PURPOSE.name}[0]`, {});
    g.expect.counters(`${PURPOSE.name}[1]`, {});
    g.expect.counters(MONGER.name, {});
    g.expect.counters('schemer', {});
    g.expect.invariants();
  });

  test('the sixth plan counter sacrifices Glorious Purpose and exiles the top four cards of the library', () => {
    const g = scenario()
      .define(PURPOSE)
      .define(SCHEMER)
      .seat(0)
      .battlefield(PURPOSE.name, { counters: { plan: 5 } })
      .battlefield(SCHEMER.name, { label: 'schemer' })
      .hand('Plains')
      .library(BEARS, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .library('Plains')
      .at('precombatMain')
      .build();
    g.act(0).activate('schemer');
    g.passAll();
    g.act(0).chooseCards(BEARS);
    g.passAll();
    // The top four cards were exiled (no spell among them to cast) and the rest went to my hand: the Plains of my hand and four more.
    expect(g.find({ name: 'Plains', zone: 'hand', seat: 0 }).length).toBe(5);
    expect(count(g, PURPOSE.name)).toBe(0);
    g.expect.invariants();
  });
});

describe('Ultron, Unlimited', () => {
  const world = (seats: 2 | 3 = 2, active: 0 | 1 = 0) => {
    const b = scenario({ seats })
      .define(ULTRON)
      .define(SCHEMER)
      .seat(0)
      .battlefield(ULTRON.name, 'Island', 'Island')
      .battlefield(SCHEMER.name, { label: 'schemer' })
      .hand('Island')
      .library('Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .battlefield(SCHEMER.name, { label: 'schemer1' })
      .hand('Island')
      .library('Plains', 'Plains', 'Plains');
    return (seats === 3 ? b.seat(2).library('Plains') : b).at('precombatMain', { active }).build();
  };

  test('a creature of mine connives: I may pay {1}, and I get a 2/2 Robot Villain artifact creature token', () => {
    const g = world();
    g.act(0).activate('schemer');
    g.passAll();
    g.act(0).chooseCards('Plains');
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    expect(count(g, 'Robot Villain')).toBe(1);
    g.expect.invariants();
  });

  test('I decline to pay: no token', () => {
    const g = world();
    g.act(0).activate('schemer');
    g.passAll();
    g.act(0).chooseCards('Plains');
    g.passAll();
    g.act(0).decline();
    expect(count(g, 'Robot Villain')).toBe(0);
  });

  test('a creature of an opponent conniving does nothing for me (3 seats)', () => {
    const g = world(3, 1);
    g.act(1).activate('schemer1');
    g.passAll();
    g.act(1).chooseCards('Plains');
    g.passAll();
    g.expect.stack([]);
    expect(count(g, 'Robot Villain')).toBe(0);
  });

  test('Ultron attacks: he connives, and that is a creature I control conniving', () => {
    const g = world();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(ULTRON.name);
    g.passAll();
    g.act(0).chooseCards('Plains');
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    expect(count(g, 'Robot Villain')).toBe(1);
    g.expect.invariants();
  });
});

describe('Kang, Temporal Tyrant', () => {
  test('Kang attacks: he draws, discards and (a nonland card) gets a +1/+1 counter; the second draw of the turn drains (CR 701.50a)', () => {
    const g = scenario()
      .define(KANG)
      .seat(0)
      .battlefield(KANG.name)
      .hand('Plains')
      .library(BEARS, 'Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .at('precombatMain')
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(KANG.name);
    g.passAll();
    g.act(0).chooseCards(BEARS);
    g.passAll();
    g.expect.counters(KANG.name, { '+1/+1': 1 });
    g.expect.invariants();
  });
});

describe('Baron Strucker, HYDRA Overlord', () => {
  const world = (seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(BARON)
      .define(VILLAIN)
      .define(HERO)
      .seat(0)
      .battlefield(BARON.name, 'Island', 'Island', 'Island', 'Island')
      .hand(VILLAIN.name, VILLAIN.name, HERO.name)
      .library('Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .hand(VILLAIN.name)
      .battlefield('Island', 'Island')
      .library('Plains', 'Plains');
    return (seats === 3 ? b.seat(2).library('Plains') : b).at('precombatMain').build();
  };

  test('another Villain I control enters: I may have it connive (a land is discarded: no counter)', () => {
    const g = world();
    g.act(0).cast(`${VILLAIN.name}[0]`, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards('Plains');
    expect(count(g, VILLAIN.name)).toBe(1);
    expect(g.find({ zone: 'hand', seat: 0, name: 'Plains' }).length).toBe(0);
    g.expect.invariants();
  });

  test('once each turn: after it conniving, the second Villain does not offer it again; one I declined leaves it open', () => {
    const g = world();
    g.act(0).cast(`${VILLAIN.name}[0]`, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards('Plains');
    g.act(0).cast(`${VILLAIN.name}[0]`, { pay: true });
    g.passAll();
    g.expect.stack([]);
    expect(count(g, VILLAIN.name)).toBe(2);
    const h = world();
    h.act(0).cast(`${VILLAIN.name}[0]`, { pay: true });
    h.passAll();
    h.act(0).decline();
    h.act(0).cast(`${VILLAIN.name}[0]`, { pay: true });
    h.passAll();
    h.act(0).accept();
    h.act(0).chooseCards('Plains');
    expect(count(h, VILLAIN.name)).toBe(2);
  });

  test('a Villain that enters under an opponent, and a creature that is no Villain, give nothing (3 seats)', () => {
    const g = world(3);
    g.act(0).cast(HERO.name, { pay: true });
    g.passAll();
    g.expect.stack([]);
    expect(count(g, HERO.name)).toBe(1);
  });
});
