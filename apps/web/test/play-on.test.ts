/** The AI players finish a game that every human left (`GameClient.playOn`), and the page that watches them. */
import { RandomLegalAgent } from '@commander-arena/ai';
import { describe, expect, test } from 'vitest';
import { GameHost } from '../src/game/host';
import type { NewGameOptions, Snapshot } from '../src/game/protocol';
import { createAppStore } from '../src/store';

const TIMEOUT_MS = 120_000;
const table = (seats: number): NewGameOptions => ({
  seed: 7,
  humanDeck: 'white-knights',
  aiDeck: 'swamp-forest',
  opponents: Array.from({ length: seats - 1 }, () => ({ deck: 'swamp-forest' })),
});
const newHost = () =>
  new GameHost({ clock: () => 0, makeAgent: (seed) => new RandomLegalAgent({ seed }) });
const start = (host: GameHost, seats = 3) => host.newGame(table(seats));

describe('the host', () => {
  test(
    'goes on step by step to the real end, and the recap then covers the whole game',
    async () => {
      const host = newHost();
      await start(host);
      let snap: Snapshot = await host.act({ kind: 'concede' });
      expect(snap.playOn).toBe('offered');
      const deck = snap.recap?.deck;
      let calls = 0;
      while (snap.playOn !== 'finished') {
        snap = await host.playOn();
        calls += 1;
        expect(snap.error).toBeNull();
        // The game stays over for the human, and the hands of the others stay hidden.
        expect(snap.view.result).not.toBeNull();
        expect(snap.view.pending).toBeNull();
        if (snap.playOn === 'running') expect(snap.view.seats[1]?.hand).toBeNull();
      }
      expect(calls).toBeGreaterThan(10);
      const alive = snap.view.seats.filter((s) => !s.hasLost).map((s) => s.id);
      expect(snap.view.result).toEqual({ kind: 'win', winner: alive[0] });
      expect(alive).toHaveLength(1);

      const recap = snap.recap;
      expect(recap?.turns.at(-1)?.turn).toBe(snap.view.turn);
      for (const s of snap.view.seats.slice(1))
        expect(recap?.turns.at(-1)?.life[s.id]).toBe(s.life);
      expect(recap?.turns.at(-1)?.life[0]).toBeNull();
      // Both ends are told: the human's own, and the game's. The deck section stays the human's own game.
      expect(recap?.moments.filter((m) => m.kind === 'out').map((m) => m.seat)).toEqual([
        0,
        alive[0] === 1 ? 2 : 1,
      ]);
      expect(recap?.deck).toEqual(deck);
      expect((await host.playOn()).error).not.toBeNull();
    },
    TIMEOUT_MS,
  );

  test('refuses while the human is in the game, and offers nothing after a duel', async () => {
    const host = newHost();
    const { snapshot } = await start(host);
    expect(snapshot.playOn).toBeUndefined();
    expect((await host.playOn()).error).toMatch(/once every human has left/);
    const duel = newHost();
    await start(duel, 2);
    expect((await duel.act({ kind: 'concede' })).playOn).toBeUndefined();
  });
});

describe('the page', () => {
  test(
    'watches until the player stops, goes on again, and skips to the end',
    async () => {
      let steps = 0;
      let stopAt = 5;
      const store = createAppStore({
        client: newHost(),
        sleep: async () => {
          steps += 1;
          if (steps === stopAt) store.getState().stopWatching();
        },
      });
      const s = () => store.getState();
      await s().startGame(table(3));
      await s().act({ kind: 'concede' });
      expect(s().snapshot?.playOn).toBe('offered');

      await s().playOn('watch');
      expect(steps).toBe(5);
      expect(s().snapshot?.playOn).toBe('running');
      expect(s()).toMatchObject({ watching: null, busy: false, error: null });

      stopAt = -1;
      await s().playOn('skip');
      expect(steps).toBe(5);
      expect(s().snapshot?.playOn).toBe('finished');
      expect(s()).toMatchObject({ watching: null, busy: false, error: null });
    },
    TIMEOUT_MS,
  );

  test(
    'a stop while an AI player decides can be taken back at once',
    async () => {
      const store = createAppStore({ client: newHost() });
      const s = () => store.getState();
      await s().startGame(table(3));
      await s().act({ kind: 'concede' });
      const run = s().playOn('skip');
      s().stopWatching();
      await s().playOn('skip');
      expect(s().watching).toBe('skip');
      await run;
      expect(s().snapshot?.playOn).toBe('finished');
    },
    TIMEOUT_MS,
  );

  test('leaving for the menu ends it', async () => {
    const store = createAppStore({
      client: newHost(),
      sleep: async () => store.getState().backToMenu(),
    });
    await store.getState().startGame(table(3));
    await store.getState().act({ kind: 'concede' });
    await store.getState().playOn('watch');
    expect(store.getState()).toMatchObject({ screen: 'menu', watching: null, snapshot: null });
  });
});
