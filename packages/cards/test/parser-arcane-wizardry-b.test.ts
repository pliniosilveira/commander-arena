// The parser side of Inalla, Archmage Ritualist, Marchesa, the Black Rose and Vindictive Lich. The card text below is from the golden corpus rows of the three cards
// (packages/cards/test/fixtures/corpus/golden.jsonl).

import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';

const golden = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function imported(name: string) {
  const card = golden.find((c) => c.name === name);
  if (card === undefined) throw new Error(`no golden row ${name}`);
  const result = importCard(fromGoldenCard(card));
  expect(result.support.status).toBe('supported');
  if (result.definition === undefined || result.definition === null) throw new Error('no card');
  expect(validateCard(result.definition)).toEqual([]);
  return result.definition.faces[0]?.abilities ?? [];
}

describe('Inalla, Archmage Ritualist', () => {
  test('the eminence trigger works from the command zone and keeps the token clauses inside the payment', () => {
    const [eminence] = imported('Inalla, Archmage Ritualist');
    expect(eminence).toMatchObject({
      kind: 'triggered',
      alsoFunctionsInCommandZone: true,
      interveningIf: { kind: 'thisInCommandOrBattlefield' },
      effect: {
        kind: 'mayPay',
        effect: {
          kind: 'sequence',
          effects: [{ kind: 'createToken' }, { kind: 'grantKeyword' }, { kind: 'delayedTrigger' }],
        },
      },
    });
  });
});

describe('Marchesa, the Black Rose', () => {
  test('dethrone is granted to the other creatures', () => {
    expect(imported('Marchesa, the Black Rose')[1]).toMatchObject({
      kind: 'static',
      static: { kind: 'grantKeyword', keyword: { kind: 'dethrone' } },
    });
  });
});

describe('Vindictive Lich', () => {
  test('one or more modes, each at a different player', () => {
    expect(imported('Vindictive Lich')[0]).toMatchObject({
      kind: 'triggered',
      chooseModes: { min: 1, max: 3, differentTargets: true },
    });
  });
});
