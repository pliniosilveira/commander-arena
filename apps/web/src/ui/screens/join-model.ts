/**
 * The words of a multiplayer table's pages (SPEC 4.5, issue 753 step 3), as plain functions: what each seat's state looks like, and
 * for each thing that can go wrong on a guest's page, what happened and what to do about it, in plain language.
 */
import type { GuestProblem, GuestView } from '../../net/multiplayer';
import type { LobbySeat } from '../../net/wire';

/** What the player can do about a problem: the join page shows it as a button. */
export type ProblemAction = 'reload' | 'retry' | 'home' | 'wait';

export interface ProblemText {
  readonly title: string;
  readonly body: string;
  readonly action: ProblemAction;
}

const NEW_LINK = 'Ask your friend for a new link.';

export function problemText(problem: GuestProblem): ProblemText {
  switch (problem.kind) {
    case 'gone':
      return {
        title: 'This table is closed',
        body: `The link is old, or the host closed the table (tables also end after 24 hours). ${NEW_LINK}`,
        action: 'home',
      };
    case 'closed':
      switch (problem.code) {
        case 'expired':
          return {
            title: 'This table has expired',
            body: `Tables last 24 hours. ${NEW_LINK}`,
            action: 'home',
          };
        case 'host-gone':
          return {
            title: 'The host is gone',
            body: `The host’s page was closed for more than 10 minutes, so the table ended. ${NEW_LINK}`,
            action: 'home',
          };
        default:
          return {
            title: 'The host closed the table',
            body: 'Ask your friend for a new link if you want to play again.',
            action: 'home',
          };
      }
    case 'full':
      return {
        title: 'The table is full',
        body: 'A game has at most 4 players and every place is taken. Keep this page open: you join by yourself as soon as a place frees up. Or ask the host to make room.',
        action: 'wait',
      };
    case 'refused':
      switch (problem.code) {
        case 'version':
          return {
            title: 'You and the host have different versions',
            body: 'Commander Arena was updated, and your page and the host’s are not on the same version. Reload this page. If this comes back, ask the host to reload theirs and send you a new link.',
            action: 'reload',
          };
        case 'full':
          return {
            title: 'The table is full',
            body: 'A game has at most 4 players and every place is taken. Ask the host to make room, then reload this page.',
            action: 'reload',
          };
        case 'started':
          return {
            title: 'The game started without you',
            body: 'The host started before you were ready. Ask them to go back to the lobby after this game, then reload this page.',
            action: 'reload',
          };
        case 'replaced':
          return {
            title: 'The AI plays your seat now',
            body: 'You were away for a while, and the host handed your seat to the AI so the game could go on. You can play the next game when the host goes back to the lobby.',
            action: 'home',
          };
        case 'removed':
          return {
            title: 'You were removed from the table',
            body: 'The host took you off this table. If that was a mistake, ask them for a new link.',
            action: 'home',
          };
        default:
          return { title: 'The host turned you away', body: problem.reason, action: 'home' };
      }
    case 'failed':
      if (problem.inGame === true) {
        return {
          title: 'Could not reconnect to the host',
          body: 'Your page has had no connection to the host for more than 10 minutes. Check your network (Wi-Fi, a VPN), then press Try again: the game is still on if the host is.',
          action: 'retry',
        };
      }
      return {
        title: 'Could not connect to the host',
        body: problem.relay
          ? 'Neither a direct connection nor our relay server got through. Try another network or turn off a VPN, on your side or the host’s. Then press Try again.'
          : 'A direct connection did not get through, and our relay server is not available right now. Try another network or turn off a VPN, then press Try again.',
        action: 'retry',
      };
  }
}

/** The line under the guest's table: where the page stands. */
export function statusText(view: GuestView): string {
  const status = view.status;
  switch (status.kind) {
    case 'idle':
      return '';
    case 'connecting':
      return view.hostOnline
        ? 'Connecting to the host…'
        : 'The host is not at the table right now. Keep this page open: you connect as soon as they are back.';
    case 'lobby': {
      const ended = view.endedEarly ? 'The host ended the game. ' : '';
      if (status.deck !== 'ok')
        return `${ended}Joined ${status.hostName}’s table. The host is checking your deck…`;
      return status.ready
        ? `${ended}You are ready. Waiting for ${status.hostName} to start the game…`
        : `${ended}Joined ${status.hostName}’s table. Press Ready when you are set.`;
    }
    case 'deck-refused':
      return `The host cannot use this deck: ${status.reason} Choose another deck.`;
    case 'playing':
      return 'A game is on. The others play on without you; you can play the next one when the host goes back to the lobby.';
    case 'reconnecting':
      return 'Reconnecting to the host…';
    case 'refused':
      return status.reason;
    case 'closed':
      return `The table is closed: ${status.reason}`;
    case 'left':
      return 'You left the table.';
  }
}

/** A seat's state in a few words: who is linked, how, and how fast. */
export function seatStateText(seat: LobbySeat): string {
  if (seat.kind === 'host') return 'Host';
  if (seat.kind === 'ai') return 'AI player';
  switch (seat.state) {
    case 'connecting':
      return 'Joining…';
    case 'away':
      return 'Reconnecting…';
    case 'left':
      return 'Left';
    case 'connected': {
      const parts = ['Connected'];
      if (seat.path === 'direct') parts.push('direct');
      if (seat.path === 'relay') parts.push('via relay');
      if (seat.ping !== null) parts.push(`${seat.ping} ms`);
      return parts.join(' · ');
    }
  }
}

/** What a seat is called in the lobby: a player by name, an AI by its deck. */
export function seatName(seat: LobbySeat): string {
  return seat.kind === 'ai' ? `${seat.deck ?? 'AI'} (AI)` : seat.name;
}

/**
 * What a guest's game screen says about its connection (issue 753 step 4): a line while it is down and coming back (the host's page
 * is away, or this page's own connection dropped), or the end, when the connection is gone for good. Null when all is well.
 */
export type ConnectionNotice =
  | { readonly kind: 'notice'; readonly text: string }
  | { readonly kind: 'ended'; readonly problem: ProblemText };

export function connectionNotice(view: GuestView): ConnectionNotice | null {
  if (view.problem !== null && view.problem.kind !== 'full') {
    return { kind: 'ended', problem: problemText(view.problem) };
  }
  const status = view.status.kind;
  if (status !== 'playing' && status !== 'reconnecting') return null;
  if (!view.hostOnline) return { kind: 'notice', text: 'The host is reconnecting…' };
  if (status === 'reconnecting') return { kind: 'notice', text: 'Reconnecting…' };
  return null;
}
