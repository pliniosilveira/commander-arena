/**
 * The cache timer of a game against Claude, by "Priority" in the turn tracker (`game/claude/cache-timer.ts`): a
 * countdown that appears once the game has waited on the player for two minutes since Claude's last call, and runs
 * to the moment Claude's prompt cache expires. It only informs: nothing happens when it reaches zero, and it then
 * goes away. Never shown while Claude or another opponent is the one deciding, nor in a game without Claude.
 */
import { useEffect, useState } from 'react';
import { cacheTimer, timerClock, timerDetail } from '../../game/claude/cache-timer';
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
  return (
    <span className="pnl-cache-wrap">
      <button
        type="button"
        className={`pnl-cache${timer.remainingMs <= 60_000 ? ' pnl-cache-last' : ''}`}
        data-claude-timer={clock}
        title={detail}
        aria-label={`Claude's cache expires in ${clock}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Claude cache {clock}
      </button>
      {open && (
        <span className="pnl-cache-detail" role="note">
          {detail}
        </span>
      )}
    </span>
  );
}
