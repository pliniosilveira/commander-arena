import type { Action, ChooseOptionDecision, GameView } from '@commander-arena/engine';
import { useEffect, useRef } from 'react';
import { Dialog } from './Dialog';
import { nameOf, objectIndex } from './lookup';
import {
  returnUnlessDrawEarlier,
  returnUnlessDrawPrompt,
  returnUnlessDrawRows,
} from './return-unless-draw-words';

/**
 * The modal of "return that creature unless its controller has you draw a card" (Decoy Gambit, CR 101.4, 608.2d): the player whose creature the spell would return chooses to have the
 * controller of the spell draw a card instead, or lets the creature return. The choices of the opponents who chose before are shown (they are public). There is no way out: the
 * spell cannot go on before the choice.
 */
export function ReturnUnlessDrawDialog({
  d,
  view,
  act,
}: {
  d: ChooseOptionDecision;
  view: GameView;
  act: (action: Action) => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  const index = objectIndex(view);
  const names = {
    creature: d.punisher === undefined ? 'its creature' : nameOf(index, d.punisher.object),
    caster: index.get(d.source)?.controller,
    viewer: view.viewer,
    seatCount: view.seats.length,
  };
  return (
    <Dialog label="Draw a card or return" className="dec-option dec-named">
      <h2 className="dec-title">{d.sourceName}</h2>
      {d.sourceOracleText === '' ? null : <p className="dec-source-quote">{d.sourceOracleText}</p>}
      <p className="dec-sub" data-option-prompt>
        {returnUnlessDrawPrompt(d, names)}
      </p>
      {returnUnlessDrawEarlier(d, names).map((line) => (
        <p key={line} className="dec-sub">
          {line}
        </p>
      ))}
      <ul className="dec-named-list">
        {returnUnlessDrawRows(names).map((row, i) => (
          <li key={row.option}>
            <button
              ref={i === 0 ? first : undefined}
              type="button"
              className="dec-btn dec-btn-secondary dec-named-btn"
              data-option={row.option}
              onClick={() => act({ kind: 'chooseOption', option: row.option })}
            >
              <span className="dec-named-label">{row.label}</span>
              <span className="dec-named-detail">{row.detail}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
