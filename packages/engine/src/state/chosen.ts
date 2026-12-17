/**
 * A target chosen for a spell or ability (CR 601.2c). Lives in its own file to keep imports acyclic. `share` is the part of a divided effect
 * this target gets ("3 damage divided as you choose among up to three targets"): announced as the spell is cast, at least 1 (CR 601.2d, D-145).
 * Present only for a slot whose `TargetSpec` has `divide`.
 */
import type { ObjectId, SeatId } from '../ids';

export type ChosenTarget =
  | {
      readonly kind: 'object';
      readonly id: ObjectId;
      readonly specId: string;
      readonly share?: number;
      /** For a target of a slot that takes one for each opponent (`TargetSpec.onePerOpponent`, D-149): the player who controls it. */
      readonly group?: SeatId;
      /** For a target of a slot with a total power limit (`TargetSpec.totalPowerAtMost`): the power the object has as the targets are chosen, which the answer's total is read from. */
      readonly power?: number;
      /** For a target of a slot with a total mana value limit (`TargetSpec.totalManaValueAtMost`): the mana value the object has as the targets are chosen, which the answer's total is read from. */
      readonly manaValue?: number;
      /** For a target of a slot of equal toughness (`TargetSpec.equalToughness`): the toughness the object has as the targets are chosen, which the answer is checked against. */
      readonly toughness?: number;
      /** For a target of a slot whose targets share a creature type (`TargetSpec.shareCreatureType`): the creature types the object has as the targets are chosen. */
      readonly creatureTypes?: readonly string[];
    }
  | {
      readonly kind: 'player';
      readonly seat: SeatId;
      readonly specId: string;
      readonly share?: number;
    };
