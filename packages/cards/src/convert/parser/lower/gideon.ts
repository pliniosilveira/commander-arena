/**
 * "During target opponent's next turn, creatures that player controls attack ~ if able." (First Flight starter commander decks, Gideon Jura; CR 508.1d, 611.2a): the engine's
 * `requireAttackSource`, a requirement on the creatures of a target player read whenever that player declares attackers.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { FeatureRef } from './features';
import { objectSelectorOf, playerSelectorOf } from './nouns';
import type { Lowering } from './types';

export const REQUIRE_ATTACK_SOURCE: Lowering<IrClause, Effects> = {
  head: 'requireAttackSource',
  id: 'lower.require-attack-source',
  needs: ['effect:requireAttackSource'],
  lower(clause, ctx) {
    const named = arg(clause, 'player');
    // "attacks if able" (Rowan Kenrith) has no permanent to attack. Otherwise only the ability of a permanent has one ("~").
    const anything = arg(clause, 'anything')?.kind === 'flag';
    // The player is one chosen as the ability goes on the stack.
    if (
      named?.kind !== 'noun' ||
      named.det !== 'target' ||
      (!anything && ctx.owner !== 'ability')
    ) {
      return failure(clause);
    }
    const player = playerSelectorOf(named, ctx);
    if (!player.ok) return player;
    const effect: Effect = {
      kind: 'requireAttackSource',
      player: player.value,
      duration: 'untilEndOfTheirNextTurn',
      ...(anything ? { anything: true as const } : {}),
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "Up to one target creature an opponent controls attacks ~ during its controller's next turn if able." (Gideon, Battle-Forged; CR 508.1d, 611.2a, unchecked): the engine's
 * `requireObjectsAttackSource` on the target the noun names. Only the ability of a permanent has a permanent to attack ("~").
 */
export const REQUIRE_OBJECTS_ATTACK_SOURCE: Lowering<IrClause, Effects> = {
  head: 'requireObjectsAttackSource',
  id: 'lower.require-objects-attack-source',
  needs: ['effect:requireObjectsAttackSource'],
  lower(clause, ctx) {
    const named = arg(clause, 'objects');
    if (named?.kind !== 'noun' || named.det !== 'target' || ctx.owner !== 'ability') {
      return failure(clause);
    }
    const objects = objectSelectorOf(named, ctx);
    if (!objects.ok) return objects;
    const effect: Effect = {
      kind: 'requireObjectsAttackSource',
      objects: objects.value,
      duration: 'untilEndOfTheirNextTurn',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "Until the end of your next turn, target creature attacks that player each combat if able." (Silver Surfer, Galactus's Herald; CR 508.1d, 611.2a): the engine's
 * `requireObjectsAttackPlayer` on the target the noun names; "that player" is the player the trigger is about, so only a triggered ability has one.
 */
export const REQUIRE_OBJECTS_ATTACK_PLAYER: Lowering<IrClause, Effects> = {
  head: 'requireObjectsAttackPlayer',
  id: 'lower.require-objects-attack-player',
  needs: ['effect:requireObjectsAttackPlayer'],
  lower(clause, ctx) {
    const named = arg(clause, 'objects');
    if (named?.kind !== 'noun' || named.det !== 'target' || ctx.owner !== 'ability') {
      return failure(clause);
    }
    const objects = objectSelectorOf(named, ctx);
    if (!objects.ok) return objects;
    // "Target creature attacks target opponent this turn if able" (Ravener): the player is a second target of the ability, and the requirement lasts for this turn (CR 514.2).
    const chosen = arg(clause, 'player');
    if (chosen !== undefined) {
      if (chosen.kind !== 'noun' || chosen.det !== 'target') return failure(clause);
      const player = playerSelectorOf(chosen, ctx);
      if (!player.ok) return player;
      return {
        ok: true,
        value: [
          {
            kind: 'requireObjectsAttackPlayer',
            objects: objects.value,
            player: player.value,
            duration: 'untilEndOfTurn',
          },
        ],
        rule: clause.rule,
      };
    }
    const effect: Effect = {
      kind: 'requireObjectsAttackPlayer',
      objects: objects.value,
      player: { kind: 'triggerPlayer' },
      duration: 'untilEndOfYourNextTurn',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const GIDEON_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REQUIRE_OBJECTS_ATTACK_PLAYER,
  REQUIRE_ATTACK_SOURCE,
  REQUIRE_OBJECTS_ATTACK_SOURCE,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const GIDEON_NEEDS: readonly FeatureRef[] = [
  'effect:requireObjectsAttackPlayer',
  'effect:requireAttackSource',
  'effect:requireObjectsAttackSource',
];
