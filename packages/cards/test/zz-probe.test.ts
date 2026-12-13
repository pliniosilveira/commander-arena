import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
const GOLDEN = parseGolden(readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'));
test('probe', () => {
  for (const n of ['Esper Sentinel','Smothering Tithe','Doubling Season','Sylvan Library','The Ozolith','Deflecting Swat',"Urza's Saga","Thassa's Oracle"]) {
    const c = GOLDEN.find((g) => g.name === n)!;
    const i = importCard(fromGoldenCard(c), undefined, NO_OVERRIDES);
    console.log(n, i.support.status, JSON.stringify(i.support.unparsed.map((u) => ({t:u.text,r:u.reason,s:u.slot,c:u.closestRule,n:(u as any).needs}))), JSON.stringify(i.support.reasons));
  }
});
