/**
 * The battle the story reached (issue 1175), in four steps: its enemy deck is built (once), the battle is fought as a real game,
 * a boss that beat the player can be fought again or left behind, and the DM tells what happened. An ordinary battle is fought
 * once, played by the built-in AI; a boss may be played by Claude.
 */
import type { ScryfallClient } from '@commander-arena/cards';
import { useEffect, useRef, useState } from 'react';
import { commanderNamesOf, sameCard } from '../../campaign/deck';
import { dollars } from '../../campaign/estimate';
import type { PendingBattle } from '../../campaign/schema';
import { awaitsBossChoice } from '../../campaign/world';
import { CardFace, usePictures } from './DeckPanel';

export interface BattleActions {
  /** Enemy decks can be built on this page. */
  readonly canPrepare: boolean;
  /** Claude can play a boss (the player's key is saved). */
  readonly claudeBoss: boolean;
  /** A rough cost of one game with Claude as the boss, in dollars, from the player's model settings. */
  readonly claudeGameUsd: number;
  readonly onPrepare: () => void;
  /** Starts the game; `claude` when Claude plays the boss. */
  readonly onFight: (claude: boolean) => void;
  /** Goes on with the story after the last game, a boss defeat included. */
  readonly onAftermath: () => void;
  /** Why the battle cannot be fought yet (a quest card is not in the deck), or null. */
  readonly blocked: string | null;
  /** What the deck builder is doing, in plain words, while the enemy deck is built. */
  readonly progress: readonly string[];
  /** Looks the enemy's commander up for its picture; absent, its name is shown. */
  readonly client?: ScryfallClient;
}

/** The last lines of the builder's progress worth showing. */
const PROGRESS_SHOWN = 4;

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
  const commanders = pending.deck === null ? [] : commanderNamesOf(pending.deck.text);
  const pictures = usePictures(actions.client, commanders);

  // The enemy deck starts building as soon as the battle shows, while the player reads the scene: there is nothing to decide
  // first. Once per battle: if it fails, the problem and the button stay for the player to try again.
  const prepared = useRef<number | null>(null);
  const { canPrepare, onPrepare } = actions;
  useEffect(() => {
    if (pending.deck !== null || busy || !canPrepare || prepared.current === pending.scene) return;
    prepared.current = pending.scene;
    onPrepare();
  }, [pending.deck, pending.scene, busy, canPrepare, onPrepare]);

  return (
    <section className="cmp-battle" aria-labelledby="cmp-battle-h">
      <p className="cmp-battle-kind">{spec.boss ? 'Boss battle' : 'Battle'}</p>
      <h3 id="cmp-battle-h">{spec.title}</h3>
      <p>{spec.enemy}</p>
      {/* The builder replaces a commander the rules or the engine refuse: then the built deck shows the real one. */}
      {spec.commander !== null &&
        (pending.deck === null ||
          commanders.some((name) => sameCard(spec.commander ?? '', name))) && (
          <p className="cmp-help">The enemy's commander: {spec.commander}</p>
        )}

      {pending.deck === null &&
        (busy || (canPrepare && prepared.current !== pending.scene) ? (
          <div aria-busy="true">
            <p className="cmp-help">
              Claude is building the enemy's deck while you read. This can take a minute or two.
            </p>
            {actions.progress.length > 0 && (
              <ul className="cmp-progress" aria-live="polite">
                {actions.progress.slice(-PROGRESS_SHOWN).map((line, index) => (
                  // The lines only grow at the end, so their place is a stable key.
                  // biome-ignore lint/suspicious/noArrayIndexKey: see above
                  <li key={`${actions.progress.length - PROGRESS_SHOWN + index}`}>{line}</li>
                ))}
              </ul>
            )}
          </div>
        ) : actions.canPrepare ? (
          <>
            <p className="cmp-help">
              The enemy's deck was not built. Claude builds it from this description; it adds to the
              cost of the campaign, and it is built only once.
            </p>
            <button type="button" className="scr-btn scr-btn-primary" onClick={onPrepare}>
              Build the enemy deck again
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
          {commanders.length > 0 && (
            <div className="cmp-enemy-commander">
              {commanders.map((name) => (
                <CardFace key={name} name={name} picture={pictures.get(name)} />
              ))}
            </div>
          )}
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
                Claude: stronger, about {dollars(actions.claudeGameUsd)} a game, added to the
                campaign's cost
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
