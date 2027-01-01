/**
 * Pending decisions (SPEC 4.2, 17.1 A2, D-002). The engine is always waiting on exactly one
 * decision for exactly one seat. Having priority is a decision kind. Each kind names the seat that
 * decides and the legal options (or a validator for choices too large to list).
 *
 * UI and AI each implement a Record<DecisionKind, Handler>; the mapped type fails to compile when
 * a kind has no handler.
 */

import type { CastAlternativeKind } from '../ast/features';
import type { Cost, Keyword, TargetSpec, Trigger } from '../ast/types';
import type { CardType, Color, PartyType } from '../characteristics';
import type { CardId, DecisionId, ObjectId, SeatId } from '../ids';
import type { ManaColor } from '../mana/types';
import type { ChosenTarget } from './chosen';
import type { AttackTarget, DamageAssignment, DamageChoice, DamageRecipient } from './combat-types';
import type { GameEvent, VoteCast } from './events';

export type { VoteCast };

/** What a land played from the hand has been asked and answered so far (`ChooseOptionDecision.entersSoFar`). */
export interface EntersSoFar {
  readonly paid?: boolean;
  readonly revealed?: ObjectId;
  readonly copy?: ObjectId | null;
  /** What the players asked so far chose ("each player chooses war or peace"). */
  readonly playerOptions?: Readonly<Record<SeatId, string>>;
}

interface DecisionBase {
  readonly id: DecisionId;
  readonly seat: SeatId;
  /**
   * The player this decision is made for when `seat` is not the one it belongs to. Without `control` (CR 800.4g): the player who has left the game the resolving spell or ability asked
   * this choice of; `seat` makes it for them, chosen by the controller of the spell or ability (a `chooseOption` decision of purpose `standIn`), and "that player" in the rest of the text
   * is still the player who left (CR 800.4i). With `control` (CR 723.2, 723.5): the player `seat` controls. The answer is taken as theirs. Absent for every other decision.
   */
  readonly onBehalfOf?: SeatId;
  /**
   * CR 723.2, 723.5 (Opposition Agent): `seat` controls `onBehalfOf` while that player searches their library and makes this choice for them. Absent for a stand-in (CR 800.4g)
   * and for every decision a player makes themselves. `'turn'` (CR 723.1): `seat` controls `onBehalfOf` during that player's turn.
   */
  readonly control?: 'search' | 'turn';
}

/** What a seat holding priority may do (CR 117.1). */
export type PriorityOption =
  | { readonly kind: 'pass' }
  /**
   * Play a land card (CR 305.1). `face` is present exactly when the card has more than one face
   * that can be cast or played (split, adventure, modal double-faced: CR 709.3, 715.3, 712.12):
   * the index into the card definition's faces, one option per land face.
   */
  | { readonly kind: 'playLand'; readonly object: ObjectId; readonly face?: number }
  /**
   * Cast a spell. `alternative: 'flashback'` casts the card from its owner's graveyard by paying
   * its flashback cost instead of its mana cost (CR 702.34a, 118.9); `alternative: 'free'` casts it
   * without paying its mana cost (CR 118.9, D-095), offered only while the condition of the card's
   * `alternativeCosts` holds, as a separate option beside the ordinary cast; `alternative: 'overload'` and
   * the other named alternatives (D-121) are one option each, listed only when their cost can be paid
   * (CR 118.9a: one alternative cost per spell). Without it the card is cast
   * from the hand or the command zone, or from exile when it is on an Adventure (CR 715.3d; face 0
   * only). `face` is present exactly when the card has more than one face that can be cast (split,
   * adventure, modal double-faced: CR 709.3, 715.3, 712.11b): the index into the card definition's
   * faces, one option per castable face. Absent for every other card, whose face 0 is cast.
   */
  | {
      readonly kind: 'castSpell';
      readonly object: ObjectId;
      readonly alternative?: CastAlternativeKind;
      readonly face?: number;
      /** CR 702.102a (Fuse): the option that casts both halves of a split card with Fuse from the hand as one spell; it has no `face`. */
      readonly fused?: true;
      /**
       * A card cast from the graveyard by `playFromGraveyardEachType` that has more than one permanent type still free (an artifact creature) has one option for each: the type the
       * spell is cast as, whose slot it uses. Absent for every other cast. An action that leaves it out lets the engine choose.
       */
      readonly permanentType?: CardType;
    }
  /**
   * Activate an activated ability (CR 602) that is not a mana ability: of a permanent on the
   * battlefield, or of a card in hand that has one (Cycling, CR 702.29a). `abilityIndex` is the
   * index among the object's derived abilities. Mana abilities keep `activateAbility`.
   */
  | { readonly kind: 'activate'; readonly object: ObjectId; readonly abilityIndex: number }
  | {
      readonly kind: 'activateAbility';
      readonly source: ObjectId;
      readonly abilityIndex: number;
      /** A mana ability whose cost discards the player's whole hand (CR 118.3): the web client says so and an agent leaves it alone. */
      readonly discardsHand?: true;
      /** The card a mana ability's "Discard a card" cost discards in this play (CR 601.2b, 701.9). */
      readonly discard?: ObjectId;
      /** For mana abilities with a choice of color (any color, commander identity, "could produce"). */
      readonly color: ManaColor | null;
      /**
       * For a mana ability that makes one of several combinations ("Add {R}{R}, {R}{W}, or {W}{W}",
       * D-099): the combination, in the order W, U, B, R, G, C. `color` is null then. Absent otherwise.
       */
      readonly combination?: readonly ManaColor[];
      /**
       * For a mana ability whose land has triggered mana abilities of "adds an additional one mana of any color" (CR 605.1b, 106.1b): the colors they add, one option for each choice
       * (`Action.extraColors`). Absent when there is nothing to choose.
       */
      readonly extraColors?: readonly ManaColor[];
      /**
       * For a mana ability whose cost sacrifices a kind of permanent ("Sacrifice a Spirit: Add {R}.", D-222, CR 601.2b) when the player has more than one to give
       * up: one option for each permanent they may give up, this one. Absent when the cost sacrifices nothing, only the source, or when there is one candidate.
       */
      readonly sacrifice?: ObjectId;
      /**
       * For a mana ability whose cost taps an untapped permanent besides the source ("{T}, Tap an untapped creature you control: Add one mana of any color.", D-625, CR 601.2b)
       * when the player has more than one to tap: one option for each permanent they may tap, this one. Absent otherwise.
       */
      readonly tapped?: ObjectId;
      /**
       * For a mana ability whose cost taps X untapped permanents besides the source ("{T}, Pay 2 life, Tap X untapped tokens you control: Add X mana in any combination of colors.",
       * CR 118.3, 106.1b, 605.3b): the permanents the option taps; `combination` has one color for each. The options hold only the representative ones (all the permanents the player
       * may tap, with a few of the many combinations of that many mana), because every X, set of permanents and combination is a play: the engine accepts any other that
       * `Action.tappedMany` names. Absent for any other mana ability.
       */
      readonly tappedMany?: readonly ObjectId[];
      /**
       * For a mana ability whose cost sacrifices X permanents ("{T}, Sacrifice X Goats: Add X mana of any one color.", CR 107.3, 605.3b): the permanents the option sacrifices. The options
       * hold, for each X from 1 up, the ones given up first, one per color; the engine accepts any other list that `Action.sacrificedMany` names (none included).
       */
      readonly sacrificedMany?: readonly ObjectId[];
      /** For a mana ability whose cost exiles a permanent ("Exile a creature you control: Add X mana ...", Food Chain, CR 605.3b): the one this option exiles (`Action.exiled`). */
      readonly exiled?: readonly ObjectId[];
      /**
       * For a mana ability that gives its mana to a player of the controller's choice ("{T}: A player of your choice adds {C}.", "{T}: Choose a player. That player adds one mana of any color
       * they choose.", CR 605.1a, 106.4, 608.2d): one option for each other player still in the game (`Action.forPlayer`). Absent when the mana is the activator's own.
       */
      readonly forPlayer?: SeatId;
      /**
       * For a mana ability whose cost exiles cards from the player's graveyard (Sunken Palace, CR 118.3, 605.3b): the cards the cost may exile and how many it exiles. `Action.exiled`
       * names which; the option is on offer once for the default choice, and any valid choice is accepted. Absent for any other mana ability.
       */
      readonly exileCandidates?: readonly ObjectId[];
      readonly exileCount?: number;
      /**
       * For a mana ability whose cost removes any number of counters from its permanent (Mage-Ring Network, CR 118.3, 122.1): the number removed by this option, one option for each number
       * from 1 up to the counters on it, also the mana it makes. Absent for any other mana ability.
       */
      readonly removed?: number;
    }
  /** Suspend a card from the hand (CR 702.62a, D-128): a special action, see the `suspend` action. */
  | { readonly kind: 'suspend'; readonly object: ObjectId }
  /** Foretell a card from the hand (CR 702.143a, D-128): a special action, see the `foretell` action. */
  | { readonly kind: 'foretell'; readonly object: ObjectId }
  /** Bring your companion into your hand (CR 116.2g, 702.139a): a special action, see the `bringCompanion` action. */
  | { readonly kind: 'bringCompanion' }
  /** Pay to ignore "players can't search libraries" of `object` until end of turn (CR 116.2d): a special action, see the `ignoreSearchLock` action. */
  | { readonly kind: 'ignoreSearchLock'; readonly object: ObjectId }
  /** Plot a card from the hand or the top of the library (CR 702.170a, 702.170f): a special action, see the `plot` action. */
  | { readonly kind: 'plot'; readonly object: ObjectId; readonly byManaCost?: true }
  /** Turn a face-down permanent face up (CR 116.2b, 701.40b, D-310): a special action, see the `turnFaceUp` action. */
  | { readonly kind: 'turnFaceUp'; readonly object: ObjectId }
  /** Unlock a locked half of a Room you control (CR 709.5e): a special action, see the `unlockDoor` action. */
  | { readonly kind: 'unlockDoor'; readonly object: ObjectId; readonly door: number }
  | { readonly kind: 'concede' };

export interface PriorityDecision extends DecisionBase {
  readonly kind: 'priority';
  readonly options: readonly PriorityOption[];
}

/** CR 103.5 (London mulligan): keep this hand or take a mulligan. */
export interface MulliganDecision extends DecisionBase {
  readonly kind: 'mulligan';
  readonly hand: readonly ObjectId[];
  /** Number of cards that would go to the bottom if the seat keeps now. */
  readonly bottomCount: number;
  /** False once taking another mulligan is no longer possible (seven already taken). */
  readonly canMulligan: boolean;
}

/** After keeping, put this many cards from hand on the bottom of the library (CR 103.5). */
export interface MulliganBottomDecision extends DecisionBase {
  readonly kind: 'mulliganBottom';
  readonly count: number;
  readonly hand: readonly ObjectId[];
}

/** CR 601.2c: choose targets for the spell or ability being put on the stack. */
export interface TargetsDecision extends DecisionBase {
  readonly kind: 'targets';
  readonly source: ObjectId;
  readonly specs: readonly TargetChoiceSpec[];
  /**
   * CR 601.2c, 601.2f, 601.2h: which targets go together when some choices of them make the spell cost more than the caster can pay, or do not let it be cast now (CR 601.3d). Absent when
   * every answer within the slots will do (`rules/target-payable.ts`).
   */
  readonly affordable?: AffordableTargets;
  /**
   * True when `source` is a triggered ability being put on the stack (CR 603.3d). Putting it on the
   * stack is not optional, so this decision has no `cancel`; absent for a spell or an activation.
   */
  readonly forTrigger?: true;
  /**
   * With `forTrigger` (Bladegriff Prototype, CR 603.3d, `TargetSpec.chosenBy`): the seat that controls the triggered ability when another player (the decision's `seat`) chooses its target.
   * Absent when the controller chooses.
   */
  readonly forController?: SeatId;
  /**
   * Mogg Assassin (CR 601.2c, 602.2b, `TargetSpec.chosenByControllerOf`): the seat that is activating the ability when another player (the decision's `seat`) chooses the target of a slot
   * after the activator chose the others. The decision has no `cancel`: only the activator takes the activation back. Absent otherwise.
   */
  readonly forActivator?: SeatId;
  /**
   * True when `source` is a copy of a spell that was just put on the stack and its controller may choose new targets
   * for it (CR 707.10c, D-129). The copy has `current` targets; the answer is any set within the slots' bounds in which
   * each target is a legal one or is the target the copy has in that slot (the player may leave any number of targets
   * unchanged, even if illegal). `legal` lists both, so every answer the engine accepts is in it. There is no cancel:
   * the copy is already on the stack. Absent otherwise.
   */
  readonly forCopy?: true;
  /** With `forCopy` or `forChange`: the targets the copy or the spell or ability has now (those of the original). */
  readonly current?: readonly ChosenTarget[];
  /**
   * True when a resolving "change the target of target spell or ability" effect asks its controller for the new target (CR 115.7a, 115.7b, D-181).
   * `source` is the spell or ability that changes it, `subject` the spell or ability on the stack whose target is changed, and `current` its target.
   * There is one slot, of the `subject`'s own target (`specId`), with exactly one target to choose among `legal`, which lists the legal targets
   * other than the current one (it is changed only to another legal target; nothing is asked when there is none, and the one possible is taken
   * without asking). There is no cancel: the effect is resolving. Absent otherwise.
   */
  readonly forChange?: true;
  /**
   * With `forChange`: the spell or ability on the stack whose target is changed. With `forCopy` (CR 115.7d, Boltbender, "choose new targets for any number of other spells and/or
   * abilities"): the spell or ability on the stack whose targets are chosen anew (not a copy); `source` is the resolving ability and `seat` its controller.
   */
  readonly subject?: ObjectId;
}

/** One discount or tax that some of the legal targets bring: generic mana more or less, once, when at least `needs` of `targets` are chosen. `tag` sets apart what is not generic mana, and the target that lets the spell be cast now (`FLASH_TAG`). */
export interface CostByTargets {
  readonly more: number;
  readonly less: number;
  readonly tag?: string;
  readonly needs: number;
  readonly targets: readonly ChosenTarget[];
}

/** What the choice of targets changes of the cost and the timing, and the totals of those changes the spell can be cast with (`costOfTargets`, `rules/target-answer.ts`): an answer is taken when its total is one of them. */
export interface AffordableTargets {
  readonly changes: readonly CostByTargets[];
  readonly totals: readonly string[];
}

export interface TargetChoiceSpec {
  readonly specId: string;
  readonly min: number;
  readonly max: number;
  /**
   * What the caster divides among the targets of this slot, read as the spell is cast (CR 601.2d, D-145): each target chosen carries a
   * `share` of at least 1 and the shares add up to this number. Absent for a slot that divides nothing. `max` is never more than it.
   */
  readonly divide?: number;
  /** With `divide`: "up to" that many (CR 601.2d): the shares may add up to less than `divide`, and no target may be chosen. */
  readonly divideUpTo?: true;
  /** With `divide`: what is divided is damage prevented, not dealt (Angel of Salvation). */
  readonly dividePrevents?: true;
  /**
   * For a slot of a copy of a spell that divides something (`forCopy`, D-149, CR 707.10, 115.7f): the original division cannot be changed, so the
   * answer holds as many targets as the copy has now (`min` = `max`) and names no share (`divide` is absent). A target left as it is keeps its
   * own share; the new targets, in the order they are named, take the shares of the targets they replace, in the order of `current`.
   */
  readonly keepsDivision?: true;
  /**
   * For a slot that takes at most one target for each opponent (`TargetSpec.onePerOpponent`, D-149, "for each opponent, exile up to one
   * target nonland permanent that player controls"): no two targets chosen may have the same `group` (the player who controls them).
   * Absent for every other slot.
   */
  readonly onePerGroup?: true;
  /**
   * With `onePerGroup` (`TargetSpec.differentControllers`, Hylda group 3: "any number of target tapped creatures with different controllers"): the groups are the controllers
   * of the targets, any player's, the controller of the spell included, so the slot is not "for each opponent". Absent otherwise.
   */
  readonly eachController?: true;
  /** "Each have a different mana value" (`TargetSpec.differentManaValues`, CR 202.3): no two targets chosen for this slot have the same `manaValue`, which each `legal` target says. */
  readonly differentManaValues?: true;
  /** "Up to two target cards from a single graveyard" (`TargetSpec.singleGraveyard`, CR 115.1, 404.1): every target of this slot has the same `group` (the owner of the graveyard). */
  readonly sameGroup?: true;
  /** "Any number of target creature cards with total power 10 or less" (`TargetSpec.totalPowerAtMost`, CR 208.1): the targets of this slot have total power of at most this; each `legal` target says its `power`. */
  readonly totalPowerAtMost?: number;
  /** "Any number of target artifacts and/or enchantments with total mana value X or less" (`TargetSpec.totalManaValueAtMost`, CR 202.3): the targets of this slot have total mana value of at most this (the amount read as the targets are chosen); each `legal` target says its `manaValue`. */
  readonly totalManaValueAtMost?: number;
  /** "Any number of target creatures with equal toughness" (`TargetSpec.equalToughness`, V.A.T.S.): the targets of this slot all have the same toughness; each `legal` target says its `toughness`. */
  readonly equalToughness?: true;
  /** "Two target creatures ... that share a creature type" (`TargetSpec.shareCreatureType`, Secret Tunnel): the targets of this slot have a creature type in common; each `legal` target says its `creatureTypes`. */
  readonly shareCreatureType?: true;
  /** "Up to three target cards from their graveyard" (`TargetSpec.ownedByTarget`): every target of this slot is a card of the graveyard of the player chosen for the slot with this id (its `group`). */
  readonly ownedBy?: string;
  /** "Each of up to two other targets" (`TargetSpec.differentFrom`, D-151): no target of this slot is a target chosen for the slot with this id. */
  readonly differentFrom?: string;
  /** "Another target creature that player controls" (`TargetSpec.sameControllerAs`, CR 115.1, 109.4): every target of this slot has the controller (the `group` of the legal list) of the target chosen for the slot with this id. */
  readonly sameControllerAs?: string;
  /** "Each mode must target a different player" (`ModeChoice.differentTargets`, CR 700.2d): no target of this slot is a target chosen for any slot with one of these ids (the slots of the other chosen modes, or, with `TargetSpec.alsoDifferentFrom`, more earlier slots of the ability: "a third target creature"). */
  readonly differentFromAll?: readonly string[];
  /**
   * The slot as the card words it (the `TargetSpec` it came from, public like the card's text): the interface reads "target creature you control" from it so a
   * spell with several slots says what each slot is for. Absent when the engine builds a slot of its own (a changed target, an Aura's host).
   */
  readonly target?: TargetSpec;
  /** Every legal target for this slot, computed by the engine (CR 115, 608.2b). */
  readonly legal: readonly ChosenTarget[];
  /**
   * For a modal spell or ability (D-114): the index of the mode this slot belongs to. The slots of the
   * chosen modes come in printed order of the modes, each mode's slots in order (CR 601.2c, 700.2c).
   * Absent for everything that is not modal.
   */
  readonly mode?: number;
  /**
   * For a slot of a mode chosen more than once (CR 700.2d, D-344): which instance of the mode it is, 1 for the second, 2 for the third; the slot of the first
   * instance has no `instance`. Every instance has its own slot and the same target may be chosen for each.
   */
  readonly instance?: number;
}

/** CR 601.2g-h: pay the total cost. `auto` lets the payment planner choose the sources. */
export interface PayManaDecision extends DecisionBase {
  readonly kind: 'payMana';
  readonly source: ObjectId;
  readonly totalCost: readonly string[];
  /** Life already paid as part of the locked total cost, shown in the payment prompt when present. */
  readonly lifePaid?: number;
  /**
   * Mana abilities of permanents the seat may tap now, as object and ability index. `colors` is
   * set when the player picks the color the source makes (any color, "{U} or {B}", the commander's
   * identity) and lists the colors on offer in the order to show them; a one-entry list needs no
   * question. A manual tap of such a source must name one of them. A source whose ability costs
   * mana is listed too: by hand its cost is paid from the pool, so tap the sources that pay first.
   */
  readonly manaSources: readonly {
    readonly object: ObjectId;
    readonly abilityIndex: number;
    readonly colors?: readonly ManaColor[];
    /**
     * Set instead of `colors` when the source makes one of several combinations of mana (D-099): the
     * combinations on offer, each in the order W, U, B, R, G, C. A manual tap must name one of them
     * as `combination` (a one-entry list needs no question).
     */
    readonly combinations?: readonly (readonly ManaColor[])[];
    /**
     * Set when a triggered mana ability of "adds an additional one mana of any color" (CR 605.1b, 106.1b) is on the permanent the source is, so the player has a choice to make:
     * the additional mana on offer (one list for each choice, in the order of those abilities). A manual tap of the source must name one of them as `extraColors`; `payAuto`
     * lets the planner choose the color the payment needs.
     */
    readonly extraColors?: readonly (readonly ManaColor[])[];
    /**
     * Set when the ability's cost sacrifices a kind of permanent ("Sacrifice a Spirit: Add {R}.", D-222, CR 601.2b) and the player has more than one to give up:
     * the permanents they may choose. A manual tap of the source must name one of them as `sacrifice`; `payAuto` gives up the one the planner prefers (a token
     * before a card, then the lowest mana value).
     */
    readonly sacrifices?: readonly ObjectId[];
    /**
     * Set when the ability's cost taps an untapped permanent besides the source (D-625, CR 601.2b) and the player has more than one to tap: the permanents they may
     * choose. A manual tap of the source must name one of them as `tapped`; `payAuto` taps the one the planner prefers.
     */
    readonly tappables?: readonly ObjectId[];
    /**
     * Set when the ability's cost exiles cards from the graveyard (Sunken Palace, CR 118.3, 605.3b): the cards it may exile and how many. A manual tap of the source may name the cards as
     * `exiled`; `payAuto` and a tap that names none exile the oldest ones.
     */
    readonly exileCandidates?: readonly ObjectId[];
    readonly exileCount?: number;
    /**
     * Set when the ability's cost removes any number of counters from its permanent (Mage-Ring Network, CR 118.3, 122.1): the most it may remove (the counters on it now). A manual tap names
     * how many as `removed` (at least 1); `payAuto` removes only as many as the payment needs from this source.
     */
    readonly removeUpTo?: number;
  }[];
  /**
   * `'ward'`, `'counterUnlessPays'`: the cost is not a spell's or an ability's but the one a
   * resolving "counter it unless its controller pays" ability asks (Ward, CR 702.21a, or "Counter
   * target spell unless its controller pays {3}"), after the controller accepted (`confirmOptional`
   * with the same purpose). `source` is that spell or ability on the stack and `subject` the spell
   * or ability that is countered if the cost is not paid. `cancel` is a legal answer and means "do
   * not pay": the spell or ability is countered. `'unlessPays'` (D-111): the cost of "[do something] unless
   * [that player] pays [cost]": `source` is the ability on the stack, `seat` the payer, `cancel` means
   * "do not pay" (the effect happens), `subject` is absent. Absent for the cost of a cast or an activation.
   */
  readonly purpose?:
    | 'ward'
    | 'counterUnlessPays'
    | 'unlessPays'
    | 'mayPay'
    | 'attackTax'
    | 'blockTax'
    | 'suspend'
    | 'foretell'
    | 'plot'
    | 'turnFaceUp'
    | 'unlockDoor'
    | 'ignoreSearchLock';
  /** For purpose `'unlockDoor'` (CR 709.5e): the half of the Room `source` that is unlocked once the cost is paid (0 the left half, 1 the right half). */
  readonly door?: number;
  /** For purpose `'turnFaceUp'` with an {X} in the morph cost (CR 702.37e): the X announced, already in `totalCost`; the permanent remembers it once it is turned face up. Absent for X = 0 or a cost without {X}. */
  readonly turnUpX?: number;
  /** Purpose `suspend`: the X chosen for "Suspend X" (CR 107.3d), which is the number of time counters the card gets. Absent for a printed number. */
  readonly suspendX?: number;
  readonly subject?: ObjectId;
  /**
   * For purpose `'unlessPays'` when the payment is the one of an upkeep keyword (D-127): `'echo'` (CR 702.30a:
   * "sacrifice it unless you pay [cost]") or `'cumulativeUpkeep'` (CR 702.24a: `cost` is already the cost for each
   * age counter, so `totalCost` is the whole payment). Declining or not paying sacrifices the source. Absent
   * for every other payment.
   */
  readonly upkeep?: 'echo' | 'cumulativeUpkeep';
  /**
   * For `'attackTax'` (CR 508.1h, D-125): the cost of attacking with the creatures in `attacks` ("Creatures can't
   * attack you unless their controller pays ..."). `seat` is the attacking player, `source` the first
   * permanent that taxes the attack, `totalCost` the whole of it, and `manaSources` is read with the
   * attackers already tapped (CR 508.1f). Nothing is declared yet: `payAuto` or `payManual` pays and then
   * declares exactly these attackers; `cancel` takes the declaration back and asks the `declareAttackers`
   * question again. Absent for every other payment.
   */
  readonly attacks?: readonly {
    readonly attacker: ObjectId;
    readonly target: AttackTarget;
    /** The attacker was exerted as it attacks (CR 701.43a, 508.1g): kept for the declaration that follows the payment. */
    readonly exert?: true;
    /** The creature the attacker enlisted (CR 702.154a, 508.1g): kept for the declaration that follows the payment. */
    readonly enlist?: ObjectId;
  }[];
  /**
   * For `'blockTax'` (CR 509.1d, D-149): the cost of blocking with the creatures in `blocks` ("Creatures can't block unless their controller
   * pays {1} for each of those creatures"). `seat` is the defending player, `source` the first permanent that taxes blocking, `totalCost` the whole
   * of it. Nothing is declared yet: `payAuto` or `payManual` pays and then declares exactly these blocks; `cancel` takes the declaration back and
   * asks the `declareBlockers` question again. Absent for every other payment.
   */
  readonly blocks?: readonly { readonly blocker: ObjectId; readonly attacker: ObjectId }[];
}
/*
 * For `'suspend'`, `'foretell'` and `'plot'` (D-128, CR 116.2f, 116.2h, 702.62a, 702.143a, 702.170a): the cost of a special action, paid
 * before the card is exiled. `source` is the card in the hand, `seat` its owner, `totalCost` the cost ({M} of the
 * suspend cost, or {2} for foretell). `payAuto` or `payManual` pays it and takes the action; `cancel` takes
 * nothing and gives priority back (nothing has happened).
 *
 * For `'turnFaceUp'` (CR 701.40b, 708.8, D-310): the cost of turning a face-down permanent face up, paid before it is turned. `source` is the permanent, `seat` its
 * controller (the only seat that gets the decision), `totalCost` the mana cost of its card. Answered like the cost of a special action.
 *
 * For `'unlockDoor'` (CR 709.5e): the unlock cost of a Room, the mana cost of the locked half `door`, paid before the half is unlocked. `source` is the permanent, `seat` its
 * controller. Answered like the cost of a special action.
 */

/** Cleanup: discard down to maximum hand size (CR 514.1). */
export interface DiscardDecision extends DecisionBase {
  readonly kind: 'discard';
  readonly count: number;
  readonly hand: readonly ObjectId[];
}

/** CR 903.9a (state-based action) and 903.9b (replacement): may the commander go to the command zone? */
export interface CommanderZoneDecision extends DecisionBase {
  readonly kind: 'commanderZone';
  readonly card: CardId;
  readonly object: ObjectId;
  readonly from: 'graveyard' | 'exile' | 'hand' | 'library';
}

/** CR 508.1: choose which creatures attack, and what each attacks. */
export interface DeclareAttackersDecision extends DecisionBase {
  readonly kind: 'declareAttackers';
  readonly candidates: readonly {
    readonly attacker: ObjectId;
    readonly targets: readonly AttackTarget[];
  }[];
  /**
   * The candidates that must be declared (CR 508.1d: "attacks each combat if able"): a declaration
   * that leaves one out is illegal. Always present, empty when nothing is required.
   */
  readonly mustAttack: readonly ObjectId[];
  /**
   * The active player whose creatures attack, present only when `seat` is another player: an effect lets that player choose which creatures attack ("You choose which creatures attack this
   * turn", Master Warcraft, `controlAttacks`, CR 508.1). `candidates`, `mustAttack` and the limits and costs are those of this player, read as the rules of CR 508.1a to 508.1d read them for the
   * active player; the declaration is made by `seat` and attacks as theirs, and the costs of attacking, exert and enlist are paid and chosen by this player (CR 508.1g, 508.1h).
   */
  readonly attackingPlayer?: SeatId;
  /**
   * The second stage of a declaration chosen by another player (Master Warcraft, 2008 ruling): the player who chose which creatures attack. `seat` is the active player, who now chooses
   * what each of those creatures attacks; `candidates` and `mustAttack` are narrowed to the creatures chosen, and the declaration must name exactly them. Absent for every other decision.
   */
  readonly chosenBy?: SeatId;
  /** With `chosenBy`: the declaration the player who chose the creatures made, a legal answer that the active player may change only in what is attacked. */
  readonly chosenAttacks?: readonly {
    readonly attacker: ObjectId;
    readonly target: AttackTarget;
  }[];
  /**
   * "Each opponent must attack with at least one creature each combat if able" (CR 508.1d, Seeker of Slaanesh): a requirement of the player, not of a creature: the declaration needs
   * at least one attacker, any one of the candidates that can attack for free. Absent when nothing requires it or no candidate can attack without paying.
   */
  readonly mustAttackWithOne?: true;
  /**
   * The candidates that "can't attack alone" (CR 506.5, 508.1a): a declaration with only one of them in it is refused. Absent when no candidate has it, or when there is no other candidate to attack with.
   */
  readonly cantAttackAlone?: readonly ObjectId[];
  /** "No more than one creature can attack each combat" (CR 508.1c, Silent Arbiter): the most creatures that may be declared. Absent with no limit. */
  readonly maxAttackers?: number;
  /** "No more than one creature can attack ~ each combat" (CR 508.1c, The Eternal Wanderer): the most creatures that may be declared as attacking each listed permanent. Absent with no such limit. */
  readonly attackLimits?: readonly { readonly target: AttackTarget; readonly max: number }[];
  /**
   * What attacking costs (D-125, CR 508.1h), present only when some target is taxed ("Creatures can't attack you
   * unless their controller pays {2} for each creature they control that's attacking you"): for each taxed
   * target the mana each attacker costs to attack it (`cost`, the symbols of every tax on it, in the order the
   * planner pays them) and `affordable`, the most creatures that can attack that target and be paid for with
   * the mana available now (counted with every attacker without vigilance already tapped, so the number is a
   * floor: a declaration that fits it is always accepted). A declaration whose cost cannot be paid is refused,
   * and the legal-action list holds only declarations within `affordable`. A creature that is not required
   * to attack when every target of it is taxed (CR 508.1d): `mustAttack` leaves it out. When the cost depends on the
   * creature (a tax of some creatures, "Enchanted creature can't attack or block unless its controller pays {3}", or
   * a per-counter tax), `cost` is the dearest, `affordable` counts only the creatures that pay (the dearest first),
   * and `attackers` lists those creatures when some creature that can attack the target pays nothing there.
   */
  readonly attackCosts?: readonly {
    readonly target: AttackTarget;
    readonly cost: readonly string[];
    readonly affordable: number;
    readonly attackers?: readonly ObjectId[];
  }[];
}

/** CR 509.1: choose which creatures block, and which attacker each blocks. */
export interface DeclareBlockersDecision extends DecisionBase {
  readonly kind: 'declareBlockers';
  /**
   * The defending player whose creatures block, present only when it is not the player asked (`seat`): an effect lets another player choose the blocks ("You choose which creatures
   * block this turn and how those creatures block", Berserker's Frenzy, CR 509.1a). `candidates` are the creatures this defender controls; the rules of CR 509.1b to 509.1d are read
   * for them, and a cost to block is paid by this defender, not by `seat`.
   */
  readonly defender?: SeatId;
  readonly attackers: readonly {
    readonly attacker: ObjectId;
    readonly target: AttackTarget;
    /** How many creatures must block it if any do: 2 for menace (CR 702.111b), otherwise 1. */
    readonly minBlockers: number;
    /**
     * The most creatures that may block it (D-133, CR 509.1b: "can't be blocked by more than one creature"): 1 for an attacker
     * with that restriction. Absent when there is no limit.
     */
    readonly maxBlockers?: number;
    /** "Must be blocked if able" (D-206, CR 509.1c): a declaration that could block it and does not is refused. */
    readonly mustBeBlocked?: true;
    /**
     * "Must be blocked by exactly one creature if able" (CR 509.1c, Nacatl War-Pride): set with `mustBeBlocked` and `maxBlockers` 1 when one creature may block it (no menace), so a
     * declaration obeys it with a single blocker. When a creature must be blocked by exactly one creature but cannot be (menace), none of the three is set.
     */
    readonly mustBeBlockedByExactlyOne?: true;
    /** "All creatures able to block this creature do so" (CR 509.1c, Treeshaker Chimera): each creature of the decision that can block it must, as far as the other rules allow. */
    readonly mustBeBlockedByAll?: true;
    /**
     * "Must be blocked by a Dalek if able" (CR 509.1c): for each such requirement, the creatures of the decision that obey it by blocking this attacker. Never holds an empty list.
     */
    readonly mustBeBlockedBy?: readonly (readonly ObjectId[])[];
  }[];
  /** "No more than one creature can block each combat" (CR 509.1b, Silent Arbiter): the most creatures this declaration may block with (the limit less those already declared). Absent with no limit. */
  readonly maxBlockers?: number;
  /**
   * The candidates that "can't block alone" (CR 506.5, 509.1a): a declaration where one of them is the only blocker of the whole combat is refused. Absent when no candidate has it, or when the
   * restriction cannot bite (a creature already blocks).
   */
  readonly cantBlockAlone?: readonly ObjectId[];
  readonly candidates: readonly {
    readonly blocker: ObjectId;
    readonly canBlock: readonly ObjectId[];
    /** This creature must block this turn if able (D-572). */
    readonly mustBlock?: true;
    /** CR 509.1c (`requireBlockOf`): the attackers among `canBlock` this creature is required to block if able, one entry for each requirement. */
    readonly mustBlockAttackers?: readonly ObjectId[];
    /** CR 509.1a ("can block an additional creature each combat"): the most attackers this creature may block, when more than one. Absent for the usual one. */
    readonly maxBlocks?: number;
  }[];
  /**
   * What blocking costs (D-149, CR 509.1d), present only when some permanent taxes it ("As long as this creature is attacking, creatures can't block
   * unless their controller pays {1} for each of those creatures"): `cost` is the mana each blocking creature costs (the symbols of every tax, in
   * the order the planner pays them), `affordable` the most creatures that can block and be paid for with the mana available now, `source` the first
   * permanent that taxes. A declaration with more blockers than `affordable` is refused, and the legal-action list holds none. Blocking does not tap,
   * so the number is exact for mana from lands and is a floor for mana from creatures that block. When only some creatures are taxed ("Enchanted creature can't attack or
   * block unless its controller pays {3}", CR 509.1d), `blockers` lists the candidates that pay: the others block for free and are not counted, `cost` is the dearest of
   * what the listed ones pay and `affordable` counts them the dearest first (a floor). A creature that pays to block is not required to (CR 509.1c): `mustBlock` is left off it.
   */
  readonly blockCost?: {
    readonly cost: readonly string[];
    readonly affordable: number;
    readonly source: ObjectId;
    readonly blockers?: readonly ObjectId[];
  };
}

/**
 * CR 510.1: divide combat damage where the controller has a real choice. Only attackers blocked
 * by several creatures, or with trample, appear; every other assignment is forced and automatic.
 */
export interface AssignDamageDecision extends DecisionBase {
  readonly kind: 'assignDamage';
  readonly step: 'firstStrike' | 'regular';
  /** The choices of `seat`: the active player's attackers, or the blocking creatures of one defender that block several attackers (CR 510.1d). */
  readonly choices: readonly DamageChoice[];
  /** What the players asked before `seat` assigned, kept until the last of them has answered and the damage is dealt. */
  readonly decided?: readonly DamageAssignment[];
}

/**
 * CR 608.2d: an effect makes the controller choose permanents ("sacrifice a creature", "sacrifice
 * another permanent"). `legal` is computed by the engine; the answer is between `min` and `max` of
 * them. With no more candidates than `min` the engine chooses by itself and never asks.
 */
export interface ChoosePermanentDecision extends DecisionBase {
  readonly kind: 'choosePermanent';
  /** The player the chosen permanents would be attached to (purpose `attach` with a player as the host, CR 303.4c). */
  readonly subjectPlayer?: SeatId;
  /** The spell or ability on the stack that is resolving. */
  readonly source: ObjectId;
  /** With purpose `'entersCopy'`: the permanent does not copy the one chosen, the two exchange their text boxes (`entersAsCopy.exchangeTextBox`, CR 612.5). */
  readonly exchangeText?: true;
  /**
   * `'sacrifice'`: an effect or cost makes the controller sacrifice (CR 608.2d). `'legendRule'`:
   * the legend rule (CR 704.5j): `seat` controls the permanents in `legal`, which are legendary and
   * share a name; they choose the one to keep (`min` = `max` = 1), the rest go to their owners'
   * graveyards. No spell or ability is involved, so `source` is the first of `legal`. `'crew'`: the
   * cost of a crew ability (CR 702.122a), always `forCost`: `legal` are the untapped creatures `seat`
   * controls other than the Vehicle, `min` is 1, `max` is `legal.length`, and the answer must have
   * total power of at least `minTotalPower` (`powers` gives each one's power). `'effect'`: an effect
   * other than a sacrifice makes the controller choose permanents they control to move ("return a
   * land you control to its owner's hand", CR 608.2d); `legal` are the matching permanents. `'untap'` (CR 502.3, D-125): the untap step
   * of `seat`: `legal` are its tapped permanents with "You may choose not to untap ~ during your untap step" that
   * would untap, `min` is 0 and `max` is `legal.length`; the answer names the permanents that untap, the rest stay
   * tapped. No spell or ability is involved, so `source` is the first of `legal`. `'tap'` (D-133): the cost of an activated
   * ability that taps untapped permanents ("Tap three untapped Zombies you control"), always `forCost`: `legal` are
   * the untapped permanents that match, `min` and `max` the number to tap. `'bounce'` (D-139): the cost of an activated ability that
   * returns permanents to their owners' hands ("Return an artifact you control to its owner's hand"), always `forCost`: `legal` are
   * the permanents the player controls that match, `min` and `max` the number to return. `'fight'` (D-145): see `subject`.
   * `'untapChoice'` (D-216, CR 701.26a: "Untap up to three lands"): an effect untaps permanents the controller chooses; `legal` are the tapped
   * permanents on the battlefield that match, of any player, `min` is 0 and `max` the most that may be untapped. `'blight'` (D-407, CR 701.68a): the cost of
   * an activated ability that puts -1/-1 counters on a creature the player controls ("Blight 1"), always `forCost`: `legal` are the creatures they control that can
   * have the counters put on them, `min` and `max` are 1. `'untapCost'` (CR 701.26b): the cost of an activated ability that untaps tapped permanents ("Untap two
   * tapped creatures you control"), always `forCost`: `legal` are the tapped permanents the player controls that match, `min` and `max` the number to untap.
   * `'removeCountersCost'` (CR 118.3, 122.1): the cost of an activated ability that removes counters "from among" permanents ("Remove two +1/+1 counters from among creatures you control"), or the
   * counters a spell's additional cost removes to lower its cost (`removeCountersReduction`), always `forCost`: `legal` are the permanents the player controls that match and have a counter of the kind, `min` and `max` are 1 (one counter at a time).
   * `'exileCost'` (Primordial Mist, CR 118.3, 406.3): the cost of an activated ability that exiles a permanent the player controls ("Exile a face-down permanent you control face up"),
   * always `forCost`: `legal` are the permanents the player controls that match, `min` and `max` are 1.
   */
  readonly purpose:
    | 'sacrifice'
    | 'legendRule'
    | 'crew'
    | 'effect'
    | 'untap'
    | 'tap'
    | 'bounce'
    | 'exileCost'
    | 'fight'
    | 'proliferate'
    | 'auraHost'
    | 'entersCopy'
    | 'entersCopyOther'
    | 'cipher'
    | 'devour'
    | 'entersRemoveCounters'
    | 'ringBearer'
    | 'empowerJace'
    | 'amass'
    | 'bolster'
    | 'populate'
    | 'copyTrigger'
    | 'moveCounters'
    // CR 608.2d (Vastwood Hydra): the creature that gets the next counter of an effect that distributes counters among any number of untargeted creatures; `min` = `max` = 1, asked while counters are left and more than one creature could take them.
    | 'distributeCounters'
    | 'untapChoice'
    | 'conniveOrder'
    | 'spare'
    | 'soulbond'
    | 'blight'
    | 'untapCost'
    // CR 701.67a, 701.67b: the artifacts and creatures an activator may tap for the generic mana of a waterbend cost of an ability (`min` 0, `max` the generic mana of the waterbend cost, always `forCost`).
    | 'waterbendCost'
    | 'removeCountersCost'
    // CR 702.154a, 508.1g: the creature an attacker with enlist taps as the optional cost of attacking (`enlistAttacks`); `min` 0, `max` 1, `source` the attacker asked about.
    | 'enlist'
    | 'keep'
    // CR 701.3, 608.2d (Cass, Hand of Vengeance): "attach any number of Equipment that were attached to it to that creature": `legal` are the permanents that could be attached to `subject`, `min` 0.
    | 'attach'
    // CR 708.11, 707.9 (Vesuvan Shapeshifter): the creature a permanent being turned face up becomes a copy of ("As ~ enters or is turned face up, you may choose another creature"): `subject` and `source` the permanent, `min` 0, `max` 1; asked by the special action (with `turnUp`, no `cancel`: the cost is paid) and by an effect that turns it up.
    | 'turnUpCopy'
    // CR 701.56a: the permanents and suspended cards (in exile) that lose a time counter, then those (of the others) that gain one; `min` 0. And the suspended card time counters come off (`min` = `max` = 1).
    | 'timeTravelRemove'
    | 'timeTravelAdd'
    | 'suspendedRemove';
  /**
   * For `'fight'` (D-145, CR 701.14: "Each of those tokens fights a different one of those creatures"): `seat` (the controller of the effect)
   * chooses which creature of `legal` the creature `subject` fights; exactly one (`min` = `max` = 1). For `'auraHost'` (D-149, CR 303.4f):
   * `seat`, the player an Aura card enters the battlefield under, chooses which permanent of `legal` the Aura `subject` will enchant; exactly one.
   * For `'entersCopy'` (D-151, CR 707.9, 614.12: "As this artifact enters, you may have it become a copy of any creature on the battlefield"): `seat`, the
   * player the permanent `subject` enters under, chooses which permanent of `legal` it becomes a copy of; `min` is 0 when that is optional, `max` 1. The
   * permanent has not entered yet: `source` and `subject` are the object it is now.
   * For `'entersCopyOther'` (The Mimeoplasm, CR 614.12, 707.9b: "you may exile two creature cards from graveyards. If you do, it enters as a copy of one of those cards with a number of additional +1/+1
   * counters on it equal to the power of the other card"): asked after `'entersCopy'` chose the card to copy, `seat` chooses which of the other cards in `legal` (those of every graveyard that match) is the second one
   * exiled, whose power is the number of counters; exactly one. The permanent has not entered yet: `source` and `subject` are the object it is now.
   * For `'cipher'` (CR 702.99: "Then you may exile this spell card encoded on a creature you control"): `seat`, the controller of the resolving spell `subject` (= `source`), chooses which creature of
   * `legal` (all they control) the card is encoded on; `min` is 0 (the "may") and `max` 1. Asked as the spell has done everything else, before the card is put into exile or the graveyard.
   * For `'entersRemoveCounters'` (Sin, Unending Cataclysm, CR 614.12, 122.1: "As this creature enters, remove all counters from any number of artifacts, creatures, and enchantments"): `seat`, the player the
   * permanent `subject` enters under, chooses which of the permanents in `legal` (those of every player that have a counter and match the filter) lose every counter; `min` is 0 and `max` is
   * `legal.length`, and the permanent enters with counters for the number removed. The permanent has not entered yet: `source` and `subject` are the object it is now, or, for a token, the spell or
   * ability creating it. The removal is not a cost and cannot be taken back.
   * For `'devour'` (D-185, CR 702.82a: "As this creature enters, you may sacrifice any number of creatures"): `seat`, the player the permanent
   * `subject` enters under, chooses which of the creatures in `legal` (all they control) to sacrifice; `min` is 0 and `max` is `legal.length`, and the
   * permanent enters with N +1/+1 counters for each one chosen. The permanent has not entered yet: `source` and `subject` are the object it is now,
   * or, for a token, the spell or ability creating it. The sacrifice is not a cost and cannot be taken back. With `devourQuality` (CR 702.82c, "Devour Food 3") the
   * permanents in `legal` are those of that subtype rather than creatures.
   * For `'empowerJace'` (D-201, CR 701.71a: "Choose a Jace planeswalker token you control"): `seat`, the player who empowers, chooses which Jace token of
   * `legal` (all they control) gets the loyalty counters; exactly one. Asked only with two or more.
   * For `'populate'` (D-627, CR 701.36a: "Choose a creature token you control"): `seat`, the player who populates, chooses which creature token of `legal` (all they control)
   * is copied; exactly one. Asked only with two or more.
   * For `'moveCounters'` (issue 230, CR 122.1: "Move any number of +1/+1 counters from this creature onto other creatures"): `seat`, the controller of the ability, chooses the
   * permanent of `legal` that one more counter moves onto, or none (`min` 0, `max` 1) to stop; asked again after each move while the source has a counter left. `source` is the ability.
   * For `'amass'` (D-367, CR 701.47a: "Choose an Army creature you control"): `seat`, the player who amasses, chooses which Army creature of `legal` (all they
   * control, as `derive` types them now, a token the effect just made among them) gets the +1/+1 counters; exactly one. Asked only with two or more. `source` is the
   * spell or ability.
   * For `'bolster'` (CR 701.39a: "Choose a creature you control with the least toughness or tied for least toughness"): `seat`, the player who bolsters, chooses which creature of
   * `legal` (the creatures they control with the least toughness, as `derive` gives it now) gets the +1/+1 counters; exactly one. Asked only with a tie. `source` is the spell or ability.
   * For `'populate'` (D-639, CR 701.36a: "choose a creature token you control and create a token that's a copy of that creature token"): `seat`, the player who populates, chooses
   * which creature token of `legal` (all they control, as `derive` types them now) is copied; exactly one (`min` = `max` = 1). Asked only with two or more. `source` is the
   * spell or ability.
   * For `'copyTrigger'` (Twilight Diviner, CR 603.2c, 707.2: "create a token that's a copy of one of them"): `seat`, the controller of the ability, chooses which permanent of `legal` (the
   * ones of the batch that triggered it that are still on the battlefield) is copied; exactly one. Asked only with two or more. `source` is the ability.
   * For `'ringBearer'` (D-196, CR 701.54a: "Each time the Ring tempts you, choose a creature you control"): `seat`, the player the Ring is tempting,
   * chooses which creature of `legal` (all the creatures they control, as `derive` types them now) becomes their Ring-bearer; exactly one
   * (`min` = `max` = 1), and only asked when there are two or more. `source` is the spell or ability that tempts.
   * For `'conniveOrder'` (D-223, CR 701.50c: "the first player in APNAP order who controls ... one or more of those permanents chooses one of them and it
   * connives"): `seat`, that player, chooses which permanent of `legal` (those of theirs still to connive, some perhaps gone from the battlefield) connives
   * next; exactly one. Asked only when the player has two or more. `source` is the spell or ability.
   * For `'soulbond'` (D-286, CR 702.95a, 603.5: "you may pair this creature with another unpaired creature you control"): `seat`, the controller of the
   * soulbond ability, chooses which creature of `legal` (the unpaired creatures they control, as `derive` types them now, other than `subject`; for the
   * ability of "whenever another creature you control enters", only the one that entered) the creature `subject` is paired with; `min` is 0 (choosing none
   * is the "may") and `max` is 1. Asked even when there is a single candidate. `source` is the ability on the stack.
   * Absent for every other purpose.
   */
  readonly subject?: ObjectId;
  /** For `'effect'` of `eachPlayerChoosesCounter` (Eye of Doom): the counter `seat` puts on the permanent they choose. Absent otherwise. */
  readonly counter?: string;
  /**
   * For `'spare'` (D-231, "For each player, you choose from among the permanents that player controls an artifact, a creature, ..."): `seat` (the controller of
   * the effect) chooses which of `legal` (the permanents of that card type `player` controls) is not sacrificed; exactly one (`min` = `max` = 1); with `own` (D-484) `seat` is `player`. Absent otherwise.
   */
  readonly spare?: {
    readonly player: SeatId;
    readonly type: CardType;
    /** D-484: `player` chooses among their own permanents and sacrifices every other one, lands too (Liliana, Dreadhorde General). */
    readonly own?: true;
  };
  /**
   * For `'proliferate'` (CR 701.34a, D-149): `seat` chooses any number of the permanents in `legal` (those with a counter) and of the
   * players listed here (those with poison counters); `min` is 0 and `max` is `legal.length`. The answer, a `choosePermanents` action,
   * names the players in its `players`. Absent for every other purpose.
   */
  readonly players?: readonly SeatId[];
  /**
   * For `'effect'` of `tapForEachOpponent` (Nihiloor, CR 603.12, 608.2d): the opponent this choice is for ("for each opponent, tap up to one untapped creature you control"): what the
   * permanent tapped lets the reflexive ability take from that player. Absent otherwise.
   */
  readonly forPlayer?: SeatId;
  /**
   * For `'enlist'` (CR 702.154a, 702.154b, 508.1g; the optional cost of attacking "Enlist"): `seat` is the attacking player, `source` the attacker being asked about, `legal` the
   * creatures it may tap for the cost (untapped, not declared as attackers, with haste or under the player's control since the turn began, and not already chosen for another
   * attacker), `min` 0 and `max` 1. `enlistAttacks` is the whole declaration with the answers so far (`enlist` an object once chosen, `null` once declined, absent while not asked).
   * After the last question the cost of attacking is paid, if there is one (CR 508.1h), the creatures chosen are tapped and the attackers are declared. `cancel` takes the declaration
   * back and asks the `declareAttackers` question again (CR 733).
   */
  readonly enlistAttacks?: readonly {
    readonly attacker: ObjectId;
    readonly target: AttackTarget;
    readonly exert?: boolean;
    readonly enlist?: ObjectId | null;
  }[];
  readonly min: number;
  readonly max: number;
  readonly legal: readonly ObjectId[];
  /**
   * True when the sacrifice is a cost of an ability being activated (CR 602.2b, 601.2h) rather than
   * an effect: `source` is then that ability on the stack, and `cancel` is a legal answer, which
   * rewinds the whole activation (CR 733).
   */
  /** CR 702.166a: the cost is bargain's optional sacrifice (`purpose` `sacrifice`, `min` 0, `max` 1). */
  readonly bargain?: true;
  readonly forCost?: boolean;
  /**
   * True for a choice of the special action of turning a face-down permanent face up (CR 116.2b, 702.37e, Gift of Doom; `source` is that permanent, no spell or ability is involved): purpose
   * `'sacrifice'` with `forCost` is the permanent a morph cost sacrifices (`cancel` takes the special action back), and purpose `'auraHost'` is the creature the Aura attaches to as it is turned face up
   * (`min` 0: "you may", `max` 1, `subject` the Aura; the cost is paid, so there is no `cancel`). Absent for every other choice.
   */
  readonly turnUp?: true;
  /**
   * For the `'auraHost'` choice of `turnUp`: the events of turning the permanent face up (the cost paid, the `turnedFaceUp` event, the counters put on it), which the abilities they
   * trigger are put on the stack for once the Aura is attached (CR 603.3, 116.1). Absent for every other choice.
   */
  readonly turnUpEvents?: readonly GameEvent[];
  /**
   * For `'waterbendCost'` (CR 701.67a): the sets of `legal` the engine worked out leave a cost the mana can pay, the biggest first (the empty set, when all can be paid in mana, last).
   * They are what the legal answers list; any other set that leaves a cost the mana can pay is accepted too.
   */
  readonly choices?: readonly (readonly ObjectId[])[];
  /** For `'devour'` with a quality ("Devour Food 3", CR 702.82c): the subtype of the permanents in `legal`; left out, they are creatures. */
  readonly devourQuality?: string;
  /**
   * For `'crew'`: the total power the chosen creatures must have, N of "Crew N" (CR 702.122a). The
   * engine refuses a smaller total; any subset that reaches it is legal, and tapping more than
   * needed is allowed. Left out for every other purpose.
   */
  readonly minTotalPower?: number;
  /**
   * For `'keep'` (Slaughter the Strong, CR 608.2d, 701.21a: "Each player chooses any number of creatures they control with total power 4 or less, then sacrifices all other creatures
   * they control"): `seat` chooses which of the permanents in `legal` (all they control that match) to keep; `min` is 0 and `max` is `legal.length`, and the answer must have
   * total power of at most `maxTotalPower` (`powers` gives each one's power). The permanents of `legal` not chosen are sacrificed, together with the other players' once the
   * last has chosen. `source` is the spell or ability.
   */
  readonly maxTotalPower?: number;
  /**
   * For a `forCost` sacrifice of several different permanents ("Sacrifice a Swamp and a Forest", CR 701.21a): one list for each part of the cost, the permanents that can pay it
   * (`legal` is all of them, `min` and `max` the number of parts). The answer gives each part a different permanent of its own list, so a permanent in two lists pays one of them.
   * Left out for every other choice.
   */
  readonly groups?: readonly (readonly ObjectId[])[];
  /**
   * For `'crew'`: the power of each creature in `legal` as the engine derives it now (CR 613.4), so
   * a listing from the decision alone (`legalActionsForDecision`) can tell which subsets are enough.
   */
  readonly powers?: Readonly<Record<ObjectId, number>>;
  /**
   * For an effect choice of permanents with different names (`chooseObjects.differentNames`, Battle for Bretagard, CR 201.2): the name of each permanent in `legal` as the engine derives it
   * now. The answer may not hold two permanents with the same name. Left out for every other choice.
   */
  readonly distinctNames?: Readonly<Record<ObjectId, string>>;
  /**
   * For an effect choice of permanents with different powers (`chooseObjects.differentPowers`, Sigarda's Vanguard, Celestial Judgment, CR 208.1): the power of each permanent in `legal` as
   * the engine derives it now. The answer may not hold two permanents with the same power; with `min` = `max` (the effect says to choose a creature for each different power) it holds one of
   * each power. Left out for every other choice.
   */
  readonly distinctPowers?: Readonly<Record<ObjectId, number>>;
  /** For purpose `'effect'` (Expropriate, CR 613.1b): the chooser gains control of what it chooses. */
  readonly gainsControl?: true;
  /** For purpose `'entersCopy'` on a land played from the hand (Vesuva, CR 614.12, 707.9): the face being played, not 0 for the back of a modal double-faced card (CR 712.12). */
  readonly face?: number;
  /** For purpose `'entersCopy'` on a land played from the hand: what it was asked before, so playing it again with the answer does not ask it twice. */
  readonly entersSoFar?: EntersSoFar;
}

/**
 * CR 701.23 (Search), 701.9 (Discard): an effect makes a player choose cards from a zone. A search
 * looks through the player's own library; `legal` lists the cards that match the description, in a
 * fixed order that says nothing about the library's order (CR 401.2), and the player may find
 * between `min` and `max` of them (fewer than the maximum is always allowed when the description
 * has a stated quality, CR 701.23b, so a search has `min` 0). A discard chooses from the hand of
 * `seat`, which is not always the controller of the effect. The answer is a `chooseCards` action:
 * distinct cards from `legal`, in the order the player gives them (a search puts the first found
 * card at the first destination). `reveal` says the chosen cards will be shown to every player
 * (CR 701.20); a discard is public because the cards go to the graveyard. `prompt` is the plain
 * words for the dialog, including where the cards will go. `'putOnTop'` is "put N cards from your
 * hand on top of your library in any order": the player chooses exactly `min` = `max` cards of
 * `seat`'s hand and the order of the answer is the order from the top (the first card ends up on
 * top); the cards stay hidden (`reveal` false). `'exile'` (D-124, CR 702.138a) is the cost of Escape: exactly
 * `min` = `max` other cards from `seat`'s graveyard (`zone: 'graveyard'`) are exiled as the spell is cast; the
 * cards are public, `forCost` is always set, and `cancel` rewinds the cast. `'cast'` (D-145, CR 608.2g) is "You may cast a spell ... from
 * your hand without paying its mana cost" and "You may play the exiled card": none or one of the `legal` cards (`min` 0, `max` 1, in `zone`
 * 'hand' or 'exile'), which the controller then casts or plays without paying; a card exiled face down is shown to the player who may look at it. With the effect's `max` above one (D-660)
 * the question is asked again after each spell cast. `'opponentChoice'` (D-660, CR 608.2d, "An opponent chooses a nonland card exiled this way"): `seat` is the opponent, `legal` the cards
 * in exile (`zone`) that qualify, all public, and exactly one is chosen (`min` = `max` = 1). `'handChoice'` (Extract Brain, CR 608.2d, 402.3, "Target opponent chooses X cards from their hand"):
 * `seat` is the player who chooses, `legal` the cards of their own hand (`zone` 'hand'), and exactly `min` = `max` of them are chosen; the cards stay hidden (`reveal` false).
 */
export interface ChooseCardsDecision extends DecisionBase {
  readonly kind: 'chooseCards';
  /** The spell or ability on the stack that is resolving. */
  readonly source: ObjectId;
  readonly purpose:
    | 'search'
    | 'discard'
    | 'putOnTop'
    | 'exile'
    | 'move'
    | 'lookTake'
    | 'cast'
    | 'behold'
    | 'additionalExile'
    | 'lookSplit'
    | 'reveal'
    | 'split'
    | 'copy'
    | 'pair'
    | 'separate'
    | 'opponentChoice'
    // Jötun Grunt's cumulative upkeep (CR 702.24a): one card of a graveyard at a time, any player's (`zone` 'graveyard').
    | 'graveyardUpkeep'
    | 'handChoice'
    /**
     * Living Lore (CR 614.12, 607.2a, "As this creature enters, exile an instant or sorcery card from your graveyard"): exactly one of `legal`, the cards of the graveyard of `seat` (`zone`
     * 'graveyard', all public) that the permanent about to enter may exile; `source` is that permanent. The card is exiled with the permanent as it enters.
     */
    | 'entersExile'
    /**
     * Mox Diamond (CR 614.12, 701.9, "If this artifact would enter, you may discard a land card instead"): none or one of `legal`, the cards of the hand of `seat` (`zone` 'hand', hidden) that the
     * permanent about to enter may be paid with; `source` is that permanent. The card chosen is discarded and the permanent enters; with none chosen it is put into its owner's graveyard.
     */
    | 'entersDiscard'
    /**
     * Library of Leng (CR 614.1a, 616.1, 701.9, 401.4): any number of `legal`, the cards of the hand of `seat` an effect is making them discard (`zone` 'hand', hidden): those chosen go
     * on top of their library instead of into the graveyard (a card with madness is then not exiled), the first chosen on top. The empty answer is always legal.
     */
    | 'discardToTop'
    /**
     * Gemstone Caverns (CR 103.6, "If you do, exile a card from your hand"): exactly one of `legal`, the cards left in the hand of `seat` (`zone` 'hand', public once exiled), asked in the
     * opening-hand actions before the first turn after `seat` began the game with `source` (the card's id in the hand) on the battlefield. The card chosen is exiled.
     */
    | 'openingExile'
    /** Out of the Tombs (CR 614.1a): the card of the graveyard that returns in place of a draw from an empty library, in the draw step (no resolution). */
    | 'drawEmpty'
    /**
     * CR 601.2b, 702.47a (Splice): the cards of the hand of `seat` (`zone` 'hand', `forCost`, `min` 0) that may be revealed and spliced onto the spell being cast (`source`); the empty
     * answer declines. The answer lists the cards in the order their text happens (CR 702.47b) and must be one of `payableSets` (in any order); `cancel` rewinds the cast.
     */
    | 'splice';
  readonly zone: 'library' | 'hand' | 'graveyard' | 'exile' | 'command' | 'battlefield';
  /** "From your hand or graveyard" (D-544): with `zone` `hand`, the cards of `legal` may also be in the graveyard of `seat`. Absent for every other question. */
  readonly alsoGraveyard?: true;
  /** "From your hand or from the command zone" (`ChooseSelector.alsoCommand`): with `zone` `hand`, the cards of `legal` may also be in the command zone of `seat`. Absent for every other question. */
  readonly alsoCommand?: true;
  readonly legal: readonly ObjectId[];
  readonly min: number;
  readonly max: number;
  readonly reveal: boolean;
  readonly prompt: string;
  /** With `separate` of permanents: the piles not yet made, this one included (the last is what is left); the permanents of `legal` are split among them. */
  readonly pilesLeft?: number;
  /**
   * For the cost "Exile two creature cards from a single graveyard" (CR 118.3, 404.1): whose graveyard each card of `legal` is in; the cards chosen together are all in one graveyard.
   * Absent for every other question.
   */
  readonly sameGraveyard?: Readonly<Record<ObjectId, SeatId>>;
  /**
   * For a discard "unless you discard an artifact card" (D-139): the cards of `legal` that alone are a legal answer. The answer is either
   * exactly `max` cards, or one single card of this list (`min` is 1: the fewest cards an answer has). Absent for every other question.
   */
  readonly orSingle?: readonly ObjectId[];
  /**
   * For a search "for up to two basic land cards that share a land type" (D-262, CR 205.3i, 701.23): the land types of each card of `legal`. The cards chosen must
   * have one land type in common (one card, or none, always does). Absent for every other question.
   */
  readonly shareLandType?: Readonly<Record<ObjectId, readonly string[]>>;
  /** For the opponent who picks among the cards another player's search found (Gifts Ungiven): the cards chosen are kept from the searcher's hand, so an agent takes the best. */
  readonly searchPick?: true;
  /** With `searchPick`: the cards chosen go to the searcher's hand, not away from it (Intuition), so an agent takes the worst. */
  readonly searchPickToHand?: true;
  /**
   * For `'splice'` (CR 702.47a, 601.2f): every non-empty set of the cards of `legal` whose splice costs, with the rest of the spell's cost, the caster can pay. A non-empty answer has
   * exactly the cards of one of them, in any order.
   */
  readonly payableSets?: readonly (readonly ObjectId[])[];
  /**
   * For `'search'` whose card found is cast ("... and cast that card without paying its mana cost", Sunforger, CR 608.2g, 118.9, `SearchDestination` `cast`): the card chosen is cast as the
   * search resolves, so an agent chooses the one worth casting. Absent for every other search.
   */
  readonly castFound?: true;
  /**
   * For `'search'` of a library while an opponent of the permanent's controller searches (Opposition Agent, CR 701.23, 609.4b): the cards found are exiled instead of going where the
   * search says, and these players may play them for as long as they stay exiled, spending mana as though it were of any color. Absent for every other search.
   */
  readonly foundExiled?: readonly SeatId[];
  /**
   * For a move "you may exile any number of cards from your graveyard with four or more card types among them" (CR 205.2a, `ChooseSelector.minCardTypes`): the cards chosen
   * together must have at least `count` different card types, given the card types of each card of `legal` (the answer is checked against them). The empty answer (`min` 0) is
   * always legal: it is the player declining. Absent for every other question.
   */
  readonly minCardTypes?: {
    readonly count: number;
    readonly types: Readonly<Record<ObjectId, readonly string[]>>;
  };
  /**
   * For `'exile'` as the cost "you may collect evidence 8" (CR 701.59a, 701.59b, `Cost` `collectEvidence`): the cards chosen from `legal` together must have total mana value at
   * least `amount`, given the mana value of each card of `legal` (an {X} counts as 0, CR 202.3e); the answer is checked against them. The empty answer (`min` 0) is the player declining
   * and is always legal. Absent for every other question.
   */
  readonly minTotalManaValue?: {
    readonly amount: number;
    readonly values: Readonly<Record<ObjectId, number>>;
  };
  /**
   * For a move "return any number of permanent cards with different names from your graveyard to the battlefield" (CR 201.2b, `ChooseSelector.differentNames`): the name of each card of
   * `legal` as the engine derives it; no two cards chosen may share a name. The empty answer is always legal. Absent for every other question.
   */
  readonly distinctNames?: Readonly<Record<ObjectId, string>>;
  /**
   * For a move "exile up to one card of each card type from defending player's graveyard" (CR 205.2a, `ChooseSelector.onePerCardType`): the card types of each card of `legal` as
   * the engine derives them; no card type may be shared by two cards chosen (a supertype or a subtype is no card type). The empty answer is always legal. Absent for every other question.
   */
  readonly onePerCardType?: Readonly<Record<ObjectId, readonly string[]>>;
  /**
   * For a move "return any number of artifact creature cards with total mana value 6 or less from your graveyard to the battlefield" (CR 202.3, `ChooseSelector.totalManaValueAtMost`): the
   * cards chosen together have a total mana value of at most `limit`, given the mana value of each card of `legal` (an {X} counts as 0, CR 202.3e). The empty answer is always legal.
   * Absent for every other question.
   */
  readonly maxTotalManaValue?: {
    readonly limit: number;
    readonly values: Readonly<Record<ObjectId, number>>;
  };
  /**
   * For a move "return any number of other creature cards with total power X or less from your graveyard to the battlefield" (CR 208.1, `ChooseSelector.totalPowerAtMost`): the cards
   * chosen together have a total power of at most `limit`, given the power of each card of `legal` as the engine derives it (a negative power subtracts). The empty answer is always legal.
   * Absent for every other question.
   */
  readonly maxTotalPower?: {
    readonly limit: number;
    readonly values: Readonly<Record<ObjectId, number>>;
  };
  /**
   * For `'reveal'` (D-225, CR 614.12, 701.20a: "As this land enters, you may reveal a Mountain or Plains card from your hand"): the player who accepted chooses which
   * of the cards of `legal` (all in their hand, more than one) to reveal; exactly one (`min` = `max` = 1), and `source` is the land that is entering (or the spell
   * or ability that creates it, for a token). `face` is the face of a modal double-faced land being played. Absent for every other question.
   *
   * For `'lookTake'` (D-139, "Look at the top six cards of your library. You may reveal an artifact card from among them"): every card
   * looked at, top first, which only `seat` may see (`legal` are the ones that match and may be taken, `min` is 0). The others go where the
   * effect says once the answer is in.
   *
   * For `'move'` with a hand named by `ChooseSelector.fromHandOf` (CR 402.3, "look at defending player's hand. You may put a creature card from it onto the battlefield"): every card of
   * that hand, which only `seat` may see (`legal` are the ones that may be chosen, none when no card of the hand can be). Absent for every other question.
   */
  readonly looked?: readonly ObjectId[];
  /**
   * For `'move'` (Urza's Bauble, CR 402.3, "look at a card at random in target player's hand"): the question only shows `looked` to `seat`; `legal` is empty and the answer chooses nothing.
   */
  readonly lookOnly?: true;
  /**
   * For `'opponentChoice'` in the library (Manifold Insights, CR 101.4, 608.2d, "each opponent chooses a different nonland card from among them"): the player whose hand the card chosen goes
   * into, who is not `seat`. Absent when the card chosen is only set aside.
   */
  readonly receiver?: SeatId;
  /**
   * For `'lookTake'` with a total ("Put any number of nonland permanent cards with total mana value 4 or less from among them onto the battlefield", D-230, CR 202.3): the
   * most the mana values of the cards chosen may add up to, and the mana value of each card of `legal` (the answer is checked against them). Absent otherwise.
   */
  readonly totalManaValue?: {
    readonly limit: number;
    readonly values: Readonly<Record<ObjectId, number>>;
  };
  /**
   * For `'lookTake'` that costs life for each card kept ("For each card, put that card into your graveyard unless you pay 2 life", Moonlight Bargain, CR 119.4): the life paid
   * for each card chosen. `max` already holds only as many cards as the life total pays for. Absent otherwise.
   */
  readonly lifePerCard?: number;
  /** For `'lookTake'` that offers the card looked at to the graveyard ("you may put it into your graveyard"): the cards chosen go there, not into the hand. */
  readonly toGraveyard?: true;
  /**
   * For `'lookSplit'` (D-216, "Put one of them into your hand, put one of them on the bottom of your library, and exile one of them"): every card looked
   * at is in `looked` (only `seat` sees them), `legal` are those still to place and exactly `min` = `max` of them are chosen for this pile, `to` says which:
   * the hand or the bottom of the library, or (`lookAndSplit.top`, "one on top of your library") the top, where the card chosen stays. Absent for every other question.
   *
   * For `'separate'` (D-303, CR 700.3, "An opponent separates those cards into two piles"): `seat` is the player who separates, `legal` the revealed cards, still in a library
   * (`zone`), and the cards chosen (`min` 0, `max` all of them) are pile 1; the cards not chosen are pile 2 (CR 700.3a, 700.3d: either may be empty). All are public (`reveal`).
   * `zone` 'battlefield' (`opponentsSacrificePile`, Make an Example): `legal` are the creatures `seat` controls, still on the battlefield.
   * `zone` 'exile' (`separateMovedPiles`, Boneyard Parley): `legal` are the cards an earlier effect exiled, public and still in exile.
   */
  readonly to?: 'hand' | 'bottom' | 'top';
  /**
   * True when the discard is a cost being paid: of a spell being cast (an additional cost, CR 601.2h)
   * or of an ability being activated (CR 602.2b), with `source` the spell or ability on the stack and
   * `cancel` a legal answer that rewinds the cast or the activation (CR 733), as for a sacrifice cost.
   * Absent for a discard an effect makes and for Ward's cost (the payer already accepted it).
   */
  readonly forCost?: true;
  /** For `'reveal'` when a modal double-faced land is being played from the hand: the face (CR 712.12). Absent for face 0 and every other question. */
  readonly face?: number;
  /** For `'reveal'`: what the land was asked before (Vesuva copy, CR 614.12, 707.9), so playing it again with the answer does not ask it twice. */
  readonly entersSoFar?: EntersSoFar;
}

/**
 * CR 701.22 (Scry), 701.25 (Surveil): the player looked at the top cards of their library and
 * arranges them. `cards` are the cards looked at, top first (fewer than the number asked when the
 * library holds fewer); only `seat` may see which they are (`view.ts` shows them to that seat alone,
 * the other seat sees how many went where in the `scried` and `surveiled` events). `piles` are where
 * a card may go: `'top'` (put back on top in the order given, the first becomes the top card) and,
 * for a scry, `'bottom'` (the cards in the order given, the last becomes the bottom card), for a
 * surveil `'graveyard'`. `purpose: 'reorder'` is "look at the top N cards, then put them back in any
 * order": every card goes back on top, so `piles` is only `['top']`. `purpose: 'bottom'` (D-324, CR 401.4, "Put two of them into your hand and the rest on the
 * bottom of your library in any order"): the cards the effect did not take, which are still in the library, go to the bottom in the order the owner chooses, so `piles` is
 * only `['bottom']`: the answer has `top` empty and every card in `other`, the last becoming the bottom card (as for a scry). The answer is an `arrangeCards`
 * action that places every card exactly once.
 */
export interface ArrangeCardsDecision extends DecisionBase {
  readonly kind: 'arrangeCards';
  /** The spell or ability on the stack that is resolving. */
  readonly source: ObjectId;
  /** `redraw` (Lim-Dûl's Vault): every card goes to one pile: `top` keeps them on top, `other` pays life, sends them to the bottom and looks at the next ones. */
  readonly purpose: 'scry' | 'surveil' | 'reorder' | 'bottom' | 'redraw';
  readonly cards: readonly ObjectId[];
  readonly piles: readonly ('top' | 'bottom' | 'graveyard')[];
  /** For `'reorder'` of another player's library (CR 401.2, "the top three cards of target player's library"): the player whose library the cards are in. Absent when it is `seat`'s own. */
  readonly libraryOf?: SeatId;
}

/** One distinct waiting triggered ability in an orderTriggers decision. */
export interface TriggerChoice {
  /**
   * The object the ability belongs to; it may have left the battlefield (CR 603.10a). Null for an inherent ability that
   * has no source (the monarch's, CR 725.2, D-127), whose `sourceName` is "The monarch".
   */
  readonly source: ObjectId | null;
  readonly sourceName: string;
  readonly sourceOracleText: string;
  /** Index of the ability in the source's abilities. */
  readonly abilityIndex: number;
  /** How many identical copies of this trigger wait (A18: identical ones are ordered together). */
  readonly count: number;
  /** For a chapter ability of a Saga (CR 714.2): the chapter number that was reached. */
  readonly chapter?: number;
  /** The ability's trigger event, so the trigger-ordering panel can word it ("When this enters"). */
  readonly trigger?: Trigger;
}

/**
 * CR 603.3b: a player controls several triggered abilities that went off at the same time and are
 * not identical, so they choose the order in which they go on the stack.
 */
export interface OrderTriggersDecision extends DecisionBase {
  readonly kind: 'orderTriggers';
  /** The distinct triggers, in the engine's default order. */
  readonly triggers: readonly TriggerChoice[];
}

/**
 * CR 603.5: "you may": does the controller of the resolving ability do it? Also asked, with `cost`
 * set, for a permanent that enters the battlefield and may pay to enter untapped (CR 614.1c, 614.12,
 * a shock land: "As this enters, you may pay 2 life. If you don't, it enters tapped"). Accepting
 * pays; declining enters it tapped.
 */
export interface ConfirmOptionalDecision extends DecisionBase {
  readonly kind: 'confirmOptional';
  /**
   * The ability on the stack that is resolving; with `cost`, the object about to enter the
   * battlefield (in the hand, or the spell on the stack, as it is before it enters).
   */
  readonly source: ObjectId;
  /** The permanent that the ability belongs to, which may have left the battlefield. */
  readonly sourceName: string;
  readonly sourceOracleText: string;
  /** What accepting pays, for the dialog ("Pay 2 life?"). Absent for a plain "you may". */
  readonly cost?: readonly Cost[];
  /**
   * "As this land enters, you may reveal a Mountain or Plains card from your hand" (D-208, CR 701.20, 701.4): the question of a land that enters untapped
   * when its controller reveals (or beholds) a card; `words` is what the card is, for the dialog ("a Mountain or Plains card"), `behold` that a
   * permanent the player controls does too. No `cost`: accepting reveals a card, which pays nothing. Asked only when a card or permanent qualifies.
   */
  readonly reveal?: { readonly words: string; readonly behold?: true };
  /**
   * "You may have ~ enter tapped. If you do, you get two rad counters" (CR 614.1d, 614.12, 122.1i): the question of a permanent that enters untapped unless its controller chooses to
   * have it enter tapped, for `rad` rad counters. The answer is the other way round from a shock land's: accepting enters it tapped and gives the counters, declining enters it untapped.
   * No `cost`.
   */
  readonly mayTapForRad?: { readonly rad: number };
  /**
   * "You may put that card into your graveyard" of the top card of the player's own library (Explore, CR 701.44a): `card` is its name, so that the question can say which card
   * accepting moves and that declining leaves it on top. Absent for any other question.
   */
  readonly mayBin?: { readonly card: string };
  /**
   * What is being asked when it is not one of the two older questions. `'kicker'`: the spell being
   * cast has kicker and the kicked total can be paid (CR 702.33a, 601.2b); `source` is the spell on
   * the stack, `cost` the kicker cost, accepting kicks it and declining casts it unkicked, and
   * `cancel` is a legal answer that rewinds the cast (CR 733). Absent for a "you may" ability and
   * for a permanent paying to enter untapped (`cost` set, no `purpose`). `'ward'`: a resolving
   * "counter it unless its controller pays" ability (Ward, CR 702.21a) asks the controller of the
   * spell or ability it targets, who is `seat`: `source` is the ability on the stack, `subject` the
   * spell or ability that is countered unless they accept and pay `cost`. Asked only when `seat`
   * can pay; declining counters the subject. `cancel` is not a legal answer. `'counterUnlessPays'`:
   * the same for "Counter target spell unless its controller pays {3}": `source` is the spell
   * resolving, `seat` the controller of the target spell (`subject`), who may pay. `'search'`: "may
   * search" (CR 608.2d, 701.23): `seat` is the player who would search, who is not always the
   * controller of the spell or ability (`source`, "Its controller may search their library ...");
   * declining skips the whole search, put and shuffle. `'unlessPays'` (D-111, CR 118.12a): a resolving
   * "[do something] unless [that player] pays [cost]" asks the payer, who is `seat` and is not always the
   * controller of the ability (`source`, on the stack); declining lets the effect happen. Asked only
   * when `seat` can pay the whole cost; `subject` is absent. `'mayPay'` (D-120, CR 702.101a Extort): "you
   * may pay [cost]. If you do, [effect]": asked of the controller (`source`, on the stack) when they can pay
   * the whole cost; declining does nothing. `'cascade'` (D-120, CR 702.85a): "you may cast it without paying
   * its mana cost": `subject` is the exiled card (public), `source` the cascade ability on the stack. `'suspend'` (D-128, CR 702.62a): "you may
   * play it without paying its mana cost": `subject` is the suspended card (public), `source` the ability on the
   * stack; declining leaves it in exile. `'madness'` (CR 702.35a): "you may cast it by paying [its madness cost]":
   * `subject` is the card exiled by madness (public), `cost` its madness cost, `source` the ability on the stack;
   * declining puts the card into its owner's graveyard. `'miracleReveal'` (CR 702.94a, D-274): "you may reveal this card from your hand as you
   * draw it": asked of the player who drew it, who is `seat`, right after a card with miracle is drawn as the first card of their turn;
   * `subject` is the card (in the hand, hidden until the answer), `cost` its miracle cost, `source` the same card. Accepting reveals it (public)
   * and its trigger goes on the stack; declining reveals nothing. `'miracle'`: "you may cast it by paying [its miracle cost]": `subject` is
   * the card in the hand, `cost` its miracle cost, `source` the trigger on the stack; declining leaves the card in the hand.
   * `'dredge'` (CR 702.52a, issue 102): "you may instead mill N cards and return this card from your graveyard to your hand": asked of the player about to draw (`seat`), once for each card with dredge in their graveyard that could be used; `subject` is the card (in the graveyard, public), `source` the same card. Accepting mills the cards and returns it instead of drawing; declining asks about the next card, and when none is left the card is drawn. `cancel` is refused.
   * `'castCard'` (D-350, CR 608.2g): "you may cast target instant or sorcery card from a graveyard": `subject` is the card (in a graveyard, public), `source` the ability on
   * the stack; declining leaves the card in its graveyard. `'buyback'` (CR 702.27a, 601.2b; Galadriel group 3): the spell being cast has buyback and the total with the buyback
   * cost can be paid; `source` is the spell on the stack, `cost` the buyback cost, accepting pays it (the card returns to the hand as the spell resolves) and declining casts the
   * spell without it, and `cancel` rewinds the cast, as for the kicker. `'clash'` (CR 701.30a, 701.30c, "clash with an opponent"): `seat` is a player who clashed and revealed the card `subject` (public,
   * and still the top card of their library); accepting puts it on the bottom of their library, declining leaves it on top. `source` is the spell or ability that resolves. Asked of each clashing
   * player in turn order, and the cards move only after the last has answered. `'searchPut'` (CR 608.2d, 701.23; `search.mayPut`, "If an opponent controls more lands than you, you may put that
   * card onto the battlefield tapped"): `seat` is the player who searched, `subject` the card they found (public: it was revealed), `source` the ability on the stack; accepting puts it onto the
   * battlefield (tapped when the effect says so), declining puts it into the hand. With `putZone` `'graveyard'` (`search.handOrGraveyard`, "put it into your hand or graveyard") accepting puts it into the graveyard instead.
   */
  readonly purpose?:
    | 'kicker'
    | 'ward'
    | 'counterUnlessPays'
    | 'unlessPays'
    | 'mayPay'
    | 'search'
    | 'cascade'
    | 'suspend'
    | 'madness'
    | 'miracleReveal'
    // CR 701.20a, 121.1 (Inquisitor Eisenhorn): "you may reveal the first card you draw each turn as you draw it": asked like `miracleReveal` (the same moment, `subject` the card in the hand, hidden until the answer, `source` the same card) when the card has no miracle, and with no `cost`. Accepting reveals it (public) and the abilities that trigger from a reveal as you draw go on the stack; declining reveals nothing.
    | 'revealDrawn'
    | 'dredge'
    // CR 614.1a, 616.1 (Abundance): "you may instead choose land or nonland and reveal cards ...": asked, as dredge is, of the player about to draw, once for each such permanent they control; `subject` and `source` are the permanent. Accepting asks `drawRevealKind`; declining asks about the next replacement and, with none left, draws. `cancel` is refused.
    | 'drawReveal'
    | 'miracle'
    | 'gift'
    | 'costChoice'
    | 'pairReturn'
    | 'castCard'
    | 'buyback'
    // CR 702.175a, 601.2b: "pay the offspring cost?", asked as a spell with offspring is cast, only when the whole cost with it can be paid; `source` is the spell on the
    // stack, `cost` the offspring cost. Accepting pays it, declining casts the spell without it, and `cancel` rewinds the cast, as for the kicker.
    | 'offspring'
    // CR 702.78a, 601.2b: "tap two untapped creatures you control that each share a color with the spell?", the optional conspire cost of a spell, asked once the mana is paid, one question for
    // each instance of conspire and only when two such creatures can be tapped; `source` is the spell on the stack and `tapCandidates` the creatures that may be tapped. Accepting taps two of them
    // (a `choosePermanent` of purpose `tap` asks which two when there are more than two), declining casts the spell without it, and `cancel` rewinds the cast, as for the kicker.
    | 'conspire'
    // CR 118.8, 601.2b: "you may waterbend {6}" as the optional additional cost of a spell, asked only when the whole cost with it can be paid; `cost` is the waterbend cost. Accepting
    // adds it to the cost and lets the caster tap artifacts and creatures for it, declining casts the spell without it, and `cancel` rewinds the cast, as for the kicker.
    | 'waterbend'
    // The Defiler cycle (CR 118.8, 118.8b, 601.2b): "you may pay 2 life" as the optional additional cost a permanent (`subject`) gives the spell being cast (`source`), asked once for each
    // such permanent and only when the whole cost with it can be paid; `cost` is the life. Accepting adds the life to the cost and takes the permanent's colors off it (CR 601.2f),
    // declining casts the spell without it, and `cancel` rewinds the cast, as for the kicker.
    | 'payLifeColorReduction'
    | 'exileMore'
    | 'exert'
    | 'clash'
    // Sin Prodder (CR 608.2d, 101.4; `revealTopAnyOpponentMay`): "Any opponent may have you put that card into your graveyard. If a player does, this creature deals damage to that player equal to
    // that card's mana value": `seat` is the opponent asked, `subject` the card the controller of the ability (`source`, on the stack) revealed from the top of their library. Accepting puts it
    // into that player's graveyard and deals the damage to `seat`; declining asks the next opponent, and when none accepts the card goes into its owner's hand.
    | 'anyOpponentMay'
    // CR 701.13, 608.2d (Tainted Pact): "you may put that card into your hand": `subject` is the card just exiled (public), `source` the spell resolving; declining exiles the next card.
    | 'takeExiled'
    // CR 103.6: "If this card is in your opening hand, you may begin the game with it on the battlefield": `source` is the card in `seat`'s hand; accepting puts it onto the battlefield.
    | 'openingHand'
    | 'searchPut'
    // Trade Secrets (CR 608.2c, 608.2d): "that opponent may repeat this process": `seat` decides whether the whole process runs again.
    | 'repeatProcess';
  /** For purpose `'conspire'` (CR 702.78a): the untapped creatures the caster controls that each share a color with the spell, any two of which may be tapped for the conspire cost. */
  readonly tapCandidates?: readonly ObjectId[];
  /**
   * For purpose `'exileMore'` (D-661, "As many times as you choose, you may exile the top card of your library"): the cards exiled so far by this effect, which are public (face up in
   * exile), so the player can see the total mana value before choosing again. Accepting exiles the top card of the library of `seat` and asks again; declining ends the effect.
   */
  readonly exiled?: readonly ObjectId[];
  /**
   * For purpose `'exert'` (CR 701.43d, 508.1g; the optional cost of attacking "You may exert ~ as it attacks"): `seat` is the attacking player, `source` the attacker
   * being asked about, and `attacks` the whole declaration: each attacker with the answer so far (`exert` true or false once asked, absent while not). Accepting
   * exerts the creature: it does not untap during its next untap step (CR 701.43a) and the abilities linked to the exert ability trigger when the attackers
   * are declared. After the last question the cost of attacking is paid, if there is one (CR 508.1h), and the attackers are declared. `cancel` takes the
   * declaration back and asks the `declareAttackers` question again (CR 733).
   */
  /** For purpose `'searchPut'` of a `search.handOrGraveyard`: the zone accepting puts the card into (the graveyard); declining puts it into the hand. Absent for a `mayPut` (the battlefield). */
  readonly putZone?: 'graveyard';
  readonly exertAttacks?: readonly {
    readonly attacker: ObjectId;
    readonly target: AttackTarget;
    readonly exert?: boolean;
  }[];
  /**
   * For purpose `'pairReturn'` (D-272, "You may return those cards to the battlefield under their owners' control", Dawnbreak Reclaimer): the cards that would return, which are in
   * graveyards and public: `theirs` the card chosen in an opponent's graveyard (it returns under its owner's control, the opponent's), `mine` the card chosen in the graveyard of
   * the player asked (it returns under their control). Either is absent when no such card could be chosen. Accepting returns both, declining neither.
   */
  readonly pair?: { readonly theirs?: ObjectId; readonly mine?: ObjectId };
  /**
   * For purpose `'gift'` (D-135, CR 702.174a): "promise a gift to this opponent?" asked of the caster of a spell with Gift a card as it is
   * cast, after the kicker and replicate questions and before X and the targets (CR 601.2b). `source` is the spell on the
   * stack and `giftTo` the opponent the gift would go to: with several opponents each is offered in turn order until one is
   * accepted. Declining every offer casts the spell with no gift. `cancel` is a legal answer and rewinds the cast (CR 733).
   */
  readonly giftTo?: SeatId;
  /** For purpose `'gift'`: what the gift is (CR 702.174d to 702.174i), so that the question can say what the opponent would get. */
  readonly gift?: Extract<Keyword, { kind: 'gift' }>['gift'];
  /**
   * For purpose `'costChoice'` (D-181, CR 118.8, 601.2b): "As an additional cost to cast this spell, sacrifice an artifact or creature or pay {4}"
   * asks the caster which way to pay, after the kicker and replicate questions and the gift, before X and the targets. `source` is the spell on
   * the stack, `cost` the first option's costs and `otherCost` the second's: accepting pays the first, declining the second. Asked only when both
   * could be paid. `cancel` is a legal answer and rewinds the cast (CR 733).
   */
  readonly otherCost?: readonly Cost[];
  /**
   * For purpose `'costChoice'` with three ways ("sacrifice a creature, discard a card, or pay 4 life", D-181): `cost` is the first, `otherCost` the second and `moreCost` the third; declining the
   * first asks again between the second and the third. `costWays` are the indexes of the ways in the face's `additionalCostChoice` that the question is about (two or three).
   */
  readonly moreCost?: readonly Cost[];
  readonly costWays?: readonly number[];
  /**
   * For purpose `'unlessPays'` when the question is the one of an upkeep keyword (D-127): `'echo'` (CR 702.30a) or
   * `'cumulativeUpkeep'` (CR 702.24a; `cost` is the whole payment, the cost of the keyword for each age counter
   * the source now has). Declining sacrifices the source. Absent for every other question.
   */
  readonly upkeep?: 'echo' | 'cumulativeUpkeep';
  /**
   * For purposes `'ward'` and `'counterUnlessPays'`: the spell or ability countered unless the cost is paid; for
   * `'cascade'`: the card exiled that may be cast.
   */
  readonly subject?: ObjectId;
  /**
   * For a land card played from the hand that asks to pay to enter untapped (`cost` set, no
   * `purpose`, `source` in the hand): the face of the card being played, which is not 0 for the
   * back face of a modal double-faced card (CR 712.12). For purpose `'miracle'` when a permanent gave a split card miracle with the cost made from its mana cost (CR 709.3): the
   * half of `subject` that accepting casts, whose reduced mana cost `cost` is; declining asks about the next half that could be cast. Absent for face 0 of a land and for every
   * other question.
   */
  readonly face?: number;
  /** For the same land question: what the land was asked before (Vesuva copy, CR 614.12, 707.9), so playing it again with the answer does not ask it twice. */
  readonly entersSoFar?: EntersSoFar;
}

/**
 * CR 614.12a, 614.1c (D-100): "As this enters, choose a creature type / a color": the controller of the
 * permanent that is about to enter chooses one of `options` before it enters. `purpose` says what is
 * chosen. `options` is the full list, in a fixed order that the legal actions follow: for
 * `'creatureType'` every creature type of CR 205.3m (spelled as `CREATURE_TYPES` lists them, "Time
 * Lord" included), for `'color'` the five colors as `W`, `U`, `B`, `R`, `G`, for `'cardType'` (D-376, "choose a card type") the card types of `CARD_TYPES`, for `'lifePaid'` (CR 119.4, 614.12, "pay any amount of life") the whole numbers `"0"` to the player's life total, in ascending order; the answer is the life lost as the permanent enters. `source` is the object
 * about to enter: the card in a hand, in a zone an effect moves it from, or the spell on the stack that
 * is resolving; for a token (nothing exists yet) it is the spell or ability that creates it. `sourceName`
 * and `sourceOracleText` name what is entering. The answer is a `chooseOption` action; the question
 * cannot be taken back.
 */
export interface ChooseOptionDecision extends DecisionBase {
  readonly kind: 'chooseOption';
  readonly purpose:
    | 'creatureType'
    | 'color'
    | 'cardType'
    | 'planeswalkerType'
    | 'basicLandType'
    | 'lifePaid'
    // CR 614.12a, 607.2d: "As this enters, choose a player": the options are `seat:<n>`. `cardName`: "choose a nonland card name": `options` are suggestions (names the game shows), any non-empty name is an answer.
    | 'player'
    | 'cardName'
    // CR 614.12a (Guardian Archon): "As this creature enters, secretly choose an opponent": the options are `seat:<n>` of the opponents; the answer is not logged.
    | 'secretOpponent'
    // CR 614.12a, 110.2 (Pendant of Prosperity): "enters under the control of an opponent of your choice": the options are `seat:<n>` of the opponents.
    | 'opponentControl'
    // CR 614.12a, 101.4 (Pramikon, Sky Rampart): "As this enters, choose left or right": the options are `left` and `right`.
    | 'direction'
    // CR 614.12a (Bitter Feud): "As this enters, choose two players": the options are `seat:<a>+seat:<b>`, each pair of players still in the game once.
    | 'twoPlayers'
    | 'twoColors'
    | 'eachPlayerOption'
    // CR 106.1b, 605.1a (Spectral Searchlight): the player a mana ability gives its mana to chooses its color: the options are `W`, `U`, `B`, `R`, `G`; `source` is the permanent with the ability, whose controller has priority again after.
    | 'manaColor'
    | 'option'
    | 'attackTarget'
    | 'assignOpponent'
    | 'redistributeLife'
    | 'effect'
    | 'riot'
    // CR 702.98a (Unleash): the counter or none, as the permanent enters; the answers share `riotSoFar` with riot's.
    | 'unleash'
    | 'replacement'
    | 'vote'
    | 'meldOrder'
    // CR 702.140c (Mutate): the controller of a resolving mutating creature spell whose target is legal chooses whether it goes on top of the creature or under it: the options are
    // `over` and `under`; `source` is the spell. The answer cannot be taken back.
    | 'mutatePosition'
    | 'pile'
    | 'protectionColor'
    // CR 201.4, 608.2d (Predict, Conundrum Sphinx): "Choose a card name" as an effect resolves: `options` are suggestions (the names of the cards the chooser owns), any non-empty name is an answer.
    | 'resolvingCardName'
    // CR 105.1, 608.2d (Oona, Queen of the Fae): "Choose a color" as an effect resolves: the options are `W`, `U`, `B`, `R`, `G`; the answer is kept for the rest of the resolution.
    | 'resolvingColor'
    // CR 110.4, 608.2d (Creeping Renaissance): "Choose a permanent type" as an effect resolves: the options are the permanent types; the answer is kept for the rest of the resolution.
    | 'resolvingCardType'
    // CR 122.1, 608.2d (Aven Courier, Contractual Safeguard): "Choose a kind of counter ..." as an effect resolves: the options are the kinds of counter; the answer is kept for the rest of the resolution.
    | 'resolvingCounterKind'
    // CR 122.1, 608.2d (Clockspinning): a counter of the target and whether to remove one or put another: the options are "Remove a time counter" and "Put a time counter" for each kind.
    | 'resolvingCounterChange'
    // CR 903.3, 608.2d (Stinging Study): "the mana value of a commander you own": the options are the distinct mana values of the commanders, least first, as numbers.
    | 'resolvingValue'
    | 'protectionCardType'
    | 'counterPick'
    | 'clashOpponent'
    // CR 101.4, 608.2d (Decoy Gambit): an opponent whose creature a spell targeted chooses "you draw a card" or the return of that creature: the options are `draw` and `return`; `source` is the
    // spell and `punisher` says whose creature it is and what the opponents before this one chose. The answer cannot be taken back.
    | 'returnUnlessDraw'
    // CR 701.55a: "faces a villainous choice": the player facing it picks one of the two options of the text, which are the labels.
    | 'villainousChoice'
    // The Black Gate (CR 608.2d): "Choose a player with the most life or tied for most life": the options are `seat:<n>`.
    | 'playerChoice'
    // CR 608.2d, 801.5b: "an opponent separates / chooses / copies ...": the controller of the effect chooses which opponent (`source` is the spell or ability): the options are `seat:<n>`.
    | 'chooseOpponent'
    // The Toymaker's Trap: the number the controller chooses secretly, and the number an opponent guesses. `options` are the numbers.
    | 'secretNumber'
    | 'numberGuess'
    // CR 800.4g: a resolving spell or ability asks a player who has left the game (`standInFor`) a choice that is not about a cost: its controller chooses the player who makes it
    // instead, an opponent still in the game when the player who left was an opponent; the options are `seat:<n>`, and `source` is the spell or ability.
    | 'standIn'
    // CR 310.9a, 310.12a: as a battle enters, its controller chooses its protector from among their living opponents: the options are `seat:<n>`, and `source` is the battle.
    | 'protector'
    // Space Beleren (Space sculptor): the controller of a creature in no sector assigns it to one: the options are `alpha`, `beta` and `gamma`; `source` is the creature. A state-based action, so no spell or ability is resolving.
    | 'sector'
    // CR 309.5a, 701.49b: a player venturing from a room with two arrows leaving it chooses the room to move their venture marker into: the options are the names of the rooms.
    | 'dungeonRoom'
    // CR 701.49a, 701.49c, 309.2a: a player venturing into the dungeon while they own none in the command zone chooses the dungeon card to put there: the options are the names of the
    // dungeons (one already completed included).
    | 'dungeon'
    // CR 614.1a (Abundance): "choose land or nonland": the options are `land` and `nonland`; `source` is the permanent whose replacement is used, which is on the battlefield. The answer reveals the cards from the top of the library (`rules/draw-reveal.ts`); the question cannot be taken back.
    | 'drawRevealKind'
    // CR 607.2p, 903.4b: "If ~ is your commander, choose a color before the game begins": asked before the opening hands are drawn. The options are the colors that keep the deck legal, among
    // `W`, `U`, `B`, `R`, `G`; `source` is the commander in the command zone, and `deckColors` what the rest of the deck needs.
    | 'commanderColor';
  readonly options: readonly string[];
  /** For purpose `'commanderColor'`: how many cards of the player's own deck, its commanders left out, have each color in their color identity. Absent for the other purposes. */
  readonly deckColors?: Readonly<Record<Color, number>>;
  /** For purpose `'standIn'` (CR 800.4g): the player who has left the game whose choice the player chosen makes. Absent for the other purposes. */
  readonly standInFor?: SeatId;
  /**
   * For purpose `'counterPick'` (CR 122.1, 122.5, 608.2d, "Remove any number of counters from among permanents on the battlefield", "Move a counter from target permanent onto a second
   * target permanent"): the controller of the resolving spell or ability (`seat`) takes one counter. Each entry is the counter an option stands for, in the order of `options`: the permanent
   * it is on, its kind and how many of the kind the permanent has. A last option with no entry (when the effect takes "any number" or "up to") stops taking counters. The answer is a
   * `chooseOption` action and cannot be taken back. Absent for the other purposes.
   */
  readonly counterPicks?: readonly {
    readonly object: ObjectId;
    readonly counter: string;
    readonly count: number;
  }[];
  /**
   * For purpose `'counterPick'` when the counters are the cost of an activated ability (CR 118.3, 122.1, 602.2b, "Remove a counter from this Equipment", "Remove three counters from
   * among other artifacts, creatures, and planeswalkers you control"): the activating player picks the next counter to remove, there is no "Done" among the options, and `cancel` is a
   * legal answer that rewinds the activation (CR 733). Absent for every other question.
   */
  readonly forCost?: true;
  /** For purpose `'counterPick'` of `addChosenCounters`: the counter picked is one to put (an additional one of the kind), not one to take off. */
  readonly addsCounters?: true;
  /**
   * For purpose `'protectionColor'` (D-451, CR 702.16, 608.2d, "gains protection from the color of your choice"): the controller of the resolving spell or
   * ability chooses one of the five colors (`options` are `W`, `U`, `B`, `R`, `G`, in that order) and the permanents in `protects` gain protection from it
   * until end of turn. `source` is the spell or ability that resolves. For purpose `'protectionCardType'` (D-514, CR 702.16a, "gains protection from the card type of
   * your choice") the same, with the nine card types as `options` (the names of `CARD_TYPES`). Absent for the other purposes.
   */
  readonly protects?: readonly ObjectId[];
  /**
   * For purpose `'replacement'` (D-191, CR 616.1): several prevention effects apply to one damage event and the order can change the
   * result, so the affected player (`seat`: the damaged player, or the controller of the damaged permanent) chooses which to apply
   * first; the question comes again while two or more still apply and the order still matters (CR 616.1f). `options` are the keys of the
   * effects, in the default order (so the first is the answer a fixed policy gives), `source` is the source of the damage and the answer
   * is a `chooseOption` action, which cannot be taken back: damage is not undone. Also (D-221, CR 616.1) two or more replacement effects of the
   * creation of tokens apply to the tokens a player would create and the order can change which tokens are made: `seat` is the player who would
   * create them, `source` the spell or ability that creates them, and `replacement.tokens` is set instead of `replacement.event`. Absent for the other
   * purposes. Also (CR 616.1) two or more replacement effects of a draw that are not optional (`replacement.draw`): `seat` is the player who would draw, `source` the
   * permanent that applies by default, and the answer chooses the effect applied first.
   */
  readonly replacement?: ReplacementQuestion;
  /**
   * For purpose `'vote'` (D-194, CR 701.38a, "starting with you, each player votes for profit or security"): `seat` is the player who votes now,
   * `options` are the words of the card, in the order it gives them, and `source` is the spell or ability that resolves. `controller` is the
   * player who controls it (the vote started with them, and the effect is theirs), and `cast` the votes already made in this vote, in order: a vote
   * is public as it is cast, so a later voter sees the earlier ones. The answer is a `chooseOption` action and cannot be taken back. Absent for the
   * other purposes.
   */
  readonly vote?: VoteQuestion;
  /**
   * For purpose `'returnUnlessDraw'` (CR 101.4, 608.2d, Decoy Gambit): `object` is the creature `seat` controls that the spell would return to its owner's hand, and `earlier` the choices of
   * the opponents who chose before (in order, each public): `draw` is true when that opponent had the controller draw a card. Absent for the other purposes.
   */
  readonly punisher?: {
    readonly object: ObjectId;
    readonly earlier: readonly { readonly seat: SeatId; readonly draw: boolean }[];
  };
  /**
   * For purpose `'riot'` (D-185, CR 702.136a: "You may have this permanent enter with an additional +1/+1 counter on it. If you don't, it gains
   * haste"): `options` are `counter` (the additional +1/+1 counter) and `haste`, in that order, and `source` is the permanent about to enter (or,
   * for a token, the spell or ability that creates it). A permanent with several instances of riot (CR 702.136b) is asked once for each, and
   * `riotSoFar` holds the answers already given, so the question for the second instance carries the answer to the first. For purpose `'unleash'` (CR 702.98a, "You may have this permanent enter with an additional +1/+1 counter on it") `options` are `counter` and `none`; the instances of riot are asked first and then those of unleash, and `riotSoFar` holds the answers to all of them. Absent for the other purposes.
   */
  readonly riotSoFar?: readonly string[];
  /**
   * For the choice a land asks as it enters from the hand after another question (CR 614.12a; "you may reveal a Dragon card from your hand", then "choose a
   * color"): the answers already given, so playing the land again with the choice does not ask the first question twice. `paid` is the answer to the reveal and
   * `revealed` the card the player chose to reveal among several, and `copy` (Vesuva, CR 614.12, 707.9: "enter tapped as a copy of any land") the permanent the land enters as a copy of,
   * or null for none. Absent when nothing was asked before.
   */
  readonly entersSoFar?: EntersSoFar;
  /**
   * For purpose `'effect'` (D-175, CR 608.2d, "create a Food token or a Treasure token"): `options` are the words of the instructions the
   * effect offers, in the order the text gives them, and `source` is the spell or ability that resolves. Nothing is entering.
   */
  /**
   * For purpose `'attackTarget'` (D-139, CR 508.7, "reselect which player or permanent a creature is attacking"): the attacking
   * creature, and the targets it could be made to attack, one for each of `options` in the same order (the option is
   * `player:<seat>` or `permanent:<object id>`). The creature's current target is one of them. Absent for the other purposes.
   */
  readonly attacker?: ObjectId;
  /** For purpose `'assignOpponent'` (issue 81, Dack Fayden): the permanent an opponent is being chosen for; `options` are `seat:<n>` for the opponents not yet chosen. */
  readonly assignFor?: ObjectId;
  /** For purpose `'redistributeLife'` (Reverse the Sands): the player a life total is being chosen for; `options` are `life:<total>`. */
  readonly lifeFor?: SeatId;
  readonly attackTargets?: readonly AttackTarget[];
  /**
   * For purpose `'meldOrder'` (D-279, CR 712.21a, 712.21b, 730.3a, 730.3b): a melded or merged permanent left the battlefield for a graveyard, a library or exile, and `seat`
   * arranges its cards: their owner for a graveyard or a library (CR 712.21a, 730.3a), the player who exiled the permanent for exile (CR 712.21b, 730.3b). `options` are the names of the
   * cards of `objects` (the new objects in `zone` that are still to be placed, in that order) and the answer is a `chooseOption` of the one that goes next from the top of the graveyard or
   * library, or, in exile, the one that is exiled last (the latest timestamp); with more than two cards it is asked again for the rest. Asked as state-based actions are next checked; the order
   * is not revealed (CR 712.21a). `source` is the first of `objects`.
   */
  readonly meldOrder?: {
    readonly objects: readonly ObjectId[];
    readonly zone: 'graveyard' | 'library' | 'exile';
  };
  /**
   * For purpose `'pile'` (D-303, CR 700.3, "Put one pile into your hand and the other into your graveyard"): the two piles the separator made, and the player asked (`seat`)
   * chooses one. `options` are `pile1` and `pile2`, in that order; the pile chosen goes to `chosenTo` and the other to `otherTo`, both of `receiver` (the controller of the
   * effect, whose library the cards are in). The cards are public and still in the library. `separator` is who made the piles. Absent for the other purposes.
   */
  readonly piles?: {
    readonly first: readonly ObjectId[];
    readonly second: readonly ObjectId[];
    readonly chosenTo: 'hand' | 'graveyard' | 'battlefield';
    readonly otherTo: 'hand' | 'graveyard' | 'libraryBottom';
    readonly separator: SeatId;
    readonly receiver: SeatId;
    /** Which pile is face down and its size; the chooser's view must omit its object IDs (D-579). */
    readonly faceDownPile?: 1 | 2;
    readonly faceDownCount?: number;
    /** D-663 (CR 700.3c): the zone the piles are in while they are chosen between; absent for the library. The words of the question say it. With `chosenTo` 'battlefield' (`separateMovedPiles`) the pile chosen enters under `receiver`'s control and the other goes to its owners' graveyards. */
    readonly zone?: 'exile' | 'battlefield';
  };
  readonly source: ObjectId;
  readonly sourceName: string;
  readonly sourceOracleText: string;
  /**
   * For a land card played from the hand (`source` in the hand): the face of the card being played, which
   * is not 0 for the back face of a modal double-faced card (CR 712.12). Absent for face 0 and for every
   * other question.
   */
  readonly face?: number;
}

/** What every choice of a replacement question has: the key of the effect and what it does. */
interface ReplacementChoiceBase {
  /** The key of the effect: one of the `options` of the decision, and what the answer is. */
  readonly option: string;
  /** What the effect does, in words ("Prevent the next 3 damage that would be dealt to you this turn"). */
  readonly text: string;
  /** The permanent whose ability it is, when it is one (a static ability); a shield made by a spell or ability names none. */
  readonly object?: ObjectId;
  readonly objectName?: string;
}

/** One effect the affected player may choose to apply first to a damage event (CR 616.1, D-191). */
export interface DamageReplacementChoice extends ReplacementChoiceBase {
  /**
   * `prevent`: a shield or a static prevention; `redirect` (D-192, CR 614.9): the damage would be dealt to the permanent `object` instead; `increase`
   * (CR 614.1a): the source deals more damage because of the permanent `object`; `mill` (CR 614.1a, 701.17a): the damaged player mills that many cards instead, because of `object`.
   */
  readonly kind: 'prevent' | 'redirect' | 'increase' | 'mill';
  /** What happens to the damage if this effect is applied first and the rest follow the default order. */
  readonly outcome: {
    readonly to: DamageRecipient;
    /** The name of the permanent when `to` is one. */
    readonly toName?: string;
    /** What reaches the recipient from this point (0 when all of it is prevented). `to` is the recipient it ends with: not the one asked about when a redirection goes first. */
    readonly amount: number;
    /** What is prevented from this point. */
    readonly prevented: number;
    /** The cards the damaged player mills in place of the damage, if this effect is applied first (`mill`, CR 701.17a); absent when none. */
    readonly milled?: number;
  };
}

/**
 * One effect the player who would create tokens may choose to apply first (CR 616.1, D-221): "that many Dragons are created instead" or "those
 * tokens plus an additional Thopter are created instead" (`kind` is `'tokens'`).
 */
export interface TokenReplacementChoice extends ReplacementChoiceBase {
  readonly kind: 'tokens';
  /** The tokens that are created if this effect is applied first and the rest follow the default order. */
  readonly outcome: {
    /** One entry for each kind of token, "2 Dragon" (a count and the token's name). */
    readonly tokens: readonly string[];
    /** How many tokens that is in all. */
    readonly total: number;
  };
}

/**
 * One effect the affected player may choose to apply first to the destruction of a permanent (CR 616.1, D-418): a regeneration shield (`regenerate`,
 * CR 701.19a) or the Umbra armor of an Aura attached to it (`umbra`, CR 702.89a, `object` is the Aura). Each replaces the destruction, so the one applied first
 * is the only one used up.
 */
export interface DestroyReplacementChoice extends ReplacementChoiceBase {
  readonly kind: 'regenerate' | 'umbra' | 'shieldCounter';
  /** What happens if this effect is applied: the Aura that is destroyed instead (none for a regeneration shield) and whether the permanent is tapped and taken out of combat. */
  readonly outcome: {
    /** The name of the Aura destroyed in its place; null for a regeneration shield. */
    readonly aura: string | null;
    /** A regenerated permanent is tapped and removed from combat (CR 701.19a); one saved by Umbra armor is not. */
    readonly tapped: boolean;
  };
}

export type ReplacementChoice =
  | DamageReplacementChoice
  | TokenReplacementChoice
  | DestroyReplacementChoice;

/**
 * Combat damage waiting for the answers of a replacement question (CR 510.2, D-191): all the damage of the step is simulated before
 * any is dealt, so the decision carries the plan. `assignments` is the whole batch, assigned (CR 510.1), and `answers` the keys
 * answered so far, in the order the questions came; the answer to this one is added and the batch is dealt again.
 */
export interface DamageResume {
  readonly step: 'firstStrike' | 'regular';
  readonly assignments: readonly DamageAssignment[];
  readonly answers: readonly string[];
}

/** The question of a `'vote'` choice (CR 701.38a, D-194): who controls the effect, and the votes already cast in it. */
export interface VoteQuestion {
  readonly controller: SeatId;
  /** The votes already cast; empty for a secret vote (CR 701.38a: nobody sees them until all are in). */
  readonly cast: readonly VoteCast[];
  /** A secret vote: `cast` is left empty on purpose. */
  readonly secret?: true;
  /** CR 701.38d (Tivit, Seller of Secrets): this is an additional vote of the player, who has voted already: `noVote` among the options says no more votes. */
  readonly additional?: true;
  /** Not a vote but a choice every player named makes in turn (`eachPlayerChooses`, CR 101.4, 701.38c): `cast` holds the choices already made, which later players see. */
  readonly choice?: true;
  /** "For each player, choose friend or foe" (`eachPlayerChooses.controllerChooses`, CR 101.4): the player the choice of `seat` is for; the answer is recorded as theirs. Absent when each player chooses for themselves. */
  readonly forSeat?: SeatId;
  /**
   * For a vote for players or permanents (`voteFor`, CR 701.38b): what each of `options` (`seat:<n>`, `object:<id>`) stands for, in the same order, so a player can be shown who or
   * what it is. Absent for a vote with words.
   */
  readonly choices?: readonly VoteChoice[];
}

/** One choice of a vote for players or permanents (CR 701.38b): a player, or a permanent with the name it has now. */
export type VoteChoice =
  | { readonly kind: 'player'; readonly seat: SeatId }
  | {
      readonly kind: 'object';
      readonly object: ObjectId;
      readonly name: string;
      /** Who controls it now, so two permanents with one name can be told apart. */
      readonly controller: SeatId;
    };

/** The question of a `'replacement'` choice: the damage event as it is now and the effects that can be applied first (CR 616.1, D-191). */
export interface DamageReplacementQuestion {
  readonly event: {
    readonly source: ObjectId;
    readonly sourceName: string;
    readonly to: DamageRecipient;
    /** The name of the permanent when the recipient is one (a player is "you" to the affected player). */
    readonly toName?: string;
    /** What is left of the damage at this point of the process. */
    readonly amount: number;
    readonly combat: boolean;
  };
  readonly choices: readonly DamageReplacementChoice[];
  readonly tokens?: undefined;
  readonly destroy?: undefined;
  /** Set when the damage is combat damage: the batch to deal again once the question is answered. Absent for damage from a spell or ability. */
  readonly resume?: DamageResume;
}

/**
 * The question of a `'replacement'` choice about the creation of tokens (CR 616.1, D-221): the tokens `creator` would create (the affected player:
 * who is asked) as they are now, and the effects that can be applied first.
 */
export interface TokenReplacementQuestion {
  readonly tokens: {
    readonly creator: SeatId;
    /** The tokens as they would be created now, "2 Treasure" (a count and the token's name), one entry for each kind. */
    readonly would: readonly string[];
  };
  readonly choices: readonly TokenReplacementChoice[];
  readonly event?: undefined;
  readonly destroy?: undefined;
  readonly resume?: DamageResume;
}

/**
 * The question of a `'replacement'` choice about the destruction of a permanent (CR 616.1, D-418): `object` would be destroyed (by an effect, or by lethal
 * damage or a deathtouch source as state-based actions are checked, `during`) and two or more replacement effects can be applied (a regeneration shield, the
 * Umbra armor of each Aura attached to it). The player who controls the permanent is asked; the question is not asked when only one effect applies.
 */
export interface DestroyReplacementQuestion {
  readonly destroy: {
    readonly object: ObjectId;
    readonly objectName: string;
    /** `resolution`: an instruction of a resolving spell or ability (the answer is added to its answers and it runs again); `sba`: state-based actions (the answer is applied and they are checked again). */
    readonly during: 'resolution' | 'sba';
  };
  readonly choices: readonly DestroyReplacementChoice[];
  readonly event?: undefined;
  readonly tokens?: undefined;
  readonly resume?: DamageResume;
}

/** The outcome of applying one life-gain replacement first and the remaining ones in the default order. */
export interface LifeGainReplacementChoice {
  readonly kind: 'lifeGain';
  readonly option: string;
  readonly text: string;
  readonly object?: ObjectId;
  readonly objectName?: string;
  readonly outcome: { readonly amount: number };
}

/** CR 616.1: the player gaining life orders applicable replacements when the order changes the amount gained. */
export interface LifeGainReplacementQuestion {
  readonly lifeGain: { readonly seat: SeatId; readonly amount: number };
  readonly choices: readonly LifeGainReplacementChoice[];
  readonly event?: undefined;
  readonly tokens?: undefined;
  readonly destroy?: undefined;
  readonly resume?: DamageResume;
}

/** The outcome of applying one energy replacement first and the remaining ones in the default order. */
export interface EnergyReplacementChoice {
  readonly kind: 'energy';
  readonly option: string;
  readonly text: string;
  readonly object?: ObjectId;
  readonly objectName?: string;
  readonly outcome: { readonly amount: number };
}

/** CR 616.1 (Aether Refinery's ruling): the player getting energy orders the applicable replacements when the order changes how many they get. */
export interface EnergyReplacementQuestion {
  readonly energy: { readonly seat: SeatId; readonly amount: number };
  readonly choices: readonly EnergyReplacementChoice[];
  readonly event?: undefined;
  readonly tokens?: undefined;
  readonly destroy?: undefined;
  readonly resume?: DamageResume;
}

/**
 * One replacement effect of one draw, a row of the list the player who would draw orders (CR 616.1): a card with dredge (`dredge`, `count` cards milled) or a permanent
 * that reveals cards (`drawReveal`, Abundance), both optional (`optional`: the row has a switch and is on by default); a `skipDraw` (`drawSkip`); a `drawRedirect`
 * (`drawRedirect`, Notion Thief: the draw is skipped and the controller of the permanent draws a card); the `drawInstead` effects together (`drawInstead`: "draw two cards
 * instead", one row because their order among themselves changes nothing).
 */
export interface DrawReplacementChoice {
  readonly kind:
    | 'dredge'
    | 'drawReveal'
    | 'drawSkip'
    | 'drawRedirect'
    | 'drawSplit'
    | 'drawExile'
    | 'drawInstead';
  /** The key of the row: what the answer's plan names. */
  readonly option: string;
  readonly text: string;
  /** An optional effect ("you may instead"): the answer may leave it out. A row that is not optional must be in the answer. */
  readonly optional: boolean;
  /** The permanent or card whose effect it is. */
  readonly object?: ObjectId;
  readonly objectName?: string;
  /** For `dredge`: the cards milled. */
  readonly count?: number;
  /**
   * What the draw becomes if this is applied: `draws` cards drawn by `by` (the player asked, or the controller of a Notion Thief), and whether the event ends (`ends`: it is
   * replaced by something that is not a draw of that player, so the rows below cannot apply to it; the draws a `drawInstead` makes are new events that the rows below are
   * checked against again). The new events are ordered again by their own question when the order can change the result.
   */
  readonly outcome: { readonly by: SeatId; readonly draws: number; readonly ends: boolean };
}

/**
 * CR 616.1: two or more replacement effects apply to one draw of `seat` and the order or the choice of the optional ones can change the result, so the player who would draw
 * is asked once for the list (`choices`, in the default order the agents would choose): the answer is a `chooseOption` whose option is `plan:` and the keys of the rows that are
 * applied, in the order they are applied, separated by commas (every row that is not optional must be in it; an optional one left out is switched off). The first row of the plan is
 * the one applied first; it replaces the event (CR 614.5: the rows below it that it ends are not reached), and the events it makes are checked again (a new question when needed).
 * `options` are the plans of the default order and of each row going first. `library` is the number of cards in the library of `seat`.
 */
export interface DrawReplacementQuestion {
  readonly draw: { readonly seat: SeatId; readonly library: number };
  readonly choices: readonly DrawReplacementChoice[];
  readonly event?: undefined;
  readonly tokens?: undefined;
  readonly destroy?: undefined;
  readonly resume?: DamageResume;
}

/** What makes the damage of one source more than its amount, for the choice of the damage a shield prevents (CR 615.7): the agents and the page read it. */
export type ShieldSourceTrait =
  | 'lifelink'
  | 'deathtouch'
  | 'infect'
  | 'wither'
  | 'toxic'
  | 'commander';

/** One source whose damage the shield can prevent first (CR 615.7). `object` is the source, `option` its key. */
export interface ShieldSourceChoice extends ReplacementChoiceBase {
  readonly kind: 'shieldSource';
  readonly object: ObjectId;
  readonly objectName: string;
  /** `amount`: the damage this source would deal to the recipient; `prevented`: how much of it the shields prevent if its damage goes first. */
  readonly outcome: { readonly amount: number; readonly prevented: number };
  /** What else the damage of this source does (lifelink gains life for its controller, deathtouch destroys a creature, ...), so a player can tell which damage matters most. */
  readonly traits: readonly ShieldSourceTrait[];
}

/**
 * CR 615.7: damage from two or more sources would be dealt to a shielded player or permanent at the same time and the shields ("prevent the next N damage") cannot prevent
 * all of it, so the player (or the controller of the permanent, `seat`) chooses which damage they prevent: the answer is the source whose damage meets the shields first.
 * Asked again while the shields have something left and two or more sources remain that they cannot all stop. `shield.amount` is what the shields have left. With `resume`
 * when the damage is combat damage.
 */
export interface ShieldSourceQuestion {
  readonly shield: {
    readonly to: DamageRecipient;
    readonly toName?: string;
    readonly amount: number;
    readonly combat: boolean;
  };
  readonly choices: readonly ShieldSourceChoice[];
  readonly event?: undefined;
  readonly tokens?: undefined;
  readonly destroy?: undefined;
  readonly resume?: DamageResume;
}

export type ReplacementQuestion =
  | ShieldSourceQuestion
  | DrawReplacementQuestion
  | DamageReplacementQuestion
  | TokenReplacementQuestion
  | DestroyReplacementQuestion
  | LifeGainReplacementQuestion
  | EnergyReplacementQuestion;

/**
 * CR 107.3a, 601.2b, 602.2b (D-103): the controller of a spell or activated ability with an {X} in its
 * cost, or "pay X life", announces X as it is cast or activated, after the kicker question and before
 * the targets. `source` is the spell or ability on the stack, `sourceName` and `sourceOracleText` name
 * what it is. Every value from `min` (0) to `max` is legal: `max` is the largest X the controller could
 * pay for the whole cost, from every mana source and the pool, with commander tax, the kicker if paid,
 * additional costs and cost reductions counted. `perX` is what each point of X costs: `mana` generic mana
 * (one for each {X} of the mana cost, so {X}{X} is 2), `life` ("pay X life") and `discard` ("discard X cards", D-386: `max` is then
 * also at most the cards in the hand besides the spell, and at most the legal targets of a slot of "X target ..."). Asked only when `max`
 * is at least 1; a spell that can pay no X at all, or has none to announce (cast without paying its mana
 * cost, CR 107.3b), has X = 0 and is not asked. The answer is a `chooseX` action; `cancel` is a legal
 * answer and rewinds the cast or activation (CR 733).
 */
export interface ChooseXDecision extends DecisionBase {
  readonly kind: 'chooseX';
  readonly source: ObjectId;
  readonly sourceName: string;
  readonly sourceOracleText: string;
  /**
   * 'spell' for a spell being cast, 'ability' for an activated ability being activated, 'multikicker' for
   * the number of times a spell's multikicker cost is paid (CR 702.33c, 601.2b, D-110: the same question
   * with a count for an answer, asked before X and the targets; `source` is the spell, `cost` the cost of
   * each time and `perX` is {mana: 0, life: 0}; `max` is the most times the whole cost could be paid), and
   * 'replicate' for the number of times its replicate cost is paid (CR 702.56a, D-129: the same, asked after the kicker
   * and before X and the targets).
   */
  readonly purpose:
    | 'spell'
    | 'ability'
    | 'multikicker'
    | 'replicate'
    // CR 702.157a: the number of times the squad cost is paid, asked after the replicate question.
    | 'squad'
    // CR 118.8, 601.2b (`payAnyManaForCounters`, Chorus of the Conclave): the generic mana paid as an additional cost of the spell, each giving one +1/+1 counter; `cost` is that mana.
    | 'anyMana'
    // CR 118.8, 601.2f: how many counters to remove from among the permanents the cost names ("you may remove any number of +1/+1 counters from among creatures you control. This spell costs {2} less to cast for each counter removed this way"), from `min` (the fewest that leave the cost payable) to `max` (the counters there are); `cost` is that cost.
    | 'removeCountersReduction'
    | 'payAnyAmount'
    | 'drawUpTo'
    // "Choose a number between 0 and 10" (CR 608.2d): asked while a spell or ability resolves, from `min` to `max`, with no way back.
    | 'chooseNumber'
    // CR 702.37e, 107.3: the X of a morph cost with an {X} ("Morph {X}{B}{B}"), announced before the cost is paid as a face-down permanent is turned face up; `source` is the permanent
    // (`sourceName` and `sourceOracleText` are those of its card, which only its controller sees), `perX.mana` the generic mana one X costs. `cancel` is legal and takes the special action back.
    | 'turnFaceUp'
    // CR 107.3d: the X of "Suspend X—{X}..." (at least 1), announced before the suspend cost is paid; `source` is the card in the hand. `cancel` is legal and takes the special action back.
    | 'suspend';
  readonly min: number;
  readonly max: number;
  /** A `chooseNumber` asked in secret (Wheel of Misfortune): nobody else is told until every player has chosen. */
  readonly secret?: true;
  /** `payAnyAmount` of a `payTogether` (join forces): the controller of the spell or ability whose effect every player pays into. Absent for any other question. */
  readonly sharedBy?: SeatId;
  /** `chooseNumber` of `addManaCombination` (CR 106.1b): the color of the mana being counted, "how many {W}". Absent for any other number. */
  readonly manaColor?: ManaColor;
  /**
   * The values from `min` to `max` that leave the spell a legal target, for a spell whose target is "with mana value X" (CR 601.2b, 601.2c: X is announced before the
   * targets, and a spell with no legal target cannot be cast). Absent: every value is legal.
   */
  readonly values?: readonly number[];
  readonly perX: {
    readonly mana: number;
    readonly life: number;
    readonly loyalty?: number;
    /** Cards of the hand discarded for each point of X ("discard X cards", D-386); absent for none. */
    readonly discard?: number;
    /** Permanents sacrificed for each point of X ("Sacrifice X creatures", D-488); absent for none. */
    readonly sacrifice?: number;
    /** Counters removed for each point of X ("Remove X counters from an artifact or creature you control"); absent for none. */
    readonly removeCounters?: number;
    /** Permanents tapped for each point of X ("Tap X untapped creatures you control", CR 107.3a, 602.2b); absent for none. */
    readonly tap?: number;
    /** Cards of the graveyard exiled for each point of X ("Exile X cards from your graveyard", CR 107.3a); absent for none. */
    readonly exile?: number;
  };
  /** For `multikicker`, `replicate` and `squad`: the cost paid each time. Absent for X. */
  readonly cost?: readonly Cost[];
}

/**
 * CR 601.2b, 602.2b, 603.3c, 700.2 (D-114): the controller of a modal spell, activated ability or
 * triggered ability chooses its modes as it is cast, activated or put on the stack, before the kicker,
 * X and the targets. `source` is the spell or ability on the stack, `sourceName` and `sourceOracleText`
 * name it (an ability's are its source's). `modes` lists every mode in printed order; `legal` is false
 * for one that is in no legal set (its targets cannot all be chosen, CR 700.2a, or the number to choose
 * cannot be reached without it). `min` and `max` are how many to choose (`max` already counts "if you
 * control a commander, choose both instead"); `sets` is every legal choice, each in printed order, fewest
 * modes first: the answer is a `chooseModes` action naming one of them (any order; a repeated mode is listed once for each time it is chosen). Asked only when more
 * than one set is legal; with exactly one the engine chooses it (the `modesChosen` event says so), and
 * with none the spell cannot be cast, the ability cannot be activated, and a triggered ability is
 * removed (CR 603.3c). `purpose` is 'spell', 'ability' (activated) or 'trigger'; `cancel` is legal for
 * the first two (it rewinds the cast or activation, CR 733) and not for a trigger (`forTrigger`).
 */
export interface ChooseModesDecision extends DecisionBase {
  readonly kind: 'chooseModes';
  readonly source: ObjectId;
  readonly sourceName: string;
  readonly sourceOracleText: string;
  readonly purpose: 'spell' | 'ability' | 'trigger';
  readonly modes: readonly {
    readonly index: number;
    readonly text: string;
    readonly legal: boolean;
    /** Pawprint modes (CR 700.2i): what the mode takes; `max` of the decision is then the most the picks may add up to. */
    readonly pawprints?: number;
  }[];
  readonly min: number;
  readonly max: number;
  /**
   * True when the text lets the same mode be chosen more than once (CR 700.2d, D-344): `sets` then holds multisets, a mode index repeated for each
   * instance, and `max` may be more than the number of modes. Absent otherwise.
   */
  readonly repeatable?: true;
  /** "You may choose two" (`ModeChoice.allOrNone`): no mode or exactly `max` of them; `sets` holds only those. Absent otherwise. */
  readonly allOrNone?: true;
  readonly sets: readonly (readonly number[])[];
  /** True for a triggered ability being put on the stack: it is not optional, so there is no `cancel`. */
  readonly forTrigger?: true;
}

/**
 * The cost-payment options of a spell being cast (CR 601.2f-h, D-116, D-120): "you may tap an untapped creature
 * you control rather than pay that mana" (Convoke, CR 702.51a), "an untapped artifact" (Improvise, CR 702.126a),
 * "exile a card from your graveyard" (Delve, CR 702.66a). Asked while the spell is being cast, after its targets
 * and before the mana is paid, for each of those keywords the spell has, in the order convoke, improvise,
 * delve, and only when at least one of the `candidates` could pay part of what is left of the cost. Answered
 * with `choosePayOptions`: the objects tapped (or exiled), none to pay everything in mana, at most `maxUsable`
 * of them, and every one must pay for a mana of `cost` (a creature of a color the cost has, or any creature
 * for generic mana). `cancel` takes the whole cast back (CR 733). Public: the objects are on the battlefield or
 * in the graveyard.
 */
export interface ChoosePayOptionsDecision extends DecisionBase {
  readonly kind: 'choosePayOptions';
  /** The spell being cast, on the stack. */
  readonly source: ObjectId;
  readonly mechanism: 'convoke' | 'improvise' | 'delve' | 'waterbend';
  /** The mana still to pay (CR 601.2f), as mana symbols, which these resources reduce. */
  readonly cost: readonly string[];
  /** The untapped creatures or artifacts, or the graveyard cards, that may be used, in object order. */
  readonly candidates: readonly ObjectId[];
  /**
   * Convoke only: the colors of each candidate (a colorless creature has none and pays generic mana only).
   * The other mechanisms pay generic mana only and leave it out.
   */
  readonly colors?: Readonly<Record<ObjectId, readonly Color[]>>;
  /** The most that can be used: no more than there are mana they could pay for. */
  readonly maxUsable: number;
  /**
   * A set of the candidates that, with the mana of the other sources, pays all that is left of the cost: the
   * fewest the payment planner needs (lands before creatures before artifacts), so an agent that wants to
   * keep some candidates can swap equivalent ones (same colors) into it and be sure to pay.
   */
  readonly suggested: readonly ObjectId[];
  /**
   * Answers that can be listed: `suggested`, and sets near it, each one leaving a cost the mana of the other
   * sources can pay. Any other set of candidates that pays for a different mana each and leaves a payable cost is
   * accepted too; one that leaves a cost that cannot be paid is refused.
   */
  readonly choices: readonly (readonly ObjectId[])[];
}

/**
 * Each player chooses a party from among creatures they control (Stick Together, CR 700.8d, 101.4): `seat` chooses, for each creature type of `slots` (Cleric, Rogue, Warrior, Wizard,
 * in that order), up to one creature of `legal` (the creatures they control with that type, as `derive` gives them now); one creature fills at most one slot, so a creature with several of the types
 * may fill any one of them but not two. Answered with a `chooseParty` action naming the slots filled; the creatures the player controls that are left out are sacrificed once the last player has
 * chosen. Only asked when a creature of the player has one of the types. Public: the creatures are on the battlefield, and each player knows the parties chosen before theirs (CR 101.4b).
 */
export interface ChoosePartyDecision extends DecisionBase {
  readonly kind: 'chooseParty';
  /** The spell or ability that is resolving. */
  readonly source: ObjectId;
  readonly slots: readonly { readonly type: PartyType; readonly legal: readonly ObjectId[] }[];
}

export type PendingDecision =
  | PriorityDecision
  | MulliganDecision
  | MulliganBottomDecision
  | TargetsDecision
  | PayManaDecision
  | DiscardDecision
  | CommanderZoneDecision
  | DeclareAttackersDecision
  | DeclareBlockersDecision
  | AssignDamageDecision
  | ChoosePermanentDecision
  | ChooseCardsDecision
  | ArrangeCardsDecision
  | OrderTriggersDecision
  | ConfirmOptionalDecision
  | ChooseOptionDecision
  | ChooseXDecision
  | ChooseModesDecision
  | ChoosePayOptionsDecision
  | ChoosePartyDecision;

export type DecisionKind = PendingDecision['kind'];

/** A decision before the engine assigns its id. Omit distributes over the union. */
export type NewDecision = PendingDecision extends infer D
  ? D extends PendingDecision
    ? Omit<D, 'id'>
    : never
  : never;

export const DECISION_KINDS = [
  'priority',
  'mulligan',
  'mulliganBottom',
  'targets',
  'payMana',
  'discard',
  'commanderZone',
  'declareAttackers',
  'declareBlockers',
  'assignDamage',
  'choosePermanent',
  'chooseCards',
  'arrangeCards',
  'orderTriggers',
  'confirmOptional',
  'chooseOption',
  'chooseX',
  'chooseModes',
  'choosePayOptions',
  'chooseParty',
] as const satisfies readonly DecisionKind[];

/** A UI or AI handler per kind. Exhaustive by construction (SPEC 4.2). */
export type DecisionHandlers<R> = {
  readonly [K in DecisionKind]: (d: Extract<PendingDecision, { kind: K }>) => R;
};

/** Apply the matching handler. A new kind without a handler fails to compile here. */
export function handleDecision<R>(d: PendingDecision, handlers: DecisionHandlers<R>): R {
  switch (d.kind) {
    case 'priority':
      return handlers.priority(d);
    case 'mulligan':
      return handlers.mulligan(d);
    case 'mulliganBottom':
      return handlers.mulliganBottom(d);
    case 'targets':
      return handlers.targets(d);
    case 'payMana':
      return handlers.payMana(d);
    case 'discard':
      return handlers.discard(d);
    case 'commanderZone':
      return handlers.commanderZone(d);
    case 'declareAttackers':
      return handlers.declareAttackers(d);
    case 'declareBlockers':
      return handlers.declareBlockers(d);
    case 'assignDamage':
      return handlers.assignDamage(d);
    case 'choosePermanent':
      return handlers.choosePermanent(d);
    case 'chooseCards':
      return handlers.chooseCards(d);
    case 'arrangeCards':
      return handlers.arrangeCards(d);
    case 'orderTriggers':
      return handlers.orderTriggers(d);
    case 'confirmOptional':
      return handlers.confirmOptional(d);
    case 'chooseOption':
      return handlers.chooseOption(d);
    case 'chooseX':
      return handlers.chooseX(d);
    case 'chooseModes':
      return handlers.chooseModes(d);
    case 'choosePayOptions':
      return handlers.choosePayOptions(d);
    case 'chooseParty':
      return handlers.chooseParty(d);
    default: {
      const unreachable: never = d;
      return unreachable;
    }
  }
}
