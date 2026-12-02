// The Creative Energy deck (issue 114), group E: the REAL Oracle text of each card (the corpus's golden.jsonl, taken from the issue) goes through the grammar as a card with no
// override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. Tables of 3 seats.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Island');

describe('Cayth, Famed Mechanist: "Other nontoken creatures you control have fabricate 1." (CR 702.123a, 613.1f)', () => {
  const cayth = real('Cayth, Famed Mechanist');
  const board = () =>
    scenario({ seats: 3 })
      .define(cayth)
      .seat(0)
      .library(...LIBRARY)
      .hand(BEARS)
      .battlefield(cayth.name, 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid and the grant is a static fabricate 1 of the other nontoken creatures you control', () => {
    expect(validateCard(cayth)).toEqual([]);
    const face = cayth.faces[0];
    expect(face?.abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: {
          kind: 'filter',
          filter: { types: ['creature'], token: false, controller: 'you' },
          other: true,
        },
        keyword: { kind: 'fabricate', count: 1 },
      },
    });
  });

  test("a creature you cast triggers fabricate; an opponent's creature has no fabricate", () => {
    const g = board();
    const theirs = g.view(1).battlefield.find((o) => o.name === BEARS);
    expect(theirs?.keywords ?? []).not.toContain('fabricate');
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.passAll();
    g.expect.zone('Servo', 'battlefield', { count: 1 });
  });

  test('Cayth entering triggers only its printed fabricate 1 ("other")', () => {
    const g = scenario({ seats: 3 })
      .define(cayth)
      .seat(0)
      .library(...LIBRARY)
      .hand(cayth.name)
      .battlefield('Island', 'Mountain', 'Plains', 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(cayth.name, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.counters(cayth.name, { '+1/+1': 1 });
  });
});

describe("Akroma's Will: choose one, or both with a commander; protection from each color (CR 700.2, 702.16a, 105.1)", () => {
  const will = real("Akroma's Will");
  const BOLT = 'Lightning Bolt';
  const start = (commander: boolean) => {
    const base = scenario({ seats: 3 })
      .define(will)
      .seat(0)
      .library(...LIBRARY)
      .hand(will.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains')
      .battlefield(BEARS, { label: 'mine' });
    return (commander ? base.battlefield('Isamaru, Hound of Konda', { commander: true }) : base)
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .battlefield(BEARS, { label: 'theirs' })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
  };

  test('the card is valid; protection from each color is protection from the five colors', () => {
    expect(validateCard(will)).toEqual([]);
    expect(JSON.stringify(will.faces[0]?.spell)).toContain(
      '"keyword":{"kind":"protection","from":"color","colors":["W","U","B","R","G"]}',
    );
  });

  test('without a commander only one mode can be chosen', () => {
    const g = start(false);
    g.act(0).cast(will.name);
    expect(g.state.pending).toMatchObject({ kind: 'chooseModes', min: 1, max: 1 });
  });

  test('with a commander both modes: your creatures gain the six keywords, the opponent’s creature none', () => {
    const g = start(true);
    g.act(0).cast(will.name);
    expect(g.state.pending).toMatchObject({ kind: 'chooseModes', min: 1, max: 2 });
    g.act(0).chooseModes(0, 1);
    g.act(0).payAuto();
    g.passAll();
    g.expect.derived('mine', {
      keywords: ['flying', 'vigilance', 'doubleStrike', 'lifelink', 'indestructible', 'protection'],
    });
    const theirs = g.view(1).battlefield.find((o) => o.id === g.id('theirs'));
    expect(theirs?.keywords ?? []).toEqual([]);
  });

  test('in response to a Bolt, the second mode fizzles it: the creature has protection from red', () => {
    const g = start(false);
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: ['mine'], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(will.name, { modes: [1], pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'graveyard', { seat: 1 });
    g.expect.damage('mine', 0);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the first mode alone saves nothing from the Bolt', () => {
    const g = start(false);
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: ['mine'], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(will.name, { modes: [0], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });
});

describe('Coalition Relic: remove all charge counters, then one mana of any color for each removed (CR 122.1, 608.2c, 106.1b)', () => {
  const relic = real('Coalition Relic');
  const start = (counters: Record<string, number>) =>
    scenario({ seats: 3 })
      .define(relic)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(relic.name, { counters })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('draw', { active: 0 })
      .build();

  test('the card is valid; the trigger removes only charge counters and repeats a choice of the five colors', () => {
    expect(validateCard(relic)).toEqual([]);
    const text = JSON.stringify(relic.faces[0]?.abilities);
    expect(text).toContain(
      '{"kind":"removeAllCounters","objects":{"kind":"this"},"counter":"charge"}',
    );
    expect(text).toContain(
      '"kind":"chooseOne","times":{"kind":"thisWay","what":"countersRemoved"}',
    );
  });

  test('two charge counters: two mana, each of a color chosen on its own (the ruling)', () => {
    const g = start({ charge: 2 });
    g.passAll();
    g.passAll();
    g.act(0).chooseOption('{W}');
    g.act(0).chooseOption('{U}');
    g.expect.counters(relic.name, {});
    expect(g.state.seats[0]?.manaPool.map((m) => m.color).sort()).toEqual(['U', 'W']);
  });

  test('with no charge counter the trigger adds nothing', () => {
    const g = start({});
    g.passAll();
    g.passAll();
    expect(g.state.seats[0]?.manaPool).toEqual([]);
  });

  test('"{T}: Put a charge counter on this artifact." stores the mana for the next turn', () => {
    const g = start({});
    g.passAll();
    g.passAll();
    g.act(0).activate(relic.name, { ability: 1 });
    g.passAll();
    g.expect.counters(relic.name, { charge: 1 });
  });
});

describe('"for each <kind> counter removed this way" reads only a removal of that kind (issue 114)', () => {
  const status = (text: string) =>
    parseOnly(
      syntheticCard({ name: 'SYNTHETIC Counter Reader', typeLine: 'Artifact', oracleText: text }),
    ).support.status;

  test.each([
    'At the beginning of your upkeep, remove all counters from SYNTHETIC Counter Reader. Add one mana of any color for each charge counter removed this way.',
    'At the beginning of your upkeep, remove all +1/+1 counters from SYNTHETIC Counter Reader. Draw a card for each charge counter removed this way.',
  ])('refused: %s', (text) => {
    expect(status(text)).toBe('unsupported');
  });

  test('read: the same kind, and "for each counter" after a removal of one kind', () => {
    expect(
      status(
        'At the beginning of your upkeep, remove all charge counters from SYNTHETIC Counter Reader. Draw a card for each charge counter removed this way.',
      ),
    ).toBe('supported');
    expect(
      status(
        'At the beginning of your upkeep, remove all charge counters from SYNTHETIC Counter Reader. Draw a card for each counter removed this way.',
      ),
    ).toBe('supported');
  });
});

describe('Hourglass of the Lost: "{T}, Remove X time counters from ~ and exile it: Return each nonland permanent card with mana value X ..." (CR 107.3a, 602.2b, 118.3, 202.3e)', () => {
  const hourglass = real('Hourglass of the Lost');
  // SYNTHETIC cards: a land that is also an artifact, an artifact creature of mana value 0, and a creature with {X} in its mana cost.
  const ARTIFACT_LAND = parsed('SYNTHETIC Artifact Land', 'Artifact Land', '', { manaCost: '' });
  const THOPTER = parsed('SYNTHETIC Zero Thopter', 'Artifact Creature — Thopter', 'Flying', {
    manaCost: '{0}',
    power: '1',
    toughness: '1',
  });
  const X_BEAST = parsed('SYNTHETIC X Beast', 'Creature — Beast', '', {
    manaCost: '{X}{G}',
    power: '2',
    toughness: '2',
  });
  const start = (time: number, step: 'precombatMain' | 'upkeep' = 'precombatMain') =>
    scenario({ seats: 3 })
      .define(hourglass)
      .define(ARTIFACT_LAND)
      .define(THOPTER)
      .define(X_BEAST)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(hourglass.name, { counters: time === 0 ? {} : { time } })
      .graveyard(BEARS, THOPTER.name, ARTIFACT_LAND.name, X_BEAST.name, 'Lightning Bolt', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .graveyard('Serra Angel')
      .seat(2)
      .library(...LIBRARY)
      .at(step, { active: 0 })
      .build();

  test('the card is valid; the cost is {T}, X time counters and exiling it, the filter leaves lands out', () => {
    expect(validateCard(hourglass)).toEqual([]);
    const text = JSON.stringify(hourglass.faces[0]?.abilities);
    expect(text).toContain(
      '[{"kind":"tap"},{"kind":"removeCounters","counter":"time","count":1,"countX":true},{"kind":"exileThis"}]',
    );
    expect(text).toContain('"notTypes":["land"]');
    expect(text).toContain('"manaValueX":true');
  });

  test('X = 2: the Bears come back, the rest stays; the Hourglass is exiled with its counters gone', () => {
    const g = start(3);
    g.act(0).activate(hourglass.name, { x: 2 });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(THOPTER.name, 'graveyard', { seat: 0 });
    g.expect.zone(hourglass.name, 'exile', { seat: 0 });
    g.expect.zone('Serra Angel', 'graveyard', { seat: 1 });
  });

  test('X = 0: the artifact creature of mana value 0 comes back, the artifact land does not (nonland)', () => {
    const g = start(1);
    g.act(0).activate(hourglass.name, { x: 0 });
    g.passAll();
    g.expect.zone(THOPTER.name, 'battlefield', { seat: 0 });
    g.expect.zone(ARTIFACT_LAND.name, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });

  test('X = 1 returns the card with {X} in its mana cost: X is 0 in a graveyard (the ruling, CR 202.3e)', () => {
    const g = start(1);
    g.act(0).activate(hourglass.name, { x: 1 });
    g.passAll();
    g.expect.zone(X_BEAST.name, 'battlefield', { seat: 0 });
  });

  test('X can be no more than the time counters on it (CR 118.3)', () => {
    const g = start(1);
    expect(() => g.act(0).activate(hourglass.name, { x: 2 })).toThrow();
  });

  test('activate only as a sorcery', () => {
    const g = start(3, 'upkeep');
    expect(() => g.act(0).activate(hourglass.name, { x: 2 })).toThrow();
  });

  test('"{T}: Add {W}. Put a time counter on this artifact."', () => {
    const g = start(0);
    g.act(0).tapForMana(hourglass.name);
    g.expect.counters(hourglass.name, { time: 1 });
    expect(g.state.seats[0]?.manaPool.map((m) => m.color)).toEqual(['W']);
  });
});
