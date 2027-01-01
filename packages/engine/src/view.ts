/**
 * Hidden information (SPEC 4.2): `getView(state, seat)` returns only what that seat may know.
 * No opponent hand contents, no library order. The AI only ever receives views.
 */

import type {
  Cost,
  DungeonId,
  DungeonRoom,
  NamedAlternativeKind,
  ObjectFilter,
  PermanentAlternativeKind,
  Restriction,
  Sector,
  TokenDefinition,
} from './ast/types';
import type { CardDefinition, CardLayout } from './cards/definition';
import type { CardType, Characteristics, Color, Subtype, Supertype } from './characteristics';
import type { CardId, ObjectId, SeatId } from './ids';
import type { ManaColor, ManaObject } from './mana/types';
import { activatedAbilitiesOf } from './rules/activate-legality';
import { flashbackCostOf } from './rules/alt-costs';
import { alternativeCostsOf, castCostOf } from './rules/cast-cost';
import { chosenCommanderColorOf } from './rules/commander-chosen-color';
import { type ControlEnd, controlEndOf, controllerOf } from './rules/control';
import { copiableValues, copyOriginOf, isCopying } from './rules/copiable';
import { derive, oracleTextOf } from './rules/derive';
import { DUNGEONS, roomData } from './rules/dungeon-data';
import { faceDownBy, faceDownLabel, withoutFaceDown } from './rules/face-down';
import {
  turnUpCostSymbols,
  turnUpReturnOf,
  turnUpSacrificeOf,
  turnUpSymbols,
} from './rules/face-down-legality';
import { isFlipped } from './rules/flip';
import { goadersOf } from './rules/goad';
import { INHERENT_TEXT, inherentName } from './rules/inherent';
import { keywordsOf } from './rules/keywords';
import { printedFaceOf } from './rules/layouts';
import { loyaltyLimitReached } from './rules/loyalty';
import { isSummoningSick, wouldBeSummoningSick } from './rules/mana-engine';
import { landManaTypes } from './rules/mana-outcomes';
import { manaValueOfCost } from './rules/mana-value';
import { cardsOf, commanderCardOf } from './rules/melded';
import { modalOfObject } from './rules/modes';
import { isPaired, partnerOf } from './rules/pairing';
import { allCombatDamagePrevented } from './rules/prevention';
import { regenerationShieldsOn } from './rules/regenerate';
import { canBeCountered, hasRestriction } from './rules/restrictions';
import { ringBearerSeat } from './rules/ring-bearer';
import { finalChapterOf, isSaga } from './rules/saga';
import { objectOrLki, sourceInfo } from './rules/source-info';
import {
  foretellCostOf,
  isForetold,
  plotOf,
  plotSymbols,
  suspendOf,
} from './rules/special-legality';
import { landPlaysAllowed, topCardVisibleTo } from './rules/statics';
import { textValuesOf } from './rules/text-change';
import { controlledBySeat, turnControllerOf } from './rules/turn-control';
import { doorsOf } from './rules/unlock-legality';
import type { ChosenTarget } from './state/chosen';
import type { AttackTarget } from './state/combat-types';
import type { PendingDecision } from './state/decisions';
import { definitionOf, getObject, printedCard } from './state/ops';
import type {
  ActivatedAbility,
  ChosenValues,
  FaceDownBy,
  GameObject,
  GameResult,
  GameState,
  HarmRecord,
  PhaseId,
  SeatState,
  StackAbility,
  StepId,
} from './state/types';

export interface ObjectView {
  readonly id: ObjectId;
  readonly owner: SeatId;
  readonly controller: SeatId;
  readonly zone: string;
  readonly name: string;
  readonly manaCost: readonly string[] | null;
  readonly supertypes: readonly Supertype[];
  readonly types: readonly CardType[];
  readonly subtypes: readonly Subtype[];
  readonly colors: readonly Color[];
  readonly power: number | null;
  readonly toughness: number | null;
  /** Printed rules text of the face that is up, for the preview panel (A19). Empty for vanilla cards. */
  readonly oracleText: string;
  readonly tapped: boolean;
  readonly damage: number;
  readonly counters: Readonly<Record<string, number>>;
  /** The level of a Class on the battlefield (CR 716.2, D-235): shown for a permanent that has a Class subtype or a level; 1 until a level is gained. Absent otherwise. */
  readonly level?: number;
  /** The monstrous designation of a permanent on the battlefield (CR 701.37b, D-445). Absent otherwise. */
  readonly monstrous?: true;
  /** The harnessed designation of a permanent on the battlefield (CR 701.64b). Absent otherwise. */
  readonly harnessed?: true;
  /** The renowned designation of a permanent on the battlefield (CR 702.112b). Absent otherwise. */
  readonly renowned?: true;
  /** The flipped status of a face-up permanent of a flip card on the battlefield (CR 110.5, 710.2, 710.3: it must be clear whether it is flipped): its alternative half is up, `face` is 1. Absent otherwise. */
  readonly flipped?: true;
  /** The solved designation of a Case on the battlefield (CR 719.3b). Absent otherwise. */
  readonly solved?: true;
  /** The suspected designation of a permanent on the battlefield (CR 701.60a, 701.60b): it has menace and can't block while it has it (the keywords of the view say so). Public. Absent otherwise. */
  readonly suspected?: true;
  readonly isCommander: boolean;
  /**
   * For a commander (`isCommander`) its owner has cast from the command zone before: the commander tax of its next cast from
   * there, {2} for each earlier cast (CR 903.8). Public, as the casts are. Absent for a commander never cast, for one whose tax
   * is paid in life (`commanderTaxLife`), and for every other object.
   */
  readonly commanderTax?: number;
  readonly summoningSick: boolean;
  /**
   * For a permanent controlled by a player other than the one it entered under, because of a control-changing effect (D-189, CR 613.1b): when that
   * effect ends. `endOfTurn`, `endOfTurnOf` (the end of the next turn of that seat), `whileControlling` (for as long as that permanent is controlled by
   * the new controller) or `never` (no duration was stated). Public. Absent otherwise.
   */
  readonly controlEnds?: ControlEnd;
  /**
   * The player this creature is the Ring-bearer of (CR 701.54a, 701.54e, D-196): present while it is on the battlefield under that player's control
   * with the designation. Public. Absent otherwise.
   */
  readonly ringBearer?: SeatId;
  /** The sector a permanent on the battlefield is in (Space sculptor: alpha, beta or gamma). Public. Absent while it is in none. */
  readonly sector?: Sector;
  /**
   * For a goaded creature on the battlefield (CR 701.15): the players that goaded it, by an effect whose time has not ended (CR 701.15a) or by a static ability such as
   * an Aura's (issue 201). It attacks each combat if able, and a player other than each of them if able (CR 701.15b). Public: goaded is a designation every player
   * sees. Absent when no player goads it.
   */
  readonly goadedBy?: readonly SeatId[];
  /**
   * For a permanent on the battlefield: the other permanents with a static ability that applies to it now (CR 604.1), oldest application first: the
   * lord that gives it +1/+1, the permanent that gives it an ability, a keyword or a restriction. The reader finds their names and rules text in
   * the battlefield of the same view. Public, since those permanents and their text are. Absent when there are none, and for effects of spells and
   * abilities that have resolved, which have no permanent to name.
   */
  readonly affectedBy?: readonly ObjectId[];
  /**
   * The creature this one is paired with (CR 702.95b, D-286): the object it is linked to while the pair stands and both are on the battlefield
   * (`partnerOf`: never a stale link, never a creature that is phased out). A melded permanent is one object, so its id is the one of the permanent. Public.
   * Absent otherwise.
   */
  readonly pairedWith?: ObjectId;
  /**
   * True for a creature of a pair that stands while one of the two is phased out (CR 702.26b, 702.26d, D-286): it is still paired (phasing is not leaving the
   * battlefield, so CR 702.95e does not end the pair) but gives and gets nothing from the pair meanwhile, so `pairedWith` is absent. For both creatures, the phased-out
   * one included. Public. Absent otherwise.
   */
  readonly pairedPhasedOut?: true;
  /**
   * For a noncreature permanent on the battlefield that its controller has not controlled since
   * their most recent turn began (and that has no haste): it would be summoning sick if it became a
   * creature (CR 302.6), so a Vehicle that arrived this turn cannot attack even when crewed. Absent
   * otherwise, and for creatures, which have `summoningSick`.
   */
  readonly wouldBeSummoningSick?: true;
  /**
   * For a noncreature permanent on the battlefield with a printed power and toughness, a Vehicle
   * (CR 301.7a): what it has as soon as it becomes a creature (CR 301.7b), which `power` and
   * `toughness` (null while it is not a creature, CR 208.3) do not show. Absent otherwise.
   */
  readonly printedPt?: { readonly power: number; readonly toughness: number };
  readonly isToken: boolean;
  /** The token's original definition, also for its abilities on the stack. Absent face down. */
  readonly tokenDefinition?: TokenDefinition;
  /**
   * The printed loyalty of a planeswalker (CR 306.5a, D-200), wherever it is: a card in a hand or a graveyard has no counters, so `counters`
   * shows no number for it. On the battlefield the loyalty is the number of loyalty counters in `counters` (CR 306.5c). Absent when the object
   * is not a planeswalker.
   */
  readonly printedLoyalty?: number;
  /**
   * True for a permanent of which loyalty abilities were activated as often as this turn allows (CR 606.3, D-200: once, or more with a
   * `loyaltyActivationLimit`): no loyalty ability of it can be activated until the next turn. Public, like the activation. Absent otherwise.
   */
  readonly loyaltyUsed?: true;
  /**
   * True for an emblem (CR 114, D-201): an object in a command zone with no characteristics but its abilities. `name` is "Emblem" and `oracleText` the text
   * of its abilities; it is not a token (`isToken` is false) and not a permanent. Absent for everything else.
   */
  readonly emblem?: true;
  /** On an emblem: the name of what made it (`GameObject.emblemOf`), which names its printed card. Absent otherwise. */
  readonly emblemOf?: string;
  /**
   * True for a copy of a spell on the stack (CR 707.10, D-129): a spell with no card of its own, which ceases to
   * exist when it leaves the stack (CR 707.10a) and becomes a token if it is a permanent spell and resolves (CR
   * 707.10f). `name`, `types`, `oracleText`, `targets`, `x`, `modes` and `kicked` are those it copied. Absent
   * otherwise.
   */
  readonly copy?: true;
  /**
   * True for a permanent that is a copy (CR 707.2): a token created as a copy of a permanent or of a spell (CR 111.4, 707.10f), or a permanent a
   * copy effect gives the values of another object (Clone, "becomes a copy of"; it ends with the effect). Absent otherwise. A token that is a copy has
   * `isToken` too.
   */
  readonly permanentCopy?: true;
  /** For a copy that kept its own name ("except its name is ~", CR 707.9b): the name of what it copied. Absent otherwise. */
  readonly copiedName?: string;
  /** The permanent a copy effect copied, while that permanent is still on the battlefield. Absent otherwise (a token copy has none). */
  readonly copiedFrom?: ObjectId;
  /** With `copiedName`: what was copied was a token, which no card of that name draws. Absent otherwise. */
  readonly copiedToken?: true;
  /**
   * For a permanent a copy effect left or gave something of its own ("..., except its name is Kimahri, Valiant Guardian and it has vigilance and this ability", CR 707.9b): what it
   * is, so both the copied part and the kept part can be shown. `card` and `cardText` are the name and the rules text of the permanent's own card as printed (none for a token); `name`
   * says it kept its name (`copiedName`
   * is then what it copied); `keywords` are the keyword abilities the exception gives; `thisAbility` says the ability that made it a copy is one of its abilities, which `oracleText`
   * (the text of what it copied) does not show. Absent for a copy with none of these.
   */
  readonly copyKept?: {
    readonly card?: string;
    readonly cardText?: string;
    readonly name?: true;
    readonly keywords?: readonly string[];
    readonly thisAbility?: true;
  };
  /** Keyword abilities the object currently has (CR 702). */
  readonly keywords: readonly string[];
  /**
   * What the object can't do or must do as the rules read it now (D-094): `cantBlock`,
   * `cantBeBlocked`, `attacksEachCombat`, `doesntUntap`, and `cantBeCountered` for a spell on the
   * stack. Public, since it is rules text and its effects. Absent when there are none.
   */
  readonly restrictions?: readonly Restriction[];
  /**
   * For a permanent on the battlefield that an effect of this turn bars some players' creatures from blocking (CR 509.1b, `cantBeBlockedByPlayer`: Rikku, The Black
   * Gate): those players, in seat order. Not a restriction of the object's characteristics, so it is not in `restrictions`. Public. Absent when there are none.
   */
  readonly unblockableBy?: readonly SeatId[];
  /**
   * The land types of the object's landwalk abilities (CR 702.14): "Island" for islandwalk, or
   * "nonbasic" for nonbasic landwalk. Absent when it has none; `keywords` lists `landwalk` once.
   */
  readonly landwalks?: readonly string[];
  /** Loyalty or defense counters are in `counters`; a battle's protector is shown here (CR 310.11). */
  readonly protector: SeatId | null;
  /** SPEC 7.1: the support status, so the UI can badge unsupported cards. */
  readonly support: 'supported' | 'unsupported';
  readonly targets: readonly ChosenTarget[];
  /**
   * For a modal spell or ability on the stack whose modes were chosen (CR 700.2, D-114): the indices of the
   * modes, in printed order (the order they run in), into the `modes` of the spell's face or of `ability`.
   * Public. Absent for everything else.
   */
  readonly modes?: readonly number[];
  /** With `modes`: the text of every mode of the spell or ability in printed order, so `modes` can be worded. */
  readonly modeTexts?: readonly string[];
  /**
   * For a triggered ability on the stack: the object it belongs to (CR 603.3), which may have left
   * the battlefield. `name` and `oracleText` are then the source's, as it was (CR 113.7a). Absent
   * for every other object.
   */
  readonly abilitySource?: ObjectId;
  /**
   * For a land the viewer can see (issue 22): the types of mana it could produce (CR 106.7), in the order W, U, B, R, G, C, so the board can frame it in the
   * colours of its mana (a land is colourless itself). Absent for anything that is not a land and for a land that makes no mana.
   */
  readonly landMana?: readonly ManaColor[];
  /**
   * For a triggered ability on the stack that reads the object whose event caused it ("that card":
   * `triggerSubject`, #44): that object, so a question about the ability can say which card it is
   * for when several of the same trigger are on the stack. Absent for every other object.
   */
  readonly triggerSubject?: ObjectId;
  /**
   * For a triggered or activated ability on the stack: the ability's own text in AST form (CR 113.7a,
   * 603.3: it exists on the stack independently of its source), so a player or the AI can read what
   * it does and what it targets even when the source's `oracleText` lists several abilities. Public,
   * since it is rules text. Absent for every other object.
   */
  readonly ability?: StackAbility;
  /**
   * The activated abilities that are not mana abilities (CR 602), with their index among the
   * object's derived abilities: the `abilityIndex` of an `activate` option. Public, since it is
   * rules text. Includes Cycling's expansion for a card with the keyword. Absent when there are none.
   */
  readonly activated?: readonly {
    readonly abilityIndex: number;
    readonly ability: ActivatedAbility;
  }[];
  /**
   * For an Aura or Equipment on the battlefield: the permanent it is attached to (CR 301.5a,
   * 303.4b). The UI draws it on or under that permanent. Absent when it is attached to nothing.
   */
  readonly attachedTo?: ObjectId;
  /**
   * For a card in exile that Hideaway exiled face down and the viewer may look at (CR 702.75a, D-145): the permanent whose linked ability
   * exiled it, which may let its controller play it. Absent otherwise (a viewer who may not look at it gets the placeholder).
   */
  readonly hideawaySource?: ObjectId;
  /** For an Aura that enchants a player (D-629): the player it is attached to. */
  readonly attachedToPlayer?: SeatId;
  /**
   * For a permanent: the Auras and Equipment on the battlefield attached to it, oldest first. Absent
   * when there are none.
   */
  readonly attachments?: readonly ObjectId[];
  /**
   * For a permanent on the battlefield with regeneration shields (CR 701.19a, D-120): how many, each replacing
   * one destruction this turn. Public, like any continuous effect. Absent when it has none.
   */
  readonly regenerationShields?: number;
  /**
   * True for a creature on the battlefield that assigns combat damage equal to its toughness rather than its power (CR 510.1a, 609.4: "Each creature you
   * control assigns combat damage equal to its toughness rather than its power"). `power` is unchanged. Absent otherwise.
   */
  readonly damageByToughness?: true;
  /**
   * True for a creature on the battlefield that all combat damage would be prevented to now, by a static ability whatever the source (CR 615.1, 615.6:
   * its own "prevent all combat damage that would be dealt to this creature", an Aura's or Equipment's, or another permanent's), unless damage can't be
   * prevented (CR 615.12). Not for a prevention of part of the damage or of some sources, nor a shield of a resolved spell. Public. Absent otherwise.
   */
  readonly combatDamagePrevented?: true;
  /** True for a spell on the stack that was bargained (CR 702.166b). Absent otherwise. */
  readonly bargained?: true;
  /**
   * True for a spell on the stack that was kicked (CR 702.33d), and for a permanent that entered
   * from a kicked spell (it remembers, "if it was kicked"). Absent otherwise.
   */
  readonly kicked?: true;
  /**
   * How many times a spell with Multikicker was kicked (CR 702.33c), for a spell on the stack and for the
   * permanent that entered from it. Absent when it was not kicked, and for plain Kicker.
   */
  readonly kicks?: number;
  /**
   * How many times the replicate cost of a spell on the stack was paid (CR 702.56a, D-129); at least 1 when present.
   * Public, since it is a cost paid. Absent otherwise.
   */
  readonly replicated?: number;
  /**
   * The names of the cards spliced onto a spell on the stack (CR 702.47a), in the order their text happens (CR 702.47b). Public: the cards were revealed as the spell was cast. Absent
   * otherwise.
   */
  readonly spliced?: readonly string[];
  /**
   * True for a spell on the stack that was cast from the graveyard for its flashback cost (CR
   * 702.34a): it will be exiled when it leaves the stack. Absent otherwise.
   */
  readonly flashback?: true;
  /**
   * True for a spell on the stack that was cast without paying its mana cost (CR 118.9, D-095).
   * Absent otherwise.
   */
  readonly free?: true;
  /**
   * The named alternative cost a spell on the stack was cast for (D-121): 'overload' (its text says "each"
   * where it said "target"), 'evoke', 'dash' or 'spectacle'; and for a permanent that entered from an evoked
   * or dashed spell, that kind (it will be sacrificed, or returned). Absent otherwise.
   */
  readonly alternative?: NamedAlternativeKind | PermanentAlternativeKind;
  /**
   * For a card in a hand or a command zone whose front face lists named alternative costs (D-121:
   * overload, evoke, dash, D-124: spectacle): each one's kind and what it would cost now in mana symbols, after
   * commander tax and cost reductions, like `castCost`; for a card in its owner's graveyard, its escape cost
   * (with the number of other cards it exiles, `exile`). Whether it can be paid is the priority decision's: it
   * lists one cast option (`alternative` set) for each that can. Absent when the card has none.
   */
  readonly alternativeCosts?: readonly AlternativeCostView[];
  /**
   * For a card in a hand with Suspend or Foretell (D-128): the special actions it offers and what they cost now in
   * mana symbols: `suspend` pays its suspend cost to exile the card with `counters` time counters (CR 702.62a),
   * `foretell` pays {2} to exile it face down (CR 702.143a), and `cost` is the foretell cost to cast it from exile
   * later. Whether the action can be taken now is the priority decision's: it lists a `suspend` or `foretell` option
   * for each that can. Absent when the card has neither.
   */
  readonly specialActions?: readonly SpecialActionView[];
  /**
   * True for a spell on the stack cast as the effect of its suspend ability (CR 702.62a, D-128); the permanent a
   * creature spell becomes has `alternative: 'suspend'` (haste). Absent otherwise.
   */
  readonly suspended?: true;
  /**
   * For a card in exile that is suspended (CR 702.62b): the time counters are in `counters.time`. For a card in exile
   * that was foretold (CR 702.143a): `foretold` and `faceDown` are set, to its owner's view with the full card
   * (`name`, `oracleText`, ...) and `alternativeCosts` holding its foretell cost; to every other viewer the card is
   * only `faceDown`, `name` is "Face-down card" and nothing else is shown (the view has no characteristics for it).
   * `foretoldTurn` (the owner's view only) is the turn it was foretold in: it may be cast in a later turn.
   */
  readonly faceDown?: true;
  /**
   * For a face-down permanent on the battlefield or phased out (CR 708.2, 701.40a, D-308, D-312): `faceDown` is true and `name` is its label, "Face-down creature 2" (CR 708.6),
   * for every viewer; the characteristics are the ones it has face down (a 2/2 creature with no mana cost and no text, plus what later layers did to it). `faceDownBy` is
   * what made it face down (public: the effect that did it is). `isCommander` is false and `support` 'supported' for every viewer but its controller, `faces`, `layout` and
   * `meld` are absent: nothing of the card shows. Absent for a face-up object.
   */
  readonly faceDownBy?: FaceDownBy;
  /**
   * Only in the view of the player who controls a face-down permanent (CR 708.5: nobody else may look at it, even when it is phased out): the printed front face of the card it
   * represents, for the preview panel and for the decision whether to turn it face up. Absent for every other viewer and for a face-up object.
   */
  readonly hiddenFace?: FaceView;
  /**
   * Only in the view of the player who controls a face-down permanent that can be turned face up (CR 701.40b): the mana symbols turning it face up costs, which are the
   * mana cost of its card, or the morph cost with its {X} as `X` (CR 702.37e). Absent when the card is not a creature card or has no mana cost (it can never be turned face up), and for every other viewer. Whether the player can
   * pay it now is the priority decision's: it lists a `turnFaceUp` option when they can.
   */
  readonly turnFaceUpCost?: readonly string[];
  /** Only with `turnFaceUpCost`: turning it face up also sacrifices a permanent its controller chooses (CR 702.37e, 118.3: "Morph—Sacrifice another creature."). */
  readonly turnFaceUpSacrifice?: true;
  /** Only with `turnFaceUpCost`: turning it face up also returns that many permanents its controller chooses to their owners' hands (CR 702.37e, 118.3). */
  readonly turnFaceUpReturn?: number;
  /**
   * Only in the view of the player who controls a face-down permanent that can be turned face up: what it would be the moment it was turned face up now, with everything that
   * applies to it as it is (counters, effects, other permanents' abilities): its power and toughness and its keyword abilities. For deciding whether to turn it up (the AI reads
   * it); absent for every other viewer and when the card can't be turned face up.
   */
  readonly ifFaceUp?: {
    readonly power: number | null;
    readonly toughness: number | null;
    readonly keywords: readonly string[];
  };
  readonly foretold?: true;
  readonly foretoldTurn?: number;
  /**
   * For a card in exile that an effect exiled face down (CR 406.3, D-187: "exile the top two cards of target opponent's library face down"), set both on
   * the view of the players who may look at it (with the whole card) and on the placeholder the others get. A card Hideaway exiled or a foretold card
   * has `faceDown` only.
   */
  readonly exiledFaceDown?: true;
  /**
   * The X announced for a spell or activated ability on the stack that has one (CR 107.3a, D-103):
   * "X is 3". Absent for everything else, and for a spell cast without paying its mana cost.
   */
  readonly x?: number;
  /**
   * What the permanent chose as it entered the battlefield (D-100): "As this enters, choose a creature type
   * / a color". Public, to both players. Absent when nothing was chosen, and for everything but a permanent.
   */
  readonly chosen?: ChosenValues;
  /** The color its owner chose for this commander before the game began (CR 607.2p, 903.4b), while it gives the object its color. Public, in every zone the viewer sees the card in. */
  readonly commanderColor?: Color;
  /**
   * The player this permanent's controller chose secretly as it entered ("secretly choose an opponent", Stalking Leonin): `player`, and `revealed` once the cost "Reveal the player you chose"
   * was paid. Shown only to the player who chose it until then (the other seats' views have no such field, so they cannot tell which player was chosen), to everyone after. Absent when
   * nothing was chosen, and for everything but a permanent.
   */
  readonly secretChoice?: { readonly player: SeatId; readonly revealed: boolean };
  /** The numbers revealed for this permanent's secretly chosen number (The Toymaker's Trap), public. */
  readonly numbersChosen?: readonly number[];
  /**
   * For a card in a hand or a command zone with a mana cost: what casting its front face would cost
   * now in mana symbols, after commander tax and cost reductions (CR 601.2f, D-095): the cost the
   * engine would ask, not the printed one. Kicker, additional costs and alternative costs are not in
   * it. Absent for a land and outside those zones.
   */
  readonly castCost?: readonly string[];
  /** Life that replaces this commander's mana tax if cast from the command zone now. */
  readonly castCostLife?: number;
  /**
   * The additional costs to cast the card's face that is up (CR 118.8, D-095), as its rules text
   * says: what the caster sacrifices or discards besides the mana. Public, like `oracleText`. Absent
   * when there are none, and for a permanent.
   */
  readonly additionalCosts?: readonly Cost[];
  /**
   * "Sacrifice an artifact or creature or pay {4}" (CR 118.8, D-181): the two ways the caster may pay an additional cost, as the card says them
   * (`CardFace.additionalCostChoice`); the caster is asked as the card is cast. Public, like `additionalCosts`. Absent when there is no such choice.
   */
  readonly additionalCostChoice?: readonly (readonly Cost[])[];
  /**
   * For a card in its owner's graveyard with a printed flashback (CR 702.34a): the flashback cost, as the card says it ("Flashback—Sacrifice three creatures": a sacrifice and no mana),
   * so a player or an agent can tell what the cast would give up. Public, like `oracleText`. Absent for any other card.
   */
  readonly flashbackCost?: readonly Cost[];
  /**
   * For a card with more than one face (split, Adventure, double-faced: CR 709, 715, 712): the index
   * of the face that is up, which is 0 except for a spell on the stack cast as its second half, its
   * Adventure or its back face, and a double-faced permanent that is transformed or was played as
   * its back face. `name`, `types`, `manaCost`, `oracleText`, `keywords` and `activated` are those
   * of the characteristics the object has now: both halves combined for a split card outside the
   * stack (CR 709.4). Absent for a single-faced card and for a token.
   */
  readonly face?: number;
  /** True on a split spell cast fused (CR 702.102a): it has the combined characteristics of both halves while `face` stays 0. */
  readonly fused?: true;
  /**
   * Every face of such a card, in definition order, for the preview panel and a face chooser: each
   * face's printed characteristics (name, mana cost, colors, type line, power, toughness, rules
   * text), whichever face is up. Absent when `face` is.
   */
  readonly faces?: readonly FaceView[];
  /**
   * The card's layout, for a card with more than one face: 'split', 'adventure', 'modal_dfc' or
   * 'transform'. Tells the UI how to word the faces ("Adventure", "back face") and what the
   * options `face` means. Absent when `face` is.
   */
  readonly layout?: CardLayout;
  /**
   * For a Room on the battlefield (CR 709.5c): the halves that are unlocked, 0 the left half and 1 the right half (an empty list when both are locked); `faces` has the two halves as
   * printed. A locked half gives the permanent no name, mana cost or rules text (CR 709.5), so `name`, `manaCost`, `oracleText` and the abilities are those of the unlocked halves.
   * Whether a locked half can be unlocked now is the priority decision's: it lists an `unlockDoor` option. Absent for every other object.
   */
  readonly unlockedDoors?: readonly number[];
  /** D-277 (CR 701.42a, 712.4a): present on a melded permanent only: the two front faces it is made of and its mana value. See `MeldView`. */
  readonly meld?: MeldView;
  /**
   * CR 730.2, 702.140c (Mutate): present on a merged permanent only: the names of the cards and tokens that represent it, top to bottom (the first is the name `name` has unless
   * an effect changed it). Absent for every other object.
   */
  readonly mergedCards?: readonly string[];
  /**
   * True for a card in exile that resolved as an Adventure (CR 715.3d): its owner may cast it from
   * there. Absent otherwise.
   */
  readonly onAdventure?: true;
  /** CR 722.3a (D-214): the permanent has the designation "prepared" (its prepare spell waits in exile to be cast). Absent otherwise. */
  readonly prepared?: true;
  /** CR 722.3c (D-214): the copy of a prepare spell in exile, which the controller of the prepared permanent may cast. Absent otherwise. */
  readonly preparedSpell?: true;
  /**
   * For a Saga on the battlefield with chapter abilities: its final chapter number (CR 714.2d), so
   * the UI can show lore counters against it ("2 / 3"); the counters are `counters.lore`. Absent
   * otherwise.
   */
  readonly finalChapter?: number;
  /**
   * For a chapter ability of a Saga on the stack: the chapter number that was reached (CR 714.2b),
   * so the UI can name it "Chapter II" even when the ability covers several (CR 714.2c). Absent for
   * every other object.
   */
  readonly chapter?: number;
}

/** A special action of a card in a hand (`ObjectView.specialActions`, D-128). */
export interface SpecialActionView {
  readonly kind: 'suspend' | 'foretell' | 'plot';
  /** The mana the action costs now: the suspend cost, {2} for foretell, or the plot cost. */
  readonly cost: readonly string[];
  /** For suspend: how many time counters the card gets (N); `'X'` for "Suspend X", chosen as the action is taken. */
  readonly counters?: number | 'X';
  /** For foretell: the foretell cost the card is cast for from exile later. */
  readonly castCost?: readonly string[];
  /** For plot: the plot whose cost is the card's mana cost, which the top card of the library has from a permanent (CR 702.170a, `topCardHasPlotOfManaCost`). */
  readonly byManaCost?: true;
}

/** A named alternative cost of a card in hand, or of a card with escape in a graveyard, and what it costs now (`ObjectView.alternativeCosts`, D-121, D-124). */
export interface AlternativeCostView {
  readonly kind: NamedAlternativeKind;
  readonly cost: readonly string[];
  /** For escape (D-124): how many other cards of the graveyard are exiled as part of the cost. */
  readonly exile?: number;
  /** For `tapPermanents` (D-149): how many untapped permanents of this filter are tapped as part of the cost. */
  readonly tap?: { readonly filter: ObjectFilter; readonly count: number };
  /** For an evoke cost that exiles a card of the hand (CR 702.74a, "Evoke—Exile a red card from your hand"): the kind of card exiled as part of the cost. */
  readonly exileFromHand?: ObjectFilter;
  /** How many cards that cost exiles, when more than one (Commandeer: 2). */
  readonly exileFromHandCount?: number;
  /** For `payLife` (CR 118.9, Snuff Out): the life paid as part of the cost. */
  readonly life?: number;
  /** For a `payMana` cost that has an opponent gain life (CR 118.9, Invigorate): how much. */
  readonly opponentGainsLife?: number;
  /** For `sacrificeFromGraveyard` (issue 159): how many permanents of this filter are sacrificed as part of the cost. */
  readonly sacrifice?: { readonly filter: ObjectFilter; readonly count: number };
  /** For a blitz cost with a discard (CR 702.152a, "Blitz—{2}{R}{R}, Discard a card."): how many cards of the hand are discarded as part of the cost. */
  readonly discard?: number;
  /** For `returnPermanents` (CR 118.9, Daze): the permanent the caster returns to its owner's hand as part of the cost. */
  readonly returnToHand?: ObjectFilter;
}

/** One face of a multi-faced card, as printed: its name, cost, type line, rules text and values. */
export type FaceView = Characteristics;

/**
 * D-277 (CR 701.42a, 712.4a, 202.3c): what a melded permanent is made of. `components` are the printed front faces of the two cards that represent it, in
 * order (the commander's card first when one is), and `manaValue` its mana value, the sum of the mana values of those front faces. The characteristics of
 * the object itself (name, types, power, abilities, text) are those of the combined back face, as for any object (CR 712.8g).
 */
export interface MeldView {
  readonly components: readonly FaceView[];
  readonly manaValue: number;
}

/**
 * A revealed companion (CR 103.2b, 702.139): public to every viewer, as the card it is in its printed values. While `brought` is false the card is outside the
 * game (in no zone, in no count); once true it is an ordinary card of the game, in whichever zone it is in now.
 */
export interface CompanionView {
  readonly name: string;
  readonly manaCost: readonly string[] | null;
  readonly supertypes: readonly Supertype[];
  readonly types: readonly CardType[];
  readonly subtypes: readonly Subtype[];
  readonly colors: readonly Color[];
  readonly power: number | null;
  readonly toughness: number | null;
  readonly oracleText: string;
  readonly brought: boolean;
}

/** A player's dungeon (CR 309, 701.49): the dungeon card in their command zone and the room their venture marker is on, with the names the card prints (CR 309.4b). */
export interface DungeonView {
  readonly dungeon: DungeonId;
  /** The name of the dungeon card. */
  readonly name: string;
  readonly room: DungeonRoom;
  /** The name of the room the venture marker is on. */
  readonly roomName: string;
  /** The text of the room ability of that room (CR 309.4c). */
  readonly roomText: string;
  /** Whether the marker is on the bottommost room: the next venture completes the dungeon (CR 701.49c). */
  readonly bottom: boolean;
}

function dungeonViewOf(d: {
  readonly dungeon: DungeonId;
  readonly room: DungeonRoom;
}): DungeonView {
  const card = DUNGEONS[d.dungeon];
  const room = roomData(d.dungeon, d.room);
  return {
    dungeon: d.dungeon,
    name: card.name,
    room: d.room,
    roomName: room?.name ?? '',
    roomText: room?.text ?? '',
    bottom: (room?.exits.length ?? 0) === 0,
  };
}

export interface SeatView {
  readonly id: SeatId;
  readonly life: number;
  readonly poison: number;
  readonly handCount: number;
  readonly libraryCount: number;
  /** Only the viewing seat's own hand is listed. */
  readonly hand: readonly ObjectView[] | null;
  /** The cards of this hand that its owner plays with revealed (CR 702.57b, a forecast ability), only where the hand itself is not listed; absent with none. */
  readonly shownCards?: readonly ObjectView[];
  /**
   * The top card of this player's library, only in this player's own view and only while a permanent they
   * control says they may look at it (CR 401.5, D-125). Never in another viewer's view; absent otherwise,
   * and for an empty library.
   */
  readonly libraryTop?: ObjectView;
  readonly graveyard: readonly ObjectView[];
  readonly command: readonly ObjectView[];
  readonly manaPool: readonly ManaObject[];
  readonly hasLost: boolean;
  readonly mulligans: number;
  readonly landsPlayedThisTurn: number;
  /** How many lands this player can play in a turn now: 1 and what effects and permanents add (CR 305.2, D-125). */
  readonly landPlaysAllowed: number;
  /** The life this player has lost this turn (CR 119.3): what "if an opponent lost life this turn" reads (D-124). */
  readonly lifeLostThisTurn: number;
  /** How many spells this player has cast this turn (CR 601.2i; copies are not cast): what Storm counts (D-129). */
  readonly spellsCastThisTurn: number;
  /** This player's companion (CR 103.2b, 702.139), public. Absent when they have none. */
  readonly companion?: CompanionView;
  readonly commanderTax: Readonly<Record<string, number>>;
  /** The amount of life replacing each commander's mana tax at the current cast count. */
  readonly commanderTaxLife: Readonly<Record<string, number>>;
  /**
   * How many times the Ring has tempted this player (CR 701.54c, D-196), which turns on the abilities of their emblem named The Ring (1: the legendary
   * Ring-bearer that evades greater power; 2: the loot; 3: the sacrifice of a blocker; 4: the life loss). Public. Absent until the first time.
   */
  readonly ringTempted?: number;
  /** This player has the city's blessing (CR 702.131c, D-264): public, kept for the rest of the game. Absent until they get it. */
  readonly citysBlessing?: true;
  /** This player has an enduring story (Storied): public, kept for the rest of the game. Absent until they get it. */
  readonly enduringStory?: true;
  /** The dungeon this player is in and the room their venture marker is on (CR 309.4, 701.49): public. Absent while they are in none. */
  readonly dungeon?: DungeonView;
  /** This player's speed (CR 702.179b): 1 to 4. Public. Absent until they have one. */
  readonly speed?: number;
  /** The energy counters this player has (CR 107.14, D-209). Public. Absent until the first time. */
  readonly energy?: number;
  /** The experience counters this player has (CR 122.1). Public. Absent until the first time. */
  readonly experience?: number;
  /** The rad counters this player has (CR 122.1i, 728.1). Public. Absent until the first time. */
  readonly rad?: number;
}

export interface CombatView {
  readonly attackers: readonly {
    readonly object: ObjectId;
    readonly target: AttackTarget;
    /** Stays true even if every blocker left (CR 509.1h). */
    readonly blocked: boolean;
    readonly blockedBy: readonly ObjectId[];
  }[];
}

export interface GameView {
  readonly viewer: SeatId;
  readonly turn: number;
  /** The seat whose turn this is: the active player, unless `noActivePlayer` says they have left the game. */
  readonly activeSeat: SeatId;
  /**
   * Present (true) when the player whose turn this is has left the game (CR 800.4j): the turn goes on to its end without an active player, and the
   * next player in turn order who is still in the game receives priority in their place. Absent otherwise.
   */
  readonly noActivePlayer?: true;
  readonly phase: PhaseId;
  readonly step: StepId;
  /**
   * Present (true) while a phase an effect added to the turn is going on (CR 500.8, D-356): `phase` says which kind it is, so the screen can tell an
   * additional beginning phase from the turn's own one. Absent in the turn's own phases.
   */
  readonly addedPhase?: true;
  /** The kind of the next phase an effect added to the turn that has not begun yet, when one waits (CR 500.8, D-356): what a pass at the end of this phase leads to. */
  readonly nextAddedPhase?: 'beginning' | 'combat' | 'main';
  /** Present (true) while the added phase going on is an added upkeep step (CR 500.10, 500.11): its draw step is skipped, so the phase ends with its upkeep step. */
  readonly upkeepOnly?: true;
  readonly prioritySeat: SeatId | null;
  readonly seats: readonly SeatView[];
  /** The monarch (CR 725.1, D-127): public. Null while nobody has the designation. */
  readonly monarch: SeatId | null;
  /** The player with the initiative (CR 726.1): public. Absent while nobody has the designation. */
  readonly initiative?: SeatId;
  /** The game's day or night designation (CR 731.1): public. Null while it is neither. */
  readonly dayNight: 'day' | 'night' | null;
  readonly battlefield: readonly ObjectView[];
  readonly exile: readonly ObjectView[];
  /** The permanents that are phased out (CR 702.26, D-234): treated as though they do not exist, but shown to the players. Absent when there are none. */
  readonly phasedOut?: readonly ObjectView[];
  readonly stack: readonly ObjectView[];
  /** Attackers and blockers are public information (CR 506). Null outside combat. */
  readonly combat: CombatView | null;
  /** Present, and `true`, while the turn is an extra turn (CR 500.7). */
  readonly extraTurn?: true;
  /** The extra turns that will be taken after this turn (CR 500.7), the next one first: the seat of each. Absent when there are none. */
  readonly extraTurns?: readonly SeatId[];
  /** Present, and `true`, while the turn order is reversed (Aeon Engine, CR 103.1 gives the default): it goes to the previous seat instead of the next one. */
  readonly turnOrderReversed?: true;
  /** How many extra turns have begun in the game (CR 500.7); absent while it is 0. `turn` counts them, the rounds of the turn order do not. */
  readonly extraTurnsTaken?: number;
  /** The pending decision, only when it is the viewer's. */
  readonly pending: PendingDecision | null;
  readonly decidingSeat: SeatId | null;
  /** CR 723.1: who controls the active player this turn. Absent with none. The viewer who does sees that player's hand. */
  readonly turnControlledBy?: SeatId;
  /**
   * The mulligan process while it goes on (CR 103.5, `GameState.mulliganRound`): who has kept, and who has declared a mulligan in the current round. A declaration is
   * public. Absent once every player has kept.
   */
  readonly mulliganRound?: {
    readonly kept: readonly SeatId[];
    readonly declared: readonly SeatId[];
  };
  /**
   * The cards a pending `chooseCards` or `arrangeCards` decision of the viewer offers (or, for a `confirmOptional` of purpose `anyOpponentMay`, the card revealed it is about), in the
   * decision's order (the cards looked at, top first, for an arrangement). A search shows its
   * matching library cards to its searcher alone (CR 701.23a) and a scry or surveil the top of the
   * library to the one who looks (CR 701.22a, 701.25a); the library is no part of the view, so the
   * chooser reads them here. Absent for any other decision and for every other viewer.
   */
  readonly pendingCards?: readonly ObjectView[];
  /**
   * What the seat everyone else is waiting on is doing, when it is choosing or arranging cards: only
   * that a search, a discard, a put on top, a scry, a surveil or a reordering is in progress, and the
   * spell or ability behind it (public on the stack). Set for a viewer who is not the deciding seat.
   * It names no card and no zone.
   */
  readonly waitingOn?: {
    readonly seat: SeatId;
    /** The player `seat` is choosing for: one who has left the game (CR 800.4g) or one `seat` controls while they search (Opposition Agent, CR 723.2). Absent when `seat` chooses for themselves. */
    readonly onBehalfOf?: SeatId;
    readonly purpose:
      | 'search'
      | 'discard'
      | 'putOnTop'
      | 'exile'
      | 'move'
      | 'lookTake'
      | 'lookSplit'
      | 'separate'
      | 'pile'
      | 'opponentChoice'
      | 'graveyardUpkeep'
      | 'handChoice'
      | 'entersExile'
      | 'entersDiscard'
      | 'discardToTop'
      | 'openingExile'
      | 'behold'
      | 'additionalExile'
      | 'reveal'
      | 'split'
      | 'copy'
      | 'pair'
      | 'cast'
      | 'drawEmpty'
      | 'scry'
      | 'surveil'
      | 'reorder'
      | 'bottom'
      | 'redraw'
      | 'splice';
    readonly sourceName: string;
  };
  /**
   * The harm record (issue 624): what each player did to each other player so far, by the key `"<victim>:<culprit>"`: damage, permanents removed or
   * taken, cards made to discard. Public, as every player saw it happen. Absent while nothing was recorded.
   */
  readonly harm?: Readonly<Record<string, HarmRecord>>;
  readonly commanderDamage: Readonly<Record<string, number>>;
  /**
   * The seat whose commander dealt each `commanderDamage` entry, by the same key (CR 903.10a,
   * 704.6c): "who is close to 21" in a game with several opponents.
   */
  readonly commanderDamageSources: Readonly<Record<string, SeatId>>;
  /**
   * The name of the commander that dealt each `commanderDamage` entry, by the same key: its card's name (the front face of a double-faced card). Public, as the
   * commander is (CR 903.3). The board draws the damage as a card of that commander.
   */
  readonly commanderDamageNames: Readonly<Record<string, string>>;
  readonly result: GameResult | null;
}

/** The owner of the commander behind each commander damage key (`"<victim>:<cardId>"`). */
function commanderDamageSources(state: GameState): Record<string, SeatId> {
  const owners = new Map<string, SeatId>();
  for (const s of state.seats) for (const c of s.commanders) owners.set(c, s.id);
  const out: Record<string, SeatId> = {};
  for (const key of Object.keys(state.commanderDamage)) {
    const owner = owners.get(key.slice(key.indexOf(':') + 1));
    if (owner !== undefined) out[key] = owner;
  }
  return out;
}

const isCardId = (id: string): id is CardId => /^c\d+$/.test(id);

/** The card name of the commander behind each commander damage key (`"<victim>:<cardId>"`): the front face's. */
function commanderDamageNames(state: GameState): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(state.commanderDamage)) {
    const card = key.slice(key.indexOf(':') + 1);
    if (!isCardId(card) || state.cards[card] === undefined) continue;
    const name = definitionOf(state, card).faces[0]?.name;
    if (name !== undefined) out[key] = name;
  }
  return out;
}

/** `castCost` and `additionalCosts` of a card that is not a permanent (see `ObjectView`). */
function castCostFields(
  state: GameState,
  obj: GameObject,
): {
  castCost?: readonly string[];
  castCostLife?: number;
  additionalCosts?: readonly Cost[];
  additionalCostChoice?: readonly (readonly Cost[])[];
  alternativeCosts?: readonly AlternativeCostView[];
  flashbackCost?: readonly Cost[];
} {
  if (obj.card === null || obj.zone === 'battlefield') return {};
  const castCost = castCostOf(state, obj);
  const face = printedFaceOf(definitionOf(state, obj.card), obj);
  const commanderTaxLife =
    obj.zone === 'command' && face?.commanderTaxLife !== undefined
      ? face.commanderTaxLife * (state.commanderCasts[obj.card] ?? 0)
      : 0;
  const additional = face?.additionalCosts;
  const choice = face?.additionalCostChoice;
  const alternatives = alternativeCostsOf(state, obj);
  const flashback = obj.zone === 'graveyard' ? flashbackCostOf(face ?? null) : null;
  return {
    ...(castCost === null ? {} : { castCost }),
    ...(commanderTaxLife === 0 ? {} : { castCostLife: commanderTaxLife }),
    ...(alternatives.length === 0 ? {} : { alternativeCosts: alternatives }),
    ...(additional === undefined ? {} : { additionalCosts: additional }),
    ...(choice === undefined ? {} : { additionalCostChoice: choice }),
    ...(flashback === null ? {} : { flashbackCost: flashback }),
  };
}

/**
 * What a viewer who may not look at a face-down foretold card (CR 702.143a: only its owner may) is shown of it:
 * that a card is in exile and whose it is, and nothing else.
 */
/**
 * `ObjectView.restrictions`, as a field to spread. A spell on the stack is also `cantBeCountered` when something other
 * than its own text says so (CR 101.2): a permanent, an effect of this turn or the mana spent on it.
 */
function restrictionsOf(
  state: GameState,
  obj: GameObject,
  own: readonly Restriction[],
): { restrictions?: readonly Restriction[] } {
  const protectedSpell =
    obj.zone === 'stack' && !own.includes('cantBeCountered') && !canBeCountered(state, obj.id);
  const all: readonly Restriction[] = protectedSpell ? [...own, 'cantBeCountered'] : own;
  return all.length === 0 ? {} : { restrictions: all };
}

/** `ObjectView.unblockableBy`, as a field to spread. */
function unblockableByOf(state: GameState, obj: GameObject): { unblockableBy?: readonly SeatId[] } {
  if (obj.zone !== 'battlefield') return {};
  const seats = state.continuousEffects.flatMap((e) =>
    e.change.kind === 'cantBeBlockedByPlayer' && e.objects.includes(obj.id) ? [e.change.seat] : [],
  );
  return seats.length === 0 ? {} : { unblockableBy: [...new Set(seats)].sort((a, b) => a - b) };
}

function controlEndsOf(state: GameState, obj: GameObject): { controlEnds?: ControlEnd } {
  const ends = controlEndOf(state, obj);
  return ends === undefined ? {} : { controlEnds: ends };
}

function faceDownView(state: GameState, obj: GameObject): ObjectView {
  return {
    id: obj.id,
    owner: obj.owner,
    controller: controllerOf(state, obj),
    zone: obj.zone,
    name: 'Face-down card',
    manaCost: null,
    supertypes: [],
    types: [],
    subtypes: [],
    colors: [],
    power: null,
    toughness: null,
    oracleText: '',
    tapped: false,
    damage: 0,
    counters: {},
    isCommander: false,
    summoningSick: false,
    isToken: false,
    keywords: [],
    protector: null,
    support: 'supported',
    targets: [],
    faceDown: true,
    ...(obj.exiledFaceDown === true ? { exiledFaceDown: true as const } : {}),
  };
}

/** The player who may look at a card Hideaway exiled (CR 702.75a, D-145): the controller of the permanent that exiled it, while it is still there. */
function hideawayLooker(state: GameState, obj: GameObject): SeatId | null {
  const source = obj.hideaway === undefined ? undefined : state.objects[obj.hideaway];
  return source?.zone === 'battlefield' ? controllerOf(state, source) : null;
}

/**
 * True when `viewer` may not look at the card `obj` in exile (it is shown as "Face-down card"): a foretold card is known to its owner alone
 * (CR 702.143a, D-128), and a card Hideaway exiled face down may be looked at by the player who controls the permanent that exiled it while it is
 * on the battlefield (CR 702.75a, D-145) and by every player who has been allowed to look at it, until it leaves exile (CR 406.3, `lookers`);
 * nobody else. `determinize` reads it too.
 */
export function isFaceDownTo(state: GameState, obj: GameObject, viewer: SeatId): boolean {
  if (isForetold(obj) && obj.owner !== viewer) return true;
  // CR 406.3 (D-187): a card an effect exiled face down can be examined only by the players that effect allowed to look at it.
  if (obj.exiledFaceDown === true && obj.lookers?.includes(viewer) !== true) return true;
  return (
    obj.hideaway !== undefined &&
    obj.lookers?.includes(viewer) !== true &&
    hideawayLooker(state, obj) !== viewer
  );
}

/** The special actions of a card in a hand (`ObjectView.specialActions`). */
function specialActionFields(
  state: GameState,
  obj: GameObject,
): { specialActions?: readonly SpecialActionView[] } {
  if (obj.card === null) return {};
  // CR 702.170f (Fblthp, Lost on the Range): the top card of a library, shown only to who may see it, lists its plots (its own, and the one whose cost is its mana cost).
  if (obj.zone === 'library') {
    const plots: SpecialActionView[] = [];
    const own = plotSymbols(state, obj);
    if (own !== null) plots.push({ kind: 'plot', cost: own });
    const byManaCost = plotSymbols(state, obj, true);
    if (byManaCost !== null) plots.push({ kind: 'plot', cost: byManaCost, byManaCost: true });
    return plots.length === 0 ? {} : { specialActions: plots };
  }
  if (obj.zone !== 'hand') return {};
  const face = definitionOf(state, obj.card).faces[0] ?? null;
  const suspend = suspendOf(face);
  const foretell = foretellCostOf(face);
  const plot = plotOf(face);
  const actions: SpecialActionView[] = [];
  if (suspend !== null) {
    actions.push({
      kind: 'suspend',
      cost: suspend.cost.flatMap((c) => (c.kind === 'mana' ? [...c.symbols] : [])),
      counters: suspend.count,
    });
  }
  if (foretell !== null) {
    actions.push({
      kind: 'foretell',
      cost: ['2'],
      castCost: foretell.flatMap((c) => (c.kind === 'mana' ? [...c.symbols] : [])),
    });
  }
  if (plot !== null) {
    actions.push({
      kind: 'plot',
      cost: plot.cost.flatMap((c) => (c.kind === 'mana' ? [...c.symbols] : [])),
    });
  }
  return actions.length === 0 ? {} : { specialActions: actions };
}

/** `viewer` is the seat looking; a card face down in exile is shown in full only to its owner (D-128). */
/** `ObjectView.commanderTax` of `obj`, as a field to spread (`shown`: the viewer may know it is a commander). */
function commanderTaxOf(
  state: GameState,
  obj: GameObject,
  shown: boolean,
): { commanderTax?: number } {
  const card = shown ? commanderCardOf(state, obj) : null;
  if (card === null) return {};
  if (definitionOf(state, card).faces[0]?.commanderTaxLife !== undefined) return {};
  const casts = state.commanderCasts[card] ?? 0;
  return casts > 0 ? { commanderTax: 2 * casts } : {};
}

/** The permanent's own card as printed, for `ObjectView.copyKept`: its name and the rules text of its front face. */
function ownCard(card: CardDefinition): { readonly card: string; readonly cardText: string } {
  return { card: card.name, cardText: card.faces[0]?.oracleText ?? '' };
}

function copyFacts(
  state: GameState,
  obj: GameObject,
): Pick<ObjectView, 'copiedName' | 'copiedFrom' | 'copiedToken' | 'copyKept'> {
  const origin = copyOriginOf(state, obj);
  // CR 400.7: an original that left the battlefield is a new object, so there is nothing left to point at.
  const from = origin?.from;
  const kept = origin?.kept;
  return {
    ...(origin?.name === undefined ? {} : { copiedName: origin.name }),
    ...(from === undefined || !state.battlefield.includes(from) ? {} : { copiedFrom: from }),
    ...(origin?.name === undefined || origin.token === undefined ? {} : { copiedToken: true }),
    ...(kept === undefined
      ? {}
      : {
          copyKept: {
            ...(obj.card === null ? {} : ownCard(definitionOf(state, obj.card))),
            ...kept,
          },
        }),
  };
}

function objectView(state: GameState, id: ObjectId, viewer: SeatId): ObjectView {
  const obj = getObject(state, id);
  // CR 723.4: the controller of another player sees what that player sees, so a card hidden from `viewer` but not from them is shown.
  const other = controlledBySeat(state, viewer);
  if (other !== null && isFaceDownTo(state, obj, viewer) && !isFaceDownTo(state, obj, other)) {
    return objectView(state, id, other);
  }
  if (isFaceDownTo(state, obj, viewer)) return faceDownView(state, obj);
  // CR 602.2b, 702.29a (Cycling): an ability activated from a hand is on the stack while its costs are still to be paid (an {X} is chosen first), and its source card is still in that hand:
  // nobody but its owner may learn what the card is yet, so the other seats see a face-down placeholder.
  // Only while the activation is being made (`state.casting`): once it is on the stack for good, a triggered ability from a revealed hand card (Miracle, CR 702.94b) is public.
  if (
    obj.stack?.kind === 'ability' &&
    state.casting?.object === obj.id &&
    state.casting.fromZone === 'hand' &&
    state.casting.seat !== viewer &&
    state.casting.seat !== other
  ) {
    return faceDownView(state, obj);
  }
  const d = derive(state, obj);
  const shown = printedCard(obj);
  const def = shown === null ? null : definitionOf(state, shown);
  // An ability on the stack is shown under its source's name and text (CR 113.7a).
  const abilitySource = obj.stack?.kind === 'ability' ? obj.stack.source : null;
  const origin = abilitySource === null ? null : sourceInfo(state, abilitySource);
  // CR 725.2, 701.54c (D-127, D-196): the abilities of the monarch and of the Ring have no source; they are shown as "The monarch" or
  // "The Ring" with the rule's text.
  const inherentShown = obj.stack?.inherent === undefined ? null : inherentName(obj.stack.inherent);
  const inherentText = obj.stack?.inherent === undefined ? null : INHERENT_TEXT[obj.stack.inherent];
  const bearerSeat = ringBearerSeat(state, obj);
  const goaders =
    obj.zone === 'battlefield' ? [...new Set([...goadersOf(state, obj.id), ...d.goadedBy])] : [];
  const partner = partnerOf(state, obj);
  const activated = activatedAbilitiesOf(state, obj);
  const landwalks = d.abilities.flatMap((a) =>
    a.kind === 'keyword' && a.keyword.kind === 'landwalk' ? [a.keyword.landType] : [],
  );
  // CR 708.2, 708.5 (D-312): a face-down permanent is shown to every viewer as what it is face down; only the player who controls it (also while it is phased out) sees the
  // card behind it. Everything that comes from the card instead of the characteristics (the commander status, the support badge, the faces) is left out for the others.
  const down = faceDownBy(obj);
  const landMana = d.types.includes('land') ? landManaTypes(state, obj) : [];
  const tokenSource = abilitySource === null ? obj : objectOrLki(state, abilitySource);
  const token =
    down === null &&
    tokenSource !== null &&
    tokenSource.emblem !== true &&
    faceDownBy(tokenSource) === null
      ? tokenSource.token
      : null;
  const downController =
    down === null
      ? null
      : controllerOf(state, obj.zone === 'phased' ? { ...obj, zone: 'battlefield' } : obj);
  const controls =
    downController !== null && (downController === viewer || downController === other);
  const hiddenFront =
    controls && obj.card !== null ? definitionOf(state, obj.card).faces[0] : undefined;
  const turnUp = controls ? turnUpSymbols(state, obj) : null;
  const upNow = turnUp === null ? null : withoutFaceDown(obj);
  const upDerived = upNow === null ? null : derive(state, upNow);
  // CR 301.7a, 302.6: what a permanent that is not a creature (yet) would have as one.
  const asCreature = obj.zone === 'battlefield' && !d.types.includes('creature');
  const printed = asCreature ? copiableValues(state, obj).characteristics : null;
  return {
    id,
    owner: obj.owner,
    controller: controllerOf(state, obj),
    zone: obj.zone,
    name: inherentShown ?? origin?.name ?? faceDownLabel(obj) ?? d.name,
    manaCost: d.manaCost,
    supertypes: d.supertypes,
    types: d.types,
    subtypes: d.subtypes,
    colors: d.colors,
    power: d.power,
    toughness: d.toughness,
    oracleText: inherentText ?? origin?.oracleText ?? oracleTextOf(state, obj),
    tapped: obj.tapped,
    damage: obj.damage,
    counters: obj.counters,
    ...(obj.zone === 'battlefield' && (obj.level !== undefined || d.subtypes.includes('Class'))
      ? { level: obj.level ?? 1 }
      : {}),
    ...(obj.zone === 'battlefield' && obj.monstrous === true ? { monstrous: true as const } : {}),
    ...(obj.zone === 'battlefield' && obj.harnessed === true ? { harnessed: true as const } : {}),
    ...(obj.zone === 'battlefield' && obj.renowned === true ? { renowned: true as const } : {}),
    ...(obj.zone === 'battlefield' && down === null && isFlipped(obj)
      ? { flipped: true as const }
      : {}),
    ...(obj.zone === 'battlefield' && obj.solved === true ? { solved: true as const } : {}),
    ...(obj.zone === 'battlefield' && obj.suspected !== undefined
      ? { suspected: true as const }
      : {}),
    isCommander: (down === null || controls) && commanderCardOf(state, obj) !== null,
    ...commanderTaxOf(state, obj, down === null || controls),
    summoningSick: obj.zone === 'battlefield' && isSummoningSick(state, obj),
    ...controlEndsOf(state, obj),
    ...(bearerSeat === null ? {} : { ringBearer: bearerSeat }),
    ...(obj.zone === 'battlefield' && obj.sector !== undefined ? { sector: obj.sector } : {}),
    ...(goaders.length === 0 ? {} : { goadedBy: goaders }),
    ...(obj.zone !== 'battlefield' || d.affectedBy.length === 0
      ? {}
      : { affectedBy: d.affectedBy }),
    ...(partner === null ? {} : { pairedWith: partner.id }),
    ...(partner === null && isPaired(state, obj) ? { pairedPhasedOut: true as const } : {}),
    ...(asCreature && wouldBeSummoningSick(state, obj)
      ? { wouldBeSummoningSick: true as const }
      : {}),
    ...(typeof printed?.power === 'number' && typeof printed.toughness === 'number'
      ? { printedPt: { power: printed.power, toughness: printed.toughness } }
      : {}),
    isToken: obj.token !== null && obj.emblem !== true,
    ...(token === null
      ? {}
      : { tokenDefinition: { ...token.characteristics, abilities: token.abilities } }),
    ...(obj.emblem === true ? { emblem: true as const } : {}),
    ...(obj.emblemOf === undefined ? {} : { emblemOf: obj.emblemOf }),
    ...(d.loyalty !== null && d.types.includes('planeswalker')
      ? { printedLoyalty: d.loyalty }
      : {}),
    ...(obj.zone === 'battlefield' && loyaltyLimitReached(state, obj)
      ? { loyaltyUsed: true as const }
      : {}),
    ...(obj.copyOf === undefined ? {} : { copy: true as const }),
    // CR 707.2: a token made as a copy, or a permanent a copy effect gives the values of another object.
    ...(obj.zone === 'battlefield' && (obj.token?.copy === true || isCopying(state, obj))
      ? { permanentCopy: true as const }
      : {}),
    ...(obj.zone === 'battlefield' && down === null ? copyFacts(state, obj) : {}),
    keywords: keywordsOf(state, obj),
    ...restrictionsOf(state, obj, d.restrictions),
    ...unblockableByOf(state, obj),
    ...(landwalks.length === 0 ? {} : { landwalks }),
    protector: obj.protector,
    // D-277: a melded permanent is unsupported when either of its two cards is.
    support:
      (down === null || controls) &&
      cardsOf(obj).some((c) => definitionOf(state, c).support === 'unsupported')
        ? 'unsupported'
        : down === null || controls
          ? (def?.support ?? 'supported')
          : 'supported',
    ...(down === null ? {} : { faceDown: true as const, faceDownBy: down }),
    ...(hiddenFront === undefined
      ? {}
      : (({ abilities: _abilities, spell: _spell, ...printed }) => ({ hiddenFace: printed }))(
          hiddenFront,
        )),
    // CR 702.37e: a morph cost with an {X} (Bane of the Living) is shown with its {X}, which is announced as the permanent is turned face up.
    ...(turnUp === null
      ? {}
      : {
          turnFaceUpCost: (turnUpCostSymbols(state, obj) ?? turnUp).filter(
            (symbol) => symbol !== '0',
          ),
        }),
    // CR 702.37e, 118.3 (Gift of Doom): its morph cost sacrifices a permanent besides the mana.
    ...(turnUp === null || turnUpSacrificeOf(state, obj) === null
      ? {}
      : { turnFaceUpSacrifice: true as const }),
    ...(turnUp === null || turnUpReturnOf(state, obj) === null
      ? {}
      : { turnFaceUpReturn: turnUpReturnOf(state, obj)?.count ?? 0 }),
    ...(upNow === null || upDerived === null
      ? {}
      : {
          ifFaceUp: {
            power: upDerived.power,
            toughness: upDerived.toughness,
            keywords: keywordsOf(state, upNow),
          },
        }),
    targets: obj.stack?.chosenTargets ?? [],
    ...(abilitySource === null ? {} : { abilitySource }),
    ...(landMana.length === 0 ? {} : { landMana }),
    ...(obj.stack?.kind === 'ability' && obj.stack.triggerSubject !== undefined
      ? { triggerSubject: obj.stack.triggerSubject }
      : {}),
    ...(obj.stack?.kind === 'ability' && obj.stack.ability !== null
      ? { ability: obj.stack.ability }
      : {}),
    ...(activated.length === 0 ? {} : { activated }),
    ...(d.attachedTo === null ? {} : { attachedTo: d.attachedTo }),
    ...(obj.attachedToPlayer === undefined ? {} : { attachedToPlayer: obj.attachedToPlayer }),
    ...(d.attachments.length === 0 ? {} : { attachments: d.attachments }),
    ...(obj.zone === 'battlefield' &&
    d.types.includes('creature') &&
    hasRestriction(state, obj, 'assignsDamageByToughness')
      ? { damageByToughness: true as const }
      : {}),
    ...(obj.zone === 'battlefield' && regenerationShieldsOn(state, id) > 0
      ? { regenerationShields: regenerationShieldsOn(state, id) }
      : {}),
    ...(obj.zone === 'battlefield' &&
    d.types.includes('creature') &&
    allCombatDamagePrevented(state, id)
      ? { combatDamagePrevented: true as const }
      : {}),
    ...(obj.stack?.kicked === true || obj.kicked === true ? { kicked: true as const } : {}),
    ...(obj.stack?.bargained === true ? { bargained: true as const } : {}),
    ...((obj.stack?.kicks ?? obj.kicks) === undefined
      ? {}
      : { kicks: obj.stack?.kicks ?? obj.kicks }),
    ...(obj.stack?.replicated === undefined ? {} : { replicated: obj.stack.replicated }),
    ...(obj.stack?.spliced === undefined
      ? {}
      : { spliced: obj.stack.spliced.map((card) => definitionOf(state, card).name) }),
    ...(obj.stack?.flashback === true ? { flashback: true as const } : {}),
    ...(obj.stack?.free === true ? { free: true as const } : {}),
    ...((obj.stack?.alt ?? obj.alt) === undefined
      ? {}
      : { alternative: obj.stack?.alt ?? obj.alt }),
    ...(obj.stack?.suspended === true ? { suspended: true as const } : {}),
    ...(isForetold(obj)
      ? { faceDown: true as const, foretold: true as const, foretoldTurn: obj.foretoldTurn }
      : {}),
    ...(obj.hideaway === undefined && obj.exiledFaceDown !== true
      ? {}
      : { faceDown: true as const }),
    ...(obj.exiledFaceDown === true ? { exiledFaceDown: true as const } : {}),
    // CR 702.75a: the viewer who may look at a Hideaway card knows which permanent exiled it (its linked ability may play it).
    ...(obj.hideaway !== undefined && obj.zone === 'exile' ? { hideawaySource: obj.hideaway } : {}),
    ...specialActionFields(state, obj),
    ...(obj.stack?.x == null ? {} : { x: obj.stack.x }),
    ...(obj.stack == null || obj.stack.chosenModes.length === 0
      ? {}
      : {
          modes: obj.stack.chosenModes,
          modeTexts: (
            modalOfObject(obj, (def == null ? undefined : printedFaceOf(def, obj))?.spell)?.modes ??
            []
          ).map((m) => m.text),
        }),
    ...(obj.chosen === undefined ? {} : { chosen: obj.chosen }),
    ...commanderColorOf(state, obj),
    // The secret choice is the chooser's own until it is revealed (CR 701.20a).
    ...(obj.numbersChosen === undefined ? {} : { numbersChosen: obj.numbersChosen }),
    ...(obj.secretChoice === undefined ||
    (obj.secretChoice.revealed !== true && obj.secretChoice.by !== viewer)
      ? {}
      : {
          secretChoice: {
            player: obj.secretChoice.player,
            revealed: obj.secretChoice.revealed === true,
          },
        }),
    ...castCostFields(state, obj),
    // CR 712.4b, 712.8a (D-277): the combined back face of a meld card is only the characteristics of a melded permanent, so a meld card is not shown
    // as a card with two faces; the melded permanent says what it is made of (`meld`).
    ...(down === null && def !== null && def.faces.length > 1 && def.layout !== 'meld'
      ? {
          // CR 710.2: the half of a flip card that is up on a flipped permanent is its second.
          face: isFlipped(obj) && def.layout === 'flip' ? 1 : obj.face,
          ...(obj.fused === true ? { fused: true as const } : {}),
          layout: def.layout,
          faces: def.faces.map(({ abilities: _abilities, spell: _spell, ...printed }) => printed),
        }
      : {}),
    ...(obj.zone === 'battlefield' && down === null && doorsOf(state, obj) !== null
      ? { unlockedDoors: obj.unlockedDoors ?? [] }
      : {}),
    ...(obj.merged === undefined || down !== null
      ? {}
      : {
          mergedCards: obj.merged.map((part) =>
            part.token !== null
              ? part.token.characteristics.name
              : definitionOf(state, part.card as NonNullable<typeof part.card>).name,
          ),
        }),
    ...(obj.meldedWith === undefined || obj.card === null
      ? {}
      : {
          meld: {
            components: cardsOf(obj).flatMap((card) => {
              const front = definitionOf(state, card).faces[0];
              if (front === undefined) return [];
              const { abilities: _abilities, spell: _spell, ...printed } = front;
              return [printed];
            }),
            manaValue: manaValueOfCost(d.manaCost, obj),
          },
        }),
    ...(obj.onAdventure === true ? { onAdventure: true as const } : {}),
    ...(obj.prepared === true ? { prepared: true as const } : {}),
    ...(obj.prepareOf !== undefined ? { preparedSpell: true as const } : {}),
    ...(obj.zone === 'battlefield' && isSaga(d.subtypes) && finalChapterOf(d.abilities) > 0
      ? { finalChapter: finalChapterOf(d.abilities) }
      : {}),
    ...(obj.stack?.chapter === undefined ? {} : { chapter: obj.stack.chapter }),
  };
}

/** CR 607.2p, 903.4b: the color chosen for a commander before the game began, while its ability gives it that color (not for a face-down object or one that copies another). */
function commanderColorOf(state: GameState, obj: GameObject): { commanderColor?: Color } {
  if (!cardsOf(obj).some((card) => state.cards[card]?.chosenColor !== undefined)) return {};
  const color = chosenCommanderColorOf(state, obj, textValuesOf(state, obj).abilities);
  return color === null ? {} : { commanderColor: color };
}

/** The name of a spell on the stack, or of the permanent a triggered ability on it belongs to. */
function stackObjectName(state: GameState, id: ObjectId): string {
  const obj = state.objects[id];
  const origin = obj?.stack?.kind === 'ability' ? obj.stack.source : id;
  if (obj?.stack?.inherent !== undefined) return inherentName(obj.stack.inherent);
  return origin === null ? '' : (sourceInfo(state, origin)?.name ?? '');
}

function combatView(state: GameState): CombatView | null {
  const combat = state.combat;
  if (!combat) return null;
  return {
    attackers: combat.attackers
      .filter((a) => state.objects[a.object]?.zone === 'battlefield')
      .map((a) => ({
        object: a.object,
        target: a.target,
        blocked: a.blocked,
        blockedBy: combat.blocks
          .filter(
            (b) => b.attacker === a.object && state.objects[b.blocker]?.zone === 'battlefield',
          )
          .map((b) => b.blocker),
      })),
  };
}

function companionViewOf(
  state: GameState,
  seat: SeatId,
): { companion: CompanionView } | Record<string, never> {
  const companion = state.seats[seat]?.companion;
  const face =
    companion === undefined ? undefined : state.definitions[companion.definition]?.faces[0];
  if (companion === undefined || face === undefined) return {};
  return {
    companion: {
      name: face.name,
      manaCost: face.manaCost,
      supertypes: face.supertypes,
      types: face.types,
      subtypes: face.subtypes,
      colors: face.colors,
      power: typeof face.power === 'number' ? face.power : null,
      toughness: typeof face.toughness === 'number' ? face.toughness : null,
      oracleText: face.oracleText,
      brought: companion.brought,
    },
  };
}

/** CR 702.57b: the cards a player plays with revealed, for a viewer who does not see the hand. */
function shownCardsOf(
  state: GameState,
  seat: SeatState,
  viewer: SeatId,
): { shownCards?: readonly ObjectView[] } {
  if (seat.id === viewer || controlledBySeat(state, viewer) === seat.id) return {};
  const shown = seat.hand.filter((id) => state.objects[id]?.shownInHand === true);
  return shown.length === 0 ? {} : { shownCards: shown.map((id) => objectView(state, id, viewer)) };
}

export function getView(state: GameState, viewer: SeatId): GameView {
  const seats: SeatView[] = state.seats.map((s) => {
    // CR 401.5: only the player who may look sees it, or everyone while it is revealed.
    const controlled = controlledBySeat(state, viewer);
    const top =
      topCardVisibleTo(state, s.id, viewer) ??
      (controlled === null ? null : topCardVisibleTo(state, s.id, controlled));
    return {
      id: s.id,
      life: s.life,
      poison: s.poison,
      handCount: s.hand.length,
      libraryCount: s.library.length,
      // CR 723.4: the controller of a player sees that player's hand.
      hand:
        s.id === viewer || s.id === controlled
          ? s.hand.map((id) => objectView(state, id, viewer))
          : null,
      ...shownCardsOf(state, s, viewer),
      ...(top === null ? {} : { libraryTop: objectView(state, top, viewer) }),
      graveyard: s.graveyard.map((id) => objectView(state, id, viewer)),
      command: s.command.map((id) => objectView(state, id, viewer)),
      manaPool: s.manaPool,
      hasLost: s.hasLost,
      mulligans: s.mulligans,
      landsPlayedThisTurn: s.landsPlayedThisTurn,
      landPlaysAllowed: landPlaysAllowed(state, s.id),
      lifeLostThisTurn: s.lifeLostThisTurn,
      spellsCastThisTurn: s.spellsCastThisTurn,
      commanderTax: Object.fromEntries(
        s.commanders.map((c) => {
          const face = state.cards[c] === undefined ? undefined : definitionOf(state, c).faces[0];
          return [c, face?.commanderTaxLife === undefined ? 2 * (state.commanderCasts[c] ?? 0) : 0];
        }),
      ),
      commanderTaxLife: Object.fromEntries(
        s.commanders.flatMap((c) => {
          const face = state.cards[c] === undefined ? undefined : definitionOf(state, c).faces[0];
          return face?.commanderTaxLife === undefined
            ? []
            : [[c, face.commanderTaxLife * (state.commanderCasts[c] ?? 0)]];
        }),
      ),
      ...companionViewOf(state, s.id),
      ...(s.ring === undefined ? {} : { ringTempted: s.ring.tempted }),
      ...(s.citysBlessing === true ? { citysBlessing: true as const } : {}),
      ...(s.enduringStory === true ? { enduringStory: true as const } : {}),
      ...(s.dungeon === undefined ? {} : { dungeon: dungeonViewOf(s.dungeon) }),
      ...(s.speed === undefined ? {} : { speed: s.speed }),
      ...(s.energy === undefined ? {} : { energy: s.energy }),
      ...(s.experience === undefined ? {} : { experience: s.experience }),
      ...(s.rad === undefined ? {} : { rad: s.rad }),
    };
  });
  const pending = state.pending;
  // A decision that shows its cards to its seat alone: a choice of cards, or an arrangement.
  const choosing =
    pending?.kind === 'chooseCards'
      ? {
          seat: pending.seat,
          source: pending.source,
          purpose: pending.purpose,
          cards: pending.legal,
          onBehalfOf: pending.onBehalfOf,
          // CR 723.4 (Opposition Agent): what the searching player would see, they see while their controller chooses.
          alsoSees: pending.control === undefined ? undefined : pending.onBehalfOf,
        }
      : pending?.kind === 'arrangeCards'
        ? {
            seat: pending.seat,
            source: pending.source,
            purpose: pending.purpose,
            cards: pending.cards,
          }
        : // CR 700.3 (D-303): both piles of the cards revealed, which are still in a library, to the player who chooses between them.
          pending?.kind === 'chooseOption' &&
            pending.purpose === 'pile' &&
            pending.piles !== undefined
          ? {
              seat: pending.seat,
              source: pending.source,
              purpose: 'pile' as const,
              cards:
                pending.piles.faceDownPile === 1
                  ? pending.piles.second
                  : pending.piles.faceDownPile === 2
                    ? pending.piles.first
                    : [...pending.piles.first, ...pending.piles.second],
            }
          : null;
  return {
    viewer,
    turn: state.turn.number,
    activeSeat: state.turn.activeSeat,
    ...(state.seats[state.turn.activeSeat]?.hasLost === true && state.result === null
      ? { noActivePlayer: true as const }
      : {}),
    phase: state.turn.phase,
    step: state.turn.step,
    ...(state.turn.addedAfter === undefined ? {} : { addedPhase: true as const }),
    ...(state.turn.addedPhases?.[0] === undefined
      ? {}
      : { nextAddedPhase: state.turn.addedPhases[0].phase }),
    ...(state.turn.upkeepOnly === true ? { upkeepOnly: true as const } : {}),
    prioritySeat: state.turn.prioritySeat,
    seats,
    monarch: state.monarch,
    ...(state.initiative === undefined ? {} : { initiative: state.initiative }),
    dayNight: state.dayNight ?? null,
    battlefield: state.battlefield.map((id) => objectView(state, id, viewer)),
    exile: state.exile.map((id) => objectView(state, id, viewer)),
    ...((state.phased ?? []).length === 0
      ? {}
      : { phasedOut: (state.phased ?? []).map((id) => objectView(state, id, viewer)) }),
    stack: state.stack.map((id) => objectView(state, id, viewer)),
    combat: combatView(state),
    ...(state.turn.extra === true ? { extraTurn: true as const } : {}),
    ...(state.turnOrderReversed === true ? { turnOrderReversed: true as const } : {}),
    ...(state.extraTurnsTaken === undefined ? {} : { extraTurnsTaken: state.extraTurnsTaken }),
    ...((state.extraTurns ?? []).length === 0
      ? {}
      : { extraTurns: [...(state.extraTurns ?? [])].reverse() }),
    pending:
      pending !== null && pending.seat === viewer
        ? pending.kind === 'chooseOption' &&
          pending.purpose === 'pile' &&
          pending.piles?.faceDownPile !== undefined
          ? {
              ...pending,
              piles: {
                ...pending.piles,
                ...(pending.piles.faceDownPile === 1 ? { first: [] } : { second: [] }),
              },
            }
          : pending
        : null,
    decidingSeat: pending?.seat ?? null,
    ...(state.turn.controlledBy === undefined ||
    turnControllerOf(state, state.turn.activeSeat) === null
      ? {}
      : { turnControlledBy: state.turn.controlledBy }),
    ...(state.mulliganRound === undefined ? {} : { mulliganRound: state.mulliganRound }),
    ...(choosing !== null && (choosing.seat === viewer || choosing.alsoSees === viewer)
      ? { pendingCards: choosing.cards.map((id) => objectView(state, id, viewer)) }
      : {}),
    // Sin Prodder (CR 701.20a): the card revealed from another player's library, which the opponent asked about it reads here (the library is no part of the view).
    ...(pending?.kind === 'confirmOptional' &&
    pending.purpose === 'anyOpponentMay' &&
    pending.subject !== undefined &&
    pending.seat === viewer
      ? { pendingCards: [objectView(state, pending.subject, viewer)] }
      : {}),
    ...(choosing !== null && choosing.seat !== viewer
      ? {
          waitingOn: {
            seat: choosing.seat,
            purpose: choosing.purpose,
            sourceName: stackObjectName(state, choosing.source),
            ...(choosing.onBehalfOf === undefined ? {} : { onBehalfOf: choosing.onBehalfOf }),
          },
        }
      : {}),
    ...(state.harm === undefined ? {} : { harm: state.harm }),
    commanderDamage: state.commanderDamage,
    commanderDamageSources: commanderDamageSources(state),
    commanderDamageNames: commanderDamageNames(state),
    result: state.result,
  };
}
