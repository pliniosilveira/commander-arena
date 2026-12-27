/**
 * Mana (CR 106). The pool holds typed mana objects with a spend restriction (SPEC 17.1 A5,
 * D-005). Mana empties at the end of each step and phase (CR 106.4, 500.4).
 */
import type { Color } from '../characteristics';
import type { ObjectId } from '../ids';

export type ManaColor = Color | 'C';

/**
 * A mana symbol in a cost, as written between braces (CR 107.4): "W", "U", "B", "R", "G", "C",
 * a generic number "2", "X", hybrid "W/U", monocolored hybrid "2/W", Phyrexian "W/P", snow "S".
 * Costs that are not mana (tap, untap, life, sacrifice, ...) are modelled as Cost, not here.
 */
export type ManaSymbol = string;

export type ManaRestriction =
  /** May be spent only on spells of these types (for example Treasure has none; a Cave has land). */
  | { readonly kind: 'spellTypes'; readonly types: readonly string[] }
  /** May be spent only on activated abilities. */
  | { readonly kind: 'abilitiesOnly' }
  /**
   * "This mana can't be spent to cast a nonartifact spell" (CR 106.6; Powerstone): a spell must have one of these card types; any ability and any special action may take it.
   */
  | { readonly kind: 'noSpellsWithout'; readonly types: readonly string[] }
  /**
   * May be spent only on a cost that contains {X} (CR 106.6, 107.3; "Spend this mana only on costs that contain {X}", Elementalist's Palette): the mana cost of a spell or the
   * activation cost of an ability with an {X} in it.
   */
  | { readonly kind: 'xCost' }
  /**
   * "This mana can't be spent to pay generic mana costs" (CR 106.6; Jegantha, the Wellspring): it may be spent on any spell or ability, but never on a generic mana cost: not on
   * the {N} of a cost, nor on an {X}, nor on the generic part of a hybrid symbol such as {2/W}. It does pay a colored symbol, the colored side of a hybrid symbol included.
   */
  | { readonly kind: 'notGeneric' }
  /**
   * "Spend this mana only to turn permanents face up" (CR 106.6, 701.40b, 702.37e; Overgrown Zealot): it may be spent only on the cost of the special action that turns a
   * face-down permanent face up (a morph cost or the mana cost of a manifested creature card), never on a spell or an ability.
   */
  | { readonly kind: 'turnFaceUp' }
  /**
   * "Spend this mana only to foretell cards or cast spells that have foretell" (CR 106.6, 116.2h, 702.143a; Niko Defies Destiny): it may be spent only on the cost of the special action of
   * foretelling a card, and on a spell that has foretell (a card that lists a foretell cost, whatever it is cast for), never on another spell or an ability.
   */
  | { readonly kind: 'foretell' }
  /**
   * May be spent only on spells (never on abilities) that match (CR 106.6; D-149: "Spend this mana only to cast an Angel spell"): the spell
   * has at least one of the card types listed (when `types` is given) and at least one of the subtypes listed (when `subtypes` is given).
   */
  | {
      readonly kind: 'spellMatch';
      readonly types?: readonly string[];
      /** "Spend this mana only to cast a noncreature spell" (CR 106.6): the spell has none of these card types. */
      readonly notTypes?: readonly string[];
      readonly subtypes?: readonly string[];
      /** "Spend this mana only to cast instant, sorcery, Demon, and Spirit spells" (CR 106.6): with `types` and `subtypes`, one of the two is enough, not both. */
      readonly typesOrSubtypes?: true;
      /** "... or a legendary creature spell" (CR 106.6, 205.4): a legendary spell with one of `types` is also allowed, whatever its subtypes. Never with `alsoAbilities`. */
      readonly orLegendary?: true;
      /**
       * D-151: "Spend this mana only to cast Dragon spells or activate abilities of Dragons": the mana may also pay for an activated ability of a permanent that
       * has at least one of the card types listed (when `types` is given) and at least one of the subtypes listed (when `subtypes` is given).
       */
      readonly alsoAbilities?: true;
      /** "... or activate an ability" (CR 106.6): the mana also pays any activated ability. Only with `types`. */
      readonly alsoAnyAbility?: true;
      /**
       * "Spend this mana only to cast spells with mana value 5 or greater or spells with {X} in their mana costs" (CR 106.6, 202.3, 107.3): the spell has at least one of these
       * qualities. Never with `alsoAbilities`: an ability has no mana value.
       */
      readonly qualities?: readonly (
        | { readonly kind: 'manaValueAtLeast'; readonly value: number }
        | { readonly kind: 'hasX' }
      )[];
      /**
       * "Spend this mana only to cast monocolored spells of that color" (issue 144, CR 106.6, 105.2a): the spell has exactly one color and it is one of these (`W`, `U`, `B`, `R`,
       * `G`); an empty list matches no spell (no color was chosen). Never with `alsoAbilities`.
       */
      readonly monocolored?: readonly string[];
      /** "Spend this mana only to cast a spell from your graveyard" (issue 102, CR 106.6, 601.2a): the spell is cast from a graveyard. Never with `alsoAbilities`. */
      readonly fromGraveyard?: true;
      /** "Spend this mana only to cast spells you don't own" (Thieving Varmint, CR 106.6, 108.3): the spell's owner is not the player who casts it. Never with `alsoAbilities`. */
      readonly notOwned?: true;
      /** "Spend this mana only to cast your commander" (Queen's Diamond, CR 106.6, 903.3, 903.8): the spell is a commander of the player casting it. Never with `alsoAbilities`. */
      readonly commander?: true;
      /**
       * "Spend this mana only to cast colorless spells" (CR 106.6, 105.2c): the spell has no color at all. With `alsoAbilities` (issue 115, Eldrazi Temple: "or activate abilities of
       * colorless Eldrazi"), the permanent whose ability it pays for has no color either.
       */
      readonly colorless?: true;
      /** With `alsoAbilities` (issue 115, CR 109.2): the ability is of a permanent on the battlefield, not of a card in another zone. */
      readonly abilitiesOfPermanents?: true;
      /** "Spend this mana only to cast a multicolored spell" (Obsidian Obelisk, CR 106.6, 105.2b): the spell has two or more colors. Never with `alsoAbilities`. */
      readonly multicolored?: true;
      /** "Spend this mana only to cast a spell with devoid" (issue 115, CR 106.6, 702.114a): the spell has devoid. Never with `alsoAbilities`. */
      readonly devoid?: true;
      /** "Spend this mana only to cast a legendary spell" (Plaza of Heroes, CR 106.6, 205.4a): the spell is legendary as it is cast. Never with `alsoAbilities`. */
      readonly legendary?: true;
    };

/**
 * What mana does when it is spent (D-151): "If that mana is spent on a Dragon creature spell, it gains haste until end of turn". The mana carries it
 * from the ability that made it; if mana with it is spent on a spell that matches, the spell, if it becomes a permanent, has haste until end of turn.
 */
export interface ManaRider {
  /**
   * `haste`: the spell's permanent has haste until end of turn. `scry`: its controller scries `count` (a triggered ability of `source`, group 4 of the Vraska deck).
   * `counters` (issue 241): the commander spell it was spent on enters with as many more +1/+1 counters as the times it has been cast from the command zone (`countCommanderCasts`),
   * or (Biophagus, `count`) the spell it was spent on enters with that many more +1/+1 counters.
   * `copy` (D-328): a triggered ability of `source` copies the spell (`newTargets`: whether its controller may choose new targets for the copy).
   * `exileLinked` (issue 121, Forger's Foundry): a triggered ability of `source` lets its controller exile the spell instead of putting it into its owner's graveyard as it resolves,
   * remembered as exiled with `source`.
   */
  readonly kind: 'haste' | 'uncounterable' | 'scry' | 'copy' | 'counters' | 'exileLinked';
  readonly types?: readonly string[];
  /** D-328: "a red instant or sorcery spell": the spell has one of these colors (`W`, `U`, `B`, `R`, `G`). */
  readonly colors?: readonly string[];
  /** The copy rider (D-328): "you may choose new targets for the copy" (`may`) or "copy that spell" (`no`). */
  readonly newTargets?: 'may' | 'no';
  /**
   * The copy rider (Sunken Palace, CR 707.10): "When you spend this mana to cast a spell or activate an ability, copy that spell or ability": it triggers for any spell and also when the
   * mana pays the cost of an activated ability (never a mana ability, which has no stack object to copy, CR 605.3b), and copies that ability on the stack.
   */
  readonly orAbility?: true;
  readonly subtypes?: readonly string[];
  /** "...a creature spell that shares a creature type with your commander": the spell has a creature type one of the caster's commanders has (CR 903.3). */
  readonly sharesTypeWithCommander?: true;
  /** "...with mana value 3 or less" (issue 121): the spell's mana value, with the X announced for it, is no more than this (CR 202.3e). */
  readonly manaValueAtMost?: number;
  /** "...to cast your commander" (D-229): the spell is a card its caster designated as a commander (CR 903.3). */
  readonly commander?: true;
  /** The scry rider: how many (D-229: `commanderCasts`, X is the times the commander cast has been cast from the command zone), and the permanent whose ability it is. */
  readonly count?: number;
  readonly countCommanderCasts?: true;
  readonly source?: ObjectId;
}

export interface ManaObject {
  readonly color: ManaColor;
  readonly snow: boolean;
  /** The permanent or spell that produced it; needed for "mana from a Treasure" style effects. */
  readonly source: ObjectId;
  readonly restriction: ManaRestriction | null;
  /** What it does when spent (D-151). Absent for most mana. */
  readonly rider?: ManaRider;
  /**
   * The card types of the permanent that made it, as they were when it was made (D-183: "mana from an artifact source spent to cast it"; a
   * Treasure is sacrificed to make its mana, so the permanent is gone when the mana is spent). Absent when unknown (mana a test adds).
   */
  readonly sourceTypes?: readonly string[];
  /**
   * D-650 (CR 500.5, 106.4): "Until end of turn, you don't lose this mana as steps and phases end": it does not empty as a step or a phase ends, but it does when the cleanup step
   * of the turn ends (the effect that kept it ends with the turn). Absent for most mana.
   */
  readonly stays?: true;
  /** CR 702.189a (Firebending), 500.5a: "Until end of combat, you don't lose this mana as steps and phases end": it empties as the end of combat step ends. Absent for most mana. */
  readonly staysThroughCombat?: true;
}

/** A parsed mana cost: how many of each colored symbol, generic, and the special symbols. */
export interface ManaCost {
  readonly generic: number;
  readonly x: number;
  readonly colored: Readonly<Record<ManaColor, number>>;
  readonly snow: number;
  /** Hybrid symbols, each a set of alternatives. "2/W" is { generic: 2 } or "W". */
  readonly hybrid: readonly (readonly HybridOption[])[];
  /**
   * One entry for each Phyrexian symbol: the color of a {W/P}, or the two colors of a hybrid one ({W/U/P}), which is paid with either
   * color or with 2 life (CR 107.4f).
   */
  readonly phyrexian: readonly (Color | readonly [Color, Color])[];
}

export type HybridOption = { readonly color: ManaColor } | { readonly generic: number };

export const EMPTY_MANA_COST: ManaCost = {
  generic: 0,
  x: 0,
  colored: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 },
  snow: 0,
  hybrid: [],
  phyrexian: [],
};
