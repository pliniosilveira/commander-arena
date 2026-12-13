/**
 * Static rule of the Tyranid Swarm deck (Hierophant Bio-Titan): an additional cost of a spell that removes counters and lowers its cost, stated in two sentences (CR 118.8, 601.2b, 601.2f,
 * 122.1).
 */
import { fail, literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule } from '../registry';
import { selfNoun, statement } from './cost';

/**
 * `static.additional-cost-remove-counters`: "As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures you control. ~ costs {2} less to cast for
 * each counter removed this way." (Hierophant Bio-Titan; CR 118.8, 601.2b, 601.2f, 122.1: the optional additional cost of removing any number of counters from the permanents the player
 * controls, each taking generic mana off the total cost). Two sentences read as one statement: the second is about the first. The face's additional cost. Not read: one sentence without
 * the other, a fixed number of counters, "up to", counters of no kind, a permanent an opponent controls, colored mana less, "more", a reduction that is not for each counter removed.
 */
export const STATIC_ADDITIONAL_COST_REMOVE_COUNTERS = defineRule<IrStatic>({
  id: 'static.additional-cost-remove-counters',
  family: 'static',
  leading: ['as'],
  cites: [
    'CR 118.8 (Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 601.2f (Casting Spells)',
    'CR 122.1 (Counters)',
  ],
  examples: [
    'As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures you control. ~ costs {2} less to cast for each counter removed this way.',
    'As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures you control. ~ costs {1} less to cast for each counter removed this way.',
  ],
  rejects: [
    'As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures you control.',
    'As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures you control. ~ costs {2} less to cast for each counter removed this way',
    'As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures you control. ~ costs {2} less to cast.',
    'As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures you control. ~ costs {2} more to cast for each counter removed this way.',
    'As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures you control. ~ costs {G} less to cast for each counter removed this way.',
    'As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures you control. ~ costs {0} less to cast for each counter removed this way.',
    'As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures your opponents control. ~ costs {2} less to cast for each counter removed this way.',
    'As an additional cost to cast ~, you may remove any number of counters from among creatures you control. ~ costs {2} less to cast for each counter removed this way.',
    'As an additional cost to cast ~, you may remove two +1/+1 counters from among creatures you control. ~ costs {2} less to cast for each counter removed this way.',
    'As an additional cost to cast ~, remove any number of +1/+1 counters from among creatures you control. ~ costs {2} less to cast for each counter removed this way.',
    'As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures you control. ~ costs {2} less to cast for each counter removed this way and draw a card.',
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /as an additional cost to cast ~, you may remove any number of ([+-]\d+\/[+-]\d+|[a-z]+) counters from among /iu,
    )(ctx, pos);
    if (!head.ok) return head;
    const phrase = satisfy(
      permanentPhrase(true, 'all'),
      (filter) => filter.controller === 'you' && filter.anyOf === undefined,
    )(ctx, head.pos);
    if (!phrase.ok) return phrase;
    const tail = sequence(
      literal('. ~ costs '),
      pattern(/\{([1-9]\d*)\}(?![\p{L}\p{N}{])/u),
      literal(' less to cast for each counter removed this way.'),
    )(ctx, phrase.pos);
    if (!tail.ok) return tail;
    const reduction = Number(tail.value[1][1]);
    if (!Number.isSafeInteger(reduction)) return fail(ctx, pos);
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: withoutZone(phrase.value),
      upTo: false,
      plural: true,
      other: false,
      span: { start: head.pos, end: phrase.pos },
      rule: 'static.additional-cost-remove-counters',
    };
    const castAt = pos + 'as an additional cost to cast '.length;
    return {
      ok: true,
      value: statement(
        'static.additional-cost-remove-counters',
        selfNoun('static.additional-cost-remove-counters', castAt),
        {
          kind: 'optionalRemoveCountersReduction',
          counter: (head.value[1] ?? '').toLowerCase(),
          what: noun,
          reduction,
        },
        pos,
        tail.pos,
      ),
      pos: tail.pos,
    };
  },
});

export const COST_REMOVE_COUNTERS_STATIC_RULES = [STATIC_ADDITIONAL_COST_REMOVE_COUNTERS];
