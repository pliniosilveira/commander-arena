/**
 * Replacement effects of a permanent that modify how it enters the battlefield (CR 614.1c,
 * 614.12): "enters tapped" (possibly "unless ..."), "enters with counters", and the shock land's
 * "As this enters, you may pay 2 life. If you don't, it enters tapped". The zone-change pipeline
 * (zones.ts) and token creation (tokens.ts) both read them here, so they cannot disagree. The choice
 * "As this enters, choose a creature type" (CR 614.12a, D-100) is asked by those two too, before the
 * permanent enters; `entersChoice` says which question a face asks.
 *
 * CR 614.12: the permanent's own replacement effects are applied as it enters, looking at the game
 * as it would be with the permanent not yet on the battlefield. That is how the state is when
 * `moveObject` calls these: the object has left its old zone and is not yet on the battlefield.
 */
import type { Ability, Amount, Condition, Cost, CountAmount, Replacement } from '../ast/types';
import type { GameState } from '../state/types';
import type { ChoiceKind } from './chosen';
import { type ConditionContext, evaluateCondition } from './conditions';
import { finalChapterOf, hasReadAhead, isSaga, LORE } from './saga';

function replacementsOf(abilities: readonly Ability[]): Replacement[] {
  return abilities.flatMap((a) => (a.kind === 'replacement' ? [a.replacement] : []));
}

/**
 * Whether an "enters tapped" replacement applies: one with no condition always does; one with an
 * `unless` applies when the condition does not hold (CR 614.1c).
 */
export function entersTapped(
  state: GameState,
  abilities: readonly Ability[],
  ctx: ConditionContext,
): boolean {
  return replacementsOf(abilities).some(
    (r) =>
      r.kind === 'entersTapped' &&
      (r.unless === undefined || !evaluateCondition(state, r.unless, ctx)),
  );
}

/** The cost of "you may pay ... if you don't, it enters tapped" on these abilities, if any. */
export function entersPayment(abilities: readonly Ability[]): readonly Cost[] | null {
  for (const r of replacementsOf(abilities)) {
    if (r.kind === 'entersTappedUnlessPays') return r.cost;
  }
  return null;
}

/** CR 614.1d, 122.1i: the rad counters of "You may have ~ enter tapped. If you do, you get two rad counters" on these abilities, or null. A face has at most one question. */
export function entersMayTapRad(abilities: readonly Ability[]): number | null {
  for (const r of replacementsOf(abilities)) {
    if (r.kind === 'entersTappedMayGainRad') return r.rad;
  }
  return null;
}

/** The "you may reveal / behold ... If you don't, it enters tapped" of these abilities (D-208), or null. A face has at most one question. */
export function entersReveal(
  abilities: readonly Ability[],
): Extract<Replacement, { kind: 'entersTappedUnlessReveals' }> | null {
  for (const r of replacementsOf(abilities)) {
    if (r.kind === 'entersTappedUnlessReveals') return r;
  }
  return null;
}

/**
 * The question "As this enters, choose a creature type / a color" these abilities ask as the permanent
 * enters (CR 614.12a, D-100), or null. `validateCard` allows one question per face, so the first is it.
 */
export function entersChoice(abilities: readonly Ability[]): ChoiceKind | null {
  for (const r of replacementsOf(abilities)) {
    if (r.kind === 'asEntersChoose') return r.what;
  }
  // CR 702.155b, 714.3b (D-151): a Saga with read ahead chooses a number as it enters, a choice among "1" to its final chapter.
  return hasReadAhead(abilities) ? 'option' : null;
}

/**
 * What these abilities choose as the permanent becomes attached (`asAttachedChoose`, CR 607.2d), or null: a color it keeps as `GameObject.chosen.color` (Sanctuary Blade), or a
 * card name and creature type it keeps as `chosen.cardName` and `.creatureType` (Psychic Paper).
 */
export function attachedChoiceKinds(abilities: readonly Ability[]): readonly ChoiceKind[] {
  return replacementsOf(abilities).flatMap((r): ChoiceKind[] => {
    if (r.kind !== 'asAttachedChoose') return [];
    return r.what === 'color' ? ['color'] : ['cardName', 'creatureType'];
  });
}

/** Whether `node`, or anything inside it, is a `choosePlayer` that the permanent keeps (`remember`, Triarch Stalker). */
function keepsChosenPlayer(node: unknown): boolean {
  if (node === null || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some(keepsChosenPlayer);
  const o = node as { readonly kind?: unknown; readonly remember?: unknown };
  if (o.kind === 'choosePlayer' && o.remember === true) return true;
  return Object.values(o).some(keepsChosenPlayer);
}

/** Whether one of these abilities chooses an opponent that the permanent keeps as `GameObject.chosen.player` (CR 607.2d, Triarch Stalker), though it asks nothing as it enters. */
export function remembersChosenPlayer(abilities: readonly Ability[]): boolean {
  return keepsChosenPlayer(abilities);
}

/** The ability "As this enters, you may have it become a copy of ..." these abilities have (D-151), or null. A face has at most one. */
export function entersCopyOf(
  abilities: readonly Ability[],
): Extract<Replacement, { kind: 'entersAsCopy' }> | null {
  for (const r of replacementsOf(abilities)) {
    if (r.kind === 'entersAsCopy') return r;
  }
  return null;
}

/** The color "As this enters, choose a color other than blue" leaves out (issue 184), or undefined when any color may be chosen. */
export function entersColorExcept(abilities: readonly Ability[]): string | undefined {
  for (const r of replacementsOf(abilities)) {
    if (r.kind === 'asEntersChoose' && r.what === 'color') return r.except;
  }
  return undefined;
}

/** The names "As this enters, choose Khans or Dragons" offers (D-151), or none when the abilities ask no such question. */
export function entersOptions(abilities: readonly Ability[]): readonly string[] {
  for (const r of replacementsOf(abilities)) {
    if (
      r.kind === 'asEntersChoose' &&
      (r.what === 'option' || r.what === 'cardType' || r.what === 'eachPlayerOption')
    ) {
      // Cloud Key (CR 205.2a): "choose artifact, creature, enchantment, instant, or sorcery": a card type choice among the types listed; none listed offers every card type.
      return r.options ?? [];
    }
  }
  // CR 702.155b (D-151): "choose a number between one and this Saga's final chapter number".
  if (hasReadAhead(abilities)) {
    return Array.from({ length: finalChapterOf(abilities) }, (_, i) => String(i + 1));
  }
  return [];
}

/** The life a payment asks for. Only `payLife` costs exist in an `entersTappedUnlessPays`. */
export function lifeOf(cost: readonly Cost[]): number {
  return cost.reduce(
    (n, c) => n + (c.kind === 'payLife' && typeof c.amount === 'number' ? c.amount : 0),
    0,
  );
}

/** CR 614.12, 706.1 (Neverwinter Hydra): the number of sides of the dice "As this enters, roll X d6" rolls, or null when the abilities roll none as the permanent enters. */
export function entersRollSides(abilities: readonly Ability[]): number | null {
  for (const r of replacementsOf(abilities)) {
    if (r.kind === 'asEntersRollDice') return r.sides;
  }
  return null;
}

/**
 * The counters the permanent enters with (CR 122.6, 614.1c), added to `base`. `x` is the X of the spell
 * the permanent came from, which "enters with X counters" reads (CR 107.3m); 0 for a permanent that was
 * not cast: put onto the battlefield by an effect, or a token (CR 107.3g). `escaped` says the permanent escaped
 * (CR 702.138b: its spell was cast from a graveyard for its escape cost), which "escapes with" counters need
 * (CR 702.138c, D-124); without it those are not put on it.
 */
export function entersWithCounters(
  abilities: readonly Ability[],
  base: Readonly<Record<string, number>> = {},
  x = 0,
  escaped = false,
  /** Reads a `countOf` as the permanent enters (D-131): "for each Zombie card in your graveyard". */
  counted: (
    count:
      | CountAmount
      | Extract<
          Amount,
          {
            kind:
              | 'diedThisTurn'
              | 'aggregate'
              | 'manaSpent'
              | 'greatestCountOfAnOpponent'
              | 'greatestCardsDrawnByAnOpponent';
          }
        >,
  ) => number = () => 0,
  /** The times the spell the permanent came from was kicked (D-254, CR 702.33c): "for each time it was kicked". 0 for a permanent that was not cast. */
  kicks = 0,
  /** The counters the permanent removed from other permanents as it entered (Sin, Unending Cataclysm, `asEntersRemoveCounters`): what `countersRemovedAsEntered` reads. 0 for one that removed none. */
  removed = 0,
  /** The total of the dice the permanent rolled as it entered (Neverwinter Hydra, `asEntersRollDice`): what `diceTotalAsEntered` reads. 0 for one that rolled none. */
  rolled = 0,
  /** The option the permanent chose as it entered (`asEntersChoose` of `what` `option`): the kind of counter an `entersWithCounters` with `ofChosenOption` puts on it (Denry Klin). */
  chosenOption: string | null = null,
  /** The times the controller cast their commanders from the command zone (CR 903.8): what `commanderCasts` reads (The Swarmlord). */
  commanderCasts = 0,
  /** The permanent came from a spell cast from its caster's hand (CR 601.2a): an `entersWithCounters` with `unlessCastFromHand` puts nothing on it (Epochrasite). */
  castFromHand = false,
  /** Whether the condition of an `entersWithCounters` with `onlyIf` holds as the permanent enters (Dust Animus, CR 614.12): read without it on the battlefield. */
  holds: (condition: Condition) => boolean = () => false,
): Record<string, number> {
  let counters: Record<string, number> = { ...base };
  // CR 702.63a (Vanishing): "This permanent enters with N time counters on it"; each instance works separately (CR 702.63c).
  for (const a of abilities) {
    if (a.kind === 'keyword' && a.keyword.kind === 'vanishing' && a.keyword.count !== undefined) {
      counters = { ...counters, time: (counters.time ?? 0) + a.keyword.count };
    }
  }
  // CR 702.32a (Fading): "This permanent enters with N fade counters on it"; each instance works separately (CR 702.32b).
  for (const a of abilities) {
    if (a.kind === 'keyword' && a.keyword.kind === 'fading') {
      counters = { ...counters, fade: (counters.fade ?? 0) + a.keyword.count };
    }
  }
  // CR 702.58a (Graft): "This permanent enters with N +1/+1 counters on it"; each instance works separately (CR 702.58b).
  for (const a of abilities) {
    if (a.kind === 'keyword' && a.keyword.kind === 'graft') {
      counters = { ...counters, '+1/+1': (counters['+1/+1'] ?? 0) + a.keyword.count };
    }
  }
  // CR 702.43a (Modular): "This permanent enters with N +1/+1 counters on it"; each instance works separately (CR 702.43b).
  for (const a of abilities) {
    if (a.kind === 'keyword' && a.keyword.kind === 'modular') {
      counters = { ...counters, '+1/+1': (counters['+1/+1'] ?? 0) + a.keyword.count };
    }
  }
  // CR 702.156a (Ravenous): "This permanent enters with X +1/+1 counters on it"; each instance works separately.
  for (const a of abilities) {
    if (a.kind === 'keyword' && a.keyword.kind === 'ravenous' && x > 0) {
      counters = { ...counters, '+1/+1': (counters['+1/+1'] ?? 0) + x };
    }
  }
  for (const r of replacementsOf(abilities)) {
    if (r.kind === 'entersWithCounters') {
      if (r.ifEscaped === true && !escaped) continue;
      // CR 702.33d (Kicker), 614.1c: "If this permanent was kicked, it enters with ...": the spell was kicked (`kicks` counts its kicks).
      if (r.onlyIfKicked === true && kicks < 1) continue;
      // Epochrasite (CR 601.2a, 614.1c): "if you didn't cast it from your hand".
      if (r.unlessCastFromHand === true && castFromHand) continue;
      // The Myojin (CR 601.2a, 614.1c): "if you cast it from your hand": a permanent put onto the battlefield any other way, and a token, gets none.
      if (r.onlyIfCastFromHand === true && !castFromHand) continue;
      // CR 614.1c, 614.12 (Dust Animus): "If you control five or more untapped lands, this creature enters with ...": the condition as it enters.
      if (r.onlyIf !== undefined && !holds(r.onlyIf)) continue;
      const count =
        typeof r.count === 'number'
          ? r.count
          : r.count.kind === 'countOf' ||
              r.count.kind === 'diedThisTurn' ||
              r.count.kind === 'manaSpent' ||
              r.count.kind === 'greatestCountOfAnOpponent' ||
              r.count.kind === 'greatestCardsDrawnByAnOpponent' ||
              r.count.kind === 'aggregate'
            ? counted(r.count)
            : r.count.kind === 'sum'
              ? r.count.of.reduce<number>(
                  (n, part) => n + (typeof part === 'number' ? part : counted(part)),
                  0,
                )
              : r.count.kind === 'timesKicked'
                ? kicks
                : r.count.kind === 'countersRemovedAsEntered'
                  ? removed * (r.count.times ?? 1)
                  : r.count.kind === 'diceTotalAsEntered'
                    ? rolled
                    : r.count.kind === 'commanderCasts'
                      ? commanderCasts * (r.count.times ?? 1)
                      : x * (r.count.times ?? 1);
      // CR 614.12a (Denry Klin): "your choice of a +1/+1, first strike, or vigilance counter": the kind the controller chose as it entered.
      const kind = r.ofChosenOption === true ? chosenOption : r.counter;
      if (kind !== null && count > 0) {
        counters = { ...counters, [kind]: (counters[kind] ?? 0) + count };
      }
    }
  }
  return counters;
}

/**
 * CR 714.3a: a Saga enters with a lore counter on it, added to `base`. CR 714.3b (D-151): a Saga with read ahead enters with the number of
 * lore counters it chose instead (`abilities` and the `chosen` answer say), added to `base` too.
 */
export function entersAsSaga(
  subtypes: readonly string[],
  base: Readonly<Record<string, number>> = {},
  abilities: readonly Ability[] = [],
  chosen: { readonly option?: string } | null = null,
): Record<string, number> {
  if (!isSaga(subtypes)) return { ...base };
  const picked = hasReadAhead(abilities) ? Number(chosen?.option) : Number.NaN;
  const lore = Number.isInteger(picked) && picked >= 1 ? picked : 1;
  return { ...base, [LORE]: (base[LORE] ?? 0) + lore };
}
