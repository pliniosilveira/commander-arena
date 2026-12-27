/**
 * Lowerings of the Quandrix Unlimited deck, group D2: the instructions that reveal as many cards as an X says and put the cards of one kind onto the battlefield tapped, the rest on the
 * bottom of the library in a random order. Same contract as effects.ts: each declares the engine features it needs and is checked before it runs.
 */
import type { CardType } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure, operand } from './clauses';
import { lowerFilter, playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * "Reveal cards from the top of your library until you reveal X land cards. Put those land cards onto the battlefield tapped and the rest on the bottom of your library in a random
 * order." (CR 701.20, 401.4, 107.3a): the engine's `revealUntil` with a `count` (the X) that puts the cards found onto the battlefield tapped.
 */
const REVEAL_UNTIL_X: Lowering<IrClause, Effects> = {
  head: 'revealUntilX',
  id: 'lower.reveal-until-x',
  needs: ['effect:revealUntil', 'ability:revealUntilCount', 'amount:x'],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        {
          kind: 'revealUntil',
          filter: filter.value,
          count: count.value,
          put: 'battlefield',
          tapped: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal cards from the top of your library until you reveal X creature cards. Put all creature cards revealed this way into your graveyard, then put the rest on the bottom of your library
 * in a random order." (Death Toll deck group B, CR 701.20, 401.4, 107.3a): the engine's `revealUntil` with a `count` (the X) that puts the cards found into the graveyard.
 */
const REVEAL_UNTIL_X_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'revealUntilXGraveyard',
  id: 'lower.reveal-until-x-graveyard',
  needs: [
    'effect:revealUntil',
    'ability:revealUntilCount',
    'ability:revealUntilGraveyard',
    'amount:x',
  ],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [{ kind: 'revealUntil', filter: filter.value, count: count.value, put: 'graveyard' }],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal the top X cards of your library. Put all land cards from among them onto the battlefield tapped and the rest on the bottom of your library in a random order." (CR 701.20,
 * 401.4, 107.3a): the engine's `lookAtTop` of a reveal (`revealAll`) that takes every card of the kind (`take.all`) onto the battlefield tapped. The cards put are `moved`.
 */
const REVEAL_TOP_PUT_ALL: Lowering<IrClause, Effects> = {
  head: 'revealTopPutAll',
  id: 'lower.reveal-top-put-all',
  needs: ['effect:lookAtTop', 'ability:lookTakeAll', 'amount:x'],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          revealAll: true,
          take: { filter: filter.value, max: 1, to: 'battlefield', tapped: true, all: true },
          rest: 'bottomRandom',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Untap those lands." (CR 701.26a, 608.2c): the lands the instruction before it put onto the battlefield (`moved`), which only a reveal of the top that put cards there names; after any
 * other instruction "those lands" has no group and the clause is refused.
 */
const UNTAP_MOVED: Lowering<IrClause, Effects> = {
  head: 'untapMoved',
  id: 'lower.untap-moved',
  needs: ['effect:untap', 'selector:moved'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'lookAtTop') return failure(clause);
    return { ok: true, value: [{ kind: 'untap', objects: { kind: 'moved' } }], rule: clause.rule };
  },
};

/**
 * "Reveal cards from the top of your library until you reveal that many creature cards. Put all creature cards revealed this way onto the battlefield, then shuffle the rest of the
 * revealed cards into your library." (Mass Polymorph, CR 701.20, 701.24, 608.2c): the engine's `revealUntil` with the creatures the exile before it exiled as its `count`, the rest left in
 * the library (`rest: 'stay'`), then a `shuffle`. "That many" is the exile of the instruction before; after any other instruction the clause is refused.
 */
const REVEAL_UNTIL_THAT_MANY: Lowering<IrClause, Effects> = {
  head: 'revealUntilThatMany',
  id: 'lower.reveal-until-that-many',
  needs: ['effect:revealUntil', 'ability:revealUntilCount', 'effect:shuffle'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'exile') return failure(clause);
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'revealUntil',
          filter: filter.value,
          count: { kind: 'thisWay', what: 'exiledCreatures' },
          put: 'battlefield',
          rest: 'stay',
        },
        { kind: 'shuffle', player: { kind: 'you' } },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies sacrificed this way. Put those cards onto the battlefield and
 * the rest on the bottom of your library in a random order." (Empty the Laboratory, CR 701.20, 701.21a, 608.2c): the engine's `revealUntil` with the permanents the sacrifice before it
 * sacrificed as its `count`; the cards found enter together, the rest go to the bottom in a random order. After any other instruction the clause is refused (the sacrifice must be the
 * one right before it, which `thisWaysAreSupported` checks says the same permanents).
 */
const REVEAL_UNTIL_NUMBER_SACRIFICED: Lowering<IrClause, Effects> = {
  head: 'revealUntilNumberSacrificed',
  id: 'lower.reveal-until-number-sacrificed',
  needs: ['effect:revealUntil', 'ability:revealUntilCount'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'sacrifice') return failure(clause);
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        { kind: 'revealUntil', filter: filter.value, count: count.value, put: 'battlefield' },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Target opponent reveals cards from the top of their library until they reveal a historic permanent card. You put that card onto the battlefield under your control and lose life equal to that
 * permanent's mana value. That player puts the rest of the revealed cards on the bottom of their library in a random order." (Jhoira, Weatherlight Corsair, issue 81, CR 701.20, 401.4,
 * 110.2a, 119.3): the engine's `revealUntil` of that player's library with the card found left in it, then `moveToZone` of that card onto the battlefield under the controller's control and the
 * life lost, the mana value of the permanent that entered.
 */
const REVEAL_UNTIL_TAKE_AND_LOSE_LIFE: Lowering<IrClause, Effects> = {
  head: 'revealUntilTakeAndLoseLife',
  id: 'lower.reveal-until-take-and-lose-life',
  needs: [
    'effect:revealUntil',
    'effect:moveToZone',
    'effect:loseLife',
    'selector:moved',
    'amount:manaValueOf',
  ],
  lower(clause, ctx) {
    const player = operand(clause, 'player');
    const card = arg(clause, 'card');
    if (player?.kind !== 'noun' || card?.kind !== 'noun') return failure(clause);
    // Only "target opponent": the player is chosen as the ability is put on the stack.
    if (player.det !== 'target' || player.filter.player !== 'opponent') return failure(clause);
    const from = playerSelectorOf(player, ctx);
    if (!from.ok) return from;
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        { kind: 'revealUntil', filter: filter.value, put: 'none', from: from.value },
        { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'battlefield', controller: 'you' },
        {
          kind: 'loseLife',
          player: { kind: 'you' },
          amount: { kind: 'manaValueOf', of: { kind: 'moved' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "That creature's controller reveals cards from the top of their library until they reveal a creature card. The player puts that card onto the battlefield and the rest on the bottom of their
 * library in any order." (Proteus Staff, issue 81, CR 701.20, 401.4, 110.2a, 608.2h): the engine's `revealUntil` of the library of the controller of the creature an earlier instruction named, the
 * card put under that player's control and the order of the rest chosen by the owner of the library.
 */
const REVEAL_UNTIL_PUTS_OWN: Lowering<IrClause, Effects> = {
  head: 'revealUntilPutsOwn',
  id: 'lower.reveal-until-puts-own',
  needs: ['effect:revealUntil', 'ability:revealUntilCount'],
  lower(clause, ctx) {
    const player = operand(clause, 'player');
    const card = arg(clause, 'card');
    if (player?.kind !== 'noun' || card?.kind !== 'noun') return failure(clause);
    // "That permanent" (Wild Magic Surge, CR 608.2h) is the one target of the text, whose card types the engine reads as it last existed.
    if (
      card.filter.sharesCardTypeWithTarget === true &&
      (ctx.targets.length !== 1 || ctx.targets[0]?.what.kind !== 'object')
    ) {
      return failure(clause);
    }
    const from = playerSelectorOf(player, ctx);
    if (!from.ok) return from;
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'revealUntil',
          filter: filter.value,
          put: 'battlefield',
          from: from.value,
          putUnder: 'revealer',
          // Without `rest` the rest goes to the bottom in a random order (CR 401.4).
          ...(arg(clause, 'random') === undefined ? { rest: 'bottomChosen' as const } : {}),
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "That player reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under your control. That player puts the rest of the revealed
 * cards into their graveyard." (Curse of Unbinding, CR 701.20, 404.1, 110.2a): the engine's `revealUntil` of the library of the player of the event, the card found put onto the battlefield
 * under the controller's control and the rest into the graveyard of their owner. "That player" must be the player of the trigger (`triggerPlayer`): a text with none to point at is refused.
 */
const REVEAL_UNTIL_THAT_PLAYER_PUTS_REST_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'revealUntilThatPlayerPutsRestGraveyard',
  id: 'lower.reveal-until-that-player-puts-rest-graveyard',
  needs: ['effect:revealUntil', 'selector:triggerPlayer'],
  lower(clause, ctx) {
    const player = operand(clause, 'player');
    const card = arg(clause, 'card');
    if (player?.kind !== 'noun' || card?.kind !== 'noun') return failure(clause);
    const from = playerSelectorOf(player, ctx);
    if (!from.ok) return from;
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'revealUntil',
          filter: filter.value,
          put: 'battlefield',
          from: from.value,
          rest: 'graveyard',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "~'s owner shuffles it into their library. If that player does, they reveal cards from the top of that library until a card named ~ is revealed. The player puts that card onto the
 * battlefield and all other cards revealed this way into their graveyard." (Mirror-Mad Phantasm, CR 701.24, 701.20, 400.7, 108.3, 110.2a, 404.1): the engine's `moveToZone` of the permanent
 * with the ability into its owner's library; if it moved, the owner shuffles and the engine's `revealUntil` of the owner's library for a card with the card's own name puts that card
 * onto the battlefield under the owner's control and every other card revealed into the graveyard. The name is the card's own whole name (a shorter name for it is refused).
 */
const SHUFFLE_SELF_REVEAL_UNTIL_NAMED: Lowering<IrClause, Effects> = {
  head: 'shuffleSelfRevealUntilNamed',
  id: 'lower.shuffle-self-reveal-until-named',
  needs: [
    'effect:moveToZone',
    'effect:shuffle',
    'effect:revealUntil',
    'effect:conditional',
    'condition:movedAtLeast',
    'selector:ownerOf',
    'selector:named',
  ],
  lower(clause, ctx) {
    const player = operand(clause, 'player');
    if (player?.kind !== 'noun' || player.det !== 'ownerOf' || player.of?.det !== 'self') {
      return failure(clause);
    }
    if (ctx.selfName === '' || ctx.selfName !== ctx.cardName) return failure(clause);
    const owner = { kind: 'ownerOf', of: { kind: 'this' } } as const;
    return {
      ok: true,
      value: [
        { kind: 'moveToZone', objects: { kind: 'this' }, to: 'library' },
        {
          kind: 'conditional',
          condition: { kind: 'movedAtLeast', count: 1 },
          effect: {
            kind: 'sequence',
            effects: [
              { kind: 'shuffle', player: owner },
              {
                kind: 'revealUntil',
                // The card named is this card: it has the types of the face, so it is never an Aura unless this card is (CR 303.4f).
                filter: { named: ctx.selfName, types: ctx.faceTypes as CardType[] },
                put: 'battlefield',
                from: owner,
                putUnder: 'revealer',
                rest: 'graveyard',
              },
            ],
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * Eladamri, Korvecdal (CR 701.20a, 608.2d): the engine's `chooseOne` between the top card of the library (`revealTopCard`, put onto the battlefield if it is a creature card) and a creature
 * card of the hand put onto the battlefield.
 */
const REVEAL_HAND_OR_TOP_PUT_CREATURE: Lowering<IrClause, Effects> = {
  head: 'revealHandOrTopPutCreature',
  id: 'lower.reveal-hand-or-top-put-creature',
  needs: [
    'effect:chooseOne',
    'effect:revealTopCard',
    'effect:conditional',
    'condition:objectMatches',
    'effect:moveToZone',
    'selector:choose',
    'selector:moved',
  ],
  lower(clause) {
    return {
      ok: true,
      value: [
        {
          kind: 'chooseOne',
          options: [
            {
              label: 'the top card of your library',
              effect: {
                kind: 'sequence',
                effects: [
                  { kind: 'revealTopCard', player: { kind: 'you' } },
                  {
                    kind: 'conditional',
                    condition: {
                      kind: 'objectMatches',
                      of: { kind: 'moved' },
                      filter: { types: ['creature'] },
                    },
                    effect: {
                      kind: 'moveToZone',
                      objects: { kind: 'moved' },
                      to: 'battlefield',
                      controller: 'you',
                    },
                  },
                ],
              },
            },
            {
              label: 'a creature card from your hand',
              effect: {
                kind: 'moveToZone',
                objects: {
                  kind: 'choose',
                  filter: { zone: 'hand', types: ['creature'], controller: 'you' },
                  count: 1,
                },
                to: 'battlefield',
                controller: 'you',
              },
            },
          ],
        },
      ],
      rule: clause.rule,
    };
  },
};

export const QUANDRIX_D2_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_HAND_OR_TOP_PUT_CREATURE,
  REVEAL_UNTIL_X,
  REVEAL_UNTIL_X_GRAVEYARD,
  REVEAL_TOP_PUT_ALL,
  UNTAP_MOVED,
  REVEAL_UNTIL_THAT_MANY,
  REVEAL_UNTIL_NUMBER_SACRIFICED,
  REVEAL_UNTIL_TAKE_AND_LOSE_LIFE,
  REVEAL_UNTIL_PUTS_OWN,
  REVEAL_UNTIL_THAT_PLAYER_PUTS_REST_GRAVEYARD,
  SHUFFLE_SELF_REVEAL_UNTIL_NAMED,
];
