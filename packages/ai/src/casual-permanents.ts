/**
 * CasualAgent choices about permanents and optional abilities: what to sacrifice, in what order
 * triggers go on the stack, and whether to take a "you may". Heuristics, deliberately simple.
 */

import {
  type Action,
  type ChoosePermanentDecision,
  type ConfirmOptionalDecision,
  type Cost,
  distinctAssignments,
  type GameView,
  manaValue,
  type ObjectId,
  type ObjectView,
  type OrderTriggersDecision,
} from '@commander-arena/engine';
import { answerAttachToEntered } from './casual-attachments';
import { LAND_TARGET } from './casual-choices';
import { answerGiveControl } from './casual-give-control';
import { answerGraft } from './casual-graft';
import { answerTakeExiled } from './casual-library-exile';
import { answerHarmTarget } from './casual-may-target';
import { answerPairReturn } from './casual-pair';
import { answerDelayedMay } from './casual-soulbond';
import {
  effectiveCost,
  findObject,
  fixedLifeOf,
  isCreature,
  isLand,
  manaValueOf,
  ownHand,
  ownLife,
  powerOf,
  toughnessOf,
} from './casual-view';

/** How many lands the agent controls beyond what its hand can use (0 or less when it has none to spare). */
export function surplusLands(view: GameView): number {
  const lands = view.battlefield.filter((p) => p.controller === view.viewer && isLand(p)).length;
  const wanted = Math.max(
    LAND_TARGET,
    ...ownHand(view).map((card) => (isLand(card) ? 0 : manaValueOf(card))),
  );
  return lands - wanted;
}

/**
 * How much the agent wants to keep a permanent; the lowest is sacrificed first. Tokens and
 * Treasures go first (a Treasure is worth one mana, a token no card), then lands the agent does
 * not need, then the lowest mana value, counting what the permanent has grown.
 */
export function permanentValue(view: GameView, o: ObjectView): number {
  if (o.isToken) {
    // A Treasure (an artifact token, no power) is the cheapest thing to give up.
    return isCreature(o) ? 1 + powerOf(o) / 100 : 0;
  }
  if (isLand(o)) {
    // A land beyond what the hand can use is surplus; any other land is worth about a card.
    return surplusLands(view) > 0 ? 2 : 6;
  }
  const counters = Object.values(o.counters).reduce((sum, n) => sum + n, 0);
  return 3 + manaValueOf(o) + powerOf(o) / 100 + counters / 10 + (o.isCommander ? 50 : 0);
}

/**
 * "Each player chooses any number of creatures they control with total power 4 or less, then sacrifices all other creatures they control" (a `choosePermanent` with `purpose: 'keep'`,
 * CR 608.2d, 701.21a, Slaughter the Strong): the answer names the creatures kept. The agent keeps the ones it values most, one after another, as long as the total power stays within
 * the limit (a creature with no power is always kept for free). Not a perfect packing, only a good one.
 */
export function chooseCreaturesToKeep(view: GameView, d: ChoosePermanentDecision): Action {
  // Archfiend of Depravity ("chooses up to two creatures they control, then sacrifices the rest"): no power limit, only a number of creatures, `max`.
  const byCount = d.maxTotalPower === undefined;
  const limit = d.maxTotalPower ?? 0;
  const powers = d.powers ?? {};
  const ranked = d.legal
    .map((id, index) => {
      const o = findObject(view, id);
      return { id, index, value: o === undefined ? 0 : permanentValue(view, o) };
    })
    .sort((a, b) => b.value - a.value || a.index - b.index);
  const kept: ObjectId[] = [];
  let total = 0;
  for (const r of ranked) {
    if (byCount) {
      if (kept.length < d.max) kept.push(r.id);
      continue;
    }
    const power = powers[r.id] ?? 0;
    if (total + power > limit) continue;
    kept.push(r.id);
    total += power;
  }
  return { kind: 'choosePermanents', objects: d.legal.filter((id) => kept.includes(id)) };
}

/**
 * "Choose any number of creatures with different powers" (Sigarda's Vanguard, Sigardian Zealot) and "For each different power ..., choose a creature with that power" (Celestial Judgment),
 * a `choosePermanent` with `distinctPowers` (CR 208.1, 608.2d). One creature of each power at most, the one the agent values most among its own; the ones it picks for itself
 * are the ones that gain double strike or the bonus, so it never picks an opponent's creature when the choice is optional. When the engine wants one of every power (`min` above
 * zero, the creatures not chosen are destroyed), a power only an opponent's creatures have takes the least valuable of them, which dies with the others.
 */
export function chooseDifferentPowers(view: GameView, d: ChoosePermanentDecision): Action {
  const powers = d.distinctPowers ?? {};
  const best = new Map<number, { id: ObjectId; mine: boolean; value: number }>();
  for (const [index, id] of d.legal.entries()) {
    const o = findObject(view, id);
    const power = powers[id];
    if (o === undefined || power === undefined) continue;
    const mine = o.controller === view.viewer;
    if (d.min === 0 && !mine) continue;
    const value = permanentValue(view, o) + index / 1000;
    const held = best.get(power);
    const better =
      held === undefined ||
      (mine && !held.mine) ||
      (mine === held.mine && (mine ? value > held.value : value < held.value));
    if (better) best.set(power, { id, mine, value });
  }
  const chosen = new Set([...best.values()].map((b) => b.id));
  return { kind: 'choosePermanents', objects: d.legal.filter((id) => chosen.has(id)) };
}

export function choosePermanentToSacrifice(view: GameView, d: ChoosePermanentDecision): Action {
  // CR 701.21a: "Sacrifice a Swamp and a Forest": a different permanent for each part; of the ways to pay it the one that gives up the least.
  if (d.groups !== undefined) {
    const cost = (ids: readonly ObjectId[]): number =>
      ids.reduce((sum, id) => {
        const o = findObject(view, id);
        return sum + (o === undefined ? Number.POSITIVE_INFINITY : permanentValue(view, o));
      }, 0);
    let best: readonly ObjectId[] | undefined;
    for (const ids of distinctAssignments(d.groups)) {
      if (best === undefined || cost(ids) < cost(best)) best = ids;
    }
    return { kind: 'choosePermanents', objects: d.legal.filter((id) => best?.includes(id)) };
  }
  const ranked = d.legal
    .map((id, index) => {
      const o = findObject(view, id);
      return {
        id,
        index,
        value: o === undefined ? Number.POSITIVE_INFINITY : permanentValue(view, o),
      };
    })
    .sort((a, b) => a.value - b.value || a.index - b.index);
  // CR 201.2 (Transmutation Font): "with different names": the least valuable permanent of each name, so the answer never repeats a name.
  const names = d.distinctNames;
  const seen = new Set<string>();
  const chosen = ranked
    .filter((r) => {
      if (names === undefined) return true;
      const name = names[r.id] ?? r.id;
      if (seen.has(name)) return false;
      seen.add(name);
      return true;
    })
    .slice(0, d.min)
    .map((r) => r.id);
  // Listed in the engine's order, like its own options.
  return {
    kind: 'choosePermanents',
    objects: d.legal.filter((id) => chosen.includes(id)),
  };
}

/**
 * "Blight 1" as a cost (a `choosePermanent` with `purpose: 'blight'`, D-407, CR 701.68a): a -1/-1 counter is a permanent loss of power and toughness on a
 * creature the agent controls, so it goes where it costs least: a creature that survives it (toughness above the counters, which the view shows as it stands
 * now) before one that dies, and among those the one the agent wants least (`permanentValue`, so a token before a commander), then the first in the engine's order.
 * `counters` is how many the cost puts on it (the decision does not say, so one: the usual cost, and a safe lower bound).
 */
export function chooseBlightCreature(
  view: GameView,
  d: ChoosePermanentDecision,
  counters = 1,
): Action {
  const ranked = d.legal
    .map((id, index) => {
      const o = findObject(view, id);
      return {
        id,
        index,
        // A creature that would die loses everything it is worth; one that lives loses only some power.
        dies: o === undefined || toughnessOf(o) <= counters ? 1 : 0,
        value: o === undefined ? Number.POSITIVE_INFINITY : permanentValue(view, o),
      };
    })
    .sort((a, b) => a.dies - b.dies || a.value - b.value || a.index - b.index);
  // CR 118.8, 701.68a: "you may blight 1" as an additional cost of a spell (`min` 0): the agent pays it only with a creature that survives the counters, for the better spell.
  const best = ranked[0];
  const chosen =
    d.min > 0
      ? ranked.slice(0, d.min).map((r) => r.id)
      : best !== undefined && best.dies === 0
        ? [best.id]
        : [];
  return { kind: 'choosePermanents', objects: d.legal.filter((id) => chosen.includes(id)) };
}

/**
 * "As this creature attacks, you may tap up to one untapped creature you control" (a `choosePermanent` with `purpose: 'enlist'`, CR 702.154a): the attacker gets +X/+0, where
 * X is the tapped creature's power, so the agent enlists its strongest legal creature (one that cannot attack anyway, being summoning sick or a non-haste, is not offered).
 */
export function chooseEnlistCreature(view: GameView, d: ChoosePermanentDecision): Action {
  let best: { id: (typeof d.legal)[number]; power: number } | undefined;
  for (const id of d.legal) {
    const o = findObject(view, id);
    const power = o === undefined ? 0 : powerOf(o);
    if (best === undefined || power > best.power) best = { id, power };
  }
  return { kind: 'choosePermanents', objects: best === undefined || d.max < 1 ? [] : [best.id] };
}

/**
 * "Tap three untapped Zombies you control" as a cost (a `choosePermanent` with `purpose: 'tap'`, D-133): nothing is
 * lost, but a tapped creature cannot attack or block, so the agent taps first the ones that cannot attack anyway (summoning
 * sick), then the ones it wants least (`permanentValue`), then the first in the engine's order.
 */
export function choosePermanentToTap(view: GameView, d: ChoosePermanentDecision): Action {
  const ranked = d.legal
    .map((id, index) => {
      const o = findObject(view, id);
      return {
        id,
        index,
        ready: o?.summoningSick === true ? 0 : 1,
        value: o === undefined ? Number.POSITIVE_INFINITY : permanentValue(view, o),
      };
    })
    .sort((a, b) => a.ready - b.ready || a.value - b.value || a.index - b.index);
  // CR 702.180a (Harmonize): "up to one" creature (`min` 0, `max` 1) is tapped to reduce the cost. The cast may be payable only with it, and the decision does not
  // say, so the agent taps one (the one it can spare best) rather than risk a cast it cannot pay for.
  const count = d.min === 0 && d.max === 1 ? 1 : d.min;
  const chosen = ranked.slice(0, count).map((r) => r.id);
  return { kind: 'choosePermanents', objects: d.legal.filter((id) => chosen.includes(id)) };
}

/**
 * The untap step's question (a `choosePermanent` with `purpose: 'untap'`, D-125, CR 502.3): everything untaps, except a permanent whose "for as long as ... remains tapped"
 * effect still holds another permanent for the agent (CR 611.2b, `controlEnds.tapped`): untapping it would give that permanent back.
 */
export function chooseUntapStep(view: GameView, d: ChoosePermanentDecision): Action {
  const holding = new Set(
    view.battlefield.flatMap((p) =>
      p.controller === view.viewer &&
      p.controlEnds !== undefined &&
      typeof p.controlEnds === 'object' &&
      'whileControlling' in p.controlEnds &&
      p.controlEnds.tapped === true
        ? [p.controlEnds.whileControlling]
        : [],
    ),
  );
  return { kind: 'choosePermanents', objects: d.legal.filter((id) => !holding.has(id)) };
}

/**
 * "Untap up to three lands" (a `choosePermanent` with `purpose: 'untapChoice'`, D-216, CR 701.26a): untapping is a gain, and only the agent's own
 * permanents can help it (the engine offers every tapped permanent that matches, an opponent's too), so it untaps as many of its own as it may,
 * the ones it values most first.
 */
export function chooseUntap(view: GameView, d: ChoosePermanentDecision): Action {
  const own = d.legal
    .flatMap((id, index) => {
      const o = findObject(view, id);
      return o !== undefined && o.controller === view.viewer
        ? [{ id, index, value: permanentValue(view, o) }]
        : [];
    })
    .sort((a, b) => b.value - a.value || a.index - b.index);
  const chosen = own.slice(0, d.max).map((r) => r.id);
  return { kind: 'choosePermanents', objects: d.legal.filter((id) => chosen.includes(id)) };
}

/**
 * "Waterbend {6}: ..." (CR 701.67a, a `choosePermanent` with `purpose: 'waterbendCost'`): the engine lists the sets of artifacts and creatures that leave a cost the mana can pay. The
 * agent keeps its permanents untapped when the mana alone pays (the empty set is listed then), and otherwise taps as many as the engine offers, the first set.
 */
export function chooseWaterbendTaps(d: ChoosePermanentDecision): Action {
  const choices = d.choices ?? [[]];
  const mana = choices.find((c) => c.length === 0);
  const picked = mana ?? choices[0] ?? [];
  return { kind: 'choosePermanents', objects: [...picked] };
}

/**
 * "For each player, you choose from among the permanents that player controls an artifact, a creature, ..." (Tragic Arrogance, D-231, a `choosePermanent` with
 * `purpose: 'spare'`): the chosen permanent is the one that is not sacrificed, so the agent keeps the most valuable of its own permanents and the least valuable of
 * the other players' (`permanentValue`; on a tie the first in the engine's order).
 */
export function chooseSparedPermanent(view: GameView, d: ChoosePermanentDecision): Action {
  const mine = d.spare?.player === view.viewer;
  const ranked = d.legal
    .map((id, index) => {
      const o = findObject(view, id);
      return { id, index, value: o === undefined ? 0 : permanentValue(view, o) };
    })
    .sort((a, b) => (mine ? b.value - a.value : a.value - b.value) || a.index - b.index);
  const first = ranked[0];
  return { kind: 'choosePermanents', objects: first === undefined ? [] : [first.id] };
}

/**
 * The permanent a player puts a counter on (`eachPlayerChoosesCounter`, Eye of Doom; a `choosePermanent` with `counter`): a +1/+1 or a shield counter goes on the agent's own
 * most valuable permanent; any other counter is taken as harmful and goes on the most valuable permanent of an opponent, or else on the agent's least valuable one.
 */
export function chooseCounterHost(view: GameView, d: ChoosePermanentDecision): Action {
  const good = d.counter === '+1/+1' || d.counter === 'shield';
  const ranked = d.legal
    .map((id, index) => {
      const o = findObject(view, id);
      const mine = o?.controller === view.viewer;
      const value = o === undefined ? 0 : permanentValue(view, o);
      // Wanted: the right side's permanents first; among them the most valuable for the other side or for a good counter, else the least valuable of its own.
      const wanted = mine === good ? 1 : 0;
      return { id, index, wanted, score: mine === good || good ? value : -value };
    })
    .sort((a, b) => b.wanted - a.wanted || b.score - a.score || a.index - b.index);
  const first = ranked[0];
  return { kind: 'choosePermanents', objects: first === undefined ? [] : [first.id] };
}

/**
 * "Return a land you control to its owner's hand" (a `choosePermanent` with `purpose: 'effect'`): the
 * agent returns a tapped permanent first, since its mana is already spent this turn and it can be
 * played again, then the one it wants least (`permanentValue`, so a surplus land before a needed
 * one), then the first in the engine's order, which is the oldest. The land whose own ability asks
 * (a bounce land that has just entered, which is tapped too) is returned only when no other land can
 * be: returning it spends the land play of the turn and changes nothing (CR 305.2).
 */
export function choosePermanentToReturn(view: GameView, d: ChoosePermanentDecision): Action {
  // Issue 105 (Druid of Purification, CR 608.2d): "each player may choose a permanent ... destroy each permanent chosen": an optional choice of one. The agent chooses the best permanent of
  // an opponent when the list has one, and never one of its own.
  if (d.min === 0 && d.max === 1) {
    const theirs = d.legal
      .map((id) => findObject(view, id))
      .filter((o): o is NonNullable<typeof o> => o !== undefined && o.controller !== view.viewer)
      .sort((a, b) => permanentValue(view, b) - permanentValue(view, a));
    const best = theirs[0];
    return { kind: 'choosePermanents', objects: best === undefined ? [] : [best.id] };
  }
  // Mount Doom (CR 608.2d): "choose up to two creatures, then destroy the rest" offers everyone's creatures and every one not chosen is destroyed, so the agent keeps the best of its own.
  const owned = d.legal.flatMap((id) => {
    const o = findObject(view, id);
    return o !== undefined && o.controller === view.viewer ? [o] : [];
  });
  if (d.min === 0 && d.max > 1 && owned.length > 0 && owned.length < d.legal.length) {
    const best = [...owned].sort((a, b) => permanentValue(view, b) - permanentValue(view, a));
    return { kind: 'choosePermanents', objects: best.slice(0, d.max).map((o) => o.id) };
  }
  // The permanent the resolving ability belongs to (CR 603.3), when it is a land that may return another land.
  const asking = findObject(view, d.source)?.abilitySource;
  const askingLand = d.legal.find((id) => {
    const o = findObject(view, id);
    return id === asking && o !== undefined && isLand(o);
  });
  const others = d.legal.filter((id) => id !== askingLand);
  const pool = askingLand !== undefined && others.length >= d.min ? others : d.legal;
  const ranked = pool
    .map((id, index) => {
      const o = findObject(view, id);
      return {
        id,
        index,
        tapped: o?.tapped === true ? 0 : 1,
        value: o === undefined ? Number.POSITIVE_INFINITY : permanentValue(view, o),
      };
    })
    .sort((a, b) => a.tapped - b.tapped || a.value - b.value || a.index - b.index);
  const chosen = ranked.slice(0, d.min).map((r) => r.id);
  return { kind: 'choosePermanents', objects: d.legal.filter((id) => chosen.includes(id)) };
}

/**
 * "Counter target spell unless its controller pays [cost]", asked of the agent whose spell it is
 * (purpose `counterUnlessPays`; the engine asks only when the cost can be paid). The agent pays when
 * the spell is worth at least what the cost takes (the mana in the cost, and one for every two life),
 * so it does not spend {3} to keep a one-mana spell, and, as for Ward, not when a life part of the
 * cost would leave it in danger (`PAY_LIFE_ABOVE`). A subject that is not a card (an ability) is
 * always worth paying for.
 */
function payToKeepSpell(d: ConfirmOptionalDecision, view: GameView): Action {
  const life = (d.cost ?? []).reduce((sum, c) => sum + fixedLifeOf(c), 0);
  if (life > 0 && ownLife(view) <= PAY_LIFE_ABOVE) return { kind: 'declineOptional' };
  const mana = manaValue((d.cost ?? []).flatMap((c) => (c.kind === 'mana' ? c.symbols : [])));
  const subject = d.subject === undefined ? undefined : findObject(view, d.subject);
  if (subject === undefined || subject.manaCost === null) return { kind: 'acceptOptional' };
  return manaValueOf(subject) >= mana + Math.ceil(life / 2)
    ? { kind: 'acceptOptional' }
    : { kind: 'declineOptional' };
}

/**
 * How much the agent wants to keep one of several legendary permanents with the same name (CR
 * 704.5j): each counter and each Aura or Equipment on it counts one, then a permanent that is not
 * summoning sick, then an untapped one, then a card over a token (a token that goes to the
 * graveyard is gone, and a token is lost to any bounce). Deliberately simple.
 */
export function legendValue(o: ObjectView | undefined): number {
  if (o === undefined) return Number.NEGATIVE_INFINITY;
  const counters = Object.values(o.counters).reduce((sum, n) => sum + n, 0);
  return (
    counters +
    (o.attachments?.length ?? 0) +
    (o.summoningSick ? 0 : 0.5) +
    (o.tapped ? 0 : 0.25) +
    (o.isToken ? 0 : 0.1)
  );
}

/**
 * The legend rule (CR 704.5j): keep the permanent with the highest `legendValue`; on a tie the
 * first in the engine's list, which is the oldest. The others go to the graveyard.
 */
export function chooseLegendToKeep(view: GameView, d: ChoosePermanentDecision): Action {
  let best: ObjectId | undefined;
  let bestValue = Number.NEGATIVE_INFINITY;
  for (const id of d.legal) {
    const value = legendValue(findObject(view, id));
    if (best === undefined || value > bestValue) {
      best = id;
      bestValue = value;
    }
  }
  return { kind: 'choosePermanents', objects: best === undefined ? [] : [best] };
}

/** Triggers go on the stack in the order the engine lists them. */
export function orderTriggersAsListed(d: OrderTriggersDecision): Action {
  return { kind: 'orderTriggers', order: d.triggers.map((_, i) => i) };
}

/** "You may ... sacrifice / pay / discard / lose / exile" costs something; everything else is free. What only harms a target is answered before (casual-may-target.ts). */
const COSTLY_OPTION = /you may[^.]*\b(sacrifice|pay|discard|lose|exile)\b/i;

/** The offer of a shuffle that would undo the order the player has just chosen for the top of a library. */
const AFTER_REORDER_SHUFFLE = /put them back in any order\. you may have that player shuffle\./i;

/**
 * A shock land's "you may pay 2 life" (a decision with `cost`) is worth it while life is plentiful:
 * the land enters untapped and the mana is there this turn, but a low life total is worth more than
 * a tempo. The agent pays when its life is above this, which leaves it above 8 after any cost the
 * engine offers today (2 to 3 life).
 */
export const PAY_LIFE_ABOVE = 10;

/**
 * "You may pay {W/B}. If you do, each opponent loses 1 life and you gain that much" (Extort, CR 702.101a,
 * purpose `mayPay`): asked only when the agent can pay. It pays when the mana is spare: no card in its hand
 * that it could cast with the untapped lands it has now would become too dear with one fewer; a life part
 * of the cost is weighed as for any ward (`PAY_LIFE_ABOVE`). The agent counts untapped lands only, so it
 * pays less readily than it could, never more.
 */
function payForEffect(d: ConfirmOptionalDecision, view: GameView): Action {
  // "You may pay {1}{R}. If you do, creatures attacking your opponents and/or planeswalkers they control get +2/+0" (D-218, CR 508.1b): worth paying only when
  // some creature of the agent is attacking, not when the opponent declared the attack.
  if (/creatures attacking your opponents/i.test(d.sourceOracleText)) {
    const attacking = (view.combat?.attackers ?? []).some(
      (a) => findObject(view, a.object)?.controller === view.viewer,
    );
    if (!attacking) return { kind: 'declineOptional' };
  }
  const life = (d.cost ?? []).reduce((sum, c) => sum + fixedLifeOf(c), 0);
  if (life > 0 && ownLife(view) - life <= PAY_LIFE_ABOVE) return { kind: 'declineOptional' };
  const mana = manaValue((d.cost ?? []).flatMap((c) => (c.kind === 'mana' ? c.symbols : [])));
  const lands = view.battlefield.filter(
    (o) => o.controller === view.viewer && isLand(o) && !o.tapped,
  ).length;
  const needed = ownHand(view).some((card) => {
    if (isLand(card) || card.manaCost === null) return false;
    const cost = effectiveCost(card);
    return cost <= lands && cost > lands - mana;
  });
  return needed ? { kind: 'declineOptional' } : { kind: 'acceptOptional' };
}

/**
 * "Pay 4 life or put the card on top of your library" (Sylvan Library, `payLifeOrPutOnTop`, a `mayPay` question that names the card, `subject`, in the hand of the agent): paying keeps the
 * card, declining draws it again next turn. The agent pays when the life stays above `PAY_LIFE_ABOVE` and the card is one it wants now: a spell, or a land while it has fewer than five.
 */
function answerKeepCard(d: ConfirmOptionalDecision, card: ObjectView, view: GameView): Action {
  const life = (d.cost ?? []).reduce((sum, c) => sum + fixedLifeOf(c), 0);
  if (life > 0 && ownLife(view) - life <= PAY_LIFE_ABOVE) return { kind: 'declineOptional' };
  const lands = view.battlefield.filter((o) => o.controller === view.viewer && isLand(o)).length;
  return !isLand(card) || lands < 5 ? { kind: 'acceptOptional' } : { kind: 'declineOptional' };
}

/**
 * What one way of paying an additional cost to cast a spell costs the agent (D-181, CR 118.8): mana is the cheapest (what is not spent is wasted
 * if nothing else is cast), then a card from the hand or life (more when it would leave the agent in danger), and a permanent the dearest.
 */
function additionalCostWeight(costs: readonly Cost[] | undefined, view: GameView): number {
  let weight = 0;
  for (const c of costs ?? []) {
    if (c.kind === 'mana') weight += 1;
    else if (c.kind === 'discard') weight += 2;
    else if (c.kind === 'payLife') weight += ownLife(view) <= PAY_LIFE_ABOVE ? 6 : 2;
    else weight += 4;
  }
  return weight;
}

/** "Sacrifice an artifact or creature or pay {4}": accept the first way unless the second is the cheaper one (a tie keeps the first). */
function chooseAdditionalCost(d: ConfirmOptionalDecision, view: GameView): Action {
  return additionalCostWeight(d.otherCost, view) < additionalCostWeight(d.cost, view)
    ? { kind: 'declineOptional' }
    : { kind: 'acceptOptional' };
}

/**
 * "You may exert ~ as it attacks" (CR 701.43d, a `confirmOptional` of purpose 'exert'): the creature will not untap next turn, which is worth it only for
 * what "When you do, ..." gives. The agent exerts when the creature's text has that reflexive ability and, if it hurts a creature ("deals 4 damage to target
 * creature an opponent controls"), when an opponent has a creature for it to hit; otherwise it keeps the creature ready to attack again.
 */
function answerExert(d: ConfirmOptionalDecision, view: GameView): Action {
  const text = d.sourceOracleText;
  if (!/\bwhen you do\b/i.test(text)) return { kind: 'declineOptional' };
  const hits = /\btarget [^.]*creature\b/i.test(text);
  const target =
    !hits || view.battlefield.some((p) => p.controller !== view.viewer && isCreature(p));
  return target ? { kind: 'acceptOptional' } : { kind: 'declineOptional' };
}

/**
 * "Put the card you revealed on the bottom of your library?" after a clash (CR 701.30a, 701.30c): a land goes to the bottom when the agent already has the lands it needs
 * (five on the battlefield), a spell with a mana value of 0 or 1 always does, and anything else stays on top, to be drawn. A card the view does not show stays.
 */
function answerClash(d: ConfirmOptionalDecision, view: GameView): Action {
  const card = d.subject === undefined ? undefined : findObject(view, d.subject);
  if (card === undefined) return { kind: 'declineOptional' };
  const lands = view.battlefield.filter((o) => o.controller === view.viewer && isLand(o)).length;
  const bottom = isLand(card) ? lands >= 5 : manaValueOf(card) <= 1;
  return bottom ? { kind: 'acceptOptional' } : { kind: 'declineOptional' };
}

/**
 * Sin Prodder (CR 608.2d): "Any opponent may have you put that card into your graveyard. If a player does, this creature deals damage to that player equal to that card's mana value." The
 * agent, the opponent asked, denies the card when it costs little: always a card of mana value 0 (a land), and one of mana value 3 or less while it would keep 10 life or more. Anything
 * bigger, or an unseen card, goes to the other player's hand.
 */
function answerAnyOpponentMay(d: ConfirmOptionalDecision, view: GameView): Action {
  // The revealed card is in another player's library: the view shows it in `pendingCards`.
  const card =
    view.pendingCards?.find((c) => c.id === d.subject) ??
    (d.subject === undefined ? undefined : findObject(view, d.subject));
  const me = view.seats.find((s) => s.id === view.viewer);
  if (card === undefined || me === undefined) return { kind: 'declineOptional' };
  const damage = manaValueOf(card);
  const deny = damage === 0 || (damage <= 3 && me.life - damage >= 10);
  return deny ? { kind: 'acceptOptional' } : { kind: 'declineOptional' };
}

/**
 * "You may repeat this process" (CR 608.2c, 608.2d). Asked of another player than the spell's controller (Trade Secrets: the caster would get up to four more cards for two of the
 * opponent's), the agent stops, which also ends the loop. Asked of the controller about their own spell (Ad Nauseam: a card for life), it takes another card while it would keep a
 * safe life total (above 12: a card costs a few life), has a card left to reveal and is not holding a full hand.
 */
function answerRepeatProcess(d: ConfirmOptionalDecision, view: GameView): Action {
  const spell = view.stack.find((o) => o.id === d.source);
  const me = view.seats.find((s) => s.id === view.viewer);
  const again =
    spell?.controller === view.viewer &&
    me !== undefined &&
    me.life > 12 &&
    me.libraryCount > 0 &&
    me.handCount < 12;
  return again ? { kind: 'acceptOptional' } : { kind: 'declineOptional' };
}

export function confirmOptional(d: ConfirmOptionalDecision, view: GameView): Action {
  if (d.purpose === 'exert') return answerExert(d, view);
  if (d.purpose === 'anyOpponentMay') return answerAnyOpponentMay(d, view);
  if (d.purpose === 'clash') return answerClash(d, view);
  // Tainted Pact (CR 608.2d): take the card just exiled, or exile another (casual-library-exile.ts).
  if (d.purpose === 'takeExiled') return answerTakeExiled(d, view);
  if (d.purpose === 'repeatProcess') return answerRepeatProcess(d, view);
  // "You may have ~ enter tapped. If you do, you get two rad counters" (CR 614.1d, 122.1i): rad counters mill the player and cost life, and the land would be tapped, so the
  // agent keeps it untapped and takes no counters.
  if (d.mayTapForRad !== undefined) return { kind: 'declineOptional' };
  // Dredge (CR 702.52a, issue 102): "mill N cards instead of drawing, and return this card" trades a fresh card for a recursion spell and fills the graveyard; it is worth it only
  // while the library is deep enough that milling it is no danger (more than 12 cards left after the mill).
  if (d.purpose === 'dredge') {
    const me = view.seats.find((s) => s.id === view.viewer);
    const n = Number(/dredge (\d+)/i.exec(d.sourceOracleText)?.[1] ?? 3);
    return me !== undefined && me.libraryCount - n > 12
      ? { kind: 'acceptOptional' }
      : { kind: 'declineOptional' };
  }
  // CR 614.1a (Abundance): "you may instead choose land or nonland and reveal cards until one is revealed": the agent names the kind it needs (a land while it has fewer than five), so it
  // takes the card it wants instead of the top card, and with an empty library it does not lose to the draw.
  if (d.purpose === 'drawReveal') return { kind: 'acceptOptional' };
  // "You may cast that card without paying its mana cost" (Cascade, CR 702.85a): a free spell, always.
  if (d.purpose === 'cascade') return { kind: 'acceptOptional' };
  // "As many times as you choose, you may exile the top card of your library" (D-662): each card exiled is a free spell if the total mana value stays at 13 or less. The agent
  // goes on while the total so far is 8 or less (an average card adds about 3), and stops above it.
  if (d.purpose === 'exileMore') {
    const exiled = (d.exiled ?? []).map((id) => findObject(view, id));
    const total = exiled.reduce((sum, o) => sum + (o === undefined ? 0 : manaValueOf(o)), 0);
    return total <= 8 ? { kind: 'acceptOptional' } : { kind: 'declineOptional' };
  }
  // "You may reveal a Mountain or Plains card from your hand. If you don't, it enters tapped" (D-208, CR 701.20): revealing costs nothing but information, and the land
  // enters untapped, so the agent always does.
  if (d.reveal !== undefined) return { kind: 'acceptOptional' };
  if (d.purpose === 'mayPay') {
    const kept = d.subject === undefined ? undefined : findObject(view, d.subject);
    if (kept?.zone === 'hand') return answerKeepCard(d, kept, view);
    return payForEffect(d, view);
  }
  // "Its controller may search their library for a basic land card ..." (CR 701.23a): asked of the
  // agent when it is the one who would search, on its own spell or on an opponent's. A card found is
  // free, and so is the shuffle.
  if (d.purpose === 'search') return { kind: 'acceptOptional' };
  // "If an opponent controls more lands than you, you may put that card onto the battlefield tapped. If you don't, put it into your hand" (CR 608.2d; `search.mayPut`): a permanent on
  // the battlefield is worth more than a card in the hand, and the card costs nothing.
  // "Put it into your hand or graveyard" (CR 608.2d; `search.handOrGraveyard`): accepting is the graveyard, and the agent keeps the card in its hand.
  if (d.purpose === 'searchPut') {
    return d.putZone === 'graveyard' ? { kind: 'declineOptional' } : { kind: 'acceptOptional' };
  }
  if (d.purpose === 'counterUnlessPays') return payToKeepSpell(d, view);
  if (d.purpose === 'ward' || d.purpose === 'unlessPays') {
    // D-111: "[do something] unless that player pays [cost]" (a draw trigger of an opponent's permanent,
    // say) is answered as Ward is: what the agent pays is small and what it declines to pay for is a
    // gain for the opponent, so it pays unless the life part of the cost would put it in danger.
    // Ward (CR 702.21a): the engine asks only the controller of the spell or ability, and only when
    // the cost can be paid. The agent keeps its spell: it pays, unless a life part of the cost would
    // leave it in danger (PAY_LIFE_ABOVE, as for a shock land).
    const life = d.cost?.some((c) => c.kind === 'payLife') === true;
    // CR 701.21a (Ward—Sacrifice a legendary creature): a permanent is a bigger price than a few mana, so only a spell worth five mana or more is kept at that price (the
    // permanent it gives up is the one it values least, `choosePermanentToSacrifice`). An effect that only denies a gain ("unlessPays") is not paid for with a permanent.
    if (d.cost?.some((c) => c.kind === 'sacrifice') === true) {
      const subject = d.subject === undefined ? undefined : findObject(view, d.subject);
      return d.purpose === 'ward' &&
        subject !== undefined &&
        subject.manaCost !== null &&
        manaValueOf(subject) >= 5
        ? { kind: 'acceptOptional' }
        : { kind: 'declineOptional' };
    }
    return life && ownLife(view) <= PAY_LIFE_ABOVE
      ? { kind: 'declineOptional' }
      : { kind: 'acceptOptional' };
  }
  if (d.purpose === 'kicker') {
    // Kicker (CR 702.33a): the engine asks only when the kicked total can be paid, so the mana is
    // there; a kicked spell is a better spell, so the agent pays it. A life part of the cost is
    // weighed like a shock land's (PAY_LIFE_ABOVE): not when it would leave the agent in danger.
    const life = d.cost?.some((c) => c.kind === 'payLife') === true;
    // A kicker that sacrifices a permanent (CR 701.21a, "Kicker—Sacrifice a creature.") costs the agent a permanent of its own: not paid.
    if (d.cost?.some((c) => c.kind === 'sacrifice') === true) return { kind: 'declineOptional' };
    return life && ownLife(view) <= PAY_LIFE_ABOVE
      ? { kind: 'declineOptional' }
      : { kind: 'acceptOptional' };
  }
  if (d.purpose === 'buyback') {
    // Buyback (CR 702.27a, Galadriel group 3): the engine asks only when the whole cost with the buyback can be paid, so the mana is there; the spell comes back to the hand, so the
    // agent pays it. A buyback that sacrifices a permanent (Constant Mists, "Sacrifice a land") costs a permanent of its own: not paid, as for a kicker.
    if (d.cost?.some((c) => c.kind === 'sacrifice') === true) return { kind: 'declineOptional' };
    return { kind: 'acceptOptional' };
  }
  if (d.purpose === 'offspring') {
    // Offspring (CR 702.175a): the engine asks only when the whole cost with the offspring cost can be paid, so the mana is there; a second body, a 1/1 with every ability of
    // the creature, is worth the mana, so the agent pays it (a mana cost only: `validateCard` has no other).
    return { kind: 'acceptOptional' };
  }
  if (d.purpose === 'waterbend') {
    // CR 118.8 (waterbend): the engine asks only when the whole cost with it can be paid, so the mana or the permanents to tap are there; the better spell is worth it, so the agent pays.
    return { kind: 'acceptOptional' };
  }
  if (d.purpose === 'payLifeColorReduction') {
    // The Defiler cycle (CR 118.8, 601.2f): 2 life for one colored mana off the spell; the engine asks only when the cost with it can be paid (and pays it without asking when the
    // spell needs it), so the agent pays while its life is comfortable.
    return ownLife(view) > PAY_LIFE_ABOVE
      ? { kind: 'acceptOptional' }
      : { kind: 'declineOptional' };
  }
  if (d.purpose === 'costChoice') return chooseAdditionalCost(d, view);
  // CR 103.6: "begin the game with this card on the battlefield?" (a Leyline): a free permanent, so the agent always takes it.
  if (d.purpose === 'openingHand') return { kind: 'acceptOptional' };
  // D-272: "You may return those cards to the battlefield under their owners' control" (Dawnbreak Reclaimer).
  if (d.purpose === 'pairReturn') return answerPairReturn(view, d);
  if (d.cost !== undefined) {
    // Only life payments exist here; any other cost is not weighed, so the agent declines it.
    const onlyLife = d.cost.every((c) => c.kind === 'payLife');
    return onlyLife && ownLife(view) > PAY_LIFE_ABOVE
      ? { kind: 'acceptOptional' }
      : { kind: 'declineOptional' };
  }
  // D-406: "Whenever a creature enters, you may attach this Aura to that creature": onto the agent's own new creature, not an opponent's.
  const attach = answerAttachToEntered(view, d);
  if (attach !== null) return attach;
  // CR 702.58a (Graft): the counter moves onto the agent's own new creature, not an opponent's.
  const graft = answerGraft(view, d);
  if (graft !== null) return graft;
  // D-284: read the ability on the stack, not the text of the creature it belongs to (a granted ability is not in that text).
  const delayed = answerDelayedMay(view, d);
  if (delayed !== null) return delayed;
  // Tahngarth, First Mate: "you may have that opponent gain control of ~ until end of combat" gives the agent's creature to an opponent to attack with: only when it hits a third player.
  const gift = answerGiveControl(view, d);
  if (gift !== null) return gift;
  // Issue 1073: "you may exile another target creature" costs the agent nothing when the target is an opponent's.
  const harm = answerHarmTarget(view, d);
  if (harm !== null) return harm;
  // "... then put them back in any order. You may have that player shuffle." (CR 701.24): the agent has just put the cards in the order it wants, so it keeps that order.
  if (AFTER_REORDER_SHUFFLE.test(d.sourceOracleText)) return { kind: 'declineOptional' };
  return COSTLY_OPTION.test(d.sourceOracleText)
    ? { kind: 'declineOptional' }
    : { kind: 'acceptOptional' };
}
