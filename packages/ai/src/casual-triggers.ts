/**
 * CasualAgent and the targets of triggered abilities (CR 603.3d): "When this enters, destroy target
 * creature an opponent controls", "Whenever this attacks, put a +1/+1 counter on target creature
 * you control". The agent chooses as the ability goes on the stack, so it reads what the ability
 * does from its own text, which the view carries for an ability on the stack (`ObjectView.ability`),
 * not from the source card's Oracle text (a card may have several abilities).
 *
 * Each target slot gets a stance from the first effect that uses it:
 * - harm (the default): destroy, exile, damage, tap, bounce, lose life, discard, a shrink, "loses
 *   all abilities". It goes on the opponent's best thing, a creature the damage kills first.
 * - help: counters, a pump or keyword gain, untap, life gain, draw, attaching, putting a card onto
 *   the battlefield. It goes on the agent's own best creature (a tapped one for untap).
 * - regain: a card returned from a graveyard to its owner's hand. It is the agent's own best card, by what it can cast.
 * When only the wrong side is legal for a slot that must be filled, the agent does the least harm:
 * its own weakest permanent for a harmful ability, the opponent's weakest for a helpful one. A slot
 * that may stay empty ("up to one") is left empty rather than aimed at the wrong side.
 */
import {
  baseSpecId,
  type ChosenTarget,
  type Effect,
  type GameView,
  type ObjectView,
  type PtAmount,
  type StackAbility,
  type TargetsDecision,
} from '@commander-arena/engine';
import { findObject, isCreature, manaValueOf, powerOf, toughnessOf } from './casual-view';
import { hasAllItsLands, landsInPlay, onlyALand } from './spare-lands';

type Stance = 'help' | 'harm';

export interface SlotPlan {
  readonly stance: Stance;
  /** The damage a `dealDamage` effect deals to this slot, when it is a number. */
  readonly damage: number | null;
  /** True for "untap target ...": a tapped permanent is the one to help. */
  readonly untap: boolean;
  /**
   * D-270: a slot of targets on the battlefield and in graveyards that an `exile` uses ("up to three other target creatures from the battlefield and/or creature cards
   * from graveyards"): a card of a graveyard is left alone, because the exile is undone when the permanent leaves (the card then goes to its owner's hand, which a card
   * the opponent had lost for good would not have). Only the permanents of the battlefield are aimed at.
   */
  readonly battlefieldOnly?: true;
  /**
   * D-350: the slot is the card a `castCard` effect lets the agent cast ("you may cast target instant or sorcery card from a graveyard"), from any graveyard: the card
   * with the highest mana value that the agent has the mana to cast is the best one, whoever owns it; a card it could not pay for is the last resort (the engine does not
   * even ask about it).
   */
  readonly cast?: true;
  /** "Tap target creature": a creature that is tapped already is the last one to aim at, since tapping it does nothing. */
  readonly tap?: true;
  /** The effect returns the target to its owner's hand: from a graveyard that is a gain for the owner, from the battlefield a loss. */
  readonly regain?: true;
  /** "... without paying its mana cost" (`castCard.free`): the card is cast for nothing, so the mana at hand is no limit, and the dearest card is the best. */
  readonly free?: true;
}

/**
 * The activated ability on the stack that this targets decision is for, when it is one (a planeswalker's "+1: Put a +1/+1 counter on up to one target creature"):
 * what its own text does decides, like a trigger, not the opponent-first default that suits removal.
 */
export function activatedAbilityOf(view: GameView, d: TargetsDecision): StackAbility | undefined {
  if (d.forTrigger === true) return undefined;
  const ability = findObject(view, d.source)?.ability;
  return ability?.kind === 'activated' ? ability : undefined;
}

/** The triggered ability on the stack that this targets decision is for, when it is one. */
export function triggeredAbilityOf(view: GameView, d: TargetsDecision): StackAbility | undefined {
  if (d.forTrigger !== true) return undefined;
  const ability = findObject(view, d.source)?.ability;
  return ability?.kind === 'triggered' ? ability : undefined;
}

/**
 * Whether a power or toughness amount takes away (D-115): a negative number, or a negative multiple
 * ("-X/-X"). A count or an X adds.
 */
const shrinks = (amount: PtAmount): boolean =>
  typeof amount === 'number' ? amount < 0 : amount.kind === 'times' && amount.factor < 0;

const isTarget = (sel: unknown, id: string): boolean =>
  typeof sel === 'object' && sel !== null && 'kind' in sel && sel.kind === 'target' && 'id' in sel
    ? sel.id === id
    : false;

/** The plan for slot `id` from the first effect that names it; null if no effect does. */
export function planFor(effect: Effect, id: string): SlotPlan | null {
  const harm = (damage: number | null = null): SlotPlan => ({
    stance: 'harm',
    damage,
    untap: false,
  });
  const help = (untap = false): SlotPlan => ({ stance: 'help', damage: null, untap });
  switch (effect.kind) {
    case 'sequence':
      for (const e of effect.effects) {
        const plan = planFor(e, id);
        if (plan !== null) return plan;
      }
      return null;
    case 'conditional':
      return planFor(effect.effect, id) ?? (effect.else ? planFor(effect.else, id) : null);
    case 'dealDamage':
      return isTarget(effect.to, id)
        ? harm(typeof effect.amount === 'number' ? effect.amount : null)
        : null;
    case 'tap':
      return isTarget(effect.objects, id) ? { ...harm(), tap: true } : null;
    case 'destroy':
    case 'exile':
    case 'counter':
    case 'loseAllAbilities':
    case 'setPt':
    case 'setTypes':
    case 'setColors':
      return isTarget(effect.objects, id) ? harm() : null;
    case 'loseLife':
    case 'discard':
      return isTarget(effect.player, id) ? harm() : null;
    case 'gainLife':
    case 'draw':
    // CR 122.1i, 728.1 (Survivor's Med Kit): losing every rad counter is for the player who has them, which the agent aims at itself.
    case 'removeAllRadCounters':
      return isTarget(effect.player, id) ? help() : null;
    // Rad counters mill a player and cost them life, so they are given to an opponent.
    case 'gainRad':
      return isTarget(effect.player, id) ? harm() : null;
    case 'untap':
      return isTarget(effect.objects, id) ? help(true) : null;
    case 'adaptAsThoughFresh':
      return isTarget(effect.objects, id) ? help() : null;
    case 'restrict':
      // "Can't be blocked" is good for its creature; "can't block" and "attacks if able" are not.
      return isTarget(effect.objects, id)
        ? effect.restriction === 'cantBeBlocked'
          ? help()
          : harm()
        : null;
    case 'grantKeyword':
    case 'transform':
    case 'flip':
    case 'becomeCopy':
      return isTarget(effect.objects, id) ? help() : null;
    case 'addCounters':
      return isTarget(effect.objects, id) ? (effect.counter === '-1/-1' ? harm() : help()) : null;
    // Resourceful Defense, Rikku, Together Forever: counters moved onto a permanent, "can't be blocked by creatures your opponents control" and a creature that comes back to hand when it dies
    // are all for the controller's own permanents.
    case 'putCountersOf':
      return isTarget(effect.to, id) ? help() : null;
    case 'cantBeBlockedByPlayer':
    case 'delayedDies':
    // Okoye, Mighty and Adored: the creature chosen for "whenever that creature attacks the monarch this turn" is the controller's own gain.
    case 'delayedAttacksPlayerWith':
      return isTarget(effect.objects, id) ? help() : null;
    case 'modifyPt':
      return isTarget(effect.objects, id)
        ? !shrinks(effect.power) && !shrinks(effect.toughness)
          ? help()
          : harm()
        : null;
    case 'moveToZone':
      // A card put onto the battlefield is a gain (a creature from a graveyard); the other moves
      // take something away from whoever has it, except a card a graveyard gives back to the hand.
      if (!isTarget(effect.objects, id)) return null;
      if (effect.to === 'hand') return { ...harm(), regain: true };
      return effect.to === 'battlefield' ? help() : harm();
    case 'attach':
    case 'attachChosen':
      return isTarget(effect.to, id) ? help() : null;
    case 'unattach':
      return null;
    case 'castCard':
      // The mana is read from the view where the slot is scored (`manaAvailable`), as the ability goes on the stack.
      return isTarget(effect.object, id)
        ? {
            stance: 'help',
            damage: null,
            untap: false,
            cast: true,
            ...(effect.free === true ? { free: true as const } : {}),
          }
        : null;
    default:
      return null;
  }
}

/** How much the agent wants to choose `t` for a slot with this plan; below 0 means "avoid". */
function score(view: GameView, t: ChosenTarget, plan: SlotPlan): number {
  if (plan.cast !== undefined) return scoreCast(view, t, plan.free === true);
  const wantsOpponent = plan.stance === 'harm';
  if (t.kind === 'player') return (t.seat !== view.viewer) === wantsOpponent ? 3 : -1;
  const o = findObject(view, t.id);
  if (o === undefined) return -1;
  if (plan.battlefieldOnly === true && !view.battlefield.some((b) => b.id === t.id)) return -1;
  if (plan.regain === true && o.zone === 'graveyard') {
    return o.owner === view.viewer ? regainValue(view, o) : -1;
  }
  const theirs = o.controller !== view.viewer;
  if (theirs !== wantsOpponent) {
    // The wrong side: the least valuable permanent does the least harm.
    return -1 - powerOf(o) / 100;
  }
  if (!isCreature(o)) return 2;
  const value = 4 + powerOf(o) / 100;
  if (plan.stance === 'harm' && plan.damage !== null) {
    // Damage is worth aiming at a creature only if it kills it; otherwise the player takes it.
    return toughnessOf(o) - o.damage <= plan.damage ? value + 10 : 2;
  }
  // Tapping a tapped creature does nothing: any untapped one comes first (the biggest of them).
  if (plan.tap === true && o.tapped) return 1 + powerOf(o) / 100;
  return plan.untap && o.tapped ? value + 5 : value;
}

/**
 * What a card of the agent's graveyard is worth back in its hand: more the more mana it costs, while the lands in play (and
 * `WITHIN_REACH` more) cast it; a card out of reach, or a land with all the lands the agent needs, least.
 */
function regainValue(view: GameView, o: ObjectView): number {
  if (onlyALand(o) && hasAllItsLands(view)) return 0;
  const cost = manaValueOf(o);
  return cost > landsInPlay(view) + WITHIN_REACH ? 1 : 2 + cost / 100;
}

/** The land drops a returned card may wait for. */
const WITHIN_REACH = 1;

/** The mana the agent has now: its untapped lands and the mana in its pool (a count, the colors of the card are not read: the engine asks only about a card it could pay for). */
function manaAvailable(view: GameView): number {
  const pool = view.seats.find((s) => s.id === view.viewer)?.manaPool.length ?? 0;
  const lands = view.battlefield.filter(
    (o) => o.controller === view.viewer && o.types.includes('land') && !o.tapped,
  ).length;
  return pool + lands;
}

/** D-350: the card to cast from a graveyard: the most expensive one that fits the mana at hand scores highest (whoever owns it); one that does not fit scores 0. */
function scoreCast(view: GameView, t: ChosenTarget, free: boolean): number {
  if (t.kind !== 'object') return -1;
  const o = findObject(view, t.id);
  if (o === undefined) return -1;
  const value = manaValueOf(o);
  return free || value <= manaAvailable(view) ? 1 + value / 100 : 0;
}

/**
 * The targets of one slot for a plan: each gets between the slot's minimum and maximum of its legal targets,
 * none twice, the best-scored first. Stable sort: equal scores keep the engine's order, so "first legal" is
 * the fallback.
 */
export function chooseSlot(
  view: GameView,
  slot: TargetsDecision['specs'][number],
  plan: SlotPlan,
): ChosenTarget[] {
  const ranked = slot.legal
    .map((t, index) => ({ t, index, score: score(view, t, plan) }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  // D-149, CR 601.2c: "for each opponent" takes at most one target of each controller, the best-scored first.
  const seen = new Set<unknown>();
  const pool =
    slot.onePerGroup === true || slot.differentManaValues === true
      ? ranked.filter((r) => {
          // Agadeem's Awakening (CR 601.2c): one target of each mana value; otherwise one of each controller.
          const group =
            r.t.kind !== 'object'
              ? undefined
              : slot.differentManaValues === true
                ? r.t.manaValue
                : r.t.group;
          if (group === undefined) return true;
          if (seen.has(group)) return false;
          seen.add(group);
          return true;
        })
      : ranked;
  if (slot.sameGroup === true) {
    // CR 115.1, 404.1 ("from a single graveyard"): the cards of the best-scored card's graveyard only.
    const first = ranked[0];
    const group = first?.t.kind === 'object' ? first.t.group : undefined;
    const same = ranked.filter((r) => r.t.kind === 'object' && r.t.group === group);
    const n = Math.min(
      slot.max,
      same.length,
      Math.max(slot.min, same.filter((r) => r.score >= 0).length),
    );
    return same.slice(0, n).map((r) => r.t);
  }
  const wanted = pool.filter((r) => r.score >= 0).length;
  const count = Math.min(slot.max, pool.length, Math.max(slot.min, wanted));
  return pool.slice(0, count).map((r) => r.t);
}

/** The plan a slot gets when no effect names it: harm, the default. */
export const HARM_BY_DEFAULT: SlotPlan = { stance: 'harm', damage: null, untap: false };

/**
 * The targets for every slot of the decision, from the ability's text. Always a legal answer: each
 * slot gets between its minimum and maximum of its legal targets, none twice. A modal ability (D-114)
 * keeps its effects in its modes, whose target ids are unique, so the plan reads them all.
 */
export function chooseTriggerTargets(
  view: GameView,
  d: TargetsDecision,
  ability: StackAbility,
): ChosenTarget[] {
  const effect: Effect = ability.modes
    ? { kind: 'sequence', effects: ability.modes.map((m) => m.effect) }
    : ability.effect;
  return d.specs.flatMap((slot) => {
    // D-344: the slot of a later instance of a repeated mode plans as the slot it repeats.
    const plan = planFor(effect, baseSpecId(slot.specId)) ?? HARM_BY_DEFAULT;
    // D-270: a slot of two zones (the battlefield and graveyards): only the battlefield side is aimed at.
    const crossZone = ability.targets?.some(
      (t) => t.id === baseSpecId(slot.specId) && t.what.kind === 'objectOrGraveyardCard',
    );
    return chooseSlot(view, slot, crossZone === true ? { ...plan, battlefieldOnly: true } : plan);
  });
}
