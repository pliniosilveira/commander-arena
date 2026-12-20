import { lazy, Suspense } from 'react';
import { TableGame } from './ui/board/TableGame';
import { ClaudeScreen } from './ui/screens/ClaudeScreen';
import { JoinScreen } from './ui/screens/JoinScreen';
import { LobbyScreen } from './ui/screens/LobbyScreen';
import { Menu } from './ui/screens/Menu';
import { SettingsScreen } from './ui/screens/SettingsScreen';
import { useApp } from './ui/store-context';
import { VERSION_INFO, versionLine } from './version';

// The import screen pulls in the card pipeline (zod, the parser, the Scryfall client): load it on demand.
const ImportScreen = lazy(() =>
  import('./ui/import/ImportScreen').then((m) => ({ default: m.ImportScreen })),
);

// The campaigns pull in zod and the Anthropic SDK: load them on demand too.
const CampaignScreen = lazy(() =>
  import('./ui/campaign/CampaignScreen').then((m) => ({ default: m.CampaignScreen })),
);

const FAN_NOTICE =
  'Commander Arena is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. © Wizards of the Coast LLC. Card images from Scryfall.';

/**
 * The legal notice under every screen; the start screen adds the versions of the build (issue 104,
 * D-215) so a player can tell whether they run the latest app, engine and card parser.
 */
export function Footer({ showVersion = false }: { showVersion?: boolean }) {
  return (
    <footer className="fan-notice">
      <small>{FAN_NOTICE}</small>
      {showVersion && (
        <small
          className="fan-version"
          data-testid="app-version"
          title="App build: the git commit and its date. Engine and card parser: the version numbers of the rules engine and of the Oracle text parser."
        >
          {versionLine(VERSION_INFO)}
        </small>
      )}
    </footer>
  );
}

export function App() {
  const screen = useApp((s) => s.screen);
  // `data-settled` is true when a game is on screen and nothing is in flight: the view is the one
  // the game waits on. The Playwright tests act only then (e2e/harness/settle.ts).
  const settled = useApp((s) => s.screen === 'table' && s.snapshot !== null && !s.busy);
  const revision = useApp((s) => s.snapshot?.revision ?? 0);
  return (
    <div className="app" data-screen={screen} data-settled={settled} data-revision={revision}>
      {screen === 'menu' ? (
        <Menu />
      ) : screen === 'import' ? (
        <Suspense fallback={<p className="loading">Loading…</p>}>
          <ImportScreen />
        </Suspense>
      ) : screen === 'claude' ? (
        <ClaudeScreen />
      ) : screen === 'campaign' ? (
        <Suspense fallback={<p className="loading">Loading…</p>}>
          <CampaignScreen />
        </Suspense>
      ) : screen === 'settings' ? (
        <SettingsScreen />
      ) : screen === 'lobby' ? (
        <LobbyScreen />
      ) : screen === 'join' ? (
        <JoinScreen />
      ) : screen === 'loading' ? (
        <p className="loading">Shuffling…</p>
      ) : (
        <TableGame />
      )}
      <Footer showVersion={screen === 'menu'} />
    </div>
  );
}
