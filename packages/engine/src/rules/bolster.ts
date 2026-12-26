/**
 * "Bolster N" (CR 701.39a): "Choose a creature you control with the least toughness or tied for least toughness among creatures you control. Put N +1/+1 counters on that
 * creature."
 *
 * The creatures the controller controls are the battlefield permanents that are creatures as `derive` types them now, under the control of the controller as `controllerOf`
 * reads it; their toughness is the derived one (layers and counters applied). With no creature nothing happens; with one candidate it is the choice; with a tie the
 * controller chooses (a `choosePermanent` decision of purpose 'bolster'). The counters go on as the effect of a spell or ability, so a replacement effect that changes
 * counters put on a permanent applies (CR 614.1a, `counterCountOn`). The creature chosen is what `moved` names after this effect (`lastMoved`).
 */
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import { patchObject } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { controllerOf } from './control';
import { counterCountOn } from './counter-bonus';
import { derive } from './derive';
import { done, type StepOutcome } from './step-outcome';

type Bolster = Extract<Instruction, { kind: 'bolster' }>;

/** The creatures `seat` controls with the least toughness among the creatures they control, oldest first (CR 701.39a). */
export function weakestCreaturesOf(state: GameState, seat: number): ObjectId[] {
  const creatures = Object.values(state.objects)
    .filter((o) => o.zone === 'battlefield' && controllerOf(state, o) === seat)
    .map((o) => ({ id: o.id, d: derive(state, o) }))
    .filter((c) => c.d.types.includes('creature'));
  if (creatures.length === 0) return [];
  const least = Math.min(...creatures.map((c) => c.d.toughness ?? 0));
  return creatures
    .filter((c) => (c.d.toughness ?? 0) === least)
    .map((c) => c.id)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
}

/** Runs `bolster` for the controller of the effect (CR 701.39a). */
export function runBolster(state: GameState, res: ResolutionContext, ins: Bolster): StepOutcome {
  const seat = res.controller;
  const weakest = weakestCreaturesOf(state, seat);
  if (weakest.length === 0) return { ...done(state), lastMoved: [] };
  const picked = ins.chosen?.[0] ?? (weakest.length === 1 ? weakest[0] : undefined);
  if (picked === undefined) {
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat,
        source: res.object,
        purpose: 'bolster',
        min: 1,
        max: 1,
        legal: weakest,
      },
    };
  }
  const obj = state.objects[picked];
  if (obj === undefined) return { ...done(state), lastMoved: [] };
  const events: GameEvent[] = [];
  let next = state;
  if (ins.amount > 0) {
    const put = counterCountOn(next, obj, '+1/+1', ins.amount, seat);
    if (put > 0) {
      next = patchObject(next, picked, {
        counters: { ...obj.counters, '+1/+1': (obj.counters['+1/+1'] ?? 0) + put },
      });
      events.push({ kind: 'counterAdded', object: picked, counter: '+1/+1', count: put, by: seat });
    }
  }
  return { ...done(next, events), lastMoved: [picked] };
}
