/**
 * Effect rules of Rise and Shine (CR 608.2c, 611.2a, 613.1d, 613.4b): a noncreature artifact becomes a 0/0 artifact creature for good, then counters go on those that did; and of
 * Masterful Replication: each other artifact becomes a copy of the chosen one for the turn.
 */
import { fail, literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrDuration, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause, single } from './operands';

/**
 * `effect.becomes-artifact-creature-for-good`: "target noncreature artifact you control becomes a 0/0 artifact creature" (CR 611.2a: no duration, so for as long as it stays on
 * the battlefield; 613.1d, 613.4b). Not read: another size, another card type, a duration, more than one target, "gains".
 */
export const EFFECT_BECOMES_ARTIFACT_CREATURE_FOR_GOOD = defineRule<Clauses>({
  id: 'effect.becomes-artifact-creature-for-good',
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
  ],
  examples: ['target noncreature artifact you control becomes a 0/0 artifact creature'],
  rejects: [
    'target noncreature artifact you control becomes a 0/0 artifact creature until end of turn',
    'target noncreature artifact you control becomes a 4/4 artifact creature',
    'target noncreature artifact you control becomes a 0/0 creature',
    'target creature you control becomes a 0/0 artifact creature',
    'up to one target noncreature artifact you control becomes a 0/0 artifact creature',
  ],
  parse: single(
    'effect.becomes-artifact-creature-for-good',
    sequence(
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
        (n) =>
          n.det === 'target' &&
          !n.upTo &&
          !n.plural &&
          n.count === undefined &&
          n.filter.types?.join() === 'artifact' &&
          n.filter.notTypes?.includes('creature') === true,
      ),
      literal(' becomes a 0/0 artifact creature'),
    ),
    ([objects]) => ({ verb: 'becomeArtifactCreature', args: { objects } }),
  ),
});

/**
 * `effect.not-a-creature-becomes-robot`: "if it's not a creature, it becomes a 0/0 Robot artifact creature" (the emblem of Tezzeret, Cruel Captain; CR 608.2c, 613.1d, 613.4b,
 * 205.1b): said of the target of the sentence before, with no duration. Not read: another condition, size or type.
 */
export const EFFECT_NOT_A_CREATURE_BECOMES_ROBOT = defineRule<Clauses>({
  id: 'effect.not-a-creature-becomes-robot',
  family: 'effect',
  leading: ['if'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
  ],
  examples: ["if it's not a creature, it becomes a 0/0 Robot artifact creature"],
  rejects: [
    "if it's not a creature, it becomes a 1/1 Robot artifact creature",
    "if it's not a creature, it becomes a 0/0 Robot artifact creature until end of turn",
    "if it's an artifact, it becomes a 0/0 Robot artifact creature",
    'it becomes a 0/0 Robot artifact creature',
  ],
  parse: single(
    'effect.not-a-creature-becomes-robot',
    pattern(
      /if it['’]s not a creature, it becomes a 0\/0 robot artifact creature(?! until)(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'becomeRobotIfNotCreature', args: {} }),
  ),
});

/**
 * `effect.counters-on-became-creature`: "put four +1/+1 counters on each artifact that became a creature this way" (CR 608.2c, 122.6): the counters go on the objects the sentence
 * before changed. Not read: another counter, another noun, "a creature" said of something else.
 */
export const EFFECT_COUNTERS_ON_BECAME_CREATURE = defineRule<Clauses>({
  id: 'effect.counters-on-became-creature',
  family: 'effect',
  leading: ['put'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 122.6 (Counters)'],
  examples: ['put four +1/+1 counters on each artifact that became a creature this way'],
  rejects: [
    'put four +1/+1 counters on each artifact that became a creature',
    'put four charge counters on each artifact that became a creature this way',
    'put four +1/+1 counters on each creature that became an artifact this way',
  ],
  parse: single(
    'effect.counters-on-became-creature',
    sequence(
      literal('put '),
      family<IrAmount>('amount', { only: ['amount.number', 'amount.article'] }),
      literal(' +1/+1 counters on each artifact that became a creature this way'),
    ),
    ([, count]) => ({ verb: 'countersOnBecameCreature', args: { count } }),
  ),
});

/**
 * `effect.return-if-mana-value-within-total-power`: "return target artifact card from your graveyard to the battlefield if its mana value is less than or equal to their total
 * power" (Vulpine Harvester; CR 508.1, 608.2c, 608.2h): the card is any artifact card; the condition is read as the ability resolves, over the attackers that matched. Not read:
 * another card type, another zone, "under your control", another bound, "that creature's power", a trailing instruction.
 */
export const EFFECT_RETURN_WITHIN_TOTAL_POWER = defineRule<Clauses>({
  id: 'effect.return-if-mana-value-within-total-power',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: [
    'return target artifact card from your graveyard to the battlefield if its mana value is less than or equal to their total power',
  ],
  rejects: [
    'return target artifact card from your graveyard to the battlefield',
    'return target artifact card from your graveyard to your hand if its mana value is less than or equal to their total power',
    'return target artifact card from your graveyard to the battlefield if its mana value is less than their total power',
    'return target artifact card from your graveyard to the battlefield tapped if its mana value is less than or equal to their total power',
  ],
  parse: single(
    'effect.return-if-mana-value-within-total-power',
    sequence(
      // Read the ending first, so a plain "return ..." stays `effect.return`'s to report.
      pattern(/(?=return [^.]* if its mana value is less than or equal to their total power)/iu),
      literal('return '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-graveyard-card'] }),
        (n) =>
          n.det === 'target' &&
          !n.upTo &&
          !n.plural &&
          n.filter.zone === 'graveyard' &&
          n.filter.types?.join() === 'artifact',
      ),
      literal(' to the battlefield if its mana value is less than or equal to their total power'),
    ),
    ([, , objects]) => ({ verb: 'returnWithinTotalPower', args: { objects } }),
  ),
});

/**
 * `effect.each-other-artifact-becomes-copy-of-that`: "each other artifact you control becomes a copy of that artifact until end of turn" (Masterful Replication, after "choose target
 * artifact you control"; CR 707.2, 613.2a, 611.2c): every other artifact you control copies the chosen one for the turn. Not read: another card type, another duration, "except".
 */
export const EFFECT_EACH_OTHER_ARTIFACT_BECOMES_COPY = defineRule<Clauses>({
  id: 'effect.each-other-artifact-becomes-copy-of-that',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 613.2a (Interaction of Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: ['each other artifact you control becomes a copy of that artifact until end of turn'],
  rejects: [
    'each other artifact you control becomes a copy of that artifact',
    'each other artifact you control becomes a copy of that creature until end of turn',
    'each other artifact becomes a copy of that artifact until end of turn',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      satisfy(
        family<IrNoun>('noun', { only: ['noun.each-permanent'] }),
        (n) =>
          n.det === 'each' &&
          n.other === true &&
          n.filter.controller === 'you' &&
          n.filter.types?.join() === 'artifact',
      ),
      literal(' becomes a copy of '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.that-object'] }),
        (n) => n.det === 'anaphor' && n.filter.raw === 'that artifact',
      ),
      literal(' '),
      family<IrDuration>('duration'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [objects, , , , duration] = r.value;
    if (duration.scope !== 'untilEndOfTurn') return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        {
          ...makeClause(
            'effect.each-other-artifact-becomes-copy-of-that',
            'becomeCopiesOfChosenArtifact',
            { objects },
            span,
          ),
          duration,
        },
      ],
      pos: r.pos,
    };
  },
});

const EXILE_AND_OFFER = [
  "exile the top card of target opponent['’]s library and create a Treasure token",
  "then you may cast the exiled card without paying its mana cost if it['’]s a spell with mana value less than the number of artifacts you control",
  "if you don['’]t cast it this way, you may cast it this turn",
].join('\\.\\s+');

/**
 * `effect.exile-opponent-top-treasure-cast` (Rashmi and Ragavan; CR 608.2g, 118.9, 601.2): the top card of a target opponent's library is exiled and a Treasure is made; then the
 * exiled card, if a spell of mana value less than the number of your artifacts, may be cast free at once, else cast it this turn by paying. The three sentences are kept
 * together by the segmenter. Not read: another amount, another token, another player, a land play.
 */
export const EFFECT_EXILE_OPPONENT_TOP_TREASURE_CAST = defineRule<Clauses>({
  id: 'effect.exile-opponent-top-treasure-cast',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Costs)',
    'CR 601.2 (Casting Spells)',
    'CR 202.3 (Mana Value)',
  ],
  examples: [
    "exile the top card of target opponent's library and create a Treasure token. Then you may cast the exiled card without paying its mana cost if it's a spell with mana value less than the number of artifacts you control. If you don't cast it this way, you may cast it this turn",
  ],
  rejects: [
    "exile the top card of target opponent's library and create a Treasure token",
    "exile the top card of target opponent's library and create a Treasure token. Then you may cast the exiled card without paying its mana cost. If you don't cast it this way, you may cast it this turn",
  ],
  parse: (ctx, pos) => {
    const r = pattern(new RegExp(`${EXILE_AND_OFFER}(?![\\p{L}\\p{N}])`, 'iu'))(ctx, pos);
    if (!r.ok) return r;
    if (/^(?:,| and\b| then\b)/iu.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          'effect.exile-opponent-top-treasure-cast',
          'exileOpponentTopTreasureCast',
          {},
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

export const TEN_MOM_EFFECT_RULES = [
  EFFECT_BECOMES_ARTIFACT_CREATURE_FOR_GOOD,
  EFFECT_COUNTERS_ON_BECAME_CREATURE,
  EFFECT_NOT_A_CREATURE_BECOMES_ROBOT,
  EFFECT_RETURN_WITHIN_TOTAL_POWER,
  EFFECT_EACH_OTHER_ARTIFACT_BECOMES_COPY,
  EFFECT_EXILE_OPPONENT_TOP_TREASURE_CAST,
];
