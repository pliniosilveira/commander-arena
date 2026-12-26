/**
 * Replacement rule of the Ruthless Regiment deck (Sanctuary Blade): "As this Equipment becomes attached to a creature, choose a color." and, for Psychic Paper,
 * "... choose a creature card name and a creature type." (CR 701.3, 607.2d; the CR has no rule for "as ... becomes attached", the engine asks before the attach as 614.12a asks before an entry.) The Equipment asks
 * for a color as an effect attaches it, before it is attached; the engine's `asAttachedChoose`. The ability that reads the answer is another line of the card ("... protection from the
 * last chosen color", CR 607.2d).
 */
import { pattern } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.as-becomes-attached-choose';

/**
 * `replacement.as-becomes-attached-choose`: "As ~ becomes attached to a creature, choose a color." or "... choose a creature card name and a creature type." (the card's own name
 * for itself is `~`). Not read: "you may choose", a choice of anything else, a host that is not a creature, another event ("As ~ attacks"), text after the sentence, no period.
 */
export const REPLACEMENT_AS_BECOMES_ATTACHED_CHOOSE = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['as'],
  cites: ['CR 701.3 (Attach)', 'CR 607.2d (Linked Abilities)'],
  examples: [
    'As ~ becomes attached to a creature, choose a color.',
    'as ~ becomes attached to a creature, choose a color.',
    'As ~ becomes attached to a creature, choose a creature card name and a creature type.',
  ],
  rejects: [
    'As ~ becomes attached to a creature, choose a color',
    'As ~ becomes attached to a creature, you may choose a color.',
    'As ~ becomes attached to a creature, choose two colors.',
    'As ~ becomes attached to a creature, choose a creature type.',
    'As ~ becomes attached to a creature, choose a creature card name.',
    'As ~ becomes attached to a creature, choose a card name and a creature type.',
    'As ~ becomes attached to a land, choose a color.',
    'As ~ becomes attached to a creature, choose a color. ~ gets +1/+1.',
    'As ~ attacks, choose a color.',
    'As ~ becomes attached, choose a color.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /as ~ becomes attached to a creature, choose (a color|a creature card name and a creature type)\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const what = /a color\.$/iu.test(ctx.text.slice(pos, r.pos)) ? 'color' : 'cardNameAndType';
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'attachedChoose',
      args: { what: { kind: 'choiceKind', what, span, rule: ID } },
      optional: false,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: r.pos };
  },
});

export const ATTACHED_CHOOSE_REPLACEMENT_RULES = [quietly(REPLACEMENT_AS_BECOMES_ATTACHED_CHOOSE)];
