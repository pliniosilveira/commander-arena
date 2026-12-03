/**
 * Effect rule of the Virtue and Valor deck (issue 139, Liberated Livestock): the sentence after the creation of tokens that offers an Aura for each of them. It is no instruction of its own
 * kind: the lowering (`lower/aura-per-token.ts`) reads the tokens from the instruction before it and refuses the sentence after any other.
 */
import { pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.for-each-token-put-aura-attached';

/**
 * `effect.for-each-token-put-aura-attached`: "For each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it." (Liberated Livestock;
 * CR 608.2c, 400.7j, 303.4f, 303.4g: the controller goes through the tokens the instruction before it made, one after the other, and may put one Aura card of their hand or graveyard onto
 * the battlefield attached to that token; an Aura that cannot enchant the token stays where it is). The engine's `forEachCreatedToken` of a `moveToZone` choice of cards with `attachTo`. Not read:
 * "each of those creatures", another kind of card, only the hand or only the graveyard, "target", another host than the token, "tapped", another sentence or a second instruction after it.
 */
export const EFFECT_FOR_EACH_TOKEN_PUT_AURA_ATTACHED = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 400.7j (General)',
    'CR 303.4f (Auras)',
    'CR 303.4g (Auras)',
  ],
  examples: [
    'for each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it',
  ],
  rejects: [
    'for each of those creatures, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it',
    'for each of those tokens, you may put an Equipment card from your hand and/or graveyard onto the battlefield attached to it',
    'for each of those tokens, you may put an Aura card from your hand onto the battlefield attached to it',
    'for each of those tokens, you may put an Aura card from your graveyard onto the battlefield attached to it',
    'for each of those tokens, you may put an Aura card from your hand or graveyard onto the battlefield attached to it',
    'for each of those tokens, put an Aura card from your hand and/or graveyard onto the battlefield attached to it',
    'for each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield',
    'for each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to target creature',
    'for each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield tapped attached to it',
    'for each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it and draw a card',
    'you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /for each of those tokens, you may put an Aura card from your hand and\/or graveyard onto the battlefield attached to it(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'forEachTokenPutAura', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const AURA_PER_TOKEN_EFFECT_RULES = [EFFECT_FOR_EACH_TOKEN_PUT_AURA_ATTACHED];
