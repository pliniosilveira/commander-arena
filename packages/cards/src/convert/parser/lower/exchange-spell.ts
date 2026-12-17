/**
 * "Exchange control of target noncreature spell and target creature. Then the spell's controller may choose new targets for it." (Sudden Substitution; CR 701.12a, 701.12b, 110.2b,
 * 115.7d): the engine's `exchangeControl` of the two target slots (a spell on the stack and a permanent on the battlefield), then `chooseNewTargets` of the spell, asked of the player who
 * controls it once the exchange has run. Whether the exchange is complete, and whether each target is still legal, is read as the spell resolves.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

const EXCHANGE_CONTROL_SPELL_RETARGET: Lowering<IrClause, Effects> = {
  head: 'exchangeControlSpellRetarget',
  id: 'lower.exchange-control-spell-retarget',
  needs: [
    'effect:exchangeControl',
    'effect:chooseNewTargets',
    'selector:target',
    'ability:exchangeControlOfSpell',
  ],
  lower(clause, ctx) {
    const spellNoun = arg(clause, 'spell');
    const permanentNoun = arg(clause, 'permanent');
    if (spellNoun?.kind !== 'noun' || permanentNoun?.kind !== 'noun') return failure(clause);
    // One slot for the spell, used by both instructions: the exchange and the new targets are of the same spell.
    const spell = objectSelectorOf(spellNoun, ctx);
    if (!spell.ok) return spell;
    const permanent = objectSelectorOf(permanentNoun, ctx);
    if (!permanent.ok) return permanent;
    if (spell.value.kind !== 'target' || permanent.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'exchangeControl', first: spell.value, second: permanent.value },
        { kind: 'chooseNewTargets', spell: spell.value, chooser: 'spellController' },
      ],
      rule: clause.rule,
    };
  },
};

export const EXCHANGE_SPELL_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXCHANGE_CONTROL_SPELL_RETARGET,
];
