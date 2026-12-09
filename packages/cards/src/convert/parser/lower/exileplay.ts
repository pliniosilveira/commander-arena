/**
 * Lowering of `rules/effect/exileplay.ts` (Superior Foes of Spider-Man): "you may exile the top card of your library. If you do, you may play that card until you exile another card with ~"
 * (CR 701.13, 607.2a, 608.2c, 611.2a). Extract Power's two sentences are the plain `exileTop` and `mayPlay` lowerings (`lower/dragons.ts`).
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * The engine's `may` of an `exileTop` of the controller's own library, linked to the permanent (a linked ability, CR 607.2a), then a `conditional` on `didPrevious` (a card was really exiled, CR 608.2c) of
 * the `mayPlay` of that card that lasts until the permanent exiles another card with the same ability (CR 611.2a). The "you may" is the offer, whether the words are in the rule or the
 * ability's sentence made the clause optional (`acceptsOptional`).
 */
export const MAY_EXILE_TOP_PLAY_UNTIL_ANOTHER: Lowering<IrClause, Effects> = {
  head: 'mayExileTopPlayUntilAnother',
  id: 'lower.may-exile-top-play-until-another',
  needs: [
    'effect:exileTop',
    'effect:may',
    'effect:mayPlay',
    'effect:conditional',
    'condition:didPrevious',
    'ability:mayExileTop',
  ],
  takesDuration: true,
  acceptsOptional: true,
  lower(clause, ctx) {
    if (clause.duration?.scope !== 'untilYouExileAnotherWithSelf') return failure(clause);
    // The offer: "you may" in the rule, or the optional clause of the ability's sentence. Without either the exile would be mandatory, which this reading does not run.
    const may = arg(clause, 'may');
    if (may?.kind !== 'flag' || (!may.value && !clause.optional)) return failure(clause);
    ctx.exiled = 'top';
    ctx.exiledFaceDown = false;
    ctx.exiledLookedAt = false;
    return {
      ok: true,
      value: [
        {
          kind: 'may',
          effect: { kind: 'exileTop', count: 1, linked: true },
        },
        {
          kind: 'conditional',
          condition: { kind: 'didPrevious' },
          effect: {
            kind: 'mayPlay',
            objects: { kind: 'moved' },
            lasts: 'untilSourceExilesAnother',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const EXILEPLAY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  MAY_EXILE_TOP_PLAY_UNTIL_ANOTHER,
];
