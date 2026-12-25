// Engine pieces of the Mind Seize deck, group B (issue 239).
// Pins: CR 101.4 (the players choose in turn order from the active player and the counters go on together), CR 122.1 (counters), CR 702.16k (protection from a player: every object
// that player controls), CR 702.61a (split second), CR 702.33d (kicked), CR 400.7d and 601.2h (a permanent keeps what was spent on the spell it came from).
// The cards are SYNTHETIC, with the wording of the real cards; they are defined here.
import { describe, expect, test } from 'vitest';
import { checkInvariants, getLegalActions, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const EYE = 'SYNTHETIC Doom Eye'; // as it enters, each player chooses a nonland permanent and puts a doom counter on it; {T}: destroy each permanent with one
const NEMESIS = 'SYNTHETIC Chosen Nemesis'; // as it enters, choose a player; protection from the chosen player
const QUAKE = 'SYNTHETIC Kicked Quake'; // {X}{R} sorcery, kicker {R}, split second if kicked
const SCOURGE = 'SYNTHETIC Spent Scourge'; // {3} creature; when it enters, each player exiles the top X cards, X the mana spent
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

const eye = singleFaceCard({
  name: EYE,
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'eachPlayerChoosesCounter',
        filter: { zone: 'battlefield', notTypes: ['land'] },
        counter: 'doom',
      },
    },
    {
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      effect: {
        kind: 'destroy',
        objects: { kind: 'each', filter: { zone: 'battlefield', hasCounter: 'doom' } },
      },
    },
  ],
});

const nemesis = singleFaceCard({
  name: NEMESIS,
  manaCost: ['1'],
  types: ['creature'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 3,
  toughness: 1,
  oracleText: 'SYNTHETIC',
  abilities: [
    { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'player' } },
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'this' },
        keyword: { kind: 'protection', from: 'chosenPlayer' },
      },
    },
  ],
});

const quake = singleFaceCard({
  name: QUAKE,
  manaCost: ['X', 'R'],
  types: ['sorcery'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'kicker', cost: [{ kind: 'mana', symbols: ['R'] }] } },
    { kind: 'keyword', keyword: { kind: 'splitSecond', onlyKicked: true } },
  ],
  spell: {
    x: true,
    effect: { kind: 'dealDamage', amount: { kind: 'x' }, to: { kind: 'eachPlayer' } },
  },
});

const scourge = singleFaceCard({
  name: SCOURGE,
  manaCost: ['3'],
  types: ['creature'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 3,
  oracleText: 'SYNTHETIC',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'haste' } },
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'exileTop',
        count: { kind: 'manaSpent' },
        from: { kind: 'eachPlayer' },
        linked: true,
      },
    },
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: { kind: 'castFree', objects: { kind: 'linkedExile' } },
    },
  ],
});

describe('the cards are valid', () => {
  test.each([eye, nemesis, quake, scourge])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('protection from the chosen player needs the player chosen as it enters', () => {
    const [face] = nemesis.faces;
    const bad = singleFaceCard({
      name: 'SYNTHETIC No Choice',
      manaCost: ['1'],
      types: ['creature'],
      colors: [],
      colorIdentity: [],
      power: 1,
      toughness: 1,
      oracleText: 'SYNTHETIC',
      abilities: face?.abilities.slice(1) ?? [],
    });
    expect(validateCard(bad)).not.toEqual([]);
  });
});

/** Seat 0 holds the eye; each of the three seats has a creature. */
const table = () =>
  scenario({ seats: 3 })
    .define(eye)
    .seat(0)
    .hand(EYE)
    .battlefield('Island', BEARS)
    .library(...LIBRARY)
    .seat(1)
    .battlefield(BEARS)
    .library(...LIBRARY)
    .seat(2)
    .battlefield(BEARS)
    .library(...LIBRARY)
    .build();

const bearsOf = (g: ScenarioGame, seat: 0 | 1 | 2) =>
  g.id({ name: BEARS, zone: 'battlefield', seat });

/** Answers the choice the eye asks of `seat`. */
function choose(g: ScenarioGame, seat: 0 | 1 | 2, id: ReturnType<typeof bearsOf>) {
  g.expect.pending('choosePermanent', seat);
  g.act(seat).choose({ kind: 'choosePermanents', objects: [id] });
}

describe('each player chooses a permanent and puts a counter on it (CR 101.4)', () => {
  test('in turn order from the active player, the counters going on together', () => {
    const g = table();
    g.act(0).cast(EYE, { pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    choose(g, 0, bearsOf(g, 1));
    // Nothing is placed until every player has chosen.
    g.expect.counters(g.object(bearsOf(g, 1)).id, {});
    choose(g, 1, bearsOf(g, 2));
    choose(g, 2, bearsOf(g, 2));
    g.expect.counters(g.object(bearsOf(g, 1)).id, { doom: 1 });
    // Chosen by two players: a counter from each.
    g.expect.counters(g.object(bearsOf(g, 2)).id, { doom: 2 });
    g.expect.counters(g.object(bearsOf(g, 0)).id, {});
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('the doomed permanents are destroyed, the others are not', () => {
    const g = table();
    g.act(0).cast(EYE, { pay: true });
    g.passAll();
    choose(g, 0, bearsOf(g, 1));
    choose(g, 1, bearsOf(g, 2));
    choose(g, 2, g.id(EYE));
    const mine = bearsOf(g, 0);
    g.act(0).activate(EYE);
    g.passAll();
    expect(g.state.objects[mine]?.zone).toBe('battlefield');
    g.expect.zone(EYE, 'graveyard', { seat: 0 });
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(1);
  });
});

/** Seat 0 casts the Nemesis (choosing seat 1); seats 1 and 2 each hold a Bolt with a Mountain. */
function chosen() {
  const g = scenario({ seats: 3 })
    .define(nemesis)
    .seat(0)
    .hand(NEMESIS)
    .battlefield('Island')
    .library(...LIBRARY)
    .seat(1)
    .hand(BOLT)
    .battlefield('Mountain')
    .library(...LIBRARY)
    .seat(2)
    .hand(BOLT)
    .battlefield('Mountain')
    .library(...LIBRARY)
    .build();
  g.act(0).cast(NEMESIS, { pay: true });
  g.passAll();
  const pending = g.state.pending;
  if (pending?.kind !== 'chooseOption')
    throw new Error(`expected the player choice, got ${pending?.kind}`);
  g.act(0).chooseOption(pending.options[1] ?? '');
  g.passAll();
  return g;
}

describe('protection from the chosen player (CR 702.16k)', () => {
  test('the chosen player cannot target it; another opponent can', () => {
    const g = chosen();
    const nem = g.id(NEMESIS);
    const targetsOf = (seat: 1 | 2) => {
      g.act(seat).cast(BOLT);
      const d = g.state.pending;
      if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
      const legal = d.specs[0]?.legal ?? [];
      g.act(seat).cancel();
      return legal.flatMap((t) => (t.kind === 'object' ? [t.id] : []));
    };
    g.act(0).pass();
    expect(targetsOf(1)).not.toContain(nem);
    g.act(1).pass();
    expect(targetsOf(2)).toContain(nem);
  });
});

describe('split second if kicked (CR 702.61a, 702.33d)', () => {
  const game = () =>
    scenario()
      .define(quake)
      .seat(0)
      .hand(QUAKE)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .library(...LIBRARY)
      .seat(1)
      .hand(BOLT)
      .battlefield('Mountain')
      .library(...LIBRARY)
      .build();

  test('kicked: the opponent cannot respond', () => {
    const g = game();
    g.act(0).cast(QUAKE, { kicked: true, x: 1, pay: true });
    g.act(0).pass();
    expect(getLegalActions(g.state, 1).map((a) => a.kind)).not.toContain('castSpell');
    g.passAll();
    g.expect.life(1, 39);
  });

  test('not kicked: the opponent can respond', () => {
    const g = game();
    g.act(0).cast(QUAKE, { kicked: false, x: 1, pay: true });
    g.act(0).pass();
    expect(getLegalActions(g.state, 1).map((a) => a.kind)).toContain('castSpell');
  });
});

describe('the mana spent on the spell the permanent came from (CR 400.7d, 601.2h)', () => {
  test('each player exiles that many cards from the top, remembered by the permanent', () => {
    const g = scenario({ seats: 3 })
      .define(scourge)
      .seat(0)
      .hand(SCOURGE)
      .battlefield('Island', 'Island', 'Island')
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .build();
    g.act(0).cast(SCOURGE, { pay: true });
    g.passAll();
    for (const seat of [0, 1, 2] as const) g.expect.librarySize(seat, 9);
    expect(g.object(SCOURGE).linkedExile).toHaveLength(9);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('when it attacks, a card exiled with it may be cast without paying its mana cost', () => {
    const g = scenario()
      .define(scourge)
      .seat(0)
      .hand(SCOURGE)
      .battlefield('Island', 'Island', 'Island')
      .library(...LIBRARY)
      .seat(1)
      .library(BOLT, ...LIBRARY)
      .build();
    g.act(0).cast(SCOURGE, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SCOURGE, { player: 1 });
    g.passAll();
    g.act(0).chooseCards({ name: BOLT, zone: 'exile', seat: 1 });
    g.act(0).choose({
      kind: 'chooseTargets',
      targets: [{ kind: 'player', specId: 't1', seat: 1 }],
    });
    g.passAll();
    g.expect.life(1, 40 - 3);
    g.expect.zone(BOLT, 'graveyard', { seat: 1 });
  });

  test('a permanent that was not cast exiles nothing', () => {
    const g = scenario()
      .define(scourge)
      .define(
        singleFaceCard({
          name: 'SYNTHETIC Return',
          manaCost: ['1'],
          types: ['sorcery'],
          colors: [],
          colorIdentity: [],
          oracleText: 'SYNTHETIC',
          spell: {
            targets: [{ id: 't1', what: { kind: 'object', filter: { zone: 'graveyard' } } }],
            effect: {
              kind: 'moveToZone',
              objects: { kind: 'target', id: 't1' },
              to: 'battlefield',
            },
          },
        }),
      )
      .seat(0)
      .hand('SYNTHETIC Return')
      .graveyard(SCOURGE)
      .battlefield('Island')
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.act(0).cast('SYNTHETIC Return', { targets: [SCOURGE], pay: true });
    g.passAll();
    g.expect.zone(SCOURGE, 'battlefield', { seat: 0 });
    g.expect.librarySize(0, 12);
  });
});
