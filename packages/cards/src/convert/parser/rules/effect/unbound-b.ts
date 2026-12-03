/**
 * Effect rule of group B of the Eldrazi Unbound deck: "return a permanent card with an odd mana value from your graveyard to the battlefield" (Desecrate Reality).
 */
import { pattern } from '../../combinators';
import type { IrFilter, IrNoun, IrZoneSpec } from '../../ir/types';
import { PERMANENT_CARD_TYPES } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.return-parity-graveyard-card';
const TO_BATTLEFIELD = ' to the battlefield';

/**
 * `effect.return-parity-graveyard-card`: "return a permanent card with an odd mana value from your graveyard to the battlefield" (CR 202.3: the mana value of a card in a graveyard
 * is that of its printed cost, and zero is even; CR 608.2d: the player chooses the card as the effect resolves; CR 110.2a: the card enters under the control of the player performing
 * the effect). One card, not optional, of the controller's own graveyard. The engine's `moveToZone` of a `choose` among the cards of that graveyard, with `manaValueParity`. Not read:
 * "target", "up to", a number of cards, another card kind, another graveyard, a destination other than the battlefield, "tapped" and the other words that change what is returned.
 */
export const EFFECT_RETURN_PARITY_GRAVEYARD_CARD = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 202.3 (Mana Value)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'return a permanent card with an odd mana value from your graveyard to the battlefield',
    'return a permanent card with an even mana value from your graveyard to the battlefield',
  ],
  rejects: [
    'return target permanent card with an odd mana value from your graveyard to the battlefield',
    'return up to one permanent card with an odd mana value from your graveyard to the battlefield',
    'return two permanent cards with an odd mana value from your graveyard to the battlefield',
    'return a creature card with an odd mana value from your graveyard to the battlefield',
    'return a permanent card with an odd mana value from a graveyard to the battlefield',
    'return a permanent card with an odd mana value from your graveyard to your hand',
    'return a permanent card with an odd mana value from your graveyard to the battlefield tapped',
    'return a permanent card with mana value 3 from your graveyard to the battlefield',
    'return a permanent card with an odd mana value from your graveyard to the battlefield and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /return a permanent card with an (odd|even) mana value from your graveyard to the battlefield(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))(?! (?:tapped|under|with|attached))/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const parity = (r.value.value[1] ?? '').toLowerCase() === 'odd' ? 'odd' : 'even';
    const nounEnd = span.end - TO_BATTLEFIELD.length;
    const nounStart = pos + 'return '.length;
    const filter: IrFilter = {
      zone: 'graveyard',
      controller: 'you',
      card: true,
      anyOf: PERMANENT_CARD_TYPES.map((t): IrFilter => ({ types: [t], raw: t })),
      manaValueParity: parity,
      raw: ctx.text.slice(nounStart, nounEnd),
    };
    const objects: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter,
      upTo: false,
      plural: false,
      other: false,
      span: { start: nounStart, end: nounEnd },
      rule: ID,
    };
    const to: IrZoneSpec = {
      kind: 'zoneSpec',
      zone: 'battlefield',
      span: { start: nounEnd, end: span.end },
      rule: ID,
    };
    return {
      ok: true,
      value: [makeClause(ID, 'return', { objects, to }, span)],
      pos: r.pos,
    };
  },
});

export const UNBOUND_B_EFFECT_RULES = [EFFECT_RETURN_PARITY_GRAVEYARD_CARD];
