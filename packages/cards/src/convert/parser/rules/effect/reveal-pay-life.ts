/**
 * `effect.repeat-process-reveal-pay-life`: "repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that
 * card's mana value. If they do, exile that card. Otherwise, put it into your hand." (CR 701.20a Reveal, 202.3 Mana Value, 119.4 Life, 101.4 Handling Simultaneous Decisions; the five
 * sentences are kept together by the segmenter, `segment.ts`): the engine's `revealTopPayLife` of each opponent. Not read: another player word, another number of cards, another library,
 * another amount of life, a card that goes anywhere else, a sentence missing or added.
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

const WHOLE =
  /repeat the following process for each opponent in turn order\.\s+reveal the top card of your library\.\s+that player may pay life equal to that card['’]s mana value\.\s+if they do, exile that card\.\s+otherwise, put it into your hand(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu;

export const EFFECT_REPEAT_PROCESS_REVEAL_PAY_LIFE = defineRule<Clauses>({
  id: 'effect.repeat-process-reveal-pay-life',
  family: 'effect',
  leading: ['repeat'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 202.3 (Mana Value)',
    'CR 119.4 (Life)',
    'CR 101.4 (Handling Simultaneous Decisions)',
  ],
  examples: [
    "repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that card's mana value. If they do, exile that card. Otherwise, put it into your hand",
  ],
  rejects: [
    "repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that card's mana value. If they do, exile that card",
    "repeat the following process for each player in turn order. Reveal the top card of your library. That player may pay life equal to that card's mana value. If they do, exile that card. Otherwise, put it into your hand",
    "repeat the following process for each opponent in turn order. Reveal the top two cards of your library. That player may pay life equal to that card's mana value. If they do, exile that card. Otherwise, put it into your hand",
    "repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that card's power. If they do, exile that card. Otherwise, put it into your hand",
    "repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that card's mana value. If they do, exile that card. Otherwise, put it into your graveyard",
    "repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that card's mana value. If they do, exile that card. Otherwise, put it into your hand and draw a card",
  ],
  parse: single('effect.repeat-process-reveal-pay-life', pattern(WHOLE), () => ({
    verb: 'revealTopPayLife',
    args: {},
  })),
});

const ANY_OPPONENT_MAY =
  /reveal the top card of your library\.\s+any opponent may have you put that card into your graveyard\.\s+if a player does, ~ deals damage to that player equal to that card['’]s mana value\.\s+otherwise, put that card into your hand(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu;

/**
 * `effect.reveal-top-any-opponent-may`: "reveal the top card of your library. Any opponent may have you put that card into your graveyard. If a player does, ~ deals damage to that player
 * equal to that card's mana value. Otherwise, put that card into your hand." (Sin Prodder; CR 701.20a Reveal, 202.3 Mana Value, 120.3 Damage, 101.4, 608.2d; the four sentences are kept
 * together by the segmenter, `segment.ts`): the engine's `revealTopAnyOpponentMay`, which asks the opponents in turn order. Not read: another player word, another number of cards, another
 * zone, another amount of damage, a sentence missing or added.
 */
export const EFFECT_REVEAL_TOP_ANY_OPPONENT_MAY = defineRule<Clauses>({
  id: 'effect.reveal-top-any-opponent-may',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 202.3 (Mana Value)',
    'CR 120.3 (Damage)',
    'CR 101.4 (Handling Simultaneous Decisions)',
  ],
  examples: [
    "reveal the top card of your library. Any opponent may have you put that card into your graveyard. If a player does, ~ deals damage to that player equal to that card's mana value. Otherwise, put that card into your hand",
  ],
  rejects: [
    "reveal the top card of your library. Any opponent may have you put that card into your graveyard. If a player does, ~ deals damage to that player equal to that card's mana value",
    "reveal the top card of your library. Any player may have you put that card into your graveyard. If a player does, ~ deals damage to that player equal to that card's mana value. Otherwise, put that card into your hand",
    "reveal the top two cards of your library. Any opponent may have you put that card into your graveyard. If a player does, ~ deals damage to that player equal to that card's mana value. Otherwise, put that card into your hand",
    "reveal the top card of your library. Any opponent may have you put that card into your graveyard. If a player does, ~ deals damage to that player equal to that card's power. Otherwise, put that card into your hand",
    "reveal the top card of your library. Any opponent may have you put that card into exile. If a player does, ~ deals damage to that player equal to that card's mana value. Otherwise, put that card into your hand",
    "reveal the top card of your library. Any opponent may have you put that card into your graveyard. If a player does, ~ deals damage to that player equal to that card's mana value. Otherwise, put that card into your hand and draw a card",
  ],
  parse: single('effect.reveal-top-any-opponent-may', pattern(ANY_OPPONENT_MAY), () => ({
    verb: 'revealTopAnyOpponentMay',
    args: {},
  })),
});

export const REVEAL_PAY_LIFE_EFFECT_RULES = [
  EFFECT_REPEAT_PROCESS_REVEAL_PAY_LIFE,
  EFFECT_REVEAL_TOP_ANY_OPPONENT_MAY,
];
