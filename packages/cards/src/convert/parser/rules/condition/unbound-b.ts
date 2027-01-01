/**
 * Condition of group B of the Eldrazi Unbound deck: "it targets a spell or ability that targets a creature you control with power 7 or greater" (Not of This World).
 */
import { fail, map, pattern, sequence } from '../../combinators';
import type { IrCondition, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { BOUNDARY, permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

const ID = 'condition.it-targets-spell-or-ability-targeting';

/**
 * `condition.it-targets-spell-or-ability-targeting`: "it targets a spell or ability that targets a creature you control with power 7 or greater" (CR 601.2c, 601.2f: the targets are chosen
 * before the cost is determined; CR 115.1: what a spell or ability on the stack targets). The spell the text belongs to has a chosen target that is a spell or ability on the stack, and that
 * object has a chosen target that is a permanent of this kind, the engine's `spellTargets` with a stack filter that carries `targetsObject`. Not read: a plural, "it targets a spell", the
 * object that targets a player or "you", "it doesn't target", "an ability" alone.
 */
export const CONDITION_IT_TARGETS_SPELL_OR_ABILITY_TARGETING = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['it'],
  cites: [
    'CR 601.2c (Casting Spells)',
    'CR 601.2f (Casting Spells)',
    'CR 115.1 (Targets)',
    'CR 405.1 (Stack)',
  ],
  examples: [
    'it targets a spell or ability that targets a creature you control with power 7 or greater',
    'it targets a spell or ability that targets a creature you control',
    'it targets a spell or ability that targets a creature',
  ],
  rejects: [
    'it targets a spell or ability that targets a creature you control with power 7 or greater.',
    'it targets a spell',
    'it targets a spell or ability',
    'it targets a spell or ability that targets you',
    'it targets spells or abilities that target a creature you control',
    "it doesn't target a spell or ability that targets a creature you control",
    'it targets an ability that targets a creature you control',
    'it targets a creature you control',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/it targets a spell or ability that targets an? /iu),
      spanned(map(permanentPhrase(false, 'all'), withoutZone)),
    )(ctx, pos);
    if (!r.ok) return r;
    const phrase = r.value[1];
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        zone: 'stack',
        raw: ctx.text.slice(pos, r.pos).toLowerCase(),
        targets: phrase.value,
      },
      upTo: false,
      plural: false,
      other: false,
      span: phrase.span,
      rule: ID,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'spellTargets', noun },
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.you-have-fewer-than-cards-in-hand`: "you have fewer than seven cards in hand" (Kozilek, the Great Distortion; CR 402.1: the hand is where a player holds the cards they have drawn;
 * CR 603.4: the intervening "if" of a cast trigger is read as the spell is cast and again as the ability resolves). The number of cards in the controller's own hand is below a number: the
 * engine's `amountIs` of a `countOf` cards in your hand, at most one less than the number. The number is kept (`fewerThan`) for "equal to the difference" after it. Not read: another player,
 * "or fewer", "more than", a missing "in hand", "in your hand", a number below one, a bare "fewer".
 */
export const CONDITION_YOU_HAVE_FEWER_THAN_CARDS_IN_HAND = defineRule<IrCondition>({
  id: 'condition.you-have-fewer-than-cards-in-hand',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 402.1 (Hand)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'you have fewer than seven cards in hand',
    'you have fewer than 7 cards in hand',
    'you have fewer than three cards in hand',
  ],
  rejects: [
    'you have fewer than seven cards',
    'you have fewer than seven cards in your hand',
    'you have fewer than seven cards in hand.',
    'you have fewer cards in hand',
    'you have fewer than one cards in hand',
    'you have fewer than zero cards in hand',
    'you have seven or fewer cards in hand',
    'you have more than seven cards in hand',
    'an opponent has fewer than seven cards in hand',
    'you control fewer than seven cards in hand',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/you have fewer than /iu),
      quantity,
      pattern(new RegExp(` cards in hand${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const limit = r.value[1];
    if (limit < 2) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'amountIs',
          amount: {
            kind: 'countOf',
            of: {
              kind: 'noun',
              det: 'each',
              filter: {
                zone: 'hand',
                controller: 'you',
                card: true,
                raw: ctx.text.slice(pos, r.pos),
              },
              upTo: false,
              plural: true,
              other: false,
              span,
              rule: 'condition.you-have-fewer-than-cards-in-hand',
            },
            span,
          },
          compare: { cmp: 'atMost', value: limit - 1 },
          fewerThan: limit,
        },
        span,
        rule: 'condition.you-have-fewer-than-cards-in-hand',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.colorless-mana-spent-at-least`: "at least three colorless mana was spent to cast ~" (Desecrate Reality; CR 106.1, 601.2h: the mana paid for the spell's cost, colorless when it
 * was produced as {C}; CR 608.2c: read as the effect resolves). "~" is the spell the text belongs to. The engine's `colorlessManaSpentAtLeast`. Not read: "at most", the plural verb, a color,
 * another spell ("it", "that spell"), a count below one, "at least {C}{C}{C} was spent", "three or more".
 */
export const CONDITION_COLORLESS_MANA_SPENT_AT_LEAST = defineRule<IrCondition>({
  id: 'condition.colorless-mana-spent-at-least',
  family: 'condition',
  leading: ['at'],
  cites: [
    'CR 106.1 (Color)',
    'CR 601.2h (Casting Spells)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'at least three colorless mana was spent to cast ~',
    'at least 3 colorless mana was spent to cast ~',
    'at least two colorless mana was spent to cast ~',
  ],
  rejects: [
    'at least three colorless mana was spent to cast ~.',
    'at most three colorless mana was spent to cast ~',
    'at least three colorless mana were spent to cast ~',
    'at least three mana was spent to cast ~',
    'at least three red mana was spent to cast ~',
    'at least three colorless mana was spent to cast it',
    'at least three colorless mana was spent to cast that spell',
    'at least zero colorless mana was spent to cast ~',
    'at least {C}{C}{C} was spent to cast ~',
    'three or more colorless mana was spent to cast ~',
  ],
  parse: (ctx, pos) => {
    const lead = pattern(/at least (?=\S+ colorless mana was spent to cast ~(?![\p{L}\p{N}]))/iu)(
      ctx,
      pos,
    );
    if (!lead.ok) return lead;
    const r = sequence(
      quantity,
      pattern(new RegExp(` colorless mana was spent to cast ~${BOUNDARY}`, 'iu')),
    )(ctx, lead.pos);
    if (!r.ok) return r;
    if (r.value[0] < 1) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'colorlessManaSpentAtLeast', count: r.value[0] },
        span: { start: pos, end: r.pos },
        rule: 'condition.colorless-mana-spent-at-least',
      },
      pos: r.pos,
    };
  },
});

const COLOR_WORDS = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' } as const;

/**
 * `condition.color-mana-spent-at-least`: "at least three red mana was spent to cast ~" (Adamant: Slaying Fire, Embereth Paladin; CR 106.1, 601.2h: the mana paid for the spell's cost, of the
 * color it was produced with; CR 608.2c: read as the effect resolves; CR 400.7d for the permanent a creature spell becomes). "~" is the spell the text belongs to. The engine's
 * `colorManaSpentAtLeast`. Not read: "at most", the plural verb, colorless, a color that is none of the five, another spell ("it", "that spell"), a count below one, a symbol
 * ("at least {R}{R}{R} was spent"), "three or more".
 */
export const CONDITION_COLOR_MANA_SPENT_AT_LEAST = defineRule<IrCondition>({
  id: 'condition.color-mana-spent-at-least',
  family: 'condition',
  leading: ['at'],
  cites: [
    'CR 106.1 (Color)',
    'CR 601.2h (Casting Spells)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 400.7d (General)',
  ],
  examples: [
    'at least three red mana was spent to cast ~',
    'at least 3 white mana was spent to cast ~',
    'at least seven red mana was spent to cast ~',
    'at least two blue mana was spent to cast ~',
  ],
  rejects: [
    'at least three red mana was spent to cast ~.',
    'at most three red mana was spent to cast ~',
    'at least three red mana were spent to cast ~',
    'at least three colorless mana was spent to cast ~',
    'at least three mana was spent to cast ~',
    'at least three purple mana was spent to cast ~',
    'at least three red mana was spent to cast it',
    'at least three red mana was spent to cast that spell',
    'at least zero red mana was spent to cast ~',
    'at least {R}{R}{R} was spent to cast ~',
    'three or more red mana was spent to cast ~',
  ],
  parse: (ctx, pos) => {
    const lead = pattern(
      /at least (?=\S+ (?:white|blue|black|red|green) mana was spent to cast ~(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!lead.ok) return lead;
    const r = sequence(
      quantity,
      pattern(
        new RegExp(` (white|blue|black|red|green) mana was spent to cast ~${BOUNDARY}`, 'iu'),
      ),
    )(ctx, lead.pos);
    if (!r.ok) return r;
    const color = COLOR_WORDS[(r.value[1][1] ?? '').toLowerCase() as keyof typeof COLOR_WORDS];
    if (r.value[0] < 1 || color === undefined) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'colorManaSpentAtLeast', color, count: r.value[0] },
        span: { start: pos, end: r.pos },
        rule: 'condition.color-mana-spent-at-least',
      },
      pos: r.pos,
    };
  },
});

export const UNBOUND_B_CONDITION_RULES = [
  CONDITION_COLORLESS_MANA_SPENT_AT_LEAST,
  CONDITION_COLOR_MANA_SPENT_AT_LEAST,
  CONDITION_IT_TARGETS_SPELL_OR_ABILITY_TARGETING,
  CONDITION_YOU_HAVE_FEWER_THAN_CARDS_IN_HAND,
];
