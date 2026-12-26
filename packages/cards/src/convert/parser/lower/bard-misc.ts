/**
 * The lowerings of `rules/effect/bard-misc.ts` (the Bard deck support issue, issue 937): the cards each player or opponent exiles from their library until their total mana value
 * reaches a number.
 */
import type { Ability, Effect, StaticEffect, StaticSubject } from '@commander-arena/engine';
import { bind } from '../ir/bind';
import type { IrClause, IrQuotedAbility } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { type FeatureRef, missingFeatures } from './features';
import type { Lowering, LowerResult } from './types';

/** "Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater." (CR 701.13, 202.3). */
const EXILE_UNTIL_TOTAL_MANA_VALUE: Lowering<IrClause, Effects> = {
  head: 'exileUntilTotalManaValue',
  id: 'lower.exile-until-total-mana-value',
  needs: ['effect:exileUntilFound'],
  lower(clause) {
    const total = arg(clause, 'total');
    if (total?.kind !== 'number' || !Number.isInteger(total.value) || total.value < 1) {
      return failure(clause);
    }
    const opponents = arg(clause, 'opponents');
    const self = arg(clause, 'self');
    const effect: Effect = {
      kind: 'exileUntilFound',
      // Improvisation Capstone: the clause names no player ("exile cards from the top of your library"), so the controller alone.
      players: {
        kind:
          self?.kind === 'flag' && self.value
            ? 'you'
            : opponents?.kind === 'flag' && opponents.value
              ? 'eachOpponent'
              : 'eachPlayer',
      },
      filter: {},
      totalManaValue: total.value,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const BARD_MISC_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_UNTIL_TOTAL_MANA_VALUE,
];

type At = { readonly span: { start: number; end: number }; readonly rule: string };
type GrantedNoMaximum = Extract<Ability, { kind: 'static' }> & {
  readonly static: { readonly kind: 'noMaximumHandSize' };
};

/**
 * "Enchanted creature has "You have no maximum hand size"" (Nerd Rage; CR 402.2, 604.1, 613.1f): the static ability `noMaximumHandSize`, given to the permanent an Aura or Equipment is attached
 * to, whose controller has no maximum hand size while it has it. Null when the quoted ability is anything else, so the caller reads it as it did. Only the attached permanent receives it, and `~`
 * naming the card inside the quotation is not read (the quoted text is the creature's).
 */
export function lowerGrantedNoMaximumHandSize(
  quoted: IrQuotedAbility,
  subject: StaticSubject,
  at: At,
): LowerResult<GrantedNoMaximum> | null {
  const inner = quoted.ability;
  if (inner.kind !== 'static') return null;
  const [effect, ...more] = inner.statement.effects;
  if (effect?.kind !== 'noMaxHandSize' || more.length > 0) return null;
  const refuse = (needs: readonly FeatureRef[] = []) => ({
    ok: false as const,
    needs,
    at: at.span,
    rule: at.rule,
  });
  if (
    subject.kind !== 'attached' ||
    inner.statement.condition !== undefined ||
    inner.statement.also !== undefined ||
    inner.statement.functionsIn !== undefined
  ) {
    return refuse();
  }
  const bound = bind(inner, {});
  if (!bound.ok || bound.ability.kind !== 'static') return refuse();
  const missing = missingFeatures([
    'ability:static',
    'static:grantAbility',
    'static:noMaximumHandSize',
  ]);
  if (missing.length > 0) return refuse(missing);
  return {
    ok: true,
    value: { kind: 'static', static: { kind: 'noMaximumHandSize' } },
    rule: inner.rule,
  };
}

type GrantedPrevention = Extract<
  Extract<StaticEffect, { kind: 'grantAbility' }>['ability'],
  { kind: 'static' }
>;

/**
 * "Prevent all damage that would be dealt to this creature." given in quotes to the permanent an Equipment or an Aura is attached to (CR 613.1f, 615.1): a static ability of that
 * creature. Null when the quoted ability is something else.
 */
export function lowerGrantedPrevention(
  quoted: IrQuotedAbility,
  subject: StaticSubject,
  at: At,
): LowerResult<GrantedPrevention> | null {
  const inner = quoted.ability;
  if (inner.kind !== 'static') return null;
  const [effect, ...more] = inner.statement.effects;
  if (effect?.kind !== 'preventDamageToThis' || more.length > 0) return null;
  if (subject.kind !== 'attached' || inner.statement.condition !== undefined) {
    return { ok: false, needs: [], at: at.span, rule: at.rule };
  }
  const missing = missingFeatures([
    'ability:static',
    'static:grantAbility',
    'static:preventDamageToThis',
  ]);
  if (missing.length > 0) return { ok: false, needs: missing, at: at.span, rule: at.rule };
  return {
    ok: true,
    value: {
      kind: 'static',
      static: { kind: 'preventDamageToThis', subject: { kind: 'this' }, scope: effect.scope },
    },
    rule: inner.rule,
  };
}
