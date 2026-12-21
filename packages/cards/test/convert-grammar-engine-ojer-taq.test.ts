// Ojer Taq, Deepest Foundation // Temple of Civilization (top-1000 group 5): "If one or more creature tokens would be created under your control, three times that many of those
// tokens are created instead." and "When ~ dies, return it to the battlefield tapped and transformed under its owner's control.", read through the grammar only (never a fixture)
// and played in an engine scenario through applyAction. The names start with "SYNTHETIC"; the lines are the Oracle text of the golden corpus.
// Pins: CR 614.1a and CR 614.5 (a replacement effect applies once to an event: with a doubler the result is six times as much, in any order), CR 111.2 (the player who creates the
// tokens owns them: "under your control"), CR 700.4 (dies), CR 712.14a (a card that is returned transformed enters with its back face up), CR 400.7 (it is a new object).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const FRONT = 'SYNTHETIC Deepest Foundation';
const BACK = 'SYNTHETIC Temple of Origin';
const TRIPLE =
  'If one or more creature tokens would be created under your control, three times that many of those tokens are created instead.';
const DIES = `When ~ dies, return it to the battlefield tapped and transformed under its owner's control.`;

const card = (front: string): GoldenCard =>
  ({
    oracleId: null,
    name: `${FRONT} // ${BACK}`,
    layout: 'transform',
    colorIdentity: ['W'],
    edhrecRank: null,
    faces: [
      {
        name: FRONT,
        manaCost: '{4}{W}{W}',
        typeLine: 'Legendary Creature — God',
        oracleText: `Vigilance\n${front}`.replaceAll('~', FRONT),
        power: '6',
        toughness: '6',
        loyalty: null,
        defense: null,
        colors: ['W'],
      },
      {
        name: BACK,
        manaCost: '',
        typeLine: 'Land',
        oracleText:
          '(Transforms from SYNTHETIC Deepest Foundation.)\n{T}: Add {W}.\n{2}{W}, {T}: Transform this land. Activate only if you attacked with three or more creatures this turn and only as a sorcery.',
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        colors: [],
      },
    ],
    source: 'engine-fixture',
  }) as GoldenCard;

const OJER_IMPORT = importCard(fromGoldenCard(card(`${TRIPLE}\n${DIES}`)), undefined, NO_OVERRIDES);
const OJER = OJER_IMPORT.definition;

const SOLDIER = parsed(
  'SYNTHETIC Parsed Muster',
  'Sorcery',
  'Create a 1/1 white Soldier creature token.',
  { manaCost: '{W}', colors: ['W'] },
);
const TWO_SOLDIERS = parsed(
  'SYNTHETIC Parsed Muster Two',
  'Sorcery',
  'Create two 1/1 white Soldier creature tokens.',
  { manaCost: '{W}', colors: ['W'] },
);
const TREASURE = parsed('SYNTHETIC Parsed Gold', 'Sorcery', 'Create a Treasure token.', {
  manaCost: '{W}',
  colors: ['W'],
});
const SERVO = parsed(
  'SYNTHETIC Parsed Servo',
  'Sorcery',
  'Create a 1/1 colorless Servo artifact creature token.',
  { manaCost: '{W}', colors: ['W'] },
);
const DOUBLER = parsed(
  'SYNTHETIC Parsed Doubler',
  'Enchantment',
  'If one or more tokens would be created under your control, twice that many of those tokens are created instead.',
  { manaCost: '{3}{G}', colors: ['G'] },
);
const TRIPLER = parsed('SYNTHETIC Parsed Tripler', 'Enchantment', TRIPLE, {
  manaCost: '{3}{W}',
  colors: ['W'],
});
const KILL = parsed('SYNTHETIC Parsed Kill', 'Instant', 'Destroy target creature.', {
  manaCost: '{B}',
  colors: ['B'],
});

type Builder = ReturnType<typeof scenario>;

const LIB = Array.from({ length: 8 }, () => 'Plains');
const tokens = (g: ReturnType<Builder['build']>, seat: 0 | 1 | 2, name: string) =>
  g.state.battlefield
    .map((id) => g.state.objects[id])
    .filter((o) => o?.token?.characteristics.name === name && o.controller === seat).length;

/** Three seats; seat 0 controls Ojer Taq (and `extra` permanents) and casts `spells`, seat 1 holds `theirs`. */
const board = (
  spells: readonly string[],
  extra: readonly string[] = [],
  theirs: (b: Builder) => Builder = (b) => b,
  active: 0 | 1 = 0,
) =>
  theirs(
    scenario({ seats: 3 })
      .define(OJER)
      .define(SOLDIER)
      .define(TWO_SOLDIERS)
      .define(TREASURE)
      .define(SERVO)
      .define(DOUBLER)
      .define(KILL)
      .define(TRIPLER)
      .seat(0)
      .library(...LIB)
      .hand(...spells)
      .battlefield('Plains', 'Plains', 'Plains', 'Swamp')
      .battlefield(OJER.name, { label: 'ojer' })
      .battlefield(...extra)
      .seat(1),
  )
    .library(...LIB)
    .seat(2)
    .library(...LIB)
    .at('precombatMain', { active })
    .build();

describe('the card is valid and reads as the Oracle text says', () => {
  test('both faces are supported and valid', () => {
    expect(OJER_IMPORT.support.unparsed).toEqual([]);
    expect(OJER_IMPORT.support.status).toBe('supported');
    expect(validateCard(OJER)).toEqual([]);
  });

  test('the tokens it triples are the creature tokens of its controller', () => {
    expect(OJER.faces[0]?.abilities).toContainEqual({
      kind: 'replacement',
      replacement: {
        kind: 'tokensInstead',
        what: { token: true, types: ['creature'] },
        mode: 'triple',
      },
    });
  });

  test('the death trigger returns the card tapped and transformed under its owner’s control', () => {
    const trigger = JSON.stringify(OJER.faces[0]?.abilities);
    expect(trigger).toContain('"transformed":true');
    expect(trigger).toContain('"tapped":true');
    expect(trigger).toContain('"controller":"owner"');
  });

  test.each([
    TRIPLE.replace('three times', 'four times'),
    TRIPLE.replace('three times', 'twice'),
    TRIPLE.replace('creature tokens', 'tokens'),
    TRIPLE.replace('creature tokens', 'artifact tokens'),
    TRIPLE.replace('under your control', "under an opponent's control"),
    TRIPLE.replace('under your control', 'under their control'),
    TRIPLE.replace(' instead.', '.'),
    DIES.replace("its owner's", 'their'),
    DIES.replace('tapped and transformed', 'transformed and tapped'),
    DIES.replace('tapped and transformed', 'tapped and face down'),
    DIES.replace('When ~ dies', 'When ~ enters'),
    DIES.replace(' under its owner', ' under'),
  ])('a near miss is not read: %s', (line) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Near Ojer',
        manaCost: '{4}{W}{W}',
        typeLine: 'Legendary Creature — God',
        oracleText: line.replaceAll('~', 'SYNTHETIC Near Ojer'),
        power: '6',
        toughness: '6',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('three times the creature tokens (3 seats)', () => {
  test('one creature token becomes three, two become six', () => {
    const g = board([SOLDIER.name, TWO_SOLDIERS.name]);
    g.act(0).cast(SOLDIER.name, { pay: true });
    g.passAll();
    expect(tokens(g, 0, 'Soldier')).toBe(3);
    g.act(0).cast(TWO_SOLDIERS.name, { pay: true });
    g.passAll();
    expect(tokens(g, 0, 'Soldier')).toBe(9);
    g.expect.invariants();
  });

  test('a token that is not a creature is made once', () => {
    const g = board([TREASURE.name]);
    g.act(0).cast(TREASURE.name, { pay: true });
    g.passAll();
    expect(tokens(g, 0, 'Treasure')).toBe(1);
  });

  test('an artifact creature token is a creature token', () => {
    const g = board([SERVO.name]);
    g.act(0).cast(SERVO.name, { pay: true });
    g.passAll();
    expect(tokens(g, 0, 'Servo')).toBe(3);
  });

  test('with a doubler of tokens the count is six, whatever the order (CR 614.5)', () => {
    const g = board([SOLDIER.name], [DOUBLER.name]);
    g.act(0).cast(SOLDIER.name, { pay: true });
    g.passAll();
    expect(tokens(g, 0, 'Soldier')).toBe(6);
  });

  test('two of them make nine times as many', () => {
    const g = board([SOLDIER.name], [TRIPLER.name]);
    g.act(0).cast(SOLDIER.name, { pay: true });
    g.passAll();
    expect(tokens(g, 0, 'Soldier')).toBe(9);
  });

  test('the tokens an opponent creates are not tripled', () => {
    const g = board([], [], (b) => b.hand(SOLDIER.name).battlefield('Plains'), 1);
    g.act(1).cast(SOLDIER.name, { pay: true });
    g.passAll();
    expect(tokens(g, 1, 'Soldier')).toBe(1);
    expect(tokens(g, 0, 'Soldier')).toBe(0);
  });
});

describe('when it dies it comes back transformed (CR 712.14a)', () => {
  test('destroyed by an opponent it returns tapped as the Temple, under its owner’s control', () => {
    const g = board([], [], (b) => b.hand(KILL.name).battlefield('Swamp'), 1);
    g.act(1).cast(KILL.name, { targets: [FRONT], pay: true });
    g.passAll();
    g.expect.zone(BACK, 'battlefield', { seat: 0 });
    g.expect.tapped(BACK);
    g.expect.noObject(FRONT, { zone: 'graveyard' });
    g.expect.invariants();
  });
});
