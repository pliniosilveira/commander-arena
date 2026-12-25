/**
 * "Put your choice of a +1/+1, first strike, or trample counter on that creature" (Assaultron Dominator, T-45 Power Armor; CR 122.1, 122.6, 608.2d): the controller chooses one kind of counter
 * as the effect resolves and one counter of it goes on the object. The engine's `chooseOne`, one `addCounters` option for each kind (`lower/counter-your-choice.ts`).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrCounterSpec, IrNameArg, IrNoun } from '../../ir/types';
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

/**
 * `effect.that-player-may-put-or-remove-counter`: "that player may put a doom counter on ~ or remove a doom counter from it" (Lavabrink Floodgates; CR 122.1, 608.2d): the player the
 * trigger is about chooses, as the effect resolves, to put one counter on the permanent with the ability, to remove one counter of the same kind from it, or to do neither. The same
 * kind of counter in both halves, the permanent itself (`~`, then `~` or "it"). Not read: another subject ("you", "each player", "target player"), the halves the other way round, two
 * kinds, a number other than one, another permanent, a trailing clause.
 */
const MAY_ID = 'effect.that-player-may-put-or-remove-counter';
export const EFFECT_THAT_PLAYER_MAY_PUT_OR_REMOVE_COUNTER = defineRule({
  id: MAY_ID,
  family: 'effect',
  leading: ['that'],
  cites: ['CR 122.1 (Counters)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'that player may put a doom counter on ~ or remove a doom counter from it',
    'that player may put a doom counter on ~ or remove a doom counter from ~',
    'that player may put a time counter on ~ or remove a time counter from it',
  ],
  rejects: [
    'that player may put a doom counter on ~',
    'you may put a doom counter on ~ or remove a doom counter from it',
    'each player may put a doom counter on ~ or remove a doom counter from it',
    'that player may remove a doom counter from it or put a doom counter on ~',
    'that player may put a doom counter on ~ or remove a time counter from it',
    'that player may put two doom counters on ~ or remove a doom counter from it',
    'that player may put a doom counter on ~ or remove two doom counters from it',
    'that player may put a doom counter on target creature or remove a doom counter from it',
    'that player may put a doom counter on ~ or remove a doom counter from target creature',
    'that player may put a doom counter on ~ or remove a doom counter from it and draw a card',
    'that player may put a doom counter on ~ and remove a doom counter from it',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        pattern(/that player may put an? ([a-z]+) counter on /iu),
        operands(['noun.self'], MAY_ID),
        pattern(/ or remove an? ([a-z]+) counter from /iu),
        operands(['noun.self', 'noun.it'], MAY_ID),
        pattern(/(?=\.|$)/u),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [put, onto, remove, from] = r.value.value;
    const kind = (put[1] ?? '').toLowerCase();
    if (kind === '' || kind !== (remove[1] ?? '').toLowerCase()) return fail(ctx, pos);
    const span = r.value.span;
    const counter: IrCounterSpec = { kind: 'counterSpec', name: kind, span, rule: MAY_ID };
    return {
      ok: true,
      value: [
        makeClause(
          MAY_ID,
          'playerMayPutOrRemoveCounter',
          {
            counter,
            count: { kind: 'number', value: 1, span },
            objects: onto as IrNoun,
            from: from as IrNoun,
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.put-or-remove-counter`: "put a plague counter on ~ or remove a plague counter from it" (Plague Boiler; CR 122.1, 608.2d): the controller chooses, as the effect resolves, to
 * put one counter on the permanent with the ability or to remove one of the same kind from it; with none on it only the first can be chosen (an impossible option is not offered).
 * Not read: a subject ("that player may", `effect.that-player-may-put-or-remove-counter`), "may", two kinds, a number other than one, another permanent, a trailing clause.
 */
const OR_ID = 'effect.put-or-remove-counter';
export const EFFECT_PUT_OR_REMOVE_COUNTER = defineRule({
  id: OR_ID,
  family: 'effect',
  leading: ['put'],
  cites: ['CR 122.1 (Counters)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'put a plague counter on ~ or remove a plague counter from it',
    'put a charge counter on ~ or remove a charge counter from ~',
  ],
  rejects: [
    'put a plague counter on ~',
    'you may put a plague counter on ~ or remove a plague counter from it',
    'put a plague counter on ~ or remove a charge counter from it',
    'put two plague counters on ~ or remove a plague counter from it',
    'put a plague counter on target creature or remove a plague counter from it',
    'put a plague counter on ~ or remove a plague counter from target creature',
    'put a plague counter on ~ or remove a plague counter from it and draw a card',
    'put a plague counter on ~ and remove a plague counter from it',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        pattern(/put an? ([a-z]+) counter on /iu),
        operands(['noun.self'], OR_ID),
        pattern(/ or remove an? ([a-z]+) counter from /iu),
        operands(['noun.self', 'noun.it'], OR_ID),
        pattern(/(?=\.|$)/u),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [put, onto, remove, from] = r.value.value;
    const kind = (put[1] ?? '').toLowerCase();
    if (kind === '' || kind !== (remove[1] ?? '').toLowerCase()) return fail(ctx, pos);
    const span = r.value.span;
    const counter: IrCounterSpec = { kind: 'counterSpec', name: kind, span, rule: OR_ID };
    return {
      ok: true,
      value: [
        makeClause(
          OR_ID,
          'putOrRemoveCounter',
          {
            counter,
            count: { kind: 'number', value: 1, span },
            objects: onto as IrNoun,
            from: from as IrNoun,
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const COUNTER_YOUR_CHOICE_EFFECT_RULES = [
  EFFECT_PUT_OR_REMOVE_COUNTER,
  EFFECT_PUT_YOUR_CHOICE_OF_COUNTER,
  EFFECT_THAT_PLAYER_MAY_PUT_OR_REMOVE_COUNTER,
];
