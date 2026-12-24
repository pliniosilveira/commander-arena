/**
 * Effect rule of Mairsil, the Pretender: a card of your hand or graveyard is exiled with a counter on it.
 */
import { literal, pattern, sequence } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.exile-card-from-hand-or-graveyard-with-counter';

/**
 * `effect.exile-card-from-hand-or-graveyard-with-counter`: "exile an artifact or creature card from your hand or graveyard and put a cage counter on it" (Mairsil, the Pretender;
 * CR 608.2d, 406.3, 122.1: chosen as it resolves, not targeted). The words "you may" before it are the sentence's (the instruction is then optional as a whole). The engine's
 * `moveToZone` of a `choose` among the cards of both places into exile, then `addCounters` on what was moved. Not read: another card type, one place alone, another verb.
 */
export const EFFECT_EXILE_CARD_WITH_COUNTER = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 406.3 (Exile)', 'CR 122.1 (Counters)'],
  examples: [
    'exile an artifact or creature card from your hand or graveyard and put a cage counter on it',
  ],
  rejects: [
    'you may exile an artifact or creature card from your hand or graveyard and put a cage counter on it',
    'exile an artifact or creature card from your hand and put a cage counter on it',
    'exile a land card from your hand or graveyard and put a cage counter on it',
    'exile an artifact or creature card from your hand or graveyard',
    'exile an artifact or creature card from your hand or graveyard and put two cage counters on it',
    'exile an artifact or creature card from your hand or graveyard and put a cage counter on ~',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('exile ')),
      pattern(
        /an artifact or creature card from your hand or graveyard and put an? ([a-z]+) counter on it(?![\p{L}\p{N}])/u,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, tail] = r.value;
    const span = { start: pos, end: r.pos };
    const clause = makeClause(
      ID,
      'exileCardWithCounter',
      { counter: { kind: 'name', name: tail[1] ?? '', span, rule: ID } },
      span,
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

export const EXILE_CARD_WITH_COUNTER_EFFECT_RULES = [EFFECT_EXILE_CARD_WITH_COUNTER];
