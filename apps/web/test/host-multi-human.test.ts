/**
 * The host with several human seats (issue 753 step 1), with no network: the host's own page plays seat 0 through
 * `act`, and a guest plays seat 1 from the far end of a `MessageChannel`, which stands in for the data channel of step
 * 2 (it copies every message the way a real transport would, so a snapshot that does not survive a copy fails here).
 */
import type { Action, GameView, PendingDecision, SeatId } from '@commander-arena/engine';
import { afterEach, describe, expect, test } from 'vitest';
import { fakeAdvisor } from '../src/game/claude/session';
import { GameHost } from '../src/game/host';
import type {
  AiKind,
  GameStarted,
  LogEntry,
  NewGameOptions,
  SeatLink,
  Snapshot,
} from '../src/game/protocol';
import { waitingStatus } from '../src/ui/decisions/waiting-status';

const clock = () => 0;
/** Game-playing tests: CI runs four to five times slower than a laptop. */
const GAME_TIMEOUT_MS = 120_000;

/** Seat 0 is the host's page, seat 1 a guest called Ana, seat 2 an AI. */
function table(ai: AiKind = 'casual'): NewGameOptions {
  return {
    seed: 7,
    humanDeck: 'white-knights',
    aiDeck: 'swamp-forest',
    hostName: 'Bea',
    ai,
    opponents: [{ deck: 'swamp-forest', human: { name: 'Ana' } }, { deck: 'swamp-forest' }],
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

// The in-memory transport: what the guest sends, what the host's end sends back.
type ToHost =
  | { readonly kind: 'start' }
  | { readonly kind: 'act'; readonly id: number; readonly seat: SeatId; readonly action: Action }
  | { readonly kind: 'ping'; readonly id: number };
type ToGuest =
  | { readonly kind: 'started'; readonly started: GameStarted }
  | { readonly kind: 'reply'; readonly id: number; readonly snapshot: Snapshot }
  | { readonly kind: 'push'; readonly snapshot: Snapshot }
  | { readonly kind: 'pong'; readonly id: number };

const ports: MessagePort[] = [];
afterEach(() => {
  for (const port of ports.splice(0)) port.close();
});

/** A page's picture of the game: its latest snapshot, the whole log it was sent, and every snapshot. */
class Page {
  latest: Snapshot | null = null;
  readonly log: LogEntry[] = [];
  readonly snapshots: Snapshot[] = [];

  take(snapshot: Snapshot): Snapshot {
    this.snapshots.push(snapshot);
    this.log.push(...snapshot.log);
    if (this.latest === null || snapshot.revision > this.latest.revision) this.latest = snapshot;
    return snapshot;
  }

  get view(): GameView {
    if (this.latest === null) throw new Error('no snapshot yet');
    return this.latest.view;
  }
}

/** The guest's end: a page on "another device" that speaks to the host only through messages. */
class Guest extends Page {
  private next = 0;
  private readonly waiting = new Map<number, (message: ToGuest) => void>();
  private started: ((started: GameStarted) => void) | null = null;

  constructor(
    readonly seat: SeatId,
    private readonly port: MessagePort,
  ) {
    super();
    port.onmessage = (event: MessageEvent<ToGuest>) => {
      const message = event.data;
      if (message.kind === 'push') this.take(message.snapshot);
      else if (message.kind === 'started') this.started?.(message.started);
      else this.waiting.get(message.id)?.(message);
    };
  }

  start(): Promise<GameStarted> {
    return new Promise((resolve) => {
      this.started = (started) => {
        this.take(started.snapshot);
        resolve(started);
      };
      this.send({ kind: 'start' });
    });
  }

  /** Sends an action; `seat` is what the message claims, the guest's own seat unless a test forges it. */
  act(action: Action, seat: SeatId = this.seat): Promise<Snapshot> {
    const id = this.next++;
    return new Promise((resolve) => {
      this.waiting.set(id, (message) => {
        if (message.kind === 'reply') resolve(this.take(message.snapshot));
      });
      this.send({ kind: 'act', id, seat, action });
    });
  }

  /** Resolves once every message the host sent before now has arrived (the channel keeps the order). */
  sync(): Promise<void> {
    const id = this.next++;
    return new Promise((resolve) => {
      this.waiting.set(id, () => resolve());
      this.send({ kind: 'ping', id });
    });
  }

  private send(message: ToHost): void {
    this.port.postMessage(message);
  }
}

/** The host's end of a guest's channel: the `SeatLink` and nothing else. */
function serve(link: SeatLink, port: MessagePort): void {
  port.onmessage = async (event: MessageEvent<ToHost>) => {
    const message = event.data;
    const send = (out: ToGuest) => port.postMessage(out);
    if (message.kind === 'start') send({ kind: 'started', started: await link.start() });
    else if (message.kind === 'act') {
      send({
        kind: 'reply',
        id: message.id,
        snapshot: await link.act(message.seat, message.action),
      });
    } else send({ kind: 'pong', id: message.id });
  };
}

/** A table of two humans and one AI: the host's page, and a guest connected through a channel. */
async function sitDown(host: GameHost, options: NewGameOptions = table()) {
  const page = new Page();
  await host.setSnapshotListener((snapshot) => page.take(snapshot));
  const started = await host.newGame(options);
  page.take(started.snapshot);
  const channel = new MessageChannel();
  ports.push(channel.port1, channel.port2);
  const link = host.connect(1, (snapshot) => channel.port1.postMessage({ kind: 'push', snapshot }));
  serve(link, channel.port1);
  const guest = new Guest(1, channel.port2);
  await guest.start();
  return { page, guest, link };
}

/** Whoever is asked answers, `count` times or until the game ends. */
async function playOn(host: GameHost, page: Page, guest: Guest, count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    await guest.sync();
    if (page.view.result !== null) return;
    if (page.view.pending !== null) {
      page.take(await host.act(answer(page.view.pending)));
    } else if (guest.view.pending !== null) {
      await guest.act(answer(guest.view.pending));
    } else {
      throw new Error(`nobody is asked: seat ${page.view.decidingSeat} decides`);
    }
  }
}

/** The ids of the cards in `seat`'s hand, as its own page sees them. */
function handIds(view: GameView, seat: SeatId): string[] {
  return (view.seats[seat]?.hand ?? []).map((card) => card.id);
}

describe('a table of two humans and one AI', () => {
  test(
    'each human gets only its own view: no card of the other hand, no raw event, no action of another seat',
    async () => {
      const host = new GameHost({ clock });
      const { page, guest } = await sitDown(host);
      await playOn(host, page, guest, 60);
      await guest.sync();
      expect(page.view.viewer).toBe(0);
      expect(guest.view.viewer).toBe(1);
      // The hand of each is hidden from the other, in the view and anywhere else in the snapshots sent.
      expect(page.view.seats[1]?.hand).toBeNull();
      expect(guest.view.seats[0]?.hand).toBeNull();
      const hostHand = handIds(page.view, 0);
      const guestHand = handIds(guest.view, 1);
      expect(hostHand.length).toBeGreaterThan(0);
      expect(guestHand.length).toBeGreaterThan(0);
      const guestSaw = JSON.stringify(guest.latest);
      for (const id of hostHand) expect(guestSaw).not.toContain(`"${id}"`);
      const hostSaw = JSON.stringify(page.latest);
      for (const id of guestHand) expect(hostSaw).not.toContain(`"${id}"`);
      // The steps carry only the events the page draws, and only the reader's own actions.
      for (const [seat, snaps] of [
        [0, page.snapshots],
        [1, guest.snapshots],
      ] as const) {
        for (const step of snaps.flatMap((s) => s.steps)) {
          for (const event of step.events) {
            expect(['damageDealt', 'lifeGained', 'lifeChanged', 'poisonChanged', 'died']).toContain(
              event.kind,
            );
          }
          if (step.seat !== seat) expect(step.action).toBeNull();
        }
        for (const snap of snaps) {
          expect(snap.players).toEqual([
            { seat: 0, name: 'Bea' },
            { seat: 1, name: 'Ana' },
          ]);
        }
      }
      // Some of the guest's own actions did come back to it.
      expect(guest.snapshots.flatMap((s) => s.steps).some((s) => s.seat === 1 && s.action)).toBe(
        true,
      );
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'the log reads "you" for the seat that reads it',
    async () => {
      const host = new GameHost({ clock });
      const { page, guest } = await sitDown(host);
      await playOn(host, page, guest, 40);
      await guest.sync();
      const byAction = (log: readonly LogEntry[], seat: SeatId) =>
        log.filter((e) => e.action?.seat === seat && e.level === 'major');
      // The host's own keep: "You keep" on its page, a third person on the guest's.
      const hostKeep = byAction(page.log, 0).find((e) => /keep/i.test(e.text));
      const guestCopy = byAction(guest.log, 0).find(
        (e) => e.action?.index === hostKeep?.action?.index,
      );
      expect(hostKeep?.text).toMatch(/^You /);
      expect(guestCopy?.text).toBeDefined();
      expect(guestCopy?.text).not.toMatch(/^You /);
      // And the other way round for the guest's keep.
      const guestKeep = byAction(guest.log, 1).find((e) => /keep/i.test(e.text));
      const hostCopy = byAction(page.log, 1).find(
        (e) => e.action?.index === guestKeep?.action?.index,
      );
      expect(guestKeep?.text).toMatch(/^You /);
      expect(hostCopy?.text).toBeDefined();
      expect(hostCopy?.text).not.toMatch(/^You /);
      // Both logs hold the same actions, line for line, each in its own words.
      expect(guest.log.map((e) => e.action?.index)).toEqual(page.log.map((e) => e.action?.index));
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'plays several turns: both humans and the AI act, and nothing is refused',
    async () => {
      const host = new GameHost({ clock });
      const { page, guest } = await sitDown(host);
      for (let round = 0; round < 40 && page.view.turn < 5 && page.view.result === null; round++) {
        await playOn(host, page, guest, 10);
      }
      await guest.sync();
      expect(page.view.turn).toBeGreaterThanOrEqual(5);
      const acted = new Set(page.snapshots.flatMap((s) => s.steps.map((step) => step.seat)));
      expect([...acted].sort()).toEqual([0, 1, 2]);
      expect([...page.snapshots, ...guest.snapshots].every((s) => s.error === null)).toBe(true);
      expect(page.view.turn).toBe(guest.view.turn);
      expect(await host.gameRecord()).not.toBeNull();
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'the Claude opponent plays at a table of two humans',
    async () => {
      const host = new GameHost({ clock });
      await host.setAdvisor(fakeAdvisor('ok', 0));
      const { page, guest } = await sitDown(host, table('claude'));
      await playOn(host, page, guest, 30);
      await guest.sync();
      expect(page.latest?.claudeStatus?.[2]).toBeDefined();
      expect(page.latest?.claudeStatus?.[1]).toBeUndefined();
      const acted = page.snapshots.flatMap((s) => s.steps).filter((s) => s.seat === 2);
      expect(acted.length).toBeGreaterThan(0);
    },
    GAME_TIMEOUT_MS,
  );
});

describe('who may act', () => {
  test(
    'an action that names another seat is refused and changes nothing',
    async () => {
      const host = new GameHost({ clock });
      const { page, guest } = await sitDown(host);
      // The opening mulligan is the host's question: a guest claiming seat 0 may not answer it.
      expect(page.view.pending?.kind).toBe('mulligan');
      const before = page.view;
      const forged = await guest.act({ kind: 'keepHand' }, 0);
      expect(forged.error).toBe('You can act only for your own seat.');
      expect(forged.view.viewer).toBe(1);
      const count = forged.actionCount;
      // Its own seat, out of turn, is refused by the turn order instead.
      const early = await guest.act({ kind: 'keepHand' });
      expect(early.error).toBe('It is not your decision.');
      expect(early.actionCount).toBe(count);
      await guest.sync();
      expect(page.view).toEqual(before);
    },
    GAME_TIMEOUT_MS,
  );

  test('only a guest seat can be linked, and a replaced or closed link is dead', async () => {
    const host = new GameHost({ clock });
    await host.newGame(table());
    const push = () => undefined;
    expect(() => host.connect(0, push)).toThrow(/not a seat a guest plays/);
    expect(() => host.connect(2, push)).toThrow(/not a seat a guest plays/);
    const first = host.connect(1, push);
    const second = host.connect(1, push);
    await expect(first.act(1, { kind: 'keepHand' })).rejects.toThrow(/closed/);
    second.close();
    await expect(second.start()).rejects.toThrow(/closed/);
    // A new game closes the links of the last one.
    const third = host.connect(1, push);
    await host.newGame(table());
    await expect(third.act(1, { kind: 'keepHand' })).rejects.toThrow(/closed/);
  });

  test('actions sent at the same moment are applied one after the other', async () => {
    const host = new GameHost({ clock });
    const { page, guest } = await sitDown(host);
    // Both answers leave at once; the host's is first in the queue, so the guest's then finds its own question.
    const hostKeep = host.act({ kind: 'keepHand' });
    const guestKeep = guest.act({ kind: 'keepHand' });
    const [a, b] = await Promise.all([hostKeep, guestKeep]);
    page.take(a);
    expect(a.error).toBeNull();
    expect(b.error).toBeNull();
    expect(b.actionCount).toBeGreaterThan(a.actionCount);
  });
});

describe('undo and the waiting line', () => {
  test(
    'undo is off with two humans',
    async () => {
      const host = new GameHost({ clock });
      const { page, guest } = await sitDown(host);
      // Play on to the host's first land: a land played is what a game of one human may take back.
      const landOf = (view: GameView) =>
        view.pending?.kind === 'priority'
          ? view.pending.options.find((o) => o.kind === 'playLand')
          : undefined;
      for (let i = 0; i < 200 && landOf(page.view) === undefined; i++) {
        await playOn(host, page, guest, 1);
      }
      const land = landOf(page.view);
      if (land?.kind !== 'playLand') throw new Error('the host never had a land to play');
      const played = page.take(await host.act({ kind: 'playLand', object: land.object }));
      expect(played.error).toBeNull();
      expect(played.undoDepth).toBe(0);
      const refused = await host.undo();
      expect(refused.error).toBe('Undo is off when several people play.');
      expect([...page.snapshots, ...guest.snapshots].every((s) => s.undoDepth === 0)).toBe(true);
    },
    GAME_TIMEOUT_MS,
  );

  test('a game of one human sends no players and keeps its undo', async () => {
    const host = new GameHost({ clock });
    const started = await host.newGame({
      seed: 7,
      humanDeck: 'white-knights',
      aiDeck: 'swamp-forest',
    });
    expect(started.snapshot.players).toBeUndefined();
    expect((await host.undo()).error).toBe('Nothing to undo.');
  });

  test('the page waiting on another human names them, at once', async () => {
    const host = new GameHost({ clock });
    const { page, guest } = await sitDown(host);
    page.take(await host.act({ kind: 'keepHand' }));
    await guest.sync();
    // The guest is asked now; the host's page has no request in flight and still says whom it waits for.
    expect(guest.view.pending?.kind).toBe('mulligan');
    expect(page.view.decidingSeat).toBe(1);
    const players = page.latest?.players ?? [];
    const status = waitingStatus({
      view: page.view,
      thinking: false,
      planning: false,
      deciding: null,
      players,
    });
    expect(status).toBe('Waiting for Ana');
    // And the guest's page, when the host decides, names the host.
    expect(
      waitingStatus({
        view: { ...guest.view, decidingSeat: 0, pending: null },
        thinking: false,
        planning: false,
        deciding: null,
        players,
      }),
    ).toBe('Waiting for Bea');
  });
});
