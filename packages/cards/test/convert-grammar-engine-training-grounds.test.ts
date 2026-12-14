// Training Grounds: "Activated abilities of creatures you control cost {2} less to activate. This effect can't reduce the mana in that cost to less than one mana." The REAL card of the
// golden corpus read through the grammar only and played through applyAction. Stand-in creatures are SYNTHETIC (named so).
// Pins: CR 601.2f (the total cost: increases, then reductions, generic mana only, in any order), CR 602.2b (activating follows the casting steps), CR 118.7 (cost reductions),
// CR 107.3a (X is the announced value), CR 603.2 is not involved. Scryfall rulings (research only, not committed): the floor counts the whole total cost, a cost with no generic mana is unchanged.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const GROUNDS = real('Training Grounds');

const creature = (name: string, text: string) =>
  parsed(name, 'Creature — Cleric', text, { manaCost: '{W}', power: '1', toughness: '1' });
const TWO_G = creature('SYNTHETIC Two G Healer', '{2}{G}: You gain 1 life.');
const TWO = creature('SYNTHETIC Two Healer', '{2}: You gain 1 life.');
const NO_GENERIC = creature('SYNTHETIC Green Healer', '{G}: You gain 1 life.');
const X_HEALER = creature('SYNTHETIC X Healer', '{X}: You gain X life.');
const ARTIFACT = parsed('SYNTHETIC Healing Idol', 'Artifact', '{2}: You gain 1 life.', {
  manaCost: '{0}',
});
const CARDS = [GROUNDS, TWO_G, TWO, NO_GENERIC, X_HEALER, ARTIFACT];

type Builder = ReturnType<typeof scenario>;

function game(mine: (b: Builder) => Builder, theirs: string[] = []): ScenarioGame {
  let b = scenario();
  for (const card of CARDS) b = b.define(card);
  return mine(b.seat(0).life(20).library('Plains', 'Plains', 'Plains'))
    .seat(1)
    .battlefield(...theirs)
    .library('Plains', 'Plains', 'Plains')
    .at('precombatMain')
    .build();
}

const offered = (g: ScenarioGame, name: string, seat: 0 | 1 = 0): boolean =>
  g.legalActions(seat).some((a) => a.kind === 'activate' && a.object === g.id(name));
const life = (g: ScenarioGame): number => g.state.seats[0]?.life ?? 0;

describe('Training Grounds (reduction with a floor of one mana)', () => {
  test('read as a static reduction of the creatures you control with a floor of one', () => {
    expect(GROUNDS.faces[0]?.abilities).toMatchObject([
      {
        kind: 'static',
        static: {
          kind: 'abilityCostReduction',
          abilities: 'ofObjects',
          objects: { zone: 'battlefield', types: ['creature'], controller: 'you' },
          amount: 2,
          minTotal: 1,
        },
      },
    ]);
  });

  test('{2}{G} costs {G}: one Forest pays it, and a Plains does not', () => {
    const g = game((b) => b.battlefield(GROUNDS.name, TWO_G.name, 'Forest'));
    expect(offered(g, TWO_G.name)).toBe(true);
    g.act(0).activate(TWO_G.name, { pay: true });
    g.expect.tapped('Forest');
    g.passAll();
    expect(life(g)).toBe(21);
    const wrong = game((b) => b.battlefield(GROUNDS.name, TWO_G.name, 'Plains'));
    expect(offered(wrong, TWO_G.name)).toBe(false);
  });

  test('{2} stops at {1}, never {0}', () => {
    const none = game((b) => b.battlefield(GROUNDS.name, TWO.name));
    expect(offered(none, TWO.name)).toBe(false);
    const one = game((b) => b.battlefield(GROUNDS.name, TWO.name, 'Forest', 'Forest'));
    one.act(0).activate(TWO.name, { pay: true });
    one.passAll();
    expect(life(one)).toBe(21);
    // Exactly one of the two Forests is tapped: {2} less 2 would be {0}, the floor keeps {1}.
    const tapped = [0, 1].filter((n) => one.state.objects[one.id(`Forest[${n}]`)]?.tapped);
    expect(tapped).toHaveLength(1);
  });

  test('a cost with no generic mana is unchanged', () => {
    const none = game((b) => b.battlefield(GROUNDS.name, NO_GENERIC.name));
    expect(offered(none, NO_GENERIC.name)).toBe(false);
    const paid = game((b) => b.battlefield(GROUNDS.name, NO_GENERIC.name, 'Forest'));
    expect(offered(paid, NO_GENERIC.name)).toBe(true);
  });

  test('{X} is reduced after X is announced: X = 3 leaves {1}', () => {
    const g = game((b) => b.battlefield(GROUNDS.name, X_HEALER.name, 'Forest'));
    const h = g.act(0).activate(X_HEALER.name);
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseX');
    if (d?.kind === 'chooseX') expect(d.max).toBe(3);
    h.x(3);
    h.pay();
    g.passAll();
    expect(life(g)).toBe(23);
  });

  test('only creatures: an artifact keeps its cost of {2}', () => {
    const g = game((b) => b.battlefield(GROUNDS.name, ARTIFACT.name, 'Forest'));
    expect(offered(g, ARTIFACT.name)).toBe(false);
  });

  test('only creatures you control: the opponent keeps the cost', () => {
    const g = game((b) => b.battlefield(GROUNDS.name), [TWO.name, 'Forest']);
    // seat 1 has one Forest: {2} is not payable even with the other player's Training Grounds.
    expect(offered(g, TWO.name, 1)).toBe(false);
  });

  test('without Training Grounds the same creature needs {2}', () => {
    const g = game((b) => b.battlefield(TWO.name, 'Forest'));
    expect(offered(g, TWO.name)).toBe(false);
  });

  test('two Training Grounds each take {2} but each keeps the floor: {2}{G} stays at {G}', () => {
    const g = game((b) => b.battlefield(GROUNDS.name, GROUNDS.name, TWO.name, 'Forest'));
    expect(offered(g, TWO.name)).toBe(true);
  });
});
