/**
 * Reach of the HeuristicAgent's burn abilities (issue 624): the damage its repeatable activated abilities can
 * deal to an opponent this turn, and the line that spends it when it is lethal.
 *
 * BURN: an activated ability of a permanent of the agent's whose effect (or a part of a sequence) deals a fixed
 * amount of damage to "any target", a target player (or "player or planeswalker"), or each opponent, or makes
 * them lose a fixed amount of life. The amount is read from the engine's parsed ability (a sum counts its fixed
 * parts only); an amount the agent cannot read gives no reach. Its uses this turn are bounded by its costs: a
 * tap, "Activate only once each turn", "Sacrifice this" or a loyalty cost once; a sacrifice of other permanents
 * by the agent's permanents the cost's filter matches (shared between the abilities, each taken once); counters
 * removed from itself by the counters it has; a life payment by the life above 1; the mana by the agent's untapped
 * mana sources (`ownUnits`, every unit counted as generic). Any other cost (a discard, an X) gives no reach.
 *
 * WHEN (`reachPlay`): at a priority decision of the agent with an empty stack, when the count reaches the life of
 * an opponent who has not lost (life only: commander damage and poison are not counted), the weakest such
 * opponent is the target. The count is only a filter: the line is played on the determinized sample first,
 * activating the burn abilities the engine lists at that player and letting each resolve, and only when that
 * player loses there is the first activation made now (reason `reach`). A prevention or a "can't lose" the count
 * does not see is seen there. At the next decision the check runs again on the new board.
 *
 * AIM (`reachAim`): the target of a burn ability being activated is the opponent the count says it kills, when
 * there is one among the legal targets; otherwise the usual targeting stands.
 */
import type {
  Action,
  ChosenTarget,
  GameState,
  GameView,
  ObjectId,
  ObjectView,
  PendingDecision,
  PriorityDecision,
  SeatId,
  TargetsDecision,
} from '@commander-arena/engine';
import { findObject } from './casual-view';
import { type Activation, idOrder } from './heuristic-activations';
import type { Think } from './heuristic-budget';
import { type Answer, applyAnswering } from './heuristic-delta';
import { ownUnits } from './heuristic-mana';
import { matches } from './heuristic-sacrifice';
import { playOut, within } from './heuristic-sim';

/** The most activations a lethal line plays on the sample (a bound of the search, not a weight). */
const MAX_LINE = 30;
/** The most uses one ability is counted for when nothing else bounds it. */
const MAX_USES = 20;

type Node = Readonly<Record<string, unknown>>;
type Ability = NonNullable<ObjectView['activated']>[number]['ability'];

const isNode = (x: unknown): x is Node => typeof x === 'object' && x !== null && !Array.isArray(x);

/** The fixed part of an amount: a number, or the numbers of a sum; 0 for anything else. */
function fixedAmount(x: unknown): number {
  if (typeof x === 'number') return Math.max(0, x);
  if (isNode(x) && x.kind === 'sum' && Array.isArray(x.of)) {
    return x.of.reduce((s: number, y: unknown) => s + fixedAmount(y), 0);
  }
  return 0;
}

/** Whether a target slot of the ability can name a player (any target, a player, a player or planeswalker). */
function slotTakesPlayer(ability: Ability, sel: unknown): boolean {
  if (!isNode(sel) || sel.kind !== 'target') return false;
  const spec = ability.targets?.find((t) => t.id === sel.id);
  const what = spec?.what;
  if (what === undefined) return false;
  if (what.kind === 'anyTarget') return true;
  if (what.kind === 'player') return what.filter === 'any' || what.filter === 'opponent';
  if (what.kind === 'playerOrObject') return what.player === 'any' || what.player === 'opponent';
  return false;
}

/** The damage (or life loss) one activation of the ability deals to an opponent; 0 when it is not burn. */
export function burnAmount(ability: Ability): number {
  if ((ability.modes?.length ?? 0) > 0) return 0;
  const effects: unknown[] =
    ability.effect.kind === 'sequence' ? [...ability.effect.effects] : [ability.effect];
  let total = 0;
  for (const e of effects) {
    if (!isNode(e)) continue;
    const to = e.kind === 'dealDamage' ? e.to : e.kind === 'loseLife' ? e.player : undefined;
    if (to === undefined) continue;
    const each = isNode(to) && to.kind === 'eachOpponent';
    if (!each && !slotTakesPlayer(ability, to)) continue;
    total += fixedAmount(e.amount);
  }
  return total;
}

interface Burn {
  readonly object: ObjectId;
  readonly abilityIndex: number;
  readonly amount: number;
  /** Uses bounded by the costs that do not share (tap, once, counters, life); MAX_USES when none. */
  readonly uses: number;
  /** The generic mana of one activation. */
  readonly mana: number;
  /** The permanents of each sacrifice cost (not "this"): the filter and how many. */
  readonly sacrifices: readonly { readonly what: unknown; readonly count: number }[];
}

const manaOf = (symbols: readonly string[]): number =>
  symbols.reduce((s, raw) => {
    const x = raw.replace(/[{}]/g, '');
    if (x === 'X') return s;
    return s + (/^\d+$/.test(x) ? Number(x) : 1);
  }, 0);

/** The burn ability of a permanent as the count reads it, or null when a cost or the amount is not read. */
function burnOf(
  view: GameView,
  o: ObjectView,
  abilityIndex: number,
  ability: Ability,
): Burn | null {
  const amount = burnAmount(ability);
  if (amount <= 0) return null;
  let uses =
    ability.oncePerTurn === true || ability.exhaust === true
      ? 1
      : (ability.timesPerTurn ?? MAX_USES);
  let mana = 0;
  const sacrifices: { what: unknown; count: number }[] = [];
  const life = view.seats.find((s) => s.id === view.viewer)?.life ?? 0;
  for (const c of ability.cost) {
    if (c.kind === 'mana') mana += manaOf(c.symbols);
    else if (c.kind === 'tap') {
      if (o.tapped || (o.summoningSick && o.types.includes('creature'))) return null;
      uses = Math.min(uses, 1);
    } else if (c.kind === 'loyalty') uses = Math.min(uses, 1);
    else if (c.kind === 'sacrifice') {
      if (c.countX === true) return null;
      const what: unknown = c.what;
      if (isNode(what) && what.kind === 'this') uses = Math.min(uses, 1);
      else if (isNode(what) && what.kind === 'target') return null;
      else sacrifices.push({ what, count: c.count ?? 1 });
    } else if (c.kind === 'removeCounters') {
      if (c.among !== undefined || c.countX === true || c.counter === undefined) return null;
      uses = Math.min(uses, Math.floor((o.counters[c.counter] ?? 0) / Math.max(1, c.count)));
    } else if (c.kind === 'payLife') {
      if (typeof c.amount !== 'number' || c.amount <= 0) return null;
      uses = Math.min(uses, Math.floor((life - 1) / c.amount));
    } else return null;
  }
  return uses > 0 ? { object: o.id, abilityIndex, amount, uses, mana, sacrifices } : null;
}

/** The agent's burn abilities; with `d`, only the ones the engine lists as activatable now. */
function burnsOf(view: GameView, d: PriorityDecision | null): Burn[] {
  const listed =
    d === null
      ? null
      : new Set(
          d.options.flatMap((o) =>
            o.kind === 'activate' ? [`${o.object}#${o.abilityIndex}`] : [],
          ),
        );
  const out: Burn[] = [];
  for (const o of view.battlefield) {
    if (o.controller !== view.viewer) continue;
    for (const a of o.activated ?? []) {
      if (listed !== null && !listed.has(`${o.id}#${a.abilityIndex}`)) continue;
      const burn = burnOf(view, o, a.abilityIndex, a.ability);
      if (burn !== null) out.push(burn);
    }
  }
  // The most damage a use first; ties in creation order.
  return out.sort(
    (a, b) => b.amount - a.amount || idOrder(a.object, b.object) || a.abilityIndex - b.abilityIndex,
  );
}

/**
 * The damage the agent's burn abilities can deal to one opponent this turn (see the module comment): every
 * ability as often as its costs allow, the permanents sacrificed shared between them (the sources of burn
 * abilities last), the mana by the untapped mana sources.
 */
export function reachOf(view: GameView, d: PriorityDecision | null): number {
  const burns = burnsOf(view, d);
  if (burns.length === 0) return 0;
  let mana = ownUnits(view).length;
  const sources = new Set(burns.map((b) => b.object));
  const mine = view.battlefield
    .filter((o) => o.controller === view.viewer)
    .sort(
      (a, b) => (sources.has(a.id) ? 1 : 0) - (sources.has(b.id) ? 1 : 0) || idOrder(a.id, b.id),
    );
  const used = new Set<ObjectId>();
  let total = 0;
  for (const b of burns) {
    for (let k = 0; k < b.uses; k += 1) {
      if (b.mana > mana) break;
      const taken: ObjectId[] = [];
      for (const s of b.sacrifices) {
        const pick = mine
          .filter((o) => !used.has(o.id) && !taken.includes(o.id) && matches(s.what, o, b.object))
          .slice(0, s.count);
        if (pick.length < s.count) break;
        taken.push(...pick.map((o) => o.id));
      }
      if (taken.length < b.sacrifices.reduce((n, s) => n + s.count, 0)) break;
      for (const id of taken) used.add(id);
      mana -= b.mana;
      total += b.amount;
    }
  }
  return total;
}

/** The weakest opponent still in the game whose life the reach covers, or null. */
function victimOf(view: GameView, reach: number, legal?: readonly SeatId[]): SeatId | null {
  if (reach <= 0) return null;
  const foes = view.seats
    .filter((s) => s.id !== view.viewer && !s.hasLost && s.life <= reach)
    .filter((s) => legal === undefined || legal.includes(s.id))
    .sort((a, b) => a.life - b.life || a.id - b.id);
  return foes[0]?.id ?? null;
}

const lost = (s: GameState, seat: SeatId): boolean =>
  s.seats.find((x) => x.id === seat)?.hasLost === true;

/** Answers a targets decision with `seat` when it is legal, every other question with `answer`. */
const aimingAt =
  (seat: SeatId, answer: Answer): Answer =>
  (view: GameView, pending: PendingDecision): Action => {
    if (pending.kind === 'targets' && pending.specs.length === 1) {
      const spec = pending.specs[0];
      const player = spec?.legal.find((t) => t.kind === 'player' && t.seat === seat);
      if (spec !== undefined && player !== undefined && spec.min <= 1) {
        return { kind: 'chooseTargets', targets: [player] };
      }
    }
    return answer(view, pending);
  };

/**
 * The first activation of a lethal line of burn abilities, or null (see the module comment). Needs the sample:
 * the line is played there before anything is done.
 */
export function reachPlay(
  view: GameView,
  d: PriorityDecision,
  think: Think,
  answer: Answer,
): Activation | null {
  if (view.stack.length > 0) return null;
  const victim = victimOf(view, reachOf(view, d));
  if (victim === null) return null;
  const sample = think.sample();
  if (sample === undefined || sample.pending?.kind !== 'priority') return null;
  const me = view.viewer;
  if (sample.pending.seat !== me) return null;
  const engine = think.budget.engine;
  const aim = aimingAt(victim, answer);
  let state: GameState = sample;
  let first: Activation | null = null;
  for (let i = 0; i < MAX_LINE; i += 1) {
    if (lost(state, victim)) return first;
    if (state.result !== null || think.budget.over() !== null) return null;
    const pending = state.pending;
    if (pending?.kind !== 'priority' || pending.seat !== me || state.stack.length > 0) return null;
    const next = burnsOf(engine.view(state, me), pending)[0];
    if (next === undefined) return null;
    const action: Activation = {
      kind: 'activate',
      object: next.object,
      abilityIndex: next.abilityIndex,
    };
    const cast = applyAnswering(state, me, action, aim, engine);
    if (cast === null) return null;
    // Everyone passes until the agent has priority again with the stack empty (the ability resolved).
    const resolved = playOut(
      cast,
      me,
      within(think.budget),
      (s) =>
        s.result !== null ||
        lost(s, victim) ||
        (s.stack.length === 0 && s.pending?.kind === 'priority' && s.pending.seat === me),
      40,
    );
    if (resolved === null) return null;
    first ??= action;
    state = resolved;
  }
  return lost(state, victim) ? first : null;
}

/** The opponent a burn ability being activated should hit because the reach kills them, or null. */
export function reachAim(view: GameView, d: TargetsDecision): ChosenTarget | null {
  if (
    d.forTrigger === true ||
    d.forCopy === true ||
    d.forChange === true ||
    d.forActivator !== undefined
  ) {
    return null;
  }
  if (d.specs.length !== 1) return null;
  const spec = d.specs[0];
  if (spec === undefined || spec.min > 1) return null;
  const stackObject = findObject(view, d.source);
  const ability = stackObject?.ability;
  if (ability?.kind !== 'activated' || burnAmount(ability) <= 0) return null;
  const source = stackObject?.abilitySource;
  if (source === undefined || findObject(view, source)?.controller !== view.viewer) return null;
  const players = spec.legal.flatMap((t) => (t.kind === 'player' ? [t.seat] : []));
  const victim = victimOf(view, reachOf(view, null), players);
  return victim === null
    ? null
    : (spec.legal.find((t) => t.kind === 'player' && t.seat === victim) ?? null);
}
