/**
 * "Each other Angel you control enters with an additional +1/+1 counter on it for each Angel you already control." (D-149, CR 614.1c,
 * 614.12, 122.6): a replacement effect of a permanent on the battlefield (`othersEnterWithCounters`) for every permanent that enters the
 * battlefield, a card put there from any zone, a token, or a copy of a spell that becomes a token. The effect is read from the permanents on
 * the battlefield as the new one enters (CR 614.12: looking at the game without it); its own replacement effects also apply unless they say
 * "other". Two that enter at the same time do not see each other. `what` is read for the controller of the permanent with the ability ("you control",
 * "other" leaves that permanent out), against the characteristics the entering permanent has as it would be on the battlefield; a count is
 * made without the entering permanent, which is not there yet ("for each Angel you already control").
 */
import type { Effect, ObjectFilter, Replacement } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { allocateTimestamp } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { amountOf, historyCount, stateAmountOf } from './amounts';
import { playerDealtDamageHolds } from './condition-reads';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { derive } from './derive';
import { manaSpentOf } from './mana-spent';
import { effectEnd } from './player-flash';
import { countMatching, matchesFilter } from './select';
import { staticConditionHolds } from './static-conditions';
import { done, type StepOutcome } from './step-outcome';

type OthersEnter = Extract<Replacement, { kind: 'othersEnterWithCounters' }>;

/** The counters of every kind that the replacement effects of the battlefield add to `entering`, as it enters. */
export function groupEntryCounters(state: GameState, entering: GameObject): Record<string, number> {
  return groupEntryEffects(state, entering).counters;
}

/**
 * CR 614.1c, 205.1b (Master Biomancer): the creature types the same replacement effects give `entering` as it enters, besides its own, in the order the effects apply. The caller makes
 * them a lasting type-adding effect on the permanent (`addEntrySubtypes`).
 */
export function groupEntrySubtypes(state: GameState, entering: GameObject): readonly string[] {
  return groupEntryEffects(state, entering).subtypes;
}

/** One `othersEnterWithCounters` replacement effect, with the player it is read for and the object it comes from. */
interface EntrySource {
  readonly replacement: OthersEnter;
  readonly ctx: { readonly controller: SeatId; readonly source: ObjectId };
}

/** "Each other colorless creature you control has bloodthirst 2" (Twins of Discord): a static ability of a permanent that gives bloodthirst N to a group. */
interface BloodthirstGrant {
  readonly count: number;
  readonly filter: ObjectFilter;
  readonly ctx: { readonly controller: SeatId; readonly source: ObjectId };
}

/** The permanents of the battlefield in timestamp order, each with its `othersEnterWithCounters` effects, and those of the cards in the graveyards that work from there. */
interface EntrySources {
  readonly battlefield: readonly {
    readonly id: ObjectId;
    readonly effects: readonly EntrySource[];
    /** The bloodthirst its static abilities give a group (issue 115, CR 702.54a, 614.12): N, and the permanents it is given to, read for its controller. */
    readonly thirst: readonly BloodthirstGrant[];
  }[];
  readonly graveyard: readonly EntrySource[];
}

/**
 * CR 614.12: the replacement effects that already exist as a permanent enters, read from `state` (the game without the permanent). They depend on `state` alone, so they are read
 * once for all the permanents that enter looking at the same `state`: the tokens created together by one instruction (`rules/tokens.ts`). The cache only saves work.
 */
const entrySourcesCache = new WeakMap<GameState, EntrySources>();

function entrySources(state: GameState): EntrySources {
  const hit = entrySourcesCache.get(state);
  if (hit !== undefined) return hit;
  const sorted = [...state.battlefield].sort(
    (a, b) => (state.objects[a]?.timestamp ?? 0) - (state.objects[b]?.timestamp ?? 0),
  );
  const battlefield: {
    readonly id: ObjectId;
    readonly effects: readonly EntrySource[];
    readonly thirst: readonly BloodthirstGrant[];
  }[] = [];
  for (const id of sorted) {
    const permanent = state.objects[id];
    if (permanent === undefined) continue;
    const effects: EntrySource[] = [];
    const thirst: BloodthirstGrant[] = [];
    for (const ability of derive(state, permanent).abilities) {
      // CR 702.54a, 614.12 (issue 115): a static ability that gives bloodthirst to a group gives it to the entering permanent as it would be on the battlefield.
      if (
        ability.kind === 'static' &&
        ability.static.kind === 'grantKeyword' &&
        ability.static.keyword.kind === 'bloodthirst' &&
        ability.static.subject.kind === 'filter' &&
        (ability.functionsIn ?? 'battlefield') === 'battlefield'
      ) {
        const ctx = { controller: controllerOf(state, permanent), source: id };
        if (ability.condition === undefined || evaluateCondition(state, ability.condition, ctx)) {
          thirst.push({
            count: ability.static.keyword.count,
            filter: ability.static.subject.filter,
            ctx,
          });
        }
        continue;
      }
      if (
        ability.kind !== 'replacement' ||
        ability.replacement.kind !== 'othersEnterWithCounters' ||
        // CR 113.6b: an ability that works from the graveyard does not work on the battlefield.
        ability.functionsIn === 'graveyard'
      ) {
        continue;
      }
      effects.push({
        replacement: ability.replacement,
        ctx: { controller: controllerOf(state, permanent), source: id },
      });
    }
    battlefield.push({ id, effects, thirst });
  }
  // CR 113.6b, 614.12 (Dearly Departed): the abilities of the cards in the graveyards that work from there, for their owner, one effect for each card (the effects add up).
  const graveyard: EntrySource[] = [];
  for (const [owner, seat] of state.seats.entries()) {
    for (const id of seat.graveyard) {
      const card = state.objects[id]?.card;
      const definition = card === null || card === undefined ? undefined : state.cards[card];
      const face =
        definition === undefined ? undefined : state.definitions[definition.definition]?.faces[0];
      for (const ability of face?.abilities ?? []) {
        if (
          ability.kind === 'replacement' &&
          ability.replacement.kind === 'othersEnterWithCounters' &&
          ability.functionsIn === 'graveyard'
        ) {
          graveyard.push({
            replacement: ability.replacement,
            ctx: { controller: owner, source: id },
          });
        }
      }
    }
  }
  const fresh: EntrySources = { battlefield, graveyard };
  entrySourcesCache.set(state, fresh);
  return fresh;
}

/** What the `othersEnterWithCounters` replacement effects do to `entering`: the counters it gets and the creature types it gains. */
function groupEntryEffects(
  state: GameState,
  entering: GameObject,
): { readonly counters: Record<string, number>; readonly subtypes: readonly string[] } {
  const added: Record<string, number> = {};
  const types: string[] = [];
  const apply = (r: OthersEnter, ctx: { controller: SeatId; source: ObjectId }): void => {
    if (!matchesFilter(state, entering, { ...r.what, zone: 'battlefield' }, ctx)) return;
    // D-183: "for each mana from an artifact source spent to cast it": the spell the entering permanent came from.
    const count =
      typeof r.count === 'number'
        ? r.count
        : r.count.kind === 'manaSpent'
          ? manaSpentOf(entering, r.count.fromType, r.count.snow === true)
          : r.count.kind === 'enteredThisTurn' || r.count.kind === 'diedThisTurn'
            ? historyCount(state, r.count, ctx.controller)
            : r.count.kind === 'toughnessOf' || r.count.kind === 'countersOn'
              ? stateAmountOf(state, r.count, ctx, [])
              : r.count.kind === 'powerOf'
                ? amountOf(state, r.count, ctx, [])
                : countMatching(state, r.count.filter, ctx);
    if (count > 0) added[r.counter] = (added[r.counter] ?? 0) + count;
    // CR 614.1c: "and as a Mutant in addition to its other types" applies whatever the number of counters is.
    for (const subtype of r.addSubtypes ?? []) {
      if (!types.includes(subtype)) types.push(subtype);
    }
  };
  // CR 614.12: the entering permanent's own replacement effects also apply to itself.
  const own = (): void => {
    for (const ability of copiableValues(state, entering).abilities) {
      if (
        ability.kind !== 'replacement' ||
        ability.replacement.kind !== 'othersEnterWithCounters' ||
        // CR 113.6b: an ability that works from the graveyard does not work on the battlefield.
        ability.functionsIn === 'graveyard'
      ) {
        continue;
      }
      apply(ability.replacement, {
        controller: controllerOf(state, entering),
        source: entering.id,
      });
    }
  };
  const sources = entrySources(state);
  for (const permanent of sources.battlefield) {
    if (permanent.id === entering.id) {
      own();
      continue;
    }
    for (const effect of permanent.effects) apply(effect.replacement, effect.ctx);
  }
  own();
  for (const effect of sources.graveyard) apply(effect.replacement, effect.ctx);
  // CR 614.1c, 614.12, 611.2a: "Until your next turn, each creature you control enters with an additional +1/+1 counter on it" (`grantEntersWithCounters`), a replacement effect of the game.
  for (const timed of state.continuousEffects) {
    const change = timed.change;
    const controller = timed.players?.[0];
    if (change.kind !== 'groupEntersWithCounters' || controller === undefined) continue;
    apply(
      {
        kind: 'othersEnterWithCounters',
        what: change.what,
        counter: change.counter,
        count: change.count,
      },
      { controller, source: entering.id },
    );
  }
  const thirst = bloodthirstOf(state, entering, sources);
  if (thirst > 0) added['+1/+1'] = (added['+1/+1'] ?? 0) + thirst;
  return { counters: added, subtypes: types };
}

/**
 * CR 702.54a, 702.54c (Bloodthirst, issue 115): the +1/+1 counters the instances of bloodthirst of `entering` put on it, its own and those the static abilities of the battlefield give
 * it as it would be there (CR 614.12), when an opponent of its controller was dealt damage this turn (CR 120.3: the turn log). Each instance applies separately.
 */
function bloodthirstOf(state: GameState, entering: GameObject, sources: EntrySources): number {
  const controller = controllerOf(state, entering);
  const damaged = playerDealtDamageHolds(state, controller, {
    kind: 'playerDealtDamage',
    player: 'opponent',
    atLeast: 1,
  });
  if (!damaged) return 0;
  let total = 0;
  for (const ability of copiableValues(state, entering).abilities) {
    if (ability.kind === 'keyword' && ability.keyword.kind === 'bloodthirst') {
      total += ability.keyword.count;
    }
  }
  // CR 702.54a, 702.54c, 400.7: the bloodthirst the spell gained as it was cast ("it gains bloodthirst 3", `StackData.gainedKeywords`) is one more instance as the permanent enters.
  if (entering.stack?.kind === 'spell') {
    for (const gained of entering.stack.gainedKeywords ?? []) {
      if (gained.kind === 'bloodthirst') total += gained.count;
    }
  }
  for (const permanent of sources.battlefield) {
    if (permanent.id === entering.id) continue;
    for (const grant of permanent.thirst) {
      if (matchesFilter(state, entering, { ...grant.filter, zone: 'battlefield' }, grant.ctx)) {
        total += grant.count;
      }
    }
  }
  return total;
}

/**
 * CR 614.1c, 205.1b (Master Biomancer): the permanent `id`, now on the battlefield, is the creature types `subtypes` (`groupEntrySubtypes`, read as it entered) in addition to its
 * other types: one lasting effect on the permanent (CR 611.2a), which ends when it leaves the battlefield and becomes a new object (CR 400.7).
 */
export function addEntrySubtypes(
  state: GameState,
  id: ObjectId,
  subtypes: readonly string[],
): GameState {
  if (subtypes.length === 0) return state;
  const [timestamp, stamped] = allocateTimestamp(state);
  return {
    ...stamped,
    continuousEffects: [
      ...stamped.continuousEffects,
      {
        id: `ce${timestamp}`,
        timestamp,
        objects: [id],
        until: 'permanent',
        change: { kind: 'setTypes', subtypes, additive: true },
      },
    ],
  };
}

/**
 * CR 614.1c, 614.12 (D-179): whether a replacement effect of a permanent on the battlefield ("Lands you control enter untapped",
 * `groupEntersUntapped`) makes `entering` enter untapped. Read as the counters above are: from the permanents on the battlefield as the new one
 * enters, plus the entering permanent's own ability (CR 614.12), against the permanent as it would be there, for the controller of the permanent with
 * the ability.
 */
export function groupEntersUntapped(state: GameState, entering: GameObject): boolean {
  // CR 614.12 (Gond Gate): the entering permanent's own replacement effect also applies to itself, read from the characteristics it would have on the battlefield.
  if (mayHaveReplacement(state, entering)) {
    const own = { controller: controllerOf(state, entering), source: entering.id };
    for (const ability of copiableValues(state, entering).abilities) {
      if (
        ability.kind === 'replacement' &&
        ability.replacement.kind === 'groupEntersUntapped' &&
        // CR 113.6b: an ability that works from the graveyard does not work on the battlefield.
        ability.functionsIn !== 'graveyard' &&
        // CR 611.3a (Archelos, Lagoon Mystic): the "as long as" of the ability, for the permanent as it would be on the battlefield.
        (ability.condition === undefined ||
          staticConditionHolds(state, ability.condition, entering)) &&
        matchesFilter(state, entering, { ...ability.replacement.what, zone: 'battlefield' }, own)
      ) {
        return true;
      }
    }
  }
  for (const id of state.battlefield) {
    const permanent = state.objects[id];
    if (permanent === undefined || !mayHaveReplacement(state, permanent)) continue;
    for (const ability of derive(state, permanent).abilities) {
      if (ability.kind !== 'replacement' || ability.replacement.kind !== 'groupEntersUntapped') {
        continue;
      }
      // CR 611.3a (Archelos, Lagoon Mystic): "as long as ~ is untapped, other permanents enter untapped".
      if (
        ability.condition !== undefined &&
        !staticConditionHolds(state, ability.condition, permanent)
      ) {
        continue;
      }
      const ctx = { controller: controllerOf(state, permanent), source: id };
      if (
        matchesFilter(state, entering, { ...ability.replacement.what, zone: 'battlefield' }, ctx)
      ) {
        return true;
      }
    }
  }
  return false;
}

/** Whether a permanent on the battlefield makes the matching permanent enter tapped. */
export function groupEntersTapped(state: GameState, entering: GameObject): boolean {
  for (const id of state.battlefield) {
    const permanent = state.objects[id];
    if (permanent === undefined || !mayHaveReplacement(state, permanent)) continue;
    for (const ability of derive(state, permanent).abilities) {
      if (ability.kind !== 'replacement' || ability.replacement.kind !== 'groupEntersTapped') {
        continue;
      }
      // CR 611.3a (Archelos, Lagoon Mystic): "as long as ~ is tapped, other permanents enter tapped".
      if (
        ability.condition !== undefined &&
        !staticConditionHolds(state, ability.condition, permanent)
      ) {
        continue;
      }
      const ctx = { controller: controllerOf(state, permanent), source: id };
      if (
        matchesFilter(state, entering, { ...ability.replacement.what, zone: 'battlefield' }, ctx)
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * CR 614.1c, 614.12 (D-519): whether a continuous effect of the game ("Until your next turn, creatures your opponents control enter tapped",
 * `permanentsEnterTapped`) makes `entering` enter tapped: some effect whose filter the permanent matches as it would be on the battlefield, for the controller of the
 * effect.
 */
export function enteredTappedByEffect(state: GameState, entering: GameObject): boolean {
  for (const e of state.continuousEffects) {
    if (e.change.kind !== 'entersTapped') continue;
    const ctx = { controller: e.change.controller, source: null };
    if (matchesFilter(state, entering, { ...e.change.filter, zone: 'battlefield' }, ctx)) {
      return true;
    }
  }
  return false;
}

/** False only when the permanent certainly has no `groupEntersUntapped` ability in any layer (its copiable abilities hold none). */
function mayHaveReplacement(state: GameState, obj: GameObject): boolean {
  if (obj.card === null && obj.token === null && obj.copyOf === undefined) return false;
  return copiableValues(state, obj).abilities.some(
    (a) =>
      a.kind === 'replacement' &&
      (a.replacement.kind === 'groupEntersUntapped' || a.replacement.kind === 'groupEntersTapped'),
  );
}

/** `base` with the counters of `more` added to it. */
export function addCounterMaps(
  base: Readonly<Record<string, number>>,
  more: Readonly<Record<string, number>>,
): Record<string, number> {
  const out: Record<string, number> = { ...base };
  for (const [counter, n] of Object.entries(more)) out[counter] = (out[counter] ?? 0) + n;
  return out;
}

/**
 * "Until your next turn, each creature you control enters with an additional +1/+1 counter on it." (CR 614.1c, 614.12, 611.2a): a continuous effect of the game for the controller of
 * the ability, which `groupEntryEffects` reads as a permanent enters, until the duration ends.
 */
export function runGrantEntersWithCounters(
  state: GameState,
  node: Extract<Effect, { kind: 'grantEntersWithCounters' }>,
  controller: SeatId,
): StepOutcome {
  const [timestamp, stamped] = allocateTimestamp(state);
  return done({
    ...stamped,
    continuousEffects: [
      ...stamped.continuousEffects,
      {
        id: `ce${timestamp}`,
        timestamp,
        objects: [],
        players: [controller],
        until: effectEnd(stamped, node.duration, controller),
        change: {
          kind: 'groupEntersWithCounters',
          what: node.what,
          counter: node.counter,
          count: node.count,
        },
      },
    ],
  });
}
