// Top 500 Commander cards, group 3 (triggers and replacements): the REAL Oracle text of the golden corpus goes through the grammar with no override and is played through applyAction.
// Esper Sentinel, Smothering Tithe, Doubling Season, Deflecting Swat, The Ozolith, Thassa's Oracle.
// Pins: CR 118.12a and 107.3 (pay or else; X from an ability's own wording), CR 614.1a, 614.5 and 122.6 (replacement effects that double counters and tokens),
// CR 115.7 (new targets), CR 603.10a and 113.7a (counters of a permanent that left), CR 122.5 (moving counters), CR 401.2 (library), CR 104.2b (winning the game).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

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
  return imported.definition;
}

const LIBRARY = Array.from({ length: 16 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const GOBLIN = 'Raging Goblin';

describe('every card is valid', () => {
  test.each([
    'Esper Sentinel',
    'Smothering Tithe',
    'Doubling Season',
    'Deflecting Swat',
    'The Ozolith',
    "Thassa's Oracle",
  ])('%s', (name) => {
    expect(validateCard(real(name))).toEqual([]);
  });
});

describe('Esper Sentinel: an opponent draws you a card unless they pay {X}, X being its power', () => {
  const sentinel = real('Esper Sentinel');
  const untappedMountains = (g: ScenarioGame): number =>
    g.find({ name: 'Mountain', zone: 'battlefield', seat: 1 }).filter((o) => !o.tapped).length;
  const table = (counters?: Record<string, number>): ScenarioGame =>
    scenario({ seats: 3 })
      .define(sentinel)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(sentinel.name, counters === undefined ? {} : { counters })
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT, BOLT, GOBLIN)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();

  test('their first noncreature spell: they decline, you draw', () => {
    const g = table();
    g.act(1).cast(`${BOLT}[0]`, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.act(1).decline();
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(1);
  });

  test('they pay {1} (its power): you draw nothing', () => {
    const g = table();
    g.act(1).cast(`${BOLT}[0]`, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(0);
    // One Mountain for Lightning Bolt and one for {X} with X = 1: two of the four are left.
    expect(untappedMountains(g)).toBe(2);
  });

  test('X is the power as it is now: a +1/+1 counter makes it {2}', () => {
    const g = table({ '+1/+1': 1 });
    g.act(1).cast(`${BOLT}[0]`, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(0);
    // One Mountain for Lightning Bolt and two for {X} with X = 2: one of the four is left.
    expect(untappedMountains(g)).toBe(1);
  });

  test('X is read from the power: with {4} owed and only three lands left they are not asked', () => {
    const g = table({ '+1/+1': 3 });
    g.act(1).cast(`${BOLT}[0]`, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    expect(g.state.seats[0]?.hand.length).toBe(1);
  });

  test('a player who cannot pay {X} is not asked and you draw', () => {
    const g = scenario({ seats: 2 })
      .define(sentinel)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(sentinel.name, { counters: { '+1/+1': 5 } })
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(`${BOLT}[0]`, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    expect(g.state.seats[0]?.hand.length).toBe(1);
  });

  test('a creature spell does not trigger it', () => {
    const g = table();
    g.act(1).cast(GOBLIN, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.seats[0]?.hand.length).toBe(0);
  });

  test('only the first noncreature spell of the turn triggers it', () => {
    const g = table();
    g.act(1).cast(`${BOLT}[0]`, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.act(1).decline();
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(1);
    g.act(1).cast(`${BOLT}[0]`, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.seats[0]?.hand.length).toBe(1);
  });

  test('your own noncreature spell does not trigger it', () => {
    const g = scenario({ seats: 2 })
      .define(sentinel)
      .seat(0)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield(sentinel.name, 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.seats[0]?.hand.length).toBe(0);
  });
});

/** A SYNTHETIC card, written as the Oracle text it would have, read by the grammar with no override. */
function synthetic(
  name: string,
  manaCost: string,
  typeLine: string,
  oracleText: string,
): CardDefinition {
  const card = {
    oracleId: null,
    name,
    layout: 'normal',
    colorIdentity: [],
    edhrecRank: null,
    faces: [
      {
        name,
        manaCost,
        typeLine,
        oracleText,
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        colors: [],
      },
    ],
    source: 'engine-fixture',
  } as GoldenCard;
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const treasures = (g: ScenarioGame, seat: 0 | 1 | 2): number =>
  g.find({ name: 'Treasure', zone: 'battlefield', seat }).length;

describe('Smothering Tithe: an opponent who draws pays {2} or you create a Treasure', () => {
  const tithe = real('Smothering Tithe');
  const drawRite = synthetic('SYNTHETIC Draw Rite', '{1}', 'Sorcery', 'Draw a card.');
  const table = (): ScenarioGame =>
    scenario({ seats: 3 })
      .define(tithe)
      .define(drawRite)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(tithe.name)
      .seat(1)
      .library(...LIBRARY)
      .hand(drawRite.name, 'Divination')
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Island')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();

  test('they decline: you create a Treasure token', () => {
    const g = table();
    g.act(1).cast(drawRite.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.act(1).decline();
    g.passAll();
    expect(treasures(g, 0)).toBe(1);
    expect(treasures(g, 1)).toBe(0);
  });

  test('they pay {2}: no token', () => {
    const g = table();
    g.act(1).cast(drawRite.name, { pay: true });
    g.passAll();
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    expect(treasures(g, 0)).toBe(0);
  });

  test('a player who cannot pay {2} is not asked: you create the token', () => {
    const g = scenario({ seats: 2 })
      .define(tithe)
      .define(drawRite)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(tithe.name)
      .seat(1)
      .library(...LIBRARY)
      .hand(drawRite.name)
      .battlefield('Island')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(drawRite.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    expect(treasures(g, 0)).toBe(1);
  });

  test('each card drawn is its own trigger: Divination (two cards) asks twice', () => {
    const g = table();
    g.act(1).cast('Divination', { pay: true });
    g.passAll();
    g.act(1).decline();
    g.passAll();
    g.act(1).decline();
    g.passAll();
    expect(treasures(g, 0)).toBe(2);
  });

  test('the card you draw yourself does not trigger it', () => {
    const g = scenario({ seats: 2 })
      .define(tithe)
      .define(drawRite)
      .seat(0)
      .library(...LIBRARY)
      .hand(drawRite.name)
      .battlefield(tithe.name, 'Island')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(drawRite.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(treasures(g, 0)).toBe(0);
  });

  test('the player asked is the one who drew, not another opponent', () => {
    const g = table();
    g.act(1).cast(drawRite.name, { pay: true });
    g.passAll();
    const asked = g.state.pending;
    expect(asked?.kind).toBe('confirmOptional');
    expect(asked && 'seat' in asked ? asked.seat : null).toBe(1);
  });
});

describe('Doubling Season: twice the tokens and twice the counters under your control', () => {
  const season = real('Doubling Season');
  const tithe = real('Smothering Tithe');
  const drawRite = synthetic('SYNTHETIC Draw Rite', '{1}', 'Sorcery', 'Draw a card.');
  const growRite = synthetic(
    'SYNTHETIC Growth Rite',
    '{1}',
    'Sorcery',
    'Put two +1/+1 counters on target creature.',
  );
  const chargeRite = synthetic(
    'SYNTHETIC Charge Rite',
    '{1}',
    'Sorcery',
    'Put a charge counter on target artifact.',
  );
  const table = (mine: readonly string[], theirs: readonly string[] = []): ScenarioGame =>
    scenario({ seats: 2 })
      .define(season)
      .define(tithe)
      .define(drawRite)
      .define(growRite)
      .define(chargeRite)
      .seat(0)
      .library(...LIBRARY)
      .hand(growRite.name, chargeRite.name)
      .battlefield('Plains', 'Plains', 'Plains', ...mine)
      .seat(1)
      .library(...LIBRARY)
      .hand(drawRite.name)
      .battlefield('Island', 'Island', 'Island', ...theirs)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is valid and replaces both kinds of event', () => {
    const kinds = season.faces[0]?.abilities.map((a) =>
      a.kind === 'replacement' ? a.replacement.kind : a.kind,
    );
    expect(kinds).toEqual(['tokensInstead', 'countersDouble']);
  });

  test('counters of any kind: two +1/+1 counters become four', () => {
    const g = table([season.name, BEARS]);
    g.act(0).cast(growRite.name, { targets: [BEARS], pay: true });
    g.passAll();
    expect(g.object(BEARS).counters['+1/+1']).toBe(4);
  });

  test('a charge counter on a permanent you control is two', () => {
    const g = table([season.name, 'Sol Ring']);
    g.act(0).cast(chargeRite.name, { targets: ['Sol Ring'], pay: true });
    g.passAll();
    expect(g.object('Sol Ring').counters.charge).toBe(2);
  });

  test('a permanent an opponent controls is not doubled', () => {
    const g = table([season.name], [BEARS]);
    g.act(0).cast(growRite.name, { targets: [{ name: BEARS, seat: 1 }], pay: true });
    g.passAll();
    expect(g.object({ name: BEARS, seat: 1 }).counters['+1/+1']).toBe(2);
  });

  test('two of them make four times as many (CR 614.5)', () => {
    const g = table([season.name, season.name, BEARS]);
    expect(g.find({ name: season.name, zone: 'battlefield', seat: 0 })).toHaveLength(2);
    g.act(0).cast(growRite.name, { targets: [BEARS], pay: true });
    g.passAll();
    expect(g.object(BEARS).counters['+1/+1']).toBe(8);
  });

  test('tokens you create are doubled: a Treasure becomes two (the opponent cannot pay {2})', () => {
    const g = scenario({ seats: 2 })
      .define(season)
      .define(tithe)
      .define(drawRite)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(season.name, tithe.name)
      .seat(1)
      .library(...LIBRARY)
      .hand(drawRite.name)
      .battlefield('Island', 'Island')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(drawRite.name, { pay: true });
    g.passAll();
    expect(treasures(g, 0)).toBe(2);
  });

  test("tokens are doubled only for the player who controls the Season: an opponent's Season changes nothing", () => {
    const g = scenario({ seats: 2 })
      .define(season)
      .define(tithe)
      .define(drawRite)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(tithe.name)
      .seat(1)
      .library(...LIBRARY)
      .hand(drawRite.name)
      .battlefield(season.name, 'Island', 'Island')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(drawRite.name, { pay: true });
    g.passAll();
    expect(treasures(g, 0)).toBe(1);
  });
});

describe('Deflecting Swat: you may choose new targets for target spell or ability', () => {
  const swat = real('Deflecting Swat');
  const table = (): ScenarioGame =>
    scenario({ seats: 3 })
      .define(swat)
      .seat(0)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .hand(swat.name)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the spell is aimed at another legal target and that one takes the damage', () => {
    const g = table();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(swat.name, { targets: [BOLT], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('targets');
    g.act(1).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(2, 37);
    g.expect.invariants();
  });

  test('keeping the target leaves the spell as it was (CR 115.7d)', () => {
    const g = table();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(swat.name, { targets: [BOLT], pay: true });
    g.passAll();
    g.act(1).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.life(2, 40);
  });

  test('it works on an activated or triggered ability on the stack as well as on a spell', () => {
    const slot = swat.faces[0]?.spell?.targets?.[0];
    expect(JSON.stringify(slot)).not.toContain('stackKind');
  });
});

describe('The Ozolith: counters of a creature that left move to it and on to a creature at your combat', () => {
  const ozolith = real('The Ozolith');
  const table = (): ScenarioGame =>
    scenario({ seats: 2 })
      .define(ozolith)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ozolith.name)
      .battlefield(BEARS, { label: 'grown', counters: { '+1/+1': 2, stun: 1 } })
      .battlefield('Llanowar Elves', { label: 'bare' })
      .battlefield(BEARS, { label: 'plain' })
      .seat(1)
      .library(...LIBRARY)
      .hand('Murder')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();

  test('a creature you control that had counters dies: its counters are put on it', () => {
    const g = table();
    g.act(1).cast('Murder', { targets: ['grown'], pay: true });
    g.passAll();
    expect(g.object(ozolith.name).counters['+1/+1']).toBe(2);
    expect(g.object(ozolith.name).counters.stun).toBe(1);
  });

  test('a creature with no counters leaving puts nothing on it', () => {
    const g = table();
    g.act(1).cast('Murder', { targets: ['plain'], pay: true });
    g.passAll();
    expect(Object.values(g.object(ozolith.name).counters).reduce((a, b) => a + b, 0)).toBe(0);
  });

  test('an opponent creature with counters leaving puts nothing on it', () => {
    const g = scenario({ seats: 2 })
      .define(ozolith)
      .seat(0)
      .library(...LIBRARY)
      .hand('Murder')
      .battlefield(ozolith.name, 'Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'theirs', counters: { '+1/+1': 2 } })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Murder', { targets: ['theirs'], pay: true });
    g.passAll();
    expect(g.object(ozolith.name).counters['+1/+1'] ?? 0).toBe(0);
  });

  test('at the beginning of combat on your turn you may move every counter onto a target creature', () => {
    const g = scenario({ seats: 2 })
      .define(ozolith)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ozolith.name, { counters: { '+1/+1': 2, stun: 1 } })
      .battlefield(BEARS, { label: 'plain' })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('beginningOfCombat', { attack: false });
    g.passAll();
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.act(0).accept();
    g.passAll();
    expect(g.object('plain').counters['+1/+1']).toBe(2);
    expect(g.object('plain').counters.stun).toBe(1);
    expect(Object.values(g.object(ozolith.name).counters).reduce((a, b) => a + b, 0)).toBe(0);
  });

  test('with no counters on it the combat trigger does not happen (an intervening "if")', () => {
    const g = scenario({ seats: 2 })
      .define(ozolith)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ozolith.name)
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('beginningOfCombat', { attack: false });
    g.expect.stack([]);
  });

  test('on the turn of an opponent it does not trigger', () => {
    const g = scenario({ seats: 2 })
      .define(ozolith)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ozolith.name, { counters: { '+1/+1': 2 } })
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.advanceTo('beginningOfCombat', { attack: false });
    g.expect.stack([]);
  });
});

describe("Thassa's Oracle: devotion to blue decides the top of the library and the win", () => {
  const oracle = real("Thassa's Oracle");
  const table = (library: number): ScenarioGame =>
    scenario({ seats: 2 })
      .define(oracle)
      .seat(0)
      .library(...Array.from({ length: library }, () => 'Plains'))
      .hand(oracle.name)
      .battlefield('Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('X (2 for the Oracle itself) is not less than a library of two cards: you win', () => {
    const g = table(2);
    g.act(0).cast(oracle.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.passAll();
    g.expect.gameOver({ win: 0 });
  });

  test('a library of one card: you win', () => {
    const g = table(1);
    g.act(0).cast(oracle.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.passAll();
    g.expect.gameOver({ win: 0 });
  });

  test('a library of three cards: X is 2, you do not win', () => {
    const g = table(3);
    g.act(0).cast(oracle.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.passAll();
    expect(g.state.result).toBeNull();
  });

  test('you may keep one of the cards on top; the rest go to the bottom', () => {
    const g = scenario({ seats: 2 })
      .define(oracle)
      .seat(0)
      .library('Forest', 'Swamp', 'Mountain', 'Plains', 'Plains', 'Plains')
      .hand(oracle.name)
      .battlefield('Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(oracle.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards('Swamp');
    g.passAll();
    const library = g.state.seats[0]?.library ?? [];
    expect(library[0]).toBe(g.id({ name: 'Swamp', zone: 'library' }));
    expect(library).toHaveLength(6);
    // The Forest looked at and not kept went to the bottom; the Mountain was not looked at and is now second.
    expect(library[1]).toBe(g.id({ name: 'Mountain', zone: 'library' }));
    expect(library[5]).toBe(g.id({ name: 'Forest', zone: 'library' }));
    expect(g.state.result).toBeNull();
  });
});
