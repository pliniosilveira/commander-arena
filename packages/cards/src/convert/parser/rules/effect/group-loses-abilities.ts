/**
 * Effect rule of the Urza's Iron Alliance deck (Vedalken Humiliator): "creatures your opponents control lose all abilities and have base power and toughness 1/1 until end of turn."
 */
import { choice, fail, literal, map, optional, sequence } from '../../combinators';
import type { IrBasePt, IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { BASE_PT, type Becoming, becomesClause, becoming, changeDuration } from './becomes';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.group-loses-abilities-base-pt';

/** What goes with losing the abilities: base power and toughness, or what the objects become. */
type Also =
  | { readonly basePt: IrBasePt; readonly what: null }
  | { readonly basePt: null; readonly what: Becoming };

/** The nouns that name a group of permanents these rules change (CR 611.2c: the group is fixed as each effect begins). */
export const GROUP_NOUNS = [
  'noun.plain-permanents',
  'noun.all-permanents',
  'noun.each-permanent',
  'noun.group-of-target-player',
  'noun.each-permanent-of-target-player',
];

/**
 * `effect.group-loses-abilities-base-pt`: "creatures your opponents control lose all abilities and have base power and toughness 1/1 until end of turn", "each creature loses all
 * abilities and becomes a Frog ...", "all creatures lose all abilities until end of turn" (CR 613.1f, 613.4b, 611.2a, 611.2c). The duration is after the words or before them
 * ("Until end of turn, ..."). It is required: without one the words are a static ability of a permanent (Humility), which the static rules read. Not read: a singular subject
 * (`effect.loses-abilities`), a pump, another list of changes.
 */
export const EFFECT_GROUP_LOSES_ABILITIES_BASE_PT = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['creatures', 'all', 'each'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    'creatures your opponents control lose all abilities and have base power and toughness 1/1 until end of turn',
    'creatures you control lose all abilities and have base power and toughness 0/2 until end of turn',
    'creatures your opponents control lose all abilities until end of turn',
    'all creatures lose all abilities and have base power and toughness 1/1 until end of turn',
    'each creature loses all abilities and becomes a Frog with base power and toughness 1/1 until end of turn',
    'creatures you control lose all abilities until your next turn',
  ],
  rejects: [
    'creatures your opponents control lose all abilities and have base power and toughness 1/1',
    'all creatures lose all abilities',
    'creatures your opponents control lose all abilities and have base power and toughness +1/+1 until end of turn',
    'creatures your opponents control lose abilities and have base power and toughness 1/1 until end of turn',
    'creatures your opponents control lose all abilities and have flying until end of turn',
    'creature your opponents control loses all abilities and has base power and toughness 1/1 until end of turn',
    'each creature lose all abilities until end of turn',
    'creatures your opponents control loses all abilities until end of turn',
    'creatures your opponents control lose all abilities and have base power and toughness 1/1 until end of turn and draw a card',
  ],
  parse: (ctx, pos) => {
    const subject = family<IrNoun>('noun', { only: GROUP_NOUNS })(ctx, pos);
    if (!subject.ok) return subject;
    // "each creature loses", "creatures lose": the verb agrees with the words.
    const each = /^each /iu.test(ctx.text.slice(pos));
    const body = sequence(
      spanned(literal(each ? ' loses all abilities' : ' lose all abilities')),
      optional(
        choice(
          map(sequence(literal(each ? ' and has ' : ' and have '), BASE_PT(RULE)), ([, pt]) => ({
            basePt: pt,
            what: null,
          })),
          map(
            sequence(literal(each ? ' and becomes ' : ' and become '), becoming(RULE)),
            ([, what]): Also => ({ basePt: null, what }),
          ),
        ),
        null,
      ),
      literal(' '),
      changeDuration(RULE),
    )(ctx, subject.pos);
    if (!body.ok) return body;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(body.pos))) return fail(ctx, pos);
    const [loses, also, , duration] = body.value;
    const lose = makeClause(RULE, 'loseAllAbilities', { objects: subject.value }, loses.span);
    if (also === null) return { ok: true, value: [{ ...lose, duration }], pos: body.pos };
    const change =
      also.basePt !== null
        ? makeClause(
            RULE,
            'setPt',
            { objects: subject.value, basePt: also.basePt },
            also.basePt.span,
          )
        : becomesClause(RULE, subject.value, also.what);
    return {
      ok: true,
      value: [
        { ...lose, duration, connector: 'and' },
        { ...change, duration },
      ],
      pos: body.pos,
    };
  },
});

export const GROUP_LOSES_ABILITIES_EFFECT_RULES = [EFFECT_GROUP_LOSES_ABILITIES_BASE_PT];
