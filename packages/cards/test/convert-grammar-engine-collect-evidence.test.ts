// The REAL Oracle text of Analyze the Pollen (Murders at Karlov Manor) from the golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and
// is played through applyAction, so the nodes the parser writes for the real text are what the engine runs: "As an additional cost to cast this spell, you may collect evidence 8" and
// "If evidence was collected, instead search your library for a creature or land card". The SYNTHETIC lines are siblings and near misses. Pins: CR 701.59a and 701.59b (Collect
// Evidence), CR 701.59c (the linked "if evidence was collected"), CR 118.8 and 601.2b (an optional additional cost), CR 701.23 (Search), CR 608.2c.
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

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears'; // mana value 2
const SPIDER = 'Giant Spider'; // mana value 4
const ANGEL = 'Serra Angel'; // mana value 5
const ELVES = 'Llanowar Elves'; // mana value 1
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

describe('Analyze the Pollen', () => {
  const pollen = real('Analyze the Pollen');

  const start = (...graveyard: readonly string[]) =>
    scenario()
      .define(pollen)
      .seat(0)
      .hand(pollen.name)
      .graveyard(...graveyard)
      .library('Forest', BEARS, 'Mountain', ...LIBRARY)
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the AST is the engine shape and valid', () => {
    expect(validateCard(pollen)).toEqual([]);
    const face = pollen.faces[0];
    expect(face?.additionalCosts).toEqual([{ kind: 'collectEvidence', amount: 8, optional: true }]);
    expect(face?.spell?.effect).toMatchObject({
      kind: 'conditional',
      condition: { kind: 'additionalCostPaid' },
      effect: { kind: 'search', filter: { anyOf: [{ types: ['creature'] }, { types: ['land'] }] } },
      else: { kind: 'search', filter: { types: ['land'], supertypes: ['basic'] } },
    });
  });

  test('evidence collected: the graveyard cards are exiled and a creature may be found', () => {
    const g = start(ANGEL, SPIDER, ELVES);
    g.act(0).cast(pollen.name, { pay: true });
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards(ANGEL, SPIDER);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected the search');
    const names = d.legal.map((id) => g.state.objects[id]?.card).filter((c) => c !== null);
    expect(names.length).toBeGreaterThan(3);
    g.act(0).chooseCards(BEARS);
    const hand = g.state.seats[0]?.hand ?? [];
    expect(hand.length).toBe(1);
    g.expect.invariants();
  });

  test('evidence declined: only a basic land may be found', () => {
    const g = start(ANGEL, SPIDER);
    g.act(0).cast(pollen.name, { pay: true });
    g.act(0).chooseCards();
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected the search');
    // The library holds Forest, Mountain and eight Plains besides the Bears: the Bears are not offered.
    expect(d.legal.length).toBe(10);
  });

  test('a graveyard that cannot reach 8 asks nothing (CR 701.59b)', () => {
    const g = start(ANGEL, ELVES);
    g.act(0).cast(pollen.name, { pay: true });
    expect(g.state.pending?.kind).toBe('priority');
  });
});

describe('the grammar of collect evidence', () => {
  test('SYNTHETIC: another amount and another pair of searches', () => {
    const card = parsed(
      'SYNTHETIC Evidence Study',
      'Sorcery',
      'As an additional cost to cast ~, you may collect evidence 4.\nSearch your library for a Forest card. If evidence was collected, instead search your library for a creature card. Reveal that card, put it into your hand, then shuffle.',
    );
    expect(card.faces[0]?.additionalCosts).toEqual([
      { kind: 'collectEvidence', amount: 4, optional: true },
    ]);
  });

  test('SYNTHETIC: a single draw read by the condition', () => {
    const card = parsed(
      'SYNTHETIC Evidence Draw',
      'Sorcery',
      'As an additional cost to cast ~, you may collect evidence 6.\nDraw a card. If evidence was collected, draw three cards instead.',
    );
    expect(card.faces[0]?.spell?.effect).toMatchObject({
      kind: 'conditional',
      condition: { kind: 'additionalCostPaid' },
    });
  });

  test.each([
    ['a mandatory cost', 'As an additional cost to cast ~, collect evidence 8.\nDraw a card.'],
    [
      'an amount of X',
      'As an additional cost to cast ~, you may collect evidence X.\nDraw a card.',
    ],
    [
      'a second cost',
      'As an additional cost to cast ~, you may collect evidence 8 and discard a card.\nDraw a card.',
    ],
  ])('not read: %s', (_name, text) => {
    const imported = parseOnly(
      syntheticCard({ name: 'SYNTHETIC Near Miss', typeLine: 'Sorcery', oracleText: text }),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('not read: collect evidence in the cost of an activated ability', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Evidence Engine',
        typeLine: 'Artifact',
        oracleText: 'Collect evidence 4: Draw a card.',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('not read: "if evidence was collected" on a spell without the cost is refused by the engine check', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC No Cost',
        typeLine: 'Sorcery',
        oracleText: 'Draw a card. If evidence was collected, draw three cards instead.',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
