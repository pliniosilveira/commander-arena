/**
 * The smallest building blocks of AST validation: the issue type and list, and the readers that
 * look at a value of unknown shape. Shared by `validate-parts.ts` and the files split from it.
 */
import type { Trigger } from './types';

export interface AstIssue {
  readonly path: string;
  readonly message: string;
}

export type Out = AstIssue[];

export function issue(out: Out, path: string, message: string): void {
  out.push({ path, message });
}

export function isCount(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
}

export function kindOf(x: unknown): string {
  const k = (x as { kind?: unknown } | null)?.kind;
  return typeof k === 'string' ? k : '(missing)';
}

export function isOneOf(value: unknown, allowed: readonly string[]): boolean {
  return typeof value === 'string' && allowed.includes(value);
}

/** Whether the trigger is about combat damage dealt to a creature, which "that creature" names (`damagedExcessThisTurn`, CR 120.10, 510.2). */
export function damagesACreature(t: Trigger): boolean {
  return t?.kind === 'dealsCombatDamage' && t.to === 'creature';
}

/**
 * Whether the trigger's event is about a player, so that "that player" means one (D-133, `Scope.triggerPlayer`): a draw,
 * a cast, an attack, a sacrifice, becoming a target, damage dealt to a permanent (the controller of the source) and combat damage
 * dealt to a player.
 */
export function triggerHasPlayer(t: Trigger): boolean {
  switch (t?.kind) {
    case 'drawn':
    case 'castSpell':
    case 'attacks':
    case 'permanentSacrificed':
    case 'becomesTarget':
    case 'choosesTargets':
    case 'dealtDamage':
    case 'noncombatDamageDealt':
    case 'dealtDamageToPlayer':
    case 'damageToPlayerPrevented':
    case 'dealsDamage':
    case 'lifeGained':
    case 'investigated':
    case 'energyGained':
    case 'lifeLost':
    case 'attackBatch':
    // CR 509.1h: the player who controls the unblocked attackers.
    case 'unblockedAttackBatch':
    // D-648: the attacking player ("that attacking player").
    case 'playerAttacksOpponent':
    case 'tapsForMana':
    // CR 106.12, 605.1b (Barbflare Gremlin): the player who tapped the permanent for mana ("that player").
    case 'tappedForMana':
    case 'discarded':
    case 'crimeCommitted':
    case 'proliferates':
    // CR 702.174c: the player who gave the gift.
    case 'givesGift':
    case 'tokenCreated':
    case 'playsCard':
    case 'activatesAbility':
    // D-513: the player who scried.
    case 'scries':
    // Widespread Panic: the player who shuffled.
    case 'ownShuffle':
    case 'surveils':
    case 'searchesLibrary':
    case 'milled':
    // CR 706.1a (Galadriel group 3): the player who rolled the die.
    case 'rollsHighest':
    case 'rollsAtLeast':
    case 'rollsDice':
    case 'winsCoinFlip':
    case 'winsClash':
    case 'revealsDrawn':
    case 'becomesMonarch':
    case 'losesGame':
    // CR 701.8a: the controller of the spell or ability that destroyed the permanent.
    case 'destroyedByEffect':
      return true;
    // The active player of the step (CR 102.1, 603.2b): "that player" in "at the beginning of each opponent's end step".
    case 'step':
    case 'upkeep':
    case 'endStep':
      return true;
    case 'damageBatch':
      // CR 603.2c: each player damaged is "that player"; one trigger for several opponents has none.
      return t.to === 'player';
    case 'combatDamageBatch':
      // Issue 508: the same for `opponents`, one trigger for the whole event.
      return t.to !== 'opponents' && t.to !== 'players';
    case 'dealsCombatDamage':
      // D-373: a planeswalker that is damaged is not a player, so "that player" would have no meaning.
      return t.to !== 'creature' && t.to !== 'playerOrPlaneswalker' && t.to !== 'playerOrBattle';
    default:
      return false;
  }
}
