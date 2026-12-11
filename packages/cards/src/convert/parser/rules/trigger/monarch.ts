/**
 * Trigger rule of the monarch designation (Custodi Lich; CR 725.3): "whenever you become the monarch". What the engine can run is the lowering's business (`lower/triggers.ts`).
 */
import { fail, pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { makeNoun } from './subjects';

/**
 * `trigger.become-monarch`: "you become the monarch", "an opponent becomes the monarch", "a player becomes the monarch" (CR 725.3, 603.2: the designation moves to the player; a
 * player who already is the monarch does not become it again). Not read: "ceases to be", the past tense, "the monarch" alone, a verb that does not agree with its subject, "a monarch",
 * "each opponent", another phrase after it.
 */
export const TRIGGER_BECOME_MONARCH = defineRule<IrTrigger>({
  id: 'trigger.become-monarch',
  family: 'trigger',
  leading: ['you', 'an', 'a'],
  cites: ['CR 725.3 (The Monarch)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    'you become the monarch',
    'an opponent becomes the monarch',
    'a player becomes the monarch',
  ],
  rejects: [
    'you became the monarch',
    'you becomes the monarch',
    'an opponent become the monarch',
    'you become a monarch',
    'you become the monarch and',
    'you become the monarch or',
    'each opponent becomes the monarch',
    'you cease to be the monarch',
    'you become the initiative',
    'you',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.become-monarch';
    const r = pattern(
      new RegExp(`(you|an opponent|a player) (becomes?) the monarch${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    const who = (r.value[1] ?? '').toLowerCase();
    const verb = (r.value[2] ?? '').toLowerCase();
    if (verb !== (who === 'you' ? 'become' : 'becomes')) return fail(ctx, pos);
    if (/^ (?:and|or)\b/iu.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const det = who === 'you' ? 'you' : who === 'a player' ? 'eachPlayer' : 'eachOpponent';
    const actor = makeNoun(id, { start: pos, end: pos + who.length }, det, { raw: who });
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'becomesMonarch',
        actor,
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const MONARCH_TRIGGER_RULES = [TRIGGER_BECOME_MONARCH].map(quietly);
