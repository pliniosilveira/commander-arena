// Infested Thrinax (issue 116), the REAL card of the golden corpus read through the grammar only: "When this creature enters, until end of turn, whenever a nontoken creature you control
// dies, create a number of 1/1 green Saproling creature tokens equal to that creature's power." (CR 603.7, 603.7c, 603.10a, 700.4, 514.2). Ruling 2024-06-07: the power is that of the
// creature as it last existed on the battlefield.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const found = cards.find((c) => c.name === 'Infested Thrinax');
if (found === undefined) throw new Error('Infested Thrinax is not in the golden corpus');
const imported = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
const card = imported.definition;
const ANGEL = 'Serra Angel';
const BEARS = 'Grizzly Bears';

const game = (mine: readonly string[], theirs: readonly string[]) =>
  scenario()
    .define(card)
    .seat(0)
    .hand(card.name, 'Murder')
    .battlefield(
      'Swamp',
      'Swamp',
      'Swamp',
      'Swamp',
      'Swamp',
      'Swamp',
      'Swamp',
      'Swamp',
      'Forest',
      ...mine,
    )
    .seat(1)
    .battlefield(...theirs)
    .build();

const saprolings = (g: ReturnType<typeof game>, seat: 0 | 1 = 0) =>
  g.find({ name: 'Saproling', zone: 'battlefield', seat });

test('it is fully supported', () => {
  expect(imported.support.status, JSON.stringify(imported.support)).toBe('supported');
  expect(imported.support.unparsed).toEqual([]);
});

test('after it enters, a nontoken creature you control that dies makes Saprolings equal to its power', () => {
  const g = game([ANGEL, BEARS], []);
  g.act(0).cast(card.name, { pay: true });
  g.passAll();
  // The enters trigger resolved: the delayed ability exists until the end of the turn.
  expect(saprolings(g)).toHaveLength(0);
  g.act(0).cast('Murder', { targets: [{ name: ANGEL }], pay: true });
  g.passAll();
  g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
  g.passAll();
  // Serra Angel's power, 4, as it last existed on the battlefield.
  expect(saprolings(g)).toHaveLength(4);
  g.expect.invariants();
});

test('a creature an opponent controls dying does nothing', () => {
  const g = game([], [BEARS]);
  g.act(0).cast(card.name, { pay: true });
  g.passAll();
  g.act(0).cast('Murder', { targets: [{ name: BEARS }], pay: true });
  g.passAll();
  g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  g.passAll();
  expect(saprolings(g)).toHaveLength(0);
  expect(saprolings(g, 1)).toHaveLength(0);
});

test('the ability does not exist before the creature enters', () => {
  const g = game([ANGEL], []);
  g.act(0).cast('Murder', { targets: [{ name: ANGEL }], pay: true });
  g.passAll();
  g.passAll();
  expect(saprolings(g)).toHaveLength(0);
});
