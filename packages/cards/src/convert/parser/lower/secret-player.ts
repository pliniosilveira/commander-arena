/**
 * Lowerings of the secret player choice (Stalking Leonin): "secretly choose an opponent" and "exile target creature that's attacking you if it's controlled by the chosen player"
 * (`rules/effect/secret-player.ts`). Same contract as effects.ts: each declares the engine features it needs and is checked before it runs.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, eachObject, failure } from './clauses';
import type { FeatureRef } from './features';
import type { Lowering } from './types';

/** "Secretly choose an opponent." (CR 102.2): the engine's `choosePlayer` with `secret`; the choice stays on the permanent and is not "that player" of the sentences after it. */
const SECRETLY_CHOOSE_OPPONENT: Lowering<IrClause, Effects> = {
  head: 'secretlyChooseOpponent',
  id: 'lower.secretly-choose-opponent',
  needs: ['effect:choosePlayer', 'selector:choosePlayerSecret'],
  lower(clause) {
    const effect: Effect = { kind: 'choosePlayer', among: 'opponent', secret: true };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "Exile target creature that's attacking you if it's controlled by the chosen player." (CR 115.1, 608.2b, 113.7a): the target is declared as the ability is activated, and on
 * resolution a `conditional` checks that its controller is the player the permanent chose secretly (`objectMatches` with the controller `chosenPlayer`), then the `exile`.
 */
const EXILE_IF_CHOSEN_PLAYER_CONTROLS: Lowering<IrClause, Effects> = {
  head: 'exileIfChosenPlayerControls',
  id: 'lower.exile-if-chosen-player-controls',
  needs: [
    'effect:conditional',
    'effect:exile',
    'condition:objectMatches',
    'selector:target',
    'selector:chosenPlayerController',
  ],
  lower(clause, ctx) {
    const lowered = eachObject(clause, ctx, (objects) => ({ kind: 'exile', objects }));
    if (!lowered.ok) return lowered;
    const [only] = lowered.value;
    if (lowered.value.length !== 1 || only?.kind !== 'exile') return failure(clause);
    const target = only.objects;
    if (target.kind !== 'target') return failure(clause);
    const effect: Effect = {
      kind: 'conditional',
      condition: {
        kind: 'objectMatches',
        of: { kind: 'target', id: target.id },
        filter: { controller: 'chosenPlayer' },
      },
      effect: only,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "You and target permanent you control each gain protection from the chosen player until end of turn." (CR 702.16k, 115.1): protection from the player the permanent chose secretly,
 * for the controller (`grantPlayerProtectionFromChosenPlayer`) and for the target permanent (a `grantKeyword` of `protection` from `chosenPlayer`).
 */
const PROTECTION_FROM_CHOSEN_PLAYER: Lowering<IrClause, Effects> = {
  head: 'protectionFromChosenPlayer',
  id: 'lower.protection-from-chosen-player',
  needs: ['effect:grantPlayerProtectionFromChosenPlayer', 'effect:grantKeyword', 'selector:target'],
  lower(clause, ctx) {
    const lowered = eachObject(clause, ctx, (objects) => ({
      kind: 'grantKeyword',
      objects,
      keyword: { kind: 'protection', from: 'chosenPlayer' },
      duration: 'untilEndOfTurn',
    }));
    if (!lowered.ok) return lowered;
    if (lowered.value.length !== 1) return failure(clause);
    const player: Effect = {
      kind: 'grantPlayerProtectionFromChosenPlayer',
      player: { kind: 'you' },
      duration: 'untilEndOfTurn',
    };
    return { ok: true, value: [player, ...lowered.value], rule: clause.rule };
  },
};

/** Features the lowerings of this file can name, for the dimension test. */
export const SECRET_PLAYER_NEEDS: readonly FeatureRef[] = [
  'effect:choosePlayer',
  'effect:grantPlayerProtectionFromChosenPlayer',
  'effect:grantKeyword',
  'effect:conditional',
  'effect:exile',
  'condition:objectMatches',
  'selector:target',
  'selector:choosePlayerSecret',
  'selector:chosenPlayerController',
];

export const SECRET_PLAYER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SECRETLY_CHOOSE_OPPONENT,
  PROTECTION_FROM_CHOSEN_PLAYER,
  EXILE_IF_CHOSEN_PLAYER_CONTROLS,
];
