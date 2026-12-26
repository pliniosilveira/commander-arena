/**
 * Lowerings of the reveals of the Subjective Reality deck (issue 209): Treasure Hunt, Djinn of Wishes and Aethermage's Touch (`rules/effect/reveal-library-top.ts`).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure } from './clauses';
import type { FeatureRef } from './features';
import { lowerFilter } from './nouns';
import { lowerTokenAbility } from './tokens';
import type { Lowering } from './types';

/**
 * "Reveal cards from the top of your library until you reveal a nonland card, then put all cards revealed this way into your hand." (Treasure Hunt, CR 701.20a, 608.2c): the engine's
 * `revealUntil` of the controller's library, the card found and every card revealed before it put into the hand. The kind describes a card in a library: no zone, controller or owner.
 */
const REVEAL_UNTIL_ALL_HAND: Lowering<IrClause, Effects> = {
  head: 'revealUntilAllHand',
  id: 'lower.reveal-until-all-hand',
  needs: ['effect:revealUntil', 'ability:revealUntilRestHand'],
  lower(clause) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [{ kind: 'revealUntil', filter: filter.value, put: 'hand', rest: 'hand' }],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal the top card of your library. You may play that card without paying its mana cost. If you don't, exile it." (Djinn of Wishes, CR 701.20a, 608.2g, 305.1, 608.2c): the engine's
 * `revealTopCard` (the card stays on top and is what `moved` names), the `castFree` of that card (with `play`, a land is played as the controller's land play: only on their turn with a
 * land play left, CR 305.2, 305.3), which the controller may decline and which starts again what "if you do" reads; then, when nothing was played, the card is exiled (or put into the
 * hand). A card that could not be played (a land without a land play, a spell with no legal target) is not offered, so it goes to the other place too.
 */
const REVEAL_TOP_PLAY_FREE: Lowering<IrClause, Effects> = {
  head: 'revealTopPlayFree',
  id: 'lower.reveal-top-play-free',
  needs: [
    'effect:revealTopCard',
    'effect:castFree',
    'selector:moved',
    'effect:conditional',
    'condition:not',
    'condition:didPrevious',
    'effect:moveToZone',
    'effect:exile',
  ],
  lower(clause) {
    const play = arg(clause, 'play');
    const elseHand = arg(clause, 'elseHand');
    if (play?.kind !== 'flag' || elseHand?.kind !== 'flag') return failure(clause);
    const effects: Effect[] = [
      { kind: 'revealTopCard', player: { kind: 'you' } },
      {
        kind: 'castFree',
        objects: { kind: 'moved' },
        ...(play.value ? { play: true as const } : {}),
      },
      {
        kind: 'conditional',
        condition: { kind: 'not', term: { kind: 'didPrevious' } },
        effect: elseHand.value
          ? { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'hand' }
          : { kind: 'exile', objects: { kind: 'moved' } },
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * "Reveal the top four cards of your library. You may put a creature card from among them onto the battlefield. It gains "At the beginning of your end step, return ~ to its owner's
 * hand." Then put the rest of the cards revealed this way on the bottom of your library in any order." (Aethermage's Touch, CR 701.20a, 608.2d, 401.4, 611.2a): the engine's `lookAtTop`
 * that reveals every card (`revealAll`), up to one card of the kind onto the battlefield, the rest on the bottom in the order the controller chooses (or a random order); then the
 * permanent put there (`moved`) gains the quoted ability for as long as it stays on the battlefield (a `grantAbility` with no end; a new object after a zone change has none, CR 400.7).
 */
const REVEAL_PUT_ONTO: Lowering<IrClause, Effects> = {
  head: 'revealPutOnto',
  id: 'lower.reveal-put-onto',
  needs: ['effect:lookAtTop', 'effect:grantAbility', 'selector:moved'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const take = arg(clause, 'take');
    const tapped = arg(clause, 'tapped');
    const chosenOrder = arg(clause, 'chosenOrder');
    if (take?.kind !== 'noun' || tapped?.kind !== 'flag' || chosenOrder?.kind !== 'flag') {
      return failure(clause);
    }
    const filter = lowerFilter({ ...take, filter: withoutZone(take.filter) });
    if (!filter.ok) return filter;
    const effects: Effect[] = [
      {
        kind: 'lookAtTop',
        count: count.value,
        revealAll: true,
        take: {
          filter: filter.value,
          max: 1,
          to: 'battlefield',
          ...(tapped.value ? { tapped: true as const } : {}),
        },
        rest: chosenOrder.value ? 'bottomChosen' : 'bottomRandom',
      },
    ];
    const quoted = arg(clause, 'quoted');
    if (quoted !== undefined) {
      if (quoted.kind !== 'quoted') return failure(clause);
      const types = filter.value.types ?? [];
      const ability = lowerTokenAbility(quoted, types, [], ctx);
      if (!ability.ok) return ability;
      effects.push({
        kind: 'grantAbility',
        objects: { kind: 'moved' },
        abilities: [ability.value],
        duration: 'permanent',
      });
    }
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/** "Exile the top card of your library. You may put that card into your hand unless ... Repeat this process until ..." (Tainted Pact, CR 701.13, 608.2d): the engine's `exileTopOrTake`. */
const EXILE_TOP_UNTIL_TAKEN: Lowering<IrClause, Effects> = {
  head: 'exileTopUntilTaken',
  id: 'lower.exile-top-until-taken',
  needs: ['effect:exileTopOrTake'],
  lower: (clause) => ({ ok: true, value: [{ kind: 'exileTopOrTake' }], rule: clause.rule }),
};

export const REVEAL_LIBRARY_TOP_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_TOP_UNTIL_TAKEN,
  REVEAL_UNTIL_ALL_HAND,
  REVEAL_TOP_PLAY_FREE,
  REVEAL_PUT_ONTO,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const REVEAL_LIBRARY_TOP_NEEDS: readonly FeatureRef[] = [
  'effect:revealUntil',
  'ability:revealUntilRestHand',
  'effect:revealTopCard',
  'effect:castFree',
  'selector:moved',
  'effect:conditional',
  'condition:not',
  'condition:didPrevious',
  'effect:moveToZone',
  'effect:exile',
  'effect:lookAtTop',
  'effect:grantAbility',
  'effect:exileTopOrTake',
];
