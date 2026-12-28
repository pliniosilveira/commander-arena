/**
 * CasualAgent and X (D-103): the value it announces for a spell or ability with an {X} in its cost,
 * and where the damage of an "X damage" spell goes once X is known.
 *
 * The engine offers every X from 0 to the most the agent could pay (`ChooseXDecision`). The agent
 * spends all of it unless the text it can read says that more would be wasted:
 *  - "deals X damage": enough to kill the opponent when that is within reach, else enough to kill the
 *    opposing creature it would aim at (the one with the most power among those the most it could pay
 *    would kill; the targets decision, `chooseXDamageTarget`, aims the same way), never more than that;
 *    with nothing it can kill, all of it at the opponent's face when the text allows a player;
 *  - "draw X cards": all of it, but one card fewer than its library holds, so it never draws itself out;
 *  - "pay X life": no more X than leaves it above `PAY_LIFE_ABOVE`, as for any life it pays;
 *  - "discard X cards" (D-386): no more X than the cards it is glad to lose (`expendableCount`);
 *  - "Sacrifice X creatures" (D-488): no more X than the tokens it controls (the permanents it gives up most readily; the source is never counted);
 *  - anything else ("X +1/+1 counters", "gain X life", "enters with X counters"): all of it;
 *  - a creature that "enters with X +1/+1 counters" (issue 131, D-237): all of it, and never less than the X
 *    that keeps it alive (`minXToSurvive`): a 0/0 that enters with no counter dies at once (CR 704.5f).
 * The view carries only rules text, so what X does is read from it, as in `casual-helpful.ts`.
 */

import type {
  Action,
  ChooseXDecision,
  ChosenTarget,
  GameView,
  ObjectView,
  TargetsDecision,
} from '@commander-arena/engine';
import { expendableCount } from './casual-costs';
import { PAY_LIFE_ABOVE } from './casual-permanents';
import { SUSPEND_X_WANTED } from './casual-suspend-x';
import {
  effectiveCost,
  findObject,
  fixedLifeOf,
  opponentLife,
  opposingCreatures,
  ownHand,
  ownLife,
  powerOf,
  toughnessOf,
} from './casual-view';
import { ownUnits, splitCost } from './heuristic-mana';

const DAMAGE_X = /deals X damage/i;
const DRAW_X = /draw X cards?/i;
/** "You draw X cards and you lose X life." (Skeletal Scrying): the X costs life as the spell resolves. */
const LOSE_X = /you (?:draw X cards? and )?(?:you )?lose X life/i;
/** "deals 4 damage to each of X targets" (Meteor Blast): exactly X targets, so no more than it has things to hurt. */
const EACH_OF_X = /to each of X targets/i;
const CAN_HIT_PLAYER = /any target|target (player|opponent)/i;
const CAN_HIT_CREATURE = /any target|target creature/i;

/** "This creature enters with X +1/+1 counters on it": X is the size of the permanent (CR 107.3m). */
const ENTERS_WITH_X_COUNTERS = /\benters?(?: the battlefield)? with X \+1\/\+1 counters?/i;

/**
 * The least X for which a creature that enters with X +1/+1 counters survives its arrival: its toughness is
 * the printed one plus X, and a creature with toughness 0 or less is put into the graveyard (CR 704.5f), so
 * X must be at least 1 minus the printed toughness (1 for a 0/0). 0 for a creature whose size X does not
 * set, for a body that already survives X = 0, and for anything but a creature. A static effect that
 * would keep a smaller one alive (a lord) is not counted: the agent is cautious, never wrong the other way.
 */
export function minXToSurvive(o: ObjectView): number {
  if (!o.types.includes('creature') || !ENTERS_WITH_X_COUNTERS.test(o.oracleText)) return 0;
  return Math.max(0, 1 - toughnessOf(o));
}

/** The damage it takes to destroy the creature: what it can still take before lethal damage. */
const needed = (o: ObjectView): number => Math.max(1, toughnessOf(o) - o.damage);

/**
 * The creature to aim `x` damage at: the opposing creature with the most power among those `x`
 * kills, the first listed on a tie; undefined when `x` kills none of them. `among` limits the
 * candidates to what the targets decision lists, when it is known.
 */
function killableCreature(
  view: GameView,
  x: number,
  among?: ReadonlySet<string>,
): ObjectView | undefined {
  let best: ObjectView | undefined;
  for (const o of opposingCreatures(view)) {
    if (among !== undefined && !among.has(o.id)) continue;
    if (needed(o) > x) continue;
    if (best === undefined || powerOf(o) > powerOf(best)) best = o;
  }
  return best;
}

/** How much damage the agent wants to deal with at most `max`. */
function damageX(view: GameView, text: string, max: number): number {
  const face = CAN_HIT_PLAYER.test(text);
  if (face && opponentLife(view) <= max) return opponentLife(view);
  if (CAN_HIT_CREATURE.test(text)) {
    const kill = killableCreature(view, max);
    if (kill !== undefined) return needed(kill);
  }
  return max;
}

/**
 * "Destroy all creatures with power greater than or equal to the chosen number" (Expel the Interlopers): of the numbers the decision offers, the one after which the creatures that
 * die are worth most to the opponents and least to the agent (a creature counts for its power plus one, so a 0/4 wall is not free), the highest number among equals so that it spares
 * more of its own. When no number is better than none dying, the highest one (nothing dies).
 */
function bestSweepNumber(view: GameView, d: ChooseXDecision): number {
  const worth = (o: ObjectView) => Math.max(0, powerOf(o)) + 1;
  const mine = view.battlefield.filter(
    (o) => o.controller === view.viewer && o.types.includes('creature'),
  );
  const theirs = opposingCreatures(view);
  let best = d.max;
  let bestScore = 0;
  for (let n = d.max; n >= d.min; n -= 1) {
    const dying = (o: ObjectView) => powerOf(o) >= n;
    const score =
      theirs.filter(dying).reduce((sum, o) => sum + worth(o), 0) -
      mine.filter(dying).reduce((sum, o) => sum + worth(o), 0);
    if (score > bestScore) {
      best = n;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Wheel of Misfortune: 0 keeps a hand worth keeping (it is the lowest, so it is not discarded, and it is never the highest damage that hurts); with few cards in hand the agent wants
 * seven new ones, so it asks for 1, the least that is not the lowest when another player says 0.
 */
function secretNumberWanted(view: GameView): number {
  const hand = view.seats.find((s) => s.id === view.viewer)?.handCount ?? 0;
  return hand >= 4 ? 0 : 1;
}

/** "Target creature gets -X/-X": one creature shrinks, by as much as is paid. */
const SHRINK_TARGET = /target creature gets -X\/-X/i;

/** "All creatures get -X/-X until end of turn": the text of a card whose X shrinks everything (Bane of the Living, "Morph {X}{B}{B}"). */
const SHRINK_X = /get -X\/-X/i;

/**
 * CR 702.37e, 107.3 (Bane of the Living): the X of a morph cost whose card makes "all creatures get -X/-X until end of turn". Of the values the decision offers, the one after which the
 * creatures that die are worth most to the opponents and least to the agent: a creature dies when its toughness less the damage on it is at most X, and the creature being turned up
 * counts at the toughness it has face up (`ifFaceUp`). Not shrinking at all (X = 0) is the answer when no larger X is better. A card whose X does something else gets all the X on offer.
 */
function turnUpXAnswer(view: GameView, d: ChooseXDecision): number {
  if (!SHRINK_X.test(d.sourceOracleText)) return d.max;
  const worth = (o: ObjectView) => Math.max(0, powerOf(o)) + 1;
  const mine = view.battlefield.filter(
    (o) => o.controller === view.viewer && o.types.includes('creature'),
  );
  const theirs = opposingCreatures(view);
  const room = (o: ObjectView) =>
    (o.id === d.source ? (o.ifFaceUp?.toughness ?? toughnessOf(o)) : toughnessOf(o)) - o.damage;
  let best = d.min;
  let bestScore = 0;
  for (let x = d.min; x <= d.max; x += 1) {
    const dying = (o: ObjectView) => room(o) <= x;
    const score =
      theirs.filter(dying).reduce((sum, o) => sum + worth(o), 0) -
      mine.filter(dying).reduce((sum, o) => sum + worth(o), 0);
    if (score > bestScore) {
      best = x;
      bestScore = score;
    }
  }
  return best;
}

/**
 * "Add X mana in any combination of colors" (Plasm Capture, CR 106.1b): the color it wants the most is the one its hand spends the most colored symbols of (the first color asked
 * on a tie, and with no colored symbol at all, the last, which takes what is left); the mana is all that color, so the answer for a color is every mana left or none.
 */
function manaColorAnswer(view: GameView, d: ChooseXDecision): number {
  const hand = view.seats.find((s) => s.id === view.viewer)?.hand ?? [];
  const spent = (color: string) =>
    hand.reduce((sum, o) => sum + (o.manaCost ?? []).filter((s) => s === color).length, 0);
  const wanted = ['W', 'U', 'B', 'R', 'G'].reduce((best, color) =>
    spent(color) > spent(best) ? color : best,
  );
  return spent(wanted) > 0 && d.manaColor === wanted ? d.max : d.min;
}

/** The value to announce for the X of the spell or ability the decision is about. */
export function chooseXAnswer(view: GameView, d: ChooseXDecision): Action {
  if (d.purpose === 'multikicker') return chooseKicksAnswer(view, d);
  if (d.purpose === 'replicate') return chooseReplicasAnswer(view, d);
  // CR 702.157a: every payment makes a token copy, so it pays as often as it can, as for Replicate.
  if (d.purpose === 'squad') return chooseSquadAnswer(view, d);
  // Chorus of the Conclave (CR 118.8, 601.2b): each mana is a counter, so all it can pay.
  if (d.purpose === 'anyMana') return { kind: 'chooseX', value: d.max };
  // CR 118.8, 601.2f ("you may remove any number of +1/+1 counters ... This spell costs {2} less to cast for each counter removed this way"): counters are what makes its creatures big, so it
  // removes the fewest that leave the spell castable (the engine's `min`, 0 when it can pay the whole cost) and keeps the rest.
  if (d.purpose === 'removeCountersReduction') return { kind: 'chooseX', value: d.min };
  // D-151: "pay any amount of {R}. When you do, it deals that much damage": all it can pay, the damage goes to the opponent or a creature it kills.
  // Join forces: every player gets the same, so it pays all it can for its own spell and nothing into another player's.
  if (d.purpose === 'payAnyAmount') {
    const theirs = d.sharedBy !== undefined && d.sharedBy !== d.seat;
    return { kind: 'chooseX', value: theirs ? 0 : d.max };
  }
  // D-217: "may draw up to two cards": drawing is a gain, so as many as it may.
  if (d.purpose === 'drawUpTo') return { kind: 'chooseX', value: d.max };
  // CR 608.2d (Expel the Interlopers): "choose a number between 0 and 10": the number that destroys the most of what the opponents have and the least of its own.
  if (d.purpose === 'chooseNumber' && d.manaColor !== undefined) {
    return { kind: 'chooseX', value: manaColorAnswer(view, d) };
  }
  if (d.secret === true) return { kind: 'chooseX', value: secretNumberWanted(view) };
  if (d.purpose === 'chooseNumber') return { kind: 'chooseX', value: bestSweepNumber(view, d) };
  // CR 702.37e: the X of a morph cost, announced as the agent turns one of its face-down permanents face up.
  if (d.purpose === 'turnFaceUp') return { kind: 'chooseX', value: turnUpXAnswer(view, d) };
  // CR 107.3d: "Suspend X": a few turns of its time counter triggers, then the card arrives.
  if (d.purpose === 'suspend') return { kind: 'chooseX', value: Math.min(d.max, SUSPEND_X_WANTED) };
  const source = findObject(view, d.source);
  const text = source?.oracleText ?? '';
  let want = d.max;
  if (DAMAGE_X.test(text)) want = damageX(view, text, d.max);
  else if (EACH_OF_X.test(text)) {
    // CR 601.2c: exactly X targets, so a larger X would aim at its own permanents or itself.
    const players = view.seats.filter((s) => s.id !== view.viewer && !s.hasLost).length;
    want = Math.min(want, players + opposingCreatures(view).length);
  } else if (DRAW_X.test(text)) {
    const library = view.seats.find((s) => s.id === view.viewer)?.libraryCount ?? 0;
    want = Math.min(want, Math.max(0, library - 1));
  }
  if (LOSE_X.test(text)) want = Math.min(want, Math.max(0, ownLife(view) - PAY_LIFE_ABOVE - 1));
  if (d.perX.life > 0) {
    const spare = Math.max(0, ownLife(view) - PAY_LIFE_ABOVE - 1);
    want = Math.min(want, Math.floor(spare / d.perX.life));
  }
  // D-386: "discard X cards": no more cards than it is glad to lose (surplus lands, cards it cannot cast); the engine offered no X above the cards in
  // hand and the legal targets, so the answer is legal, and one card is the least that does something when it has one to spare.
  const perDiscard = d.perX.discard ?? 0;
  if (perDiscard > 0) {
    const hand = ownHand(view).filter((o) => o.id !== d.source);
    want = Math.min(want, Math.floor(expendableCount(view, hand) / perDiscard));
  }
  // D-488 (CR 107.3a): "Sacrifice X creatures": no more permanents than the agent is glad to lose, the tokens it controls besides the permanent with the ability.
  const perSacrifice = d.perX.sacrifice ?? 0;
  if (perSacrifice > 0) {
    const tokens = view.battlefield.filter(
      (o) => o.controller === view.viewer && o.isToken && o.id !== source?.abilitySource,
    ).length;
    want = Math.min(want, Math.floor(tokens / perSacrifice));
  }
  // CR 107.3a (Taigam, Sidisi's Hand): "Exile X cards from your graveyard ... gets -X/-X": no more cards than the weakest kill it can make needs.
  const perExile = d.perX.exile ?? 0;
  if (perExile > 0 && SHRINK_TARGET.test(text)) {
    const kill = killableCreature(view, d.max);
    want = kill === undefined ? d.min : Math.min(want, needed(kill));
  }
  // CR 107.3a (Belisarius Cawl): "Tap X untapped creatures you control" taps creatures that could attack or block, so only half of the ones the engine offered are given up.
  const perTap = d.perX.tap ?? 0;
  if (perTap > 0) want = Math.min(want, Math.floor(d.max / 2 / perTap));
  // A creature that X sizes is never announced at an X that kills it on arrival, when any larger X is on offer.
  const alive = source === undefined ? 0 : minXToSurvive(source);
  const value = Math.max(d.min, Math.min(d.max, Math.max(want, alive)));
  return { kind: 'chooseX', value: onOffer(d, value) };
}

/**
 * The value on offer nearest to `value` (CR 601.2b, 601.2c: a spell whose target is "with mana value X" is offered only the X that leave it a legal target,
 * `ChooseXDecision.values`), the larger one when two are as near; `value` itself when every value is on offer.
 */
function onOffer(d: ChooseXDecision, value: number): number {
  const values = d.values;
  if (values === undefined || values.length === 0 || values.includes(value)) return value;
  return values.reduce((best, v) => {
    const closer = Math.abs(v - value) - Math.abs(best - value);
    return closer < 0 || (closer === 0 && v > best) ? v : best;
  });
}

/**
 * How many times to pay a Multikicker cost (CR 702.33c, D-110): as many as it can, the engine having
 * offered no more than it can pay, but a cost of life only while the agent stays above `PAY_LIFE_ABOVE`,
 * as for any life it pays. A kicked spell is a better spell.
 */
function chooseKicksAnswer(view: GameView, d: ChooseXDecision): Action {
  const life = (d.cost ?? []).reduce((sum, c) => sum + fixedLifeOf(c), 0);
  // A spell with an {X} of its own is asked the kicks before X (CR 601.2b): it pays for half of the most it could (rounded down) and leaves the rest of its mana for X, as for Replicate
  // (Comet Storm: every kick is another target, and X is the damage each of them takes).
  const source = findObject(view, d.source);
  let want = source !== undefined && hasXInCost(source) ? Math.floor(d.max / 2) : d.max;
  if (life > 0) {
    const spare = Math.max(0, ownLife(view) - PAY_LIFE_ABOVE - 1);
    want = Math.min(want, Math.floor(spare / life));
  }
  return { kind: 'chooseX', value: Math.max(d.min, Math.min(d.max, want)) };
}

/**
 * How many times to pay a Replicate cost (CR 702.56a, D-129): every copy is another spell, so as many as it can pay,
 * the engine having offered no more than that. A spell with an {X} in its cost is asked the count before X, so it pays
 * for half of the most it could (rounded up) and leaves the rest of its mana for X.
 */
function chooseReplicasAnswer(view: GameView, d: ChooseXDecision): Action {
  const source = findObject(view, d.source);
  const want = source !== undefined && hasXInCost(source) ? Math.ceil(d.max / 2) : d.max;
  return { kind: 'chooseX', value: Math.max(d.min, Math.min(d.max, want)) };
}

/**
 * CR 702.157a (Squad—{1}, Discard a card.): a squad cost that discards cards is paid as often as it can, but never with more cards than the agent is glad to lose
 * (`expendableCount`); the engine offered no more than the hand and the graveyard allow, so the answer is legal. A cost with no discard is `chooseReplicasAnswer`'s.
 */
function chooseSquadAnswer(view: GameView, d: ChooseXDecision): Action {
  const answer = chooseReplicasAnswer(view, d);
  const perTime = (d.cost ?? []).reduce((n, c) => n + (c.kind === 'discard' ? c.count : 0), 0);
  if (perTime === 0 || answer.kind !== 'chooseX') return answer;
  const hand = ownHand(view).filter((o) => o.id !== d.source);
  const afford = Math.floor(expendableCount(view, hand) / perTime);
  return { kind: 'chooseX', value: Math.max(d.min, Math.min(answer.value, afford)) };
}

/**
 * The target of an "X damage" spell whose X is announced (`ObjectView.x` of the spell on the stack):
 * the opposing creature `x` kills with the most power, else the opponent's face when the text allows
 * a player. Null when the spell is not one, or the slot lists none of these (the usual scoring then
 * decides).
 */
export function chooseXDamageTarget(view: GameView, d: TargetsDecision): ChosenTarget[] | null {
  const source = findObject(view, d.source);
  if (source?.x === undefined || !DAMAGE_X.test(source.oracleText)) return null;
  const [slot] = d.specs;
  if (slot === undefined || d.specs.length !== 1) return null;
  // CR 601.2c (Comet Storm: "another target for each time this spell was kicked"): a slot that needs several targets is filled by the general choice, which takes the best-scored ones; a single aim is not an answer.
  if (slot.min > 1) return null;
  const face = slot.legal.find((t) => t.kind === 'player' && t.seat !== view.viewer);
  if (face !== undefined && source.x >= opponentLife(view)) return [face];
  const legalCreatures = new Set(slot.legal.flatMap((t) => (t.kind === 'object' ? [t.id] : [])));
  const kill = CAN_HIT_CREATURE.test(source.oracleText)
    ? killableCreature(view, source.x, legalCreatures)
    : undefined;
  const aimed = slot.legal.find((t) => t.kind === 'object' && t.id === kill?.id);
  if (aimed !== undefined) return [aimed];
  return face === undefined ? null : [face];
}

/** "Enters with a charge counter on it for each time it was kicked": the counters are what the permanent is for. */
const ENTERS_PER_KICK = /\benters with an? [^.]*counters? on it for each time it was kicked/i;

/**
 * Whether a spell with Multikicker (CR 702.33c) would be cast with at least one kick, where a cast without
 * one does nothing:
 *  - an instant or sorcery (its effect is "for each time it was kicked"): at least one more untapped land or
 *    mana in the pool than the rest of the cost asks for;
 *  - a noncreature permanent that enters with a counter for each kick (Everflowing Chalice, issue 1346): the
 *    mana its untapped permanents make, with the pool, pays the rest of the cost and one kick.
 * A spell with no multikicker, a creature (it has a body) and any other permanent are not judged here.
 */
export function multikickerHasRoom(view: GameView, o: ObjectView, cost: number): boolean {
  const kick = /\bmultikicker ((?:\{[^}]+\})+)/i.exec(o.oracleText)?.[1];
  if (kick === undefined || o.types.includes('creature')) return true;
  const pool = view.seats.find((s) => s.id === view.viewer)?.manaPool.length ?? 0;
  if (!isNonPermanent(o)) {
    if (!ENTERS_PER_KICK.test(o.oracleText)) return true;
    const { coloured, generic } = splitCost(kick.match(/\{[^}]+\}/g) ?? []);
    return ownUnits(view).length + pool >= cost + coloured.length + generic;
  }
  const lands = view.battlefield.filter(
    (p) => p.controller === view.viewer && p.types.includes('land') && !p.tapped,
  ).length;
  return lands + pool > cost;
}

/** Whether the card's mana cost has an {X}. */
export const hasXInCost = (o: ObjectView): boolean => o.manaCost?.includes('X') === true;

/**
 * Whether a spell with an {X} would be cast with an X that does something: the agent has at least as many
 * untapped lands and mana in its pool as the rest of the cost asks for plus the least X it wants, for each
 * {X} of the cost. That least X is 1 for an instant or sorcery (X = 0 does nothing) and `minXToSurvive` for a
 * creature that enters with X +1/+1 counters (issue 131, D-237: a 0/0 is dead on arrival at X = 0). Roughly:
 * a Signet's extra mana is not counted, which only makes the agent cautious. A permanent whose X does not
 * decide whether it lives (it enters with X counters on a body that survives, or does what it does at any
 * X) is not judged here.
 */
export function xSpellHasRoom(view: GameView, o: ObjectView): boolean {
  if (!hasXInCost(o)) return true;
  const least = o.types.includes('creature') ? minXToSurvive(o) : isNonPermanent(o) ? 1 : 0;
  if (least === 0) return true;
  const seat = view.seats.find((s) => s.id === view.viewer);
  const lands = view.battlefield.filter(
    (p) => p.controller === view.viewer && p.types.includes('land') && !p.tapped,
  ).length;
  const xs = (o.manaCost ?? []).filter((s) => s === 'X').length;
  return lands + (seat?.manaPool.length ?? 0) >= effectiveCost(o) + xs * least;
}

/**
 * Whether a cast of this spell is made for X = 0 whatever the agent wants (a cast for free or with an
 * alternative cost, CR 107.3b), and X = 0 is worth nothing: an instant or sorcery with an {X}, or a
 * creature that X keeps alive.
 */
export const needsPaidX = (o: ObjectView): boolean =>
  hasXInCost(o) && (isNonPermanent(o) || (o.types.includes('creature') && minXToSurvive(o) > 0));

const isNonPermanent = (o: ObjectView): boolean =>
  o.types.includes('instant') || o.types.includes('sorcery');
