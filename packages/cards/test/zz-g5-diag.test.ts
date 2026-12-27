import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const NAMES = [
  'Crystal Barricade',
  'Mirror Box',
  'Starfield Vocalist',
  'Traveling Chocobo',
  'Vaultborn Tyrant',
  'For the Common Good',
  'Jaxis, the Troublemaker',
  'Overlord of the Hauntwoods',
  'Anticausal Vestige',
  'Extraplanar Lens',
  "Brass's Tunnel-Grinder // Tecutlan, the Searing Rift",
];
test('diag', () => {
  for (const n of NAMES) {
    const c = cards.find((x) => x.name === n);
    if (!c) {
      console.log('MISSING', n);
      continue;
    }
    const r = importCard(fromGoldenCard(c), undefined, NO_OVERRIDES);
    console.log(
      n,
      r.support.status,
      JSON.stringify(r.support.unparsed.map((u) => [u.text, u.reason, u.closestRule, u.needs])),
      JSON.stringify(r.support.reasons),
    );
    if (process.env.AST === n) console.log(JSON.stringify(r.definition.faces, null, 1));
  }
});
