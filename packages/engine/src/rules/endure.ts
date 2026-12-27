import type { Effect, InlineChoice } from '../ast/types';
import type { GameState, ResolutionContext } from '../state/types';
import { amountOf } from './amounts';
import { controllerOf } from './control';
import { counterBonuses } from './counter-bonus';
import { counterBlockers } from './counter-prevention';
import { putCountersOn } from './counter-put';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

/** CR 701.63a: the N/N white Spirit creature token. */
const spirit = (size: number): Extract<Effect, { kind: 'createToken' }> => ({
  kind: 'createToken',
  token: {
    kind: 'custom',
    definition: {
      name: 'Spirit',
      manaCost: null,
      supertypes: [],
      types: ['creature'],
      subtypes: ['Spirit'],
      colors: ['W'],
      power: size,
      toughness: size,
      loyalty: null,
      defense: null,
      oracleText: '',
      abilities: [],
    },
  },
  count: 1,
});

/**
 * CR 701.63 (Endure): the permanent's controller creates an N/N white Spirit token unless they put N +1/+1 counters on that permanent. They choose as this resolves. A permanent that
 * is gone, or that can't have the counters, leaves only the token; endure 0 does nothing (CR 701.63b).
 */
export function runEndure(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'endure' }>,
  ctx: SelectContext,
  targets: Parameters<typeof amountOf>[3],
): StepOutcome {
  const size = amountOf(state, effect.amount, ctx, targets);
  if (size <= 0) return done(state);
  const id =
    resolveObjects(state, effect.objects, ctx, targets)[0] ??
    (effect.objects.kind === 'triggerSubject' ? res.triggerSubject : undefined);
  if (id === undefined) return done(state);
  const live = state.objects[id];
  const permanent = live ?? state.lki[id]?.object;
  if (permanent === undefined) return done(state);
  const chooser = controllerOf(state, permanent);
  const token: Effect = {
    ...spirit(size),
    // Endure names "it" or the permanent itself: the token is its controller's.
    ...(effect.objects.kind === 'this' || effect.objects.kind === 'triggerSubject'
      ? { controller: { kind: 'controllerOf' as const, of: effect.objects } }
      : {}),
  };
  const couldPut =
    live !== undefined &&
    live.zone === 'battlefield' &&
    putCountersOn(
      state,
      state,
      id,
      '+1/+1',
      size,
      chooser,
      counterBlockers(state),
      counterBonuses(state),
    ).events.length > 0;
  if (!couldPut) return done(state, [], [{ kind: 'effect', effect: token }]);
  const options: readonly InlineChoice[] = [
    {
      label: `${size} +1/+1 counter${size === 1 ? '' : 's'}`,
      effect: { kind: 'addCounters', objects: effect.objects, counter: '+1/+1', count: size },
    },
    { label: `a ${size}/${size} white Spirit creature token`, effect: token },
  ];
  return done(state, [], [{ kind: 'chooseOne', options, chooser, chosen: null }]);
}
