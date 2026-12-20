/**
 * The story (issue 1175): the last scenes, the new one as it streams in, the DM's suggested choices and a box for any other action.
 * A battle the story reached waits in its own card; a finished story offers a new chapter. A failed step shows its problem with
 * Try again, and nothing was saved from it.
 */
import { useState } from 'react';
import type { CampaignState } from '../../campaign/schema';
import type { NumberedScene } from '../../campaign/session';
import { Paragraphs } from './Paragraphs';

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
}

export function SceneBlock({ scene }: { scene: NumberedScene }) {
  return (
    <article className="cmp-scene" aria-label={`Scene ${scene.seq}`}>
      {scene.scene.input !== null && <p className="cmp-you">You: {scene.scene.input}</p>}
      <Paragraphs text={scene.scene.narration} className="cmp-narration" />
    </article>
  );
}

function BattleCard({ state }: { state: CampaignState }) {
  const pending = state.pending;
  if (pending === null) return null;
  return (
    <section className="cmp-battle" aria-labelledby="cmp-battle-h">
      <p className="cmp-battle-kind">{pending.spec.boss ? 'Boss battle' : 'Battle'}</p>
      <h3 id="cmp-battle-h">{pending.spec.title}</h3>
      <p>{pending.spec.enemy}</p>
      {pending.spec.commander !== null && (
        <p className="cmp-help">The enemy's commander: {pending.spec.commander}</p>
      )}
      <p className="cmp-help">Battles cannot be played yet in this version of the campaign.</p>
    </section>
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
  const last = scenes.at(-1);
  const canAct = state.phase === 'playing' && state.pending === null && !busy;
  const send = (input: string) => {
    if (input.trim() === '') return;
    onPlay(input.trim());
    setAction('');
  };
  return (
    <section className="cmp-story" aria-label="The story">
      {scenes.length > 0 && (
        <button type="button" className="scr-link cmp-journal-link" onClick={onJournal}>
          Read the whole story
        </button>
      )}
      <div className="cmp-scenes" aria-live="polite">
        {scenes.map((s) => (
          <SceneBlock key={s.seq} scene={s} />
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

      <BattleCard state={state} />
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
    </section>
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
      <button type="button" className="scr-link" onClick={onBack}>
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
