// Dimir Charm (modal instant): the third mode, "Look at the top three cards of target player's library. Put one back and the rest into that player's graveyard." (CR 401.2, 404.1, 701.20e);
// run in packages/engine/test/scenario-xx-look-other-library-put-back.test.ts. Oracle text as in the support request of issue 1014.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const MODE =
  "Look at the top three cards of target player's library. Put one back and the rest into that player's graveyard.";
const REAL = `Choose one —\n• Counter target sorcery spell.\n• Destroy target creature with power 2 or less.\n• ${MODE}`;

describe('Dimir Charm', () => {
  test('the whole card is read, the third mode a look at another library with one card put back', () => {
    const read = readAll(REAL, 'instant');
    const json = JSON.stringify(read);
    expect(json).toContain('"kind":"lookAtTop"');
    expect(json).toContain('"to":"top"');
    expect(json).toContain('"rest":"graveyard"');
    expect(json).toContain('"from"');
  });

  test('another count, library, number or place is dropped, never half read (SYNTHETIC)', () => {
    for (const line of [
      "Look at the top three cards of your library. Put one back and the rest into that player's graveyard.",
      "Look at the top three cards of target player's library. Put two back and the rest into that player's graveyard.",
      "Look at the top three cards of target player's library. Put one back and the rest into your graveyard.",
      "Look at the top three cards of target player's library. Put one back and the rest into exile.",
      "Look at the top one card of target player's library. Put one back and the rest into that player's graveyard.",
    ]) {
      expect(dropped(line, 'sorcery').text).toBe(line);
    }
  });
});
