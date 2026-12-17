/**
 * Lowering of "Return all non-Aura enchantment cards from your graveyard to the battlefield, then do the same for Aura cards." (Estrid, the Masked; CR 608.2c, 608.2d, 303.4f): the
 * instruction before it, a `moveToZone` of each card of the controller's graveyard that a filter matches, is done again for the cards of the kind the words name. It is the same
 * movement (the same destination and controller) with the kind replaced; after any other instruction the words name nothing and are refused.
 */
import type { CardType, Effect, ObjectFilter } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const CARD_TYPES: readonly CardType[] = [
  'artifact',
  'creature',
  'enchantment',
  'land',
  'planeswalker',
];

export const DO_THE_SAME_FOR: Lowering<IrClause, Effects> = {
  head: 'doTheSameFor',
  id: 'lower.do-the-same-for',
  needs: ['effect:moveToZone'],
  lower(clause, ctx) {
    const kind = arg(clause, 'kind');
    const before = ctx.returnedAllFromGraveyard;
    if (kind?.kind !== 'name' || before === null || before.objects.kind !== 'each') {
      return failure(clause);
    }
    // The kind named replaces the card types and subtypes of the filter; everything else it says (the graveyard, whose it is) stays.
    const {
      types: _types,
      notTypes: _notTypes,
      subtypes: _subtypes,
      notSubtypes: _notSub,
      ...rest
    } = before.objects.filter;
    const word = kind.name.toLowerCase();
    const type = CARD_TYPES.find((t) => t === word);
    const filter: ObjectFilter =
      word === 'aura'
        ? { ...rest, subtypes: ['Aura'] }
        : type === undefined
          ? rest
          : { ...rest, types: [type] };
    if (word !== 'aura' && type === undefined) return failure(clause);
    const effect: Effect = { ...before, objects: { kind: 'each', filter } };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};
