/**
 * Effect rule of Ethereal Valkyrie: "exile a card from your hand face down. It becomes foretold. Its foretell cost is its mana cost reduced by {2}." (CR 702.143d, 116.2h, 406.3): the
 * controller exiles a card they choose from their hand face down and it becomes foretold, with a foretell cost that is its mana cost less some generic mana. The engine's
 * `moveToZone` of a chosen card of the hand into exile followed by `becomeForetold` of the card that moved.
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, makeClause, single } from './operands';

/**
 * `effect.exile-from-hand-foretold`: the three sentences are one instruction, so one rule reads them together. Not read: another zone, "target", a number of cards other than one, a card
 * that is not chosen from the controller's hand, "face up", a reduction that is not a number of generic mana ("{W}", "{0}", "{X}"), another cost, more words after the third sentence.
 */
export const EFFECT_EXILE_FROM_HAND_FORETOLD = defineRule<Clauses>({
  id: 'effect.exile-from-hand-foretold',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 702.143d (Foretell)',
    'CR 116.2h (Special Actions)',
    'CR 406.3 (Exile)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'exile a card from your hand face down. it becomes foretold. its foretell cost is its mana cost reduced by {2}',
    'exile a card from your hand face down. it becomes foretold. its foretell cost is its mana cost reduced by {1}',
  ],
  rejects: [
    'exile a card from your hand face down. it becomes foretold',
    'exile a card from your hand face down. it becomes foretold. its foretell cost is its mana cost',
    'exile a card from your hand face down. it becomes foretold. its foretell cost is its mana cost reduced by {W}',
    'exile a card from your hand face down. it becomes foretold. its foretell cost is its mana cost reduced by {0}',
    'exile a card from your hand face down. it becomes foretold. its foretell cost is its mana cost reduced by {X}',
    'exile a card from your graveyard face down. it becomes foretold. its foretell cost is its mana cost reduced by {2}',
    'exile two cards from your hand face down. it becomes foretold. its foretell cost is its mana cost reduced by {2}',
    'exile a card from your hand face up. it becomes foretold. its foretell cost is its mana cost reduced by {2}',
    'exile a card from your hand face down. it becomes foretold. its foretell cost is its mana cost reduced by {2} and draw a card',
    'exile target card from your hand face down. it becomes foretold. its foretell cost is its mana cost reduced by {2}',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `exile a card from your hand face down\\. it becomes foretold\\. its foretell cost is its mana cost reduced by \\{([1-9][0-9]*)\\}${BOUNDARY}(?!,| and\\b| then\\b)`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'effect.exile-from-hand-foretold';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'exileFromHandForetold',
          { reduce: { kind: 'number', value: Number(r.value[1]), span } },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.exile-it-foretold`: "exile it face down. It becomes foretold." (The Foretold Soldier; CR 702.143d, 406.3, 400.7): the permanent with the ability is exiled and, still in exile,
 * becomes a foretold card with no foretell cost given (it is cast for a foretell cost of its own). Two sentences that `splitSentences` keeps together (`segment-foretell.ts`). "It" is the
 * permanent with the ability (the lowering refuses any other object). Not read: "face up" or no face, a target, "its foretell cost is ...", more words after the second sentence.
 */
export const EFFECT_EXILE_IT_FORETOLD = defineRule<Clauses>({
  id: 'effect.exile-it-foretold',
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 702.143d (Foretell)', 'CR 406.3 (Exile)', 'CR 400.7 (Zones)'],
  examples: ['exile it face down. it becomes foretold', 'exile ~ face down. it becomes foretold'],
  rejects: [
    'exile it. it becomes foretold',
    'exile it face up. it becomes foretold',
    'exile target creature face down. it becomes foretold',
    'exile it face down. it becomes foretold. its foretell cost is its mana cost',
    'exile it face down. it becomes foretold and draw a card',
    'exile it face down',
  ],
  parse: single(
    'effect.exile-it-foretold',
    map(
      sequence(
        literal('exile '),
        family<IrNoun>('noun', { only: ['noun.it', 'noun.self'] }),
        pattern(
          new RegExp(
            ` face down\\. it becomes foretold${BOUNDARY}(?!,| and\\b| then\\b|\\. )`,
            'iu',
          ),
        ),
      ),
      ([, host]) => host,
    ),
    (host) => ({ verb: 'exileItForetold', args: { host } }),
  ),
});

export const FORETELL_EXILE_EFFECT_RULES = [
  EFFECT_EXILE_FROM_HAND_FORETOLD,
  EFFECT_EXILE_IT_FORETOLD,
].map(quietly);
