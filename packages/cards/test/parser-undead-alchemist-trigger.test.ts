// Undead Alchemist, second ability (deck-support issue 181): "Whenever a creature card is put into an opponent's graveyard from their library, exile that card and create a 2/2 black Zombie
// creature token." (CR 603.2, 404.1, 701.17a). The real wording read through the whole pipeline and through `importCard` the way the golden test does it (the first ability of the card, a
// replacement of combat damage, is another group's: the card stays unsupported until it is built), SYNTHETIC variants and the near misses the grammar must not read.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const TRIGGER =
  "Whenever a creature card is put into an opponent's graveyard from their library, exile that card and create a 2/2 black Zombie creature token.";

describe('"put into an opponent\'s graveyard from their library" (CR 603.2, 404.1)', () => {
  test('the real line: a creature card milled from an opponent’s library is exiled and makes a Zombie', () => {
    const [ability] = readAll(TRIGGER, 'creature', ['Zombie']).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'putIntoGraveyard',
        who: 'opponent',
        from: 'library',
        filter: { types: ['creature'] },
      },
    });
    const effect = (ability as unknown as { effect: { effects: { kind: string }[] } }).effect;
    expect(effect.effects.map((e) => e.kind)).toEqual(['exile', 'createToken']);
  });

  test('the curly apostrophe, another kind of card and no kind say the same (SYNTHETIC variants)', () => {
    for (const text of [
      'Whenever a creature card is put into an opponent’s graveyard from their library, you gain 1 life.',
      'Whenever a card is put into an opponent’s graveyard from their library, you gain 1 life.',
      'Whenever a nonland card is put into an opponent’s graveyard from their library, you gain 1 life.',
    ]) {
      expect(readAll(text, 'creature').abilities, text).toHaveLength(1);
    }
  });

  test('near misses are not read: your library, another zone, several cards', () => {
    for (const text of [
      'Whenever a creature card is put into an opponent’s graveyard from your library, you gain 1 life.',
      'Whenever a creature card is put into an opponent’s graveyard from their hand, you gain 1 life.',
      'Whenever a creature card is put into your graveyard from their library, you gain 1 life.',
      'Whenever one or more creature cards are put into an opponent’s graveyard from their library, you gain 1 life.',
      'Whenever a creature card is put into an opponent’s graveyard from their library or their hand, you gain 1 life.',
    ]) {
      expect(dropped(text, 'creature'), text).toBeDefined();
    }
  });

  test('the golden row of Undead Alchemist: the trigger is read, so only the combat damage replacement is left unread', () => {
    const rows = readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line) as GoldenCard);
    const card = rows.find((c) => c.name === 'Undead Alchemist');
    if (card === undefined) throw new Error('Undead Alchemist is not in the golden corpus');
    const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect(imported.support.unparsed.map((u) => u.text)).toEqual([
      'If a Zombie you control would deal combat damage to a player, instead that player mills that many cards.',
    ]);
  });
});
