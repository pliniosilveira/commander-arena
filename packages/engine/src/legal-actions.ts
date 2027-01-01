/**
 * The actions that answer a decision (`legalActionsForDecision`). A decision carries everything
 * needed, so the AI and the UI can list legal answers from the decision in their view without
 * reading hidden state. Where a decision accepts more answers than can be listed (any subset of
 * attackers, a choice among dozens of permanents) the list holds representative ones; the engine
 * still accepts every legal answer.
 */

import type { ObjectId } from './ids';
import { arrangementActions, orderedChoices } from './rules/arrange-choices';
import { cardTypeCovers, onePerCardTypeSets } from './rules/card-types-choice';
import { defaultDivision } from './rules/combat-flow';
import {
  crewChoices,
  distinctNameChoices,
  distinctNameSets,
  keepChoices,
} from './rules/crew-choices';
import { evidenceCovers } from './rules/evidence-choice';
import { enumerateParties } from './rules/party';
import { distinctAssignments } from './rules/sacrifice-groups';
import { shareACreatureType } from './rules/select';
import { sharesLandType } from './rules/share-type';
import { targetAnswerError } from './rules/target-answer';
import { withinTotalManaValueSets } from './rules/total-mana-value-choice';
import type { Action } from './state/actions';
import type { ChosenTarget } from './state/chosen';
import type { AttackTarget } from './state/combat-types';
import type { PendingDecision } from './state/decisions';

function combinations<T>(items: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (items.length < k) return [];
  const [head, ...rest] = items;
  if (head === undefined) return [];
  return [...combinations(rest, k - 1).map((c) => [head, ...c]), ...combinations(rest, k)];
}

/** Longest list of answers `legalActionsForDecision` builds for a choice among many permanents. */
const MAX_LISTED_CHOICES = 500;
/** The most parties a `chooseParty` decision lists (CR 700.8d); any legal party is accepted. */
const MAX_LISTED_PARTIES = 200;

/** Most combinations `firstCombinations` looks at while it waits for `limit` that `accept` takes. */
const MAX_COMBINATIONS_TRIED = 200_000;

/**
 * The first `limit` combinations of `k` items that `accept` takes (all of them by default), in the order
 * `combinations` lists them. The cap applies to the accepted ones, so a constraint on the whole answer (D-262:
 * cards that share a land type) cannot leave the list empty of answers that exist; the search for them stops after
 * `MAX_COMBINATIONS_TRIED` combinations.
 */
function firstCombinations<T>(
  items: readonly T[],
  k: number,
  limit: number,
  accept: (combination: readonly T[]) => boolean = () => true,
): T[][] {
  const out: T[][] = [];
  const chosen: T[] = [];
  let tried = 0;
  const walk = (start: number): void => {
    if (chosen.length === k) {
      tried += 1;
      if (accept(chosen)) out.push([...chosen]);
      return;
    }
    for (let i = start; i <= items.length - (k - chosen.length); i += 1) {
      chosen.push(items[i] as T);
      walk(i + 1);
      chosen.pop();
      if (out.length >= limit || tried >= MAX_COMBINATIONS_TRIED) return;
    }
  };
  walk(0);
  return out;
}

/** CR 205.3i (D-262): a choice whose cards have no land type in common is no answer; every choice is one without the option. */
function sharesTypeOf(
  types: Readonly<Record<ObjectId, readonly string[]>> | undefined,
): (chosen: readonly ObjectId[]) => boolean {
  return (chosen) => types === undefined || sharesLandType(chosen, types);
}

function range(from: number, to: number): number[] {
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
}

/** Longest list of triggers whose every order is listed; beyond it only two orders are. */
const ORDERS_LISTED_UP_TO = 5;

/** The orders (CR 603.3b) to offer for `n` triggers: all of them while that stays small. */
function triggerOrders(n: number): number[][] {
  const identity = Array.from({ length: n }, (_, i) => i);
  if (n > ORDERS_LISTED_UP_TO) return [identity, [...identity].reverse()];
  const permutations = (items: number[]): number[][] =>
    items.length <= 1
      ? [items]
      : items.flatMap((x, i) =>
          permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [x, ...rest]),
        );
  return permutations(identity);
}

/** Find one legal declaration that satisfies as many blocker requirements as possible. */
function requiredBlockDeclaration(
  d: Extract<PendingDecision, { kind: 'declareBlockers' }>,
): { blocker: ObjectId; attacker: ObjectId }[] {
  const requiredAttackers = d.attackers.filter((a) => a.mustBeBlocked === true);
  const requiredBlockers = d.candidates.filter((c) => c.mustBlock === true);
  // CR 509.1c (Treeshaker Chimera): every creature that can block a lure is a requirement of its own; a block of a lure obeys one.
  const lures = new Set(
    d.attackers.filter((a) => a.mustBeBlockedByAll === true).map((a) => a.attacker),
  );
  const lureRequirements = d.candidates.reduce(
    (n, c) => n + c.canBlock.filter((a) => lures.has(a)).length,
    0,
  );
  // CR 509.1c (`requireBlockOf`): each required block of one attacker by one creature is a requirement of its own.
  const specificMet = (blocks: readonly { blocker: ObjectId; attacker: ObjectId }[]) =>
    blocks.reduce(
      (n, b) =>
        n +
        (d.candidates
          .find((c) => c.blocker === b.blocker)
          ?.mustBlockAttackers?.filter((a) => a === b.attacker).length ?? 0),
      0,
    );
  const specificTotal = d.candidates.reduce((n, c) => n + (c.mustBlockAttackers?.length ?? 0), 0);
  const targetsForRequiredBlockers = new Set(requiredBlockers.flatMap((c) => c.canBlock));
  const candidates = d.candidates
    .filter(
      (c) =>
        c.mustBlock === true ||
        c.mustBlockAttackers !== undefined ||
        c.canBlock.some(
          (attacker) =>
            requiredAttackers.some((a) => a.attacker === attacker) ||
            lures.has(attacker) ||
            targetsForRequiredBlockers.has(attacker),
        ),
    )
    .sort((a, b) => Number(b.mustBlock === true) - Number(a.mustBlock === true));
  const score = (blocks: readonly { blocker: ObjectId; attacker: ObjectId }[]) =>
    requiredAttackers.filter(
      (a) => blocks.filter((b) => b.attacker === a.attacker).length >= a.minBlockers,
    ).length +
    requiredBlockers.filter((c) => blocks.some((b) => b.blocker === c.blocker)).length +
    blocks.filter((b) => lures.has(b.attacker)).length +
    specificMet(blocks);
  // CR 509.1b: "No more than one creature can block each combat": a declaration with more blockers is not one of the legal ones.
  const room = d.maxBlockers ?? Number.POSITIVE_INFINITY;
  const valid = (blocks: readonly { blocker: ObjectId; attacker: ObjectId }[]) =>
    new Set(blocks.map((b) => b.blocker)).size <= room &&
    d.attackers.every((a) => {
      const count = blocks.filter((b) => b.attacker === a.attacker).length;
      return (
        count === 0 ||
        (count >= a.minBlockers && (a.maxBlockers === undefined || count <= a.maxBlockers))
      );
    });
  const total =
    requiredAttackers.length + requiredBlockers.length + lureRequirements + specificTotal;
  let best: { blocker: ObjectId; attacker: ObjectId }[] = [];
  let bestScore = 0;
  let complete = total === 0;
  const assignment: { blocker: ObjectId; attacker: ObjectId }[] = [];
  const visited = new Set<string>();
  const search = (index: number): void => {
    if (complete) return;
    const key = `${index}|${new Set(assignment.map((b) => b.blocker)).size}|${d.attackers
      .map((a) => assignment.filter((b) => b.attacker === a.attacker).length)
      .join(
        ',',
      )}|${requiredBlockers.filter((c) => assignment.some((b) => b.blocker === c.blocker)).length}|${specificMet(assignment)}`;
    if (visited.has(key)) return;
    visited.add(key);
    if (index === candidates.length) {
      if (valid(assignment)) {
        const candidateScore = score(assignment);
        if (candidateScore > bestScore) {
          best = [...assignment];
          bestScore = candidateScore;
          complete = bestScore === total;
        }
      }
      return;
    }
    const candidate = candidates[index];
    if (candidate === undefined) return;
    // CR 509.1a: a creature that can block more than one attacker ("can block an additional creature each combat") is tried with every group of them up to its limit.
    const cap = Math.min(candidate.maxBlocks ?? 1, candidate.canBlock.length);
    const choose = (from: number, picked: number): void => {
      for (let i = from; i < candidate.canBlock.length; i++) {
        const attacker = candidate.canBlock[i];
        if (attacker === undefined) continue;
        const limit = d.attackers.find((a) => a.attacker === attacker)?.maxBlockers;
        const count = assignment.filter((b) => b.attacker === attacker).length;
        if (limit !== undefined && count >= limit) continue;
        assignment.push({ blocker: candidate.blocker, attacker });
        search(index + 1);
        if (!complete && picked + 1 < cap) choose(i + 1, picked + 1);
        assignment.pop();
        if (complete) return;
      }
    };
    if (new Set(assignment.map((b) => b.blocker)).size < room) choose(0, 0);
    if (complete) return;
    search(index + 1);
  };
  search(0);
  return best;
}

/**
 * Two ways to divide `total` among `n` targets, each getting at least 1: the rest on the last, the rest on the first (one way when they are the
 * same, none for n of 0 or a total that is too small).
 */
function divisions(n: number, total: number): number[][] {
  if (n === 0) return [[]];
  if (total < n) return [];
  const ones = Array.from({ length: n }, () => 1);
  const last = ones.map((v, i) => (i === n - 1 ? total - (n - 1) : v));
  const first = ones.map((v, i) => (i === 0 ? total - (n - 1) : v));
  return n === 1 ? [last] : [last, first];
}

export function legalActionsForDecision(d: PendingDecision): Action[] {
  const actions: Action[] = [];
  switch (d.kind) {
    case 'priority':
      for (const o of d.options) {
        if (o.kind === 'activateAbility') actions.push({ ...o });
        else actions.push(o);
      }
      return actions;
    case 'mulligan':
      actions.push({ kind: 'keepHand' });
      if (d.canMulligan) actions.push({ kind: 'takeMulligan' });
      return [...actions, { kind: 'concede' }];
    case 'mulliganBottom':
      return [
        ...combinations(d.hand, d.count).map((objects) => ({
          kind: 'chooseCards' as const,
          objects,
        })),
        { kind: 'concede' },
      ];
    case 'discard':
      return [
        ...combinations(d.hand, d.count).map((objects) => ({
          kind: 'chooseCards' as const,
          objects,
        })),
        { kind: 'concede' },
      ];
    case 'targets': {
      // Every combination of picks per slot (CR 601.2c), within each slot's bounds.
      let acc: ChosenTarget[][] = [[]];
      for (const spec of d.specs) {
        const options: ChosenTarget[][] = [];
        if (spec.divide !== undefined) {
          // CR 601.2d (D-145): a division comes with the targets: each gets 1 and the last one the rest, or the first one the rest. The
          // combinations are limited as a choice among many permanents is.
          for (let n = spec.min; n <= spec.max; n += 1) {
            for (const picks of firstCombinations(spec.legal, n, MAX_LISTED_CHOICES)) {
              const ways = divisions(n, spec.divide);
              // "Up to" (CR 601.2d): giving each target just 1 is a division too.
              if (spec.divideUpTo === true && n > 0 && n <= spec.divide) {
                const ones = Array.from({ length: n }, () => 1);
                if (!ways.some((w) => w.every((v, i) => v === ones[i]))) ways.push(ones);
              }
              for (const shares of ways) {
                options.push(picks.map((t, i) => ({ ...t, share: shares[i] as number })));
              }
            }
          }
        } else {
          for (let n = spec.min; n <= spec.max; n += 1) {
            // D-149: at most one target for each opponent.
            const groupsOf = (picks: readonly ChosenTarget[]) =>
              picks.map((t) => (t.kind === 'object' ? t.group : undefined));
            // D-386: "X target creature cards" from a long graveyard has more choices than can be listed: they are limited as a choice among many
            // permanents is (any legal answer is accepted all the same).
            options.push(
              ...firstCombinations(
                spec.legal,
                n,
                MAX_LISTED_CHOICES,
                (picks) =>
                  (spec.onePerGroup !== true ||
                    groupsOf(picks).every(
                      (g, i, all) => g === undefined || all.indexOf(g) === i,
                    )) &&
                  // CR 601.2c: "that each have a different mana value".
                  (spec.differentManaValues !== true ||
                    picks.every(
                      (t, i, all) =>
                        t.kind !== 'object' ||
                        all.findIndex((o) => o.kind === 'object' && o.manaValue === t.manaValue) ===
                          i,
                    )) &&
                  // CR 115.1, 404.1: "from a single graveyard".
                  (spec.sameGroup !== true ||
                    groupsOf(picks).every((g, _i, all) => g !== undefined && g === all[0])) &&
                  // CR 208.1: "with total power 10 or less".
                  (spec.totalPowerAtMost === undefined ||
                    picks.reduce((sum, t) => sum + (t.kind === 'object' ? (t.power ?? 0) : 0), 0) <=
                      spec.totalPowerAtMost) &&
                  // CR 202.3: "with total mana value X or less".
                  (spec.totalManaValueAtMost === undefined ||
                    picks.reduce(
                      (sum, t) => sum + (t.kind === 'object' ? (t.manaValue ?? 0) : 0),
                      0,
                    ) <= spec.totalManaValueAtMost) &&
                  // CR 115.1, 205.3m: "that share a creature type".
                  (spec.shareCreatureType !== true ||
                    shareACreatureType(
                      picks.map((t) => (t.kind === 'object' ? (t.creatureTypes ?? []) : [])),
                    )) &&
                  // CR 115.1: "with equal toughness".
                  (spec.equalToughness !== true ||
                    picks.every(
                      (t) =>
                        t.kind === 'object' &&
                        picks[0]?.kind === 'object' &&
                        t.toughness === picks[0].toughness,
                    )),
              ),
            );
          }
        }
        acc = acc.flatMap((a) => options.map((o) => [...a, ...o]));
        // D-344: the instances of a mode chosen more than once each have a slot, which makes the combinations grow with every instance: they are limited as
        // a choice among many permanents is (any legal answer is accepted all the same).
        if (d.specs.some((spec) => spec.instance !== undefined))
          acc = acc.slice(0, MAX_LISTED_CHOICES);
      }
      // CR 115.3 (D-151): "other targets": a slot that must differ from an earlier one lists only the answers that do.
      // CR 601.2h: nor are targets listed that make the spell cost more than its caster can pay.
      if (
        d.affordable !== undefined ||
        d.specs.some(
          (spec) =>
            spec.differentFrom !== undefined ||
            spec.differentFromAll !== undefined ||
            spec.sameControllerAs !== undefined,
        )
      ) {
        acc = acc.filter((targets) => targetAnswerError(d, targets) === null);
      }
      return [
        ...acc.map((targets) => ({ kind: 'chooseTargets' as const, targets })),
        // A triggered ability goes on the stack whatever the player thinks (CR 603.3d): no cancel. Nor does a copy of a
        // spell, which is on the stack already (CR 707.10c, D-129).
        // Mogg Assassin (CR 602.2b): nor does the player who chooses the slot the activator left to them.
        ...(d.forTrigger === true ||
        d.forCopy === true ||
        d.forChange === true ||
        d.forActivator !== undefined
          ? []
          : [{ kind: 'cancel' as const }]),
        { kind: 'concede' },
      ];
    }
    case 'payMana':
      // payManual is accepted when its taps pay the cost, but its options cannot be listed.
      return [{ kind: 'payAuto' }, { kind: 'cancel' }, { kind: 'concede' }];
    case 'commanderZone':
      return [{ kind: 'moveToCommandZone' }, { kind: 'declineCommandZone' }, { kind: 'concede' }];
    case 'choosePermanent':
      // CR 701.34a (D-149): a proliferate takes any number of permanents and players: nothing, everything, and each one alone.
      if (d.purpose === 'proliferate') {
        return [
          { kind: 'choosePermanents', objects: [] },
          { kind: 'choosePermanents', objects: [...d.legal], players: [...(d.players ?? [])] },
          ...d.legal.map((id) => ({ kind: 'choosePermanents' as const, objects: [id] })),
          ...(d.players ?? []).map((p) => ({
            kind: 'choosePermanents' as const,
            objects: [],
            players: [p],
          })),
          { kind: 'concede' },
        ];
      }
      // CR 701.67a: the sets of artifacts and creatures to tap for a waterbend cost that leave a cost the mana can pay (the decision lists them), the cost taken back with `cancel`.
      if (d.purpose === 'waterbendCost') {
        return [
          ...(d.choices ?? [[]]).map((objects) => ({
            kind: 'choosePermanents' as const,
            objects: [...objects],
          })),
          // Only a cost of an activation is taken back; a ward payment has `cancel` at its mana.
          ...(d.forCost ? [{ kind: 'cancel' as const }] : []),
          { kind: 'concede' },
        ];
      }
      // Every choice of between `min` and `max` of the legal permanents (CR 608.2d), up to a limit:
      // any legal choice is accepted, but a choice among dozens of permanents cannot be listed. A
      // crew cost (CR 702.122a) lists the subsets with enough total power instead.
      return [
        ...(d.groups !== undefined
          ? // CR 701.21a: the assignments of permanents to the parts of the cost ("Sacrifice a Swamp and a Forest").
            distinctAssignments(d.groups).map((objects) => ({
              kind: 'choosePermanents' as const,
              objects: [...objects],
            }))
          : d.distinctNames !== undefined || d.distinctPowers !== undefined
            ? distinctNameChoices(d)
            : d.maxTotalPower !== undefined
              ? keepChoices(d)
              : d.minTotalPower === undefined
                ? range(d.min, d.max)
                    .flatMap((n) => firstCombinations(d.legal, n, MAX_LISTED_CHOICES))
                    .slice(0, MAX_LISTED_CHOICES)
                    .map((objects) => ({ kind: 'choosePermanents' as const, objects }))
                : crewChoices(d)),
        // A sacrifice paid as a cost can be taken back (CR 733): the activation is rewound.
        ...(d.forCost ? [{ kind: 'cancel' as const }] : []),
        { kind: 'concede' },
      ];
    case 'chooseCards':
      // CR 702.47a, 702.47b: the cards spliced onto a spell: nothing, or the cards of one payable set, in the orders their text could happen (sets of up to three cards in every
      // order; a larger one, which a hand almost never holds, in the order listed: any other order is accepted all the same).
      if (d.payableSets !== undefined) {
        return [
          { kind: 'chooseCards' as const, objects: [] },
          ...d.payableSets
            .flatMap((set) => (set.length <= 3 ? orderedChoices(set, set.length) : [set]))
            .slice(0, MAX_LISTED_CHOICES)
            .map((objects) => ({ kind: 'chooseCards' as const, objects })),
          ...(d.forCost ? [{ kind: 'cancel' as const }] : []),
          { kind: 'concede' },
        ];
      }
      // D-139: a discard "unless you discard an artifact card": the cards that alone will do, and the full count.
      if (d.orSingle !== undefined) {
        const alone = d.orSingle;
        const single = alone.map((id) => [id]);
        const full = firstCombinations(d.legal, d.max, MAX_LISTED_CHOICES).filter(
          (c) => c.length !== 1 || !alone.some((id) => id === c[0]),
        );
        return [
          ...[...single, ...full]
            .slice(0, MAX_LISTED_CHOICES)
            .map((objects) => ({ kind: 'chooseCards' as const, objects })),
          { kind: 'concede' },
        ];
      }
      // CR 205.2a: "any number of cards with four or more card types among them": every subset cannot be listed (a graveyard holds dozens of cards), so the answers
      // listed are nothing, the small sets that reach the minimum and everything that qualifies; any other legal set is accepted all the same (see card-types-choice.ts).
      if (d.minCardTypes !== undefined) {
        return [
          ...cardTypeCovers(d.legal, d.minCardTypes, MAX_LISTED_CHOICES).map((objects) => ({
            kind: 'chooseCards' as const,
            objects,
          })),
          { kind: 'concede' },
        ];
      }
      // CR 701.59a: "you may collect evidence 8": nothing, the minimal sets that reach the total mana value and everything; any other legal set is accepted all the same (see evidence-choice.ts).
      if (d.minTotalManaValue !== undefined) {
        return [
          ...evidenceCovers(d.legal, d.minTotalManaValue, MAX_LISTED_CHOICES).map((objects) => ({
            kind: 'chooseCards' as const,
            objects,
          })),
          // A cost paid can be taken back (CR 733): the cast is rewound.
          ...(d.forCost ? [{ kind: 'cancel' as const }] : []),
          { kind: 'concede' },
        ];
      }
      // CR 205.2a (Grime Gorger): "up to one card of each card type": nothing, the largest sets with no card type twice and each card alone; any other legal set is accepted all the same.
      if (d.onePerCardType !== undefined) {
        return [
          ...onePerCardTypeSets(d.legal, d.onePerCardType, MAX_LISTED_CHOICES).map((objects) => ({
            kind: 'chooseCards' as const,
            objects,
          })),
          { kind: 'concede' },
        ];
      }
      // CR 202.3 (Technomancer): "any number of cards with total mana value 6 or less": nothing, the largest sets within the limit and each card alone; any other legal set is accepted all the same.
      if (d.maxTotalManaValue !== undefined) {
        return [
          ...withinTotalManaValueSets(d.legal, d.maxTotalManaValue, MAX_LISTED_CHOICES).map(
            (objects) => ({ kind: 'chooseCards' as const, objects }),
          ),
          { kind: 'concede' },
        ];
      }
      // CR 208.1 (Moorland Rescuer): "any number of cards with total power X or less": nothing, the largest sets within the limit and each card alone; any other legal set is accepted all the same.
      if (d.maxTotalPower !== undefined) {
        return [
          ...withinTotalManaValueSets(d.legal, d.maxTotalPower, MAX_LISTED_CHOICES).map(
            (objects) => ({ kind: 'chooseCards' as const, objects }),
          ),
          { kind: 'concede' },
        ];
      }
      // CR 201.2b (Eerie Ultimatum): "any number of cards with different names": nothing, the largest legal choice and each card alone; any other legal set is accepted all the same.
      if (d.distinctNames !== undefined) {
        return [
          ...distinctNameSets(d).map((objects) => ({ kind: 'chooseCards' as const, objects })),
          { kind: 'concede' },
        ];
      }
      // Every choice of between `min` and `max` of the legal cards (CR 701.23, 701.9), up to a
      // limit, like choosePermanent. A search lists the empty choice (find nothing) first. Putting
      // cards on top of the library is ordered: the first chosen ends up on top, so the order is
      // part of the answer.
      return [
        ...(d.purpose === 'putOnTop'
          ? range(d.min, d.max).flatMap((n) => orderedChoices(d.legal, n, MAX_LISTED_CHOICES))
          : range(d.min, d.max).flatMap((n) =>
              firstCombinations(d.legal, n, MAX_LISTED_CHOICES, (chosen) => {
                if (!sharesTypeOf(d.shareLandType)(chosen)) return false;
                const graveyards = d.sameGraveyard;
                if (
                  graveyards !== undefined &&
                  new Set(chosen.map((id) => graveyards[id])).size > 1
                )
                  return false;
                // CR 202.3 (D-230): the mana values may not add up to more than the limit; checked while combining so a long list still reaches the sets that fit.
                const total = d.totalManaValue;
                return (
                  total === undefined ||
                  chosen.reduce((sum, id) => sum + (total.values[id] ?? 0), 0) <= total.limit
                );
              }),
            )
        )
          // CR 202.3 (D-230): a choice whose mana values add up to more than the limit is no answer.
          .filter(
            (objects) =>
              d.totalManaValue === undefined ||
              objects.reduce((n, id) => n + (d.totalManaValue?.values[id] ?? 0), 0) <=
                d.totalManaValue.limit,
          )
          .slice(0, MAX_LISTED_CHOICES)
          .map((objects) => ({ kind: 'chooseCards' as const, objects })),
        // A discard paid as a cost can be taken back (CR 733): the cast or activation is rewound.
        ...(d.forCost === true ? [{ kind: 'cancel' as const }] : []),
        { kind: 'concede' },
      ];
    case 'arrangeCards':
      // CR 701.22a, 701.25a: where each card looked at goes, and in what order (see arrange-choices).
      return [...arrangementActions(d), { kind: 'concede' }];
    case 'orderTriggers':
      return [
        ...triggerOrders(d.triggers.length).map((order) => ({
          kind: 'orderTriggers' as const,
          order,
        })),
        { kind: 'concede' },
      ];
    case 'confirmOptional':
      return [
        { kind: 'acceptOptional' },
        { kind: 'declineOptional' },
        // The kicker question can be taken back (CR 733): the cast is rewound.
        // The gift question too (D-135).
        ...(d.purpose === 'kicker' ||
        d.purpose === 'gift' ||
        d.purpose === 'costChoice' ||
        d.purpose === 'buyback' ||
        d.purpose === 'offspring' ||
        d.purpose === 'conspire' ||
        d.purpose === 'waterbend' ||
        d.purpose === 'payLifeColorReduction' ||
        d.purpose === 'exert'
          ? [{ kind: 'cancel' as const }]
          : []),
        { kind: 'concede' },
      ];
    case 'chooseOption':
      // CR 614.12a: one action per option, in the decision's order (every creature type, or five colors).
      // CR 201.2: "choose a nonland card name" is free text, so these are only the suggestions; with none to suggest, the name of the permanent that asks is one.
      return [
        ...((d.purpose === 'cardName' || d.purpose === 'resolvingCardName') &&
        d.options.length === 0 &&
        d.sourceName !== ''
          ? [d.sourceName]
          : d.options
        ).map((option) => ({ kind: 'chooseOption' as const, option })),
        // CR 733: the counters removed to pay a cost can be taken back, which rewinds the activation.
        ...(d.forCost === true ? [{ kind: 'cancel' as const }] : []),
        { kind: 'concede' },
      ];
    case 'chooseX':
      // CR 107.3a: every value from the least to the most the controller could pay, one action each;
      // the announcement can be taken back (CR 733): the cast or activation is rewound.
      return [
        ...(d.values ?? range(d.min, d.max)).map((value) => ({
          kind: 'chooseX' as const,
          value,
        })),
        // D-151: "pay any amount of {R}" is asked while an ability resolves: there is no cast to rewind.
        ...(d.purpose === 'payAnyAmount' || d.purpose === 'drawUpTo' || d.purpose === 'chooseNumber'
          ? []
          : [{ kind: 'cancel' as const }]),
        { kind: 'concede' },
      ];
    case 'chooseModes':
      // CR 700.2a: one action per legal set of modes; the choice of a spell or an activated ability can be
      // taken back (CR 733), a triggered ability's cannot.
      return [
        ...d.sets.map((modes) => ({ kind: 'chooseModes' as const, modes: [...modes] })),
        ...(d.forTrigger === true ? [] : [{ kind: 'cancel' as const }]),
        { kind: 'concede' },
      ];
    case 'chooseParty':
      // CR 700.8d: the parties the creatures allow, the fullest first (up to a limit; any legal party is accepted, the empty one included).
      return [
        ...enumerateParties(d.slots, MAX_LISTED_PARTIES).map((party) => ({
          kind: 'chooseParty' as const,
          party,
        })),
        { kind: 'concede' },
      ];
    case 'choosePayOptions':
      // CR 601.2f-h (D-120): the answers the engine worked out leave a cost the mana can pay: the empty one
      // when everything can be paid in mana, the planner's own set and sets near it. Any other set that pays
      // for a different mana each is accepted too. The choice can be taken back (CR 733).
      return [
        ...d.choices.map((objects) => ({
          kind: 'choosePayOptions' as const,
          objects: [...objects],
        })),
        { kind: 'cancel' },
        { kind: 'concede' },
      ];
    case 'declareAttackers': {
      // Any legal subset is accepted; listing every subset is not possible, so the list holds the
      // common ones: no attack, each creature alone at each target, and everyone at each target.
      // CR 508.1d: a creature that attacks each combat if able is in every declaration (`mustAttack`),
      // so "no attack" is listed only when none is required and the others come with the required ones.
      // CR 508.1h (D-125): attacking a taxed target costs mana; a declaration the player could not pay for is
      // not listed (the decision's `attackCosts` says how many attackers each taxed target can take), and a
      // required creature is declared at a target that costs nothing.
      const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
      const costOf = (target: AttackTarget) => d.attackCosts?.find((c) => same(c.target, target));
      // Whether `attacker` pays to attack `target`: the target is taxed and the tax is on every creature or on this one.
      const paysAt = (attacker: ObjectId, target: AttackTarget) => {
        const c = costOf(target);
        return c !== undefined && (c.attackers === undefined || c.attackers.includes(attacker));
      };
      // Only the creatures that pay at a target count against it (`attackers`, absent: every one).
      const payable = (attacks: readonly { attacker: ObjectId; target: AttackTarget }[]) =>
        (d.attackCosts ?? []).every(
          (c) =>
            attacks.filter(
              (a) =>
                same(a.target, c.target) &&
                (c.attackers === undefined || c.attackers.includes(a.attacker)),
            ).length <= c.affordable,
        );
      const roomForAll = (attacks: readonly { target: AttackTarget }[]) =>
        (d.maxAttackers === undefined || attacks.length <= d.maxAttackers) &&
        (d.attackLimits ?? []).every(
          (l) => attacks.filter((a) => same(a.target, l.target)).length <= l.max,
        );
      const targets = [
        ...new Map(
          d.candidates.flatMap((c) => c.targets).map((t) => [JSON.stringify(t), t] as const),
        ).values(),
      ];
      // CR 508.1b (Master Warcraft, 2008 ruling): the creatures another player chose attack, and the active player says what each attacks. The list holds that player's own declaration
      // first, then each creature of the group alone aimed at each other target it can attack (the rest keep what they were given), and the whole group aimed at each target all can attack.
      if (d.chosenAttacks !== undefined) {
        const chosen = d.chosenAttacks;
        const canAttack = (attacker: ObjectId, target: AttackTarget) =>
          (d.candidates.find((c) => c.attacker === attacker)?.targets ?? []).some((t) =>
            same(t, target),
          );
        const aimed = chosen.flatMap((one) =>
          targets
            .filter((t) => canAttack(one.attacker, t))
            .map((t) => chosen.map((c) => (c.attacker === one.attacker ? { ...c, target: t } : c))),
        );
        const all = targets
          .filter((t) => chosen.every((c) => canAttack(c.attacker, t)))
          .map((t) => chosen.map((c) => ({ attacker: c.attacker, target: t })));
        const lists = [chosen.map((c) => ({ ...c })), ...aimed, ...all]
          .filter(payable)
          .filter(roomForAll);
        const unique = [...new Map(lists.map((l) => [JSON.stringify(l), l] as const)).values()];
        return [
          ...unique.map((attacks) => ({ kind: 'declareAttackers' as const, attacks })),
          { kind: 'concede' },
        ];
      }
      // CR 508.1d with CR 508.1c: the requirements are obeyed as far as the limits let them be. `mustAttack` lists the creatures under the most requirements
      // first, so with "No more than one creature can attack each combat" the first ones attack; a permanent with a limit of its own takes no more than it allows.
      const capOf = (t: AttackTarget) => d.attackLimits?.find((l) => same(l.target, t))?.max;
      const required = (target: AttackTarget | null) => {
        const out: { attacker: ObjectId; target: AttackTarget }[] = [];
        const taken = (t: AttackTarget) => out.filter((a) => same(a.target, t)).length;
        for (const attacker of d.mustAttack) {
          if (d.maxAttackers !== undefined && out.length >= d.maxAttackers) break;
          const free = (d.candidates.find((c) => c.attacker === attacker)?.targets ?? []).filter(
            (t) => !paysAt(attacker, t) && taken(t) < (capOf(t) ?? Number.POSITIVE_INFINITY),
          );
          const at =
            free.find((t) => target !== null && same(t, target)) ??
            free.find((t) => capOf(t) === undefined) ??
            free[0];
          if (at !== undefined) out.push({ attacker, target: at });
        }
        return out;
      };
      // CR 508.1d (Seeker of Slaanesh): "no attack" is not a declaration when the player must attack with at least one creature.
      const base =
        d.mustAttack.length === 0
          ? d.mustAttackWithOne === true
            ? []
            : [[]]
          : (targets.length === 0 ? [null] : targets).map((t) => required(t));
      const alone = d.candidates
        .filter((c) => !d.mustAttack.includes(c.attacker))
        .flatMap((c) =>
          c.targets.map((target) => [...required(target), { attacker: c.attacker, target }]),
        );
      // With one candidate "everyone" is the same action as "alone": list it once. A taxed target takes as many
      // attackers as can be paid for.
      const everyone = targets.flatMap((target) => {
        const taxed = costOf(target);
        const others = d.candidates.filter(
          (c) => !d.mustAttack.includes(c.attacker) && c.targets.some((t) => same(t, target)),
        );
        if (taxed === undefined) {
          return d.candidates.length > 1 &&
            d.candidates.every((c) => c.targets.some((t) => same(t, target)))
            ? [d.candidates.map((c) => ({ attacker: c.attacker, target }))]
            : [];
        }
        const paying = others.filter((c) => paysAt(c.attacker, target));
        const kept = [
          ...others.filter((c) => !paysAt(c.attacker, target)),
          ...paying.slice(0, taxed.affordable),
        ];
        return others.length > 1
          ? [[...required(target), ...kept.map((c) => ({ attacker: c.attacker, target }))]]
          : [];
      });
      // CR 506.5, 508.1a ("~ can't attack alone"): a declaration whose only attacker has it is refused, so it is not listed; the creature is listed with each other candidate instead.
      const barred = d.cantAttackAlone ?? [];
      const notAlone = (attacks: readonly { attacker: ObjectId }[]) =>
        attacks.length !== 1 || !barred.includes((attacks[0] as { attacker: ObjectId }).attacker);
      const withPartner = barred.flatMap((one) =>
        d.candidates
          .filter((c) => c.attacker !== one && !d.mustAttack.includes(c.attacker))
          .flatMap((c) =>
            c.targets.flatMap((target) =>
              (d.candidates.find((x) => x.attacker === one)?.targets ?? [])
                .filter((t) => same(t, target))
                .map((t) => [
                  ...required(t),
                  { attacker: one, target: t },
                  { attacker: c.attacker, target },
                ]),
            ),
          ),
      );
      const lists = [...base, ...alone, ...everyone, ...withPartner]
        .filter(notAlone)
        .filter(payable)
        .filter(roomForAll);
      const unique = [...new Map(lists.map((l) => [JSON.stringify(l), l] as const)).values()];
      return [
        ...unique.map((attacks) => ({ kind: 'declareAttackers' as const, attacks })),
        { kind: 'concede' },
      ];
    }
    case 'declareBlockers': {
      // Any legal assignment is accepted; the list holds no block and each single block.
      const minBlockers = new Map(d.attackers.map((a) => [a.attacker, a.minBlockers] as const));
      // CR 509.1c: no player is required to pay a cost to block, so the requirements bind only the creatures that block for free (`mustBlock` is never on one that pays).
      const paying = (blocker: ObjectId) =>
        d.blockCost !== undefined &&
        d.blockCost.cost.length > 0 &&
        (d.blockCost.blockers === undefined || d.blockCost.blockers.includes(blocker));
      const freeD = { ...d, candidates: d.candidates.filter((c) => !paying(c.blocker)) };
      const required = freeD.candidates.filter((c) => c.mustBlock === true);
      const requiredAttackers =
        freeD.candidates.length > 0 &&
        (d.attackers.some((a) => a.mustBeBlocked === true || a.mustBeBlockedByAll === true) ||
          freeD.candidates.some((c) => c.mustBlockAttackers !== undefined));
      if (required.length > 0 || requiredAttackers) {
        return [
          { kind: 'declareBlockers', blocks: requiredBlockDeclaration(freeD) },
          { kind: 'concede' },
        ];
      }
      const single = d.candidates.flatMap((c) =>
        c.canBlock
          .filter((attacker) => (minBlockers.get(attacker) ?? 1) <= 1)
          .filter(() => required.length === 0 || c.mustBlock === true)
          .map((attacker) => ({
            kind: 'declareBlockers' as const,
            blocks: [{ blocker: c.blocker, attacker }],
          })),
      );
      // CR 506.5, 509.1a ("~ can't block alone"): a lone block by a creature that has it is refused, so it is not listed; each such creature is listed with one other candidate instead.
      const barred = d.cantBlockAlone ?? [];
      const singleOk = single.filter(
        (a) => !barred.includes((a.blocks[0] as { blocker: ObjectId }).blocker),
      );
      const pairs = barred.flatMap((one) => {
        const mine = d.candidates.find((c) => c.blocker === one);
        const partner = d.candidates.find(
          (c) =>
            c.blocker !== one &&
            c.canBlock.some((x) => (minBlockers.get(x) ?? 1) <= 1) &&
            (d.maxBlockers === undefined || d.maxBlockers >= 2),
        );
        const attacker = mine?.canBlock.find((x) => (minBlockers.get(x) ?? 1) <= 2);
        const partnerAttacker = partner?.canBlock.find((x) => (minBlockers.get(x) ?? 1) <= 1);
        return mine === undefined ||
          partner === undefined ||
          attacker === undefined ||
          partnerAttacker === undefined
          ? []
          : [
              {
                kind: 'declareBlockers' as const,
                blocks: [
                  { blocker: one, attacker },
                  { blocker: partner.blocker, attacker: partnerAttacker },
                ],
              },
            ];
      });
      // D-149: a block costs mana when something taxes it; a creature that pays is listed only when one can be paid for.
      const room = d.maxBlockers === undefined || d.maxBlockers >= 1;
      const affordable = (b: { blocks: readonly { blocker: ObjectId }[] }) =>
        b.blocks.every((x) => !paying(x.blocker) || (d.blockCost?.affordable ?? 0) >= 1);
      return [
        ...(required.length === 0 ? [{ kind: 'declareBlockers' as const, blocks: [] }] : []),
        ...(room ? singleOk.filter(affordable) : []),
        ...(room ? pairs.filter(affordable) : []),
        { kind: 'concede' },
      ];
    }
    case 'assignDamage':
      // Any legal division is accepted; the list holds the default (lethal to each blocker in order).
      return [
        { kind: 'assignDamage', assignments: defaultDivision(d.choices) },
        { kind: 'concede' },
      ];
    default: {
      const unreachable: never = d;
      return unreachable;
    }
  }
}
