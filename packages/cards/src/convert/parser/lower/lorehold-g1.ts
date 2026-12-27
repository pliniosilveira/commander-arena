/**
 * Lowerings of group 1 of the Lorehold Spirit deck (issue 86): the exile of one of the cards a batch of discards is about, the shuffle of cards of the graveyard into the library and the
 * damage each creature deals to itself. "Repeat this process once" is lowered with the sentences around it (`lower/sentences.ts`), which know what the process is.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure, operand } from './clauses';
import { objectSelectorOf, playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * "You may exile one of them from your graveyard." (CR 603.2c, 608.2d, 400.7): the engine's `exileFromTriggerCards`, which asks the controller to choose none or one of the cards that
 * triggered the ability that are still in their graveyard. Only in the body of a trigger about a batch of discards ("one or more nonland cards"), whose cards "them" names; the text must
 * say "you may" (the choice of none is the offer, so an exile that is not optional is not run). The card exiled is what "it" names afterwards ("If you do, you may cast it this turn").
 */
const EXILE_ONE_OF_THEM: Lowering<IrClause, Effects> = {
  head: 'exileOneOfThem',
  id: 'lower.exile-one-of-them',
  needs: ['effect:exileFromTriggerCards'],
  // The sentence's "you may" and the engine's choice are the same offer: asked once, a choice of none or one card.
  acceptsOptional: true,
  lower(clause, ctx) {
    if (!clause.optional || !ctx.discardBatchTrigger) return failure(clause);
    ctx.exiled = 'cards';
    return { ok: true, value: [{ kind: 'exileFromTriggerCards' }], rule: clause.rule };
  },
};

/**
 * "Put one of them onto the battlefield." (issue 102, Colossal Grave-Reaver; CR 603.2c, 608.2d, 400.7, 110.2a): the engine's `putOneOfTriggerCards`, which asks the controller to
 * choose one of the cards that triggered the ability that are still in a graveyard. Only in the body of a trigger about a batch of cards put into a graveyard.
 */
const PUT_ONE_OF_THEM: Lowering<IrClause, Effects> = {
  head: 'putOneOfThem',
  id: 'lower.put-one-of-them',
  needs: ['effect:putOneOfTriggerCards'],
  lower(clause, ctx) {
    if (clause.optional || !ctx.graveyardBatchTrigger) return failure(clause);
    return { ok: true, value: [{ kind: 'putOneOfTriggerCards' }], rule: clause.rule };
  },
};

/**
 * "Put them onto the battlefield tapped." (Hedge Shredder; CR 603.2c, 608.2c, 400.7, 110.2a): the engine's `moveToZone` of `triggerCards` (the cards of the batch still in the
 * graveyard) onto the battlefield tapped under the controller's control. Only in the body of a trigger about a batch of cards put into a graveyard, mandatory.
 */
const PUT_BATCH_ONTO_BATTLEFIELD: Lowering<IrClause, Effects> = {
  head: 'putBatchOntoBattlefield',
  id: 'lower.put-batch-onto-battlefield',
  needs: ['effect:moveToZone', 'selector:triggerCards'],
  lower(clause, ctx) {
    if (clause.optional || !ctx.graveyardBatchTrigger || ctx.targets.length > 0) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: { kind: 'triggerCards' },
          to: 'battlefield',
          controller: 'you',
          tapped: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Exile any number of cards from your hand face down. Put that many cards from the top of your library into your hand. Then ... in any order." (Scroll Rack): one engine effect. */
const EXCHANGE_HAND_WITH_LIBRARY_TOP: Lowering<IrClause, Effects> = {
  head: 'exchangeHandWithLibraryTop',
  id: 'lower.exchange-hand-with-library-top',
  needs: ['effect:exchangeHandWithLibraryTop'],
  lower(clause) {
    if (clause.optional) return failure(clause);
    return { ok: true, value: [{ kind: 'exchangeHandWithLibraryTop' }], rule: clause.rule };
  },
};

/**
 * "Search your library for up to four cards with different names and reveal them. Target opponent chooses two of those cards. ..." (Gifts Ungiven; CR 701.23, 201.2b, 115.1, 608.2d):
 * a search whose first destination, the graveyard, takes what the targeted opponent picks, and the hand the rest.
 */
const SEARCH_OPPONENT_PICKS: Lowering<IrClause, Effects> = {
  head: 'searchOpponentPicks',
  id: 'lower.search-opponent-picks',
  needs: ['effect:search', 'selector:target'],
  lower(clause, ctx) {
    const found = arg(clause, 'found');
    const picked = arg(clause, 'picked');
    const opponent = operand(clause, 'chooser');
    if (
      clause.optional ||
      found?.kind !== 'number' ||
      picked?.kind !== 'number' ||
      opponent?.kind !== 'noun'
    ) {
      return failure(clause);
    }
    const chooser = playerSelectorOf(opponent, ctx);
    if (!chooser.ok) return chooser;
    return {
      ok: true,
      value: [
        {
          kind: 'search',
          player: { kind: 'you' },
          filter: {},
          max: found.value,
          differentNames: true,
          opponentPicks: { chooser: chooser.value },
          destinations: [
            { zone: 'graveyard', count: picked.value },
            { zone: 'hand', count: 'rest' },
          ],
          reveal: true,
          shuffle: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Search your library for three cards and reveal them. Target opponent chooses one. Put that card into your hand and the rest into your graveyard. Then shuffle." (Intuition; CR 701.23d,
 * 608.2d): a search of the library for that many cards of any kind, the targeted opponent picking the one that goes to the hand.
 */
const SEARCH_OPPONENT_PICKS_TO_HAND: Lowering<IrClause, Effects> = {
  head: 'searchOpponentPicksToHand',
  id: 'lower.search-opponent-picks-to-hand',
  needs: ['effect:search', 'selector:target'],
  lower(clause, ctx) {
    const found = arg(clause, 'found');
    const opponent = operand(clause, 'chooser');
    if (clause.optional || found?.kind !== 'number' || opponent?.kind !== 'noun') {
      return failure(clause);
    }
    const chooser = playerSelectorOf(opponent, ctx);
    if (!chooser.ok) return chooser;
    return {
      ok: true,
      value: [
        {
          kind: 'search',
          player: { kind: 'you' },
          filter: {},
          max: found.value,
          opponentPicks: { chooser: chooser.value },
          destinations: [
            { zone: 'hand', count: 1 },
            { zone: 'graveyard', count: 'rest' },
          ],
          reveal: true,
          shuffle: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/** Wheel of Misfortune (CR 101.4, 608.2c): the secret numbers, the damage to those who chose the highest, then those not lowest discard their hands and draw. */
const SECRET_NUMBER_WHEEL: Lowering<IrClause, Effects> = {
  head: 'secretNumberWheel',
  id: 'lower.secret-number-wheel',
  needs: [
    'effect:secretNumbers',
    'effect:dealDamage',
    'effect:discard',
    'effect:draw',
    'selector:eachPlayerByNumber',
    'amount:highestSecretNumber',
  ],
  lower(clause) {
    const draw = arg(clause, 'draw');
    if (clause.optional || draw?.kind !== 'number') return failure(clause);
    const notLowest = { kind: 'eachPlayerByNumber', number: 'notLowest' } as const;
    return {
      ok: true,
      value: [
        { kind: 'secretNumbers' },
        {
          kind: 'dealDamage',
          amount: { kind: 'highestSecretNumber' },
          to: { kind: 'eachPlayerByNumber', number: 'highest' },
        },
        { kind: 'discard', player: notLowest, count: 0, hand: true },
        { kind: 'draw', player: notLowest, count: draw.value },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "For each player, choose up to one target creature card in that player's graveyard. Put those cards onto the battlefield under your control." (issue 102, Afterlife from the Loam,
 * CR 115.1, 404.1, 110.2a): the engine's `moveToZone` of a slot of targets with different owners (`differentControllers`, one card of each graveyard) onto the battlefield under the
 * controller's control. The cards put there are `moved` for the sentence after it.
 */
const PUT_ONE_PER_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'putOnePerGraveyard',
  id: 'lower.put-one-per-graveyard',
  needs: ['effect:moveToZone', 'selector:target'],
  lower(clause, ctx) {
    const named = arg(clause, 'objects');
    if (named?.kind !== 'noun') return failure(clause);
    const objects = objectSelectorOf(named, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'moveToZone', objects: objects.value, to: 'battlefield', controller: 'you' }],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose an exiled card an opponent owns with a void counter on it. You may play it this turn without paying its mana cost." (issue 102, Dauthi Voidwalker, CR 608.2d, 601.2, 118.9, 122.1):
 * the engine's `mayPlayCounterCard` with the void counter, for no mana cost.
 */
const PLAY_VOID_CARD: Lowering<IrClause, Effects> = {
  head: 'mayPlayVoidCard',
  id: 'lower.play-void-card',
  needs: ['effect:mayPlayCounterCard'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'mayPlayCounterCard', counter: 'void', free: true }],
    rule: clause.rule,
  }),
};

/**
 * "Shuffle any number of target cards from your graveyard into your library." (CR 701.24c, 701.24d, 404.1): the engine's `moveToZone` of the targets to the library and then the
 * `shuffle` of the controller, which happens even with no target (CR 701.24d). The targets are a slot of the ability (a spell's or an ability's), any number of them for `anyNumber`.
 */
const SHUFFLE_INTO_LIBRARY: Lowering<IrClause, Effects> = {
  head: 'shuffleIntoLibrary',
  id: 'lower.shuffle-into-library',
  needs: ['effect:moveToZone', 'effect:shuffle', 'selector:target'],
  lower(clause, ctx) {
    const named = arg(clause, 'objects');
    if (named?.kind !== 'noun' || named.det !== 'target') return failure(clause);
    const objects = objectSelectorOf(named, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'target') return failure(clause);
    const effects: Effect[] = [
      { kind: 'moveToZone', objects: objects.value, to: 'library' },
      { kind: 'shuffle', player: { kind: 'you' } },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * "Shuffle this card into your library from your graveyard." (Kogla and Yidaro, CR 701.24c, 701.24d): in an activated ability whose cost discards the card, the engine's `moveToZone` of
 * `thisCard` in the graveyard to the library, then the `shuffle`, which happens even when the card has left the graveyard.
 */
const SHUFFLE_SELF_FROM_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'shuffleSelfFromGraveyard',
  id: 'lower.shuffle-self-from-graveyard',
  needs: ['effect:moveToZone', 'effect:shuffle'],
  lower(clause, ctx) {
    if (!ctx.discardsSelf) return failure(clause);
    const effects: Effect[] = [
      { kind: 'moveToZone', objects: { kind: 'thisCard', zone: 'graveyard' }, to: 'library' },
      { kind: 'shuffle', player: { kind: 'you' } },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * "Each creature deals damage to itself equal to its power." (CR 120.3, 608.2h): the engine's `dealDamageToSelf` of the group. The group is an `each` selector of permanents on the
 * battlefield.
 */
const DEAL_DAMAGE_TO_SELF: Lowering<IrClause, Effects> = {
  head: 'dealDamageToSelf',
  id: 'lower.deal-damage-to-self',
  needs: ['effect:dealDamageToSelf', 'selector:each'],
  lower(clause, ctx) {
    const named = arg(clause, 'objects');
    if (named?.kind !== 'noun' || named.det !== 'each') return failure(clause);
    const objects = objectSelectorOf(named, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'each') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'dealDamageToSelf', objects: objects.value }],
      rule: clause.rule,
    };
  },
};

export const LOREHOLD_G1_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_ONE_OF_THEM,
  PUT_ONE_OF_THEM,
  PUT_BATCH_ONTO_BATTLEFIELD,
  EXCHANGE_HAND_WITH_LIBRARY_TOP,
  SEARCH_OPPONENT_PICKS,
  SEARCH_OPPONENT_PICKS_TO_HAND,
  SECRET_NUMBER_WHEEL,
  PUT_ONE_PER_GRAVEYARD,
  PLAY_VOID_CARD,
  SHUFFLE_INTO_LIBRARY,
  SHUFFLE_SELF_FROM_GRAVEYARD,
  DEAL_DAMAGE_TO_SELF,
];
