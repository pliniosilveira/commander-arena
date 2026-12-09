/**
 * Effect rule of Odric, Lunarch Marshal: the keywords the creatures of a player share.
 *
 * - `effect.share-keywords`: "Creatures you control gain first strike until end of turn if a creature you control has first strike. The same is true for flying, deathtouch, ..." (CR 702,
 *   613.1f, 611.2a, 611.2c, 608.2c): for each keyword listed, the creatures the controller controls as the instruction resolves gain it when one of them has it. The two sentences are one
 *   instruction (`segment.ts` keeps them together). The engine's `conditional` of `controlsAtLeast` over a creature with the keyword, running a `grantKeyword` to each creature you control.
 */
import { fail, pattern } from '../../combinators';
import type { IrClause, IrKeywordList } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

export const EFFECT_SHARE_KEYWORDS = defineRule<Clauses>({
  id: 'effect.share-keywords',
  family: 'effect',
  leading: ['creatures'],
  cites: [
    'CR 702 (Keyword Abilities)',
    'CR 613.1f (Layers)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'creatures you control gain first strike until end of turn if a creature you control has first strike. the same is true for flying, deathtouch, and vigilance',
    'Creatures you control gain flying until end of turn if a creature you control has flying. The same is true for haste and trample',
    'creatures you control gain first strike until end of turn if a creature you control has first strike. the same is true for flying, deathtouch, double strike, haste, hexproof, indestructible, lifelink, menace, reach, skulk, trample, and vigilance',
  ],
  rejects: [
    'creatures you control gain first strike until end of turn if a creature you control has first strike',
    'creatures you control gain first strike until end of turn if a creature you control has flying. the same is true for haste',
    'creatures you control gain first strike until end of turn if a creature you control has first strike. the same is true for first strike',
    'creatures you control gain first strike until end of turn if a creature you control has first strike. the same is true for flying and flying',
    'creatures your opponents control gain first strike until end of turn if a creature you control has first strike. the same is true for flying',
    'creatures you control gain first strike until your next turn if a creature you control has first strike. the same is true for flying',
    'creatures you control gain first strike until end of turn if a creature you control has first strike. the same is true for',
    'creatures you control gain first strike until end of turn if a creature you control has first strike. the same is true for flying and',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.share-keywords';
    const head = spanned(
      pattern(
        new RegExp(
          `creatures you control gain ([a-z ]+?) until end of turn if a creature you control has ([a-z ]+?)\\. the same is true for `,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!head.ok) return fail(ctx, pos);
    const first = (head.value.value[1] ?? '').toLowerCase();
    if (first !== (head.value.value[2] ?? '').toLowerCase()) return fail(ctx, pos);
    const rest = spanned(KEYWORD_WORDS)(ctx, head.pos);
    if (!rest.ok) return fail(ctx, head.pos);
    if (rest.value.value.includes(first)) return fail(ctx, head.pos);
    const span = { start: pos, end: rest.pos };
    const names = [first, ...rest.value.value];
    const keywords: IrKeywordList = { kind: 'keywordList', names, span };
    const clause: IrClause = makeClause(id, 'shareKeywords', { keywords }, span);
    return { ok: true, value: [clause], pos: rest.pos };
  },
});

export const SHARE_KEYWORDS_EFFECT_RULES = [EFFECT_SHARE_KEYWORDS];
