// Manifold Insights: "Reveal the top ten cards of your library. Starting with the next opponent in turn order, each opponent chooses a different nonland card from among them. Put the chosen
// cards into your hand and the rest on the bottom of your library in a random order." read through the whole pipeline, and near misses the grammar must not read.
import { describe, expect, test } from 'vitest';

import { read } from './parser-p5-helpers';

const REAL =
  'Reveal the top ten cards of your library. Starting with the next opponent in turn order, each opponent chooses a different nonland card from among them. Put the chosen cards into your hand and the rest on the bottom of your library in a random order.';

describe('Manifold Insights', () => {
  test('the real text', () => {
    expect(read(REAL, 'sorcery').spell?.effect).toEqual({
      kind: 'revealOpponentsChoose',
      count: 10,
      filter: { notTypes: ['land'] },
    });
  });

  test.each([
    REAL.replace('each opponent chooses', 'an opponent chooses'),
    REAL.replace('nonland card', 'creature card'),
    REAL.replace('on the bottom of your library in a random order', 'into your graveyard'),
    REAL.replace('your library. Starting', "target player's library. Starting"),
    REAL.replace('top ten cards', 'top X cards'),
    REAL.replace('Starting with the next opponent in turn order, ', ''),
  ])('near miss: %s', (text) => {
    const parsed = read(text, 'sorcery');
    expect(parsed.spell?.effect ?? null).toBeNull();
    expect(parsed.unparsed.length).toBeGreaterThan(0);
  });
});
