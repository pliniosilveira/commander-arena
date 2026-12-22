/**
 * The deck import screen (M4, SPEC 6, 7.1): paste a list, see what Scryfall and the parser
 * made of it, see why a card is unsupported. Import also saves the deck (it is played from the menu).
 */

import type { PrintingArtMap } from '@commander-arena/cards';
import { useCallback, useEffect, useRef, useState } from 'react';
import { markCommanders } from '../../import';
import { savePickedPrinting, storeListedArt } from '../../import/printing-art';
import type { ImportService, SavedDeck } from '../../import/types';
import type { DeckChoice } from '../../precons';
import { preconRecordId } from '../../records/deck-record';
import type { ImportTab } from '../../store';
import { usePrecons } from '../precons-context';
import { useActions, useApp } from '../store-context';
import { useDeckChoices } from '../use-deck-choices';
import { BuildPanel } from './BuildPanel';
import { type CardPrint, fetchListedArt, findPrints, printArtOf } from './card-prints';
import { ImportedDeckGrid } from './DeckGrid';
import { DeckScreen } from './DeckScreen';
import { withPreferredPrintings, withPrinting } from './deck-text';
import { InputPanel } from './InputPanel';
import { useImportEnv } from './import-context';
import { LinkImportPanel } from './LinkImportPanel';
import { SavedDecksView } from './ListViews';
import { loadNiceArt, niceCommanderArt, saveNiceArt } from './nice-art';
import { PreconDecksView } from './PreconDecksView';
import { preferPrint, preferredPrints } from './preferred-prints';
import { RecordDialog } from './RecordDialog';
import { OfflineNotice, ResultsView } from './ResultsView';
import { useDeckRecords } from './use-deck-records';
import { useImportFlow } from './use-import-flow';
import { WhyDialog } from './WhyDialog';
import './import.css';

const DEFAULT_DECK_NAME = 'My Commander deck';

type DialogState =
  | { readonly kind: 'why'; readonly oracleId: string }
  | { readonly kind: 'record'; readonly deckId: string; readonly name: string }
  | null;

// The Precons page has no tab of its own here: the menu's Precons button opens it.
const TABS: readonly { readonly id: ImportTab; readonly label: string }[] = [
  { id: 'import', label: 'Paste a list' },
  { id: 'decks', label: 'My decks' },
];

export function ImportScreen() {
  const env = useImportEnv();
  const actions = useActions();
  const precons = usePrecons();
  const initialTab = useApp((s) => s.importTab);
  const [tab, setTab] = useState<ImportTab>(initialTab);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [decks, setDecks] = useState<readonly SavedDeck[] | null>(null);
  const records = useDeckRecords();
  /** The saved deck open in the editor: Import changes that one, its name too. Null: Import makes a deck. */
  const [editing, setEditing] = useState<{ readonly id: string; readonly name: string } | null>(
    null,
  );
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  // The deck on the deck screen (View), read through the service that knows its cards.
  const [viewing, setViewing] = useState<{
    readonly name: string;
    readonly text: string;
    readonly service: ImportService;
    readonly printingArt?: PrintingArtMap;
    /** Absent for a built-in deck: its printings are not offered. */
    readonly onSave?: (text: string, art: PrintingArtMap) => Promise<void>;
    readonly onSaveAll?: (cardName: string, print: CardPrint) => Promise<void>;
  } | null>(null);
  const { choices, refresh: refreshChoices, setPreconEnabled } = useDeckChoices();

  const refreshDecks = useCallback(() => {
    env.decks.list().then(setDecks, () => setDecks(null));
    refreshChoices();
  }, [env, refreshChoices]);

  const flow = useImportFlow(env);
  const [niceArt, setNiceArt] = useState(loadNiceArt);

  useEffect(() => {
    refreshDecks();
  }, [refreshDecks]);
  // The account sync wrote decks saved on another device.
  useEffect(() => env.decks.subscribe?.(refreshDecks), [env, refreshDecks]);

  const report = flow.report;
  const canBuild =
    env.search !== undefined && env.support !== undefined && env.client !== undefined;
  const dialogRecord = dialog?.kind === 'record' ? records.get(dialog.deckId) : undefined;
  const dialogCard =
    dialog?.kind === 'why' && report !== null
      ? report.entries.find((e) => e.card.stored.oracleId === dialog.oracleId)?.card
      : undefined;

  const defaultListOf = (id: string): string =>
    precons.list.find((precon) => precon.id === id)?.decklist ?? '';

  /**
   * Import saves the deck too (issue 512): the saved list is the one just imported, so each report of
   * the run keeps it current (a close match accepted, a commander chosen). A deck opened from
   * "My decks" is already saved and is not written again until it is imported anew.
   */
  const save = async () => {
    // A commander chosen above, because the list marks none, is part of the deck: it is written
    // into the saved text, or the deck forgets it on the next load (issue 123).
    const marked = markCommanders(flow.text, flow.commanderNames);
    // A new deck gets the art the player chose for all decks.
    const text = withPreferredPrintings(marked, preferredPrints());
    // No name typed: the commander names the deck, so Import never leaves a deck unsaved.
    const name = flow.name.trim() || report?.commanders[0]?.stored.name || DEFAULT_DECK_NAME;
    try {
      const saved = await env.decks.save({
        name,
        text,
        ...(editing === null ? {} : { id: editing.id }),
      });
      if (editing !== null) setEditing({ id: saved.id, name });
      // The pictures of the printings the list names, stored with it so the board draws them at once; the special-frame commander's
      // links came with its search. In the background: a failure leaves them to the board's own lookup.
      void storeListedArt(env.decks, saved, fetchListedArt, niceArtLinks.current);
      setSaveMessage(`Imported and saved "${name}".`);
      if (flow.name.trim() === '') flow.setName(name);
      // The field shows what was kept, so editing on from here starts from the saved list.
      if (text !== flow.text) flow.setText(text);
      refreshDecks();
    } catch (e) {
      setSaveMessage(`Could not save: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // Every new report of an import the player started is saved; `latestSave` is the render's own closure.
  const keepSaved = useRef(false);
  /** The links of the special-frame printing the option wrote on the commander's line in this import. */
  const niceArtLinks = useRef<PrintingArtMap>({});
  const latestSave = useRef(save);
  latestSave.current = save;
  useEffect(() => {
    if (keepSaved.current && report !== null) void latestSave.current();
  }, [report]);

  /** "Reset to default": forgets your version of a precon. */
  const resetPrecon = async (precon: { readonly id: string; readonly name: string }) => {
    try {
      await env.decks.removeOverride(precon.id);
    } catch (e) {
      setSaveMessage(`Could not reset: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    setSaveMessage(`"${precon.name}" is back to the list it came with.`);
    refreshDecks();
  };

  const viewPrecon = async (precon: DeckChoice) => {
    const mine = (await env.decks.overrides()).find((deck) => deck.preconId === precon.id);
    setViewing({
      name: precon.name,
      text: mine?.text ?? defaultListOf(precon.id),
      service: precons.editorService(precon.id),
      printingArt: {
        ...precons.list.find((p) => p.id === precon.id)?.printingArt,
        ...mine?.printingArt,
      },
    });
  };

  const openSaved = (deck: Pick<SavedDeck, 'id' | 'name' | 'text'>) => {
    setSaveMessage(null);
    setTab('import');
    keepSaved.current = false;
    setEditing({ id: deck.id, name: deck.name });
    void flow.start({ text: deck.text, name: deck.name });
  };

  // Deliberately quieter than the import (issue 1174): the builder mainly serves the campaign mode.
  const buildEntry = canBuild ? (
    <div className="imp-build-entry">
      <span className="scr-help">
        Describe the deck you want and Claude builds it (uses your Anthropic API key).
      </span>
      <button type="button" className="scr-btn" onClick={() => setTab('build')}>
        Build a deck with Claude
      </button>
    </div>
  ) : null;

  const results = (
    <>
      {flow.error !== null && (
        <div role="alert" className="imp-alert">
          <p>The import failed: {flow.error}</p>
          <OfflineNotice />
        </div>
      )}
      {report !== null && (
        <ResultsView
          report={report}
          actions={{
            busy: flow.running,
            rejectedFuzzy: flow.rejectedFuzzy,
            onAccept: (r) => void flow.acceptFuzzy(r),
            onReject: flow.rejectFuzzy,
            onChooseCommanders: (names) => void flow.chooseCommanders(names),
            onWhy: (oracleId) => setDialog({ kind: 'why', oracleId }),
          }}
        />
      )}
    </>
  );

  if (viewing !== null) {
    return <DeckScreen {...viewing} onBack={() => setViewing(null)} />;
  }

  return (
    <main className="imp-screen">
      <header className="imp-head">
        <button type="button" className="scr-btn" onClick={() => actions.backToMenu()}>
          Back to menu
        </button>
        {tab === 'precons' ? (
          <h1>Precons</h1>
        ) : (
          <>
            <h1>Deck import</h1>
            <nav aria-label="Import sections" className="imp-tabs">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="scr-btn imp-tab"
                  aria-current={tab === t.id ? 'page' : undefined}
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </nav>
          </>
        )}
      </header>

      {tab === 'import' && (
        <div className="imp-body">
          <InputPanel
            text={flow.text}
            name={flow.name}
            running={flow.running}
            progress={flow.progress}
            saveMessage={saveMessage}
            editing={editing?.name ?? null}
            onNewDeck={() => {
              // Under its old name it would replace the saved deck.
              setEditing(null);
              flow.setName('');
              setSaveMessage(null);
            }}
            onText={flow.setText}
            onName={flow.setName}
            niceArt={niceArt}
            onNiceArt={(on) => {
              setNiceArt(on);
              saveNiceArt(on);
            }}
            onImport={() => {
              keepSaved.current = true;
              setSaveMessage(null);
              void (async () => {
                // The option writes a special printing on the commander's line before the list is imported.
                niceArtLinks.current = {};
                if (niceArt) {
                  const nice = await niceCommanderArt(flow.text, findPrints);
                  if (nice.text !== flow.text) {
                    niceArtLinks.current = nice.art;
                    await flow.start({ text: nice.text, name: flow.name });
                    return;
                  }
                }
                await flow.start();
              })();
            }}
          />
          {buildEntry}
          <LinkImportPanel
            busy={flow.running}
            onDeck={(name, text) => {
              // Like Import: the list is imported and saved under the deck's Archidekt name.
              setEditing(null);
              keepSaved.current = true;
              setSaveMessage(null);
              niceArtLinks.current = {};
              void flow.start({ text, name });
            }}
            onSaved={refreshDecks}
            onOpen={openSaved}
          />
          {results}
        </div>
      )}
      {canBuild && (
        // Kept mounted on the other tabs, so the conversation with Claude survives a look at "My decks".
        <div className="imp-body" hidden={tab !== 'build'}>
          <button
            type="button"
            className="scr-link imp-build-back"
            onClick={() => setTab('import')}
          >
            ← Back to paste a list
          </button>
          <BuildPanel
            env={env}
            onDeck={(name, text) => {
              // Like Import: the finished deck is imported and saved under the name Claude gave it.
              setEditing(null);
              keepSaved.current = true;
              setSaveMessage(null);
              niceArtLinks.current = {};
              void flow.start({ text, name });
            }}
          />
          {tab === 'build' && saveMessage !== null && (
            // The end of a build: a banner, not a help line, so the player sees the deck is ready.
            // Only on this tab: the hidden tab keeps the conversation, not a second copy of the import's result.
            <div
              role="status"
              className={saveMessage.startsWith('Could not') ? 'imp-alert' : 'imp-build-saved'}
            >
              <span>{saveMessage}</span>
              {!saveMessage.startsWith('Could not') && (
                <button type="button" className="scr-btn" onClick={() => setTab('decks')}>
                  Open My decks
                </button>
              )}
            </div>
          )}
          {tab === 'build' && report !== null && !flow.running && (
            <ImportedDeckGrid report={report} />
          )}
          {tab === 'build' && results}
        </div>
      )}
      {tab === 'decks' && (
        <div className="imp-body">
          <SavedDecksView
            decks={decks}
            choices={choices}
            loading={decks === null}
            onOpen={openSaved}
            onView={(deck) =>
              setViewing({
                name: deck.name,
                text: deck.text,
                service: env.service,
                ...(deck.printingArt === undefined ? {} : { printingArt: deck.printingArt }),
                onSave: (text, art) =>
                  savePickedPrinting(env.decks, deck.name, text, art).then(refreshDecks),
                onSaveAll: async (cardName, print) => {
                  const set = print.setCode.toLowerCase();
                  preferPrint(cardName, set, print.collector);
                  const art = printArtOf(cardName, print);
                  // Every other saved deck that has the card gets the printing now.
                  for (const other of await env.decks.list()) {
                    if (other.id === deck.id) continue;
                    const next = withPrinting(other.text, cardName, set, print.collector);
                    if (next !== null && next !== other.text) {
                      await savePickedPrinting(env.decks, other.name, next, art);
                    }
                  }
                  refreshDecks();
                },
              })
            }
            records={records}
            onRecord={(deck) => setDialog({ kind: 'record', deckId: deck.id, name: deck.name })}
            onRemove={(deck) => {
              if (editing?.id === deck.id) setEditing(null);
              void env.decks.remove(deck.id).then(refreshDecks);
            }}
          />
          {buildEntry}
        </div>
      )}
      {tab === 'precons' && (
        <div className="imp-body">
          <PreconDecksView
            precons={choices.filter((choice) => choice.kind === 'precon')}
            records={records}
            onRecord={(precon) =>
              setDialog({ kind: 'record', deckId: preconRecordId(precon.id), name: precon.name })
            }
            onToggle={setPreconEnabled}
            onView={(precon) => void viewPrecon(precon)}
            onReset={(precon) => void resetPrecon(precon)}
          />
        </div>
      )}

      {dialog?.kind === 'record' && dialogRecord !== undefined && (
        <RecordDialog name={dialog.name} record={dialogRecord} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'why' && dialogCard !== undefined && (
        <WhyDialog card={dialogCard} onClose={() => setDialog(null)} />
      )}
    </main>
  );
}
