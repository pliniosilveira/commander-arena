/**
 * Effect rule of the Tricky Terrain deck (issue 117, March from Velis Vel): a group of permanents that becomes a copy of one target for the turn and gains keywords for the turn.
 */
import { fail, literal, map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrClause, IrDuration, IrKeywordArg, IrNoun } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.each-becomes-copy-of-target';

/**
 * `effect.each-becomes-copy-of-target`: "each land you control of that type becomes a copy of target creature you control until end of turn and gains haste until end of turn" (March from
 * Velis Vel; CR 707.2, 707.3, 613.2a, 611.2a, 611.2c, 613.1f): each permanent the group names as the effect resolves gets the copiable values of the target as they are then, until end of
 * turn, and the keywords the sentence says, until end of turn (a layer 1 effect and a layer 6 one). The engine's `becomeCopy` of the group and a `grantKeyword` for each keyword. The
 * keywords are made first: the group is read again for each instruction, and a land that has become a creature copy is no longer "a land of that type" (CR 611.2c fixes the permanents
 * the effects apply to, as the effect resolves; the two effects have the same permanents either way). Not read: "target" or "all" for the group, the plural verb, another duration,
 * "except", a copy for good, more than one target, a different second duration, a second instruction.
 */
export const EFFECT_EACH_BECOMES_COPY_OF_TARGET = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.3 (Copying Objects)',
    'CR 613.2a (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'each land you control of that type becomes a copy of target creature you control until end of turn and gains haste until end of turn',
    'each land you control becomes a copy of target creature you control until end of turn and gains haste and trample until end of turn',
  ],
  rejects: [
    'each land you control of that type becomes a copy of target creature you control until end of turn',
    'each land you control of that type becomes a copy of target creature you control and gains haste until end of turn',
    'each land you control of that type becomes a copy of target creature you control until end of turn and gains haste',
    'each land you control of that type become copies of target creature you control until end of turn and gain haste until end of turn',
    'each land you control of that type becomes a copy of target creature you control until your next turn and gains haste until your next turn',
    'each land you control of that type becomes a copy of target creature you control until end of turn and gains haste until your next turn',
    'each land you control of that type becomes a copy of two target creatures until end of turn and gains haste until end of turn',
    'each land you control of that type becomes a copy of up to one target creature until end of turn and gains haste until end of turn',
    'each land you control of that type becomes a copy of target creature you control until end of turn, except it has flying, and gains haste until end of turn',
    'target land you control becomes a copy of target creature you control until end of turn and gains haste until end of turn',
    'all lands you control of that type become copies of target creature you control until end of turn and gain haste until end of turn',
    'each land you control of that type becomes a copy of target creature you control until end of turn and gains haste until end of turn and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      satisfy(
        family<IrNoun>('noun'),
        (n) => n.det === 'each' && n.filter.types?.length === 1 && n.filter.types[0] === 'land',
      ),
      literal(' becomes a copy of '),
      satisfy(
        family<IrNoun>('noun'),
        (n) => n.det === 'target' && n.count === undefined && !n.upTo && !n.plural,
      ),
      literal(' '),
      family<IrDuration>('duration'),
      literal(' and gains '),
      KEYWORD_WORDS,
      literal(' '),
      family<IrDuration>('duration'),
      pattern(/(?![\p{L}\p{N}, ])/u),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, , of, , copyDuration, , words, , gainDuration] = r.value;
    // Both durations are "until end of turn".
    if (copyDuration.scope !== 'untilEndOfTurn' || gainDuration.scope !== 'untilEndOfTurn') {
      return fail(ctx, pos);
    }
    const clauses: IrClause[] = [];
    // The keywords first (see the rule's comment), then the copy.
    const span = { start: pos, end: r.pos };
    for (const name of words) {
      const keyword: IrKeywordArg = { kind: 'keywordName', name, span, rule: RULE };
      clauses.push({
        ...makeClause(RULE, 'grantKeyword', { objects: subject, keyword }, span),
        duration: gainDuration,
        connector: 'and',
      });
    }
    clauses.push({
      ...makeClause(RULE, 'becomeCopyGroup', { objects: subject, of }, span),
      duration: copyDuration,
    });
    return { ok: true, value: clauses, pos: r.pos };
  },
});

const OTHERS_RULE = 'effect.each-other-becomes-copy-of-target';

/**
 * `effect.each-other-becomes-copy-of-target`: "each other creature becomes a copy of target nonlegendary creature until end of turn" (Mirrorweave; CR 707.2, 707.3, 613.2a, 611.2a,
 * 611.2c): every creature but the target becomes a copy of it for the turn, a layer 1 effect (the group is the permanents there are as the effect resolves). "Other" is other than the
 * target, which the lowering says (`except`), not other than the source. Not read: another duration, no duration, the plural verb, "all", "another", a group with a controller,
 * "target" for the group, "except", more than one target, a trailing clause.
 */
export const EFFECT_EACH_OTHER_BECOMES_COPY_OF_TARGET = defineRule<Clauses>({
  id: OTHERS_RULE,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.3 (Copying Objects)',
    'CR 613.2a (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    'each other creature becomes a copy of target nonlegendary creature until end of turn',
    'each other creature becomes a copy of target creature until end of turn',
    "each other creature becomes a copy of that creature until end of turn, except it isn't legendary",
  ],
  rejects: [
    'each other creature becomes a copy of target nonlegendary creature',
    'each other creature becomes a copy of target nonlegendary creature until your next turn',
    'each other creature become copies of target nonlegendary creature until end of turn',
    'each creature becomes a copy of target nonlegendary creature until end of turn',
    'all other creatures become copies of target nonlegendary creature until end of turn',
    'each other creature you control becomes a copy of target nonlegendary creature until end of turn',
    'target creature becomes a copy of target nonlegendary creature until end of turn',
    'each other creature becomes a copy of two target creatures until end of turn',
    'each other creature becomes a copy of up to one target creature until end of turn',
    'each other creature becomes a copy of target nonlegendary creature until end of turn, except it has flying',
    'each other creature becomes a copy of target nonlegendary creature until end of turn and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      satisfy(
        family<IrNoun>('noun'),
        (n) =>
          n.det === 'each' &&
          n.other === true &&
          n.filter.controller === undefined &&
          n.filter.types?.length === 1 &&
          n.filter.types[0] === 'creature',
      ),
      literal(' becomes a copy of '),
      satisfy(
        family<IrNoun>('noun'),
        (n) =>
          !n.plural &&
          n.count === undefined &&
          !n.upTo &&
          // Nanogene Conversion (CR 608.2c): "that creature" is the target an earlier "choose target creature you control" sentence named.
          (n.det === 'target' || /^that creature$/iu.test(n.filter.raw ?? '')),
      ),
      literal(' '),
      family<IrDuration>('duration'),
      // Nanogene Conversion (CR 707.9b, 205.4a): the copies are not legendary.
      optional(
        map(literal(", except it isn't legendary"), () => true),
        false,
      ),
      pattern(/(?![\p{L}\p{N}, ])/u),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, , of, , duration, notLegendary] = r.value;
    if (duration.scope !== 'untilEndOfTurn') return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        {
          ...makeClause(
            OTHERS_RULE,
            'becomeCopyGroup',
            {
              objects: subject,
              of,
              ...(notLegendary
                ? { notLegendary: { kind: 'flag' as const, value: true, span, rule: OTHERS_RULE } }
                : {}),
            },
            span,
          ),
          duration,
        },
      ],
      pos: r.pos,
    };
  },
});

export const GROUP_BECOMES_COPY_EFFECT_RULES = [
  EFFECT_EACH_BECOMES_COPY_OF_TARGET,
  EFFECT_EACH_OTHER_BECOMES_COPY_OF_TARGET,
];
