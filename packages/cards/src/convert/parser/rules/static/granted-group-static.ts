/**
 * A quoted static ability that gives a group "+N/+N" or keywords (Dancer's Chakrams, CR 604.1, 613.1f): `has "Other commanders you control get +2/+2 and have lifelink,"`. The quoted line is
 * read by the phrase rules of a card's own static abilities (`static.permanents`), so it is a statement about a group of permanents; only a statement whose effects are all a "+N/+N" or a
 * keyword is taken here (any other quoted static ability stays text that is not read: `grantQuoted`, or the cost increase of `QUOTED_COST_INCREASE`).
 */
import { fail, type Parser } from '../../combinators';
import type { IrStaticEffect } from '../../ir/types';
import { readQuotedAbility } from './quoted';

export const QUOTED_GROUP_STATIC: Parser<readonly IrStaticEffect[]> = (ctx, pos) => {
  const read = readQuotedAbility(ctx, pos, { mana: false, statics: true });
  if (!read.ok) return read;
  const { ability } = read.value;
  // Criminal Past (CR 604.1, 613.1f, 611.3a): `"This creature gets +X/+0, where X is the number of creature cards in your graveyard."`: a counted bonus the creature that has the ability gives
  // itself; `~` is that creature, so only a group (never the permanent that grants) is given it (`lower/granted-group-static.ts`).
  const own =
    ability.kind === 'static' &&
    ability.statement.subject.det === 'self' &&
    ability.statement.effects.length === 1 &&
    ability.statement.effects[0]?.kind === 'ptAmount';
  // Rune of Mortality (CR 301.5, 613.1f): `"Equipped creature has deathtouch."`, the creature the Equipment given the ability is attached to; the lowering takes it only where the permanent
  // given it is sure to be an Equipment.
  const equipped = ability.kind === 'static' && ability.statement.subject.det === 'equipped';
  if (
    ability.kind !== 'static' ||
    (ability.statement.subject.det !== 'each' && !own && !equipped) ||
    ability.statement.condition !== undefined ||
    ability.statement.also !== undefined ||
    ability.statement.functionsIn !== undefined ||
    ability.statement.effects.length === 0 ||
    !ability.statement.effects.every(
      (e) => e.kind === 'pt' || e.kind === 'grantKeyword' || (own && e.kind === 'ptAmount'),
    )
  ) {
    return fail(ctx, pos);
  }
  return { ok: true, value: [{ kind: 'grantAbility', ability: read.value }], pos: read.pos };
};
