/**
 * "Put your choice of a +1/+1, first strike, or trample counter on that creature" (Assaultron Dominator, T-45 Power Armor; CR 122.1, 122.6, 608.2d): the controller chooses one kind of counter
 * as the effect resolves and one counter of it goes on the object. The engine's `chooseOne`, one `addCounters` option for each kind (`lower/counter-your-choice.ts`).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNameArg, IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { makeClause, operands } from './operands';

const ID = 'effect.put-your-choice-of-counter';

/** The most kinds one choice offers. */
const MOST_KINDS = 4;

const NAME = String.raw`(?:[+-]\d+\/[+-]\d+|first strike|double strike|[a-z]+)`;
/** "a +1/+1 or flying counter", "a +1/+1, first strike, or trample counter": two or more kinds, the last one before " counter on ". */
const KINDS = new RegExp(`an? (${NAME}(?:, ${NAME})*,? or ${NAME}) counter on `, 'iu');

/**
 * `effect.put-your-choice-of-counter`: "put your choice of a +1/+1, first strike, or trample counter on that creature" (CR 122.6, 608.2d). Two to four distinct kinds of counter, one counter of
 * the kind the controller picks, put on "it", "~" or "that creature". Not read: one kind or no "or", "and" for "or", two counters, a target or a group as the object, a trailing clause.
 */
export const EFFECT_PUT_YOUR_CHOICE_OF_COUNTER = defineRule({
  id: ID,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 122.6 (Counters)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'put your choice of a +1/+1, first strike, or trample counter on that creature',
    'put your choice of a menace, trample, or lifelink counter on it',
    'put your choice of a +1/+1 or flying counter on ~',
  ],
  rejects: [
    'put your choice of a +1/+1 counter on that creature',
    'put your choice of a +1/+1, first strike and trample counter on that creature',
    'put your choice of a +1/+1 or +1/+1 counter on that creature',
    'put your choice of two +1/+1 or flying counters on that creature',
    'put your choice of a +1/+1 or flying counter on target creature',
    'put your choice of a +1/+1 or flying counter on each creature you control',
    'put your choice of a +1/+1 or flying counter on it and draw a card',
    'put your choice of a +1/+1, flying, trample, menace, or reach counter on it',
    'put a +1/+1 or flying counter on it',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('put your choice of '),
        pattern(KINDS),
        operands(['noun.self', 'noun.it', 'noun.that-object'], ID),
        pattern(/(?=\.|$)/u),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, listed, objects] = r.value.value;
    const kinds = (listed[1] ?? '')
      .split(/,? or |, /iu)
      .map((n) => n.trim().toLowerCase())
      .filter((n) => n !== '');
    if (kinds.length < 2 || kinds.length > MOST_KINDS || new Set(kinds).size !== kinds.length) {
      return fail(ctx, pos);
    }
    const span = r.value.span;
    const names: IrNameArg = { kind: 'name', name: kinds.join(','), span, rule: ID };
    return {
      ok: true,
      value: [
        makeClause(ID, 'putCounterChoice', { kinds: names, objects: objects as IrNoun }, span),
      ],
      pos: r.pos,
    };
  },
});

export const COUNTER_YOUR_CHOICE_EFFECT_RULES = [EFFECT_PUT_YOUR_CHOICE_OF_COUNTER];
