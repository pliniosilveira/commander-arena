/**
 * Combat vocabulary shared by decisions, actions and state (CR 506-511). In its own file so those
 * modules stay free of import cycles.
 */
import type { ObjectId, SeatId } from '../ids';

/** What an attacking creature attacks (CR 506.3): a player, or a planeswalker or battle. */
export type AttackTarget =
  | { readonly kind: 'player'; readonly seat: SeatId }
  | { readonly kind: 'permanent'; readonly object: ObjectId };

/** Who receives assigned combat damage. */
export type DamageRecipient =
  | { readonly kind: 'object'; readonly id: ObjectId }
  | { readonly kind: 'player'; readonly seat: SeatId };

export interface DamageAssignment {
  readonly source: ObjectId;
  readonly to: DamageRecipient;
  readonly amount: number;
}

/** One attacking creature that needs a choice about how to divide its damage (CR 510.1c, 702.19b). */
export interface DamageChoice {
  readonly source: ObjectId;
  readonly power: number;
  /** Any nonzero damage from a deathtouch source is lethal for assignment (CR 702.2c). */
  readonly deathtouch: boolean;
  readonly trample: boolean;
  /** The blockers, in declaration order, with the damage that counts as lethal to each (CR 702.19b). */
  readonly blockers: readonly { readonly object: ObjectId; readonly lethal: number }[];
  /** With trample, where excess damage may go: the player, planeswalker or battle attacked. */
  readonly tramplesOver: DamageRecipient | null;
  /**
   * CR 510.1b, 510.1c ("you may have that creature assign its combat damage as though it weren't blocked", Ruxa, Patient Professor): the player, planeswalker or battle the blocked
   * creature attacks, present when an effect lets its controller choose to assign all of its damage there instead of to its blockers (no split). Its `blockers` may then be empty
   * (every blocker left combat): the creature still assigns nothing unless that choice is made.
   */
  readonly asUnblocked?: DamageRecipient;
  /**
   * CR 510.1d: the player who divides the damage, present for a blocking creature that blocks several attackers ("can block an additional creature each combat"): its `blockers` are
   * then the attackers it blocks, and its controller chooses, not the active player. Absent for an attacker, whose damage the active player divides.
   */
  readonly chooser?: SeatId;
}
