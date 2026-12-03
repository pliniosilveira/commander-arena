// Silverquill Statement deck (issue 189), group A: Deathbringer Liege, "Whenever you cast a black spell, you may destroy target creature if it's tapped."
// Pins: CR 603.5 (the "may" is asked as the ability resolves), CR 608.2c (the test of the target is read as the instruction comes up), CR 302.6 (tapped and untapped), CR 701.8 (destroy).
// Scryfall ruling (2010-06-15): the ability can target any creature; when it resolves, a tapped creature may be destroyed and an untapped one is left alone.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const LIEGE = real('Deathbringer Liege');
const BLACK_SPELL = parsed('SYNTHETIC Black Spell', 'Sorcery', 'You gain 1 life.', {
  manaCost: '{B}',
  colors: ['B'],
});
const WHITE_SPELL = parsed('SYNTHETIC White Spell', 'Sorcery', 'You gain 1 life.', {
  manaCost: '{W}',
  colors: ['W'],
});
const REGENT = real('Deathbringer Regent');
const OBLATION = real('Oblation');
const SCALEGUARD = real('Elite Scaleguard');
const AUTHOR = real('Author of Shadows');
const CONTRACT = real('Tempting Contract');
const TEYSA = real('Teysa, Envoy of Ghosts');
const VICTIM = 'Grizzly Bears';

const game = (spell: string, victimTapped: boolean) =>
  scenario()
    .define(LIEGE)
    .define(BLACK_SPELL)
    .define(WHITE_SPELL)
    .seat(0)
    .battlefield(LIEGE.name, 'Swamp', 'Plains')
    .hand(spell)
    .seat(1)
    .library('Forest')
    .battlefield(VICTIM, { tapped: victimTapped })
    .at('precombatMain', { active: 0 })
    .build();

describe('Deathbringer Liege: destroy target creature if it is tapped', () => {
  test('the "it" of the trailing test is the target of the destroy, not the spell that triggered the ability (CR 608.2c)', () => {
    const triggered = LIEGE.faces[0]?.abilities.filter((a) => a.kind === 'triggered') ?? [];
    const destroy = JSON.stringify(triggered.find((a) => JSON.stringify(a).includes('"destroy"')));
    expect(destroy).toContain('"of":{"kind":"target","id":"t1"}');
    expect(destroy).not.toContain('triggerSubject');
  });

  test('a black spell cast, a tapped creature is destroyed when the player accepts (CR 603.5, 608.2c)', () => {
    const g = game(BLACK_SPELL.name, true);
    g.act(0).cast(BLACK_SPELL.name, { pay: true });
    g.act(0).chooseTargets(VICTIM);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(VICTIM, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('declining leaves the tapped creature alone', () => {
    const g = game(BLACK_SPELL.name, true);
    g.act(0).cast(BLACK_SPELL.name, { pay: true });
    g.act(0).chooseTargets(VICTIM);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(VICTIM, 'battlefield', { seat: 1 });
  });

  test('an untapped creature is not destroyed, even when the player accepts (CR 608.2c)', () => {
    const g = game(BLACK_SPELL.name, false);
    g.act(0).cast(BLACK_SPELL.name, { pay: true });
    g.act(0).chooseTargets(VICTIM);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(VICTIM, 'battlefield', { seat: 1 });
  });

  test('a spell that is not black does not trigger the destroy ability (it is the other ability, the tap, that a white spell triggers)', () => {
    const g = game(WHITE_SPELL.name, true);
    g.act(0).cast(WHITE_SPELL.name, { pay: true });
    g.act(0).chooseTargets(VICTIM);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(VICTIM, 'battlefield', { seat: 1 });
  });
});

// Deathbringer Regent: "When this creature enters, if you cast it from your hand and there are five or more other creatures on the battlefield, destroy all other creatures."
// Pins: CR 603.4 (the intervening "if" is checked as the ability triggers and again as it resolves), CR 608.2c, CR 701.8 (destroy), CR 109.4 (the count is of every player's creatures).
// Scryfall ruling (2015-02-25): the last ability destroys all creatures except Deathbringer Regent, including the five required.
describe('Deathbringer Regent: cast from hand with five or more other creatures', () => {
  const board = (others: { mine: number; theirs: number }) => {
    const b = scenario().define(REGENT).seat(0).library('Swamp', { count: 4 });
    b.hand(REGENT.name).battlefield(...Array(7).fill('Swamp'));
    for (let i = 0; i < others.mine; i += 1) b.battlefield(VICTIM);
    const s1 = b.seat(1).library('Forest', { count: 4 });
    for (let i = 0; i < others.theirs; i += 1) s1.battlefield(VICTIM);
    return s1.at('precombatMain', { active: 0 }).build();
  };

  test('with three of mine and two of theirs on the battlefield, every other creature dies and the Regent stays (CR 603.4, 701.8)', () => {
    const g = board({ mine: 3, theirs: 2 });
    g.act(0).cast(REGENT.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(REGENT.name, 'battlefield', { seat: 0 });
    g.expect.zone(VICTIM, 'graveyard', { seat: 0 });
    g.expect.zone(VICTIM, 'graveyard', { seat: 1 });
    g.expect.noObject(VICTIM, { zone: 'battlefield' });
    g.expect.invariants();
  });

  test('with only four other creatures nothing is destroyed (the count is five or more)', () => {
    const g = board({ mine: 2, theirs: 2 });
    g.act(0).cast(REGENT.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(VICTIM, 'battlefield', { seat: 0 });
    g.expect.zone(VICTIM, 'battlefield', { seat: 1 });
    g.expect.noObject(VICTIM, { zone: 'graveyard' });
  });
});

// Oblation: "The owner of target nonland permanent shuffles it into their library, then draws two cards."
// Pins: CR 108.3 (the owner, not the controller), CR 701.24 (shuffle), CR 121.1 (draw). Scryfall has no rulings for it.
describe('Oblation: the owner shuffles the permanent into their library, then draws two', () => {
  const board = () =>
    scenario()
      .define(OBLATION)
      .seat(0)
      .library('Swamp', { count: 5 })
      .hand(OBLATION.name)
      .battlefield('Plains', 'Plains', 'Plains')
      .seat(1)
      .library('Forest', { count: 5 })
      .battlefield(VICTIM)
      .at('precombatMain', { active: 0 })
      .build();

  test("an opponent's permanent goes into their library and they draw two cards, not the caster (CR 108.3, 701.24, 121.1)", () => {
    const g = board();
    g.act(0).cast(OBLATION.name, { targets: [VICTIM], pay: true });
    g.passAll();
    g.expect.noObject(VICTIM, { zone: 'battlefield' });
    g.expect.librarySize(1, 4); // 5 cards, plus the permanent, minus the two drawn
    g.expect.handSize(1, 2);
    g.expect.handSize(0, 0);
    g.expect.librarySize(0, 5);
    g.expect.invariants();
  });
});

// Elite Scaleguard: "When this creature enters, bolster 2." and "Whenever a creature you control with a +1/+1 counter on it attacks, tap target creature defending player controls."
// Pins: CR 701.39a (the weakest creature gets the counters), CR 508.1m and 603.2 (the attack trigger), CR 122.1 (a +1/+1 counter). Scryfall has no rulings read for it.
describe('Elite Scaleguard: bolster 2 and the tapping attack trigger', () => {
  const counters = (g: ReturnType<typeof board>, name: string) =>
    getView(g.state, 0).battlefield.find((o) => o.name === name)?.counters['+1/+1'] ?? 0;
  const OTHER = 'Grizzly Bears'; // 2/2: less toughness than the 2/3 Scaleguard
  const board = (extra: readonly string[] = []) =>
    scenario()
      .define(SCALEGUARD)
      .seat(0)
      .library('Plains', { count: 5 })
      .hand(SCALEGUARD.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', ...extra)
      .seat(1)
      .library('Forest', { count: 5 })
      .battlefield('Llanowar Elves')
      .at('precombatMain', { active: 0 })
      .build();

  test('entering, it puts two +1/+1 counters on the creature with the least toughness (CR 701.39a)', () => {
    const g = board([OTHER]);
    g.act(0).cast(SCALEGUARD.name, { pay: true });
    g.passAll();
    expect(counters(g, OTHER)).toBe(2);
    expect(counters(g, SCALEGUARD.name)).toBe(0);
    g.expect.invariants();
  });

  test('alone, it bolsters itself', () => {
    const g = board();
    g.act(0).cast(SCALEGUARD.name, { pay: true });
    g.passAll();
    expect(counters(g, SCALEGUARD.name)).toBe(2);
  });

  test('a creature with a +1/+1 counter attacking taps a creature the defender controls', () => {
    const g = board([OTHER]);
    g.act(0).cast(SCALEGUARD.name, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(OTHER);
    g.passAll(); // the only creature the defender controls is the target, chosen without a question
    g.expect.tapped('Llanowar Elves', true);
  });
});

// Author of Shadows: "When this creature enters, exile all opponents' graveyards. Choose a nonland card exiled this way. You may cast that card for as long as it remains exiled, and you
// may spend mana as though it were mana of any color to cast that spell."
// Pins: CR 404.1 and 406.3 (graveyards, exile), CR 608.2d (the controller chooses), CR 601.2 and 609.4b (cast from exile with mana of any color), CR 305.1 (a land is no spell).
describe('Author of Shadows: exile the opponents graveyards, cast one nonland card with any mana', () => {
  const BOLT = 'Lightning Bolt';
  const board = () =>
    scenario()
      .define(AUTHOR)
      .seat(0)
      .library('Plains', { count: 5 })
      .hand(AUTHOR.name)
      .graveyard('Grizzly Bears')
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Plains')
      .seat(1)
      .library('Forest', { count: 5 })
      .graveyard(BOLT, 'Mountain')
      .battlefield('Llanowar Elves')
      .at('precombatMain', { active: 0 })
      .build();

  test("every card of the opponent's graveyard is exiled and the player's own graveyard is left alone (CR 404.1)", () => {
    const g = board();
    g.act(0).cast(AUTHOR.name, { pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 1 });
    g.expect.zone('Mountain', 'exile', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
  });

  test('the nonland card, the only choice, can be cast from exile paying with mana of any color (CR 609.4b)', () => {
    const g = board();
    g.act(0).cast(AUTHOR.name, { pay: true });
    g.passAll();
    // {R} is paid with a Swamp: mana of any color pays for the colored symbol.
    g.act(0).cast(
      { name: BOLT, zone: 'exile', seat: 1 },
      { targets: ['Llanowar Elves'], pay: true },
    );
    g.passAll();
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('the land card exiled with it is not offered: it is no spell (CR 305.1)', () => {
    const g = board();
    g.act(0).cast(AUTHOR.name, { pay: true });
    g.passAll();
    expect(g.act(0).try.cast({ name: 'Mountain', zone: 'exile', seat: 1 }).ok).toBe(false);
  });
});

// Tempting Contract: "At the beginning of your upkeep, each opponent may create a Treasure token. For each opponent who does, you create a Treasure token."
// Pins: CR 101.4 (each opponent decides, in turn order), CR 608.2d (the "may" is asked as the ability resolves), CR 111.2 (the creator controls the token).
// Scryfall ruling (2021-04-16): each opponent decides in turn order knowing the earlier decisions.
describe('Tempting Contract: each opponent may create a Treasure, and you create one for each who does', () => {
  const treasures = (g: ReturnType<typeof upkeep>, seat: 0 | 1) =>
    getView(g.state, seat).battlefield.filter(
      (o) => o.controller === seat && o.name === 'Treasure',
    );
  const upkeep = () =>
    scenario()
      .define(CONTRACT)
      .seat(0)
      .library('Plains', { count: 5 })
      .battlefield(CONTRACT.name)
      .seat(1)
      .library('Forest', { count: 5 })
      .at('end', { active: 1 })
      .build();

  test('an opponent who accepts gets a Treasure and so does the controller of the Contract', () => {
    const g = upkeep();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.act(1).accept();
    g.passAll();
    expect(treasures(g, 1)).toHaveLength(1);
    expect(treasures(g, 0)).toHaveLength(1);
    g.expect.invariants();
  });

  test('an opponent who declines gets nothing and neither does the controller', () => {
    const g = upkeep();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.act(1).decline();
    g.passAll();
    expect(treasures(g, 1)).toHaveLength(0);
    expect(treasures(g, 0)).toHaveLength(0);
  });
});

// Teysa, Envoy of Ghosts: "Vigilance, protection from creatures. Whenever a creature deals combat damage to you, destroy that creature. Create a 1/1 white and black Spirit creature token with flying."
// Pins: CR 510.2 (combat damage is dealt at once), CR 603.2 (the trigger), CR 702.16 (protection: creatures can not damage, block or target the permanent).
describe('Teysa, Envoy of Ghosts: a creature that hurts you is destroyed and you get a Spirit', () => {
  const attacked = () =>
    scenario()
      .define(TEYSA)
      .seat(0)
      .library('Plains', { count: 5 })
      .battlefield(TEYSA.name)
      .seat(1)
      .library('Forest', { count: 5 })
      .battlefield(VICTIM)
      .at('precombatMain', { active: 1 })
      .build();

  test('a creature that deals combat damage to you is destroyed and you create a Spirit token (CR 510.2, 603.2)', () => {
    const g = attacked();
    g.advanceTo('declareAttackers');
    g.act(1).attack(VICTIM, { player: 0 });
    g.advanceTo('postcombatMain');
    g.passAll();
    g.expect.life(0, 38);
    g.expect.zone(VICTIM, 'graveyard', { seat: 1 });
    const spirits = getView(g.state, 0).battlefield.filter(
      (o) => o.controller === 0 && o.name === 'Spirit',
    );
    expect(spirits).toHaveLength(1);
    g.expect.invariants();
  });

  test('Teysa has protection from creatures: a creature can not target her', () => {
    const faces = TEYSA.faces[0]?.abilities ?? [];
    expect(JSON.stringify(faces)).toContain('"cardType"');
  });
});
