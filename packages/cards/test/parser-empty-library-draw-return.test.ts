// Out of the Tombs: "If you would draw a card while your library has no cards in it, instead return a creature card from your graveyard to the battlefield. If you can't, you lose the
// game." The engine's emptyLibraryDrawReturn replacement (CR 614.11, 121.6a, 104.3b); run in packages/engine/test/scenario-xx-empty-library-draw-return.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  "If you would draw a card while your library has no cards in it, instead return a creature card from your graveyard to the battlefield. If you can't, you lose the game.";

describe('draw with an empty library returns a creature card instead', () => {
  test('lowers to the replacement with the kind of card', () => {
    const json = JSON.stringify(readAll(TEXT, 'enchantment', []).abilities);
    expect(json).toContain('"emptyLibraryDrawReturn"');
    expect(json).toContain('"creature"');
  });

  test('another consequence or a target is dropped, never half-read (SYNTHETIC)', () => {
    const win = TEXT.replace('lose the game', 'win the game');
    expect(dropped(win, 'enchantment', []).text).toContain('If you would draw');
    const target = TEXT.replace('return a creature', 'return target creature');
    expect(dropped(target, 'enchantment', []).text).toContain('If you would draw');
  });
});
