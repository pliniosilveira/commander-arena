/** The Claude badge by an opponent's name (`claude-badge.ts`); nothing in a game that is not against Claude. */
import { useState } from 'react';
import { useClaudePlanning } from '../claude-context';
import { useApp } from '../store-context';
import { claudeBadge } from './claude-badge';
import './claude.css';

export function ClaudeBadge({ seat }: { readonly seat: number }) {
  const status = useApp((s) => s.snapshot?.claudeStatus?.[seat]);
  const planning = useClaudePlanning();
  const [open, setOpen] = useState(false);
  if (status === undefined) return null;
  const badge = claudeBadge(status, planning);
  return (
    <span className="board-claude-wrap">
      {/* The key replays the highlight each time the state changes. */}
      <button
        key={badge.state}
        type="button"
        className={`board-claude board-claude-${badge.state}`}
        data-claude={badge.state}
        title={badge.detail}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {badge.label}
      </button>
      {open && (
        <span className="board-claude-detail" role="note">
          {badge.detail}
        </span>
      )}
    </span>
  );
}
