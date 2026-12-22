/**
 * Import from an Archidekt link (issue 308). A deck link fills the list below and imports it as a paste would; a player or folder link
 * reads every public deck of the player or of the folder and its subfolders, saves each and says which are ready to play. Before a deck replaces a saved deck of the same name, the
 * player is asked: one question for a deck, one list with a box per deck for a player or a folder.
 */
import { useState } from 'react';
import {
  type ArchidektLink,
  fetchArchidektDeck,
  fetchArchidektFolder,
  fetchArchidektPlayer,
  MAX_FOLDERS,
  type PlannedDeck,
  parseArchidektLink,
  planArchidektImport,
  savedDeckStatus,
} from '../../import/archidekt';
import { storeListedArt } from '../../import/printing-art';
import type { SavedDeck } from '../../import/types';
import { fetchListedArt } from './card-prints';
import { Dialog } from './Dialog';
import { withPreferredPrintings } from './deck-text';
import { useImportEnv } from './import-context';
import { preferredPrints } from './preferred-prints';

/** One deck of a player import, once it was handled. */
interface Outcome {
  readonly name: string;
  readonly status: string;
  /** Saved: it can be opened in the list above. */
  readonly saved?: Pick<SavedDeck, 'id' | 'name' | 'text'>;
}

type Asking =
  | { readonly kind: 'deck'; readonly deck: PlannedDeck }
  | {
      readonly kind: 'many';
      /** Where the decks come from, as the question names it: "maigcplinio", "the folder Home". */
      readonly from: string;
      readonly decks: readonly PlannedDeck[];
      readonly failed: readonly Outcome[];
    };

export function LinkImportPanel({
  busy,
  onDeck,
  onSaved,
  onOpen,
}: {
  /** The paste import is running: a deck link would start another. */
  busy: boolean;
  /** A deck link: import this list under this name, as the Import button does (it saves the deck). */
  onDeck: (name: string, text: string) => void;
  /** A player import saved decks: the saved list changed. */
  onSaved: () => void;
  /** Open a deck the player import saved, as "Open" in My decks does. */
  onOpen: (deck: Pick<SavedDeck, 'id' | 'name' | 'text'>) => void;
}) {
  const env = useImportEnv();
  const [link, setLink] = useState('');
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  /** In a player import, the clashing decks the player keeps ticked: they replace the saved deck of their name. */
  const [update, setUpdate] = useState<ReadonlySet<number>>(new Set());
  const [outcomes, setOutcomes] = useState<readonly Outcome[] | null>(null);
  const parsed = parseArchidektLink(link);
  const fetchFn = (url: string) => globalThis.fetch(url);

  const run = async (target: ArchidektLink) => {
    setError(null);
    setOutcomes(null);
    try {
      if (target.kind === 'deck') {
        setWorking('Reading the deck from Archidekt…');
        const deck = await fetchArchidektDeck(target.id, fetchFn);
        const [planned] = planArchidektImport([deck], await env.decks.list());
        if (planned === undefined) return;
        if (planned.clash) setAsking({ kind: 'deck', deck: planned });
        else onDeck(planned.name, planned.text);
        return;
      }
      let summaries: readonly { readonly id: number; readonly name: string }[];
      let from: string;
      let note: Outcome | null = null;
      if (target.kind === 'user') {
        setWorking(`Reading the decks of ${target.username}…`);
        summaries = await fetchArchidektPlayer(target.username, fetchFn);
        from = target.username;
        if (summaries.length === 0) {
          setError(`${target.username} has no public decks on Archidekt.`);
          return;
        }
      } else {
        setWorking('Reading the folder and its subfolders…');
        const folder = await fetchArchidektFolder(target.id, fetchFn);
        summaries = folder.decks;
        from = `the folder ${folder.name}`;
        if (folder.truncated) {
          note = {
            name: folder.name,
            status: `Only the first ${MAX_FOLDERS} folders were read; the decks of the others were left out.`,
          };
        }
        if (summaries.length === 0) {
          setError(`The folder ${folder.name} has no public decks, in it or in its subfolders.`);
          return;
        }
      }
      const found = [];
      const failed: Outcome[] = note === null ? [] : [note];
      for (const [i, summary] of summaries.entries()) {
        setWorking(`Reading deck ${i + 1} of ${summaries.length}: ${summary.name}`);
        try {
          found.push(await fetchArchidektDeck(summary.id, fetchFn));
        } catch (e) {
          failed.push({ name: summary.name, status: e instanceof Error ? e.message : String(e) });
        }
      }
      const planned = planArchidektImport(found, await env.decks.list());
      if (planned.some((deck) => deck.clash)) {
        setUpdate(new Set(planned.filter((deck) => deck.clash).map((deck) => deck.id)));
        setAsking({ kind: 'many', from, decks: planned, failed });
      } else {
        await savePlayer(planned, new Set(), failed);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setWorking(null);
    }
  };

  /** Saves the decks of a player import: every deck that does not clash, and the clashing ones in `chosen`. */
  const savePlayer = async (
    decks: readonly PlannedDeck[],
    chosen: ReadonlySet<number>,
    failed: readonly Outcome[],
  ) => {
    const done: Outcome[] = [];
    try {
      for (const [i, deck] of decks.entries()) {
        if (deck.clash && !chosen.has(deck.id)) {
          done.push({ name: deck.name, status: 'Skipped: the saved deck of this name is kept.' });
          continue;
        }
        setWorking(`Importing deck ${i + 1} of ${decks.length}: ${deck.name}`);
        const text = withPreferredPrintings(deck.text, preferredPrints());
        try {
          // The import reads every card (and keeps it in this browser), so the summary can say whether the deck is ready to play.
          const report = await env.service.run({ text, deckName: deck.name });
          const saved = await env.decks.save({ name: deck.name, text });
          void storeListedArt(env.decks, saved, fetchListedArt);
          done.push({
            name: deck.name,
            status: savedDeckStatus(report),
            saved: { id: saved.id, name: saved.name, text },
          });
        } catch (e) {
          done.push({
            name: deck.name,
            status: `Not saved: ${e instanceof Error ? e.message : String(e)}`,
          });
        }
      }
    } finally {
      setWorking(null);
      setOutcomes([...done, ...failed]);
      onSaved();
    }
  };

  return (
    <section className="imp-section imp-link" aria-labelledby="imp-link-h">
      <h2 id="imp-link-h">Import from Archidekt</h2>
      <p className="imp-note">
        Paste the link of a deck, of a folder (its subfolders too) or of a player’s page, such as{' '}
        <code>archidekt.com/u/name</code>, to bring all of its public decks. Private decks can’t be
        read.
      </p>
      <form
        className="imp-link-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (parsed !== null && working === null && !busy) void run(parsed);
        }}
      >
        <label className="imp-field imp-link-field">
          <span>Archidekt link</span>
          <input
            className="scr-input"
            value={link}
            inputMode="url"
            placeholder="https://archidekt.com/decks/12345/my_deck"
            onChange={(e) => setLink(e.target.value)}
          />
        </label>
        <button
          type="submit"
          className="scr-btn"
          disabled={parsed === null || working !== null || busy}
        >
          {parsed === null || parsed.kind === 'deck' ? 'Import deck' : 'Import all decks'}
        </button>
      </form>
      {link.trim() !== '' && parsed === null && (
        <p className="scr-help">
          Not an Archidekt deck or player link. A deck link looks like{' '}
          <code>archidekt.com/decks/12345/name</code>.
        </p>
      )}
      <p role="status" aria-live="polite" className="scr-help">
        {working}
      </p>
      {error !== null && (
        <p role="alert" className="imp-alert">
          {error}
        </p>
      )}
      {outcomes !== null && (
        <ul className="imp-link-results" aria-label="Decks imported from Archidekt">
          {outcomes.map((outcome) => (
            <li key={`${outcome.name}|${outcome.status}`}>
              <b>{outcome.name}</b> <span className="scr-help">{outcome.status}</span>{' '}
              {outcome.saved !== undefined && (
                <button
                  type="button"
                  className="scr-btn"
                  onClick={() => {
                    const saved = outcome.saved;
                    if (saved !== undefined) onOpen(saved);
                  }}
                >
                  Open
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {asking?.kind === 'deck' && (
        <Dialog title="Update the saved deck?" onClose={() => setAsking(null)}>
          <p>
            A deck named <b>{asking.deck.name}</b> is already saved. Replace its list with the one
            on Archidekt?
          </p>
          <div className="imp-dialog-actions">
            <button
              type="button"
              className="scr-btn scr-btn-primary"
              onClick={() => {
                setAsking(null);
                onDeck(asking.deck.name, asking.deck.text);
              }}
            >
              Update it
            </button>
            <button type="button" className="scr-btn" onClick={() => setAsking(null)}>
              Keep the saved deck
            </button>
          </div>
        </Dialog>
      )}
      {asking?.kind === 'many' && (
        <Dialog title="Update saved decks?" onClose={() => setAsking(null)}>
          <p>
            These decks from {asking.from} have the name of a deck you already saved. Ticked decks
            replace the saved one; the others are skipped. The rest are saved as new decks.
          </p>
          <ul className="imp-link-clashes">
            {asking.decks
              .filter((deck) => deck.clash)
              .map((deck) => (
                <li key={deck.id}>
                  <label className="imp-check">
                    <input
                      type="checkbox"
                      checked={update.has(deck.id)}
                      onChange={(e) => {
                        const next = new Set(update);
                        if (e.target.checked) next.add(deck.id);
                        else next.delete(deck.id);
                        setUpdate(next);
                      }}
                    />
                    <span>Update {deck.name}</span>
                  </label>
                </li>
              ))}
          </ul>
          <div className="imp-dialog-actions">
            <button
              type="button"
              className="scr-btn scr-btn-primary"
              onClick={() => {
                const { decks, failed } = asking;
                setAsking(null);
                void savePlayer(decks, update, failed);
              }}
            >
              Import
            </button>
            <button type="button" className="scr-btn" onClick={() => setAsking(null)}>
              Cancel
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
