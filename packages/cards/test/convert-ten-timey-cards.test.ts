// The phasing and copy cards of Doctor Who: the REAL Oracle texts (golden.jsonl) go through the grammar with no override and are played at a table of three seats. Pins: CR 610.3,
// 702.26a, 702.26d, 702.63b, 509.1b.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const RUN = real('Run for Your Life');
const OUT = real('Out of Time');
const MOMENT = real('The Moment');
const NANO = real('Nanogene Conversion');
const FLESH = real('Flesh Duplicate');
const DONNA = real('Donna Noble');
const ADIPOSE = real('Adipose Offspring');
const EVERYBODY = real('Everybody Lives!');
const ELEVENTH = real('The Eleventh Hour');
const FIREPLACE = real('The Girl in the Fireplace');
const NINTH = real('The Ninth Doctor');
const WAR = real('The War Doctor');
const RING = real('Wedding Ring');
const IDRIS = real('Idris, Soul of the TARDIS');
const DAY = real('The Day of the Doctor');
const PANDORICA = real('The Pandorica');

const BEARS = 'Grizzly Bears';
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'];

const table = (...cards: CardDefinition[]) => {
  let s = scenario({ seats: 3 });
  for (const card of cards) s = s.define(card);
  return s;
};

type Game = ReturnType<ReturnType<typeof table>['build']>;
const nameOf = (g: Game, label: string) =>
  g.view(0).battlefield.find((o) => o.id === g.id(label))?.name;

test('the cards are valid', () => {
  for (const card of [
    RUN,
    OUT,
    MOMENT,
    NANO,
    FLESH,
    DONNA,
    ADIPOSE,
    EVERYBODY,
    ELEVENTH,
    FIREPLACE,
  ])
    expect(validateCard(card)).toEqual([]);
});

describe('Run for Your Life', () => {
  const start = () =>
    table(RUN)
      .seat(0)
      .hand(RUN.name)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .battlefield('Island')
      .battlefield('Mountain')
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'blocker' })
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const toBlockers = (cast: boolean) => {
    const g = start();
    if (cast) {
      g.act(0).cast(RUN.name, { targets: ['a', 'b'], pay: true });
      g.passAll();
    }
    g.advanceTo('declareAttackers');
    g.act(0).attack(['a', 'b'], { player: 1 });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    return g;
  };

  test('two creatures gain haste and a creature without haste cannot block them', () => {
    // Without the spell the player attacked is asked to block; with it there is nothing they could block with.
    expect(toBlockers(false).state.pending?.kind).toBe('declareBlockers');
    const g = toBlockers(true);
    expect(g.state.turn.step).toBe('declareBlockers');
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.invariants();
  });
});

describe('Out of Time', () => {
  const start = () =>
    table(OUT)
      .seat(0)
      .hand(OUT.name)
      .battlefield(BEARS, { label: 'mine', tapped: true })
      .battlefield('Plains', { count: 3 })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'theirs', tapped: true })
      .library(...LIBRARY)
      .seat(2)
      .battlefield(BEARS, { label: 'other' })
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('untaps every creature, phases them out and counts them; they do not phase in at their untap step', () => {
    const g = start();
    g.act(0).cast(OUT.name, { pay: true });
    g.passAll();
    g.passAll();
    for (const label of ['mine', 'theirs', 'other']) expect(g.object(label).zone).toBe('phased');
    expect(g.state.objects[g.id(OUT.name)]?.counters.time).toBe(3);
    // Two turns later, after each controller has had an untap step, they are still out.
    g.advanceTo('precombatMain', { turn: 5 });
    for (const label of ['mine', 'theirs', 'other']) expect(g.object(label).zone).toBe('phased');
    g.expect.invariants();
  });

  test('when the last time counter goes, it is sacrificed and they phase back in, untapped', () => {
    const g = start();
    g.act(0).cast(OUT.name, { pay: true });
    g.passAll();
    g.passAll();
    g.advanceTo('precombatMain', { turn: 15 });
    g.expect.zone(OUT.name, 'graveyard');
    for (const label of ['mine', 'theirs', 'other'])
      expect(g.object(label).zone).toBe('battlefield');
    g.expect.tapped('mine', false);
  });
});

describe('The Moment', () => {
  const start = () =>
    table(MOMENT)
      .seat(0)
      .battlefield(MOMENT.name, { label: 'moment', counters: { time: 2 } })
      .battlefield(BEARS, { label: 'mine', tapped: true })
      .battlefield('Plains', { count: 5 })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'theirs' })
      .battlefield('Sol Ring', { label: 'ring' })
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the untapped creature phases out until The Moment leaves, then comes back', () => {
    const g = start();
    g.act(0).activate('moment', { ability: 1, targets: ['mine'], pay: true });
    g.passAll();
    expect(g.object('mine').zone).toBe('phased');
    g.advanceTo('precombatMain', { turn: 6 });
    expect(g.object('mine').zone).toBe('phased');
  });

  test('what it phased out comes back when its last ability sacrifices it', () => {
    const g = start();
    g.act(0).activate('moment', { ability: 1, targets: ['mine'], pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 6 });
    g.act(0).activate('moment', { ability: 2, pay: true });
    g.passAll();
    g.passAll();
    expect(g.object('moment').zone).toBe('graveyard');
    expect(g.object('mine').zone).toBe('battlefield');
    g.expect.invariants();
  });

  test('its last ability destroys what has mana value at most the counters and then it is gone', () => {
    const g = start();
    g.act(0).activate('moment', { ability: 2, pay: true });
    g.passAll();
    // Two counters: the artifacts of mana value 2 or less (itself included) and the Bears (2).
    expect(g.object('moment').zone).toBe('graveyard');
    expect(g.object('theirs').zone).toBe('graveyard');
    expect(g.object('ring').zone).toBe('graveyard');
    g.expect.invariants();
  });
});

describe('Nanogene Conversion', () => {
  test('every other creature becomes a copy of the target, not legendary, until end of turn', () => {
    const g = table(NANO)
      .seat(0)
      .hand(NANO.name)
      .battlefield('Isamaru, Hound of Konda', { label: 'hound' })
      .battlefield(BEARS, { label: 'mine' })
      .battlefield('Island', { count: 4 })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'theirs' })
      .library(...LIBRARY)
      .seat(2)
      .battlefield(BEARS, { label: 'other', counters: { '+1/+1': 1 } })
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NANO.name, { targets: ['hound'], pay: true });
    g.passAll();
    for (const label of ['mine', 'theirs', 'other']) {
      expect(nameOf(g, label)).toBe('Isamaru, Hound of Konda');
      g.expect.derived(label, { supertypes: [] });
    }
    g.expect.pt('other', 3, 3);
    // The target keeps its supertype.
    g.expect.derived('hound', { supertypes: ['legendary'] });
    g.advanceTo('upkeep', { turn: 4 });
    expect(nameOf(g, 'mine')).toBe(BEARS);
  });
});

describe('Flesh Duplicate', () => {
  const play = (label: string) => {
    const g = table(FLESH)
      .seat(0)
      .hand(FLESH.name)
      .battlefield('Island', { count: 2 })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'bears' })
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(FLESH.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents(label);
    return g;
  };

  test('a copy of a creature without vanishing enters with three time counters and leaves with the last', () => {
    const g = play('bears');
    expect(nameOf(g, FLESH.name)).toBe(BEARS);
    g.expect.counters(FLESH.name, { time: 3 });
    g.advanceTo('precombatMain', { turn: 12 });
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(1);
  });
});

describe('Donna Noble', () => {
  const start = () =>
    table(DONNA)
      .seat(0)
      .hand(BEARS, 'Lightning Bolt', 'Lightning Bolt')
      .battlefield(DONNA.name, { label: 'donna' })
      .battlefield('Forest', { count: 2 })
      .battlefield('Mountain', { count: 2 })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'theirs' })
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('damage to the paired creature is passed on to the chosen opponent, and not for a stranger', () => {
    const g = start();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: BEARS, seat: 0 });
    g.expect.paired('donna', { name: BEARS, seat: 0 });
    g.act(0).cast('Lightning Bolt[0]', { targets: ['theirs'], pay: true });
    g.passAll();
    g.expect.life(2, 40);
    g.act(0).cast('Lightning Bolt[0]', { targets: ['donna'], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.invariants();
  });
});

describe('Adipose Offspring', () => {
  const start = () =>
    table(ADIPOSE)
      .seat(0)
      .hand(ADIPOSE.name)
      .battlefield('Serra Angel', { label: 'wurm' })
      .battlefield('Plains', { count: 4 })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const aliens = (g: ReturnType<typeof start>) =>
    g.view(0).battlefield.filter((o) => o.name === 'Alien').length;

  test('cast for its emerge cost it makes as many Aliens as the sacrificed toughness', () => {
    const g = start();
    g.act(0).cast(ADIPOSE.name, { alternative: 'sacrificePermanents' });

    g.act(0).payAuto();
    g.passAll();
    g.passAll();
    // Serra Angel: toughness 4.
    expect(aliens(g)).toBe(4);
    g.expect.invariants();
  });

  test('cast for its mana cost it makes one', () => {
    const g = table(ADIPOSE)
      .seat(0)
      .hand(ADIPOSE.name)
      .battlefield('Plains', { count: 4 })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(ADIPOSE.name, { pay: true });
    g.passAll();
    g.passAll();
    expect(g.view(0).battlefield.filter((o) => o.name === 'Alien')).toHaveLength(1);
  });
});

describe('Everybody Lives!', () => {
  test('no player loses life this turn, and hexproof covers every player', () => {
    const g = table(EVERYBODY)
      .seat(0)
      .hand(EVERYBODY.name)
      .battlefield('Serra Angel', { label: 'angel' })
      .battlefield('Plains', { count: 2 })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .life(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(EVERYBODY.name, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['angel'], { player: 2 });
    g.advanceTo('postcombatMain');
    // The 4 combat damage takes no life from seat 2.
    expect(g.state.seats[2]?.life).toBe(3);
    expect(
      g.state.continuousEffects.filter((e) => e.change.kind === 'playerHexproof')[0]?.players,
    ).toEqual([0, 1, 2]);
    g.expect.invariants();
  });

  test('a player drawing from an empty library this turn does not lose', () => {
    const g = table(EVERYBODY)
      .seat(0)
      .hand(EVERYBODY.name)
      .battlefield('Plains', { count: 2 })
      .library(...LIBRARY)
      .seat(1)
      .seat(2)
      .library(...LIBRARY)
      .at('upkeep', { active: 1, turn: 3 })
      .build();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(EVERYBODY.name, { pay: true });
    g.passAll();
    g.advanceTo('precombatMain');
    expect(g.state.seats[1]?.hasLost).toBe(false);
    // CR 704.5b: only a draw tried since the last check counts, so the effect ending does not make them lose for it.
    g.advanceTo('upkeep', { turn: 4 });
    expect(g.state.seats[1]?.hasLost).toBe(false);
  });
});

describe('The Eleventh Hour', () => {
  test('its three chapters, ending with a legendary Alien copy of an opponent creature', () => {
    const g = table(ELEVENTH)
      .seat(0)
      .hand(ELEVENTH.name)
      .battlefield('Island', { count: 4 })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .battlefield('Serra Angel', { label: 'angel' })
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(ELEVENTH.name, { pay: true });
    g.passAll();
    g.passAll();
    g.advanceTo('precombatMain', { turn: 6 });
    g.passAll();
    const names = () => g.view(0).battlefield.map((o) => o.name);
    expect(names()).toContain('Human');
    expect(names()).toContain('Food');
    g.advanceTo('precombatMain', { turn: 9 });
    g.act(0).chooseTargets('angel');
    g.passAll();
    const copy = g.view(0).battlefield.find((o) => o.name === 'Prisoner Zero');
    expect(copy?.types).toContain('creature');
    expect(copy?.supertypes).toContain('legendary');
    expect(copy?.subtypes).toEqual(['Alien']);
    g.expect.invariants();
  });
});

describe('The Girl in the Fireplace', () => {
  test('tokens with vanishing and prevention, then combat damage time travels', () => {
    const g = table(FIREPLACE)
      .seat(0)
      .hand(FIREPLACE.name)
      .battlefield('Plains', { count: 3 })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(FIREPLACE.name, { pay: true });
    g.passAll();
    g.passAll();
    const find = (name: string) => g.view(0).battlefield.find((o) => o.name === name);
    expect(find('Human Noble')?.counters.time).toBe(3);
    g.advanceTo('precombatMain', { turn: 9 });
    g.passAll();
    expect(find('Horse')).toBeDefined();
    // Two of its controller's upkeeps have passed.
    expect(find('Human Noble')?.counters.time).toBe(1);
    g.advanceTo('declareAttackers');
    g.act(0).attack(['Horse'], { player: 2 });
    g.advanceTo('combatDamage');
    g.passAll();
    // The delayed ability time travels: the last time counter comes off and vanishing sacrifices the token.
    g.act(0).choosePermanents('Human Noble');
    g.passAll();
    expect(find('Human Noble')).toBeUndefined();
    g.expect.invariants();
  });
});

describe('The Ninth Doctor', () => {
  test('untapping in the untap step gives a second upkeep step before the draw', () => {
    const g = table(NINTH)
      .seat(0)
      .battlefield(NINTH.name, { label: 'doctor', tapped: true })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('end', { active: 2, turn: 3 })
      .build();
    g.advanceTo('upkeep', { turn: 4 });
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    expect(g.state.turn.extraUpkeeps).toBe(1);
    const hand = g.state.seats[0]?.hand.length;
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    // The added upkeep step, with no draw yet.
    expect(g.state.turn.step).toBe('upkeep');
    expect(g.state.turn.extraUpkeeps).toBeUndefined();
    expect(g.state.seats[0]?.hand.length).toBe(hand);
    g.advanceTo('precombatMain');
    expect(g.state.seats[0]?.hand.length).toBe((hand ?? 0) + 1);
    g.expect.invariants();
  });
});

describe('The War Doctor', () => {
  test('a permanent phasing out gives a counter, and the attack deals that much damage and exiles', () => {
    const g = table(MOMENT, WAR)
      .seat(0)
      .battlefield(WAR.name, { label: 'war' })
      .battlefield(MOMENT.name, { label: 'moment' })
      .battlefield(BEARS, { label: 'mine', tapped: true })
      .battlefield('Plains', { count: 3 })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'theirs' })
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate('moment', { ability: 1, targets: ['mine'], pay: true });
    g.passAll();
    g.passAll();
    expect(g.object('war').counters.time).toBe(1);
    g.advanceTo('declareAttackers');
    g.act(0).attack(['war'], { player: 2 });
    // One counter is one damage; a 2/2 does not die, but at two counters it would be exiled.
    g.act(0).chooseTargets('theirs');
    g.passAll();
    expect(g.object('theirs').zone).toBe('battlefield');
    g.expect.invariants();
  });

  test('a creature that would die of it is exiled, and the exile gives another counter', () => {
    const g = table(WAR)
      .seat(0)
      .battlefield(WAR.name, { label: 'war', counters: { time: 2 } })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'theirs' })
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['war'], { player: 2 });
    g.act(0).chooseTargets('theirs');
    g.passAll();
    g.passAll();
    expect(g.object('theirs').zone).toBe('exile');
    expect(g.object('war').counters.time).toBe(3);
  });
});

describe('Wedding Ring', () => {
  test('an opponent gets a copy, and their draw on their turn draws for you', () => {
    const g = table(RING)
      .seat(0)
      .hand(RING.name)
      .battlefield('Plains', { count: 4 })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(RING.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    const rings = g.view(0).battlefield.filter((o) => o.name === RING.name);
    expect(rings.map((o) => o.controller).sort()).toEqual([0, 2]);
    const hand = () => g.state.seats[0]?.hand.length ?? 0;
    const before = hand();
    // Seat 1 draws on their turn and has no Ring: nothing. Seat 2 has one.
    g.advanceTo('precombatMain', { turn: 4 });
    expect(hand()).toBe(before);
    g.advanceTo('precombatMain', { turn: 5 });
    g.passAll();
    expect(hand()).toBe(before + 1);
    g.expect.invariants();
  });
});

describe('Idris, Soul of the TARDIS', () => {
  test('has the abilities of the exiled artifact and grows by its mana value', () => {
    const g = table(IDRIS, MOMENT)
      .seat(0)
      .hand(IDRIS.name)
      .battlefield(MOMENT.name, { label: 'moment' })
      .battlefield('Island', { count: 2 })
      .battlefield('Mountain', { count: 1 })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(IDRIS.name, { pay: true });
    g.passAll();
    g.passAll();
    const idris = () => g.view(0).battlefield.find((o) => o.name === IDRIS.name);
    expect(g.object('moment').zone).toBe('exile');
    // Printed 3/3, and The Moment's mana value is 2.
    expect(idris()?.power).toBe(5);
    expect(idris()?.toughness).toBe(5);
    // The exiled card's upkeep trigger is Idris's: a time counter besides the three of vanishing, less the one vanishing takes.
    g.advanceTo('upkeep', { turn: 6 });
    g.passAll();
    g.passAll();
    expect(idris()?.counters.time).toBe(3);
    g.expect.invariants();
  });
});

describe('The Day of the Doctor', () => {
  const day = (lore: number) =>
    table(DAY, NINTH, MOMENT)
      .seat(0)
      .battlefield(DAY.name, { label: 'day', counters: { lore } })
      .battlefield(NINTH.name, { label: 'doctor' })
      .battlefield(BEARS, { label: 'mine' })
      .battlefield('Island', { count: 2 })
      .library(BEARS, MOMENT.name, BEARS, BEARS)
      .seat(1)
      .battlefield(BEARS, { label: 'theirs' })
      .library(...LIBRARY)
      .seat(2)
      .battlefield(BEARS, { label: 'third' })
      .library(...LIBRARY)
      .at('upkeep', { active: 0, turn: 3 })
      .build();

  test('chapter I exiles until a legendary card, which may be cast while the Saga remains', () => {
    const g = day(0);
    g.advanceTo('precombatMain');
    g.passAll();
    expect(g.view(0).exile.map((o) => o.name)).toEqual([MOMENT.name]);
    g.act(0).cast(MOMENT.name, { pay: true });
    g.passAll();
    expect(g.view(0).battlefield.some((o) => o.name === MOMENT.name)).toBe(true);
    g.expect.invariants();
  });

  test('chapter IV keeps the chosen Doctor, exiles all others and deals 13 damage to you', () => {
    const g = day(3);
    g.advanceTo('precombatMain');
    g.passAll();
    g.act(0).choosePermanents('doctor');
    g.act(0).accept();
    g.passAll();
    expect(g.object('doctor').zone).toBe('battlefield');
    for (const label of ['mine', 'theirs', 'third']) expect(g.object(label).zone).toBe('exile');
    expect(g.state.seats[0]?.life).toBe(40 - 13);
    g.expect.invariants();
  });
});

describe('The Pandorica', () => {
  const box = (withMoment = false) => {
    let seat = table(PANDORICA, MOMENT)
      .seat(0)
      .battlefield(PANDORICA.name, { label: 'box' })
      .battlefield('Plains', { count: 2 });
    if (withMoment) {
      seat = seat
        .battlefield(MOMENT.name, { label: 'moment', counters: { time: 3 } })
        .battlefield('Island', { count: 3 });
    }
    const g = seat
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'theirs', tapped: true })
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate('box', { targets: ['theirs'], pay: true });
    g.passAll();
    expect(g.object('theirs').zone).toBe('phased');
    return g;
  };

  test('keeps the permanent phased out while it stays tapped, past its controller untap step', () => {
    const g = box();
    g.advanceTo('untap', { turn: 6 });
    expect(g.object('theirs').zone).toBe('phased');
    g.act(0).choose({ kind: 'choosePermanents', objects: [] });
    expect(g.object('theirs').zone).toBe('phased');
    g.expect.invariants();
  });

  test('phases it in, untapped, by a delayed ability when it becomes untapped', () => {
    const g = box();
    g.advanceTo('untap', { turn: 6 });
    g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('box')] });
    g.passAll();
    expect(g.object('theirs').zone).toBe('battlefield');
    expect(g.object('theirs').tapped).toBeFalsy();
    expect(g.state.delayedTriggers).toEqual([]);
    g.expect.invariants();
  });

  test('phases it in when it leaves the battlefield', () => {
    const g = box(true);
    g.act(0).activate('moment', { ability: 2, pay: true });
    g.passAll();
    g.passAll();
    expect(g.object('box').zone).toBe('graveyard');
    expect(g.object('theirs').zone).toBe('battlefield');
    g.expect.invariants();
  });
});
