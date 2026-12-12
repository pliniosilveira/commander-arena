import { pattern } from '../../combinators';
import type { IrFlag, IrNoun, Span } from '../../ir/types';
import { spellPhrase } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, single } from './operands';

function flag(rule: string, value: boolean, span: Span): IrFlag {
  return { kind: 'flag', value, span, rule };
}

const ID = 'effect.cast-from-hand-or-graveyard-for-life';

/**
 * `effect.cast-from-hand-or-graveyard-for-life`: "you may cast an artifact spell from your hand or graveyard by paying life equal to its mana value rather than paying its mana cost"
 * (Anrakyr the Traveller; CR 608.2g, 118.9, 119.4, 601.2). The controller chooses a card of their hand or graveyard that matches and casts it as this resolves, for life equal to its
 * mana value and no mana. The engine's `castFree` over the hand with `alsoGraveyard` and `lifeForMana`. Not read: a spell without a kind other than a card type list, another
 * place, another amount of life ("twice"), another cost, a trailing instruction.
 */
export const EFFECT_CAST_HAND_OR_GRAVEYARD_FOR_LIFE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['you', 'cast'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 119.4 (Life)',
    'CR 601.2 (Casting Spells)',
  ],
  examples: [
    'you may cast an artifact spell from your hand or graveyard by paying life equal to its mana value rather than paying its mana cost',
    'cast a creature spell from your hand or graveyard by paying life equal to its mana value rather than paying its mana cost',
  ],
  rejects: [
    'you may cast an artifact spell from your hand by paying life equal to its mana value rather than paying its mana cost',
    'you may cast an artifact spell from your graveyard by paying life equal to its mana value rather than paying its mana cost',
    'you may cast an artifact spell from your hand or graveyard by paying life equal to twice its mana value rather than paying its mana cost',
    'you may cast an artifact spell from your hand or graveyard by paying life equal to its power rather than paying its mana cost',
    'you may cast an artifact spell from your hand or graveyard by paying life equal to its mana value',
    'you may cast an artifact spell from your hand or graveyard by paying life equal to its mana value rather than paying its mana cost and draw a card',
    'you may cast an artifact spell from your hand or graveyard by paying life equal to its mana value rather than paying its mana cost this turn',
  ],
  parse: single(
    ID,
    (ctx, pos) => {
      const head = pattern(/(you may )?cast an? /iu)(ctx, pos);
      if (!head.ok) return head;
      const phrase = spanned(spellPhrase(false))(ctx, head.pos);
      if (!phrase.ok) return phrase;
      const tail = pattern(
        / from your hand or graveyard by paying life equal to its mana value rather than paying its mana cost(?![\p{L}\p{N}])(?!,| and\b| then\b| this turn)/iu,
      )(ctx, phrase.pos);
      if (!tail.ok) return tail;
      const { stackKind: _kind, zone: _zone, ...rest } = phrase.value.value;
      void _kind;
      void _zone;
      const plainSpell = rest.types === undefined && rest.anyOf === undefined;
      const objects: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: { ...rest, zone: 'hand', ...(plainSpell ? { notTypes: ['land'] } : {}) },
        upTo: false,
        plural: false,
        other: false,
        span: phrase.value.span,
        rule: ID,
      };
      return {
        ok: true,
        value: { objects, written: typeof head.value[1] === 'string' },
        pos: tail.pos,
      };
    },
    ({ objects, written }) => ({
      verb: 'castHandOrGraveyardForLife',
      args: { objects, mayWritten: flag(ID, written, objects.span) },
    }),
  ),
});
