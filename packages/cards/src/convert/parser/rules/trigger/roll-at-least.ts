/**
 * Trigger rule of Mr. House, President and CEO: "whenever you roll a 4 or higher" (CR 706.1, 706.2, 603.2). What the engine can run is the lowering's business (`lower/triggers.ts`).
 */
import { fail, pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { makeNoun } from './subjects';

/**
 * `trigger.roll-at-least`: "you roll a 4 or higher", "an opponent rolls a 6 or higher", "a player rolls a 2 or higher" (CR 706.1, 706.2, 603.2). Once for each die the player rolls whose
 * natural result is the number or more. Not read: "or lower", a number below 2 (every die shows 1 or more), a number with a sign or a word for it, the past tense, "dice", the plural of a player,
 * a verb that does not agree with its subject, more after the phrase.
 */
export const TRIGGER_ROLL_AT_LEAST = defineRule<IrTrigger>({
  id: 'trigger.roll-at-least',
  family: 'trigger',
  leading: ['you', 'an', 'a'],
  cites: [
    'CR 706.1 (Rolling a Die)',
    'CR 706.2 (Rolling a Die)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: [
    'you roll a 4 or higher',
    'an opponent rolls a 6 or higher',
    'a player rolls a 2 or higher',
  ],
  rejects: [
    'you roll a die',
    'you roll a 4 or lower',
    'you roll a 1 or higher',
    'you roll a 0 or higher',
    'you rolled a 4 or higher',
    'you rolls a 4 or higher',
    'an opponent roll a 4 or higher',
    'each opponent rolls a 4 or higher',
    'you roll a 4 or higher and',
    'you roll a 4 or higher of',
    'you roll a four or higher',
    'you',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.roll-at-least';
    const r = pattern(
      new RegExp(`(you|an opponent|a player) (rolls?) a (\\d+) or higher${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    const who = (r.value[1] ?? '').toLowerCase();
    const verb = (r.value[2] ?? '').toLowerCase();
    const min = Number(r.value[3]);
    // The verb agrees with its subject: "you roll", "an opponent rolls".
    if (verb !== (who === 'you' ? 'roll' : 'rolls')) return fail(ctx, pos);
    if (!Number.isInteger(min) || min < 2) return fail(ctx, pos);
    // Another phrase follows it ("... or higher and ...", "... or higher of ..."): not this one.
    if (/^ (?:of|and)\b/iu.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const det = who === 'you' ? 'you' : who === 'a player' ? 'eachPlayer' : 'eachOpponent';
    const actor = makeNoun(id, { start: pos, end: pos + who.length }, det, { raw: who });
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'rollsAtLeast',
        actor,
        args: { min: { kind: 'number', value: min, span: { start: pos, end: r.pos } } },
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const ROLL_AT_LEAST_TRIGGER_RULES = [TRIGGER_ROLL_AT_LEAST].map(quietly);
