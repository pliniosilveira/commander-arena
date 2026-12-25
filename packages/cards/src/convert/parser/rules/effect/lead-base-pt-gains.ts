/**
 * Effect rule of the Eldrazi Unbound deck (issue 130, Flayer of Loyalties): "Until end of turn, it has base power and toughness 10/10 and gains trample, annihilator 2, and haste." The
 * engine's `setPt` (layer 7b) and `grantKeyword` over the same permanent, both until end of turn; only the words are new. Also one target creature (Creeperhulk).
 */
import { fail, literal, satisfy, sequence } from '../../combinators';
import type { IrClause, IrDuration, IrKeywordArg, IrNoun } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, quietly, spanned } from '../registry';
import { BASE_PT } from './becomes';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.lead-base-pt-gains';

/**
 * `effect.lead-base-pt-gains`: "Until end of turn, it has base power and toughness 10/10 and gains trample, annihilator 2, and haste." (CR 611.2a, 613.4b, 613.1f: one object, the one the
 * text named before, or one target creature, gets base power and toughness and keywords, in the same words and for the same duration; the base power and toughness are in layer 7b, so counters and "+N/+N"
 * effects still apply, CR 613.4c). The engine's `setPt` and one `grantKeyword` for each keyword, until end of turn. Not read: another duration, a duration at the end, more than one target, a
 * pronoun in the plural, a pump, a keyword the engine cannot grant, no keywords, "gets" for "has".
 */
export const EFFECT_LEAD_BASE_PT_GAINS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Until end of turn, it has base power and toughness 10/10 and gains trample, annihilator 2, and haste',
    'Until end of turn, that creature has base power and toughness 4/4 and gains flying',
    'Until end of turn, it has base power and toughness 0/1 and gains haste and trample',
    'Until end of turn, target creature you control has base power and toughness 5/5 and gains trample',
  ],
  rejects: [
    'Until end of turn, it has base power and toughness 10/10',
    'Until end of turn, it has base power and toughness 10/10 and gains',
    'Until end of turn, it has base power and toughness 10/10 and gains trample until end of turn',
    'Until your next turn, it has base power and toughness 10/10 and gains trample',
    'Until end of turn, it has base power and toughness +1/+1 and gains trample',
    'Until end of turn, it has base power 10 and gains trample',
    'Until end of turn, they have base power and toughness 10/10 and gain trample',
    'Until end of turn, target creatures have base power and toughness 10/10 and gain trample',
    'Until end of turn, up to one target creature has base power and toughness 5/5 and gains trample',
    'Until end of turn, target land has base power and toughness 5/5 and gains trample',
    'Until end of turn, it has base power and toughness 10/10 and gains sparkle',
    'Until end of turn, it has base power and toughness 10/10 and gain trample',
    'Until end of turn, it has base power and toughness 10/10 and gains trample and draws a card',
    'Until end of turn it has base power and toughness 10/10 and gains trample',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      satisfy(
        family<IrNoun>('noun', {
          only: ['noun.it', 'noun.that-object', 'noun.target-permanent'],
        }),
        (n) =>
          n.det !== 'target' ||
          (!n.plural &&
            !n.upTo &&
            n.count === undefined &&
            n.filter.types?.includes('creature') === true),
      ),
      literal(' has '),
      BASE_PT(ID),
      literal(' and gains '),
      spanned(KEYWORD_WORDS),
    )(ctx, pos);
    if (!head.ok) return head;
    const [duration, , subject, , basePt, , keywords] = head.value;
    if (duration.scope !== 'untilEndOfTurn' || subject.plural) return fail(ctx, pos);
    const out: IrClause[] = [
      {
        ...makeClause(ID, 'setPt', { objects: subject, basePt }, basePt.span),
        duration,
        connector: 'and',
      },
    ];
    keywords.value.forEach((name, i) => {
      const keyword: IrKeywordArg = { kind: 'keywordName', name, span: keywords.span, rule: ID };
      out.push({
        ...makeClause(ID, 'grantKeyword', { objects: subject, keyword }, keywords.span),
        duration,
        ...(i < keywords.value.length - 1 ? { connector: 'and' as const } : {}),
      });
    });
    return { ok: true, value: out, pos: head.pos };
  },
});

export const LEAD_BASE_PT_GAINS_EFFECT_RULES = [EFFECT_LEAD_BASE_PT_GAINS].map(quietly);
