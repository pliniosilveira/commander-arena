/**
 * Effect rule of the planeswalker that gives its controller a timed permission to cast one kind of spell as though it had flash and, for the same time, a replacement effect
 * for the creatures that enter ("Until your next turn, you may cast creature spells as though they had flash, and each creature you control enters with an additional +1/+1
 * counter on it."). The engine runs `grantCastAsThoughFlash` with a spell filter and `grantEntersWithCounters` (`rules/player-flash.ts`, `rules/enters-group.ts`).
 */
import { fail, literal, pattern, quiet } from '../../combinators';
import type { IrClause, IrCounterSpec, IrDuration, IrNoun } from '../../ir/types';
import { spellPhrase } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.lead-flash-spells-and-enter-counters';

/**
 * `effect.lead-flash-spells-and-enter-counters`: "Until your next turn, you may cast creature spells as though they had flash, and each creature you control enters with an
 * additional +1/+1 counter on it." (CR 601.3b, 702.8a, 614.1c, 614.12, 122.6, 611.2a): for the duration, the controller may cast the spells the words name at the timing of an
 * instant (the spells get no flash keyword), and each permanent of the group that the controller's permanents form enters with one more counter of the kind. The duration is
 * "until end of turn" or "until your next turn" and is the same for both halves. Not read: another player, "this turn" in the middle, a
 * number of counters other than one, a group that is not the controller's own, "other", "tapped", a third instruction.
 */
export const EFFECT_LEAD_FLASH_SPELLS_AND_ENTER_COUNTERS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 601.3b (Casting Spells)',
    'CR 702.8a (Flash)',
    'CR 614.1c (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 122.6 (Counters)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'Until your next turn, you may cast creature spells as though they had flash, and each creature you control enters with an additional +1/+1 counter on it',
    'Until end of turn, you may cast creature spells as though they had flash, and each creature you control enters with an additional +1/+1 counter on it',
    'Until your next turn, you may cast spells as though they had flash, and each creature you control enters with an additional +1/+1 counter on it',
    'Until your next turn, you may cast artifact spells as though they had flash, and each artifact you control enters with an additional charge counter on it',
  ],
  rejects: [
    'Until your next turn, you may cast creature spells as though they had flash',
    'Until your next turn, you may cast creature spells as though they had flash, and each creature you control enters with two additional +1/+1 counters on it',
    'Until your next turn, you may cast creature spells as though they had flash, and each creature enters with an additional +1/+1 counter on it',
    'Until your next turn, you may cast creature spells as though they had flash, and each other creature you control enters with an additional +1/+1 counter on it',
    'Until your next turn, you may cast creature spells as though they had flash, and each creature you control enters with an additional +1/+1 counter',
    'Until your next turn, you may cast creature spells as though they had flash, and each creature an opponent controls enters with an additional +1/+1 counter on it',
    'Until your next turn, you may cast creature spells as though they had haste, and each creature you control enters with an additional +1/+1 counter on it',
    'you may cast creature spells as though they had flash, and each creature you control enters with an additional +1/+1 counter on it',
    'Until end of turn, you may cast creature spells as though they had flash, and each creature you control enters tapped',
  ],
  parse: (ctx, pos) => {
    // The duration family reads only "until end of turn"; "until your next turn" is read here (as `effect.pump` does).
    const lead = spanned(pattern(/until (end of|your next) turn, you may cast /iu))(ctx, pos);
    if (!lead.ok) return lead;
    const duration: IrDuration = {
      kind: 'duration',
      scope: /^until end/iu.test(lead.value.value[0]) ? 'untilEndOfTurn' : 'untilYourNextTurn',
      span: lead.value.span,
      rule: ID,
    };
    const spells = spanned(spellPhrase(true))(ctx, lead.pos);
    if (!spells.ok) return spells;
    const middle = literal(' as though they had flash, and ')(ctx, spells.pos);
    if (!middle.ok) return middle;
    const group = quiet(
      family<IrNoun>('noun', { only: ['noun.each-permanent', 'noun.plain-permanents'] }),
    )(ctx, middle.pos);
    if (!group.ok) return group;
    const noun = group.value;
    // "each creature you control": the controller's own permanents, one at a time, and no other.
    if (noun.filter.controller !== 'you' || noun.plural || noun.other) return fail(ctx, pos);
    const tail = pattern(
      / enters with an additional ([+-]\d+\/[+-]\d+|[a-z]+) counter on it(?![\p{L}\p{N}])/iu,
    )(ctx, group.pos);
    if (!tail.ok) return tail;
    const counter: IrCounterSpec = {
      kind: 'counterSpec',
      name: (tail.value[1] ?? '').toLowerCase(),
      span: { start: group.pos, end: tail.pos },
      rule: ID,
    };
    const spellsNoun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: spells.value.value,
      upTo: false,
      plural: true,
      other: false,
      span: spells.value.span,
      rule: ID,
    };
    const clauses: IrClause[] = [
      {
        ...makeClause(ID, 'castAsThoughFlash', { spells: spellsNoun }, spells.value.span),
        duration,
        connector: 'and',
      },
      {
        ...makeClause(ID, 'entersWithCounters', { objects: noun, counter }, counter.span),
        duration,
      },
    ];
    return { ok: true, value: clauses, pos: tail.pos };
  },
});

export const TIMED_FLASH_COUNTERS_EFFECT_RULES = [EFFECT_LEAD_FLASH_SPELLS_AND_ENTER_COUNTERS];
