import { test } from 'vitest';
import { importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

test('try', () => {
  const texts = (process.env.TRY ?? '').split('|');
  for (const t of texts) {
    const s = importCard(syntheticCard({ name: 'SYNTHETIC X', manaCost: '{1}', typeLine: 'Creature — Beast', oracleText: t, power: '1', toughness: '1' }), undefined, NO_OVERRIDES);
    console.log(t, s.support.status, JSON.stringify(s.support.unparsed.map((u) => [u.stoppedAt, u.reason, u.needs])), s.support.status === 'supported' ? JSON.stringify(s.definition.faces[0]?.abilities) : '');
  }
});
