/**
 * Effect rule of Mysterious Stranger: "for each graveyard with an instant or sorcery card in it, exile target instant or sorcery card from that graveyard. If two or more cards are exiled
 * this way, choose one of them at random and copy it. You may cast the copy without paying its mana cost." (CR 115.1, 601.2c, 707.12, 608.2d, 608.2g).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { graveyardPhrase } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.each-graveyard-exile-copy-one-at-random';

/**
 * `effect.each-graveyard-exile-copy-one-at-random`: "for each graveyard with an instant or sorcery card in it, exile target instant or sorcery card from that graveyard. If two or more cards are
 * exiled this way, choose one of them at random and copy it. You may cast the copy without paying its mana cost." (CR 115.1, 601.2c: one target for each graveyard that has a legal one;
 * CR 404.1: a card is in its owner's graveyard; CR 608.2d, 707.12: the game picks one exiled card at random and the controller may cast its copy for free). The three sentences are one
 * instruction, joined by `segment.ts`: the engine's `exile` of the targets (`differentControllers` with `everyController`, which groups graveyard cards by owner), then, when two or more
 * were exiled, a `copyCardAndCast` of one of them picked at random. Not read: another kind of card, "each opponent's graveyard", a count other than two, a mandatory cast, a cost.
 */
export const EFFECT_EACH_GRAVEYARD_EXILE_COPY_ONE_AT_RANDOM = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 404.1 (Graveyard)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 707.12 (Copying Objects)',
  ],
  examples: [
    'for each graveyard with an instant or sorcery card in it, exile target instant or sorcery card from that graveyard. if two or more cards are exiled this way, choose one of them at random and copy it. you may cast the copy without paying its mana cost',
    'For each graveyard with an instant or sorcery card in it, exile target instant or sorcery card from that graveyard. If two or more cards are exiled this way, choose one of them at random and copy it. You may cast the copy without paying its mana cost',
  ],
  rejects: [
    'for each graveyard with an instant or sorcery card in it, exile target instant or sorcery card from that graveyard',
    'for each graveyard with an instant or sorcery card in it, exile target instant or sorcery card from that graveyard. if two or more cards are exiled this way, choose one of them at random and copy it',
    'for each graveyard with an instant or sorcery card in it, exile target instant or sorcery card from that graveyard. if three or more cards are exiled this way, choose one of them at random and copy it. you may cast the copy without paying its mana cost',
    'for each graveyard with an instant or sorcery card in it, exile target instant or sorcery card from that graveyard. if two or more cards are exiled this way, choose one of them and copy it. you may cast the copy without paying its mana cost',
    'for each graveyard with an instant or sorcery card in it, exile target instant or sorcery card from that graveyard. if two or more cards are exiled this way, choose one of them at random and copy it. cast the copy without paying its mana cost',
    'for each graveyard with a creature card in it, exile target instant or sorcery card from that graveyard. if two or more cards are exiled this way, choose one of them at random and copy it. you may cast the copy without paying its mana cost',
    'for each graveyard with an instant or sorcery card in it, exile target creature card from that graveyard. if two or more cards are exiled this way, choose one of them at random and copy it. you may cast the copy without paying its mana cost',
    'for each graveyard with an instant or sorcery card in it, exile target instant or sorcery card from your graveyard. if two or more cards are exiled this way, choose one of them at random and copy it. you may cast the copy without paying its mana cost',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('for each graveyard with an instant or sorcery card in it, exile target '),
      spanned(graveyardPhrase(false, 'fromThatGraveyard')),
      pattern(
        /\. if two or more cards are exiled this way, choose one of them at random and copy it\. you may cast the copy without paying its mana cost(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, what] = r.value;
    // Only instant or sorcery cards: the same kind the graveyards were counted for.
    const kinds = [
      ...(what.value.anyOf ?? []).flatMap((m) => m.types ?? []),
      ...(what.value.types ?? []),
    ];
    if (kinds.length !== 2 || !kinds.includes('instant') || !kinds.includes('sorcery')) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: what.value,
      upTo: false,
      plural: true,
      other: false,
      anyNumber: true,
      differentControllers: true,
      everyController: true,
      span: what.span,
      rule: ID,
    };
    return {
      ok: true,
      value: [
        makeClause(ID, 'exile', { objects: noun }, span),
        {
          ...makeClause(
            ID,
            'copyCardAndCast',
            { atRandom: flag(ID, true, span), ifAtLeastTwo: flag(ID, true, span) },
            span,
          ),
          connector: 'and' as const,
        },
      ],
      pos: r.pos,
    };
  },
});

export const GRAVEYARDS_EXILE_COPY_RANDOM_EFFECT_RULES = [
  EFFECT_EACH_GRAVEYARD_EXILE_COPY_ONE_AT_RANDOM,
];
