/**
 * Effect rule of the cards that give the instants and sorceries of a graveyard flashback with the cost equal to their mana cost: "Each instant and sorcery card in your graveyard gains
 * flashback until end of turn. The flashback cost is equal to its mana cost." (CR 702.34a, 118.9, 611.2a, 611.2c). The engine runs `gainFlashbackFromManaCost`
 * (`rules/flashback-grant.ts`); what can be lowered is the lowering's business (`lower/jeskai-flashback.ts`).
 */
import {
  fail,
  literal,
  optional,
  type Parser,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrAmount, IrCost, IrFilter, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { BOUNDARY, CARD_TYPES, typeChoice } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, single } from './operands';

/**
 * "instant and sorcery card(s) in your graveyard": the card types a flashback card is (CR 702.34a: only an instant or a sorcery can be cast with flashback), joined by "and" (no "or", no
 * other quality), as the noun of the cards of a graveyard that is given flashback. Only the two, in either order. The filter names the cards by what they are: no zone and no controller (the
 * words "in your graveyard" are read by the caller, and the engine's grant is about the graveyard of its controller). `raw` is the text read.
 */
export const FLASHBACK_CARDS: Parser<IrNoun> = (ctx, pos) => {
  const r = sequence(
    typeChoice(CARD_TYPES, false, 'and'),
    pattern(new RegExp(` cards? in your graveyard${BOUNDARY}`, 'iu')),
  )(ctx, pos);
  if (!r.ok) return r;
  const [types] = r.value;
  if (types.length !== 2 || !types.includes('instant') || !types.includes('sorcery')) {
    return fail(ctx, pos);
  }
  const span = { start: pos, end: r.pos };
  const raw = ctx.text.slice(pos, r.pos);
  const filter: IrFilter = {
    anyOf: types.map((t): IrFilter => ({ types: [t], raw: t })),
    card: true,
    raw,
  };
  return {
    ok: true,
    value: {
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: 'effect.gain-flashback-from-mana-cost',
    },
    pos: r.pos,
  };
};

const RULE = 'effect.gain-flashback-from-mana-cost';

/**
 * `effect.gain-flashback-from-mana-cost`: "each instant and sorcery card in your graveyard gains flashback until end of turn. the flashback cost is equal to its mana cost" (CR 702.34a:
 * flashback, cast from the graveyard and exiled as it leaves the stack; CR 118.9: the flashback cost is an alternative cost, here the mana cost; CR 611.2a, 611.2c: the effect lasts until end
 * of turn and affects the cards in the graveyard as it resolves). The two sentences are one instruction (the segmenter joins them); the second says what the first gives. The engine's
 * `gainFlashbackFromManaCost`. Not read: another graveyard, another cost, a duration other than the turn, another kind of card, "target", the first sentence alone (its cost would be missing).
 */
export const EFFECT_GAIN_FLASHBACK_FROM_MANA_COST = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 702.34a (Flashback)',
    'CR 118.9 (Alternative Costs)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    'each instant and sorcery card in your graveyard gains flashback until end of turn. the flashback cost is equal to its mana cost',
    'Each instant and sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost',
    'each sorcery and instant card in your graveyard gains flashback until end of turn. the flashback cost is equal to its mana cost',
  ],
  rejects: [
    'each instant card in your graveyard gains flashback until end of turn. the flashback cost is equal to its mana cost',
    'each instant and sorcery card in your graveyard gains flashback until end of turn',
    'each instant and sorcery card in your graveyard gains flashback until end of turn. the flashback cost is equal to its mana cost, then draw a card',
    'each instant and sorcery card in your graveyard gains flashback until end of turn. the flashback cost is equal to its converted mana cost',
    'each instant and sorcery card in your graveyard gains flashback. the flashback cost is equal to its mana cost',
    'each instant and sorcery card in a graveyard gains flashback until end of turn. the flashback cost is equal to its mana cost',
    'each creature card in your graveyard gains flashback until end of turn. the flashback cost is equal to its mana cost',
    'each instant or sorcery card in your graveyard gains flashback until end of turn. the flashback cost is equal to its mana cost',
    'target instant card in your graveyard gains flashback until end of turn. the flashback cost is equal to its mana cost',
    'each instant and sorcery card in your graveyard gains flashback until end of turn. the flashback cost is equal to {2}',
    'each instant and sorcery card in your graveyard gains flashback until your next turn. the flashback cost is equal to its mana cost',
    'each instant and instant card in your graveyard gains flashback until end of turn. the flashback cost is equal to its mana cost',
  ],
  parse: single(
    RULE,
    sequence(
      literal('each '),
      FLASHBACK_CARDS,
      pattern(
        new RegExp(
          ` gains flashback until end of turn\\. the flashback cost is equal to its mana cost${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    ),
    ([, cards]) => ({ verb: 'gainFlashbackFromManaCost', args: { cards } }),
  ),
});

const JUMP_START_RULE = 'effect.gain-jump-start';
const MANA = family<IrCost>('cost', { only: ['cost.mana'] });

/**
 * `effect.gain-jump-start`: "target instant or sorcery card in your graveyard gains jump-start until end of turn" (Filigree Racer; CR 702.133a: jump-start, cast from the graveyard by
 * discarding a card in addition to its other costs, exiled as it leaves the stack; CR 611.2a: until end of turn). The card is one target of the controller's own graveyard
 * (`noun.target-cards-in-your-graveyard`). The engine's `gainJumpStart`. Not read: several cards, another graveyard, "each", another duration, another keyword.
 */
export const EFFECT_GAIN_JUMP_START = defineRule<Clauses>({
  id: JUMP_START_RULE,
  family: 'effect',
  leading: ['target'],
  cites: ['CR 702.133a (Jump-Start)', 'CR 611.2a (Continuous Effects)', 'CR 115.1 (Targets)'],
  examples: [
    'target instant or sorcery card in your graveyard gains jump-start until end of turn',
    'target instant card in your graveyard gains jump-start until end of turn',
  ],
  rejects: [
    'target instant or sorcery card in your graveyard gains jump-start',
    'target instant or sorcery card in your graveyard gains jump-start until your next turn',
    'target instant or sorcery card in a graveyard gains jump-start until end of turn',
    'two target instant cards in your graveyard gain jump-start until end of turn',
    'target instant or sorcery card in your graveyard gains flashback until end of turn',
    'target creature gains jump-start until end of turn',
    'each instant card in your graveyard gains jump-start until end of turn',
  ],
  parse: single(
    JUMP_START_RULE,
    sequence(
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-cards-in-your-graveyard'] }),
        (n) => !n.plural && !n.upTo,
      ),
      pattern(new RegExp(` gains jump-start until end of turn${BOUNDARY}`, 'iu')),
    ),
    ([cards]) => ({ verb: 'gainJumpStart', args: { objects: cards } }),
  ),
});

const FLASHBACK_TARGET_RULE = 'effect.gain-flashback-to-target';

/**
 * `effect.gain-flashback-to-target`: "target instant or sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost." (Judith's deck, issue 948;
 * CR 702.34a: flashback, cast from the graveyard for its flashback cost and exiled as it leaves the stack; CR 118.9: the cost is the mana cost; CR 611.2a: until end of turn). The two sentences
 * are one instruction (the segmenter joins them); the card is one target of the controller's own graveyard (`noun.target-cards-in-your-graveyard`). The engine's
 * `gainFlashbackToTarget`. Not read: several cards, another graveyard, "each" (`effect.gain-flashback-from-mana-cost`), another duration, another cost, the first sentence alone.
 */
export const EFFECT_GAIN_FLASHBACK_TO_TARGET = defineRule<Clauses>({
  id: FLASHBACK_TARGET_RULE,
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 702.34a (Flashback)',
    'CR 118.9 (Alternative Costs)',
    'CR 611.2a (Continuous Effects)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    'target instant or sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost',
    'target instant card in your graveyard gains flashback until end of turn. the flashback cost is equal to its mana cost',
  ],
  rejects: [
    'target instant or sorcery card in your graveyard gains flashback until end of turn',
    'target instant or sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost, then draw a card',
    'target instant or sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its converted mana cost',
    'target instant or sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to {2}',
    'target instant or sorcery card in a graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost',
    'target instant or sorcery card in your graveyard gains flashback until your next turn. The flashback cost is equal to its mana cost',
    'two target instant cards in your graveyard gain flashback until end of turn. The flashback cost is equal to its mana cost',
    'each instant card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost',
  ],
  parse: single(
    FLASHBACK_TARGET_RULE,
    sequence(
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-cards-in-your-graveyard'] }),
        (n) => !n.plural && !n.upTo,
      ),
      pattern(
        new RegExp(
          ` gains flashback until end of turn\\. the flashback cost is equal to its mana cost${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    ),
    ([cards]) => ({ verb: 'gainFlashbackToTarget', args: { objects: cards } }),
  ),
});

const FLASHBACK_NAMED_RULE = 'effect.gain-flashback-named-cost';

/**
 * `effect.gain-flashback-named-cost`: "target instant or sorcery card in your graveyard gains flashback {2}{R}{G} until end of turn" (The Fugitive Doctor; CR 702.34a, 611.2a):
 * the flashback cost is the one named. Not read: "gains flashback until end of turn" (the mana cost, `effect.gain-flashback-to-target`), another graveyard, several cards, an {X}.
 */
export const EFFECT_GAIN_FLASHBACK_NAMED_COST = defineRule<Clauses>({
  id: FLASHBACK_NAMED_RULE,
  family: 'effect',
  leading: ['target'],
  cites: ['CR 702.34a (Flashback)', 'CR 611.2a (Continuous Effects)', 'CR 115.1 (Targets)'],
  examples: [
    'target instant or sorcery card in your graveyard gains flashback {2}{R}{G} until end of turn',
    'target instant card in your graveyard gains flashback {1}{U} until end of turn',
  ],
  rejects: [
    'target instant or sorcery card in your graveyard gains flashback {2}{R}{G}',
    'target instant or sorcery card in a graveyard gains flashback {2}{R}{G} until end of turn',
    'two target instant cards in your graveyard gain flashback {2}{R}{G} until end of turn',
    'target instant or sorcery card in your graveyard gains flashback until end of turn',
    'target instant or sorcery card in your graveyard gains flashback {X}{R} until end of turn',
    'target instant or sorcery card in your graveyard gains flashback {2}{R}{G} until your next turn',
  ],
  parse: single(
    FLASHBACK_NAMED_RULE,
    sequence(
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-cards-in-your-graveyard'] }),
        (n) => !n.plural && !n.upTo,
      ),
      literal(' gains flashback '),
      spanned(MANA),
      pattern(new RegExp(` until end of turn${BOUNDARY}`, 'iu')),
    ),
    ([cards, , cost]) => ({
      verb: 'gainFlashbackToTarget',
      args: {
        objects: cards,
        cost: {
          kind: 'costList',
          costs: [cost.value],
          span: cost.span,
          rule: FLASHBACK_NAMED_RULE,
        },
      },
    }),
  ),
});

const ESCAPE_RULE = 'effect.gain-escape-from-mana-cost';

/**
 * `effect.gain-escape-from-mana-cost`: "target creature card in your graveyard that's an artifact or that has mana value 3 or less gains escape until end of turn. The escape cost is equal to its
 * mana cost plus exile two other cards from your graveyard." (Desdemona, Freedom's Edge; CR 702.138a: escape, cast from the graveyard for its cost, exiling other cards of it; CR 118.9;
 * CR 611.2a: until end of turn). The two sentences are one instruction (the segmenter joins them). The target is a card of one type of the controller's graveyard that is an artifact or has a
 * mana value of at most a number; the engine's `gainEscapeFromManaCost`. Not read: another graveyard, another duration, another cost, another quality of the card, "each", no cards exiled.
 */
export const EFFECT_GAIN_ESCAPE_FROM_MANA_COST = defineRule<Clauses>({
  id: ESCAPE_RULE,
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 702.138a (Escape)',
    'CR 118.9 (Alternative Costs)',
    'CR 611.2a (Continuous Effects)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    // Confession Dial: any quality the noun reads, with no "that's" tail.
    'target legendary creature card in your graveyard gains escape until end of turn. The escape cost is equal to its mana cost plus exile three other cards from your graveyard',
    "target creature card in your graveyard that's an artifact or that has mana value 3 or less gains escape until end of turn. The escape cost is equal to its mana cost plus exile two other cards from your graveyard",
    "target creature card in your graveyard that's an artifact or that has mana value 2 or less gains escape until end of turn. The escape cost is equal to its mana cost plus exile three other cards from your graveyard",
  ],
  rejects: [
    "target creature card in your graveyard that's an artifact or that has mana value 3 or less gains escape until end of turn.",
    "target creature card in your graveyard that's an artifact or that has mana value 3 or less gains escape until end of turn. The escape cost is equal to its mana cost plus exile two other cards from your graveyard. Draw a card.",
    "target creature card in your graveyard that's an artifact or that has mana value 3 or less gains escape until end of turn. The escape cost is equal to its mana cost plus exile two other cards from a graveyard",
    "target creature card in your graveyard that's an artifact or that has mana value 3 or less gains escape until your next turn. The escape cost is equal to its mana cost plus exile two other cards from your graveyard",
    "target creature card in your graveyard that's an artifact or that has mana value 3 or less gains escape until end of turn. The escape cost is equal to its mana cost plus exile zero other cards from your graveyard",
    "target creature card in your graveyard that's an artifact gains escape until end of turn. The escape cost is equal to its mana cost plus exile two other cards from your graveyard",
    "target creature card in a graveyard that's an artifact or that has mana value 3 or less gains escape until end of turn. The escape cost is equal to its mana cost plus exile two other cards from your graveyard.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-cards-in-your-graveyard'] }),
        (n) => !n.plural && !n.upTo,
      ),
      optional(
        sequence(
          pattern(/ that['’]s an artifact or that has mana value /iu),
          spanned(satisfy(quantity, (n) => n >= 0)),
          pattern(/ or less(?= gains escape)/iu),
        ),
        null,
      ),
      pattern(
        / gains escape until end of turn\. the escape cost is equal to its mana cost plus exile /iu,
      ),
      spanned(satisfy(quantity, (n) => n >= 1 && n <= 100)),
      pattern(
        new RegExp(` other cards? from your graveyard${BOUNDARY}(?!,| and\\b| then\\b)`, 'iu'),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [noun, qualifier, , exile] = r.value;
    const span = { start: pos, end: r.pos };
    const filter: IrFilter =
      qualifier === null || qualifier === undefined
        ? noun.filter
        : {
            ...noun.filter,
            anyOf: [
              { types: ['artifact'], raw: 'artifact' },
              { manaValue: { cmp: 'atMost', value: qualifier[1].value }, raw: 'mana value' },
            ],
          };
    const count: IrAmount = { kind: 'number', value: exile.value, span: exile.span };
    return {
      ok: true,
      value: [
        {
          kind: 'clause',
          verb: 'gainEscapeFromManaCost',
          args: { objects: { ...noun, filter }, exile: count },
          optional: false,
          span,
          rule: ESCAPE_RULE,
        },
      ],
      pos: r.pos,
    };
  },
});

/** Quiet: it starts like "each ...", and must leave the diagnostics of the lines it does not read where they were. */
const UNEARTH_RULE = 'effect.gain-unearth-graveyard-cards';

/**
 * `effect.gain-unearth-graveyard-cards`: "each artifact creature card in your graveyard gains unearth {3} until end of turn" (Ghost Ark; CR 702.84a: unearth, return the card to the
 * battlefield for its cost, with haste, and exile it at the end of the turn; CR 611.2a, 611.2c: until end of turn, the cards fixed as the effect resolves). A generic mana cost only. The engine's
 * `gainUnearth`. Not read: another graveyard, "target", another duration, a cost with a colour, another keyword, a second instruction.
 */
export const EFFECT_GAIN_UNEARTH_GRAVEYARD_CARDS = defineRule<Clauses>({
  id: UNEARTH_RULE,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 702.84a (Unearth)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    'each artifact creature card in your graveyard gains unearth {3} until end of turn',
    'each artifact creature card in your graveyard gains unearth {2} until end of turn',
  ],
  rejects: [
    'each artifact creature card in a graveyard gains unearth {3} until end of turn',
    'each artifact creature card in your graveyard gains unearth {3}',
    'each artifact creature card in your graveyard gains unearth {3} until your next turn',
    'each artifact creature card in your graveyard gains unearth {R} until end of turn',
    'each creature card in your graveyard gains unearth {3} until end of turn',
    'target artifact creature card in your graveyard gains unearth {3} until end of turn',
    'each artifact creature card in your graveyard gains flashback {3} until end of turn',
    'each artifact creature card in your graveyard gains unearth {3} until end of turn, then draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `each artifact creature cards? in your graveyard gains unearth \\{(\\d+)\\} until end of turn${BOUNDARY}(?!,| and\\b| then\\b)`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const raw = ctx.text.slice(pos, r.pos);
    const filter: IrFilter = { types: ['artifact', 'creature'], card: true, raw };
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: UNEARTH_RULE,
    };
    const cost: IrAmount = { kind: 'number', value: Number(r.value[1]), span };
    return {
      ok: true,
      value: [
        {
          kind: 'clause',
          verb: 'gainUnearth',
          args: { cards: noun, cost },
          optional: false,
          span,
          rule: UNEARTH_RULE,
        },
      ],
      pos: r.pos,
    };
  },
});

export const JESKAI_FLASHBACK_EFFECT_RULES = [
  quietly(EFFECT_GAIN_FLASHBACK_FROM_MANA_COST),
  EFFECT_GAIN_JUMP_START,
  EFFECT_GAIN_FLASHBACK_TO_TARGET,
  EFFECT_GAIN_FLASHBACK_NAMED_COST,
  quietly(EFFECT_GAIN_ESCAPE_FROM_MANA_COST),
  quietly(EFFECT_GAIN_UNEARTH_GRAVEYARD_CARDS),
];
