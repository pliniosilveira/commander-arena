// The real lines of six cards (golden corpus rows) lower to the engine nodes of their scenario tests (`packages/engine/test/scenario-life-payoffs.test.ts`).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';

const golden = parseGolden(
  readFileSync(fileURLToPath(new URL('./fixtures/corpus/golden.jsonl', import.meta.url)), 'utf8'),
);

function read(name: string) {
  const row = golden.find((c) => c.name === name);
  if (row === undefined) throw new Error(`no golden row for ${name}`);
  return importCard(fromGoldenCard(row));
}

describe('life gain payoffs and their neighbours', () => {
  test.each([
    ['Oloro, Ageless Ascetic', '"functionsIn":"command"'],
    ['Cradle of Vitality', '"count":{"kind":"triggerDamage"}'],
    ['Vizkopa Guildmage', '"kind":"delayedLifeGainTurn"'],
    ['Survival Cache', '"kind":"opponentsWithMore","stat":"life","fewer":true'],
    ['Act of Authority', '"player":{"kind":"controllerOf"'],
    ['Springjack Pasture', '"production":{"kind":"anyOneColorSacrificed"}'],
  ])('%s is supported', (name, node) => {
    const card = read(name);
    expect(card.support.status, card.support.reasons.join('; ')).toBe('supported');
    expect(JSON.stringify(card.definition.faces)).toContain(node);
  });
});
