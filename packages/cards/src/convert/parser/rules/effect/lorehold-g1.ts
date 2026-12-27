/**
 * Effect rules of group 1 of the Lorehold Spirit deck (issue 86): "repeat this process once" (Claim Jumper), "you may exile one of them from your graveyard" of the cards a batch of
 * discards is about (Conspiracy Theorist), "shuffle any number of target cards from your graveyard into your library" (Perpetual Timepiece) and "each creature deals damage to itself
 * equal to its power" (Wave of Reckoning). Each says what the text says; the engine runs `conditional`, `exileFromTriggerCards`, `moveToZone` with `shuffle` and `dealDamageToSelf`
 * (rules/effects.ts, rules/damage-effects.ts) and what can be lowered is the lowering's business (`lower/lorehold-g1.ts`, `lower/sentences.ts`).
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { makeNoun } from '../trigger/subjects';
import { type Clauses, makeClause, single } from './operands';

const NOT_IN_WORD = BOUNDARY;

/**
 * `effect.repeat-process`: "repeat this process once" (CR 608.2c: the instructions of the ability before it are carried out again, once; the sentence says when, "Then if an opponent
 * controls more lands than you," in front of it). Only "once", and only the words themselves: "repeat this process twice", "repeat this process", "repeat this process for each ..." are other
 * instructions. What the process is, the lowering decides (the one instruction before it).
 */
export const EFFECT_REPEAT_PROCESS = defineRule<Clauses>({
  id: 'effect.repeat-process',
  family: 'effect',
  leading: ['repeat'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: ['repeat this process once', 'Repeat this process once'],
  rejects: [
    'repeat this process',
    'repeat this process twice',
    'repeat this process twice more',
    'repeat this process for each creature',
    'repeat this process once more',
    'repeat this once',
    'repeat the process once',
    'repeats this process once',
    'repeat this process once and draw a card',
  ],
  parse: single(
    'effect.repeat-process',
    pattern(new RegExp(`repeat this process once${NOT_IN_WORD}(?! (?:more|again))`, 'iu')),
    () => ({ verb: 'repeatProcess', args: {} }),
  ),
});

/**
 * `effect.repeat-process-any-number`: "you may repeat this process any number of times" (Ad Nauseam; CR 608.2c, 608.2d). The lowering runs the whole
 * text before it again as often as the controller says yes, asked each time it has run. Not read: a number of times, "that opponent may repeat this process as many times as they
 * choose" (Trade Secrets' own rule).
 */
export const EFFECT_REPEAT_PROCESS_ANY_NUMBER = defineRule<Clauses>({
  id: 'effect.repeat-process-any-number',
  family: 'effect',
  leading: ['you'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: ['you may repeat this process any number of times'],
  rejects: [
    'repeat this process any number of times',
    'you may repeat this process',
    'you may repeat this process any number of times and draw a card',
    'you may repeat this process twice',
    'that opponent may repeat this process any number of times',
  ],
  parse: single(
    'effect.repeat-process-any-number',
    pattern(
      new RegExp(
        `you may repeat this process any number of times${NOT_IN_WORD}(?! (?:and|each))`,
        'iu',
      ),
    ),
    () => ({ verb: 'repeatProcessAnyNumber', args: {} }),
  ),
});

/**
 * `effect.put-batch-onto-battlefield-tapped`: "put them onto the battlefield tapped" (Hedge Shredder; CR 603.2c, 608.2c, 400.7): "them" is the batch of cards that caused the trigger,
 * not a noun of the text, so the binding pass is not asked (the lowering refuses it anywhere else). Not read: untapped ("put them onto the battlefield", another rule), another
 * destination, "under your control".
 */
export const EFFECT_PUT_BATCH_ONTO_BATTLEFIELD_TAPPED = defineRule<Clauses>({
  id: 'effect.put-batch-onto-battlefield-tapped',
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 400.7 (General)',
  ],
  examples: ['put them onto the battlefield tapped'],
  rejects: [
    'put them onto the battlefield',
    'put it onto the battlefield tapped',
    'put them onto the battlefield tapped and attacking',
    'put them into your hand tapped',
  ],
  parse: single(
    'effect.put-batch-onto-battlefield-tapped',
    pattern(new RegExp(`put them onto the battlefield tapped${NOT_IN_WORD}(?! and)`, 'iu')),
    () => ({ verb: 'putBatchOntoBattlefield', args: {} }),
  ),
});

/**
 * `effect.exchange-hand-with-library-top` (Scroll Rack; CR 406.3, 401.4, 608.2c): the three sentences that exile cards of the hand face down, take as many from the top and put the
 * exiled cards back on top, joined by the segmenter. Not read: another zone, a fixed number, a draw.
 */
export const EFFECT_EXCHANGE_HAND_WITH_LIBRARY_TOP = defineRule<Clauses>({
  id: 'effect.exchange-hand-with-library-top',
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 406.3 (General)', 'CR 401.4 (General)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'exile any number of cards from your hand face down. Put that many cards from the top of your library into your hand. Then look at the exiled cards and put them on top of your library in any order',
  ],
  rejects: [
    'exile any number of cards from your hand face down',
    'exile any number of cards from your hand. Draw that many cards. Then look at the exiled cards and put them on top of your library in any order',
  ],
  parse: single(
    'effect.exchange-hand-with-library-top',
    pattern(
      new RegExp(
        `exile any number of cards from your hand face down\\. put that many cards from the top of your library into your hand\\. then look at the exiled cards and put them on top of your library in any order${NOT_IN_WORD}`,
        'iu',
      ),
    ),
    () => ({ verb: 'exchangeHandWithLibraryTop', args: {} }),
  ),
});

/**
 * `effect.search-opponent-picks` (Gifts Ungiven; CR 701.23, 201.2b, 608.2d): "search your library for up to four cards with different names and reveal them. Target opponent chooses two
 * of those cards. Put the chosen cards into your graveyard and the rest into your hand. Then shuffle." Not read: an unnamed or non-target opponent, another destination, a filter.
 */
export const EFFECT_SEARCH_OPPONENT_PICKS = defineRule<Clauses>({
  id: 'effect.search-opponent-picks',
  family: 'effect',
  leading: ['search'],
  cites: ['CR 701.23 (Search)', 'CR 201.2 (Name)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'search your library for up to four cards with different names and reveal them. Target opponent chooses two of those cards. Put the chosen cards into your graveyard and the rest into your hand. Then shuffle',
  ],
  rejects: [
    'search your library for up to four cards with different names and reveal them. An opponent chooses two of those cards. Put the chosen cards into your graveyard and the rest into your hand. Then shuffle',
    'search your library for up to four cards and reveal them. Target opponent chooses two of those cards. Put the chosen cards into your graveyard and the rest into your hand. Then shuffle',
  ],
  parse: single(
    'effect.search-opponent-picks',
    spanned(
      pattern(
        new RegExp(
          `search your library for up to (two|three|four|five) cards with different names and reveal them\\. target opponent chooses (one|two|three) of those cards\\. put the chosen cards into your graveyard and the rest into your hand\\. then shuffle${NOT_IN_WORD}`,
          'iu',
        ),
      ),
    ),
    ({ value: m, span }) => {
      const number = (word: string | undefined) => ({
        kind: 'number' as const,
        value: WORD_NUMBERS[word?.toLowerCase() ?? ''] ?? 0,
        span,
      });
      // "Target opponent" is a noun of its own, so the binding pass gives it its target.
      const chooser = makeNoun('effect.search-opponent-picks', span, 'target', {
        raw: 'target opponent',
        player: 'opponent',
      });
      return {
        verb: 'searchOpponentPicks',
        args: { found: number(m[1]), picked: number(m[2]), chooser },
      };
    },
  ),
});

/**
 * `effect.search-opponent-picks-to-hand` (Intuition; CR 701.23a, 701.23d, 115.1, 608.2d): "search your library for three cards and reveal them. Target opponent chooses one. Put that card
 * into your hand and the rest into your graveyard. Then shuffle." The cards have no stated quality, so as many as there are (up to three) must be found. Not read: an unnamed opponent,
 * another number picked, another destination, a filter.
 */
export const EFFECT_SEARCH_OPPONENT_PICKS_TO_HAND = defineRule<Clauses>({
  id: 'effect.search-opponent-picks-to-hand',
  family: 'effect',
  leading: ['search'],
  cites: [
    'CR 701.23 (Search)',
    'CR 701.23d (Search)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'search your library for three cards and reveal them. Target opponent chooses one. Put that card into your hand and the rest into your graveyard. Then shuffle',
  ],
  rejects: [
    'search your library for three cards and reveal them. An opponent chooses one. Put that card into your hand and the rest into your graveyard. Then shuffle',
    'search your library for up to three cards and reveal them. Target opponent chooses one. Put that card into your hand and the rest into your graveyard. Then shuffle',
    'search your library for three creature cards and reveal them. Target opponent chooses one. Put that card into your hand and the rest into your graveyard. Then shuffle',
    'search your library for three cards and reveal them. Target opponent chooses one. Put that card into your graveyard and the rest into your hand. Then shuffle',
  ],
  parse: single(
    'effect.search-opponent-picks-to-hand',
    spanned(
      pattern(
        new RegExp(
          `search your library for (two|three|four|five) cards and reveal them\\. target opponent chooses one\\. put that card into your hand and the rest into your graveyard\\. then shuffle${NOT_IN_WORD}`,
          'iu',
        ),
      ),
    ),
    ({ value: m, span }) => {
      const chooser = makeNoun('effect.search-opponent-picks-to-hand', span, 'target', {
        raw: 'target opponent',
        player: 'opponent',
      });
      return {
        verb: 'searchOpponentPicksToHand',
        args: {
          found: {
            kind: 'number' as const,
            value: WORD_NUMBERS[m[1]?.toLowerCase() ?? ''] ?? 0,
            span,
          },
          chooser,
        },
      };
    },
  ),
});

const WORD_NUMBERS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
};

/**
 * `effect.secret-number-wheel` (Wheel of Misfortune; CR 101.4, 608.2c): the three sentences of the secret numbers, the damage to those who chose the highest and the wheel for those who
 * didn't choose the lowest, joined by the segmenter. Not read: another range, another reward or penalty.
 */
export const EFFECT_SECRET_NUMBER_WHEEL = defineRule<Clauses>({
  id: 'effect.secret-number-wheel',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 101.4 (Handling Simultaneous Decisions)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    "each player secretly chooses a number 0 or greater, then all players reveal those numbers simultaneously and determine the highest and lowest numbers revealed this way. ~ deals damage equal to the highest number to each player who chose that number. Each player who didn't choose the lowest number discards their hand, then draws seven cards",
  ],
  rejects: [
    'each player secretly chooses a number 0 or greater, then all players reveal those numbers simultaneously',
    "each player secretly chooses a number 0 or greater, then all players reveal those numbers simultaneously and determine the highest and lowest numbers revealed this way. ~ deals damage equal to the lowest number to each player who chose that number. Each player who didn't choose the lowest number discards their hand, then draws seven cards",
  ],
  parse: single(
    'effect.secret-number-wheel',
    spanned(
      pattern(
        new RegExp(
          `each player secretly chooses a number 0 or greater, then all players reveal those numbers simultaneously and determine the highest and lowest numbers revealed this way\\. ~ deals damage equal to the highest number to each player who chose that number\\. each player who didn['’]t choose the lowest number discards their hand, then draws (two|three|four|five|six|seven) cards${NOT_IN_WORD}`,
          'iu',
        ),
      ),
    ),
    ({ value: m, span }) => ({
      verb: 'secretNumberWheel',
      args: {
        draw: {
          kind: 'number' as const,
          value: WORD_NUMBERS[m[1]?.toLowerCase() ?? ''] ?? 0,
          span,
        },
      },
    }),
  ),
});

/**
 * `effect.exile-one-of-them`: "exile one of them from your graveyard" (CR 603.2c, 608.2d, 400.7: of the cards a trigger about one or more cards is about, the controller exiles one that is
 * still in their graveyard; the choice is the offer). "You may" is the sentence's, read before the rule. Only your graveyard, one card, and "them" (the cards of the batch); "exile them", "exile one of them
 * from a graveyard", "exile two of them" are other instructions. The lowering reads it only in the body of a batch trigger.
 */
export const EFFECT_EXILE_ONE_OF_THEM = defineRule<Clauses>({
  id: 'effect.exile-one-of-them',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 400.7 (General)',
    'CR 701.13 (Exile)',
  ],
  examples: ['exile one of them from your graveyard', 'Exile one of them from your graveyard'],
  rejects: [
    'you may exile one of them from your graveyard',
    'exile them from your graveyard',
    'exile one of them',
    'exile one of them from a graveyard',
    "exile one of them from an opponent's graveyard",
    'exile two of them from your graveyard',
    'exile one of those from your graveyard',
    'exile one of them from your hand',
    'exile one of them from your graveyard and draw a card',
    'exile one of them from your graveyard then draw a card',
    'exile up to one of them from your graveyard',
    'exile one of it from your graveyard',
  ],
  parse: single(
    'effect.exile-one-of-them',
    sequence(
      literal('exile one of them from your graveyard'),
      pattern(/(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/u),
    ),
    () => ({ verb: 'exileOneOfThem', args: {} }),
  ),
});

/**
 * `effect.put-one-of-them-onto-battlefield`: "put one of them onto the battlefield" (issue 102, Colossal Grave-Reaver; CR 603.2c, 608.2d, 400.7, 110.2a): of the cards a batch of
 * cards put into a graveyard is about, the ones still there, the controller puts one onto the battlefield under their control. Only one card, "them" (the cards of the batch) and
 * the battlefield; the lowering reads it only in the body of a batch `putIntoGraveyard` trigger. Not read: "you may", tapped, "under its owner's control", "put them", another
 * destination, another number.
 */
export const EFFECT_PUT_ONE_OF_THEM_ONTO_BATTLEFIELD = defineRule<Clauses>({
  id: 'effect.put-one-of-them-onto-battlefield',
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 400.7 (General)',
    'CR 110.2a (Permanents)',
  ],
  examples: ['put one of them onto the battlefield', 'Put one of them onto the battlefield'],
  rejects: [
    'you may put one of them onto the battlefield',
    'put them onto the battlefield',
    'put one of them into your hand',
    'put one of them onto the battlefield tapped',
    "put one of them onto the battlefield under its owner's control",
    'put two of them onto the battlefield',
    'put one of those onto the battlefield',
    'put one of them onto the battlefield and draw a card',
    'put one of them',
  ],
  parse: single(
    'effect.put-one-of-them-onto-battlefield',
    sequence(
      literal('put one of them onto the battlefield'),
      pattern(/(?![\p{L}\p{N}])(?!\s+(?:and|then|tapped|under)(?![\p{L}\p{N}]))/u),
    ),
    () => ({ verb: 'putOneOfThem', args: {} }),
  ),
});

/**
 * `effect.put-one-per-graveyard`: "For each player, choose up to one target creature card in that player's graveyard. Put those cards onto the battlefield under your control." (issue 102,
 * Afterlife from the Loam; CR 115.1, 601.2c, 404.1, 110.2a): a slot of targets with none at least, one card in each player's graveyard at most (no two cards of one owner), all put onto
 * the battlefield under the controller's control. The two sentences are one instruction (`segment.ts`). Not read: another kind of card, "each opponent", another destination, "tapped".
 */
export const EFFECT_PUT_ONE_PER_GRAVEYARD = defineRule<Clauses>({
  id: 'effect.put-one-per-graveyard',
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 404.1 (Graveyard)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    "for each player, choose up to one target creature card in that player's graveyard. put those cards onto the battlefield under your control",
  ],
  rejects: [
    "for each player, choose up to one target creature card in that player's graveyard",
    "for each opponent, choose up to one target creature card in that player's graveyard. put those cards onto the battlefield under your control",
    "for each player, choose up to one target creature card in that player's graveyard. put those cards onto the battlefield",
    "for each player, choose up to one target artifact card in that player's graveyard. put those cards onto the battlefield under your control",
    "for each player, choose up to one target creature card in that player's graveyard. put those cards onto the battlefield tapped under your control",
  ],
  parse: (ctx, pos) => {
    const id = 'effect.put-one-per-graveyard';
    const r = spanned(
      pattern(
        /for each player, choose up to one target creature card in that player['’]s graveyard\. put those cards onto the battlefield under your control(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const objects: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: { types: ['creature'], zone: 'graveyard', card: true, raw: 'creature card' },
      upTo: false,
      plural: true,
      other: false,
      anyNumber: true,
      differentControllers: true,
      span,
      rule: id,
    };
    return {
      ok: true,
      value: [makeClause(id, 'putOnePerGraveyard', { objects }, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.play-chosen-void-card`: "Choose an exiled card an opponent owns with a void counter on it. You may play it this turn without paying its mana cost." (issue 102, Dauthi Voidwalker;
 * CR 608.2d, 601.2, 305.1, 118.9, 122.1): the controller chooses one such card in exile and may play it this turn for no mana cost. Two sentences that `segment.ts` keeps together. The
 * engine's `mayPlayCounterCard`. Not read: another counter, "target", your own cards, "cast" only, paying the mana cost, "until end of turn" spelled otherwise.
 */
export const EFFECT_PLAY_CHOSEN_VOID_CARD = defineRule<Clauses>({
  id: 'effect.play-chosen-void-card',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 601.2 (Casting Spells)',
    'CR 118.9 (Alternative Costs)',
    'CR 122.1 (Counters)',
  ],
  examples: [
    'choose an exiled card an opponent owns with a void counter on it. you may play it this turn without paying its mana cost',
  ],
  rejects: [
    'choose an exiled card an opponent owns with a void counter on it',
    'choose an exiled card an opponent owns with a void counter on it. you may play it this turn',
    'choose an exiled card an opponent owns with a time counter on it. you may play it this turn without paying its mana cost',
    'choose an exiled card you own with a void counter on it. you may play it this turn without paying its mana cost',
    'choose target exiled card an opponent owns with a void counter on it. you may play it this turn without paying its mana cost',
    'choose an exiled card an opponent owns with a void counter on it. you may cast it this turn without paying its mana cost',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.play-chosen-void-card';
    const r = spanned(
      pattern(
        /choose an exiled card an opponent owns with a void counter on it\. you may play it this turn without paying its mana cost(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    return { ok: true, value: [makeClause(id, 'mayPlayVoidCard', {}, span)], pos: r.pos };
  },
});

/**
 * `effect.shuffle-cards-into-library`: "shuffle any number of target cards from your graveyard into your library", "shuffle target card from your graveyard into your library" (CR 701.24c,
 * 701.24d, 404.1: the cards go into your library, which is shuffled even when no card is there). The cards are the targets of a phrase of your own graveyard, one or any number. Not read: a
 * graveyard that is not yours, "their library", "on top of", a list, "all", "up to", a count.
 */
export const EFFECT_SHUFFLE_CARDS_INTO_LIBRARY = defineRule<Clauses>({
  id: 'effect.shuffle-cards-into-library',
  family: 'effect',
  leading: ['shuffle'],
  cites: [
    'CR 701.24c (Shuffle)',
    'CR 701.24d (Shuffle)',
    'CR 404.1 (Graveyard)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    'shuffle any number of target cards from your graveyard into your library',
    'shuffle target card from your graveyard into your library',
    'shuffle target creature card from your graveyard into your library',
    'shuffle any number of target creature cards from your graveyard into your library',
    'shuffle up to two target cards from your graveyard into your library',
    'Shuffle any number of target cards from your graveyard into your library',
  ],
  rejects: [
    'shuffle any number of target cards from a graveyard into your library',
    "shuffle any number of target cards from an opponent's graveyard into your library",
    'shuffle any number of target cards from your graveyard into their library',
    "shuffle any number of target cards from your graveyard into its owner's library",
    'shuffle any number of target cards from your graveyard on top of your library',
    'shuffle any number of target cards from your graveyard',
    'shuffle your graveyard into your library',
    'shuffle all cards from your graveyard into your library',
    'shuffle any number of cards from your graveyard into your library',
    'shuffle any number of target cards from your graveyard into your library and draw a card',
    'shuffle target card from your graveyard into your library, then draw a card',
    'shuffle target creature into your library',
    'shuffle any number of target creatures into your library',
  ],
  parse: single(
    'effect.shuffle-cards-into-library',
    sequence(
      literal('shuffle '),
      satisfy(
        family<IrNoun>('noun', {
          only: ['noun.target-graveyard-card', 'noun.any-number-target-graveyard-cards'],
        }),
        // Your graveyard only: the cards go into your library.
        (noun) => noun.filter.controller === 'you' && noun.det === 'target',
      ),
      literal(' into your library'),
      pattern(/(?![\p{L}\p{N}])(?!\s*(?:,|and|then)(?![\p{L}\p{N}]))/u),
    ),
    ([, objects]) => ({ verb: 'shuffleIntoLibrary', args: { objects } }),
  ),
});

/**
 * `effect.deal-damage-to-itself`: "each creature deals damage to itself equal to its power" (CR 120.3, 608.2h: each creature of the group is a source of damage that it is dealt, as much
 * as its power). A group of permanents with "each" and a kind; "equal to its power" only. Not read: another amount, another recipient, a target, "deals damage to each other", "deals damage
 * to itself equal to its toughness".
 */
export const EFFECT_DEAL_DAMAGE_TO_ITSELF = defineRule<Clauses>({
  id: 'effect.deal-damage-to-itself',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 120.8 (Damage)',
    'CR 608.2h (Resolving Spells and Abilities)',
    'CR 208.1 (Power and Toughness)',
  ],
  examples: [
    'each creature deals damage to itself equal to its power',
    'each creature you control deals damage to itself equal to its power',
    'each creature an opponent controls deals damage to itself equal to its power',
    'each other creature deals damage to itself equal to its power',
    'each nonland permanent deals damage to itself equal to its power',
    'Each creature deals damage to itself equal to its power',
  ],
  rejects: [
    'each creature deals damage to itself equal to its toughness',
    'each creature deals damage to itself',
    'each creature deals 2 damage to itself',
    'each creature deals damage to you equal to its power',
    'each creature deals damage to each opponent equal to its power',
    'each creature deals damage to itself equal to its power and gains flying',
    'each creature deals damage to itself equal to its power, then draw a card',
    'each creature deals damage to itself equal to that creature’s power',
    'target creature deals damage to itself equal to its power',
    'each creature deal damage to itself equal to its power',
    'each creature deals damage to itself equal to its power.',
  ],
  parse: single(
    'effect.deal-damage-to-itself',
    sequence(
      family<IrNoun>('noun', { only: ['noun.each-permanent'] }),
      pattern(
        new RegExp(
          ` deals damage to itself equal to its power${NOT_IN_WORD}(?!\\s*(?:,|and|then)${NOT_IN_WORD})`,
          'iu',
        ),
      ),
    ),
    ([objects]) => ({ verb: 'dealDamageToSelf', args: { objects } }),
  ),
});

/** Quiet: each starts like a rule that reads other lines ("each creature ...", "shuffle ...", "exile ...") and must leave those where they were. */
export const LOREHOLD_G1_EFFECT_RULES = [
  quietly(EFFECT_REPEAT_PROCESS),
  quietly(EFFECT_REPEAT_PROCESS_ANY_NUMBER),
  quietly(EFFECT_PUT_BATCH_ONTO_BATTLEFIELD_TAPPED),
  quietly(EFFECT_EXCHANGE_HAND_WITH_LIBRARY_TOP),
  quietly(EFFECT_SEARCH_OPPONENT_PICKS),
  quietly(EFFECT_SEARCH_OPPONENT_PICKS_TO_HAND),
  quietly(EFFECT_SECRET_NUMBER_WHEEL),
  quietly(EFFECT_EXILE_ONE_OF_THEM),
  quietly(EFFECT_PUT_ONE_PER_GRAVEYARD),
  quietly(EFFECT_PLAY_CHOSEN_VOID_CARD),
  quietly(EFFECT_PUT_ONE_OF_THEM_ONTO_BATTLEFIELD),
  quietly(EFFECT_SHUFFLE_CARDS_INTO_LIBRARY),
  quietly(EFFECT_DEAL_DAMAGE_TO_ITSELF),
];
