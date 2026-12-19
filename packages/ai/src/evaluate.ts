/**
 * The board evaluator (M7b, PRIOR_ART 7.2 heuristic 4): a number for how well a seat is doing, read
 * from a `GameView` alone, with every term recorded under a reason label so a test or a log can show
 * why. The shape of the idea (a life curve, clocks, creature values that grow with power, tokens below
 * cards) is common to Magic AIs; the numbers and the code are ours.
 *
 * `evaluate(view, seat)` is the ADVANTAGE of `seat` over the other seats still in the game:
 * strength(seat) minus the sum of strength(opponent). Every term of the seat counts as it is; every
 * term of an opponent counts negated. In a two-seat game (only there) that makes it antisymmetric:
 * `evaluate(v, a).score === -evaluate(v, b).score` for the same view, so a search can maximise for one
 * seat and minimise for the other with one function. It uses public data only (the view lists
 * `handCount` for every seat), so the opponent's hidden hand is a count, never a guess.
 *
 * Every tunable number is a field of `AgentWeights` (`weights.ts`, group `evaluator`); `evaluate` and the
 * creature functions take the weights as their last argument, `DEFAULT_WEIGHTS` when it is left out.
 *
 * Units: one point is roughly one early life point; a vanilla 3/3 is worth about 5.5.
 *
 * - Life: concave, `lifeCap * (1 - e^(-life / lifeTau))`. More life never scores lower, and each extra
 *   point is worth less as life grows (the first point is worth 2, the 41st about 0.2). The curve is
 *   scaled for 40 starting life. It is also strictly increasing below zero, so a seat at -3 is worse
 *   than one at 0.
 * - Commander damage (CR 704.6c): the clock of the worst single commander, `commanderClock * (d / 21)^2`,
 *   so it costs little early and a lot near 21. From 70% of the way it is labelled "danger". 21 is a loss.
 * - Poison (CR 704.5c): the same shape toward 10.
 * - A seat that has lost scores `LOSS` less, and its opponent `LOSS` more.
 * - Creatures: a body term from power and toughness (damage marked counts against toughness) plus one
 *   term per valued keyword. Toughness past `toughnessKnee` is worth only `toughnessPast` a point: past what
 *   blocking and surviving need it does little (unless the creature assigns combat damage by its toughness).
 *   Evasion and combat keywords grow with power; deathtouch, hexproof and indestructible are mostly flat.
 *   Tokens are worth `tokenFactor` of the same card, a tapped creature `tappedFactor` and a summoning-sick
 *   one `sickFactor` (the factors multiply). A commander's body counts like any other's on the board; what LOSING
 *   one costs is more (`lossValue`).
 * - Other permanents (not lands, not creatures) a flat point each (half for tokens), plus loyalty.
 * - Pressure (M7c): `pressure * min(1, P / L)` where P is the power the seat's creatures could put on the
 *   weakest opponent in one turn (every creature with power and without defender) and L that opponent's life.
 *   It is what makes damage worth more as it brings a lethal clock closer: with a concave life curve alone a
 *   big board would see no point in attacking a player at 40 life.
 * - Cards in hand a small bonus, lands (mana development) a bonus that flattens past eight. Only a land that
 *   makes mana (the view's `landMana`) is mana development: a land that makes none (a fetch land before it is
 *   sacrificed, issue 624) is worth `manalessLand`, so fetching a land with it scores the land it finds.
 *
 * Not valued: abilities beyond the keyword list, the graveyard and library, the stack, and a creature's
 * restrictions (defender, cannot block). Those need the text of the card, which the evaluator does not read.
 *
 * What a board cannot show: `selectionValue` is the worth of a scry or surveil of the agent's own library (CR 701.22,
 * 701.25), read from the parsed effect of an ability, not from a view: it changes only the order of the library,
 * which no view lists. The searches that score an activation (`heuristic-activations.ts`, `heuristic-sacrifice.ts`)
 * add it to what the board gains.
 */
import { type GameView, manaValue, type ObjectView, type SeatId } from '@commander-arena/engine';
import { COMMANDER_LETHAL, commanderClock, POISON_LETHAL } from './clocks';
import { blendShare, threatScores, threatShares } from './threat-score';
import { type AgentWeights, DEFAULT_WEIGHTS, type EvaluatorWeights } from './weights';

export { COMMANDER_LETHAL, commanderClock, POISON_LETHAL } from './clocks';

export interface ScoreTerm {
  /** Whose board the term is about. The value already carries the sign for the evaluated seat. */
  readonly seat: SeatId;
  /** Why the term is there, e.g. "life 31" or "keyword flying: Serra Angel". */
  readonly reason: string;
  /** Its contribution to the score: own terms as computed, opponents' terms negated. */
  readonly value: number;
}

export interface Evaluation {
  readonly score: number;
  readonly terms: readonly ScoreTerm[];
}

/** What losing the game is worth (a seat that has lost, or a clock that has run out). */
export const LOSS = 1000;
/** CR 402.2: the maximum hand size, past which a card in hand is worth only `handExtra`. */
const HAND_FULL = 7;
/** The fraction of a clock from which it is labelled danger (a label only, not a score). */
const DANGER_FRACTION = 0.7;

/** CR 119 (life): the value of a life total. Concave and increasing everywhere. */
export function lifeValue(life: number, weights: AgentWeights = DEFAULT_WEIGHTS): number {
  const w = weights.evaluator;
  return w.lifeCap * (1 - Math.exp(-life / w.lifeTau));
}

/** The keywords the evaluator values (the engine lists them by these names on `ObjectView.keywords`). */
export const VALUED_KEYWORDS: readonly string[] = Object.keys(DEFAULT_WEIGHTS.evaluator.keywords);

const isCreature = (o: ObjectView): boolean => o.types.includes('creature');
const isLand = (o: ObjectView): boolean => o.types.includes('land');

/**
 * The body's worth of a creature's toughness left: `bodyToughness` a point up to `toughnessKnee`, `toughnessPast` a
 * point past it, so toughness beyond what blocking and surviving need adds little. A creature that assigns combat damage
 * equal to its toughness (CR 510.1a, the view's `assignsDamageByToughness`) uses all of it to attack, so every point is
 * worth `bodyToughness`.
 */
function toughnessWorth(o: ObjectView, toughness: number, w: EvaluatorWeights): number {
  if (o.restrictions?.includes('assignsDamageByToughness') === true) {
    return w.bodyToughness * toughness;
  }
  const knee = Math.max(w.toughnessKnee, 0);
  return (
    w.bodyToughness * Math.min(toughness, knee) + w.toughnessPast * Math.max(toughness - knee, 0)
  );
}

const readiness = (o: ObjectView, w: EvaluatorWeights): number =>
  (o.isToken ? w.tokenFactor : 1) *
  (o.tapped ? w.tappedFactor : 1) *
  (o.summoningSick ? w.sickFactor : 1);

/**
 * The terms of one creature: its body and each valued keyword, every one scaled by the creature's
 * readiness. Each reason names the creature.
 */
export function creatureTerms(
  o: ObjectView,
  weights: AgentWeights = DEFAULT_WEIGHTS,
): { reason: string; value: number }[] {
  const w = weights.evaluator;
  const power = Math.max(o.power ?? 0, 0);
  const toughness = Math.max((o.toughness ?? 0) - o.damage, 0);
  const factor = readiness(o, w);
  const label = `${o.name}${o.isToken ? ' (token)' : ''}`;
  const terms = [
    {
      reason: `creature body ${power}/${toughness}: ${label}`,
      value: (w.bodyBase + w.bodyPower * power + toughnessWorth(o, toughness, w)) * factor,
    },
  ];
  for (const keyword of o.keywords) {
    const k = Object.hasOwn(w.keywords, keyword) ? w.keywords[keyword] : undefined;
    if (k !== undefined) {
      terms.push({
        reason: `keyword ${keyword}: ${label}`,
        value: (k.base + k.power * power + k.toughness * toughness) * factor,
      });
    }
  }
  return terms;
}

/**
 * What losing the creature costs its controller (a removal target, a trade in combat, what protection saves, what a wipe
 * takes): its value, and for a commander that times what its owner pays to cast it again over its own cost
 * (`commanderFactor`), so a 4-drop cast once weighs as a 6-drop and cast twice as an 8-drop (CR 903.8). A commander is
 * not worth more for being one alone: one never cast comes back at no tax. The tax is the price of bringing it back,
 * not what it adds on the board, so the board score and the choice of what to cast read `creatureValue`.
 */
export function lossValue(o: ObjectView, weights: AgentWeights = DEFAULT_WEIGHTS): number {
  return creatureValue(o, weights) * commanderFactor(o);
}

/**
 * What a commander costs its owner to cast again from the command zone over its own cost: (mana value + tax) / mana
 * value, with the tax of its next cast (CR 903.8, `ObjectView.commanderTax`); 1 for any other object and for a
 * commander never cast. A mana value below 1 counts as 1.
 */
export function commanderFactor(o: ObjectView): number {
  const tax = o.isCommander ? (o.commanderTax ?? 0) : 0;
  if (tax <= 0) return 1;
  const value = Math.max(o.manaCost === null ? 0 : manaValue(o.manaCost), 1);
  return (value + tax) / value;
}

/** The value of one creature: the sum of its terms. */
export function creatureValue(o: ObjectView, weights: AgentWeights = DEFAULT_WEIGHTS): number {
  return creatureTerms(o, weights).reduce((sum, t) => sum + t.value, 0);
}

const handValue = (cards: number, w: EvaluatorWeights): number =>
  w.handCard * Math.min(cards, HAND_FULL) + w.handExtra * Math.max(cards - HAND_FULL, 0);

const landValue = (lands: number, w: EvaluatorWeights): number =>
  w.land * Math.min(lands, w.landsFull) + w.landExtra * Math.max(lands - w.landsFull, 0);

/** CR 106.7: a land the view says can produce mana (`landMana` is absent for one that makes none). */
const makesMana = (o: ObjectView): boolean => (o.landMana?.length ?? 0) > 0;

type Node = Readonly<Record<string, unknown>>;

const isNode = (x: unknown): x is Node => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Every node with a string `kind` in `x`, depth first; a token's definition is left out (it is the token's). */
function nodesOf(x: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(x)) {
    for (const y of x) nodesOf(y, out);
  } else if (isNode(x)) {
    if (typeof x.kind === 'string') out.push(x);
    for (const [key, v] of Object.entries(x)) if (key !== 'definition') nodesOf(v, out);
  }
  return out;
}

/**
 * The worth of the scries and surveils of the controller's own library in a parsed effect (CR 701.22 Scry, 701.25
 * Surveil): `scry` for one card looked at, growing with the square root of the count (each further card matters
 * less). Only a fixed count is valued (an X or a count read from the game is not guessed), and only the
 * controller's own library (`player` left out or `you`). The agent does not know its library beyond its own
 * sample, so a look is valued as a modest share of a card drawn (`handCard`), whatever the sample's top cards are.
 */
export function selectionValue(effect: unknown, weights: AgentWeights = DEFAULT_WEIGHTS): number {
  let value = 0;
  for (const n of nodesOf(effect)) {
    if (n.kind !== 'scry' && n.kind !== 'surveil') continue;
    const player = isNode(n.player) ? n.player.kind : 'you';
    if (player !== 'you' || typeof n.count !== 'number' || n.count <= 0) continue;
    value += weights.evaluator.scry * Math.sqrt(n.count);
  }
  return value;
}

/** The terms of one seat's own position, before the sign for the evaluated seat is applied. */
function strengthTerms(
  view: GameView,
  seat: SeatId,
  weights: AgentWeights,
): { reason: string; value: number }[] {
  const w = weights.evaluator;
  const s = view.seats.find((x) => x.id === seat);
  if (s === undefined) return [];
  const terms: { reason: string; value: number }[] = [];
  if (s.hasLost) terms.push({ reason: 'has lost the game', value: -LOSS });
  terms.push({ reason: `life ${s.life}`, value: lifeValue(s.life, weights) });

  const clock = commanderClock(view.commanderDamage, seat);
  if (clock > 0) {
    const fraction = Math.min(clock / COMMANDER_LETHAL, 1);
    const danger = fraction >= DANGER_FRACTION ? ' (danger)' : '';
    terms.push({
      reason: `commander damage ${clock}/${COMMANDER_LETHAL}${danger}`,
      value: -w.commanderClock * fraction ** 2 - (clock >= COMMANDER_LETHAL ? LOSS : 0),
    });
  }
  if (s.poison > 0) {
    const fraction = Math.min(s.poison / POISON_LETHAL, 1);
    const danger = fraction >= DANGER_FRACTION ? ' (danger)' : '';
    terms.push({
      reason: `poison ${s.poison}/${POISON_LETHAL}${danger}`,
      value: -w.poisonClock * fraction ** 2 - (s.poison >= POISON_LETHAL ? LOSS : 0),
    });
  }

  const mine = view.battlefield.filter((o) => o.controller === seat);
  for (const o of mine.filter(isCreature)) terms.push(...creatureTerms(o, weights));
  const rivals = view.seats.filter((x) => x.id !== seat && !x.hasLost);
  if (rivals.length > 0) {
    const weakest = Math.min(...rivals.map((x) => x.life));
    const power = mine
      .filter((o) => isCreature(o) && !o.keywords.includes('defender'))
      .reduce((sum, o) => sum + Math.max(o.power ?? 0, 0), 0);
    if (power > 0) {
      terms.push({
        reason: `pressure ${power} power against ${weakest} life`,
        value: w.pressure * Math.min(1, power / Math.max(weakest, 1)),
      });
    }
  }
  const others = mine.filter((o) => !isCreature(o) && !isLand(o));
  for (const o of others) {
    const loyalty = o.types.includes('planeswalker') ? (o.counters.loyalty ?? 0) : 0;
    terms.push({
      reason: `permanent ${o.name}`,
      value: w.otherPermanent * (o.isToken ? w.otherTokenFactor : 1) + w.loyalty * loyalty,
    });
  }
  const lands = mine.filter(isLand);
  const manaLands = lands.filter(makesMana).length;
  terms.push({ reason: `lands ${manaLands}`, value: landValue(manaLands, w) });
  if (manaLands < lands.length) {
    terms.push({
      reason: `lands without mana ${lands.length - manaLands}`,
      value: w.manalessLand * (lands.length - manaLands),
    });
  }
  terms.push({ reason: `cards in hand ${s.handCount}`, value: handValue(s.handCount, w) });
  return terms;
}

/** The strength of one seat: the sum of its own terms, as `evaluate` counts them for that seat. */
export function strengthOf(
  view: GameView,
  seat: SeatId,
  weights: AgentWeights = DEFAULT_WEIGHTS,
): number {
  return strengthTerms(view, seat, weights).reduce((sum, t) => sum + t.value, 0);
}

/** The threat score of each living opponent of `seat` (`threat-score.ts`). */
export function threatsOf(
  view: GameView,
  seat: SeatId,
  weights: AgentWeights = DEFAULT_WEIGHTS,
): Map<SeatId, number> {
  const strength = new Map(view.seats.map((s) => [s.id, strengthOf(view, s.id, weights)] as const));
  return threatScores(view, seat, strength, weights);
}

/**
 * The advantage of `seat` over every other seat in the view: see the module comment. With two living opponents or more, each opponent's
 * terms are weighted by their threat share (`threat-score.ts`), blended by `threat.boardShare`: the strength of the biggest threat
 * counts more against the seat than the same strength of a weak one. With one opponent every weight is 1.
 */
export function evaluate(
  view: GameView,
  seat: SeatId,
  weights: AgentWeights = DEFAULT_WEIGHTS,
): Evaluation {
  const own = view.seats.map((s) => ({ id: s.id, terms: strengthTerms(view, s.id, weights) }));
  const opponents = view.seats.filter((s) => s.id !== seat && !s.hasLost).length;
  let shares = new Map<SeatId, number>();
  if (opponents >= 2 && weights.threat.boardShare !== 0) {
    const strength = new Map(own.map((o) => [o.id, o.terms.reduce((sum, t) => sum + t.value, 0)]));
    shares = threatShares(threatScores(view, seat, strength, weights), weights);
  }
  const terms: ScoreTerm[] = [];
  for (const s of own) {
    const sign = s.id === seat ? 1 : -blendShare(shares.get(s.id), weights.threat.boardShare);
    for (const t of s.terms) terms.push({ seat: s.id, reason: t.reason, value: sign * t.value });
  }
  return { score: terms.reduce((sum, t) => sum + t.value, 0), terms };
}
