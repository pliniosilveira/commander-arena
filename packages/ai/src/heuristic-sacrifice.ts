/**
 * Sacrifice outlets of the HeuristicAgent (issue 624): a creature that is about to die anyway is given to an
 * outlet first, so its death buys something.
 *
 * DOOMED: a creature of the agent's that an opponent's spell or ability on the stack names as a target
 * (`threatened`, the same test the protection spells answer), or one in a fight it loses after blockers are
 * declared (`losesCombat`: plain damage, deathtouch counts, an indestructible creature never dies of it).
 *
 * WHEN (`sacrificeResponse`): at a priority decision with a doomed creature, every activated ability the
 * engine lists now whose cost sacrifices a permanent a doomed creature could pay (or the doomed permanent
 * itself, "Sacrifice this") is activated on the determinized sample and the turn played out (`scoreCast`).
 * The best is activated when it beats passing by `main.trickMargin` (by anything at all when its only cost is the
 * sacrifice, `sacrificeOnly`; reason `sacrifice-response`), a scry or surveil it makes counted (`unseenGain`). Passing
 * loses the creature on the sample too, so the scoring weighs only what the outlet gives; an outlet that would
 * eat a creature that is not doomed shows that loss and is held.
 *
 * While only its own spells and abilities are on the stack the agent lets them resolve first (`ownStackFirst`).
 *
 * WHO (`sacrificeDoomedFirst`, and `heuristic-sacrifice-choice.ts` when another creature pays back more): a sacrifice the agent chooses ("Sacrifice a creature", as a cost or an effect)
 * takes the doomed creatures first, the most valuable first (each is lost anyway), then the ones it values
 * least (`permanentValue`). Everything is read from the view: the chooser is the same in a play-out.
 */
import type {
  Action,
  ChoosePermanentDecision,
  GameView,
  ObjectId,
  ObjectView,
  PriorityDecision,
} from '@commander-arena/engine';
import { permanentValue } from './casual-permanents';
import { losesCombat } from './casual-regenerate';
import { hasKeyword, isCreature } from './casual-view';
import { type Activation, idOrder, ownActivations, unseenGain } from './heuristic-activations';
import type { Think } from './heuristic-budget';
import { type Answer, scoreCast } from './heuristic-delta';
import { threatened } from './heuristic-protect';

/** The most outlets one decision scores (a bound of the search, not a weight). */
const MAX_OUTLETS = 3;

type Node = Readonly<Record<string, unknown>>;

const isNode = (x: unknown): x is Node => typeof x === 'object' && x !== null && !Array.isArray(x);

const strings = (x: unknown): readonly string[] =>
  Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : [];

/** The filter keys `matches` reads; a filter with any other key is not matched (it says something more). */
const KNOWN = new Set([
  'types',
  'notTypes',
  'subtypes',
  'colors',
  'other',
  'controller',
  'zone',
  'token',
  'anyOf',
  'keywords',
]);

/**
 * Whether a permanent of the agent's matches the object filter of a cost, read from the view: card types (all
 * of them), subtypes and colors (any of them), "another", token or not, keywords and an `anyOf`. A filter that
 * says anything else is not matched: the agent then counts nothing on it, the engine still decides what the
 * cost can take.
 */
export function matches(filter: unknown, o: ObjectView, source: ObjectId): boolean {
  if (!isNode(filter)) return false;
  if (Object.keys(filter).some((k) => !KNOWN.has(k))) return false;
  if (filter.zone !== undefined && filter.zone !== 'battlefield') return false;
  if (filter.controller !== undefined && filter.controller !== 'you') return false;
  if (filter.other === true && o.id === source) return false;
  if (typeof filter.token === 'boolean' && filter.token !== o.isToken) return false;
  if (!strings(filter.types).every((t) => o.types.includes(t as never))) return false;
  if (strings(filter.notTypes).some((t) => o.types.includes(t as never))) return false;
  const subtypes = strings(filter.subtypes);
  if (subtypes.length > 0 && !subtypes.some((t) => o.subtypes.includes(t))) return false;
  const colors = strings(filter.colors);
  if (colors.length > 0 && !colors.some((c) => o.colors.includes(c as never))) return false;
  if (!strings(filter.keywords).every((k) => hasKeyword(o, k))) return false;
  if (Array.isArray(filter.anyOf) && !filter.anyOf.some((f) => matches(f, o, source))) return false;
  return true;
}

/** The creatures of the agent's that are about to die (see the module comment). */
export function doomedCreatures(view: GameView): Set<ObjectId> {
  const doomed = new Set<ObjectId>();
  for (const o of threatened(view)) if (isCreature(o)) doomed.add(o.id);
  for (const o of view.battlefield) {
    if (o.controller !== view.viewer || !isCreature(o) || hasKeyword(o, 'indestructible')) continue;
    if (losesCombat(view, o)) doomed.add(o.id);
  }
  return doomed;
}

const abilityOf = (view: GameView, a: Activation) =>
  view.battlefield
    .find((o) => o.id === a.object)
    ?.activated?.find((x) => x.abilityIndex === a.abilityIndex)?.ability;

/** Whether the cost of an activation sacrifices one of the doomed creatures (a filter it matches, or itself). */
function eatsDoomed(view: GameView, a: Activation, doomed: ReadonlySet<ObjectId>): boolean {
  const ability = abilityOf(view, a);
  if (ability === undefined) return false;
  return ability.cost.some((c) => {
    if (c.kind !== 'sacrifice' || c.countX === true) return false;
    const what: unknown = c.what;
    if (isNode(what) && what.kind === 'this') return doomed.has(a.object);
    if (isNode(what) && what.kind === 'target') return false;
    return view.battlefield.some(
      (o) => doomed.has(o.id) && o.controller === view.viewer && matches(what, o, a.object),
    );
  });
}

/**
 * Whether the only cost of an activation is the sacrifice (issue 782: "Sacrifice a creature: 1 damage" on a creature
 * that dies in combat). The doomed creature is lost anyway, so the outlet costs nothing and any gain is worth it; an
 * outlet that also takes mana, a tap or a card keeps the `main.trickMargin` bar.
 */
function sacrificeOnly(view: GameView, a: Activation): boolean {
  const cost = abilityOf(view, a)?.cost;
  return cost !== undefined && cost.length > 0 && cost.every((c) => c.kind === 'sacrifice');
}

/**
 * Whether what the agent has on the stack should resolve before it uses an outlet again (issue 1070): everything there is
 * its own, so nothing on the stack takes the doomed creature, and a fight is only lost at damage, after the agent has
 * priority again (CR 117.3b, 117.4). What resolves may save it, or bring a better creature to give.
 */
const ownStackFirst = (view: GameView): boolean =>
  view.stack.length > 0 && view.stack.every((o) => o.controller === view.viewer);

/** The outlet to activate now for a doomed creature, or null (see the module comment). */
export function sacrificeResponse(
  view: GameView,
  d: PriorityDecision,
  think: Think,
  answer: Answer,
): Activation | null {
  const doomed = doomedCreatures(view);
  if (doomed.size === 0 || ownStackFirst(view)) return null;
  const outlets = ownActivations(view, d)
    .filter((a) => eatsDoomed(view, a, doomed))
    .slice(0, MAX_OUTLETS);
  if (outlets.length === 0) return null;
  const sample = think.sample();
  if (sample === undefined || sample.pending?.kind !== 'priority') return null;
  if (sample.pending.seat !== view.viewer) return null;
  const search = think.budget.search();
  const base = scoreCast(sample, view.viewer, null, answer, think);
  if (base === null) return null;
  let best: { action: Activation; score: number } | undefined;
  for (const [i, action] of outlets.entries()) {
    if (search.expired(i + 1) !== null) break;
    const cast = scoreCast(sample, view.viewer, action, answer, think);
    const score = cast === null ? null : cast + unseenGain(view, action, think.weights);
    if (
      score !== null &&
      score > base + (sacrificeOnly(view, action) ? 0 : think.weights.main.trickMargin) &&
      (best === undefined || score > best.score)
    ) {
      best = { action, score };
    }
  }
  return best?.action ?? null;
}

/**
 * The permanents to sacrifice for a plain "sacrifice N" choice, the doomed creatures first; null when no
 * doomed creature is among the legal ones (the casual choice then stands) or the choice is of another shape.
 */
export function sacrificeDoomedFirst(view: GameView, d: ChoosePermanentDecision): Action | null {
  // CR 201.2: a choice with different names is answered by the casual rule, which never repeats a name.
  if (
    d.purpose !== 'sacrifice' ||
    d.groups !== undefined ||
    d.distinctNames !== undefined ||
    d.min < 1
  ) {
    return null;
  }
  const doomed = doomedCreatures(view);
  if (!d.legal.some((id) => doomed.has(id))) return null;
  const value = (id: ObjectId): number => {
    const o = view.battlefield.find((x) => x.id === id);
    return o === undefined ? Number.POSITIVE_INFINITY : permanentValue(view, o);
  };
  const ranked = [...d.legal].sort((a, b) => {
    const da = doomed.has(a) ? 0 : 1;
    const db = doomed.has(b) ? 0 : 1;
    if (da !== db) return da - db;
    // Doomed: the most valuable first (it is lost anyway); the others: the least valuable first.
    const dv = da === 0 ? value(b) - value(a) : value(a) - value(b);
    return dv || idOrder(a, b);
  });
  const chosen = new Set(ranked.slice(0, d.min));
  return { kind: 'choosePermanents', objects: d.legal.filter((id) => chosen.has(id)) };
}
