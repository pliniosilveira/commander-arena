// "Exile this card from your hand: Add {R}." (CR 113.6b, 118.3, 605.1a): the REAL Oracle text of Simian Spirit Guide (the corpus's golden.jsonl) goes through the grammar as a card with
// no override and reads as supported: a mana ability that works from the hand, whose only cost is the exile of the card itself.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { read } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

describe('a mana ability that works from the hand', () => {
  test('the real card reads as supported', () => {
    const card = GOLDEN.find((c) => c.name === 'Simian Spirit Guide');
    if (card === undefined) throw new Error('Simian Spirit Guide is not in the golden corpus');
    const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    const mana = (imported.definition.faces[0]?.abilities ?? []).flatMap((a) =>
      a.kind === 'mana' ? [a] : [],
    );
    expect(mana).toEqual([
      {
        kind: 'mana',
        cost: [{ kind: 'exileThis' }],
        production: { kind: 'fixed', mana: ['R'] },
        functionsIn: 'hand',
      },
    ]);
  });

  test('only a mana ability reads the cost, and alone', () => {
    // An ordinary activated ability does not exile itself from the hand, and a tap beside it is not the shape.
    expect(read('Exile this card from your hand: Draw a card.', 'creature').abilities).toEqual([]);
    expect(read('{T}, Exile this card from your hand: Add {R}.', 'creature').abilities).toEqual([]);
    expect(read('{1}, Exile this card from your hand: Add {R}{R}.', 'creature').abilities).toEqual(
      [],
    );
  });
});
