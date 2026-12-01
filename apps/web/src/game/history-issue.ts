/**
 * "Submit my games": the GitHub issue that carries the player's game history. The games are far too big for an issue's description
 * (65,536 characters) or a prefilled address (`MAX_ISSUE_URL_LENGTH`), so they travel as a downloaded file the player attaches to the
 * issue; the address only fills the title, the label and a short body that says to drag the file in. Like the other issues of the
 * app, nothing is sent by the app: the player presses Submit on GitHub. No React.
 */
import { HISTORY_FILE_NAME } from '@commander-arena/cards';
import { ISSUES_NEW_URL } from '../import/deck-issue';
import { type VersionInfo, versionLine } from '../version';

/** The label the issue gets (GitHub's "new issue" page applies the existing labels named in `labels`). */
export const HISTORY_LABELS = ['game-history'] as const;

/** What the page says before the download: what becomes public, and that GitHub needs an account. */
export const HISTORY_PUBLIC_WARNING =
  "The file holds every game kept on this device: every move and the full decklist of every deck in them, yours and the opponents'. If you attach it to the issue it becomes public on GitHub, readable by anyone. Submitting needs a GitHub account.";

/** The line that says where the games are kept. */
export const HISTORY_LOCAL_NOTE =
  'Finished games are kept on this device only, in this browser; nothing is sent unless you submit them.';

export interface HistoryIssue {
  readonly title: string;
  readonly body: string;
  readonly url: string;
}

/** The new-issue page of a submission of `games` games. */
export function historyIssue(games: number, version: VersionInfo): HistoryIssue {
  const title = `My games (${games} ${games === 1 ? 'game' : 'games'})`;
  const body = [
    `**Drag the file \`${HISTORY_FILE_NAME}\` that was just downloaded into this box**, then press Submit.`,
    `It holds ${games} finished ${games === 1 ? 'game' : 'games'} played against the AI, to find decisions where the AI plays worse than a person (\`node tools/ai/human-compare.ts\`).`,
    'Everything in the file (every move and every decklist) is public once this issue is submitted.',
    versionLine(version),
  ].join('\n\n');
  const url = `${ISSUES_NEW_URL}?title=${encodeURIComponent(title)}&labels=${encodeURIComponent(HISTORY_LABELS.join(','))}&body=${encodeURIComponent(body)}`;
  return { title, body, url };
}

/** The size of the history as the page says it: "3 games (120 KB)". */
export function historySizeText(games: number, bytes: number): string {
  if (games === 0) return 'No games kept yet.';
  const size =
    bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(bytes / 1024))} KB`
      : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${games} ${games === 1 ? 'game' : 'games'} (${size})`;
}
