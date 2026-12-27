/**
 * Player verbs said of a permanent after "that player" took it (Alexios, Deimos of Kosmos: "that player gains control of ~, untaps it, and puts a +1/+1 counter on it"; CR 701.26b,
 * 122.6, 608.2c): "untaps it" and "puts a +1/+1 counter on it", where "it" (or `~`) is the permanent the binding pass names. The player who does it changes nothing about what happens to
 * the permanent, so each is the plain `untap` or `addCounters` of the imperative. Only for one player named "that player". Not read: "you" (the imperative rules read "untap it"), another
 * object than `~` or "it", more than one counter.
 */

import type { Parser } from '../../combinators';
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrClause, IrCounterSpec, IrNoun } from '../../ir/types';
import { family, spanned } from '../registry';
import { makeClause } from './operands';

/** The shape of a player verb of `effect.player` (the same as its `Action`, which this file cannot import without a cycle). */
type Action = (subject: IrNoun, you: boolean, rule: string) => Parser<IrClause>;

const OBJECT = ['noun.self', 'noun.it'];

/** The name of a counter, as `effect.add-counters` reads it (`counters.ts` imports `effect.player`, so its pattern cannot be imported here without a cycle). */
const COUNTER_NAME = /[+-]\d+\/[+-]\d+|first strike|double strike|[a-z]+/i;

/** Only "that player": the one player a trigger or an earlier sentence named. */
function thatPlayer(subject: IrNoun, you: boolean): boolean {
  return !you && subject.det === 'anaphor' && subject.filter.raw.toLowerCase() === 'that player';
}

/** "untaps it" (CR 701.26b): the permanent becomes untapped. */
export const untapsItAction: Action = (subject, you, rule) =>
  !thatPlayer(subject, you)
    ? (ctx, pos) => fail(ctx, pos)
    : map(
        spanned(sequence(literal('untaps '), family<IrNoun>('noun', { only: OBJECT }))),
        ({ value, span }) => makeClause(rule, 'untap', { objects: value[1] }, span),
      );

/** "puts a +1/+1 counter on it" (CR 122.6): one counter of the kind named on the permanent. */
export const putsCounterOnItAction: Action = (subject, you, rule) =>
  !thatPlayer(subject, you)
    ? (ctx, pos) => fail(ctx, pos)
    : map(
        spanned(
          sequence(
            pattern(/puts an? /iu),
            spanned(pattern(COUNTER_NAME)),
            literal(' counter on '),
            family<IrNoun>('noun', { only: OBJECT }),
          ),
        ),
        ({ value, span }) => {
          const [, name, , objects] = value;
          const counter: IrCounterSpec = {
            kind: 'counterSpec',
            name: name.value[0].toLowerCase(),
            span: name.span,
            rule,
          };
          return makeClause(
            rule,
            'addCounters',
            {
              count: { kind: 'number', value: 1, span: name.span },
              counter,
              objects,
              // CR 122.6: "that player ... puts": the player of the trigger puts it, not the controller of the ability.
              thatPlayer: subject,
            },
            span,
          );
        },
      );
