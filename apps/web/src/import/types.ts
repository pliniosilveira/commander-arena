/**
 * The contract between the import service (`src/import/`, no React) and the import screens
 * (`src/ui/import/`). Plain data only. M4: SPEC 6, 7.1.
 */
import type {
  CardSearch,
  DeckValidation,
  ImportedCard,
  ParsedDecklist,
  PrintingArtMap,
  ScryfallClient,
  StoredCard,
  SupportReport,
  ValidationIssue,
} from '@commander-arena/cards';

import type { DeckRecordsView } from '../records/types';

export type ImportPhase = 'parsing' | 'resolving' | 'converting' | 'validating' | 'done';

export interface ImportProgress {
  readonly phase: ImportPhase;
  readonly done: number;
  readonly total: number;
}

/** A resolved card with how many copies the list has. */
export interface ImportedEntry {
  readonly card: ImportedCard;
  readonly count: number;
  readonly section: 'commander' | 'main';
}

/** A name Scryfall did not match exactly; the player must confirm the closest card. */
export interface FuzzyPending {
  readonly requested: string;
  readonly candidate: StoredCard;
  readonly count: number;
}

export interface NameProblem {
  readonly name: string;
  readonly count: number;
  readonly line: number;
  /** `not-found`, or the failure message when Scryfall could not be reached for this name. */
  readonly reason: string;
}

/** Support numbers for the coverage report (SPEC 7.3 style, per deck). */
export interface Coverage {
  readonly distinctCards: number;
  readonly supportedDistinct: number;
  /** Counting every copy, basic lands included. */
  readonly copies: number;
  readonly supportedCopies: number;
  /** supportedCopies / copies in percent, rounded to one decimal; 0 for an empty deck. */
  readonly percentCopies: number;
  /** The same over distinct nonbasic-land cards, which is the number that says something. */
  readonly percentNonbasic: number;
  readonly unsupported: readonly ImportedEntry[];
}

/**
 * The companion a decklist names (SPEC 6.1, 5.8, CR 702.139): a card outside the 100, checked against the deck. `card` is null when
 * its name did not resolve (the name problem is in `notFound` or `fuzzy`). A companion with `issues` is refused and the deck cannot be played.
 */
export interface CompanionImport {
  /** The name as the list spells it. */
  readonly requested: string;
  readonly card: ImportedCard | null;
  /** Why it is refused: the companion errors of the deck check, and the unsupported-card one. Empty when it is accepted. */
  readonly issues: readonly ValidationIssue[];
  /** Further names of the Companion section: a deck has only one companion. */
  readonly extra: readonly string[];
}

export interface ImportReport {
  readonly deckName: string;
  readonly parse: ParsedDecklist;
  /** Resolved cards of the commander and main sections (sideboard and maybeboard are not played). */
  readonly entries: readonly ImportedEntry[];
  readonly notFound: readonly NameProblem[];
  readonly fuzzy: readonly FuzzyPending[];
  /** Names of sideboard and maybeboard lines, shown for information (the companion has its own field). */
  readonly ignored: readonly {
    readonly name: string;
    readonly section: string;
    readonly count: number;
  }[];
  /** The companion of the list, or null when it names none. */
  readonly companion: CompanionImport | null;
  /** Eligible commanders among the list, when the list did not mark one. Empty otherwise. */
  readonly commanderChoices: readonly StoredCard[];
  /** The commanders in use: marked in the list, or chosen by the player. May be empty. */
  readonly commanders: readonly ImportedCard[];
  /** Null until there is at least one commander. */
  readonly validation: DeckValidation | null;
  readonly coverage: Coverage;
  /** True when every name resolved, a commander is set and validation has no errors. */
  readonly playable: boolean;
  /**
   * D-280: the melded faces of the meld cards of the list that the import fetched with it (cards of their own, not in the list): a deck-support issue carries the one of
   * every unsupported meld card, so the work does not need the owner to extract it. Absent when no meld card was looked up.
   */
  readonly meldFaces?: readonly StoredCard[];
}

export interface ImportInput {
  readonly text: string;
  readonly deckName: string;
  /** Commander chosen by the player when the list does not mark one (exact card names). */
  readonly commanderNames?: readonly string[];
  /** Requested names whose fuzzy candidate the player accepted. */
  readonly acceptedFuzzy?: readonly string[];
  readonly onProgress?: (progress: ImportProgress) => void;
}

export interface SavedDeck {
  readonly id: string;
  readonly name: string;
  /** The pasted decklist text, so a saved deck is re-imported (and re-resolved) on demand. */
  readonly text: string;
  readonly savedAt: string;
  /**
   * Set on the record of a precon the player edited (D-215): the id of that precon. Such a record
   * is a local override of the built-in deck; it is never listed with the saved decks.
   */
  readonly preconId?: string;
  /**
   * The picture links of the printings `text` names, by `printingKey` (`set/number`), so the board draws them at once. Fetched after
   * an import and set when a printing is picked on the deck screen; only printings the text still names are kept. Absent on older decks.
   */
  readonly printingArt?: PrintingArtMap;
}

export interface DeckToSave {
  readonly name: string;
  readonly text: string;
  readonly id?: string;
}

export interface DeckStoreApi {
  /** The decks the player saved, newest first. Edited precons are not among them. */
  list(): Promise<readonly SavedDeck[]>;
  /**
   * Saves a deck. With the `id` of a saved deck it is that deck that changes, its name too; a name another deck has is refused
   * (`DeckNameTaken`). Without one, a deck saved under a name already there replaces it and keeps its id.
   */
  save(deck: DeckToSave): Promise<SavedDeck>;
  remove(id: string): Promise<void>;
  /** The player's edited versions of precons (D-215), one per precon, each with its `preconId`. */
  overrides(): Promise<readonly SavedDeck[]>;
  /** Stores the player's edited list of a precon, replacing an earlier one. The built-in list is never touched. */
  saveOverride(preconId: string, name: string, text: string): Promise<SavedDeck>;
  /** Forgets the edited list of a precon: the built-in deck is the one in use again ("Reset to default"). */
  removeOverride(preconId: string): Promise<void>;
  /**
   * Adds picture links to the saved deck or edited precon `id` (an entry replaces one under the same key) and drops those of printings its
   * text no longer names. Nothing happens when the record is gone.
   */
  addPrintingArt(id: string, art: PrintingArtMap): Promise<void>;
  /**
   * Calls `listener` when decks changed here from elsewhere (the account sync wrote what another device saved), so a list reads the
   * store again. Returns the unsubscribe. Absent on a store that never changes on its own.
   */
  subscribe?(listener: () => void): () => void;
}

export interface ImportService {
  run(input: ImportInput): Promise<ImportReport>;
}

/** Everything the import screens need, created once in `main.tsx` and provided by context. */
export interface ImportEnvironment {
  readonly service: ImportService;
  readonly decks: DeckStoreApi;
  /** The record of each deck; without it the deck lists show none. */
  readonly records?: DeckRecordsView;
  /** Reads cards (with the page's cache): the deck lists use it for the commander art of saved decks. */
  readonly client?: ScryfallClient;
  /** The deck builder's card search (issue 1174); without it the import screen has no "Build with Claude" tab. */
  readonly search?: CardSearch;
  /** A card's support status, for the deck builder. */
  readonly support?: (card: StoredCard) => Promise<SupportReport>;
}

export type { SupportReport };
