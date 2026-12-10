/**
 * The host with several human seats (issue 753 step 1), with no network: the host's own page plays seat 0 through
 * `act`, and a guest plays seat 1 from the far end of a `MessageChannel`, which stands in for the data channel of step
 * 2 (it copies every message the way a real transport would, so a snapshot that does not survive a copy fails here).
 */
import type { Action, GameView, PendingDecision, SeatId } from '@commander-arena/engine';
import { afterEach, describe, expect, test } from 'vitest';
import { fakeAdvisor } from '../src/game/claude/session';
import { GameHost } from '../src/game/host';
import {
  type AiKind,
  type GameStarted,
  type LogEntry,
  type NewGameOptions,
  RECONNECT_GRACE_MS,
  type SeatLink,
  type SeatRequest,
  type Snapshot,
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
  | { readonly kind: 'act'; readonly id: number; readonly request: SeatRequest }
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
    if (snapshot.logReset !== null) this.log.splice(0, this.log.length, ...snapshot.logReset);
    else this.log.push(...snapshot.log);
    if (this.latest === null || snapshot.revision > this.latest.revision) this.latest = snapshot;
    return snapshot;
  }

  get view(): GameView {
    if (this.latest === null) throw new Error('no snapshot yet');
    return this.latest.view;
  }
}

/**
 * The guest's end: a page on "another device" that speaks to the host only through messages. It outlives a connection:
 * `attach` gives it a new one after a drop, and its request numbers go on counting.
 */
class Guest extends Page {
  private next = 0;
  private seq = 0;
  private port: MessagePort | null = null;
  private readonly waiting = new Map<number, (message: ToGuest) => void>();
  private started: ((started: GameStarted) => void) | null = null;
  /** The last request sent, to send again after a reconnect. */
  last: SeatRequest | null = null;

  constructor(readonly seat: SeatId) {
    super();
  }

  attach(port: MessagePort): void {
    this.port = port;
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

  /** Sends an action as the next request; a test may forge the seat it claims. */
  act(action: Action, forged: { readonly seat?: SeatId } = {}): Promise<Snapshot> {
    this.seq += 1;
    return this.request({ seat: forged.seat ?? this.seat, seq: this.seq, action });
  }

  /** Sends a request as it is: the same `seq` again when it is the last one. */
  request(request: SeatRequest): Promise<Snapshot> {
    this.last = request;
    const id = this.next++;
    return new Promise((resolve) => {
      this.waiting.set(id, (message) => {
        if (message.kind === 'reply') resolve(this.take(message.snapshot));
      });
      this.send({ kind: 'act', id, request });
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
    this.port?.postMessage(message);
  }
}

/**
 * The host's end of one connection of a guest: the `SeatLink` and nothing else. `cut` loses the connection as a network
 * would: nothing more crosses it either way, and the link is closed. `loseNextReply` cuts it after the next action was
 * applied but before its answer leaves.
 */
class HostEnd {
  private cutOff = false;
  loseNextReply = false;
  private onCut: () => void = () => undefined;
  readonly whenCut = new Promise<void>((resolve) => {
    this.onCut = resolve;
  });
  readonly link: SeatLink;

  constructor(host: GameHost, seat: SeatId, port: MessagePort) {
    this.link = host.connect(seat, (snapshot) => this.send({ kind: 'push', snapshot }));
    const link = this.link;
    port.onmessage = async (event: MessageEvent<ToHost>) => {
      if (this.cutOff) return;
      const message = event.data;
      if (message.kind === 'start') this.send({ kind: 'started', started: await link.start() });
      else if (message.kind === 'act') {
        const snapshot = await link.act(message.request);
        if (this.loseNextReply) this.cut();
        else this.send({ kind: 'reply', id: message.id, snapshot });
      } else this.send({ kind: 'pong', id: message.id });
    };
    this.port = port;
  }

  private readonly port: MessagePort;

  private send(message: ToGuest): void {
    if (!this.cutOff) this.port.postMessage(message);
  }

  cut(): void {
    this.cutOff = true;
    this.link.close();
    this.onCut();
  }
}

/** Connects (or reconnects) a guest's page to the host through a new channel. */
function connectGuest(host: GameHost, guest: Guest): HostEnd {
  const channel = new MessageChannel();
  ports.push(channel.port1, channel.port2);
  const end = new HostEnd(host, guest.seat, channel.port1);
  guest.attach(channel.port2);
  return end;
}

/** A table of two humans and one AI: the host's page, and a guest connected through a channel. */
async function sitDown(host: GameHost, options: NewGameOptions = table()) {
  const page = new Page();
  await host.setSnapshotListener((snapshot) => page.take(snapshot));
  const started = await host.newGame(options);
  page.take(started.snapshot);
  const guest = new Guest(1);
  const end = connectGuest(host, guest);
  await guest.start();
  return { page, guest, end };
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
          expect(snap.players?.map((p) => [p.seat, p.name])).toEqual([
            [0, 'Bea'],
            [1, 'Ana'],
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
      const forged = await guest.act({ kind: 'keepHand' }, { seat: 0 });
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
    await expect(first.act({ seat: 1, seq: 1, action: { kind: 'keepHand' } })).rejects.toThrow(
      /closed/,
    );
    second.close();
    await expect(second.start()).rejects.toThrow(/closed/);
    // A new game closes the links of the last one.
    const third = host.connect(1, push);
    await host.newGame(table());
    await expect(third.act({ seat: 1, seq: 1, action: { kind: 'keepHand' } })).rejects.toThrow(
      /closed/,
    );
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

/** The host's page answers while it is asked, at most `count` times; the guest is away. */
async function hostPlays(host: GameHost, page: Page, count: number): Promise<void> {
  for (let i = 0; i < count && page.view.pending !== null && page.view.result === null; i++) {
    page.take(await host.act(answer(page.view.pending)));
  }
}

/** How many actions of `seat` the game applied, from the game's own record. */
async function actionsOf(host: GameHost, seat: SeatId): Promise<number> {
  return (await host.gameRecord())?.actions.filter((a) => a.seat === seat).length ?? -1;
}

describe('a guest who drops for a while', () => {
  test(
    'the game goes on to their decision, waits, and they come back to the whole game',
    async () => {
      const host = new GameHost({ clock });
      const { page, guest, end } = await sitDown(host);
      end.cut();
      // The host's page hears of it and keeps playing until the game needs the guest.
      await hostPlays(host, page, 10);
      expect(page.view.decidingSeat).toBe(1);
      expect(page.latest?.players?.find((p) => p.seat === 1)?.away).toBe(true);
      expect(
        waitingStatus({
          view: page.view,
          thinking: false,
          planning: false,
          deciding: null,
          ...(page.latest?.players === undefined ? {} : { players: page.latest.players }),
        }),
      ).toBe('Waiting for Ana (reconnecting)');
      // Nothing moves while the guest is away.
      const stuck = await host.act({ kind: 'keepHand' });
      expect(stuck.error).toBe('It is not your decision.');
      // Back, with a new connection: the whole log and the question waiting for them.
      connectGuest(host, guest);
      const back = await guest.start();
      expect(back.snapshot.logReset).not.toBeNull();
      expect(guest.view.pending?.kind).toBe('mulligan');
      expect(guest.log.map((e) => e.action?.index)).toEqual(page.log.map((e) => e.action?.index));
      await guest.sync();
      expect(page.latest?.players?.find((p) => p.seat === 1)?.away).toBeUndefined();
      // And play goes on.
      await playOn(host, page, guest, 30);
      expect([...page.snapshots, ...guest.snapshots].filter((s) => s.error !== null)).toHaveLength(
        0,
      );
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'an action whose answer was lost is applied once, however often it is sent again',
    async () => {
      const host = new GameHost({ clock });
      const { page, guest, end } = await sitDown(host);
      page.take(await host.act({ kind: 'keepHand' }));
      await guest.sync();
      expect(guest.view.pending?.kind).toBe('mulligan');
      // The guest keeps; the host applies it, and the connection drops before the answer leaves.
      end.loseNextReply = true;
      void guest.act({ kind: 'keepHand' });
      await end.whenCut;
      const applied = await actionsOf(host, 1);
      expect(applied).toBe(1);
      const count = page.view.decidingSeat;
      // Back: the page does not know whether its keep counted, so it sends the same request again, twice.
      connectGuest(host, guest);
      await guest.start();
      const request = guest.last;
      if (request === null) throw new Error('no request was sent');
      const again = await guest.request(request);
      const twice = await guest.request(request);
      expect(again.error).toBeNull();
      expect(twice.error).toBeNull();
      expect(await actionsOf(host, 1)).toBe(applied);
      expect(page.view.decidingSeat).toBe(count);
      // A new request is applied as usual.
      await playOn(host, page, guest, 20);
      expect(await actionsOf(host, 1)).toBeGreaterThan(applied);
    },
    GAME_TIMEOUT_MS,
  );

  test('an action that never reached the host is applied when it is sent again', async () => {
    const host = new GameHost({ clock });
    const { page, guest, end } = await sitDown(host);
    page.take(await host.act({ kind: 'keepHand' }));
    await guest.sync();
    end.cut();
    // Sent into the dead connection: it never arrives, and its answer never comes.
    void guest.act({ kind: 'keepHand' });
    expect(await actionsOf(host, 1)).toBe(0);
    connectGuest(host, guest);
    await guest.start();
    const request = guest.last;
    if (request === null) throw new Error('no request was sent');
    const sent = await guest.request(request);
    expect(sent.error).toBeNull();
    expect(await actionsOf(host, 1)).toBe(1);
  });

  test('after the grace period the host may concede for the absent player, not before', async () => {
    let t = 0;
    const host = new GameHost({ clock: () => t });
    const { page, end } = await sitDown(host);
    expect((await host.resolveAbsent(1, 'concede')).error).toBe('That player is connected.');
    end.cut();
    await hostPlays(host, page, 10);
    expect(page.view.decidingSeat).toBe(1);
    t += RECONNECT_GRACE_MS - 1;
    const early = await host.resolveAbsent(1, 'concede');
    expect(early.error).toBe('That player may still come back: the wait is not over.');
    expect(early.players?.find((p) => p.seat === 1)?.graceOver).toBeUndefined();
    t += 1;
    const conceded = page.take(await host.resolveAbsent(1, 'concede'));
    expect(conceded.error).toBeNull();
    expect(conceded.view.seats[1]?.hasLost).toBe(true);
    // The host and the AI play on.
    await hostPlays(host, page, 40);
    expect(page.snapshots.flatMap((s) => s.steps).some((s) => s.seat === 2)).toBe(true);
  });

  test(
    'or let the built-in AI play the seat from then on',
    async () => {
      let t = 0;
      const host = new GameHost({ clock: () => t });
      const { page, end } = await sitDown(host);
      end.cut();
      await hostPlays(host, page, 10);
      t += RECONNECT_GRACE_MS;
      expect(page.take(await host.resolveAbsent(1, 'ai')).error).toBeNull();
      expect(page.latest?.players?.map((p) => p.seat)).toEqual([0]);
      expect(page.log.some((e) => e.seat === 1 && /built-in AI/.test(e.text))).toBe(true);
      await hostPlays(host, page, 40);
      expect(await actionsOf(host, 1)).toBeGreaterThan(0);
      expect(() => host.connect(1, () => undefined)).toThrow(/not a seat a guest plays/);
    },
    GAME_TIMEOUT_MS,
  );
});
