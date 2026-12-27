/**
 * The story (issue 1175): the last scenes, the new one as it streams in, the DM's suggested choices and a box for any other action.
 * A battle the story reached waits in its own card; a finished story offers a new chapter. A failed step shows its problem with
 * Try again, and nothing was saved from it.
 */
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { CampaignState } from '../../campaign/schema';
import type { NumberedScene } from '../../campaign/session';
import { type BattleActions, BattleCard } from './BattleCard';
import { Codex } from './Codex';
import { codexNames, codexView } from './codex-model';
import { DeckPanel, type DeckPanelProps } from './DeckPanel';
import { CardClientContext, Paragraphs } from './Paragraphs';
import { SceneArt, SceneCards } from './SceneCards';
import { useCards } from './use-cards';

export interface StoryViewProps {
  readonly state: CampaignState;
  readonly scenes: readonly NumberedScene[];
  /** The narration of the scene being written, as it arrives; null when no scene is being written. */
  readonly streaming: string | null;
  readonly busy: boolean;
  readonly problem: string | null;
  /** The player's action, or null to begin the chapter. */
  readonly onPlay: (input: string | null) => void;
  readonly onRetry: () => void;
  readonly onNewChapter: (request: string) => void;
  readonly onJournal: () => void;
  /** Opens the campaign's deck on the deck screen; absent where decks cannot be looked up. */
  readonly onViewDeck?: () => void;
  readonly battle: BattleActions;
  /** The deck and inventory, but `state` and `busy`, which come from this view. */
  readonly deck: Omit<DeckPanelProps, 'state' | 'busy'>;
}

/** One scene; `latest` when it is the newest of the story, whose cards are turned face up. */
export function SceneBlock({ scene, latest }: { scene: NumberedScene; latest?: boolean }) {
  return (
    <article className="cmp-scene" aria-label={`Scene ${scene.seq}`}>
      <SceneArt scene={scene.scene} />
      {scene.scene.input !== null && <p className="cmp-you">You: {scene.scene.input}</p>}
      <Paragraphs
        text={scene.scene.narration}
        className="cmp-narration"
        mentions={scene.scene.mentions ?? []}
      />
      {scene.scene.cards !== undefined && scene.scene.cards.length > 0 && (
        <SceneCards cards={scene.scene.cards} reveal={latest === true} />
      )}
    </article>
  );
}

function NewChapter({ onStart, busy }: { onStart: (request: string) => void; busy: boolean }) {
  const [request, setRequest] = useState('');
  return (
    <section className="cmp-end" aria-labelledby="cmp-end-h">
      <h3 id="cmp-end-h">The end</h3>
      <p className="cmp-help">
        This story is finished. You can reread it, or open a new chapter that goes on from here.
      </p>
      <label className="cmp-field">
        <span>What should the next chapter be about?</span>
        <textarea
          rows={3}
          maxLength={4000}
          value={request}
          disabled={busy}
          onChange={(e) => setRequest(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="scr-btn scr-btn-primary"
        disabled={busy || request.trim() === ''}
        onClick={() => onStart(request.trim())}
      >
        Start a new chapter
      </button>
    </section>
  );
}

export function StoryView(props: StoryViewProps) {
  const { state, scenes, streaming, busy, problem, onPlay, onRetry, onNewChapter, onJournal } =
    props;
  const [action, setAction] = useState('');
  // The deck opens by itself when something in it waits for the player.
  const waiting = state.quests.some((q) => q.replaced === null) || state.offers.length > 0;
  const [deckOpen, setDeckOpen] = useState(false);
  const deckPlace = useRef<HTMLDivElement>(null);
  // Opened by its button at the foot of the page, the inventory would be below the window: bring both to the top.
  useEffect(() => {
    if (deckOpen) deckPlace.current?.scrollIntoView({ block: 'start' });
  }, [deckOpen]);
  const last = scenes.at(-1);
  const [codexOpen, setCodexOpen] = useState(false);
  const { cards } = useCards(useContext(CardClientContext), codexNames(state));
  const codex = useMemo(() => codexView(state, cards, last?.seq ?? 0), [state, cards, last?.seq]);
  const canAct = state.phase === 'playing' && state.pending === null && !busy;
  const send = (input: string) => {
    if (input.trim() === '') return;
    onPlay(input.trim());
    setAction('');
  };
  return (
    <div className="cmp-with-codex">
      <section className="cmp-story" aria-label="The story">
        <div className="cmp-row cmp-story-links">
          <button
            type="button"
            className="scr-btn cmp-codex-toggle"
            aria-expanded={codexOpen}
            onClick={() => setCodexOpen((open) => !open)}
          >
            Codex ({codex.count})
          </button>
          {scenes.length > 0 && (
            <button type="button" className="scr-btn" onClick={onJournal}>
              Read the whole story
            </button>
          )}
        </div>
        <div className="cmp-scenes" aria-live="polite">
          {scenes.map((s) => (
            <SceneBlock key={s.seq} scene={s} latest={s === last} />
          ))}
          {streaming !== null && (
            <article className="cmp-scene cmp-writing" aria-busy="true">
              {streaming === '' ? (
                <p className="cmp-help">Claude is writing the next scene…</p>
              ) : (
                <Paragraphs text={streaming} className="cmp-narration" />
              )}
            </article>
          )}
        </div>

        {problem !== null && (
          <div className="cmp-problem" role="alert">
            <p>{problem}</p>
            <p className="cmp-help">Nothing was saved, and the story did not move on.</p>
            <button type="button" className="scr-btn" disabled={busy} onClick={onRetry}>
              Try again
            </button>
          </div>
        )}

        {/* After the newest scene, which is where a quest card or a found card was just told. */}
        {waiting && streaming === null && <DeckPanel {...props.deck} state={state} busy={busy} />}

        {state.pending !== null && streaming === null && (
          <BattleCard pending={state.pending} busy={busy} actions={props.battle} />
        )}
        {state.phase === 'finished' && <NewChapter onStart={onNewChapter} busy={busy} />}

        {state.phase === 'playing' && state.pending === null && last === undefined && !busy && (
          <button type="button" className="scr-btn scr-btn-primary" onClick={() => onPlay(null)}>
            Begin the story
          </button>
        )}

        {canAct && last !== undefined && (
          <div className="cmp-act">
            {last.scene.choices.length > 0 && (
              <div className="cmp-choices">
                {last.scene.choices.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    className="scr-btn cmp-choice"
                    onClick={() => onPlay(choice)}
                  >
                    {choice}
                  </button>
                ))}
              </div>
            )}
            <label className="cmp-field">
              <span>Or do something else</span>
              <textarea
                rows={2}
                maxLength={2000}
                value={action}
                placeholder="What do you do?"
                onChange={(e) => setAction(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(action);
                }}
              />
            </label>
            <button
              type="button"
              className="scr-btn"
              disabled={action.trim() === ''}
              onClick={() => send(action)}
            >
              Do it
            </button>
          </div>
        )}

        {/* After the choices, so the open inventory stands right under its button and never pushes them away. */}
        {streaming === null && (
          <div className="cmp-deck-place" ref={deckPlace}>
            <div className="cmp-row">
              {props.onViewDeck !== undefined && (
                <button type="button" className="scr-btn" onClick={props.onViewDeck}>
                  View your deck
                </button>
              )}
              {!waiting && (
                <button
                  type="button"
                  className="scr-btn"
                  aria-expanded={deckOpen}
                  onClick={() => setDeckOpen((open) => !open)}
                >
                  {deckOpen ? 'Hide your inventory' : `Your inventory (${state.inventory.length})`}
                </button>
              )}
            </div>
            {!waiting && deckOpen && <DeckPanel {...props.deck} state={state} busy={busy} />}
          </div>
        )}
      </section>
      <Codex view={codex} open={codexOpen} onClose={() => setCodexOpen(false)} />
    </div>
  );
}

export function JournalView({
  scenes,
  loading,
  onBack,
}: {
  scenes: readonly NumberedScene[];
  loading: boolean;
  onBack: () => void;
}) {
  return (
    <section className="cmp-journal" aria-labelledby="cmp-journal-h">
      <button type="button" className="scr-btn" onClick={onBack}>
        ← Back to the story
      </button>
      <h2 id="cmp-journal-h">The whole story</h2>
      {loading ? (
        <p className="cmp-help">Loading the journal…</p>
      ) : (
        scenes.map((s) => <SceneBlock key={s.seq} scene={s} />)
      )}
    </section>
  );
}
