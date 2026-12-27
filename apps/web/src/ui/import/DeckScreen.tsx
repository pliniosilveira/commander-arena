/** The deck screen: every card of a deck in a grid, grouped by type; a click shows it large. */

import {
  frontFaceName,
  type PrintingArt,
  type PrintingArtMap,
  printingKey,
  type StoredCard,
} from '@commander-arena/cards';
import { useEffect, useMemo, useState } from 'react';
import type { ImportReport, ImportService } from '../../import/types';
import { CardPrintsDialog } from './CardPrintsDialog';
import { type CardPrint, listedKey, printArtOf, useListedImages } from './card-prints';
import { DeckGrid } from './DeckGrid';
import { printingInText, printingsInText, withPrinting } from './deck-text';
import { deckTokens } from './deck-tokens';
import { deckCardPicture, groupEntries } from './deck-view-model';
import { TokenSection } from './TokenSection';

/** The most missing cards the screen names: with no connection it is the whole deck. */
const MISSING_NAMED = 10;

/** The cards of the list the screen could not look up: said, so a deck never looks smaller than it is. */
export function MissingCards({ report, onRetry }: { report: ImportReport; onRetry: () => void }) {
  const missing = [
    ...report.notFound.map(({ name, count }) => ({ name, count })),
    ...report.fuzzy.map(({ requested, count }) => ({ name: requested, count })),
  ];
  if (missing.length === 0) return null;
  const names = missing.slice(0, MISSING_NAMED).map((card) => card.name);
  const copies = missing.reduce((n, card) => n + card.count, 0);
  return (
    <div role="alert" className="imp-alert">
      <p>
        {copies} {copies === 1 ? 'card' : 'cards'} of this deck could not be looked up right now:{' '}
        {names.join(', ')}
        {missing.length > names.length && ` and ${missing.length - names.length} more`}.
      </p>
      <button type="button" className="scr-btn" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

export function DeckScreen({
  name,
  text,
  service,
  printingArt = {},
  onBack,
  backLabel = 'Back to my decks',
  onSave,
  onSaveAll,
}: {
  name: string;
  text: string;
  service: ImportService;
  /** The picture links stored with the deck for the printings its list names: those cards are drawn at once, with no request. */
  printingArt?: PrintingArtMap;
  onBack: () => void;
  /** Where `onBack` goes, for a deck opened from elsewhere (a campaign). */
  backLabel?: string;
  /** Stores the deck's new text (a printing was chosen) and that printing's picture links; absent when this deck cannot be changed. */
  onSave?: (text: string, art: PrintingArtMap) => Promise<void>;
  /** Applies a printing to every saved deck of the player and remembers it for decks imported later; absent when not offered. */
  onSaveAll?: (cardName: string, print: CardPrint) => Promise<void>;
}) {
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  // The deck's text as last saved, and the printings chosen in this visit (the grid shows them at once).
  const [current, setCurrent] = useState(text);
  const [picked, setPicked] = useState<ReadonlyMap<string, CardPrint>>(new Map());

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` runs the lookup again
  useEffect(() => {
    let live = true;
    service.run({ text, deckName: name }).then(
      (r) => live && setReport(r),
      (e) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [service, text, name, attempt]);

  const listed = printingsInText(current);
  /** The links stored with the deck for the printing its list names for a card. */
  const keptOf = (card: StoredCard): PrintingArt | undefined => {
    const printing = listed.get(frontFaceName(card.name).toLowerCase());
    const kept =
      printing === undefined
        ? undefined
        : printingArt[printingKey(printing.set, printing.collector)];
    return kept?.normal === null ? undefined : kept;
  };
  // Only the printings the deck keeps no links for are looked up.
  const { images, pending } = useListedImages(
    report !== null
      ? report.entries.flatMap(({ card }) => {
          const printing = listed.get(frontFaceName(card.stored.name).toLowerCase());
          return printing === undefined || keptOf(card.stored) !== undefined ? [] : [printing];
        })
      : [],
  );
  const gridImage = (card: StoredCard): string | null | undefined => {
    const printing = listed.get(frontFaceName(card.name).toLowerCase());
    return deckCardPicture({
      card,
      chosen: picked.get(card.oracleId)?.normal,
      listed: printing !== undefined,
      kept: keptOf(card),
      found: printing === undefined ? undefined : images.get(listedKey(printing)),
      pending,
    });
  };

  const writePrint = async (card: StoredCard, print: CardPrint) => {
    if (onSave === undefined) return;
    const next = withPrinting(current, card.name, print.setCode.toLowerCase(), print.collector);
    if (next === null) throw new Error('This card’s line in the list cannot hold a printing.');
    await onSave(next, printArtOf(card.name, print));
    setCurrent(next);
    setPicked((now) => new Map(now).set(card.oracleId, print));
  };

  const tokens = useMemo(() => (report === null ? [] : deckTokens(report.entries)), [report]);
  const groups = report === null ? [] : groupEntries(report.entries);
  const shown = report?.entries.find((e) => e.card.stored.oracleId === open)?.card.stored;

  return (
    <main className="imp-screen" data-testid="deck-screen">
      <header className="imp-head">
        <button type="button" className="scr-btn" onClick={onBack}>
          {backLabel}
        </button>
        <h1>{name}</h1>
      </header>
      <div className="imp-body">
        {error !== null && (
          <p role="alert" className="imp-alert">
            The deck could not be loaded: {error}
          </p>
        )}
        {error === null && report === null && <p aria-live="polite">Loading the deck…</p>}
        {report !== null && (
          <MissingCards report={report} onRetry={() => setAttempt((n) => n + 1)} />
        )}
        <DeckGrid groups={groups} imageFor={gridImage} onOpen={(card) => setOpen(card.oracleId)} />
        <TokenSection tokens={tokens} />
      </div>
      {shown !== undefined && (
        <CardPrintsDialog
          card={shown}
          picture={gridImage(shown) ?? null}
          listed={printingInText(current, shown.name)}
          onClose={() => setOpen(null)}
          {...(onSave === undefined
            ? {}
            : {
                onUse: (print: CardPrint) => writePrint(shown, print),
                ...(onSaveAll === undefined
                  ? {}
                  : {
                      onUseForAll: async (print: CardPrint) => {
                        await writePrint(shown, print);
                        await onSaveAll(shown.name, print);
                      },
                    }),
              })}
        />
      )}
    </main>
  );
}
