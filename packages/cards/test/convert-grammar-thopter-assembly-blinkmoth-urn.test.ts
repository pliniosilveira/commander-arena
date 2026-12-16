// Thopter Assembly and Blinkmoth Urn: the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar with no override and is played through applyAction on three seats.
// Pins: CR 603.4 (an intervening "if" is checked as the trigger event happens and again as the ability resolves), CR 109.1 and 205.3 ("other than ~", a creature type), CR 505.1 (the first
// main phase is the precombat one), CR 106.4 (mana goes to the pool of the player who adds it), CR 603.2 (the trigger is about the player whose step begins). Rulings (unverified here,
// from the card report): Thopter Assembly counts any permanent you control that is a Thopter, not only tokens; the precombat main phase is the first main phase.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const drone = parsed('SYNTHETIC Thopter Drone', 'Artifact Creature — Thopter', '', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const bear = parsed('SYNTHETIC Plain Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const trinket = parsed('SYNTHETIC Trinket', 'Artifact', '', { manaCost: '{1}' });

describe('Thopter Assembly', () => {
  const assembly = real('Thopter Assembly');

  test('it is valid and its lines are read', () => {
    expect(validateCard(assembly)).toEqual([]);
    const { unparsed } = readAll(
      "At the beginning of your upkeep, if you control no Thopters other than ~, return ~ to its owner's hand and create five 1/1 colorless Thopter artifact creature tokens with flying.",
      'creature',
    );
    expect(unparsed).toEqual([]);
  });

  test.each([
    'if you control no Thopters other than, return ~ to its owner’s hand',
    'if you control no other Thopters other than ~, return ~ to its owner’s hand',
  ])('"%s" stays unread', (text) => {
    dropped(`At the beginning of your upkeep, ${text}.`, 'creature');
  });

  const table = (...mine: string[]) => {
    const b = scenario({ seats: 3 })
      .define(assembly)
      .define(drone)
      .define(bear)
      .seat(0)
      .battlefield(assembly.name, ...mine)
      .library('Forest', 'Forest')
      .seat(1)
      .library('Forest', 'Forest')
      .seat(2)
      .library('Forest', 'Forest');
    return b;
  };

  test('with no other Thopter it returns to hand and makes five Thopter tokens', () => {
    const g = table().at('precombatMain', { active: 2, turn: 2 }).build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.zone(assembly.name, 'hand', { seat: 0 });
    g.expect.noObject(assembly.name, { zone: 'battlefield' });
    expect(
      Object.values(g.state.objects).filter(
        (o) => o.zone === 'battlefield' && o.card === null && o.controller === 0,
      ),
    ).toHaveLength(5);
    g.expect.invariants();
  });

  test('another Thopter you control (a card, not a token) keeps it on the battlefield', () => {
    const g = table(drone.name, bear.name).at('precombatMain', { active: 2, turn: 2 }).build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.zone(assembly.name, 'battlefield');
    g.expect.zone(drone.name, 'battlefield');
    g.expect.invariants();
  });

  test('a Thopter an opponent controls does not count', () => {
    const g = table()
      .seat(1)
      .battlefield(drone.name)
      .seat(2)
      .battlefield(drone.name)
      .at('precombatMain', { active: 2, turn: 2 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.zone(assembly.name, 'hand', { seat: 0 });
  });

  test('it does not trigger in the upkeep of another player', () => {
    const g = table().at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.zone(assembly.name, 'battlefield');
  });

  test('two Assemblies each see the other as a Thopter, so neither returns', () => {
    const g = table(assembly.name).at('precombatMain', { active: 2, turn: 2 }).build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    expect(
      Object.values(g.state.objects).filter(
        (o) => o.zone === 'battlefield' && o.card !== null && o.controller === 0,
      ),
    ).toHaveLength(2);
  });
});

describe('Blinkmoth Urn', () => {
  const urn = real('Blinkmoth Urn');

  test('it is valid and its line is read', () => {
    expect(validateCard(urn)).toEqual([]);
  });

  test.each([
    "At the beginning of each player's first main phase, if ~ is untapped, that player adds {C} for each artifact.",
    "At the beginning of each player's first main phase, if ~ is untapped, that player adds {C} for each artifact they control and draws a card.",
    "At the beginning of each player's first main phase, if ~ is untapped, target player adds {C} for each artifact they control.",
  ])('"%s" stays unread', (text) => {
    dropped(text, 'artifact');
  });

  const table = (urnOptions: { tapped?: true } = {}) =>
    scenario({ seats: 3 })
      .define(urn)
      .define(trinket)
      .seat(0)
      .battlefield(urn.name, urnOptions)
      .library('Forest', 'Forest')
      .seat(1)
      .battlefield(trinket.name, trinket.name)
      .library('Forest', 'Forest')
      .seat(2)
      .battlefield(trinket.name)
      .library('Forest', 'Forest');

  test('the active player adds {C} for each artifact they control, not the Urn controller', () => {
    const g = table().at('draw', { active: 1, turn: 2 }).build();
    g.advanceTo('precombatMain');
    g.passAll();
    g.expect.pool(1, 'CC');
    g.expect.pool(0, '');
    g.expect.pool(2, '');
    g.expect.invariants();
  });

  test('on the Urn controller own turn the Urn counts as an artifact too', () => {
    const g = table().at('draw', { active: 0, turn: 3 }).build();
    g.advanceTo('precombatMain');
    g.passAll();
    g.expect.pool(0, 'C');
    g.expect.pool(1, '');
  });

  test('a third player with one artifact gets one {C}', () => {
    const g = table().at('draw', { active: 2, turn: 4 }).build();
    g.advanceTo('precombatMain');
    g.passAll();
    g.expect.pool(2, 'C');
  });

  test('a tapped Urn adds nothing', () => {
    const g = table({ tapped: true }).at('draw', { active: 1, turn: 2 }).build();
    g.advanceTo('precombatMain');
    g.passAll();
    g.expect.pool(1, '');
  });
});
