// Klingon Fury deck (issue 77), the cards the Star Trek Update Bulletin's creature types unlock: Kor, Cause of Vengeance ("Klingons and
// Warriors you control get +2/+2 until end of turn", CR 205.3m, 611.2c, 613.4c) and K't'inga-Class Battle Cruiser ("one or two target
// Klingons and/or Warriors you control gain flying until end of turn", CR 115.1, 601.2c, 603.3d). The deck's cards are the real golden
// corpus cards; the creatures that stand in for the board are SYNTHETIC (named so) or real engine fixtures (Grizzly Bears).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const creature = (name: string, type: string) =>
  parsed(name, `Creature — ${type}`, '', {
    manaCost: '{1}{R}',
    power: '2',
    toughness: '2',
    colors: ['R'],
  });

const FILLER = ['Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain'] as const;
const KLINGON = creature('SYNTHETIC Bird of Prey Pilot', 'Klingon');
const WARRIOR = creature('SYNTHETIC Bat Wielder', 'Human Warrior');
const OTHER = creature('SYNTHETIC Ensign', 'Human');

describe('Kor, Cause of Vengeance: "Whenever you attack, you may sacrifice another creature. If you do, draw a card, then Klingons and Warriors you control get +2/+2 until end of turn."', () => {
  const KOR = real('Kor, Cause of Vengeance');
  // Three seats: "whenever you attack" is any attack, whichever opponent it is at, and the pump is only for the attacker's own creatures.
  const board = () =>
    scenario({ seats: 3 })
      .define(KOR)
      .define(KLINGON)
      .define(WARRIOR)
      .define(OTHER)
      .seat(0)
      .battlefield(KOR.name, OTHER.name, 'Grizzly Bears')
      .battlefield(KLINGON.name, { label: 'klingon' })
      .battlefield(WARRIOR.name, { label: 'warrior' })
      .library(...FILLER)
      .seat(1)
      .battlefield(KLINGON.name, { label: 'their klingon' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('sacrificing draws a card and gives +2/+2 to Klingons and Warriors only, the attacker’s own', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack('klingon', { player: 2 });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    if (g.state.pending?.kind === 'choosePermanent') g.act(0).choosePermanents('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.handSize(0, 1);
    g.expect.pt(KOR.name, 6, 6);
    g.expect.pt('klingon', 4, 4);
    g.expect.pt('warrior', 4, 4);
    g.expect.pt(OTHER.name, 2, 2);
    g.expect.pt('their klingon', 2, 2);
    g.expect.invariants();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt('warrior', 2, 2);
  });

  test('declining sacrifices nothing, draws nothing and pumps nothing', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack('warrior', { player: 1 });
    g.passAll();
    g.act(0).decline();
    g.expect.handSize(0, 0);
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.pt('warrior', 2, 2);
    g.expect.invariants();
  });
});

describe('K\'t\'inga-Class Battle Cruiser: "Whenever this Spacecraft enters or attacks, one or two target Klingons and/or Warriors you control gain flying until end of turn."', () => {
  const CRUISER = real("K't'inga-Class Battle Cruiser");
  const board = () =>
    scenario({ seats: 3 })
      .define(CRUISER)
      .define(KLINGON)
      .define(WARRIOR)
      .define(OTHER)
      .seat(0)
      .battlefield(OTHER.name)
      .battlefield(KLINGON.name, { label: 'klingon' })
      .battlefield(WARRIOR.name, { label: 'warrior' })
      .hand(CRUISER.name)
      .pool('CCC')
      .library(...FILLER)
      .seat(1)
      .battlefield(WARRIOR.name, { label: 'their warrior' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('the slot takes one or two targets, of the two creature types, among the controller’s creatures', () => {
    expect(JSON.stringify(CRUISER.faces[0])).toContain('"min":1,"max":2');
  });

  test('two targets: a Klingon and a Warrior gain flying until end of turn', () => {
    const g = board();
    g.act(0).cast(CRUISER.name, { pay: true });
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets('klingon', 'warrior');
    g.passAll();
    g.expect.derived('klingon', { keywords: ['flying'] });
    g.expect.derived('warrior', { keywords: ['flying'] });
    g.expect.derived(OTHER.name, { keywords: [] });
    g.expect.invariants();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived('klingon', { keywords: [] });
  });

  test('one target is enough; another type or an opponent’s Warrior is no legal target', () => {
    const g = board();
    g.act(0).cast(CRUISER.name, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseTargets(OTHER.name)).toThrow();
    expect(() => g.act(0).chooseTargets('their warrior')).toThrow();
    g.act(0).chooseTargets('warrior');
    g.passAll();
    g.expect.derived('warrior', { keywords: ['flying'] });
    g.expect.derived('klingon', { keywords: [] });
    g.expect.invariants();
  });
});

describe('Koloth, Tribble Hunter: "All Tribbles get +1/+0 and are goaded." (CR 701.15a, 701.15b, 613.4c)', () => {
  const KOLOTH = real('Koloth, Tribble Hunter');
  // Three seats: each player gets Tribbles, and a goaded Tribble attacks a player other than Koloth's controller if able.
  const board = () =>
    scenario({ seats: 3 })
      .define(KOLOTH)
      .seat(0)
      .battlefield(KOLOTH.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  const tribbles = (g: ReturnType<typeof board>, seat: 0 | 1 | 2) =>
    g.find({ name: 'Tribble', zone: 'battlefield', seat });

  test('every player gets two Tribbles at the end step; all Tribbles are 2/1', () => {
    const g = board();
    g.advanceTo('end');
    g.passAll();
    for (const seat of [0, 1, 2] as const) {
      expect(tribbles(g, seat)).toHaveLength(2);
      g.expect.pt({ name: 'Tribble', seat, nth: 0 }, 2, 1);
    }
    g.expect.invariants();
  });

  test('on the next player’s turn, their Tribbles must attack, and not Koloth’s controller while another player can be attacked', () => {
    const g = board();
    g.advanceTo('end');
    g.passAll();
    g.advanceTo('declareAttackers', { turn: 'next' });
    expect(() => g.act(1).noAttackers()).toThrow();
    expect(() =>
      g.act(1).declareAttackers([
        { attacker: { name: 'Tribble', seat: 1, nth: 0 }, target: { player: 0 } },
        { attacker: { name: 'Tribble', seat: 1, nth: 1 }, target: { player: 2 } },
      ]),
    ).toThrow();
    g.act(1).declareAttackers([
      { attacker: { name: 'Tribble', seat: 1, nth: 0 }, target: { player: 2 } },
      { attacker: { name: 'Tribble', seat: 1, nth: 1 }, target: { player: 2 } },
    ]);
    g.expect.invariants();
  });
});

describe('The Promise of Kahless: "You may sacrifice a Klingon or Warrior. If you do, return all other Klingon and Warrior creature cards from your graveyard to the battlefield." (CR 701.21a, 400.7)', () => {
  const PROMISE = real('The Promise of Kahless');
  const DEAD_KLINGON = creature('SYNTHETIC Fallen Klingon', 'Klingon');
  const DEAD_WARRIOR = creature('SYNTHETIC Fallen Warrior', 'Human Warrior');
  const DEAD_OTHER = creature('SYNTHETIC Fallen Ensign', 'Human');
  const board = () =>
    scenario({ seats: 3 })
      .define(PROMISE)
      .define(KLINGON)
      .define(DEAD_KLINGON)
      .define(DEAD_WARRIOR)
      .define(DEAD_OTHER)
      .seat(0)
      .battlefield(KLINGON.name)
      .graveyard(DEAD_KLINGON.name, DEAD_WARRIOR.name, DEAD_OTHER.name)
      .hand(PROMISE.name)
      .pool('BBBBB')
      .library(...FILLER)
      .seat(1)
      .graveyard(DEAD_WARRIOR.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('sacrificing returns the other Klingon and Warrior creature cards of its controller, not the one sacrificed', () => {
    const g = board();
    g.act(0).cast(PROMISE.name, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    if (g.state.pending?.kind === 'choosePermanent') g.act(0).choosePermanents(KLINGON.name);
    g.expect.zone(KLINGON.name, 'graveyard', { seat: 0 });
    g.expect.zone(DEAD_KLINGON.name, 'battlefield', { seat: 0 });
    expect(g.find({ name: DEAD_WARRIOR.name, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    g.expect.zone(DEAD_OTHER.name, 'graveyard', { seat: 0 });
    // Another player's graveyard is not "your graveyard".
    expect(g.find({ name: DEAD_WARRIOR.name, zone: 'graveyard', seat: 1 })).toHaveLength(1);
    g.expect.invariants();
  });

  test('declining returns nothing', () => {
    const g = board();
    g.act(0).cast(PROMISE.name, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.expect.zone(KLINGON.name, 'battlefield', { seat: 0 });
    g.expect.zone(DEAD_KLINGON.name, 'graveyard', { seat: 0 });
    expect(g.find({ name: DEAD_WARRIOR.name, zone: 'graveyard', seat: 0 })).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('Right of Vengeance: "Until end of turn, whenever a creature deals combat damage to you, destroy that creature and create a 2/1 red Klingon Warrior creature token with haste." (CR 603.7, 510.2)', () => {
  const RIGHT = real('Right of Vengeance');
  const RAIDER = creature('SYNTHETIC Raider', 'Human');
  // Three seats: seat 1 attacks seat 0 (who cast it) and seat 2; only the damage to seat 0 triggers.
  const board = () =>
    scenario({ seats: 3 })
      .define(RIGHT)
      .define(RAIDER)
      .seat(0)
      .hand(RIGHT.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains')
      .library(...FILLER)
      .seat(1)
      .battlefield(RAIDER.name, { label: 'at you' })
      .battlefield(RAIDER.name, { label: 'at them' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1 })
      .build();

  test('the creature that damaged its caster is destroyed and the caster gets a hasty Klingon Warrior; damage to another player does nothing', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([
      { attacker: 'at you', target: { player: 0 } },
      { attacker: 'at them', target: { player: 2 } },
    ]);
    // Seats 1 and 2 pass priority in turn order; seat 0 casts it.
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(RIGHT.name, { pay: true });
    g.passAll();
    g.advanceTo('combatDamage');
    g.passAll();
    expect(g.find({ name: RAIDER.name, zone: 'graveyard', seat: 1 })).toHaveLength(1);
    expect(g.find({ name: RAIDER.name, zone: 'battlefield', seat: 1 })).toHaveLength(1);
    const tokens = g.find({ name: 'Klingon Warrior', zone: 'battlefield', seat: 0 });
    expect(tokens).toHaveLength(1);
    g.expect.derived({ name: 'Klingon Warrior', seat: 0 }, { keywords: ['haste'] });
    g.expect.pt({ name: 'Klingon Warrior', seat: 0 }, 2, 1);
    g.expect.invariants();
  });

  test('it ends with the turn', () => {
    const g = board();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(RIGHT.name, { pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.delayedTriggers).toHaveLength(0);
  });
});

describe('The Sword of Kahless: equipped creature has "Whenever this creature attacks, look at the top five cards of your library. You may put a Klingon or Warrior creature card from among them onto the battlefield." (CR 205.3m, 301.5a)', () => {
  const SWORD = real('The Sword of Kahless');
  // Three seats: the granted trigger works whichever opponent the equipped creature attacks.
  const board = () =>
    scenario({ seats: 3 })
      .define(SWORD)
      .define(KLINGON)
      .define(WARRIOR)
      .define(OTHER)
      .seat(0)
      .battlefield('Grizzly Bears', { label: 'bearer' })
      .battlefield(SWORD.name, { attachedTo: 'bearer' })
      .library(OTHER.name, 'Grizzly Bears', KLINGON.name, WARRIOR.name, 'Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('the equipped creature is 4/4 and, as it attacks, offers only the Klingon and the Warrior among the top five', () => {
    const g = board();
    g.expect.pt('bearer', 4, 4);
    g.advanceTo('declareAttackers');
    g.act(0).attack('bearer', { player: 2 });
    g.passAll();
    const offered = g.state.pending;
    if (offered?.kind !== 'chooseCards')
      throw new Error(`expected chooseCards, got ${offered?.kind}`);
    expect([...offered.legal].sort()).toEqual([g.id(KLINGON.name), g.id(WARRIOR.name)].sort());
    g.act(0).chooseCards(g.id(WARRIOR.name));
    g.expect.zone(WARRIOR.name, 'battlefield', { seat: 0 });
    g.expect.zone(KLINGON.name, 'library', { seat: 0 });
    g.expect.zone(OTHER.name, 'library', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Voq, Torchbearer: "You may have Voq enter as a copy of a creature card in a graveyard, except he\'s a Klingon Spy in addition to his other types and has menace." (CR 614.12, 707.9b, 404.1)', () => {
  const VOQ = real('Voq, Torchbearer');
  // Three seats: the card copied may be in any player's graveyard, the caster's or either opponent's.
  const board = () =>
    scenario({ seats: 3 })
      .define(VOQ)
      .define(WARRIOR)
      .seat(0)
      .hand(VOQ.name, { label: 'voq' })
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp')
      .graveyard(WARRIOR.name)
      .library(...FILLER)
      .seat(1)
      .graveyard('Mountain')
      .library(...FILLER)
      .seat(2)
      .graveyard('Grizzly Bears')
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  const asked = (g: ReturnType<typeof board>) => {
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`expected a question, got ${d?.kind}`);
    return d;
  };

  test('the creature cards of every graveyard are the choices; copying an opponent’s Grizzly Bears adds Klingon Spy and menace', () => {
    const g = board();
    g.act(0).cast('voq', { pay: true });
    g.passAll();
    const d = asked(g);
    expect(d.purpose).toBe('entersCopy');
    expect(d.min).toBe(0);
    expect([...d.legal].sort()).toEqual([g.id(WARRIOR.name), g.id('Grizzly Bears')].sort());
    g.act(0).choosePermanents({ name: 'Grizzly Bears', zone: 'graveyard', seat: 2 });
    g.expect.pt('voq', 2, 2);
    g.expect.derived('voq', {
      types: ['creature'],
      subtypes: ['Bear', 'Klingon', 'Spy'],
      keywords: ['menace'],
      colors: ['G'],
    });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('declining: Voq enters as himself', () => {
    const g = board();
    g.act(0).cast('voq', { pay: true });
    g.passAll();
    g.act(0).choosePermanents();
    g.expect.pt('voq', 4, 3);
    g.expect.derived('voq', { subtypes: ['Klingon', 'Spy'], keywords: ['menace'] });
    g.expect.invariants();
  });
});
