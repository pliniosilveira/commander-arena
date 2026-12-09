/**
 * Replacement rule of the Teenage Mutant Ninja Turtles Commander deck (Raphael, the Muscle): "Double all damage that creatures you control with counters on
 * them would deal." (CR 614.1a: a replacement effect of the permanent; CR 120.3: the same creature deals the doubled damage; CR 122.1: counters of any kind).
 */
import { literal } from '../../combinators';
import type { IrAbility, IrClause, IrFilter } from '../../ir/types';
import { defineRule } from '../registry';
import { replacement } from './shared';

/**
 * `replacement.damage-double-counters`: "Double all damage that creatures you control with counters on them would deal." The engine's `damageDouble` of the creatures the
 * controller controls that have a counter of any kind, to any permanent or player (the controller's own included), combat or not. Not read: another controller, no counter
 * condition, a counter of a named kind, another multiplier, and a missing period.
 */
export const REPLACEMENT_DAMAGE_DOUBLE_COUNTERS = defineRule<IrAbility>({
  id: 'replacement.damage-double-counters',
  family: 'replacement',
  leading: ['double'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 120.3 (Damage)',
    'CR 122.1 (Counters)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: ['Double all damage that creatures you control with counters on them would deal.'],
  rejects: [
    'Double all damage that creatures you control with counters on them would deal',
    'Double all damage that creatures with counters on them would deal.',
    'Double all damage that creatures an opponent controls with counters on them would deal.',
    'Double all damage that creatures you control would deal.',
    'Double all damage that creatures you control with +1/+1 counters on them would deal.',
    'Triple all damage that creatures you control with counters on them would deal.',
    'Double all damage that creatures you control with counters on them would deal. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.damage-double-counters';
    const head = literal('double all damage that ')(ctx, pos);
    if (!head.ok) return head;
    const noun = literal('creatures you control with counters on them')(ctx, head.pos);
    if (!noun.ok) return noun;
    const tail = literal(' would deal.')(ctx, noun.pos);
    if (!tail.ok) return tail;
    const span = { start: pos, end: tail.pos };
    const nounSpan = { start: head.pos, end: noun.pos };
    const filter: IrFilter = {
      raw: 'creatures you control with counters on them',
      types: ['creature'],
      controller: 'you',
      hasCounter: true,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageDouble',
      args: {
        sources: {
          kind: 'noun',
          det: 'each',
          filter,
          upTo: false,
          plural: true,
          other: false,
          span: nounSpan,
          rule: id,
        },
        permanents: { kind: 'flag', value: true, span: nounSpan, rule: id },
      },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: tail.pos };
  },
});

export const DAMAGE_DOUBLE_COUNTERS_REPLACEMENT_RULES = [REPLACEMENT_DAMAGE_DOUBLE_COUNTERS];
