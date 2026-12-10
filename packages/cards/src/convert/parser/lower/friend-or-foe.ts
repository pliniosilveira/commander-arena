/**
 * Lowerings of "For each player, choose friend or foe. Each friend creates a token that's a copy of a creature they control. Each foe returns a creature they control to its owner's hand."
 * (Zndrsplt's Judgment; CR 101.4, 608.2d, 111.2). Each is the engine's node for one template (`rules/effect/friend-or-foe.ts`); the words are the option names the first sentence offers,
 * checked by the sequence validator (`perChoice` and `eachPlayerWhoChose` need an `eachPlayerChooses` of the same sequence that offers them).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { FeatureRef } from './features';
import type { Lowering } from './types';

const FRIEND_ID = 'friendCreature';

export const CONTROLLER_CHOOSES_FOR_EACH_PLAYER: Lowering<IrClause, Effects> = {
  head: 'controllerChoosesForEachPlayer',
  id: 'lower.controller-chooses-for-each-player',
  needs: ['effect:eachPlayerChooses'],
  lower(clause) {
    const options = arg(clause, 'options');
    if (options?.kind !== 'choiceKind' || options.options === undefined) return failure(clause);
    const effect: Effect = {
      kind: 'eachPlayerChooses',
      players: { kind: 'eachPlayer' },
      options: options.options,
      controllerChooses: true,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const CHOOSER_COPIES_OWN_CREATURE: Lowering<IrClause, Effects> = {
  head: 'chooserCopiesOwnCreature',
  id: 'lower.chooser-copies-own-creature',
  needs: ['effect:chooseObjects', 'effect:createCopies'],
  lower(clause) {
    const option = arg(clause, 'option');
    if (option?.kind !== 'name') return failure(clause);
    const effects: Effect[] = [
      {
        kind: 'chooseObjects',
        id: FRIEND_ID,
        filter: { zone: 'battlefield', types: ['creature'] },
        count: 1,
        exactly: true,
        perChoice: option.name,
        byChoosingPlayer: true,
      },
      {
        kind: 'createCopies',
        objects: { kind: 'chosen', id: FRIEND_ID },
        eachUnderOriginalController: true,
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const CHOOSER_RETURNS_OWN_CREATURE: Lowering<IrClause, Effects> = {
  head: 'chooserReturnsOwnCreature',
  id: 'lower.chooser-returns-own-creature',
  needs: ['effect:moveToZone', 'selector:eachPlayerWhoChose'],
  lower(clause) {
    const option = arg(clause, 'option');
    if (option?.kind !== 'name') return failure(clause);
    const effect: Effect = {
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
        count: 1,
      },
      player: { kind: 'eachPlayerWhoChose', option: option.name },
      to: 'hand',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const FRIEND_OR_FOE_NEEDS: readonly FeatureRef[] = [
  'effect:eachPlayerChooses',
  'effect:chooseObjects',
  'effect:createCopies',
  'effect:moveToZone',
  'selector:eachPlayerWhoChose',
];

export const FRIEND_OR_FOE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CONTROLLER_CHOOSES_FOR_EACH_PLAYER,
  CHOOSER_COPIES_OWN_CREATURE,
  CHOOSER_RETURNS_OWN_CREATURE,
];
