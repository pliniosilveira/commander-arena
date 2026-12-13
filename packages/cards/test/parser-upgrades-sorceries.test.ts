// The sorceries of the Upgrades Unleashed Neon Dynasty Commander deck. The lines are the real Oracle text of the acceptance cards of the golden corpus (Collision of Realms), read through the
// whole pipeline; the others are near misses the grammar must not read. The engine runs what is lowered in packages/engine/test/scenario-xx-upgrades-sorceries.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, read } from './parser-p5-helpers';

const COLLISION =
  'Each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order.';

describe('"Each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature ... reveals cards ... until they reveal a creature card ..."', () => {
  test('the real line: the engine shuffleOwnedRevealUntil of every player', () => {
    expect(read(COLLISION, 'sorcery').spell?.effect).toEqual({
      kind: 'shuffleOwnedRevealUntil',
      players: { kind: 'eachPlayer' },
      what: { types: ['creature'] },
      ifShuffled: { types: ['creature'], token: false },
      reveal: { types: ['creature'] },
    });
  });

  test('another card type is read the same way, with its own filters', () => {
    expect(
      read(
        COLLISION.replaceAll('creatures', 'artifacts')
          .replace('nontoken creature', 'nontoken artifact')
          .replace('reveal a creature card', 'reveal a land card'),
        'sorcery',
      ).spell?.effect,
    ).toEqual({
      kind: 'shuffleOwnedRevealUntil',
      players: { kind: 'eachPlayer' },
      what: { types: ['artifact'] },
      ifShuffled: { types: ['artifact'], token: false },
      reveal: { types: ['land'] },
    });
  });

  test('near misses are dropped, never half read', () => {
    for (const text of [
      COLLISION.replace('Each player who shuffled', 'Each opponent who shuffled'),
      COLLISION.replace('a nontoken creature into', 'a creature into'),
      COLLISION.replace('a nontoken creature into', 'a nontoken land into'),
      COLLISION.replace('onto the battlefield', 'onto the battlefield tapped'),
      COLLISION.replace('onto the battlefield', 'into their hand'),
      COLLISION.replace('in a random order', 'in any order'),
      COLLISION.replace('Each player shuffles', 'You shuffle').replace('they own', 'you own'),
      COLLISION.replace('. Each player who shuffled', '. Then each player who shuffled'),
      COLLISION.replace(/ in a random order\.$/, ' in a random order, then draws a card.'),
    ]) {
      expect(read(text, 'sorcery').spell?.effect, text).toBeUndefined();
      expect(dropped(text, 'sorcery'), text).toBeDefined();
    }
  });
});
