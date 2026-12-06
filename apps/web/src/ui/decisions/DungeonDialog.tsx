import type { Action, ChooseOptionDecision, GameView } from '@commander-arena/engine';
import { DUNGEONS } from '@commander-arena/engine';
import { useEffect, useRef } from 'react';
import { Art } from '../board/art';
import { Dialog } from './Dialog';
import { dungeonChoiceRows, dungeonOfQuestion, markerLine } from './dungeon-choice';
import { optionPrompt } from './option-picker';

/**
 * The modal of the two dungeon questions (issue 744): which room to move the venture marker into, and which dungeon to venture into.
 * Every answer says what it is: a room, the words of its room ability; a dungeon, its card and its rooms. For a room, the dungeon card
 * stands beside the buttons so the whole dungeon is in view. There is no way out: the venture cannot go on before it is answered.
 */
export function DungeonDialog({
  d,
  view,
  act,
}: {
  d: ChooseOptionDecision;
  view: GameView;
  act: (action: Action) => void;
}) {
  const rows = dungeonChoiceRows(d, view);
  const room = d.purpose === 'dungeonRoom';
  const current = room ? dungeonOfQuestion(view, d) : null;
  const where = room ? markerLine(view, d) : null;
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <Dialog
      label={room ? 'Choose a room' : 'Choose a dungeon'}
      className="dec-option dec-named dec-dungeon"
    >
      <h2 className="dec-title">
        {room ? (d.sourceName ?? 'Venture') : 'Venture into the dungeon'}
      </h2>
      <p className="dec-sub" data-option-prompt>
        {optionPrompt(d)}
      </p>
      {where === null ? null : <p className="dec-sub">{where}</p>}
      <div className="dec-dungeon-body">
        {current === null ? null : (
          <div className="dec-dungeon-card" data-dungeon-card={current}>
            <Art
              name={DUNGEONS[current].name}
              isToken
              helperCard
              version="normal"
              className="dec-dungeon-art"
            />
          </div>
        )}
        <ul className="dec-named-list">
          {rows.map((row, i) => (
            <li key={row.option}>
              <button
                ref={i === 0 ? first : undefined}
                type="button"
                className="dec-btn dec-btn-secondary dec-named-btn dec-dungeon-btn"
                data-option={row.option}
                onClick={() => act({ kind: 'chooseOption', option: row.option })}
              >
                {!room && row.dungeon !== null ? (
                  <Art
                    name={DUNGEONS[row.dungeon].name}
                    isToken
                    helperCard
                    version="normal"
                    className="dec-dungeon-thumb"
                  />
                ) : null}
                <span className="dec-named-label">{row.label}</span>
                {row.detail === '' ? null : <span className="dec-named-detail">{row.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
