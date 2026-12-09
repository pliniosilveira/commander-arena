/**
 * Effect rule of the Avengers Assemble deck (Jocasta, Automaton Avenger): "it" of an ability that works from the graveyard is the card itself.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun, IrZoneSpec } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import type { Clauses } from './operands';

const ID = 'effect.return-it-self-attacking';

/** The words before it: the trigger says "if this card is in your graveyard" and nothing before the pronoun chose another object. */
const SELF_IN_GRAVEYARD_BEFORE = /\bif (?:~|this card) is in your graveyard, (?:you may )?$/iu;

/**
 * `effect.return-it-self-attacking`: "return it to the battlefield tapped and attacking" after "if this card is in your graveyard," (CR 113.6b: an ability that works
 * from the graveyard; CR 508.4: a creature put onto the battlefield attacking is never declared as an attacker; CR 400.7: the card is a new object). "It" is the card the
 * ability belongs to, the only object the text before it names. The same clause as "return ~ from your graveyard to the battlefield tapped and attacking", which the
 * lowering allows only in an ability of the card that works from the graveyard and only after an attack batch trigger.
 * Not read: "it" with no "if this card is in your graveyard" before it, another destination, "untapped", more words after it.
 */
export const EFFECT_RETURN_IT_SELF_ATTACKING = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['return'],
  cites: ['CR 113.6b (Abilities)', 'CR 508.4 (Declare Attackers Step)', 'CR 400.7 (General)'],
  examples: ['return it to the battlefield tapped and attacking'],
  rejects: [
    'return it to the battlefield',
    'return it to your hand',
    'return it to the battlefield attacking',
    'return that card to the battlefield tapped and attacking',
    'return it to the battlefield tapped and attacking that player',
    'return it to the battlefield tapped',
  ],
  parse: (ctx, pos) => {
    // At the start of the text nothing came before the pronoun: the lowering then has no ability of the card to read it in and refuses it.
    if (pos > 0 && !SELF_IN_GRAVEYARD_BEFORE.test(ctx.text.slice(0, pos))) return fail(ctx, pos);
    const r = sequence(
      literal('return '),
      spanned(literal('it')),
      pattern(/ to the battlefield tapped and attacking(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, it] = r.value;
    const span = { start: pos, end: r.pos };
    const objects: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: it.value },
      upTo: false,
      plural: false,
      other: false,
      span: it.span,
      rule: ID,
    };
    const spec: IrZoneSpec = {
      kind: 'zoneSpec',
      zone: 'battlefield',
      from: 'graveyard',
      tapped: true,
      attacking: true,
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: [
        {
          kind: 'clause',
          verb: 'return',
          args: { objects, to: spec },
          optional: false,
          span,
          rule: ID,
        },
      ],
      pos: r.pos,
    };
  },
});

export const RETURN_IT_SELF_ATTACKING_EFFECT_RULES = [EFFECT_RETURN_IT_SELF_ATTACKING];
