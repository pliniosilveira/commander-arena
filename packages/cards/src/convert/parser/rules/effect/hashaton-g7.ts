/**
 * Effect rules of group 7 of the Hashaton deck (issue 31, D-356 to D-1139): "there is an additional beginning phase after this phase" (Sphinx of the Second Sun), and of the
 * Obeka deck (issue 1130): "you get that many additional upkeep steps after this phase" (Obeka, Splitter of Seconds).
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.extra-beginning-phase`: "there is an additional beginning phase after this phase" (CR 500.8, 500.10, 500.1, 502-504; D-356): when the phase that is going on
 * is over, a whole beginning phase follows it, with its untap, upkeep and draw steps (the parenthesis of the card, "The beginning phase includes the untap, upkeep, and
 * draw steps", is reminder text). The same words as `effect.extra-combat-after` for another kind of phase. The engine only runs it where it knows which phase that is
 * (`validateCard`: an ability of the beginning of the postcombat main phase). Only one phase, after "this phase", with nothing joined to it.
 */
export const EFFECT_EXTRA_BEGINNING_PHASE = defineRule<Clauses>({
  id: 'effect.extra-beginning-phase',
  family: 'effect',
  leading: ["there's", 'there’s', 'there'],
  cites: [
    'CR 500.8 (General)',
    'CR 500.10 (General)',
    'CR 500.1 (General)',
    'CR 502.1 (Untap Step)',
  ],
  examples: [
    'there is an additional beginning phase after this phase',
    "there's an additional beginning phase after this phase",
    'there’s an additional beginning phase after this phase',
  ],
  rejects: [
    'there is an additional beginning phase',
    'there is an additional beginning phase after this turn',
    'there is an additional beginning phase after that phase',
    'there is an additional beginning phase after this phase and draw a card',
    'there is an additional beginning phase after this phase, then draw a card',
    'there are two additional beginning phases after this phase',
    'there is an additional upkeep step after this phase',
    'there is an additional ending phase after this phase',
    'there is another beginning phase after this phase',
    'there is an additional beginning phase after this phase.',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /there(?:['’]s| is) an additional beginning phase after this phase(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.extra-beginning-phase', 'extraBeginningPhase', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

const UPKEEP_COUNTS: Readonly<Record<string, number>> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
};

/**
 * `effect.extra-upkeep-steps`: "you get that many additional upkeep steps after this phase", "you get an additional upkeep step after this phase" (CR 500.10, 500.10a, 500.11, 500.8):
 * an upkeep step can only be part of a beginning phase, so each one is a beginning phase added after this phase in which only the upkeep step happens. "That many" is read as the
 * amount of the event that caused the trigger (the combat damage dealt, `eventAmountThatMany`); the engine runs it only in a triggered ability of combat damage (`validateCard`).
 * Not read: another step, another phase than "this phase", anything joined to it.
 */
export const EFFECT_EXTRA_UPKEEP_STEPS = defineRule<Clauses>({
  id: 'effect.extra-upkeep-steps',
  family: 'effect',
  leading: ['you'],
  cites: ['CR 500.10 (General)', 'CR 500.11 (General)', 'CR 500.8 (General)'],
  examples: [
    'you get that many additional upkeep steps after this phase',
    'you get an additional upkeep step after this phase',
    'you get two additional upkeep steps after this phase',
  ],
  rejects: [
    'you get that many additional upkeep steps',
    'you get that many additional upkeep steps after this turn',
    'you get that many additional draw steps after this phase',
    'you get an additional upkeep steps after this phase',
    'you get two additional upkeep step after this phase',
    'you get that many additional upkeep steps after this phase and draw a card',
    'you get that many additional upkeep steps after this phase, then draw a card',
    'you get an additional beginning phase after this phase',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /you get (?:(an) additional upkeep step|(that many|two|three|four|five) additional upkeep steps) after this phase(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const m = /you get (?:(an) additional|(\S+(?: many)?) additional)/iu.exec(
      ctx.text.slice(r.value.span.start, r.value.span.end),
    );
    const word = (m?.[2] ?? '').toLowerCase();
    const span = r.value.span;
    const count: IrAmount | null =
      m?.[1] !== undefined
        ? null
        : word === 'that many'
          ? { kind: 'thisWay', what: 'sacrificed', words: [], thatMany: true, span }
          : { kind: 'number', value: UPKEEP_COUNTS[word] ?? 1, span };
    return {
      ok: true,
      value: [
        makeClause(
          'effect.extra-upkeep-steps',
          'extraUpkeepSteps',
          count === null ? {} : { count },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const HASHATON_G7_EFFECT_RULES = [
  EFFECT_EXTRA_BEGINNING_PHASE,
  EFFECT_EXTRA_UPKEEP_STEPS,
].map(quietly);
