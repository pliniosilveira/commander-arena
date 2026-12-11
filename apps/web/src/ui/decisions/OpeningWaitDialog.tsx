import type { GameView } from '@commander-arena/engine';
import { myHand, plural } from './lookup';
import { OpeningHandDialog } from './Overlays';
import { OPENING_STATE_TEXT, type OpeningWait } from './opening-wait';

/** The opening hand of a player who is not asked now, and who is still deciding (`opening-wait.ts`). */
export function OpeningWaitDialog({ view, wait }: { view: GameView; wait: OpeningWait }) {
  return (
    <OpeningHandDialog
      view={view}
      ids={myHand(view).map((o) => o.id)}
      label="Waiting for the other players"
      className="dec-opening-wait"
      title={
        wait.mine === 'kept'
          ? 'You kept your hand'
          : wait.mine === 'mulligan'
            ? 'You take a mulligan'
            : 'Your opening hand'
      }
      sub={
        wait.mine === 'kept'
          ? 'Waiting for the other players to decide on theirs.'
          : wait.mine === 'mulligan'
            ? `You draw your new hand once everyone has declared; ${wait.deciding} decides now.`
            : `Have a look while you wait: ${wait.deciding} decides first, then it is your turn to keep or mulligan.`
      }
    >
      <ul className="dec-opening-rows">
        {wait.rows.map((row) => (
          <li key={row.seat} className={`dec-opening-row is-${row.state}`}>
            <span>{row.name}</span>
            <span>
              {OPENING_STATE_TEXT[row.state]}
              {row.mulligans === 0 ? '' : ` · ${plural(row.mulligans, 'mulligan')}`}
            </span>
          </li>
        ))}
      </ul>
    </OpeningHandDialog>
  );
}
