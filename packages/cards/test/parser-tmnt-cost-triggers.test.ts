// Turtle Power deck, group "costs and triggers": the REAL wording of Fast Forward, Game Over, Exploding Barrel and Krang, the All-Powerful, read through the grammar and run by the
// engine with four seats. The cards are SYNTHETIC copies of the real Oracle lines (the name starts with "SYNTHETIC"; the golden corpus has the real ones).
// Pins: CR 118.7a and 601.2f (the self cost reduction is worked out as the spell is cast, by the opponents attacked this turn or by a life total), CR 508.1b (an opponent attacked once
// counts once), CR 701.15a-b (goad all of the opponents' creatures), CR 119.1 (half the starting life total itself counts), CR 602.2b and 601.2f (an activated ability costs less for
// each counter on the source), CR 113.7a and 603.10a (the sacrificed source is "it", read from last-known information), CR 603.2d (a triggered ability triggers an additional time).
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIBRARY = Array.from({ length: 12 }, () => 'Plains');
const BEARS = 'Grizzly Bears';

const fast = parsed(
  'SYNTHETIC Parsed Fast Forward',
  'Sorcery',
  'This spell costs {1} less to cast for each opponent you attacked this turn.\nGoad all creatures your opponents control.',
  { manaCost: '{4}{R}', colors: ['R'] },
);
const over = parsed(
  'SYNTHETIC Parsed Game Over',
  'Sorcery',
  "This spell costs {2} less to cast if a player's life total is less than or equal to half their starting life total.\nDestroy all creatures.",
  { manaCost: '{3}{B}{B}', colors: ['B'] },
);
const barrel = parsed(
  'SYNTHETIC Parsed Barrel',
  'Artifact',
  '{T}: Add one mana of any color. Put a pressure counter on ~.\n{8}, {T}, Sacrifice ~: It deals 20 damage to target creature. This ability costs {1} less to activate for each pressure counter on ~. Activate only as a sorcery.',
  { manaCost: '{3}' },
);
const krang = parsed(
  'SYNTHETIC Parsed Krang',
  'Legendary Artifact Creature — Utrom Robot',
  'If a player drawing a card causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  { manaCost: '{4}{U}', power: '3', toughness: '3', colors: ['U'] },
);

describe('the lowering', () => {
  test('the cards are valid and read as the engine states them', () => {
    for (const card of [fast, over, barrel, krang]) expect(validateCard(card)).toEqual([]);
    expect(fast.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'costReduction',
        spells: { kind: 'this' },
        amount: { kind: 'opponentsAttackedThisTurn' },
      },
    });
    expect(over.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'costReduction', spells: { kind: 'this' }, amount: 2 },
      condition: { kind: 'lifeBelowHalfStarting', player: 'any', orEqual: true },
    });
    expect(krang.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'doubleTriggers',
        subject: { kind: 'filter', filter: { controller: 'you' } },
        cause: { kind: 'cardDrawn' },
      },
    });
  });
});

const table = (opts: {
  hand: string;
  lands: readonly string[];
  mine?: readonly string[];
  lives?: readonly [number, number, number, number];
}): ScenarioGame => {
  const lives = opts.lives ?? [40, 40, 40, 40];
  return scenario({ seats: 4 })
    .define(fast)
    .define(over)
    .define(barrel)
    .define(krang)
    .seat(0)
    .life(lives[0])
    .library(...LIBRARY)
    .hand(opts.hand)
    .battlefield(...opts.lands, ...(opts.mine ?? [BEARS, BEARS]))
    .seat(1)
    .life(lives[1])
    .library(...LIBRARY)
    .battlefield(BEARS)
    .seat(2)
    .life(lives[2])
    .library(...LIBRARY)
    .battlefield(BEARS)
    .seat(3)
    .life(lives[3])
    .library(...LIBRARY)
    .battlefield(BEARS)
    .at('precombatMain', { active: 0, turn: 5 })
    .build();
};

describe('Fast Forward', () => {
  test('two opponents attacked: it costs {2}{R}, and goads every creature of every opponent', () => {
    const g = table({ hand: fast.name, lands: ['Mountain', 'Mountain', 'Mountain'] });
    g.expect.illegal(0, { cast: fast.name });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: { name: BEARS, seat: 0, nth: 0 }, target: { player: 1 } },
      { attacker: { name: BEARS, seat: 0, nth: 1 }, target: { player: 3 } },
    ]);
    g.advanceTo('postcombatMain');
    g.expect.legal(0, { cast: fast.name });
    g.act(0).cast(fast.name, { pay: true });
    g.passAll();
    const goads = g.state.continuousEffects.filter((e) => JSON.stringify(e).includes('goaded'));
    expect(goads).toHaveLength(3);
    g.expect.invariants();
  });

  test('one opponent attacked by both creatures: it costs {3}{R}', () => {
    const three = table({ hand: fast.name, lands: ['Mountain', 'Mountain', 'Mountain'] });
    three.advanceTo('declareAttackers', { attack: false });
    three.act(0).declareAttackers([
      { attacker: { name: BEARS, seat: 0, nth: 0 }, target: { player: 2 } },
      { attacker: { name: BEARS, seat: 0, nth: 1 }, target: { player: 2 } },
    ]);
    three.advanceTo('postcombatMain');
    three.expect.illegal(0, { cast: fast.name });
  });
});

describe('Game Over', () => {
  test('an opponent at half the starting life total: it costs {1}{B}{B} and destroys every creature', () => {
    const g = table({
      hand: over.name,
      lands: ['Swamp', 'Swamp', 'Swamp'],
      lives: [40, 40, 20, 40],
    });
    g.expect.legal(0, { cast: over.name });
    g.act(0).cast(over.name, { pay: true });
    g.passAll();
    for (const seat of [0, 1, 2, 3] as const) g.expect.zone(BEARS, 'graveyard', { seat });
    g.expect.invariants();
  });

  test('nobody at half: it costs {3}{B}{B}', () => {
    const g = table({
      hand: over.name,
      lands: ['Swamp', 'Swamp', 'Swamp'],
      lives: [40, 40, 21, 40],
    });
    g.expect.illegal(0, { cast: over.name });
  });
});

describe('Exploding Barrel', () => {
  test('tapped for mana it adds one mana and gets a pressure counter', () => {
    const g = table({ hand: krang.name, lands: [barrel.name], mine: [] });
    g.act(0).tapForMana(barrel.name, { color: 'R' });
    g.expect.counters(barrel.name, { pressure: 1 });
    g.expect.invariants();
  });

  test('with three pressure counters the ability costs {5}: it sacrifices itself and deals 20 damage to the target creature', () => {
    const g = scenario({ seats: 4 })
      .define(barrel)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(barrel.name, { counters: { pressure: 3 } })
      .battlefield('Mountain', { count: 5 })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 5 })
      .build();
    g.act(0).activate(barrel.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(barrel.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('with two counters it costs {6}: five lands are not enough', () => {
    const g = scenario({ seats: 4 })
      .define(barrel)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(barrel.name, { counters: { pressure: 2 } })
      .battlefield('Mountain', { count: 5 })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 5 })
      .build();
    g.expect.illegal(0, { activate: barrel.name });
  });
});

describe('Krang, the All-Powerful', () => {
  test('its doubling is on the battlefield with a watcher of a draw: the watcher triggers twice for any player drawing', () => {
    const g = scenario({ seats: 4 })
      .define(krang)
      .seat(0)
      .life(20)
      .library(...LIBRARY)
      .battlefield(krang.name, 'SYNTHETIC Any Draw Watcher')
      .seat(1)
      .life(20)
      .library(...LIBRARY)
      .hand('SYNTHETIC Cantrip')
      .battlefield('Island')
      .seat(2)
      .life(20)
      .library(...LIBRARY)
      .seat(3)
      .life(20)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    g.act(1).cast({ name: 'SYNTHETIC Cantrip', zone: 'hand', seat: 1, nth: 0 }, { pay: true });
    g.passAll();
    g.expect.life(0, 22);
    g.expect.invariants();
  });
});
