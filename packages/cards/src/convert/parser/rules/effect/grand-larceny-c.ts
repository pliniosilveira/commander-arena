/**
 * Effect rules of group C of the Grand Larceny deck (issue 119): "an opponent draws a card." (Baleful Mastery; CR 608.2d, 102.2, 121.1) and "At the beginning of your next first main
 * phase, add X mana in any combination of colors, where X is that spell's mana value." (Plasm Capture; CR 603.7, 106.1b, 202.3).
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrAmount, IrCost, IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/** The words of the number of cards drawn. */
const COUNTS: Readonly<Record<string, number>> = {
  a: 1,
  two: 2,
  three: 3,
  four: 4,
};

/**
 * `effect.an-opponent-draws`: "an opponent draws a card" (CR 608.2d: no target is chosen, so the controller of the spell or ability chooses the opponent as it resolves, as the Scryfall
 * ruling of Baleful Mastery says; CR 102.2: an opponent is a player of another team; CR 121.1: drawing a card). Two instructions: choose an opponent (the engine's `choosePlayer`, nothing
 * is asked when one opponent is left) and that player draws the cards. Not read: "target opponent", "each opponent", "an opponent draws" with another number, "an opponent may", "an
 * opponent of your choice", "an opponent discards", more words after it.
 */
export const EFFECT_AN_OPPONENT_DRAWS = defineRule<Clauses>({
  id: 'effect.an-opponent-draws',
  family: 'effect',
  leading: ['an'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 102.2 (Players)',
    'CR 121.1 (Drawing a Card)',
  ],
  examples: ['an opponent draws a card', 'an opponent draws two cards'],
  rejects: [
    'an opponent draws a card.',
    'an opponent draws',
    'an opponent draws cards',
    'an opponent draws a card and gains 2 life',
    'an opponent may draw a card',
    'an opponent draws five cards',
    'an opponent draws one card',
    'an opponent draws a cards',
    'an opponent discards a card',
    'a player draws a card',
    'target opponent draws a card',
    'each opponent draws a card',
    'an opponent draws two card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /an opponent draws (?:(a) card|(two|three|four) cards)(?![\p{L}\p{N}'’])(?!,| and\b| then\b)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'effect.an-opponent-draws';
    const count = COUNTS[(r.value[1] ?? r.value[2] ?? '').toLowerCase()];
    if (count === undefined) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const that: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'that player' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
      ref: 'chosen',
    };
    const amount: IrAmount = { kind: 'number', value: count, span };
    return {
      ok: true,
      value: [
        makeClause(id, 'chooseOpponent', {}, span),
        makeClause(id, 'draw', { player: that, amount }, span),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.delayed-mana-any-combination`: "at the beginning of your next first main phase, add X mana in any combination of colors, where X is that spell's mana value" (CR 603.7,
 * 603.7c: a delayed triggered ability of the controller, created as the spell resolves and about the spell the first sentence targeted, as it was; CR 500.1: the first main phase is the
 * precombat one; CR 106.1b: each mana is one of the five colors; CR 202.3: the mana value of the spell). The engine's delayed `addManaCombination` over the five colors. Not read: another
 * moment ("your next main phase", "the next first main phase"), a number or another way to say X, "colorless", a subset of the colors, "an opponent's", a spell that is not "that spell".
 */
export const EFFECT_DELAYED_MANA_ANY_COMBINATION = defineRule<Clauses>({
  id: 'effect.delayed-mana-any-combination',
  family: 'effect',
  leading: ['at'],
  cites: [
    'CR 603.7 (Handling Triggered Abilities)',
    'CR 603.7c (Handling Triggered Abilities)',
    'CR 500.1 (Beginning of Turn)',
    'CR 106.1b (Mana)',
    'CR 202.3 (Mana Value)',
  ],
  examples: [
    "at the beginning of your next first main phase, add X mana in any combination of colors, where X is that spell's mana value",
  ],
  rejects: [
    "at the beginning of your next main phase, add X mana in any combination of colors, where X is that spell's mana value",
    "at the beginning of the next first main phase, add X mana in any combination of colors, where X is that spell's mana value",
    'at the beginning of your next first main phase, add X mana in any combination of colors, where X is its mana value',
    "at the beginning of your next first main phase, add X mana in any combination of colors, where X is that spell's power",
    "at the beginning of your next first main phase, add X mana in any combination of {R} and/or {G}, where X is that spell's mana value",
    "at the beginning of your next first main phase, add X mana, where X is that spell's mana value",
    "at the beginning of your next first main phase, add X mana in any combination of colors, where X is that spell's mana value and draw a card",
    "add X mana in any combination of colors, where X is that spell's mana value",
  ],
  parse: (ctx, pos) => {
    const id = 'effect.delayed-mana-any-combination';
    const head = pattern(
      /at the beginning of your next first main phase, add X mana in any combination of colors, where X is /iu,
    )(ctx, pos);
    if (!head.ok) return head;
    const spellAt = pattern(/that spell['’]s mana value(?![\p{L}\p{N}'’])(?!,| and\b| then\b)/iu)(
      ctx,
      head.pos,
    );
    if (!spellAt.ok) return spellAt;
    const span = { start: pos, end: spellAt.pos };
    const spell: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'that spell' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: head.pos, end: head.pos + 'that spell'.length },
      rule: id,
    };
    return {
      ok: true,
      value: [makeClause(id, 'delayedManaCombination', { spell }, span)],
      pos: spellAt.pos,
    };
  },
});

/**
 * `effect.delayed-mana-value`: "at the beginning of your next main phase, add an amount of {C} equal to that spell's mana value" (Mana Drain; CR 603.7, 603.7c, 500.1, 202.3, 106.1b: a delayed
 * triggered ability of the controller, created as the spell resolves and about the spell the first sentence targeted, as it was). The engine's delayed `addMana` of fixed {C} a number
 * of times equal to the mana value of the target, fixed as the ability is created. Not read: another symbol, another moment ("your next first main phase", "the next main phase"),
 * another way to say the amount, a spell that is not "that spell", words after it.
 */
export const EFFECT_DELAYED_MANA_VALUE = defineRule<Clauses>({
  id: 'effect.delayed-mana-value',
  family: 'effect',
  leading: ['at'],
  cites: [
    'CR 603.7 (Handling Triggered Abilities)',
    'CR 603.7c (Handling Triggered Abilities)',
    'CR 500.1 (Beginning of Turn)',
    'CR 202.3 (Mana Value)',
    'CR 106.1b (Mana)',
  ],
  examples: [
    "at the beginning of your next main phase, add an amount of {C} equal to that spell's mana value",
  ],
  rejects: [
    "at the beginning of your next first main phase, add an amount of {C} equal to that spell's mana value",
    "at the beginning of the next main phase, add an amount of {C} equal to that spell's mana value",
    "at the beginning of your next main phase, add an amount of {G} equal to that spell's mana value",
    'at the beginning of your next main phase, add an amount of {C} equal to its mana value',
    "at the beginning of your next main phase, add an amount of {C} equal to that spell's power",
    "at the beginning of your next main phase, add an amount of {C} equal to that spell's mana value and draw a card",
    "add an amount of {C} equal to that spell's mana value",
  ],
  parse: (ctx, pos) => {
    const id = 'effect.delayed-mana-value';
    const head = pattern(
      /at the beginning of your next main phase, add an amount of \{C\} equal to /iu,
    )(ctx, pos);
    if (!head.ok) return head;
    const spellAt = pattern(/that spell['’]s mana value(?![\p{L}\p{N}'’])(?!,| and\b| then\b)/iu)(
      ctx,
      head.pos,
    );
    if (!spellAt.ok) return spellAt;
    const span = { start: pos, end: spellAt.pos };
    const spell: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'that spell' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: head.pos, end: head.pos + 'that spell'.length },
      rule: id,
    };
    return {
      ok: true,
      value: [makeClause(id, 'delayedManaValue', { spell }, span)],
      pos: spellAt.pos,
    };
  },
});

/**
 * `effect.delayed-pay-or-lose`: "at the beginning of your next upkeep, pay {3}{U}{U}. If you don't, you lose the game." (Pact of Negation; CR 603.7, 118.12a, 104.3a: a delayed triggered
 * ability of the controller, created as the spell resolves; at the upkeep they pay the mana or lose the game). Two sentences that `splitSentences` keeps together. The engine's
 * `delayedTrigger` of an `unlessPays` by the controller whose effect is `loseGame`. Not read: another moment, "the next upkeep", a cost that is not mana, "may", another consequence,
 * words after it.
 */
export const EFFECT_DELAYED_PAY_OR_LOSE = defineRule<Clauses>({
  id: 'effect.delayed-pay-or-lose',
  family: 'effect',
  leading: ['at'],
  cites: [
    'CR 603.7 (Handling Triggered Abilities)',
    'CR 118.12a (Costs)',
    'CR 104.3a (Ending the Game)',
    'CR 503.1 (Upkeep Step)',
  ],
  examples: [
    "at the beginning of your next upkeep, pay {3}{U}{U}. If you don't, you lose the game",
    'at the beginning of your next upkeep, pay {1}{B}. If you don’t, you lose the game',
  ],
  rejects: [
    "at the beginning of the next upkeep, pay {3}{U}{U}. If you don't, you lose the game",
    "at the beginning of your next upkeep, you may pay {3}{U}{U}. If you don't, you lose the game",
    "at the beginning of your next upkeep, pay {3}{U}{U}. If you don't, you lose 5 life",
    "at the beginning of your next upkeep, pay 3 life. If you don't, you lose the game",
    "at the beginning of your next upkeep, pay {3}{U}{U}. If they don't, you lose the game",
    "at the beginning of your next upkeep, pay {3}{U}{U}. If you don't, you lose the game and draw a card",
    "pay {3}{U}{U}. If you don't, you lose the game",
  ],
  parse: (ctx, pos) => {
    const id = 'effect.delayed-pay-or-lose';
    const r = spanned(
      sequence(
        pattern(/at the beginning of your next upkeep, pay /iu),
        family<IrCost>('cost', { only: ['cost.mana'] }),
        pattern(/\. if you don['’]t, you lose the game(?![\p{L}\p{N}])(?! and\b| then\b)/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value, span } = r.value;
    const [, cost] = value;
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'delayedPayOrLose',
          { cost: { kind: 'costList', costs: [cost], span, rule: id } },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const GRAND_LARCENY_C_EFFECT_RULES = [
  EFFECT_DELAYED_PAY_OR_LOSE,
  EFFECT_DELAYED_MANA_VALUE,
  EFFECT_AN_OPPONENT_DRAWS,
  EFFECT_DELAYED_MANA_ANY_COMBINATION,
];
