/** The recap for someone who was not in the game (issue 1222). */

import { RandomLegalAgent } from '@commander-arena/ai';
import type { Action, GameView } from '@commander-arena/engine';
import { afterEach, describe, expect, test } from 'vitest';
import { GameHost } from '../src/game/host';
import type { Snapshot } from '../src/game/protocol';
import { setDeckSeatNames } from '../src/game/seat-name';
import { wrapped } from '../src/ui/screens/recap-picture';
import { shareRecap, shareText } from '../src/ui/screens/recap-share';

/** Game-playing tests: CI runs four to five times slower than a laptop. */
const GAME_TIMEOUT_MS = 120_000;

afterEach(() => setDeckSeatNames([]));

async function gameOf(seats: number, concedeAt = Number.POSITIVE_INFINITY) {
  const host = new GameHost({
    clock: () => 0,
    makeAgent: (seed) => new RandomLegalAgent({ seed }),
  });
  let snap: Snapshot = (
    await host.newGame({
      seed: 7,
      humanDeck: 'white-knights',
      aiDeck: 'swamp-forest',
      opponents: Array.from({ length: seats - 1 }, () => ({ deck: 'swamp-forest' })),
    })
  ).snapshot;
  const human = new RandomLegalAgent({ seed: 99 });
  const decide = async (view: GameView): Promise<Action> => {
    if (view.pending === null) throw new Error('nobody is asked');
    return human.decide(view, view.pending, { budgetMs: 1000, now: () => 0 });
  };
  for (let i = 0; snap.view.result === null; i += 1) {
    snap = await host.act(i >= concedeAt ? { kind: 'concede' } : await decide(snap.view));
  }
  return { host, snap };
}

function shareOf(snap: Snapshot) {
  if (snap.recap === undefined) throw new Error('no recap');
  return shareRecap(snap.recap, snap.view, snap.playOn);
}

/** The words of a player's own page, which say nothing to someone else. */
const OWN_WORDS = /\b(you|your|the opponent)\b/i;

describe('the shared recap', () => {
  test(
    'of a duel: names, commanders, the winner and the moments, and never "you"',
    async () => {
      setDeckSeatNames(['White Knights', 'Swamp Forest']);
      const { snap } = await gameOf(2);
      const text = shareText(shareOf(snap));
      const winner = snap.view.result?.kind === 'win' ? snap.view.result.winner : null;
      expect(text).toMatch(
        winner === 0 ? /^White Knights won in turn \d+\./ : /^White Knights lost in turn \d+\./,
      );
      expect(text).toContain('- White Knights (Isamaru, Hound of Konda): ');
      expect(text).toContain('- Swamp Forest (Yargle, Glutton of Urborg): ');
      expect(text.match(/: won with \d+ life/g)).toHaveLength(1);
      expect(text).toContain('Key moments');
      expect(text).not.toMatch(OWN_WORDS);
      expect(text.endsWith('commander-arena.party')).toBe(true);
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'of seats without a name: they are numbered',
    async () => {
      const { snap } = await gameOf(2);
      const text = shareText(shareOf(snap));
      expect(text).toMatch(/^Player 1 (won|lost)/);
      expect(text).toContain('- Player 2 (');
      expect(text).not.toMatch(OWN_WORDS);
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'of a game that goes on without the player names no winner, and does once it ended',
    async () => {
      const { host, snap } = await gameOf(3, 0);
      const left = shareOf(snap);
      expect(left.title).toBe('Player 1 lost before the first turn');
      expect(left.seats.map((s) => s.status)).toEqual([
        'out before the first turn',
        '40 life',
        '40 life',
      ]);
      let end = snap;
      while (end.playOn !== 'finished') end = await host.playOn();
      const whole = shareOf(end);
      expect(whole.title).toBe('Player 1 lost before the first turn');
      expect(whole.seats.filter((s) => s.status.startsWith('won with'))).toHaveLength(1);
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'holds nothing of the hand',
    async () => {
      const { snap } = await gameOf(3, 0);
      const text = shareText(shareOf(snap));
      const hand = snap.recap?.deck.hand ?? [];
      expect(hand.length).toBeGreaterThan(0);
      for (const card of hand) expect(text).not.toContain(card);
    },
    GAME_TIMEOUT_MS,
  );
});

test('the lines of the picture break between words', () => {
  const measure = (t: string) => t.length;
  expect(wrapped('one two three', 7, measure)).toEqual(['one two', 'three']);
  expect(wrapped('unbreakable', 4, measure)).toEqual(['unbreakable']);
  expect(wrapped('', 4, measure)).toEqual(['']);
});
