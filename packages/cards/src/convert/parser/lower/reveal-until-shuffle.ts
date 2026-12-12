/**
 * Lowering of `rules/effect/reveal-until-shuffle.ts` (Aspiring Champion). Same contract as effects.ts: it declares the engine features it needs and is checked before it runs.
 */
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { arg, type Effects, failure, operand } from './clauses';
import { lowerFilter, playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * "Reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield, then shuffle the rest into your library." (CR 701.20, 701.24, 110.2a):
 * the engine's `revealUntil` with the rest left in the library (`rest: 'stay'`), then a `shuffle` of the controller's library. The card found is `moved` for what follows. The kind
 * describes a card in a library: no zone, controller or owner.
 */
const REVEAL_UNTIL_SHUFFLE_REST: Lowering<IrClause, Effects> = {
  head: 'revealUntilShuffleRest',
  id: 'lower.reveal-until-shuffle-rest',
  needs: ['effect:revealUntil', 'effect:shuffle'],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    // CR 400.7j, 608.2c: "that creature" and "it" of the sentences after it are the card found, the engine's `moved`.
    ctx.searched = card.ref ?? null;
    return {
      ok: true,
      value: [
        { kind: 'revealUntil', filter: filter.value, put: 'battlefield', rest: 'stay' },
        { kind: 'shuffle', player: { kind: 'you' } },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "For each creature exiled this way, its controller reveals cards from the top of their library until they reveal a creature card, puts that card onto the battlefield, then puts the rest on
 * the bottom of their library in a random order." (Chaos Mutation, CR 701.20, 401.5, 608.2h): the engine's `forEachPlayer` over the controllers of the creatures (read as they last were),
 * each doing the `revealUntil` of their own library as themselves (`runsAs: 'each'`), the rest going to the bottom in a random order (the engine's default).
 */
const EACH_EXILED_CONTROLLER_REVEALS_UNTIL_PUTS: Lowering<IrClause, Effects> = {
  head: 'eachExiledControllerRevealsUntilPuts',
  id: 'lower.each-exiled-controller-reveals-until-puts',
  needs: ['effect:revealUntil', 'effect:forEachPlayer'],
  lower(clause, ctx) {
    const player = operand(clause, 'player');
    const card = arg(clause, 'card');
    if (player?.kind !== 'noun' || card?.kind !== 'noun') return failure(clause);
    // Only after an instruction that exiled the creatures its controller is about.
    if (ctx.lastEffectKind !== 'exile') return failure(clause);
    const players = playerSelectorOf(player, ctx);
    if (!players.ok) return players;
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'forEachPlayer',
          players: players.value,
          runsAs: 'each',
          effect: { kind: 'revealUntil', filter: filter.value, put: 'battlefield' },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const REVEAL_UNTIL_SHUFFLE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_UNTIL_SHUFFLE_REST,
  EACH_EXILED_CONTROLLER_REVEALS_UNTIL_PUTS,
];
