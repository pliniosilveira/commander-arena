/**
 * The campaign's deck and inventory (issue 1175): quest cards to place, released quest cards whose replaced card can come back,
 * the cards found in the story with a swap into the deck, and the deck itself with its locked quest cards. Swaps happen between
 * battles; a finished campaign shows all this read-only. Each change is saved at once.
 */
import type { ScryfallClient } from '@commander-arena/cards';
import { useEffect, useMemo, useState } from 'react';
import { commanderNamesOf, mainCardsOf, sameCard } from '../../campaign/deck';
import type { CampaignState } from '../../campaign/schema';
import { isLocked } from '../../campaign/world';
import { imageOf } from '../import/deck-view-model';

export interface DeckActions {
  /** `card` (from the inventory, or a quest card) goes into the deck in place of `cut`. */
  readonly onSwap: (card: string, cut: string) => void;
  readonly onPutBack: (offer: number) => void;
  readonly onKeep: (offer: number) => void;
}

export interface DeckPanelProps {
  readonly state: CampaignState;
  readonly deck: string;
  readonly busy: boolean;
  /** False for a finished campaign: everything is shown, nothing changes. */
  readonly editable: boolean;
  readonly actions: DeckActions;
  /** Looks the cards up for their pictures; absent, the names are shown. */
  readonly client?: ScryfallClient;
}

/** The pictures of `names`, once looked up (the lookups are cached, so this costs a request only the first time). */
export function usePictures(client: ScryfallClient | undefined, names: readonly string[]) {
  const [pictures, setPictures] = useState<ReadonlyMap<string, string>>(new Map());
  const key = names.join('\n');
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `names`
  useEffect(() => {
    if (client === undefined || names.length === 0) return;
    let live = true;
    void client.resolveNames(names).then((resolved) => {
      if (!live) return;
      const found = new Map<string, string>();
      for (const name of names) {
        const card = [...resolved.found.values()].find((c) => sameCard(name, c.name));
        const url = card === undefined ? null : imageOf(card, 'normal');
        if (url !== null) found.set(name, url);
      }
      setPictures(found);
    });
    return () => {
      live = false;
    };
  }, [client, key]);
  return pictures;
}

export function CardFace({ name, picture }: { name: string; picture: string | undefined }) {
  return picture === undefined ? (
    <span className="cmp-card-name">{name}</span>
  ) : (
    <img className="cmp-card-img" src={picture} alt={name} loading="lazy" />
  );
}

/** A card and the choice of the deck card it replaces. */
function SwapIn({
  card,
  label,
  cuts,
  busy,
  onSwap,
}: {
  card: string;
  label: string;
  cuts: readonly string[];
  busy: boolean;
  onSwap: (card: string, cut: string) => void;
}) {
  const [cut, setCut] = useState('');
  return (
    <div className="cmp-swap">
      <label className="cmp-field">
        <span>In place of</span>
        <select value={cut} disabled={busy} onChange={(e) => setCut(e.target.value)}>
          <option value="">Choose a card of your deck</option>
          {cuts.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="scr-btn"
        disabled={busy || cut === ''}
        onClick={() => onSwap(card, cut)}
      >
        {label}
      </button>
    </div>
  );
}

export function DeckPanel({ state, deck, busy, editable, actions, client }: DeckPanelProps) {
  const main = useMemo(() => mainCardsOf(deck), [deck]);
  const cuts = useMemo(
    () =>
      [...new Set(main.map((e) => e.name))]
        .filter((name) => !isLocked(state, name))
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    [main, state],
  );
  const toPlace = state.quests.filter((q) => q.replaced === null);
  const placed = state.quests.filter((q) => q.replaced !== null);
  const pictures = usePictures(client, [...toPlace.map((q) => q.card), ...state.inventory]);
  const count = main.reduce((n, e) => n + e.count, 0) + commanderNamesOf(deck).length;
  return (
    <section className="cmp-deck" aria-labelledby="cmp-deck-h">
      <h3 id="cmp-deck-h">Your deck and inventory</h3>

      {toPlace.map((quest) => (
        <div key={quest.card} className="cmp-quest" role="note">
          <CardFace name={quest.card} picture={pictures.get(quest.card)} />
          <div>
            <p>
              <strong>Quest card: {quest.card}.</strong> {quest.reason}
            </p>
            <p className="cmp-help">
              It must be in your deck before the next battle, and stays there until its quest ends.
            </p>
            {editable && (
              <SwapIn
                card={quest.card}
                label="Put it in my deck"
                cuts={cuts}
                busy={busy}
                onSwap={actions.onSwap}
              />
            )}
          </div>
        </div>
      ))}

      {state.offers.map((offer, index) => (
        <div key={`${offer.card}-${offer.replaced}`} className="cmp-offer">
          <p>
            The quest of {offer.card} is over. Do you want {offer.replaced} back in your deck in its
            place?
          </p>
          {editable && (
            <div className="cmp-row">
              <button
                type="button"
                className="scr-btn"
                disabled={busy}
                onClick={() => actions.onPutBack(index)}
              >
                Put {offer.replaced} back
              </button>
              <button
                type="button"
                className="scr-btn"
                disabled={busy}
                onClick={() => actions.onKeep(index)}
              >
                Keep {offer.card}
              </button>
            </div>
          )}
        </div>
      ))}

      <h4>Inventory</h4>
      {state.inventory.length === 0 ? (
        <p className="cmp-help">
          Cards you find in the story wait here. You can swap one into your deck at any time between
          battles, and the card it replaces comes here.
        </p>
      ) : (
        <ul className="cmp-inventory">
          {state.inventory.map((card) => (
            <li key={card}>
              <CardFace name={card} picture={pictures.get(card)} />
              {editable && (
                <SwapIn
                  card={card}
                  label="Swap into my deck"
                  cuts={cuts}
                  busy={busy}
                  onSwap={actions.onSwap}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      <details className="cmp-decklist">
        <summary>The deck ({count} cards)</summary>
        <ul>
          {main.map((entry) => {
            const quest = placed.find((q) => sameCard(entry.name, q.card));
            return (
              <li key={entry.name}>
                {entry.count > 1 ? `${entry.count} ` : ''}
                {entry.name}
                {quest !== undefined && <span className="cmp-locked"> · on a quest</span>}
              </li>
            );
          })}
        </ul>
      </details>
    </section>
  );
}
