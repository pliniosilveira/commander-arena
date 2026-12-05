/**
 * Words for the monarch (CR 725, D-127). The monarch's two inherent triggered abilities have no source, so
 * the view shows them as "The monarch" (`ObjectView.name`) with no `abilitySource` and no card behind them:
 * there is nothing to hover. Their words are composed from the ability's AST, relative to the viewer, never
 * from a name: "At the beginning of your end step, draw a card." and "Whenever a creature deals combat damage
 * to you, its controller becomes the monarch."
 *
 * The three abilities of the Ring (CR 701.54c, D-196) are inherent in the same way and are worded here too, from the kind of trigger (the monarch's
 * `dealsCombatDamage` is about any creature, the Ring's about the Ring-bearer, `this`): the view calls them "The Ring".
 */
import {
  DUNGEONS,
  type DungeonId,
  type ObjectView,
  type SeatId,
  type StackAbility,
  type Trigger,
} from '@commander-arena/engine';
import { midNameOf, midPossessiveOf } from './seat-name';

/** The seat whose ability it is, when it is not the viewer's: its name is numbered at a table of several (issue 641). */
export interface AbilityOwner {
  readonly seat: SeatId;
  readonly viewer: SeatId;
  readonly seatCount: number;
}

/** The name the engine gives the abilities of the monarch (`ObjectView.name`). */
export const MONARCH_NAME = 'The monarch';

/** The name the engine gives the abilities of the Ring (`ObjectView.name`, CR 701.54c, D-196). */
export const RING_NAME = 'The Ring';

/** The name the engine gives the inherent ability of speed (`ObjectView.name`, CR 702.179d). */
export const SPEED_NAME = 'Speed';

/** The name the engine gives the abilities of the initiative (`ObjectView.name`, CR 726.2). */
export const INITIATIVE_NAME = 'The initiative';

/** The name of an inherent ability (`StackData.inherent`): "The Ring" for the Ring's three, "Speed" for the speed of a player, "The initiative", the dungeon's name for a room ability, else "The monarch". */
export const inherentNameOf = (inherent: string): string =>
  inherent.startsWith('ring')
    ? RING_NAME
    : inherent === 'speedUp'
      ? SPEED_NAME
      : inherent.startsWith('initiative')
        ? INITIATIVE_NAME
        : (dungeonNameOfRoom(inherent) ?? MONARCH_NAME);

/** The name the engine gives a room ability of Undercity (`ObjectView.name`, CR 309.4c). */
export const UNDERCITY_NAME = 'Undercity';

/** The names of the dungeon cards: the name the engine gives a room ability of each (`ObjectView.name`, CR 309.4c). */
const DUNGEON_NAMES: readonly string[] = Object.values(DUNGEONS).map((d) => d.name);

/** The name of the dungeon whose room ability the inherent key `dungeon:room` is, or null. */
function dungeonNameOfRoom(inherent: string): string | null {
  const at = inherent.indexOf(':');
  if (at < 0) return null;
  const id = inherent.slice(0, at);
  return id in DUNGEONS ? DUNGEONS[id as DungeonId].name : null;
}

/**
 * Whether an inherent ability shows the rule's own text instead of words made from its trigger (`ObjectView.oracleText`): the initiative's three (CR 726.2) and the room abilities
 * of a dungeon (CR 309.4c), whose triggers stand for rules the AST has no trigger for.
 */
export const showsRuleText = (name: string): boolean =>
  name === INITIATIVE_NAME || DUNGEON_NAMES.includes(name);

/** True for an ability on the stack that has no source: the monarch's (CR 725.2). */
export function isInherentAbility(o: Pick<ObjectView, 'ability' | 'abilitySource'>): boolean {
  return o.ability !== undefined && o.abilitySource === undefined;
}

/**
 * The sentence of one inherent ability for a viewer, read from its trigger (the two differ by it); `mine` is
 * true when the viewer controls it, that is, when the viewer is the monarch. Null for any other trigger.
 */
export function inherentTriggerWording(
  trigger: Trigger,
  mine: boolean,
  owner?: AbilityOwner,
): string | null {
  // Without the owner it is the opponent of the 1v1 game; with it, the opponent's own number when there are several (issue 641).
  const opp = owner ?? { seat: 1, viewer: 0, seatCount: 2 };
  const oppName = midNameOf(opp.seat, opp.viewer, opp.seatCount);
  const oppPossessive = midPossessiveOf(opp.seat, opp.viewer, opp.seatCount);
  const bearer = mine ? 'your Ring-bearer' : `${oppPossessive} Ring-bearer`;
  // CR 702.179d (issue 144): the inherent ability of speed.
  if (trigger.kind === 'lifeLost') {
    return mine
      ? 'Whenever one or more opponents lose life during your turn, if your speed is less than 4, your speed increases by 1.'
      : 'Whenever one or more of your opponents lose life during their turn, if their speed is less than 4, their speed increases by 1.';
  }
  // CR 701.54c (D-196): the Ring's abilities.
  if (trigger.kind === 'attacks') {
    return `Whenever ${bearer} attacks, ${mine ? 'draw a card, then discard a card' : 'they draw a card, then discard a card'}.`;
  }
  if (trigger.kind === 'becomesBlocked') {
    return `Whenever ${bearer} becomes blocked by a creature, the blocking creature's controller sacrifices it at end of combat.`;
  }
  if (
    trigger.kind === 'dealsCombatDamage' &&
    'kind' in trigger.what &&
    trigger.what.kind === 'this'
  ) {
    return `Whenever ${bearer} deals combat damage to a player, each opponent loses 3 life.`;
  }
  if (trigger.kind === 'endStep') {
    return mine
      ? 'At the beginning of your end step, draw a card.'
      : `At the beginning of ${oppPossessive} end step, they draw a card.`;
  }
  if (trigger.kind === 'dealsCombatDamage') {
    return `Whenever a creature deals combat damage to ${mine ? 'you' : oppName}, its controller becomes the monarch.`;
  }
  return null;
}

/** The same for an ability on the stack: null for an activated one. */
export function inherentWording(
  ability: StackAbility,
  mine: boolean,
  owner?: AbilityOwner,
): string | null {
  return ability.kind === 'triggered' ? inherentTriggerWording(ability.trigger, mine, owner) : null;
}
