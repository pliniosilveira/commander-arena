// The Evasive Maneuvers deck (issue 218): the REAL Oracle text of Djinn of Infinite Deceits, Rubinia Soulsinger and Flickerform (golden.jsonl) goes through the grammar with
// no override and is played through applyAction. Pins: CR 701.12b (exchange), 602.5b (activation restriction), 506.1, 611.2b ("for as long as" ending before it begins),
// 603.7c (delayed triggered ability), 303.4f and 303.4g (an Aura returning attached), 111.8 (a token is gone).
import { readFileSync } from 'node:fs';
import { type CardDefinition, syntheticCard, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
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

const DJINN = 'Djinn of Infinite Deceits';
const RUBINIA = 'Rubinia Soulsinger';
const FORM = 'Flickerform';
const djinn = real(DJINN);
const rubinia = real(RUBINIA);
const form = real(FORM);
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';

test('the real cards are valid', () => {
  for (const card of [djinn, rubinia, form]) expect(validateCard(card)).toEqual([]);
});

describe(DJINN, () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(djinn)
      .seat(0)
      .library('Plains', { count: 8 })
      .battlefield(DJINN)
      .seat(1)
      .library('Plains', { count: 8 })
      .battlefield(BEARS)
      .seat(2)
      .library('Plains', { count: 8 })
      .battlefield(ANGEL)
      .at('precombatMain')
      .build();

  test('two creatures of two opponents change controllers; neither target is yours', () => {
    const g = board();
    g.act(0).activate(DJINN, {
      targets: [
        { name: BEARS, seat: 1 },
        { name: ANGEL, seat: 2 },
      ],
    });
    g.passAll();
    expect(g.view(0).battlefield.find((p) => p.name === BEARS)?.controller).toBe(2);
    expect(g.view(0).battlefield.find((p) => p.name === ANGEL)?.controller).toBe(1);
    g.expect.invariants();
  });

  test('it cannot be activated during combat', () => {
    const g = board();
    const ways = () => g.legalActions(0).filter((a) => a.kind === 'activate').length;
    expect(ways()).toBeGreaterThan(0);
    g.advanceTo('beginningOfCombat');
    expect(ways()).toBe(0);
    g.advanceTo('declareAttackers');
    expect(ways()).toBe(0);
    g.advanceTo('postcombatMain');
    expect(ways()).toBeGreaterThan(0);
  });
});

describe(RUBINIA, () => {
  test('takes a creature while it stays tapped, and gives it back as it untaps', () => {
    const g = scenario({ seats: 3 })
      .define(rubinia)
      .seat(0)
      .library('Plains', { count: 8 })
      .battlefield(RUBINIA)
      .seat(1)
      .library('Plains', { count: 8 })
      .seat(2)
      .library('Plains', { count: 8 })
      .battlefield(BEARS)
      .at('precombatMain')
      .build();
    g.act(0).activate(RUBINIA, { targets: [{ name: BEARS, seat: 2 }] });
    g.passAll();
    expect(g.view(0).battlefield.find((p) => p.name === BEARS)?.controller).toBe(0);
    g.expect.invariants();
    const rubiniaId = g.id(RUBINIA);
    expect(g.state.objects[rubiniaId]?.tapped).toBe(true);
    g.advanceTo('untap', { turn: 4 });
    // The controller's untap step: let it untap, and the creature goes back.
    g.act(0).choose({ kind: 'choosePermanents', objects: [rubiniaId] });
    g.advanceTo('upkeep');
    expect(g.view(0).battlefield.find((p) => p.name === BEARS)?.controller).toBe(2);
  });
});

const MIGHT = 'SYNTHETIC Might Aura';

describe(FORM, () => {
  const board = () => {
    const b = scenario({ seats: 3 })
      .define(form)
      .define(syntheticCard(MIGHT))
      .seat(0)
      .library('Plains', { count: 8 })
      .battlefield('Plains', { count: 4 })
      .battlefield(FORM, { attachedTo: BEARS })
      .seat(1)
      .library('Plains', { count: 8 })
      .battlefield(BEARS, { counters: { '+1/+1': 2 } })
      .battlefield(MIGHT, { attachedTo: BEARS })
      .seat(2)
      .library('Plains', { count: 8 })
      .at('precombatMain');
    return b.build();
  };
  const on = (g: ReturnType<typeof board>, name: string) => g.find({ name, zone: 'battlefield' });

  test('the creature and its Auras are exiled, then return at the next end step', () => {
    const g = board();
    g.act(0).activate(FORM, { pay: true });
    g.passAll();
    for (const name of [BEARS, FORM, MIGHT]) {
      expect(g.find({ name, zone: 'exile' })).toHaveLength(1);
    }
    g.advanceTo('end');
    g.passAll();
    const [bears] = on(g, BEARS);
    expect(bears?.owner).toBe(1);
    expect(bears?.counters['+1/+1'] ?? 0).toBe(0);
    for (const [name, owner] of [
      [FORM, 0],
      [MIGHT, 1],
    ] as const) {
      expect(on(g, name)[0]?.attachedTo).toBe(bears?.id);
      expect(on(g, name)[0]?.owner).toBe(owner);
    }
    g.expect.invariants();
  });
});
