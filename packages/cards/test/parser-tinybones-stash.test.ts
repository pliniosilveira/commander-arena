// Tinybones, Bauble Burglar: "Whenever an opponent discards a card, exile it from their graveyard with a stash counter on it." and "During your turn, you may play cards you don't own with
// stash counters on them from exile, and mana of any type can be spent to cast those spells." The real text of the golden corpus, the nodes it lowers to (the same as the SYNTHETIC card of the
// engine, whose scenario tests run it in games of three seats: packages/engine/test/scenario-xx-stash.test.ts), and near misses the grammar must not read.
import { readFileSync } from 'node:fs';
import { syntheticCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const TRIGGER =
  'Whenever an opponent discards a card, exile it from their graveyard with a stash counter on it.';
const PERMISSION =
  "During your turn, you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells.";
const ACTIVATED = '{3}{B}, {T}: Each opponent discards a card. Activate only as a sorcery.';

describe('the real card of the golden corpus is supported', () => {
  test('Tinybones, Bauble Burglar imports as supported with nothing left unparsed', () => {
    const cards = parseGolden(
      readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
    );
    const card = cards.find((c) => c.name === 'Tinybones, Bauble Burglar');
    if (card === undefined)
      throw new Error('Tinybones, Bauble Burglar is not in the golden corpus');
    const { support } = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect({ status: support.status, unparsed: support.unparsed }).toEqual({
      status: 'supported',
      unparsed: [],
    });
  });
});

describe('the lines lower to the nodes the engine runs', () => {
  test('the three abilities lower to those of the SYNTHETIC card of the engine tests', () => {
    const parsed = readAll(`${TRIGGER}\n${PERMISSION}\n${ACTIVATED}`, 'creature');
    expect(parsed.abilities).toEqual(syntheticCard('SYNTHETIC Stash Burglar').faces[0]?.abilities);
  });

  test('"exile it" with a counter and no zone is the exile of Mari, with no zone restriction', () => {
    const parsed = readAll(
      'Whenever an opponent discards a card, exile it with a stash counter on it.',
      'creature',
    );
    expect(parsed.abilities[0]).toMatchObject({
      effect: { effects: [{ kind: 'exile', objects: { kind: 'triggerSubject' } }, {}] },
    });
    expect(JSON.stringify(parsed.abilities)).not.toContain('fromZone');
  });

  test('"your graveyard" in a trigger about your own discard is read too', () => {
    const parsed = readAll(
      'Whenever you discard a card, exile it from your graveyard with a void counter on it.',
      'creature',
    );
    expect(parsed.abilities[0]).toMatchObject({
      trigger: { kind: 'discarded', who: 'you' },
      effect: {
        effects: [
          { kind: 'exile', objects: { kind: 'triggerSubject' }, fromZone: 'graveyard' },
          { kind: 'addCounters', counter: 'void' },
        ],
      },
    });
  });
});

describe('near misses are not read', () => {
  test.each([
    // The card of a permanent that died is not "it from their graveyard": the trigger is not about a discarded card.
    'When ~ dies, exile it from your graveyard with a stash counter on it.',
    PERMISSION.slice(0, -1),
    PERMISSION.replace('During your turn, you', 'You'),
    PERMISSION.replace("don't own", 'own'),
    PERMISSION.replace('any type can be spent', 'any color can be spent'),
    PERMISSION.replace('stash counters', '+1/+1 counters'),
    PERMISSION.replace('from exile', 'from your graveyard'),
  ])('%s', (text) => {
    expect(dropped(text, 'creature').text).toContain(text.slice(0, 20));
  });
});
