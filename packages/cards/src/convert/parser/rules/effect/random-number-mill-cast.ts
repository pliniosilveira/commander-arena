/**
 * `effect.random-number-mill-exile-cast` (Tibalt's Trickery; CR 701.17a, 701.13, 608.2g, 118.9, 401.4): the four sentences after "Counter target spell.", one instruction about that
 * spell, kept together by the segmenter (`segment-reveal-until.ts`): "Choose 1, 2, or 3 at random. Its controller mills that many cards, then exiles cards from the top of their library
 * until they exile a nonland card with a different name than that spell. They may cast that card without paying its mana cost. Then they put the exiled cards on the bottom of their
 * library in a random order."
 */
import { pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { possessedNoun } from '../noun/controller';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.random-number-mill-exile-cast';
const CHOOSE = /choose 1, 2, or 3 at random\. /iu;
const MILL =
  / mills that many cards, then exiles cards from the top of their library until they exile a nonland card with a different name than /iu;
const SPELL = /that spell(?![\p{L}\p{N}'’])/iu;
const REST =
  /\. they may cast that card without paying its mana cost\. then they put the exiled cards on the bottom of their library in a random order(?![\p{L}\p{N}])/iu;

const TEXT =
  'choose 1, 2, or 3 at random. Its controller mills that many cards, then exiles cards from the top of their library until they exile a nonland card with a different name than that spell. They may cast that card without paying its mana cost. Then they put the exiled cards on the bottom of their library in a random order';

/**
 * Not read: other numbers, a number not chosen at random, another player who mills, another kind of card, the same name, a cast that is paid for, another place for the exiled cards,
 * a sentence after them.
 */
export const EFFECT_RANDOM_NUMBER_MILL_EXILE_CAST = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 701.17a (Mill)',
    'CR 701.13 (Exile)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 401.4 (Library)',
  ],
  examples: [TEXT],
  rejects: [
    TEXT.replace('1, 2, or 3', '2, 3, or 4'),
    TEXT.replace(' at random. Its', '. Its'),
    TEXT.replace('different name than that spell', 'different name than that card'),
    TEXT.replace('may cast that card without paying its mana cost', 'may cast that card'),
    TEXT.replace('on the bottom of', 'on top of'),
    `${TEXT}. Draw a card`,
  ],
  parse: single(
    ID,
    sequence(
      pattern(CHOOSE),
      family<IrNoun>('noun', { only: ['noun.its-controller'] }),
      pattern(MILL),
      spanned(pattern(SPELL)),
      pattern(REST),
    ),
    ([, player, , spell]) => {
      const noun: IrNoun = {
        ...possessedNoun(ID, "it's", spell.span.start),
        filter: { raw: 'it' },
        span: spell.span,
      };
      return { verb: 'randomNumberMillExileCast', args: { player, spell: noun } };
    },
  ),
});

export const RANDOM_NUMBER_MILL_CAST_EFFECT_RULES = [EFFECT_RANDOM_NUMBER_MILL_EXILE_CAST].map(
  quietly,
);
