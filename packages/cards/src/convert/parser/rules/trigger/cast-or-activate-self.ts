/**
 * `trigger.cast-or-activate-self`: "you cast an instant or sorcery spell that targets only ~ or activate an ability that targets only ~" (Bill Potts; CR 601.2i, 602.2b, 115.9c). One
 * trigger of two events: the cast, as `trigger.cast` reads it, and the activation of an ability whose targets are all the permanent with the ability.
 */
import { literal, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { makeNoun } from './subjects';

export const TRIGGER_CAST_OR_ACTIVATE_SELF = defineRule<IrTrigger>({
  id: 'trigger.cast-or-activate-self',
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 601.2i (Casting Spells)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 115.9c (Targets)',
  ],
  examples: [
    'you cast an instant or sorcery spell that targets only ~ or activate an ability that targets only ~',
  ],
  rejects: [
    'you cast an instant or sorcery spell that targets only ~ or activate an ability',
    'you cast an instant or sorcery spell that targets only ~ or activate an ability that targets ~',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrTrigger>('trigger', { only: ['trigger.cast'] }),
      literal(' or activate an ability that targets only ~'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [cast] = r.value;
    const span = { start: pos, end: r.pos };
    const activate: IrTrigger = {
      kind: 'trigger',
      event: 'activatesAbility',
      actor: makeNoun('trigger.cast-or-activate-self', span, 'you', { raw: 'you' }),
      args: {
        targetsOnlyThis: { kind: 'flag', value: true, span, rule: 'trigger.cast-or-activate-self' },
      },
      span,
      rule: 'trigger.cast-or-activate-self',
    };
    return {
      ok: true,
      value: {
        ...cast,
        alternatives: [...(cast.alternatives ?? []), activate],
        span,
        rule: 'trigger.cast-or-activate-self',
      },
      pos: r.pos,
    };
  },
});

export const CAST_OR_ACTIVATE_SELF_TRIGGER_RULES = [TRIGGER_CAST_OR_ACTIVATE_SELF].map(quietly);
