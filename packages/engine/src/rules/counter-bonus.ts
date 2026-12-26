/**
 * "If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead." (CR 614.1a, 122.6,
 * 616.1): the replacement effect `countersPlus` (and, for the counters a player gets, `playerCountersPlus`) of the permanents on the battlefield, read from the abilities they have now (so "loses all abilities" turns it off,
 * CR 613.1f).
 *
 * Every place that puts counters of a kind on a permanent asks here for the number that is put on: `addCounters` (and so every effect, trigger and keyword that puts
 * counters on something), monstrosity, connive, amass, proliferate, Promise of Loyalty's counter and the counters a permanent or a token enters with (`entryCounters`:
 * CR 614.12, the permanent as it would be on the battlefield, read against the game without it, so it and the permanents entering with it are not changed by an effect of the group). The effect adds to the number: it
 * applies once to one putting of counters (CR 614.5). Several effects that only add never change the result by their order (CR 616.1); a doubling (`countersDouble`) does, and
 * the player is never asked: the additions come first, then the doublings, the order that gives the most counters (docs/ROADMAP.md). A putting of no counters is no event and is not replaced.
 *
 * A counter that can't be put on (`cantHaveCounters`, D-380) is not put on, so nothing is replaced then: the callers check that first.
 */
import type { Ability, Replacement } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { withoutBlockedCounters } from './counter-prevention';
import { derive } from './derive';
import { matchesFilter } from './select';

type CountersPlus = Extract<
  Replacement,
  { kind: 'countersPlus' | 'countersDouble' | 'countersHalve' }
>;

/** One `countersPlus` ability: whose permanent it is and what it adds. */
export interface CounterBonus {
  readonly source: ObjectId;
  readonly holder: SeatId;
  readonly effect: CountersPlus;
}

const isCountersEffect = (r: Replacement): r is CountersPlus =>
  r.kind === 'countersPlus' || r.kind === 'countersDouble' || r.kind === 'countersHalve';

const hasCountersPlus = (abilities: ReturnType<typeof derive>['abilities']): boolean =>
  abilities.some((a) => a.kind === 'replacement' && isCountersEffect(a.replacement));

/** `counterBonuses` of a state, which depend on the state alone (a batch of tokens reads them once, `rules/tokens.ts`). The cache only saves work. */
const bonusesCache = new WeakMap<GameState, readonly CounterBonus[]>();

/**
 * The `countersPlus` abilities of the permanents on the battlefield as `derive` has them now. Empty in nearly every game, so a caller that puts many counters reads
 * this once and asks `bonusCounters` for each (a cheap check of the copiable abilities comes first).
 */
export function counterBonuses(state: GameState): readonly CounterBonus[] {
  const hit = bonusesCache.get(state);
  if (hit !== undefined) return hit;
  const found: CounterBonus[] = [];
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || !hasCountersPlus(copiableValues(state, obj).abilities)) continue;
    const holder = controllerOf(state, obj);
    for (const ability of derive(state, obj).abilities) {
      if (ability.kind === 'replacement' && isCountersEffect(ability.replacement)) {
        found.push({ source: id, holder, effect: ability.replacement });
      }
    }
  }
  bonusesCache.set(state, found);
  return found;
}

/**
 * Whether the effect applies to counters `by` puts: a doubling or an addition said of "you" (`byYou`) only to those of its controller, a halving ("if an opponent would put")
 * only to those of the other players. `asCost`: the counters are a cost, which only the effects said of a player who puts them reach ("If you would put", "If an opponent would
 * put"); the others are read as before (some say "if an effect would put").
 */
function appliesTo(b: CounterBonus, by: SeatId, asCost: boolean): boolean {
  if (b.effect.kind === 'countersHalve') return b.holder !== by;
  if (b.effect.byYou === true) return b.holder === by;
  return !asCost;
}

/** What `count` counters become with `extra` added, then doubled and halved: rounded down (CR 616.1: the player is not asked; this order gives the most, docs/ROADMAP.md). */
function combined(count: number, extra: number, doublings: number, halvings: number): number {
  return Math.floor(((count + extra) * 2 ** doublings) / 2 ** halvings);
}

/**
 * The number of counters of the kind `counter` that `count` become on `target` (CR 614.1a): `count` and the extra counters of each effect that names `target`, doubled and halved. `by`
 * is the player who puts them (CR 122.6a). `asCost` for counters put as a cost (`appliesTo`). 0 means none are put.
 */
export function bonusCounters(
  state: GameState,
  bonuses: readonly CounterBonus[],
  target: GameObject,
  counter: string,
  count: number,
  by: SeatId,
  asCost = false,
): number {
  if (count <= 0) return count;
  let extra = 0;
  let doublings = 0;
  let halvings = 0;
  for (const b of bonuses) {
    if (!appliesTo(b, by, asCost)) continue;
    if (b.effect.kind === 'countersHalve') {
      halvings += 1;
      continue;
    }
    // `counter` left out: the effect names every kind (Winding Constrictor, "that many plus one of each of those kinds").
    if (b.effect.counter !== undefined && b.effect.counter !== counter) continue;
    const ctx = { controller: b.holder, source: b.source };
    if (matchesFilter(state, target, { ...b.effect.what, zone: 'battlefield' }, ctx)) {
      if (b.effect.kind === 'countersDouble') doublings += 1;
      else extra += b.effect.extra;
    }
  }
  return combined(count, extra, doublings, halvings);
}

/** `bonusCounters` for one putting, reading the effects now: the number of `counter` counters put on the permanent `target`, which is on the battlefield, instead of `count`. */
export function counterCountOn(
  state: GameState,
  target: GameObject,
  counter: string,
  count: number,
  by: SeatId,
  asCost = false,
): number {
  if (count <= 0) return count;
  return bonusCounters(state, counterBonuses(state), target, counter, count, by, asCost);
}

/**
 * `counters` of a permanent that enters (`target` is the permanent as it would be on the battlefield, `state` the game without it, CR 614.12) as they are put on it:
 * the kinds that can't be put on it dropped whole (CR 122.6, D-380) and the others with the extra counters of every `countersPlus` effect that names it. The counters it enters
 * with are put on it together, so each effect applies once to them. The effects are those of the permanents already on the battlefield: a replacement effect of the entering
 * permanent that names a general group, itself included, does not apply to it (CR 614.12: an effect from the permanent itself applies only when it affects just that permanent;
 * the Winding Constrictor ruling of 2017-02-09: its effect can't apply to itself or to a permanent entering with it). `by` puts them: the permanent's controller (CR 122.6a). A copy of
 * the map.
 */
export function entryCounters(
  state: GameState,
  target: GameObject,
  counters: Readonly<Record<string, number>>,
  by: SeatId,
): Record<string, number> {
  const kept = withoutBlockedCounters(state, target, counters);
  const bonuses = counterBonuses(state);
  if (bonuses.length === 0) return kept;
  for (const [counter, n] of Object.entries(kept)) {
    const put = bonusCounters(state, bonuses, target, counter, n, by);
    if (put === 0 && n > 0) delete kept[counter];
    else kept[counter] = put;
  }
  return kept;
}

/** The `playerCountersPlus` effects of the permanents `seat` controls, as `derive` has them now. */
function playerBonuses(state: GameState, seat: SeatId): readonly number[] {
  const found: number[] = [];
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    if (!copiableValues(state, obj).abilities.some(isPlayerCountersPlus)) continue;
    for (const ability of derive(state, obj).abilities) {
      if (ability.kind === 'replacement' && ability.replacement.kind === 'playerCountersPlus') {
        found.push(ability.replacement.extra);
      }
    }
  }
  return found;
}

const isPlayerCountersPlus = (a: Ability): boolean =>
  a.kind === 'replacement' && a.replacement.kind === 'playerCountersPlus';

/**
 * The number of counters of the kind `counter` that `seat` gets when `by` would put `count` of them on them (CR 614.1a, 122.1): `count`, plus the `extra` of every
 * `playerCountersPlus` of a permanent `seat` controls (Winding Constrictor: "you get that many plus one of each of those kinds of counters instead") and of every `countersPlus`
 * with `self` of a permanent `by` controls when `seat` is that player (Lae'zel), then doubled once for each `countersDouble` with `players` of a permanent `by` controls
 * (Innkeeper's Talent: "If you would put one or more counters on a permanent or player, put twice that many ..."), then halved once for each `countersHalve` of a permanent an
 * opponent of `by` controls (Vorinclex). Each applies once (CR 614.5); this order gives the most counters (docs/ROADMAP.md: the player is not asked). `count` itself for 0 or less.
 */
export function playerCountersPut(
  state: GameState,
  seat: SeatId,
  counter: string,
  count: number,
  by: SeatId,
): number {
  if (count <= 0) return count;
  const extra =
    playerBonuses(state, seat).reduce((sum, n) => sum + n, 0) +
    selfBonuses(state, seat, counter, by).reduce((sum, b) => sum + b.extra, 0);
  return combined(
    count,
    extra,
    playerDoublings(state, counter, by).length,
    playerHalvings(state, by).length,
  );
}

/** The `countersPlus` with `self` that add to the counters of the kind `counter` `by` puts on `seat`, who is `by`: one entry per ability. */
export function selfBonuses(
  state: GameState,
  seat: SeatId,
  counter: string,
  by: SeatId,
): readonly { readonly source: ObjectId; readonly extra: number }[] {
  if (seat !== by) return [];
  const found: { source: ObjectId; extra: number }[] = [];
  for (const b of counterBonuses(state)) {
    const e = b.effect;
    if (e.kind !== 'countersPlus' || e.self !== true || b.holder !== by) continue;
    if (e.counter === undefined || e.counter === counter) {
      found.push({ source: b.source, extra: e.extra });
    }
  }
  return found;
}

/** The permanents whose `countersHalve` halves the counters `by` puts (an opponent's), one entry per such ability. */
export function playerHalvings(state: GameState, by: SeatId): readonly ObjectId[] {
  return counterBonuses(state)
    .filter((b) => b.effect.kind === 'countersHalve' && b.holder !== by)
    .map((b) => b.source);
}

/** The permanents `by` controls whose `countersDouble` doubles the counters of the kind `counter` they put on a player (Innkeeper's Talent), one entry per such ability. */
export function playerDoublings(
  state: GameState,
  counter: string,
  by: SeatId,
): readonly ObjectId[] {
  const found: ObjectId[] = [];
  for (const b of counterBonuses(state)) {
    const e = b.effect;
    if (e.kind !== 'countersDouble' || e.players !== true || b.holder !== by) continue;
    if (e.counter === undefined || e.counter === counter) found.push(b.source);
  }
  return found;
}
