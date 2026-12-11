/**
 * The kinds of counter (CR 122.1: a counter's kind is its name) of a set of permanents or of a player, and the `forEachCounterKind` effect that does an instruction once for each kind
 * (Skyship Plunderer, Exotic Pets, Bribe Taker, Denry Klin, Perrie, the Pulverizer, Storm of Forms). The loop is unrolled as it resolves: the kind is written into a copy of the body
 * for each kind, so everything that body queues later (a choice, a question) already knows its kind.
 */
import type { Amount, CounterKindSource, Effect, ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { getSeat, objectsInZone } from '../state/ops';
import type { ChosenTarget, GameState, SeatState } from '../state/types';
import { matchesFilter, resolveObjects, type SelectContext } from './select';

/** The distinct kinds of counter, with at least one counter, that the objects have between them, in the alphabetical order of their names. */
export function counterKindsOf(state: GameState, ids: readonly ObjectId[]): readonly string[] {
  const kinds = new Set<string>();
  for (const id of ids) {
    for (const [kind, n] of Object.entries(state.objects[id]?.counters ?? {})) {
      if (n > 0) kinds.add(kind);
    }
  }
  return [...kinds].sort();
}

/** The kinds of counter a player has: poison, energy, experience and rad counters are the ones the engine keeps on a player (CR 122.1). */
export function playerCounterKinds(state: GameState, seat: SeatId): readonly string[] {
  const s = getSeat(state, seat);
  return [
    ...((s.energy ?? 0) > 0 ? ['energy'] : []),
    ...((s.experience ?? 0) > 0 ? ['experience'] : []),
    ...(s.poison > 0 ? ['poison'] : []),
    ...((s.rad ?? 0) > 0 ? ['rad'] : []),
  ];
}

/** Every counter a player has, of the kinds the engine keeps on a player, added together (CR 122.1; Lumbering Megasloth). */
export function playerCounterTotal(seat: SeatState): number {
  return (seat.energy ?? 0) + (seat.experience ?? 0) + seat.poison + (seat.rad ?? 0);
}

/** The permanents a filter matches. */
function permanentsMatching(
  state: GameState,
  filter: ObjectFilter,
  ctx: SelectContext,
): readonly ObjectId[] {
  const ids: ObjectId[] = [];
  for (const id of objectsInZone(state, filter.zone ?? 'battlefield')) {
    if (id === ctx.excluded) continue;
    const obj = state.objects[id];
    if (obj !== undefined && matchesFilter(state, obj, filter, ctx)) ids.push(id);
  }
  return ids;
}

/** CR 122.1, 608.2c (Perrie, Storm of Forms): "the number of different kinds of counters among permanents you control". */
export function counterKindsAmongOf(
  state: GameState,
  filter: ObjectFilter,
  ctx: SelectContext,
): number {
  return counterKindsOf(state, permanentsMatching(state, filter, ctx)).length;
}

/** What a `forEachCounterKind` goes through: the kinds, and the objects or the player they are read from (to count them). */
export interface CounterKindScope {
  readonly kinds: readonly string[];
  readonly objects: readonly ObjectId[];
  readonly player: SeatId | null;
  /** The target slot the kinds were read from, for the effects that give the counter to a player. */
  readonly targetId: string | null;
}

export function counterKindScope(
  state: GameState,
  source: CounterKindSource,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): CounterKindScope {
  if (source.kind === 'among') {
    const objects = permanentsMatching(state, source.filter, ctx);
    return { kinds: counterKindsOf(state, objects), objects, player: null, targetId: null };
  }
  if (source.kind === 'listed') {
    // Crystalline Giant: the kinds listed that none of the objects has a counter of, in the order the card lists them.
    const objects = resolveObjects(state, source.missingOn, ctx, targets).filter(
      (id) => state.objects[id]?.zone === 'battlefield',
    );
    const has = new Set(counterKindsOf(state, objects));
    return {
      kinds: source.kinds.filter((k) => !has.has(k)),
      objects,
      player: null,
      targetId: null,
    };
  }
  if (source.kind === 'on') {
    const objects = resolveObjects(state, source.objects, ctx, targets).filter(
      (id) => state.objects[id]?.zone === 'battlefield',
    );
    return { kinds: counterKindsOf(state, objects), objects, player: null, targetId: null };
  }
  const t = targets.find((x) => x.specId === source.id);
  if (t?.kind === 'player') {
    const seat = getSeat(state, t.seat);
    return {
      kinds: seat.hasLost ? [] : playerCounterKinds(state, t.seat),
      objects: [],
      player: t.seat,
      targetId: source.id,
    };
  }
  const objects = t?.kind === 'object' && state.objects[t.id]?.zone === 'battlefield' ? [t.id] : [];
  return { kinds: counterKindsOf(state, objects), objects, player: null, targetId: source.id };
}

/** How many counters of a kind the scope's objects (or its player) have, added together. */
function countOfKind(state: GameState, scope: CounterKindScope, kind: string): number {
  if (scope.player !== null) {
    const s = getSeat(state, scope.player);
    if (kind === 'poison') return s.poison;
    if (kind === 'energy') return s.energy ?? 0;
    return kind === 'rad' ? (s.rad ?? 0) : (s.experience ?? 0);
  }
  return scope.objects.reduce((n, id) => n + (state.objects[id]?.counters[kind] ?? 0), 0);
}

type Plain = unknown;

/**
 * A copy of `body` for one kind (CR 122.1, 608.2c): an `addCounters` with `counterKind` `iterated` names `kind`, the amount `eachKindCount` is the number of counters of the kind the scope
 * has, and a label that ends "that kind" says which. With a player as the source (Skyship Plunderer, "give that permanent or player another counter of that kind") the `addCounters` that names
 * the target slot gives that player the counter: poison, energy, experience or rad.
 */
export function bakeCounterKind(
  state: GameState,
  body: Effect,
  scope: CounterKindScope,
  kind: string,
): Effect {
  const count = countOfKind(state, scope, kind);
  const walk = (node: Plain): Plain => {
    if (Array.isArray(node)) return node.map(walk);
    if (node === null || typeof node !== 'object') return node;
    const o = node as Record<string, Plain>;
    if (o.kind === 'eachKindCount') return count;
    if (
      o.kind === 'addCounters' &&
      (o.counterKind as { kind?: string } | undefined)?.kind === 'iterated'
    ) {
      const { counterKind: _kind, ...rest } = o;
      const amount = walk(o.count) as Amount;
      const objects = o.objects as { kind?: string; id?: string } | undefined;
      if (scope.player !== null && objects?.kind === 'target' && objects.id === scope.targetId) {
        const player = { kind: 'target', id: objects.id };
        if (kind === 'poison') return { kind: 'givePoison', player, amount };
        if (kind === 'energy') return { kind: 'gainEnergy', player, amount };
        if (kind === 'rad') return { kind: 'gainRad', player, amount };
        return { kind: 'gainExperience', player, amount };
      }
      return { ...(walk(rest) as object), counter: kind };
    }
    const out: Record<string, Plain> = {};
    for (const [key, value] of Object.entries(o)) {
      out[key] =
        key === 'label' && typeof value === 'string' && value.endsWith('that kind')
          ? `${value} (${kind})`
          : walk(value);
    }
    return out;
  };
  return walk(body) as Effect;
}
