/**
 * Lowering of Benthic Anomaly's instruction (issue 115, `rules/effect/choose-per-opponent-copy.ts`): "for each opponent, choose a creature that player controls. Create a token that's a copy
 * of one of those creatures, except its power is equal to the total power of those creatures, its toughness is equal to the total toughness of those creatures, and it's a colorless
 * Eldrazi creature" (CR 101.4, 608.2d, 707.2, 707.9b, 707.9d).
 */
import type { Amount, Effect, Subtype } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { FeatureRef } from './features';
import type { Lowering } from './types';

/** The name the creatures chosen for each opponent are remembered under, and the one of them that is copied. */
const CHOSEN_ID = 'perOpponent';
const COPIED_ID = 'perOpponentCopied';

const NEEDS: readonly FeatureRef[] = [
  'effect:chooseObjects',
  'effect:createToken',
  'token:copyOf',
  'selector:chosen',
  'amount:aggregate',
  'ability:choosePerOpponent',
  'ability:copyPtAmounts',
];

const totalOf = (stat: 'power' | 'toughness'): Amount => ({
  kind: 'aggregate',
  how: 'total',
  stat,
  filter: {},
  chosen: CHOSEN_ID,
});

const CHOOSE_PER_OPPONENT_COPY_TOTAL: Lowering<IrClause, Effects> = {
  head: 'choosePerOpponentCopyTotal',
  id: 'lower.choose-per-opponent-copy-total',
  needs: NEEDS,
  lower(clause) {
    const subtypes = arg(clause, 'subtypes');
    if (subtypes?.kind !== 'name' || subtypes.name === '') return failure(clause);
    const effects: Effect[] = [
      {
        kind: 'chooseObjects',
        id: CHOSEN_ID,
        filter: { zone: 'battlefield', types: ['creature'] },
        count: 1,
        exactly: true,
        perOpponent: true,
      },
      {
        kind: 'chooseObjects',
        id: COPIED_ID,
        filter: { zone: 'battlefield' },
        count: 1,
        exactly: true,
        fromChosen: CHOSEN_ID,
      },
      {
        kind: 'createToken',
        token: {
          kind: 'copyOf',
          object: { kind: 'chosen', id: COPIED_ID },
          ptAmounts: { power: totalOf('power'), toughness: totalOf('toughness') },
          setColors: [],
          setTypes: ['creature'],
          setCreatureTypes: subtypes.name.split(' ') as Subtype[],
        },
        count: 1,
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const CHOOSE_PER_OPPONENT_COPY_NEEDS: readonly FeatureRef[] = NEEDS;

export const CHOOSE_PER_OPPONENT_COPY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_PER_OPPONENT_COPY_TOTAL,
];
