/**
 * A quoted "You have no maximum hand size" that the permanent an Aura or Equipment is attached to has (Nerd Rage, CR 402.2, 604.1, 613.1f): `has "You have no maximum hand size"`. The quoted line has
 * no period inside the quotation in the Oracle text, so it is read with one added by the phrase rule of a card's own static ability (`static.no-maximum-hand-size`). Any other quoted static
 * ability stays text that is not read (`grantQuoted`), or is one of the abilities of the other `QUOTED_*` readers.
 */
import { fail, type Parser } from '../../combinators';
import type { IrStaticEffect } from '../../ir/types';
import { readQuotedAbility } from './quoted';

export const QUOTED_NO_MAX_HAND_SIZE: Parser<readonly IrStaticEffect[]> = (ctx, pos) => {
  const read = readQuotedAbility(ctx, pos, { mana: false, statics: true, unpunctuated: true });
  if (!read.ok) return read;
  const { ability } = read.value;
  if (
    ability.kind !== 'static' ||
    ability.statement.effects.length !== 1 ||
    ability.statement.effects[0]?.kind !== 'noMaxHandSize' ||
    ability.statement.condition !== undefined ||
    ability.statement.also !== undefined ||
    ability.statement.functionsIn !== undefined
  ) {
    return fail(ctx, pos);
  }
  return { ok: true, value: [{ kind: 'grantAbility', ability: read.value }], pos: read.pos };
};
