/**
 * Lowerings of group E of the Counter Blitz deck (Scholar of New Horizons). Same contract as effects.ts: each declares the engine features it needs and is checked before it runs.
 */
import { CARD_TYPES, type CardType, type Effect } from '@commander-arena/engine';

const isCardType = (t: string): t is CardType => (CARD_TYPES as readonly string[]).includes(t);

import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { lowerAmount } from './amounts';
import { arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/**
 * "Search your library for a Plains card and reveal it. If an opponent controls more lands than you, you may put that card onto the battlefield tapped. If you don't put the card onto
 * the battlefield, put it into your hand. Then shuffle." (CR 701.23, 701.20, 608.2c, 608.2d, 701.24): the engine's `search` of one card, revealed, into the hand, with `mayPut` of the
 * condition (the opponents with more of the stat, at least one) and the shuffle.
 */
const SEARCH_MAY_PUT: Lowering<IrClause, Effects> = {
  head: 'searchMayPut',
  id: 'lower.search-may-put',
  needs: ['effect:search', 'selector:searchMayPut', 'searchDestination:hand', 'condition:amountIs'],
  // A `mandatory` flag (Stoic Farmer, CR 608.2c) also needs 'selector:searchMandatoryPut', checked below.
  lower(clause, ctx) {
    const cards = arg(clause, 'cards');
    const more = arg(clause, 'opponentsMore');
    const tapped = arg(clause, 'tapped');
    // Archdruid's Charm (CR 608.2c): "if it's a land card": a card type of the card found, in place of the condition about the opponents.
    const foundType = arg(clause, 'foundIs');
    // Nazahn (CR 201.2, 608.2c): "if you reveal a card named X this way": a name in place of a card type; `~` in it is the card's own name (the short name the text used).
    const foundName = arg(clause, 'foundName');
    if (foundName !== undefined && foundName.kind !== 'name') return failure(clause);
    if (cards?.kind !== 'noun' || tapped?.kind !== 'flag') return failure(clause);
    if (
      more === undefined
        ? foundType?.kind !== 'typeList' && foundName === undefined
        : more.kind !== 'opponentsWithMore'
    ) {
      return failure(clause);
    }
    const opponentsMore = more?.kind === 'opponentsWithMore' ? more : undefined;
    const foundTypes = foundType?.kind === 'typeList' ? (foundType.cardTypes ?? []) : [];
    if (
      foundType !== undefined &&
      (foundTypes.length !== 1 || !foundTypes.every((t) => isCardType(t)))
    ) {
      return failure(clause);
    }
    const { sharedLandType, anyNumberTotalManaValue, anyNumber, manaValueAtMostX, ...single } =
      cards.filter;
    if (
      sharedLandType !== undefined ||
      anyNumberTotalManaValue !== undefined ||
      anyNumber !== undefined ||
      manaValueAtMostX !== undefined ||
      cards.count !== undefined
    ) {
      return failure(clause);
    }
    const filter = lowerFilter({ ...cards, filter: withoutZone(single) });
    if (!filter.ok) return filter;
    const amount =
      opponentsMore === undefined ? undefined : lowerAmount(opponentsMore, ctx, clause.rule);
    if (amount !== undefined && !amount.ok) return amount;
    let named: string | undefined;
    if (foundName !== undefined) {
      if (foundName.name.includes('~') && ctx.selfName === '') return failure(clause);
      named = foundName.name.replaceAll('~', ctx.selfName);
    }
    const mandatory = arg(clause, 'mandatory');
    const isMandatory = mandatory?.kind === 'flag' && mandatory.value;
    const missing = missingFeatures([
      'selector:searchMayPut',
      ...(isMandatory ? (['selector:searchMandatoryPut'] as const) : []),
      ...(foundType === undefined && named === undefined
        ? []
        : (['selector:searchFoundIsPut'] as const)),
    ]);
    if (missing.length > 0)
      return { ok: false, needs: missing, at: clause.span, rule: clause.rule };
    // D-178: the card found is "it" and "that card" for what follows.
    ctx.searched = cards.ref ?? null;
    ctx.didSearch = true;
    const effect: Effect = {
      kind: 'search',
      player: { kind: 'you' },
      filter: filter.value,
      max: 1,
      destinations: [{ zone: 'hand', count: 1 }],
      mayPut: {
        ...(amount === undefined
          ? {}
          : {
              condition: {
                kind: 'amountIs',
                amount: amount.value,
                compare: { cmp: 'atLeast', value: 1 },
              },
            }),
        ...(foundTypes.length === 0 ? {} : { foundIs: { types: foundTypes as CardType[] } }),
        ...(named === undefined ? {} : { foundIs: { named } }),
        ...(tapped.value ? { tapped: true as const } : {}),
        ...(isMandatory ? { mandatory: true as const } : {}),
      },
      reveal: true,
      shuffle: true,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const COUNTER_BLITZ_E_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [SEARCH_MAY_PUT];
