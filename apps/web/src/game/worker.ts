/**
 * The game Worker (SPEC 4.1, D-016): hosts the engine and the AI off the main thread and exposes
 * `GameClient` through Comlink. It owns the only copy of the real `GameState`. It also owns the pool of
 * workers that play out the AI's plannings in parallel (`play-out-pool.ts`, issue 653), started when a game
 * against the heuristic opponent begins.
 */
import { expose, proxy } from 'comlink';
import { GameHost } from './host';
import { overrideFromName, type PoolWorker, poolSizeFor, WorkerPlayOutPool } from './play-out-pool';
import type { GameClient, SeatLink, Snapshot } from './protocol';
import { createIdbTableSave } from './table-save-idb';

/** The clock of the AI's decisions; the pool stops a planning's wait on the same clock. */
const clock = (): number => performance.now();
const size = poolSizeFor(navigator.hardwareConcurrency, overrideFromName(self.name));
const playOuts =
  size === 0
    ? undefined
    : new WorkerPlayOutPool({
        size,
        now: clock,
        spawn: () =>
          new Worker(new URL('./play-out.worker.ts', import.meta.url), {
            type: 'module',
          }) as unknown as PoolWorker,
      });

/** The host of the Worker: a guest's link crosses to the page as a Comlink proxy (issue 753 step 2). */
class WorkerHost extends GameHost {
  override async connectSeat(seat: number, push: (snapshot: Snapshot) => void): Promise<SeatLink> {
    return proxy(this.connect(seat, push));
  }
}

const host: GameClient = new WorkerHost({
  clock,
  // The game of a multiplayer table is saved here, so the host's page can resume it after a reload (issue 753 step 4).
  tableSave: createIdbTableSave(),
  ...(playOuts === undefined ? {} : { playOuts }),
});
expose(host);
