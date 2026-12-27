import { test } from 'vitest';
import { importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const show = (oracleText: string) => {
  const r = importCard(
    syntheticCard({ name: 'SYNTHETIC P', manaCost: '{0}', typeLine: 'Creature — Cat', oracleText, power: '1', toughness: '1' }),
    undefined,
    NO_OVERRIDES,
  );
  console.log(oracleText, r.support.status, JSON.stringify(r.definition.faces[0]?.abilities), JSON.stringify(r.support.unparsed.map((u: any) => [u.closestRule, u.reason, u.needs])));
};

test('probe', () => {
  show('When ~ dies, return it to the battlefield at the beginning of the next end step.');
  show('When ~ dies, if it had a revival counter on it, return it to the battlefield at the beginning of the next end step.');
  show('When ~ dies, return it to the battlefield under its owner\'s control at the beginning of the next end step.');
  show('~ enters with eight revival counters on it.');
});
