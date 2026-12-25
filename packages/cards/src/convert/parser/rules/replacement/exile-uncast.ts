/**
 * `replacement.exile-instead-of-entering-uncast`: "If ~ would enter and it wasn't cast or no mana was spent to cast it, exile it instead." (Primeval Spawn; CR 614.1a, 614.12, 601.2h): the
 * replacement effect of the object itself, for its own entering the battlefield. The engine's `exileUnlessCastWithMana`. Not read: another object ("a creature"), another condition ("wasn't
 * cast" alone, "no mana was spent" alone, "was cast from your hand"), another instead ("return it to your hand"), a missing end.
 */
import { pattern } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { replacement } from './shared';

export const REPLACEMENT_EXILE_INSTEAD_OF_ENTERING_UNCAST = defineRule<IrAbility>({
  id: 'replacement.exile-instead-of-entering-uncast',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 601.2h (Casting Spells)',
  ],
  examples: [
    "If ~ would enter and it wasn't cast or no mana was spent to cast it, exile it instead.",
    'If ~ would enter and it wasn’t cast or no mana was spent to cast it, exile it instead.',
  ],
  rejects: [
    "If ~ would enter and it wasn't cast or no mana was spent to cast it, exile it instead",
    "If a creature would enter and it wasn't cast or no mana was spent to cast it, exile it instead.",
    "If ~ would enter and it wasn't cast, exile it instead.",
    'If ~ would enter and no mana was spent to cast it, exile it instead.',
    "If ~ would enter and it wasn't cast from your hand, exile it instead.",
    "If ~ would enter and it wasn't cast or no mana was spent to cast it, return it to your hand instead.",
    "If ~ would enter and it wasn't cast or no mana was spent to cast it, exile it instead and draw a card.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.exile-instead-of-entering-uncast';
    const r = spanned(
      pattern(
        /if ~ would enter and it wasn['’]t cast or no mana was spent to cast it, exile it instead\./iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const event: IrClause = {
      kind: 'clause',
      verb: 'wouldExileSelfInsteadOfEntering',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.exile-uncast-creature`: "If a nontoken creature would enter and it wasn't cast, exile it instead." (Containment Priest; CR 614.1a, 614.12): a replacement effect of
 * the permanent for every nontoken creature that would enter without being cast (the engine's `exileUncastEnteringInstead`). Not read: tokens too, another kind of permanent,
 * "under your control", another condition or another instead.
 */
export const REPLACEMENT_EXILE_UNCAST_CREATURE = defineRule<IrAbility>({
  id: 'replacement.exile-uncast-creature',
  family: 'replacement',
  leading: ['if'],
  cites: ['CR 614.1a (Replacement Effects)', 'CR 614.12 (Replacement Effects)'],
  examples: [
    "If a nontoken creature would enter and it wasn't cast, exile it instead.",
    'If a nontoken creature would enter and it wasn’t cast, exile it instead.',
  ],
  rejects: [
    "If a creature would enter and it wasn't cast, exile it instead.",
    "If a nontoken creature would enter and it wasn't cast, exile it instead",
    "If a nontoken creature an opponent controls would enter and it wasn't cast, exile it instead.",
    "If a nontoken permanent would enter and it wasn't cast, exile it instead.",
    "If a nontoken creature would enter and it wasn't cast, return it to its owner's hand instead.",
    "If a nontoken creature would enter and it wasn't cast, exile it instead and draw a card.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.exile-uncast-creature';
    const r = spanned(
      pattern(/if a nontoken creature would enter and it wasn['’]t cast, exile it instead\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const event: IrClause = {
      kind: 'clause',
      verb: 'wouldExileUncastInsteadOfEntering',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const EXILE_UNCAST_REPLACEMENT_RULES = [
  REPLACEMENT_EXILE_INSTEAD_OF_ENTERING_UNCAST,
  REPLACEMENT_EXILE_UNCAST_CREATURE,
];
