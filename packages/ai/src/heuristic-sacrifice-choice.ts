/**
 * Which creature the HeuristicAgent gives to its own outlet when one of its creatures is about to die (issue 1070).
 * The doomed creature is lost anyway, so it is the first answer (`sacrificeDoomedFirst`); but another one may pay back
 * more when it dies ("When this creature dies, draw a card and create a token"), and the outlet may be used twice.
 *
 * Each creature the cost can take is sacrificed on the determinized sample and the turn played out (`scoreCast`). The
 * engine resolves the death triggers, also the granted ones no view lists. When a creature is still doomed afterwards the
 * agent uses the outlet again (`sacrificeResponse`), so the best second use counts too. Another creature than the doomed
 * one is taken when its plan is better by `main.trickMargin`; when the plan is the same two creatures in the other order
 * and no better for it, the doomed one goes first.
 *
 * Bounds: one creature to choose, as the cost of an activated ability, with a sample; `MAX_CREATURES` are compared, the
 * least valuable first, while the decision's budget lasts.
 */
import type {
  Action,
  ChoosePermanentDecision,
  GameState,
  GameView,
  ObjectId,
  PendingDecision,
} from '@commander-arena/engine';
import { permanentValue } from './casual-permanents';
import { type Activation, idOrder } from './heuristic-activations';
import type { Think } from './heuristic-budget';
import { type Answer, applyAnswering, scoreCast } from './heuristic-delta';
import { doomedCreatures, sacrificeDoomedFirst } from './heuristic-sacrifice';
import { applyOrNull, playOut, within } from './heuristic-sim';

/** The most creatures compared for one use of the outlet (a bound of the search, not a weight). */
const MAX_CREATURES = 6;

const take = (id: ObjectId): Action => ({ kind: 'choosePermanents', objects: [id] });

/** The legal creatures, the doomed first (the most valuable first), then the least valuable first. */
function ordered(view: GameView, legal: readonly ObjectId[]): ObjectId[] {
  const doomed = doomedCreatures(view);
  const value = (id: ObjectId): number => {
    const o = view.battlefield.find((x) => x.id === id);
    return o === undefined ? Number.POSITIVE_INFINITY : permanentValue(view, o);
  };
  return [...legal].sort(
    (a, b) =>
      Number(doomed.has(b)) - Number(doomed.has(a)) ||
      (doomed.has(a) ? value(b) - value(a) : value(a) - value(b)) ||
      idOrder(a, b),
  );
}

/** The activation that asks for this sacrifice, read from the ability on the stack. */
function activationOf(view: GameView, d: ChoosePermanentDecision): Activation | null {
  const onStack = view.stack.find((o) => o.id === d.source);
  const source = view.battlefield.find((o) => o.id === onStack?.abilitySource);
  const text = JSON.stringify(onStack?.ability);
  const found = source?.activated?.find((a) => JSON.stringify(a.ability) === text);
  return source === undefined || found === undefined
    ? null
    : { kind: 'activate', object: source.id, abilityIndex: found.abilityIndex };
}

export function chooseSacrificeByOutcome(
  view: GameView,
  d: ChoosePermanentDecision,
  think: Think,
  answer: Answer,
): Action | null {
  const plain = sacrificeDoomedFirst(view, d);
  if (plain === null || plain.kind !== 'choosePermanents') return plain;
  if (d.forCost !== true || d.min !== 1 || d.max !== 1 || d.legal.length < 2) return plain;
  const activation = activationOf(view, d);
  const sample = think.sample();
  const asked = sample?.pending;
  if (activation === null || sample === undefined || asked?.kind !== 'choosePermanent')
    return plain;
  if (asked.seat !== view.viewer) return plain;
  const me = view.viewer;
  const engine = think.budget.engine;
  const search = think.budget.search();

  /** A creature's plan: the best score, and the creature the second use takes (none when one use is best). */
  interface Plan {
    readonly score: number;
    readonly second: ObjectId | null;
  }

  /**
   * The best second use of the ability after `state`, or null when it cannot be used. `only` names the creature it
   * takes; without it, it is used when a creature is still doomed (`sacrificeResponse`), on the one that does best.
   */
  const again = (state: GameState, only?: ObjectId): Plan | null => {
    const { number, step } = state.turn;
    const sameStep = (s: GameState): boolean => s.turn.number === number && s.turn.step === step;
    const free = (s: GameState): boolean =>
      s.stack.length === 0 && s.pending?.kind === 'priority' && s.pending.seat === me;
    const open = playOut(
      state,
      me,
      within(think.budget),
      (s) => s.result !== null || !sameStep(s) || free(s),
    );
    if (open === null || open.result !== null || !sameStep(open)) return null;
    if (only === undefined && doomedCreatures(engine.view(open, me)).size === 0) return null;
    let asking = applyOrNull(open, me, activation, engine);
    for (let i = 0; i < 6 && asking !== null; i += 1) {
      const next: PendingDecision | null = asking.pending;
      if (next === null || next.seat !== me || next.kind === 'priority') return null;
      if (next.kind === 'choosePermanent' && next.purpose === 'sacrifice') break;
      asking = applyOrNull(asking, me, answer(engine.view(asking, me), next), engine);
    }
    const second = asking?.pending;
    if (asking === null || second?.kind !== 'choosePermanent') return null;
    const picks =
      only === undefined
        ? ordered(engine.view(asking, me), second.legal).slice(0, MAX_CREATURES)
        : second.legal.filter((id) => id === only);
    let best: Plan | null = null;
    for (const id of picks) {
      const score = scoreCast(asking, me, take(id), answer, think);
      if (score !== null && (best === null || score > best.score)) best = { score, second: id };
    }
    return best;
  };

  const [doomed, ...others] = ordered(view, d.legal).slice(0, MAX_CREATURES);
  if (doomed === undefined) return plain;
  // The doomed creature is the measure: without its score nothing is compared.
  const measure = scoreCast(sample, me, take(doomed), answer, think);
  const gone = applyAnswering(sample, me, take(doomed), answer, engine);
  if (measure === null || gone === null) return plain;
  let pick = { id: doomed, score: measure + think.weights.main.trickMargin };
  for (const [i, id] of others.entries()) {
    if (search.expired(i + 1) !== null) break;
    const once = scoreCast(sample, me, take(id), answer, think);
    const given = applyAnswering(sample, me, take(id), answer, engine);
    if (once === null || given === null) continue;
    const twice = again(given);
    const score = Math.max(once, twice?.score ?? once);
    if (score <= pick.score) continue;
    // The same two creatures in the other order: the doomed one goes first, unless the order matters.
    if (twice !== null && twice.score > once && twice.second === doomed) {
      const swapped = again(gone, id);
      if (swapped !== null && score <= swapped.score + think.weights.main.trickMargin) continue;
    }
    pick = { id, score };
  }
  return take(pick.id);
}
