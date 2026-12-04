import type { Action, ChooseOptionDecision } from '@commander-arena/engine';
import { useEffect, useRef, useState } from 'react';
import { Dialog } from './Dialog';
import {
  DRAW_ORDER_PROMPT,
  type DrawQuestion,
  drawListStart,
  drawPlan,
  drawRowViews,
  moveRow,
} from './draw-order';

/**
 * The modal of the order of the replacement effects of one draw (CR 616.1): one list of every effect that applies, the ones the player may decline ("you may instead": dredge,
 * Abundance) with a switch that starts on. The player moves the rows up and down and switches optional rows off; a row that is off is dimmed (it will not be applied), and a row below
 * one that replaces the draw with something that is not a draw is dimmed too, "not reached". The answer is the plan (`draw-order.ts`). There is no way out: the draw cannot be undone.
 */
export function DrawOrderDialog({
  d,
  question,
  act,
}: {
  d: ChooseOptionDecision;
  question: DrawQuestion;
  act: (action: Action) => void;
}) {
  const start = drawListStart(question);
  const [order, setOrder] = useState<string[]>(start.order);
  const [enabled, setEnabled] = useState<Set<string>>(start.enabled);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  const rows = drawRowViews(question, order, enabled);
  return (
    <Dialog label="Draw replacement" className="dec-option dec-named dec-draw-order">
      <h2 className="dec-title">Draw replacement</h2>
      {d.sourceOracleText === '' ? null : <p className="dec-source-quote">{d.sourceOracleText}</p>}
      <p className="dec-sub" data-option-prompt>
        {DRAW_ORDER_PROMPT}
      </p>
      <ol className="dec-named-list dec-draw-list">
        {rows.map((row, i) => (
          <li
            key={row.option}
            className={`dec-draw-row${row.off ? ' dec-draw-off' : ''}${
              row.notReached ? ' dec-draw-unreached' : ''
            }`}
            data-option={row.option}
            data-off={row.off ? '' : undefined}
            data-not-reached={row.notReached ? '' : undefined}
          >
            {row.optional ? (
              <label className="dec-draw-switch">
                <input
                  type="checkbox"
                  checked={row.enabled}
                  onChange={() =>
                    setEnabled((was) => {
                      const next = new Set(was);
                      if (!next.delete(row.option)) next.add(row.option);
                      return next;
                    })
                  }
                />
                <span>Use</span>
              </label>
            ) : null}
            <span className="dec-named-label">{row.label}</span>
            <span className="dec-named-detail">
              {row.notReached
                ? 'Not reached: the draw it would replace no longer happens'
                : row.detail}
            </span>
            <span className="dec-draw-move">
              <button
                type="button"
                className="dec-btn dec-btn-secondary"
                aria-label="Move up"
                disabled={i === 0}
                onClick={() => setOrder((was) => moveRow(was, i, -1))}
              >
                Up
              </button>
              <button
                type="button"
                className="dec-btn dec-btn-secondary"
                aria-label="Move down"
                disabled={i === rows.length - 1}
                onClick={() => setOrder((was) => moveRow(was, i, 1))}
              >
                Down
              </button>
            </span>
          </li>
        ))}
      </ol>
      <button
        ref={first}
        type="button"
        className="dec-btn dec-btn-primary"
        data-draw-order-confirm
        onClick={() => act({ kind: 'chooseOption', option: drawPlan(question, order, enabled) })}
      >
        Apply
      </button>
    </Dialog>
  );
}
