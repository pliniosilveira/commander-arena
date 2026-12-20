/**
 * The battle the story reached (issue 1175), in four steps: its enemy deck is built (once), the battle is fought as a real game,
 * a boss that beat the player can be fought again or left behind, and the DM tells what happened. An ordinary battle is fought
 * once, played by the built-in AI; a boss may be played by Claude.
 */
import { useState } from 'react';
import type { PendingBattle } from '../../campaign/schema';
import { awaitsBossChoice } from '../../campaign/world';

export interface BattleActions {
  /** Enemy decks can be built on this page. */
  readonly canPrepare: boolean;
  /** Claude can play a boss (the player's key is saved). */
  readonly claudeBoss: boolean;
  readonly onPrepare: () => void;
  /** Starts the game; `claude` when Claude plays the boss. */
  readonly onFight: (claude: boolean) => void;
  /** Goes on with the story after the last game, a boss defeat included. */
  readonly onAftermath: () => void;
  /** Why the battle cannot be fought yet (a quest card is not in the deck), or null. */
  readonly blocked: string | null;
}

const times = (n: number) => (n === 1 ? 'once' : `${n} times`);

export function BattleCard({
  pending,
  busy,
  actions,
}: {
  pending: PendingBattle;
  busy: boolean;
  actions: BattleActions;
}) {
  const { spec } = pending;
  // A boss fought again: whoever played it last time, unless the player changes it.
  const [claude, setClaude] = useState(
    actions.claudeBoss && (pending.result === null || pending.result.claude),
  );
  const choice = awaitsBossChoice(pending);
  const fightable = pending.deck !== null && (pending.result === null || choice);

  return (
    <section className="cmp-battle" aria-labelledby="cmp-battle-h">
      <p className="cmp-battle-kind">{spec.boss ? 'Boss battle' : 'Battle'}</p>
      <h3 id="cmp-battle-h">{spec.title}</h3>
      <p>{spec.enemy}</p>
      {spec.commander !== null && (
        <p className="cmp-help">The enemy's commander: {spec.commander}</p>
      )}

      {pending.deck === null &&
        (busy ? (
          <p className="cmp-help" aria-busy="true">
            Claude is building the enemy's deck. This can take a minute or two.
          </p>
        ) : actions.canPrepare ? (
          <>
            <p className="cmp-help">
              Claude builds the enemy's deck first, from this description. It adds to the cost of
              the campaign, and it is built only once.
            </p>
            <button type="button" className="scr-btn scr-btn-primary" onClick={actions.onPrepare}>
              Prepare the battle
            </button>
          </>
        ) : (
          <p className="cmp-help">Enemy decks cannot be built on this page.</p>
        ))}

      {choice && (
        <p className="cmp-lost" role="status">
          You lost this battle {times(pending.losses)}. Fight it again, or go on: the story
          continues either way, with what the defeat costs you.
        </p>
      )}

      {fightable && pending.deck !== null && (
        <div className="cmp-fight">
          <p className="cmp-help">Enemy deck: {pending.deck.name}</p>
          {spec.boss && actions.claudeBoss && (
            <fieldset className="cmp-field cmp-opponents">
              <legend>Who plays the boss</legend>
              <label>
                <input
                  type="radio"
                  name="cmp-boss"
                  checked={claude}
                  onChange={() => setClaude(true)}
                />{' '}
                Claude (stronger, and each game adds to the cost)
              </label>
              <label>
                <input
                  type="radio"
                  name="cmp-boss"
                  checked={!claude}
                  onChange={() => setClaude(false)}
                />{' '}
                The built-in AI
              </label>
            </fieldset>
          )}
          {!spec.boss && (
            <p className="cmp-help">
              An ordinary battle is fought once: win or lose, the story goes on from it.
            </p>
          )}
          {actions.blocked !== null && (
            <p className="cmp-help" role="note">
              {actions.blocked}
            </p>
          )}
          <div className="cmp-row">
            <button
              type="button"
              className="scr-btn scr-btn-primary"
              disabled={busy || actions.blocked !== null}
              onClick={() => actions.onFight(spec.boss && actions.claudeBoss && claude)}
            >
              {choice ? 'Fight again' : 'Fight'}
            </button>
            {choice && (
              <button
                type="button"
                className="scr-btn"
                disabled={busy}
                onClick={actions.onAftermath}
              >
                Continue the story
              </button>
            )}
          </div>
        </div>
      )}

      {pending.result !== null && !choice && !busy && (
        <button type="button" className="scr-btn scr-btn-primary" onClick={actions.onAftermath}>
          Tell what happened
        </button>
      )}
    </section>
  );
}
