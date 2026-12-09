/**
 * Lowering of "Each opponent attacking that player untaps all nonland permanents they control." (issue 160, D-629, CR 701.26a): in the body of "Whenever enchanted player is
 * attacked" only. One trigger is for one declaration of attackers, and one player declares them: that player is the engine's `triggerPlayer`. The nonland permanents they
 * control untap; when the attacking player is the controller of the Aura, who is not their own opponent, it untaps the same permanents the sentence before it did.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

export const UNTAP_ATTACKING_OPPONENTS: Lowering<IrClause, Effects> = {
  head: 'untapAttackingOpponents',
  id: 'lower.untap-attacking-opponents',
  needs: ['effect:untap', 'selector:each', 'selector:triggerPlayer'],
  lower(clause, ctx) {
    if (!ctx.enchantedPlayerTrigger) return failure(clause);
    const missing = missingFeatures(['effect:untap', 'selector:each', 'selector:triggerPlayer']);
    if (missing.length > 0) {
      return { ok: false, needs: missing, at: clause.span, rule: clause.rule };
    }
    return {
      ok: true,
      value: [
        {
          kind: 'untap',
          objects: {
            kind: 'each',
            filter: { zone: 'battlefield', notTypes: ['land'], controller: 'triggerPlayer' },
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "You may attach ~ to that player" (Archnemesis, CR 303.4m, 701.3): the Aura of the ability itself, which is on the battlefield when the ability resolves (an ability of the permanent
 * that has left, or a spell, is not lowered), moved to the player of the trigger. The engine's `attachToPlayer`; "you may" is the optional triggered ability (CR 603.5), which is
 * the lowering of the whole ability's. `validateCard` wants an Aura that enchants a player.
 */
export const ATTACH_THAT_PLAYER: Lowering<IrClause, Effects> = {
  head: 'attachToThatPlayer',
  id: 'lower.attach-that-player',
  needs: ['effect:attachToPlayer'],
  lower(clause, ctx) {
    const object = arg(clause, 'object');
    if (object?.kind !== 'noun' || ctx.selfGone || ctx.owner === 'spell') return failure(clause);
    const what = objectRefOf(object, ctx, {});
    if (!what.ok) return what;
    if (what.value.kind !== 'this' || ctx.thatPlayer === null) return failure(clause);
    const missing = missingFeatures(['effect:attachToPlayer', ...ctx.thatPlayer.needs]);
    if (missing.length > 0)
      return { ok: false, needs: missing, at: clause.span, rule: clause.rule };
    return {
      ok: true,
      value: [{ kind: 'attachToPlayer', object: what.value, player: ctx.thatPlayer.selector }],
      rule: clause.rule,
    };
  },
};

/**
 * "Attach ~ to another one of your opponents chosen at random" (Maddening Hex, CR 303.4m, 701.3, 101.4): the Aura of the ability itself, which is on the battlefield when the
 * ability resolves (an ability of the permanent that has left, or a spell, is not lowered). The engine's `attachToRandomOpponent` with `other`; `validateCard` wants an Aura
 * that enchants a player.
 */
export const ATTACH_RANDOM_OPPONENT: Lowering<IrClause, Effects> = {
  head: 'attachToRandomOpponent',
  id: 'lower.attach-random-opponent',
  needs: ['effect:attachToRandomOpponent'],
  lower(clause, ctx) {
    const object = arg(clause, 'object');
    if (object?.kind !== 'noun' || ctx.selfGone || ctx.owner === 'spell') return failure(clause);
    const what = objectRefOf(object, ctx, {});
    if (!what.ok) return what;
    if (what.value.kind !== 'this') return failure(clause);
    const missing = missingFeatures(['effect:attachToRandomOpponent']);
    if (missing.length > 0)
      return { ok: false, needs: missing, at: clause.span, rule: clause.rule };
    return {
      ok: true,
      value: [{ kind: 'attachToRandomOpponent', object: what.value, other: true }],
      rule: clause.rule,
    };
  },
};

export const ENCHANTED_PLAYER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  UNTAP_ATTACKING_OPPONENTS,
  ATTACH_RANDOM_OPPONENT,
  ATTACH_THAT_PLAYER,
];
