import type { GameView } from '@commander-arena/engine';
import { Dialog } from './Dialog';
import { myHand, plural } from './lookup';
import { Hand } from './Overlays';
import type { OpeningWait } from './opening-wait';

const STATE_TEXT = { kept: 'kept', deciding: 'deciding', waiting: 'waiting' } as const;

/** The opening hand of a player who is not asked now, and who is still deciding (`opening-wait.ts`). */
export function OpeningWaitDialog({ view, wait }: { view: GameView; wait: OpeningWait }) {
  const ids = myHand(view).map((o) => o.id);
  return (
    <Dialog label="Waiting for the other players" className="dec-mulligan dec-opening-wait" popup>
      <h2 className="dec-title">
        {wait.mine === 'kept' ? 'You kept your hand' : 'Your opening hand'}
      </h2>
      <p className="dec-sub">
        {wait.mine === 'kept'
          ? 'Waiting for the other players to decide on theirs.'
          : `Have a look while you wait: ${wait.deciding} decides first, then it is your turn to keep or mulligan.`}
      </p>
      <Hand view={view} ids={ids} selected={[]} />
      <ul className="dec-opening-rows">
        {wait.rows.map((row) => (
          <li key={row.seat} className={`dec-opening-row is-${row.state}`}>
            <span>{row.name}</span>
            <span>
              {STATE_TEXT[row.state]}
              {row.mulligans === 0 ? '' : ` · ${plural(row.mulligans, 'mulligan')}`}
            </span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
