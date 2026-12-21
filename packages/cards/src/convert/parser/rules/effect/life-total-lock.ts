/**
 * Effect rule of Flare of Fortitude: "Until end of turn, your life total can't change, and permanents you control gain hexproof and indestructible." The duration of the sentence is
 * said once and holds for both halves. The lowerings are in `lower/life-total-lock.ts` (the lock) and `lower/effects.ts` (the grants, as for `effect.lead-gain-all`).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrDuration, IrKeywordArg, IrNoun } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';
import { impliedYou } from './player';

const ID = 'effect.lead-life-total-cant-change-and-gain-all';

/**
 * `effect.lead-life-total-cant-change-and-gain-all`: "Until end of turn, your life total can't change, and permanents you control gain hexproof and indestructible" (Flare of Fortitude;
 * CR 611.2a, 611.2c, 119.7, 119.8): until end of turn the controller's life total can't change (the engine's `preventPlayerLifeTotalChange` with `untilEndOfTurn`), and the group of
 * permanents the controller has as the spell resolves gains the keywords for the same time (one `grantKeyword` per keyword). Not read: another duration, another player's life total, a
 * subject that is not a group of permanents, a half alone, a pump, a trailing instruction in the same clause.
 */
export const EFFECT_LEAD_LIFE_TOTAL_CANT_CHANGE_AND_GAIN_ALL = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 119.7 (Life)',
    'CR 119.8 (Life)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Until end of turn, your life total can’t change, and permanents you control gain hexproof and indestructible',
    "Until end of turn, your life total can't change, and creatures you control gain hexproof",
    "until end of turn, your life total can't change, and permanents you control gain indestructible",
  ],
  rejects: [
    "Until your next turn, your life total can't change, and permanents you control gain hexproof and indestructible",
    "Until end of turn, your life total can't change",
    "Until end of turn, your life total can't change, and permanents you control gain hexproof and indestructible until end of turn",
    "Until end of turn, their life total can't change, and permanents you control gain hexproof",
    "Until end of turn, your life total can't change, and permanents you control gains hexproof",
    "Until end of turn, your life total can't change, and other permanents you control gain hexproof",
    "Until end of turn, your life total can't change, and target creature gains hexproof",
    "Until end of turn, your life total can't change and permanents you control gain hexproof",
    "Until end of turn, permanents you control gain hexproof, and your life total can't change",
  ],
  parse: (ctx, pos) => {
    const lead = sequence(
      family<IrDuration>('duration'),
      pattern(/, your life total can(?:not|'t|’t) change, and /iu),
    )(ctx, pos);
    if (!lead.ok) return lead;
    const [duration] = lead.value;
    if (duration.scope !== 'untilEndOfTurn') return fail(ctx, pos);
    const subject = family<IrNoun>('noun', { only: ['noun.plain-permanents'] })(ctx, lead.pos);
    if (!subject.ok) return subject;
    const gain = literal(' gain ')(ctx, subject.pos);
    if (!gain.ok) return gain;
    const words = spanned(KEYWORD_WORDS)(ctx, gain.pos);
    if (!words.ok) return words;
    const lock = {
      ...makeClause(
        ID,
        'lifeTotalLock',
        { player: impliedYou(ID, pos) },
        {
          start: pos,
          end: lead.pos,
        },
      ),
      duration,
      connector: 'and' as const,
    };
    const grants = words.value.value.map((name, i) => {
      const keyword: IrKeywordArg = {
        kind: 'keywordName',
        name,
        span: words.value.span,
        rule: ID,
      };
      return {
        ...makeClause(ID, 'grantKeyword', { objects: subject.value, keyword }, words.value.span),
        duration,
        ...(i < words.value.value.length - 1 ? { connector: 'and' as const } : {}),
      };
    });
    return { ok: true, value: [lock, ...grants], pos: words.pos };
  },
});

export const LIFE_TOTAL_LOCK_RULES = [EFFECT_LEAD_LIFE_TOTAL_CANT_CHANGE_AND_GAIN_ALL];
