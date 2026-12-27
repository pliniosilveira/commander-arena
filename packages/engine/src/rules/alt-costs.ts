/**
 * The costs a card adds to or swaps into casting: the kicker or multikicker cost (CR 702.33a, 702.33c, an additional cost)
 * and the flashback cost (CR 702.34a, an alternative cost, CR 118.9). Both are read from the face's
 * printed keyword; `validateCard` allows one of each and only `mana` (and, for kicker, `payLife`)
 * costs, so the helpers here can add the two kinds up without any other case.
 */
import type {
  AlternativeCost,
  Cost,
  Keyword,
  NamedAlternativeKind,
  ObjectFilter,
} from '../ast/types';
import type { CardFace } from '../cards/definition';

function keywordCost(
  face: CardFace | null,
  kind:
    | 'kicker'
    | 'multikicker'
    | 'flashback'
    | 'replicate'
    | 'squad'
    | 'escalate'
    | 'entwine'
    | 'buyback'
    | 'offspring'
    | 'splice',
): readonly Cost[] | null {
  for (const a of face?.abilities ?? []) {
    if (a.kind !== 'keyword') continue;
    const k: Keyword = a.keyword;
    if (k.kind === kind) return k.cost;
  }
  return null;
}

/** The kicker cost of the face, or null when it has no kicker (CR 702.33a). */
export function kickerCostOf(face: CardFace | null): readonly Cost[] | null {
  return keywordCost(face, 'kicker');
}

/** The two kicker costs of the face's "Kicker [A] and/or [B]" (CR 702.33b), in printed order, or null when it has none. */
export function kickerAndOrCostsOf(face: CardFace | null): readonly (readonly Cost[])[] | null {
  for (const a of face?.abilities ?? []) {
    if (a.kind === 'keyword' && a.keyword.kind === 'kickerAndOr') return a.keyword.costs;
  }
  return null;
}

/** "Kicker {X}. X can't be 0." (CR 702.33a, 107.3a): whether the face's kicker cost has an {X} that must be announced as at least 1. */
export function kickerXNotZero(face: CardFace | null): boolean {
  return (face?.abilities ?? []).some(
    (a) => a.kind === 'keyword' && a.keyword.kind === 'kicker' && a.keyword.xNotZero === true,
  );
}

/** The buyback cost of the face, or null when it has none (CR 702.27a): an optional additional cost, mana only. */
export function buybackCostOf(face: CardFace | null): readonly Cost[] | null {
  return keywordCost(face, 'buyback');
}

/** The splice cost of the face, or null when it has none (CR 702.47a): the additional cost of the spell the card is spliced onto, mana only. */
export function spliceCostOf(face: CardFace | null): readonly Cost[] | null {
  return keywordCost(face, 'splice');
}

/** The offspring cost of the face, or null when it has none (CR 702.175a): an optional additional cost, mana only. */
export function offspringCostOf(face: CardFace | null): readonly Cost[] | null {
  return keywordCost(face, 'offspring');
}

/** The multikicker cost of the face, or null when it has none (CR 702.33c: a kicker cost paid any number of times). */
export function multikickerCostOf(face: CardFace | null): readonly Cost[] | null {
  return keywordCost(face, 'multikicker');
}

/** The replicate cost of the face, or null when it has none (CR 702.56a, D-129): paid any number of times as the spell is cast. */
export function replicateCostOf(face: CardFace | null): readonly Cost[] | null {
  return keywordCost(face, 'replicate');
}

/** The squad cost of the face, or null when it has none (CR 702.157a): paid any number of times as the spell is cast. */
export function squadCostOf(face: CardFace | null): readonly Cost[] | null {
  return keywordCost(face, 'squad');
}

/** The entwine cost of the face, or null when it has none (CR 702.42a): paid when every mode of the spell is chosen. */
export function entwineCostOf(face: CardFace | null): readonly Cost[] | null {
  return keywordCost(face, 'entwine');
}

/** The escalate cost of the face, or null when it has none (CR 702.120a, D-145): paid for each mode chosen beyond the first. */
export function escalateCostOf(face: CardFace | null): readonly Cost[] | null {
  return keywordCost(face, 'escalate');
}

/**
 * The cost "for each target beyond the first" of the face's spell, or null when it has none (D-641, CR 601.2f; Strive is an ability word, CR 207.2c): the static ability
 * `costPerExtraTarget` of the spell itself, which works on the stack (CR 113.6d). Mana only (`validateCard`).
 */
export function costPerExtraTargetOf(face: CardFace | null): readonly Cost[] | null {
  for (const a of face?.abilities ?? []) {
    if (a.kind === 'static' && a.static.kind === 'costPerExtraTarget') return a.static.cost;
  }
  return null;
}

/** Whether a mode of the face's modal spell has a cost listed before its effect (CR 700.2h, 702.183a, D-433): Tiered. */
export function hasModeCosts(face: CardFace | null): boolean {
  return face?.spell?.modes?.some((m) => m.cost !== undefined) === true;
}

/**
 * The costs of the modes in `chosen` (indexes of the face's modes), to be paid as additional costs of the spell (CR 700.2h: "if more than one such mode is chosen, all
 * additional costs must be paid"; D-433). A mode with no cost adds none; mana only (`validateCard`), so the helpers that add mana up read them like the other costs.
 */
export function modeCostsOf(face: CardFace | null, chosen: readonly number[]): readonly Cost[] {
  const modes = face?.spell?.modes;
  if (modes === undefined) return [];
  return chosen.flatMap((i) => modes[i]?.cost ?? []);
}

/** Whether the face has "Gift a card" (CR 702.174a, D-135): the caster may promise an opponent a gift as the spell is cast. */
export function hasGift(face: CardFace | null): boolean {
  return face?.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'gift') === true;
}

/** Whether the face has Aftermath (CR 702.127a): a half of a split card that is cast only from a graveyard and is exiled when it leaves the stack. */
export function hasAftermath(face: CardFace | null): boolean {
  return (
    face?.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'aftermath') === true
  );
}

/** The cost of whichever kicker ability the face has, kicker or multikicker (CR 702.33c), or null. */
export function kickerLikeCostOf(face: CardFace | null): readonly Cost[] | null {
  return kickerCostOf(face) ?? multikickerCostOf(face);
}

/**
 * The alternative cost of the card's own "You may cast this card from your graveyard by paying {2}{W} rather than paying its mana cost" (CR 118.9, D-656), or null when the face has
 * no such ability (or its ability has no cost of its own).
 */
export function graveyardCostOf(face: CardFace | null): readonly Cost[] | null {
  for (const a of face?.abilities ?? []) {
    if (
      a.kind === 'static' &&
      a.static.kind === 'castFromGraveyard' &&
      a.static.cost !== undefined
    ) {
      return a.static.cost;
    }
  }
  return null;
}

/** Helbrute (CR 601.2b, 118.8): "... by exiling another creature card from your graveyard in addition to paying its other costs": true when the face has such an ability. */
export function graveyardExilesCreatureOf(face: CardFace | null): boolean {
  return (face?.abilities ?? []).some(
    (a) =>
      a.kind === 'static' &&
      a.static.kind === 'castFromGraveyard' &&
      a.static.exileCreatureCard === true,
  );
}

/**
 * "You may cast this card from your graveyard by removing six counters from among creatures you control in addition to paying its other costs." (Quilled Greatwurm; CR 601.2b, 118.8,
 * 122.1): the counters the card's own ability has removed when it is cast from the graveyard through it, or null.
 */
export function graveyardCountersOf(
  face: CardFace | null,
): { readonly count: number; readonly among: ObjectFilter } | null {
  for (const a of face?.abilities ?? []) {
    if (
      a.kind === 'static' &&
      a.static.kind === 'castFromGraveyard' &&
      a.static.removeCounters !== undefined
    ) {
      return { count: a.static.removeCounters, among: { types: ['creature'], controller: 'you' } };
    }
  }
  return null;
}

/**
 * "You may cast this card from your graveyard by discarding a card in addition to paying its other costs." (Dragon Man, CR 601.2b, 118.8): the cards of the hand discarded as an additional cost
 * when the card is cast from the graveyard through its own ability, 0 when the face has no such ability.
 */
export function graveyardDiscardOf(face: CardFace | null): number {
  for (const a of face?.abilities ?? []) {
    if (
      a.kind === 'static' &&
      a.static.kind === 'castFromGraveyard' &&
      a.static.discard !== undefined
    ) {
      return a.static.discard;
    }
  }
  return 0;
}

/**
 * CR 702.152a, 601.2a ("You may cast this card from your graveyard using its blitz ability."): whether the face has that permission and lists a blitz cost to use it with. It is a
 * permission to cast the card for its blitz cost only, never for its mana cost (`mayCastFromGraveyard` does not read it).
 */
export function mayCastBlitzFromGraveyard(face: CardFace | null): boolean {
  return (
    alternativeOf(face, 'blitz') !== null &&
    face?.abilities.some(
      (a) =>
        a.kind === 'static' && a.static.kind === 'castFromGraveyard' && a.static.using === 'blitz',
    ) === true
  );
}

/** The flashback cost of the face, or null when it has no flashback (CR 702.34a). */
export function flashbackCostOf(face: CardFace | null): readonly Cost[] | null {
  return keywordCost(face, 'flashback');
}

/**
 * The flashback cost a card is cast for when something gave it flashback with the cost equal to its mana cost (CR 702.34a, 118.9: `grantFlashbackToGraveyardCards`,
 * `gainFlashbackFromManaCost`): its mana cost, as a mana cost; null when it has none (a cost equal to nothing cannot be paid, CR 202.1b).
 */
export function manaCostAsFlashbackCost(face: CardFace | null): readonly Cost[] | null {
  const symbols = face?.manaCost;
  return symbols === undefined || symbols === null || symbols.length === 0
    ? null
    : [{ kind: 'mana', symbols }];
}

/** The alternative cost of `kind` the face lists (`CardFace.alternativeCosts`, D-121), or null. */
export function alternativeOf<K extends AlternativeCost['kind']>(
  face: CardFace | null,
  kind: K,
): Extract<AlternativeCost, { kind: K }> | null {
  const found = face?.alternativeCosts?.find((a) => a.kind === kind);
  return (found as Extract<AlternativeCost, { kind: K }> | undefined) ?? null;
}

/**
 * The filter of the card of the hand an evoke cost exiles ("Evoke—Exile a red card from your hand", CR 702.74a, 118.9), or undefined when the face's evoke cost is mana only
 * (or it has none).
 */
export function evokeExileOf(face: CardFace | null): ObjectFilter | undefined {
  const alt = face?.alternativeCosts?.find((a) => a.kind === 'evoke');
  return alt !== undefined && 'exileFromHand' in alt ? alt.exileFromHand : undefined;
}

/**
 * The filter of the card of the hand an alternative cost exiles as part of it (CR 118.9, 118.3, 601.2b; Force of Will: "You may pay 1 life and exile a blue card from your hand rather than pay
 * this spell's mana cost"): an evoke cost, a `payLife` cost or a `payMana` cost may name one. Undefined when the face's cost of that kind has none (or it has no such cost).
 */
export function altExileOf(
  face: CardFace | null,
  kind: 'evoke' | 'payLife' | 'payMana',
): ObjectFilter | undefined {
  const alt = face?.alternativeCosts?.find((a) => a.kind === kind);
  return alt !== undefined && 'exileFromHand' in alt ? alt.exileFromHand : undefined;
}

/** How many cards of the hand the alternative cost of that kind exiles (CR 118.9, Commandeer: two); one where it names no number. */
export function altExileCountOf(
  face: CardFace | null,
  kind: 'evoke' | 'payLife' | 'payMana',
): number {
  const alt = face?.alternativeCosts?.find((a) => a.kind === kind);
  return alt !== undefined && 'exileFromHandCount' in alt ? (alt.exileFromHandCount ?? 1) : 1;
}

/** CR 702.37b (Megamorph): whether the face's morph cost is a megamorph cost, one that puts a +1/+1 counter on the permanent as it is turned face up. */
export function megamorphCostOf(face: CardFace | null): boolean {
  const morph = face?.alternativeCosts?.find((a) => a.kind === 'morph');
  return morph !== undefined && 'megamorph' in morph && morph.megamorph === true;
}

/** CR 702.37e, 118.3 (Gift of Doom: "Morph—Sacrifice another creature."): the filter of the permanent the face's morph cost sacrifices as the permanent is turned face up, or null when it is mana only. */
export function turnUpSacrificeOfFace(face: CardFace | null): ObjectFilter | null {
  const morph = face?.alternativeCosts?.find((a) => a.kind === 'morph');
  return morph !== undefined && 'turnUpSacrifice' in morph ? (morph.turnUpSacrifice ?? null) : null;
}

/** CR 702.37e, 118.3 ("Morph—Return two Islands you control to their owner's hand."): the permanents the face's morph cost returns as the permanent is turned face up, or null. */
export function turnUpReturnOfFace(
  face: CardFace | null,
): { readonly filter: ObjectFilter; readonly count: number } | null {
  const morph = face?.alternativeCosts?.find((a) => a.kind === 'morph');
  return morph !== undefined && 'turnUpReturn' in morph ? (morph.turnUpReturn ?? null) : null;
}

/** The cost of the named alternative cost (overload, ...) the face lists, or null (D-121). */
export function namedAlternativeCostOf(
  face: CardFace | null,
  kind: NamedAlternativeKind,
): readonly Cost[] | null {
  return alternativeOf(face, kind)?.cost ?? null;
}

/**
 * The madness cost of the card the face is the front of, as it is cast (CR 702.35a): the one the face lists, else its mana cost ("The madness cost is equal to its mana cost", Falkenrath
 * Gorger: a card is cast for its madness cost only after the engine has found that it has madness, printed or given, so a face with none of its own is a given one). Null for a face with
 * no mana cost either (CR 118.6).
 */
export function madnessCostOfFace(face: CardFace | null): readonly Cost[] | null {
  const printed = namedAlternativeCostOf(face, 'madness');
  if (printed !== null) return printed;
  const symbols = face?.manaCost;
  return symbols === undefined || symbols === null || symbols.length === 0
    ? null
    : [{ kind: 'mana', symbols }];
}

/** The mana symbols of the `mana` costs in a list, in order (the planner pays these). */
export function manaSymbolsOf(costs: readonly Cost[]): string[] {
  return costs.flatMap((c) => (c.kind === 'mana' ? [...c.symbols] : []));
}
