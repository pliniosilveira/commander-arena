/**
 * The saved game of a multiplayer table (issue 753 step 4): the host saves after every change, and a new host (the host's page after
 * a reload) replays the save into the same game: the same state hash, the same log on every seat, the guests' `seq`s kept, so a
 * request a guest sends again is not applied twice. In process, with the memory backend of the save.
 */
import {
  type Action,
  type GameState,
  getView,
  type PendingDecision,
  type SeatId,
  stateHash,
} from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { GameHost, RESUME_REVISION_GAP } from '../src/game/host';
import {
  type LogEntry,
  type NewGameOptions,
  RECONNECT_GRACE_MS,
  type SeatLink,
  type Snapshot,
} from '../src/game/protocol';
import { createMemoryTableSave, type TableMeta, type TableSaveStore } from '../src/game/table-save';

/** Game-playing tests: CI runs four to five times slower than a laptop. */
const GAME_TIMEOUT_MS = 120_000;

// SYNTHETIC: a made-up table id and peer id.
const TABLE: TableMeta = {
  tableId: 'TABLE0123456789a',
  hostName: 'Bea',
  versions: { build: 'test', engine: 1, parser: 1 },
  guests: [{ peer: 'PEER0123456789abcdef', key: 'g1', name: 'Ana', seat: 1 }],
  seats: [
    { name: 'Bea', deck: 'white-knights', human: true },
    { name: 'Ana', deck: 'swamp-forest', human: true },
    { name: 'AI', deck: 'swamp-forest', human: false },
  ],
  hostDeck: { id: 'white-knights', name: 'white-knights' },
  ais: [{ key: 'a1', id: 'swamp-forest', name: 'swamp-forest' }],
  order: ['g1', 'a1'],
};

/** Seat 0 is the host's page, seat 1 a guest called Ana, seat 2 an AI. */
function options(table: TableMeta | null = TABLE): NewGameOptions {
  return {
    seed: 11,
    humanDeck: 'white-knights',
    aiDeck: 'swamp-forest',
    hostName: 'Bea',
    ai: 'casual',
    opponents: [{ deck: 'swamp-forest', human: { name: 'Ana' } }, { deck: 'swamp-forest' }],
    ...(table === null ? {} : { table }),
  };
}

function answer(d: PendingDecision | null): Action {
  switch (d?.kind) {
    case 'priority':
      return { kind: 'pass' };
    case 'mulligan':
      return { kind: 'keepHand' };
    case 'mulliganBottom':
    case 'discard':
      return { kind: 'chooseCards', objects: d.hand.slice(0, d.count) };
    case 'payMana':
      return { kind: 'payAuto' };
    case 'commanderZone':
      return { kind: 'moveToCommandZone' };
    case 'declareAttackers':
      return { kind: 'declareAttackers', attacks: [] };
    case 'declareBlockers':
      return { kind: 'declareBlockers', blocks: [] };
    default:
      return { kind: 'concede' };
  }
}

/** The host's real game state: private to the host, read here only to compare hashes. */
function stateOf(host: GameHost): GameState {
  const state = (host as unknown as { state: GameState | null }).state;
  if (state === null) throw new Error('no game');
  return state;
}

/** A guest's page: its link, its request numbers and the log it was sent. */
class GuestPage {
  seq = 0;
  link: SeatLink;
  readonly log: LogEntry[] = [];

  constructor(
    host: GameHost,
    readonly seat: SeatId,
  ) {
    this.link = this.connect(host);
  }

  connect(host: GameHost): SeatLink {
    this.link = host.connect(this.seat, (snapshot) => this.take(snapshot));
    return this.link;
  }

  take(snapshot: Snapshot): void {
    if (snapshot.logReset !== null) this.log.splice(0, this.log.length, ...snapshot.logReset);
    else this.log.push(...snapshot.log);
  }

  async act(action: Action): Promise<Snapshot> {
    this.seq += 1;
    const reply = await this.link.act({ seat: this.seat, seq: this.seq, action });
    this.take(reply);
    return reply;
  }
}

/** Plays `count` human decisions (the host's and the guest's, whoever is asked), passing and keeping. */
async function play(host: GameHost, guest: GuestPage, count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    const state = stateOf(host);
    if (state.result !== null) return;
    const seat = state.pending?.seat;
    if (seat === 0) await host.act(answer(getView(state, 0).pending));
    else if (seat === guest.seat) await guest.act(answer(getView(state, guest.seat).pending));
    else return;
  }
}

async function tableGame(save: TableSaveStore): Promise<{ host: GameHost; guest: GuestPage }> {
  const host = new GameHost({ clock: () => 0, tableSave: save });
  await host.newGame(options());
  const guest = new GuestPage(host, 1);
  guest.take((await guest.link.start()).snapshot);
  return { host, guest };
}

describe('the saved game of a multiplayer table', () => {
  test(
    'a host that resumes the save continues with the same state, the same logs and no request applied twice',
    async () => {
      const save = createMemoryTableSave();
      const { host, guest } = await tableGame(save);
      await play(host, guest, 40);
      const before = stateOf(host);
      expect(before.result).toBeNull();
      const hostLog = (await host.gameRecord())?.actions.length ?? 0;
      expect(hostLog).toBeGreaterThan(20);
      const savedTable = await save.loadTable();
      expect(savedTable?.tableId).toBe(TABLE.tableId);

      // The host's page reloads: a new host replays the save.
      const resumed = new GameHost({ clock: () => 0, tableSave: save });
      const result = await resumed.resumeGame();
      if (result === null) throw new Error('nothing resumed');
      expect(stateHash(stateOf(resumed))).toBe(stateHash(before));
      expect(result.table).toEqual(TABLE);
      expect(result.options.seed).toBe(11);
      expect(result.started.snapshot.actionCount).toBe(hostLog);
      expect((await resumed.gameRecord())?.actions).toEqual((await host.gameRecord())?.actions);
      // The host's page gets its whole log back, the same lines as before, and a revision past every one it was sent.
      expect(result.started.snapshot.logReset?.map((l) => l.text)).toEqual(
        (await logOf(host, 0)).map((l) => l.text),
      );
      expect(result.started.snapshot.revision).toBeGreaterThan(RESUME_REVISION_GAP);
      // The guest is away until its page comes back.
      expect(result.started.snapshot.players?.find((p) => p.seat === 1)?.away).toBe(true);

      // The guest comes back: the same log, in full.
      const guestLog = [...guest.log];
      guest.connect(resumed);
      const back = await guest.link.start();
      expect(back.snapshot.logReset?.map((l) => l.text)).toEqual(guestLog.map((l) => l.text));
      guest.take(back.snapshot);

      // A request numbered like one the guest already sent (its answer was lost with the old host) is answered and never applied,
      // even when it would be legal now; the next number is applied.
      await play(resumed, guest, 0);
      for (let i = 0; i < 50 && stateOf(resumed).pending?.seat !== 1; i += 1) {
        await resumed.act(answer(getView(stateOf(resumed), 0).pending));
      }
      expect(stateOf(resumed).pending?.seat).toBe(1);
      const now = answer(getView(stateOf(resumed), 1).pending);
      const hash = stateHash(stateOf(resumed));
      const repeat = await guest.link.act({ seat: 1, seq: guest.seq, action: now });
      expect(repeat.error).toBeNull();
      expect(stateHash(stateOf(resumed))).toBe(hash);
      await guest.act(now);
      expect(stateHash(stateOf(resumed))).not.toBe(hash);

      // And the game goes on, saved as before.
      await play(resumed, guest, 10);
      const again = new GameHost({ clock: () => 0, tableSave: save });
      await again.resumeGame();
      expect(stateHash(stateOf(again))).toBe(stateHash(stateOf(resumed)));
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'every answer a page receives is saved first',
    async () => {
      const save = createMemoryTableSave();
      const { host, guest } = await tableGame(save);
      for (let i = 0; i < 12; i += 1) {
        await play(host, guest, 1);
        const saved = await save.load();
        const actions = saved?.entries.filter((e) => e.kind === 'action').length;
        expect(actions).toBe((await host.gameRecord())?.actions.length);
        expect(saved?.progress.lastSeq[1]).toBe(guest.seq);
      }
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'a seat the AI took over stays the AI’s after a resume',
    async () => {
      let now = 0;
      const save = createMemoryTableSave();
      const host = new GameHost({ clock: () => now, tableSave: save });
      await host.newGame(options());
      const guest = new GuestPage(host, 1);
      await guest.link.start();
      // The host keeps; the guest's page drops while the game waits on its mulligan.
      await host.act({ kind: 'keepHand' });
      guest.link.close();
      await host.act({ kind: 'keepHand' }).catch(() => undefined);
      expect(stateOf(host).pending?.seat).toBe(1);
      now += RECONNECT_GRACE_MS;
      // The clock starts when the host notices the wait: one more job after the drop, then the grace period.
      await host.gameRecord();
      const settled = await host.resolveAbsent(1, 'ai');
      if (settled.error !== null) {
        now += RECONNECT_GRACE_MS;
        expect((await host.resolveAbsent(1, 'ai')).error).toBeNull();
      }
      expect(stateOf(host).pending?.seat).not.toBe(1);

      const resumed = new GameHost({ clock: () => now, tableSave: save });
      const result = await resumed.resumeGame();
      expect(stateHash(stateOf(resumed))).toBe(stateHash(stateOf(host)));
      expect(result?.started.snapshot.players?.map((p) => p.seat)).toEqual([0]);
      expect(result?.started.snapshot.logReset?.at(-1)?.text).toBe(
        (await logOf(host, 0)).at(-1)?.text,
      );
      expect(() => resumed.connect(1, () => undefined)).toThrow();
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'a game that ended, a discarded save and a game of no table leave nothing to resume',
    async () => {
      const save = createMemoryTableSave();
      const { host, guest } = await tableGame(save);
      await play(host, guest, 6);
      expect(await save.load()).not.toBeNull();
      await host.discardSave();
      expect(await save.load()).toBeNull();
      // Nothing is saved after a discard, even as the game goes on.
      await play(host, guest, 4);
      expect(await save.load()).toBeNull();

      const ended = await tableGame(save);
      await ended.host.act({ kind: 'concede' });
      const state = stateOf(ended.host);
      if (state.pending?.seat === 1) await ended.guest.act({ kind: 'concede' });
      else await ended.guest.act({ kind: 'concede' }).catch(() => undefined);
      expect(stateOf(ended.host).result).not.toBeNull();
      expect(await save.load()).toBeNull();

      const solo = new GameHost({ clock: () => 0, tableSave: save });
      await solo.newGame(options(null));
      await solo.act({ kind: 'keepHand' });
      expect(await save.load()).toBeNull();
      expect(await new GameHost({ clock: () => 0, tableSave: save }).resumeGame()).toBeNull();
    },
    GAME_TIMEOUT_MS,
  );
});

/** The whole log of `seat` as the host holds it. */
async function logOf(host: GameHost, seat: SeatId): Promise<readonly LogEntry[]> {
  const boxes = (host as unknown as { outboxes: Map<SeatId, { logAll: LogEntry[] }> }).outboxes;
  return boxes.get(seat)?.logAll ?? [];
}
