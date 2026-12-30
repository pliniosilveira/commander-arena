import { proxy } from 'comlink';
import 'mana-font/css/mana.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { createAccountApi } from './account/api';
import { type AccountNotice, AccountSync } from './account/sync';
import { autostartAi } from './game/autostart';
import { ClaudeSession, fakeModeFrom, withClaudeAdvisor } from './game/claude/session';
import { createWorkerClient } from './game/client';
import { GameHistory, historyGameOf } from './game/game-history';
import { createIdbHistoryBackend } from './game/history-idb';
import { overrideFromParams } from './game/play-out-pool';
import type { GameClient, Snapshot } from './game/protocol';
import { loadStoredSeatNames } from './game/seat-name';
import { autostartAiDelay, fakeClaudeDelay, withSlowOpponent } from './game/slow-opponent';
import { createIdbTableSave } from './game/table-save-idb';
import { unfinishedGameOf } from './game/unfinished-game';
import { createImportEnvironment } from './import';
import { GuestMultiplayer, HostMultiplayer, NewGameHook } from './net/multiplayer';
import { animationGate } from './policy/animation-gate';
import {
  CHALLENGES,
  createPrecons,
  SHIPPED,
  startOptionsFor,
  startTableOptionsFor,
} from './precons';
import { prepareGuestDeck } from './precons/multiplayer';
import { GameRecorder } from './records/recorder';
import { createAppStore } from './store';
import { AccountProvider } from './ui/account-context';
import { ClaudeProvider } from './ui/claude-context';
import { HistoryProvider } from './ui/history-context';
import { ImportProvider } from './ui/import/import-context';
import { MultiplayerProvider } from './ui/multiplayer-context';
import { applyStoredCombatAnimations } from './ui/panels/animations';
import { applyStoredCardSize } from './ui/panels/card-size';
import { applyStoredTextSize } from './ui/panels/text-size';
import { PreconsProvider } from './ui/precons-context';
import { StoreProvider } from './ui/store-context';
import { VERSION_INFO } from './version';
import './styles.css';

applyStoredTextSize();
applyStoredCardSize();
applyStoredCombatAnimations();
loadStoredSeatNames();
const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');
// `&aidelay=<ms>` (with `?autostart`, test seam of D-174) holds back the answers in which the AI acted.
const params = new URLSearchParams(window.location.search);
const aiDelay = params.get('autostart') === null ? null : autostartAiDelay(params);
// A guest's page (issue 753): opened from an invite link `?join=<table id>`. The game runs on the host's page; this page only
// shows its seat, so it starts no game Worker.
const joinParam = params.get('join');
const joinId = joinParam !== null && /^[A-Za-z0-9_-]{16}$/.test(joinParam) ? joinParam : null;
const versions = {
  build: VERSION_INFO.commit,
  engine: VERSION_INFO.engine,
  parser: VERSION_INFO.parser,
};
const guest =
  joinId === null
    ? null
    : new GuestMultiplayer({
        tableId: joinId,
        versions,
        fetch: (url, init) => fetch(url, init),
        location: window.location,
        now: () => Date.now(),
        storage: (() => {
          try {
            return window.sessionStorage;
          } catch {
            return null;
          }
        })(),
      });
const worker = guest === null ? createWorkerClient(overrideFromParams(params)) : null;
// The Claude opponent (issue 624): the page holds the key and calls Claude; the Worker gets a Comlink proxy of the
// advisor. `?fakeclaude=ok|fail` (a test seam) answers without the network.
const fakeDelay = fakeClaudeDelay(params);
const claude = new ClaudeSession({
  fake: fakeModeFrom(params),
  ...(fakeDelay === null ? {} : { fakeDelayMs: fakeDelay }),
});
// The host seats its guests right after a multiplayer game starts (issue 753).
const newGameHook = new NewGameHook();
function hostClient(gameWorker: GameClient): GameClient {
  const withClaude = withClaudeAdvisor(gameWorker, claude, (advisor) => proxy(advisor));
  return newGameHook.wrap(aiDelay === null ? withClaude : withSlowOpponent(withClaude, aiDelay));
}
const client: GameClient = worker === null ? (guest?.client as GameClient) : hostClient(worker);
// Every finished game is kept on this device (IndexedDB), for "Share my games" in the menu.
const history = new GameHistory(createIdbHistoryBackend());
const importEnvironment = createImportEnvironment();
const recorder = new GameRecorder(
  importEnvironment.records,
  (id) => SHIPPED.snapshots.some((precon) => precon.id === id),
  () => Date.now(),
);
const store = createAppStore({
  client,
  autoPassDelayMs: 160,
  watchDelayMs: 350,
  animationGate,
  onGameEnd: (record, result, turns) => {
    void history.save(historyGameOf(record, VERSION_INFO, result, turns)).catch(() => undefined);
  },
  // The record of the player's deck (issue 1222).
  onGameOver: (options, snapshot) => {
    void recorder.ended(options, snapshot).catch(() => undefined);
  },
  ...(guest === null ? {} : { initialScreen: 'join' as const }),
  // At a multiplayer table, leaving the game leads back to its lobby (issue 753 step 3): a guest concedes a game still going on;
  // the host ends the game for everyone and gets the lobby back with the same friends connected.
  leaveGame: () => {
    if (guest !== null) {
      guest.leaveGame(store.getState().snapshot?.view.result != null);
      return 'join';
    }
    if (host?.snapshot().inGame === true) {
      host.backToLobby();
      return 'lobby';
    }
    return null;
  },
});
// The Worker tells the page which AI seat decides while it plays, for "Waiting for Opponent 2…" in the bar.
void worker?.setDecidingListener?.(proxy((seat: number) => store.getState().noteDeciding(seat)));
// At a table of several humans the game moves on when another player acts: those snapshots come here (issue 753).
void worker?.setSnapshotListener?.(
  proxy((snapshot: Snapshot) => store.getState().receive(snapshot)),
);
if (guest !== null) {
  void guest.client.setSnapshotListener((snapshot) => store.getState().receive(snapshot));
  guest.client.onGame((game) => void store.getState().startGame(guest.optionsOf(game)));
  // Whether the game on screen is over: when the host goes back to the lobby before that, the guest's page follows at once.
  store.subscribe((state) => guest.noteGameOver(state.snapshot?.view.result != null));
  guest.client.subscribe((status) => {
    const { screen, snapshot } = store.getState();
    const onGame = screen === 'table' || screen === 'loading';
    if (status.kind === 'lobby' && onGame && snapshot?.view.result == null) {
      store.getState().backToMenu();
    }
  });
}
const host =
  worker === null
    ? null
    : new HostMultiplayer({
        worker,
        proxify: (fn) => proxy(fn),
        hook: newGameHook,
        versions,
        prepareDeck: (deck) =>
          prepareGuestDeck(deck, SHIPPED.snapshots, (scryfall) =>
            importEnvironment.serviceFor(scryfall),
          ),
        fetch: (url, init) => fetch(url, init),
        location: window.location,
        now: () => Date.now(),
        // The game of a table is saved by the game Worker; the page reads it to offer resuming it after a reload (issue 753 step 4),
        // and keeps the record of one that can no longer be resumed like any finished game's.
        save: createIdbTableSave(),
        onEnded: (saved) => {
          const game = unfinishedGameOf(saved);
          if (game !== null) void history.save(game).catch(() => undefined);
        },
      });
void host?.checkSaved();

// Optional accounts (SPEC 4.4): one `GET /api/me`; signed in, the saved decks sync. The sign-in comes back with `?account=<outcome>`,
// which is read once and taken out of the address.
const account = new AccountSync({
  api: createAccountApi((url, init) => fetch(url, init)),
  decks: importEnvironment.decks,
  records: importEnvironment.records,
  now: () => Date.now(),
  navigate: (url) => window.location.assign(url),
});
const ACCOUNT_NOTICES: readonly string[] = ['signed-in', 'cancelled', 'failed'];
const accountParam = params.get('account');
if (accountParam !== null) {
  const clean = new URL(window.location.href);
  clean.searchParams.delete('account');
  window.history.replaceState(null, '', clean);
}
void account.start(
  accountParam !== null && ACCOUNT_NOTICES.includes(accountParam)
    ? (accountParam as AccountNotice)
    : null,
);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') account.syncIfStale();
});

// The precons also know the player's saved decks and edited precons (D-215).
const precons = createPrecons(SHIPPED.snapshots, (client) => importEnvironment.serviceFor(client), {
  decks: importEnvironment.decks,
  client: importEnvironment.client,
});
const challenges = createPrecons(CHALLENGES.snapshots, (client) =>
  importEnvironment.serviceFor(client),
);
for (const problem of [...SHIPPED.problems, ...CHALLENGES.problems])
  console.warn(`Precon snapshot skipped: ${problem}`);

// `?autostart=<humanDeck>,<aiDeck>&seed=<n>[&freeMulligan=0][&ai=casual|normal]` skips the menu: used by the Playwright tests and for
// quick manual checks. An id is a real precon (prepared and checked like an imported deck, D-137)
// or, the one deliberate exception, a hidden test deck of game/precons.ts.
// The opponent of an autostart is `casual` unless `&ai=` names another (`game/autostart.ts`, D-164).
const autostart = params.get('autostart')?.split(',');
if (autostart?.length === 2) {
  const [humanDeck, aiDeck] = autostart;
  if (humanDeck !== undefined && aiDeck !== undefined) {
    const seed = Number(params.get('seed') ?? 1);
    void startOptionsFor(precons, {
      seed,
      humanDeck,
      aiDeck,
      freeMulligan: params.get('freeMulligan') !== '0',
      ai: autostartAi(params),
      allowHidden: true,
    }).then((result) => {
      if (result.ok) void store.getState().startGame(result.options);
      else store.getState().fail(result.reason);
    });
  }
}

// With three or four ids (`?autostart=<human>,<ai1>,<ai2>[,<ai3>]`) the game has that many seats.
if (autostart !== undefined && (autostart.length === 3 || autostart.length === 4)) {
  const [humanDeck, ...opponentDecks] = autostart;
  if (humanDeck !== undefined) {
    void startTableOptionsFor(precons, {
      seed: Number(params.get('seed') ?? 1),
      humanDeck,
      opponentDecks,
      freeMulligan: params.get('freeMulligan') !== '0',
      ai: autostartAi(params),
      allowHidden: true,
    }).then((result) => {
      if (result.ok) void store.getState().startGame(result.options);
      else store.getState().fail(result.reason);
    });
  }
}

createRoot(container).render(
  <StrictMode>
    <StoreProvider store={store}>
      <ImportProvider environment={importEnvironment}>
        <PreconsProvider precons={precons} challenges={challenges}>
          <HistoryProvider history={history}>
            <ClaudeProvider session={claude}>
              <AccountProvider account={account}>
                <MultiplayerProvider value={{ host, guest }}>
                  <App />
                </MultiplayerProvider>
              </AccountProvider>
            </ClaudeProvider>
          </HistoryProvider>
        </PreconsProvider>
      </ImportProvider>
    </StoreProvider>
  </StrictMode>,
);
