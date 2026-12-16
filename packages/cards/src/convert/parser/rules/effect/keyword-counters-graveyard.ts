/**
 * Effect rule of Kathril, Aspect Warper (issue 200): a keyword counter for each keyword a creature card in the controller's graveyard has.
 *
 * - `effect.keyword-counters-graveyard`: "Put a flying counter on any creature you control if a creature card in your graveyard has flying. Repeat this process for first strike, double
 *   strike, ..., and vigilance." (CR 122.1b, 122.6, 608.2c, 608.2d, 603.4): for each keyword written, in the order written, the controller checks their graveyard once as the instruction comes
 *   up and, when a creature card there has the keyword, chooses a creature they control and puts a counter of that kind on it. Then, optionally, the sentence "Then put a +1/+1 counter on ~
 *   for each counter put on a creature this way." (`effect.counters-put-this-way`, the second clause the same rule returns). The three sentences are one instruction (`segment-keyword-counters.ts`
 *   keeps them together). The engine's `conditional` of `cardsInGraveyard` over a `chooseObjects` and an `addCounters`, once for each keyword.
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrClause, IrKeywordList } from '../../ir/types';
import { FAMILY_WORD, repeatProcessFor } from '../keyword/same-is-true';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.keyword-counters-graveyard';

/** "Then put a +1/+1 counter on ~ for each counter put on a creature this way", the end of the instruction. */
const THEN_PUT_FOR_EACH =
  /\.\s+then put a \+1\/\+1 counter on ~ for each counter put on a creature this way(?![\p{L}\p{N}])/iu;

export const EFFECT_KEYWORD_COUNTERS_GRAVEYARD = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 122.1b (Counters)',
    'CR 122.6 (Counters)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'put a flying counter on any creature you control if a creature card in your graveyard has flying. repeat this process for first strike, double strike, deathtouch, hexproof, indestructible, lifelink, menace, reach, trample, and vigilance. then put a +1/+1 counter on ~ for each counter put on a creature this way',
    'Put a flying counter on any creature you control if a creature card in your graveyard has flying. Repeat this process for reach and trample',
    'put a flying counter on any creature you control if a creature card in your graveyard has flying',
    'put a first strike counter on any creature you control if a creature card in your graveyard has first strike. repeat this process for flying. then put a +1/+1 counter on ~ for each counter put on a creature this way',
  ],
  rejects: [
    'put a flying counter on any creature you control if a creature card in your graveyard has reach. repeat this process for trample',
    'put a flying counter on any creature you control if a creature card in your graveyard has flying. repeat this process for flying and reach',
    'put a flying counter on any creature you control if a creature card in your graveyard has flying. repeat this process for',
    'put a flying counter on any creature you control if a creature card in your graveyard has flying. repeat this process for reach and',
    'put a flying counter on target creature you control if a creature card in your graveyard has flying. repeat this process for reach',
    'put a flying counter on any creature if a creature card in your graveyard has flying. repeat this process for reach',
    'put a flying counter on any creature you control if a creature card in a graveyard has flying. repeat this process for reach',
    'put a flying counter on any creature you control if a creature card in your graveyard has flying. repeat this process for reach. then put a +1/+1 counter on target creature for each counter put on a creature this way',
    'put a flying counter on any creature you control if a creature card in your graveyard has flying. repeat this process for reach. then draw a card',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      pattern(/put an? /iu),
      FAMILY_WORD,
      pattern(/ counter on any creature you control if a creature card in your graveyard has /iu),
      FAMILY_WORD,
    )(ctx, pos);
    if (!head.ok) return head;
    const word = head.value[1];
    // The keyword of the counter is the keyword the card must have.
    if (head.value[3] !== word) return fail(ctx, pos);
    const rest = repeatProcessFor(word)(ctx, head.pos);
    const listEnd = rest.ok ? rest.pos : head.pos;
    const then = pattern(THEN_PUT_FOR_EACH)(ctx, listEnd);
    // A sentence left over after the list or the single keyword is another instruction.
    const end = then.ok ? then.pos : listEnd;
    const span = { start: pos, end: listEnd };
    const names = [word, ...(rest.ok ? rest.value : [])];
    const keywords: IrKeywordList = { kind: 'keywordList', names, span, rule: ID };
    const clauses: IrClause[] = [makeClause(ID, 'keywordCountersGraveyard', { keywords }, span)];
    if (then.ok) {
      clauses.push(
        makeClause(ID, 'counterOnThisPerCounterPut', {}, { start: listEnd, end: then.pos }),
      );
    }
    return { ok: true, value: clauses, pos: end };
  },
});

export const KEYWORD_COUNTERS_GRAVEYARD_EFFECT_RULES = [EFFECT_KEYWORD_COUNTERS_GRAVEYARD];
