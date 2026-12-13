// "If this card is in your opening hand, you may begin the game with it on the battlefield." (CR 103.6): the REAL Oracle text of Leyline of Anticipation (the corpus's golden.jsonl)
// goes through the grammar as a card with no override and reads as supported, with the pregame option and the flash permission it also has.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { read } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

describe('the opening-hand option', () => {
  test('the real card reads as supported', () => {
    const card = GOLDEN.find((c) => c.name === 'Leyline of Anticipation');
    if (card === undefined) throw new Error('Leyline of Anticipation is not in the golden corpus');
    const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    const kinds = (imported.definition.faces[0]?.abilities ?? []).flatMap((a) =>
      a.kind === 'static' ? [a.static.kind] : [],
    );
    expect(kinds).toContain('beginGameOnBattlefield');
    expect(kinds).toContain('castAsThoughFlash');
  });

  test('a second sentence without the luck counter, or a different counter count, is not read', () => {
    for (const text of [
      'If this card is in your opening hand, you may begin the game with it on the battlefield. If you do, exile a card from your hand.',
      'If this card is in your opening hand, you may begin the game with it on the battlefield with two luck counters on it.',
    ]) {
      const parsed = read(text, 'enchantment');
      expect(parsed.abilities).toEqual([]);
      expect(parsed.unparsed).toHaveLength(1);
    }
  });

  test('the real Gemstone Caverns reads as supported, with its counter, condition and exile', () => {
    const card = GOLDEN.find((c) => c.name === 'Gemstone Caverns');
    if (card === undefined) throw new Error('Gemstone Caverns is not in the golden corpus');
    const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    const statics = (imported.definition.faces[0]?.abilities ?? []).flatMap((a) =>
      a.kind === 'static' ? [a.static] : [],
    );
    expect(statics).toContainEqual({
      kind: 'beginGameOnBattlefield',
      notStartingPlayer: true,
      counter: { counter: 'luck', count: 1 },
      exileFromHand: true,
    });
  });
});

describe('the land played in a game', () => {
  // SYNTHETIC name; the text is the real Oracle text of Gemstone Caverns.
  const caverns = parsed(
    'SYNTHETIC Lucky Cave',
    'Legendary Land',
    'If this card is in your opening hand and you’re not the starting player, you may begin the game with ~ on the battlefield with a luck counter on it. If you do, exile a card from your hand.\n{T}: Add {C}. If ~ has a luck counter on it, instead add one mana of any color.',
    { manaCost: '', colors: [] },
  );
  const table = (luck: boolean) => {
    const b = scenario({ seats: 2 }).define(caverns).seat(0);
    return (
      luck ? b.battlefield(caverns.name, { counters: { luck: 1 } }) : b.battlefield(caverns.name)
    )
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('without a luck counter it adds {C}', () => {
    const g = table(false);
    g.act(0).tapForMana(caverns.name);
    expect(g.state.seats[0]?.manaPool.map((m) => m.color)).toEqual(['C']);
  });

  test('with a luck counter it adds one mana of any color', () => {
    const g = table(true);
    g.act(0).tapForMana(caverns.name, { color: 'U' });
    expect(g.state.seats[0]?.manaPool.map((m) => m.color)).toEqual(['U']);
  });
});
