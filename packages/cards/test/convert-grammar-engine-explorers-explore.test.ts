// Explorers of the Deep deck (issue 136), the explore group: Merfolk Cave-Diver, Nicanzil, Current Conductor and Hakbal of the Surging Soul, read from their real Oracle text and run by the engine.
// "Whenever a creature you control explores, ~ gets +1/+0 until end of turn and can't be blocked this turn."
// "Whenever a creature you control explores a land card, you may put a land card from your hand onto the battlefield tapped." / "... explores a nonland card, put a +1/+1 counter on ~."
// "At the beginning of combat on your turn, each Merfolk creature you control explores." / "Whenever ~ attacks, you may put a land card from your hand onto the battlefield. If you don't, draw a card."
// Pins: CR 701.44a (Explore: a land card goes to the hand, otherwise a +1/+1 counter and the card may go to the graveyard), CR 603.2 (the trigger waits until the explore is done), CR 608.2c, 608.2d
// ("If you don't" after an offer), CR 509.1b ("can't be blocked"). The CR text was not available here: the numbers are those the engine's comments cite. The explorers are SYNTHETIC cards
// with "{T}: ~ explores." (a real card's text is claimed only for the three real cards, which come from the corpus).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const CAVE_DIVER = real('Merfolk Cave-Diver'); // 2/4
const NICANZIL = real('Nicanzil, Current Conductor'); // 2/3
const HAKBAL = real('Hakbal of the Surging Soul'); // 3/3
const SCOUT = parsed('SYNTHETIC Test Scout', 'Creature — Human Scout', '{T}: ~ explores.', {
  manaCost: '{1}{G}',
  power: '1',
  toughness: '1',
  colors: ['G'],
});
const MERFOLK = parsed('SYNTHETIC Test Merfolk', 'Creature — Merfolk', '', {
  manaCost: '{1}{U}',
  power: '2',
  toughness: '2',
  colors: ['U'],
});
const BEARS = 'Grizzly Bears';

const inZone = (g: ScenarioGame, name: string, zone: 'hand' | 'battlefield', seat: 0 | 1 | 2 = 0) =>
  g.find({ name, zone, seat }).length;

describe('the parsed abilities', () => {
  test('Cave-Diver: a creature you control explores', () => {
    expect(CAVE_DIVER.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'explores', what: { controller: 'you' } },
    });
  });

  test('Nicanzil: the card revealed is part of the trigger', () => {
    expect(NICANZIL.faces[0]?.abilities[0]).toMatchObject({
      trigger: { kind: 'explores', revealed: 'land' },
    });
    expect(NICANZIL.faces[0]?.abilities[1]).toMatchObject({
      trigger: { kind: 'explores', revealed: 'nonland' },
    });
  });

  test('Hakbal: each Merfolk you control explores at the beginning of combat', () => {
    expect(HAKBAL.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      effect: { kind: 'explore', objects: { kind: 'each' } },
    });
  });
});

describe('Merfolk Cave-Diver', () => {
  const world = (seats: 2 | 3 = 2, active: 0 | 1 = 0) =>
    scenario({ seats })
      .define(CAVE_DIVER)
      .define(SCOUT)
      .seat(0)
      .battlefield(CAVE_DIVER.name)
      .battlefield(SCOUT.name, { label: 'scout' })
      .library('Forest', 'Plains', 'Island')
      .seat(1)
      .battlefield(BEARS)
      .battlefield(SCOUT.name, { label: 'scout1' })
      .library('Forest', 'Plains', 'Island')
      .at('precombatMain', { active })
      .build();

  test('another creature of mine explores: +1/+0 and unblockable for the turn', () => {
    const g = world();
    g.act(0).activate('scout');
    g.passAll();
    g.expect.pt(CAVE_DIVER.name, 3, 4);
    expect(g.view(0).battlefield.find((o) => o.name === CAVE_DIVER.name)?.restrictions).toEqual([
      'cantBeBlocked',
    ]);
    g.expect.invariants();
  });

  test('a creature of an opponent exploring does nothing (a 3-seat table: neither opponent counts)', () => {
    const g = world(3, 1);
    g.act(1).activate('scout1');
    g.passAll();
    g.expect.stack([]);
    g.expect.pt(CAVE_DIVER.name, 2, 4);
  });

  test('a nonland card: the same trigger', () => {
    const g = scenario()
      .define(CAVE_DIVER)
      .define(SCOUT)
      .seat(0)
      .battlefield(CAVE_DIVER.name)
      .battlefield(SCOUT.name, { label: 'scout' })
      .library(BEARS, 'Plains')
      .seat(1)
      .library('Forest')
      .at('precombatMain')
      .build();
    g.act(0).activate('scout');
    g.passAll();
    g.act(0).decline(); // the card stays on top
    g.passAll();
    g.expect.pt(CAVE_DIVER.name, 3, 4);
    g.expect.counters('scout', { '+1/+1': 1 });
  });
});

describe('Nicanzil, Current Conductor', () => {
  const world = (library: string[], hand: string[], seats: 2 | 3 = 2) =>
    scenario({ seats })
      .define(NICANZIL)
      .define(SCOUT)
      .seat(0)
      .battlefield(NICANZIL.name)
      .battlefield(SCOUT.name, { label: 'scout' })
      .hand(...hand)
      .library(...library)
      .seat(1)
      .library('Forest', 'Plains', 'Island')
      .at('precombatMain')
      .build();

  test('a land card: the land goes to the hand, then I may put a land card from my hand onto the battlefield tapped', () => {
    const g = world(['Forest', 'Plains'], ['Mountain']);
    g.act(0).activate('scout');
    g.passAll();
    // The explored Forest is in the hand now: any land card of the hand may be put onto the battlefield (a ruling of Nicanzil).
    g.act(0).accept();
    g.act(0).chooseCards('Forest');
    expect(inZone(g, 'Forest', 'battlefield')).toBe(1);
    g.expect.tapped({ name: 'Forest', seat: 0, zone: 'battlefield' }, true);
    expect(inZone(g, 'Mountain', 'hand')).toBe(1);
    g.expect.counters(NICANZIL.name, {});
    g.expect.invariants();
  });

  test('a land card, and I decline: it stays in the hand', () => {
    const g = world(['Forest', 'Plains'], []);
    g.act(0).activate('scout');
    g.passAll();
    g.act(0).decline();
    expect(inZone(g, 'Forest', 'hand')).toBe(1);
    expect(inZone(g, 'Forest', 'battlefield')).toBe(0);
  });

  test('a nonland card: Nicanzil gets a +1/+1 counter (and the scout too)', () => {
    const g = world([BEARS, 'Plains'], []);
    g.act(0).activate('scout');
    g.passAll();
    g.expect.counters('scout', { '+1/+1': 1 });
    g.act(0).decline(); // the card stays on top of the library
    g.passAll();
    g.expect.counters(NICANZIL.name, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('a nonland card does not trigger the land ability and a land card does not trigger the counter', () => {
    const land = world(['Forest', 'Plains'], []);
    land.act(0).activate('scout');
    land.passAll();
    land.act(0).decline();
    land.expect.counters(NICANZIL.name, {});
    const nonland = world([BEARS, 'Plains'], ['Mountain']);
    nonland.act(0).activate('scout');
    nonland.passAll();
    nonland.act(0).decline();
    nonland.passAll();
    expect(inZone(nonland, 'Mountain', 'hand')).toBe(1);
    nonland.expect.pending('priority', 0);
  });

  test('an empty library reveals nothing: the creature gets the counter, which is a nonland result (CR 701.44a)', () => {
    const g = scenario()
      .define(NICANZIL)
      .define(SCOUT)
      .seat(0)
      .battlefield(NICANZIL.name)
      .battlefield(SCOUT.name, { label: 'scout' })
      .seat(1)
      .library('Forest')
      .at('precombatMain')
      .build();
    g.act(0).activate('scout');
    g.passAll();
    g.expect.counters(NICANZIL.name, { '+1/+1': 1 });
  });

  test('an opponent creature exploring does nothing (3 seats)', () => {
    const g = scenario({ seats: 3 })
      .define(NICANZIL)
      .define(SCOUT)
      .seat(0)
      .battlefield(NICANZIL.name)
      .library('Forest')
      .seat(1)
      .battlefield(SCOUT.name, { label: 'scout1' })
      .library(BEARS, 'Plains')
      .seat(2)
      .library('Forest')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).activate('scout1');
    g.passAll();
    g.act(1).decline(); // the nonland card stays on top
    g.expect.stack([]);
    g.expect.counters(NICANZIL.name, {});
  });
});

describe('Hakbal of the Surging Soul', () => {
  const world = (hand: string[], library: string[], withMerfolk: boolean) => {
    const b = scenario().define(HAKBAL).define(MERFOLK).seat(0).battlefield(HAKBAL.name);
    if (withMerfolk) b.battlefield(MERFOLK.name);
    return b
      .battlefield(BEARS)
      .hand(...hand)
      .library(...library)
      .seat(1)
      .battlefield(MERFOLK.name) // an opponent's Merfolk does not explore
      .library('Forest', 'Plains', 'Island')
      .at('precombatMain', { active: 0 })
      .build();
  };

  /** The beginning of combat (Hakbal explores a land card), then Hakbal attacks: its trigger is on the stack. */
  const attack = (g: ScenarioGame) => {
    g.act(0).pass();
    g.act(1).pass();
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(HAKBAL.name);
  };

  test('at the beginning of combat each Merfolk explores, one after the other (not the Bears)', () => {
    const g = world([], ['Forest', BEARS, 'Plains', 'Island'], true);
    g.act(0).pass();
    g.act(1).pass();
    g.expect.stack([`${HAKBAL.name} (ability)`]);
    g.passAll();
    // Hakbal reveals a Forest (to the hand); the other Merfolk reveals Grizzly Bears: a +1/+1 counter, and the card may go to the graveyard.
    g.act(0).accept();
    expect(inZone(g, 'Forest', 'hand')).toBe(1);
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
    g.expect.counters({ name: MERFOLK.name, seat: 0, zone: 'battlefield' }, { '+1/+1': 1 });
    g.expect.counters(HAKBAL.name, {});
    g.expect.counters({ name: BEARS, zone: 'battlefield' }, {});
    g.expect.librarySize(1, 3);
    g.expect.invariants();
  });

  test('attacking: I may put a land card from my hand onto the battlefield, and then I do not draw', () => {
    const g = world(['Forest'], ['Plains', 'Island'], false);
    attack(g); // the explore of the beginning of combat put the Plains into the hand
    g.expect.stack([`${HAKBAL.name} (ability)`]);
    g.passAll();
    g.act(0).chooseCards('Forest');
    expect(inZone(g, 'Forest', 'battlefield')).toBe(1);
    g.expect.handSize(0, 1); // the Plains
    g.expect.librarySize(0, 1);
    g.expect.invariants();
  });

  test("attacking and I don't (declined, or no land card in the hand): I draw a card (CR 608.2c, 608.2d)", () => {
    const declined = world(['Forest'], ['Plains', 'Island', 'Swamp'], false);
    attack(declined);
    declined.passAll();
    declined.act(0).chooseCards();
    expect(inZone(declined, 'Forest', 'hand')).toBe(1);
    declined.expect.handSize(0, 3); // Forest, the explored Plains and the card drawn
    declined.expect.librarySize(0, 1);

    // No land card in the hand: the nonland card explored first gets a +1/+1 counter and goes to the graveyard, then the attack trigger draws.
    const noLand = world([BEARS], [BEARS, 'Island', 'Swamp'], false);
    noLand.act(0).pass();
    noLand.act(1).pass();
    noLand.passAll();
    noLand.act(0).accept();
    noLand.expect.counters(HAKBAL.name, { '+1/+1': 1 });
    noLand.advanceTo('declareAttackers');
    noLand.act(0).attack(HAKBAL.name);
    noLand.passAll();
    noLand.expect.handSize(0, 2); // Grizzly Bears and the Island drawn
    noLand.expect.librarySize(0, 1);
  });
});

describe('Topography Tracker', () => {
  const TRACKER = real('Topography Tracker');
  const world = (trackers: number, seats: 2 | 3 = 2, active: 0 | 1 = 0) => {
    const b = scenario({ seats })
      .define(TRACKER)
      .define(CAVE_DIVER)
      .define(SCOUT)
      .seat(0)
      .battlefield(CAVE_DIVER.name)
      .battlefield(SCOUT.name, { label: 'scout' })
      .library('Forest', 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest');
    for (let i = 0; i < trackers; i++) b.battlefield(TRACKER.name);
    return b
      .seat(1)
      .battlefield(SCOUT.name, { label: 'scout1' })
      .library('Forest', 'Plains', 'Island')
      .at('precombatMain', { active })
      .build();
  };

  test('the replacement is read', () => {
    expect(JSON.stringify(TRACKER.faces[0]?.abilities)).toContain('exploreAgain');
  });

  test('a creature I control explores twice: two cards, two explored events (CR 701.44a, 614.1a)', () => {
    const g = world(1);
    g.act(0).activate('scout');
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.librarySize(0, 4);
    // Whenever a creature you control explores: Cave-Diver triggered twice.
    g.expect.pt(CAVE_DIVER.name, 4, 4);
    g.expect.invariants();
  });

  test('without it a creature explores once', () => {
    const g = world(0);
    g.act(0).activate('scout');
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.pt(CAVE_DIVER.name, 3, 4);
  });

  test('each such effect applies once: two make four (CR 614.5)', () => {
    const g = world(2);
    g.act(0).activate('scout');
    g.passAll();
    g.expect.handSize(0, 4);
  });

  test('the second explore reveals a new card: a nonland card gives a counter and may go to the graveyard', () => {
    const g = scenario()
      .define(TRACKER)
      .define(SCOUT)
      .seat(0)
      .battlefield(TRACKER.name)
      .battlefield(SCOUT.name, { label: 'scout' })
      .library(BEARS, 'Forest')
      .seat(1)
      .library('Forest')
      .at('precombatMain')
      .build();
    g.act(0).activate('scout');
    g.passAll();
    g.act(0).accept(); // the Bears go to the graveyard, so the second explore finds the Forest
    g.passAll();
    g.expect.counters('scout', { '+1/+1': 1 });
    expect(inZone(g, 'Forest', 'hand')).toBe(1);
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
  });

  test('a creature an opponent controls is not replaced (a 3-seat table: only my creatures are)', () => {
    const g = world(1, 3, 1);
    g.act(1).activate('scout1');
    g.passAll();
    g.expect.handSize(1, 1);
    g.expect.pt(CAVE_DIVER.name, 2, 4);
  });
});
