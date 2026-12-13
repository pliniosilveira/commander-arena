/**
 * Effect rules of group 8 of the Hashaton deck (issue 31, D-362): "Choose two target creature cards in your graveyard." (Victimize: the first of three sentences, which
 * only choose the targets of the spell; "Sacrifice a creature." and "If you do, return the chosen cards to the battlefield tapped." are read by `effect.sacrifice`, the
 * condition `condition.if-you-do` and `effect.return`).
 */
import { literal, sequence } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, operands, single } from './operands';

const ID = 'effect.choose-graveyard-cards';

/**
 * `effect.choose-graveyard-cards`: "choose two target creature cards in your graveyard" (CR 115.1, 601.2c: the targets are chosen as the spell is cast; the words only name
 * them for the sentences after, which say "the chosen cards"). The engine's targets of the spell, with no effect of its own (as `effect.choose-target`). Cards of your own
 * graveyard, said with "in" (`noun.target-cards-in-your-graveyard`). Not read: "choose" without a target, cards of another graveyard, "any number of" them (except in "graveyards", Command the Dreadhorde),
 * "choose one", the cards and another instruction in the same sentence.
 */
export const EFFECT_CHOOSE_GRAVEYARD_CARDS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'choose two target creature cards in your graveyard',
    'choose target creature card in your graveyard',
    'choose three target land cards in your graveyard',
    'Choose two target creature cards in your graveyard',
    // Continue? (CR 115.1, 601.2c): up to four targets, with the words that say which cards.
    'choose up to four target creature cards in your graveyard',
    'choose up to four target creature cards in your graveyard that were put there from the battlefield this turn',
    // Command the Dreadhorde (CR 115.1, 601.2c, 404.1): any number of cards of every graveyard, which the sentences after read as "those cards" and "them".
    'choose any number of target creature and/or planeswalker cards in graveyards',
    // Rex, Cyber-Hound (CR 115.1, 404.1): one card of any graveyard.
    'choose target creature card in a graveyard',
  ],
  rejects: [
    'choose',
    'choose two creature cards in your graveyard',
    'choose two target creature cards from your graveyard',
    'choose two target creature cards in a graveyard',
    "choose two target creature cards in an opponent's graveyard",
    'choose any number of target creature cards in your graveyard',
    'choose two target creatures',
    'choose one',
    'choose two target creature cards in your graveyard and draw a card',
    'choose all creature cards in your graveyard',
  ],
  parse: single(
    ID,
    sequence(
      literal('choose '),
      operands(
        [
          'noun.target-cards-in-your-graveyard',
          'noun.any-number-target-cards-in-graveyards',
          // Rex, Cyber-Hound: "Choose target creature card in a graveyard.", one card of any graveyard.
          'noun.target-card-in-a-graveyard',
        ],
        ID,
        {
          // "up to one" is `effect.choose-target` (Jolted Awake): this rule reads a number of cards above one.
          accept: (noun) =>
            noun.det === 'target' &&
            noun.minTargets === undefined &&
            (!noun.upTo || (noun.count?.kind === 'number' && noun.count.value > 1)),
          locate: (noun) => noun.span.start,
        },
      ),
    ),
    ([, what]) => ({ verb: 'chooseTarget', args: { what } }),
  ),
});

export const HASHATON_G8_EFFECT_RULES = [EFFECT_CHOOSE_GRAVEYARD_CARDS];
