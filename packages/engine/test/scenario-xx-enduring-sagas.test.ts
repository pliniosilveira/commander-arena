// The Sagas of the Enduring Enchantments deck (issue 131, group A): a chapter that exiles up to one permanent of each player until the Saga leaves, a chapter that exiles cards from
// graveyards and gains life for the creature cards, a chapter that copies any number of tokens with different names, and "whenever the final chapter ability of a Saga you control resolves".
// Pins: CR 714.2 and 714.2d (chapter abilities, the final one), CR 115.1 and 601.2c (one target for each player, controllers all different), CR 610.3 (until the Saga leaves), CR 608.2c
// ("for each creature card exiled this way"), CR 608.2d and CR 201.2 (the choice of tokens with different names), CR 707.2 and 111.4 (token copies), CR 603.2 (a trigger of an event).
// Cards are SYNTHETIC: they are written here with the ASTs the parser builds for the real cards' lines, under invented names.
import { describe, expect, test } from 'vitest';
import type { Effect, TargetSpec } from '../src/ast/types';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';
import { FILLER, SURGE } from './saga-helpers';

/** Every player passes once: the top object of the stack resolves (CR 117.4), with `seats` players. */
function resolveTop(g: ScenarioGame, seats = g.state.seats.length): ScenarioGame {
  for (let i = 0; i < seats; i += 1) g.pass();
  return g;
}

const YOU = { kind: 'you' } as const;
const T1 = { kind: 'target', id: 't1' } as const;

interface Chapter {
  readonly from: number;
  readonly to: number;
  readonly effect: Effect;
  readonly targets?: readonly TargetSpec[];
}

/** A Saga: one enchantment face with the subtype Saga and these chapter abilities (as `rules/saga.ts` reads them). */
function saga(name: string, chapters: readonly Chapter[]): CardDefinition {
  const base = singleFace({
    name,
    manaCost: ['W'],
    types: ['enchantment'],
    subtypes: ['Saga'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'SYNTHETIC',
    abilities: chapters.map((c) => ({
      kind: 'triggered' as const,
      trigger: { kind: 'chapter' as const, from: c.from, to: c.to },
      ...(c.targets === undefined ? {} : { targets: c.targets }),
      effect: c.effect,
    })),
  });
  const face = base.faces[0];
  if (face === undefined) throw new Error(`${name} has no face`);
  return {
    ...base,
    layout: 'saga',
    faces: [{ ...face, finalChapter: Math.max(...chapters.map((c) => c.to)) }],
  };
}

const gain = (amount: number): Effect => ({ kind: 'gainLife', player: YOU, amount });

// "I, II — For each player, exile up to one target non-Saga, nonland permanent that player controls until ~ leaves the battlefield."
const HELVAULT = 'SYNTHETIC Helvault Saga';
const helvault = saga(HELVAULT, [
  {
    from: 1,
    to: 2,
    targets: [
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', notTypes: ['land'], notSubtypes: ['Saga'] },
        },
        anyNumber: true,
        differentControllers: true,
      },
    ],
    effect: { kind: 'exile', objects: T1, until: 'sourceLeaves' },
  },
  { from: 3, to: 3, effect: gain(1) },
]);

// "II — Exile up to two target cards from graveyards. For each creature card exiled this way, you gain 1 life."
const TITANS = 'SYNTHETIC Titans Saga';
const titans = saga(TITANS, [
  { from: 1, to: 1, effect: gain(1) },
  {
    from: 2,
    to: 2,
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'graveyard' } }, min: 0, max: 2 },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'exile', objects: T1 },
        { kind: 'gainLife', player: YOU, amount: { kind: 'thisWay', what: 'exiledCreatureCards' } },
      ],
    },
  },
  { from: 3, to: 3, effect: gain(1) },
]);

const token = (name: string, subtypes: string[], color: 'W' | 'G'): Effect => ({
  kind: 'createToken',
  token: {
    kind: 'custom',
    definition: {
      name,
      manaCost: null,
      supertypes: [],
      types: ['creature'],
      subtypes,
      colors: [color],
      power: 1,
      toughness: 1,
      loyalty: null,
      defense: null,
      oracleText: '',
      abilities: [],
    },
  },
  count: 1,
});

// "I — Create a 1/1 white Human Warrior creature token. II — Create a 1/1 green Elf Warrior creature token. III — Choose any number of artifact tokens and/or creature tokens you
// control with different names. For each of them, create a token that's a copy of it."
const BRETAGARD = 'SYNTHETIC Bretagard Saga';
const bretagard = saga(BRETAGARD, [
  { from: 1, to: 1, effect: token('Human Warrior', ['Human', 'Warrior'], 'W') },
  { from: 2, to: 2, effect: token('Elf Warrior', ['Elf', 'Warrior'], 'G') },
  {
    from: 3,
    to: 3,
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'chooseObjects',
          id: 'copied-tokens',
          filter: {
            token: true,
            controller: 'you',
            anyOf: [{ types: ['artifact'] }, { types: ['creature'] }],
          },
          count: 1,
          anyNumber: true,
          differentNames: true,
        },
        { kind: 'createCopies', objects: { kind: 'chosen', id: 'copied-tokens' } },
      ],
    },
  },
]);
// A second Saga that makes another Human Warrior, so two tokens share a name.
const TWIN = 'SYNTHETIC Twin Saga';
const twin = saga(TWIN, [
  { from: 1, to: 1, effect: token('Human Warrior', ['Human', 'Warrior'], 'W') },
]);

// "Whenever the final chapter ability of a Saga you control resolves, each opponent loses X life and you gain X life, where X is that Saga's mana value."
const NARCI = 'SYNTHETIC Fable Singer';
const narci = singleFace({
  name: NARCI,
  manaCost: ['1', 'W'],
  types: ['creature'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 1,
  toughness: 1,
  oracleText: 'SYNTHETIC',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'finalChapterResolves', what: { subtypes: ['Saga'], controller: 'you' } },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'loseLife',
            player: { kind: 'eachOpponent' },
            amount: { kind: 'manaValueOf', of: { kind: 'triggerSubject' } },
          },
          {
            kind: 'gainLife',
            player: YOU,
            amount: { kind: 'manaValueOf', of: { kind: 'triggerSubject' } },
          },
        ],
      },
    },
  ],
});

// Sagas of other mana values for Narci: {2}{W}, three chapters, III is the final one (gain 4); "I, II" two chapters, II is the final one.
const RITE = 'SYNTHETIC Rite of Three';
const TALE = 'SYNTHETIC Brief Tale';

const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const RING = 'Sol Ring';
const OGRE = 'Raging Goblin';
const DISPEL = 'SYNTHETIC Dispel Enchantment';
const PLAINS5 = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards are valid', () => {
  test.each([helvault, titans, bretagard, twin, narci])('$faces.0.name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

/** `seats` players; seat 0 has `HELVAULT` in hand and white mana, each other seat has what `theirs[seat]` puts on the battlefield. */
function helvaultGame(seats: 3 | 4, theirs: readonly (readonly string[])[]) {
  const b = scenario({ seats })
    .define(helvault)
    .seat(0)
    .library(...FILLER)
    .hand(HELVAULT, DISPEL)
    .battlefield(...PLAINS5, BEARS, 'Forest');
  for (let s = 1; s < seats; s += 1) {
    b.seat(s as 1 | 2 | 3)
      .library(...FILLER)
      .battlefield(...(theirs[s - 1] ?? []));
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('chapter I exiles up to one target permanent of each player until the Saga leaves', () => {
  test('three players: one non-Saga nonland permanent of each, the caster included; each returns to its owner when the Saga leaves', () => {
    const g = helvaultGame(3, [[ANGEL, 'Island'], [RING]]);
    g.act(0).cast(HELVAULT, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    const spec = d.specs[0];
    // Lands are not offered; the Saga itself is not (a Saga), so the legal targets are my Grizzly Bears, their Serra Angel and their Sol Ring.
    expect(spec?.legal.length).toBe(3);
    expect(spec?.min).toBe(0);
    g.act(0).chooseTargets(BEARS, ANGEL, RING);
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone(ANGEL, 'exile', { seat: 1 });
    g.expect.zone(RING, 'exile', { seat: 2 });
    g.expect.zone('Island', 'battlefield', { seat: 1 });
    g.act(0).cast(DISPEL, { targets: [HELVAULT], pay: true });
    g.passAll();
    g.expect.zone(HELVAULT, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.zone(RING, 'battlefield', { seat: 2 });
  });

  test('four players: a target for only some of the players is fine; a player with nothing to exile is skipped', () => {
    const g = helvaultGame(4, [[ANGEL], [], [OGRE]]);
    g.act(0).cast(HELVAULT, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(ANGEL, OGRE);
    g.passAll();
    g.expect.zone(ANGEL, 'exile', { seat: 1 });
    g.expect.zone(OGRE, 'exile', { seat: 3 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('two targets controlled by one player are refused (one for each player)', () => {
    const g = helvaultGame(3, [[ANGEL, RING], []]);
    g.act(0).cast(HELVAULT, { pay: true });
    g.passAll();
    expect(
      g.act(0).try.action({
        kind: 'chooseTargets',
        targets: [
          { kind: 'object', id: g.id(ANGEL), specId: 't1' },
          { kind: 'object', id: g.id(RING), specId: 't1' },
        ],
      }).ok,
    ).toBe(false);
  });

  test('none may be chosen', () => {
    const g = helvaultGame(3, [[ANGEL], [RING]]);
    g.act(0).cast(HELVAULT, { pay: true });
    g.passAll();
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
  });
});

/** Seat 0 casts `TITANS` ... with graveyards: `mine` in seat 0's, `theirs` in seat 1's and `third` in seat 2's. */
function titansGame(mine: readonly string[], theirs: readonly string[], third: readonly string[]) {
  const b = scenario({ seats: 3 })
    .define(titans)
    .seat(0)
    .library(...FILLER)
    .hand(TITANS, SURGE)
    .battlefield(...PLAINS5);
  for (const n of mine) b.graveyard(n);
  b.seat(1).library(...FILLER);
  for (const n of theirs) b.graveyard(n);
  b.seat(2).library(...FILLER);
  for (const n of third) b.graveyard(n);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('chapter II exiles up to two cards from graveyards and gains 1 life for each creature card', () => {
  test('a creature card and a land card from two other players’ graveyards: 1 life', () => {
    const g = titansGame([], [BEARS], ['Forest']);
    g.act(0).cast(TITANS, { pay: true });
    resolveTop(g);
    resolveTop(g); // chapter I: gain 1 life (41)
    g.act(0).cast(SURGE, { targets: [TITANS], pay: true });
    resolveTop(g);
    g.act(0).chooseTargets(BEARS, 'Forest');
    resolveTop(g);
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone('Forest', 'exile', { seat: 2 });
    g.expect.life(0, 42);
  });

  test('two creature cards: 2 life; no card chosen: nothing', () => {
    const g = titansGame([OGRE], [BEARS], []);
    g.act(0).cast(TITANS, { pay: true });
    resolveTop(g);
    resolveTop(g);
    g.act(0).cast(SURGE, { targets: [TITANS], pay: true });
    resolveTop(g);
    g.act(0).chooseTargets(BEARS, OGRE);
    resolveTop(g);
    g.expect.life(0, 43);
  });

  test('two lands: no life', () => {
    const g = titansGame(['Forest'], ['Island'], []);
    g.act(0).cast(TITANS, { pay: true });
    resolveTop(g);
    resolveTop(g);
    g.act(0).cast(SURGE, { targets: [TITANS], pay: true });
    resolveTop(g);
    g.act(0).chooseTargets('Forest', 'Island');
    resolveTop(g);
    g.expect.life(0, 41);
  });
});

describe('chapter III copies any number of tokens with different names', () => {
  /** Chapters I and II made a Human Warrior and an Elf Warrior token (and `TWIN` another Human Warrior), chapter III is on the stack's way. */
  function game(withTwin: boolean) {
    const b = scenario({ seats: 3 })
      .define(bretagard)
      .define(twin)
      .seat(0)
      .library(...FILLER)
      .hand(BRETAGARD, SURGE, SURGE, ...(withTwin ? [TWIN] : []))
      .battlefield(...PLAINS5, 'Plains', 'Plains')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(BRETAGARD, { pay: true });
    resolveTop(g);
    resolveTop(g); // chapter I: a Human Warrior
    if (withTwin) {
      g.act(0).cast(TWIN, { pay: true });
      resolveTop(g);
      resolveTop(g);
    }
    g.act(0).cast(`${SURGE}[0]`, { targets: [BRETAGARD], pay: true });
    resolveTop(g);
    resolveTop(g); // chapter II: an Elf Warrior
    g.act(0).cast(`${SURGE}[0]`, { targets: [BRETAGARD], pay: true });
    resolveTop(g);
    resolveTop(g); // chapter III: the choice
    return g;
  }

  test('the legal choice lists the tokens with their names; one of each name makes a copy of each', () => {
    const g = game(false);
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
    expect(d.legal.length).toBe(2);
    expect(d.min).toBe(0);
    g.act(0).choosePermanents('Human Warrior', 'Elf Warrior');
    expect(g.find({ name: 'Human Warrior', zone: 'battlefield' }).length).toBe(2);
    expect(g.find({ name: 'Elf Warrior', zone: 'battlefield' }).length).toBe(2);
  });

  test('none may be chosen: no copy', () => {
    const g = game(false);
    g.act(0).choosePermanents();
    expect(g.find({ name: 'Human Warrior', zone: 'battlefield' }).length).toBe(1);
  });

  test('two tokens with the same name cannot both be chosen; one of them and the Elf can', () => {
    const g = game(true);
    const humans = g.find({ name: 'Human Warrior', zone: 'battlefield' }).map((o) => o.id);
    expect(humans.length).toBe(2);
    const [elf] = g.find({ name: 'Elf Warrior', zone: 'battlefield' }).map((o) => o.id);
    if (elf === undefined || humans[0] === undefined) throw new Error('the tokens are missing');
    const both = g.act(0).try.action({ kind: 'choosePermanents', objects: [...humans] });
    expect(both.ok).toBe(false);
    const ok = g.act(0).try.action({
      kind: 'choosePermanents',
      objects: [humans[0], elf],
    });
    expect(ok.ok).toBe(true);
    expect(g.find({ name: 'Human Warrior', zone: 'battlefield' }).length).toBe(3);
    expect(g.find({ name: 'Elf Warrior', zone: 'battlefield' }).length).toBe(2);
  });

  test('the legal actions listed never hold two tokens of one name', () => {
    const g = game(true);
    const listed = g.legalActions(0).flatMap((a) => (a.kind === 'choosePermanents' ? [a] : []));
    expect(listed.length).toBeGreaterThan(1);
    for (const a of listed) {
      const view = g.view(0).battlefield;
      const names = a.objects.map((id) => view.find((o) => o.id === id)?.name);
      expect(new Set(names).size).toBe(names.length);
    }
  });
});

describe('whenever the final chapter ability of a Saga you control resolves', () => {
  /** Seat 0 has Narci and `saga` with `lore` counters, white mana and Lore Surges; `seats` players in all. */
  function narciGame(seats: 2 | 3 | 4, sagaName: string, lore: number, mine = true) {
    const b = scenario({ seats })
      .define(narci)
      .seat(0)
      .library(...FILLER)
      .hand(SURGE)
      .battlefield(NARCI, 'Plains', 'Plains', 'Plains');
    if (mine) b.battlefield(sagaName, { counters: { lore } });
    for (let s = 1; s < seats; s += 1) {
      b.seat(s as 1 | 2 | 3).library(...FILLER);
      if (!mine && s === 1) b.battlefield(sagaName, { counters: { lore } });
    }
    return b.at('precombatMain', { active: 0 }).build();
  }

  test('three chapters: the third resolving drains each opponent for the Saga’s mana value (3)', () => {
    const g = narciGame(3, RITE, 2);
    g.act(0).cast(SURGE, { targets: [RITE], pay: true });
    resolveTop(g); // Surge resolves: chapter III triggers
    resolveTop(g); // chapter III resolves: gain 4 (44); Narci's trigger on the stack
    g.expect.life(0, 44);
    g.expect.stack([`${NARCI} (ability)`]);
    resolveTop(g);
    g.expect.life(0, 47);
    g.expect.life(1, 37);
    g.expect.life(2, 37);
  });

  test('four players: every opponent loses X', () => {
    const g = narciGame(4, RITE, 2);
    g.act(0).cast(SURGE, { targets: [RITE], pay: true });
    resolveTop(g);
    resolveTop(g);
    resolveTop(g);
    g.expect.life(0, 47);
    for (const s of [1, 2, 3]) g.expect.life(s, 37);
  });

  test('a chapter that is not the final one does not trigger it', () => {
    const g = narciGame(3, RITE, 1);
    g.act(0).cast(SURGE, { targets: [RITE], pay: true });
    resolveTop(g);
    resolveTop(g); // chapter II resolves
    g.expect.life(0, 42);
    g.expect.stack([]);
    g.expect.life(1, 40);
  });

  test('"I, II" is one ability whose last chapter is II: the Saga’s final chapter ability resolves at II', () => {
    const g = narciGame(3, TALE, 1);
    g.act(0).cast(SURGE, { targets: [TALE], pay: true });
    resolveTop(g);
    resolveTop(g); // chapter II resolves (the final one): gain 2 (42)
    resolveTop(g);
    // Brief Tale has mana value 1.
    g.expect.life(0, 43);
    g.expect.life(1, 39);
  });

  test('a Saga an opponent controls does not trigger it', () => {
    const g = narciGame(3, RITE, 2, false);
    g.act(0).cast(SURGE, { targets: [RITE], pay: true });
    resolveTop(g);
    resolveTop(g);
    g.expect.stack([]);
    g.expect.life(0, 40);
  });
});
