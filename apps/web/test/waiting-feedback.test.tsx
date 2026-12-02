/**
 * The feedback after the player answers while the opponents decide: the button that sent the answer is
 * locked at once, a second click sends nothing, the bar says who it waits on ("Waiting for Opponent 2",
 * "Opponent 2: Claude is planning"), and the next decision unlocks it. The host is in-process; its answers
 * are held until the test lets them through, as a slow AI or a call to Claude would.
 */
import type { PlanAdvisor, PlanReply, PlanRequest } from '@commander-arena/ai';
import type { Action, GameView, SeatId } from '@commander-arena/engine';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { ClaudeSession } from '../src/game/claude/session';
import { GameHost } from '../src/game/host';
import type { GameClient, Snapshot } from '../src/game/protocol';
import { createAppStore } from '../src/store';
import { ClaudeProvider } from '../src/ui/claude-context';
import { DecisionLayer } from '../src/ui/decisions/DecisionLayer';
import type { BarModel } from '../src/ui/decisions/model';
import { lockedBar, waitingStatus } from '../src/ui/decisions/waiting-status';
import { StoreProvider } from '../src/ui/store-context';

vi.setConfig({ testTimeout: 30_000 });

const table = {
  seed: 7,
  humanDeck: 'white-knights',
  aiDeck: 'swamp-forest',
  opponents: [{ deck: 'swamp-forest' }, { deck: 'white-knights' }],
};

/** An in-process host whose `act` answers only when the test releases it; counts the actions sent. */
function heldClient() {
  const host = new GameHost({ clock: () => 0 });
  const gates: (() => void)[] = [];
  const sent: Action[] = [];
  let hold = false;
  const client: GameClient = {
    newGame: (o) => host.newGame(o),
    undo: () => host.undo(),
    gameRecord: () => host.gameRecord(),
    setDecidingListener: (listener) => host.setDecidingListener(listener),
    act: async (action: Action): Promise<Snapshot> => {
      sent.push(action);
      const reply = await host.act(action);
      if (hold) await new Promise<void>((resolve) => gates.push(resolve));
      return reply;
    },
  };
  return {
    client,
    sent,
    holdReplies: (on: boolean) => {
      hold = on;
    },
    release: () => gates.shift()?.(),
  };
}

/** A Claude session with one call in flight, answered when the test says (`resolve`). */
function sessionPlanning() {
  let resolve: (reply: PlanReply) => void = () => undefined;
  const pending: PlanAdvisor = {
    plan: () =>
      new Promise<PlanReply>((r) => {
        resolve = r;
      }),
    check: () => Promise.reject(new Error('unused')),
  };
  const session = new ClaudeSession({ readKey: () => 'k', makeAdvisor: () => pending });
  const advisor = session.advisorForGame();
  if (advisor === null) throw new Error('expected an advisor');
  const call = advisor.plan({} as PlanRequest);
  return {
    session,
    done: async () => {
      resolve({ ok: false, failure: 'error', message: 'done', model: null });
      await call;
    },
  };
}

/** The decision layer as markup, reading the store's current state (server rendering reads the initial one). */
function render(store: ReturnType<typeof createAppStore>, session?: ClaudeSession): string {
  const live: typeof store = { ...store, getInitialState: () => store.getState() };
  const layer = (
    <StoreProvider store={live}>
      <DecisionLayer>
        <div />
      </DecisionLayer>
    </StoreProvider>
  );
  return renderToStaticMarkup(
    session === undefined ? layer : <ClaudeProvider session={session}>{layer}</ClaudeProvider>,
  );
}

const primaryButton = (html: string) => /<button[^>]*data-dec-primary=""[^>]*>/.exec(html)?.[0];
const statusText = (html: string) =>
  (/<p class="dec-thinking"[^>]*>(.*?)<\/p>/s.exec(html)?.[1] ?? '').replace(/<[^>]*>/g, '');

/** A table game (two opponents) where the player holds priority, with Full Control so the autopilot never passes. */
async function atPriority() {
  const held = heldClient();
  const store = createAppStore({ client: held.client });
  await held.client.setDecidingListener?.((seat) => store.getState().noteDeciding(seat));
  store.getState().setSettings({ fullControl: true });
  await store.getState().startGame(table);
  for (let i = 0; i < 20; i += 1) {
    const pending = store.getState().snapshot?.view.pending;
    if (pending?.kind === 'priority') break;
    if (pending?.kind !== 'mulligan') throw new Error(`unexpected ${pending?.kind}`);
    await store.getState().act({ kind: 'keepHand' });
  }
  expect(store.getState().snapshot?.view.pending?.kind).toBe('priority');
  return { ...held, store };
}

describe('the bar after the player answers', () => {
  test('the button locks at once, a second click sends nothing, and the next decision unlocks it', async () => {
    const { store, sent, holdReplies, release } = await atPriority();
    const before = render(store);
    expect(primaryButton(before)).not.toContain('disabled');
    expect(before).toContain('aria-busy="false"');

    holdReplies(true);
    const count = sent.length;
    const acting = store.getState().act({ kind: 'pass' });
    // Before the game answers: the same question, its buttons locked and the bar busy.
    const waiting = render(store);
    expect(primaryButton(waiting)).toContain('disabled=""');
    expect(waiting).toContain('aria-busy="true"');
    expect(waiting).toContain('data-awaiting="true"');

    // A double click: the second one is dropped, never sent.
    await store.getState().act({ kind: 'pass' });
    await store.getState().act({ kind: 'pass' });
    // Let the host run the opponents until it holds its answer.
    await vi.waitFor(() => expect(sent.length).toBe(count + 1));

    holdReplies(false);
    release();
    await acting;
    expect(sent.length).toBe(count + 1);
    const after = render(store);
    expect(store.getState().snapshot?.view.pending).not.toBeNull();
    expect(after).toContain('aria-busy="false"');
    expect(primaryButton(after)).not.toContain('disabled');

    // The new decision takes a click again.
    await store.getState().act({ kind: 'pass' });
    expect(sent.length).toBe(count + 2);
  });

  test('while Claude plans, the bar names the seat the host reported deciding', async () => {
    const { store, holdReplies, release } = await atPriority();
    const { session, done } = sessionPlanning();
    expect(statusText(render(store, session))).toBe('Claude is planning...');

    holdReplies(true);
    const acting = store.getState().act({ kind: 'pass' });
    await vi.waitFor(() => expect(store.getState().deciding).not.toBeNull());
    const seat = store.getState().deciding;
    expect([1, 2]).toContain(seat);
    expect(statusText(render(store, session))).toBe(`Opponent ${seat}: Claude is planning...`);

    await done();
    expect(statusText(render(store, session))).toBe('');
    release();
    await acting;
    // The answer clears the seat.
    expect(store.getState().deciding).toBeNull();
  });

  test('conceding while the game has not answered is not dropped', async () => {
    const { store, sent, holdReplies, release } = await atPriority();
    holdReplies(true);
    const acting = store.getState().act({ kind: 'pass' });
    const conceding = store.getState().act({ kind: 'concede' });
    await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0));
    holdReplies(false);
    release();
    await acting;
    await conceding;
    expect(sent.at(-1)).toEqual({ kind: 'concede' });
    expect(store.getState().snapshot?.view.result).not.toBeNull();
  });
});

describe('the host reports who decides', () => {
  test('each AI seat that decides during an action is reported, never the human', async () => {
    const host = new GameHost({ clock: () => 0 });
    const seen: SeatId[] = [];
    await host.setDecidingListener((seat) => seen.push(seat));
    let snap = (await host.newGame(table)).snapshot;
    for (let i = 0; i < 4 && snap.view.pending?.kind === 'mulligan'; i += 1) {
      snap = await host.act({ kind: 'keepHand' });
    }
    snap = await host.act({ kind: 'pass' });
    const aiSeats = new Set(snap.steps.map((s) => s.seat).filter((s) => s !== 0));
    expect(aiSeats.size).toBeGreaterThan(0);
    for (const seat of aiSeats) expect(seen).toContain(seat);
    expect(seen).not.toContain(0);
  });

  test('a listener that throws changes nothing in the game', async () => {
    const quiet = new GameHost({ clock: () => 0 });
    const loud = new GameHost({ clock: () => 0 });
    await loud.setDecidingListener(() => {
      throw new Error('listener failed');
    });
    const a = await quiet.newGame(table);
    const b = await loud.newGame(table);
    expect(b.snapshot.view).toEqual(a.snapshot.view);
    const pa = await quiet.act({ kind: 'keepHand' });
    const pb = await loud.act({ kind: 'keepHand' });
    expect(pb.view).toEqual(pa.view);
  });
});

describe('the words of the waiting line', () => {
  const view = (seats: number, decidingSeat: SeatId | null = 0) =>
    ({
      viewer: 0,
      decidingSeat,
      seats: Array.from({ length: seats }, () => ({})),
    }) as unknown as GameView;

  test('nothing while the request is young and Claude is not planning', () => {
    expect(waitingStatus({ view: view(3), thinking: false, planning: false, deciding: 2 })).toBe(
      null,
    );
  });

  test('the seat the host reported, else the opponents together', () => {
    const at = (seats: number, deciding: SeatId | null) =>
      waitingStatus({ view: view(seats), thinking: true, planning: false, deciding });
    expect(at(3, 2)).toBe('Waiting for Opponent 2');
    expect(at(4, 3)).toBe('Waiting for Opponent 3');
    expect(at(3, null)).toBe('Waiting for opponents');
    expect(at(2, 1)).toBe('Waiting for the opponent');
    expect(at(2, null)).toBe('Waiting for the opponent');
  });

  test('the seat the view says decides when the host reported none', () => {
    expect(
      waitingStatus({ view: view(3, 1), thinking: true, planning: false, deciding: null }),
    ).toBe('Waiting for Opponent 1');
  });

  test('Claude planning shows at once, with the seat when it is known', () => {
    const at = (seats: number, deciding: SeatId | null) =>
      waitingStatus({ view: view(seats), thinking: false, planning: true, deciding });
    expect(at(3, 2)).toBe('Opponent 2: Claude is planning');
    expect(at(2, 1)).toBe('Opponent: Claude is planning');
    expect(at(3, null)).toBe('Claude is planning');
  });

  test('a locked bar disables every button and the cancel, and keeps the words', () => {
    const run = () => undefined;
    const bar: BarModel = {
      prompt: 'Resolve?',
      detail: null,
      buttons: [
        { key: 'p', label: 'Resolve', variant: 'primary', disabled: false, hint: null, run },
      ],
      cancel: { key: 'c', label: 'Cancel', variant: 'secondary', disabled: false, hint: null, run },
      inOverlay: false,
    };
    const locked = lockedBar(bar);
    expect(locked.prompt).toBe('Resolve?');
    expect(locked.buttons.every((b) => b.disabled)).toBe(true);
    expect(locked.cancel?.disabled).toBe(true);
    expect(bar.buttons[0]?.disabled).toBe(false);
  });
});
