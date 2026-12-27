import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

test('diag', () => {
  const cards = parseGolden(readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'));
  const names = (process.env.CARDS ?? 'Reckless Handling|Beseech the Queen|Gathering Stone|Heaped Harvest|Jodah, the Unifier|Powerbalance|Urza\'s Bauble|Wand of Wonder|Wyll\'s Reversal|Ancient Bronze Dragon|Magmakin Artillerist|Expropriate|Cloudstone Curio|Eclipsed Realms').split('|');
  for (const n of names) {
    const c = cards.find((c) => c.name === n);
    if (!c) { console.log(n, 'MISSING'); continue; }
    const i = importCard(fromGoldenCard(c), undefined, NO_OVERRIDES);
    console.log(n, i.support.status, JSON.stringify(i.support.unparsed.map((u) => [u.closestRule, u.needs, u.reason, u.slot])), JSON.stringify(i.support.reasons));
    if (process.env.AST) console.log(JSON.stringify(i.definition.faces));
  }
});
