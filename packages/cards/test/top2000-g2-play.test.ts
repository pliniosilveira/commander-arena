// The last cards of the top 2,000, group 2: their REAL Oracle texts (the golden corpus) go through the grammar with no override and are played through applyAction.
import { readFileSync } from 'node:fs';
import type { CardDefinition, SeatId } from '@commander-arena/engine';
import { checkInvariants, getLegalActions, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const synthetic = (card: Parameters<typeof syntheticCard>[0]) =>
  importCard(syntheticCard(card), undefined, NO_OVERRIDES).definition;

const creature = (name: string, typeLine: string, power: string, toughness: string, text = '') =>
  synthetic({ name, manaCost: '{1}{G}', typeLine, oracleText: text, power, toughness });

const BEAR = creature('SYNTHETIC Bear', 'Creature — Bear', '2', '2');
const ELF = creature('SYNTHETIC Elf', 'Creature — Elf Scout', '1', '1');

function table(
  cards: readonly CardDefinition[],
  configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  seats = 3,
) {
  let s = scenario({ seats });
  for (const card of cards) s = s.define(card);
  for (let i = 0; i < seats; i += 1)
    s = s.seat(i).library(...Array.from({ length: 20 }, () => 'Plains'));
  return configure(s).at('precombatMain', { active: 0, turn: 3 }).build();
}

/** Answers ordering prompts and passes until nothing is on the stack. */
function settle(g: ScenarioGame): void {
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
    else return;
  }
}

const seatOf = (g: ScenarioGame, n: SeatId) => {
  const s = g.state.seats[n];
  if (s === undefined) throw new Error(`no seat ${n}`);
  return s;
};

describe('Maha, Its Feathers Night', () => {
  const MAHA = real('Maha, Its Feathers Night');
  const PUMPED = creature('SYNTHETIC Pumped', 'Creature — Ox', '3', '4');
  const LORD = creature(
    'SYNTHETIC Lord',
    'Creature — Wizard',
    '2',
    '2',
    'Creatures you control get +0/+2.',
  );

  test('opposing creatures have base toughness 1, power unchanged; bonuses still apply', () => {
    const g = table([MAHA, BEAR, PUMPED, LORD], (b) =>
      b
        .seat(0)
        .battlefield(MAHA.name, BEAR.name)
        .seat(1)
        .battlefield(PUMPED.name)
        .seat(2)
        .battlefield(BEAR.name, LORD.name),
    );
    g.expect.pt(`${BEAR.name}[0]`, 2, 2);
    g.expect.pt(`${BEAR.name}[1]`, 2, 3);
    g.expect.pt(PUMPED.name, 3, 1);
    g.expect.pt(MAHA.name, 6, 5);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Leyline of the Guildpact', () => {
  const LEYLINE = real('Leyline of the Guildpact');
  const LAND = synthetic({
    name: 'SYNTHETIC Waste',
    typeLine: 'Land',
    oracleText: '{T}: Add {C}.',
  });

  test('your nonland permanents are all colors, your lands every basic land type; others are not', () => {
    const g = table([LEYLINE, BEAR, LAND], (b) =>
      b.seat(0).battlefield(LEYLINE.name, BEAR.name, LAND.name).seat(1).battlefield(BEAR.name),
    );
    const colors = ['W', 'U', 'B', 'R', 'G'];
    g.expect.derived(`${BEAR.name}[0]`, { colors });
    g.expect.derived(LEYLINE.name, { colors });
    g.expect.derived(`${BEAR.name}[1]`, { colors: ['G'] });
    g.expect.derived(LAND.name, {
      colors: [],
      subtypes: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'],
    });
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Allosaurus Shepherd', () => {
  const SHEPHERD = real('Allosaurus Shepherd');
  const PUMP = `${SHEPHERD.name}`;

  test('Elves you control become 5/5 Dinosaurs as well until end of turn; others do not', () => {
    const g = table([SHEPHERD, ELF, BEAR], (b) =>
      b
        .seat(0)
        .battlefield(PUMP, ELF.name, BEAR.name, ...Array.from({ length: 6 }, () => 'Forest'))
        .seat(1)
        .battlefield(ELF.name),
    );
    g.act(0).activate(SHEPHERD.name, { pay: true });
    settle(g);
    g.expect.pt(`${ELF.name}[0]`, 5, 5);
    g.expect.pt(SHEPHERD.name, 5, 5);
    g.expect.pt(BEAR.name, 2, 2);
    g.expect.pt(`${ELF.name}[1]`, 1, 1);
    g.expect.derived(`${ELF.name}[0]`, { subtypes: ['Elf', 'Scout', 'Dinosaur'] });
    g.expect.derived(`${ELF.name}[1]`, { subtypes: ['Elf', 'Scout'] });
    g.advanceTo('upkeep');
    g.expect.pt(`${ELF.name}[0]`, 1, 1);
    g.expect.derived(`${ELF.name}[0]`, { subtypes: ['Elf', 'Scout'] });
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Blood Moon', () => {
  const MOON = real('Blood Moon');
  const TEMPLE = synthetic({
    name: 'SYNTHETIC Temple',
    typeLine: 'Land — Gate',
    oracleText:
      'SYNTHETIC Temple enters tapped.\nWhen SYNTHETIC Temple enters, you gain 1 life.\n{T}: Add {W} or {U}.',
  });
  const SHOCK = synthetic({
    name: 'SYNTHETIC Shock',
    typeLine: 'Land — Island Swamp',
    oracleText: 'As SYNTHETIC Shock enters, you may pay 2 life. If you don’t, it enters tapped.',
  });
  const MAN = synthetic({
    name: 'SYNTHETIC Walking Land',
    typeLine: 'Land Creature — Construct',
    oracleText: '{T}: Add {C}.',
    power: '1',
    toughness: '1',
  });
  const cards = [MOON, TEMPLE, SHOCK, MAN];

  test('nonbasic lands of every seat are Mountains without their other abilities; basics stay', () => {
    const g = table(cards, (b) =>
      b
        .seat(0)
        .battlefield(MOON.name, 'Forest')
        .seat(1)
        .battlefield(TEMPLE.name, MAN.name)
        .seat(2)
        .battlefield(SHOCK.name),
    );
    g.expect.derived('Forest', { subtypes: ['Forest'] });
    g.expect.derived(TEMPLE.name, { subtypes: ['Gate', 'Mountain'].slice(1), keywords: [] });
    g.expect.derived(SHOCK.name, { subtypes: ['Mountain'] });
    g.expect.derived(MAN.name, {
      types: ['land', 'creature'],
      subtypes: ['Construct', 'Mountain'],
    });
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('a nonbasic land enters untapped, asks nothing and has no enters trigger; it taps for red', () => {
    const g = table(cards, (b) => b.seat(0).battlefield(MOON.name).hand(SHOCK.name, TEMPLE.name));
    g.act(0).playLand(TEMPLE.name);
    settle(g);
    g.expect.tapped(TEMPLE.name, false);
    expect(seatOf(g, 0).life).toBe(40);
    expect(g.state.pending?.kind).toBe('priority');
    const h = table(cards, (b) => b.seat(0).battlefield(MOON.name).hand(SHOCK.name));
    h.act(0).playLand(SHOCK.name);
    expect(h.state.pending?.kind).toBe('priority');
    h.expect.tapped(SHOCK.name, false);
    expect(seatOf(h, 0).life).toBe(40);
  });

  test('without the enchantment the same lands do as they say', () => {
    const g = table(cards, (b) => b.seat(0).hand(TEMPLE.name));
    g.act(0).playLand(TEMPLE.name);
    settle(g);
    g.expect.tapped(TEMPLE.name, true);
    expect(seatOf(g, 0).life).toBe(41);
  });
});

describe('Blood Moon with other land type effects (CR 305.7, 613.7, 613.8)', () => {
  const MOON = real('Blood Moon');
  const LEYLINE = real('Leyline of the Guildpact');
  const TOMB = synthetic({
    name: 'SYNTHETIC Tomb',
    typeLine: 'Land',
    oracleText: 'Each land is a Swamp in addition to its other land types.',
  });
  const DUAL = synthetic({ name: 'SYNTHETIC Dual', typeLine: 'Land', oracleText: '{T}: Add {C}.' });
  const BOLT = synthetic({
    name: 'SYNTHETIC Spark',
    manaCost: '{R}',
    typeLine: 'Instant',
    oracleText: 'You gain 1 life.',
  });

  test('a nonbasic land that would change every land loses that ability first', () => {
    const g = table([MOON, TOMB], (b) => b.seat(0).battlefield(TOMB.name, MOON.name, 'Forest'));
    g.expect.derived(TOMB.name, { subtypes: ['Mountain'] });
    g.expect.derived('Forest', { subtypes: ['Forest'] });
  });

  test('a later addition of land types applies on top, an earlier one is replaced', () => {
    const later = table([MOON, LEYLINE, DUAL], (b) =>
      b.seat(0).battlefield(MOON.name, DUAL.name, LEYLINE.name),
    );
    later.expect.derived(DUAL.name, {
      subtypes: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'],
    });
    const earlier = table([MOON, LEYLINE, DUAL], (b) =>
      b.seat(0).battlefield(LEYLINE.name, DUAL.name, MOON.name),
    );
    earlier.expect.derived(DUAL.name, { subtypes: ['Mountain'] });
  });

  test('the land pays red mana', () => {
    const g = table([MOON, DUAL, BOLT], (b) =>
      b.seat(0).battlefield(MOON.name, DUAL.name).hand(BOLT.name),
    );
    g.act(0).cast(BOLT.name, { pay: true });
    settle(g);
    expect(seatOf(g, 0).life).toBe(41);
  });
});

describe('Inkmoth Nexus', () => {
  const NEXUS = real('Inkmoth Nexus');

  test('becomes a 1/1 flying infect artifact creature that is still a land, until end of turn', () => {
    const g = table([NEXUS], (b) => b.seat(0).battlefield(NEXUS.name, 'Forest'));
    g.act(0).tapForMana('Forest').activate(NEXUS.name, { pay: true });
    settle(g);
    g.expect.pt(NEXUS.name, 1, 1);
    g.expect.derived(NEXUS.name, {
      types: ['land', 'artifact', 'creature'],
      subtypes: ['Phyrexian', 'Blinkmoth'],
      colors: [],
      keywords: ['flying', 'infect'],
    });
    g.playCombat({ attack: [{ attacker: NEXUS.name, target: { player: 2 } }] });
    expect(seatOf(g, 2).poison).toBe(1);
    expect(seatOf(g, 2).life).toBe(40);
    g.advanceTo('upkeep');
    g.expect.derived(NEXUS.name, { types: ['land'], keywords: [] });
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Tezzeret the Seeker', () => {
  const TEZZERET = real('Tezzeret the Seeker');
  const TRINKET = synthetic({ name: 'SYNTHETIC Trinket', manaCost: '{1}', typeLine: 'Artifact' });
  const RELIC = synthetic({ name: 'SYNTHETIC Relic', manaCost: '{3}', typeLine: 'Artifact' });

  test('-X finds an artifact of mana value X or less and puts it onto the battlefield', () => {
    const g = table([TEZZERET, TRINKET, RELIC], (b) =>
      b.seat(0).battlefield(TEZZERET.name).library(RELIC.name, TRINKET.name, 'Plains', 'Plains'),
    );
    g.act(0).activate(TEZZERET.name, { ability: 1, x: 1 });
    g.passAll();
    expect(() => g.act(0).chooseCards(RELIC.name)).toThrow();
    g.act(0).chooseCards(TRINKET.name);
    g.expect.zone(TRINKET.name, 'battlefield');
    g.expect.counters(TEZZERET.name, { loyalty: 3 });
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('-5 makes your artifacts 5/5 artifact creatures until end of turn', () => {
    const g = table([TEZZERET, TRINKET], (b) =>
      b
        .seat(0)
        .battlefield(TEZZERET.name, { counters: { loyalty: 5 } })
        .battlefield(TRINKET.name)
        .seat(1)
        .battlefield(TRINKET.name),
    );
    g.act(0).activate(TEZZERET.name, { ability: 2 });
    settle(g);
    g.expect.pt(`${TRINKET.name}[0]`, 5, 5);
    g.expect.derived(`${TRINKET.name}[0]`, { types: ['artifact', 'creature'] });
    g.expect.derived(`${TRINKET.name}[1]`, { types: ['artifact'] });
    g.advanceTo('upkeep');
    g.expect.derived(`${TRINKET.name}[0]`, { types: ['artifact'] });
  });
});

describe('Ugin, the Spirit Dragon', () => {
  const UGIN = real('Ugin, the Spirit Dragon');
  const GOBLIN = synthetic({
    name: 'SYNTHETIC Goblin',
    manaCost: '{R}',
    typeLine: 'Creature — Goblin',
    power: '1',
    toughness: '1',
  });
  const GIANT = creature('SYNTHETIC Giant', 'Creature — Giant', '3', '3', '');
  const GOLEM = synthetic({
    name: 'SYNTHETIC Golem',
    manaCost: '{2}',
    typeLine: 'Artifact Creature — Golem',
    power: '2',
    toughness: '2',
  });
  const BOMB = synthetic({
    name: 'SYNTHETIC Bomb',
    manaCost: '{1}',
    typeLine: 'Sorcery',
    oracleText: 'You gain 1 life.',
  });

  test('-X exiles the coloured permanents of mana value X or less of every seat', () => {
    const g = table([UGIN, GOBLIN, GIANT, GOLEM], (b) =>
      b
        .seat(0)
        .battlefield(UGIN.name, GOBLIN.name)
        .seat(1)
        .battlefield(GOLEM.name, GIANT.name)
        .seat(2)
        .battlefield(GOBLIN.name, 'Plains'),
    );
    g.act(0).activate(UGIN.name, { ability: 1, x: 1 });
    settle(g);
    const left = [...g.state.battlefield].length;
    // Ugin, the Golem (colorless), the Giant (mana value 2) and the Plains stay.
    expect(left).toBe(4);
    g.expect.zone(GOLEM.name, 'battlefield');
    g.expect.zone(GIANT.name, 'battlefield');
    g.expect.counters(UGIN.name, { loyalty: 6 });
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('-10 gains 7, draws seven, then puts up to seven permanent cards from hand', () => {
    const g = table([UGIN, GOBLIN, BOMB], (b) =>
      b
        .seat(0)
        .battlefield(UGIN.name, { counters: { loyalty: 10 } })
        .hand(GOBLIN.name, BOMB.name),
    );
    g.act(0).activate(UGIN.name, { ability: 2 });
    g.passAll();
    expect(seatOf(g, 0).life).toBe(47);
    expect(() => g.act(0).chooseCards(BOMB.name)).toThrow();
    g.act(0).chooseCards(GOBLIN.name, 'Plains[0]', 'Plains[1]');
    settle(g);
    g.expect.zone(GOBLIN.name, 'battlefield');
    expect(g.state.battlefield.length).toBe(3);
    expect(seatOf(g, 0).hand.length).toBe(1 + 5);
  });
});

describe('Nissa, Who Shakes the World', () => {
  const NISSA = real('Nissa, Who Shakes the World');
  const SHOCK = synthetic({
    name: 'SYNTHETIC Growth',
    manaCost: '{G}{G}',
    typeLine: 'Instant',
    oracleText: 'You gain 1 life.',
  });
  const RAZE = synthetic({
    name: 'SYNTHETIC Raze',
    manaCost: '{R}',
    typeLine: 'Instant',
    oracleText: 'Destroy target land.',
  });

  test('a Forest you tap gives {G} more; +1 makes a land a 3/3 creature for good', () => {
    const g = table([NISSA, SHOCK], (b) =>
      b.seat(0).battlefield(NISSA.name, 'Forest', 'Plains').hand(SHOCK.name),
    );
    g.act(0).cast(SHOCK.name, { pay: true });
    settle(g);
    expect(seatOf(g, 0).life).toBe(41);
    g.expect.tapped({ name: 'Plains', zone: 'battlefield' }, false);
    g.act(0).activate(NISSA.name, { ability: 1, targets: ['Forest'] });
    settle(g);
    g.expect.tapped('Forest', false);
    g.expect.pt('Forest', 3, 3);
    g.expect.derived('Forest', {
      types: ['land', 'creature'],
      keywords: ['vigilance', 'haste'],
    });
    g.advanceTo('upkeep');
    g.expect.pt('Forest', 3, 3);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('-8 gives an emblem that keeps lands from being destroyed and fetches all Forests', () => {
    const g = table([NISSA, RAZE], (b) =>
      b
        .seat(0)
        .battlefield(NISSA.name, { counters: { loyalty: 8 } })
        .library('Forest', 'Plains', 'Forest')
        .seat(1)
        .battlefield('Mountain')
        .hand(RAZE.name),
    );
    g.act(0).activate(NISSA.name, { ability: 2 });
    g.passAll();
    g.act(0).chooseCards('Forest[0]', 'Forest[1]');
    settle(g);
    expect(g.state.battlefield.length).toBe(3);
    g.expect.tapped({ name: 'Forest', zone: 'battlefield', nth: 0 }, true);
    g.act(0).pass();
    g.act(1).cast(RAZE.name, {
      targets: [{ name: 'Forest', zone: 'battlefield', nth: 0 }],
      pay: true,
    });
    settle(g);
    // Indestructible: both Forests are still there.
    expect(g.state.battlefield.length).toBe(3);
  });
});

describe('Ugin, Eye of the Storms', () => {
  const EYE = real('Ugin, Eye of the Storms');
  const RELIC = synthetic({
    name: 'SYNTHETIC Relic',
    manaCost: '{7}',
    typeLine: 'Artifact Creature — Golem',
    power: '7',
    toughness: '7',
  });
  const BOLT = synthetic({
    name: 'SYNTHETIC Ember',
    manaCost: '{R}',
    typeLine: 'Instant',
    oracleText: 'You gain 1 life.',
  });
  const PRISM = synthetic({
    name: 'SYNTHETIC Prism',
    typeLine: 'Land',
    oracleText: '{T}: Add {C}.',
  });
  const WALL = creature('SYNTHETIC Wall', 'Creature — Wall', '0', '4', '');

  test('-11 exiles the colorless nonland cards and lets them be cast free this turn', () => {
    const g = table([EYE, RELIC, BOLT, WALL], (b) =>
      b
        .seat(0)
        .battlefield(EYE.name, { counters: { loyalty: 11 } })
        .library(RELIC.name, BOLT.name, 'Plains'),
    );
    g.act(0).activate(EYE.name, { ability: 4 });
    g.passAll();
    expect(() => g.act(0).chooseCards(BOLT.name)).toThrow();
    expect(() => g.act(0).chooseCards('Plains[0]')).toThrow();
    g.act(0).chooseCards(RELIC.name);
    settle(g);
    g.expect.zone(RELIC.name, 'exile');
    g.act(0).cast(RELIC.name, { alternative: 'free' });
    settle(g);
    g.expect.zone(RELIC.name, 'battlefield');
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('casting it exiles a coloured permanent, and a colourless spell later does too', () => {
    const g = table([EYE, RELIC, WALL, PRISM], (b) =>
      b
        .seat(0)
        .hand(EYE.name)
        .battlefield(...Array.from({ length: 7 }, () => PRISM.name))
        .seat(1)
        .battlefield(WALL.name),
    );
    g.act(0).cast(EYE.name, { pay: true });
    g.act(0).chooseTargets(WALL.name);
    settle(g);
    g.expect.zone(WALL.name, 'exile');
    g.expect.zone(EYE.name, 'battlefield');
  });
});

describe('Multiversal Passage', () => {
  const PASSAGE = real('Multiversal Passage');

  test('chooses a basic land type and taps for it; paying 2 life keeps it untapped', () => {
    const g = table([PASSAGE], (b) => b.seat(0).hand(PASSAGE.name));
    g.act(0).playLand(PASSAGE.name);
    g.act(0).accept();
    g.act(0).chooseOption('Island');
    expect(seatOf(g, 0).life).toBe(38);
    g.expect.tapped(PASSAGE.name, false);
    g.expect.derived(PASSAGE.name, { types: ['land'], subtypes: ['Island'] });
    g.act(0).tapForMana(PASSAGE.name);
    expect(seatOf(g, 0).manaPool.length).toBe(1);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('declining the payment has it enter tapped', () => {
    const g = table([PASSAGE], (b) => b.seat(0).hand(PASSAGE.name));
    g.act(0).playLand(PASSAGE.name);
    g.act(0).decline();
    g.act(0).chooseOption('Mountain');
    expect(seatOf(g, 0).life).toBe(40);
    g.expect.tapped(PASSAGE.name, true);
    g.expect.derived(PASSAGE.name, { subtypes: ['Mountain'] });
  });

  test('put onto the battlefield by a search, it asks too', () => {
    const FETCH = synthetic({
      name: 'SYNTHETIC Cultivate',
      manaCost: '{G}',
      typeLine: 'Sorcery',
      oracleText: 'Search your library for a land card, put it onto the battlefield, then shuffle.',
    });
    const g = table([PASSAGE, FETCH], (b) =>
      b.seat(0).battlefield('Forest').hand(FETCH.name).library(PASSAGE.name),
    );
    g.act(0).cast(FETCH.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(PASSAGE.name);
    g.act(0).accept();
    g.act(0).chooseOption('Swamp');
    settle(g);
    g.expect.tapped(PASSAGE.name, false);
    g.expect.derived(PASSAGE.name, { subtypes: ['Swamp'] });
    expect(seatOf(g, 0).life).toBe(38);
  });
});

describe('Multiversal Passage under Blood Moon', () => {
  test('it has lost its abilities as it enters: it asks nothing and is a Mountain', () => {
    const PASSAGE = real('Multiversal Passage');
    const MOON = real('Blood Moon');
    const g = table([PASSAGE, MOON], (b) => b.seat(0).hand(PASSAGE.name).battlefield(MOON.name));
    g.act(0).playLand(PASSAGE.name);
    g.expect.tapped(PASSAGE.name, false);
    g.expect.derived(PASSAGE.name, { subtypes: ['Mountain'] });
    expect(seatOf(g, 0).life).toBe(40);
    expect(g.state.pending?.kind).toBe('priority');
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('The Aetherspark', () => {
  const SPARK = real('The Aetherspark');
  const OGRE = creature('SYNTHETIC Ogre', 'Creature — Ogre', '3', '3', '');

  test('attaches, cannot be attacked while attached and gains the damage as loyalty', () => {
    const g = table([SPARK, OGRE], (b) =>
      b.seat(0).battlefield(SPARK.name, OGRE.name).seat(1).battlefield(OGRE.name),
    );
    g.act(0).activate(SPARK.name, { ability: 2, targets: [{ name: OGRE.name, seat: 0 }] });
    settle(g);
    g.expect.counters(SPARK.name, { loyalty: 5 });
    g.expect.pt({ name: OGRE.name, seat: 0 }, 4, 4);
    g.playCombat({ attack: [{ attacker: { name: OGRE.name, seat: 0 }, target: { player: 1 } }] });
    settle(g);
    expect(seatOf(g, 1).life).toBe(36);
    g.expect.counters(SPARK.name, { loyalty: 9 });
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test("an opponent's creature cannot attack it while it is attached, and can once it is not", () => {
    const g = table([SPARK, OGRE], (b) =>
      b.seat(0).battlefield(SPARK.name, OGRE.name).seat(1).battlefield(OGRE.name),
    );
    g.act(0).activate(SPARK.name, { ability: 2, targets: [{ name: OGRE.name, seat: 0 }] });
    settle(g);
    g.advanceTo('declareAttackers', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(() =>
      g.act(1).declareAttackers([{ attacker: { name: OGRE.name, seat: 1 }, target: SPARK.name }]),
    ).toThrow();
    g.act(1).declareAttackers([{ attacker: { name: OGRE.name, seat: 1 }, target: { player: 0 } }]);
  });

  test('with no creature it can be attacked', () => {
    const g = table([SPARK, OGRE], (b) =>
      b.seat(0).battlefield(SPARK.name).seat(1).battlefield(OGRE.name),
    );
    g.advanceTo('declareAttackers', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    g.act(1).declareAttackers([{ attacker: { name: OGRE.name, seat: 1 }, target: SPARK.name }]);
  });
});

describe('Ojer Axonil, Deepest Might', () => {
  const OJER = real('Ojer Axonil, Deepest Might // Temple of Power');
  const PING = synthetic({
    name: 'SYNTHETIC Ping',
    manaCost: '{R}',
    typeLine: 'Instant',
    oracleText: 'SYNTHETIC Ping deals 1 damage to any target.',
  });
  const ZAP = synthetic({
    name: 'SYNTHETIC Zap',
    manaCost: '{U}',
    typeLine: 'Instant',
    oracleText: 'SYNTHETIC Zap deals 1 damage to any target.',
  });
  const DOOM = synthetic({
    name: 'SYNTHETIC Doom',
    manaCost: '{R}',
    typeLine: 'Instant',
    oracleText: 'Destroy target creature.',
  });
  const WALL = creature('SYNTHETIC Wall', 'Creature — Wall', '0', '4', '');
  const ojerName = OJER.name;

  test('raises noncombat damage of red sources to an opponent to its power, only that', () => {
    const g = table([OJER, PING, ZAP, WALL], (b) =>
      b
        .seat(0)
        .battlefield(ojerName, 'Mountain', 'Mountain', 'Island')
        .hand(PING.name, PING.name, ZAP.name)
        .seat(1)
        .battlefield(WALL.name),
    );
    g.act(0).cast('SYNTHETIC Ping[0]', { targets: [{ player: 1 }], pay: true });
    settle(g);
    expect(seatOf(g, 1).life).toBe(36);
    g.act(0).cast(PING.name, { targets: [WALL.name], pay: true });
    settle(g);
    g.expect.zone(WALL.name, 'battlefield');
    g.act(0).cast(ZAP.name, { targets: [{ player: 2 }], pay: true });
    settle(g);
    expect(seatOf(g, 2).life).toBe(39);
    g.playCombat({ attack: [{ attacker: ojerName, target: { player: 2 } }] });
    settle(g);
    expect(seatOf(g, 2).life).toBe(35);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('dies into Temple of Power, which transforms only after 4 red noncombat damage', () => {
    const g = table([OJER, PING, DOOM], (b) =>
      b
        .seat(0)
        .battlefield(ojerName, ...Array.from({ length: 10 }, () => 'Mountain'))
        .hand(DOOM.name, PING.name, PING.name, PING.name, PING.name),
    );
    g.act(0).cast(DOOM.name, { targets: [ojerName], pay: true });
    settle(g);
    g.expect.zone('Temple of Power', 'battlefield');
    g.expect.tapped('Temple of Power', true);
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 2 });
    expect(g.state.turn.activeSeat).toBe(0);
    expect(() => g.act(0).activate('Temple of Power', { ability: 1, pay: true })).toThrow();
    for (let i = 0; i < 3; i++) {
      g.act(0).cast('SYNTHETIC Ping[0]', { targets: [{ player: 1 }], pay: true });
      settle(g);
    }
    expect(() => g.act(0).activate('Temple of Power', { ability: 1, pay: true })).toThrow();
    g.act(0).cast(PING.name, { targets: [{ player: 1 }], pay: true });
    settle(g);
    g.act(0).activate('Temple of Power', { ability: 1, pay: true });
    settle(g);
    g.expect.zone(ojerName, 'battlefield');
  });
});

/** The indexes of the activated abilities of the named permanent that seat 0 is offered now. */
function offered(g: ScenarioGame, name: string): number[] {
  const id = g.id(name);
  const indexes = getLegalActions(g.state, 0).flatMap((a) => {
    if (a.kind === 'activate') return a.object === id ? [a.abilityIndex] : [];
    return a.kind === 'activateAbility' && a.source === id ? [a.abilityIndex] : [];
  });
  return [...new Set(indexes)];
}

describe('Drana and Linvala', () => {
  const DRANA = real('Drana and Linvala');
  const FIREBREATHER = creature(
    'SYNTHETIC Firebreather',
    'Creature — Dragon',
    '1',
    '1',
    '{R}: SYNTHETIC Firebreather gets +1/+0 until end of turn.',
  );
  const ELF = creature('SYNTHETIC Elf', 'Creature — Elf', '1', '1', '{T}: Add {G}.');
  const OWN = creature('SYNTHETIC Own', 'Creature — Wizard', '1', '1', '{T}: Draw a card.');

  test("has the activated abilities of the opponents' creatures, paid with any color", () => {
    const g = table([DRANA, FIREBREATHER, ELF, OWN], (b) =>
      b
        .seat(0)
        .battlefield(DRANA.name, 'Plains', OWN.name)
        .seat(1)
        .battlefield(FIREBREATHER.name, 'Mountain')
        .seat(2)
        .battlefield(ELF.name),
    );
    // The abilities of the two opponents' creatures and none of its controller's own creature.
    const before = offered(g, DRANA.name);
    expect(before).toHaveLength(2);
    const [pump] = [...before].sort((x, y) => x - y);
    g.act(0).activate(DRANA.name, { ability: pump ?? 0, pay: true });
    settle(g);
    g.expect.pt(DRANA.name, 4, 4);
    g.act(0).tapForMana(DRANA.name);
    expect(seatOf(g, 0).manaPool).toHaveLength(1);
    g.act(0).pass();
    expect(() => g.act(1).activate(FIREBREATHER.name, { ability: 0, pay: true })).toThrow();
    expect(checkInvariants(g.state)).toEqual([]);
  });
});
