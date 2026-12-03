import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
const cards = parseGolden(readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'));
test('scratch', () => {
  const names = (process.env.CARDS ?? '').split('|');
  for (const c of cards) {
    if (!names.includes(c.name)) continue;
    const i = importCard(fromGoldenCard(c), undefined, NO_OVERRIDES);
    console.log(c.name, i.support.status, JSON.stringify(i.support.unparsed, null, 1), JSON.stringify(i.support.reasons));
  }
});
