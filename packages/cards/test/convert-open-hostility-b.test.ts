// Open Hostility deck (issue 225), group b: the real card text of the golden corpus lowers to what the engine tests run (packages/engine/test/scenario-open-hostility-b.test.ts).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';

const golden = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const imported = (name: string) => {
  const card = golden.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the corpus`);
  return importCard(fromGoldenCard(card));
};
const names = [
  'Divergent Transformations',
  'Evolutionary Escalation',
  'Grab the Reins',
  'Tymna the Weaver',
];
const textOf = (name: string): string => JSON.stringify(imported(name));

test.each(names)('%s is fully supported', (name) => {
  expect(imported(name).support).toMatchObject({ status: 'supported', unparsed: [] });
});

describe('what the text means', () => {
  test.each([
    ['Divergent Transformations', '"kind":"exileThenControllersRevealUntil"'],
    ['Evolutionary Escalation', '"controller":"opponent"'],
    ['Grab the Reins', '"kind":"gainControl"'],
    ['Grab the Reins', '"kind":"grantKeyword"'],
    ['Tymna the Weaver', '"kind":"opponentsCombatDamagedThisTurn"'],
  ])('%s holds %s', (name, node) => {
    expect(textOf(name)).toContain(node);
  });
});
