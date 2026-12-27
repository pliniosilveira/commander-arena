import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards = parseGolden(readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'));
const names = ['Ilharg, the Raze-Boar','Karn, Legacy Reforged','Court of Ambition',"Urabrask's Forge",'Tinybones, the Pickpocket','Aclazotz, Deepest Betrayal // Temple of the Dead','Emiel the Blessed','Venat, Heart of Hydaelyn // Hydaelyn, the Mothercrystal','Zenith Chronicler','Kefka, Court Mage // Kefka, Ruler of Ruin','Ratadrabik of Urborg','Camellia, the Seedmiser','Fecund Greenshell','Shoreline Looter'];
test('diag', () => {
  for (const n of names) {
    const c = cards.find((x) => x.name === n);
    if (!c) { console.log('MISSING', n); continue; }
    const s = importCard(fromGoldenCard(c), undefined, NO_OVERRIDES).support;
    console.log(n, s.status, JSON.stringify(s.unparsed.map((u) => [u.text.slice(0, 40), u.reason, u.stoppedAt, u.closestRule, u.needs])), JSON.stringify(s.reasons));
  }
});

test('dump', () => {
  const c = cards.find((x) => x.name === 'Zenith Chronicler');
  if (c) console.log(JSON.stringify(importCard(fromGoldenCard(c), undefined, NO_OVERRIDES).definition.faces[0]?.abilities));
});

test('dumpc', () => {
  const c = cards.find((x) => x.name === 'Camellia, the Seedmiser');
  if (c) console.log(JSON.stringify(importCard(fromGoldenCard(c), undefined, NO_OVERRIDES).definition.faces[0]?.abilities));
});
