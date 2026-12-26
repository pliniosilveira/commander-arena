/**
 * Effect rules of the "choose a card name" group of the Subjective Reality deck (issue 209) and the reveal that goes with them:
 *
 * - `effect.choose-card-name`: "choose a card name" (Predict; CR 201.4, 608.2d): the controller chooses a name as the effect resolves. The engine's `chooseCardName`.
 * - `effect.each-player-names-then-reveals-top`: "each player chooses a card name. Then each player reveals the top card of their library. If the card a player revealed has the name
 *   they chose, that player puts it into their hand. If it doesn't, that player puts it on the bottom of their library" (Conundrum Sphinx; CR 101.4, 201.4, 701.20a, 401.4). The engine's
 *   `chooseCardName` of each player and `revealTop` of each player whose filter is `chosenName`, the card going to the hand or the bottom. The sentences are kept together by the
 *   segmenter (`segment.ts`).
 * - `effect.reveal-until-chosen-name`: "reveal cards from the top of your library until you reveal a card with the chosen name. Put that card into your hand and exile all other cards
 *   revealed this way" (Demonic Consultation; CR 201.4, 701.20a, 701.13). The engine's `revealUntil` with the filter `chosenName` and `rest: 'exile'`. The two sentences are kept
 *   together by the segmenter.
 * - `effect.each-player-reveals-loses-mana-value-to-hand`: "each player reveals the top card of their library, loses life equal to that card's mana value, then puts it into their hand"
 *   (Duskmantle Seer; CR 701.20a, 202.3, 119.3). The engine's `revealTopBranches` of each player with one branch for any card.
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { type Clauses, single } from './operands';

const CHOOSE_ID = 'effect.choose-card-name';

/**
 * `effect.choose-card-name`: "choose a card name" (Predict; CR 201.4: the player must choose the name of a card; CR 608.2d: a choice made as the effect resolves). Not read: "choose a nonland
 * card name" or any other quality of the name (CR 201.4a), "secretly", "two card names", more joined with "and".
 */
export const EFFECT_CHOOSE_CARD_NAME = defineRule<Clauses>({
  id: CHOOSE_ID,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 201.4 (Name)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: ['choose a card name', 'Choose a card name'],
  rejects: [
    'choose a card',
    'choose a nonland card name',
    'choose a creature card name',
    'choose two card names',
    'secretly choose a card name',
    'choose a card name and draw a card',
    'choose a card named Island',
  ],
  parse: single(
    CHOOSE_ID,
    pattern(new RegExp(`choose a card name${BOUNDARY}(?!\\s+and${BOUNDARY})`, 'iu')),
    () => ({ verb: 'chooseCardName', args: {} }),
  ),
});

const NAMES_REVEAL_ID = 'effect.each-player-names-then-reveals-top';

/**
 * `effect.each-player-names-then-reveals-top` (Conundrum Sphinx): every player names a card, the active player first (CR 101.4), then every player reveals their own top card (CR 701.20a);
 * the card goes into its owner's hand when it has the name that player chose and to the bottom of their library otherwise (CR 401.4; rulings: it never stays on top, and another player's
 * name does not count). Only these words.
 */
export const EFFECT_EACH_PLAYER_NAMES_THEN_REVEALS_TOP = defineRule<Clauses>({
  id: NAMES_REVEAL_ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 101.4 (The Magic Golden Rules)',
    'CR 201.4 (Name)',
    'CR 701.20a (Reveal)',
    'CR 401.4 (Library)',
  ],
  examples: [
    "each player chooses a card name. Then each player reveals the top card of their library. If the card a player revealed has the name they chose, that player puts it into their hand. If it doesn't, that player puts it on the bottom of their library",
  ],
  rejects: [
    'each player chooses a card name',
    "each opponent chooses a card name. Then each player reveals the top card of their library. If the card a player revealed has the name they chose, that player puts it into their hand. If it doesn't, that player puts it on the bottom of their library",
    "each player chooses a card name. Then each player reveals the top card of their library. If the card a player revealed has the name they chose, that player puts it onto the battlefield. If it doesn't, that player puts it on the bottom of their library",
    "each player chooses a card name. Then each player reveals the top card of their library. If the card a player revealed has the name they chose, that player puts it into their hand. If it doesn't, that player puts it into their graveyard",
    "each player chooses a card name. Then each player reveals the top two cards of their library. If the card a player revealed has the name they chose, that player puts it into their hand. If it doesn't, that player puts it on the bottom of their library",
  ],
  parse: single(
    NAMES_REVEAL_ID,
    pattern(
      new RegExp(
        `each player chooses a card name\\. then each player reveals the top card of their library\\. if the card a player revealed has the name they chose, that player puts it into their hand\\. if it doesn['’]t, that player puts it on the bottom of their library${BOUNDARY}(?![^.])`,
        'iu',
      ),
    ),
    () => ({ verb: 'eachPlayerNamesThenRevealsTop', args: {} }),
  ),
});

const REVEAL_LOSE_ID = 'effect.each-player-reveals-loses-mana-value-to-hand';

/**
 * `effect.each-player-reveals-loses-mana-value-to-hand` (Duskmantle Seer): every player reveals their own top card (CR 701.20a), loses life equal to its mana value (CR 202.3, 119.3) and puts
 * it into their hand (rulings: the cards are not drawn; a player with an empty library reveals nothing and loses nothing). Not read: "each opponent", "you", another amount, another place, a
 * draw.
 */
export const EFFECT_EACH_PLAYER_REVEALS_LOSES_MANA_VALUE_TO_HAND = defineRule<Clauses>({
  id: REVEAL_LOSE_ID,
  family: 'effect',
  leading: ['each'],
  cites: ['CR 701.20a (Reveal)', 'CR 202.3 (Mana Value)', 'CR 119.3 (Life)'],
  examples: [
    "each player reveals the top card of their library, loses life equal to that card's mana value, then puts it into their hand",
    'Each player reveals the top card of their library, loses life equal to that card’s mana value, then puts it into their hand',
  ],
  rejects: [
    'each player reveals the top card of their library',
    "each opponent reveals the top card of their library, loses life equal to that card's mana value, then puts it into their hand",
    "each player reveals the top card of their library, gains life equal to that card's mana value, then puts it into their hand",
    "each player reveals the top card of their library, loses life equal to that card's power, then puts it into their hand",
    "each player reveals the top card of their library, loses life equal to that card's mana value, then puts it into their graveyard",
    "each player reveals the top card of their library, loses life equal to that card's mana value, then puts it into their hand and draws a card",
  ],
  parse: single(
    REVEAL_LOSE_ID,
    pattern(
      new RegExp(
        `each player reveals the top card of their library, loses life equal to that card['’]s mana value, then puts it into their hand${BOUNDARY}(?!\\s+and${BOUNDARY})`,
        'iu',
      ),
    ),
    () => ({ verb: 'eachPlayerRevealsLosesManaValueToHand', args: {} }),
  ),
});

const UNTIL_NAME_ID = 'effect.reveal-until-chosen-name';

/**
 * `effect.reveal-until-chosen-name` (Demonic Consultation): the controller reveals until the card named as this resolved is revealed, takes it and exiles the rest of what was revealed
 * (the whole library, when the name is not in it). Not read: another place for the card found or the rest, another player's library, a card of a kind.
 */
export const EFFECT_REVEAL_UNTIL_CHOSEN_NAME = defineRule<Clauses>({
  id: UNTIL_NAME_ID,
  family: 'effect',
  leading: ['reveal'],
  cites: ['CR 201.4 (Name)', 'CR 701.13 (Exile)', 'CR 701.20a (Reveal)'],
  examples: [
    'reveal cards from the top of your library until you reveal a card with the chosen name. Put that card into your hand and exile all other cards revealed this way',
  ],
  rejects: [
    'reveal cards from the top of your library until you reveal a card with the chosen name',
    'reveal cards from the top of your library until you reveal a land card. Put that card into your hand and exile all other cards revealed this way',
    'reveal cards from the top of your library until you reveal a card with the chosen name. Put that card onto the battlefield and exile all other cards revealed this way',
    'reveal cards from the top of your library until you reveal a card with the chosen name. Put that card into your hand and the rest into your graveyard',
    "reveal cards from the top of target opponent's library until you reveal a card with the chosen name. Put that card into your hand and exile all other cards revealed this way",
  ],
  parse: single(
    UNTIL_NAME_ID,
    pattern(
      new RegExp(
        `reveal cards from the top of your library until you reveal a card with the chosen name. put that card into your hand and exile all other cards revealed this way${BOUNDARY}(?![^.])`,
        'iu',
      ),
    ),
    () => ({ verb: 'revealUntilChosenName', args: {} }),
  ),
});

export const CARD_NAMES_EFFECT_RULES = [
  EFFECT_CHOOSE_CARD_NAME,
  EFFECT_EACH_PLAYER_NAMES_THEN_REVEALS_TOP,
  EFFECT_EACH_PLAYER_REVEALS_LOSES_MANA_VALUE_TO_HAND,
  EFFECT_REVEAL_UNTIL_CHOSEN_NAME,
].map(quietly);
