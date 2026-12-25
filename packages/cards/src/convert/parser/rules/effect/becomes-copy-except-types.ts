/**
 * Effect rule of the We Are The Borg deck (Shore Leave Planet): a permanent that becomes a copy of a creature you control until end of turn, with type exceptions.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrDuration, IrNoun } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { defineRule, family, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.becomes-copy-except-types';

/**
 * `effect.becomes-copy-except-types`: "~ becomes a copy of target creature you control until end of turn, except it isn't legendary and it's a Robot artifact in addition to its
 * other types" (Shore Leave Planet; CR 707.2, 707.9b, 205.4a, 611.2a, 613.2a: a layer 1 effect that gives this permanent the copiable values of the creature as they are when the ability
 * resolves, except that it lacks the supertype legendary and also has the creature type and the card type of the exception). The engine's `becomeCopy` with `removeSupertypes`,
 * `addSubtypes` and `addTypes`. Only `~` itself, a target, until end of turn, the two exceptions in this order, a creature type the engine knows and the card type artifact. Not read:
 * another subject, another duration or none, either exception left out, another card type, another exception, "any" creature.
 */
export const EFFECT_BECOMES_COPY_EXCEPT_TYPES = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 205.4a (Supertypes)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.2a (Interaction of Continuous Effects)',
  ],
  examples: [
    "~ becomes a copy of target creature you control until end of turn, except it isn't legendary and it's a Robot artifact in addition to its other types",
    '~ becomes a copy of target creature you control until end of turn, except it isn’t legendary and it’s a Robot artifact in addition to its other types',
  ],
  rejects: [
    "~ becomes a copy of target creature you control until end of turn, except it isn't legendary and it's a Robot artifact in addition to its other types.",
    "~ becomes a copy of target creature you control, except it isn't legendary and it's a Robot artifact in addition to its other types",
    "~ becomes a copy of target creature you control until your next turn, except it isn't legendary and it's a Robot artifact in addition to its other types",
    "~ becomes a copy of any creature until end of turn, except it isn't legendary and it's a Robot artifact in addition to its other types",
    "~ becomes a copy of target creature you control until end of turn, except it's a Robot artifact in addition to its other types",
    "~ becomes a copy of target creature you control until end of turn, except it isn't legendary",
    "~ becomes a copy of target creature you control until end of turn, except it isn't legendary and it's a Banana artifact in addition to its other types",
    "~ becomes a copy of target creature you control until end of turn, except it isn't legendary and it's a Robot enchantment in addition to its other types",
    "~ becomes a copy of target creature you control until end of turn, except it's a Robot artifact in addition to its other types and it isn't legendary",
    "~ become a copy of target creature you control until end of turn, except it isn't legendary and it's a Robot artifact in addition to its other types",
    "it becomes a copy of target creature you control until end of turn, except it isn't legendary and it's a Robot artifact in addition to its other types",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes a copy of '),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      literal(' '),
      family<IrDuration>('duration'),
      pattern(/, except it isn['’]t legendary and it['’]s an? /iu),
      spanned(pattern(/[A-Z][a-z]+(?![\p{L}\p{N}])/u)),
      literal(' artifact in addition to its other types'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [objects, , of, , duration, , type] = r.value;
    if (duration.scope !== 'untilEndOfTurn' || of.det !== 'target') return fail(ctx, pos);
    const [subtype] = type.value;
    if (subtype === undefined || !CREATURE_TYPES.has(subtype)) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const clause = makeClause(
      ID,
      'becomeCopyExceptTypes',
      {
        objects,
        of,
        removeLegendary: flag(ID, true, span),
        exceptTypes: {
          kind: 'typeList',
          subtypes: [subtype],
          cardTypes: ['artifact'],
          additive: true,
          span: type.span,
          rule: ID,
        },
      },
      span,
    );
    return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
  },
});

const LEAD_ID = 'effect.lead-becomes-copy-except-artifact';

/**
 * `effect.lead-becomes-copy-except-artifact`: "Until end of turn, ~ becomes a copy of target creature you control of the chosen type, except it's an artifact in addition to its
 * other types." (Mirror of the Forebears; CR 707.2, 707.9b, 611.2a, 613.2a). The engine's `becomeCopy` with `addTypes`; "of the chosen type" is the filter of the target. Only `~`
 * itself, a target, the duration first, the one exception. Not read: the duration after, another exception or card type, another subject, "any" creature.
 */
export const EFFECT_LEAD_BECOMES_COPY_EXCEPT_ARTIFACT = defineRule<Clauses>({
  id: LEAD_ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.2a (Interaction of Continuous Effects)',
  ],
  examples: [
    "Until end of turn, ~ becomes a copy of target creature you control of the chosen type, except it's an artifact in addition to its other types",
    'Until end of turn, ~ becomes a copy of target creature you control, except it’s an artifact in addition to its other types',
  ],
  rejects: [
    'Until end of turn, ~ becomes a copy of target creature you control of the chosen type',
    "Until your next turn, ~ becomes a copy of target creature you control, except it's an artifact in addition to its other types",
    "Until end of turn, ~ becomes a copy of any creature, except it's an artifact in addition to its other types",
    "Until end of turn, ~ becomes a copy of target creature you control, except it's an enchantment in addition to its other types",
    "Until end of turn, it becomes a copy of target creature you control, except it's an artifact in addition to its other types",
    "Until end of turn, ~ becomes a copy of target creature you control, except it's an artifact",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes a copy of '),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      spanned(pattern(/, except it['’]s an artifact in addition to its other types/iu)),
    )(ctx, pos);
    if (!r.ok) return r;
    const [duration, , objects, , of, except] = r.value;
    if (duration.scope !== 'untilEndOfTurn' || of.det !== 'target') return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const clause = makeClause(
      LEAD_ID,
      'becomeCopyExceptTypes',
      {
        objects,
        of,
        exceptTypes: {
          kind: 'typeList',
          subtypes: [],
          cardTypes: ['artifact'],
          additive: true,
          span: except.span,
          rule: LEAD_ID,
        },
      },
      span,
    );
    return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
  },
});

export const BECOMES_COPY_EXCEPT_TYPES_EFFECT_RULES = [
  EFFECT_BECOMES_COPY_EXCEPT_TYPES,
  EFFECT_LEAD_BECOMES_COPY_EXCEPT_ARTIFACT,
];
