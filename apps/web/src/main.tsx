import { proxy } from 'comlink';
import 'mana-font/css/mana.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { autostartAi } from './game/autostart';
import { ClaudeSession, fakeModeFrom, withClaudeAdvisor } from './game/claude/session';
import { createWorkerClient } from './game/client';
import { GameHistory, historyGameOf } from './game/game-history';
import { createIdbHistoryBackend } from './game/history-idb';
import { overrideFromParams } from './game/play-out-pool';
import { loadStoredSeatNames } from './game/seat-name';
import { autostartAiDelay, fakeClaudeDelay, withSlowOpponent } from './game/slow-opponent';
import { createImportEnvironment } from './import';
import { animationGate } from './policy/animation-gate';
import {
  CHALLENGES,
  createPrecons,
  SHIPPED,
  startOptionsFor,
  startTableOptionsFor,
} from './precons';
import { createAppStore } from './store';
import { ClaudeProvider } from './ui/claude-context';
import { HistoryProvider } from './ui/history-context';
import { ImportProvider } from './ui/import/import-context';
import { applyStoredCombatAnimations } from './ui/panels/animations';
import { applyStoredTextSize } from './ui/panels/text-size';
import { PreconsProvider } from './ui/precons-context';
import { StoreProvider } from './ui/store-context';
import { VERSION_INFO } from './version';
import './styles.css';

applyStoredTextSize();
applyStoredCombatAnimations();
loadStoredSeatNames();
const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');
// `&aidelay=<ms>` (with `?autostart`, test seam of D-174) holds back the answers in which the AI acted.
const params = new URLSearchParams(window.location.search);
const aiDelay = params.get('autostart') === null ? null : autostartAiDelay(params);
const worker = createWorkerClient(overrideFromParams(params));
// The Claude opponent (issue 624): the page holds the key and calls Claude; the Worker gets a Comlink proxy of the
// advisor. `?fakeclaude=ok|fail` (a test seam) answers without the network.
const fakeDelay = fakeClaudeDelay(params);
const claude = new ClaudeSession({
  fake: fakeModeFrom(params),
  ...(fakeDelay === null ? {} : { fakeDelayMs: fakeDelay }),
});
const withClaude = withClaudeAdvisor(worker, claude, (advisor) => proxy(advisor));
const client = aiDelay === null ? withClaude : withSlowOpponent(withClaude, aiDelay);
// Every finished game is kept on this device (IndexedDB), for "Share my games" in the menu.
const history = new GameHistory(createIdbHistoryBackend());
const store = createAppStore({
  client,
  autoPassDelayMs: 160,
  animationGate,
  onGameEnd: (record, result, turns) => {
    void history.save(historyGameOf(record, VERSION_INFO, result, turns)).catch(() => undefined);
  },
});
// The Worker tells the page which AI seat decides while it plays, for "Waiting for Opponent 2…" in the bar.
void worker.setDecidingListener?.(proxy((seat: number) => store.getState().noteDeciding(seat)));
const importEnvironment = createImportEnvironment();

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
              <App />
            </ClaudeProvider>
          </HistoryProvider>
        </PreconsProvider>
      </ImportProvider>
    </StoreProvider>
  </StrictMode>,
);
