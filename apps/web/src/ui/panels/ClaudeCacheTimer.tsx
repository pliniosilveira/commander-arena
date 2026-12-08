/**
 * The cache timer of a game against Claude, by "Priority" in the turn tracker (`game/claude/cache-timer.ts`): a
 * countdown that appears once the game has waited on the player for two minutes since Claude's last call, and runs
 * to the moment Claude's prompt cache may expire. Then it stays, in red, as "Taking too long", with no word of Claude
 * or the cache (those are in its tooltip), until Claude calls again. It only informs: nothing happens in the game.
 * Never shown while Claude or another opponent is the one deciding, nor in a game without Claude.
 */
import { useEffect, useState } from 'react';
import { cacheTimer, OVERDUE_LABEL, timerClock, timerDetail } from '../../game/claude/cache-timer';
import { awaitingReply } from '../../store';
import { useClaudeSession } from '../claude-context';
import { useApp } from '../store-context';

/** The wall clock, read again every second while `running`. */
function useSeconds(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  return now;
}

export function ClaudeCacheTimer() {
  // A game against Claude that waits on the player: a decision of theirs is on screen, and no answer of theirs is
  // on its way.
  const waiting = useApp(
    (s) =>
      s.snapshot !== null &&
      s.snapshot.claudeStatus !== undefined &&
      s.snapshot.view.result === null &&
      s.snapshot.view.pending !== null &&
      !s.passing &&
      !awaitingReply(s),
  );
  const { caches, inFlight } = useClaudeSession();
  const [open, setOpen] = useState(false);
  const running = waiting && inFlight === 0 && Object.keys(caches).length > 0;
  const now = useSeconds(running);
  const timer = running ? cacheTimer(caches, now) : null;
  if (timer === null) return null;
  const clock = timerClock(timer.remainingMs);
  const detail = timerDetail(timer);
  const tone = timer.overdue
    ? ' pnl-cache-over'
    : timer.remainingMs <= 60_000
      ? ' pnl-cache-last'
      : '';
  return (
    <span className="pnl-cache-wrap">
      <button
        type="button"
        className={`pnl-cache${tone}`}
        data-claude-timer={timer.overdue ? 'overdue' : clock}
        title={detail}
        aria-label={timer.overdue ? OVERDUE_LABEL : `Claude's cache is kept for another ${clock}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {timer.overdue ? OVERDUE_LABEL : `Claude cache ${clock}`}
      </button>
      {open && (
        <span className="pnl-cache-detail" role="note">
          {detail}
        </span>
      )}
    </span>
  );
}
