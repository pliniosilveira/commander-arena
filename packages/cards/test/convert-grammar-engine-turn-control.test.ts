// Cruel Entertainment (CR 723.1, 115.3) and Whims of the Fates (CR 700.3, 701.21): the REAL cards of the golden corpus read through the grammar only, then played through applyAction.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = (name: string): GoldenCard => {
  const found = cards.find((c) => c.name === name);
  if (found === undefined) throw new Error(`${name} is not in the golden corpus`);
  return found;
};
const read = (card: GoldenCard) => importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
const CRUEL = read(golden('Cruel Entertainment'));
const WHIMS = read(golden('Whims of the Fates'));

describe.each([
  ['Cruel Entertainment', CRUEL],
  ['Whims of the Fates', WHIMS],
])('%s reads', (_name, card) => {
  test('as supported, with nothing left unparsed', () => {
    expect(card.support.status).toBe('supported');
    expect(card.support.unparsed).toEqual([]);
    expect(validateCard(card.definition)).toEqual([]);
  });
});

test('Cruel Entertainment: two different players each control the other', () => {
  expect(CRUEL.definition.faces[0]?.spell).toEqual({
    targets: [
      { id: 't1', what: { kind: 'player', filter: 'any' } },
      { id: 't2', what: { kind: 'player', filter: 'any' }, differentFrom: 't1' },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'controlNextTurn',
          player: { kind: 'target', id: 't2' },
          by: { kind: 'target', id: 't1' },
        },
        {
          kind: 'controlNextTurn',
          player: { kind: 'target', id: 't1' },
          by: { kind: 'target', id: 't2' },
        },
      ],
    },
  });
});

test('Cruel Entertainment: the two targets control each other (three seats)', () => {
  const g = scenario({ seats: 3 })
    .define(CRUEL.definition)
    .seat(0)
    .hand(CRUEL.definition.name)
    .battlefield(...Array.from({ length: 7 }, () => 'Swamp'))
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(CRUEL.definition.name, { pay: true, targets: [{ player: 1 }, { player: 2 }] });
  g.passAll();
  expect(g.state.turnControls).toEqual([
    { seat: 2, by: 1 },
    { seat: 1, by: 2 },
  ]);
});

test('Whims of the Fates: each player makes piles and loses one', () => {
  expect(WHIMS.definition.faces[0]?.spell).toEqual({
    effect: { kind: 'sacrificeRandomPile', piles: 3 },
  });
  const g = scenario()
    .define(WHIMS.definition)
    .seat(0)
    .hand(WHIMS.definition.name)
    .battlefield(...Array.from({ length: 6 }, () => 'Mountain'))
    .seat(1)
    .battlefield('Grizzly Bears')
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(WHIMS.definition.name, { pay: true });
  g.passAll();
  while (g.state.pending?.kind === 'chooseCards') {
    const d = g.state.pending;
    g.choose(d.seat, { kind: 'chooseCards', objects: [...d.legal] });
  }
  expect(g.state.resolution).toBeNull();
  g.expect.invariants();
});
