/**
 * Extra turns (CR 500.7): the bare imperative "Take an extra turn after this one." The same words said of a player ("target player takes an extra turn after this one") are an
 * action of `effect.player` (`rules/effect/player.ts`).
 */
import { fail, pattern } from '../../combinators';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';
import { impliedYou } from './player';

/**
 * `effect.take-extra-turn`: "Take an extra turn after this one." (CR 500.7: the turn is added directly after the current one). The engine's `extraTurn` for the controller.
 * "Take two extra turns after this one." (Teferi, Master of Time) says how many. Not read: a turn after another turn ("after your next turn"), a rider ("skip the untap step of that turn").
 */
export const EFFECT_TAKE_EXTRA_TURN = defineRule<Clauses>({
  id: 'effect.take-extra-turn',
  family: 'effect',
  leading: ['take'],
  cites: ['CR 500.7 (Turn Structure)'],
  examples: [
    'take an extra turn after this one',
    'Take an extra turn after this one',
    'take two extra turns after this one',
  ],
  rejects: [
    'take an extra turn',
    'take two extra turn after this one',
    'take an extra turns after this one',
    'take an extra turn after this one and draw a card',
    'take an extra turn after your next turn',
    'takes an extra turn after this one',
    'take an extra turn after this',
    'take an extra turn after this one. skip the untap step of that turn',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.take-extra-turn';
    const r = spanned(
      pattern(/take (?:an extra turn|(two|three) extra turns) after this one(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    // The sentence ends here: a rider about the turn is another effect the engine does not have.
    if (!/^(?:\.?\s*$|\.(?!\s*skip)|\s*$)/iu.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'extraTurn',
          {
            player: impliedYou(id, pos),
            ...(r.value.value[1] === undefined
              ? {}
              : {
                  count: {
                    kind: 'number' as const,
                    value: r.value.value[1].toLowerCase() === 'two' ? 2 : 3,
                    span: r.value.span,
                  },
                }),
          },
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const LOSE_AT_END = 'effect.extra-turn-lose-at-its-end';

/**
 * `effect.extra-turn-lose-at-its-end`: "Take an extra turn after this one. At the beginning of that turn's end step, you lose the game." (Final Fortune; CR 500.7, 603.7, 104.3e). The two
 * sentences are one instruction: the delayed triggered ability is about the turn the first creates. Not read: another step, another player, another thing that happens then.
 */
export const EFFECT_EXTRA_TURN_LOSE_AT_END = defineRule<Clauses>({
  id: LOSE_AT_END,
  family: 'effect',
  leading: ['take'],
  cites: ['CR 500.7 (Turn Structure)', 'CR 603.7 (Delayed Triggered Abilities)', 'CR 104.3e'],
  examples: [
    "take an extra turn after this one. At the beginning of that turn's end step, you lose the game",
    'Take an extra turn after this one. At the beginning of that turn’s end step, you lose the game',
  ],
  rejects: [
    'take an extra turn after this one',
    "take an extra turn after this one. At the beginning of that turn's upkeep, you lose the game",
    'take an extra turn after this one. At the beginning of the next end step, you lose the game',
    "take an extra turn after this one. At the beginning of that turn's end step, you draw a card",
    "take an extra turn after this one. At the beginning of that turn's end step, you lose the game and draw a card",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /take an extra turn after this one\. at the beginning of that turn['’]s end step, you lose the game(?![\p{L}\p{N}])(?! and\b)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(LOSE_AT_END, 'extraTurnThenLose', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/** Quiet: a line this rule does not read stops where it always did. */
export const EXTRA_TURN_EFFECT_RULES = [
  quietly(EFFECT_EXTRA_TURN_LOSE_AT_END),
  quietly(EFFECT_TAKE_EXTRA_TURN),
];
