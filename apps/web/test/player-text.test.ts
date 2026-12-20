import { describe, expect, test } from 'vitest';
import { playerSubject, subjectVerb } from '../src/game/player-text';

describe('declined-player wording', () => {
  const declinedPlayer = { kind: 'declinedPlayer' } as const;

  test('names the player who declined in the otherwise effect', () => {
    expect(playerSubject(declinedPlayer)).toEqual({ text: 'the player who declined', base: false });
    expect(subjectVerb(declinedPlayer, 'lose')).toBe('The player who declined loses');
  });
});

describe('hand-size wording (CR 402.1)', () => {
  test('the players with no cards, or one or fewer cards, in hand', () => {
    const empty = {
      kind: 'playersWithCardsInHand',
      of: { kind: 'eachOpponent' },
      compare: { cmp: 'atMost', value: 0 },
    } as const;
    expect(playerSubject(empty).text).toBe('each opponent who has no cards in hand');
    expect(playerSubject({ ...empty, compare: { cmp: 'atMost', value: 1 } }).text).toBe(
      'each opponent who has 1 or fewer cards in hand',
    );
  });
});
