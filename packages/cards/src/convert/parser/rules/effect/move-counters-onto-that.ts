/**
 * Effect rule of the Bedecked Brokers deck (issue 171, group 2): moving counters onto "that creature", the object an earlier clause or the trigger named. "Move a counter from ~ onto that
 * creature" (Agent's Toolkit) and "move any number of counters from among creatures you control onto that creature" (Slippery Bogbonder; CR 122.5, 608.2d). The engine's `moveCounter`.
 */
import { choice, fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { counted } from '../amount/count';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause, operands } from './operands';

const ID = 'effect.move-counters-onto-that';

/**
 * `effect.move-counters-onto-that`: "move a counter from ~ onto that creature" (the controller chooses the kind of counter) and "move any number of counters from among creatures you control onto that
 * creature" (as many as the controller likes, one at a time, from any of the creatures; CR 122.5, 608.2d). Not read: a kind of counter, a number of counters, "up to", a source other than `~` or a
 * group of battlefield permanents, a destination other than "that" and a permanent, a trailing clause.
 */
export const EFFECT_MOVE_COUNTERS_ONTO_THAT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['move'],
  cites: [
    'CR 122.5 (Counters)',
    'CR 122.1 (Counters)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'move a counter from ~ onto that creature',
    'move any number of counters from among creatures you control onto that creature',
    'move any number of counters from among permanents you control onto that permanent',
  ],
  rejects: [
    'move a +1/+1 counter from ~ onto that creature',
    'move two counters from ~ onto that creature',
    'move any number of counters from ~ onto that creature',
    'move a counter from among creatures you control onto that creature',
    'move any number of counters from among creature cards in your graveyard onto that creature',
    'move a counter from ~ onto target creature',
    'move a counter from ~ onto that creature and draw a card',
    'move a counter from ~ onto',
  ],
  parse: (ctx, pos) => {
    const head = spanned(
      sequence(
        literal('move '),
        choice(
          map(literal('a counter from ~'), (): IrNoun | null => null),
          map(
            sequence(literal('any number of counters from among '), counted(ID, true)),
            ([, group]): IrNoun => group,
          ),
        ),
        literal(' onto '),
      ),
    )(ctx, pos);
    if (!head.ok) return head;
    const [, from] = head.value.value;
    if (
      from !== null &&
      (from.filter.card === true || (from.filter.zone ?? 'battlefield') !== 'battlefield')
    ) {
      return fail(ctx, pos);
    }
    const to = operands(['noun.that-object'], ID)(ctx, head.pos);
    if (!to.ok) return to;
    const end = pattern(/(?=\.|$)/u)(ctx, to.pos);
    if (!end.ok) return end;
    const span = { start: pos, end: to.pos };
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'moveCountersOntoThat',
          from === null ? { to: to.value } : { from, to: to.value },
          span,
        ),
      ],
      pos: to.pos,
    };
  },
});

export const MOVE_COUNTERS_ONTO_THAT_EFFECT_RULES = [EFFECT_MOVE_COUNTERS_ONTO_THAT];
