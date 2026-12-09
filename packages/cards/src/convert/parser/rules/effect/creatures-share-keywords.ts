/**
 * Effect rule of the Klingon Fury deck, Concerted Effort: "Creatures you control gain flying until end of turn if a creature you control has flying. The same is true for fear, first
 * strike, double strike, landwalk, protection, trample, and vigilance." The two sentences are one instruction, kept together by the segmenter (`segment.ts`).
 */
import { fail, pattern } from '../../combinators';
import type { IrArg, IrKeywordList } from '../../ir/types';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.creatures-share-keywords';
const NAME = '(?:flying|fear|first strike|double strike|landwalk|protection|trample|vigilance)';

/**
 * `effect.creatures-share-keywords`: "creatures you control gain flying until end of turn if a creature you control has flying. The same is true for fear, first strike, double strike,
 * landwalk, protection, trample, and vigilance" (CR 702.9, 702.14, 702.16, 611.2a, 611.2c, 613.1f). The creatures you control as it resolves gain, until end of turn, each of the listed
 * keywords that one of them has, with its land type or quality (the engine's `shareKeywords`). Not read: a keyword the engine cannot share, another group of creatures, another duration,
 * a list with neither landwalk nor protection (`effect.share-keywords` reads those), a keyword that is not the one tested, the second sentence missing or not a list, a list that names a keyword twice, more after it.
 */
export const EFFECT_CREATURES_SHARE_KEYWORDS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['creatures'],
  cites: [
    'CR 702.9 (Flying)',
    'CR 702.14 (Landwalk)',
    'CR 702.16 (Protection)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    'creatures you control gain flying until end of turn if a creature you control has flying. The same is true for fear, first strike, double strike, landwalk, protection, trample, and vigilance',
    'creatures you control gain flying until end of turn if a creature you control has flying. The same is true for fear, protection, and trample',
  ],
  rejects: [
    'creatures you control gain flying until end of turn if a creature you control has flying',
    'creatures you control gain flying until end of turn if a creature you control has flying. The same is true for fear, first strike, haste, and vigilance',
    'creatures you control gain flying until end of turn if a creature you control has fear. The same is true for trample',
    'creatures you control gain flying until end of turn if a creature you control has flying. The same is true for fear, fear, and trample',
    'creatures you control gain flying until your next turn if a creature you control has flying. The same is true for fear and trample',
    'creatures your opponents control gain flying until end of turn if a creature you control has flying. The same is true for fear and trample',
    'creatures you control gain flying until end of turn if a creature you control has flying. The same is true for fear and trample, then draw a card',
    'creatures you control gain flying until end of turn if a creature you control has flying. The same is true for trample',
    'creatures you control gain flying until end of turn if a creature you control has flying. The same is true for fear and trample',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `creatures you control gain (${NAME}) until end of turn if a creature you control has \\1\\. The same is true for (${NAME}(?:, ${NAME})*,? and ${NAME})(?![\\p{L}\\p{N}])`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const names = [r.value[1] ?? '', ...(r.value[2] ?? '').split(/, and |, | and /iu)].map((n) =>
      n.toLowerCase(),
    );
    // `effect.share-keywords` reads the keywords without a value: this rule is for a list that has a landwalk or a protection.
    if (!names.some((n) => n === 'landwalk' || n === 'protection')) return fail(ctx, pos);
    // A keyword named twice is a different sentence from the one the engine reads.
    if (new Set(names).size !== names.length) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const list: IrKeywordList = { kind: 'keywordList', names, span, rule: ID };
    const args: Record<string, IrArg> = { keywords: list };
    return { ok: true, value: [makeClause(ID, 'creaturesShareKeywords', args, span)], pos: r.pos };
  },
});

export const CREATURES_SHARE_KEYWORDS_EFFECT_RULES = [EFFECT_CREATURES_SHARE_KEYWORDS];
