/**
 * The lowerings of `rules/effect/impulse-exile.ts` (Thief of Sanity, Gonti, Canny Acquisitor, Dream-Thief's Bandana, Siphon Insight): the engine's `lookAtTop` of the library of another
 * player, one card of it exiled face down and remembered by nobody, which the permission after it (`mayPlay` of `moved`, `lower.may-play`) names.
 */
import type { IrClause } from '../ir/types';
import { revealHandFilter } from '../reveal-hand-filters';
import { amountArg, arg, type Effects, failure } from './clauses';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * "Look at the top card of that player's library, then exile it face down", "look at the top three cards of that player's library, exile one of them face down, then put the rest into
 * their graveyard", "look at the top two cards of target opponent's library. Exile one of them face down and put the other on the bottom of that library" (CR 401.2, 406.3, 701.20): the
 * engine's `lookAtTop` of the library of the player the noun names, one card taken (min and max 1) and exiled face down, the rest in the graveyard of their owner or on the bottom of the
 * library in a random order (with one card left, that is the bottom). The controller looked at the card, so the permission after it may look at it too (`ctx.exiledLookedAt`).
 */
export const LOOK_EXILE_FACE_DOWN_ONE: Lowering<IrClause, Effects> = {
  head: 'lookExileFaceDownOne',
  id: 'lower.look-exile-face-down-one',
  needs: ['effect:lookAtTop', 'ability:lookTakeFromPlayer'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const owner = arg(clause, 'from');
    if (owner?.kind !== 'noun') return failure(clause);
    const from = playerSelectorOf(owner, ctx);
    if (!from.ok) return from;
    const graveyard = arg(clause, 'restGraveyard')?.kind === 'flag';
    ctx.exiled = 'top';
    ctx.exiledFaceDown = true;
    ctx.exiledLookedAt = true;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          from: from.value,
          take: { filter: {}, max: 1, min: 1, to: 'exileFaceDownUnlinked' },
          rest: graveyard ? 'graveyard' : 'bottomRandom',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Its controller looks at the top card of that opponent's library and exiles it face down. They may play that card for as long as it remains exiled. Mana of any type can be spent to
 * cast a spell this way." (Gonti, Night Minister; CR 401.2, 406.3, 609.4b): of a trigger about a creature that damaged a player, that creature's controller does it all as themselves.
 */
export const CONTROLLER_LOOK_EXILE_PLAY: Lowering<IrClause, Effects> = {
  head: 'controllerLookExilePlay',
  id: 'lower.controller-look-exile-play',
  needs: [
    'effect:forEachPlayer',
    'effect:lookAtTop',
    'effect:mayPlay',
    'ability:lookTakeFromPlayer',
    'selector:controllerOf',
    'selector:triggerSubject',
    'selector:triggerPlayer',
  ],
  lower(clause, ctx) {
    if (ctx.thatPlayer?.selector.kind !== 'triggerPlayer') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'forEachPlayer',
          players: { kind: 'controllerOf', of: { kind: 'triggerSubject' } },
          runsAs: 'each',
          effect: {
            kind: 'sequence',
            effects: [
              {
                kind: 'lookAtTop',
                count: 1,
                from: { kind: 'triggerPlayer' },
                take: { filter: {}, max: 1, min: 1, to: 'exileFaceDownUnlinked' },
                rest: 'bottomRandom',
              },
              {
                kind: 'mayPlay',
                objects: { kind: 'moved' },
                lasts: 'whileExiled',
                lookAt: true,
                anyManaType: true,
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
 * "Look at the top nine cards of target opponent's library, exile two of them face down, then put the rest on the bottom of their library in a random order" (Black Cat, Cunning Thief) and
 * "look at the top two cards of target opponent's library and exile those cards face down" (Petty Larceny; CR 401.2, 406.3, 701.20): the engine's `lookAtTop` of the library of the player
 * the noun names with a fixed number of cards taken (`min` and `max` alike) into exile face down, remembered by nobody, the rest on the bottom of the library in a random order. The
 * controller looked at the cards, so the permission after it may look at them (`ctx.exiledLookedAt`).
 */
export const LOOK_EXILE_FACE_DOWN_MANY: Lowering<IrClause, Effects> = {
  head: 'lookExileFaceDownMany',
  id: 'lower.look-exile-face-down-many',
  needs: ['effect:lookAtTop', 'ability:lookTakeFromPlayer'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const taken = amountArg(clause, 'taken', ctx);
    if (!taken.ok) return taken;
    if (typeof taken.value !== 'number' || taken.value < 1) return failure(clause);
    const owner = arg(clause, 'from');
    if (owner?.kind !== 'noun') return failure(clause);
    const from = playerSelectorOf(owner, ctx);
    if (!from.ok) return from;
    ctx.exiled = 'top';
    ctx.exiledFaceDown = true;
    ctx.exiledLookedAt = true;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          from: from.value,
          take: { filter: {}, max: taken.value, min: taken.value, to: 'exileFaceDownUnlinked' },
          rest: 'bottomRandom',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Look at the top three cards of target player's library" (Orcish Spy; CR 401.2, 701.20e): the engine's `lookAtTop` of the library of the player the noun names with nothing taken
 * (`take.max` 0, `rest` `top`): the cards stay where they are. Nothing is exiled, so no later sentence may name "those cards".
 */
export const LOOK_ONLY: Lowering<IrClause, Effects> = {
  head: 'lookOnly',
  id: 'lower.look-only',
  needs: ['effect:lookAtTop', 'ability:lookTakeFromPlayer', 'ability:lookTakeNothing'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const owner = arg(clause, 'from');
    if (owner?.kind !== 'noun') return failure(clause);
    const from = playerSelectorOf(owner, ctx);
    if (!from.ok) return from;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          from: from.value,
          take: { filter: {}, max: 0 },
          rest: 'top',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Target opponent reveals their hand. You choose a nonland card from it. Exile that card." (Cruelclaw's Heist; CR 701.20a, 402.3, 608.2d, 701.13): the engine's `moveToZone` to exile of a
 * `choose` selector over the nonland cards in the hand of the player the noun names, the hand revealed first (`fromHandOf`, `revealHand`). The card exiled is what `moved` names afterwards.
 */
export const REVEAL_HAND_CHOOSE_EXILE: Lowering<IrClause, Effects> = {
  head: 'revealHandChooseExile',
  id: 'lower.reveal-hand-choose-exile',
  needs: ['effect:moveToZone', 'ability:chooseRevealedHand', 'selector:target'],
  lower(clause, ctx) {
    const owner = arg(clause, 'player');
    if (owner?.kind !== 'noun') return failure(clause);
    const from = playerSelectorOf(owner, ctx);
    if (!from.ok) return from;
    const kind = arg(clause, 'kind');
    const limit = arg(clause, 'limit');
    const wanted = revealHandFilter(
      kind?.kind === 'name' ? kind.name : 'nonland',
      limit?.kind === 'name' ? limit.name : undefined,
    );
    if (wanted === undefined) return failure(clause);
    // CR 610.3 (Kitesail Freebooter): "until ~ leaves the battlefield" is for an ability of a permanent; the card is returned to its owner's hand when that permanent leaves.
    const until = arg(clause, 'until') !== undefined;
    if (until && ctx.owner !== 'ability') return failure(clause);
    ctx.exiled = 'cards';
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { ...wanted, zone: 'hand', controller: 'you', card: true },
            fromHandOf: from.value,
            revealHand: true,
          },
          to: 'exile',
          ...(until ? { untilSourceLeaves: true as const } : {}),
        },
      ],
      rule: clause.rule,
    };
  },
};

export const IMPULSE_EXILE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_HAND_CHOOSE_EXILE,
  LOOK_ONLY,
  LOOK_EXILE_FACE_DOWN_ONE,
  CONTROLLER_LOOK_EXILE_PLAY,
  LOOK_EXILE_FACE_DOWN_MANY,
];
