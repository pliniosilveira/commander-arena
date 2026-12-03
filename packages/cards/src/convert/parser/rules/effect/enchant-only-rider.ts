/**
 * Effect rule of the Virtue and Valor deck (issue 139, Retether): the sentence after "Return each Aura card from your graveyard to the battlefield" that says what the Auras can be put on.
 * It is no instruction of its own: the lowering (`lower/enchant-only-rider.ts`) completes the return before it and refuses it everywhere else.
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.only-creatures-can-be-enchanted-this-way';

/**
 * `effect.only-creatures-can-be-enchanted-this-way`: "Only creatures can be enchanted this way." (Retether; CR 303.4f, 303.4g): the Aura cards the instruction before it puts onto the battlefield
 * enter only on a creature (the engine's `moveToZone.hostTypes`); one that has no creature to enchant stays where it is. Not read: another type, "can be attached", "this way" missing,
 * another sentence or a second instruction after it.
 */
export const EFFECT_ONLY_CREATURES_CAN_BE_ENCHANTED_THIS_WAY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['only'],
  cites: ['CR 303.4f (Auras)', 'CR 303.4g (Auras)'],
  examples: ['only creatures can be enchanted this way'],
  rejects: [
    'only lands can be enchanted this way',
    'only creature can be enchanted this way',
    'only creatures can be attached this way',
    'only creatures can be enchanted',
    'only creatures can be enchanted this way and you draw a card',
    'only creatures can be enchanted this way this turn',
    'creatures can be enchanted this way',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `only creatures can be enchanted this way${BOUNDARY}(?!,| and\\b| then\\b| this\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'onlyCreaturesEnchanted', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const ENCHANT_ONLY_RIDER_EFFECT_RULES = [EFFECT_ONLY_CREATURES_CAN_BE_ENCHANTED_THIS_WAY];
