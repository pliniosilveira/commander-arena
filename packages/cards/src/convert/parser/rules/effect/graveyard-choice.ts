import { choice, literal, map, pattern, sequence } from '../../combinators';
import type { IrFlag, IrNoun, IrZoneSpec } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';

const TYPES = ['artifact', 'battle', 'creature', 'enchantment', 'land', 'planeswalker'];
const CARD = spanned(
  pattern(
    /(permanent|artifact|battle|creature|enchantment|land|planeswalker) card from your graveyard/iu,
  ),
);

function cardNoun(word: string, span: { start: number; end: number }, rule: string): IrNoun {
  return {
    kind: 'noun',
    det: 'a',
    upTo: false,
    plural: false,
    other: false,
    filter: {
      zone: 'graveyard',
      controller: 'you',
      card: true,
      raw: '',
      ...(word === 'permanent'
        ? { anyOf: TYPES.map((type) => ({ types: [type], raw: '' })) }
        : { types: [word] }),
    },
    span,
    rule,
  };
}

export const YOU_RETURN = defineRule<Clauses>({
  id: 'effect.you-return',
  family: 'effect',
  leading: ['you'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'you return a land card from your graveyard to your hand',
    'you return up to one target creature card from your graveyard to your hand',
  ],
  rejects: ['you return a land card from your graveyard to your library', 'you sacrifice a land'],
  parse: map(
    sequence(
      literal('you '),
      family<Clauses>('effect', { only: ['effect.return', 'effect.return-chosen-card'] }),
    ),
    ([, clauses]) => clauses.map((clause) => ({ ...clause, rule: 'effect.you-return' })),
  ),
});

export const SACRIFICED_RETURN_ANOTHER = defineRule<Clauses>({
  id: 'effect.sacrificed-return-another',
  family: 'effect',
  leading: ['if'],
  cites: [
    'CR 701.21 (Sacrifice)',
    'CR 400.7 (General)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'if you sacrificed a permanent this way, you may return another permanent card from your graveyard to your hand',
    'if you sacrificed a permanent this way, you may return another creature card from your graveyard to your hand',
    'if you sacrificed a creature this way, you may return another permanent card from your graveyard to the battlefield',
  ],
  rejects: [
    'if an opponent sacrificed a permanent this way, you may return another permanent card from your graveyard to your hand',
    'if you sacrificed an artifact this way, you may return another permanent card from your graveyard to your hand',
    'if you sacrificed a permanent this way, you may return another permanent card from a graveyard to your hand',
  ],
  parse: single(
    'effect.sacrificed-return-another',
    sequence(
      pattern(/if you sacrificed a (permanent|creature) this way, you may return another /iu),
      CARD,
      choice(
        map(literal(' to your hand'), () => 'hand' as const),
        map(literal(' to the battlefield'), () => 'battlefield' as const),
      ),
    ),
    ([sacrificed, card, to]) => ({
      verb: 'sacrificedReturnAnother',
      args: {
        objects: cardNoun(
          (card.value[1] ?? '').toLowerCase(),
          card.span,
          'effect.sacrificed-return-another',
        ),
        ...((sacrificed[1] ?? '').toLowerCase() === 'creature'
          ? {
              creature: {
                kind: 'flag' as const,
                value: true,
                span: card.span,
                rule: 'effect.sacrificed-return-another',
              },
            }
          : {}),
        ...(to === 'battlefield'
          ? {
              battlefield: {
                kind: 'flag' as const,
                value: true,
                span: card.span,
                rule: 'effect.sacrificed-return-another',
              },
            }
          : {}),
      },
    }),
  ),
});

export const LOSE_PLAYER_COUNTERS = defineRule<Clauses>({
  id: 'effect.lose-all-player-counters',
  family: 'effect',
  leading: ['each', 'target', 'you'],
  cites: ['CR 122.1 (Counters)'],
  examples: [
    'each opponent loses all counters',
    'target player loses all counters',
    'you lose all counters',
  ],
  rejects: ['each opponent loses all poison counters', 'each opponent loses two counters'],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.player'] }),
      choice(literal(' loses all counters'), literal(' lose all counters')),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      pos: r.pos,
      value: [
        makeClause(
          'effect.lose-all-player-counters',
          'removeAllPlayerCounters',
          { player: r.value[0] },
          { start: pos, end: r.pos },
        ),
      ],
    };
  },
});

/**
 * `effect.return-two-chosen-cards`: "return a creature card and a land card from your graveyard to your hand" (Sudden Reclamation; CR 608.2c, 608.2d, 404.1): two
 * instructions in the order written, each a choice of a card of the kind from the controller's graveyard (not targets), so one card is never taken for both (the first
 * has left the graveyard when the second is chosen). With no card of one kind the other is still returned. Two kinds only; "you may", counters and other places are not read.
 */
const KIND = /(permanent|artifact|battle|creature|enchantment|land|planeswalker) card/iu;
export const RETURN_TWO_CHOSEN_CARDS = defineRule<Clauses>({
  id: 'effect.return-two-chosen-cards',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'return a creature card and a land card from your graveyard to your hand',
    'return an artifact card and an enchantment card from your graveyard to your hand',
  ],
  rejects: [
    'return a creature card and a land card from your graveyard to the battlefield',
    'return a creature card and a land card from a graveyard to your hand',
    'return a creature card from your graveyard to your hand',
    'return a creature card and target land card from your graveyard to your hand',
    'return a creature card, a land card and an artifact card from your graveyard to your hand',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('return '),
      spanned(sequence(pattern(/an? /iu), pattern(KIND))),
      literal(' and '),
      spanned(sequence(pattern(/an? /iu), pattern(KIND))),
      spanned(literal(' from your graveyard to your hand')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, first, , second, hand] = r.value;
    const rule = 'effect.return-two-chosen-cards';
    const clauseOf = (card: typeof first, connector: 'and' | undefined) => {
      const word = (card.value[1][1] ?? '').toLowerCase();
      const noun: IrNoun = cardNoun(word, card.span, rule);
      const to: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'hand',
        whose: 'you',
        span: hand.span,
        rule,
      };
      const may: IrFlag = { kind: 'flag', value: false, span: { start: pos, end: pos }, rule };
      return {
        ...makeClause(rule, 'putFromZone', { objects: noun, to, may }, card.span),
        ...(connector === undefined ? {} : { connector }),
      };
    };
    return {
      ok: true,
      pos: r.pos,
      value: [clauseOf(first, 'and'), clauseOf(second, undefined)],
    };
  },
});

export const GRAVEYARD_CHOICE_RULES = [
  YOU_RETURN,
  RETURN_TWO_CHOSEN_CARDS,
  SACRIFICED_RETURN_ANOTHER,
  LOSE_PLAYER_COUNTERS,
].map(quietly);
