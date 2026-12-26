/**
 * "You may have ~ enter as a copy of another creature you control, except it has ~'s other abilities." (Sakashima of a Thousand Faces; CR 614.1c, 614.12, 707.2, 707.9a, 707.9b):
 * the copy has the copiable values of the creature chosen and, as part of its own, the abilities the permanent has itself besides this one. The engine's `entersAsCopy` with
 * `keepsOwnAbilities`.
 */
import { fail, map, pattern } from '../../combinators';
import type { IrAbility, IrClause, IrNoun } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.enters-as-copy-keeps-own-abilities';

export const REPLACEMENT_ENTERS_AS_COPY_KEEPS_OWN = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
  ],
  examples: [
    "You may have ~ enter as a copy of another creature you control, except it has ~'s other abilities.",
    'You may have ~ enter as a copy of another creature you control, except it has ~’s other abilities.',
  ],
  rejects: [
    "You may have ~ enter as a copy of a creature you control, except it has ~'s other abilities.",
    "You may have ~ enter as a copy of another creature, except it has ~'s other abilities.",
    'You may have ~ enter as a copy of another creature you control, except it has flying.',
    'You may have ~ enter as a copy of another creature you control.',
    "You may have ~ enter as a copy of another creature you control, except it has ~'s other abilities. Draw a card.",
  ],
  parse: (ctx, pos) => {
    const head = pattern(/you may have ~ enter as a copy of another /iu)(ctx, pos);
    if (!head.ok) return head;
    const kind = spanned(map(permanentPhrase(false, 'all'), withoutZone))(ctx, head.pos);
    if (!kind.ok) return kind;
    if (kind.value.value.controller !== 'you') return fail(ctx, pos);
    const tail = pattern(/, except it has ~['’]s other abilities\.?$/u)(ctx, kind.pos);
    if (!tail.ok) return tail;
    const span = { start: pos, end: tail.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: kind.value.value,
      upTo: false,
      plural: false,
      // "another": the entering permanent is never a candidate, as the choice is made before it is on the battlefield (CR 614.12a).
      other: false,
      span: kind.value.span,
      rule: ID,
    };
    const flag = { kind: 'flag' as const, value: true, span, rule: ID };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: { what, duration: { ...flag, value: false }, keepOwn: flag },
      optional: true,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: tail.pos };
  },
});

export const COPY_KEEPS_OWN_REPLACEMENT_RULES = [REPLACEMENT_ENTERS_AS_COPY_KEEPS_OWN];
