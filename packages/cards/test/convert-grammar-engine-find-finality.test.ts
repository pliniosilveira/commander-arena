// Find // Finality (issue 116), the REAL split card of the golden corpus read through the grammar only. Finality: "You may put two +1/+1 counters on a creature you control. Then all
// creatures get -4/-4 until end of turn." (CR 608.2d: the choice is made as it resolves, none or one creature; it does not target, so it can be cast with no creature). Find is a
// plain return of up to two creature cards. Scryfall ruling 2018-10-05: Finality affects only the creatures on the battlefield as it resolves.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const found = cards.find((c) => c.name === 'Find // Finality');
if (found === undefined) throw new Error('Find // Finality is not in the golden corpus');
const imported = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
const card = imported.definition;
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const LANDS = ['Swamp', 'Swamp', 'Swamp', 'Swamp', 'Forest', 'Forest'];

const board = (mine: readonly string[], theirs: readonly string[]) =>
  scenario()
    .define(card)
    .seat(0)
    .hand(card.name)
    .battlefield(...LANDS, ...mine)
    .seat(1)
    .battlefield(...theirs)
    .build();

test('both halves are fully supported', () => {
  expect(imported.support.status, JSON.stringify(imported.support)).toBe('supported');
  expect(imported.support.unparsed).toEqual([]);
});

test('Find returns up to two creature cards from the graveyard', () => {
  const g = scenario()
    .define(card)
    .seat(0)
    .hand(card.name)
    .graveyard(BEARS, ANGEL)
    .battlefield('Swamp', 'Forest')
    .seat(1)
    .build();
  g.act(0).cast(card.name, { face: 0, targets: [{ name: BEARS }, { name: ANGEL }], pay: true });
  g.passAll();
  g.expect.zone(BEARS, 'hand', { seat: 0 });
  g.expect.zone(ANGEL, 'hand', { seat: 0 });
});

test('Finality: the chosen creature gets two counters, then every creature gets -4/-4 (CR 608.2d)', () => {
  const g = board([ANGEL, BEARS], [BEARS]);
  g.act(0).cast(card.name, { face: 1, pay: true });
  g.passAll();
  expect(g.state.pending).toMatchObject({ kind: 'choosePermanent', seat: 0 });
  g.act(0).choosePermanents(`${ANGEL}[0]`);
  // Serra Angel 4/4 + two counters = 6/6, then -4/-4 = 2/2; the Bears die.
  g.expect.pt(ANGEL, 2, 2);
  g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  g.expect.invariants();
});

test('Finality: choosing no creature is allowed ("you may")', () => {
  const g = board([ANGEL], []);
  g.act(0).cast(card.name, { face: 1, pay: true });
  g.passAll();
  g.act(0).choosePermanents();
  // No counters: the 4/4 Angel gets -4/-4 and dies.
  g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
});

test('Finality: the counters can only go on a creature its controller controls', () => {
  const g = board([BEARS], [ANGEL]);
  g.act(0).cast(card.name, { face: 1, pay: true });
  g.passAll();
  const target = g.find({ name: ANGEL, zone: 'battlefield', seat: 1 })[0];
  if (target === undefined) throw new Error('no angel');
  expect(g.act(0).try.action({ kind: 'choosePermanents', objects: [target.id] }).ok).toBe(false);
});
