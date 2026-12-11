/**
 * Lowering of "return it to the battlefield. It's an Aura enchantment with enchant Forest you control and \"Enchanted Forest has '{T}: Add three mana of any one color.'\" ~ loses all
 * other abilities" in a dies trigger (Harold and Bob, First Numens; CR 303.4f, 303.4g, 613.1d, 613.1f, 400.7, 603.10a): the card the creature became in the graveyard, if it is still there,
 * enters as an Aura enchantment with the enchant ability and the quoted static ability, which the engine's `moveToZone.asAura` makes of it. "It" is that card only in the body of a dies
 * trigger. The quoted ability is read as the static ability of an Aura (its "enchanted" is the permanent the new Aura enchants), whatever the face of the card is.
 */
import type { Ability, Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { lowerEnchantFilter } from './attachments';
import { arg, type Effects, failure } from './clauses';
import { lowerQuotedCopyStatic } from './copy-statics';
import { missingFeatures } from './features';
import { type Lowering, newContext } from './types';

const RETURN_AS_AURA: Lowering<IrClause, Effects> = {
  head: 'returnAsAura',
  id: 'lower.return-as-aura',
  needs: [
    'effect:moveToZone',
    'selector:triggerCard',
    'selector:triggerSubject',
    'ability:moveAsAura',
    'ability:keyword',
    'keyword:enchant',
    'ability:static',
  ],
  lower: (clause, ctx) => {
    const enchantNoun = arg(clause, 'enchant');
    const quoted = arg(clause, 'quoted');
    if (!ctx.diesTrigger || enchantNoun?.kind !== 'noun' || enchantNoun.det !== 'a') {
      return failure(clause);
    }
    if (quoted === undefined) return failure(clause);
    const filter = lowerEnchantFilter(enchantNoun);
    if (!filter.ok) return filter;
    // The quoted ability belongs to the Aura the card becomes: "enchanted" is read as an Aura's.
    const own = newContext('ability', ['enchantment'], ['Aura'], ctx.cardName);
    const granted = lowerQuotedCopyStatic(quoted, clause, own);
    if (!granted.ok) return granted;
    const missing = missingFeatures(['ability:moveAsAura']);
    if (missing.length > 0)
      return { ok: false, needs: missing, at: clause.span, rule: clause.rule };
    const abilities: Ability[] = [...granted.value];
    const effect: Effect = {
      kind: 'moveToZone',
      objects: { kind: 'triggerCard' },
      to: 'battlefield',
      controller: 'you',
      asAura: { enchant: { kind: 'enchant', filter: filter.value }, abilities },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const RETURN_AS_AURA_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [RETURN_AS_AURA];
