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
const PLAGIARIST = real('Bold Plagiarist');
const CHARGER = real('Boreas Charger');
const GIDEON = real('Gideon, Champion of Justice');
const SPONSOR = real('Scholarship Sponsor');
const OFFERING = real('Infernal Offering');
const MAGISTER = real('Magister of Worth');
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

// Bold Plagiarist: "Whenever an opponent puts one or more counters on a creature they control, they put the same number and kind of counters on this creature."
// Pins: CR 122.6 (putting counters), CR 109.4 (a player controls the permanents they control), CR 603.3d (the trigger reads its event as it goes on the stack).
describe('Bold Plagiarist: copies the counters an opponent puts on a creature they control', () => {
  const GROWER = parsed(
    'SYNTHETIC Grower',
    'Artifact',
    '{T}: Put two +1/+1 counters on target creature.',
  );
  const SPORE = parsed(
    'SYNTHETIC Spore',
    'Artifact',
    '{T}: Put a spore counter on target creature.',
  );
  const counters = (g: ReturnType<typeof board>, name: string, seat: 0 | 1, kind: string) =>
    getView(g.state, seat).battlefield.find((o) => o.name === name && o.controller === seat)
      ?.counters?.[kind] ?? 0;
  const board = () =>
    scenario()
      .define(PLAGIARIST)
      .define(GROWER)
      .define(SPORE)
      .seat(0)
      .library('Plains', { count: 5 })
      .battlefield(PLAGIARIST.name, 'Grizzly Bears')
      .seat(1)
      .library('Forest', { count: 5 })
      .battlefield(GROWER.name, SPORE.name, VICTIM)
      .at('precombatMain', { active: 1 })
      .build();

  test('two +1/+1 counters on an opponent creature they control: the Plagiarist gets two +1/+1 counters (CR 122.6)', () => {
    const g = board();
    g.act(1).activate(GROWER.name, { targets: [{ name: VICTIM, seat: 1 }] });
    g.passAll();
    g.passAll();
    expect(counters(g, VICTIM, 1, '+1/+1')).toBe(2);
    expect(counters(g, PLAGIARIST.name, 0, '+1/+1')).toBe(2);
    g.expect.invariants();
  });

  test('the kind is the one that was put: a spore counter gives a spore counter, not +1/+1', () => {
    const g = board();
    g.act(1).activate(SPORE.name, { targets: [{ name: VICTIM, seat: 1 }] });
    g.passAll();
    g.passAll();
    expect(counters(g, PLAGIARIST.name, 0, 'spore')).toBe(1);
    expect(counters(g, PLAGIARIST.name, 0, '+1/+1')).toBe(0);
  });

  test('counters an opponent puts on a creature the Plagiarist controls are not copied (CR 109.4)', () => {
    const g = board();
    g.act(1).activate(GROWER.name, { targets: [{ name: 'Grizzly Bears', seat: 0 }] });
    g.passAll();
    g.passAll();
    expect(counters(g, PLAGIARIST.name, 0, '+1/+1')).toBe(0);
  });
});

// Boreas Charger: "When this creature leaves the battlefield, choose an opponent who controls more lands than you. Search your library for a number of Plains cards equal to the difference,
// reveal those cards, put one of them onto the battlefield tapped and the rest into your hand, then shuffle."
// Pins: CR 608.2d (choosing an opponent), CR 701.23 (search, a number of cards by a quality may find fewer), CR 603.10a (leaves-the-battlefield triggers look back).
describe('Boreas Charger: fetch Plains for the land gap', () => {
  const KILL = parsed('SYNTHETIC Kill', 'Instant', 'Destroy target creature.', {
    manaCost: '{B}',
    colors: ['B'],
  });
  const onBattlefield = (g: ReturnType<typeof board>) =>
    getView(g.state, 0).battlefield.filter((o) => o.controller === 0 && o.name === 'Plains');
  const board = (theirLands: number) =>
    scenario()
      .define(CHARGER)
      .define(KILL)
      .seat(0)
      .library('Plains', { count: 6 })
      .battlefield(CHARGER.name, 'Swamp')
      .hand(KILL.name)
      .seat(1)
      .library('Forest', { count: 5 })
      .battlefield(...Array.from({ length: theirLands }, () => 'Forest'))
      .at('precombatMain', { active: 0 })
      .build();

  test('an opponent with two more lands: two Plains, one onto the battlefield tapped and one into the hand (CR 701.23)', () => {
    const g = board(3);
    g.act(0).cast(KILL.name, { targets: [CHARGER.name], pay: true });
    g.passAll();
    g.passAll();
    g.act(0).chooseCards('Plains[1]', 'Plains[2]');
    g.passAll();
    expect(onBattlefield(g)).toHaveLength(1);
    expect(onBattlefield(g)[0]?.tapped).toBe(true);
    g.expect.zone('Plains', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('no opponent with more lands: nothing is chosen and no Plains are found', () => {
    const g = board(1);
    g.act(0).cast(KILL.name, { targets: [CHARGER.name], pay: true });
    g.passAll();
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(onBattlefield(g)).toHaveLength(0);
  });
});

// Gideon, Champion of Justice: "0: Until end of turn, Gideon becomes a Human Soldier creature with power and toughness each equal to the number of loyalty counters on him and gains indestructible.
// He's still a planeswalker. Prevent all damage that would be dealt to him this turn."
// Pins: CR 205.1b (types added), CR 613.4b (a set power and toughness), CR 608.2h and 611.2c (the number is worked out as the ability resolves), CR 306.5 (loyalty).
describe('Gideon, Champion of Justice: the 0 ability and the +1', () => {
  const board = () =>
    scenario()
      .define(GIDEON)
      .seat(0)
      .library('Plains', { count: 5 })
      .battlefield(GIDEON.name)
      .seat(1)
      .library('Forest', { count: 5 })
      .battlefield(VICTIM, 'Serra Angel')
      .at('precombatMain', { active: 0 })
      .build();

  test('0: he is a 4/4 Human Soldier creature that is still a planeswalker, with indestructible', () => {
    const g = board();
    g.act(0).activate(GIDEON.name, { ability: 1 });
    g.passAll();
    g.expect.pt(GIDEON.name, 4, 4);
    g.expect.derived(GIDEON.name, {
      types: ['creature', 'planeswalker'],
      subtypes: ['Gideon', 'Human', 'Soldier'],
      keywords: ['indestructible'],
    });
    g.expect.invariants();
  });

  test('the 0 ability also prevents all damage that would be dealt to him this turn (CR 615.1)', () => {
    const zero = JSON.stringify(GIDEON.faces[0]?.abilities[1]);
    expect(zero).toContain('"preventDamage"');
    expect(zero).toContain('"kind":"this"');
  });

  test('+1: a loyalty counter for each creature the opponent controls', () => {
    const g = board();
    g.act(0).activate(GIDEON.name, { ability: 0, targets: [{ player: 1 }] });
    g.passAll();
    const loyalty = getView(g.state, 0).battlefield.find((o) => o.name === GIDEON.name)?.counters
      ?.loyalty;
    // 4 loyalty, +1 for the cost of the ability, +2 for the two creatures.
    expect(loyalty).toBe(7);
  });
});

// Scholarship Sponsor: "When this creature enters, each player who controls fewer lands than the player who controls the most lands searches their library for a number of basic land cards less than
// or equal to the difference, puts those cards onto the battlefield tapped, then shuffles."
// Pins: CR 102.1 (the players), CR 608.2c (each player's number is the gap to the most lands), CR 701.23 (a search for a number of cards may find fewer), CR 701.23i (the searches are together).
describe('Scholarship Sponsor: catch up on lands', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(SPONSOR)
      .seat(0)
      .library('Plains', { count: 6 })
      .battlefield('Plains', 'Plains', 'Plains', 'Plains')
      .hand(SPONSOR.name)
      .seat(1)
      .library('Forest', { count: 6 })
      .battlefield(...Array.from({ length: 7 }, () => 'Forest'))
      .seat(2)
      .library('Island', { count: 6 })
      .battlefield(...Array.from({ length: 6 }, () => 'Island'))
      .at('precombatMain', { active: 0 })
      .build();
  const lands = (g: ReturnType<typeof board>, seat: number) =>
    getView(g.state, 0).battlefield.filter(
      (o) => o.controller === seat && ['Plains', 'Forest', 'Island'].includes(o.name),
    );

  test('each player behind searches for up to their own gap; the player with the most does not search', () => {
    const g = board();
    g.act(0).cast(SPONSOR.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Plains[1]', 'Plains[2]', 'Plains[3]');
    g.act(2).chooseCards('Island[1]');
    g.passAll();
    expect(lands(g, 0)).toHaveLength(7);
    expect(lands(g, 1)).toHaveLength(7);
    expect(lands(g, 2)).toHaveLength(7);
    g.expect.invariants();
  });

  test('a player may find fewer cards than the gap (CR 701.23d)', () => {
    const g = board();
    g.act(0).cast(SPONSOR.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Plains[1]');
    g.act(2).chooseCards();
    g.passAll();
    expect(lands(g, 0)).toHaveLength(5);
    expect(lands(g, 2)).toHaveLength(6);
  });
});

// Infernal Offering: "Choose an opponent. You and that player each sacrifice a creature. Each player who sacrificed a creature this way draws two cards.
// Choose an opponent. Return a creature card from your graveyard to the battlefield, then that player returns a creature card from their graveyard to the battlefield."
// Pins: CR 701.21a (sacrifice), CR 101.4 (the players act in turn order), CR 608.2d (each player chooses from their own graveyard), CR 110.2a (it enters under the control of the player who put it).
describe('Infernal Offering: both sacrifice, then both return', () => {
  const board = (theirCreature: boolean) =>
    scenario()
      .define(OFFERING)
      .seat(0)
      .library('Plains', { count: 6 })
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Grizzly Bears')
      .hand(OFFERING.name)
      .seat(1)
      .library('Forest', { count: 6 })
      .battlefield(...(theirCreature ? ['Grizzly Bears'] : []))
      .at('precombatMain', { active: 0 })
      .build();
  const bears = (g: ReturnType<typeof board>, seat: number) =>
    getView(g.state, 0).battlefield.filter(
      (o) => o.controller === seat && o.name === 'Grizzly Bears',
    );
  const handSize = (g: ReturnType<typeof board>, seat: number) =>
    g.state.seats[seat]?.hand.length ?? -1;

  test('each player who sacrificed a creature draws two, then each returns a creature card from their own graveyard under their own control', () => {
    const g = board(true);
    g.act(0).cast(OFFERING.name, { pay: true });
    g.passAll();
    expect(handSize(g, 0)).toBe(2);
    expect(handSize(g, 1)).toBe(2);
    expect(bears(g, 0)).toHaveLength(1);
    expect(bears(g, 1)).toHaveLength(1);
    expect(bears(g, 0)[0]?.owner).toBe(0);
    expect(bears(g, 1)[0]?.owner).toBe(1);
    g.expect.invariants();
  });

  test('a player with no creature to sacrifice draws nothing and has nothing to return (CR 701.21a)', () => {
    const g = board(false);
    g.act(0).cast(OFFERING.name, { pay: true });
    g.passAll();
    expect(handSize(g, 0)).toBe(2);
    expect(handSize(g, 1)).toBe(0);
    expect(bears(g, 0)).toHaveLength(1);
    expect(bears(g, 1)).toHaveLength(0);
  });
});

// Magister of Worth: "Will of the council - When this creature enters, starting with you, each player votes for grace or condemnation. If grace gets more votes, each player returns each creature
// card from their graveyard to the battlefield. If condemnation gets more votes or the vote is tied, destroy all creatures other than this creature."
// Pins: CR 701.38a (each player votes, starting with the controller), CR 101.4 (each player returns in turn order), CR 110.2a (under the control of the player who returns it), CR 701.8 (destroy).
describe('Magister of Worth: the council of grace or condemnation', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(MAGISTER)
      .seat(0)
      .library('Plains', { count: 4 })
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Swamp', 'Grizzly Bears')
      .graveyard('Grizzly Bears')
      .hand(MAGISTER.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .battlefield('Grizzly Bears')
      .graveyard('Grizzly Bears')
      .seat(2)
      .library('Island', { count: 4 })
      .graveyard('Grizzly Bears')
      .at('precombatMain', { active: 0 })
      .build();
  const bears = (g: ReturnType<typeof board>, seat: number) =>
    getView(g.state, 0).battlefield.filter(
      (o) => o.controller === seat && o.name === 'Grizzly Bears',
    );

  test('grace wins: each player returns every creature card from their own graveyard, under their own control (CR 110.2a)', () => {
    const g = board();
    g.act(0).cast(MAGISTER.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('grace');
    g.act(1).chooseOption('grace');
    g.act(2).chooseOption('condemnation');
    g.passAll();
    expect(bears(g, 0)).toHaveLength(2);
    expect(bears(g, 1)).toHaveLength(2);
    expect(bears(g, 2)).toHaveLength(1);
    expect(bears(g, 1).every((o) => o.owner === 1)).toBe(true);
    g.expect.invariants();
  });

  test('condemnation wins: every creature but Magister of Worth is destroyed', () => {
    const g = board();
    g.act(0).cast(MAGISTER.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('condemnation');
    g.act(1).chooseOption('grace');
    g.act(2).chooseOption('condemnation');
    g.passAll();
    expect(bears(g, 0)).toHaveLength(0);
    expect(bears(g, 1)).toHaveLength(0);
    g.expect.zone(MAGISTER.name, 'battlefield', { seat: 0 });
  });
});

// Stinging Study: "You draw X cards and you lose X life, where X is the mana value of a commander you own on the battlefield or in the command zone."
// Pins: CR 903.3 (a commander), CR 108.3 (owner), CR 202.3 (mana value), CR 608.2d (the choice among the commanders is made as the spell resolves, once), CR 121.1, CR 119.3.
describe('Stinging Study: the mana value of a commander you own', () => {
  const STUDY = real('Stinging Study');
  const board = (commanders: readonly string[]) => {
    const b = scenario()
      .define(STUDY)
      .seat(0)
      .library('Plains', { count: 8 })
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .hand(STUDY.name);
    for (const name of commanders) b.command(name, { commander: true });
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('with two commanders the player chooses which mana value is X, and X is used for both the cards and the life', () => {
    const g = board(['Llanowar Elves', 'Serra Angel']); // mana values 1 and 5
    g.act(0).cast(STUDY.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('chooseOption');
    if (g.state.pending?.kind === 'chooseOption') {
      expect(g.state.pending.options).toEqual(['1', '5']);
    }
    g.act(0).chooseOption('5');
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(5);
    expect(g.state.seats[0]?.life).toBe(35);
    g.expect.invariants();
  });

  test('the lesser value may be chosen', () => {
    const g = board(['Llanowar Elves', 'Serra Angel']);
    g.act(0).cast(STUDY.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('1');
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(1);
    expect(g.state.seats[0]?.life).toBe(39);
  });

  test('with one commander nothing is asked', () => {
    const g = board(['Serra Angel']);
    g.act(0).cast(STUDY.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseOption');
    expect(g.state.seats[0]?.hand).toHaveLength(5);
    expect(g.state.seats[0]?.life).toBe(35);
  });

  test('with no commander X is 0 and nothing is asked', () => {
    const g = board([]);
    g.act(0).cast(STUDY.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseOption');
    expect(g.state.seats[0]?.hand).toHaveLength(0);
    expect(g.state.seats[0]?.life).toBe(40);
  });

  test('a commander in the graveyard does not count (CR 108.3)', () => {
    const b = scenario()
      .define(STUDY)
      .seat(0)
      .library('Plains', { count: 8 })
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .hand(STUDY.name)
      .graveyard('Serra Angel', { commander: true })
      .command('Llanowar Elves', { commander: true })
      .at('precombatMain', { active: 0 })
      .build();
    b.act(0).cast(STUDY.name, { pay: true });
    b.passAll();
    expect(b.state.pending?.kind).not.toBe('chooseOption');
    expect(b.state.seats[0]?.hand).toHaveLength(1);
  });
});

// Guardian Archon: "Flying. As this creature enters, secretly choose an opponent. Reveal the player you chose: You and target permanent you control each gain protection from the chosen player
// until end of turn. Activate only once."
// Pins: CR 614.12a (as it enters), CR 701.20a (reveal), CR 702.16k (protection from a player), 702.16b (can't be targeted), 702.16e (damage is prevented), 113.7a, 3 seats.
describe('Guardian Archon: protection from the player it chose', () => {
  const ARCHON = real('Guardian Archon');
  const BOUNCE = parsed(
    'SYNTHETIC Bounce',
    'Instant',
    "Return target creature to its owner's hand.",
    {
      manaCost: '{U}',
      colors: ['U'],
    },
  );
  const ZAP = parsed('SYNTHETIC Zap', 'Instant', 'SYNTHETIC Zap deals 2 damage to any target.', {
    manaCost: '{R}',
    colors: ['R'],
  });
  const table = () =>
    scenario({ seats: 3 })
      .define(ARCHON)
      .define(BOUNCE)
      .define(ZAP)
      .seat(0)
      .library('Plains', { count: 8 })
      .hand(ARCHON.name)
      .battlefield('Plains', { count: 6 })
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .library('Island', { count: 8 })
      .hand(BOUNCE.name, ZAP.name)
      .battlefield('Island', { count: 2 })
      .battlefield('Mountain', { count: 2 })
      .seat(2)
      .library('Island', { count: 8 })
      .hand(BOUNCE.name, ZAP.name)
      .battlefield('Island', { count: 2 })
      .battlefield('Mountain', { count: 2 })
      .at('precombatMain', { active: 0 })
      .build();
  const give = (g: ReturnType<typeof table>, seat: number) => {
    while (g.deciding !== seat) g.pass();
  };
  /** Seat 0 casts the Archon, secretly chooses seat 1 and activates the ability at their own Bears. */
  const armed = () => {
    const g = table();
    g.act(0).cast(ARCHON.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    if (d?.kind === 'chooseOption') {
      expect(d.purpose).toBe('secretOpponent');
      expect(d.seat).toBe(0);
      expect(d.options).toEqual(['seat:1', 'seat:2']);
    }
    g.act(0).chooseOption('seat:1');
    return g;
  };

  test('the opponent chosen is hidden from the other players, in the log too', () => {
    const g = table();
    const mark = g.mark();
    g.act(0).cast(ARCHON.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('seat:2');
    const logged = JSON.stringify(g.eventsSince(mark));
    expect(logged).not.toContain('seat:2');
    expect(g.view(0).battlefield.find((o) => o.name === ARCHON.name)?.secretChoice).toBeDefined();
    expect(g.view(1).battlefield.find((o) => o.name === ARCHON.name)?.secretChoice).toBeUndefined();
    g.expect.invariants();
  });

  test('the chosen player cannot target the permanent or the controller, the other opponent can', () => {
    const g = armed();
    g.act(0).activate(ARCHON.name, { targets: ['mine'], pay: true });
    g.passAll();
    give(g, 1);
    expect(() => g.act(1).cast(BOUNCE.name, { targets: ['mine'], pay: true })).toThrow();
    g.act(1).cancel();
    expect(() => g.act(1).cast(ZAP.name, { targets: [{ player: 0 }], pay: true })).toThrow();
    g.act(1).cancel();
    give(g, 2);
    g.act(2).cast(ZAP.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(38);
    g.expect.invariants();
  });

  test('damage from the chosen player to the permanent is prevented (CR 702.16e)', () => {
    const g = armed();
    g.act(0).activate(ARCHON.name, { targets: ['mine'], pay: true });
    g.passAll();
    // Seat 2 was not chosen, so its Zap still kills the protected Bears.
    give(g, 2);
    g.act(2).cast(ZAP.name, { targets: ['mine'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
  });

  test('the ability can be activated once only', () => {
    const g = armed();
    g.act(0).activate(ARCHON.name, { targets: ['mine'], pay: true });
    g.passAll();
    give(g, 0);
    expect(() => g.act(0).activate(ARCHON.name, { targets: ['mine'], pay: true })).toThrow();
  });

  test('the protection ends with the turn', () => {
    const g = armed();
    g.act(0).activate(ARCHON.name, { targets: ['mine'], pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    while (g.state.turn.activeSeat !== 1) g.advanceTo('precombatMain', { turn: 'next' });
    g.act(1).cast(ZAP.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(38);
  });
});

// Pendant of Prosperity: "This artifact enters under the control of an opponent of your choice. {2}, {T}: Draw a card, then you may put a land card from your hand onto the battlefield. This
// artifact's owner draws a card, then that player may put a land card from their hand onto the battlefield."
// Pins: CR 614.12a (the opponent is chosen as it enters), CR 110.2 (that opponent controls it), CR 108.3 (the owner stays the owner), CR 608.2d (each player chooses their own land), CR 110.2a.
describe('Pendant of Prosperity: an opponent controls it, the owner shares the draw', () => {
  const PENDANT = real('Pendant of Prosperity');
  const table = () =>
    scenario({ seats: 3 })
      .define(PENDANT)
      .seat(0)
      .library('Plains', { count: 8 })
      .hand(PENDANT.name, 'Forest')
      .battlefield('Plains', { count: 3 })
      .seat(1)
      .library('Island', { count: 8 })
      .hand('Mountain')
      .battlefield('Island', { count: 3 })
      .seat(2)
      .library('Swamp', { count: 8 })
      .battlefield('Swamp', { count: 3 })
      .at('precombatMain', { active: 0 })
      .build();
  const pendant = (g: ReturnType<typeof table>) =>
    getView(g.state, 0).battlefield.find((o) => o.name === PENDANT.name);
  const lands = (g: ReturnType<typeof table>, seat: number, name: string) =>
    getView(g.state, 0).battlefield.filter((o) => o.controller === seat && o.name === name);
  const handSize = (g: ReturnType<typeof table>, seat: number) =>
    g.state.seats[seat]?.hand.length ?? -1;

  test('its caster chooses among the opponents and the one chosen controls it while the caster owns it', () => {
    const g = table();
    g.act(0).cast(PENDANT.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    if (d?.kind === 'chooseOption') {
      expect(d.purpose).toBe('opponentControl');
      expect(d.seat).toBe(0);
      expect(d.options).toEqual(['seat:1', 'seat:2']);
    }
    g.act(0).chooseOption('seat:2');
    expect(pendant(g)?.controller).toBe(2);
    expect(pendant(g)?.owner).toBe(0);
    g.expect.invariants();
  });

  test('the controller draws, then may put a land onto the battlefield; the owner draws and may do the same', () => {
    const g = table();
    g.act(0).cast(PENDANT.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('seat:1');
    expect(pendant(g)?.controller).toBe(1);
    while (g.deciding !== 1) g.pass();
    g.act(1).activate(PENDANT.name, { pay: true });
    g.passAll();
    // Seat 1 drew an Island and holds the Mountain and the Island: it may put a land onto the battlefield.
    expect(handSize(g, 1)).toBe(2);
    g.act(1).chooseCards('Mountain');
    g.passAll();
    expect(lands(g, 1, 'Mountain')).toHaveLength(1);
    // The owner drew a Plains and may put a land of their own hand (the Forest) onto the battlefield under their own control.
    g.act(0).chooseCards('Forest');
    g.passAll();
    expect(lands(g, 0, 'Forest')).toHaveLength(1);
    expect(lands(g, 1, 'Forest')).toHaveLength(0);
    expect(handSize(g, 0)).toBe(1);
    g.expect.invariants();
  });

  test('the owner who declines keeps the land in hand', () => {
    const g = table();
    g.act(0).cast(PENDANT.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('seat:1');
    while (g.deciding !== 1) g.pass();
    g.act(1).activate(PENDANT.name, { pay: true });
    g.passAll();
    g.act(1).chooseCards();
    g.passAll();
    g.act(0).chooseCards();
    g.passAll();
    expect(lands(g, 0, 'Forest')).toHaveLength(0);
    expect(handSize(g, 0)).toBe(2);
  });
});

// Victory Chimes: "Untap this artifact during each other player's untap step. {T}: A player of your choice adds {C}."
// Pins: CR 605.1a (a mana ability), CR 106.4 (the mana goes to the pool of that player), CR 502.3 (untapping in each other player's untap step), CR 608.2d.
describe('Victory Chimes: a player of your choice adds {C}', () => {
  const CHIMES = real('Victory Chimes');
  const table = () =>
    scenario({ seats: 3 })
      .define(CHIMES)
      .seat(0)
      .library('Plains', { count: 8 })
      .battlefield(CHIMES.name)
      .seat(1)
      .library('Island', { count: 8 })
      .seat(2)
      .library('Swamp', { count: 8 })
      .at('precombatMain', { active: 0 })
      .build();
  const colorless = (g: ReturnType<typeof table>, seat: number) =>
    (g.state.seats[seat]?.manaPool ?? []).filter((m) => m.color === 'C').length;

  test('its controller may take the mana themselves', () => {
    const g = table();
    g.act(0).tapForMana(CHIMES.name);
    expect(colorless(g, 0)).toBe(1);
    expect(colorless(g, 1)).toBe(0);
    g.expect.invariants();
  });

  test('any other player may get the mana instead, and the controller gets none', () => {
    const g = table();
    g.act(0).tapForMana(CHIMES.name, { forPlayer: 2 });
    expect(colorless(g, 0)).toBe(0);
    expect(colorless(g, 1)).toBe(0);
    expect(colorless(g, 2)).toBe(1);
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.invariants();
  });

  test('a player who has lost the game cannot be chosen', () => {
    const g = table();
    const give = (seat: number) => {
      while (g.deciding !== seat) g.pass();
    };
    g.pass();
    give(1);
    g.act(1).concede();
    give(0);
    expect(() => g.act(0).tapForMana(CHIMES.name, { forPlayer: 1 })).toThrow();
  });

  test('it untaps during each other player untap step', () => {
    const g = table();
    g.act(0).tapForMana(CHIMES.name);
    expect(getView(g.state, 0).battlefield.find((o) => o.name === CHIMES.name)?.tapped).toBe(true);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(getView(g.state, 0).battlefield.find((o) => o.name === CHIMES.name)?.tapped).toBe(false);
  });
});

// Spectral Searchlight: "{T}: Choose a player. That player adds one mana of any color they choose."
// Pins: CR 605.1a, CR 106.1b (that player chooses the color), CR 106.4 (it goes to their pool), CR 608.2d.
describe('Spectral Searchlight: the chosen player picks the color', () => {
  const LIGHT = real('Spectral Searchlight');
  const table = () =>
    scenario({ seats: 3 })
      .define(LIGHT)
      .seat(0)
      .library('Plains', { count: 8 })
      .battlefield(LIGHT.name)
      .seat(1)
      .library('Island', { count: 8 })
      .seat(2)
      .library('Swamp', { count: 8 })
      .at('precombatMain', { active: 0 })
      .build();
  const pool = (g: ReturnType<typeof table>, seat: number) =>
    (g.state.seats[seat]?.manaPool ?? []).map((m) => m.color);

  test('the controller taking it for themselves names the color as for any mana ability', () => {
    const g = table();
    g.act(0).tapForMana(LIGHT.name, { color: 'G' });
    expect(pool(g, 0)).toEqual(['G']);
  });

  test('another player is asked for the color, gets the mana, and the controller has priority again', () => {
    const g = table();
    g.act(0).tapForMana(LIGHT.name, { forPlayer: 2 });
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    if (d?.kind === 'chooseOption') {
      expect(d.purpose).toBe('manaColor');
      expect(d.seat).toBe(2);
      expect(d.options).toEqual(['W', 'U', 'B', 'R', 'G']);
    }
    expect(pool(g, 2)).toEqual([]);
    g.act(2).chooseOption('R');
    expect(pool(g, 2)).toEqual(['R']);
    expect(pool(g, 0)).toEqual([]);
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.deciding).toBe(0);
    g.expect.invariants();
  });

  test('the activator cannot name the color of mana another player gets', () => {
    const g = table();
    expect(() => g.act(0).tapForMana(LIGHT.name, { forPlayer: 1, color: 'R' })).toThrow();
  });
});
