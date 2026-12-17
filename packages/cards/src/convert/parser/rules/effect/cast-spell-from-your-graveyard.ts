import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { spellPhrase } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.cast-a-spell-from-your-graveyard';

/**
 * `effect.cast-a-spell-from-your-graveyard`: "you may cast a creature spell from your graveyard this turn" (Chainer, Nightmare Adept; CR 601.2, 611.2a, 108.3): one spell of the kind the
 * words describe, chosen as it is cast and not a target, from the controller's own graveyard, until end of turn. The engine's `mayCastSpells` with `once`: casting a spell uses the
 * permission up, and each resolution of the effect makes a permission of its own. "You may" is the permission's own: nobody has to cast. Not read: "target", another graveyard, "this turn"
 * missing, several spells ("creature spells", that is `effect.may-cast-spells`), another thing said of the spell, a trailing instruction.
 */
export const EFFECT_CAST_A_SPELL_FROM_YOUR_GRAVEYARD = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['you', 'cast'],
  cites: ['CR 601.2 (Casting Spells)', 'CR 611.2a (Continuous Effects)', 'CR 108.3 (Owner)'],
  examples: [
    'you may cast a creature spell from your graveyard this turn',
    'cast an artifact spell from your graveyard this turn',
    'you may cast a creature spell from your graveyard this turn',
  ],
  rejects: [
    'you may cast a creature spell from your graveyard',
    'you may cast a creature spell from that player’s graveyard this turn',
    "you may cast a creature spell from an opponent's graveyard this turn",
    'you may cast a creature spell from a graveyard this turn',
    'you may cast creature spells from your graveyard this turn',
    'you may cast a creature spell from your graveyard this turn and draw a card',
    'you may cast a creature spell from your graveyard this turn, then draw a card',
    'you may cast a creature spell from your graveyard until end of turn',
    'you may cast target creature card from your graveyard this turn',
    'you may cast a creature spell from your hand this turn',
  ],
  parse: single(
    ID,
    (ctx, pos) => {
      const head = pattern(/(?:you may )?cast an? /iu)(ctx, pos);
      if (!head.ok) return head;
      const phrase = spanned(spellPhrase(false))(ctx, head.pos);
      if (!phrase.ok) return phrase;
      const tail = pattern(
        / from your graveyard this turn(?![\p{L}\p{N}'’])(?!,| and\b| then\b)/iu,
      )(ctx, phrase.pos);
      if (!tail.ok) return tail;
      const { stackKind: _kind, zone: _zone, ...rest } = phrase.value.value;
      void _kind;
      void _zone;
      const objects: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: rest,
        upTo: false,
        plural: false,
        other: false,
        span: phrase.value.span,
        rule: ID,
      };
      return { ok: true, value: objects, pos: tail.pos };
    },
    (objects) => ({
      verb: 'mayCastSpellFromYourGraveyard',
      args: { objects },
    }),
  ),
});
