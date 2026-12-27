/**
 * Counters put at the same time (CR 603.2c, 122.6): "whenever you put one or more counters on a permanent or player" triggers once for each permanent or player that got counters
 * in one event, however many kinds and however many sources (two creatures with toxic dealing combat damage, proliferate, a permanent entering with two kinds). Each event of the
 * log still says one kind from one source, so whatever puts several at once marks them here: every putting after the first of the same player on the same recipient gets `together`.
 * `countersPutOccurrence` (`rules/counters-put.ts`) reads the mark.
 */
import type { Effect } from '../ast/types';
import type { GameEvent } from '../state/events';

export type CounterPutEvent = Extract<
  GameEvent,
  {
    kind: 'counterAdded' | 'poisonChanged' | 'energyChanged' | 'experienceChanged' | 'radChanged';
  }
>;

/** The event if it puts counters on something: an object, or a player whose number went up. */
export function counterPutEvent(event: GameEvent): CounterPutEvent | null {
  switch (event.kind) {
    case 'counterAdded':
      return event.count > 0 ? event : null;
    case 'poisonChanged':
    case 'energyChanged':
    case 'experienceChanged':
    case 'radChanged':
      return event.to > event.from ? event : null;
    default:
      return null;
  }
}

/** Who put the counters on what: the events of one of these that were put at once are one putting. */
export function counterPutKey(event: CounterPutEvent): string {
  const recipient = event.kind === 'counterAdded' ? event.object : `player ${event.seat}`;
  return `${event.by ?? ''} ${recipient}`;
}

/** `events` are what one simultaneous event did: every putting after the first on one recipient is marked as part of it. */
export function asOneEvent(events: readonly GameEvent[]): GameEvent[] {
  const seen = new Set<string>();
  return events.map((event) => {
    const put = counterPutEvent(event);
    if (put === null) return event;
    const key = counterPutKey(put);
    if (seen.has(key)) return { ...put, together: true };
    seen.add(key);
    return event;
  });
}

/** An instruction that puts counters at the same time as the instruction before it ("a +1/+1 counter and a flying counter on it"). */
export function putsTogether(effect: Effect): boolean {
  if (effect.kind === 'conditional') return putsTogether(effect.effect);
  return effect.kind === 'addCounters' && effect.together === true;
}
