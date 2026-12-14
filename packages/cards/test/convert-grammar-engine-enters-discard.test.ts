// "If this artifact would enter, you may discard a land card instead. If you do, put this artifact onto the battlefield. If you don't, put it into its owner's graveyard." (CR 614.12, 701.9):
// the REAL Oracle text of Mox Diamond (the corpus's golden.jsonl) goes through the grammar as a card with no override and reads as supported, with the replacement and its mana ability.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { read } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

describe('the discard instead of a graveyard', () => {
  test('the real card reads as supported', () => {
    const card = GOLDEN.find((c) => c.name === 'Mox Diamond');
    if (card === undefined) throw new Error('Mox Diamond is not in the golden corpus');
    const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    const replacements = (imported.definition.faces[0]?.abilities ?? []).flatMap((a) =>
      a.kind === 'replacement' ? [a.replacement] : [],
    );
    expect(replacements).toEqual([
      { kind: 'asEntersDiscard', filter: { anyOf: [{ types: ['land'] }] } },
    ]);
  });

  test('another outcome or a different discard is not read', () => {
    const line =
      "If ~ would enter, you may discard a land card instead. If you do, put ~ onto the battlefield. If you don't, exile it.";
    const parsed = read(line, 'artifact');
    expect(parsed.abilities).toEqual([]);
    expect(parsed.unparsed).toHaveLength(1);
  });
});

describe('the card played in a game', () => {
  // SYNTHETIC name; the text is the real Oracle text of Mox Diamond.
  const mox = parsed(
    'SYNTHETIC Diamond Rock',
    'Artifact',
    "If ~ would enter, you may discard a land card instead. If you do, put ~ onto the battlefield. If you don't, put it into its owner's graveyard.\n{T}: Add one mana of any color.",
    { manaCost: '{0}', colors: [] },
  );
  const table = () =>
    scenario({ seats: 2 })
      .define(mox)
      .seat(0)
      .hand(mox.name, 'Forest')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a land discarded, the rock enters and taps for any color', () => {
    const g = table();
    g.act(0).cast(mox.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Forest');
    g.expect.zone(mox.name, 'battlefield', { seat: 0 });
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.act(0).tapForMana(mox.name, { color: 'G' });
    expect(g.state.seats[0]?.manaPool.map((m) => m.color)).toEqual(['G']);
  });

  test('none discarded, the rock goes to the graveyard', () => {
    const g = table();
    g.act(0).cast(mox.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.zone(mox.name, 'graveyard', { seat: 0 });
    g.expect.zone('Forest', 'hand', { seat: 0 });
  });
});
