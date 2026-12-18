/** From an import report to what the game needs: the engine's `DeckConfig`, and small labels. */
import type { DeckConfig } from '@commander-arena/engine';
import type { ImportReport } from './types';

/**
 * Why a report cannot be played yet, in a sentence; null when it can.
 *
 * This is THE rule for starting a game from a deck the player or the app supplies (the menu's
 * precons, "Play this deck" of the import screen, a saved deck opened there; D-137): every name
 * resolved, a commander, the Commander rules hold (`validateDeck`: 100 cards, singleton, color
 * identity, legality, partners) and every card fully supported (D-056). The report's own
 * `playable` flag is not trusted on its own: each condition is checked again here.
 *
 * `allowBanned`: a card banned in Commander does not refuse the deck. Only for a ready-made deck played as printed (a
 * precon's own list, by the owner's choice: a precon is playable as it was sold); a player's list, and a precon list the
 * player edited, still follow the ban list.
 */
export function unplayableReason(
  report: ImportReport,
  options: PlayableOptions = {},
): string | null {
  if (report.notFound.length > 0) {
    return `${report.notFound.length} card name(s) were not found`;
  }
  if (report.fuzzy.length > 0) return `${report.fuzzy.length} card name(s) await confirmation`;
  const unsupported = report.entries.filter((entry) => entry.card.support.status !== 'supported');
  const unsupportedCount = Math.max(report.coverage.unsupported.length, unsupported.length);
  if (unsupportedCount > 0) {
    return `${unsupportedCount} card(s) have abilities the engine cannot run yet`;
  }
  const companion = report.companion;
  if (
    companion !== null &&
    companion.card !== null &&
    companion.card.support.status !== 'supported'
  ) {
    return `the companion ${companion.card.stored.name} has abilities the engine cannot run yet`;
  }
  if (report.commanders.length === 0) return 'no commander is set';
  if (report.validation === null) return 'the deck was not checked';
  const allErrors = report.validation.issues.filter((issue) => issue.severity === 'error');
  const errors =
    options.allowBanned === true ? allErrors.filter((issue) => issue.code !== 'banned') : allErrors;
  const first = errors[0];
  if (first) return first.message;
  // A waived ban is the reason `validation.ok` and `playable` are false; every other condition was checked above.
  const waived = errors.length < allErrors.length;
  if (!report.validation.ok && !waived) return 'the deck is not valid';
  if (report.companion !== null && report.companion.card === null) {
    return 'the companion was not found';
  }
  return report.playable || waived ? null : 'the deck is not valid';
}

/** How a deck is checked: `allowBanned` for a precon played as printed (`unplayableReason`). */
export interface PlayableOptions {
  readonly allowBanned?: boolean;
}

/** Whether a game may start from the report, and why not. */
export type DeckCheck =
  | { readonly ok: true; readonly deck: DeckConfig }
  | { readonly ok: false; readonly reason: string };

/** `toDeckConfig` that returns the reason instead of throwing. */
export function checkPlayable(report: ImportReport, options: PlayableOptions = {}): DeckCheck {
  const reason = unplayableReason(report, options);
  if (reason !== null) return { ok: false, reason };
  return { ok: true, deck: deckConfigOf(report) };
}

/**
 * The deck for `createGame`: the commanders' definitions first (indices `[0]` or `[0, 1]`), then
 * every other card repeated by its count. Throws when the report is not playable.
 */
export function toDeckConfig(report: ImportReport): DeckConfig {
  const check = checkPlayable(report);
  if (!check.ok) throw new Error(`This deck cannot be played: ${check.reason}.`);
  return check.deck;
}

function deckConfigOf(report: ImportReport): DeckConfig {
  const cards = report.commanders.map((commander) => commander.definition);
  for (const entry of report.entries) {
    if (entry.section === 'commander') continue;
    for (let copy = 0; copy < entry.count; copy += 1) cards.push(entry.card.definition);
  }
  const companion = report.companion?.card?.definition;
  return {
    cards,
    commanders: report.commanders.map((_, index) => index),
    ...(companion === undefined ? {} : { companion }),
  };
}

/** How many distinct cards of the deck the engine does not fully support. */
export function unsupportedCount(report: ImportReport): number {
  return report.coverage.unsupported.length;
}

/** A short name for lists: the deck name and its commanders, or only the name. */
export function deckLabel(report: ImportReport): string {
  const name = report.deckName.trim() === '' ? 'Untitled deck' : report.deckName.trim();
  if (report.commanders.length === 0) return name;
  return `${name} (${report.commanders.map((commander) => commander.stored.name).join(' & ')})`;
}
