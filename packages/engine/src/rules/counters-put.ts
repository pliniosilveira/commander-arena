import type { GameEvent } from '../state/events';
import type { GameState } from '../state/types';
import { counterPutEvent, counterPutKey } from './counter-together';

/**
 * The putting that begins at `events[index]`, for "whenever you put one or more counters on a permanent or player" (CR 122.6, 603.2c): who put them, the recipient and how many
 * counters in all. Null when the event puts no counters, when it is part of a putting an earlier event began, when no player put them, or when what got them is not a permanent
 * (a card in exile with time counters is not).
 */
export function countersPutAt(state: GameState, events: readonly GameEvent[], index: number) {
  const event = events[index];
  const head = event === undefined ? null : counterPutEvent(event);
  if (head === null || head.by === undefined) return null;
  const key = counterPutKey(head);
  const same = (e: GameEvent) => {
    const put = counterPutEvent(e);
    return put !== null && counterPutKey(put) === key ? put : null;
  };
  if (head.together === true && events.slice(0, index).some((e) => same(e) !== null)) return null;
  if (head.kind === 'counterAdded') {
    const object = state.objects[head.object];
    const permanent =
      object === undefined ? state.lki[head.object] !== undefined : object.zone === 'battlefield';
    if (!permanent) return null;
  }
  let count = 0;
  for (const e of events.slice(index)) {
    const put = same(e);
    if (put === null) continue;
    if (put !== head && put.together !== true) break;
    count += put.kind === 'counterAdded' ? put.count : put.to - put.from;
  }
  return {
    by: head.by,
    count,
    ...(head.kind === 'counterAdded' ? { object: head.object } : { player: head.seat }),
  };
}
