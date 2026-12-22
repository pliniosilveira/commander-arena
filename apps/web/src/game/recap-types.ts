/**
 * The recap of an ended game as it crosses to a page (issue 1222): numbers, seats and card names, never sentences, because the page
 * knows what each seat is called. One recap is made for each human seat: everything in it is public but `deck`, which is that seat's own.
 */
import type { LossReason, SeatId } from '@commander-arena/engine';

/** A change of one player's life in one turn, summed by what caused it. */
export interface LifeChange {
  readonly seat: SeatId;
  /** Negative for a loss. */
  readonly amount: number;
  /** The card that dealt the damage; null for life gained, paid or lost any other way. */
  readonly source: string | null;
}

/** A turn of the graph. The first one is the setup (`turn` 0), with the starting life totals. */
export interface RecapTurn {
  /** The engine's turn number, which counts every player's turns. */
  readonly turn: number;
  readonly activeSeat: SeatId;
  /** The number the page calls the turn by (`turn-label.ts`). */
  readonly round: number;
  /** Each seat's life as the turn ended, or as the player left the game in it; null in the turns after that. */
  readonly life: readonly (number | null)[];
  readonly changes: readonly LifeChange[];
}

/** Where something happened: the turn, and the index of the action that wrote its line of the log. */
export interface RecapPlace {
  readonly turn: number;
  readonly action: number;
}

/** The damage that took a player out: all of it that was dealt at once. */
export interface FinalBlow {
  readonly sources: readonly string[];
  readonly amount: number;
}

export interface RecapOut extends RecapPlace {
  readonly kind: 'out';
  readonly seat: SeatId;
  readonly reason: LossReason;
  /** Absent when no damage did it. */
  readonly blow?: FinalBlow;
}

export interface RecapCommander extends RecapPlace {
  readonly kind: 'commander';
  readonly seat: SeatId;
  readonly name: string;
}

export interface RecapHit extends RecapPlace {
  readonly kind: 'hit';
  /** The player who took the damage. */
  readonly seat: SeatId;
  readonly by: SeatId;
  readonly source: string;
  readonly amount: number;
}

/** Permanents that left the battlefield together: by one spell or ability, or in one combat. */
export interface RecapLosses extends RecapPlace {
  readonly kind: 'losses';
  /** The player whose spell or ability did it; in a combat, the player who lost the most. */
  readonly seat: SeatId;
  /** The spell or ability; null for a combat, or when its name is not known. */
  readonly source: string | null;
  readonly combat: boolean;
  readonly permanents: number;
}

export interface RecapSwing extends RecapPlace {
  readonly kind: 'swing';
  readonly seat: SeatId;
  readonly from: number;
  readonly to: number;
}

export type RecapMarker = RecapOut | RecapCommander | RecapHit | RecapLosses;
export type RecapMoment = RecapMarker | RecapSwing;

export interface SeatStats {
  readonly seat: SeatId;
  /** The names of their commanders, also of a player who left the game. */
  readonly commanders: readonly string[];
  /** Damage its cards dealt to other players. */
  readonly combatDamage: number;
  readonly otherDamage: number;
  readonly commanderDamage: readonly {
    readonly name: string;
    readonly to: SeatId;
    readonly amount: number;
  }[];
  readonly commanderCasts: readonly { readonly name: string; readonly times: number }[];
  readonly lifeGained: number;
  /** Not counting the opening hand. */
  readonly cardsDrawn: number;
  readonly landsPlayed: number;
  readonly spellsCast: number;
  readonly tokensCreated: number;
  /** Creatures it controlled that died (CR 700.4). */
  readonly creaturesLost: number;
}

/** "How my deck did": only ever sent to the player whose deck it is. */
export interface DeckRecap {
  /** The card that dealt the most damage to other players. */
  readonly bestCard: { readonly name: string; readonly damage: number } | null;
  /** The player's own turns, in order. A last turn the game ended in is there only if a land was played in it. */
  readonly lands: readonly { readonly round: number; readonly played: number }[];
  /** Each commander, with the round it was first cast in; null when it never was. */
  readonly commanders: readonly { readonly name: string; readonly round: number | null }[];
  readonly hand: readonly string[];
}

export interface GameRecap {
  readonly turns: readonly RecapTurn[];
  readonly markers: readonly RecapMarker[];
  /** At most five, in the order they happened. */
  readonly moments: readonly RecapMoment[];
  readonly stats: readonly SeatStats[];
  readonly deck: DeckRecap;
}
