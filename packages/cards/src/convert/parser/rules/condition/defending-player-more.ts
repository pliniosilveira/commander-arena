/**
 * `condition.defending-player-more`: "defending player controls more lands than you" (Aerial Surveyor; CR 508.5, 603.4, 109.4): the intervening "if" of an attack trigger of
 * the creature itself. The engine's `defendingPlayerHasMore` of `lands` or `creatures`, read as the ability triggers and as it resolves. Not read: another count ("more cards"),
 * "at least as many", "that player", "an opponent", "the defending player" (the wording the cards do not use), "you control fewer lands than defending player".
 */

import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';

export const CONDITION_DEFENDING_PLAYER_MORE = defineRule<IrCondition>({
  id: 'condition.defending-player-more',
  family: 'condition',
  leading: ['defending'],
  cites: [
    'CR 508.5 (Declare Attackers Step)',
    'CR 603.4 (Triggered Abilities)',
    'CR 109.4 (Objects)',
  ],
  examples: [
    'defending player controls more lands than you',
    'defending player controls more creatures than you',
  ],
  rejects: [
    'defending player controls more cards than you',
    'defending player controls at least as many lands as you',
    'defending player controls more lands than each opponent',
    'defending player controls more lands than you.',
    'defending player has more lands than you',
    'that player controls more lands than you',
    'defending player controls more lands',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/defending player controls more (lands|creatures) than you(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const stat = /^creatures$/i.test(r.value.value[1] ?? '')
      ? ('creatures' as const)
      : ('lands' as const);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'defendingPlayerHasMore', stat },
        span: r.value.span,
        rule: 'condition.defending-player-more',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.defending-player-most-creatures`: "defending player controls the most creatures or is tied for the most" (Hooded Horror; CR 508.5, 509.1b), the "as long as" of a static
 * ability of an attacker. The engine's `defendingPlayerControlsMostCreatures`. Not read: another stat ("the most lands"), no "or is tied", another player.
 */
export const CONDITION_DEFENDING_PLAYER_MOST_CREATURES = defineRule<IrCondition>({
  id: 'condition.defending-player-most-creatures',
  family: 'condition',
  leading: ['defending'],
  cites: ['CR 508.5 (Declare Attackers Step)', 'CR 509.1b (Declare Blockers Step)'],
  examples: ['defending player controls the most creatures or is tied for the most'],
  rejects: [
    'defending player controls the most creatures',
    'defending player controls the most lands or is tied for the most',
    'you control the most creatures or are tied for the most',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /defending player controls the most creatures or is tied for the most(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'defendingPlayerControlsMostCreatures' },
        span: r.value.span,
        rule: 'condition.defending-player-most-creatures',
      },
      pos: r.pos,
    };
  },
});

export const DEFENDING_PLAYER_MORE_CONDITION_RULES = [
  CONDITION_DEFENDING_PLAYER_MORE,
  CONDITION_DEFENDING_PLAYER_MOST_CREATURES,
].map(quietly);
