/**
 * A step of the start-game flow (issue 53): a dialog that asks for one deck, for you or for the
 * opponent. Two tabs split the choices, "My decks" (decks saved in this browser) and "Precons"
 * (the shipped precons, edited ones included, D-215); "My decks" opens first, or "Precons" when no deck is saved; the opponent step opens on "Precons". Precons are grouped by set, newest first, in a two-column grid; saved decks are listed alphabetically.
 * Tapping a deck, or one of the three Random buttons, chooses it and moves to the next step at once;
 * there is no separate Select button.
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { DeckChoice } from '../../precons';
import { ManaCost } from '../mana';
import {
  COLOR_FILTERS,
  type ColorFilter,
  matchesColorFilter,
  pickRandomDeck,
  type RandomScope,
  toggleColorFilter,
} from './menu-model';

export type DeckTab = 'saved' | 'precon';

const TABS: readonly { readonly id: DeckTab; readonly label: string }[] = [
  { id: 'saved', label: 'My Decks' },
  { id: 'precon', label: 'Precons' },
];

const RANDOMS: readonly { readonly scope: RandomScope; readonly label: string }[] = [
  { scope: 'all', label: 'Random all' },
  { scope: 'precon', label: 'Random precon' },
  { scope: 'saved', label: 'Random mine' },
];

export function DeckDialog({
  title,
  prompt,
  decks,
  error,
  busy,
  onChoose,
  onBack,
  onCancel,
  onImport,
  initialTab,
  excludeIds = [],
}: {
  title: string;
  prompt: string;
  decks: readonly DeckChoice[];
  /** Why the last choice was refused, if it was. */
  error: string | null;
  /** True while the game is being prepared: the buttons are disabled. */
  busy: boolean;
  /** A tap on a deck or on a Random button: chooses that deck. */
  onChoose: (id: string) => void;
  /** Goes back one step; left out on the first step. */
  onBack?: () => void;
  onCancel: () => void;
  /** Opens the page that imports a deck; left out where the page cannot leave (a guest's join page), the link is not shown. */
  onImport?: () => void;
  /** The tab shown first; "My Decks" when left out. */
  initialTab?: DeckTab;
  /** Decks already chosen for this game: the Random buttons never pick them. */
  excludeIds?: readonly string[];
}) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  // With no saved deck, "My Decks" would open empty: open on "Precons" instead.
  const [tab, setTab] = useState<DeckTab>(
    initialTab ?? (decks.some((deck) => deck.kind === 'saved') ? 'saved' : 'precon'),
  );
  const [query, setQuery] = useState('');
  const [colorFilter, setColorFilter] = useState<readonly ColorFilter[]>([]);
  const needle = query.trim().toLowerCase();
  const inTab = decks
    .filter((deck) => deck.kind === tab && deck.enabled !== false)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  // The search matches the name and the commander, ignoring case.
  const shown = inTab.filter(
    (deck) =>
      matchesColorFilter(deck.colors, colorFilter) &&
      (needle === '' || `${deck.name} ${deck.commander}`.toLowerCase().includes(needle)),
  );

  const groups = tab === 'precon' ? groupBySet(shown) : [{ key: '', title: null, decks: shown }];

  // A random button chooses a deck at once.
  const chooseRandom = (scope: RandomScope) => {
    const deck = pickRandomDeck(decks, scope, undefined, excludeIds);
    if (deck !== null) onChoose(deck.id);
  };

  // Focus moves into the dialog when it opens and back to the opener when it closes.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ref.current?.focus();
    return () => opener?.focus();
  }, []);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a click on the backdrop closes the dialog; Esc is the keyboard way.
    <div
      className="scr-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      {/* The dialog takes focus itself; Esc closes it. */}
      <div
        ref={ref}
        className="scr-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onCancel();
        }}
      >
        <h2 id={titleId}>{title}</h2>
        <p className="scr-help">{prompt}</p>
        <div className="scr-tabs" role="tablist" aria-label="Where the deck comes from">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className="scr-tab"
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="scr-deck-filters">
          <input
            type="search"
            className="scr-input scr-deck-search"
            placeholder="Search decks by name or commander"
            aria-label="Search decks"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <fieldset className="scr-color-filter" aria-label="Filter by colors">
            {COLOR_FILTERS.map((color) => (
              <button
                key={color}
                type="button"
                className="scr-color-btn"
                aria-pressed={colorFilter.includes(color)}
                aria-label={color === 'C' ? 'Colorless' : `${color} mana`}
                title={color === 'C' ? 'Colorless' : undefined}
                onClick={() => setColorFilter((prev) => toggleColorFilter(prev, color))}
              >
                <ManaCost cost={[color]} />
              </button>
            ))}
            {colorFilter.length > 0 && (
              <button type="button" className="scr-link" onClick={() => setColorFilter([])}>
                Clear
              </button>
            )}
          </fieldset>
        </div>
        <div role="tabpanel" className="scr-decks-list">
          {shown.length === 0 && inTab.length > 0 && (
            <p className="scr-note" role="note">
              {needle === '' ? 'No deck has these colors.' : `No deck matches "${query.trim()}".`}
            </p>
          )}
          {inTab.length === 0 && tab === 'saved' && (
            <p className="scr-note" role="note">
              No deck saved in this browser yet.{' '}
              {onImport !== undefined && (
                <button type="button" className="scr-link" onClick={onImport}>
                  Import a deck
                </button>
              )}
            </p>
          )}
          {inTab.length === 0 && tab === 'precon' && (
            <p className="scr-note" role="note">
              No precon is installed yet.
            </p>
          )}
          {groups.map((group) => (
            <section key={group.key} className="scr-deck-group">
              {group.title !== null && <h3 className="scr-deck-group-title">{group.title}</h3>}
              <div className="scr-deck-grid">
                {group.decks.map((deck) => (
                  <DeckCard key={deck.id} deck={deck} busy={busy} onChoose={onChoose} />
                ))}
              </div>
            </section>
          ))}
        </div>
        {error !== null && (
          <p className="scr-error" role="alert">
            {error}
          </p>
        )}
        <div className="scr-modal-nav">
          <div className="scr-modal-group">
            <button type="button" className="scr-btn" onClick={onCancel}>
              Cancel
            </button>
            {onBack !== undefined && (
              <button type="button" className="scr-btn" onClick={onBack}>
                Back
              </button>
            )}
          </div>
          <div className="scr-modal-group">
            {RANDOMS.map((r) => (
              <button
                key={r.scope}
                type="button"
                className="scr-btn scr-btn-primary"
                disabled={busy || pickRandomDeck(decks, r.scope, () => 0, excludeIds) === null}
                onClick={() => chooseRandom(r.scope)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

type Group = { key: string; title: string | null; decks: DeckChoice[] };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A sortable date for a deck: its release date, else the first day of its year, else none. */
function releaseKey(deck: DeckChoice): string {
  if (deck.released !== undefined) return deck.released;
  return deck.year === undefined ? '' : `${deck.year}-01-01`;
}

/** "Feb 2022" from a release date; just the year when only the year is known. */
function releaseLabel(key: string, hasMonth: boolean): string {
  if (key === '') return '';
  const month = MONTHS[Number(key.slice(5, 7)) - 1];
  return hasMonth && month !== undefined ? `${month} ${key.slice(0, 4)}` : key.slice(0, 4);
}

/** Precons grouped by set, the most recent release first; decks without a set come last. */
function groupBySet(decks: readonly DeckChoice[]): Group[] {
  const map = new Map<
    string,
    { set: string | undefined; key: string; hasMonth: boolean; decks: DeckChoice[] }
  >();
  for (const deck of decks) {
    const mapKey = deck.set ?? '';
    let group = map.get(mapKey);
    if (group === undefined) {
      group = { set: deck.set, key: '', hasMonth: false, decks: [] };
      map.set(mapKey, group);
    }
    const key = releaseKey(deck);
    if (key > group.key) group.key = key;
    if (deck.released !== undefined) group.hasMonth = true;
    group.decks.push(deck);
  }
  return [...map.values()]
    .sort((a, b) => {
      if ((a.set === undefined) !== (b.set === undefined)) return a.set === undefined ? 1 : -1;
      if (a.key !== b.key) return a.key < b.key ? 1 : -1;
      return (a.set ?? '').localeCompare(b.set ?? '', 'en', { sensitivity: 'base' });
    })
    .map((g) => {
      const when = releaseLabel(g.key, g.hasMonth);
      const name = g.set ?? 'Other';
      return {
        key: g.set ?? '\u0000other',
        title: when === '' ? name : `${name} · ${when}`,
        decks: g.decks,
      };
    });
}

function DeckCard({
  deck,
  busy,
  onChoose,
}: {
  deck: DeckChoice;
  busy: boolean;
  onChoose: (id: string) => void;
}) {
  return (
    <button
      type="button"
      className="scr-deck"
      data-deck-id={deck.id}
      disabled={busy}
      onClick={() => onChoose(deck.id)}
    >
      {deck.commanderImage !== undefined && (
        <img
          className="scr-deck-art"
          src={deck.commanderImage}
          alt=""
          loading="lazy"
          width={127}
          height={92}
        />
      )}
      <span className="scr-deck-text">
        <span className="scr-deck-name">
          {deck.name}
          {deck.edited && <span className="scr-deck-tag">edited</span>}
        </span>
        <span className="scr-deck-commander">
          {deck.commander === '' ? 'No commander marked' : `Commander: ${deck.commander}`}
        </span>
        {deck.colors !== undefined && (
          <span className="scr-deck-colors scr-deck-colors-below" data-testid="deck-colors">
            <ManaCost cost={deck.colors.length === 0 ? ['C'] : deck.colors} />
          </span>
        )}
      </span>
    </button>
  );
}
