import type { Action, ObjectId } from '@commander-arena/engine';
import { useState } from 'react';
import { defaultExiled, exileAction, toggleExiled } from './exile-cost';
import { type Index, nameOf } from './lookup';
import { Popover } from './Popover';
import type { AbilityChoice } from './priority';
import type { ChooserAnchor } from './ui-state';

/**
 * The form of a mana ability that exiles cards from your graveyard ("{1}{U}, {T}, Exile seven cards from your graveyard: Add {U}.", CR 118.3): the player ticks the cards (the oldest to
 * start) and the button makes the activation with exactly those.
 */
export function ExilePopover({
  anchor,
  choice,
  index,
  act,
  close,
}: {
  anchor: ChooserAnchor;
  choice: AbilityChoice;
  index?: Index | undefined;
  act: (action: Action) => void;
  close: () => void;
}) {
  const candidates = choice.exileCandidates ?? [];
  const count = choice.exileCount ?? 0;
  const [picked, setPicked] = useState<readonly ObjectId[]>(defaultExiled(candidates, count));
  return (
    <Popover anchor={anchor} className="dec-exile">
      <legend className="dec-popover-title">
        Exile {count} {count === 1 ? 'card' : 'cards'} from your graveyard
      </legend>
      <ul className="dec-exile-cards">
        {candidates.map((id) => (
          <li key={id}>
            <label>
              <input
                type="checkbox"
                checked={picked.includes(id)}
                onChange={() => setPicked((p) => toggleExiled(p, id, count))}
              />{' '}
              {index === undefined ? 'a card' : nameOf(index, id)}
            </label>
          </li>
        ))}
      </ul>
      <div className="dec-popover-row">
        <button
          type="button"
          className="dec-chip dec-chip-primary"
          disabled={picked.length !== count}
          onClick={() => act(exileAction(choice.action, picked))}
        >
          Exile {picked.length}/{count}
        </button>
        <button type="button" className="dec-chip" onClick={close}>
          Cancel
        </button>
      </div>
    </Popover>
  );
}
