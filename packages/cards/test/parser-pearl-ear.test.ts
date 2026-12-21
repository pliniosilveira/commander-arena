// The lines of the Pearl-Ear deck (issue 1166) that the parser learned to read. The lines quoted from Skyblade's Boon and Dog Umbra are the real Oracle text of the issue's card
// data (packages/cards/test/fixtures/corpus/golden.jsonl); every other line is SYNTHETIC. That the engine runs what is lowered is in the engine's scenario tests
// (scenario-xx-also-functions-in-graveyard.test.ts).
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('restriction.battlefield-or-graveyard (CR 113.6b, 602.2): an ability of the battlefield that also works from the graveyard', () => {
  test('Skyblade\'s Boon: "{2}{W}: Return ~ to its owner\'s hand. Activate only if ~ is on the battlefield or in your graveyard."', () => {
    const { abilities } = readAll(
      "{2}{W}: Return ~ to its owner's hand. Activate only if ~ is on the battlefield or in your graveyard.",
      'enchantment',
      ['Aura'],
    );
    expect(abilities).toEqual([
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['2', 'W'] }],
        effect: { kind: 'moveToZone', objects: { kind: 'this' }, to: 'hand' },
        alsoFunctionsInGraveyard: true,
      },
    ]);
  });

  test.each([
    // A cost of the battlefield can not be paid from the graveyard (SYNTHETIC).
    "{T}: Return ~ to its owner's hand. Activate only if ~ is on the battlefield or in your graveyard.",
    // Two restrictions of where the ability works (SYNTHETIC).
    '{2}{W}: Return ~ from your graveyard to your hand. Activate only if ~ is on the battlefield or in your graveyard.',
  ])('"%s" is not read', (text) => {
    expect(dropped(text, 'enchantment')).toMatchObject({ reason: 'notRunnable' });
  });
});
