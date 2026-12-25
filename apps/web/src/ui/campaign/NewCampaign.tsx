/**
 * A new campaign (issue 1175): the deck (copied into the campaign, so later edits to it never touch the player's list), the length,
 * how often it fights and the adventure in the player's own words. Starting it saves the campaign and asks Claude for a first plan.
 *
 * The deck is picked with the start screen's deck dialog (My Decks and Precons, search, colors, sets, random), and the chosen deck
 * is shown as the same deck card, which opens the dialog again.
 */
import { useState } from 'react';
import { plannedBattles } from '../../campaign/pacing';
import {
  type CampaignLength,
  FREQUENCIES,
  type Frequency,
  LENGTH_PRESETS,
  LENGTHS,
  SCENES_PER_BATTLE,
} from '../../campaign/schema';
import type { DeckChoice } from '../../precons';
import { DeckCard, DeckDialog } from '../screens/DeckDialog';

export interface NewCampaignInput {
  readonly deckId: string;
  readonly length: CampaignLength;
  readonly frequency: Frequency;
  readonly request: string;
}

export interface NewCampaignProps {
  readonly decks: readonly DeckChoice[];
  readonly onStart: (input: NewCampaignInput) => void;
  readonly onCancel: () => void;
  readonly busy?: boolean;
  readonly problem?: string | null;
}

const FREQUENCY_LABELS: Readonly<Record<Frequency, string>> = {
  few: 'Few',
  normal: 'Normal',
  many: 'Many',
};

const EXAMPLE =
  'A heist on Ravnica: I steal back a relic from a guild that betrayed me. Clever enemies, a few twists, and a rival who might become a friend.';

export function NewCampaign({ decks, onStart, onCancel, busy, problem }: NewCampaignProps) {
  const [deckId, setDeckId] = useState('');
  const [picking, setPicking] = useState(false);
  const chosen = decks.find((d) => d.id === deckId);
  const [length, setLength] = useState<CampaignLength>('short');
  const [frequency, setFrequency] = useState<Frequency>('normal');
  const [request, setRequest] = useState('');
  const ready = deckId !== '' && request.trim() !== '' && busy !== true;
  return (
    <section className="cmp-new" aria-labelledby="cmp-new-h">
      <h2 id="cmp-new-h">New campaign</h2>

      <div className="cmp-field">
        <span>Your deck</span>
        {chosen === undefined ? (
          <div>
            <button
              type="button"
              className="scr-btn"
              disabled={busy}
              onClick={() => setPicking(true)}
            >
              Choose your deck
            </button>
          </div>
        ) : (
          <div className="cmp-chosen-deck">
            <DeckCard deck={chosen} busy={busy === true} onChoose={() => setPicking(true)} />
          </div>
        )}
        <small className="cmp-help">
          {chosen === undefined
            ? 'Your saved decks or a precon. '
            : 'Tap the deck to choose another. '}
          The campaign keeps its own copy: changing it during the story never changes your deck.
        </small>
      </div>
      {picking && (
        <DeckDialog
          title="Choose your deck"
          prompt="The deck you play the campaign with."
          decks={decks}
          error={null}
          busy={false}
          onChoose={(id) => {
            setDeckId(id);
            setPicking(false);
          }}
          onCancel={() => setPicking(false)}
        />
      )}

      <fieldset className="cmp-field cmp-lengths">
        <legend>Length</legend>
        {LENGTHS.map((l) => (
          <label key={l} className="cmp-length">
            <input
              type="radio"
              name="cmp-length"
              value={l}
              checked={length === l}
              disabled={busy}
              onChange={() => setLength(l)}
            />
            <span>
              <strong>{LENGTH_PRESETS[l].label}</strong>
              <small>about {LENGTH_PRESETS[l].scenes} scenes</small>
            </span>
          </label>
        ))}
      </fieldset>

      <fieldset className="cmp-field cmp-lengths">
        <legend>Battles</legend>
        {FREQUENCIES.map((f) => (
          <label key={f} className="cmp-length">
            <input
              type="radio"
              name="cmp-frequency"
              value={f}
              checked={frequency === f}
              disabled={busy}
              onChange={() => setFrequency(f)}
            />
            <span>
              <strong>{FREQUENCY_LABELS[f]}</strong>
              <small>
                every {SCENES_PER_BATTLE[f]} scenes, about {plannedBattles(length, f)} in all
              </small>
            </span>
          </label>
        ))}
        <small className="cmp-help">
          Each battle is a full game, and Claude builds a deck for each enemy, which adds to the
          cost.
        </small>
      </fieldset>

      <label className="cmp-field">
        <span>The adventure you want</span>
        <textarea
          rows={5}
          maxLength={4000}
          value={request}
          placeholder={EXAMPLE}
          disabled={busy}
          onChange={(e) => setRequest(e.target.value)}
        />
        <small className="cmp-help">
          The world, the characters, the mood, how hard. Your words can change the length and the
          number of battles too.
        </small>
      </label>

      {problem && (
        <p className="scr-error" role="alert">
          {problem}
        </p>
      )}
      <div className="cmp-row">
        <button
          type="button"
          className="scr-btn scr-btn-primary"
          disabled={!ready}
          onClick={() => onStart({ deckId, length, frequency, request: request.trim() })}
        >
          {busy ? 'Claude is planning…' : 'Ask Claude for a plan'}
        </button>
        <button type="button" className="scr-btn" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}
