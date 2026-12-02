// The Creative Energy deck (issue 114), group A: energy replacement effects and the energy paid or lost this turn. REAL cards of the golden corpus read through the grammar only (no
// override), defined in an engine scenario and played through applyAction on four seats: Aether Refinery ("If you would get one or more {E}, you get twice that many {E} instead.",
// CR 107.14, 122.1, 614.1a, 614.5), Izzet Generatorium ("..., you get that many plus one {E} instead." and "{T}: Draw a card. Activate only if you've paid or lost four or more {E}
// this turn.", CR 616.1, 602.5b) and the first ability of Blaster Hulk ("This spell costs {1} less to cast for each {E} you've paid or lost this turn.", CR 601.2f), whose attack
// trigger is not read yet, so the card stays unsupported.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const REFINERY = real('Aether Refinery');
const GENERATORIUM = real('Izzet Generatorium');
const HULK = real('Blaster Hulk');
const SCRIBE = 'SYNTHETIC Energy Scribe'; // Pay {E}{E}: Draw a card.
const FILLER = Array.from({ length: 8 }, () => 'Plains');
const PAID_OR_LOST = { kind: 'energyPaidOrLostThisTurn' } as const;

describe('the cards read', () => {
  test.each([REFINERY, GENERATORIUM])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Aether Refinery: the doubling replacement', () => {
    expect(REFINERY.card.definition.faces[0]?.abilities[0]).toEqual({
      kind: 'replacement',
      replacement: { kind: 'energyGainDouble' },
    });
  });

  test('Izzet Generatorium: the plus-one replacement, and the draw restricted by the energy paid or lost', () => {
    expect(GENERATORIUM.card.definition.faces[0]?.abilities).toEqual([
      { kind: 'replacement', replacement: { kind: 'energyGainBonus', amount: 1 } },
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        activateOnlyIf: {
          kind: 'amountIs',
          amount: PAID_OR_LOST,
          compare: { cmp: 'atLeast', value: 4 },
        },
      },
    ]);
  });

  test('Blaster Hulk: the cost reduction is read; only the attack trigger is left, so the card is unsupported', () => {
    expect(HULK.card.definition.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'costReduction', spells: { kind: 'this' }, amount: PAID_OR_LOST },
    });
    expect(HULK.card.support.status).toBe('unsupported');
    expect(HULK.card.support.unparsed.map((u) => u.text)).toEqual([
      'Whenever ~ attacks, you get {E}{E}, then you may pay eight {E}. When you do, ~ deals 8 damage divided as you choose among up to eight targets.',
    ]);
  });
});

const table = (opts: {
  mine: readonly string[];
  hand?: readonly string[];
  energy?: number;
  theirs?: readonly string[];
  theirEnergy?: number;
  lands?: readonly string[];
}) =>
  scenario({ seats: 4 })
    .define(REFINERY.card.definition)
    .define(GENERATORIUM.card.definition)
    .define(HULK.card.definition)
    .seat(0)
    .energy(opts.energy ?? 0)
    .library(...FILLER)
    .hand(...(opts.hand ?? []))
    .battlefield(...(opts.lands ?? []), ...opts.mine)
    .seat(1)
    .energy(opts.theirEnergy ?? 0)
    .library(...FILLER)
    .battlefield(...(opts.theirs ?? []))
    .seat(2)
    .library(...FILLER)
    .seat(3)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('Aether Refinery (CR 614.1a, 614.5, 107.14)', () => {
  const NAME = REFINERY.golden.name;

  test('its own {T}: the one energy is doubled to two, then two paid make a 2/2 Aetherborn', () => {
    const g = table({ mine: [NAME] });
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', purpose: 'payAnyAmount', max: 2 });
    g.act(0).chooseX(2);
    g.expect.energy(0, 0);
    expect(g.state.turnLog.energyPaidOrLost?.[0]).toBe(2);
    g.expect.pt('Aetherborn', 2, 2);
  });

  test('two Refineries: four times as many (the ruling)', () => {
    const g = table({ mine: [NAME, NAME] });
    g.act(0).activate(`${NAME}[0]`, { pay: true });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', purpose: 'payAnyAmount', max: 4 });
    g.act(0).chooseX(0);
    g.expect.energy(0, 4);
  });

  test("an opponent's Refinery does not double my energy: one Refinery each, two energy for me", () => {
    const g = table({ mine: [NAME], theirs: [NAME] });
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', purpose: 'payAnyAmount', max: 2 });
    g.act(0).chooseX(0);
    g.expect.energy(0, 2);
    g.expect.energy(1, 0);
  });
});

describe('Izzet Generatorium (CR 614.1a, 616.1, 602.5b)', () => {
  const NAME = GENERATORIUM.golden.name;
  const REF = REFINERY.golden.name;

  test('with a Refinery the player chooses the order: adding first gives (1 + 1) x 2 = 4', () => {
    const g = table({ mine: [REF, NAME] });
    g.act(0).activate(REF, { pay: true });
    g.passAll();
    expect(g.state.pending).toMatchObject({
      kind: 'chooseOption',
      seat: 0,
      purpose: 'replacement',
      replacement: { energy: { seat: 0, amount: 1 } },
    });
    const pending = g.state.pending;
    if (pending?.kind !== 'chooseOption') throw new Error('expected the order question');
    g.act(0).chooseOption(pending.options[1] as string);
    g.act(0).chooseX(0);
    g.expect.energy(0, 4);
  });

  test('doubling first gives (1 x 2) + 1 = 3', () => {
    const g = table({ mine: [REF, NAME] });
    g.act(0).activate(REF, { pay: true });
    g.passAll();
    const pending = g.state.pending;
    if (pending?.kind !== 'chooseOption') throw new Error('expected the order question');
    g.act(0).chooseOption(pending.options[0] as string);
    g.act(0).chooseX(0);
    g.expect.energy(0, 3);
  });

  test('the draw: not before four energy are paid this turn, then it is', () => {
    const g = table({ mine: [NAME, SCRIBE], energy: 4 });
    g.expect.illegal(0, { activate: NAME, ability: 1 });
    g.act(0).activate(SCRIBE, { pay: true });
    g.passAll();
    g.expect.illegal(0, { activate: NAME, ability: 1 });
    g.act(0).activate(SCRIBE, { pay: true });
    g.passAll();
    g.expect.legal(0, { activate: NAME, ability: 1 });
    g.act(0).activate(NAME, { ability: 1, pay: true });
    g.passAll();
    g.expect.handSize(0, 3);
  });
});

describe('Blaster Hulk, its cost reduction (CR 601.2f, 107.14)', () => {
  const NAME = HULK.golden.name;
  const LANDS = ['Mountain', 'Mountain', 'Mountain', 'Mountain'];

  test('{6}{R}{R} with four lands: not castable before energy is paid, castable after four are paid', () => {
    const g = table({ mine: [SCRIBE], hand: [NAME], energy: 4, lands: LANDS });
    g.expect.illegal(0, { cast: NAME });
    g.act(0).activate(SCRIBE, { pay: true });
    g.passAll();
    g.act(0).activate(SCRIBE, { pay: true });
    g.passAll();
    g.expect.legal(0, { cast: NAME });
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
  });

  test("energy an opponent paid does not lower it (the energy is the caster's own)", () => {
    const g = table({ mine: [], hand: [NAME], lands: LANDS, theirs: [SCRIBE], theirEnergy: 4 });
    for (let i = 0; i < 2; i += 1) {
      g.act(0).pass();
      g.act(1).activate(SCRIBE, { pay: true });
      g.passAll();
    }
    expect(g.state.turnLog.energyPaidOrLost?.[1]).toBe(4);
    g.expect.pending('priority', 0);
    g.expect.illegal(0, { cast: NAME });
  });
});
