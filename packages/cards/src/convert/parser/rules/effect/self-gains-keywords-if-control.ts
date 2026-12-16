/**
 * Effect rule of Majestic Myriarch (Symbiotic Swarm deck, issue 200): "~ gains flying until end of turn if you control a creature with flying. The same is true for first strike, double
 * strike, ...". The two sentences are one instruction, kept together by the segmenter (`segment-keyword-gain.ts`), and the list is read by `sameIsTrueFor`'s words (`keyword/same-is-true.ts`).
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrArg, IrKeywordList } from '../../ir/types';
import { FAMILY_WORD, FAMILY_WORDS } from '../keyword/same-is-true';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.self-gains-keywords-if-control';

/**
 * `effect.self-gains-keywords-if-control`: "~ gains flying until end of turn if you control a creature with flying. The same is true for first strike, double strike, deathtouch, haste,
 * hexproof, indestructible, lifelink, menace, reach, trample, and vigilance" (CR 702, 613.1f, 611.2a, 608.2c). For each keyword in the order of the text, the permanent gains it until
 * end of turn when the controller controls a creature that has it as the instruction resolves (a keyword an earlier instruction of the ability gave counts). The keywords are the plain
 * ones: the family words landwalk and protection stand for variants, which the engine reads only in `shareKeywords`, so they are not read here. Not read: another subject than `~`, another
 * duration, a keyword that is not the one tested, a list with a word that is not a keyword family or names a keyword twice or the first one again, the second sentence missing, more
 * after the list.
 */
export const EFFECT_SELF_GAINS_KEYWORDS_IF_CONTROL = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 702 (Keyword Abilities)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    '~ gains flying until end of turn if you control a creature with flying. The same is true for first strike, double strike, deathtouch, haste, hexproof, indestructible, lifelink, menace, reach, trample, and vigilance',
    '~ gains flying until end of turn if you control a creature with flying. The same is true for haste and trample',
    '~ gains reach until end of turn if you control a creature with reach. The same is true for flying',
  ],
  rejects: [
    '~ gains flying until end of turn if you control a creature with flying',
    '~ gains flying until end of turn if you control a creature with reach. The same is true for haste',
    '~ gains flying until end of turn if you control a creature with flying. The same is true for flying and haste',
    '~ gains flying until end of turn if you control a creature with flying. The same is true for haste and haste',
    '~ gains flying until end of turn if you control a creature with flying. The same is true for haste and defender',
    '~ gains flying until end of turn if you control a creature with flying. The same is true for haste, then draw a card',
    '~ gains flying until end of turn if you control a creature with flying. The same is true for landwalk and haste',
    '~ gains flying until end of turn if you control a creature with flying. The same is true for haste and protection',
    '~ gains flying until your next turn if you control a creature with flying. The same is true for haste',
    '~ gains flying until end of turn if an opponent controls a creature with flying. The same is true for haste',
    'target creature gains flying until end of turn if you control a creature with flying. The same is true for haste',
    '~ gains flying and haste until end of turn if you control a creature with flying. The same is true for reach',
    '~ gains flying until end of turn if you control a creature with flying. The same is true for',
    '~ gains flying until end of turn if you control a creature with flying. The same is true for haste and',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      pattern(/~ gains /iu),
      FAMILY_WORD,
      pattern(/ until end of turn if you control a creature with /iu),
      FAMILY_WORD,
      pattern(/\. the same is true for /iu),
    )(ctx, pos);
    if (!head.ok) return head;
    const first = head.value[1];
    if (head.value[3] !== first) return fail(ctx, pos);
    const rest = FAMILY_WORDS(ctx, head.pos);
    if (!rest.ok) return fail(ctx, head.pos);
    // A keyword twice, or the first again, is a different sentence from the one the engine reads; the sentence ends with the list.
    if (rest.value.includes(first)) return fail(ctx, head.pos);
    const names = [first, ...rest.value];
    if (new Set(names).size !== names.length) return fail(ctx, head.pos);
    // A landwalk or a protection is a family of variants (CR 702.14e, 702.16), not a keyword the engine tests for in a filter.
    if (names.some((n) => n === 'landwalk' || n === 'protection')) return fail(ctx, head.pos);
    const span = { start: pos, end: rest.pos };
    const keywords: IrKeywordList = { kind: 'keywordList', names, span, rule: ID };
    const args: Record<string, IrArg> = { keywords };
    return {
      ok: true,
      value: [makeClause(ID, 'selfGainsKeywordsIfControl', args, span)],
      pos: rest.pos,
    };
  },
});

export const SELF_GAINS_KEYWORDS_EFFECT_RULES = [EFFECT_SELF_GAINS_KEYWORDS_IF_CONTROL];
