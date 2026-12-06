/**
 * Effect rule of the Urza's Iron Alliance deck (Vedalken Humiliator): "creatures your opponents control lose all abilities and have base power and toughness 1/1 until end of turn."
 */
import { fail, literal, refuseAt, sequence } from '../../combinators';
import type { IrDuration, IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { BASE_PT } from './becomes';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.group-loses-abilities-base-pt';

/**
 * `effect.group-loses-abilities-base-pt`: "creatures your opponents control lose all abilities and have base power and toughness 1/1 until end of turn" (CR 613.1f losing abilities,
 * 613.4b base power and toughness, 611.2a, 611.2c): every creature of the group as the effect begins loses its abilities and has the base power and toughness for the turn, as the
 * engine's `loseAllAbilities` and `setPt` for the same objects and duration. The group is "creatures" and who controls them, nothing else; "all abilities" and the plain numbers are
 * required. Not read: a singular subject (`effect.loses-abilities`), a modified group, a pump, another list of changes, another duration than "until end of turn".
 */
export const EFFECT_GROUP_LOSES_ABILITIES_BASE_PT = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['creatures'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    'creatures your opponents control lose all abilities and have base power and toughness 1/1 until end of turn',
    'creatures you control lose all abilities and have base power and toughness 0/2 until end of turn',
  ],
  rejects: [
    'creatures your opponents control lose all abilities and have base power and toughness 1/1',
    'creatures your opponents control lose all abilities until end of turn',
    'creatures your opponents control lose all abilities and have base power and toughness +1/+1 until end of turn',
    'creatures your opponents control lose all abilities and have base power and toughness 1/1 until your next turn',
    'creatures your opponents control lose abilities and have base power and toughness 1/1 until end of turn',
    'creatures your opponents control lose all abilities and have flying until end of turn',
    'creature your opponents control loses all abilities and has base power and toughness 1/1 until end of turn',
    'other creatures your opponents control lose all abilities and have base power and toughness 1/1 until end of turn',
    'creatures with flying lose all abilities and have base power and toughness 1/1 until end of turn',
    'artifacts your opponents control lose all abilities and have base power and toughness 1/1 until end of turn',
    'creatures your opponents control lose all abilities and have base power and toughness 1/1 until end of turn and draw a card',
  ],
  parse: (ctx, pos) => {
    const subject = refuseAt(
      family<IrNoun>('noun', { only: ['noun.plain-permanents'] }),
      (n) =>
        n.plural &&
        n.det === 'each' &&
        !n.other &&
        n.filter.anyOf === undefined &&
        n.filter.subtypes === undefined &&
        n.filter.types?.length === 1 &&
        n.filter.types[0] === 'creature' &&
        // Who controls them and nothing else: a quality of the creatures ("with flying") is not read.
        Object.keys(n.filter).every(
          (k) => k === 'raw' || k === 'types' || k === 'controller' || k === 'zone',
        ),
      (_n, _ctx, start) => start,
    )(ctx, pos);
    if (!subject.ok) return subject;
    const body = sequence(
      spanned(literal(' lose all abilities')),
      literal(' and have '),
      BASE_PT(RULE),
      literal(' '),
      family<IrDuration>('duration'),
    )(ctx, subject.pos);
    if (!body.ok) return body;
    const [loses, , basePt, , duration] = body.value;
    if (duration.scope !== 'untilEndOfTurn') return fail(ctx, pos);
    const lose = makeClause(RULE, 'loseAllAbilities', { objects: subject.value }, loses.span);
    const setPt = makeClause(RULE, 'setPt', { objects: subject.value, basePt }, basePt.span);
    return {
      ok: true,
      value: [
        { ...lose, duration, connector: 'and' },
        { ...setPt, duration },
      ],
      pos: body.pos,
    };
  },
});

export const GROUP_LOSES_ABILITIES_EFFECT_RULES = [EFFECT_GROUP_LOSES_ABILITIES_BASE_PT];
