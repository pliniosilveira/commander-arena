import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';

/** Only the end of the sentence may follow: nothing that adds an instruction the rule would not run. */
const MORE_AFTER = /^(?:,| and\b| then\b)/iu;

const ID = 'effect.choose-targets-return-with-counter-artifacts';

/**
 * `effect.choose-targets-return-with-counter-artifacts`: "choose up to three target creature cards with total mana value 8 or less in your graveyard. Return each of them to the
 * battlefield with a necrodermis counter on it. They're artifacts in addition to their other types." (The War in Heaven, chapter III; CR 115.1, 202.3, 122.6, 205.1b, 613.1d, 400.7):
 * the targets of one slot of up to a number of cards whose mana values add up to at most the limit, put onto the battlefield each with a counter of the kind, and what they are
 * from then on, with no end. The engine's `moveToZone` of the targets with `withCounters` and an additive `setTypes` of what was moved. The three sentences are kept together by
 * the segmenter. Not read: another counter count, another card type than artifact, another graveyard, "until end of turn", more after the third sentence.
 */
export const EFFECT_CHOOSE_TARGETS_RETURN_WITH_COUNTER_ARTIFACTS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 202.3 (Mana Value)',
    'CR 122.6 (Counters)',
    'CR 205.1b (Type Line)',
    'CR 613.1d (Interaction of Continuous Effects)',
  ],
  examples: [
    "choose up to three target creature cards with total mana value 8 or less in your graveyard. Return each of them to the battlefield with a necrodermis counter on it. They're artifacts in addition to their other types",
  ],
  rejects: [
    'choose up to three target creature cards with total mana value 8 or less in your graveyard',
    "choose up to three target creature cards in your graveyard. Return each of them to the battlefield with a necrodermis counter on it. They're artifacts in addition to their other types",
    "choose up to three target creature cards with total mana value 8 or less in your graveyard. Return each of them to the battlefield with two necrodermis counters on it. They're artifacts in addition to their other types",
    "choose up to three target creature cards with total mana value 8 or less in your graveyard. Return each of them to the battlefield with a necrodermis counter on it. They're enchantments in addition to their other types",
    "choose up to three target creature cards with total mana value 8 or less in your graveyard. Return each of them to the battlefield with a necrodermis counter on it. They're artifacts in addition to their other types, then draw a card",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('choose '),
      family<IrNoun>('noun', {
        only: ['noun.up-to-n-target-cards-in-your-graveyard-total-mana-value'],
      }),
      pattern(
        new RegExp(
          `\\. return each of them to the battlefield with an? ([a-z]+) counter on it\\. they['’]re artifacts in addition to their other types${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (MORE_AFTER.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const counter = r.value[2][1] ?? '';
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'returnTargetsWithCounterArtifacts',
          {
            targets: r.value[1],
            counter: { kind: 'name', name: counter.toLowerCase(), span, rule: ID },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});
