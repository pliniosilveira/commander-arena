// `pnpm corpus:families`: the ranked work list of the card support routines. It groups the
// unparsed abilities of the unsupported cards into FAMILIES (one grammar gap or one missing engine
// feature each), and orders the families by the cards that become fully supported when they are
// fixed, weighted by popularity.
//
// Pure data in, pure data out: no parser, no file and no clock here (the pipeline's diagnosis of
// each ability comes in as `Blocker`), so the tests run on plain objects.
//
// Honesty: the `likely` class is a first guess from the diagnosis, never a verdict. The playbook's
// step 3 (CARD_SUPPORT_PLAYBOOK.md) decides T, P, K, S or O after reading the CR and the code.

import { cardWeight, round6 } from './backlog.ts';

/** One unparsed ability of a card, as the pipeline diagnosed it. */
export interface Blocker {
  readonly text: string;
  readonly closestRule: string;
  readonly reason: string;
  readonly needs: readonly string[];
  readonly stoppedAt: string;
  readonly reference: string;
}

/** An unsupported card, as the families need it. */
export interface FamilyCard {
  readonly name: string;
  readonly rank: number | null;
  readonly blockers: readonly Blocker[];
  /** Reasons that are not a parse failure (layout, card type, printed values, validation). */
  readonly otherReasons: readonly string[];
}

export type FamilyKind = 'engine-feature' | 'grammar' | 'no-rule' | 'reference' | 'engine-unnamed';

/** The first guess at the playbook class of a family; see the header of this file. */
export const LIKELY: Readonly<Record<FamilyKind, string>> = {
  'engine-feature': 'P/K/S (engine feature missing)',
  grammar: 'T? (a rule is near)',
  'no-rule': 'T? or P (no rule began)',
  reference: 'T (unbound pronoun)',
  'engine-unnamed': 'P/S (feature not named)',
};

export interface Family {
  /** Stable id: the kind, then what the family is about. */
  readonly id: string;
  readonly kind: FamilyKind;
  readonly likely: string;
  readonly closestRule: string;
  /** The missing engine feature, for `engine-feature`; empty otherwise. */
  readonly feature: string;
  /** The words the grammar stopped at, normalised, for `grammar`. */
  readonly stopPhrase: string;
  /** Distinct unsupported cards with an ability in this family. */
  readonly cards: number;
  readonly weight: number;
  /** Cards that this family alone keeps from being supported. */
  readonly soloCards: number;
  readonly soloWeight: number;
  /** Distinct normalised shapes in the family (how scattered its wording is). */
  readonly shapes: number;
  /** Up to EXAMPLES distinct real ability lines, the most popular card's first. */
  readonly examples: readonly string[];
  /** The most popular cards, at most TOP_CARDS. */
  readonly topCards: readonly string[];
}

export interface Step {
  readonly family: Family;
  /** Cards that become fully supported at this step, beyond the earlier steps. */
  readonly newCards: number;
  readonly newWeight: number;
  readonly totalCards: number;
  readonly totalWeight: number;
}

/** The families that share a closest rule (or a missing feature): a grammar area, not a work item. */
export interface RuleGroup {
  readonly key: string;
  readonly kind: FamilyKind;
  readonly families: number;
  /** Families of this group with at least BATCH_MIN cards: the ones worth a batch of their own. */
  readonly batchable: number;
  /** Distinct unsupported cards with an ability in the group. */
  readonly cards: number;
  readonly weight: number;
}

/** A family of at least this many cards is a batch; below it the wording is a one-off. */
export const BATCH_MIN = 3;

export interface FamilyReport {
  /** Every family, heaviest first. */
  readonly families: readonly Family[];
  /** The greedy order: each step is the family that completes the most weight given the earlier ones. */
  readonly steps: readonly Step[];
  /** The same greedy order, by the number of cards completed first (popularity breaks ties). */
  readonly stepsByCards: readonly Step[];
  /** The families rolled up by the grammar rule they stopped near, or by the missing feature. */
  readonly rules: readonly RuleGroup[];
  readonly unsupportedCards: number;
  /** Unsupported cards that no grammar or engine work alone can support (another reason blocks them). */
  readonly blockedByOther: number;
  readonly otherReasons: readonly { readonly reason: string; readonly cards: number }[];
}

export const EXAMPLES = 5;
export const TOP_CARDS = 10;
/** Words of the stuck text that name a phrase. */
export const STOP_WORDS = 5;

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const COLORS = /\b(white|blue|black|red|green|colorless|multicolored|monocolored)\b/g;
const BASIC_TYPES = /\b(plains|island|swamp|mountain|forest|wastes)\b/g;
const NUMBERS =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|x|\d+|twice|half|double|triple)\b/g;
const SUBJECTS =
  /\b(you|your|yours|an opponent|each opponent|target opponent|that player|target player|each player|its controller|its owner)\b/g;

/**
 * The wording of a text with its variable parts replaced, so that "each land is a Swamp" and
 * "each land is a Forest" are one shape. Lower case, no punctuation but braces and slashes.
 */
export function skeleton(text: string): string {
  return text
    .toLowerCase()
    .replace(/["“”.,;:!?()]/g, ' ')
    .replace(COLORS, '{color}')
    .replace(BASIC_TYPES, '{basic}')
    .replace(SUBJECTS, '{who}')
    .replace(NUMBERS, 'n')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The first words of the stuck text, normalised: the phrase the grammar could not read. */
export function stopPhrase(stoppedAt: string): string {
  return skeleton(stoppedAt).split(' ').slice(0, STOP_WORDS).join(' ');
}

interface Keyed {
  readonly id: string;
  readonly kind: FamilyKind;
  readonly closestRule: string;
  readonly feature: string;
  readonly stopPhrase: string;
}

/**
 * The families one unparsed ability belongs to. A not-runnable ability belongs to one family per
 * missing feature (the feature is the unit of engine work); every other kind belongs to one.
 */
export function keysOf(blocker: Blocker): Keyed[] {
  const rule = blocker.closestRule;
  if (blocker.reason === 'notRunnable') {
    const needs = [...new Set(blocker.needs)].sort(compare);
    if (needs.length === 0) {
      return [
        {
          id: `engine-unnamed: ${rule}`,
          kind: 'engine-unnamed',
          closestRule: rule,
          feature: '',
          stopPhrase: '',
        },
      ];
    }
    return needs.map((feature) => ({
      id: `engine-feature: ${feature}`,
      kind: 'engine-feature' as const,
      closestRule: rule,
      feature,
      stopPhrase: '',
    }));
  }
  if (blocker.reason === 'unboundReference') {
    const word = skeleton(blocker.reference) || 'unknown';
    return [
      {
        id: `reference: ${word}`,
        kind: 'reference',
        closestRule: rule,
        feature: '',
        stopPhrase: word,
      },
    ];
  }
  const phrase = stopPhrase(blocker.stoppedAt);
  const kind: FamilyKind = rule === 'none' ? 'no-rule' : 'grammar';
  return [
    {
      id: `${kind}: ${rule} | ${phrase}`,
      kind,
      closestRule: rule,
      feature: '',
      stopPhrase: phrase,
    },
  ];
}

interface Bucket {
  readonly key: Keyed;
  readonly cards: Set<string>;
  readonly solo: Set<string>;
  readonly shapes: Set<string>;
  /** [popularity weight, text], to pick the examples. */
  readonly lines: Map<string, number>;
}

/** Cards and weights, by the best rank a name has (a name can be listed twice). */
function weightsOf(cards: readonly FamilyCard[]): Map<string, number> {
  const weights = new Map<string, number>();
  for (const card of cards) {
    weights.set(card.name, Math.max(weights.get(card.name) ?? 0, cardWeight(card.rank)));
  }
  return weights;
}

function popular(
  names: Iterable<string>,
  weights: ReadonlyMap<string, number>,
): { name: string; weight: number }[] {
  return [...names]
    .map((name) => ({ name, weight: weights.get(name) ?? 0 }))
    .sort((a, b) => b.weight - a.weight || compare(a.name, b.name));
}

function sumWeight(names: Iterable<string>, weights: ReadonlyMap<string, number>): number {
  let sum = 0;
  for (const { weight } of popular(names, weights)) sum += weight;
  return round6(sum);
}

export function buildFamilies(input: readonly FamilyCard[], maxSteps = 40): FamilyReport {
  // The same card name twice (a split card read as two entries): the first wins.
  const seen = new Set<string>();
  const cards = input.filter((card) => {
    if (seen.has(card.name)) return false;
    seen.add(card.name);
    return true;
  });
  const weights = weightsOf(cards);
  const byPopularity = [...cards].sort(
    (a, b) => (weights.get(b.name) ?? 0) - (weights.get(a.name) ?? 0) || compare(a.name, b.name),
  );

  const buckets = new Map<string, Bucket>();
  for (const card of byPopularity) {
    const all = new Set<string>();
    for (const blocker of card.blockers) {
      for (const key of keysOf(blocker)) {
        all.add(key.id);
        const bucket = buckets.get(key.id) ?? {
          key,
          cards: new Set<string>(),
          solo: new Set<string>(),
          shapes: new Set<string>(),
          lines: new Map<string, number>(),
        };
        buckets.set(key.id, bucket);
        bucket.cards.add(card.name);
        bucket.shapes.add(skeleton(blocker.text));
        if (!bucket.lines.has(blocker.text)) bucket.lines.set(blocker.text, bucket.lines.size);
      }
    }
    const [only] = all;
    if (all.size === 1 && only !== undefined && card.otherReasons.length === 0) {
      buckets.get(only)?.solo.add(card.name);
    }
  }

  const families: Family[] = [...buckets.values()].map((bucket) => ({
    id: bucket.key.id,
    kind: bucket.key.kind,
    likely: LIKELY[bucket.key.kind],
    closestRule: bucket.key.closestRule,
    feature: bucket.key.feature,
    stopPhrase: bucket.key.stopPhrase,
    cards: bucket.cards.size,
    weight: sumWeight(bucket.cards, weights),
    soloCards: bucket.solo.size,
    soloWeight: sumWeight(bucket.solo, weights),
    shapes: bucket.shapes.size,
    // Insertion order is the most popular card's lines first (cards were visited that way).
    examples: [...bucket.lines.keys()].slice(0, EXAMPLES),
    topCards: popular(bucket.cards, weights)
      .slice(0, TOP_CARDS)
      .map((item) => item.name),
  }));
  families.sort((a, b) => b.weight - a.weight || b.cards - a.cards || compare(a.id, b.id));

  const reasonCounts = new Map<string, number>();
  for (const card of cards) {
    for (const reason of new Set(card.otherReasons)) {
      reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1);
    }
  }
  const byId = new Map(families.map((f) => [f.id, f]));
  return {
    families,
    steps: greedy(byPopularity, weights, byId, maxSteps, 'weight'),
    stepsByCards: greedy(byPopularity, weights, byId, maxSteps, 'cards'),
    rules: ruleGroups(families, buckets, weights),
    unsupportedCards: cards.length,
    blockedByOther: cards.filter((card) => card.otherReasons.length > 0).length,
    otherReasons: [...reasonCounts.entries()]
      .map(([reason, count]) => ({ reason, cards: count }))
      .sort((a, b) => b.cards - a.cards || compare(a.reason, b.reason)),
  };
}

function ruleGroups(
  families: readonly Family[],
  buckets: ReadonlyMap<string, Bucket>,
  weights: ReadonlyMap<string, number>,
): RuleGroup[] {
  const groups = new Map<
    string,
    { kind: FamilyKind; families: number; batchable: number; cards: Set<string> }
  >();
  for (const family of families) {
    const key = family.kind === 'engine-feature' ? family.feature : family.closestRule;
    const id = `${family.kind}: ${key}`;
    const group = groups.get(id) ?? {
      kind: family.kind,
      families: 0,
      batchable: 0,
      cards: new Set(),
    };
    group.families += 1;
    if (family.cards >= BATCH_MIN) group.batchable += 1;
    for (const name of buckets.get(family.id)?.cards ?? []) group.cards.add(name);
    groups.set(id, group);
  }
  return [...groups.entries()]
    .map(([key, group]) => ({
      key,
      kind: group.kind,
      families: group.families,
      batchable: group.batchable,
      cards: group.cards.size,
      weight: sumWeight(group.cards, weights),
    }))
    .sort((a, b) => b.cards - a.cards || b.weight - a.weight || compare(a.key, b.key));
}

/**
 * The order in which to fix families: each step takes the family whose fixing (together with the
 * earlier ones) completes the most weight of cards (or the most cards, for the `cards` metric); ties go to the family that clears the most
 * requirements of cards still blocked, then to the id. A card with another reason never counts.
 * Order matters because a card with two families only completes when both are fixed.
 */
function greedy(
  cards: readonly FamilyCard[],
  weights: ReadonlyMap<string, number>,
  families: ReadonlyMap<string, Family>,
  maxSteps: number,
  metric: 'weight' | 'cards',
): Step[] {
  const open = cards
    .filter((card) => card.otherReasons.length === 0 && card.blockers.length > 0)
    .map((card) => ({
      name: card.name,
      weight: weights.get(card.name) ?? 0,
      needs: new Set(card.blockers.flatMap((blocker) => keysOf(blocker).map((key) => key.id))),
    }));
  const fixed = new Set<string>();
  const steps: Step[] = [];
  let totalCards = 0;
  let totalWeight = 0;
  for (let step = 0; step < maxSteps; step++) {
    // Count, per candidate family, what fixing it completes and how many needs it clears.
    const gain = new Map<string, { cards: number; weight: number; cleared: number }>();
    for (const card of open) {
      const remaining = [...card.needs].filter((id) => !fixed.has(id));
      if (remaining.length === 0) continue;
      for (const id of remaining) {
        const entry = gain.get(id) ?? { cards: 0, weight: 0, cleared: 0 };
        entry.cleared += card.weight / remaining.length;
        if (remaining.length === 1) {
          entry.cards += 1;
          entry.weight += card.weight;
        }
        gain.set(id, entry);
      }
    }
    const best = [...gain.entries()].sort(
      (a, b) =>
        (metric === 'cards' ? b[1].cards - a[1].cards : 0) ||
        b[1].weight - a[1].weight ||
        b[1].cleared - a[1].cleared ||
        b[1].cards - a[1].cards ||
        compare(a[0], b[0]),
    )[0];
    const family = best === undefined ? undefined : families.get(best[0]);
    if (best === undefined || family === undefined) break;
    fixed.add(best[0]);
    // Every card still open whose needs are all fixed now was completed by this step.
    let newCards = 0;
    let newWeight = 0;
    for (let i = open.length - 1; i >= 0; i--) {
      const card = open[i];
      if (card === undefined || ![...card.needs].every((id) => fixed.has(id))) continue;
      newCards += 1;
      newWeight += card.weight;
      open.splice(i, 1);
    }
    totalCards += newCards;
    totalWeight = round6(totalWeight + newWeight);
    steps.push({ family, newCards, newWeight: round6(newWeight), totalCards, totalWeight });
  }
  return steps;
}
