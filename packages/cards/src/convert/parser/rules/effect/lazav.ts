/**
 * `effect.become-copy-of-that-card-keeping-this-ability`: "have ~ become a copy of that card, except its name is ~, it's legendary in addition to its other types, and it has hexproof and
 * this ability" (Lazav, Dimir Mastermind; CR 707.2, 707.9a, 707.9b, 205.4a, 613.2a: this permanent gets the copiable values of the card a trigger is about, as they are when the instruction
 * runs, for good; it keeps its name, is also legendary and has a keyword and the ability that is resolving besides). The text after "you may" of the sentence; the engine's `becomeCopy` with
 * `keepName`, `addSupertypes`, `abilities` and `withThisAbility`. Not read: a duration, another subject, another copied object, a name that is not the card's own, another exception, no
 * "this ability".
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrArg, IrNoun } from '../../ir/types';
import { SIMPLE_KEYWORDS } from '../keyword/vocabulary';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.become-copy-of-that-card-keeping-this-ability';
const BOUNDARY = '(?![\\p{L}\\p{N}])';

const KEYWORD = pattern(
  new RegExp(
    `(${SIMPLE_KEYWORDS.map(([word]) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .sort((a, b) => b.length - a.length)
      .join('|')})${BOUNDARY}`,
    'iu',
  ),
);

export const EFFECT_BECOME_COPY_OF_THAT_CARD_KEEPING_THIS_ABILITY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['have'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 205.4a (Supertypes)',
    'CR 613.2a (Interaction of Continuous Effects)',
  ],
  examples: [
    "have ~ become a copy of that card, except its name is ~, it's legendary in addition to its other types, and it has hexproof and this ability",
    'have ~ become a copy of that card, except its name is ~, it’s legendary in addition to its other types, and it has flying and this ability',
  ],
  rejects: [
    "have ~ become a copy of that card, except its name is ~, it's legendary in addition to its other types, and it has hexproof",
    "have ~ become a copy of that card, except its name is ~, it's legendary in addition to its other types, and this ability",
    'have ~ become a copy of that card, except its name is ~, and it has hexproof and this ability',
    "have ~ become a copy of that card, except it's legendary in addition to its other types, and it has hexproof and this ability",
    "have ~ become a copy of that card, except its name is Bob, it's legendary in addition to its other types, and it has hexproof and this ability",
    "have ~ become a copy of that card until end of turn, except its name is ~, it's legendary in addition to its other types, and it has hexproof and this ability",
    "have ~ become a copy of target card, except its name is ~, it's legendary in addition to its other types, and it has hexproof and this ability",
    "have it become a copy of that card, except its name is ~, it's legendary in addition to its other types, and it has hexproof and this ability",
    "have ~ become a copy of that card, except its name is ~, it's legendary in addition to its other types, and it has banana and this ability",
    "have ~ become a copy of that card, except its name is ~, it's legendary in addition to its other types, and it has hexproof and this ability and flying",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('have ~ become a copy of '),
      family<IrNoun>('noun', { only: ['noun.that-card'] }),
      spanned(literal(', except its name is ~, ')),
      spanned(pattern(/it['’]s legendary in addition to its other types, and it has /iu)),
      spanned(KEYWORD),
      spanned(pattern(new RegExp(` and this ability${BOUNDARY}`, 'iu'))),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, of, name, legendary, keyword, ability] = r.value;
    if (of.det !== 'anaphor') return fail(ctx, pos);
    const word: IrArg = {
      kind: 'keywordName',
      name: (keyword.value[1] ?? '').toLowerCase(),
      span: keyword.span,
      rule: ID,
    };
    const clause = makeClause(
      ID,
      'becomeCopyKeepingAbility',
      {
        of,
        keepName: { kind: 'flag', value: true, span: name.span, rule: ID },
        addLegendary: { kind: 'flag', value: true, span: legendary.span, rule: ID },
        keyword: word,
        thisAbility: { kind: 'flag', value: true, span: ability.span, rule: ID },
      },
      { start: pos, end: r.pos },
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

export const LAZAV_EFFECT_RULES = [EFFECT_BECOME_COPY_OF_THAT_CARD_KEEPING_THIS_ABILITY];
