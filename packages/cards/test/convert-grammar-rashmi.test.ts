// The Rashmi deck (issue 1121): the REAL Oracle text of each card of the request, from the golden corpus, read whole, and the node each new line lowers to. The engine runs
// the nodes in the scenario tests named next to each block.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const CORPUS = new URL('./fixtures/corpus/golden.jsonl', import.meta.url);
const GOLDEN: readonly GoldenCard[] = parseGolden(readFileSync(CORPUS, 'utf8'));

const real = (name: string) => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};

const SUPPORTED = ['Geyser Drake', 'Naiad of Hidden Coves', 'Edgar, Moonlit Sovereign'];

describe('the real cards, whole', () => {
  test.each(SUPPORTED)('%s is supported', (name) => {
    const imported = real(name);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });
});

// Engine: packages/engine/test/scenario-xx-cost-reduction-not-your-turn.test.ts.
test('Geyser Drake: the reduction holds while it is not the turn of its controller', () => {
  const [, reduction] = real('Geyser Drake').definition.faces[0]?.abilities ?? [];
  expect(reduction).toMatchObject({
    kind: 'static',
    static: { kind: 'costReduction', amount: 1, spells: { controller: 'you' } },
    condition: { kind: 'not', term: { kind: 'yourTurn' } },
  });
});

// Engine: packages/engine/test/scenario-xx-end-step-no-spell.test.ts.
test("Edgar: the end step trigger's intervening if is that its controller cast no spell this turn", () => {
  const [, trigger] = real('Edgar, Moonlit Sovereign').definition.faces[0]?.abilities ?? [];
  expect(trigger).toMatchObject({
    kind: 'triggered',
    interveningIf: { kind: 'not', term: { kind: 'spellsCastThisTurn', atLeast: 1 } },
  });
});
