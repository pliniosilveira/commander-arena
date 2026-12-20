/**
 * The cards of a deck as pictures, grouped by type (Commander, Creature, … Land), with the number of copies in each group.
 * The deck screen (`DeckScreen.tsx`) draws it with the printings the list names; the deck builder (issue 1174) draws the
 * deck Claude just built with each card's default picture, so the player can judge it at a glance.
 */
import type { StoredCard } from '@commander-arena/cards';
import { useState } from 'react';
import type { ImportReport } from '../../import/types';
import { CardPrintsDialog } from './CardPrintsDialog';
import { type DeckGroup, groupEntries, imageOf } from './deck-view-model';

export function DeckGrid({
  groups,
  imageFor,
  onOpen,
}: {
  groups: readonly DeckGroup[];
  /** A card's picture: `undefined` while it is looked up, `null` when there is none (the name is drawn). */
  imageFor: (card: StoredCard) => string | null | undefined;
  onOpen: (card: StoredCard) => void;
}) {
  return (
    <>
      {groups.map(({ group, entries, count }) => (
        <section key={group} className="imp-section" aria-label={group}>
          <h2>
            {group} <span className="scr-help">({count})</span>
          </h2>
          <ul className="deck-grid">
            {entries.map(({ card, count: copies }) => {
              const url = imageFor(card.stored);
              return (
                <li key={card.stored.oracleId}>
                  <button
                    type="button"
                    className="deck-card"
                    aria-label={url === undefined ? card.stored.name : undefined}
                    onClick={() => onOpen(card.stored)}
                  >
                    {url === undefined ? (
                      <span className="deck-card-name" />
                    ) : url === null ? (
                      <span className="deck-card-name">{card.stored.name}</span>
                    ) : (
                      <img src={url} alt={card.stored.name} loading="lazy" />
                    )}
                    {copies > 1 && <span className="deck-card-count">×{copies}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

/** A deck that was just imported, as pictures grouped by type; a click shows the card large. Read-only. */
export function ImportedDeckGrid({ report }: { report: ImportReport }) {
  const [open, setOpen] = useState<StoredCard | null>(null);
  return (
    <div className="imp-built-deck" data-testid="built-deck">
      <DeckGrid
        groups={groupEntries(report.entries)}
        imageFor={(card) => imageOf(card, 'normal')}
        onOpen={setOpen}
      />
      {open !== null && (
        <CardPrintsDialog
          card={open}
          picture={imageOf(open, 'normal')}
          listed={null}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
