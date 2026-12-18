/**
 * Lowering of protection from a player the text named before (Eon Frolicker): "Until your next turn, you and planeswalkers you control gain protection from that player."
 * (`rules/effect/protection-from-player.ts`). Same contract as effects.ts: it declares the engine features it needs and is checked before it runs.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectSelectorOf, playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * CR 702.16k, 611.2c: the engine's `grantProtectionFromPlayer`: the controller ("you") and the permanents the group names as the effect resolves have protection from "that player",
 * the player an earlier word of the text named (`playerSelectorOf` reads it: the target the ability declared, as the binding pass made it).
 */
const PROTECTION_FROM_THAT_PLAYER: Lowering<IrClause, Effects> = {
  head: 'protectionFromThatPlayer',
  id: 'lower.protection-from-that-player',
  needs: ['effect:grantProtectionFromPlayer', 'selector:target', 'duration:untilYourNextTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const group = arg(clause, 'objects');
    const who = arg(clause, 'player');
    const scope = clause.duration?.scope;
    if (group?.kind !== 'noun' || who?.kind !== 'noun') return failure(clause);
    if (scope !== 'untilYourNextTurn' && scope !== 'untilEndOfTurn') return failure(clause);
    const from = playerSelectorOf(who, ctx);
    if (!from.ok) return from;
    // Only a player the ability targeted: "that player" of a trigger about a player is a different pronoun (`triggerPlayer`), whose protection this does not read.
    if (from.value.kind !== 'target') return failure(clause);
    const objects = objectSelectorOf(group, ctx);
    if (!objects.ok) return objects;
    const effect: Effect = {
      kind: 'grantProtectionFromPlayer',
      player: { kind: 'you' },
      objects: objects.value,
      from: from.value,
      duration: scope,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * Cliffside Rescuer (CR 702.16i, 702.16k, 611.2c): "Target permanent you control gains protection from each of your opponents until end of turn": the engine's `grantProtectionFromPlayer` with
 * no player, for the permanent the noun names, from each opponent of the controller as it resolves.
 */
const PROTECTION_FROM_OPPONENTS: Lowering<IrClause, Effects> = {
  head: 'protectionFromOpponents',
  id: 'lower.protection-from-opponents',
  needs: ['effect:grantProtectionFromPlayer', 'selector:eachOpponent', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const noun = arg(clause, 'objects');
    if (noun?.kind !== 'noun' || clause.duration?.scope !== 'untilEndOfTurn') {
      return failure(clause);
    }
    const objects = objectSelectorOf(noun, ctx);
    if (!objects.ok) return objects;
    const effect: Effect = {
      kind: 'grantProtectionFromPlayer',
      objects: objects.value,
      from: { kind: 'eachOpponent' },
      duration: 'untilEndOfTurn',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const PROTECTION_FROM_PLAYER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PROTECTION_FROM_THAT_PLAYER,
  PROTECTION_FROM_OPPONENTS,
];
