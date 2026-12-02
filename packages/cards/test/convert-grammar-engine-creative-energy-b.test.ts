// The Creative Energy deck (issue 114), group B: paying a chosen amount of energy. REAL cards of the golden corpus read through the grammar only (no override), defined in an engine
// scenario and played through applyAction on three and four seats: Sphinx of the Revelation ("{W}{U}{U}, {T}, Pay X {E}: Draw X cards.", CR 107.3a, 107.14, 118.3, 602.2b) and
// Localized Destruction ("You get {E}, then you may pay one or more {E}. If you do, each creature you control with power equal to the amount of {E} paid this way gains indestructible
// until end of turn. Destroy all creatures.", CR 107.3f, 107.14, 208.1, 608.2c, 611.2c, 702.12b) and Jolted Awake ("Choose up to one target artifact or creature card in your graveyard. You
// get {E}{E}. Then you may pay an amount of {E} equal to that card's mana value. If you do, return it from your graveyard to the battlefield.", CR 115.1, 107.14, 118.3, 118.5, 608.2c).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const SPHINX = real('Sphinx of the Revelation');
const RUIN = real('Localized Destruction');
const JOLT = real('Jolted Awake');
const BEARS = 'Grizzly Bears'; // 2/2
const ANGEL = 'Serra Angel'; // 4/4
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test.each([SPHINX, RUIN, JOLT])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Sphinx of the Revelation: "Pay X {E}" is the energy cost with countX, and the draw reads X', () => {
    const activated = SPHINX.card.definition.faces[0]?.abilities.find(
      (a) => a.kind === 'activated',
    );
    expect(activated).toEqual({
      kind: 'activated',
      cost: [
        { kind: 'mana', symbols: ['W', 'U', 'U'] },
        { kind: 'tap' },
        { kind: 'energy', count: 1, countX: true },
      ],
      effect: { kind: 'draw', player: { kind: 'you' }, count: { kind: 'x' } },
    });
  });

  test('Localized Destruction: the energy, the offer whose follow-up reads powerX, then the destruction', () => {
    expect(RUIN.card.definition.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'gainEnergy', player: { kind: 'you' }, amount: 1 },
        {
          kind: 'payAnyAmount',
          symbol: 'E',
          ifPaid: {
            kind: 'grantKeyword',
            objects: {
              kind: 'each',
              filter: { zone: 'battlefield', types: ['creature'], controller: 'you', powerX: true },
            },
            keyword: { kind: 'indestructible' },
            duration: 'untilEndOfTurn',
          },
        },
        {
          kind: 'destroy',
          objects: { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
    });
  });

  test('Jolted Awake: up to one graveyard target, two energy, then the offer of its mana value in energy that returns it; and cycling', () => {
    const face = JOLT.card.definition.faces[0];
    expect(face?.spell).toEqual({
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'graveyard',
              controller: 'you',
              anyOf: [{ types: ['artifact'] }, { types: ['creature'] }],
            },
          },
          min: 0,
          max: 1,
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'gainEnergy', player: { kind: 'you' }, amount: 2 },
          {
            kind: 'mayPay',
            cost: [
              {
                kind: 'energyAmount',
                amount: { kind: 'manaValueOf', of: { kind: 'target', id: 't1' } },
              },
            ],
            effect: {
              kind: 'moveToZone',
              objects: { kind: 'target', id: 't1' },
              to: 'battlefield',
              controller: 'you',
            },
          },
        ],
      },
    });
    expect(face?.abilities).toContainEqual(
      expect.objectContaining({
        kind: 'keyword',
        keyword: expect.objectContaining({ kind: 'cycling' }),
      }),
    );
  });

  test.each([
    // "Return it from your graveyard" of a permanent target, and two cards chosen, are not read.
    "Choose target creature. You get {E}{E}. Then you may pay an amount of {E} equal to that creature's mana value. If you do, return it from your graveyard to the battlefield.",
    "Choose two target creature cards in your graveyard. You get {E}{E}. Then you may pay an amount of {E} equal to that card's mana value. If you do, return it from your graveyard to the battlefield.",
  ])('still refused: %s', (text) => {
    const card = parseOnly(
      syntheticCard({ name: 'SYNTHETIC Near Miss', typeLine: 'Sorcery', oracleText: text }),
    );
    expect(card.support.status).toBe('unsupported');
  });

  test.each([
    // Without the offer before it there is no amount paid to read.
    'Each creature you control with power equal to the amount of {E} paid this way gains indestructible until end of turn.',
    'You may pay one or more {E}. If you do, each creature you control with mana value equal to the amount of {E} paid this way gains indestructible until end of turn.',
  ])('still refused: %s', (text) => {
    const card = parseOnly(
      syntheticCard({ name: 'SYNTHETIC Near Miss', typeLine: 'Sorcery', oracleText: text }),
    );
    expect(card.support.status).toBe('unsupported');
  });

  test.each([
    // Two counters for each X, a mana ability and an offer that pays X energy are not read.
    'Pay X {E}{E}: Draw X cards.',
    '{T}, Pay X {E}: Add X mana of any one color.',
    'At the beginning of your upkeep, you may pay X {E}. If you do, draw X cards.',
  ])('still refused: %s', (text) => {
    const card = parseOnly(
      syntheticCard({ name: 'SYNTHETIC Near Miss', typeLine: 'Artifact', oracleText: text }),
    );
    expect(card.support.status).toBe('unsupported');
  });
});

describe('Sphinx of the Revelation (CR 107.3a, 107.14, 118.3, 602.2b)', () => {
  const table = (energy: number, seats: 3 | 4) => {
    let b = scenario({ seats })
      .define(SPHINX.card.definition)
      .seat(0)
      .library(...FILLER)
      .energy(energy)
      .battlefield(SPHINX.golden.name, 'Plains', 'Island', 'Island');
    for (let s = 1; s < seats; s++) b = b.seat(s).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('four seats: X is offered up to the energy, X = 3 pays three energy and draws three cards', () => {
    const g = table(4, 4);
    g.act(0).activate(SPHINX.golden.name, { pay: true });
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', min: 0, max: 4 });
    g.act(0).chooseX(3);
    g.act(0).payAuto();
    g.passAll();
    g.expect.energy(0, 1);
    g.expect.handSize(0, 3);
  });

  test('three seats: an X above the energy is refused (CR 118.3), and X = 0 pays none and draws nothing', () => {
    const g = table(1, 3);
    expect(() => g.act(0).activate(SPHINX.golden.name, { x: 2, pay: true })).toThrow();
    const h = table(1, 3);
    h.act(0).activate(SPHINX.golden.name, { x: 0, pay: true });
    h.passAll();
    h.expect.energy(0, 1);
    h.expect.handSize(0, 0);
  });

  test('lifelink damage to an opponent gains that much life, and so that many energy', () => {
    const g = table(0, 4);
    g.advanceTo('declareAttackers');
    g.act(0).attack(SPHINX.golden.name, { player: 2 });
    g.advanceTo('postcombatMain');
    g.expect.life(2, 36);
    g.expect.energy(0, 4);
  });
});

describe('Localized Destruction (CR 107.3f, 107.14, 208.1, 608.2c, 611.2c)', () => {
  const table = (energy: number, seats: 3 | 4) => {
    let b = scenario({ seats })
      .define(RUIN.card.definition)
      .seat(0)
      .library(...FILLER)
      .energy(energy)
      .hand(RUIN.golden.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', BEARS, ANGEL);
    for (let s = 1; s < seats; s++)
      b = b
        .seat(s)
        .library(...FILLER)
        .battlefield(BEARS, ANGEL);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const cast = (g: ReturnType<typeof table>) => {
    g.act(0).cast(RUIN.golden.name, { pay: true });
    g.passAll();
  };

  test('four seats: the {E} is got before the offer; paying 4 keeps only my 4-power creature', () => {
    const g = table(3, 4);
    cast(g);
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', purpose: 'payAnyAmount', max: 4 });
    g.act(0).chooseX(4);
    g.expect.energy(0, 0);
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    for (const seat of [1, 2, 3] as const) {
      g.expect.zone(ANGEL, 'graveyard', { seat });
      g.expect.zone(BEARS, 'graveyard', { seat });
    }
  });

  test('three seats: paying 2 keeps my 2-power creature; paying none keeps the energy and saves nothing', () => {
    const g = table(1, 3);
    cast(g);
    g.act(0).chooseX(2);
    g.expect.energy(0, 0);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    const h = table(1, 3);
    cast(h);
    h.act(0).chooseX(0);
    h.expect.energy(0, 2);
    h.expect.zone(BEARS, 'graveyard', { seat: 0 });
    h.expect.zone(ANGEL, 'graveyard', { seat: 0 });
  });
});

describe('Jolted Awake (CR 115.1, 107.14, 118.3, 118.5, 608.2c)', () => {
  // SYNTHETIC cards: an artifact creature of mana value 0, and a creature with {X} in its mana cost (X is 0 in a graveyard, the ruling: mana value 1).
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
  const table = (energy: number, graveyard: readonly string[], seats: 3 | 4) => {
    let b = scenario({ seats })
      .define(JOLT.card.definition)
      .define(THOPTER)
      .define(X_BEAST)
      .seat(0)
      .library(...FILLER)
      .energy(energy)
      .hand(JOLT.golden.name)
      .graveyard(...graveyard)
      .battlefield('Plains', 'Plains', 'Plains');
    for (let s = 1; s < seats; s++)
      b = b
        .seat(s)
        .library(...FILLER)
        .graveyard(BEARS);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('four seats: two energy pay the mana value 2 of my Grizzly Bears, which returns under my control', () => {
    const g = table(0, [BEARS], 4);
    g.act(0).cast(JOLT.golden.name, { pay: true, targets: [{ name: BEARS, seat: 0 }] });
    g.passAll();
    g.expect.energy(0, 2);
    expect(g.state.pending).toMatchObject({ kind: 'confirmOptional' });
    g.act(0).accept();
    g.expect.energy(0, 0);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('three seats: too little energy for Serra Angel (mana value 5) is no offer; declining the Bears keeps the energy', () => {
    const g = table(2, [ANGEL], 3);
    g.act(0).cast(JOLT.golden.name, { pay: true, targets: [{ name: ANGEL, seat: 0 }] });
    g.passAll();
    g.expect.energy(0, 4);
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
    const h = table(0, [BEARS], 3);
    h.act(0).cast(JOLT.golden.name, { pay: true, targets: [{ name: BEARS, seat: 0 }] });
    h.passAll();
    h.act(0).decline();
    h.expect.energy(0, 2);
    h.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });

  test('a card with mana value 0 returns for no energy (CR 118.5); one with {X} costs its mana value with X = 0', () => {
    const g = table(0, [THOPTER.name], 3);
    g.act(0).cast(JOLT.golden.name, { pay: true, targets: [THOPTER.name] });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'confirmOptional' });
    g.act(0).accept();
    g.expect.energy(0, 2);
    g.expect.zone(THOPTER.name, 'battlefield', { seat: 0 });
    const h = table(0, [X_BEAST.name], 4);
    h.act(0).cast(JOLT.golden.name, { pay: true, targets: [X_BEAST.name] });
    h.passAll();
    h.act(0).accept();
    h.expect.energy(0, 1);
    h.expect.zone(X_BEAST.name, 'battlefield', { seat: 0 });
  });

  test("an opponent's graveyard card is not a legal target", () => {
    const g = table(0, [], 3);
    expect(() =>
      g.act(0).cast(JOLT.golden.name, { pay: true, targets: [{ name: BEARS, seat: 1 }] }),
    ).toThrow();
  });
});
