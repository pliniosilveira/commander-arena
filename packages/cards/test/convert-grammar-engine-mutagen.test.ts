// The Mutagen token and the Turtle Power cards that make it. The Oracle lines are the REAL ones of Raphael, the Muscle ("When ~ enters, create a Mutagen token."), Splinter, the Mentor,
// Roadkill Rodney, Donatello, the Brains and Shellshock; the lines of those cards that are not read yet (Partner, Squad, the damage doubling) are left out of the SYNTHETIC test cards, so
// only the real card Shellshock is imported whole. The Mutagen definition is the one the rulings of those cards give (a colorless artifact, "{1}, {T}, Sacrifice this token: Put a +1/+1
// counter on target creature. Activate only as a sorcery."); the Comprehensive Rules text of the predefined tokens was not available to check it.
// Pins: CR 111.10 (predefined tokens), CR 614.1a, 614.5 (a replacement effect applies once to one event), CR 115.1, 601.2c (one target slot, at most one target for each opponent),
// CR 608.2c (a count of what an earlier instruction did) and CR 120.3 (damage dealt).
import { readFileSync } from 'node:fs';
import {
  type CardDefinition,
  type GameObject,
  type GameState,
  TOKEN_PRESETS,
  validateCard,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { read, readAll } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const SHELLSHOCK = GOLDEN.find((c) => c.name === 'Shellshock');
if (SHELLSHOCK === undefined) throw new Error('Shellshock is not in the golden corpus');
const imported = importCard(fromGoldenCard(SHELLSHOCK), undefined, NO_OVERRIDES);

const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';

const mutagens = (state: GameState, seat?: number): GameObject[] =>
  Object.values(state.objects).filter(
    (o) =>
      o.zone === 'battlefield' &&
      o.token?.characteristics.name === 'Mutagen' &&
      (seat === undefined || o.controller === seat),
  );
const tokensNamed = (state: GameState, name: string): GameObject[] =>
  Object.values(state.objects).filter(
    (o) => o.zone === 'battlefield' && o.token?.characteristics.name === name,
  );

describe('the Mutagen token', () => {
  test('is a colorless Mutagen artifact with a sorcery-speed ability that puts a +1/+1 counter on a target creature', () => {
    const mutagen = TOKEN_PRESETS.Mutagen;
    expect([mutagen.name, mutagen.types, mutagen.subtypes, mutagen.colors]).toEqual([
      'Mutagen',
      ['artifact'],
      ['Mutagen'],
      [],
    ]);
    expect(mutagen.abilities).toMatchObject([
      {
        kind: 'activated',
        cost: [
          { kind: 'mana', symbols: ['1'] },
          { kind: 'tap' },
          { kind: 'sacrifice', what: { kind: 'this' } },
        ],
        targets: [{ what: { kind: 'object', filter: { types: ['creature'] } } }],
        effect: { kind: 'addCounters', counter: '+1/+1', count: 1 },
        timing: 'sorcery',
      },
    ]);
  });

  test('"When ~ enters, create a Mutagen token." (Raphael, the Muscle) reads, and the token can be spent at sorcery speed', () => {
    const maker = parsed(
      'SYNTHETIC Mutagen Maker',
      'Creature — Mutant Ninja Turtle',
      'When ~ enters, create a Mutagen token.',
      { manaCost: '{2}{R}', power: '2', toughness: '2' },
    );
    expect(validateCard(maker)).toEqual([]);
    const g = scenario()
      .define(maker)
      .seat(0)
      .hand(maker.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', BEARS)
      .library('Mountain', { count: 5 })
      .seat(1)
      .library('Mountain', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(maker.name, { pay: true });
    g.passAll();
    expect(mutagens(g.state, 0)).toHaveLength(1);
    g.act(0).activate('Mutagen', { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 1 });
    expect(mutagens(g.state)).toHaveLength(0);

    g.expect.invariants();
  });
});

describe('Splinter, the Mentor: "Whenever ~ or another nontoken creature you control leaves the battlefield, create a Mutagen token."', () => {
  const splinter = parsed(
    'SYNTHETIC Splinter',
    'Legendary Creature — Mutant Ninja Rat',
    'Whenever ~ or another nontoken creature you control leaves the battlefield, create a Mutagen token.',
    { manaCost: '{1}{B}', power: '2', toughness: '2' },
  );
  const board = () =>
    scenario()
      .define(splinter)
      .seat(0)
      .battlefield(splinter.name, BEARS)
      .library('Swamp', { count: 5 })
      .seat(1)
      .hand(BOLT)
      .battlefield('Mountain')
      .library('Mountain', { count: 5 })
      .at('precombatMain', { active: 1 })
      .build();

  test('another nontoken creature you control leaves: one Mutagen token for you', () => {
    const g = board();
    g.act(1).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    expect(mutagens(g.state, 0)).toHaveLength(1);
  });

  test('it leaves itself: one Mutagen token for you', () => {
    const g = board();
    g.act(1).cast(BOLT, { targets: [splinter.name], pay: true });
    g.passAll();
    expect(mutagens(g.state, 0)).toHaveLength(1);
  });

  test('a creature of the opponent leaving makes none', () => {
    const g = scenario()
      .define(splinter)
      .seat(0)
      .hand(BOLT)
      .battlefield(splinter.name, 'Mountain')
      .library('Swamp', { count: 5 })
      .seat(1)
      .battlefield(BEARS)
      .library('Mountain', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ name: BEARS, seat: 1, zone: 'battlefield' }], pay: true });
    g.passAll();
    expect(mutagens(g.state)).toHaveLength(0);
  });
});

describe('Roadkill Rodney: "Whenever ~ deals combat damage to a player, create a Mutagen token."', () => {
  test('creates one for each combat damage event to a player, in a game of three', () => {
    const rodney = parsed(
      'SYNTHETIC Rodney',
      'Creature — Mutant Ninja Rat',
      'Whenever ~ deals combat damage to a player, create a Mutagen token.',
      { manaCost: '{2}{B}', power: '2', toughness: '2' },
    );
    const g = scenario({ seats: 3 })
      .define(rodney)
      .seat(0)
      .battlefield(rodney.name)
      .library('Swamp', { count: 5 })
      .seat(1)
      .library('Swamp', { count: 5 })
      .seat(2)
      .library('Swamp', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(rodney.name, { player: 2 });
    g.advanceTo('postcombatMain');
    g.expect.life(2, 38);
    expect(mutagens(g.state, 0)).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('Donatello, the Brains: "If one or more tokens would be created under your control, those tokens plus a Mutagen token are created instead."', () => {
  const donatello = parsed(
    'SYNTHETIC Donatello',
    'Legendary Creature — Mutant Ninja Turtle',
    'If one or more tokens would be created under your control, those tokens plus a Mutagen token are created instead.',
    { manaCost: '{2}{U}', power: '2', toughness: '4' },
  );
  const feast = parsed('SYNTHETIC Feast', 'Sorcery', 'Create two Food tokens.', {
    manaCost: '{G}',
  });
  const board = (seats: number, donatelloSeat: number) => {
    let b = scenario({ seats }).define(donatello).define(feast);
    for (let seat = 0; seat < seats; seat += 1) {
      b = b.seat(seat).library('Forest', { count: 5 });
      if (seat === 0) b = b.hand(feast.name).battlefield('Forest');
      if (seat === donatelloSeat) b = b.battlefield(donatello.name);
    }
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('is a replacement effect of tokens that reads', () => {
    expect(validateCard(donatello)).toEqual([]);
    expect(donatello.faces[0]?.abilities).toMatchObject([
      { kind: 'replacement', replacement: { kind: 'tokensInstead', mode: 'plusOne' } },
    ]);
  });

  test('two Food tokens become two Food tokens and one Mutagen token, once for the whole creation', () => {
    const g = board(2, 0);
    g.act(0).cast(feast.name, { pay: true });
    g.passAll();
    expect(tokensNamed(g.state, 'Food')).toHaveLength(2);
    expect(mutagens(g.state, 0)).toHaveLength(1);
    g.expect.invariants();
  });

  test('a token an opponent creates is not changed, and three seats work', () => {
    const g = board(3, 2);
    g.act(0).cast(feast.name, { pay: true });
    g.passAll();
    expect(tokensNamed(g.state, 'Food')).toHaveLength(2);
    expect(mutagens(g.state)).toHaveLength(0);
  });

  test('what the instruction said about the tokens applies to the Mutagen token too (the ruling of 2026-01-27): tapped tokens, a tapped Mutagen', () => {
    const tapped = parsed('SYNTHETIC Tapped Feast', 'Sorcery', 'Create a tapped Treasure token.', {
      manaCost: '{G}',
    });
    const g = scenario()
      .define(donatello)
      .define(tapped)
      .seat(0)
      .hand(tapped.name)
      .battlefield('Forest', donatello.name)
      .library('Forest', { count: 5 })
      .seat(1)
      .library('Forest', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(tapped.name, { pay: true });
    g.passAll();
    g.expect.tapped('Treasure', true);
    g.expect.tapped('Mutagen', true);
  });

  test('the Mutagen token itself does not trigger another one (the replacement applies once)', () => {
    const maker = parsed('SYNTHETIC Mutagen Maker B', 'Sorcery', 'Create a Mutagen token.', {
      manaCost: '{G}',
    });
    const g = scenario()
      .define(donatello)
      .define(maker)
      .seat(0)
      .hand(maker.name)
      .battlefield('Forest', donatello.name)
      .library('Forest', { count: 5 })
      .seat(1)
      .library('Forest', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(maker.name, { pay: true });
    g.passAll();
    expect(mutagens(g.state, 0)).toHaveLength(2);
  });
});

describe('Shellshock: "For each opponent, choose up to one target creature that player controls. ~ deals X damage to each of those creatures. You create a Mutagen token for each creature dealt damage this way."', () => {
  const card = imported.definition;

  test('the real card reads as supported and is valid', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(card as CardDefinition)).toEqual([]);
    expect(card.faces[0]?.spell?.targets).toMatchObject([{ onePerOpponent: true }]);
  });

  const board = (seats: number, perSeat: Record<number, readonly string[]>): ScenarioGame => {
    let b = scenario({ seats }).define(card);
    for (let seat = 0; seat < seats; seat += 1) {
      b = b.seat(seat).library('Mountain', { count: 5 });
      if (seat === 0) b = b.hand('Shellshock').battlefield('Mountain', 'Mountain', 'Mountain');
      else b = b.battlefield(...(perSeat[seat] ?? []));
    }
    return b.at('precombatMain', { active: 0 }).build();
  };
  const bear = (seat: number) => ({ name: BEARS, seat, zone: 'battlefield' as const });

  test('one opponent: X damage to the creature, one Mutagen token for you', () => {
    const g = board(2, { 1: [BEARS] });
    g.act(0).cast('Shellshock', { x: 2, targets: [bear(1)], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    expect(mutagens(g.state, 0)).toHaveLength(1);
    g.expect.invariants();
  });

  test('four players: a creature of each of three opponents, one Mutagen token for each', () => {
    const g = board(4, { 1: [BEARS], 2: [BEARS], 3: [BEARS] });
    g.act(0).cast('Shellshock', { x: 2, targets: [bear(1), bear(2), bear(3)], pay: true });
    g.passAll();
    for (const seat of [1, 2, 3]) g.expect.zone(BEARS, 'graveyard', { seat });
    expect(mutagens(g.state, 0)).toHaveLength(3);
    g.expect.invariants();
  });

  test('three players, only one opponent chosen: one Mutagen token and the other creature is untouched', () => {
    const g = board(3, { 1: [BEARS], 2: [BEARS] });
    g.act(0).cast('Shellshock', { x: 1, targets: [bear(2)], pay: true });
    g.passAll();
    g.expect.damage({ name: BEARS, seat: 2, zone: 'battlefield' }, 1);
    g.expect.damage({ name: BEARS, seat: 1, zone: 'battlefield' }, 0);
    expect(mutagens(g.state, 0)).toHaveLength(1);
  });

  test('no target chosen: nothing is damaged and no token is made', () => {
    const g = board(2, { 1: [BEARS] });
    g.act(0).cast('Shellshock', { x: 2, targets: [], pay: true });
    g.passAll();
    expect(mutagens(g.state)).toHaveLength(0);
  });
});

describe('the grammar', () => {
  test('"for each creature dealt damage this way" needs a damage instruction before it', () => {
    expect(
      read('You create a Mutagen token for each creature dealt damage this way.').unparsed,
    ).not.toEqual([]);
  });

  test('"For each opponent, choose up to one target creature that player controls. ~ deals 3 damage to each of those creatures." reads on its own', () => {
    readAll(
      'For each opponent, choose up to one target creature that player controls. ~ deals 3 damage to each of those creatures.',
    );
  });

  test.each([
    'For each opponent, choose one target creature that player controls. ~ deals 3 damage to each of those creatures.',
    'For each opponent, choose up to one target creature that player controls. ~ deals 3 damage to each of those players.',
  ])('%s is not read', (text) => {
    expect(read(text).unparsed).not.toEqual([]);
  });
});
