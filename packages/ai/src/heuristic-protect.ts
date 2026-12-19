/**
 * Protection of the HeuristicAgent: spells and abilities that keep a permanent of the agent's from an opponent's
 * spell or ability. "Target permanent you control gains hexproof and indestructible until end of turn",
 * "Permanents you control gain hexproof and indestructible until end of turn", a modal instant with such a mode
 * ("Choose one — Target creature gains indestructible ...; or destroy ..."), "Any number of target nonland
 * permanents you control phase out", and an activated ability such as "Sacrifice this creature: Creatures you
 * control gain indestructible until end of turn".
 *
 * WHAT: a spell is read from its text (`protectsItsTarget`: a protective keyword, regeneration or phasing out, and
 * nothing that hurts), a modal one from the text of each mode; an activated ability, and the opponent's object on
 * the stack, from the engine's parsed abilities (`shieldsOwn` and `wipesCreatures` of `heuristic-card-traits.ts`).
 *
 * WHEN: in response to an opponent's spell or ability on the stack that names a permanent of the agent's as a
 * target, or that destroys, exiles, damages or shrinks every creature of a filter that is not only its
 * controller's own (a board wipe) while the agent's creatures are worth `protection.saveValue` together. Each
 * protection play is made on the sample, and the stack resolves; the best is made when it beats passing by
 * `protection.margin`, so it is valued by what it keeps: a wipe that misses the agent's creatures, or a shield
 * that cannot stop it, gains nothing, and the card is kept.
 *
 * WHO: `protectedTarget` picks the permanent to protect: one that an opponent's object on the stack names,
 * the commander first, then the most valuable; with no threat, the most valuable permanent that is not a
 * land. A land is the choice only when it is all that is legal. A slot of several targets takes every permanent
 * of the agent's that is named, else every creature of its (a wipe). A modal spell cast in response takes the
 * modes that protect (`protectionModes`).
 *
 * The numbers named `protection.*` are fields of `AgentWeights` (`weights.ts`).
 */
import type {
  Action,
  ChooseModesDecision,
  ChosenTarget,
  GameState,
  GameView,
  ObjectView,
  PayManaDecision,
  PriorityDecision,
  TargetsDecision,
} from '@commander-arena/engine';
import { printedFaceOf } from '@commander-arena/engine';
import { helpsItsTarget, hurtsItsTarget } from './casual-helpful';
import { chooseModesAnswer, isModalText, modeLines } from './casual-modes';
import { type Play, spendOf } from './casual-priority';
import { findObject, isCreature, isLand, withoutReminder } from './casual-view';
import { commanderFactor, lossValue } from './evaluate';
import type { Think } from './heuristic-budget';
import { shieldsOwn, wipesCreatures } from './heuristic-card-traits';
import { type Answer, scoreCast } from './heuristic-delta';
import { canPayAll, costSymbols, type Unit, unitsOf } from './heuristic-mana';
import { definitionOf } from './heuristic-profile';
import type { AgentWeights } from './weights';

const PROTECTS = /hexproof|indestructible|shroud|protection from|regenerat|phases? out/i;
/** Protection that `helpsItsTarget` does not read and that hurts nothing: regeneration (CR 701.19), phasing out (CR 702.26). */
const SHIELDS = /\bregenerate\b|\bphases? out\b/i;
/** A mode that counters a spell or an ability: such a spell is the counterspell rule's (`heuristic-main.ts`). */
const COUNTERS = /\bcounter target\b/i;

/** Whether a text (a spell's, or one mode's) protects what it names: a protective keyword, regeneration or phasing out, and no harm. */
export function protectsItsTarget(text: string): boolean {
  const plain = withoutReminder(text);
  if (!PROTECTS.test(plain)) return false;
  return helpsItsTarget(text) || (SHIELDS.test(plain) && !hurtsItsTarget(text));
}

const isSpell = (o: ObjectView): boolean =>
  o.types.includes('instant') || o.types.includes('sorcery');

/** An instant that protects its target, or a modal one with a mode that does. */
export const isProtectionSpell = (o: ObjectView): boolean =>
  isSpell(o) &&
  (protectsItsTarget(o.oracleText) ||
    (isModalText(o.oracleText) && modeLines(o.oracleText).some(protectsItsTarget)));

const byId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** What losing the permanent costs: a creature's `lossValue`; another permanent's flat value, a commander's times `commanderFactor`. */
const worthOf = (o: ObjectView, weights: AgentWeights): number =>
  isCreature(o)
    ? lossValue({ ...o, power: o.power ?? 0, toughness: o.toughness ?? 0 }, weights)
    : weights.protection.permanentValue * commanderFactor(o);

/** The permanents of the agent's that an opponent's object on the stack names as a target. */
export function threatened(view: GameView): ObjectView[] {
  const ids = new Set<string>();
  for (const o of view.stack) {
    if (o.controller === view.viewer) continue;
    for (const t of o.targets) if (t.kind === 'object') ids.add(t.id);
  }
  return view.battlefield.filter((o) => o.controller === view.viewer && ids.has(o.id));
}

/** What resolves of an object on the stack, from the engine's parsed abilities: an ability's own, a spell's face (read on the sample). */
function partOf(o: ObjectView, sample: GameState) {
  if (o.ability !== undefined) return o.ability;
  const obj = sample.objects[o.id];
  const card = obj?.card;
  const def = card === undefined || card === null ? undefined : definitionOf(sample, card);
  // CR 702.102d: a fused split spell resolves as both halves, the left one first.
  if (obj?.fused === true && def !== undefined) return printedFaceOf(def, obj)?.spell ?? null;
  return def?.faces[o.face ?? 0]?.spell ?? null;
}

/** Whether an opponent's spell or ability on the stack is a board wipe (`wipesCreatures`, its chosen modes only). */
export function wipeOnStack(view: GameView, sample: GameState): boolean {
  return view.stack.some((o) => {
    if (o.controller === view.viewer) return false;
    const part = partOf(o, sample);
    return part !== null && wipesCreatures(part, o.modes);
  });
}

/** What the agent's creatures are worth together: what a wipe of every creature would take. */
const boardWorth = (view: GameView, weights: AgentWeights): number =>
  view.battlefield
    .filter((o) => o.controller === view.viewer && isCreature(o))
    .reduce((sum, o) => sum + worthOf(o, weights), 0);

/** The permanent among `legal` that a protection spell goes on, or null when none of them is the agent's. */
export function protectedTarget(
  view: GameView,
  legal: readonly ChosenTarget[],
  weights: AgentWeights,
): ChosenTarget | null {
  const mine = legal.flatMap((t) => {
    const o = t.kind === 'object' ? findObject(view, t.id) : undefined;
    return o !== undefined && o.controller === view.viewer ? [{ t, o }] : [];
  });
  const threats = new Set(threatened(view).map((o) => o.id));
  const rank = (x: { o: ObjectView }): number =>
    (threats.has(x.o.id) ? 1000 : 0) + (isLand(x.o) ? -100 : 0) + worthOf(x.o, weights);
  const best = [...mine].sort((a, b) => rank(b) - rank(a) || byId(a.o.id, b.o.id))[0];
  return best?.t ?? null;
}

/**
 * The targets of a protection spell that the agent's one-target choice does not make: the slots of a modal spell's
 * protect modes, and a slot of several targets. A slot of several takes every permanent of the agent's that an
 * opponent's object names, else every creature of the agent's (a wipe); a slot of one takes `protectedTarget`'s.
 * Null when the decision is not for one.
 */
export function protectionTargets(
  view: GameView,
  d: TargetsDecision,
  weights: AgentWeights,
): ChosenTarget[] | null {
  if (d.forTrigger === true || d.forCopy === true || d.forChange === true) return null;
  const source = findObject(view, d.source);
  if (source === undefined || source.controller !== view.viewer || !isSpell(source)) return null;
  if (d.specs.some((s) => s.mode !== undefined)) {
    const texts = source.modeTexts ?? [];
    if (!d.specs.every((s) => s.mode !== undefined && protectsItsTarget(texts[s.mode] ?? ''))) {
      return null;
    }
  } else if (!protectsItsTarget(source.oracleText) || d.specs.every((s) => s.max <= 1)) {
    return null;
  }
  const threats = new Set(threatened(view).map((o) => o.id));
  const out: ChosenTarget[] = [];
  for (const slot of d.specs) {
    const mine = slot.legal.flatMap((t) => {
      const o = t.kind === 'object' ? findObject(view, t.id) : undefined;
      return o !== undefined && o.controller === view.viewer ? [{ t, o }] : [];
    });
    const named = mine.filter((x) => threats.has(x.o.id));
    const many = (named.length > 0 ? named : mine.filter((x) => isCreature(x.o))).map((x) => x.t);
    const one = protectedTarget(view, slot.legal, weights);
    const picked =
      slot.max > 1 && many.length > 0 ? many.slice(0, slot.max) : one === null ? [] : [one];
    if (picked.length < slot.min) return null;
    out.push(...picked);
  }
  return out;
}

/**
 * The modes of a modal protection spell of the agent's cast while an opponent's object is on the stack: the best
 * set (`chooseModesAnswer`) among those whose every mode protects. Null when the decision is not for one (no
 * opponent's object on the stack, a mode that counters, no such set).
 */
export function protectionModes(view: GameView, d: ChooseModesDecision): Action | null {
  if (d.purpose !== 'spell' || d.forTrigger === true) return null;
  const source = findObject(view, d.source);
  if (source === undefined || source.controller !== view.viewer || !isSpell(source)) return null;
  if (!view.stack.some((o) => o.controller !== view.viewer)) return null;
  if (d.modes.some((m) => COUNTERS.test(m.text))) return null;
  const protects = (i: number): boolean =>
    protectsItsTarget(d.modes.find((m) => m.index === i)?.text ?? '');
  const sets = d.sets.filter((s) => s.length > 0 && s.every(protects));
  return sets.length === 0 ? null : chooseModesAnswer(view, { ...d, sets });
}

/** The most protection spells, and the most protective abilities, tried on the sample. */
const MAX_SPELLS = 3;
const MAX_ABILITIES = 2;

/** The activations the engine lists now of the agent's permanents whose ability protects its own (`shieldsOwn`). */
function shieldActivations(view: GameView, d: PriorityDecision): Action[] {
  return d.options
    .flatMap((o) => {
      if (o.kind !== 'activate') return [];
      const source = view.battlefield.find((p) => p.id === o.object);
      if (source === undefined || source.controller !== view.viewer) return [];
      const ability = source.activated?.find((x) => x.abilityIndex === o.abilityIndex)?.ability;
      return ability !== undefined && shieldsOwn(ability)
        ? [{ kind: 'activate' as const, object: o.object, abilityIndex: o.abilityIndex }]
        : [];
    })
    .slice(0, MAX_ABILITIES);
}

/** A protection play and what it answers: a target named (`protect-threatened`) or a wipe (`protect-wipe`). */
export interface ProtectionChoice {
  readonly action: Action;
  readonly reason: 'protect-threatened' | 'protect-wipe';
}

/** The protection play to make in response to the opponent's object on top of the stack, or null. */
export function protectionPlay(
  view: GameView,
  d: PriorityDecision,
  plays: readonly Play[],
  think: Think,
  answer: Answer,
  castAction: (p: Play) => Action,
): ProtectionChoice | null {
  const top = view.stack[view.stack.length - 1];
  if (top === undefined || top.controller === view.viewer) return null;
  const spells = plays
    .filter((p) => isProtectionSpell(p.obj))
    .sort((a, b) => (a.obj.manaCost?.length ?? 0) - (b.obj.manaCost?.length ?? 0))
    .slice(0, MAX_SPELLS)
    .map(castAction);
  const candidates: Action[] = [...spells, ...shieldActivations(view, d)];
  if (candidates.length === 0) return null;
  const named = threatened(view).length > 0;
  if (!named && boardWorth(view, think.weights) < think.weights.protection.saveValue) return null;
  const sample = think.sample();
  if (sample === undefined || sample.pending?.kind !== 'priority') return null;
  if (!named && !wipeOnStack(view, sample)) return null;
  const search = think.budget.search();
  const base = scoreCast(sample, view.viewer, null, answer, think);
  if (base === null) return null;
  let best: { action: Action; score: number } | undefined;
  for (const [i, action] of candidates.entries()) {
    if (search.expired(i + 1) !== null) break;
    const score = scoreCast(sample, view.viewer, action, answer, think);
    if (
      score !== null &&
      score > base + think.weights.protection.margin &&
      (best === undefined || score > best.score)
    ) {
      best = { action, score };
    }
  }
  return best === undefined
    ? null
    : { action: best.action, reason: named ? 'protect-threatened' : 'protect-wipe' };
}

/** The text of a mana source that the estimate of `unitsOf` does not read (a restriction, a cost, damage). */
const RESTRICTED = /spend this mana only|damage|\blife\b|sacrifice|unless/i;
/** The most mana sources the payment that holds mana open searches among (2^n subsets). */
const MAX_SOURCES = 10;

/**
 * Whether the agent has a permanent worth holding protection mana for: one whose loss costs `protection.saveValue` or
 * more (`worthOf`: a commander counts what it costs to cast again, not more for being one alone).
 */
export const hasPermanentWorthSaving = (view: GameView, weights: AgentWeights): boolean =>
  view.battlefield.some(
    (o) =>
      o.controller === view.viewer &&
      (isCreature(o) || o.isCommander) &&
      worthOf(o, weights) >= weights.protection.saveValue,
  );

/**
 * The mana symbols to hold open this turn for a protection spell of the hand, or null: the cheapest
 * protection play, when a permanent worth saving is on the battlefield. The caller keeps the hold only when
 * it costs no mana the turn would otherwise spend (the set it chooses with the hold uses as much).
 */
export function protectionReserve(
  view: GameView,
  plays: readonly Play[],
  weights: AgentWeights,
): readonly string[] | null {
  if (!hasPermanentWorthSaving(view, weights)) return null;
  const cheapest = plays
    .filter((p) => isProtectionSpell(p.obj) && p.free !== true && p.alt === undefined)
    .sort((a, b) => spendOf(a) - spendOf(b) || byId(a.obj.id, b.obj.id))[0];
  return cheapest === undefined ? null : costSymbols(cheapest.obj, spendOf(cheapest));
}

/**
 * Pays `d` by hand with the fewest plain mana sources that pay it and leave the others able to pay `hold`,
 * or null when no such choice exists (the caller then pays automatically). A plain source is a permanent
 * with one mana ability and no choice to make (a basic land, a mana rock); the automatic payment taps any
 * source, so the land a protection spell needs could be the one it taps.
 */
export function payHolding(
  view: GameView,
  d: PayManaDecision,
  hold: readonly string[],
): Action | null {
  if (d.purpose !== undefined) return null;
  const count = new Map<string, number>();
  for (const s of d.manaSources) count.set(s.object, (count.get(s.object) ?? 0) + 1);
  const plain: { source: PayManaDecision['manaSources'][number]; units: Unit[] }[] = [];
  const others: Unit[] = [];
  for (const source of d.manaSources) {
    const o = view.battlefield.find((x) => x.id === source.object);
    // A source with a restriction on its mana or a cost beyond tapping is left to the automatic payment: the estimate of
    // `unitsOf` does not read it (a "Spend this mana only to cast ..." source paid a cost it cannot pay).
    if (o !== undefined && RESTRICTED.test(o.oracleText)) continue;
    // The colours the engine offers for a source with a choice are what it can make now: "one mana of any color that a
    // land an opponent controls could produce" (Exotic Orchard) is not every colour, as its text reads to `unitsOf`.
    const units =
      o === undefined
        ? []
        : source.colors !== undefined && source.colors.length > 0
          ? [source.colors as Unit]
          : unitsOf(o);
    const simple =
      source.colors === undefined &&
      source.combinations === undefined &&
      source.extraColors === undefined &&
      source.sacrifices === undefined &&
      source.tappables === undefined &&
      count.get(source.object) === 1 &&
      units.length > 0;
    if (simple) plain.push({ source, units });
    else others.push(...units);
  }
  if (plain.length === 0 || plain.length > MAX_SOURCES) return null;
  const masks = Array.from({ length: 1 << plain.length }, (_, m) => m)
    .filter((m) => m > 0)
    .sort((a, b) => bits(a) - bits(b) || a - b);
  for (const mask of masks) {
    const taken = plain.filter((_, i) => (mask & (1 << i)) !== 0);
    const left = plain.filter((_, i) => (mask & (1 << i)) === 0);
    if (
      !canPayAll(
        [d.totalCost],
        taken.flatMap((t) => t.units),
      )
    )
      continue;
    if (!canPayAll([hold], [...left.flatMap((t) => t.units), ...others])) continue;
    return {
      kind: 'payManual',
      taps: taken.map((t) => ({ object: t.source.object, abilityIndex: t.source.abilityIndex })),
    };
  }
  return null;
}

const bits = (n: number): number => {
  let c = 0;
  for (let x = n; x > 0; x >>= 1) c += x & 1;
  return c;
};
