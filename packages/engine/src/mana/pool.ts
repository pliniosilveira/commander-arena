/**
 * The mana pool (CR 106.4) holds typed mana objects with an optional spend restriction
 * (SPEC 17.1 A5; CR 106.6). Helpers here are pure: they return new arrays.
 */
import type { ManaColor, ManaObject, ManaRestriction } from './types';

/** What the mana is about to be spent on: a spell with these types, or an ability. */
export type SpendTarget =
  | {
      readonly types: readonly string[];
      readonly subtypes?: readonly string[];
      /**
       * D-351 (CR 609.4b): "mana of any type can be spent to cast that spell": any mana pays any mana symbol of the spell's cost, colored or colorless. The restriction
       * of the mana itself and the snow of {S} are not about its type and still apply.
       */
      readonly anyType?: true;
      /**
       * Issue 144 (CR 609.4b): "you may spend mana as though it were mana of any color to cast that spell": a mana of a color pays any colored symbol of the spell's cost. Colorless mana
       * is no color, so it still pays generic mana only.
       */
      readonly anyColor?: true;
      /** The mana value of the spell as it is cast (CR 202.3e: an {X} counts as the value announced on the stack, 0 elsewhere); read by a `qualities` restriction. */
      readonly manaValue?: number;
      /** Whether its mana cost has an {X} (CR 107.3); read by a `qualities` restriction. */
      readonly hasX?: boolean;
      /** The colors of the spell as it is cast (`W`, `U`, `B`, `R`, `G`); read by a `monocolored` restriction (issue 144, CR 105.2a). */
      readonly colors?: readonly string[];
      /** The zone the spell is cast from (CR 601.2a); read by a `fromGraveyard` restriction (issue 102, CR 106.6). */
      readonly castFrom?: string;
      /** Whether the spell's owner is not the player who casts it (CR 108.3); read by a `notOwned` restriction (Thieving Varmint, CR 106.6). */
      readonly notOwnedByCaster?: boolean;
      /** Whether the spell is a commander (CR 903.3), cast from the command zone or elsewhere; read by a `commander` restriction (Queen's Diamond, CR 106.6). */
      readonly isCommander?: boolean;
      /** Whether the spell has devoid as it is cast (CR 702.114a); read by a `devoid` restriction (issue 115, Corrupted Crossroads). */
      readonly devoid?: boolean;
      /** Whether the spell is legendary as it is cast (CR 205.4a); read by an `orLegendary` restriction (CR 106.6). */
      readonly legendary?: boolean;
      /** Whether the spell is a card that has foretell (a foretell cost of its own, CR 702.143a); read by a `foretell` restriction (Niko Defies Destiny, CR 106.6). */
      readonly hasForetell?: boolean;
    }
  /** An activated ability; with `source` (D-151) the card types and subtypes of the permanent it belongs to. */
  | {
      readonly ability: true;
      /**
       * The cost of turning a permanent face up (CR 116.2b, 701.40b): a special action, so not an ability. Only mana without a restriction, mana that can't pay generic costs and
       * mana restricted to turning permanents face up may pay it (CR 106.6).
       */
      readonly turnFaceUp?: true;
      /**
       * The cost of foretelling a card (CR 116.2h, 702.143a): a special action, so not an ability. Only mana without a restriction, mana that can't pay generic costs, mana that can't be
       * spent on a nonartifact spell and mana restricted to foretelling may pay it (CR 106.6).
       */
      readonly foretell?: true;
      /** The activation cost has an {X} (CR 107.3, 602.2b). */
      readonly hasX?: true;
      /**
       * "Spend only mana of the chosen color to activate this ability" (issue 144, CR 602.2b): only mana of this color pays the cost; `null` when no color was chosen, so no mana can.
       * Read by the payment planner (`mana/payment.ts`), which leaves out the pool mana and the source outcomes of any other color.
       */
      readonly onlyColor?: ManaColor | null;
      /**
       * "You may spend blue mana as though it were mana of any color to activate those abilities" (Grell Philosopher, CR 609.4b): blue mana pays a colored symbol of any color of the
       * cost (not generic-only mana, and no other color or colorless mana). Read by the payment planner.
       */
      readonly blueAsAnyColor?: true;
      /**
       * "You may spend mana as though it were mana of any color to pay the activation costs of this artifact's abilities" (Manascape Refractor, CR 609.4b): a mana of a color pays any
       * colored symbol of the cost. Colorless mana is no color, so it still pays generic mana only. Read by the payment planner.
       */
      readonly anyColor?: true;
      /**
       * "You may spend mana as though it were mana of any color to activate abilities of creatures you control" (Agatha's Soul Cauldron, CR 609.4b): every mana, colorless
       * included, pays a colored symbol of the cost. Read by the payment planner.
       */
      readonly anyMana?: true;
      readonly source?: {
        readonly types: readonly string[];
        readonly subtypes: readonly string[];
        /** Its colors (CR 105.2), read by a `colorless` restriction with `alsoAbilities` (issue 115); left out, not known to be colorless. */
        readonly colors?: readonly string[];
        /** Whether it is a permanent on the battlefield (CR 109.2), read by `abilitiesOfPermanents` (issue 115); left out, not. */
        readonly onBattlefield?: boolean;
      };
    };

export function emptyPool(): ManaObject[] {
  return [];
}

/** Add mana to a pool (CR 106.4). Returns a new array; neither input is mutated. */
export function addToPool(pool: readonly ManaObject[], mana: readonly ManaObject[]): ManaObject[] {
  return [...pool, ...mana];
}

/**
 * May mana with this restriction be spent on the target? CR 106.6 (mana spend restrictions).
 * A `spellTypes` restriction is met by a spell with at least one of the listed types and never
 * by an ability; an empty list therefore matches nothing. `abilitiesOnly` is met by abilities
 * only. No restriction always passes.
 */
export function restrictionAllows(
  restriction: ManaRestriction | null,
  target: SpendTarget,
): boolean {
  if (restriction === null) return true;
  const isAbility = 'ability' in target;
  // CR 106.6 (Powerstone): "can't be spent to cast a nonartifact spell": anything that is not a spell may take it, and a spell only with one of the types.
  if (restriction.kind === 'noSpellsWithout') {
    return isAbility || target.types.some((t) => restriction.types.includes(t));
  }
  // CR 106.6, 701.40b: "Spend this mana only to turn permanents face up": the special action's cost and nothing else; that cost, in turn, takes no other restricted mana.
  if (restriction.kind === 'turnFaceUp') return isAbility && target.turnFaceUp === true;
  if (isAbility && target.turnFaceUp === true) return restriction.kind === 'notGeneric';
  // CR 106.6, 116.2h, 702.143a: "Spend this mana only to foretell cards or cast spells that have foretell": the special action's cost, or a spell with foretell; never an ability or another spell.
  if (restriction.kind === 'foretell') {
    return isAbility ? target.foretell === true : target.hasForetell === true;
  }
  if (isAbility && target.foretell === true) return restriction.kind === 'notGeneric';
  if (restriction.kind === 'abilitiesOnly') return isAbility;
  // CR 106.6, 107.3: a spell or an ability whose cost contains {X}.
  if (restriction.kind === 'xCost') return target.hasX === true;
  // CR 106.6: "can't be spent to pay generic mana costs" limits which part of a cost it pays (the payment planner), not which spell or ability it is spent on.
  if (restriction.kind === 'notGeneric') return true;
  if (isAbility) {
    // CR 106.6: "... or activate an ability": any activated ability.
    if (restriction.kind === 'spellMatch' && restriction.alsoAnyAbility === true) return true;
    // D-151: "... or activate abilities of Dragons": an ability of a permanent that matches the same card types and subtypes.
    if (restriction.kind !== 'spellMatch' || restriction.alsoAbilities !== true) return false;
    if (restriction.qualities !== undefined) return false;
    const source = 'source' in target ? target.source : undefined;
    // Issue 115 (Eldrazi Temple, CR 105.2c, 109.2): "abilities of colorless Eldrazi": a colorless permanent on the battlefield.
    if (restriction.colorless === true && source?.colors?.length !== 0) return false;
    if (restriction.abilitiesOfPermanents === true && source?.onBattlefield !== true) return false;
    return (
      source !== undefined &&
      (restriction.types === undefined ||
        source.types.some((t) => restriction.types?.includes(t) === true)) &&
      (restriction.subtypes === undefined ||
        source.subtypes.some((t) => restriction.subtypes?.includes(t) === true))
    );
  }
  if (restriction.kind === 'spellMatch') {
    // D-149: the spell is of one of the types and of one of the subtypes the restriction names (each only when it names any).
    const subtypes = 'subtypes' in target ? (target.subtypes ?? []) : [];
    // CR 106.6, 205.4: "... or a legendary creature spell": a legendary spell of one of the card types is allowed whatever its creature types.
    if (
      restriction.orLegendary === true &&
      'legendary' in target &&
      target.legendary === true &&
      target.types.some((t) => restriction.types?.includes(t) === true)
    ) {
      return true;
    }
    // CR 106.6, 202.3, 107.3: "spells with mana value 5 or greater or spells with {X} in their mana costs": at least one quality holds (a spell that does not say is none).
    if (
      restriction.qualities !== undefined &&
      !restriction.qualities.some((q) =>
        q.kind === 'hasX'
          ? 'hasX' in target && target.hasX === true
          : 'manaValue' in target && target.manaValue !== undefined && target.manaValue >= q.value,
      )
    ) {
      return false;
    }
    // CR 106.6, 601.2a: "only to cast a spell from your graveyard": the spell was cast from a graveyard.
    if (
      restriction.fromGraveyard === true &&
      !('castFrom' in target && target.castFrom === 'graveyard')
    ) {
      return false;
    }
    // CR 106.6, 108.3: "only to cast spells you don't own": the spell's owner is not the player casting it.
    if (
      restriction.notOwned === true &&
      !('notOwnedByCaster' in target && target.notOwnedByCaster === true)
    ) {
      return false;
    }
    // CR 106.6, 903.3, 903.8: "only to cast your commander": the spell is a commander (a copy or a token is not).
    if (restriction.commander === true && !('isCommander' in target && target.isCommander === true))
      return false;
    // Issue 115 (Corrupted Crossroads, CR 106.6, 702.114a): "a spell with devoid": the spell has the keyword; a colorless spell without it does not do (the card's ruling).
    if (restriction.devoid === true && !('devoid' in target && target.devoid === true))
      return false;
    // CR 106.6, 205.4a (Plaza of Heroes): "a legendary spell": the spell is legendary as it is cast.
    if (restriction.legendary === true && !('legendary' in target && target.legendary === true)) {
      return false;
    }
    // CR 105.2c, 106.6: "colorless spells": the spell has no color (a spell that does not say its colors is not known to be colorless).
    if (restriction.colorless === true && !('colors' in target && target.colors?.length === 0)) {
      return false;
    }
    // CR 105.2b, 106.6: "a multicolored spell": two or more colors (a spell that does not say its colors is not known to be multicolored).
    if (
      restriction.multicolored === true &&
      !('colors' in target && target.colors !== undefined && target.colors.length >= 2)
    ) {
      return false;
    }
    // CR 105.2a, 106.6: "monocolored spells of that color": exactly one color, and it is the one named.
    if (restriction.monocolored !== undefined) {
      const colors = 'colors' in target ? (target.colors ?? []) : [];
      const [only, ...more] = colors;
      if (only === undefined || more.length > 0 || !restriction.monocolored.includes(only)) {
        return false;
      }
    }
    // CR 106.6, 205.2a: "a noncreature spell": the spell has none of the card types named.
    if (restriction.notTypes?.some((t) => target.types.includes(t)) === true) return false;
    // CR 106.6 (Séance Board): "instant, sorcery, Demon, and Spirit spells": a spell of one of the card types or of one of the creature types.
    if (restriction.typesOrSubtypes === true) {
      return (
        target.types.some((t) => restriction.types?.includes(t) === true) ||
        subtypes.some((t) => restriction.subtypes?.includes(t) === true)
      );
    }
    return (
      (restriction.types === undefined ||
        target.types.some((t) => restriction.types?.includes(t) === true)) &&
      (restriction.subtypes === undefined ||
        subtypes.some((t) => restriction.subtypes?.includes(t) === true))
    );
  }
  return target.types.some((t) => restriction.types.includes(t));
}

/** Indices of pool mana that may be spent on the target. */
export function usablePoolIndices(pool: readonly ManaObject[], target: SpendTarget): number[] {
  const out: number[] = [];
  pool.forEach((m, i) => {
    if (restrictionAllows(m.restriction, target)) out.push(i);
  });
  return out;
}

/** Pool mana that may be spent on the target. */
export function usableMana(pool: readonly ManaObject[], target: SpendTarget): ManaObject[] {
  return pool.filter((m) => restrictionAllows(m.restriction, target));
}

/** Pool mana that carries a spend restriction (CR 106.6). */
export function restrictedMana(pool: readonly ManaObject[]): ManaObject[] {
  return pool.filter((m) => m.restriction !== null);
}

/** Count of mana per color or colorless in the pool. */
export function poolColorCounts(pool: readonly ManaObject[]): Record<ManaColor, number> {
  const counts: Record<ManaColor, number> = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  for (const m of pool) counts[m.color] += 1;
  return counts;
}
