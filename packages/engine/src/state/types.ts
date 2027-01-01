/**
 * GameState: plain, JSON-serializable data (SPEC 4.2). No class instances, functions or cycles.
 * Updates produce new objects that share unchanged subtrees (SPEC 17.1 A6, D-006).
 *
 * Zones (CR 400): each seat owns library, hand, graveyard and command zone; battlefield, stack
 * and exile are shared. Every list holds ObjectIds. Library lists are ordered top first.
 */

import type {
  Ability,
  Condition,
  Cost,
  CounterKindSource,
  DoorValues,
  DungeonId,
  DungeonRoom,
  Effect,
  EntryCounter,
  InlineChoice,
  Keyword,
  NamedAlternativeKind,
  ObjectFilter,
  PermanentAlternativeKind,
  PlayerStat,
  Replacement,
  Restriction,
  RoomAbilityKey,
  Sector,
  TokenDefinition,
  TokenPreset,
  Trigger,
  Zone,
} from '../ast/types';
import type { CardDefinition } from '../cards/definition';
import type {
  CardType,
  Characteristics,
  Color,
  PartyType,
  Subtype,
  Supertype,
} from '../characteristics';
import type { CardId, ObjectId, SeatId } from '../ids';
import type { ManaColor, ManaObject, ManaRestriction } from '../mana/types';
import type { RngState } from '../rng/types';
import type { ChosenTarget } from './chosen';
import type { AttackTarget } from './combat-types';
import type { PendingDecision } from './decisions';
import type { StepId, VoteCast } from './events';

export type { StepId };

export type PhaseId = 'beginning' | 'precombatMain' | 'combat' | 'postcombatMain' | 'ending';

/** A physical card in the game (CR 108.1). Stable for the whole game. */
export interface CardInstance {
  readonly id: CardId;
  readonly owner: SeatId;
  /** Index into GameState.definitions. */
  readonly definition: number;
  readonly isCommander: boolean;
  /**
   * The color its owner chose for it before the game began ("If ~ is your commander, choose a color before the game begins", CR 607.2p, 903.4b). Public, fixed for the whole game, and kept
   * by the card, not by an object, so it holds in every zone. Absent for every other card.
   */
  readonly chosenColor?: Color;
}

/**
 * One card or token that represents a merged permanent (CR 730.2, `GameObject.merged`). Exactly one of `card` and `token` is set; `face` is the face of the card that is up (always 0 for
 * a token that has no back). `over` is true when the component was put on top of the permanent as it merged, false or absent when under; `mergedAt` is the timestamp (CR 613.7) of the
 * merge, which is a copiable effect (CR 730.2a), and is absent on the component that was the permanent before any merge.
 */
export interface MergedComponent {
  readonly card: CardId | null;
  readonly token: TokenData | null;
  readonly face: number;
  readonly over?: true;
  readonly mergedAt?: number;
}

/** One object in one zone (CR 109.1, 400.7). A new ObjectId on every zone change. */
export interface GameObject {
  /**
   * The sector (Space sculptor, Space Beleren) the creature is in: assigned by its controller as a state-based action while a permanent with Space sculptor is on the battlefield,
   * lost when none is. Kept when the creature changes controller; a new object (CR 400.7) has none.
   */
  readonly sector?: Sector;
  readonly id: ObjectId;
  /** The card this object is, or null for tokens and for abilities on the stack. */
  readonly card: CardId | null;
  readonly zone: Zone;
  /** Which seat's zone it is in, for per-seat zones; null for battlefield, stack and exile. */
  readonly zoneOwner: SeatId | null;
  readonly owner: SeatId;
  readonly controller: SeatId;
  /**
   * Which face is up (index into the definition's faces). Only a spell on the stack and a permanent
   * on the battlefield can have a face other than 0: the face that was cast or played, or the one a
   * double-faced permanent transformed to. In every other zone it is 0 (CR 712.8a, 715.4); a split
   * card has the characteristics of both halves there (CR 709.4), see `rules/layouts.ts`. A melded
   * permanent (`meldedWith`) has face 1, the combined back face (CR 712.8g).
   */
  readonly face: number;
  /**
   * True on a split spell cast fused (CR 702.102a): the spell on the stack has the combined characteristics of both halves (CR 702.102b, 709.4d) and follows the left half, then the
   * right (CR 702.102d); `face` stays 0. Only on a spell on the stack (and a copy of it, CR 707.10); any zone change drops it. Read the face through `printedFaceOf` (`rules/layouts.ts`).
   */
  readonly fused?: true;
  /**
   * D-277 (CR 701.42a, 712.4a): present on a melded permanent, which is one object represented by two cards: `card` is the first card and this is the
   * second (the counterpart of its meld pair). It exists only on the battlefield and phased out (CR 712.8g: only there are the two cards one object); in
   * every other zone each card is an ordinary object with its own front face (CR 712.4b, 712.8a), and a permanent that leaves becomes two objects, one for
   * each card (CR 712.21). `face` is 1, the combined back face. A commander card is always `card`, never this one, when exactly one of the two is
   * (`rules/melded.ts`). Absent for everything else.
   */
  readonly meldedWith?: CardId;
  /**
   * CR 730.2, 702.140c (Mutate): present on a merged permanent, which is one object represented by more than one card or token: every component, top to bottom. The object keeps the id,
   * timestamp, counters, damage, attachments and control of the permanent it was before the merge (CR 730.2b, 730.2c); `card`, `token` and `face` always mirror the TOPMOST component
   * (CR 730.2a, 730.2d: it is a token only if the top component is one). The characteristics and abilities are derived from the components (`rules/copiable.ts`), never stored. Exists
   * only on the battlefield and phased out; in every other zone each card is an object of its own (CR 730.3). Absent for everything else, and for a permanent never merged.
   */
  readonly merged?: readonly MergedComponent[];
  readonly tapped: boolean;
  readonly counters: Readonly<Record<string, number>>;
  /** Damage marked this turn (CR 120.3). Removed in cleanup (CR 514.2). */
  readonly damage: number;
  /** True if any source of marked damage had deathtouch (CR 704.5h). */
  readonly damagedByDeathtouch: boolean;
  /**
   * Timestamp (CR 613.7): given as the object enters a zone (CR 613.7d) and again as an Aura or Equipment becomes attached (613.7e), as a
   * permanent turns face up or face down (613.7f) and as it transforms (613.7g). It orders the effects of layers; who controls the permanent
   * since when is `controlStamp` (CR 302.6).
   */
  readonly timestamp: number;
  /**
   * When this permanent came under the control of the player it entered under (CR 302.6), present only once it got a newer `timestamp` without a
   * change of control (attached, turned face up or down, transformed: CR 613.7e to 613.7g); absent, it is `timestamp`. A summoning sick creature stays
   * sick and one that is not stays able to attack whatever its layer timestamp does (`rules/control.ts`, `controlledSince`).
   */
  readonly controlStamp?: number;
  /**
   * When control of this permanent last went back to someone because a control-changing effect ended (D-189, CR 302.6, 613.1b): a timestamp
   * from the state-wide counter. The permanent has not been under that controller's control since before then, so it is summoning sick again if
   * that is later than the start of their turn (`rules/control.ts`, `controlledSince`). Absent for a permanent whose control never went back.
   */
  readonly controlChangedAt?: number;
  /**
   * The value of the timestamp counter when this permanent last untapped (CR 611.2b): later than a spell's or ability's own timestamp if it stopped being tapped
   * since that was put on the stack, so "for as long as ~ remains tapped" never starts. Absent for a permanent that has not untapped.
   */
  readonly untappedAt?: number;
  /**
   * The controller this permanent had when a static control effect on it ("The monarch controls enchanted creature.", `rules/static-control.ts`) was last looked at, set only
   * while one applies to it: the state-based actions compare it with the controller it has now to see the effect begin, change hands or end (`rules/static-control-sync.ts`).
   */
  readonly staticControlSeen?: SeatId;
  /** Tokens carry their own characteristics and abilities. */
  readonly token: TokenData | null;
  /**
   * Present on a copy of a spell on the stack (CR 707.10, D-129): the card whose face the spell copies. A copy of a
   * spell is a spell with no card of its own (`card` is null: it is not a card, CR 707.10), so its printed values
   * and its spell text are read from this card's definition, at `face`. It cannot move anywhere but to the
   * battlefield, as a token (CR 707.10f, 608.3f); anywhere else it ceases to exist (CR 707.10a, 704.5e). Absent
   * for everything else (a copy of a copy names the same card).
   */
  readonly copyOf?: CardId;
  /** The object an Aura or Equipment is attached to (CR 303.4, 301.5). */
  readonly attachedTo: ObjectId | null;
  /**
   * The player an Aura that enchants a player is attached to ("Enchant player", CR 303.4, 303.4b; issue 160, D-629). Absent for everything else, and for an Aura attached to an
   * object (`attachedTo`): an Aura is attached to one or the other, never both (CR 303.4d). A new object (a zone change, CR 400.7) never has it.
   */
  readonly attachedToPlayer?: SeatId;
  /** For a battle: the player who protects it (CR 310.8). Null for everything else. */
  readonly protector: SeatId | null;
  /** Stack objects only. */
  readonly stack: StackData | null;
  /**
   * Present (true) on a permanent that entered from a kicked spell (CR 702.33d): "When this
   * enters, if it was kicked" reads it. Absent otherwise.
   */
  readonly kicked?: true;
  /**
   * The kicker costs of a "Kicker [A] and/or [B]" (CR 702.33b, 702.33f) the spell this permanent came from was kicked with: 0 for the first, 1 for the second, in that order.
   * Present only with `kicked`, on a permanent whose face has `kickerAndOr`.
   */
  readonly kickers?: readonly number[];
  /**
   * The Ring-bearer designation (CR 701.54a, 701.54b, D-196): present on a creature that is the Ring-bearer of the player it names. It is a
   * designation, not a copiable value (a copy effect does not touch it) and a new object after any zone change (CR 400.7) has none. It
   * ends when another creature becomes that player's Ring-bearer, or when another player gains control of the creature (`rules/ring.ts`,
   * `endLostRingBearers`, with the state-based actions). "Is your Ring-bearer" (CR 701.54e) is true only while the creature is on the battlefield
   * under that player's control (`isRingBearerOf`). Absent for everything else.
   */
  readonly ringBearer?: SeatId;
  /**
   * Present on a face-down permanent (CR 708.2, 701.40a, D-308): it has only the characteristics the rules give a face-down permanent (a 2/2 creature with no name, no
   * subtypes, no mana cost, no text: layer 1b, `rules/copiable.ts`) until it is turned face up (CR 708.8). `by` is what made it face down (`'manifest'`; the later kinds,
   * Morph, Megamorph, Disguise, cloak, would be other values) and `n` its label number, the smallest positive integer no other face-down permanent has, which it keeps
   * for as long as it is face down so that a player can tell their face-down permanents apart (CR 708.6). It is a designation, not a copiable value, and the object's own:
   * a new object after any zone change (CR 400.7, 708.9) is face up. Read only through `rules/face-down.ts`, never as the field (`test/face-down-reads.test.ts`). Absent
   * for every face-up object.
   */
  readonly faceDown?: { readonly by: FaceDownBy; readonly n: number };
  /**
   * The pairing designation (CR 702.95b, D-285): present on a creature that is paired with another, naming the other (`with`) and the player who formed the
   * pair (`by`, the controller of the soulbond ability: both are under their control). It is on both objects. It is a designation, not a copiable value (a
   * copy or a token that copies a paired creature is unpaired) and a new object after any zone change (CR 400.7, 702.95e) has none. It ends when either
   * leaves the battlefield, another player gains control of either, or either stops being a creature (`rules/pairing.ts`, `rules/pairing-sba.ts`); it
   * survives phasing (CR 702.26d). Read only through `rules/pairing.ts`, never as the field (`test/paired-reads.test.ts`). Absent for everything else.
   */
  readonly paired?: { readonly with: ObjectId; readonly by: SeatId };
  /**
   * The flipped status (CR 110.5, 710): present on a permanent of a flip card that has been flipped, which then has the alternative characteristics of its card (CR 710.1b, 710.2). It is
   * status, not a characteristic (CR 110.5a) and not copiable (CR 707.2: a copy is flipped or not by its own status, CR 707.3). Flipping is one way (CR 710.4), a permanent that
   * becomes a copy keeps it even where it is irrelevant (CR 110.5c), and it survives phasing and a change of control (the same object); a new object after any zone change (CR 400.7, 710.4)
   * is not flipped, and only a permanent has status (CR 110.5d). Read only through `rules/flip.ts`, never as the field (`test/flip-reads.test.ts`). Absent for every object not flipped.
   */
  readonly flipped?: true;
  /**
   * The permanent is phased out (CR 702.26b, D-234): `zone` is `'phased'` and this is the player who controlled it as it phased out (or, for an Aura, Equipment or
   * Fortification that phased out indirectly with what it is attached to, the controller of that permanent): it phases in as that player's untap step begins.
   */
  readonly phasedBy?: SeatId;
  /**
   * "Target creature phases out until this enchantment leaves the battlefield" (Oubliette, CR 702.26, 610.3): the permanent that holds this one phased out. The permanent does not phase in as
   * its controller's untap step begins; it phases in as `phasedUntil` leaves the battlefield (`rules/phasing.ts`, `releasePhasedOut`), tapped when `phasesInTapped` is set. Set with
   * `phasedBy`, and on what phased out indirectly with it.
   */
  readonly phasedUntil?: ObjectId;
  /** "Tap that creature as it phases in this way" (Oubliette): the permanent is tapped as it phases in. Only with `phasedUntil`. */
  readonly phasesInTapped?: true;
  /** The Pandorica: `phasedUntil` holds only while that permanent stays tapped on the battlefield. Only with `phasedUntil`. */
  readonly phasedWhileTapped?: true;
  /**
   * The level of the permanent (CR 716.2a-d, D-235): a designation, set by "[Cost]: Level N"; absent means level 1 (CR 716.2d). It is not a copiable value and stays as long as the
   * object does (it is a new object, at level 1, when it changes zones, CR 400.7).
   */
  readonly level?: number;
  /**
   * The unlocked designations of a permanent with a shared type line, a Room (CR 709.5c, 709.5d, 709.5e): the indexes (0 the left half, 1 the right half, sorted) of the halves
   * that are unlocked; a half not listed is locked and has no name, mana cost or rules text (CR 709.5). It is a designation, not a copiable value, and the object's own: set as
   * the permanent enters from the half that was cast, changed by the unlock special action or an effect, and a new object after any zone change (CR 400.7) has none. Read through
   * `rules/rooms.ts`. Absent for every other object and for a Room with both halves locked.
   */
  readonly unlockedDoors?: readonly number[];
  /**
   * The exhaust abilities of this object that have been activated (issue 345, CR 702.177a: "Activate only once"), by their fingerprint (`rules/ability-key.ts`, CR 602.5b:
   * the limit stays with the ability wherever it stands in the object's list); a new object after a zone change starts with none.
   */
  readonly exhaustUsed?: readonly string[];
  /**
   * The monstrous designation (CR 701.37b, D-445): set by the monstrosity action, kept until the permanent leaves the battlefield. It has no rules meaning but to be a marker, is not an
   * ability and is not a copiable value; a new object after any zone change (CR 400.7) is not monstrous.
   */
  readonly monstrous?: true;
  /** The harnessed designation (CR 701.64b): set by the harness action, kept until the permanent leaves the battlefield. A marker only, not copiable; a new object (CR 400.7) is not harnessed. */
  readonly harnessed?: true;
  /**
   * The renowned designation (CR 702.112b): set when renown puts its counters on the creature, kept until the permanent leaves the battlefield. Like `monstrous` it is only a marker, not an
   * ability and not a copiable value; a new object after any zone change (CR 400.7) is not renowned.
   */
  readonly renowned?: true;
  /**
   * The saddled designation (CR 702.171b): the number of the turn (`TurnState.number`) in which a Saddle ability made the permanent saddled. It is saddled while that is the turn in progress, so it ends
   * with the turn (CR 514.2) and needs no cleanup. A marker only, not copiable; a new object after any zone change (CR 400.7) is not saddled.
   */
  readonly saddledTurn?: number;
  /**
   * The solved designation (CR 719.3b): set when a Case becomes solved, kept until the permanent leaves the battlefield. It has no rules meaning but to be a marker that the
   * "Solved" abilities (CR 702.169, 719.3c) read, is not an ability and is not a copiable value; a new object after any zone change (CR 400.7) is not solved.
   */
  readonly solved?: true;
  /**
   * The suspected designation (CR 701.60a, 701.60b): the timestamp (CR 613.7) of the moment a spell or ability suspected this permanent, kept until it leaves the battlefield. It is
   * neither an ability nor part of the copiable values; the menace and "this creature can't block" it brings (CR 701.60c) are given in layer 6 at that timestamp (`rules/derive.ts`),
   * so a permanent that loses all abilities later stays suspected without them. A suspected permanent can't become suspected again (CR 701.60d); a new object after any zone change
   * (CR 400.7) is not suspected.
   */
  readonly suspected?: number;
  /**
   * The X of the monstrosity action that made this permanent monstrous (CR 701.37c: "other abilities of that permanent may also refer to X", with the value of X as the permanent became
   * monstrous), `monstrousX` of an amount. Set with `monstrous`; a new object after any zone change (CR 400.7) has none.
   */
  readonly monstrousX?: number;
  /**
   * The X paid for the morph cost that turned this permanent face up (CR 702.37e, 107.3: "Morph {X}{B}{B}"), `turnedUpX` of an amount. Set as the special action turns it up with an
   * X above 0, and set to 0 when an effect turns it up again; absent for a permanent never turned up for an {X} morph cost. A new object after any zone change (CR 400.7) has none.
   */
  readonly turnedUpX?: number;
  /**
   * "If it would leave the battlefield, exile it instead of putting it anywhere else" (CR 614.1a, 614.6, D-459), set by the effect `exileIfLeaves` on the permanent an earlier
   * effect put onto the battlefield (Whip of Erebos): it is exiled instead of going to any other zone, whatever its abilities. Not a copiable value; a new object after any
   * zone change (CR 400.7) has none.
   */
  readonly exileIfLeaves?: true;
  /**
   * "If a permanent dealt damage this way would die this turn, exile it instead" (CR 614.1a, 614.6, Chandra, Awakened Inferno), set by the effect `exileIfDiesThisTurn`: the number of the
   * turn (`TurnState.number`) it holds for. A permanent so marked is exiled instead of being put into a graveyard from the battlefield during that turn. Not a copiable value; a new
   * object after any zone change (CR 400.7) has none.
   */
  readonly exileIfDiesTurn?: number;
  /**
   * The numbers this permanent noted (`notesExiledManaValue`, Bell Borca, Spectral Sergeant; CR 202.3): the greatest mana value among the cards put into exile this turn (`turn` is
   * `TurnState.number`) while it was on the battlefield. Not a copiable value; a new object after any zone change (CR 400.7) has none. Read through `greatestNoted`.
   */
  readonly exileNotes?: { readonly turn: number; readonly greatest: number };
  /**
   * Present (true) on an emblem (CR 114, D-201): an object in the command zone of the player who got it (`owner` and `controller`), with no characteristics but
   * the abilities its `token` record gives it, which work from there (CR 114.4): `derive` reads its static abilities and `findTriggers` its triggered ones.
   * It is not a card and not a permanent, never leaves the command zone (CR 114.5) and is not a token that ceases to exist there (CR 704.5d is about the
   * other zones). Absent for everything else.
   */
  readonly emblem?: true;
  /**
   * On an emblem: the name of the object whose spell or ability made it, as it was then (CR 114.1). Only the board reads it, to find the emblem's printed
   * card ("Elspeth, Knight-Errant Emblem"); no rule does. Absent on an emblem of the game's setup and on everything else.
   */
  readonly emblemOf?: string;
  /**
   * On an emblem made as a permanent entered (`asEntersEmblem`, Tibalt, Cosmic Impostor; CR 114.1, 607.2a): the permanent that made it, as it was. "Exiled with ~" in the emblem names the
   * cards that permanent exiled with its linked abilities, which the emblem remembers in `linkedExile` as they are exiled (also after the permanent has left the battlefield: last-known
   * information, CR 113.7a). Absent on every other object.
   */
  readonly emblemSource?: ObjectId;
  /**
   * Present on a permanent that entered from a spell cast for its evoke cost (CR 702.74a, D-121): the
   * fact "its evoke cost was paid", which gives it the sacrifice trigger (`rules/derive-alt.ts`). A new
   * object after any zone change (CR 400.7) has none. Absent otherwise.
   */
  readonly alt?: PermanentAlternativeKind;
  /**
   * Present on a permanent that entered from a spell cast for an escape cost an effect gave its card (`gainEscape`, CR 702.138a; `StackData.escapeGrant`): its `alt` of `escape` has no
   * escape cost on its face to show for it. Absent otherwise.
   */
  readonly escapeGranted?: true;
  /**
   * Present on a permanent that entered from a spell cast for an evoke cost a static ability gave it (`grantAlternativeCostToSpells`; `StackData.evokeGrant`): its `alt` of `evoke` has
   * no evoke cost on its face to show for it. Absent otherwise.
   */
  readonly evokeGranted?: true;
  /**
   * Present on a permanent that entered from a spell cast for a blitz cost a static ability gave it (`grantAlternativeCostToSpells` `blitz`; `StackData.blitzGrant`): its `alt` of
   * `blitz` has no blitz cost on its face to show for it. Absent otherwise.
   */
  readonly blitzGranted?: true;
  /**
   * Present on a permanent that entered from a spell cast for a madness cost a permanent gave its card (`StackData.madnessGrant`, CR 702.35a, 613.1f): its `alt` of `madness` has no
   * madness cost on its face to show for it. Absent otherwise.
   */
  readonly madnessGranted?: true;
  /**
   * Present on a permanent returned by an Unearth that a static ability gave its card in the graveyard (`grantUnearthToGraveyardCards`): its `alt` of `unearth` has no unearth keyword
   * on its face to show for it. Absent otherwise.
   */
  readonly unearthGranted?: true;
  /**
   * How many times the spell this permanent came from was kicked, when it was kicked with Multikicker (CR
   * 702.33c, D-110): "for each time it was kicked" reads it. Absent for a permanent that was not kicked
   * and for one that came from a spell kicked with plain Kicker (which has `kicked` and counts once).
   */
  readonly kicks?: number;
  /**
   * The X the spell this permanent came from had (CR 107.3m, Hylda group 3): "When this creature enters, draw X cards" reads it, though the value of X of the permanent
   * itself is 0. Present only when X was at least 1; absent for a permanent that was not cast, for one cast with X 0 and for a token (CR 107.3g).
   */
  readonly castX?: number;
  /**
   * The toughness of the creature sacrificed for the emerge cost of the spell this permanent came from (CR 702.119a, 608.2h: "if this creature's emerge cost was paid ... the sacrificed
   * creature's toughness"). Absent for a permanent that did not come from a spell cast for an emerge cost.
   */
  readonly emergeToughness?: number;
  /**
   * The colors of the mana spent to cast the spell this permanent came from (CR 400.7d, 601.2h: "unless {U} was spent to cast it" reads it), in the order W, U, B, R, G. Present only
   * when mana of at least one color was spent; absent for a permanent that was not cast, for one that came from a copy of a spell (CR 707.10) and for a token.
   */
  readonly castManaColors?: readonly Color[];
  /**
   * How much mana of each color was spent to cast the spell this permanent came from (CR 400.7d, 601.2h: Adamant, "if at least three red mana was spent to cast this spell, this creature enters with a
   * +1/+1 counter on it"). Present only when colored mana was spent; absent for a permanent that was not cast, for one that came from a copy of a spell (CR 707.10) and for a token.
   */
  readonly castManaByColor?: Readonly<Partial<Record<Color, number>>>;
  /** CR 400.7d, 601.2h (Jeleva): the amount of mana spent on the spell this permanent came from; absent when none was (also when it was not cast). */
  readonly castManaSpent?: number;
  /**
   * The opponent a spell's gift was promised to (CR 702.174a, D-135), kept by the permanent the spell became: "when it enters,
   * if its gift cost was paid, they draw a card" and "if the gift was promised" read it. Absent when no gift was promised.
   */
  readonly giftTo?: SeatId;
  /**
   * True for a permanent that came from a spell whose offspring cost was paid (CR 702.175a): "when this permanent enters, if its offspring cost was paid" reads it, from
   * last-known information once the permanent has left. Absent otherwise; a permanent that was not cast never has it.
   */
  /**
   * For a permanent that came from a spell cast with Convoke: the creatures that convoked it (CR 702.51c, 400.7d), as `StackData.convokedBy` of the spell had them, for "each creature that
   * convoked it" (Venerated Loxodon). Absent when none did and for every other object.
   */
  readonly convokedBy?: readonly ObjectId[];
  readonly offspringPaid?: true;
  /** True for a permanent from a spell whose caster revealed a card for its optional reveal cost or controlled a matching permanent as it was cast (`revealedOrControlledAsCast`). */
  readonly revealedOrControlled?: true;
  /** How many times the squad cost of the spell this permanent came from was paid (CR 702.157a); at least 1 when present. Absent for a permanent that was not cast with it. */
  readonly squads?: number;
  /**
   * True for a permanent that came from a spell whose offspring cost was paid when the cost was one a static ability gave the spell (`grantKeywordToSpells` of `offspring`;
   * `StackData.offspringGranted`): its face has no offspring ability, so the permanent has the trigger that makes the token itself (`rules/derive.ts`). Absent otherwise.
   */
  readonly offspringGranted?: true;
  /**
   * The zone the spell this permanent came from was cast from (CR 601.2a, 603.4: "When this creature enters, if you cast it, ..."): remembered by the permanent the spell
   * became. Absent for a permanent that was put onto the battlefield without being cast (and for one that came from a copy of a spell).
   */
  readonly castFrom?: Zone;
  /**
   * The cards this permanent exiled with a linked ability (CR 607.2a, D-139: "Imprint", "exiled with this creature"), in the order they
   * were exiled; `exile.linked` records them and the static `takeFromLinkedExile` reads them. A card that has left exile is a new object
   * (CR 400.7) and no longer one of them: readers keep only those still in exile. It is this object's own: gone when the permanent
   * leaves the battlefield. Absent when nothing was exiled with it.
   */
  readonly linkedExile?: readonly ObjectId[];
  /**
   * The cards exiled with this permanent's delve ability as it was cast (CR 702.66a, 607.2a: "a creature card with flying was exiled with this creature's delve ability"), in the order
   * they were exiled; a card that has left exile is a new object (CR 400.7) and no longer one of them, so readers keep only those still in exile. Its own, like `linkedExile`: gone when the
   * permanent leaves the battlefield (it is a new object then). Absent when nothing was exiled with Delve.
   */
  readonly delveExiled?: readonly ObjectId[];
  /**
   * The permanent (an Aura) an effect of which put this permanent onto the battlefield with `moveToZone.putWithSource` (CR 400.7, 303.4; Animate Dead: "enchant creature put onto the
   * battlefield with this Aura"): its object id as it was, read by `ObjectFilter.putWithSource` and the `putWithThis` reference, also after that permanent has left. It is this object's own: a
   * permanent that leaves and returns is a new object with none. Absent otherwise.
   */
  readonly putWith?: ObjectId;
  /**
   * The permanent or spell whose `assimilate` effect assimilated this permanent (CR 607.2a: "the Borg assimilated with this Saga"; assimilate is in no CR text this repository has): its object id as it was, read by the
   * `assimilatedWithThis` reference, also after that source has left. It is this object's own: a permanent that leaves and returns is a new object with none. Absent otherwise.
   */
  readonly assimilatedBy?: ObjectId;
  /**
   * The permanent whose ability created this token with `createToken.linked` (CR 607.2a, 400.7: "tokens created with it", Arcane Artisan): its object id as it was, read by the
   * `createdWithThis` reference, also after that permanent has left, or when the ability resolves after it left. It is this object's own. Absent otherwise.
   */
  readonly createdWith?: ObjectId;
  /**
   * Present on a card in exile that a Hideaway ability exiled face down (CR 702.75a, D-145): the permanent whose ability exiled it, whose
   * controller may look at it for as long as that permanent is still on the battlefield as the same object. The players who have been allowed to
   * look (the one who looked as it was exiled, each controller of the permanent) are in `lookers` and may go on looking until it leaves exile
   * (CR 406.3, `rules/hideaway-look.ts`). It is the exile object's own: a new object after any zone change (CR 400.7) has none. Absent otherwise.
   */
  readonly hideaway?: ObjectId;
  /**
   * Present (true) on a card an effect exiled face down (CR 406.3, 406.3a, D-187: "exile the top two cards of target opponent's library face down"):
   * it has no characteristics, and nobody but those in `lookers` may look at it (`getView`). It is the exile object's own: a new object after any zone
   * change (CR 400.7), including the one that casting it makes, has none (a card turns face up as it is cast or played, CR 406.3a). Absent otherwise.
   */
  readonly exiledFaceDown?: true;
  /** The players who may look at a card exiled face down (CR 406.3, D-187: "you may look at and play those cards"; Hideaway, `hideaway`), until it leaves exile. Absent when no one may. */
  readonly lookers?: readonly SeatId[];
  /**
   * Present on a card in exile that its owner foretold (CR 702.143a, D-128): the number of the turn in which it was
   * exiled face down. It may be cast for its foretell cost in a later turn ("after the current turn has ended"). A
   * foretold card is face down: only its owner may look at it (`getView`). It is the exile object's own: a new
   * object after any zone change (CR 400.7) has none. Absent otherwise.
   */
  readonly foretoldTurn?: number;
  /**
   * Present on a foretold card in exile that an effect gave a foretell cost (CR 702.143d: "That effect may give the card a foretell cost"): the foretell cost is the card's mana cost
   * with `reduce` generic mana taken off ("Its foretell cost is its mana cost reduced by {2}"). Kept as the reduction, not as symbols, so that it stays right for whichever card a
   * determinized sample puts in the slot. A card that prints a foretell cost has both: it may be cast for either (the cheaper is taken, `docs/ROADMAP.md`). It is the exile object's own
   * (CR 400.7). Absent otherwise.
   */
  readonly foretellGrant?: { readonly reduce: number };
  /**
   * Present on a card in a hand that its owner revealed as they drew it for a miracle ability a permanent gave it (`grantKeywordFromManaCost`, CR 702.94a, 603.11): the generic mana
   * its miracle cost is reduced by, noted as the card is revealed because the linked triggered ability exists independently of what gave it (CR 113.7a) and names that cost. Read only
   * as that ability resolves. It is the hand object's own: a new object after any zone change (CR 400.7) has none. Absent otherwise, and for a card that prints miracle.
   */
  readonly miracleGrant?: { readonly reduce: number; readonly cost?: readonly string[] };
  /**
   * A card in a hand that its owner plays with revealed: the card of a forecast ability they activated (CR 702.57b), until a step or phase that is not an upkeep step begins. It is the
   * hand object's own: a new object after any zone change (CR 400.7) has none.
   */
  readonly shownInHand?: true;
  /**
   * Present on a card in exile that its owner plotted (CR 702.170a-d): the number of the turn in which it became plotted. Its owner may cast it from exile without paying its mana cost
   * during their main phase while the stack is empty, in any turn after that one. The card is face up. It is the exile object's own: a new object after any zone change (CR 400.7)
   * has none. Absent otherwise.
   */
  readonly plottedTurn?: number;
  /**
   * Present on a card in exile that an effect exiled: the player who exiled it, the controller of that effect (CR 406.1, 608.2; "cards you exiled", Haldan, Avid Arcanist), who is not
   * the card's owner when the effect moved another player's card. It is the exile object's own: a new object after any zone change (CR 400.7) has none. Absent for a card put into exile
   * by a rule or a cost that sets none (state-based or replacement exile, an Adventure, foretell), and for a card that is not in exile.
   */
  readonly exiledBy?: SeatId;
  /**
   * Present (true) on a card in exile that resolved as an Adventure (CR 715.3d): its owner may cast
   * the card's normal face from there, but not as an Adventure again. Absent otherwise; it ends
   * with the object (CR 400.7), whatever zone the card goes to next.
   */
  readonly onAdventure?: true;
  /**
   * CR 722.3a (D-214): the permanent has the designation "prepared" (it has a prepare spell and "enters prepared" or an effect gave it). It goes with the permanent: a
   * permanent that leaves the battlefield is a new object and is not prepared (CR 400.7).
   */
  readonly prepared?: true;
  /** CR 722.3c (D-214): on a prepared permanent, the copy of its prepare spell that waits in exile for as long as it stays on the battlefield and prepared. Absent while it is phased out. */
  readonly prepareCopy?: ObjectId;
  /**
   * CR 722.3c (D-214): on the copy of a prepare spell in exile, the prepared permanent it was made for. Its controller may cast it (and the permanent loses the
   * designation as it is cast); it exists only while that permanent is on the battlefield and prepared (an exception to CR 704.5e).
   */
  readonly prepareOf?: ObjectId;
  /**
   * D-654 (CR 707.12, 704.5e, "Exile up to one target instant or sorcery card from your graveyard and copy it. You may cast the copy without paying its mana cost."): on the
   * copy of a card that an effect made in exile, `copyOf` is the card it copies. It exists to be cast during the resolution of that effect (CR 707.12: it is created in the zone the
   * card is in and cast while the effect resolves): once cast it is a copy of a spell on the stack; a copy that is not cast ceases to exist as the next state-based check
   * finds it in a zone that is not the stack or the battlefield (CR 704.5e).
   */
  readonly cardCopy?: true;
  /**
   * Present on a card in exile that resolved as an Adventure its controller did not own (D-187: a card taken from another player's library and
   * cast from exile): that controller, who may cast the card from exile (CR 715.3d: "its controller exiles it. For as long as that card remains
   * exiled, that player may play it"). Absent when the controller owns it, and then its owner may.
   */
  readonly adventureBy?: SeatId;
  /**
   * The timestamp (CR 613.7g) of the last time this permanent transformed, absent if it never did.
   * An ability put on the stack earlier cannot transform it again (CR 701.27f).
   */
  readonly transformedAt?: number;
  /**
   * What the controller chose as this permanent entered the battlefield (CR 614.12; D-100): "As this
   * enters, choose a creature type / a color". Public. It is the new object's own (CR 400.7): gone
   * when the permanent leaves the battlefield, and not copied (CR 707.2). Absent when nothing was chosen.
   */
  readonly chosen?: ChosenValues;
  /**
   * The player this permanent's controller chose "secretly" as it entered ("When this creature enters, secretly choose an opponent", `choosePlayer.secret`). Hidden: it is shown only to the
   * player who chose it (`by`) until it is revealed (`revealed`, the cost "Reveal the player you chose"), then to everyone; the sample an agent plays on does not hold it for another
   * seat (`determinize`). It is the new object's own (CR 400.7): gone when the permanent leaves the battlefield, and not copied (CR 707.2). Absent when nothing was chosen.
   */
  readonly secretChoice?: SecretChoice;
  /** The numbers already chosen for this permanent's "secretly choose a number that hasn't been chosen" (The Toymaker's Trap), revealed ones only. A new object has none (CR 400.7). */
  readonly numbersChosen?: readonly number[];
  /**
   * Present (true) on a permanent that chose haste instead of the counter as it entered, for an instance of riot (CR 702.136a, D-185): "If you
   * don't, it gains haste." `derive` gives it haste while this is set (`rules/derive-alt.ts`), so a later "loses all abilities" takes the haste
   * away as it does the haste of a dashed creature. It is the new object's own (CR 400.7) and is not copied (CR 707.2). Absent otherwise.
   */
  readonly riotHaste?: true;
}

/**
 * What made a permanent (or a spell on the stack) face down (D-308): `manifest` (CR 701.40a) or `cloak` (CR 701.58a: a manifest that also has ward {2}), `morph` (CR 702.37c: the card was cast face down for {3} with its morph ability;
 * it is turned face up for its morph cost). `disguise` (CR 702.168a: cast face down like a morph, with ward {2}). Megamorph is a morph. `mask` (Illusionary Mask): cast face down
 * without paying, and turned face up instead of assigning or dealing damage, being dealt damage or becoming tapped (`rules/masked.ts`).
 */
export type FaceDownBy =
  | 'manifest'
  | 'cloak'
  | 'morph'
  | 'disguise'
  | 'forestLand'
  | 'mask'
  | 'cyberman';

/** A player chosen secretly for a permanent (`GameObject.secretChoice`): who is chosen, who chose, and whether it was revealed since. */
export interface SecretChoice {
  /** The player chosen, a seat of the game. */
  readonly player: SeatId;
  /** The player who chose it (the controller of the permanent when it entered); only they know it until it is revealed. */
  readonly by: SeatId;
  /** The choice was revealed to every player. */
  readonly revealed?: true;
}

/** The choices made as a permanent entered (D-100). A face asks at most one question, so one field is set. */
export interface ChosenValues {
  /** A creature type of CR 205.3m, spelled as `CREATURE_TYPES` lists it. */
  readonly creatureType?: Subtype;
  /** Every creature type a resolving "each player chooses a creature type" chose (CR 101.4); `creatureType` is the last of them. */
  readonly creatureTypes?: readonly Subtype[];
  readonly color?: Color;
  /** The two colors "As this enters, choose two colors" chose (CR 105.1, 614.12a), in the order W, U, B, R, G. */
  readonly colors?: readonly [Color, Color];
  /** A card type of CR 205.2a that the engine models (`CARD_TYPES`): "choose a card type" (D-376, Serra's Emissary). */
  readonly cardType?: CardType;
  /** A planeswalker type of CR 205.3j, spelled as `PLANESWALKER_TYPES` lists it: "choose a planeswalker type" (Deification). */
  readonly planeswalkerType?: Subtype;
  /** A basic land type of CR 305.6 "As this enters, choose a basic land type" chose. */
  readonly basicLandType?: Subtype;
  /** The player "As this enters, choose a player" chose (CR 614.12a, 607.2d), a seat of the game. */
  readonly player?: SeatId;
  /** The two players "As this enters, choose two players" chose (Bitter Feud, CR 614.12a, 607.2d), two different seats, the lower first. */
  readonly players?: readonly [SeatId, SeatId];
  /** The opponent "As this enters, secretly choose an opponent" chose (Guardian Archon): carried to the entering permanent, which keeps it as `secretChoice` (never stored in `chosen`). */
  readonly secretOpponent?: SeatId;
  /** The opponent "This artifact enters under the control of an opponent of your choice" chose (Pendant of Prosperity, CR 614.12a, 110.2): the entering permanent's controller; never stored in `chosen`. */
  readonly controlOpponent?: SeatId;
  /** The card name "As this enters, choose a nonland card name" chose (CR 201.2): any non-empty text, as the engine has no list of every card. */
  readonly cardName?: string;
  /** The card names a permanent's abilities have chosen and kept (`chooseCardName.remember`, CR 607.2d). */
  readonly cardNames?: readonly string[];
  /** A name chosen from a list the card gives (D-151: "choose Khans or Dragons"). */
  readonly option?: string;
  /** What each player chose of the names the card gives ("each player chooses war or peace", CR 101.4, 614.12a, 607.2d), by seat. */
  readonly playerOptions?: Readonly<Record<SeatId, string>>;
  /** The life paid as it entered (CR 119.4, 614.12: "pay any amount of life"), a whole number from 0 to the controller's life total then. */
  readonly lifePaid?: number;
  /** The direction this permanent's ability last chose ("choose left or right", Mystic Barrier, CR 101.4): read by its `attackOnlyNearestChosen`. */
  readonly direction?: 'left' | 'right';
}

export interface TokenData {
  readonly characteristics: Characteristics;
  readonly abilities: readonly Ability[];
  /** The back face of a double-faced token (the Incubator, CR 111.10i): what `face` 1 reads. */
  readonly back?: {
    readonly characteristics: Characteristics;
    readonly abilities: readonly Ability[];
  };
  /** The two halves of a token that is a copy of a Room (CR 709.5, 709.5b): part of the copiable values, see `CopiableValues.doors`. Absent for every other token. */
  readonly doors?: readonly [DoorValues, DoorValues];
  /** The alternative half of a token that is a copy of a flip card (CR 710.1b, 707.2): part of the copiable values, see `CopiableValues.flip`. Absent for every other token. */
  readonly flip?: DoorValues;
  /**
   * The card whose prepare spell this token has, when it is a copy of a preparation card or of a token that has one (CR 722.2b: the existence and values of the
   * prepare spell are part of the copiable values, D-225). Absent for every other token.
   */
  readonly prepareOf?: CardId;
  /** True for a token that is a copy of a permanent or of a spell (CR 707.2, 707.10f): the view marks it as a copy. Absent for every other token. */
  readonly copy?: true;
}

/** A triggered ability of the AST (CR 603). */
export type TriggeredAbility = Extract<Ability, { kind: 'triggered' }>;

/** An activated ability of the AST (CR 602). */
export type ActivatedAbility = Extract<Ability, { kind: 'activated' }>;

/** The text an ability keeps on the stack (CR 113.7a, 602.2a, 603.3). */
export type StackAbility = TriggeredAbility | ActivatedAbility;

/** The mana spent to cast a spell (D-183): the total and, for each card type, how many of it came from a source with that type. */
export interface ManaSpent {
  readonly total: number;
  readonly fromTypes: Readonly<Record<string, number>>;
  /** The same for the subtypes of the sources ("for each mana from a Desert", CR 205.3i); left out when no source had one. */
  readonly fromSubtypes?: Readonly<Record<string, number>>;
  /** The sources whose mana was spent that have an ability asking about it ("mana produced by ~"); left out when there is none. */
  readonly fromSources?: readonly ObjectId[];
  /** How many of them came from a snow source (CR 107.4h, 106.3: "for each {S} spent to cast this spell"); left out when none did. */
  readonly snow?: number;
  /** Issue 310 (Converge, CR 105.1): the colors of the mana spent, of the five (colorless mana is no color), in the order W, U, B, R, G. */
  readonly colors?: readonly Color[];
  /** Desecrate Reality (CR 106.1, 601.2h): how many of the mana spent was colorless (generic mana paid with {C}); left out when none was. */
  readonly colorless?: number;
  /** Adamant (CR 106.1, 601.2h: "if at least three red mana was spent to cast this spell"): how many of the mana spent was of each of the five colors; a color with none is left out, and the field is left out when no colored mana was spent. */
  readonly byColor?: Readonly<Partial<Record<Color, number>>>;
  /** Each mana spent, with its color and whether a snow source made it: kept only for an activated ability with an {X} (Illusionary Mask reads it, `rules/masked-mana.ts`). */
  readonly units?: readonly { readonly color: Color | 'C'; readonly snow: boolean }[];
}

/** The exceptions to the copiable values of a copy of a spell (CR 707.9b; `copySpell.except`): its power and toughness, and creature types it has besides the ones it copies. */
export type CopySpellExcept = Extract<Effect, { kind: 'copySpell' }>['except'] & object;

/** The use of a once-each-turn permission to play or cast from the top of the library (`playFromLibraryTopOnceEachTurn`): its permanent and the token the use creates. */
export interface LibraryOnceUse {
  readonly source: ObjectId;
  readonly createsToken?: TokenPreset;
}

export interface StackData {
  readonly kind: 'spell' | 'ability';
  /**
   * For abilities: the object that is the source (it may have left the battlefield or the hand,
   * CR 113.7a), the index of the ability among its derived abilities, and the ability itself: it
   * exists on the stack independently of its source (CR 113.7a, 602.2a, 603.3) so its text is kept
   * here. Null for spells.
   */
  readonly source: ObjectId | null;
  readonly abilityIndex: number | null;
  readonly ability: StackAbility | null;
  /**
   * Set on an inherent ability of the monarch (CR 725.2, D-127) or of the Ring (CR 701.54c, D-196): it has no source (`source` is null), is
   * shown as "The monarch" or "The Ring" and carries the text of the rule. Absent for every other object.
   */
  readonly inherent?: InherentAbility;
  readonly chosenTargets: readonly ChosenTarget[];
  /**
   * Present once another player gained control of this spell (CR 112.2, 701.12b, Sudden Substitution): `default` is the player who put it on the stack (its controller by default, CR
   * 112.2, 110.2b), `effects` each change of its controller in timestamp order (CR 613.7). The stored `GameObject.controller` of the spell is the last of them, so every reader of
   * "who controls the spell" is right without a layer 2 effect on a stack object; only the permanent the spell becomes, the end of a control effect as a player leaves the game
   * (CR 800.4a, 800.4c) and Rebound (CR 702.88a) need the history. Written only by `rules/spell-control.ts`; absent for a spell that never changed hands.
   */
  readonly gainedControl?: {
    readonly default: SeatId;
    readonly effects: readonly { readonly seat: SeatId; readonly timestamp: number }[];
  };
  /**
   * The X announced as the spell was cast or the ability activated (CR 107.3a, 601.2b, D-103), which
   * `Amount` `x` reads and "enters with X counters" reads for the permanent the spell becomes (CR
   * 107.3m). Null when the spell or ability has no X to announce, or it was cast without paying its
   * mana cost (X is 0 then, CR 107.3b); an ability put on the stack by a trigger has none.
   */
  readonly x: number | null;
  /**
   * The modes chosen for a modal spell or ability (CR 700.2, D-114): indices into its `modes`, in printed
   * order (the order they run in). Empty for everything that is not modal.
   */
  readonly chosenModes: readonly number[];
  /** True when cast from the command zone: commander tax was paid (CR 903.8). */
  readonly castFromCommandZone: boolean;
  /** The zone the spell was cast from (CR 601.2a, D-206): "if this spell was cast from a graveyard". Absent for an ability and for a copy. */
  readonly castFrom?: Zone;
  /**
   * Present (true) on a spell cast at a time a sorcery could not have been cast (CR 307.1) whose own flash permission has the rider `sacrificeIfCastAtInstantSpeed` (Necromancy): the
   * permanent it becomes gets a delayed triggered ability, as the spell resolves, that has its controller sacrifice it at the beginning of the next cleanup step (CR 603.7, 514.3a).
   * Absent otherwise.
   */
  readonly sacrificeAtCleanup?: true;
  /**
   * Present on a spell cast at a time a sorcery could not have been cast whose own flash permission costs the tapping of permanents (`castAsThoughFlash.instantSpeedTap`, Tegwyll's
   * Scouring): those permanents are tapped as one of the costs of the cast (CR 601.2h). Absent otherwise.
   */
  readonly instantSpeedTap?: { readonly filter: ObjectFilter; readonly count: number };
  /**
   * Present on a spell cast at a time a sorcery could not have been cast whose own flash permission costs more mana (`castAsThoughFlash.instantSpeedMana`, Rout): paid with the
   * other costs of the cast (CR 601.2f). Absent otherwise.
   */
  readonly instantSpeedMana?: readonly Cost[];
  /**
   * The number an `asCast` amount of the spell's text worked out as the spell was cast (CR 601.2i: "the greatest power among creatures you controlled as you cast this spell"),
   * written when the spell becomes cast (`rules/cast-amount.ts`). Absent for a spell with no such amount, for an ability and for a spell put on the stack without being cast.
   */
  readonly castAmount?: number;
  /** True when a kicker cost was paid at least once (CR 702.33d). Always false for an ability. */
  readonly kicked: boolean;
  /**
   * How many times the multikicker cost was paid (CR 702.33c, D-110), at least 1 when present. Absent for
   * a spell that has no multikicker, and for one whose caster paid it no times (`kicked` is false then).
   */
  readonly kicks?: number;
  /**
   * Which kicker costs of a "Kicker [A] and/or [B]" were paid (CR 702.33b, 702.33f): 0 for the first, 1 for the second, in that order, at least one when present (`kicked` is
   * true then). Absent for a spell whose face has no `kickerAndOr`, and for one whose caster paid neither.
   */
  readonly kickers?: readonly number[];
  /**
   * How many times the replicate cost was paid (CR 702.56a, D-129), at least 1 when present. Absent for a spell that has
   * no replicate and for one whose caster paid it no times. A copy of the spell has it too (CR 707.10: the choices
   * made for the spell are copied), which makes no difference to it: only casting triggers Replicate.
   */
  readonly replicated?: number;
  /**
   * The cards spliced onto the spell as it was cast (CR 702.47a), in the order their text happens (CR 702.47b), at least one when present. They are `CardId`s because the cards stay in the
   * hand (or are discarded as a cost of the same spell) while the spell is on the stack. The text of each is added after the spell's own as it resolves (CR 702.47c, 612.10) and a copy of the
   * spell has it too (CR 707.10: a copy has the characteristics of the spell); the spell loses it when it leaves the stack (CR 702.47e), with the rest of this data.
   */
  readonly spliced?: readonly CardId[];
  /**
   * How many creatures were sacrificed for the casualty cost of the spell (CR 702.153a, 702.153b: one for each instance paid), at least 1 when present. Absent for a spell with no
   * casualty and for one whose caster sacrificed none. A copy of the spell has it too (CR 707.10), which makes no difference to it: only casting triggers Casualty.
   */
  readonly casualty?: number;
  /**
   * How many conspire costs were paid for the spell (CR 702.78a, 702.78b: two creatures tapped for each instance paid), at least 1 when present. Absent for a spell with no conspire and for
   * one whose caster paid none. A copy of the spell has it too (CR 707.10), which makes no difference to it: only casting triggers Conspire.
   */
  readonly conspired?: number;
  /** The generic mana paid as the optional additional cost of `payAnyManaForCounters` (CR 118.8, 601.2b), at least 1 when present. */
  readonly anyManaPaid?: number;
  /** How many times the squad cost was paid (CR 702.157a), at least 1 when present; the permanent the spell becomes remembers it (`GameObject.squads`). */
  readonly squads?: number;
  /**
   * True when the buyback cost was paid as the spell was cast (CR 702.27a, Galadriel group 3): the card returns to its owner's hand instead of the graveyard as the spell
   * resolves (`rules/stack.ts`). Absent for a spell with no buyback and for one whose caster did not pay it. A copy of the spell has it too (CR 707.10), which makes no
   * difference to it: a copy is not a card and ceases to exist.
   */
  readonly boughtBack?: true;
  /**
   * True when the offspring cost was paid as the spell was cast (CR 702.175a): the permanent the spell becomes remembers it (`GameObject.offspringPaid`) and its enters trigger
   * reads it. Absent for a spell with no offspring and for one whose caster did not pay it. A copy of the spell has it too (CR 707.10).
   */
  readonly offspringPaid?: true;
  /** True when the offspring cost paid was one a static ability gave the spell (`grantKeywordToSpells` of `offspring`, CR 702.175a, 613.1f), not one the face prints. Only with `offspringPaid`. */
  readonly offspringGranted?: true;
  /** True when the spell was cast by paying life equal to its mana value rather than its mana cost (`nextSpellPayLife`, CR 118.9, 202.3e). */
  readonly lifeForMana?: true;
  /** True when the spell was cast for {2} rather than its mana cost, as a card airbent into exile (CR 701.65a). */
  readonly airbend?: true;
  /** The energy counters paid when the spell was cast by paying energy rather than its mana cost, which a static ability of a permanent allowed (`grantEnergyAlternative`, issue 105, CR 118.9, 107.14). */
  readonly energyGrant?: number;
  /** The mana paid rather than the mana cost, which a static ability of a permanent allowed (`grantManaAlternative`, CR 118.9): kept on the spell, so it stays when the permanent leaves. */
  readonly manaGrant?: readonly string[];
  /** True when the caster controlled a permanent matching the filter of the face's optional reveal cost as the spell became cast (CR 601.2i; `revealedOrControlledAsCast`). */
  readonly controlledAsCast?: true;
  /** The permanent whose "once each turn" alternative cost the spell was cast for (`grantEnergyAlternative` with `oncePerTurn`), recorded in the turn log as the spell is cast. */
  readonly energyGrantOnce?: ObjectId;
  /**
   * The permanent whose "once during each of your turns, you may cast ..." permission the spell was cast with (`castOnceEachTurn`, CR 118.9, 601.2b), recorded in the turn log as the
   * spell becomes cast. With it the spell's X is 0 (CR 107.3b).
   */
  readonly castOnce?: ObjectId;
  /** The once-each-turn permission to cast from the top of the library the spell uses (The Fourth Doctor), recorded as the spell becomes cast. */
  readonly libraryOnce?: LibraryOnceUse;
  /**
   * The opponent the caster promised a gift to as the spell was cast (CR 702.174a, 702.174k, D-135): "the chosen player". Absent
   * when the spell has no gift or the gift was not promised. A copy of the spell has it too (CR 707.10), which makes no
   * difference to it: the gift happens as the spell resolves, once, for the spell that was cast.
   */
  readonly giftTo?: SeatId;
  /**
   * The option of the face's additional cost choice the caster picked as the spell was cast (`CardFace.additionalCostChoice`, CR 118.8, 601.2b, D-181):
   * 0 the first ("sacrifice an artifact or creature"), 1 the second ("pay {4}"). Absent when the face has no such choice.
   */
  readonly costOption?: number;
  /**
   * The creature the caster tapped to reduce a harmonize cost (CR 702.180a, 702.180b), or null when they chose none: its power in generic mana is taken off the
   * total cost. Absent until the choice is made, and for a spell not cast for its harmonize cost.
   */
  readonly harmonizeTap?: ObjectId | null;
  /**
   * The permanent chosen to be sacrificed for an emerge cost (CR 702.119a, 702.119c), chosen as the cost is announced: its mana value in generic mana is taken off the total
   * cost, and it is the permanent sacrificed as the cost is paid (CR 601.2h). Absent until the choice is made, and for a spell not cast for an emerge cost.
   */
  readonly emergeSacrifice?: ObjectId;
  /** The toughness of the creature sacrificed for the emerge cost, as it last was on the battlefield (CR 702.119a, 608.2h: Adipose Offspring). Absent until it is sacrificed. */
  readonly emergeToughness?: number;
  /** The permanent chosen to be sacrificed for the offering of the spell (CR 702.48a, 702.48b): its mana cost is taken off the total cost and it is sacrificed as the cost is paid. Absent until chosen, and when none is. */
  readonly offeringSacrifice?: ObjectId;
  /**
   * True when cast from the graveyard by paying its flashback cost (CR 702.34a): the spell is
   * exiled instead of going anywhere else when it leaves the stack. Always false for an ability.
   */
  readonly flashback: boolean;
  /**
   * True when a half with Aftermath was cast from a graveyard (CR 702.127a): "If this spell was cast from a graveyard, exile it instead of putting it anywhere else any time it would
   * leave the stack." Applied in the zone-change pipeline (`rules/zones.ts`), so resolving, being countered and fizzling are all covered. Absent otherwise, and for an ability.
   */
  readonly aftermath?: true;
  /**
   * The escape cost a card was cast for when an effect gave it escape (`gainEscape`, CR 702.138a): the cost and the number of other cards exiled, kept on the spell because the card
   * is a new object on the stack (CR 400.7) that the effect did not name. Absent for a card with a printed escape cost and for every other spell.
   */
  readonly escapeGrant?: { readonly cost: readonly Cost[]; readonly exile: number };
  /**
   * The flashback cost a card was cast for when an effect named one (`gainFlashbackToTarget` with `cost`, CR 702.34a), kept on the spell because the card is a new object on the
   * stack (CR 400.7). Absent for every other spell.
   */
  readonly flashbackGrant?: readonly Cost[];
  /**
   * The miracle cost a card was cast for when a permanent gave it miracle (`grantKeywordFromManaCost`, CR 702.94a): the generic mana its mana cost is reduced by, kept on the spell
   * because the card is a new object on the stack (CR 400.7). Absent for a card with a printed miracle cost and for every other spell.
   */
  readonly miracleGrant?: { readonly reduce: number; readonly cost?: readonly string[] };
  /**
   * The foretell cost a card was cast for when an effect gave it one as it became foretold (`becomeForetold`, CR 702.143d): kept on the spell because the card is a new object
   * on the stack (CR 400.7). Absent for a card with a printed foretell cost only and for every other spell.
   */
  readonly foretellGrant?: { readonly reduce: number };
  /**
   * Present on a spell cast for its madness cost when a permanent gave the card madness (`grantKeywordFromManaCost`, CR 702.35a): the cost is the card's mana cost, which the card lists no
   * madness cost for. Absent for a card with a printed madness cost and for every other spell.
   */
  readonly madnessGrant?: true;
  /**
   * The evoke cost a card was cast for when a static ability gave its spell evoke as it was cast (`grantAlternativeCostToSpells`, CR 702.74a, 118.9): kept on the spell, so the permanent
   * it becomes has the evoke sacrifice trigger even when the permanent that gave the cost has left the battlefield before the spell resolves. A copy of the spell has none (CR 707.10).
   * Absent for a card with a printed evoke cost and for every other spell.
   */
  readonly evokeGrant?: { readonly cost: readonly Cost[] };
  /**
   * True when a card was cast for a blitz cost a static ability gave its spell as it was cast (`grantAlternativeCostToSpells` `blitz`, CR 702.152a, 118.9): the cost is the card's mana cost,
   * which the card lists no blitz cost for. Kept on the spell so the permanent still has the blitzed permanent's abilities when the permanent that gave the cost has left. Absent for a
   * card with a printed blitz cost and for every other spell.
   */
  readonly blitzGrant?: true;
  /**
   * True when cast from the graveyard by its retrace ability (CR 702.81a, D-667): the mana cost was paid and a land card was discarded as an additional cost. The spell goes to the
   * graveyard as any spell does when it leaves the stack. Absent otherwise, and for an ability.
   */
  readonly retrace?: true;
  /**
   * True when cast from the graveyard by its jump-start ability (CR 702.133a): the mana cost was paid and a card was discarded as an additional cost. The spell is exiled instead of going
   * anywhere else when it leaves the stack (`rules/zones.ts`). Absent otherwise, and for an ability.
   */
  readonly jumpStart?: true;
  /**
   * True when cast without paying its mana cost (CR 118.9, D-095): the `free` alternative cost.
   * Absent otherwise, and for an ability.
   */
  readonly free?: true;
  /**
   * The mana the spell was cast for rather than its mana cost (CR 118.9, 601.2f: "You may cast the copy by paying {3} rather than paying its mana cost"), with `free`. Absent otherwise.
   */
  readonly payInstead?: readonly Cost[];
  /**
   * True when the spell was cast as the effect of its suspend ability (CR 702.62a, D-128): if it is a creature spell
   * the permanent it becomes has haste (`GameObject.alt` `suspend`). Absent otherwise, and for an ability.
   */
  readonly suspended?: true;
  /**
   * The mana spent to cast the spell (CR 601.2h, D-183): how many in all, and how many came from a source with each card type (a source with two
   * types counts for each, an artifact creature for artifact and for creature). "The amount of mana spent to cast it" and "for each mana from an
   * artifact source spent to cast it" read it. Mana that paid the activation cost of a mana ability, life paid for Phyrexian mana and what
   * Convoke, Improvise or Delve paid instead of mana are not counted. Written as the cost is paid; absent for a spell that was cast for no mana
   * (cast without paying its mana cost, a cost of {0}) and for a copy of a spell (CR 707.10: a copy is not cast), and for an ability.
   */
  readonly manaSpent?: ManaSpent;
  /** The permanent whose `castFromTopOfLibrary` permission the spell was cast from the top of the library with (CR 601.3, Galea: "when you cast an Equipment spell this way"), kept for the `spellCast` event. Absent otherwise. */
  readonly viaLibrary?: ObjectId;
  /**
   * The keywords the spell gained while it was on the stack (`spellGainsKeyword`, "it gains sunburst" or "it gains bloodthirst 3", CR 702.44d, 702.54a), one entry for each time one was gained: the permanent the spell
   * becomes reads them as it enters (`rules/enters-keywords.ts`); Rebound is read as the spell resolves (`rules/rebound.ts`). Absent when none, and for an ability.
   */
  readonly gainedKeywords?: readonly Extract<
    Keyword,
    { readonly kind: 'sunburst' | 'bloodthirst' | 'rebound' }
  >[];
  /**
   * The life paid for the Phyrexian mana symbols of the spell's mana cost (CR 107.4f, 601.2h; 2 life for each symbol), written as the cost is paid: Compleated (CR 702.150a) reads it
   * as the permanent enters. Absent when no Phyrexian symbol was paid with life, and for an ability.
   */
  readonly phyrexianLifePaid?: number;
  /**
   * True when mana that carries a haste rider was spent on the spell (D-151: "If that mana is spent on a Dragon creature spell, it gains haste until
   * end of turn"), or when an effect that let the spell be cast says it gains haste until end of turn (Thundermane Dragon): the permanent the spell
   * becomes has haste until the end of that turn. Absent otherwise, and for an ability.
   */
  readonly hasteUntilEnd?: true;
  /**
   * True when the spell "can't be countered" because of what was done as it was cast (CR 101.2, 701.6a): mana that carries an `uncounterable` rider was spent on it (Delighted Halfling,
   * Cavern of Souls) or it was the spell a `nextSpellModifier` with `uncounterable` named (Mistrise Village). Read by `canBeCountered`. Absent otherwise, and for an ability.
   */
  readonly uncounterable?: true;
  /**
   * How many mana with a `counters` rider were spent on the spell (issue 241, Opal Palace): the commander it becomes enters with that many times its casts from the command zone
   * (CR 903.8) more +1/+1 counters (`rules/zones.ts`). Absent when none, and for an ability.
   */
  readonly commanderCastCounters?: number;
  /** The additional +1/+1 counters the permanent this spell becomes enters with from mana with a fixed `counters` rider spent on it (Biophagus, CR 122.6). Absent when none, and for an ability. */
  readonly manaRiderCounters?: number;
  /**
   * The counters the permanent this spell becomes enters with, from `nextSpellModifier` effects used up as the spell was cast (Yuna, Grand Summoner: "that creature enters with two additional +1/+1
   * counters on it", CR 614.1c, 122.6). Absent when none.
   */
  readonly entersWithCounters?: Readonly<Record<string, number>>;
  /** The permanent whose `playFromLinkedExile` permission this spell was cast with (Share the Spoils, CR 607.2a), kept for the `spellCast` event ("when they do"). */
  readonly viaLinkedExile?: ObjectId;
  /**
   * Dawnhand Dissident (CR 601.2b, 118.8, 122.1): the counters of any kind this spell, cast with a `playFromLinkedExile` permission that asks for them, removes from among the permanents
   * `among` matches that the caster controls as an additional cost; paid as the spell is cast (`rules/cast-remove-counters.ts`).
   */
  readonly linkedExileRemoveCounters?: { readonly count: number; readonly among: ObjectFilter };
  /** Dawnhand Dissident: the counters of `linkedExileRemoveCounters` have been removed (CR 601.2h). */
  readonly linkedExileCountersPaid?: true;
  /**
   * A spell cast from the graveyard with the permission of a permanent (`playFromGraveyardOnceEachTurn`, D-232): that permanent, and what the permanent the spell becomes
   * does or has because of it (enters tapped; gains an ability). Applied as the spell enters the battlefield (`rules/zones.ts`).
   */
  readonly graveyardPlay?: {
    readonly source: ObjectId;
    readonly entersTapped?: true;
    readonly gains?: Ability;
    /** The permanent is exiled if it would leave the battlefield (The Eighth Doctor). */
    readonly exileIfLeaves?: true;
    /** The permanent type this use of a `playFromGraveyardEachType` permission was counted as. */
    readonly slot?: CardType | 'spell';
    /** Issue 102 (Kotis): the other cards of the graveyard exiled as an additional cost of this spell. */
    readonly exileOthers?: number;
    /** Exploration Broodship: the permanent sacrificed as an additional cost of this spell (CR 601.2b). */
    readonly sacrifice?: ObjectFilter;
    /** Kess, Dissident Mage (CR 614.1a): the spell is exiled instead of going to a graveyard (read like `StackData.exileInstead`). */
    readonly exileInstead?: true;
  };
  /**
   * The named alternative cost the spell was cast for (D-121): `overload` (CR 702.96a: its text has
   * "each" where it said "target", so it has no targets). Absent for a spell cast without one, for the
   * `free` and `flashback` alternatives (they have their own fields) and for an ability.
   */
  readonly alt?: NamedAlternativeKind;
  /**
   * True when an effect lets mana of any type be spent to cast this spell (D-351, CR 609.4b: "mana of any type can be spent to cast that spell"): any mana pays any
   * mana symbol of its cost, colored or colorless. A spend restriction of the mana itself and the snow of {S} still apply. Absent otherwise, and for an ability.
   */
  readonly anyManaType?: true;
  /**
   * True when an effect lets mana be spent as though it were mana of any color to cast this spell (issue 144, CR 609.4b: "you may spend mana as though it were mana of any color to cast
   * that spell"): a mana of a color pays any colored symbol of its cost; colorless mana still pays only generic mana and {C}. Absent otherwise, and for an ability.
   */
  readonly anyManaColor?: true;
  /**
   * The generic mana the cost of this spell goes down by because of the permission it was cast with (Urianger Augurelt, "Spells you cast this way cost {2} less to cast", CR 601.2f):
   * written as the spell is cast from exile (`rules/cast.ts`), read where its cost is determined. Absent otherwise, and for an ability.
   */
  readonly lessGeneric?: number;
  /**
   * True when an effect says "If that spell would be put into a graveyard, exile it instead" (D-352, CR 614.1a): when this spell would leave the stack for a graveyard
   * (it resolved, was countered, fizzled) the card is put into exile instead. It belongs to the spell, not to a permanent: it ends when the card becomes another object
   * (CR 400.7). Absent otherwise, and for an ability.
   */
  readonly exileInstead?: true;
  /**
   * "If you cast a creature spell this way, it gains haste and \"At the beginning of the end step, sacrifice this creature.\"" (`castFree.creatureGains`, Strago and Relm, CR 608.2g,
   * 613.1f): the abilities the permanent this creature spell becomes has, as a layer 6 effect that lasts while it stays on the battlefield (`rules/zones.ts`). It belongs to the spell and
   * ends when the card becomes another object (CR 400.7). Absent otherwise, and for an ability.
   */
  readonly creatureGains?: readonly Ability[];
  /** Nalfeshnee (CR 707.10f, 613.1f): a copy of a spell that carries abilities its permanent has (`copySpell.permanentGains`), or a spell that gained a triggered ability as it was cast (`spellGainsAbility`, Galea), whatever the permanent's types. */
  readonly permanentGains?: readonly Ability[];
  /** Donal, Herald of Wings (CR 707.9b, 707.10f): the exceptions to the copiable values of a copy of a spell (`copySpell.except`); part of the values of the token it becomes. */
  readonly copyExcept?: CopySpellExcept;
  /**
   * True when an effect says "If that spell would be put into a graveyard, put it on the bottom of its owner's library instead" (Lorehold group 2, CR 614.1a): when this spell would
   * leave the stack for a graveyard (it resolved, was countered, fizzled) the card goes to the bottom of its owner's library instead. It belongs to the spell, not to a permanent: it ends
   * when the card becomes another object (CR 400.7). Absent otherwise, and for an ability.
   */
  readonly bottomInstead?: true;
  /**
   * "Exile that card instead of putting it into your graveyard as it resolves. If you do, return it to your hand at the beginning of the next end step" (D-439,
   * CR 614.1a, 608.2n, 603.7): set on a spell by the effect `exileOnResolve`. When this instant or sorcery resolves and would be put into its owner's graveyard it is exiled instead, and
   * a delayed triggered ability of `by` (with `source` as its source) returns the card to its owner's hand at the beginning of the next end step. A spell that does not resolve is not
   * changed. It ends when the card becomes another object (CR 400.7). Absent otherwise, and for an ability.
   */
  readonly exileOnResolve?: {
    readonly by: SeatId;
    readonly source: ObjectId;
    /** Issue 121 (Forger's Foundry): the card is remembered as exiled with `source` and not returned to the hand. */
    readonly linked?: true;
  };
  /**
   * "Exile this spell with three time counters on it" (D-651, CR 608.2n, 122.1, 702.62b): set on a spell by the effect `exileSpellWithTimeCounters`: the number of time counters. When this
   * instant or sorcery card finishes resolving it is exiled with that many time counters on it, not put into a graveyard. A spell that is countered or fizzles is not changed, and a copy
   * (not a card) ceases to exist. It ends when the card becomes another object (CR 400.7). Absent otherwise, and for an ability.
   */
  readonly exileWithTimeCounters?: number;
  /** The kind of the counters of `exileWithTimeCounters` when it is not time (All Hallow's Eve: scream). */
  readonly exileCounter?: string;
  /**
   * "Return ~ to its owner's hand" (Haunting Imitation, CR 608.2n, 400.3): set on a spell by the effect `returnThisSpellToHand`. When this instant or sorcery card finishes resolving it goes to
   * its owner's hand, not into a graveyard. A spell that is countered or fizzles is not changed, and a copy (not a card) ceases to exist. Absent otherwise, and for an ability.
   */
  readonly returnsToHand?: true;
  /**
   * True when the spell was cast as the effect of a resolving ability allows (CR 608.2g, Cascade, D-120), which
   * lets any card be cast without paying its mana cost, not only a card with that alternative cost of its own, or by the permission of an effect that lets a card in exile
   * be cast without paying it (`mayCastEachType`). Also (Lorehold group 2) a card in exile cast for no mana cost because an effect gave a permission to ("You may cast that card
   * this turn without paying its mana cost", `mayCast.free`). Absent otherwise, and for an ability.
   */
  readonly byEffect?: true;
  /**
   * For a spell that was cast (CR 601.2i, D-129): how many spells had been cast this turn, by every player, before
   * it (CR 702.40a: Storm copies it once for each of them). Fixed as the spell is cast: spells cast in response do
   * not change it. Absent for a copy of a spell (it is not cast) and for an ability.
   */
  readonly spellsCastBefore?: number;
  /**
   * For a triggered ability that reads the object whose event caused it (`triggerSubject`, for
   * example Ward's targeting spell): that object, as the ability was put on the stack. Absent for
   * every other object on the stack.
   */
  readonly triggerSubject?: ObjectId;
  /**
   * For a triggered ability that reads the player its event is about (`triggerPlayer`, D-133) or the damage that caused
   * it (`triggerDamage`): that player and that amount, as the ability was put on the stack. Absent for every other object.
   */
  readonly triggerPlayer?: SeatId;
  readonly triggerDamage?: number;
  /** For a `damageBatch` ability to opponents that reads `triggerDamagedPlayers`: the opponents dealt damage, as the ability was put on the stack. */
  readonly triggerDamaged?: readonly SeatId[];
  /** The target count read by a cast trigger (D-574). */
  readonly triggerTargetCount?: number;
  /** For a triggered ability that reads `attackersAttackedYou` (D-149): the players its attack event was declared at. */
  readonly triggerAttacked?: readonly SeatId[];
  /** For an `attackBatch` triggered ability: the creatures its attack event declared as attackers (`attackersGreatestPower`). */
  readonly triggerAttackers?: readonly ObjectId[];
  /** For a triggered ability that reads `attackersAtYouAtLeast` (D-643): who each creature of its attack event was declared attacking, a player or the controller of a planeswalker. */
  readonly triggerAttackedAt?: readonly SeatId[];
  /** For a `dealsCombatDamage` ability to a creature that reads `damagedExcessThisTurn`: the creature its combat damage was dealt to, by the id it had then. */
  readonly triggerDamagedObject?: ObjectId;
  /**
   * For an activated ability whose cost sacrificed permanents (D-133): the ids they had on the battlefield, which the
   * `sacrificedCost` reference reads (from last-known information: they are gone). For a spell whose additional cost sacrificed any number of permanents
   * (D-491): the ids they had, which the amount and the condition `sacrificedAsCost` count (absent when none was). Absent for every other object.
   */
  readonly sacrificedAsCost?: readonly ObjectId[];
  /**
   * For an activated ability whose cost paid life (CR 118.3, 119.4, 602.2b): how much, which the `activatesAbility` trigger's `lifePaidAsCost` and its "that much" (`triggerDamage`) read.
   * Absent when no life was paid. Life paid for the mana of a mana ability is no cost of this ability.
   */
  readonly lifePaidAsCost?: number;
  /**
   * For a loyalty ability whose total cost removed loyalty counters (CR 606.4, 606.5, 107.3a): how many, which the `activatesAbility` trigger's `loyaltyRemovedAsCost` reads. Absent when the cost
   * removed none ([+N], [0], [-X] with X = 0).
   */
  readonly loyaltyRemovedAsCost?: number;
  /**
   * For an activated ability whose cost discarded cards from the hand (CR 602.2b, 701.9a): the ids the cards have after the discard (in the graveyard, or in exile for madness), which
   * the condition `discardedAsCostMatches` reads (from last-known information once they have moved on, CR 113.7a). Absent for every other object.
   */
  readonly discardedAsCost?: readonly ObjectId[];
  /**
   * For an activated ability whose cost returned permanents to their owners' hands (CR 118.3, 602.2b): the ids they had on the battlefield, which the condition `returnedAsCostMatches`
   * reads from last-known information (CR 113.7a). Absent for every other object.
   */
  readonly returnedAsCost?: readonly ObjectId[];
  /**
   * For a spell cast with Convoke (CR 702.51a): the creatures the caster tapped to help pay for it, in the order chosen, which the `convokers` reference reads ("each creature that
   * convoked this spell"). Absent when no creature was tapped for it, and for every other object.
   */
  readonly convokedBy?: readonly ObjectId[];
  /**
   * For an activated ability whose cost tapped permanents (`tapPermanents`, CR 702.184a): the power the tapped creatures had as they were tapped, added up, which the amount
   * `tappedAsCostPower` reads when the ability resolves (CR 608.2h). Absent for every other object.
   */
  readonly tappedPowerAsCost?: number;
  /**
   * For an activated ability whose cost removed all the counters of a kind from its source (`removeAllCounters`, Geometric Nexus; CR 602.2b): how many it removed, which the amount
   * `countersRemovedAsCost` reads when the ability resolves (CR 608.2h). Absent for every other object.
   */
  readonly countersRemovedAsCost?: number;
  /**
   * For an activated ability whose cost rolled a die (`rollDie`, Clay Golem; CR 706.2, 602.2b): its result, which the amount and the condition `dieResult` read when the ability
   * resolves (CR 608.2h). Absent for every other object.
   */
  readonly dieRolledAsCost?: number;
  /**
   * For an activated ability whose cost exiled cards from the graveyard (`exileFromGraveyard`, D-232): the cards as they are in exile now (new objects, CR 400.7), in the order
   * chosen, which `splitCostExiled` reads. Absent for every other object.
   */
  readonly exiledAsCost?: readonly ObjectId[];
  /** Invigorate (CR 118.9): the opponent the caster named to gain life as part of the cost. */
  readonly costOpponent?: SeatId;
  /**
   * For a spell cast for its escape cost (CR 702.138a), or whose additional cost exiled graveyard cards that it links (Redemptor Dreadnought, CR 607.2a): the cards the cost exiled, as they
   * are in exile (new objects, CR 400.7). The permanent the spell becomes has them as its `linkedExile` ("cards exiled with this creature").
   */
  readonly escapeExiled?: readonly ObjectId[];
  /**
   * For a spell cast with Delve (CR 702.66a): the cards the caster exiled from their graveyard to pay for it, as they are in exile (new objects, CR 400.7), in the order chosen. The permanent
   * the spell becomes has them as its `delveExiled` ("exiled with this creature's delve ability", CR 607.2a). Absent for a spell that exiled nothing with Delve.
   */
  readonly delveExiled?: readonly ObjectId[];
  /**
   * For a spell whose additional cost revealed a card of the hand (`Cost` `behold` with `handOnly`, Calamity of the Titans; CR 701.20a, 608.2h): the mana value and power of the card as it
   * was revealed, which the amount `revealedCard` reads as the spell resolves. Absent for every other object.
   */
  readonly revealedCard?: { readonly manaValue: number; readonly power: number };
  /**
   * For an activated ability whose cost returned an attacking creature to its owner's hand (Ninjutsu, CR 702.49a, UNVERIFIED rule text): what that creature was attacking as it left
   * combat (the attacked player, planeswalker or battle, and the defending player of a permanent), which `enterAttacking.asReturned` reads. Also for a spell cast for its sneak cost
   * (CR 702.190b): the permanent it becomes attacks the same. Absent for every other object.
   */
  readonly returnedAttack?: Pick<AttackerState, 'target' | 'defender' | 'targetGone'>;
  /**
   * For a spell cast with the optional blight of its additional cost paid (CR 118.8, 701.68a): true, which the condition `additionalCostPaid` reads (from last-known information once the
   * spell has left the stack). Absent when it was not paid and for every other object.
   */
  readonly blighted?: true;
  /** CR 702.166b: the spell was bargained: a permanent was sacrificed for its bargain cost. */
  readonly bargained?: true;
  /** For a spell cast with the optional behold of its additional cost paid (CR 701.4, 118.8, Dispelling Exhale): true, which the condition `additionalCostPaid` reads. Absent otherwise. */
  readonly beheld?: true;
  /** For a spell cast with the optional waterbend of its additional cost paid (CR 118.8): true, which the condition `additionalCostPaid` reads and the cost of the spell counts. Absent otherwise. */
  readonly waterbent?: true;
  /**
   * The optional life payments of `payLifeColorReduction` abilities the caster made for this spell (CR 118.8, 118.8b, 601.2b): for each permanent whose additional cost was paid, the life
   * paid and the colors its reduction takes off (CR 601.2f, `rules/cast-life-reduction.ts`). Kept on the spell, so the total cost reads them once the permanent has gone. Absent before the
   * questions are asked, then possibly empty.
   */
  readonly lifeReductions?: readonly LifeColorReduction[];
  /**
   * For a spell cast with the optional "remove any number of counters ... costs {2} less for each counter removed this way" of its additional cost (CR 118.8, 601.2f): how many counters the caster
   * announced and removed, possibly 0 once the question was asked. The cost of the spell counts it (`rules/cast-cost.ts`). Absent before the question is asked and for a spell with no such cost.
   */
  readonly countersRemoved?: number;
  /** For a spell cast with the optional collect evidence of its additional cost paid (CR 701.59a, 701.59c): true, which the condition `additionalCostPaid` reads ("if evidence was collected"). Absent otherwise. */
  readonly evidenced?: true;
  /**
   * For a reflexive triggered ability (CR 603.12, D-177): the ids of the permanents the resolution that created it had sacrificed, which the
   * `sacrificed` reference reads (from last-known information: they are gone). Absent for every other object.
   */
  readonly sacrificedBefore?: readonly ObjectId[];
  /** For a reflexive ability (D-231): what the resolution that created it had counted (`PendingTrigger.thisWayBefore`). */
  readonly thisWayBefore?: ThisWayCounts;
  /** For a reflexive ability with `carriesMoved` (issue 89): the objects the resolution that created it had made or moved, which `moved` names in it (`StackData.movedBefore`). */
  readonly movedBefore?: readonly ObjectId[];
  /** For a reflexive ability with `carriesMovedFrom` (Yannik): the ids the objects the resolution that created it moved had before they moved, which `movedFrom` names in it as they last existed. */
  readonly movedFromBefore?: readonly ObjectId[];
  /** For a `leftGraveyard` ability (D-232): the cards that left the graveyard, as the objects they are now (`PendingTrigger.cards`). */
  readonly triggerCards?: readonly ObjectId[];
  /** For a `votingFinished` ability (CR 701.38a): who voted for what in the vote that finished (the `votesRevealed` event), read by the amounts, selectors and `chooseObjects.perVote` that read a vote. */
  readonly triggerVotes?: readonly VoteCast[];
  /**
   * For a chapter ability of a Saga on the stack (CR 714.2): the chapter number that was reached,
   * so "Chapter II" can be shown even for an ability that covers several (CR 714.2c). Absent for
   * every other object on the stack.
   */
  readonly chapter?: number;
}

export type { ChosenTarget } from './chosen';

export interface SeatState {
  readonly id: SeatId;
  readonly life: number;
  readonly poison: number;
  readonly library: readonly ObjectId[];
  readonly hand: readonly ObjectId[];
  readonly graveyard: readonly ObjectId[];
  readonly command: readonly ObjectId[];
  readonly manaPool: readonly ManaObject[];
  readonly landsPlayedThisTurn: number;
  /**
   * How many cards this player has drawn this turn (CR 121.1), whoever's turn it is: reset as each turn
   * begins. A draw replaced by the command zone (CR 903.9b) is not counted. Read by the `drawn` trigger's
   * `nth` (D-111).
   */
  readonly cardsDrawnThisTurn: number;
  /**
   * How much life this player has lost this turn (CR 119.3), whoever's turn it is: combat and other damage,
   * life-loss effects and life paid (CR 119.4). Reset as each turn begins (`rules/flow.ts`). Written only by
   * `loseLifeBy` (`state/ops.ts`); read by Spectacle ("if an opponent lost life this turn", CR 702.137a, D-124).
   */
  readonly lifeLostThisTurn: number;
  /**
   * How many spells this player has cast this turn (CR 601.2i), whoever's turn it is: reset as each turn begins. A
   * copy of a spell is not cast and is not counted (CR 707.10). Storm (CR 702.40a) counts these over all players
   * (D-129).
   */
  readonly spellsCastThisTurn: number;
  /**
   * How many turns this player has had, the current one included when it is theirs (CR 500.1; D-149): raised as each of their
   * turns begins. "During your first, second, or third turns of the game" reads it (`ownTurnNumber`).
   */
  readonly turnsTaken: number;
  /** True once the seat tried to draw from an empty library since SBAs were last checked. */
  readonly drewFromEmptyLibrary: boolean;
  readonly mulligans: number;
  /** Timestamp at which this seat's most recent turn began (CR 302.6). */
  readonly turnStartTimestamp: number;
  /**
   * The value `turnStartTimestamp` had before this seat's current turn began (0 before its first turn). "Since the
   * beginning of your last upkeep" (CR 702.30a, Echo, D-127) is read as "after this timestamp": the upkeep of a
   * turn begins right after the turn does and no one can act in between (CR 502.4).
   */
  readonly previousTurnStartTimestamp: number;
  /**
   * CR 614.10 ("You skip your next two turns"): how many of the turns this player would next begin are still to be skipped (absent when none). `rules/skip-turns.ts` counts one off
   * each time the turn order reaches this player, an extra turn included.
   */
  readonly turnsToSkip?: number;
  /** CR 614.10, 614.10a: how many untap steps this player would next begin are still to be skipped (absent when none); `rules/skip-turns.ts` counts one off as the step is about to begin. */
  readonly untapStepsToSkip?: number;
  /** Pollen Lullaby (CR 502.3): the creatures this player controls don't untap during their next untap step; removed as that step has run. */
  readonly creaturesHeld?: true;
  readonly hasLost: boolean;
  /**
   * The companion this player revealed before the game (CR 103.2b, 702.139): `definition` indexes `GameState.definitions`, and the card is
   * outside the game (no object, in no zone, none of the 100 cards) until `brought` is true, when a card of the game is in the hand
   * (`rules/companion.ts`). Public. Absent when the player has none.
   */
  readonly companion?: { readonly definition: number; readonly brought: boolean };
  /**
   * The emblem named The Ring (CR 701.54c, D-196): present once the Ring has tempted this player. The emblem is a record of the seat, not an
   * object (nothing else reads an emblem's characteristics and the engine has no emblem objects): `tempted` is how many times the Ring has
   * tempted the player, which turns on its four abilities (`rules/ring.ts`). The emblem stays for the rest of the game (CR 114.1).
   * Absent until the first time.
   */
  readonly ring?: { readonly tempted: number };
  /**
   * The city's blessing (CR 702.131c, D-264): a designation this player has for the rest of the game, set by Ascend (`rules/city-blessing.ts`).
   * Any number of players may have it. Absent until the first time. Public.
   */
  readonly citysBlessing?: true;
  /**
   * The enduring story (Storied): a designation this player has for the rest of the game, set once they control three permanents that are each an artifact, legendary or a Saga, one of
   * them with Storied (`rules/enduring-story.ts`). Any number of players may have it. Absent until the first time. Public.
   */
  readonly enduringStory?: true;
  /**
   * The dungeon this player is in (CR 309.2, 309.4a, 701.49): the dungeon card they own in the command zone and the room their venture marker is on. Absent while they have none
   * (`rules/dungeon.ts`). A dungeon card is removed from the game as it is completed (CR 309.7, 704.5t). Public.
   */
  readonly dungeon?: { readonly dungeon: DungeonId; readonly room: DungeonRoom };
  /**
   * The player's speed (CR 702.179b, 702.179c): a number from 1 to 4 once a rule or effect sets it, kept for the rest of the game (`rules/speed.ts`). Absent until then: a player
   * has no speed (CR 702.179b), which reads as 0 for an effect that refers to speed (CR 702.179f). Public.
   */
  readonly speed?: number;
  /**
   * How many dungeons this player has completed (CR 309.7, 701.49c): added to as a dungeon is removed from the game on its last room (`rules/dungeon.ts`). Absent until the first. What
   * "if you've completed a dungeon" reads. Public.
   */
  readonly dungeonsCompleted?: number;
  /**
   * The energy counters the player has (CR 107.14, 122.1, D-209), kept for the rest of the game; paid by removing them. Absent until the first time
   * (a player has none). Public.
   */
  readonly energy?: number;
  /**
   * The experience counters the player has (CR 122.1, Meren of Clan Nel Toth), kept for the rest of the game (the second kind of counter a player can have, beside poison);
   * gained with "you get an experience counter" and read as "the number of experience counters you have". Absent until the first time (a player has none). Public.
   */
  readonly experience?: number;
  /**
   * The rad counters the player has (CR 122.1i, 728.1): a kind of counter a player can have, kept until an effect removes them or the inherent triggered ability of CR 728.1
   * (`rules/rad.ts`) does, at the beginning of that player's precombat main phase. Absent until the first time (a player has none). Public.
   */
  readonly rad?: number;
  /**
   * "You have no maximum hand size for the rest of the game" (CR 402.2, 514.1): set by the `noMaxHandSizeForGame` effect; the player discards nothing in a cleanup step
   * from then on, as with a permanent that says it (`hasNoMaximumHandSize`). Absent until the first time. Public.
   */
  readonly noMaximumHandSize?: true;
  /**
   * The timestamp of that effect (CR 613.7, 613.11): of it and a permanent's "Your maximum hand size is twenty", the later one decides (`maximumHandSizeOf`). Absent with
   * `noMaximumHandSize` absent.
   */
  readonly noMaximumHandSizeAt?: number;
  /** The commander cards chosen for this seat, in order. */
  readonly commanders: readonly CardId[];
  readonly handSizeMax: number | null;
}

/** One "spells you cast this turn can't be countered" effect (`TurnState.uncounterableSpells`). */
export interface UncounterableSpells {
  readonly seat: SeatId;
  readonly spells: ObjectFilter;
}

/** One "if a permanent would be put into a graveyard from the battlefield this turn, exile it instead" effect (`TurnState.exileInsteadOfGraveyard`). */
export interface ExileInsteadOfGraveyard {
  /** The controller of the effect ("you" in its filter). */
  readonly seat: SeatId;
  /** The spell or ability that made it: the source of the delayed abilities it creates. */
  readonly source: ObjectId;
  readonly what: ObjectFilter;
  readonly returnAtNextEndStep?: true;
}

export interface TurnState {
  /** CR 723.1: the player who controls the active player during this turn. Absent with none. */
  readonly controlledBy?: SeatId;
  /** 1-based turn counter for the whole game. */
  readonly number: number;
  readonly activeSeat: SeatId;
  readonly phase: PhaseId;
  readonly step: StepId;
  /** Seat that currently holds priority, or null when no one does. */
  readonly prioritySeat: SeatId | null;
  /** Seats that have passed in succession since the last action (CR 117.4). */
  readonly passedInSuccession: readonly SeatId[];
  /** Additional land plays granted this turn by effects (CR 305.2). */
  readonly extraLandDrops: number;
  /** "Damage can't be prevented this turn" (CR 615.12, Exit from Exile deck): set by the effect, gone with the turn (the next turn is built without it). */
  readonly damageUnpreventable?: true;
  /**
   * "Creature spells you cast this turn can't be countered" (CR 101.2, 701.6a, 611.2a; Domri, Anarch of Bolas): each effect that resolved this turn, with the seat that controlled it
   * ("you" in its filter) and the filter of the spells; gone with the turn. Read by `canBeCountered`. Absent when none.
   */
  readonly uncounterableSpells?: readonly UncounterableSpells[];
  /**
   * "If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead" (CR 614.1a, 611.2a; Cosmic Intervention): each effect that resolved this turn;
   * gone with the turn. Read by `moveObject` (`rules/turn-exile-replacement.ts`). Absent when none.
   */
  readonly exileInsteadOfGraveyard?: readonly ExileInsteadOfGraveyard[];
  /**
   * The players whose cards that would be put into their graveyard from anywhere are exiled instead for the rest of this turn (`exileYourCardsInsteadOfGraveyardThisTurn`,
   * CR 614.1a, 611.2a); gone with the turn. Read by `moveObject`. Absent when none.
   */
  readonly exileCardsFor?: readonly SeatId[];
  /**
   * "Until end of turn, if one or more creatures would enter from exile or after being cast from exile, their owners shuffle them into their libraries instead" (Don't Blink;
   * `shuffleEnteringFromExileThisTurn`, CR 614.1a, 611.2a): gone with the turn. Read by `moveObject`.
   */
  readonly shuffleEnteringFromExile?: true;
  /**
   * Phases added to this turn that have not begun yet (CR 500.8, D-151, D-187), in the order they will occur. An effect that adds a phase "after this
   * phase" puts it directly after the phase that is going on, so it goes first in this list (CR 500.8: the most recently created one occurs first);
   * when a phase ends, the first of the list begins, and when the list is empty the turn goes on with the phase after the one of its own sequence
   * that the last added phase followed. Absent when none is waiting.
   */
  readonly addedPhases?: readonly AddedPhase[];
  /**
   * The parts of this turn an effect has made it skip (Fatespinner, CR 614.10): `beginStep` does not begin a draw step, a main phase or a combat phase named here. Absent when none.
   */
  /** The key of the row of the list of replacements of the draw step its player put first (`rules/draw-order.ts`, Shared Fate). */
  readonly drawStepPlan?: string;
  readonly skips?: readonly ('drawStep' | 'mainPhases' | 'combatPhase')[];
  /**
   * Present, and `true`, from the moment an effect ends the combat phase (CR 724.2, Merciful Mandate) until the resolution that began it is over: the flow then performs
   * state-based actions with no priority and skips to the next phase (`rules/end-combat-phase.ts`, `afterResolution`).
   */
  readonly endingCombat?: true;
  /**
   * Present, and `true`, from the moment an effect ends the turn (CR 724.1, Time Stop) until the resolution that began it is over: the flow then performs state-based actions with no
   * priority, ends the phase and step and skips to the cleanup step (`rules/end-turn.ts`, `afterResolution`).
   */
  readonly endingTurn?: true;
  /**
   * Present while an added phase is going on (D-187): the phase of the turn's own sequence it follows. When the added phases end the turn goes on with
   * the phase after that one, and an effect that adds a phase "after this phase" in the added one adds it after the added one.
   */
  readonly addedAfter?: PhaseId;
  /**
   * Upkeep steps added after the upkeep step that is going on, not begun yet (CR 500.9, The Ninth Doctor: "you get an additional upkeep step after this step"): as an upkeep step
   * ends, another begins while this is above zero. Absent when none is waiting.
   */
  readonly extraUpkeeps?: number;
  /** End steps added after the end step that is going on, not begun yet (CR 500.9, Y'shtola Rhul): as an end step ends, another begins while this is above zero. Absent when none waits. */
  readonly extraEndSteps?: number;
  /** How many end steps have begun this turn (CR 513.1), for "the first end step of the turn". Absent before the first. */
  readonly endStepsBegun?: number;
  /** How many upkeep steps have begun this turn (CR 503.1), for "the first upkeep each turn". Absent before the first. */
  readonly upkeepsBegun?: number;
  /** Present while an added phase with `upkeepOnly` goes on (CR 500.10, 500.11): its draw step is skipped, so the phase ends with its upkeep step. */
  readonly upkeepOnly?: true;
  /**
   * Present, and `true`, once the active player has drawn a card (or tried to, from an empty library) in the draw step that is going on (D-379, CR 504.1): "except
   * the first one you draw in each of your draw steps" reads it. Every step that begins clears it; a draw that was skipped or replaced is not a draw.
   */
  readonly drewInDrawStep?: true;
  /**
   * Present while the draw step (CR 504.1) waits for the answer to CR 903.9b about the card its draw was replaced by putting into the hand (dredge, `rules/dredge.ts`, or a permanent
   * that reveals cards, `rules/draw-reveal.ts`): the replacement that was accepted, so the answer resumes it. Cleared by the answer.
   */
  readonly drawStepReplacement?: {
    readonly source: ObjectId;
    /** The kind chosen for a permanent that reveals; absent for dredge. */
    readonly revealKind?: 'land' | 'nonland';
  };
  /**
   * Present while the draw of the draw step (CR 504.1) is made as several draws (`drawInstead` with no exception, CR 614.11a) and waits for the answer to CR 903.9b about one of them: how many
   * draws are left, that one included. Cleared when the draws are made and by every step that begins.
   */
  readonly drawStepLeft?: number;
  /** Present, and `true`, while the turn is an extra turn an effect created (CR 500.7). */
  readonly extra?: true;
  /**
   * Present during an extra turn (CR 500.7): the player whose turn the extra turns were added after. When no extra turn is left to take, the turn order goes on with
   * the player after this one, not after the player of the extra turn.
   */
  readonly resumeAfter?: SeatId;
}

/**
 * A phase an effect added to the turn (CR 500.8): a combat phase ("there's an additional combat phase after this phase") or a beginning phase
 * ("there is an additional beginning phase after this phase", D-356: untap, upkeep and draw steps, CR 500.1).
 */
export interface AddedPhase {
  readonly phase: 'combat' | 'beginning' | 'main';
  /** The phase of the turn's own sequence it follows (what `TurnState.addedAfter` becomes as it begins). */
  readonly after: PhaseId;
  /**
   * An added upkeep step (Obeka, CR 500.10, 500.11): a beginning phase whose untap and draw steps are skipped, so it begins with its upkeep step and ends with it
   * (`TurnState.upkeepOnly` while it goes on).
   */
  readonly upkeepOnly?: true;
  /**
   * "At the beginning of that combat, untap all creatures you control" (CR 603.7, D-187): a delayed triggered ability of the player who controlled
   * the effect, created as this phase begins (nothing can happen between the effect and the phase that is not a step of this turn), that triggers as
   * the beginning of combat step of this phase begins and goes on the stack like any other.
   */
  readonly atBeginning?: {
    readonly source: ObjectId;
    readonly controller: SeatId;
    readonly effect: Effect;
  };
  /**
   * "Each of those creatures attacks that combat if able. They can't attack you or planeswalkers you control that combat." (`extraCombat.those`, CR 508.1c, 508.1d, 506.1): the
   * permanents `objects` (fixed as the effect resolved) get the requirement (`attackIfAble`) and the restriction against `controller` and the planeswalkers that player controls
   * (`cantAttackYou`) as this phase begins, as continuous effects of this combat (`until` `endOfCombat`). A permanent no longer on the battlefield then gets nothing (CR 400.7).
   */
  /**
   * "Only land creatures can attack during that combat phase." (`extraCombat.onlyAttackers`, CR 508.1c, 506.1): as this phase begins, a creature with none of the card types
   * `types` gets the restriction that it can't attack, until the end of this combat.
   */
  readonly onlyAttackers?: { readonly types: readonly CardType[]; readonly controller: SeatId };
  /** `extraCombat.onlyChosen`: the only creatures that can attack in this phase. */
  readonly onlyChosen?: { readonly objects: readonly ObjectId[]; readonly controller: SeatId };
  readonly those?: {
    readonly objects: readonly ObjectId[];
    readonly controller: SeatId;
    readonly attackIfAble?: true;
    readonly cantAttackYou?: true;
  };
}

export type GameResult =
  | { readonly kind: 'win'; readonly winner: SeatId }
  | { readonly kind: 'draw' };

export interface GameSettings {
  readonly freeFirstMulligan: boolean;
  readonly startingLife: number;
  readonly maxHandSize: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  freeFirstMulligan: false,
  startingLife: 40,
  maxHandSize: 7,
};

/**
 * D-279: two cards that were one melded permanent, now two objects in the same zone, whose order a player chooses: their owner for a graveyard or a library
 * (CR 712.21a), the player who exiled the permanent for exile (CR 712.21b).
 * `first` is the object that has the default place (put in the zone first: lower in a graveyard or library, the earlier timestamp in exile).
 */
export interface MeldOrder {
  /** The player who chooses the order and is asked. */
  readonly seat: SeatId;
  /**
   * The objects still to be put in order, in their default order (the first has the default place); two for a melded permanent (CR 712.21a), one for each component of a merged
   * permanent that is not a token (CR 730.3a, 730.3b). The player is asked once for each but the last (the question names them in this order).
   */
  readonly objects: readonly ObjectId[];
  /** The objects already chosen, from the top (graveyard, library) or the latest timestamp (exile) down; absent before the first answer. */
  readonly chosen?: readonly ObjectId[];
  readonly zone: 'graveyard' | 'library' | 'exile';
}

/** Characteristics of an object immediately before it left its zone (CR 113.7a, 603.10). */
/** One row of `GameState.harm`: what one player did to another. */
export interface HarmRecord {
  /** Damage dealt to the player and to the permanents they controlled (CR 120), combat or not. */
  readonly damage: number;
  /** Permanents of theirs that left the battlefield or changed controller by the other player's spell or ability, or to the other player's control. */
  readonly removed: number;
  /** Cards they discarded to the other player's spell or ability. */
  readonly discarded: number;
}

export interface LastKnownInfo {
  readonly object: GameObject;
  /** The permanents in this one departure event, recorded before any moves (CR 603.10a, D-283). */
  readonly departedTogether?: readonly ObjectId[];
  /**
   * The object this one became when it moved to another zone, set as it moves (CR 400.7): what "it" means
   * for an ability that looks for the card its source became (Persist's "return it", `thisCard`). It is
   * only a pointer: it names a live object only while that object has not moved again.
   */
  readonly successor?: ObjectId;
  /**
   * D-277 (CR 712.21c): for a melded permanent that left, the object the second card became (`successor` is the first card's). An effect that can find
   * the new object of a melded permanent finds both cards (`rules/melded.ts`, `successorsOf`). Absent for everything else.
   */
  readonly companionSuccessor?: ObjectId;
  /**
   * CR 730.3c (Mutate): for a merged permanent that left, the objects its other components became (`successor` is the top component's, or the commander's when it went to the command
   * zone). An effect that can find the new object of a merged permanent finds all of them (`rules/melded.ts`, `successorsOf`). Absent for everything else.
   */
  readonly componentSuccessors?: readonly ObjectId[];
  readonly characteristics: Characteristics;
  readonly abilities: readonly Ability[];
  readonly power: number | null;
  readonly toughness: number | null;
  /** The base power it had (CR 208.4b, D-431); absent in a record made before it was kept. */
  readonly basePower?: number | null;
  /** The base toughness it had (CR 208.4b); absent in a record made before it was kept. */
  readonly baseToughness?: number | null;
  /** It was modified as it left the battlefield (CR 700.9, 113.7a: a counter, an Equipment, or an Aura its controller controlled); absent when it was not. */
  readonly modified?: true;
  /** It was attacking alone or blocking alone as it left the battlefield (CR 506.5, 603.10a): "if it was attacking or blocking alone". Absent when it was not. */
  readonly aloneInCombat?: true;
  /**
   * The Auras attached to it as it left the battlefield, with the player who controlled each (CR 113.7a, 303.4e, D-654): "for each Aura you controlled that was attached to it"
   * (`aurasAttachedToTriggerSubject`). Absent when none was.
   */
  readonly auras?: readonly { readonly id: ObjectId; readonly controller: SeatId }[];
  /**
   * Everything that was attached to it as it left the battlefield, whatever it is (an Aura, an Equipment, a Fortification), with the player who controlled each (CR 113.7a, 301.5,
   * 303.4): "an Equipment that was attached to it" (`AttachedTo` `sacrificedCost`). Absent when nothing was.
   */
  readonly attachments?: readonly { readonly id: ObjectId; readonly controller: SeatId }[];
  /**
   * The Equipment attached to it as it left the battlefield, with the player who controlled each (CR 113.7a, 301.5, 603.10a): "if it was equipped" (`ObjectFilter.equipped`, read from the
   * last-known information of a permanent that has left). Absent when none was.
   */
  readonly equipment?: readonly { readonly id: ObjectId; readonly controller: SeatId }[];
}

/**
 * A triggered ability that has triggered and waits to be put on the stack the next time a player
 * would receive priority (CR 603.3). `controller` is who controlled the source when it triggered
 * (CR 603.3a).
 */
/**
 * The inherent triggered abilities that belong to no object: the speed of a player (CR 702.179d, `speedUp`), the two of the monarch (CR 725.2, D-127: the end-step draw, and the steal) and the
 * three of the Ring that turn on as it tempts a player more often (CR 701.54c, D-196: the loot when the Ring-bearer attacks, the sacrifice of the
 * creature that blocks it, the life loss when it deals combat damage to a player).
 */
export type InherentAbility =
  | 'monarchDraw'
  | 'monarchSteal'
  | 'ringLoot'
  | 'ringBlocked'
  | 'ringDamage'
  | 'speedUp'
  // CR 728.1: the inherent triggered ability of rad counters (`rules/rad.ts`).
  | 'radiation'
  // CR 726.2: the three inherent abilities of the initiative (the upkeep, the steal, the venture when it is taken), and the room abilities of the dungeons (CR 309.4c).
  | 'initiativeUpkeep'
  | 'initiativeSteal'
  | 'initiativeTaken'
  | RoomAbilityKey;

export interface PendingTrigger {
  /**
   * The id the source had where it was checked: on the battlefield, or just before it left. Null for an inherent
   * ability that has no source (the monarch's, CR 725.2, D-127), which `inherent` names.
   */
  readonly source: ObjectId | null;
  /** The monarch's inherent triggered abilities (CR 725.2, D-127): the ability has no source and no index. */
  readonly inherent?: InherentAbility;
  readonly controller: SeatId;
  readonly abilityIndex: number;
  readonly ability: TriggeredAbility;
  /** The object whose event caused the trigger, when there is one. */
  readonly subject: ObjectId | null;
  /** The player the event is about (`triggerPlayer`, D-133) and the damage it dealt (`triggerDamage`), when it has them. */
  readonly player?: SeatId;
  readonly damage?: number;
  /** For a `damageBatch` trigger to opponents that reads `triggerDamagedPlayers`: the opponents dealt damage (CR 603.2c). */
  readonly damaged?: readonly SeatId[];
  /** For a `dealsCombatDamage` trigger to a creature that reads `damagedExcessThisTurn`: the creature damaged, by the id it had then. */
  readonly damagedObject?: ObjectId;
  readonly targetCount?: number;
  /** For a reflexive ability (D-177): the permanents the resolution that created it had sacrificed (`StackData.sacrificedBefore`). */
  readonly sacrificedBefore?: readonly ObjectId[];
  /** For a reflexive ability (D-231): what the resolution that created it had counted (`ThisWayCounts`), read by its `thisWay` amounts. */
  readonly thisWayBefore?: ThisWayCounts;
  /** For a reflexive ability with `carriesMoved` (issue 89): the objects the resolution that created it had made or moved, which `moved` names in it (`StackData.movedBefore`). */
  readonly movedBefore?: readonly ObjectId[];
  /** For a reflexive ability with `carriesMovedFrom` (Yannik): the ids the objects the resolution that created it moved had before they moved, which `movedFrom` names in it as they last existed. */
  readonly movedFromBefore?: readonly ObjectId[];
  /** For a `leftGraveyard` trigger (D-232): the cards that left the graveyard in the events that triggered it, as the objects they became. */
  readonly cards?: readonly ObjectId[];
  /** For a `votingFinished` trigger (CR 701.38a): who voted for what in the vote that finished (`StackData.triggerVotes`). */
  readonly votes?: readonly VoteCast[];
  /** For an `attackBatch` trigger (D-149): the players the creatures declared were attacking, in the order declared (a planeswalker or battle is no player). */
  readonly attacked?: readonly SeatId[];
  /** For an `attackBatch` trigger that reads `attackersGreatestPower`: the creatures declared as attackers, in the order declared. */
  readonly attackers?: readonly ObjectId[];
  /** For an `attackBatch` trigger (D-643): for each creature declared, the player it attacked or the controller of the planeswalker it attacked (a battle is neither), in the order declared. */
  readonly attackedAt?: readonly SeatId[];
  /** For a chapter ability (CR 714.2): the chapter number that was reached. Absent otherwise. */
  readonly chapter?: number;
  /**
   * Set while triggers are being put on the stack, on a trigger that came about during that process
   * (a Ward trigger from a trigger's target, CR 601.2c, 603.3d). It waits for the next round
   * (CR 603.3b: "abilities that triggered during this process go on the stack" afterwards), and the
   * flag is cleared when the round ends (`rules/trigger-stack.ts`).
   */
  readonly deferred?: true;
}

/**
 * A delayed triggered ability (CR 603.7): created as a spell resolves, it waits for its trigger event
 * and then triggers once, whatever has become of the permanent or of that permanent's abilities (it is
 * not an ability of `source`, CR 603.7e). `source` is the object it refers to (CR 603.7c: a permanent that
 * changed zones is a new object it no longer names) and `controller` who controlled the spell that
 * created it (CR 603.7d).
 */
/** What one waiting extra turn does at its end step (CR 603.7): the effect, and the source and controller of the spell or ability that created the turn. */
export interface ExtraTurnRider {
  readonly index: number;
  readonly source: ObjectId;
  readonly controller: SeatId;
  readonly effect: Effect;
}

export interface DelayedTrigger {
  readonly source: ObjectId;
  readonly controller: SeatId;
  readonly ability: TriggeredAbility;
  /** The object the trigger's `triggerSubject` is, when it is not the one whose event triggers it. */
  readonly subject?: ObjectId;
  /**
   * The player the effect is about, fixed as the ability was created (D-217, CR 603.7c): "Its controller may draw up to two cards at the beginning of the
   * next turn's upkeep" names the player who controlled the countered spell. The effect reads it as `triggerPlayer`.
   */
  readonly player?: SeatId;
  /** `delayedTrigger` with `whose: 'owner'` (CR 603.7): the ability triggers only as a step of this player's turn begins, the owner of the card it is about, fixed as it was created. */
  readonly turnOf?: SeatId;
  /**
   * "When you next cast an instant or sorcery spell this turn" (D-336, CR 603.7, 514.2): the ability ends, unused, in the cleanup step of the turn it was
   * created in. Absent for the abilities that wait for a step, which may wait for a later turn.
   */
  readonly untilEndOfTurn?: true;
  readonly untilEndOfCombat?: true;
  readonly repeat?: true;
  /**
   * With `repeat`: the ability triggers at most once in one run of events (Tamiyo, Field Researcher: "whenever either of those creatures deals combat damage", CR 510.2, 603.2c: the
   * permanent deals all its combat damage of a step at once, to however many objects and players, and that is one event).
   */
  readonly oncePerEvents?: true;
  /**
   * "Until your next turn" (`delayedAttackerPump`, CR 500.1): the ability ends as the next turn of `seat` begins, once `turnsTaken` of that player's turns have begun (the turn it was made in
   * not counted); `expireTurnStartEffects`.
   */
  readonly until?: { readonly seat: SeatId; readonly turnsTaken: number };
  /**
   * "Until the end of defending player's next turn, that player gets two rad counters whenever they cast a spell" (`delayedCast` with `castBy`, CR 603.7, 514.2): the ability ends in the cleanup step of
   * the turn of `seat` that is the one numbered `turnsTaken` (counted from its turns begun) or a later one, as `expireEndOfTurnEffects` ends the effects of the same wording.
   */
  readonly untilEndOfTurnOf?: { readonly seat: SeatId; readonly turnsTaken: number };
  /** `delayedCast` with `castBy` (CR 603.2, 603.7c): the ability triggers only for a spell this player casts, fixed as it was created (the defending player). */
  readonly castBy?: SeatId;
  /** More events the ability waits for besides `ability.trigger` (`delayedCopy`: "cast an instant, cast a sorcery or activate a loyalty ability"): the first of any of them is the one. */
  readonly also?: readonly Trigger[];
  readonly watched?: ObjectId;
  /** "Whenever a creature you control deals combat damage to that player this turn" (issue 144, CR 603.7c): the ability triggers only for damage dealt to this player, fixed as it was created. */
  readonly damagedPlayer?: SeatId;
  /**
   * "When you cast it this turn" (`mayCast.whenCast`, issue 159, CR 603.7): the ability triggers only for a spell cast from this card (`GameObject.card`: the card is a new
   * object on the stack, CR 400.7, but it is the same card).
   */
  readonly watchedCard?: CardId;
  /**
   * The objects the effects before it made, fixed as the ability was created, which `moved` names in its effect as it resolves (Satya, Aetherflux Genius: "sacrifice that token
   * unless you pay an amount of {E} equal to its mana value", CR 603.7c, 608.2c). Absent for an ability whose effect reads no `moved`.
   */
  readonly movedBefore?: readonly ObjectId[];
}

/**
 * A card exiled "until this leaves the battlefield" (CR 610.3, `exile.until`, cleanup C): the second one-shot effect that returns it is
 * created immediately after the permanent `source` leaves the battlefield, so it is not a triggered ability and does not use the stack
 * (`rules/exile-return.ts`). It names the card (`card`: the object in exile) and `controller`, who controlled the ability that exiled it.
 */
export interface ExileReturn {
  readonly source: ObjectId;
  readonly card: ObjectId;
  readonly controller: SeatId;
  /**
   * "Until an opponent becomes the monarch" (D-231, CR 610.3): the card is not returned when `source` leaves but when a player other than `controller` becomes the monarch,
   * which sets `released`.
   */
  readonly untilMonarch?: true;
  readonly released?: true;
  /** The card was exiled from a hand (Kitesail Freebooter): CR 610.3 returns it to its previous zone, its owner's hand, not to the battlefield. */
  readonly fromHand?: true;
}

/**
 * Triggered abilities being put on the stack one seat at a time (CR 603.3b, 603.3d). It exists while
 * a triggered ability that needs targets waits for its controller's `targets` decision: `queue`
 * holds that seat's other triggers still to go on the stack, in the order chosen, and `awaiting` is
 * the ability on the stack whose targets are being chosen. After the answer the engine goes on with
 * `queue`, then with the other seats' triggers, then priority. `null` the rest of the time.
 */
export interface TriggeringContext {
  readonly seat: SeatId;
  readonly queue: readonly PendingTrigger[];
  readonly awaiting: ObjectId | null;
}

/**
 * The casting transaction (CR 601.2, SPEC 17.1 A3, D-003). While it exists, the proposed spell is
 * on the stack but not yet cast. `snapshot` is the whole state before the cast began: cancelling,
 * or discovering the cast is illegal (CR 733), restores it.
 */
export interface CastingContext {
  readonly seat: SeatId;
  /** The proposed spell, or the activated ability being activated, on the stack. */
  readonly object: ObjectId;
  /** The card's object before it moved to the stack (valid in `snapshot`); the source of an ability. */
  readonly from: ObjectId;
  readonly fromZone: Zone;
  /**
   * Where the transaction is. A modal spell or ability first asks which modes (`modes`, CR 601.2b, 700.2a,
   * D-114), when there is more than one legal choice. A spell with kicker then asks whether to pay it (`kicker`, CR
   * 601.2b). A spell or ability with an {X} in its cost then asks for X (`x`, CR 601.2b, 602.2b,
   * D-103), before the targets. A spell then pays its total cost (CR 601.2f-h): the mana (`payment`), then what its
   * additional costs ask (D-095), the permanent to sacrifice (`sacrifice`), the cards to discard
   * (`discard`) and the other cards of the graveyard an escape cost exiles (`exile`, D-124). An activation (CR 602.2) pays its non-mana costs as soon as targets are chosen, then
   * asks for mana (`payment`), then for the permanent to sacrifice (`sacrifice`), the cards to
   * discard (`discard`) or the creatures to tap (`crew`, CR 702.122a).
   */
  readonly stage:
    | 'modes'
    | 'kicker'
    | 'x'
    | 'targets'
    | 'payOptions'
    | 'payment'
    | 'behold'
    | 'additionalExile'
    // Invigorate (CR 118.9): the opponent who gains life for the alternative cost is being named (`chooseOption`, purpose 'chooseOpponent').
    | 'costOpponent'
    | 'linkedExile'
    | 'harmonize'
    | 'emerge'
    | 'offering'
    | 'sacrifice'
    | 'discard'
    | 'exile'
    | 'crew'
    | 'tap'
    | 'bounce'
    | 'blight'
    | 'untap'
    | 'waterbend'
    | 'removeCounters'
    // CR 601.2b, 702.47a: the cards of the hand the caster splices onto the spell (`chooseCards`, purpose 'splice').
    | 'splice';
  /**
   * While a spell's counters are being removed for the cost that lowers it (CR 118.8, 601.2f, `removeCountersReduction`): how many counters are still to come off, the permanent of each asked in
   * turn (a `choosePermanent` of purpose `removeCountersCost`). Absent otherwise.
   */
  readonly countersOwed?: number;
  /** Dawnhand Dissident (CR 601.2b, 122.1): how many counters of the linked-exile permission's additional cost are still to be picked. */
  readonly linkedCountersOwed?: number;
  /** True once the offering question (CR 702.48a) has been asked or settled for this cast, so it is asked once. */
  readonly offeringAsked?: true;
  /** The permanents whose `payLifeColorReduction` additional cost has been asked or settled for this cast (CR 601.2b), so each is asked once. */
  readonly lifeReductionsAsked?: readonly ObjectId[];
  /**
   * The spell is being cast only because of its own conditional flash ("You may cast this spell as though it had flash if it targets a commander", D-408,
   * CR 601.3b, 601.3d): one of its targets has to meet this condition. Absent for every other cast.
   */
  readonly flashIf?: Condition;
  /**
   * A modal spell whose choice of modes depends on the kicker ("Choose one. If this spell was kicked, choose any number instead.", CR 601.2b, 702.33a, 700.2a) asks the kicker before the
   * modes: `pending` while the kicker question (or its automatic answer) is being settled, `answered` once it is and the modes (then the rest of the cast) follow. Absent for every
   * other cast.
   */
  readonly kickerFirst?: 'pending' | 'answered';
  /**
   * A spell with "Kicker [A] and/or [B]" (CR 702.33b): true while the question about the second kicker cost is pending (the answer about the first is on the spell's `kickers`).
   * Absent otherwise.
   */
  readonly kickerSecond?: true;
  /** True once the splice question (CR 601.2b, 702.47a) has been asked or settled for this cast, so it is asked once. */
  readonly spliceAsked?: true;
  /** Mana symbols of the total cost, locked in at CR 601.2f. Empty until the payment stage. */
  readonly totalCost: readonly string[];
  readonly commanderTax: number;
  /** Life paid instead of commander-tax mana for this cast, when the card's face replaces the tax. */
  readonly commanderTaxLife?: number;
  /** Total life cost paid when the total cost was locked in; shown in the ensuing mana prompt. */
  readonly lifePaid?: number;
  /**
   * For a spell, what its total cost asks besides mana once the mana is paid (CR 601.2h, D-095): the
   * filter of the permanent to sacrifice and the number of cards to discard. Set when the total
   * cost is locked in (CR 601.2f); absent before, and for an activation.
   */
  readonly extra?: {
    readonly sacrifice: ObjectFilter | null;
    readonly sacrificeCount?: number;
    /**
     * "You may sacrifice one or more creatures" (D-491): the filter of the permanents the caster may sacrifice, any number of them, after the mana is paid; null for
     * none. `sacrificeAnyAsked` is set once the question is being asked (the answer then goes to this cost and not to `sacrifice`).
     */
    readonly sacrificeAny?: ObjectFilter | null;
    readonly sacrificeAnyAsked?: true;
    /** CR 702.166a: `sacrificeAny` is bargain's (one permanent or none; `StackData.bargained` when paid). */
    readonly bargain?: true;
    /**
     * CR 702.153a, 702.153b (Casualty): the power each instance of casualty of the spell asks for, in the order they are asked, one question each ("you may sacrifice a creature with
     * power N or greater"); the ones left to ask. `casualtyAsked` is set once the question is being asked (the answer goes to it and not to the sacrifice).
     */
    readonly casualty?: readonly number[];
    readonly casualtyAsked?: true;
    /**
     * CR 702.78a, 702.78b (Conspire): how many instances of conspire the spell has that have not been asked yet, one question for each ("tap two untapped creatures you control that each
     * share a color with it"); absent for a spell with none. `conspireAsked` is set once a question is being asked: `confirm` while the caster is asked whether to pay it, `tap` while the
     * caster chooses the two creatures (the answer goes to it and not to the tap cost of an alternative cost).
     */
    readonly conspire?: number;
    readonly conspireAsked?: 'confirm' | 'tap';
    readonly discard: number;
    /** D-667 (CR 702.81a): the cards discarded are only those this filter matches ("a land card"); absent for any card. */
    readonly discardFilter?: ObjectFilter;
    /** The filter of a Behold additional cost, or null. */
    readonly behold?: ObjectFilter | null;
    /** The Behold cost is a reveal from the hand only, remembered by the spell (`Cost` `behold` with `handOnly`). */
    readonly beholdHandOnly?: true;
    /** The Behold cost is optional (`Cost` `behold` with `optional`, CR 118.8): the caster may behold nothing. */
    readonly beholdOptional?: true;
    /** How many other cards of the caster's graveyard to exile (Escape, CR 702.138a, D-124); 0 for none. */
    readonly exile: number;
    /**
     * "As an additional cost to cast this spell, exile three creature cards from your graveyard" (CR 118.8, 601.2b): the kind and number of the cards of the caster's graveyard exiled as the cost
     * is paid; `exileGraveyardAsked` is set once the question is being asked (the answer then goes to this cost and not to the escape exile).
     */
    readonly exileGraveyard?: {
      readonly filter: ObjectFilter;
      readonly count: number;
      readonly optional?: true;
      readonly linked?: true;
    };
    readonly exileGraveyardAsked?: true;
    /** The question being asked is that of a `linked` graveyard exile: the cards chosen are exiled with the permanent the spell becomes (CR 607.2a). */
    readonly exileGraveyardLinked?: true;
    /** Cards selected from hand for an optional exile additional cost, moved after mana is paid. */
    readonly exileFromHand?: ObjectId[];
    /** Cards of the caster's graveyard chosen for "you may exile any number of creature cards from your graveyard" (`Cost` `exileAnyFromGraveyard`), exiled once the mana is paid; `linked`: with the permanent the spell becomes. */
    readonly exileAnyGraveyard?: { readonly cards: ObjectId[]; readonly linked?: true };
    /** The number of -1/-1 counters of an optional blight additional cost ("you may blight 1"), asked once the mana is paid; absent for none. `blightAsked` is set while the question is pending. */
    readonly blight?: number;
    readonly blightAsked?: true;
    /** The total mana value of an optional collect evidence additional cost ("you may collect evidence 8"), asked once the mana is paid; absent for none. `evidenceAsked` is set while the question is pending (the answer then goes to this cost and not to an exile cost). */
    readonly collectEvidence?: number;
    readonly evidenceAsked?: true;
    /** The untapped permanents to tap as part of the cost (the `tapPermanents` alternative cost, D-149), or null. */
    readonly tap?: { readonly filter: ObjectFilter; readonly count: number } | null;
    /**
     * The sneak cost (UNVERIFIED rule number): one permanent matching this filter, an unblocked attacker the caster controls, is returned to its owner's hand once the mana is paid
     * (`rules/sneak.ts`, `rules/cast-additional.ts`). Absent for every other cast.
     */
    readonly returnToHand?: ObjectFilter;
    /** The permanent of `returnToHand` is exiled rather than returned (an escape cost that exiles a permanent, Lunar Hatchling). */
    readonly returnExiles?: true;
  };
  /**
   * The cost-payment keywords of the spell (Convoke, Improvise, Delve, D-120) not yet asked about, in order,
   * while the stage is `payOptions`: the one being asked is the pending decision's `mechanism`. Absent
   * when the spell has none or none is left.
   */
  readonly optionsLeft?: readonly ('convoke' | 'improvise' | 'delve' | 'waterbend')[];
  /**
   * True when the spell is cast as the effect of a resolving ability allows (CR 608.2g, Cascade, D-120): no
   * player receives priority after it is cast, and the resolution goes on (rules/cast.ts `finishCast`).
   */
  readonly duringResolution?: true;
  /**
   * While a cost that returns permanents to their owners' hands is being paid and a commander in it waits for its owner's answer
   * (CR 903.9b, D-139): the permanents still to return, the first being the commander. Absent otherwise.
   */
  readonly bounce?: { readonly queue: readonly ObjectId[] };
  /**
   * Mogg Assassin (CR 602.2b, `TargetSpec.chosenByControllerOf`): the targets the activator chose, kept while the controller of one of them chooses the slot that is theirs; absent otherwise.
   */
  readonly targetsSoFar?: readonly ChosenTarget[];
  /** Set when this transaction activates an ability (CR 602.2) instead of casting a spell. */
  readonly activation: ActivationContext | null;
  readonly snapshot: GameState;
}

/** What a card put onto the battlefield becomes as it enters (`moveToZone.asAura`, CR 303.4f, 613.1d, 613.1f): an Aura enchantment with this enchant ability and these abilities, no others. */
export type AsAura = NonNullable<Extract<Effect, { readonly kind: 'moveToZone' }>['asAura']>;
export type AsCreature = NonNullable<
  Extract<Effect, { readonly kind: 'moveToZone' }>['asCreature']
>;

/** The ability being activated (CR 602.2) as the casting transaction needs to remember it. */
export interface ActivationContext {
  /** The object the ability belongs to (valid in the snapshot; it may leave while paying). */
  readonly source: ObjectId;
  readonly abilityIndex: number;
  readonly ability: ActivatedAbility;
  /**
   * The X announced for the ability (CR 602.2b, D-103); 0 until it is, and for an ability with no X in
   * its cost. The same value is `StackData.x` of the ability's object.
   */
  readonly x: number;
  /**
   * The mana of the total cost (CR 601.2f, 602.2b), locked in once X is announced and the targets are chosen (`rules/activate-adjust.ts`, `abilityManaCost`): the mana cost
   * with X as generic mana, plus the increases, minus the reductions. Absent until then; what the payment asks for once it is set.
   */
  readonly mana?: readonly string[];
  /** The fingerprint of the ability as the object has it (`rules/ability-key.ts`), for its activation limits (CR 602.5b); absent for an ability with none. */
  readonly limitKey?: string;
  /**
   * The counters of a cost "Remove two +1/+1 counters from among creatures you control" still to remove (CR 118.3, 122.1): left out until the first of them has been asked for, then what
   * is still owed. Absent when the cost has no such part.
   */
  readonly countersLeft?: number;
  /** The one permanent a cost "Remove X counters from an artifact or creature you control" takes all its counters from (`fromOne`): left out until the first counter has been picked. */
  readonly removedFrom?: ObjectId;
  /**
   * CR 701.67a, 701.67b: the artifacts and creatures tapped for the generic mana of a waterbend cost of the ability, set once the activator has answered (0 for none); absent until then.
   * The mana of the cost left to pay is what `activationCosts` reads with this many generic mana taken off.
   */
  readonly waterbent?: number;
}

export type Instruction =
  | {
      readonly kind: 'chooseObjects';
      readonly id: string;
      readonly filter: ObjectFilter;
      readonly count: number;
      readonly exactly?: true;
      /** Only what the source permanent could be attached to is offered (CR 701.3b). */
      readonly hostsSource?: true;
      /** `chooseObjects.automatic` (CR 608.2d): chosen by the engine, with no question, when there are no more candidates than `count`. */
      readonly automatic?: true;
      /** The player who chooses (`chooseObjects.chooser`): the controller of the effect when absent. */
      readonly seat?: SeatId;
      /** `chooseObjects.perVote` (CR 701.38a): the filter is read for `seat` as "you", and the choice joins what `id` already names instead of replacing it (`first` starts it afresh). */
      readonly asVoter?: { readonly first: boolean };
      /** `chooseObjects.perPlayer` (CR 101.4): `seat` chooses, the filter is read for the controller, and the choice joins what `id` already names (`first` starts it afresh). */
      readonly joined?: { readonly first: boolean };
      /** `chooseObjects.unchosen` (CR 608.2c): what `id` already names is no candidate, unless this choice is the `first`. */
      readonly unchosen?: true;
      /** `chooseObjects.perChoice` (CR 101.4): the candidates are the permanents of `seat` the filter matches, `seat` is not the chooser, and the choice joins what `id` already names (`first` starts it afresh). */
      /** `owned` (Expropriate): the permanents `seat` owns, not controls. */
      readonly ofPlayer?: { readonly seat: SeatId; readonly first: boolean; readonly owned?: true };
      /** `chooseObjects.fromChosen` (Benthic Anomaly): the candidates are only the objects remembered under this id. */
      readonly fromChosen?: string;
      /** `chooseObjects.fromTarget` (Change of Plans): the candidates are only these objects (the ones the target slot named), when they are still on the battlefield. */
      readonly fromTargetObjects?: readonly ObjectId[];
      /** The effect runs as the player asked by a `playersMay` (`runsAs: 'chooser'`, CR 608.2d): the filter is read for `seat` as "you". */
      readonly asChooser?: true;
      readonly anyNumber?: true;
      /** `chooseObjects.differentNames` (CR 201.2): no two of the permanents chosen share a name. */
      readonly differentNames?: true;
      /** `chooseObjects.differentPowers` (CR 208.1): no two of the permanents chosen share a power. */
      readonly differentPowers?: true;
      readonly fromMoved?: true;
      /** `chooseObjects.damageSource` (CR 609.7a): the candidates are the permanents and the spells on the stack the filter matches. */
      readonly damageSource?: true;
      /** `chooseObjects.atRandom` (CR 701.13): the game's seeded generator picks the permanents, nobody is asked. */
      readonly atRandom?: true;
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "Choose a player with the most life or tied for most life" (The Black Gate, CR 608.2d, `choosePlayer`): the controller of the effect picks one of the players the rule allows (`among`),
   * with a `chooseOption` decision of purpose `playerChoice` unless there is only one. `chosen` is null until then; the answer becomes `ResolutionContext.chosenPlayer` ("that player").
   */
  | {
      readonly kind: 'choosePlayer';
      readonly among: 'mostLife' | 'opponent' | 'opponentMostLife' | 'player';
      /** "Choose an opponent at random": picked by the seeded generator, nobody asked. */
      readonly random?: true;
      /** "Secretly choose an opponent": the answer is kept on the source permanent (`GameObject.secretChoice`), not logged, and read by nothing else. */
      readonly secret?: true;
      /** "Choose an opponent who controls more lands than you": the candidates are the opponents with more of the stat than the controller; none chosen when there is no one. */
      readonly moreThanYou?: PlayerStat;
      /** "Choose an opponent" that the permanent keeps (`GameObject.chosen.player`, Triarch Stalker). */
      readonly remember?: true;
      readonly chosen: SeatId | null;
    }
  /**
   * "An opponent separates / chooses / copies ..." with more than one opponent left (CR 608.2d, 801.5b, 702.144a): the controller of the effect (`seat`, or the player it is run as) chooses which
   * opponent, with a `chooseOption` decision of purpose `chooseOpponent` (options `seat:<n>`). Queued ahead of the effect that needs it; the answer becomes `ResolutionContext.chosenOpponent`.
   */
  | {
      readonly kind: 'chooseOpponent';
      readonly seat: SeatId;
      readonly chosen: SeatId | null;
    }
  /**
   * CR 800.4g: the instruction at the head after this one asks `for`, a player who has left the game, a choice that is not about a cost; `seat`, the controller of the resolving
   * object, chooses the player who makes it instead, among `candidates` (a `chooseOption` decision of purpose `standIn`). The answer becomes `ResolutionContext.standIn`
   * (rules/stand-in.ts).
   */
  | {
      readonly kind: 'chooseStandIn';
      readonly seat: SeatId;
      readonly for: SeatId;
      readonly candidates: readonly SeatId[];
      readonly chosen: SeatId | null;
    }
  | {
      readonly kind: 'chooseColor';
      readonly chosen: string | null;
      /** Asked as the permanent `forAttach` becomes attached (`rules/attach-as-choose.ts`): `seat` chooses, and the answer goes on the instruction that attaches it. */
      readonly forAttach?: ObjectId;
      readonly seat?: SeatId;
    }
  /** `exchangeHandWithLibraryTop` (Scroll Rack), after the choice: that many cards of the top go to the hand and the exiled cards back on top. */
  | { readonly kind: 'exchangeTopCards' }
  /** `secretNumbers` (Wheel of Misfortune): `seats` are still to be asked (the first is asked now), `amount` is its answer. */
  | {
      readonly kind: 'secretNumbers';
      readonly seats: readonly SeatId[];
      readonly chosen: readonly SecretNumber[];
      readonly amount: number | null;
    }
  /** ... then the cards that came back are ordered: those the library holds beyond `below`, its size once the cards were taken. */
  | { readonly kind: 'orderReturnedCards'; readonly below: number }
  /**
   * `exileTopOrTake` (Tainted Pact, CR 701.13, 608.2d): the names exiled so far, and the card exiled last while the controller is asked whether to take it (a `confirmOptional` decision
   * of purpose `takeExiled`); `answer` is null until then. A new instruction with a null `card` exiles the next one.
   */
  | {
      readonly kind: 'exileTopOrTake';
      readonly names: readonly string[];
      readonly card: ObjectId | null;
      readonly answer: boolean | null;
    }
  /**
   * `chooseCardName` (CR 201.4, 608.2d, 101.4): `seat` chooses a card name, null until then, asked as a `chooseOption` decision of purpose `resolvingCardName`. The answer is added to
   * `ResolutionContext.chosenCardNames` under `seat`. "Each player chooses a card name" is one of these for each player, in the order of CR 101.4.
   */
  | {
      readonly kind: 'chooseCardName';
      readonly seat: SeatId;
      readonly chosen: string | null;
      readonly creature?: true;
      readonly remember?: true;
      /** As `chooseColor.forAttach` (Psychic Paper). */
      readonly forAttach?: ObjectId;
    }
  /**
   * `attachNow` (Sanctuary Blade, CR 701.3): attaches `object` to `host`. `asAttached` holds the answers of the questions before it that the object's own "As this Equipment becomes
   * attached to a creature, choose ..." (`asAttachedChoose`) asked; they become the choice the object keeps (`GameObject.chosen`) if it became attached.
   */
  | {
      readonly kind: 'attachNow';
      readonly object: ObjectId;
      readonly host: ObjectId;
      readonly asAttached?: ChosenValues;
    }
  /**
   * `chooseCounterKind` (Aven Courier, Contractual Safeguard, Crystalline Giant; CR 122.1, 608.2d): the kind of counter picked, null until then; "" when no kind could be chosen. It becomes
   * `ResolutionContext.chosenCounterKind`, which `addCounters` with `counterKind` `chosen` reads. Asked as a `chooseOption` decision of purpose `resolvingCounterKind` (the options are the kinds).
   */
  | {
      readonly kind: 'changeChosenCounter';
      readonly object: ObjectId;
      readonly chosen: string | null;
    }
  | {
      readonly kind: 'chooseCounterKind';
      readonly from: CounterKindSource;
      readonly random: boolean;
      readonly chosen: string | null;
    }
  /** `chooseCommanderValue` (Stinging Study): `chosen` is the mana value picked, null until then. */
  | {
      readonly kind: 'chooseCommanderValue';
      readonly zones: readonly ('battlefield' | 'command')[];
      readonly chosen: number | null;
    }
  | {
      readonly kind: 'chooseCreatureType';
      readonly chosen: string | null;
      /** `chooseCreatureType.planeswalker`: the options are the planeswalker types. */
      readonly planeswalker?: true;
      /** `chooseCreatureType.landType`: the options are the nonbasic land types. */
      readonly landType?: 'nonbasic';
      /** `chooseCreatureType.permanentType`: the options are the permanent types; the answer is kept as the card type `chosenCardType` reads. */
      readonly permanentType?: true;
      /** `chooseCreatureType.basicLandType`: the options are the five basic land types. */
      readonly basicLandType?: true;
      /** The player who chooses (`chooseCreatureType.players`): the controller when absent. Every chooser's answer is added to `ResolutionContext.chosenCreatureTypes`. */
      readonly seat?: SeatId;
      /** As `chooseColor.forAttach` (Psychic Paper). */
      readonly forAttach?: ObjectId;
    }
  /**
   * "[Player] ventures into [a dungeon]" (CR 701.49, 309.5; `venture`): `seat` moves their venture marker, enters a dungeon or completes it and enters one again. On a room with two arrows
   * leaving it, `seat` chooses the next room (a `chooseOption` decision of purpose `dungeonRoom`, options the names of the rooms); `chosen` is null until answered. Entering a dungeon
   * with `dungeon` `any` ("venture into the dungeon", CR 701.49a, 701.49c), `seat` chooses which (purpose `dungeon`, options the names of the dungeons); `chosenDungeon` is null until
   * answered. See `rules/dungeon.ts`.
   */
  | {
      readonly kind: 'venture';
      readonly seat: SeatId;
      readonly dungeon: 'undercity' | 'any';
      readonly chosen: DungeonRoom | null;
      readonly chosenDungeon?: DungeonId;
    }
  /**
   * `revealTopPayLife` (Protection Racket, CR 701.20a, 119.4): the players of the process not done yet, in order. The first reveals nothing of its own: the controller reveals the top card
   * of their library, `seats[0]` is asked whether to pay life equal to its mana value (exile it) or not (the controller puts it into their hand), then the instruction goes on with the rest.
   */
  | { readonly kind: 'revealPayLife'; readonly seats: readonly SeatId[] }
  /**
   * `revealTopAnyOpponentMay` (Sin Prodder, CR 101.4, 608.2d): the card the controller revealed, its mana value as it was revealed (`damage`), and the opponents still to be asked, in turn
   * order; `seats[0]` is asked now (a `confirmOptional` of purpose `anyOpponentMay`), `answer` is theirs, null until asked. Accepting puts the card into the graveyard and deals the damage
   * to that player; declining asks the next one, and when none is left the card goes into the controller's hand. See rules/any-opponent-may.ts.
   */
  | {
      readonly kind: 'anyOpponentMay';
      readonly card: ObjectId;
      readonly damage: number;
      readonly seats: readonly SeatId[];
      readonly answer: boolean | null;
    }
  /** Run one effect node of the resolving spell or ability. */
  | {
      readonly kind: 'effect';
      readonly effect: Effect;
      /** `forEachCreatedToken` (CR 400.7j): what `moved` names while this effect runs, the one token it is done for. */
      readonly moved?: readonly ObjectId[];
      readonly as?: SeatId;
      /** The player whose `playersMay` answer declined this `otherwise` effect (D-576). */
      readonly declinedBy?: SeatId;
      /**
       * One instruction of a `sequence` (CR 608.2c: the instructions are followed in the order written): what the instructions before it did has happened,
       * so `continueResolution` checks those events for triggers against the game as it is now, before this one runs (CR 603.2, 603.4, 603.7a, 603.8, 603.10).
       */
      readonly step?: true;
    }
  /**
   * One player's "may" of a `playersMay` effect (D-210): `seat` is asked (a `confirmOptional`, answered by that player); when they accept, `effect` runs, as
   * `as` when it is set (that player is "you" in it); when they decline, `otherwise` runs as the controller. `answer` is null until they answer.
   */
  | {
      readonly kind: 'playerMay';
      readonly seat: SeatId;
      readonly effect: Effect;
      readonly as?: SeatId;
      readonly otherwise?: Effect;
      readonly answer: boolean | null;
      /**
       * CR 101.4, 608.2d: with several players the answers are collected first, in APNAP order, and only then does anything happen (every accepted effect, and every `otherwise`): this
       * instruction is the one of the first player; `later` are the players asked after, `held` the answers so far. Absent for one player.
       */
      readonly together?: {
        readonly later: readonly { readonly seat: SeatId; readonly as?: SeatId }[];
        readonly held: readonly {
          readonly seat: SeatId;
          readonly as?: SeatId;
          readonly answer: boolean;
        }[];
      };
    }
  /**
   * CR 701.21: sacrifice one permanent (checked against its controller as it runs). Emits
   * `sacrificed` after the zone change.
   */
  | {
      readonly kind: 'sacrifice';
      readonly object: ObjectId;
      readonly seat?: SeatId;
      /** Exploit (CR 702.110b): the creature whose exploit ability this sacrifice is part of; an `exploited` event is emitted just before the permanent moves. */
      readonly exploiter?: ObjectId;
      /** The last-known information of this permanent was recorded as the event of several leaving together began (D-283, `MoveRequest.lkiRecorded`). */
      readonly lkiRecorded?: true;
    }
  /**
   * "Each player chooses a party from among creatures they control, then sacrifices the rest" (Stick Together, CR 700.8d, 701.21a, 101.4): `seat` chooses now (`chooseParty`
   * decision); `later` are the players who choose after, in APNAP order, `held` what the earlier ones kept. Nothing is sacrificed until the last has chosen.
   */
  | {
      readonly kind: 'chooseParty';
      readonly seat: SeatId;
      readonly later: readonly SeatId[];
      readonly held: readonly { readonly seat: SeatId; readonly party: readonly ObjectId[] }[];
      /** The party the answer chose; null until asked. */
      readonly chosen: readonly { readonly type: PartyType; readonly object: ObjectId }[] | null;
    }
  /**
   * CR 608.2d: the controller chooses permanents to sacrifice. `chosen` is null until asked (or
   * chosen automatically); then the choice is run as sacrifice instructions.
   */
  | {
      readonly kind: 'chooseSacrifice';
      readonly filter: ObjectFilter;
      readonly count: number;
      /** Exploit (CR 702.110b): the creature whose exploit ability asks for the sacrifice (`SacrificeEffect.exploit`); passed on to the sacrifice instructions. */
      readonly exploiter?: ObjectId;
      /** "Any number of other permanents" (`ChooseSelector.anyNumber`, D-135): none to all of the candidates; `count` is 0. */
      readonly anyNumber?: true;
      /** "One or more" (`ChooseSelector.atLeastOne`, D-187): with `anyNumber`, at least one of the candidates. */
      readonly atLeastOne?: true;
      /** "Up to three Zombies" (`ChooseSelector.upTo`, CR 701.21a): none up to `count` of the candidates, even when there are no more than `count`. */
      readonly upTo?: true;
      /** "A creature with the greatest power among creatures they control" (`ChooseSelector.greatest`, D-135). */
      readonly greatest?: 'power' | 'toughness' | 'manaValue';
      /** "A creature with the least power among creatures they control" (`ChooseSelector.least`). */
      readonly least?: 'power' | 'toughness' | 'manaValue';
      /** "Sacrifice one of them" (`ChooseSelector.fromTriggerSources`): only the permanents that dealt the combat damage of the batch trigger. */
      readonly fromTriggerSources?: true;
      /** "That dealt combat damage to you this turn" (`ChooseSelector.dealtCombatDamageToYou`): only the permanents that dealt combat damage to the controller of the ability this turn. */
      readonly dealtCombatDamageToYou?: true;
      /** "A tenth of the creatures they control, rounded up" (`ChooseSelector.fractionOfOwn`): the number to sacrifice is worked out for the player who chooses; `count` is 0. */
      readonly fractionOfOwn?: { readonly divisor: number; readonly round: 'up' | 'down' };
      /**
       * `keepOrSacrifice` (Slaughter the Strong, CR 608.2d, 701.21a): the player chooses which of the permanents that match to keep, with total power at most this number
       * (a `choosePermanent` decision of purpose 'keep'), and the others (not the ones that can't be sacrificed) are sacrificed; `chosen` is then the ones to sacrifice. `count` is 0.
       */
      readonly keepPowerAtMost?: number;
      /** `keepOrSacrifice` with `keepAtMost` (Archfiend of Depravity): the player keeps at most this many of the permanents that match, instead of a total power. */
      readonly keepCountAtMost?: number;
      /** `balance` (Magus of the Balance): the player keeps exactly this many of the permanents that match (all of them when they control no more), the rest are sacrificed. `count` is 0. */
      readonly keepCountExactly?: number;
      readonly chosen: readonly ObjectId[] | null;
      /** The player who sacrifices, when it is not the controller of the effect ("defending player sacrifices"). */
      readonly seat?: SeatId;
      /**
       * "Each player sacrifices a creature" (CR 101.4, cleanup C): the players who choose after `seat`, in APNAP order, and what the earlier
       * ones chose. Nothing is sacrificed until the last has chosen; then every creature chosen is sacrificed at once.
       */
      readonly together?: {
        readonly later: readonly SeatId[];
        readonly held: readonly {
          readonly seat: SeatId;
          readonly objects: readonly ObjectId[];
          /** No permanent the player controls matched, so they could not sacrifice (`ThisWayCounts.couldntSacrifice`). */
          readonly couldnt?: true;
        }[];
      };
    }
  /**
   * CR 608.2d: an effect that moves a permanent the controller chooses
   * ("return a land you control to its owner's hand"): the controller chooses `count` permanents
   * they control that match `filter`. `chosen` is null until asked (or chosen automatically); then
   * the choice is run as move instructions to `to`. See rules/move-choice.ts.
   */
  /**
   * "You may tap X untapped Myr you control" (`tap` with a `choose` selector, D-139, CR 701.26a): the controller chooses among the
   * untapped permanents they control that match (`anyNumber`: none to all, else exactly `count`, or all of them when no more match)
   * and the chosen are tapped. See rules/tap-choice.ts.
   */
  /**
   * "Reselect which player or permanent target attacking creature is attacking" (`reselectAttack`, D-139, CR 508.7): the controller of
   * the effect chooses `object`'s new attack target with a `chooseOption` decision (`purpose` 'attackTarget'), unless it has no other
   * target. `chosen` is the option answered (see rules/reselect-attack.ts), null until then.
   */
  | {
      readonly kind: 'reselectAttack';
      readonly object: ObjectId;
      readonly chosen: string | null;
      /** CR 508.4: only this player and the planeswalkers they control may be chosen (an effect that names "that player or a planeswalker they control"). */
      readonly among?: SeatId;
      /** CR 508.4 (Tahngarth, First Mate): only these players and planeswalkers may be chosen, the ones the effect names ("a player or planeswalker that opponent is attacking"). */
      readonly amongTargets?: readonly AttackTarget[];
      /** "Reselect which player ..." (CR 508.7): only players are offered, never a planeswalker or a battle. */
      readonly playersOnly?: true;
    }
  /**
   * "For each of those permanents, choose a different opponent. Each opponent gains control of the permanent for which they were chosen." (`assignControlToOpponents`, issue 81,
   * Dack Fayden): `objects` are the permanents in order and `free` the opponents not yet chosen; `pairs` are the choices made so far (a permanent and the seat chosen for it). `chosen` is the
   * option answered (`seat:<n>`), null until then. See rules/assign-control.ts.
   */
  | {
      readonly kind: 'assignControl';
      readonly objects: readonly ObjectId[];
      readonly free: readonly SeatId[];
      readonly pairs: readonly (readonly [ObjectId, SeatId])[];
      readonly chosen: string | null;
    }
  /**
   * "Redistribute any number of players' life totals." (`redistributeLifeTotals`, Reverse the Sands): `waiting` are the players still to be given a total, in turn order from the
   * controller, `totals` the totals not yet taken and `pairs` the choices made so far. `chosen` is the option answered (`life:<total>`), null until then. See rules/redistribute-life.ts.
   */
  | {
      readonly kind: 'redistributeLife';
      readonly waiting: readonly SeatId[];
      readonly totals: readonly number[];
      readonly pairs: readonly (readonly [SeatId, number])[];
      readonly chosen: string | null;
    }
  /**
   * "The Ring tempts you" (`ringTempts`, CR 701.54a, D-196): the controller of the effect gets the emblem if they have none (CR 701.54c), the
   * Ring has tempted them one more time, and they choose a creature they control to be their Ring-bearer (a `choosePermanent` decision of
   * purpose 'ringBearer', unless they control no creature or just one). `chosen` is the answer, null until then and until the emblem is
   * given. See rules/ring.ts.
   */
  | {
      readonly kind: 'ringTempts';
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "You may pair this creature with another unpaired creature you control" (`pair`, CR 702.95a, D-286): the effect of the two abilities soulbond stands for.
   * The controller is asked which creature (a `choosePermanent` decision of purpose 'soulbond', `min` 0) while there is one to pair with; `chosen` is the answer,
   * null until then, and an empty answer is a decline. See rules/soulbond.ts.
   */
  | {
      readonly kind: 'pair';
      readonly partner: 'choose' | 'triggerSubject';
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "Empower Jace N" (`empowerJace`, CR 701.71a, D-201): the controller creates a blue Jace planeswalker token if they control none, chooses a Jace
   * planeswalker token they control (a `choosePermanent` decision of purpose 'empowerJace', asked only with two or more) and puts `amount` loyalty
   * counters on it. `chosen` is the answer, null until then. See rules/empower.ts.
   */
  | {
      readonly kind: 'empowerJace';
      readonly amount: number;
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "Amass Zombies N" (`amass`, CR 701.47a, D-367): the controller creates a 0/0 black `subtype` Army creature token if they control no Army creature, chooses an
   * Army creature they control (a `choosePermanent` decision of purpose 'amass', asked only with two or more), puts `amount` +1/+1 counters on it and, if it is not
   * a `subtype`, it becomes one in addition to its other types for good. `chosen` is the answer, null until then. See rules/amass.ts.
   */
  | {
      readonly kind: 'amass';
      readonly subtype: Subtype;
      readonly amount: number;
      /** The token (if one was to be made) has been made: the instruction is at the choice of the Army. */
      readonly made?: true;
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "Bolster N" (`bolster`, CR 701.39a): the controller chooses a creature they control with the least toughness (a `choosePermanent` decision of purpose 'bolster', asked
   * only with a tie) and puts `amount` +1/+1 counters on it. `chosen` is the answer, null until then. See rules/bolster.ts.
   */
  | {
      readonly kind: 'bolster';
      readonly amount: number;
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "Distribute a number of +1/+1 counters ... among any number of creatures you control" (`distributeCountersAmong`, CR 608.2d): the controller chooses one counter at a time which
   * of `among` (read when the effect started) gets it (a `choosePermanent` decision of purpose 'distributeCounters', not asked when only one could take it). `left` counters are still to
   * give out, `given` is what each object has been given so far (in the order first chosen); when `left` is 0 each share is put on its object as one placement. `chosen` is the answer to
   * the question now asked, null until then. See rules/distribute-among.ts.
   */
  | {
      readonly kind: 'distributeCounters';
      readonly counter: string;
      readonly among: readonly ObjectId[];
      readonly left: number;
      readonly given: readonly { readonly object: ObjectId; readonly count: number }[];
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "Populate" (`populate`, CR 701.36a, D-639): the controller chooses a creature token they control (a `choosePermanent` decision of purpose 'populate', asked only with two or
   * more) and creates a token that is a copy of it. `chosen` is the answer, null until then. See rules/populate.ts.
   */
  | {
      readonly kind: 'populate';
      /**
       * Twilight Diviner (`copyOneOfTriggerCards`, CR 603.2c, 707.2): the creature is chosen among these permanents (the batch that triggered the ability, the ones still on the
       * battlefield) instead of among the creature tokens the controller controls, and the decision's purpose is 'copyTrigger'.
       */
      readonly among?: readonly ObjectId[];
      /** CR 110.5b (Ghired, Conclave Exile): the token enters tapped. */
      readonly tapped?: true;
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "Move any number of +1/+1 counters from this creature onto other creatures" (`moveCountersOnto`, issue 230): one counter at a time, a `choosePermanent` decision of purpose
   * 'moveCounters' (`min` 0, `max` 1) names the permanent it goes onto, or none to stop. `chosen` is the answer, null until then. See rules/move-counters.ts.
   */
  | {
      /**
       * "Blight 1" (`blight`, CR 701.68a): the controller puts `count` -1/-1 counters on a creature they control; a `choosePermanent` decision of purpose 'blight' (not `forCost`) asks which
       * when more than one can take them. `chosen` is the answer, null until then. See rules/blight-effect.ts.
       */
      readonly kind: 'blight';
      readonly count: number;
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "Remove any number of counters from among permanents", "Remove up to three counters from target permanent", "Move a counter from target permanent onto a second target
   * permanent" (`removeChosenCounters`, `moveCounter`; CR 122.1, 122.5): one counter at a time, a `chooseOption` decision of purpose 'counterPick' says which. `objects` are the permanents the
   * counters may come off, read when the effect started; `to` the permanent a move puts the counter on (null for a removal); `left` the counters that may still be taken (null: any number);
   * `removed` the counters taken so far; `chosen` the answer (an option of the decision), null until then. See rules/counter-pick.ts.
   */
  | {
      readonly kind: 'counterPick';
      /** `add`: `addChosenCounters`, one kind of counter for each permanent, all put as the player stops (`added`). */
      readonly mode: 'remove' | 'move' | 'add';
      readonly added?: readonly { readonly object: ObjectId; readonly counter: string }[];
      readonly objects: readonly ObjectId[];
      readonly to: ObjectId | null;
      readonly left: number | null;
      readonly removed: number;
      readonly chosen: string | null;
      /** A move that takes "any number of counters": the player may stop (`left` is null), as a removal may (Resourceful Defense). */
      readonly anyNumber?: true;
      /** Only counters of this kind may be taken ("move any number of +1/+1 counters", "remove a hit counter"); left out, any kind. */
      readonly counterKind?: string;
      /** A removal that may not stop before it has taken `left` counters or has none left to take (no "Done" option). */
      readonly required?: true;
    }
  | {
      readonly kind: 'moveCounters';
      readonly counter: string;
      readonly to: ObjectFilter;
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * Permanents instructed to connive at the same time (`connive`, CR 701.50c, D-223): `pending` are the ones still to connive, each with the player who
   * controls it (or last controlled it, if it is no longer on the battlefield: CR 701.50b). The first player in APNAP order who controls one or more of them
   * chooses one of them (a `choosePermanent` decision of purpose 'conniveOrder', asked only when that player has more than one) and it connives: its controller
   * draws a card, then discards a card (and a nonland card discarded puts a +1/+1 counter on it if it is still on the battlefield); then this instruction
   * comes again for the rest. `chosen` is the answer, null until then. See rules/connive.ts.
   */
  | {
      readonly kind: 'conniveNext';
      /** CR 701.50d: how many cards each connive draws and discards (1 for the plain connive of CR 701.50a). */
      readonly count: number;
      readonly pending: readonly { readonly object: ObjectId; readonly seat: SeatId }[];
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "For each player, you choose from among the permanents that player controls an artifact, a creature, an enchantment, and a planeswalker. Then each player
   * sacrifices all other nonland permanents they control" (D-231, `rules/spare.ts`): `players` are the players, active player first, `types` the card types of the
   * choices; `step` counts the (player, type) choices made, `spared` is what has been chosen, `chosen` the answer to the choice now asked (null until then).
   */
  | {
      readonly kind: 'spare';
      /** D-484: each of `players` chooses among their own permanents and sacrifices all the rest, lands too (`sparePermanents.own`); absent: the controller chooses and the lands stay. */
      readonly own?: true;
      /** Promise of Loyalty (`sparePermanents.own`): only permanents of `types` are sacrificed; `counter` goes on each kept; `cantAttackYou` bars each kept from attacking the controller. */
      readonly typesOnly?: true;
      /** Cataclysmic Gearhulk (`sparePermanents.own.nonland`): lands are neither chosen nor sacrificed. */
      readonly nonland?: true;
      readonly counter?: string;
      readonly cantAttackYou?: true;
      /** Divine Reckoning (`sparePermanents.own.destroy`): the permanents not kept are destroyed together, not sacrificed. */
      readonly destroy?: true;
      readonly players: readonly SeatId[];
      readonly types: readonly CardType[];
      readonly step: number;
      readonly spared: readonly ObjectId[];
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "Choose a creature card in an opponent's graveyard, then that player chooses a creature card in your graveyard. You may return those cards to the battlefield under their
   * owners' control" (`returnGraveyardPair`, D-272, `rules/graveyard-pair.ts`): `stage` is the step that comes next. `theirs`: the controller chooses a card of `cardType` among the
   * graveyards of their opponents. `mine`: the owner of that card chooses one in the controller's graveyard. `ask`: the controller may return the cards chosen (`answer` is null until
   * they answer; declining drops the instruction). `theirs` and `mine` are the cards chosen so far; `chosen` is the answer to the question being asked, null until then.
   */
  | {
      readonly kind: 'graveyardPair';
      readonly cardType: CardType;
      readonly stage: 'theirs' | 'mine' | 'ask';
      readonly theirs: ObjectId | null;
      readonly mine: ObjectId | null;
      readonly chosen: readonly ObjectId[] | null;
      readonly answer: boolean | null;
    }
  /**
   * "An opponent chooses one of the exiled cards. You put that card on the bottom of your library and return the other to the battlefield tapped" (D-232,
   * `splitCostExiled`): `seat` is the opponent who chooses, `cards` the cards the cost exiled that are still in exile, `chosen` the answer (null until then).
   */
  | {
      readonly kind: 'splitExiled';
      readonly seat: SeatId;
      readonly cards: readonly ObjectId[];
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "..., then you may have this creature become a copy of an artifact or creature card from among those cards" (D-232, `becomeCopyOfCard`): `cards` are the candidates,
   * `objects` the permanents that become the copy; `chosen` is the answer of the controller when there are several (null until then).
   */
  | {
      readonly kind: 'copyFromCards';
      readonly cards: readonly ObjectId[];
      readonly objects: readonly ObjectId[];
      readonly chosen: readonly ObjectId[] | null;
      /**
       * Set by a permanent that transforms into a face with `asTransforms` (CR 701.27, 712.18): the copy is made for good, its name stays the one the new face gives, and `except` and
       * `counters` are the ones of that replacement (`rules/transform-copy.ts`).
       */
      readonly transform?: Extract<Replacement, { kind: 'asTransforms' }>;
    }
  /**
   * "Starting with you, each player may choose an artifact or enchantment you don't control. Destroy each permanent chosen this way." (`eachPlayerChoosesDestroy`, issue 105): the
   * players still to choose in order (`seats`), what was chosen so far (`picked`) and the answer to the question just asked (`chosen`, null until then). See rules/choose-each.ts.
   */
  | {
      readonly kind: 'chooseEach';
      readonly filter: ObjectFilter;
      /**
       * `chooseOnePerOpponentDestroy` (CR 608.2d): the controller of the effect chooses, for each of the opponents in `seats`, exactly one permanent that opponent controls; `seats`
       * are then the opponents still to choose for, and the question is asked of the controller.
       */
      readonly perOpponent?: true;
      /**
       * `eachPlayerGainsChosenFromRight` (Inniaz, CR 608.2d): the controller of the effect chooses, for each player in `seats`, one permanent the player to that player's right controls;
       * `takes` keeps each choice with the player it is for, and once none is left they are all given at once.
       */
      readonly fromRight?: true;
      /** `eachPlayerChoosesCounter` (Eye of Doom): each player chooses one permanent, `takes` keeps who chose it, and each then puts this counter on it, all together. */
      readonly counter?: string;
      /** With `fromRight` (`eachPlayerChoosesFromNext`): each player of `seats` chooses their own, from the next player this way. */
      readonly fromNext?: 'left' | 'right';
      readonly takes?: readonly { readonly taker: SeatId; readonly object: ObjectId }[];
      /** `chooseOnePerOpponentDestroy` with `greatest`: the choice for each opponent is limited to their permanents with the greatest value of this stat among the candidates. */
      readonly greatest?: 'power' | 'toughness' | 'manaValue';
      /** `chooseOnePerOpponentDestroy` with `atRandom`: only one permanent chosen is destroyed, picked at random among those without indestructible. */
      readonly atRandom?: true;
      /**
       * `controllersMayExile` (Disorienting Choice, CR 608.2d): the permanents chosen, in `filter`'s place: each seat of `seats` is asked which of the ones it controls it exiles (any number, none included),
       * and every permanent picked is exiled together at the end instead of destroyed.
       */
      readonly mayExile?: readonly ObjectId[];
      readonly seats: readonly SeatId[];
      readonly picked: readonly ObjectId[];
      readonly chosen: readonly ObjectId[] | null;
    }
  | {
      readonly kind: 'chooseTap';
      readonly filter: ObjectFilter;
      readonly count: number;
      readonly anyNumber?: true;
      /** "Untap up to three lands" (D-216): the tapped permanents the filter matches, none up to `count`, are untapped instead of tapped. */
      readonly untap?: true;
      /**
       * "You may turn a permanent you control face up" (`turnFaceUp` with a `choose` selector, CR 608.2d, 701.40g): the face-down permanents the controller controls that the filter matches
       * (`upTo`: the controller chooses none or `count`) are turned face up instead of tapped. See rules/turn-face-up.ts.
       */
      readonly turnUp?: true;
      /**
       * `tapForEachOpponent` (Nihiloor, CR 603.12, 608.2d): one question for each opponent in `remaining` (up to one permanent, none chosen before), the answers kept in `picks`; once
       * none remains every pick is tapped at once and the `reflexive` ability is created for each, about its opponent and carrying its permanent.
       */
      readonly perOpponent?: {
        readonly remaining: readonly SeatId[];
        readonly picks: readonly { readonly player: SeatId; readonly object: ObjectId }[];
        readonly reflexive: Extract<Effect, { readonly kind: 'reflexive' }>;
      };
      readonly upTo?: true;
      readonly chosen: readonly ObjectId[] | null;
    }
  | {
      /**
       * "As this Aura is turned face up, you may attach it to a creature" when an effect turns it up (`asTurnedFaceUpAttach`, Gift of Doom, CR 702.37e, 701.3): its controller may choose a permanent
       * `filter` matches that `object` could be attached to (a `choosePermanent` of purpose `auraHost`, `min` 0), and it becomes attached to it. `chosen` is the answer, null until asked.
       */
      readonly kind: 'turnUpAttach';
      readonly object: ObjectId;
      readonly filter: ObjectFilter;
      readonly chosen: readonly ObjectId[] | null;
    }
  | {
      /**
       * "As this creature is turned face up, you may choose another creature ... it becomes a copy of that creature" when an effect turns it up (`entersAsCopy` with `orTurnedFaceUp`, Vesuvan
       * Shapeshifter, CR 708.11, 707.9): its controller may choose a permanent the rule's `what` matches (a `choosePermanent` of purpose `turnUpCopy`, `min` 0), and it becomes a copy of it. The
       * `turnedFaceUp` event comes out after the copy is made, so what it triggers is read from the copy. `chosen` is the answer, null until asked.
       */
      readonly kind: 'turnUpCopy';
      readonly object: ObjectId;
      readonly chosen: readonly ObjectId[] | null;
    }
  | {
      /** `attachChosen` (Cass, Hand of Vengeance, CR 701.3, 608.2d): the controller chooses which of the permanents `filter` matches are attached to `host`. */
      readonly kind: 'chooseAttach';
      readonly filter: ObjectFilter;
      /** The permanent they become attached to; absent when the host is a player (`player`). */
      readonly host?: ObjectId;
      /** CR 303.4c (Ardenn): the player they become attached to; only Auras that enchant players can. */
      readonly player?: SeatId;
      readonly chosen: readonly ObjectId[] | null;
    }
  | {
      readonly kind: 'chooseMove';
      readonly filter: ObjectFilter;
      readonly count: number;
      readonly to: 'hand' | 'graveyard' | 'library' | 'battlefield' | 'exile' | 'command';
      /** `moveToZone.faceDown` (Kheru Mind-Eater, CR 406.3): the cards are exiled face down. */
      readonly faceDown?: true;
      /** `eachOpponentChoosesGraveyardCard` with `own`: the cards are in the graveyard of whoever chooses (`seat`), not in one fixed graveyard. */
      readonly ownGraveyard?: true;
      /** A later move of the cards several players chose: `lastMoved` keeps what the moves before it put somewhere (CR 608.2c). */
      readonly keepMoved?: true;
      /** `eachPlayerReturnsFromGraveyard`: `chosenType` of the filter is the creature type the chooser (`seat`) chose (`ResolutionContext.chosenCreatureTypeBySeat`). */
      readonly ownChosenType?: true;
      /** The player who chooses among the cards they own (`exileOwnGraveyardCard`, D-231): the controller of the effect when left out. */
      readonly seat?: SeatId;
      /**
       * CR 101.4, 701.13 (`exileOwnGraveyardCard` with several players): the players choose in APNAP order and the cards move together once the last has chosen. This instruction is the one of
       * the first player; `later` are the players who choose after, `held` the cards chosen so far (`automatic`: the engine chose them, there being no more candidates than needed).
       */
      readonly together?: {
        /** "Each opponent chooses a creature card in your graveyard that hasn't been chosen" (`eachOpponentChoosesGraveyardCard`): the cards held so far are not offered again, and all the cards held move as one batch. */
        readonly distinct?: true;
        /** With `distinct` (`eachPlayerMayPutFromHand`): the seats whose cards entered are kept as `thisWay` `putBy` and `playersPut` (CR 608.2c: "each opponent who didn't"). */
        readonly recordBy?: true;
        /** "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield" (`ChooseSelector.eachGraveyard` to the battlefield, CR 608.2d): the graveyards still to choose from, in turn order; the chooser stays the same. */
        readonly laterGraveyards?: readonly SeatId[];
        readonly later: readonly SeatId[];
        readonly held: readonly {
          readonly seat: SeatId;
          readonly cards: readonly ObjectId[];
          readonly automatic: boolean;
        }[];
      };
      /** The choice in `chosen` was made by the engine (there were no more candidates than needed): the event says so. */
      readonly automatic?: true;
      /** Issue 102 (Dauthi Voidwalker): the card chosen is not moved; the controller may play it this turn (`mayPlay`), without paying its mana cost when `free`. */
      readonly permit?: {
        readonly free?: true;
        /** Mission Briefing (CR 608.2d, 601.2): the card chosen in the graveyard may be cast this turn (`mayCast` of what was chosen), its spell exiled instead of going to a graveyard when `exileInstead`. */
        readonly cast?: { readonly exileInstead?: true };
      };
      /** The player who is asked, when it is not the owner of the cards (`ChooseSelector.chosenBy`, issue 102: "of an opponent's choice"): `seat` or the controller when left out. */
      readonly decider?: SeatId;
      /** The nonland cards that really go to exile are counted as `thisWay` `exiledNonland` (D-231). */
      readonly countsNonland?: true;
      readonly position: 'top' | 'bottom' | number;
      /** "You may ..." (`ChooseSelector.optional`, D-139): none up to `count` are chosen. */
      readonly optional?: true;
      /** "Put a creature card from defending player's hand" (`ChooseSelector.fromHandOf`): the candidates are the cards in the hand of this player, not the chooser's. */
      readonly handOf?: SeatId;
      /** `moveToZone.discard` (CR 701.9): the cards chosen from the hand of `handOf` are discarded by that player instead of moved. */
      readonly discard?: true;
      /** The hand of `handOf` was revealed for this choice (`ChooseSelector.revealHand`). */
      readonly shown?: true;
      /** "From your hand or graveyard" (`ChooseSelector.alsoGraveyard`, D-544): the cards of the graveyard are candidates besides those of the hand `filter` names. */
      readonly alsoGraveyard?: true;
      /** "From your hand or from the command zone" (`ChooseSelector.alsoCommand`): the cards of the command zone are candidates besides those of the hand `filter` names. */
      readonly alsoCommand?: true;
      /**
       * "Put an Aura card from your hand onto the battlefield attached to it" (`moveToZone.attachTo` with a choice of cards, CR 303.4f, 303.4g; Liberated Livestock): the permanent the card enters
       * attached to, already worked out. Only the cards that can enter attached to it are candidates (an Aura its enchant ability allows it to; any Equipment or other card, with no
       * attachment where that is not possible); an Aura then enters attached to it, with no question.
       */
      readonly attachTo?: ObjectId;
      /**
       * The cards were to enter attached to an object (`moveToZone.attachTo`) that was gone as the effect resolved (CR 301.5e, 303.4i): an Aura is not a candidate (it would stay where
       * it is), and any other card enters unattached. Absent when the object is there (`attachTo`) or the effect names none.
       */
      readonly attachGone?: true;
      /** Moving a card chosen from the hand or the graveyard onto the battlefield (D-139): how it enters. */
      readonly tapped?: boolean;
      readonly controller?: 'owner' | 'you';
      readonly withCounters?: EntryCounter | readonly EntryCounter[];
      /** "Manifest a card from your hand" (`moveToZone.faceDownAs` `manifest`, CR 701.40a): the card chosen enters the battlefield face down, manifested. */
      readonly entersFaceDown?: 'manifest';
      /**
       * "You may put a land card from among them into your hand" (`ChooseSelector.fromMoved`, D-411): the only cards that can be chosen, the new objects the effect
       * before it moved (`ResolutionContext.lastMoved`), when the choice was made; the instruction also starts `performed` again, as a "you may" does (D-135).
       */
      readonly among?: readonly ObjectId[];
      /** "Return one of them to its owner's hand" (`ChooseSelector.fromTriggerSources`, Kaito, Dancing Shadow, CR 603.2c): the only permanents that can be chosen. */
      readonly amongPermanents?: readonly ObjectId[];
      /** "Mill three cards, then return a land card from your graveyard to your hand. If you can't, ..." (`ChooseSelector.startsDid`, CR 608.2c): the choice starts `performed` again, as an offer does. */
      readonly startsDid?: true;
      /** `ChooseSelector.fromAnyGraveyard` (issue 159): the cards may be in the graveyard of any player (with `among` the moved ones only, without it every graveyard's). */
      readonly anyOwner?: true;
      /** "Any number of cards ... with four or more card types among them" (`ChooseSelector.anyNumber` with `minCardTypes`): none, or any number of cards with at least this many card types together. */
      readonly anyNumber?: true;
      readonly minCardTypes?: number;
      /** "Any number of permanent cards with different names from your graveyard" (`ChooseSelector.differentNames`, CR 201.2b): no two of the cards chosen share a name. */
      readonly differentNames?: true;
      /** "Exile up to one card of each card type from defending player's graveyard" (`ChooseSelector.onePerCardType`, CR 205.2a): no two of the cards chosen share a card type. */
      readonly onePerCardType?: true;
      /** "Any number of artifact creature cards with total mana value 6 or less" (`ChooseSelector.totalManaValueAtMost`, CR 202.3): the cards chosen together stay within this total. */
      readonly totalManaValueAtMost?: number;
      /** "Any number of other creature cards with total power X or less" (`ChooseSelector.totalPowerAtMost`, CR 208.1): the cards chosen together stay within this total power, read as the choice begins. */
      readonly totalPowerAtMost?: number;
      /** "A card from each graveyard" (`ChooseSelector.eachGraveyard`): the candidates are the cards in this player's graveyard (the chooser is still `seat` or the controller). */
      readonly graveyardOf?: SeatId;
      /** "Exiled with this Saga" (`moveToZone.linked`, CR 607.2a): the permanent that remembers the cards exiled. */
      readonly linkTo?: ObjectId;
      /** "Put onto the battlefield with this ability" (`moveToZone.putWithSource`, CR 400.7): the permanent whose ability puts the card there; the new permanent remembers it (`GameObject.putWith`). */
      readonly putWith?: ObjectId;
      /** "Exile them until this Vehicle leaves the battlefield" (`moveToZone.until`, CR 610.3): the permanent whose leaving returns the cards exiled. */
      readonly untilLeaves?: ObjectId;
      /** "A creature with the greatest mana value among creatures they control" (`ChooseSelector.greatest` / `least` of a `moveToZone` with `player`, or of a choice with `players`): the choice is among the candidates with the greatest (smallest) value of the stat. */
      readonly greatest?: 'power' | 'toughness' | 'manaValue';
      readonly least?: 'power' | 'toughness' | 'manaValue';
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * CR 701.23 (Search): `seat` looks through their own library (the controller of the effect, or
   * another player the effect names). `accepted` is null until a "may" search (`search.optional`)
   * has been answered by `seat`, and true for a search that is not optional; a declined search ends
   * here and does nothing, not even the shuffle. `chosen` is null until they have chosen the cards
   * found (a search with no card to find never asks); then the cards are revealed if the effect
   * says so, moved, and `seat`'s library is shuffled if the effect says so.
   */
  | {
      readonly kind: 'search';
      readonly search: Extract<Effect, { kind: 'search' }>;
      readonly seat: SeatId;
      readonly accepted: boolean | null;
      readonly chosen: readonly ObjectId[] | null;
      /** `search.maxAmount` of `statGapToMost` (Scholarship Sponsor, CR 608.2c): the most cards each searching player may find, read for that player as "you"; `search.max` is unread. */
      readonly maxBySeat?: Readonly<Record<number, number>>;
      /** `search.controlledBy` (CR 110.2a, Yavimaya Dryad): the player the cards found enter the battlefield under the control of, resolved as the search began. */
      readonly controlSeat?: SeatId;
      /** `search.mayPut` (CR 608.2d): the answer of the searching player to "put that card onto the battlefield?": absent until the card is found, `null` once the search and the reveal have happened and the question is pending (or being asked), the answer after it. */
      readonly put?: boolean | null;
      /** `search.opponentPicks` (Gifts Ungiven): the player who picks among the cards found, resolved as the search began. */
      readonly pickSeat?: SeatId;
      /** ... the cards found, while `pickSeat` is asked: `chosen` is then their answer. */
      readonly pickFrom?: readonly ObjectId[];
      /** A player who couldn't search (`cantSearchLibraries`) and was held in a group search: the library is not counted as searched (CR 701.23). */
      readonly unsearched?: true;
      /**
       * CR 701.23i, 101.4: with several players, each looks at their library, then they decide in APNAP order which cards to find, and only then do the cards move and the libraries
       * get shuffled. This instruction is the one of the first player; `later` are the players who decide after, `held` what each did so far (`accepted` false: a "may" search they
       * declined; `chosen`: the cards found, none being an answer too). Absent for one player.
       */
      readonly together?: {
        readonly later: readonly SeatId[];
        readonly held: readonly {
          readonly seat: SeatId;
          readonly accepted: boolean;
          readonly chosen: readonly ObjectId[];
          readonly unsearched?: true;
        }[];
      };
    }
  /**
   * "Look at the top three cards of your library. Put one of them into your hand, put one of them on the bottom of your library, and exile one
   * of them" (`lookAndSplit`, D-216): `toHand` and `toBottom` are the piles once chosen (undefined until then); `chosen` is the answer of the
   * question being asked. See rules/look-split.ts.
   */
  | {
      readonly kind: 'lookSplit';
      readonly seat: SeatId;
      readonly count: number;
      readonly hand: number;
      readonly bottom: number;
      readonly exile: number;
      /** `lookAndSplit.top`: the pile left on top of the library, chosen after the hand (`toTop` once chosen); the cards left then go to the bottom, unasked. */
      readonly top?: number;
      readonly toTop?: readonly ObjectId[];
      readonly toHand?: readonly ObjectId[];
      readonly toBottom?: readonly ObjectId[];
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your graveyard." (`revealAndSeparate`,
   * D-303, CR 700.3): `seat` is the controller, who receives the piles; `separator` makes them and `chooser` picks which goes where; `cards` are the cards revealed, top first, still
   * in the library. `chosen` is the answer to the question being asked (the cards of pile 1 while the separator is asked); `first` is pile 1 once made; `pick` the pile that was
   * chosen. See rules/pile-separate.ts.
   */
  | {
      readonly kind: 'pileSeparate';
      readonly seat: SeatId;
      readonly separator: SeatId;
      readonly chooser: SeatId;
      readonly cards: readonly ObjectId[];
      readonly chosenTo: 'hand' | 'graveyard' | 'battlefield';
      readonly otherTo: 'hand' | 'graveyard' | 'libraryBottom';
      readonly faceDownPile?: true;
      /** `exile` (`separateMovedPiles`, Boneyard Parley, CR 700.3c): the cards are in exile, not in a library, while they are sorted; `chosenTo` 'battlefield' puts the pile chosen onto the battlefield under the controller's control. */
      readonly zone?: 'exile';
      readonly first?: readonly ObjectId[];
      readonly chosen: readonly ObjectId[] | null;
      readonly pick?: 1 | 2;
    }
  /**
   * "Each opponent separates the creatures they control into two piles. For each opponent, you choose one of their piles. Each opponent sacrifices the creatures in their chosen pile." (`opponentsSacrificePile`,
   * Make an Example, CR 700.3, 701.21): `seats` are the opponents, in turn order; `separated` the piles made so far (one entry per opponent, in that order), `picks` the piles chosen so far (the
   * same order). `chosen` is the answer of the opponent now separating (null until it is answered), `pick` the answer of the controller now choosing. See rules/creature-piles.ts.
   */
  | {
      readonly kind: 'creaturePiles';
      readonly seats: readonly SeatId[];
      readonly separated: readonly {
        readonly seat: SeatId;
        readonly first: readonly ObjectId[];
        readonly second: readonly ObjectId[];
      }[];
      readonly picks: readonly (1 | 2)[];
      readonly chosen: readonly ObjectId[] | null;
      readonly pick?: 1 | 2;
    }
  /**
   * "Each player separates all permanents they control into N piles. Then each player chooses one of their piles at random and sacrifices those permanents" (CR 700.3, 701.21, 101.4):
   * `seats` in turn order from the controller, `separated` the piles of those done, `building` the piles of the player now separating (all but the last are asked for), `chosen` the
   * answer to the question now asked. See rules/permanent-piles.ts.
   */
  | {
      readonly kind: 'permanentPiles';
      readonly count: number;
      readonly seats: readonly SeatId[];
      readonly separated: readonly {
        readonly seat: SeatId;
        readonly piles: readonly (readonly ObjectId[])[];
      }[];
      readonly building: readonly (readonly ObjectId[])[];
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "Target opponent chooses X cards from their hand" (`handCards`, Extract Brain, CR 608.2d, 402.3): `seat` chooses `count` of the `cards` of their hand, a `chooseCards` decision of
   * purpose `handChoice`; `chosen` is null until it is answered. The cards chosen stay in the hand and are what `moved` names afterwards. See rules/hand-cards.ts.
   */
  | {
      readonly kind: 'handCards';
      readonly seat: SeatId;
      readonly count: number;
      readonly cards: readonly ObjectId[];
      readonly chosen: readonly ObjectId[] | null;
      /** "Up to" (Vault 21: House Gambit): the player may choose fewer, none at all (`min` 0). */
      readonly upTo?: true;
      /** The cards chosen are revealed (CR 701.20a): a `cardsRevealed` event, and the decision shows them (`reveal`). */
      readonly reveal?: true;
      /** Urza's Bauble: `cards` holds the one card picked at random, which `seat` only looks at (a question with nothing to choose). */
      readonly lookOnly?: true;
    }
  /**
   * "An opponent chooses a nonland card exiled this way" (`opponentChoosesCard`, D-660, CR 608.2d): `seat` is the opponent who chooses, `cards` the cards of `moved` the filter
   * matches (face up in exile), `chosen` is null until the question is answered. The card chosen is left out of `moved` afterwards. See rules/choose-aside.ts.
   */
  | {
      readonly kind: 'opponentChoosesCard';
      readonly seat: SeatId;
      readonly cards: readonly ObjectId[];
      readonly chosen: readonly ObjectId[] | null;
      /** The controller chose (Tectonic Giant) and `moved` names the card chosen afterwards, not the others. */
      readonly keepChosen?: true;
      /** The cards are in libraries, revealed (Gift of Perfection), not in exile. */
      readonly zone?: 'library';
    }
  /**
   * "Each opponent chooses a different nonland card from among them" (`revealOpponentsChoose`, Manifold Insights, CR 101.4, 608.2d): `controller` revealed `cards`, of which `eligible` may be
   * chosen; `opponents` are the opponents still to choose, in turn order, `taken` the cards chosen so far and `chosen` the answer of the first of `opponents` (null until answered).
   * When nobody is left to choose, `taken` go to the controller's hand and the rest of `cards` to the bottom of the library in a random order. See rules/opponents-choose.ts.
   */
  | {
      readonly kind: 'graveyardUpkeep';
      /** Jötun Grunt (CR 702.24a): the controller, how many pairs the cost is, the cards picked and the answer to the latest question. */
      readonly seat: SeatId;
      readonly age: number;
      readonly taken: readonly ObjectId[];
      readonly chosen: readonly ObjectId[] | null;
    }
  | {
      readonly kind: 'opponentsChoose';
      /** Murmurs from Beyond: the chosen card goes to the graveyard and the rest to the hand. Absent: the chosen to the hand, the rest to the bottom. */
      readonly toGraveyard?: true;
      readonly cards: readonly ObjectId[];
      readonly eligible: readonly ObjectId[];
      readonly opponents: readonly SeatId[];
      readonly taken: readonly ObjectId[];
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "Exile the top four cards of your library in a face-down pile, then exile the top four cards in a face-up pile. An opponent chooses one of those piles. Put that pile into
   * your graveyard. Look at the cards in the other pile." (`exilePiles`, D-663, CR 700.3): the face-down pile is exiled by the moves that start the effect, the instruction then
   * exiles the face-up pile, has the first opponent in turn order pick a pile (`pick`, undefined until answered), puts the chosen pile into the graveyard and leaves the other as
   * `moved`. `first` is the face-down pile, once exiled. See rules/exile-piles.ts.
   */
  | {
      readonly kind: 'exilePiles';
      /** `second` exiles the face-up pile (the face-down one was exiled by the moves before it), `choose` asks the opponent, `finish` leaves the other pile as `moved`. */
      readonly stage: 'second' | 'choose' | 'finish';
      readonly count: number;
      /** The face-down pile: the new objects in exile (known from `choose` on). */
      readonly first: readonly ObjectId[];
      /** The pile that was not chosen, in the `finish` stage. */
      readonly second: readonly ObjectId[];
      readonly pick?: 1 | 2;
      /** The opponent who chooses a pile: the one the controller chose as the effect started, or the only one left (CR 608.2d, 801.5b). */
      readonly opponent?: SeatId;
    }
  /**
   * "As many times as you choose, you may exile the top card of your library" (`exileTopAnyNumber`, D-661): `answer` is null while the controller is asked whether to exile
   * the top card, true once they accepted (the card is exiled and the question comes again). See rules/exile-any-number.ts.
   */
  | { readonly kind: 'exileAnyNumber'; readonly answer: boolean | null }
  /**
   * "Return that creature to its owner's hand unless its controller has you draw a card" (`returnUnlessDraw`, CR 101.4, 608.2d, Decoy Gambit): `entries` are the creatures the
   * effect's targets named that are still legal, with the opponent who controls each, in the order those opponents choose (APNAP); `decisions` what each opponent who has chosen chose
   * (`draw` true: the controller draws), recorded as they answer. When all have chosen the controller draws and the creatures whose controllers did not choose the draw return together.
   * See rules/return-unless-draw.ts.
   */
  | {
      readonly kind: 'returnUnlessDraw';
      readonly entries: readonly { readonly object: ObjectId; readonly seat: SeatId }[];
      readonly decisions: readonly { readonly seat: SeatId; readonly draw: boolean }[];
    }
  /**
   * "Clash with an opponent" (`clash`, CR 701.30): `opponent` is the opponent who clashes with the controller (null until chosen, `chosen` the option answered, `seat:<n>`), `revealed` the card
   * each clashing player revealed and its mana value (null until they are revealed), `decisions` whether each player who revealed one has decided to put it on the bottom (in turn order), each recorded as the player answers. See rules/clash.ts.
   */
  | {
      readonly kind: 'clash';
      readonly opponent: SeatId | null;
      readonly chosen: string | null;
      readonly revealed:
        | readonly {
            readonly seat: SeatId;
            readonly card: ObjectId;
            readonly value: number;
          }[]
        | null;
      readonly decisions: readonly { readonly seat: SeatId; readonly bottom: boolean }[];
    }
  /**
   * "Look at the top six cards of your library. You may reveal an artifact card from among them and put it into your hand. Put the rest
   * on the bottom of your library in a random order" (`lookAtTop`, D-139), in two stages: `take` looks, asks which matching cards to take
   * (`chosen` is null until answered; no question when none matches) and moves them to the hand; `rest` puts `left` (the cards looked at
   * and not taken) where `rest` says. See rules/look-take.ts.
   */
  | {
      readonly kind: 'lookTake';
      /** `mayGraveyard`: the card not taken is being offered to the graveyard (`rest` `mayGraveyard`). */
      readonly stage: 'take' | 'rest' | 'mayGraveyard';
      readonly seat: SeatId;
      readonly count: number;
      readonly filter: ObjectFilter;
      readonly max: number;
      /** Where the cards taken go (`take.to`, D-145): the hand when left out. */
      readonly to?:
        | 'hand'
        | 'battlefield'
        | 'exileFaceDown'
        | 'exile'
        | 'castFree'
        | 'top'
        | 'manifest'
        | 'reveal';
      /** The library looked at is this player's, not the chooser's (`lookAtTop.from`, Gonti); the rest go to the bottom of it. */
      readonly libraryOf?: SeatId;
      /** With `exileFaceDown`: no permanent remembers the card (`take.to` `exileFaceDownUnlinked`). */
      readonly unlinked?: true;
      /** The fewest cards that must be taken when some match (`take.min`, D-145: Hideaway exiles one of them). */
      readonly min?: number;
      readonly tapped?: true;
      /** The counters the cards taken enter the battlefield with (`take.withCounters`, CR 122.6). */
      readonly withCounters?: EntryCounter | readonly EntryCounter[];
      /** Only a card with at most this mana value enters with `withCounters` (`take.countersIfManaValueAtMost`, CR 202.3). */
      readonly countersIfManaValueAtMost?: number;
      /** Only cards with this mana value or less may be taken (`take.manaValueAtMost`, D-145), worked out when the effect started. */
      readonly manaValueAtMost?: number;
      /** The most the mana values of the cards taken may add up to (`take.totalManaValue`, D-230). */
      readonly totalManaValue?: number;
      /** Every card the filter matches is taken, with no question (`take.all`, Animist's Awakening: "Put all land cards from among them onto the battlefield"). */
      readonly all?: true;
      /** The cards taken are not revealed (`take.hidden`, D-324): "Put two of them into your hand". */
      readonly hidden?: true;
      /** Each card taken costs this much life, paid one card at a time as the answer is in, and the player may take only as many as their life pays for (`take.payLife`, Moonlight Bargain, CR 119.4). */
      readonly payLife?: number;
      /** "If you don't, put a card from among them into your hand" (`take.elseAnyToHand`, CR 608.2c): when nothing was taken, one card of any kind goes to the hand, unrevealed. */
      readonly elseAnyToHand?: true;
      /** `take.castAny` (Ripple): every card that matches may be cast, one question after another. */
      readonly castAny?: true;
      /** `take.sameNameAsSubject` (Ripple): only cards with the name of the triggering spell. */
      readonly sameNameAsSubject?: true;
      /** Every card of the top is revealed to everyone (`revealAll`, D-396, CR 701.20a): "Reveal the top five cards of your library". */
      readonly revealAll?: true;
      /** `lookAtTop.movedIsRest`: the cards put into the graveyard are what `moved` names, not the cards taken. */
      readonly movedIsRest?: true;
      /** With `revealAll`: the cards have been revealed (the event came out), so the instruction asks the question now (D-396). */
      readonly revealed?: true;
      /** "... and up to one Elf card from among them into your hand" (`take.alsoHand`, Bounty of Skemfar): after the take, one more card this filter matches may go into the hand. */
      readonly alsoHand?: ObjectFilter;
      /** The cards looked at, kept for the second take (`alsoHand`): the first take has moved its cards out of the library already. */
      readonly lookedIds?: readonly ObjectId[];
      /** One card for each of these filters, asked in turn (`take.kinds`, Harper Recruiter): `kindAt` is the filter being asked, `picked` the cards chosen so far. */
      readonly kinds?: readonly ObjectFilter[];
      readonly kindAt?: number;
      readonly picked?: readonly ObjectId[];
      /** "... the other chosen cards into your hand" (`take.otherChosenToHand`, Selective Adaptation): one of the chosen cards goes onto the battlefield, the others into the hand. */
      readonly otherChosenToHand?: true;
      /** With `otherChosenToHand`, once every kind has its card: the cards chosen (more than one), of which the controller chooses the one that goes onto the battlefield. */
      readonly splitFrom?: readonly ObjectId[];
      /** The remaining cards are left, ordered or randomized as the effect says. */
      readonly rest:
        | 'bottomRandom'
        | 'graveyard'
        | 'mayGraveyard'
        | 'top'
        | 'bottomChosen'
        | 'topChosen'
        | 'hand';
      readonly chosen: readonly ObjectId[] | null;
      readonly left?: readonly ObjectId[];
    }
  /**
   * "You may pay any amount of {R}. When you do, ..." (`payAnyAmount`, D-151): `amount` is how many times `seat` pays `symbol`, null until they
   * have answered the `chooseX` decision (purpose 'payAnyAmount'). With a positive amount the payment is asked next (`payMana`, as for "you may pay")
   * and then the reflexive ability is created. See rules/pay-amount.ts.
   */
  | {
      readonly kind: 'payAmount';
      readonly seat: SeatId;
      readonly effect: Extract<Effect, { kind: 'payAnyAmount' }>;
      readonly amount: number | null;
    }
  /**
   * `payTogether` (join forces): `payers` are the players still to be asked, the first one being asked now; `total` is the mana paid so far; `amount` is how much that player
   * chose, null until they have answered the `chooseX` decision. See rules/pay-together.ts.
   */
  | {
      readonly kind: 'payTogether';
      readonly effect: Extract<Effect, { kind: 'payTogether' }>;
      readonly payers: readonly SeatId[];
      readonly total: number;
      readonly amount: number | null;
    }
  /**
   * "Its controller may draw up to two cards" (`draw` with `upTo`, D-217): `amount` is how many cards `seat` draws, null until they have answered the `chooseX`
   * decision (purpose 'drawUpTo') whose most is `max`. See rules/draw-up-to.ts.
   */
  | {
      readonly kind: 'drawUpTo';
      readonly seat: SeatId;
      readonly max: number;
      readonly amount: number | null;
    }
  /**
   * "Choose a number between 0 and 10" (`chooseNumber`, CR 608.2d): `amount` is the number `seat` chose, null until they have answered the `chooseX` decision (purpose
   * 'chooseNumber') between `min` and `max`. The answer is kept in `ResolutionContext.chosenNumber`. See rules/choose-number.ts.
   */
  | {
      readonly kind: 'chooseNumber';
      readonly seat: SeatId;
      readonly min: number;
      readonly max: number;
      readonly amount: number | null;
      /**
       * `addManaCombination` (Xenagos, Plasm Capture): once answered, `amount` mana of the first color is added to the pool of `seat`; the rest (`max` less `amount`) is the second color, or,
       * with more colors listed, is asked again for the second, and so on, the last color taking what is left.
       */
      readonly manaSplit?: readonly ManaColor[];
      /** `addManaCombination.spendOnly` (Klauth, CR 106.6): the restriction the mana of the combination carries. */
      readonly restriction?: ManaRestriction;
      /** `addManaCombination.staysUntilEndOfTurn` (Klauth, CR 500.5): the mana does not empty as steps and phases end. */
      readonly stays?: true;
    }
  /**
   * "Behold a Dragon" (`behold`, CR 701.4, D-151): `seat` chooses a card in their hand or a permanent they control that `filter` matches
   * (a `chooseCards` decision of purpose 'behold'); `chosen` is the answer, null until then. See rules/behold.ts.
   */
  | {
      readonly kind: 'behold';
      readonly seat: SeatId;
      readonly filter: ObjectFilter;
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * "Each of those tokens fights a different one of those creatures" (`fight` with `pairing`, D-145, CR 701.14): the controller pairs the
   * creatures in `fighters`, first to last, each with a creature of `pool` no earlier fighter took, asking with a `choosePermanent` decision
   * (purpose 'fight', `subject` the fighter) unless one is left; `chosen` is the answer to the question asked for `fighters[0]`, null until
   * then. When every fighter has a partner (or none is left) the fights are made, in order, from `pairs`. See rules/fight.ts.
   */
  | {
      readonly kind: 'fightPairs';
      readonly fighters: readonly ObjectId[];
      readonly pool: readonly ObjectId[];
      readonly pairs: readonly (readonly [ObjectId, ObjectId])[];
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * An Aura card put onto the battlefield by an effect (D-149, CR 303.4f, 303.4g): the player it enters under chooses what it enchants
   * (a `choosePermanent` decision of purpose 'auraHost', `chosen` the answer, null until then), and it then enters attached to it; with
   * no legal object it stays where it is. The other fields are the move's. See rules/aura-entry.ts.
   */
  | {
      readonly kind: 'auraEntry';
      readonly object: ObjectId;
      readonly tapped: boolean;
      readonly controller?: 'owner' | 'you';
      readonly withCounters?: EntryCounter | readonly EntryCounter[];
      /** Retether: "Only creatures can be enchanted this way": the host must also have one of these types. */
      readonly hostTypes?: readonly CardType[];
      /** Harold and Bob (CR 303.4f): the card enters as an Aura with this enchant ability, so what it may enchant is read from it and not from the card. */
      readonly asAura?: AsAura;
      /** An Aura card that enters as a creature (`moveToZone.asCreature`): carried to the move the entry makes. */
      readonly asCreature?: AsCreature;
      /** Warp World (CR 303.4f): the Aura enters at the same time as the other cards of its stage, so it can enchant only a permanent that was already on the battlefield: these. */
      readonly hostsAmong?: readonly ObjectId[];
      readonly chosen: readonly ObjectId[] | null;
    }
  /**
   * `shuffleOwnedRevealPut` (Warp World; CR 701.24, 701.20a, 401.4): after every permanent the players owned went into their libraries, `reveal` shuffles each library of `counts` and reveals
   * the top `count` cards of it; `put` (stage `index` of `stages`) puts the cards revealed that are still in a library and that stage's filter matches onto the battlefield together, and once
   * every stage is done (`index` is `stages.length`) the cards revealed that are still in a library go on the bottom of their owners' libraries, each owner choosing the order. See rules/shuffle-owned.ts.
   */
  | {
      readonly kind: 'warpReveal';
      readonly stage: 'reveal' | 'put';
      readonly counts: readonly { readonly seat: SeatId; readonly count: number }[];
      readonly stages: readonly ObjectFilter[];
      readonly revealed: readonly ObjectId[];
      readonly index: number;
    }
  /**
   * `shuffleOwnedRevealUntil` (Collision of Realms; CR 701.24, 701.20a, 401.4): after the permanents went into their owners' libraries and those were shuffled, each seat of `checks`, in order,
   * whose `shuffled` cards are in their library now, that is, were really put there (a commander that went to the command zone was not), reveals cards from the top of its library until
   * one `filter` matches, as a `revealUntil` it does itself. See rules/shuffle-owned-until.ts.
   */
  | {
      readonly kind: 'shuffledRevealUntil';
      readonly checks: readonly { readonly seat: SeatId; readonly shuffled: readonly CardId[] }[];
      readonly filter: ObjectFilter;
    }
  /**
   * "Proliferate" (`proliferate`, D-149, CR 701.34a): the controller chooses among the permanents that have a counter and the players with
   * poison counters (a `choosePermanent` decision of purpose 'proliferate'); `chosen` is the permanents answered, null until then, and
   * `players` the players. See rules/proliferate.ts.
   */
  | {
      readonly kind: 'proliferate';
      readonly chosen: readonly ObjectId[] | null;
      readonly players: readonly SeatId[];
    }
  /**
   * "Time travel" (`timeTravel`, CR 701.56a): `remove` is null while the objects that lose a time counter are being chosen, then what was chosen, while the ones that gain one
   * are; `chosen` is the pending answer (null until then). See rules/time-travel.ts.
   */
  | {
      readonly kind: 'timeTravel';
      readonly remove: readonly ObjectId[] | null;
      readonly chosen: readonly ObjectId[] | null;
    }
  /** `removeSuspendedTime` (Amy Pond): `count` time counters off the suspended card chosen (`chosen`, null until answered). See rules/time-travel.ts. */
  | {
      readonly kind: 'removeSuspendedTime';
      readonly count: number;
      readonly chosen: readonly ObjectId[] | null;
    }
  /** CR 701.24 (Shuffle): `seat` shuffles their library with the game's random number generator. */
  | {
      readonly kind: 'shuffle';
      readonly seat: SeatId;
      /** Cards of the library left out of the shuffle and kept where they are (CR 701.24b, D-405: the card a search found and is to put on top). */
      readonly keep?: readonly ObjectId[];
    }
  /**
   * CR 701.9 (Discard): `seat` discards `count` cards of their choice (all of their hand if it has
   * fewer). `chosen` is null until they have chosen.
   */
  | {
      readonly kind: 'discard';
      readonly seat: SeatId;
      readonly count: number;
      /** `discard.remember`: the cards discarded become `lastMoved`. */
      readonly remember?: true;
      /** "... unless you discard an artifact card" (`discard.unless`, D-139): one card this filter matches is an answer too. */
      readonly unless?: ObjectFilter;
      /** "Discard any number of cards" (`discard.anyNumber`, D-151): the player chooses none, some or all of the hand. */
      readonly anyNumber?: true;
      /** "Discard any number of land cards" (`discard.cards`): with `anyNumber`, only the cards of the hand this filter matches may be chosen. */
      readonly cards?: ObjectFilter;
      /** "Discard up to two cards" (`discard.upTo`, CR 701.9, 107.1c): the player chooses none to `count` of the hand. */
      readonly upTo?: true;
      /** "Discard a card at random" (`discard.random`, D-209, CR 701.9b): the cards come from the hand as the game's generator picks them. */
      readonly random?: true;
      /** `balance` (Magus of the Balance, CR 701.9): the player discards all but this many cards (none when the hand holds no more); `count` is 0. */
      readonly leave?: number;
      /** "Discards their hand" (`discard.hand`, CR 701.9a): the whole hand of `seat` as the instruction comes up; `count` is unread. */
      readonly hand?: true;
      /** `discard.revealsHand` (CR 701.20a): the hand is revealed as the cards are discarded. */
      readonly revealsHand?: true;
      /** The creature that connives (CR 701.50a, 701.50d, D-209): each nonland card discarded puts a +1/+1 counter on it, if it is still on the battlefield. */
      readonly conniver?: ObjectId;
      readonly chosen: readonly ObjectId[] | null;
      /** `discard.asCost` (CR 118.12): a cost, so it is no discard an effect causes. */
      readonly asCost?: true;
      /** The cards of `chosen` were chosen by another player from a hand they were shown (CR 701.9c: their characteristics stay defined in a library). */
      readonly shown?: true;
      /** The cards the player puts on top of their library instead of into their graveyard (`discardToLibraryTop`), the top one first; absent until asked. */
      readonly toTop?: readonly ObjectId[];
      /** The owner's answers to CR 903.9b for the commanders of `toTop`. */
      readonly commanderChoices?: Readonly<Record<ObjectId, boolean>>;
      /**
       * `discard.together` (CR 701.9, 101.4): the players who choose after `seat`, in order, and the cards the earlier ones chose; nothing is discarded until the last has chosen,
       * then every chosen card is discarded at once.
       */
      readonly together?: {
        readonly later: readonly SeatId[];
        readonly held: readonly { readonly seat: SeatId; readonly cards: readonly ObjectId[] }[];
      };
    }
  /**
   * CR 701.22 (Scry), 701.25 (Surveil), or "look at the top N cards and put them back in any order":
   * `seat` looks at the top `count` cards of their library (fewer when it holds fewer) and arranges
   * them. `arranged` is null until they have answered the `arrangeCards` decision (nothing is asked
   * for no card, and for one card that can only go back where it is); then the library is reordered
   * and, for a surveil, the cards put into the graveyard are moved. Purpose `bottom` (D-324, CR 401.4:
   * "put the rest on the bottom of your library in any order") arranges `cards`, the cards named by
   * the effect that are still in the library, which go to the bottom in the order chosen (answered in
   * `other`); `count` is how many there are. `libraryOf` (purpose `reorder` only, CR 401.2: "look at the
   * top three cards of target player's library, then put them back in any order"): the player whose
   * library it is when it is not `seat`'s; `seat` still looks and arranges. See rules/arrange.ts.
   */
  | {
      readonly kind: 'arrange';
      readonly purpose: 'scry' | 'surveil' | 'reorder' | 'bottom' | 'redraw';
      readonly seat: SeatId;
      readonly count: number;
      /** `redraw` (`lookPayLifeRedraw`): the life each new look costs. */
      readonly life?: number;
      readonly libraryOf?: SeatId;
      readonly cards?: readonly ObjectId[];
      readonly arranged: {
        readonly top: readonly ObjectId[];
        readonly other: readonly ObjectId[];
      } | null;
    }
  /**
   * "Put all creatures on the bottom of their owners' libraries" (`moveToZone.ownersArrange`, CR 401.4): after the moves, each owner of two or more of the cards the moves
   * put into a library (`ResolutionContext.lastMoved`) arranges theirs on the bottom, an `arrange` of purpose `bottom` for each, in turn order. With `position` `top` (Footbottom
   * Feast) they went on top, and each owner orders them there with an `arrange` of purpose `reorder`. See rules/arrange.ts.
   */
  | { readonly kind: 'arrangeMoved'; readonly position?: 'top' }
  /**
   * After "its owner puts it on their choice of the top or bottom of their library" (`ownerPutsOnLibrary`, CR 401.4): each owner of two or more of `cards` (the cards the effect moved, by
   * card, since a zone change gives a new object) that now sit together on top of, or at the bottom of, their library arranges each group in any order. See rules/owner-library-choice.ts.
   */
  | { readonly kind: 'arrangeOwnerPlaced'; readonly cards: readonly CardId[] }
  /**
   * "Put N cards from your hand on top of your library in any order": `seat` chooses `count` cards
   * of their hand (all of it when it holds fewer). `chosen` is null until they have answered the
   * `chooseCards` decision with purpose 'putOnTop'; the first card chosen ends up on top.
   */
  | {
      readonly kind: 'putOnTop';
      readonly seat: SeatId;
      readonly count: number;
      /** Stillness in Motion (CR 401.4, 404.1): the cards are chosen among those of the graveyard of `seat`, not of their hand. */
      readonly fromGraveyard?: true;
      readonly chosen: readonly ObjectId[] | null;
      /** Issue 81 (Jace, Multiverse Architect): the cards go on the bottom of the library, not on top (one card, or any number with `anyNumber`). */
      readonly toBottom?: true;
      /** "Put any number of cards from your hand on the bottom of your library" (CR 401.4, 608.2d): none up to every card of the hand may be chosen, and `count` is not read. Only with `toBottom`. */
      readonly anyNumber?: true;
    }
  /** CR 603.5: an optional ability asks its controller before anything else happens. */
  | { readonly kind: 'confirmOptional'; readonly answer: boolean | null }
  /**
   * CR 614.12, 111.2: one token with `definition` enters under `seat`'s control, and the definition has an
   * "As this enters, choose ..." ability: `chosen` is null until `seat` has answered the `chooseOption`
   * decision, then the token is created with the answer. Made by a `createToken` effect only when the
   * token asks; tokens that ask nothing are created at once (D-100).
   */
  | {
      readonly kind: 'enterToken';
      readonly seat: SeatId;
      /** Crafty Cutpurse (CR 111.2): the player who created the token and owns it, when it enters under `seat`'s control instead of theirs. */
      readonly owner?: SeatId;
      readonly definition: TokenDefinition;
      readonly chosen: ChosenValues | null;
      /** The token enters tapped (`createToken.tapped`, D-131). */
      readonly tapped?: true;
      /**
       * The replacement effects of the creation of tokens were applied to the event this token belongs to (D-221, CR 616.1): the effect settled all the tokens it
       * creates at once and `definition` is one of the results, so the token is made as it is. Absent for a token whose event is this one alone (Encore's copy),
       * which is settled as its instruction runs.
       */
      readonly settled?: true;
      /** The creatures its controller chose to sacrifice for devour (CR 702.82a, D-185), null until asked; absent when the definition has no devour. */
      readonly devoured?: readonly ObjectId[] | null;
      /** The permanents whose counters its controller chose to remove as it enters (Sin, Unending Cataclysm), null until asked; absent when the definition removes none. */
      readonly removed?: readonly ObjectId[] | null;
      /** The answers to the riot questions so far, one for each instance of riot (CR 702.136b, D-185): `counter` or `haste`. */
      readonly riot?: readonly string[];
      /** The card of the hand revealed for the "reveal a card" of a land this token is a copy of (CR 701.20a, D-225), once the player chose among several. */
      readonly revealed?: ObjectId;
      /** D-668 (CR 303.4f): the permanent a token that is an Aura enters enchanting, once its controller chose among several. */
      readonly host?: ObjectId;
      /** The token is a copy made by Encore for this opponent (CR 702.141a, D-185): it is required to attack them, has haste and is sacrificed at the next end step. */
      readonly encoreFor?: SeatId;
      /** The token is embalmed (CR 702.128b): created by a resolving embalm ability; the exceptions `entersAsCopy.ifEmbalmed` of its replacement effect apply to it. */
      readonly embalmed?: true;
    }
  /**
   * "Counter it unless its controller pays [cost]" (CR 702.21a, 701.6) for the spell or ability
   * `object` on the stack. `stage` is 'ask' until its controller has answered the question, then
   * 'discard' while they choose the cards to discard when the cost has a discard (`chooseCards`
   * decision), then 'pay' while they pay the mana (`payMana` decision, same purpose). `purpose` is 'ward' for the
   * triggering spell or ability of a trigger (Ward) and 'counterUnlessPays' for a target spell or
   * ability ("Counter target spell unless its controller pays {3}"); it is the purpose of both
   * questions. See rules/pay-unless.ts.
   */
  | {
      readonly kind: 'counterUnlessPays';
      readonly object: ObjectId;
      readonly cost: readonly Cost[];
      readonly stage: 'ask' | 'discard' | 'blight' | 'sacrifice' | 'putExile' | 'waterbend' | 'pay';
      /** The artifacts and creatures chosen for the generic mana of a waterbend cost (Ward—Waterbend, CR 701.67a), tapped as the rest is paid. */
      readonly waterbent?: readonly ObjectId[];
      readonly purpose: 'ward' | 'counterUnlessPays';
      /** "If that spell is countered this way, exile it instead" (Spell Shrivel, CR 701.6a, 614.1a): the spell not paid for goes to exile. */
      readonly exileInstead?: true;
    }
  /**
   * "[Do something] unless [a player] pays [cost]" (CR 118.12a, D-111) for the player `seat`: the payer.
   * `stage` is 'ask' until they have answered, then 'discard' while they choose cards for a discard cost,
   * then 'pay' while they pay the mana, as for `counterUnlessPays` (rules/pay-unless.ts; the purpose of
   * both questions is 'unlessPays'). When they decline, cannot pay or back out, `effect` runs (after a
   * `mayEffect` question to the controller when `optional`); when they pay nothing more happens.
   */
  | {
      readonly kind: 'unlessPays';
      readonly seat: SeatId;
      readonly cost: readonly Cost[];
      /** The other costs the payer may pay instead of `cost`, asked in turn when they do not pay the one before (`Effect` `unlessPays`, `orCosts`). */
      readonly orCosts?: readonly (readonly Cost[])[];
      readonly stage: 'ask' | 'discard' | 'blight' | 'sacrifice' | 'putExile' | 'waterbend' | 'pay';
      /** The artifacts and creatures chosen for the generic mana of a waterbend cost (Ward—Waterbend, CR 701.67a), tapped as the rest is paid. */
      readonly waterbent?: readonly ObjectId[];
      readonly effect: Effect;
      /**
       * Feather, Radiant Arbiter (`copySpell.chooseAndPay`): what runs when the payment is made, in place of `effect` (a computed list of instructions no effect of a card can write).
       */
      readonly whenPaid?: readonly Instruction[];
      readonly optional: boolean;
      /** A sacrifice cost of `{ kind: 'target', id }` (CR 701.21a): the one permanent, worked out as the effect began, that the payer may sacrifice. */
      readonly sacrificeOnly?: ObjectId;
      /**
       * "You may pay [cost]. If you do, [effect]" (`mayPay`, CR 702.101a, D-120): `seat` is the controller,
       * and `effect` runs when they pay, not when they do not. The purpose of both questions is 'mayPay'.
       */
      readonly ifPaid?: true;
      /** Protection Racket (`revealPayLife`): with `ifPaid`, what runs when the payer does not pay (or cannot), instead of nothing; `whenPaid` runs when they do. */
      readonly otherwise?: readonly Instruction[];
      /** Sylvan Library (`payLifeOrPutOnTop`): the card the question is about, which the question names (`ConfirmOptionalDecision.subject`, purpose 'mayPay'). Only with `ifPaid`. */
      readonly subject?: ObjectId;
      /** "... unless you pay {3} and repeat this process" (`unlessPays.repeat`): `whenPaid` runs when the payment is made, and `effect` when it is not. */
      readonly repeat?: true;
      /** An upkeep keyword's payment (D-127): carried into the decisions it asks (`upkeep`). */
      readonly upkeep?: 'echo' | 'cumulativeUpkeep';
      /**
       * CR 101.4, 608.2d ("Each player loses 4 life unless they sacrifice a creature"): the player this `unlessPays` runs as, inside a `forEachPlayer` that runs as each; `effect` is run as them
       * too ("you" in it is that player). Not with `optional`.
       */
      readonly as?: SeatId;
    }
  /**
   * CR 702.85a (Cascade, D-120): the resolution of a cascade ability, in stages. `start` exiles cards from the top of the
   * library of the controller until a nonland card with a lower mana value than the source spell is
   * exiled (`found`; every card exiled is in `exiled`), and goes on to `ask` when that card could be cast, else
   * `bottom`. `ask` asks the controller (`confirmOptional`, purpose 'cascade'); the answer starts the free cast
   * of `found` (CR 608.2g: no player gets priority; the spell goes on the stack and this ability goes on
   * resolving) or goes on to `bottom`, which puts the exiled cards that were not cast on the bottom of the
   * library in a random order (the seeded generator) and ends the ability. See rules/cascade.ts.
   */
  | {
      readonly kind: 'cascade';
      readonly stage: 'start' | 'ask' | 'bottom';
      readonly exiled: readonly ObjectId[];
      readonly found: ObjectId | null;
      /**
       * Discover and its relatives (`exileUntilCast`, CR 701.57, D-151): not a cascade of a spell, so there is no mana value of a source to stay under;
       * `foundAtMost` bounds the card found, `castAtMost` the card that may be cast, `rest` says where the others go, and a card found that is not cast
       * goes into the hand.
       */
      readonly variant?: {
        readonly foundAtMost?: number;
        readonly castAtMost?: number;
        /** Jodah, the Unifier: the card found has a mana value below this and matches `filter`. */
        readonly foundBelow?: number;
        readonly filter?: ObjectFilter;
        readonly rest: 'bottomRandom' | 'stayExiled';
        /** Ryan Sinclair: the card found that is not cast goes on the bottom with the others. Jodah: it stays in exile. */
        readonly notCast?: 'bottom' | 'exile';
        /**
         * `revealTopCast` (CR 701.20a, 608.2g): the card is the top card of the library, revealed and not exiled, and may be cast, from the library, only when it
         * is not a land and its mana value is less than `below` (read as the effect ran); a card that is not cast goes into the hand.
         */
        readonly revealTop?: {
          readonly below?: number;
          /** Descendants' Path: the card may be cast only when this filter describes it (as it was revealed, in the library). */
          readonly matches?: ObjectFilter;
          /** The card that is not cast goes on the bottom of the library instead of into the hand. */
          readonly bottom?: true;
          /** Commander Spock: the card may be cast only when its mana value is at most this (read as the effect ran). */
          readonly atMost?: number;
          /** Commander Spock: a land card revealed may be put onto the battlefield tapped (the question of the `ask` stage). */
          readonly landTapped?: true;
          /** Commander Spock: a card still on top of the library, neither cast nor put onto the battlefield, is drawn. */
          readonly draw?: true;
          /** Powerbalance: the card may be cast only when its mana value is exactly this (read as the effect ran). */
          readonly equals?: number;
          /** Powerbalance: a card that is not cast stays on top of the library. */
          readonly stay?: true;
        };
      };
    }
  /**
   * CR 707.10, 707.10c, 702.40a (D-129): put `count` copies of the spell `spell` (an object on the stack, or its
   * last-known information when it has left) onto the stack, one after the other, under the control of the
   * controller of the resolving spell or ability. `make` creates the next copy, a spell with the original's choices
   * and targets, and goes on at once when `newTargets` is `'no'` or there is nothing to choose; otherwise it goes on to
   * `targets`, which asks the controller for the targets of `copy` (`targets` decision with `forCopy`) and is
   * answered by `rules/copy-spell.ts` `answerCopyTargets`, after which the next copy is made. See rules/copy-spell.ts.
   */
  | {
      readonly kind: 'chooseNewTargets';
      /** CR 115.7d (Boltbender): the spell or ability on the stack whose targets the controller of the resolving ability may choose anew (`rules/retarget.ts`). */
      readonly object: ObjectId;
      /** Sudden Substitution: the player asked, the controller of the spell `object` as the instruction was made (read after an exchange of its control ran). Absent: the controller of the resolving ability. */
      readonly seat?: SeatId;
    }
  | {
      readonly kind: 'copySpell';
      readonly spell: ObjectId;
      readonly count: number;
      readonly newTargets: 'may' | 'no';
      readonly stage: 'make' | 'targets' | 'each' | 'choose';
      readonly copy: ObjectId | null;
      /**
       * Feather, Radiant Arbiter (CR 707.10e, 601.2h): the stage `choose` finds the permanents `forEach` names that are a legal target for the spell's targets and asks the controller which
       * of them to copy the spell for (a `choosePermanent` decision of purpose 'effect', none allowed); the answer is `chosen`. The controller then pays `payEach` (the mana symbols of one
       * payment) once for each, and the copies are made when the payment is.
       */
      readonly payEach?: readonly string[];
      readonly chosen?: readonly ObjectId[] | null;
      /**
       * Exterminator Magmarch (CR 707.10e): the stage `choose` asks for exactly one permanent (taken at once when only one is left) and makes the copy for it with no payment; with
       * `exceptTargetController` the permanents controlled by the controller of an object the spell targets are not among them ("another opponent").
       */
      readonly pickOne?: true;
      readonly exceptTargetController?: true;
      /**
       * D-438 (CR 707.10e): "for each other creature you control that the spell could target": the stage `each` finds the permanents this filter names that are a legal target
       * for the spell's targets, and makes a copy for each (`retarget`: the one permanent that copy targets in every instance of the word "target"). `controller` is the player
       * the copies belong to when it is not the controller of the resolving ability ("that player copies that spell").
       */
      readonly forEach?: ObjectFilter;
      /**
       * Issue 144 (CR 707.10e, Frontline Heroism: "The copy targets that token."): the stage `each` makes one copy that targets the first of these objects that is a legal target for
       * every instance of the word "target" in the spell, or none. Instead of `forEach`.
       */
      readonly among?: readonly ObjectId[];
      readonly controller?: SeatId;
      readonly retarget?: ObjectId;
      /** Radiant Performer (CR 707.10e): the player the copy targets in every instance of the word "target", instead of `retarget`. */
      readonly retargetSeat?: SeatId;
      /** Radiant Performer (CR 707.10e, 115.3): the stage `each` makes a copy for each other permanent and player the spell or ability could target (`copySpell.forEachOtherTarget`). */
      readonly eachOtherTarget?: true;
      /** Nalfeshnee (CR 707.10f, 613.1f): what the permanent the copy becomes has (`copySpell.permanentGains`). */
      readonly gains?: readonly Ability[];
      /** Donal, Herald of Wings (CR 707.9b, 707.10f): the exceptions to the copiable values of the copy (`copySpell.except`). */
      readonly except?: CopySpellExcept;
      /** Spinerock Tyrant (CR 707.10, 613.1f): the keywords the copy has as a spell on the stack (`copySpell.bothGain`). */
      readonly copyKeywords?: readonly Keyword[];
      /**
       * Twinning Staff (CR 707.10, 614.1a, 614.5): set once the replacement effects "If you would copy a spell one or more times, instead copy it that many times plus an additional time"
       * have been applied to this copying (`rules/copy-spell.ts`), so that the instruction made of them, and the copies that follow it, are not replaced again.
       */
      readonly replaced?: true;
    }
  /**
   * CR 115.7a, 115.7b (D-181): "Change the target of target spell or ability with a single target." The target of `object`, a spell or ability on
   * the stack with one target, is changed to another legal target for its slot, chosen by the controller of the resolving spell or ability. With
   * no other legal target nothing changes; with one it is taken; with several a `targets` decision (`forChange`) asks. See rules/change-target.ts.
   */
  | { readonly kind: 'changeTarget'; readonly object: ObjectId; readonly to?: ObjectId }
  /**
   * CR 702.62a, 702.35a, 702.94a (Suspend, Madness and Miracle, D-128, D-274): the resolution of `castExiled`. `start` looks at the card the
   * ability belongs to (it must still be that card, in exile, or in its owner's hand for Miracle) and goes on to `ask` when it could be
   * cast, else it ends: a suspended card stays exiled, a card exiled by madness goes to its owner's graveyard, a miracle card stays in the hand. `ask` asks the owner
   * (`confirmOptional`, purpose 'suspend' or 'madness', the card as `subject`); accepting begins the cast as CR
   * 608.2g says (no player gets priority), declining ends the ability the same way as above. See rules/cast-exiled.ts.
   */
  | {
      readonly kind: 'castExiled';
      readonly mode: 'suspend' | 'madness' | 'miracle';
      readonly stage: 'start' | 'ask';
      /**
       * The half of a split card the question is about, when a permanent gave the card miracle with the cost made from its mana cost (`grantKeywordFromManaCost`, CR 709.3: the
       * player chooses which half to cast, and its mana cost is the cost): the halves that could be cast are asked about in order, the next one when one is declined. Absent for
       * every other card, whose front face is cast.
       */
      readonly face?: number;
      readonly card: ObjectId | null;
    }
  /**
   * "You may cast target instant or sorcery card from a graveyard" (`castCard`, D-350, CR 608.2g): the resolution of the effect. `start` looks at `card` (the
   * target as it is now: it must still be in a graveyard, CR 608.2b) and goes on to `ask` when it could be cast, else it ends and the card stays where it is. `ask`
   * asks the controller (`confirmOptional`, purpose 'castCard', the card as `subject`); accepting begins the cast as CR 608.2g says (no player gets priority) and the
   * riders the effect carries become part of the spell on the stack (`StackData.anyManaType`, `exileInstead`), declining ends the effect. See rules/cast-card.ts.
   */
  | {
      readonly kind: 'castCard';
      readonly stage: 'start' | 'ask';
      readonly card: ObjectId;
      readonly anyManaType: boolean;
      readonly exileInstead: boolean;
      /** "... without paying its mana cost" (`castCard.free`, CR 118.9): the spell is cast with no mana cost to pay. */
      readonly free?: boolean;
      /** Issue 121 (`castCard.remember`): the spell cast is what `moved` names afterwards. */
      readonly remember?: boolean;
    }
  /**
   * "You may [effect]" inside an effect (D-111): the controller of the resolving spell or ability is asked
   * (`confirmOptional`, no purpose), and `effect` runs when they accept; declining drops only this
   * instruction, not the rest of the ability (unlike the ability-level `confirmOptional`, CR 603.5).
   */
  | { readonly kind: 'mayEffect'; readonly effect: Effect; readonly answer: boolean | null }
  /**
   * "Create a Food token or a Treasure token" (`chooseOne`, D-175, CR 608.2d): the controller chooses one of `options` with a `chooseOption`
   * decision (`purpose` 'effect', the labels as options), then that option's effect runs. `chosen` is the index answered, null until then.
   */
  | {
      readonly kind: 'chooseOne';
      readonly options: readonly InlineChoice[];
      /** `ChooseOne.optional` (Hylda group 3): the decision has one more option, `DECLINE_OPTION`, which does nothing (index `options.length`). */
      readonly optional?: true;
      readonly chosen: number | null;
      /** D-229: the player who chooses, when it is not the controller ("Target player adds one mana of any color"). */
      readonly chooser?: SeatId;
      /** CR 701.55a: the choice is a villainous one (the decision's purpose says so). */
      readonly villainous?: true;
      /** What `moved` names while the chosen instruction runs (a villainous choice made for each of some objects). */
      readonly moved?: readonly ObjectId[];
    }
  /**
   * One player about to face a villainous choice (CR 701.55a, 701.55d): as it comes up the number of times is counted (CR 701.55c) and, that many times, the player
   * chooses one of the two options and it is performed (`chooseOne` with `villainous`, "that player" being `seat`).
   */
  | {
      readonly kind: 'villainFace';
      readonly seat: SeatId;
      readonly options: readonly InlineChoice[];
      readonly moved?: readonly ObjectId[];
    }
  /**
   * "Target creature gains protection from the color of your choice until end of turn" (CR 702.16, 608.2d; D-451): the controller chooses one of the five colors
   * with a `chooseOption` decision (`purpose` 'protectionColor'), then `effect` (a `grantKeyword` whose keyword is `protection` from `colorOfChoice`) runs with
   * that color in its place. `chosen` is the color answered, null until then. Not asked when no permanent is left for the effect to affect (CR 608.2b).
   */
  | {
      readonly kind: 'protectionColor';
      readonly effect: Extract<Effect, { readonly kind: 'grantKeyword' }>;
      readonly chosen: Color | 'colorless' | null;
    }
  /**
   * "Another target creature you control gains protection from the card type of your choice until end of turn" (CR 702.16a, 608.2d; D-514): as `protectionColor`, with
   * the nine card types as options (`purpose` 'protectionCardType'); `effect` runs with `protection` from `cardType` of the one chosen in its place.
   */
  | {
      readonly kind: 'protectionCardType';
      readonly effect: Extract<Effect, { readonly kind: 'grantKeyword' }>;
      readonly chosen: CardType | null;
    }
  /**
   * "Starting with you, each player votes for profit or security" (`vote`, CR 701.38a, D-194): `cast` is the votes so far, in the order they were
   * cast. The next voter is the first player still in the game, in turn order from the controller of the effect, who is not in `cast`; a
   * `chooseOption` decision (`purpose` 'vote', the words as options) asks them. When everyone has voted the tally goes to `ResolutionContext.votes`.
   */
  | {
      /** "Secretly choose a number ... an opponent guesses" (The Toymaker's Trap, rules/secret-number.ts): `secret`, `guesser` and `guess` are null until known. */
      readonly kind: 'secretNumberGuess';
      readonly min: number;
      readonly max: number;
      readonly secret: number | null;
      readonly guesser: SeatId | null;
      readonly guess: number | null;
    }
  | {
      readonly kind: 'vote';
      readonly options: readonly string[];
      readonly cast: readonly VoteCast[];
      /** `voteFor` (CR 701.38b): the choices are players or permanents, not `options` (which is then empty). */
      readonly choices?:
        | { readonly kind: 'players' }
        | { readonly kind: 'objects'; readonly filter: ObjectFilter };
      /** "Secretly" (CR 701.38a): the votes are not shown until all are cast (`VoteQuestion.secret`). */
      readonly secret?: true;
      /** `voteFor.other`: a voter's own seat is not among their choices. */
      readonly other?: true;
      /** `voteFor.upToOne`: a voter may vote for none of the permanents (`NO_VOTE_OPTION`). */
      readonly upToOne?: true;
      /** CR 701.38d: the players who said no to an additional vote (`extraVote`), whose votes are all cast. */
      readonly declined?: readonly SeatId[];
      /** `eachPlayerChooses` (CR 101.4): not a vote (CR 701.38c), asked of exactly these players, in this order (the active player first), and nothing is revealed at the end. */
      readonly voters?: readonly SeatId[];
      /** `eachPlayerChooses.controllerChooses`: the controller of the effect answers for each of `voters` (`VoteQuestion.forSeat`). */
      readonly byController?: true;
      /**
       * A vote without `voters` (CR 701.38a): the players who vote, in order, fixed as the first vote is cast. A voter who leaves the game before voting is still one of them, and
       * another player votes for them (CR 800.4g, rules/stand-in.ts). Absent until the first vote.
       */
      readonly order?: readonly SeatId[];
    }
  /**
   * CR 702.94a (Miracle, D-274): the player who drew a card with miracle as the first card of their turn is asked whether to reveal it (`confirmOptional`,
   * purpose 'miracleReveal', the card as `subject`); `answer` is theirs, null until asked. Accepting reveals the card (`cardsRevealed`, `miracleRevealed`),
   * whose trigger goes on the stack once the resolution is over. It sits in the queue between the draw of that card and the next draw of the same
   * instruction ("as you draw it"). See rules/miracle.ts.
   */
  | {
      readonly kind: 'miracleReveal';
      readonly seat: SeatId;
      readonly card: ObjectId;
      readonly answer: boolean | null;
    }
  /**
   * CR 121.2: `seat` draws `count` cards, one at a time. `commanderChoice` records the owner's
   * answer to CR 903.9b for the card being drawn (a commander on top of the library) once asked,
   * and is null again for the next card. See rules/draw.ts.
   */
  | {
      readonly kind: 'draw';
      readonly seat: SeatId;
      readonly count: number;
      readonly commanderChoice: boolean | null;
      /** An earlier card of this instruction was already counted for `thisWay` `playersDrew` (D-131). */
      readonly counted?: true;
      /** "Draw a card and reveal it", "Draw three cards and reveal them" (the effect `draw` with `reveal`): each card drawn is revealed and the cards are what `moved` names after it. */
      readonly reveal?: true;
      /**
       * The next `replacedLeft` draws of this instruction are the ones a `drawInstead` replacement made in place of a draw (D-379, CR 614.5, 614.11a): the
       * effects that made them do not replace them again, and they go before the draws the replaced one was followed by. Absent when none are waiting.
       */
      readonly replacedLeft?: number;
      /**
       * Dredge (CR 702.52a, issue 102): the card of the graveyard last declined for the draw being made (the next one asked comes after it), and the owner's answer to the card being
       * asked (`accepted`), recorded here when given. Absent for a draw nobody was asked about. See rules/dredge.ts.
       */
      readonly dredgeAfter?: ObjectId;
      readonly dredgeAnswer?: { readonly card: ObjectId; readonly accepted: boolean };
      /**
       * Abundance (CR 614.1a, 616.1; `rules/draw-reveal.ts`): `dredgeAfter` and `dredgeAnswer` also go for the permanents with `drawRevealUntil` (the next question is about the candidate that comes
       * after the one last declined, dredge cards first), and `revealKind` is the owner's answer to "land or nonland" once given, for the permanent `dredgeAnswer` names. Absent until asked.
       */
      readonly revealKind?: 'land' | 'nonland';
      /**
       * The permanents whose `drawRedirect` already replaced the draw this instruction stands for (Notion Thief, CR 614.5: an effect applies once to a draw): the instruction is the draw
       * their controller makes in its place, so those effects do not replace it again. Absent for a draw nothing replaced.
       */
      readonly redirectedBy?: readonly ObjectId[];
      /**
       * CR 616.1 (`rules/draw-order.ts`): the key of the replacement that is not optional (a `skipDraw`, a Notion Thief's redirection, "draw N instead") its player chose to apply
       * first to the draw being made, recorded when the question was answered. Absent until asked, and for a draw where the order changes nothing.
       */
      readonly orderChoice?: string;
    }
  /** Move one object. `commanderChoice` records the owner's answer to CR 903.9b when asked. */
  | {
      readonly kind: 'move';
      readonly object: ObjectId;
      readonly to: 'hand' | 'graveyard' | 'library' | 'battlefield' | 'exile' | 'command';
      readonly position: 'top' | 'bottom' | number;
      readonly tapped: boolean;
      readonly commanderChoice: boolean | null;
      /** Enter the battlefield under the owner's control or the resolving ability's controller's. */
      readonly controller?: 'owner' | 'you';
      /** Enters the battlefield under this player's control (`moveToZone.controlledBy`, CR 110.2a); takes the place of `controller`. */
      readonly controlSeat?: SeatId;
      /** Enters the battlefield with these counters on it (`moveToZone.withCounters`). */
      readonly withCounters?: EntryCounter | readonly EntryCounter[];
      /** Enters the battlefield face down (`moveToZone.faceDownAs`, CR 708.3): what made it face down. */
      readonly entersFaceDown?: FaceDownBy;
      /** Enters the battlefield with this face up (`moveToZone.transformed`, CR 712.14a: 1, the back face). */
      readonly face?: number;
      /** The new object is not added to `moved` (the cards manifest dread puts into the graveyard are not "that creature", CR 608.2c, 701.62a). */
      readonly notMoved?: true;
      /** The card that really goes to exile may be played by these players while it stays exiled, with mana of any color (Opposition Agent, CR 609.4b; `rules/player-control.ts`). */
      readonly grantPlay?: { readonly seats: readonly SeatId[] };
      /** The permanent returns by unearth (CR 702.84a, D-124): it remembers it, and a delayed exile is created. */
      readonly alt?: 'unearth';
      /** A nonland card that goes to exile is counted as `thisWay` `exiledNonland` (D-231, `exileOwnGraveyardCard`). */
      readonly countsNonland?: true;
      /** A card that really goes from a graveyard onto the battlefield is counted as `thisWay` `returned` (`moveToZone` of a `choose` selector). */
      readonly countsReturned?: true;
      /** An object that really goes into a hand is counted as `thisWay` `returnedToHand`, a token too (The Eagles Are Coming!, CR 608.2c, 111.7). */
      readonly countsToHand?: true;
      /** A creature that really goes to exile adds `power` to the total of `seat` in `thisWay` `exiledPowerBy` (Oversimplify; both read before the creatures left, CR 608.2h). */
      readonly exiledPower?: { readonly seat: SeatId; readonly power: number };
      /** A creature card that really goes to exile is counted as `thisWay` `exiledCreatureCards` (Grey Host Reinforcements, CR 608.2c). */
      readonly countsCreatureCard?: true;
      /** A card of an `exileTop` that really goes to exile is counted as `thisWay` `exiledTopLandCards` or `exiledTopNonlandCards` ("If you exiled a land card this way", CR 608.2c). */
      readonly countsExiledKind?: 'land' | 'nonland';
      /** An artifact or land card that really goes to exile is counted as `thisWay` `exiledArtifactOrLandCards` (Canoptek Scarab Swarm, CR 608.2c). */
      readonly countsArtifactOrLandCard?: true;
      /** A permanent destroyed by a spell or ability this player controls: logged in `TurnLog.destroyed` only if it really goes to a graveyard (CR 701.8a, 614.1; `rules/destroy-log.ts`). */
      readonly destroyedBy?: SeatId;
      /** Creatures destroyed together replace each other's deaths (D-133, `MoveRequest.replacers`). */
      readonly replacers?: readonly ObjectId[];
      /** The last-known information of this permanent was recorded as the event of several leaving together began (D-283, `MoveRequest.lkiRecorded`). */
      readonly lkiRecorded?: true;
      /** The card exiled is remembered by this permanent (`exile.linked`, D-139: "exiled with this creature"). */
      readonly linkTo?: ObjectId;
      /** The Aura enters attached to this permanent (CR 303.4f, `auraEntry`, D-149). */
      readonly attachTo?: ObjectId;
      /** What the entering Equipment chose as it becomes attached (`asAttachedChoose`, `rules/attach-as-choose.ts`), kept by the permanent if it enters attached. */
      readonly asAttached?: ChosenValues;
      /** The permanent enters as an Aura enchantment with only the abilities of this (`moveToZone.asAura`, CR 303.4f, 613.1d, 613.1f): applied as it is made, before it is attached. */
      readonly asAura?: AsAura;
      /** The permanent enters as a creature of this power and toughness besides its other types (`moveToZone.asCreature`, CR 205.1b, 613.1d, 613.4b): applied as it is made. */
      readonly asCreature?: AsCreature;
      /** The permanent it becomes remembers it was put onto the battlefield with this permanent (`moveToZone.putWithSource`, `GameObject.putWith`). */
      readonly putWith?: ObjectId;
      /** `assimilate` (`GameObject.assimilatedBy`): the source whose effect assimilates the card; the permanent it becomes remembers it. */
      readonly assimilatedBy?: ObjectId;
      /** The card exiled is returned to the battlefield when this permanent leaves it (`exile.until`, CR 610.3): an `ExileReturn` is recorded. */
      readonly untilLeaves?: ObjectId;
      /** "Until an opponent becomes the monarch" (D-231, CR 610.3): the permanent whose ability exiled the card; the card comes back when an opponent of its controller becomes the monarch. */
      readonly untilMonarch?: ObjectId;
      /**
       * The card exiled is face down (CR 406.3): with `linkTo`, visible to the controller of `linkTo` (Hideaway, D-145: its `hideaway` is `linkTo`);
       * without, nobody may look at it (D-187: its `exiledFaceDown` is set, and an effect may let a player look).
       */
      readonly faceDown?: true;
      /**
       * With `faceDown` and `linkTo`: the player who looked at the card as it was exiled (Lobelia, Defender of Bag End, CR 406.3) and may go on looking at it; the card is `exiledFaceDown` with
       * this player in its `lookers`, not Hideaway's (whose looker is whoever controls the permanent). Also with `faceDown` alone (Ugin, the Ineffable: "exile the top card of your library face
       * down and look at it").
       */
      readonly lookBy?: SeatId;
      /** With `faceDown` and `linkTo` (Kheru Mind-Eater, CR 406.3): the player who controls `linkTo` may look at the card if `linkTo` has a `playFromLinkedExile` with `mayLook`. */
      readonly linkedLook?: true;
      /** With `faceDown` and `linkTo` (Wall of Mourning, CR 406.3, 607.2a): nobody looked at the card and nobody may; it is only `exiledFaceDown` (not Hideaway's). */
      readonly unseen?: true;
      /** With `faceDown` and `linkTo` and no `lookBy` (Hideaway, CR 702.75a, 406.3): the player who looked at the card before exiling it, who may go on looking at it (`lookers`). */
      readonly lookedBy?: SeatId;
      /** The land is played (CR 305.1, 305.2a: it counts as the player's land play), as an effect allows (`castFree` with `play`, D-145). */
      readonly playAsLand?: true;
      /**
       * Enters the battlefield at the same time as the other consecutive moves that carry this flag (CR 603.6a, D-272: "return those cards to the battlefield"): the
       * `zoneChanged` events of the run say `simultaneous`, and `findTriggers` lets each permanent of the run see every other one enter; the replacement effects of a card of the run read the
       * battlefield without the permanents that entered before it in the run (`MoveRequest.alongside`, `rules/enters-run.ts`, CR 614.12).
       */
      readonly together?: true;
    }
  /**
   * "You may cast a spell with mana value 5 or less from your hand without paying its mana cost" (`castFree`, D-145, CR 608.2g): the
   * controller chooses (a `chooseCards` decision, purpose 'cast') among the cards of `objects` they could cast, or play with `play`, and
   * `chosen` is the answer, null until then. A land chosen is played as the instruction runs next; a spell is cast by the answer itself
   * (`rules/cast-free-answer.ts`: the cast begins as the question is answered, no player receives priority, and the resolution goes on
   * after it). See rules/cast-free.ts.
   */
  | {
      readonly kind: 'castFree';
      readonly objects: Extract<Effect, { kind: 'castFree' }>['objects'];
      readonly play: boolean;
      /** `castFree.masked` (Illusionary Mask): the card is cast face down, without paying its mana cost. */
      readonly masked?: true;
      /** "If that spell would be put into your graveyard, exile it instead" (`castFree.exileInstead`, issue 102): the rider of the spell cast. */
      readonly exileInstead?: true;
      /** `castFree.anyGraveyard` (Spectral Arcanist): the cards are those of every graveyard. */
      readonly anyGraveyard?: true;
      readonly filter?: ObjectFilter;
      /** D-660: how many more spells may be cast ("up to two spells": 2, then 1 after one is cast; `'any'` stays); absent for one. */
      readonly remaining?: number | 'any';
      /** `totalManaValueAtMost` (Rod of Absorption, CR 608.2g, 202.3): the total mana value still left for the spells cast, worked out as the effect began and lowered after each cast. */
      readonly manaValueLeft?: number;
      /** The cards the question is about, when the effect names them itself: the cards of a library looked at ("cast a spell from among them"). Overrides `objects`. */
      readonly cards?: readonly ObjectId[];
      /** `perOwner` (The Ur-Sphinx): `cards` are in a graveyard, not a library. */
      readonly cardsZone?: 'graveyard' | 'exile';
      /** The player who may cast, when not the controller of the effect (`player`, "they may cast that card"): worked out as the effect began. */
      readonly seat?: SeatId;
      /** `remember` (Cmdr. Troi): the spell cast is what `moved` names afterwards. */
      readonly remember?: true;
      /** `copyCardAndCast.mandatory` (Spelltwine, CR 608.2g): "cast the copies if able": the question needs a card while one can be cast (min 1). */
      readonly mandatory?: true;
      /** `copyCardAndCast.cost` (Blue Mage's Cane, CR 118.9): the mana paid rather than the mana cost. */
      readonly payInstead?: readonly Cost[];
      /** `castFree.creatureGains` (Strago and Relm): what a creature spell cast by this effect gives the permanent it becomes. */
      readonly creatureGains?: readonly Ability[];
      /** `castFree.paying` (Summon: Esper Valigarmanda): the spell is cast paying its mana cost, with `anyManaType` as a rider of that spell. */
      readonly paying?: true;
      readonly anyManaType?: true;
      /** `castFree.fromHand` (Silent-Blade Oni): the cards are in a hand, whoever's it is, and were looked at. */
      readonly fromHand?: true;
      /** `castFree.energyForMana` (Amped Raptor, CR 118.9): each card is cast paying energy equal to its mana value rather than its mana cost (`payInsteadFor`, `rules/cast-free.ts`). */
      readonly energyForMana?: true;
      /** `castFree.suspendCost` (The Face of Boe, CR 702.62a): each card is cast paying its suspend cost rather than its mana cost. */
      readonly suspendCost?: true;
      /** `castFree.lifeForMana` (Bismuth Mindrender, CR 118.9, 119.4): each card is cast paying life equal to its mana value rather than its mana cost (`payInsteadFor`). */
      readonly lifeForMana?: true;
      readonly chosen: readonly ObjectId[] | null;
    };

/** One player's number of a `secretNumbers`. */
export interface SecretNumber {
  readonly seat: SeatId;
  readonly value: number;
}

/**
 * A spell or ability that is resolving (CR 608.2). Effects run one instruction at a time so the
 * engine can stop for a decision in the middle and resume from the same place.
 */
export interface ResolutionContext {
  /** The spell or ability on the stack that is resolving. */
  readonly object: ObjectId;
  /**
   * What "this" means: the spell itself, or for an ability the permanent it belongs to, which may
   * no longer exist (its last-known information is used, CR 113.7a, 608.2h).
   */
  readonly source: ObjectId;
  readonly controller: SeatId;
  /** Creature type chosen by a resolving instruction such as "choose a creature type". */
  readonly chosenCreatureType?: string;
  /** The color a resolving `chooseColor` instruction had its controller choose (CR 105.1, 608.2d), what `chosenColor` of a filter reads in the instructions after it. */
  readonly chosenColor?: string;
  /** The card names `chooseCardName` instructions of this resolution had players choose (CR 201.4, 608.2d), each with the player who chose it; what `chosenName` of a filter reads. */
  readonly chosenCardNames?: readonly { readonly seat: SeatId; readonly name: string }[];
  /** The permanent type a resolving `chooseCreatureType` of `permanentType` had its controller choose (CR 110.4, 608.2d), what `chosenCardType` of a filter reads in the instructions after it. */
  readonly chosenCardType?: string;
  /** The kind of counter a resolving `chooseCounterKind` chose (CR 122.1, 608.2d), "" for none; what `addCounters` with `counterKind` `chosen` reads. */
  readonly chosenCounterKind?: string;
  /** The commander mana value a resolving `chooseCommanderValue` had its controller choose (CR 608.2d), what the amount `chosenValue` reads. */
  readonly chosenValue?: number;
  /** The number a resolving `chooseNumber` effect had its controller choose (CR 608.2d), what `powerAtLeastChosenNumber` reads. */
  readonly chosenNumber?: number;
  /** The X this resolution itself defined: the total mana paid to a `payTogether` (CR 608.2c, 107.3f); what `{ kind: 'x' }` reads from then on. */
  readonly definedX?: number;
  /** The player a `choosePlayer` instruction of this resolution chose, which the selector `chosenPlayer` ("that player") reads. */
  readonly chosenPlayer?: SeatId;
  /**
   * CR 800.4g: the player `by` who makes the choice the instruction at the head asks of `for`, a player who has left the game; the decision is asked of `by`, on behalf of `for`
   * (`onBehalfOf`). Set as the controller answers the `chooseStandIn` question (or when one player is left to choose), cleared as the next instruction is done (rules/stand-in.ts).
   */
  readonly standIn?: { readonly for: SeatId; readonly by: SeatId };
  /** The opponent the controller chose for the effect that is about to start ("an opponent separates ..."), read when it starts and cleared once it did (rules/choose-opponent.ts). */
  readonly chosenOpponent?: SeatId;
  /** Every creature type chosen by a resolving "each player chooses a creature type" (CR 101.4), in the order they were chosen; `chosenCreatureType` is the last. */
  readonly chosenCreatureTypes?: readonly string[];
  /** The same choices by the player who made each, what `eachPlayerReturnsFromGraveyard` reads for each player. */
  readonly chosenCreatureTypeBySeat?: Readonly<Record<number, string>>;
  /** Objects chosen by resolving instructions, keyed by their bound text reference. */
  readonly chosenObjects?: Readonly<Record<string, readonly ObjectId[]>>;
  readonly queue: readonly Instruction[];
  /** Targets that were still legal when resolution began (CR 608.2b). */
  readonly legalTargets: readonly ChosenTarget[];
  /**
   * The answer to the question a permanent asked as it entered the battlefield (CR 614.12: "you may
   * pay 2 life, or it enters tapped"), for the move that asked it; true means paid. Absent or null
   * until answered, and cleared once that move is done.
   */
  readonly entersPaid?: boolean | null;
  /**
   * The answer to the choice a permanent made as it entered the battlefield (CR 614.12a: "As this
   * enters, choose a creature type"), for the move that asked it. Absent until answered, and cleared
   * once that move is done.
   */
  readonly entersChosen?: ChosenValues | null;
  /** The answer to "you may have it become a copy of any creature" (CR 707.9, D-151) for the move that asked it: the permanent copied, or null for none. Cleared once that move is done. */
  readonly entersCopy?: ObjectId | null;
  /** The answer to the second question of `entersAsCopy.exileTwoFromGraveyards` (The Mimeoplasm, CR 707.9b) for the move that asked it: the other card exiled, whose power gives the counters. Cleared once that move is done. */
  readonly entersCopyOther?: ObjectId;
  /** The permanent a permanent that enters as a copy of an Aura chose to enchant (CR 303.4f, Mirrormade), for the move that asked it. Cleared once that move is done. */
  readonly entersAuraHost?: ObjectId;
  /** The creature the controller of a resolving spell with Cipher chose to encode the card on (CR 702.99), or null for none. Absent until answered; the spell is then put where it goes. */
  readonly cipherOn?: ObjectId | null;
  /** CR 702.140c: whether the controller of a resolving mutating creature spell put it on top of the creature it merges with (true) or under it (false). Absent until answered. */
  readonly mutateOver?: boolean;
  /** The protector the controller of a battle chose as it entered (CR 310.9a), for the move that asked. Absent until answered; cleared once that move is done. */
  readonly entersProtector?: SeatId;
  /**
   * The answer to "you may sacrifice any number of creatures" of devour (CR 702.82a, D-185) for the move that asked it: the creatures to sacrifice,
   * none being an answer. Absent until answered, and cleared once that move is done.
   */
  readonly entersDevour?: readonly ObjectId[];
  /** The answer to "remove all counters from any number of permanents" as it enters (Sin, Unending Cataclysm): the permanents chosen, none being an answer, for the move that asked it. Absent until answered, and cleared once that move is done. */
  readonly entersRemoved?: readonly ObjectId[];
  /** The answer to "exile a card from your graveyard" as it enters (Living Lore, `asEntersExile`): the card chosen (none when the graveyard had no match), for the move that asked it. Absent until answered; cleared once that move is done. */
  readonly entersExiled?: readonly ObjectId[];
  /** The answer to "you may discard a land card instead" as a permanent would enter (Mox Diamond, `asEntersDiscard`): the card the player discarded, or none (it is put into its owner's graveyard). Absent until answered; cleared once that move is done. */
  readonly entersDiscarded?: readonly ObjectId[];
  /** The answers to the riot questions (CR 702.136a, 702.136b, D-185) of the move that asks them, one for each instance so far: `counter` or `haste`. Cleared once that move is done. */
  readonly entersRiot?: readonly string[];
  /** The card of the hand revealed for "you may reveal a Mountain or Plains card from your hand" (CR 701.20a, D-225), for the move that asked. Absent until answered; cleared once that move is done. */
  readonly entersRevealed?: ObjectId;
  /**
   * The new objects the previous `exile`, `destroy` or `moveToZone` effect of this resolution
   * produced, which the `moved` object reference means (CR 400.7j). Reset when the next such
   * effect starts; absent until one has run.
   */
  readonly lastMoved?: readonly ObjectId[];
  /**
   * The ids the objects `lastMoved` came from had before the move (CR 400.7, 608.2h): what the `movedFrom` object reference means. Includes a token that ceased to exist, which has no id in
   * `lastMoved`. Reset with `lastMoved`.
   */
  readonly lastMovedFrom?: readonly ObjectId[];
  /**
   * The cards the latest instruction of this resolution that exiled something put into exile (CR 400.7j, 608.2c), by their ids there: what `exiledThisResolution` names when an effect
   * gives an ability that returns "the exiled card" (Timothar, Baron of Bats). `lastMoved` is replaced by the tokens the next effect creates; this one is kept. Absent until a card was exiled.
   */
  readonly exiledThisResolution?: readonly ObjectId[];
  /**
   * The cards the latest `mill` instruction of this resolution milled, from every library it took from (CR 701.17a, 400.7j): what "those cards" names in a sentence after other
   * instructions have moved things (Locke, Treasure Hunter: "each player mills a card. If a land card was milled this way, create a Treasure token. ... you may cast a spell from
   * among those cards"), read by `mayCastOneMilled`. Absent until a mill ran.
   */
  readonly milledCards?: readonly ObjectId[];
  /**
   * Every card the `revealUntil` effects of this resolution revealed, the cards found included, each as the object it is in its library (Gift of Perfection: "the other cards they revealed this way"
   * go on the bottom, CR 701.20a, 608.2c); read by `bottomRevealed`, which moves the ones still in a library. Left out until one is revealed.
   */
  readonly revealedCards?: readonly ObjectId[];
  /**
   * Every token the `createToken` effects of this resolution made so far, in the order made (CR 111.2, 400.7j), which `forEachCreatedToken` goes through ("For each of those tokens, ...";
   * `lastMoved` holds only the tokens of the latest effect). Absent until a token was made.
   */
  readonly createdTokens?: readonly ObjectId[];
  /**
   * What `triggerSubject` means for a triggered ability that reads it: the object whose event
   * caused the trigger (`StackData.triggerSubject`). Absent for everything else.
   */
  readonly triggerSubject?: ObjectId;
  /** What `triggerPlayer` and `triggerDamage` mean for a triggered ability that reads them (D-133): `StackData.triggerPlayer`, `triggerDamage`. */
  readonly triggerPlayer?: SeatId;
  /** The player whose `playersMay` answer declined the current otherwise effect (D-576). */
  readonly declinedPlayer?: SeatId;
  readonly triggerDamage?: number;
  /** What `triggerDamagedPlayers` reads: `StackData.triggerDamaged`. */
  readonly triggerDamaged?: readonly SeatId[];
  readonly triggerTargetCount?: number;
  /** What `attackersAttackedYou` reads (D-149): `StackData.triggerAttacked`. */
  readonly triggerAttacked?: readonly SeatId[];
  /** What `attackersGreatestPower` reads: `StackData.triggerAttackers`. */
  readonly triggerAttackers?: readonly ObjectId[];
  /** What `attackersAtYouAtLeast` reads (D-643): `StackData.triggerAttackedAt`. */
  readonly triggerAttackedAt?: readonly SeatId[];
  /** What `damagedExcessThisTurn` reads: `StackData.triggerDamagedObject`. */
  readonly triggerDamagedObject?: ObjectId;
  /** What `sacrificedCost` means (D-133): `StackData.sacrificedAsCost`. */
  readonly costSacrificed?: readonly ObjectId[];
  /** What `discardedAsCostMatches` reads: `StackData.discardedAsCost`. */
  readonly costDiscarded?: readonly ObjectId[];
  /** What `returnedAsCostMatches` reads: `StackData.returnedAsCost`. */
  readonly costReturned?: readonly ObjectId[];
  /** What the attacker returned to pay the cost of the activated ability that is resolving was attacking (`StackData.returnedAttack`), for `enterAttacking.asReturned` (Ninjutsu). Absent for any other spell or ability. */
  readonly costReturnedAttack?: Pick<AttackerState, 'target' | 'defender' | 'targetGone'>;
  /** What `tappedAsCostPower` means (CR 702.184a): `StackData.tappedPowerAsCost`. */
  readonly costTappedPower?: number;
  /** What `countersRemovedAsCost` means (CR 602.2b): `StackData.countersRemovedAsCost`. */
  readonly costCountersRemoved?: number;
  /** The cards the cost of this activated ability exiled from the graveyard (D-232, `StackData.exiledAsCost`). */
  readonly costExiled?: readonly ObjectId[];
  /** The cards that left the graveyard and triggered this ability (D-232, `StackData.triggerCards`). */
  readonly triggerCards?: readonly ObjectId[];
  /** Who voted for what in the vote that triggered this ability (CR 701.38a, `StackData.triggerVotes`), or in the latest vote of this resolution: what the vote amounts and selectors read. */
  readonly voteCast?: readonly VoteCast[];
  /** The numbers of the `secretNumbers` of this resolution, once all are revealed. */
  readonly secretNumbers?: readonly SecretNumber[];
  /**
   * What `sacrificed` means (D-177): the ids the permanents had when the `sacrifice` instructions of this resolution sacrificed them, in order, or,
   * for a reflexive ability, those of the resolution that created it (`StackData.sacrificedBefore`).
   */
  readonly sacrificed?: readonly ObjectId[];
  /**
   * The total life players have lost to `loseLife` instructions of this resolution so far, which the amount
   * `lifeLostThisWay` reads (CR 702.101a, D-120). Absent until some life was lost.
   */
  readonly lifeLost?: number;
  /** What the earlier instructions of this resolution did, which `thisWay` amounts read (D-131). Absent until one did something. */
  readonly thisWay?: ThisWayCounts;
  /**
   * How much the instructions since the last `may` effect of this resolution actually did (D-135): cards discarded, drawn,
   * milled, permanents sacrificed and objects moved. `didPrevious` ("if you do") and `reflexive` ("when you do") read
   * whether it is more than 0; a `may` effect resets it to 0 as it comes up. Absent until one is counted.
   */
  readonly performed?: number;
  /** The natural result of the latest `rollDie` of this resolution (CR 706.2, D-271), which the condition `dieResult` reads. Absent until a die is rolled. */
  readonly dieResult?: number;
  /** The result of the two dice of the latest `rollDie` of two dice that the controller did not choose (CR 706.3, Reckless Endeavor), which the amount `otherDieResult` reads. */
  readonly otherDieResult?: number;
  /** The results of the dice of the latest `rollDie` with `dice` of this resolution (CR 706.1), which the amount and the condition `diceResultCount` count. Absent until such a roll. */
  readonly diceResults?: readonly number[];
  /** Whether the controller won the latest `clash` of this resolution (CR 701.30d), which the condition `clashWon` reads. Absent until a clash happens. */
  readonly clashWon?: boolean;
  /** The opponent the latest `clash` of this resolution was with (CR 701.30b), "that player" of an instruction after it. Absent until a clash happens. */
  readonly clashOpponent?: SeatId;
  /** Whether the controller won the latest `coinFlip` of this resolution (CR 705.2), which the condition `coinFlipWon` reads. Absent until a coin is flipped. */
  readonly coinFlipWon?: boolean;
  /** The `repeatable` effect that is running (Crooked Scales), which an `unlessPays` with `repeat` runs again when it is paid. */
  readonly repeatEffect?: Effect;
  /** The coin flips of this resolution so far (CR 705.2), which the amounts `coinFlipsMade`, `coinFlipsWon` and `coinFlipsHeads` read. Absent until a coin is flipped. */
  readonly coinTally?: CoinTally;
  /**
   * The keys answered so far to the replacement questions (CR 616.1, D-191) of the instruction at the head of the queue, in the order the
   * questions came: the damage it deals is simulated again with them (nothing is dealt until no question is left) and the next question, if
   * any, is asked. Cleared once that instruction is done.
   */
  readonly damageAnswers?: readonly string[];
  // D-221: the same list holds the answers to the questions of the order of the replacement effects of the creation of tokens (CR 616.1) that the
  // instruction at the head asks, with the same replay.
  /**
   * The tally of the latest `vote` of this resolution (CR 701.38a, D-194): for each option, how many players voted for it (an option nobody chose is
   * absent). What the amount `votesFor` reads. Absent until a vote has been completed.
   */
  readonly votes?: Readonly<Record<string, number>>;
}

/**
 * What the instructions of one resolution have done so far, for the `thisWay` amounts (D-131): the permanents sacrificed
 * by `sacrifice` effects, the permanents `destroy` effects destroyed, and the players who drew at least one card in
 * `draw` effects. Each is added to as the instruction runs and never reset within the resolution.
 */
/** The coin flips of a resolution so far (CR 705.2): all, the won, the lost and the heads. */
export interface CoinTally {
  readonly made: number;
  readonly won: number;
  readonly lost: number;
  readonly heads: number;
}

export interface ThisWayCounts {
  readonly sacrificed?: number;
  readonly sacrificedOwn?: number;
  readonly destroyed?: number;
  /** The nonland cards `exileOwnGraveyardCard` put into exile (D-231). */
  readonly exiledNonland?: number;
  /** The cards a `moveToZone` of a `choose` selector really put from a graveyard onto the battlefield (CR 608.2c: "for each card returned this way"). */
  readonly returned?: number;
  /** The creatures a `phaseOut` phased out directly (Out of Time: "for each creature that phased out this way", CR 702.26a, 608.2c); left out until there is one. */
  readonly phasedOutCreatures?: number;
  /** The nontoken creatures the controller of the effect controlled that a `destroy` destroyed (D-230). */
  readonly destroyedOwnNontoken?: number;
  /** The creatures, tokens included, the controller of the effect controlled that a `destroy` destroyed (CR 701.8, 608.2h: "the number of creatures you controlled that were destroyed this way"). */
  readonly destroyedOwnCreatures?: number;
  /** The nontoken creatures a `destroy` destroyed, whoever controlled them (CR 701.8, 608.2h: "for each nontoken creature destroyed this way"). */
  readonly destroyedNontokenCreatures?: number;
  /** The nonartifact creatures a `destroy` destroyed, tokens included, as they were as they were destroyed (CR 701.8, 608.2h: "the number of nonartifact creatures destroyed this way"). */
  readonly destroyedNonartifactCreatures?: number;
  /** The total mana value of the permanents a `destroy` destroyed, each as it last existed on the battlefield (CR 202.3, 608.2h): "the total mana value of permanents destroyed this way". */
  readonly destroyedValue?: number;
  readonly playersDrew?: number;
  /** The players whose card an `eachPlayerMayPutFromHand` put onto the battlefield (Kynaios and Tiro of Meletis: "each opponent who didn't"), in the order they chose; left out until there is one. */
  readonly putBy?: readonly SeatId[];
  /** How many players `putBy` names (`thisWay` `playersPut`); left out until there is one. */
  readonly playersPut?: number;
  /** The permanents tapped by `tap` effects, for "the number of Myr tapped this way" (D-139). */
  readonly tapped?: number;
  /** The cards discarded by `discard` effects, for "then draw that many cards" (D-151). */
  readonly discarded?: number;
  /** The total mana value of the cards milled by `mill` effects, for "equal to the total mana value of those cards" (D-210). */
  readonly milledValue?: number;
  /** The creature cards milled by `mill` effects, for "for each creature card put into a graveyard this way" (Dread Summons). */
  readonly milledCreature?: number;
  /** The land cards milled by `mill` effects, for "for each land card milled this way" (Dune Chanter). */
  readonly milledLand?: number;
  /** The land cards (never tokens) `discard` and `sacrifice` effects put into a graveyard, each read as a card in the graveyard (Eumidian Wastewaker: "for each land card put into a graveyard this way", CR 701.9, 701.21); left out until there is one. */
  readonly landCardsToGraveyard?: number;
  /** The creatures that `exile` effects exiled from the battlefield, tokens included (Mass Polymorph: "that many creature cards", CR 608.2c). */
  readonly exiledCreatures?: number;
  /** The creatures `exile` effects moved off the battlefield, wherever they went (Settle the Wreckage: a commander put into the command zone instead counts, CR 608.2c); left out until there is one. */
  readonly exiledCreaturesLeft?: number;
  /** The objects `moveToZone` effects put into a hand, tokens included (The Eagles Are Coming!: "for each creature returned to your hand this way", CR 608.2c, 111.7); left out until there is one. */
  readonly returnedToHand?: number;
  /** The nontoken permanents the controller of the effect controlled as `moveToZone` effects put them into a hand (Flood of Tears: "four or more nontoken permanents you control" returned this way, CR 608.2c, 110.5); left out until there is one. */
  readonly returnedToHandOwnNontoken?: number;
  /** The creature cards (tokens never) that `exile` effects exiled, from any zone (Grey Host Reinforcements: "the number of creature cards exiled this way", CR 608.2c). */
  readonly exiledCreatureCards?: number;
  readonly exiledArtifactOrLandCards?: number;
  /** The land and the nonland cards `exileTop` effects exiled (Bonehoard Dracosaur, CR 608.2c); left out until there is one. */
  readonly exiledTopLandCards?: number;
  readonly exiledTopNonlandCards?: number;
  /** The card types of the cards `discard` effects discarded, each once, and how many they are (Occult Epiphany: "for each card type among cards discarded this way", CR 205.2a). */
  readonly discardedTypes?: readonly string[];
  readonly discardedTypeCount?: number;
  /** The creature cards, and the other cards, discarded by `discard` effects (D-210: "if a creature card was discarded this way"). */
  readonly discardedCreature?: number;
  readonly discardedNoncreature?: number;
  /** The nonland cards discarded by `discard` effects (Federation Fleet group D: "When you discard a nonland card this way", CR 603.12). */
  readonly discardedNonland?: number;
  /** The land cards discarded by `discard` effects, read in the hand (Lord Windgrace: "If a land card is discarded this way", CR 608.2c, 701.9); left out until there is one. */
  readonly discardedLand?: number;
  readonly discardedArtifact?: number;
  /** The total mana value of the cards discarded by `discard` effects, each as it was in the hand (Summon: Kujata: "that card's mana value", CR 202.3, 608.2c). */
  readonly discardedValue?: number;
  /** The counters `addCounters` effects put on objects (Federation Fleet group D: "If you put two or more +1/+1 counters on creatures this way", CR 122.6); left out until some are put. */
  readonly countersPut?: number;
  /** The objects `addCounters` effects really put counters on, by kind of counter, each once (Spectacular Showdown: "each creature that had a double strike counter put on it this way", CR 608.2c); left out until some are. */
  readonly countersPutOn?: Readonly<Record<string, readonly ObjectId[]>>;
  /** The instant and sorcery cards discarded by `discard` effects (D-358: "if you discarded an instant or sorcery card this way"). */
  readonly discardedInstantOrSorcery?: number;
  /** The cards each player discarded to `discard` effects of this resolution, by seat (Dark Deal: "draws that many cards minus one", CR 608.2c); left out until a card is discarded. */
  readonly discardedCountBy?: Readonly<Record<number, number>>;
  /** The cards of their own hand each player's moves put into their library (`handPutByAffected`, CR 608.2c); left out until there is one. */
  readonly handPutBy?: Readonly<Record<number, number>>;
  /** The most cards one player discarded to a `discard` effect of this resolution (issue 279: "draws cards equal to the greatest number of cards a player discarded this way"). */
  readonly discardedMost?: number;
  /** The greatest mana value of a card discarded by a `discard` effect of this resolution, each read in the hand (Scythe Specter: "the greatest mana value among cards discarded this way", CR 202.3); left out until a card is discarded. */
  readonly discardedGreatest?: number;
  /** The greatest mana value of the cards each player discarded, by seat (Scythe Specter: "each player who discarded a card with the greatest mana value ..."); left out until a card is discarded. */
  readonly discardedGreatestBy?: Readonly<Record<number, number>>;
  /** The card types of the cards each player discarded, by seat, each read in the hand (Creeping Dread: "a card that shares a card type with the card you discarded", CR 205.2a); left out until a card is discarded. */
  readonly discardedTypesBy?: Readonly<Record<number, readonly string[]>>;
  /** The damage dealt by `dealDamage` effects, after prevention, for "equal to the damage dealt this way" (issue 159). */
  readonly damageDealt?: number;
  /** The excess damage (CR 120.10) `dealDamage` effects dealt to creatures and planeswalkers, for "the amount of excess damage dealt to that creature this way" (issue 144). */
  readonly excessDamageDealt?: number;
  /** The objects a `dealDamage` really dealt damage to, each once (Shellshock: "for each creature dealt damage this way", CR 120.3, 608.2c); left out until there is one. */
  readonly objectsDamaged?: number;
  /** The objects a `dealDamage` really dealt damage to, after prevention (Anger of the Gods: "if a creature dealt damage this way would die this turn, exile it instead", CR 120.3, 608.2c); left out until there is one. */
  readonly damagedObjectIds?: readonly ObjectId[];
  /** The counters of every kind that `removeAllCounters` effects took off, for "for each counter removed this way" (CR 122.1). */
  readonly countersRemoved?: number;
  /** The players `dealDamage` effects really dealt damage to, after prevention (Chandra, Fire of Kaladesh: "each player dealt damage this way"), in the order they were dealt it. */
  readonly damagedPlayers?: readonly SeatId[];
  /** The players who discarded a card to a `discard` effect (D-210: "each player who discarded a card this way"), in the order they did. */
  readonly discardedBy?: readonly SeatId[];
  /** The players whose `discard` of their `hand` ran, an empty hand included (Snort: "each opponent who discarded their hand this way"), in the order they did. */
  readonly discardedHandBy?: readonly SeatId[];
  /** The players who had nothing to sacrifice to a `sacrifice` effect that names a choice (Plaguecrafter: "each player who can't"), in the order they were asked. */
  readonly couldntSacrifice?: readonly SeatId[];
  /** The players a `discard` effect asked for at least one card who discarded none (Entropic Battlecruiser: "each opponent who can't", CR 609.3), in the order they were asked; left out until there is one. */
  readonly couldntDiscard?: readonly SeatId[];
  /** The players who sacrificed at least one permanent to a `sacrifice` effect (Infernal Offering: "each player who sacrificed a creature this way"), in the order they did; left out until there is one. */
  readonly sacrificedBy?: readonly SeatId[];
  /** The players who drew at least one card to a `draw` effect (Kwain, Itinerant Meddler: "each player who drew a card this way"), in the order they did; left out until there is one. */
  readonly drewBy?: readonly SeatId[];
  /** The cards a `revealUntil` of this resolution revealed, the card found included (Audacious Reshapers: "the number of cards revealed this way", CR 701.20a, 608.2c); left out until one is revealed. */
  readonly cardsRevealed?: number;
  /** The cards `draw` effects really drew, every player's added (Communal Brewing: "for each card drawn this way", CR 121.1); left out until one is drawn. */
  readonly cardsDrawn?: number;
  /** The players who searched a library to a `search` effect (Tempt with Discovery: "each player who searched a library this way"), in the order they did; left out until there is one. */
  readonly searchedBy?: readonly SeatId[];
  /** The players who accepted the offer of a `playersMay` effect (Tempt with Bunnies: "for each opponent who does", CR 101.4); left out until one does. */
  readonly playersAccepted?: number;
  /** The players who accepted the offer of a `playersMay` effect (Step Between Worlds: "Each player who does draws seven cards.", CR 101.4), in the order they answered; left out until one does. */
  readonly acceptedBy?: readonly SeatId[];
  /** The `search` instructions the player went through with (Lorehold group 1: "If you search your library this way, shuffle"). */
  readonly searched?: number;
  /** The total power of the creatures each player controlled that `exile` effects exiled, by seat (Oversimplify: "the total power of creatures they controlled that were exiled this way"). */
  readonly exiledPowerBy?: Readonly<Record<number, number>>;
  /** The creatures each player controlled, by seat, that `exile` effects moved off the battlefield, wherever they went (Winds of Abandon: "for each creature exiled this way, its controller searches"). */
  readonly exiledCreaturesBy?: Readonly<Record<number, number>>;
  /** The creatures each player controlled, by seat, that `destroy` effects destroyed, as they were just before they died (Deadly Tempest: "the number of creatures they controlled that were destroyed this way"). */
  readonly destroyedCreaturesBy?: Readonly<Record<number, number>>;
  /** The lands each player controlled, by seat, that `destroy` effects destroyed, as they were just before they were destroyed (From the Ashes: "for each land destroyed this way, its controller"). */
  readonly destroyedLandsBy?: Readonly<Record<number, number>>;
  /** The lands each player sacrificed, by seat, to `sacrifice` effects ("For each land sacrificed this way, its controller"); left out until there is one. */
  readonly sacrificedLandsBy?: Readonly<Record<number, number>>;
  /** Never set: each player's own number is read from `destroyedCreaturesBy` (`rules/life-amounts.ts`); the key only lets the `thisWay` readers index every `ThisWayKind`. */
  readonly destroyedCreaturesOfAffected?: number;
  /** Never tallied as a number: read per player from `discardedCountBy` (kept so every `ThisWayKind` is a key here). */
  readonly discardedByAffected?: number;
  /** Never tallied as a number: read per player from `handPutBy`. */
  readonly handPutByAffected?: number;
  /** The permanents a `controllersMayExile` effect named (Disorienting Choice: "the chosen permanents"), each as the object it was; `chosenStillOnBattlefield` counts those still on the battlefield. */
  readonly chosenPermanents?: readonly ObjectId[];
  /** Never set: counted from `chosenPermanents` as it is read (`thisWayCount`), so the `thisWay` readers can index every `ThisWayKind`. */
  readonly chosenStillOnBattlefield?: number;
  /** The permanents `destroy` effects destroyed, by the id they had on the battlefield (Terastodon: "for each permanent put into a graveyard this way, its controller creates ..."); left out until some are. */
  readonly destroyedObjects?: readonly ObjectId[];
  /** The permanents `tap` effects tapped (Urge to Feed: "put a +1/+1 counter on each of those Vampires", CR 608.2c), by id; left out until some are. */
  readonly tappedObjects?: readonly ObjectId[];
  /** The permanents `removeFromCombat` effects took out of combat (Illusionist's Gambit: "remove all attacking creatures from combat and untap them"), by id; left out until some are. */
  readonly removedFromCombat?: readonly ObjectId[];
  /** The permanents `unattach` effects took attachments off (Akiri, Fearless Voyager: "If you do, tap that creature", CR 701.3d, 608.2c), by id; left out until some are. */
  readonly unattachedFrom?: readonly ObjectId[];
  /** Not kept by a resolution: set for the one object an `addCounters` with `perController` reads, to the total of the player who controls it (`exiledPowerBy`). */
  readonly exiledPowerOwn?: number;
  /** The total power, as each was goaded, of the creatures `goad` effects goaded (Havoc Eater: "the total power of creatures goaded this way", CR 701.15a); left out until some are goaded. */
  readonly goadedPower?: number;
  /** The creatures `goad` effects goaded (Kaima, the Fractured Calm: "for each creature goaded this way", CR 701.15a, 701.15d); left out until some are goaded. */
  readonly goadedCount?: number;
  /** The greatest mana value among the cards `revealTopCard` effects revealed (Alexander, Ship's Fool: "the greatest mana value among cards revealed this way", CR 701.20a, 202.3); left out until a card is revealed. */
  readonly revealedGreatest?: number;
}

/** An attacking creature (CR 508.1k). `blocked` stays true even if its blockers leave (CR 509.1h). */
export interface AttackerState {
  readonly object: ObjectId;
  readonly target: AttackTarget;
  readonly blocked: boolean;
  /**
   * For an attacker of a planeswalker or battle (D-200, CR 508.5, 506.4c): the player who was its defending player as it was declared, the controller of
   * the planeswalker or the protector of the battle. The creature may be blocked by that player's creatures, and its target is gone (it is attacking nothing and
   * deals no combat damage) once the permanent leaves, changes controller or protector, or stops being a planeswalker or battle (CR 506.4).
   */
  readonly defender?: SeatId;
  /**
   * The creature was required to attack as the attackers were declared (CR 508.1d, 701.15b): an effect or a requirement ("attacks each combat if able", goad) applied to it
   * and it was able to attack. Read by "if that creature had to attack this combat".
   */
  readonly hadToAttack?: true;
  /** The creature this attacker enlisted as it was declared (CR 702.154a, 702.154c): the creature its controller tapped for its enlist ability. Read by "if it enlisted a creature this combat" and by Enlist's "+X/+0". */
  readonly enlisted?: ObjectId;
  /** The attacked planeswalker or battle was removed from combat (CR 506.4): the creature attacks no player, planeswalker or battle any more (CR 506.4c). */
  readonly targetGone?: true;
}

/**
 * The combat phase in progress (CR 506). Created when attackers are declared and cleared when the
 * combat phase ends. A creature that left the battlefield is no longer in combat (CR 506.4), which
 * is checked against the battlefield rather than by editing these lists.
 */
export interface CombatState {
  readonly attackers: readonly AttackerState[];
  readonly blocks: readonly { readonly blocker: ObjectId; readonly attacker: ObjectId }[];
  /** Creatures that had first strike or double strike as the first damage step began (CR 510.4). */
  readonly firstStrikers: readonly ObjectId[] | null;
  /**
   * The defending players that have declared their blockers so far (CR 509.1), in turn order. Set only when more than one player is
   * attacked: with one defender the declaration is a single question and nothing needs to be remembered.
   */
  readonly blockersDeclaredBy?: readonly SeatId[];
  /**
   * The player who declares the blockers of this combat alone (Odric, Master Tactician, `controlBlocks` with `duration` `combat`, CR 509.1a): as `TurnLog.blocksChosenBy`, but it ends with
   * the combat. Absent unless an effect set it; when the turn also has one, this one is read first.
   */
  readonly blocksChosenBy?: SeatId;
  /** Defending players whose blocks a later turn effect took over from `blocksChosenBy` (CR 509.1a: the latest decides). */
  readonly blocksSuperseded?: readonly SeatId[];
}

/**
 * What a continuous effect does to the objects it affects, and so which layer `derive` applies it
 * in (CR 613.1): `setTypes` in layer 4, `setColors` in 5, `loseAllAbilities` and `grantKeyword` in
 * 6, `setPt` in 7b (CR 613.4b), `modifyPt` in 7c (CR 613.4c), and `copy` in layer 1 (CR 613.2a).
 * The numbers of `setPt` and `modifyPt` are what the effect's amounts came to as it resolved (CR 611.2c,
 * 608.2h, D-115): "-X/-X" with X = 2 is stored as -2/-2, and "+1/+1 for each artifact" as the count then.
 */
export type ContinuousChange =
  /**
   * "You may activate loyalty abilities of ~ twice this turn rather than only once" (`loyaltyTimesThisTurn`, Kaito, Dancing Shadow, CR 606.3): the loyalty abilities of the permanent the
   * effect names may be activated `times` times this turn. No layer: read where the limit is counted (`rules/loyalty.ts`).
   */
  | { readonly kind: 'loyaltyTimes'; readonly times: number }
  /**
   * "You may activate the loyalty abilities of planeswalkers you control twice this turn rather than only once" (`yourPlaneswalkersLoyaltyTimesThisTurn`, Urza Assembles the Titans,
   * CR 606.3, 611.2c): the loyalty abilities of every planeswalker `seat` controls when the limit is counted, not only the ones it controlled as the effect began, may be activated
   * `times` times this turn. `objects` is empty. No layer: read where the limit is counted (`rules/loyalty.ts`).
   */
  | { readonly kind: 'loyaltyTimesOfSeat'; readonly seat: SeatId; readonly times: number }
  /** A triggered mana ability that lasts the turn (`turnManaTrigger`, CR 605.1b): read in `rules/mana-triggers.ts`. */
  | {
      readonly kind: 'turnManaTrigger';
      readonly what: ObjectFilter;
      readonly mana: readonly ManaColor[];
    }
  /**
   * "You may cast spells from your hand this turn without paying their mana costs" (`mayCastHandFree`, Yusri, CR 118.9, 611.2a): `seat` may cast any spell of its hand for the
   * alternative cost `free` until the effect ends with the turn. No layer: read where casting is decided (`rules/legality.ts`, `alternativeCostAllowed`).
   */
  | { readonly kind: 'castHandFree'; readonly seat: SeatId }
  /**
   * "You may cast target card from your graveyard this turn" (D-135, CR 601.2, 611.2a): `seat` may cast the card the effect's
   * `objects` names from its owner's graveyard until the effect ends with the turn. No layer: read where casting is decided
   * (`rules/legality.ts`, `mayCastFromGraveyard`).
   */
  | {
      readonly kind: 'castPermission';
      readonly seat: SeatId;
      /**
       * "You may cast Zombie spells from your graveyard this turn" (`mayCastSpells`, issue 159): instead of the cards the effect's `objects` names, every card of `seat`'s
       * graveyard that this filter describes, whenever it is asked (`objects` is empty).
       */
      readonly spells?: ObjectFilter;
      /**
       * "You may cast a creature spell from that player's graveyard this turn" (`mayCastSpells.graveyardOf`, Whispersteel Dagger, CR 601.2, 108.3): with `spells`, the cards are those of
       * this seat's graveyard (the player the trigger was about), cast by `seat`.
       */
      readonly graveyardOf?: SeatId;
      /** "... and you may spend mana as though it were mana of any color to cast that spell" (`mayCastSpells.anyManaColor`, CR 609.4b): the spell cast with this permission carries `StackData.anyManaColor`. */
      readonly anyManaColor?: true;
      /** "You may play lands and cast spells from your graveyard" (`mayCastSpells.lands`, CR 305.1, 118.9): land cards of the graveyard may be played, and spells cast for an alternative cost. With `spells`. */
      readonly lands?: true;
      /** "You may cast a creature spell from ..." (`mayCastSpells.once`): casting a spell with this permission uses it up, as one spell is allowed. With `spells`. */
      readonly once?: true;
      /** "You may cast target creature card in a graveyard this turn" (`mayCast.anyGraveyard`, issue 159): the named card may be in any player's graveyard. */
      readonly anyGraveyard?: true;
      /**
       * "you may cast a spell from among those cards" (`mayCastOneMilled`, CR 601.2): the permissions an effect made for the cards it names share this key, and casting a spell with
       * one of them uses up all of them, because the effect allows one spell, not one for each card (`rules/cast.ts`).
       */
      readonly oneOf?: string;
      /**
       * "If that spell would be put into your graveyard, exile it instead" (D-359, CR 614.1a): the spell cast with this permission carries `StackData.exileInstead`
       * (`rules/cast.ts`, `beginCast`). Absent when the effect has no such rider.
       */
      readonly exileInstead?: true;
      /**
       * "You may cast it from your graveyard as an Adventure" (`mayCast.adventure`, Hildibrand Manderville, CR 715.3): only the Adventure half of the card may be cast with this permission
       * (face 1), never its creature half; `legality.ts` (`mayCastAdventureFromGraveyard`) reads it, and every other reading of `castPermission` ignores it.
       */
      readonly adventureOnly?: true;
    }
  /**
   * "Each instant and sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost." (`gainFlashbackFromManaCost`, CR 702.34a, 611.2a, 611.2c):
   * each card the effect's `objects` names, in its owner's graveyard, has flashback with the cost equal to its mana cost until the effect ends. No layer: read where casting is
   * decided (`rules/flashback-grant.ts`).
   */
  // `cost`: the flashback cost an effect named (The Fugitive Doctor), in place of the card's mana cost.
  | { readonly kind: 'flashbackFromManaCost'; readonly cost?: readonly Cost[] }
  /** "Each artifact creature card in your graveyard gains unearth {3} until end of turn" (`gainUnearth`, CR 702.84a, 611.2c): each card the effect's `objects` names has an Unearth ability with this cost until the effect ends. Read where the abilities of a graveyard card are derived (`rules/derive-statics.ts`). */
  | { readonly kind: 'grantUnearth'; readonly cost: readonly Cost[] }
  /**
   * "Target instant or sorcery card in your graveyard gains jump-start until end of turn" (`gainJumpStart`, CR 702.133a, 611.2a, 611.2c): each card the effect's `objects` names, in its
   * owner's graveyard, has jump-start until the effect ends. No layer: read where casting is decided (`rules/jump-start-grant.ts`).
   */
  | { readonly kind: 'jumpStart' }
  /**
   * "Until end of turn, each creature card in your graveyard gains the escape ability "Escape, {3}{B}, exile four other cards from your graveyard" (`gainEscape`, CR 702.138a, 611.2a, 611.2c): each card the
   * effect's `objects` names, in its owner's graveyard, has escape with this cost until the effect ends. No layer: read where casting is decided (`rules/escape-grant.ts`).
   */
  | { readonly kind: 'escapeGrant'; readonly cost: readonly Cost[]; readonly exile: number }
  /**
   * "Gain control of target creature" (`gainControl`, D-189, CR 613.1b): `seat` controls each permanent the effect's `objects` names while the effect
   * lasts. Layer 2: `controllerOf` (`rules/control.ts`) reads it, after the stored controller (the player the permanent entered under, CR 110.2) and
   * before anything else; of several the one with the latest timestamp decides (CR 613.7), and one that ends leaves the others. It never changes the
   * owner (CR 108.3) or a stack object.
   */
  | { readonly kind: 'control'; readonly seat: SeatId }
  /**
   * "You may play that card this turn" (`mayPlay`, D-151, CR 601.2, 305.1, 611.2a): `seat` may cast the card in exile `objects` names, or play it when it
   * is a land, until the effect ends. No layer: read where casting and playing are decided (`rules/legality.ts`, `mayPlayFromExile`).
   */
  | {
      readonly kind: 'playPermission';
      readonly seat: SeatId;
      /** `mayPlay.afterThisTurn` (Warp, CR 702.185a): the turn number the permission was made in; it is usable only in a later turn. */
      readonly afterTurn?: number;
      /** "You may cast it this turn" (`mayPlay.castOnly`, Lorehold group 1): the card may be cast, not played as a land. */
      readonly castOnly?: true;
      /** "During any turn you attacked with a commander, you may play those cards" (`mayPlay.duringTurnsAttackedWithCommander`, issue 101): usable only in a turn the seat declared a commander as an attacker. */
      readonly whenAttackedWithCommander?: true;
      /** "During any turn you attacked with a token, you may play that card" (`mayPlay.duringTurnsAttackedWithToken`, Neyali, Suns' Vanguard): usable only in a turn the seat declared a token as an attacker. */
      readonly whenAttackedWithToken?: true;
      /** "... you may play them if you control a Wizard" (`mayPlay.onlyIf`, Flameshape): usable only while the condition holds for the seat, read each time the card is cast or played. */
      readonly onlyIf?: Condition;
      /**
       * "You may cast that card this turn without paying its mana cost" (`mayCast.free`, Lorehold group 2, CR 118.9): the card is cast for no mana cost, as the alternative cost `free`
       * (the plain cast, paying the mana cost, is not allowed by this permission). With `castOnly` (Lorehold group 2), or without it (`mayPlay.free`, Lobelia, Defender of Bag End: a land card
       * is played as usual).
       */
      readonly free?: true;
      /**
       * "If that spell would be put into a graveyard, put it on the bottom of its owner's library instead" (`mayCast.bottomInstead`, Lorehold group 2, CR 614.1a): the spell cast with
       * this permission carries `StackData.bottomInstead` (`rules/cast.ts`, `beginCast`).
       */
      readonly bottomInstead?: true;
      /**
       * "Until end of turn, you may cast that card and you may spend mana as though it were mana of any color to cast that spell" (`mayPlay.anyManaColor`, issue 144, CR 609.4b): the spell
       * cast with this permission carries `StackData.anyManaColor` (`rules/cast.ts`, `beginCast`), and the cost of the card is read that way while it is still in exile.
       */
      readonly anyManaColor?: true;
      /**
       * "You may cast that card ..., and mana of any type can be spent to cast that spell" (`mayPlay.anyManaType`, Hostage Taker, CR 609.4b): as `anyManaColor`, but any mana pays any symbol, colored or
       * colorless (`StackData.anyManaType`).
       */
      readonly anyManaType?: true;
      /** "If that spell would be put into a graveyard, exile it instead" (`mayPlay.exileInstead`, Dire Fleet Daredevil, CR 614.1a): the spell carries `StackData.exileInstead`. */
      readonly exileInstead?: true;
      /** "Spells you cast this way cost {2} less to cast" (`mayPlay.lessGeneric`, Urianger Augurelt, CR 601.2f): the generic mana the cost of a spell cast with this permission goes down by (`rules/play-permission-cost.ts`). */
      readonly lessGeneric?: number;
      /** "That spell has undaunted" (`mayPlay.undaunted`, Durnan, CR 702.125a): the spell costs {1} less to cast for each opponent of its caster still in the game (`rules/play-permission-cost.ts`). */
      readonly undaunted?: true;
      /** "... you may cast it if it's a creature spell" (`mayPlay.creatureSpellsOnly`, Vivien, CR 601.2): only a creature card may be cast with this permission. */
      readonly creatureSpellsOnly?: true;
      /** Airbend (CR 701.65a, `mayPlay.airbend`): the spell is cast by the alternative cost `airbend`, {2}, and no other way. */
      readonly airbend?: true;
      /** "If you cast a spell this way, pay life equal to its mana value rather than paying its mana cost" (`mayPlay.lifeForMana`, Nashi, CR 118.9): the spell is cast by the alternative cost `lifeForMana`, and no other way. */
      readonly lifeForMana?: true;
      /** "You may play one of those cards" (`mayPlay.oneOf`, Nashi): the permissions of one effect share this key, and casting or playing one of the cards ends the others (`rules/play-permission-one.ts`). */
      readonly oneOf?: string;
      /**
       * "You may play that card until you exile another card with this enchantment" (`mayPlay.lasts` `untilSourceExilesAnother`, Furious Rise, CR 607.2a): the permanent whose linked
       * ability exiled the card; the permission is removed as that permanent exiles another card with `exileTop` `linked` (`rules/impulse.ts`).
       */
      readonly endsWhenExilesAnother?: ObjectId;
    }
  /**
   * "Until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost" (`mayCastEachType`,
   * CR 601.2, 118.9, 611.2a): one of these for each card type, each naming the exiled cards (`objects`). `seat` may cast one card in exile it names that has the card type
   * `type`, without paying its mana cost, at the timing of the spell, and the permission is used up by that cast (`rules/free-cast.ts`: it is removed). No layer: read where
   * casting is decided (`rules/legality.ts`).
   */
  | { readonly kind: 'freeCastPermission'; readonly seat: SeatId; readonly type: CardType }
  /**
   * "The next instant or sorcery spell you cast this turn costs {X} less to cast / has storm" (`nextSpellModifier`, issue 121, CR 601.2f, 702.40a): `seat`'s next spell that `spells`
   * describes costs `lessGeneric` less (generic mana only) and gains `grants`; the cast that it applies to uses it up (`rules/next-spell.ts`: it is removed as the spell is cast). No
   * layer: read where the cost is determined and as the cast is completed.
   */
  | {
      readonly kind: 'nextSpell';
      readonly seat: SeatId;
      readonly spells: ObjectFilter;
      readonly lessGeneric: number;
      readonly grants?: 'storm' | 'cascade' | 'undaunted' | 'convoke' | 'improvise';
      /** "Has affinity for artifacts" (Saheeli, the Gifted, CR 702.41a): {1} less for each permanent this matches that the caster controls, counted as the cost is determined. */
      readonly affinity?: ObjectFilter;
      /** "Can be cast as though it had flash" (Progenitor's Icon, CR 601.3b): the spell may be cast at the timing of an instant (`rules/legality.ts`). */
      readonly flash?: true;
      /** "The next spell you cast this turn can't be countered" (Mistrise Village, CR 101.2): the spell gets `StackInfo.uncounterable` as it is cast (`rules/next-spell.ts`). */
      readonly uncounterable?: true;
      /** "Can be cast without paying its mana cost" (World War Hulk, CR 118.9): the spell may be cast for the alternative cost `free` (`rules/legality.ts`). */
      readonly free?: true;
      /** Every spell that matches is changed until the turn ends, not only the first (Yidris, `nextSpellModifier.every`): a cast never uses the effect up. */
      readonly every?: true;
      /** What the source of the effect had chosen as the effect was made, for `chosenType` in `spells` (CR 607.2d). */
      readonly sourceChosen?: ChosenValues;
    }
  /**
   * "Until your next turn, instant, sorcery, and planeswalker spells that player casts cost {2} less to cast" (`playerSpellsCostLess`, CR 601.2f, 118.7a): every spell `seat` casts that
   * `spells` describes costs `lessGeneric` less (generic mana only) while the effect lasts. No layer: read where the cost is determined (`rules/spell-discount.ts`).
   */
  | {
      readonly kind: 'spellsCostLess';
      readonly seat: SeatId;
      readonly spells: ObjectFilter;
      readonly lessGeneric: number;
    }
  /**
   * "Rather than pay the mana cost of the next spell you cast this turn, you may pay life equal to that spell's mana value" (`nextSpellPayLife`, CR 118.9, 601.2b): `seat` may cast their next
   * spell by the alternative cost `lifeForMana`. The next spell `seat` casts uses it up, whether or not they pay that way (`rules/next-spell-life.ts`). No layer: read where casting is decided.
   */
  | { readonly kind: 'nextSpellLife'; readonly seat: SeatId }
  | { readonly kind: 'modifyPt'; readonly power: number; readonly toughness: number }
  /** `null` leaves that characteristic as the other effects before it set it (CR 701.12g: an exchange sets only a power or only a toughness). */
  | { readonly kind: 'setPt'; readonly power: number | null; readonly toughness: number | null }
  /** "Switch its power and toughness" (`switchPt`, CR 613.4d): layer 7d, after every other power and toughness effect. */
  | { readonly kind: 'switchPt' }
  | { readonly kind: 'loseAllAbilities' }
  /**
   * "It loses \"enchant creature card in a graveyard\" and gains \"enchant creature put onto the battlefield with this Aura\"" (`replaceEnchant`, CR 613.1f): layer 6, at the effect's timestamp
   * the enchant ability `loses` is taken away and the one `gains` is added.
   */
  | {
      readonly kind: 'replaceEnchant';
      readonly loses: Extract<Keyword, { readonly kind: 'enchant' }>;
      readonly gains: Extract<Keyword, { readonly kind: 'enchant' }>;
    }
  /** "Lose hexproof and shroud and can't have them" (`loseHexproofShroud`, D-649, CR 613.1f): layer 6, applied after every grant whatever its timestamp. */
  | { readonly kind: 'loseHexproofShroud' }
  /** "Lose hexproof" (`loseKeywordEffect`, CR 613.1f): layer 6, at the timestamp of the effect; a keyword granted later applies (CR 613.7). */
  | { readonly kind: 'loseKeyword'; readonly keyword: Keyword['kind'] }
  /**
   * A regeneration shield (CR 701.19a, D-120): no layer, it is read where a permanent would be destroyed
   * (`rules/regenerate.ts`). One shield protects the one permanent in `objects`, once, until end of turn.
   */
  | { readonly kind: 'regenerate' }
  | {
      readonly kind: 'grantKeyword';
      readonly keyword: Keyword;
      /** D-653 (CR 604.1, 109.5): given only while it is the turn of the object's controller ("During your turn, this creature has first strike"). */
      readonly duringYourTurn?: true;
    }
  /** D-230 (Backup): an ability, granted in layer 6 for the duration of the effect. */
  | { readonly kind: 'grantAbility'; readonly ability: Ability }
  /**
   * "Can't be blocked this turn" and the like (`restrict`, D-094): no layer. It gives the effect's
   * objects a restriction as the rules read it (CR 613.11) and is not an ability, so "loses all
   * abilities" leaves it. `derive` lists it in `restrictions`.
   */
  | {
      readonly kind: 'restrict';
      readonly restriction: Restriction;
      /** "Can't be blocked this turn except by Spirits": the creatures that can't block the object (a `cantBeBlocked` with them is a limit on blockers, not an unconditional restriction). */
      readonly blockers?: ObjectFilter;
    }
  /**
   * "You gain hexproof until end of turn" (`grantPlayerHexproof`, CR 702.11b, Hylda group 3): the effect's `players` have hexproof while it lasts. No layer: read where a
   * player is targeted (`rules/player-protection.ts`).
   */
  /** `from` (Veil of Summer, CR 702.11d): hexproof from these colors only. */
  | { readonly kind: 'playerHexproof'; readonly from?: readonly Color[] }
  /** "You may cast spells this turn as though they had flash" (`grantCastAsThoughFlash`, CR 601.3b): the effect's `players` may cast any spell at instant timing while it lasts. No layer: read in `castTiming`. */
  | { readonly kind: 'playerCastAsThoughFlash'; readonly spells?: ObjectFilter }
  /**
   * "Until end of turn, you may activate loyalty abilities of Jace planeswalkers you control on any player's turn any time you could cast an instant" (`grantInstantSpeedLoyalty`,
   * CR 606.3): the effect's `players` may activate the loyalty abilities of the permanents `planeswalkers` matches (read for that player as "you") whenever they have priority while it
   * lasts. No layer: read where an activation is checked (`rules/instant-loyalty.ts`).
   */
  | { readonly kind: 'playerInstantSpeedLoyalty'; readonly planeswalkers: ObjectFilter }
  /**
   * "Until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. If you cast a spell this way, pay life equal to its
   * mana value rather than pay its mana cost" (`grantPlayFromLibraryTop`, CR 401.5, 305.1, 118.9): the effect's `players` may play the top card of their own library while it lasts, a
   * spell for the alternative cost `lifeForMana` only, and see it when `look`. `source` is the object whose ability made the effect, as it was then (kept on a spell cast with it,
   * `StackData.castOnce`). No layer: read where casting, land plays and the view are decided (`rules/library-top-grant.ts`).
   */
  | { readonly kind: 'playerPlayFromLibraryTop'; readonly source: ObjectId; readonly look: boolean }
  /**
   * "Until your next turn, each creature you control enters with an additional +1/+1 counter on it" (`grantEntersWithCounters`, CR 614.1c, 614.12): while it lasts, each permanent that
   * `what` matches (`controller: 'you'` is the one effect `players` names) enters with `count` more counters of the kind. No layer: read as a permanent enters (`rules/enters-group.ts`).
   */
  | {
      readonly kind: 'groupEntersWithCounters';
      readonly what: ObjectFilter;
      readonly counter: string;
      readonly count: number;
    }
  /**
   * "Until end of turn, any time you could activate a mana ability, you may pay 1 life. If you do, add {C}" (`grantPlayerManaAbility`, CR 605.1a, 118.3, 611.2): the effect's
   * `players` have a mana ability that belongs to no permanent while it lasts. `source` is the spell that gave it (the mana it makes has it as its source), `life` the life
   * it costs and `mana` what it makes. No layer: read by the payment planner and the legal actions (`rules/player-mana.ts`).
   */
  | {
      readonly kind: 'playerPayLifeForMana';
      readonly source: ObjectId;
      readonly life: number;
      readonly mana: ManaColor;
    }
  /** Protection from everything granted to a player until their next turn (D-607). */
  | { readonly kind: 'playerProtectionEverything' }
  /** Protection from a player given to the players of the effect until end of turn (CR 702.16k, `grantPlayerProtectionFromChosenPlayer`): from each object `from` controls, and each they own that nobody else controls. */
  | { readonly kind: 'playerProtectionFromPlayer'; readonly from: SeatId }
  /** Protection from a color given to the players of the effect until end of turn (CR 702.16, `grantPlayerProtectionFromChosenColor`): from each source that has the color. */
  | { readonly kind: 'playerProtectionFromColor'; readonly color: Color }
  /** Prevents all increases and decreases to the player's life total (D-607). */
  | { readonly kind: 'playerCantChangeLifeTotal' }
  /** The players of the effect can't cast spells until the effect ends (`playerCantCastSpells`, CR 101.2): read wherever the engine decides whether a spell can be cast (`rules/cast-restrictions.ts`). */
  | {
      readonly kind: 'playerCantCastSpells';
      readonly spellTypes?: readonly CardType[];
      readonly notOfTypes?: readonly CardType[];
      readonly fromOutsideOwnHand?: true;
    }
  /** The players of the effect can't gain life until the effect ends (`playerCantGainLife`, CR 119.7): read by `cannotGainLife`. */
  | { readonly kind: 'playerCantGainLife' }
  /** The players of the effect can't lose life, lose the game or win it, as `what` says, until the effect ends (`playerCantLose`): read by `hasCantLose`. */
  | { readonly kind: 'playerCantLose'; readonly what: readonly ('life' | 'game' | 'win')[] }
  /** Damage takes the life totals of the effect's players to 1 at the lowest (`playerDamageLifeFloor`): read by `lifeLostToDamage`. */
  | { readonly kind: 'playerDamageLifeFloor' }
  /** Mana of these colors in the pools of the effect's players does not empty as steps and phases end (`playerKeepsUnspentMana`): read by `emptyManaPools`. */
  | { readonly kind: 'playerKeepsUnspentMana'; readonly colors: readonly ManaColor[] }
  /** The players of the effect have no maximum hand size until the effect ends (`noMaxHandSizeUntilYourNextTurn`, CR 402.2, 514.1): read by `maximumHandSizeOf`, ordered by the effect's timestamp (CR 613.11). */
  | { readonly kind: 'playerNoMaxHandSize' }
  /**
   * "Creatures your opponents control attack each combat if able [and attack a player other than you if able]" (`requireAttack`, CR 508.1d, 611.2c,
   * D-179): no layer and no fixed set (`objects` is empty): the requirement is read where attackers are declared (`rules/combat-legality.ts`), for
   * each creature `filter` matches then, with `controller` as "you". `awayFrom` is the controller of the effect when it also says "attack a player
   * other than you if able".
   */
  | {
      readonly kind: 'requireAttack';
      readonly filter: ObjectFilter;
      readonly controller: SeatId;
      readonly awayFrom?: SeatId;
    }
  /**
   * "Until your next turn, creatures can't attack you" (`creaturesCantAttackYou`, CR 508.1a, 611.2c): no layer and no fixed set (`objects` is empty): read where attackers are declared
   * (`rules/attack-bans.ts`), for each creature `filter` matches then, with `controller` as "you": none of them may be declared attacking `controller` as a player.
   */
  /**
   * "Until your next turn, each player may attack only the nearest opponent in the last chosen direction and planeswalkers controlled by that opponent" (`attackOnlyNearestOpponent`,
   * Teyo, Geometric Tactician): no layer and no fixed set (`objects` is empty): read where attackers are declared (`rules/attack-bans.ts`), for every creature.
   */
  | {
      readonly kind: 'attackOnlyNearest';
      readonly direction: 'left' | 'right';
    }
  /**
   * "This turn, creatures can't block unless their controller pays {X} for each blocking creature they control" (`blockTaxThisTurn`, War Cadence, CR 509.1d): no layer and no fixed set
   * (`objects` is empty): read where blockers are declared (`rules/block-tax.ts`), every blocker costing `symbols` (the X already fixed) to its controller.
   */
  | {
      readonly kind: 'blockTaxAll';
      readonly symbols: readonly string[];
      readonly source: ObjectId | null;
    }
  | {
      readonly kind: 'creaturesCantAttackPlayer';
      readonly filter: ObjectFilter;
      readonly controller: SeatId;
      /** "That opponent can't attack you this combat": only the creatures this player controls (fixed as the effect was made). */
      readonly of?: SeatId;
      /** "can't attack you or planeswalkers you control": the planeswalkers `controller` controls are barred too (CR 508.1a, 506.3). */
      readonly planeswalkers?: true;
      /** "can't attack you or permanents you control": every attackable permanent `controller` controls is barred too (CR 508.1a, 506.3). */
      readonly permanents?: true;
    }
  /**
   * "Until your next turn, creatures can't attack you unless their controller pays {2} for each of those creatures" (`creaturesCantAttackYou` with `tax`, CR 508.1d, 508.1h, 611.2c): no
   * layer and no fixed set (`objects` is empty): read where an attack is taxed (`rules/attack-tax.ts`), for each creature `filter` matches then, with `controller` as "you": each such creature
   * declared attacking `controller` as a player costs `symbols` (mana symbols) to its controller. `source` is the object named as the source of the payment.
   */
  | {
      readonly kind: 'attackTaxPlayer';
      readonly filter: ObjectFilter;
      readonly controller: SeatId;
      readonly symbols: readonly string[];
      readonly source: ObjectId | null;
    }
  /**
   * "Creatures you control with defender can attack this turn as though they didn't have defender" (`restrictGroup`, CR 609.4, 611.2c): no layer and no fixed set (`objects` is empty): each
   * creature `filter` matches when the rule asks (with `controller` as "you") has the restriction `restriction`, read by `hasRestriction` (`rules/restrictions.ts`).
   */
  | {
      readonly kind: 'groupRestriction';
      readonly filter: ObjectFilter;
      /** Objects the restriction leaves out, whatever the filter says. */
      readonly except?: readonly ObjectId[];
      readonly controller: SeatId;
      readonly restriction:
        | 'canAttackAsThoughNoDefender'
        | 'assignsDamageByToughness'
        | 'cantBlock'
        | 'cantAttack'
        | 'mustBlock';
    }
  /**
   * "During target opponent's next turn, creatures that player controls attack this planeswalker if able" (`requireAttackSource`, CR 508.1d, 611.2c): no layer and no
   * fixed set (`objects` is empty): read where `seat` declares attackers (`rules/combat-legality.ts`), for each creature `seat` controls then; a creature that is able to
   * attack `permanent` attacks it. Moot when `permanent` is not on the battlefield or cannot be attacked.
   */
  | { readonly kind: 'mustAttackPermanent'; readonly seat: SeatId; readonly permanent: ObjectId }
  /**
   * "Up to one target creature an opponent controls attacks ~ during its controller's next turn if able" (`requireObjectsAttackSource`, CR 508.1d, 611.2c): each of the effect's
   * `objects` attacks `permanent` when its controller declares attackers, if it is able to; read in `rules/combat-legality.ts`, not in a layer. Moot when `permanent` is not on the
   * battlefield or cannot be attacked.
   */
  | { readonly kind: 'mustAttackObjectPermanent'; readonly permanent: ObjectId }
  /**
   * "Goad target creature" (`goad`, CR 701.15a-d, D-639): the objects of the effect are goaded by the player `by`: they attack each combat if able and attack a player other
   * than `by` if able, until the next turn of `by` begins (`until`). The designation is not a characteristic or an ability (CR 701.15b): read in `rules/combat-legality.ts`,
   * not in a layer. At most one such effect for an object and a player (CR 701.15d).
   */
  | { readonly kind: 'goaded'; readonly by: SeatId }
  /**
   * "Attacks that opponent this turn if able" (`encore`, CR 702.141a, 508.1d, D-185): the objects of the effect must attack the player `seat` when
   * attackers are declared, if they are able to attack that player; a permanent or another player they could attack instead does not satisfy it.
   * A requirement of the rules, not a characteristic: read in `rules/combat-legality.ts`, not in a layer.
   */
  | { readonly kind: 'mustAttackPlayer'; readonly seat: SeatId }
  /**
   * "Each of those creatures can't attack you or planeswalkers you control" (`sparePermanents.own.cantAttackYou`, CR 508.1a): the objects of the effect can't be declared attacking
   * the player `seat` or the planeswalkers `seat` controls. A restriction of the rules, not an ability: read in `rules/attack-bans.ts`, not in a layer.
   */
  /**
   * "Target creature can't be blocked by creatures that player controls this turn" (`cantBeBlockedByPlayer`, CR 509.1b): the objects of the effect can't be blocked by a creature the player
   * `seat` controls. A restriction of the rules, read where the legality of a block is worked out (`rules/combat-legality.ts`), not in a layer.
   */
  | { readonly kind: 'cantBeBlockedByPlayer'; readonly seat: SeatId }
  /** "Creatures in each sector can be blocked this turn only by creatures in the same sector" (`blockSameSector`, Space Beleren): read where a block is checked. */
  | { readonly kind: 'blockSameSector' }
  /**
   * "You can't attack that player this turn" (`youCantAttackPlayers`, Call for Aid, CR 508.1a): no creature `seat` controls can be declared attacking a player of `players`; no fixed set of objects (`objects`
   * is empty), a restriction of the rules read in `rules/attack-bans.ts`.
   */
  | {
      readonly kind: 'controllerCantAttackPlayers';
      readonly seat: SeatId;
      readonly players: readonly SeatId[];
    }
  /**
   * "You can't sacrifice those creatures this turn" (`youCantSacrifice`, Call for Aid, CR 701.21a, 101.2): `seat` can't sacrifice the objects of the effect while it controls them; read in `rules/sacrifice-prevention.ts`.
   */
  | { readonly kind: 'controllerCantSacrifice'; readonly seat: SeatId }
  /**
   * "... can't block creatures you control" (`heldByCounter` with `cantBlockYours`, Immortal Obligation, CR 509.1a): each object of the effect can't block a creature `seat` controls
   * (read as the blocks are declared, `canBlockAttacker`).
   */
  | { readonly kind: 'cantBlockControlledBy'; readonly seat: SeatId }
  /** "Can't block with more than `max` creatures this combat" (`limitBlockers`, CR 509.1b): no fixed set (`objects` is empty): read where the blocks of `seat` are declared. */
  | { readonly kind: 'blockerLimit'; readonly seat: SeatId; readonly max: number }
  /** "Block it this turn if able" (`requireBlockOf`, CR 509.1c): each of the effect's `objects` is required to block `attacker` if able. */
  | { readonly kind: 'mustBlockAttacker'; readonly attacker: ObjectId }
  /** "It adapts as though it had no +1/+1 counters on it" (`adaptAsThoughFresh`): each of the effect's `objects`, until it next adapts. */
  | { readonly kind: 'adaptAsThoughFresh' }
  | {
      readonly kind: 'cantAttackPlayer';
      readonly seat: SeatId;
      /** Jace, Multiverse Architect: only the planeswalkers of this subtype `seat` controls are barred, not the player. */
      readonly planeswalkerSubtype?: string;
    }
  /**
   * "Until end of turn, if one or more tokens would be created under your control, twice that many of those tokens are created instead" (`doubleTokens`, issue 101, CR 614.1a,
   * 614.5): no layer and no fixed set (`objects` is empty): read as tokens would be created (`rules/token-replacement.ts`), for the tokens `filter` matches, with `controller` as "you"
   * and `source` the permanent that made the effect.
   */
  | {
      readonly kind: 'tokensDoubled';
      readonly filter: ObjectFilter;
      readonly controller: SeatId;
      readonly source: ObjectId;
    }
  /**
   * "Each token that would be created under an opponent's control this turn is created under your control instead" (`redirectOpponentTokens`, Crafty Cutpurse, CR 614.1a, 111.2): no layer and no
   * fixed set (`objects` is empty): read before the replacement effects of a creation of tokens are (`rules/token-control.ts`); `controller` is "you".
   */
  | { readonly kind: 'tokensRedirected'; readonly controller: SeatId }
  /**
   * "Until your next turn, creatures your opponents control enter tapped" (`permanentsEnterTapped`, CR 614.1c, 614.12, D-519): no layer and no fixed set (`objects` is
   * empty): read as a permanent enters the battlefield (`rules/enters-group.ts`, `enteredTappedByEffect`), for each permanent `filter` matches then, with `controller` as "you".
   */
  | { readonly kind: 'entersTapped'; readonly filter: ObjectFilter; readonly controller: SeatId }
  /** Either list may be absent: the part left out is not changed. See the `setTypes` effect. */
  | {
      readonly kind: 'setTypes';
      readonly types?: readonly CardType[];
      readonly subtypes?: readonly Subtype[];
      /** CR 205.1b: add to the types and subtypes the object has instead of replacing them. */
      readonly additive?: true;
      /** CR 205.4a, 613.1d: supertypes the object has in addition to its own (Cacophony Unleashed). */
      readonly supertypes?: readonly Supertype[];
      /** CR 612.8: the object's name becomes this one (it loses any names it had). */
      readonly name?: string;
      /** D-229 (CR 205.1a): card types the object loses ("isn't a creature"); the subtypes only they allowed go with them. */
      readonly remove?: readonly CardType[];
      /** CR 205.3m, 613.1d: the object loses every creature type it has ("loses all creature types"); its card types stay. */
      readonly loseCreatureTypes?: true;
      /** `loseLandTypes` (Ultima, CR 205.3i): every land type goes. */
      readonly loseLandTypes?: true;
    }
  | { readonly kind: 'setColors'; readonly colors: readonly Color[]; readonly additive?: true }
  /**
   * "Change the text of that creature by replacing all instances of one creature type with Vampire" (`changeText`, CR 612.1, 612.2, 613.1c): layer 3. Every instance of the creature type
   * `from` in the text printed on the object (its type line and the type words of its own abilities, never its name and never an ability another effect gave it, CR 612.3) is `to`.
   * Applied to the copiable values in timestamp order, before layer 4 (`rules/text-change.ts`).
   */
  | { readonly kind: 'changeText'; readonly from: Subtype; readonly to: Subtype }
  /**
   * "Exchange the text boxes of those creatures" (`exchangeTextBoxes`, CR 612.5, 613.1c): layer 3. The abilities printed on the object are replaced by the abilities printed on `with` (its
   * rules text, with the text changes on it applied); name, types and power and toughness stay (CR 612.5, 208.1). One such effect is made for each of the two objects.
   */
  | { readonly kind: 'exchangeText'; readonly with: ObjectId }
  /** The rules text the permanent has instead of its own (`entersAsCopy.exchangeTextBox`, CR 612.5): the other permanent's text as it was when the two were exchanged. */
  | { readonly kind: 'exchangedText'; readonly abilities: readonly Ability[] }
  /**
   * Layer 1 (CR 613.2a): the object becomes a copy: the copiable values (CR 707.2) it was given when
   * the effect began replace its own (CR 707.2b: later changes to the original do not reach it).
   */
  | {
      readonly kind: 'copy';
      readonly values: CopiableValues;
      /**
       * The effect is the permanent's own choice as it entered (`asEntersChoose` with `becomes`, Corrupted Shapeshifter, CR 613.2a, 707.2): a copiable effect of layer 1a that is not a
       * copy of another object, so the permanent is not "a copy" for what asks (`isCopying`).
       */
      readonly asEntersBecomes?: true;
      /** The name of the object copied, kept only when "except its name is ~" hides it (CR 707.9b): what a player is told, never read by a rule. */
      readonly copiedName?: string;
      /** The object copied, as it was then: what a player is told, never read by a rule. */
      readonly copiedFrom?: ObjectId;
      /** The object copied was a token, which has no card to draw by name: what a player is shown, never read by a rule. */
      readonly copiedToken?: true;
      /** What the exception of the copy effect left or gave the permanent (CR 707.9b): what a player is shown, never read by a rule. Absent when it is none of these. */
      readonly kept?: CopyKept;
    }
  /**
   * A prevention shield (CR 615): no layer, it is read where damage is dealt (`rules/prevention.ts`).
   * It protects the effect's `objects` and `players`, unless `recipients` widens that. `amount` is
   * what is left of the shield (CR 615.7), or 'all'. A numeric shield protects one recipient: the
   * effect that makes it, one per permanent or player named (CR 615.11), has them in `objects` or
   * `players`, or it protects `recipients`.
   */
  | {
      readonly kind: 'preventDamage';
      readonly scope: 'all' | 'combat' | 'noncombat';
      readonly amount: number | 'all';
      /**
       * Whom else it protects: `any` is every creature, planeswalker, battle and player; `each` is
       * the permanents on the battlefield `filter` matches as damage would be dealt, with `controller`
       * as "you" (CR 611.2c: a prevention effect changes the rules of the game, so what it covers is
       * not fixed when it begins). Absent: only the effect's `objects` and `players`.
       */
      readonly recipients?:
        | { readonly kind: 'any' }
        | { readonly kind: 'each'; readonly filter: ObjectFilter; readonly controller: SeatId };
      /** Only damage dealt by these sources (CR 609.7a); absent: any source. */
      readonly sources?: readonly ObjectId[];
      /**
       * Only damage dealt by a source this filter matches as the damage would be dealt (D-145: "by non-Spider creatures"), with
       * `controller` as "you"; absent: any source. Together with `sources` both must hold (the effect never sets both).
       */
      readonly sourceFilter?: { readonly filter: ObjectFilter; readonly controller: SeatId };
      /** "For each 1 damage prevented this way, create a token" (CR 615.5): the token `controller` (the controller of the effect) creates for each point this shield prevents. */
      readonly perPrevented?: { readonly definition: TokenDefinition; readonly controller: SeatId };
      /** "Prevent that damage and put that many +1/+1 counters on it" (CR 615.5): the counters `controller` puts on the permanent that would have been damaged, as many as this shield prevents. */
      readonly countersPrevented?: { readonly counter: string; readonly controller: SeatId };
      /** "You gain life equal to the damage prevented this way" (CR 615.5, `preventDamage.gainPrevented`): `controller` gains as much life as this shield prevents, each time; `origin` is the spell or ability that made it. */
      readonly gainPrevented?: { readonly controller: SeatId; readonly origin: ObjectId };
      /** The shield is used up by the first damage event it prevents (CR 615.8, `preventDamage.once`). */
      readonly once?: true;
      /**
       * With `once` (Impulsive Maneuvers, CR 510.2, 615.8): the step of the turn in which the shield prevented combat damage ("turn:step"), set by the first event it prevents. The shield goes
       * on preventing the combat damage of the same step (one creature's damage to several recipients is one time) and applies to no later one. Absent until it has been used.
       */
      readonly spentAt?: string;
      /** "... deals that much damage to that source's controller" (CR 615.5, `preventDamage.reflect`): `origin` is the spell or ability that made the shield, the source of the new damage. */
      readonly reflect?: {
        readonly to: 'sourceController' | 'creatureOrController';
        readonly origin: ObjectId;
      };
      /**
       * "When damage is prevented this way, ..." (CR 603.12, 615.5, `preventDamage.whenPrevented`): the triggered ability each prevention makes, controlled by `controller`, with `origin` (the
       * spell or ability that made the shield) as its source.
       */
      readonly whenPrevented?: {
        readonly effect: Effect;
        readonly origin: ObjectId;
        readonly controller: SeatId;
      };
    }
  /**
   * "The next time that creature would deal combat damage this turn, it deals double that damage instead" (Impulsive Maneuvers, CR 614.1a, 615.8, `doubleNextCombatDamage`): a one-shot
   * replacement effect read where combat damage is dealt (`rules/damage-bonus.ts`). It doubles the combat damage `sources` deal, all of it in the first step in which they deal any
   * (`spentAt`, "turn:step", set by the first event it doubles), and nothing in a later one.
   */
  | {
      readonly kind: 'doubleDamageOnce';
      readonly sources: readonly ObjectId[];
      readonly spentAt?: string;
    }
  /**
   * "All damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead" (Gideon's Sacrifice, CR 614.9, 616.1): a redirection effect
   * made by a resolving spell or ability. Damage that would be dealt to `controller` and to the other permanents `controller` controls is dealt to `target` instead, by the same
   * source, while `target` is on the battlefield and a creature, planeswalker or battle (CR 614.9: otherwise the effect does nothing); it applies once to a damage event (CR 614.5).
   */
  | {
      readonly kind: 'redirectDamage';
      readonly controller: SeatId;
      readonly target: ObjectId;
      /** Heroic Sacrifice ("you and creatures you control"): only the permanents this filter matches, for `controller`, besides the player; absent, every permanent `controller` controls. */
      readonly permanents?: ObjectFilter;
    }
  /**
   * "If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead" (Isengard Unleashed, CR 614.1a, 120.3,
   * 614.5, `multiplyDamageThisTurn`): a replacement effect made by a resolving spell or ability, read where damage is settled (`rules/damage-bonus.ts`). It multiplies by `multiplier` the
   * damage that a source `sources` matches (read for `controller`) would deal to a player other than `controller` or to a permanent such a player controls. Each effect gets one
   * opportunity for each damage event (CR 614.5), so two of them multiply by the product.
   */
  | {
      readonly kind: 'damageMultiplier';
      readonly controller: SeatId;
      /** The sources whose damage is multiplied (`multiplyDamageThisTurn`); absent for every source (`multiplyDamageToPlayer`). */
      readonly sources?: ObjectFilter;
      /** `multiplyDamageToPlayer` (Lightning, Army of One): only the damage to this player and to the permanents this player controls; absent, the opponents of `controller`. */
      readonly toPlayer?: SeatId;
      readonly multiplier: number;
    };

/**
 * The copiable values of an object (CR 707.2): the characteristics and abilities derived from the
 * text printed on it, as modified by copy effects. What a copy takes from the original.
 */
export interface CopiableValues {
  readonly characteristics: Characteristics;
  readonly abilities: readonly Ability[];
  /**
   * For an object with a shared type line, a Room (CR 709.5, 709.5b): the values of its left and right half, which exist whatever the unlocked designations are (they are part
   * of the copiable values, also on the stack). `characteristics` and `abilities` are those of the object as a card (both halves combined, CR 709.4) or as a spell (the half
   * that was cast); on the battlefield `rules/rooms.ts` replaces them by those of the unlocked halves (CR 709.5: a locked half has no name, mana cost or rules text).
   */
  readonly doors?: readonly [DoorValues, DoorValues];
  /**
   * For the object of a flip card (CR 710): the values of its alternative (bottom) half, which exist whatever the status is (they are part of the copiable values, CR 707.2). `characteristics`
   * and `abilities` are those of the top half; on the battlefield `rules/flip.ts` replaces the name, type line, power, toughness, text and abilities by these when the permanent is flipped
   * (CR 710.1b, 710.2), keeping the mana cost and colors (CR 710.1c). A copy has both halves and takes the one its own status picks (CR 707.3).
   */
  readonly flip?: DoorValues;
}

/**
 * A continuous effect generated by the resolution of a spell or ability (CR 611.2), kept in the game
 * state until it ends. `objects` is the set it affects, fixed when the effect begins (CR 611.2c):
 * an object that left and came back is a new object (CR 400.7) and is not in it. `timestamp` is
 * taken from the state-wide counter when the effect is created (CR 613.7b) and `id` is
 * `ce<timestamp>`; the effects are listed in timestamp order. `rules/derive-layers.ts` applies
 * them layer by layer, and within a layer in timestamp order. The cleanup step removes the
 * `until: 'endOfTurn'` ones (CR 514.2); a `permanent` one lasts for the rest of the game
 * (CR 611.2a, "if no duration is stated").
 */
export interface ContinuousEffect {
  readonly id: string;
  readonly timestamp: number;
  readonly objects: readonly ObjectId[];
  /** The players a prevention shield protects (`change.kind` 'preventDamage'); absent otherwise. */
  readonly players?: readonly SeatId[];
  readonly until: EffectEnd;
  readonly change: ContinuousChange;
}

/**
 * When a continuous effect ends: with the turn (`endOfTurn`, CR 514.2), never (`permanent`, CR 611.2a), at the end of a given turn of a player
 * (`turnEnd`: the cleanup step of the turn in which `seat` has had `turnsTaken` turns, D-151: "until the end of your next turn") or as the end step
 * of such a turn begins (`endStep`: "until your next end step"), or as such a turn begins (`turnStart`: "until your next turn", D-179).
 */
export type EffectEnd =
  | 'endOfTurn'
  | 'permanent'
  /** "This combat" (CR 506.1, 611.2a): the effect ends as the end of combat step ends, with the combat (`expireEndOfCombatEffects`). */
  | 'endOfCombat'
  /**
   * "Doesn't untap during its controller's next untap step" (D-517, CR 502.3): each permanent of `objects` is let go, one by one, as the untap step of
   * its controller (as it is then) has run; the effect ends with its last permanent (`expireUntapStepEffects`).
   */
  | 'nextUntapStep'
  | {
      /** `combatEnd` (Sizzling Soloist, CR 508.1d, 611.2a): as the end of combat step of a turn of `seat` ends, once `turnsTaken` of that player's turns have begun, or with that turn. */
      readonly kind: 'turnEnd' | 'endStep' | 'turnStart' | 'combatEnd';
      readonly seat: SeatId;
      readonly turnsTaken: number;
    }
  /**
   * "For as long as you control this" (D-189, CR 611.2b): while `seat` controls the permanent `source` and that object is on the battlefield; it
   * ends, for good, as that stops being so (`rules/control-effects.ts`, `endLostControlEffects`, run with the state-based actions).
   */
  | {
      readonly kind: 'whileControlling';
      readonly seat: SeatId;
      readonly source: ObjectId;
      /** "... and ~ remains tapped" (CR 611.2b, Rubinia Soulsinger): the duration also ends, for good, as `source` untaps. */
      readonly tapped?: true;
    }
  /**
   * "For as long as this Saga remains on the battlefield" (D-207, CR 611.2b): while the object `source` is on the battlefield; it ends, for good, as that stops
   * being so (`endLostControlEffects`, with the state-based actions). Whoever controls it does not matter.
   */
  | { readonly kind: 'whileOnBattlefield'; readonly source: ObjectId }
  /**
   * "For as long as this artifact remains tapped" (Immovable Rod, CR 611.2b): while the object `source` is on the battlefield and tapped; it ends, for good, as it untaps
   * (`untapPermanent`) or leaves the battlefield (`endLostControlEffects`, with the state-based actions).
   */
  | { readonly kind: 'whileTapped'; readonly source: ObjectId }
  /**
   * "For as long as it has a vow counter on it" (CR 611.2b, 122.1): while the object `object` is on the battlefield with a counter of the kind `counter`; it ends, for good, as that
   * stops being so (`endLostControlEffects`, with the state-based actions).
   */
  | { readonly kind: 'whileHasCounter'; readonly object: ObjectId; readonly counter: string }
  /**
   * "Until this creature is turned face down" (Vesuvan Shapeshifter, CR 611.2a, 708.8): while the permanent `object` is on the battlefield face up; it ends, for good, as the permanent
   * is turned face down (`turnFaceDownAll`) or leaves the battlefield (`endLostControlEffects`, with the state-based actions).
   */
  | { readonly kind: 'whileFaceUp'; readonly object: ObjectId };

/**
 * What happened this turn that some abilities ask about (D-139), kept for the whole game state and emptied as each turn begins
 * (`rules/flow.ts`): the activated abilities that were activated ("Activate only once each turn", CR 602.5b) and the combat damage dealt to
 * players ("whose controller was dealt combat damage by this creature this turn").
 */
export interface TurnLog {
  /** The monarch as this turn began (CR 725.1, "if you were the monarch as the turn began"). Absent when there was none. */
  readonly monarchAsTurnBegan?: SeatId;
  /**
   * The seats that foretold a card this turn with the special action (CR 116.2h, 702.143a), once for each card, in order: "the first card you foretell each turn" (`firstForetellFree`)
   * reads it. A card an effect made foretold (CR 702.143d) is not one they foretold (CR 702.143c). Absent when none.
   */
  readonly foretold?: readonly SeatId[];
  /**
   * The permanents whose "players can't search libraries" each player paid to ignore until end of turn (CR 116.2d, 514.2), one entry for each player and permanent. Absent when none.
   */
  readonly searchLockIgnored?: readonly { readonly seat: SeatId; readonly object: ObjectId }[];
  /**
   * The player who declares the blockers this turn (Berserker's Frenzy, `controlBlocks`, CR 509.1): they answer the declare blockers decision of every defending player, the latest effect
   * deciding. Absent unless an effect set it, so the state of a game without one hashes as before. The turn log starts afresh each turn, which ends the effect.
   */
  readonly blocksChosenBy?: SeatId;
  /**
   * Per defending player, who declares their blocks this turn when an effect named only its controller's opponents (`controlBlocks` with `defenders` `opponents`, CR 509.1a); it overrides
   * `blocksChosenBy`, which an effect that names everyone resets along with this.
   */
  readonly blockChooserFor?: Readonly<Partial<Record<SeatId, SeatId>>>;
  /**
   * The player who declares the attackers this turn (Master Warcraft, `controlAttacks`, CR 508.1): they answer the declare attackers decision of the active player in each combat phase of
   * the turn, the latest effect deciding. Absent unless an effect set it, so the state of a game without one hashes as before. The turn log starts afresh each turn, which ends the effect.
   */
  readonly attacksChosenBy?: SeatId;
  /** The permanents whose "once during each of your turns, you may ... from your graveyard" has been used this turn (D-232, `playFromGraveyardOnceEachTurn`). */
  readonly graveyardPlays?: readonly ObjectId[];
  /** The permanents whose `playFromLinkedExile` permission of the player whose turn it is (`turnPlayer`, Share the Spoils) has been used this turn: one land or spell for each (CR 305.1, 601.2a). */
  readonly linkedExileTurnPlays?: readonly ObjectId[];
  /** The permanent types ("land" for the land play) already played or cast this turn through each permanent's `playFromGraveyardEachType` permission. */
  readonly graveyardSlots?: readonly {
    readonly source: ObjectId;
    /** A permanent type, or `spell` for the one spell of `playFromGraveyardsPutFromLibraries` (Coram; its land play is `land`). */
    readonly type: CardType | 'spell';
  }[];
  /**
   * Each activated ability activated this turn: the object it belongs to and its index among that object's abilities. `loyalty` is set
   * when the ability was a loyalty ability (D-200): CR 606.3 allows one loyalty ability of a permanent a turn, whichever it is.
   */
  readonly activated: readonly {
    readonly object: ObjectId;
    readonly abilityIndex: number;
    /**
     * The fingerprint of the ability (`rules/ability-key.ts`) when it has an activation limit ("Activate only once each turn", "no more than twice each turn"): CR 602.5b, the
     * limit stays with the ability even when an ability before it is lost and its index moves. Absent for an ability with no such limit.
     */
    readonly ability?: string;
    /** Dragon Whelp (CR 602.2, 608.2c): for an ability that reads how often it was activated this turn (`abilityActivatedTimes`), its effect's text, by which the activations are counted. */
    readonly counted?: string;
    readonly loyalty?: true;
    /** The player who activated the loyalty ability (The Chain Veil: "if you didn't activate a loyalty ability of a planeswalker this turn"). */
    readonly activator?: SeatId;
    /** The activation no longer counts toward the one loyalty ability of a permanent a turn (CR 606.3): `forgetLoyaltyActivations` (The Chain Veil). It still happened. */
    readonly forgotten?: true;
    /**
     * The player who activated an ability of a card that was in a graveyard as it was activated (issue 159, "activated an ability of a card in a graveyard this turn").
     * The card may have left since (unearth puts it onto the battlefield: a new object, CR 400.7), so the player is kept, not read from the card.
     */
    readonly fromGraveyard?: SeatId;
    /**
     * The player who activated this ability with a creature they control among its targets (Professor Hojo: "the first activated ability you activate during your turn that targets a
     * creature you control", CR 602.2b): set as the activation is finished, from the targets chosen then. Absent when the ability had no such target.
     */
    readonly targetedOwnCreature?: SeatId;
    /** The player who activated this equip ability (Forge Anew: "the first equip ability you activate during each of your turns", CR 702.6a). Absent for any other ability. */
    readonly equip?: SeatId;
  }[];
  /**
   * Each combat damage event to a player this turn: the source that dealt it and the player dealt it (damage prevented entirely is not here). D-475
   * (CR 120.2a, 608.2h, 113.7a): also what the source was as it dealt the damage, for "if a player was dealt combat damage by a Zombie this turn": its card
   * types, its subtypes and who controlled it (read from the permanent, or from its last-known information when it had left), so a source that has died
   * or changed still counts as it was.
   */
  readonly combatDamaged: readonly {
    readonly source: ObjectId;
    readonly player: SeatId;
    readonly types: readonly CardType[];
    readonly subtypes: readonly Subtype[];
    readonly controller: SeatId | null;
  }[];
  /**
   * Each time a player put counters on a permanent this turn (CR 122.6, Lasting Tarfire: "if you put a counter on a creature this turn"), in order: the player, the kind of counter and
   * the card types the permanent had as it got them. Counters no player put (`counterAdded` with no `by`) are not here. Absent until one was put, so the state of a game where none
   * was is as it was.
   */
  readonly countersPut?: readonly {
    readonly seat: SeatId;
    readonly counter: string;
    readonly types: readonly CardType[];
  }[];
  /**
   * Each time counters were put on a permanent this turn by anyone (CR 122.6, Wakka, Devoted Guardian: "if a counter was put on this creature this turn"), in order: the permanent and the
   * kind of counter. Unlike `countersPut` it also has the counters no player put. Absent until one was put, so the state of a game where none was is as it was.
   */
  readonly countersPutOn?: readonly {
    readonly object: ObjectId;
    readonly counter: string;
    /** The player who put it (a `counterAdded` event with a `by`), absent for a counter no player put (Beast, Erudite Aerialist: "you've put one or more +1/+1 counters on ~ this turn"). */
    readonly by?: SeatId;
  }[];
  /**
   * Each permanent that became tapped this turn (CR 701.26a, Captain America, Living Legend: "if it's the first time that creature has become tapped this turn"), each once, by the id it had
   * as it became tapped (CR 400.7). Recorded after the triggers of the event are found. Absent until a permanent was tapped, so the state of a game where none was is as it was.
   */
  readonly tapped?: readonly ObjectId[];
  /**
   * Each time a player activated an ability of an artifact this turn, a mana ability included, in order (issue 128, Tezzeret, Betrayer of Flesh: "the first activated ability of an artifact you
   * activate each turn"). Kept only while a permanent has an ability that reads it (`abilityCostReduction` with `firstOfArtifactEachTurn`), so the log of every other game is as it was.
   */
  readonly artifactActivated?: readonly SeatId[];
  /**
   * The players who created tokens this turn (issue 128, Esix, Fractal Bloom: "the first time you would create one or more tokens during each of your turns"): each once, in order, added as
   * their first token of the turn is made, whatever the permanent that reads it was doing. Absent until a token is made.
   */
  readonly tokensCreatedBy?: readonly SeatId[];
  /** Each time a player investigated this turn (CR 701.16a, issue 128), in order, one entry for each action: "whenever you investigate for the first time each turn". Absent until one did. */
  readonly investigated?: readonly SeatId[];
  /** Each time a player gained life this turn (D-149), in order, one entry for each life gain event: "for the first time each turn". */
  readonly lifeGained: readonly SeatId[];
  /** The life each player has gained this turn, by seat (D-252, CR 119.3): the sum of every life gain after replacement, for "if you gained 3 or more life this turn". */
  readonly lifeGainedTotal: readonly number[];
  /**
   * Each triggered ability that has triggered this turn (D-149): "this ability triggers only once each turn" (CR 603.2): the source and the fingerprint of the ability
   * (`rules/ability-key.ts`), not its place in the list of abilities, which moves when an ability before it is lost (CR 613.1f; CR 602.5b by analogy).
   */
  readonly triggered: readonly { readonly object: ObjectId; readonly ability: string }[];
  /**
   * The players whose inherent speed ability (CR 702.179d: "This ability triggers only once each turn") has triggered this turn. Absent until one did, so the state of a game with no
   * speed is as it was.
   */
  readonly speedTriggered?: readonly SeatId[];
  /**
   * How many combat phases have begun this turn (CR 506.1, 500.8; Tifa, Martial Artist: "If it's the first combat phase of your turn"): counted as each combat phase's beginning of
   * combat step begins, an added combat phase included. Absent until the first one began, so the state of a turn with no combat is as it was.
   */
  readonly combatPhases?: number;
  /**
   * Each triggered ability whose controller has taken the action it represents this turn (D-256): "Do this only once each turn" (CR 603.2h): the
   * source permanent, the fingerprint of the ability on it (`rules/ability-key.ts`: the same when an ability before it is lost, CR 613.1f) and the player who took the action
   * (the source's controller as the ability resolved).
   */
  readonly actionTaken: readonly {
    readonly object: ObjectId;
    readonly ability: string;
    readonly seat: SeatId;
  }[];
  /**
   * Each time a triggered ability that counts its resolutions (the effect has the condition `abilityResolvedTimes`, Galadriel group 1) began to resolve this turn: the
   * source permanent and the effect of the ability as text (the abilities written for the events of one printed "or" share it). Absent until one was recorded, so the
   * state of a game with no such ability is as it was.
   */
  readonly resolved?: readonly { readonly object: ObjectId; readonly key: string }[];
  /** The permanents whose "if you haven't added mana with this ability this turn" ability added mana this turn (Carpet of Flowers). Absent until one did. */
  readonly manaFromAbility?: readonly ObjectId[];
  /**
   * Each permanent that entered the battlefield this turn (D-151, Celebration: "two or more nonland permanents entered the battlefield under your
   * control this turn"), in order: who controlled it as it entered, its card types as it entered and whether it is a token. It stays when the
   * permanent leaves (CR 400.7: a new object is a new entry).
   */
  readonly entered: readonly {
    /** The permanent itself (D-151, Read ahead: a Saga "the turn it entered the battlefield"). */
    readonly object: ObjectId;
    readonly controller: SeatId;
    readonly types: readonly CardType[];
    /** Its subtypes as it entered (a Food token, "if a Food entered the battlefield under your control this turn"). */
    readonly subtypes: readonly string[];
    readonly token: boolean;
  }[];
  /** The damage each player has been dealt this turn, by seat (D-151, CR 120.3): all damage that was dealt after prevention, combat or not. */
  readonly damageTaken: readonly number[];
  /**
   * The permanents that have been dealt damage this turn (CR 120.3, 400.7: the same object; one that left and came back is a new one), each once, for "a creature that was dealt damage
   * this turn" (`ObjectFilter.dealtDamageThisTurn`). Damage that was prevented was never dealt. Absent until some permanent was dealt damage, so the state of a game without any hashes as before.
   */
  readonly damagedObjects?: readonly ObjectId[];
  /**
   * The excess damage each permanent has been dealt this turn (CR 120.10: damage beyond lethal damage, or beyond the loyalty of a planeswalker, damage already marked counted), by the
   * id it had as it was dealt the damage (CR 400.7), added up over every damage event; a permanent never dealt excess damage is left out. For "if that creature was dealt excess damage
   * this turn" (`damagedExcessThisTurn`). Absent until some permanent was, so the state of a game without any hashes as before.
   */
  readonly excessDamage?: Readonly<Record<ObjectId, number>>;
  /**
   * The permanents that were turned face up this turn (CR 701.40b, 708.8: the same object, by the special action or by an effect), each once, for "a creature that was turned face up
   * this turn" (`ObjectFilter.turnedFaceUpThisTurn`). Absent until a permanent was turned face up, so the state of a game without any hashes as before.
   */
  readonly turnedUp?: readonly ObjectId[];
  /**
   * Each source that dealt damage to a player this turn, combat or not (CR 120.3: damage that was prevented was never dealt), with the player dealt it and each pair once, by the id the source
   * had as it dealt the damage (CR 400.7: a source that has left is a new object if it returns), for "a creature that dealt damage to you this turn"
   * (`ObjectFilter.dealtDamageToYouThisTurn`). Absent until some player was dealt damage by a source, so the state of a game without any hashes as before.
   */
  readonly damagedPlayersBy?: readonly { readonly source: ObjectId; readonly player: SeatId }[];
  /**
   * Each source that dealt damage to a permanent this turn, combat or not (CR 120.3: damage that was prevented was never dealt), with the permanent dealt it and each pair once, by the ids
   * they had as the damage was dealt (CR 400.7), for "a creature dealt damage by this creature this turn" (`ObjectFilter.dealtDamageBySourceThisTurn`). The permanent is read through its old id once
   * it has died (CR 603.10a). Absent until some permanent was dealt damage by a source, so the state of a game without any hashes as before. Each pair also keeps the subtypes the source
   * had and the player who controlled it as it dealt the damage (read from the source, or its last-known information when it had left, CR 113.7a, 608.2h), for "a creature dealt damage
   * this turn by a Spider you controlled" (`ObjectFilter.dealtDamageThisTurnBy`): a source that changes afterwards still counts as it was. A pair is kept once for each such reading.
   */
  readonly damagedObjectsBy?: readonly {
    readonly source: ObjectId;
    readonly object: ObjectId;
    readonly subtypes: readonly Subtype[];
    readonly controller: SeatId | null;
  }[];
  /**
   * The damage each permanent has dealt this turn, by the id it had as it dealt it (CR 120.3, 400.7), after prevention, to players and permanents, combat or not, added up over every
   * damage event, for "if ~ has dealt 3 or more damage this turn" (`thisDealtDamageThisTurn`). Absent until some source dealt damage, so the state of a game without any hashes as before.
   */
  readonly damageBySource?: Readonly<Record<ObjectId, number>>;
  /**
   * The noncombat damage dealt this turn (CR 120.2b, after prevention) by the sources a player controlled as they dealt it, by their colors then: keyed `seat:color`
   * ("red sources you controlled dealt 4 or more noncombat damage this turn"). Absent until some colored source dealt noncombat damage.
   */
  readonly noncombatDamage?: Readonly<Record<string, number>>;
  /** The noncombat damage each player has been dealt this turn, by seat (CR 120.2b, after prevention). Absent until a player was dealt some. */
  readonly noncombatDamageTaken?: Readonly<Record<number, number>>;
  /**
   * The damage each source has dealt each permanent or player this turn (CR 120.3, after prevention, combat or not), added up over every damage event, keyed by the source's id as it
   * dealt the damage, `>`, then `p` and the seat for a player or the permanent's id as it was dealt the damage (CR 400.7), for "the greatest amount of damage dealt by a source to a
   * permanent or player this turn" (`Amount` `greatestDamageThisTurn`, Impact Resonance). Absent until some damage was dealt, so the state of a game without any hashes as before.
   */
  readonly damageByPair?: Readonly<Record<string, number>>;
  /**
   * The damage each permanent has been dealt this turn (CR 120.3, after prevention, combat or not), by the id it had as it was dealt the damage and then by the seat of the player who
   * controlled the source as the damage was dealt (CR 608.2h: a source that changes controller or leaves afterwards changes nothing), for "the amount of damage dealt to this creature
   * this turn by sources they controlled" (`Amount` `damageToThisThisTurn`). It is read through the old id once the permanent has left (CR 400.7, 603.10a). Absent until some permanent
   * was dealt damage.
   */
  readonly damageToObjects?: Readonly<Record<ObjectId, readonly number[]>>;
  /**
   * Each time a creature was declared as an attacker this turn, by its id (D-151): a creature that attacks in two combat phases appears twice.
   * "Whenever this creature attacks for the first time each turn" reads it.
   */
  readonly attacked: readonly ObjectId[];
  /**
   * Each creature that was declared as an attacker this turn with the player who declared it (issue 279, CR 508.1): one entry for each declaration, so a
   * creature that attacks in two combat phases appears twice. A creature put onto the battlefield attacking was never declared and is not here (CR 508.4).
   * Kept by the id the creature had as it attacked, so that a creature that has died since still counts for "you attacked with three or more creatures this turn".
   */
  readonly attackedWith: readonly {
    readonly object: ObjectId;
    readonly seat: SeatId;
    /** The creature was a token as it was declared (Neyali, Suns' Vanguard: "during any turn you attacked with a token"); a token that has left the battlefield has ceased to exist, so this is kept here. */
    readonly token?: true;
  }[];
  /**
   * Each player a creature was declared as an attacker attacking this turn (D-269, CR 508.6: a player has "attacked [a player]" if they declared
   * creatures as attackers attacking that player), in order: the creature and the player. A creature that attacks a planeswalker or a battle attacks
   * that permanent, not the player who controls or protects it, so it adds no entry; a creature put onto the battlefield attacking was never declared
   * as an attacker (CR 508.4: it is "attacking" but never "attacked"; CR 508.6) and adds none; a reselected attack (CR 508.7a) keeps the entry of the
   * player it was declared attacking and adds none for the new one.
   * "Each player this creature attacked this turn" reads it.
   */
  readonly attackedPlayers: readonly { readonly attacker: ObjectId; readonly player: SeatId }[];
  /**
   * Each card that was put into a graveyard from the battlefield this turn (D-179, CR 700.4: "put there from the battlefield this turn"), by the id it has
   * in the graveyard: a card that moved on from there is a new object (CR 400.7) and is not in it. A token is not (it is not a card).
   */
  readonly graveyarded: readonly ObjectId[];
  /**
   * Each card put into a graveyard this turn by being discarded (CR 701.9) or from a library (milled, CR 701.17; or any other move from a library), by the id it has in the
   * graveyard (Ahoy Mateys deck, Ghost of Ramirez DePietro). A token is not a card. Absent until one was recorded, so the state of a game where none was is as it was.
   */
  readonly discardedOrFromLibrary?: readonly ObjectId[];
  /**
   * Each card discarded this turn (CR 701.9), in order, by the player who discarded it and the id it has now (`object`: in the graveyard, or in exile when madness replaced the move;
   * null when it went nowhere, such as to the command zone). A card put into a graveyard from a library is not among them. Read by "you discarded this card this turn" (Mayhem, CR 702.187b:
   * `thisDiscardedThisTurn`) and by "if you discarded a card this turn" (`seat` alone). A card that left the graveyard is a new object (CR 400.7) and no longer matches. Absent until a
   * discard was recorded, so the state of a game where none was is as it was.
   */
  readonly discards?: readonly {
    readonly seat: SeatId;
    readonly object: ObjectId | null;
    /** The card types the card had in the hand as it was discarded (CR 603.2, 701.9a: "for the first time each turn" with a kind of card). Absent in a log written before this was kept. */
    readonly types?: readonly CardType[];
    /** CR 701.9c: it went unshown to a library, so none of its characteristics is defined. */
    readonly unknown?: true;
  }[];
  /**
   * The player who cycled each card this turn (CR 702.29a, 702.29c), in order, for "whenever you cycle a card for the first time each turn". Absent until a card was cycled, so the state of a
   * game where none was is as it was.
   */
  readonly cycles?: readonly SeatId[];
  /**
   * Each card put into a graveyard this turn from a library (milled, CR 701.17; or any other move from a library), by the id it has in the graveyard, a discard not among them
   * (Captain N'ghathrod, `putFromLibraryThisTurn`). A token is not a card. Absent until one was recorded, so the state of a game where none was is as it was.
   */
  readonly graveyardedFromLibrary?: readonly ObjectId[];
  /**
   * Each card milled this turn (CR 701.17a: put into a graveyard from the top of a library by the instruction "mill"), by the id it has in the graveyard. A card put there from a library by
   * another effect is not among them (Raul, `milledThisTurn`). A token is not a card. Absent until one was recorded, so the state of a game where none was is as it was.
   */
  readonly milled?: readonly ObjectId[];
  /**
   * Each card drawn this turn (CR 121.1), in order, by the player who drew it and the id it has in the hand (a draw that a replacement or the command zone took over is not here). A card that
   * leaves the hand is a new object (CR 400.7) and no longer matches, so "cards in your hand drawn this turn" (Sylvan Library, `ObjectFilter.drawnThisTurn`) is read from this list. Absent until
   * a card was drawn, so the state of a game where none was is as it was.
   */
  readonly drawn?: readonly { readonly seat: SeatId; readonly object: ObjectId }[];
  /**
   * Each card put into a graveyard this turn from a zone other than the battlefield (a hand, a library, the stack, exile, the command zone), by the id it has in the graveyard (CR 404.1,
   * 400.7; Banon, the Returners' Leader: "put there from anywhere other than the battlefield this turn"). A token is not a card. Absent until one was recorded.
   */
  readonly graveyardedElsewhere?: readonly ObjectId[];
  /**
   * Each permanent that left the battlefield this turn for any zone, a token included (CR 400.7; Revolt, CR 207.2c): who controlled it as it left, its card types as it left and
   * whether it is a token. Absent until one left, so the state of a game where none did is as it was.
   */
  readonly left?: readonly {
    readonly controller: SeatId;
    readonly types: readonly CardType[];
    readonly token: boolean;
  }[];
  /**
   * Each permanent sacrificed this turn (CR 701.21a; Evendo Brushrazer: "as long as you've sacrificed a nontoken permanent this turn"): the player who sacrificed it, its card types as it was
   * sacrificed and whether it is a token. Absent until one was sacrificed, so the state of a game where none was is as it was.
   */
  readonly sacrificed?: readonly {
    readonly controller: SeatId;
    readonly types: readonly CardType[];
    readonly token: boolean;
  }[];
  /**
   * Each permanent a `destroy` effect destroyed this turn (CR 701.8a; Cobra Trap: "if a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent
   * controlled"): who controlled it and its card types as it was destroyed, and `by`, the player who controlled the spell or ability that destroyed it (CR 608.2). Lethal damage and other
   * state-based actions destroy no permanent of a spell or ability and are not here, and neither is a permanent regenerated or indestructible (CR 701.19a, 702.12b). Absent until one was
   * destroyed, so the state of a game where none was is as it was.
   */
  readonly destroyed?: readonly {
    readonly controller: SeatId;
    readonly types: readonly CardType[];
    readonly by: SeatId;
  }[];
  /** Permanent-to-graveyard events, including tokens, with their characteristics immediately before leaving. */
  readonly died: readonly {
    readonly controller: SeatId;
    readonly types: readonly CardType[];
    readonly token: boolean;
    /** CR 700.9, 603.10a: whether the permanent was modified as it left the battlefield (a counter, an Equipment, or an Aura its controller controlled). */
    readonly modified: boolean;
    /** CR 700.4, 205.3: the subtypes it had as it left ("another Human died under your control this turn"). */
    readonly subtypes: readonly string[];
    /** CR 208.1: the power it had as it left, kept for a creature only ("the total power of Daleks that died this turn"). */
    readonly power?: number;
    /**
     * CR 108.3, 400.3: the player who owns it, whose graveyard it went to ("put into your graveyard from the battlefield this turn", Caller of the Claw). Only when that player is not
     * `controller`, so the state of a game where every permanent that died was its owner's is as it was; read as `owner ?? controller`.
     */
    readonly owner?: SeatId;
  }[];
  /**
   * Each time a card left a graveyard this turn (D-206, CR 400.7), by the seat that owns the card, in order: "if a card left your graveyard this turn".
   * A card that goes from one graveyard to another is not here (it stays in a graveyard: no zone change of that kind is made).
   */
  readonly leftGraveyard: readonly SeatId[];
  /**
   * The same cards with their card types as they were in the graveyard they left (CR 400.7), for "if a creature card left your graveyard this turn" (Syrix, Carrier of the Flame).
   * Absent until a card leaves a graveyard.
   */
  readonly leftGraveyardCards?: readonly {
    readonly seat: SeatId;
    readonly types: readonly CardType[];
  }[];
  /**
   * Each card put into a graveyard this turn from anywhere (CR 603.2, 400.7), in order: the seat that owns it and its card types in the graveyard. A token is not a card and is
   * not here. "For the first time each turn" of a trigger about cards put into your graveyard reads it.
   */
  readonly graveyardEntries: readonly {
    readonly seat: SeatId;
    readonly types: readonly CardType[];
    /** The zone the card was put into the graveyard from (issue 102, "put into your graveyard from your hand or library this turn"). */
    readonly from: Zone;
  }[];
  /**
   * Each surveil this turn (CR 701.25), in order: the player who surveilled. A surveil of 0 is no surveil (CR 701.25c) and is not here; one of an empty library is (CR 701.25d).
   * "Whenever you surveil for the first time each turn" (Whispering Snitch) reads it. Absent until one was recorded, so the state of a game where none was is as it was.
   */
  readonly surveils?: readonly SeatId[];
  /**
   * Each card a surveil put into a graveyard this turn (CR 701.25a), by the id it has in the graveyard, and the player who surveilled (Eye of Duskmantle: "cards in your graveyard
   * you've surveilled this turn"). A card that moved on from there is a new object (CR 400.7) and is not in it. Absent until one was recorded.
   */
  readonly surveiledCards?: readonly { readonly card: ObjectId; readonly by: SeatId }[];
  /** The modes a triggered ability chose this turn, by the permanent it belongs to (D-151, "choose one that hasn't been chosen this turn"). */
  readonly modesChosen: readonly { readonly source: ObjectId; readonly mode: number }[];
  /**
   * Each spell cast this turn (D-444, CR 601.2i), in order: who cast it and its card types as it was cast. A copy is not cast (CR 707.10) and is not here.
   * "Activate only if you've cast an instant or sorcery spell this turn" reads it. D-646 (CR 202.3, 202.3e): also its mana value as it was cast (an {X} counts as the number
   * announced, as it does for a spell on the stack), for "the greatest mana value among instant and sorcery spells you've cast this turn".
   */
  /** The permanents exerted this turn (CR 701.43a), as exerted as an attacker or as a cost; "if ~ hasn't been exerted this turn" reads it. */
  readonly exerted: readonly ObjectId[];
  readonly castSpells: readonly {
    readonly seat: SeatId;
    readonly types: readonly CardType[];
    readonly manaValue: number;
    /** The spell (Quandrix Unlimited group E): "your first spell with {X} in its mana cost each turn" tells it from the others. */
    readonly object: ObjectId;
    /** The spell's mana cost has an {X} (CR 107.3). */
    readonly hasX?: true;
    /** How many colors the spell had as it was cast (CR 105.2): "their first multicolored spell each turn". Absent for a colorless spell. */
    readonly colorCount?: number;
    /** The spell was cast from a graveyard (issue 159, CR 601.2a: "if you've cast a spell from a graveyard this turn"). */
    readonly fromGraveyard?: true;
    /** The spell was cast from its caster's own graveyard (CR 601.2a, 404.1; Sevinne, the Chronoclasm: "your first instant or sorcery spell from your graveyard each turn"). */
    readonly fromOwnGraveyard?: true;
    /** The spell was legendary (CR 205.4d): "your first nonlegendary artifact spell each turn" (Ashad, the Lone Cyberman). */
    readonly legendary?: true;
    /** The spell was cast from exile (Wild-Magic Sorcerer, CR 601.2a: "the first spell you cast from exile each turn"). */
    readonly fromExile?: true;
    /** The spell was cast from its caster's hand (CR 601.2a): "each spell you've cast this turn from anywhere other than your hand" counts those without it. */
    readonly fromHand?: true;
    /** The spell was historic as it was cast (CR 700.6: an artifact, a legendary or a Saga): "your first historic spell each turn" tells it from the others. */
    readonly historic?: true;
    /** The spell was an outlaw as it was cast (CR 700.12): "your first outlaw spell each turn" tells it from the others. */
    readonly outlaw?: true;
    /** The subtypes the spell had as it was cast (CR 205.3, 601.2i): "your first instant, sorcery, or Villain spell each turn" tells it from the others. Absent for a spell with none. */
    readonly subtypes?: readonly string[];
    /** The subtypes of the sources that made the mana spent on the spell (Rain of Riches, CR 601.2h: "the first spell you cast each turn that mana from a Treasure was spent to cast"). */
    readonly manaSubtypes?: readonly string[];
    /** The colors the spell had as it was cast (CR 105.2, 601.2i): "the number of colors among permanents you control and spells you've cast this turn". Absent for a colorless spell. */
    readonly colors?: readonly Color[];
    /** The spell was cast face down (CR 708.4, 702.37c, 702.168a; Kadena, Slinking Sorcerer: "the first face-down creature spell you cast each turn" tells it from the others). */
    readonly faceDown?: true;
  }[];
  /**
   * The permanents whose "once each turn" alternative cost (`grantEnergyAlternative` with `oncePerTurn`, Tlincalli Hunter) or "once during each of your turns" cast permission
   * (`castOnceEachTurn`) was used this turn (CR 601.2b). Absent until one is.
   */
  readonly oncePerTurnGrants?: readonly ObjectId[];
  /**
   * CR 700.14 (Expend): the mana each player has spent to cast spells this turn, by seat (CR 601.2h: the mana actually spent, whatever the spell's cost was). Absent until a player
   * spends mana on a spell, and a seat that spent none has no entry.
   */
  readonly manaSpentOnSpells?: Readonly<Record<number, number>>;
  /**
   * CR 107.14 ("{E} you've paid or lost this turn"): the energy counters each player paid or lost this turn, by seat (a cost, a "you may pay {E}", counters an effect removed).
   * Absent until a player pays or loses one; a seat with no entry lost none (`rules/energy.ts`).
   */
  readonly energyPaidOrLost?: readonly number[];
}

export const EMPTY_TURN_LOG: TurnLog = {
  activated: [],
  combatDamaged: [],
  lifeGained: [],
  lifeGainedTotal: [],
  triggered: [],
  actionTaken: [],
  entered: [],
  damageTaken: [],
  attacked: [],
  attackedWith: [],
  attackedPlayers: [],
  graveyarded: [],
  died: [],
  leftGraveyard: [],
  graveyardEntries: [],
  modesChosen: [],
  exerted: [],
  castSpells: [],
};

export interface GameState {
  readonly engineVersion: number;
  readonly settings: GameSettings;
  /** The seed the game started with. With the action log it reproduces the game exactly. */
  readonly seed: number;
  readonly rng: RngState;
  readonly nextObjectNumber: number;
  readonly nextDecisionNumber: number;
  readonly nextTimestamp: number;
  readonly definitions: readonly CardDefinition[];
  readonly cards: Readonly<Record<CardId, CardInstance>>;
  readonly objects: Readonly<Record<ObjectId, GameObject>>;
  readonly seats: readonly SeatState[];
  /**
   * The mulligan process while it goes on (CR 103.5, `rules/setup.ts`): the players who have kept their opening hand (`kept`), and those who declared a mulligan in the
   * current round of declarations (`declared`), who take it together once every player still to keep has declared. Absent once every player has kept.
   */
  readonly mulliganRound?: {
    readonly kept: readonly SeatId[];
    readonly declared: readonly SeatId[];
  };
  /**
   * The monarch (CR 725.1, D-127): the player with the designation, or null while no effect has made anyone the
   * monarch (or when the monarch left the game and no player could take over, CR 725.4). One at most (CR 725.3).
   */
  readonly monarch: SeatId | null;
  /**
   * When each player last became the monarch, as a timestamp (CR 610.3b, D-231): "exile ... until an opponent becomes the monarch" does not exile when an opponent became it after the
   * ability triggered. Keyed by the seat; a seat that never became the monarch has no entry. Absent in a game saved before D-231.
   */
  readonly monarchBecameAt?: Readonly<Record<number, number>>;
  /**
   * The player with the initiative (CR 726.1, 726.3): one at most, absent while no effect has made anyone take it (or when the holder left the game and no player could take
   * over, CR 726.4). Public. See `rules/initiative.ts`.
   */
  readonly initiative?: SeatId;
  /**
   * How many spells each player cast in the turn before the current one (CR 601.2i), by seat, written as a turn begins from `SeatState.spellsCastThisTurn`: "if no spells were cast last turn",
   * "if a player cast two or more spells last turn" (issue 345). Absent before the second turn of the game, when there is no turn before.
   */
  readonly lastTurnSpellsCast?: readonly number[];
  /**
   * The spells cast this game (CR 601.2i), in the order they were cast: who cast each (`seat`), the name it was cast with (`name`, the face on the stack) and the stack object (`object`:
   * a card that changes zones is a new object, CR 400.7, so casting it again is another spell). "If you've cast another spell named ~ this game" (Approach of the Second Sun). A copy is not
   * cast (CR 707.10) and is never recorded. Absent until a spell is cast.
   */
  readonly spellsCastThisGame?: readonly {
    readonly seat: SeatId;
    readonly name: string;
    readonly object: ObjectId;
  }[];
  /** The active player of the turn before the current one (CR 502.2, 731.2): the seat whose count in `lastTurnSpellsCast` the day and night check reads. Written with it. */
  readonly lastTurnActiveSeat?: SeatId;
  /**
   * The players each seat declared attackers attacking in the last turn that seat took (CR 508.6, 609.4: "players who attacked you during their last turn"), by the seat that attacked, each player
   * once. Rolled as a turn ends (`startTurn`) from `turnLog.attackedPlayers`: an attack on a planeswalker or a battle is not an attack on a player. Absent until a turn has ended.
   */
  readonly attackedLastTurn?: Readonly<Record<number, readonly SeatId[]>>;
  /**
   * The day or night designation the game has (CR 731.1): absent while it is neither, as the game starts. Once set it is always one of the two (CR 731.1), changed at each untap
   * step by the spells the previous turn's active player cast (CR 502.2, 731.2) and by Daybound and Nightbound permanents (CR 702.145d, 702.145g), see `rules/day-night.ts`.
   */
  readonly dayNight?: 'day' | 'night';
  /** What has happened this turn that abilities ask about (D-139): see `TurnLog`. */
  readonly turnLog: TurnLog;
  /**
   * The names of the creatures that have dealt combat damage to each player this game, by the seat that was dealt it (CR 120.2a, 510.2; Gollum, Obsessed Stalker: "each opponent dealt
   * combat damage this game by a creature named ~"): the name the source had as it dealt the damage (read from the permanent, or from its last-known information when it had
   * left, CR 113.7a), each once. Damage prevented entirely is not recorded. Absent until a creature dealt combat damage to a player, so the state of a game without any hashes as before.
   */
  readonly combatDamagedByNames?: Readonly<Record<number, readonly string[]>>;
  /**
   * The players each creature was declared attacking in the combat phase in progress, or the last one that was (CR 506.1, 508.1, 508.6), with the player who declared it. Rolled into
   * `lastCombatAttacks` as the next combat phase begins. Absent before the first combat of the game.
   */
  readonly combatAttacks?: {
    readonly seat: SeatId;
    readonly attacks: readonly { readonly object: ObjectId; readonly player: SeatId }[];
  };
  /**
   * What each player attacked in their last combat phase before the one in progress ("a player this creature didn't attack during your last combat"), by the seat that declared the
   * attackers: the creature and the player it attacked. A combat phase with no attackers leaves an empty list. Absent for a seat with no earlier combat.
   */
  readonly lastCombatAttacks?: Readonly<
    Record<number, readonly { readonly object: ObjectId; readonly player: SeatId }[]>
  >;
  /** Modes chosen by a source object whose triggered ability uses `notRepeatedBySource`; zone changes create a new source id. */
  readonly modesChosenBySource?: Readonly<Record<ObjectId, readonly number[]>>;
  readonly battlefield: readonly ObjectId[];
  /** The permanents that are phased out (D-234, CR 702.26): objects whose `zone` is `'phased'`. Absent in a game saved before D-234. */
  readonly phased?: readonly ObjectId[];
  readonly exile: readonly ObjectId[];
  /** Top of the stack is the last element (CR 405.2). */
  readonly stack: readonly ObjectId[];
  readonly turn: TurnState;
  /**
   * The extra turns effects created that have not begun (CR 500.7), each the seat that takes it, in the order they were created: they are added directly after the
   * current turn and the most recently created one is taken first, so the next turn is the last of the list. Absent when there are none.
   */
  readonly extraTurns?: readonly SeatId[];
  /**
   * What the extra turns do at their end step (`extraTurn.atEndStep`): `index` is the place of the turn in `extraTurns`, which does not move while the turn waits, as turns are only added
   * and taken at the end of the list. Absent when there is none.
   */
  readonly extraTurnRiders?: readonly ExtraTurnRider[];
  /** CR 723.1: players whose next turn another player controls (`by`), at most one per `seat` (CR 723.1a). Absent with none (rules/turn-control.ts). */
  readonly turnControls?: readonly {
    readonly seat: SeatId;
    readonly by: SeatId;
    /** How many extra turns the player takes after the controlled one (Emrakul, CR 500.7); absent, none. */
    readonly extraTurns?: number;
  }[];
  /**
   * Present, and `true`, while the game's turn order is the reverse of the default one (CR 103.1: the default begins with the starting player and proceeds clockwise; Aeon
   * Engine, rulings of 2019-08-23). Read only through the turn-order helpers of `state/ops.ts` (`turnOrderStep`). Absent in the default order: reversing again removes the key
   * rather than writing `false`, so a game reversed twice is the game never reversed.
   */
  readonly turnOrderReversed?: true;
  /** How many extra turns have begun in the game (CR 500.7): what tells the rounds of the turn order from the turn counter. Absent while it is 0. */
  readonly extraTurnsTaken?: number;
  /**
   * The harm record (issue 624, `rules/harm.ts`): what each player did to each other player so far, by the key `"<victim>:<culprit>"`. Public information the AI reads;
   * no rule reads it. Absent while nothing was recorded, and in a game saved before it.
   */
  readonly harm?: Readonly<Record<string, HarmRecord>>;
  /** Commander tax counter: times each commander card was cast from the command zone (CR 903.8). */
  readonly commanderCasts: Readonly<Record<CardId, number>>;
  /** Combat damage dealt to each seat by each commander card (CR 903.10a). */
  readonly commanderDamage: Readonly<Record<string, number>>;
  readonly lki: Readonly<Record<ObjectId, LastKnownInfo>>;
  /** Commander objects put into a graveyard or exile since state-based actions were last checked (CR 903.9a). */
  readonly commanderWatch: readonly ObjectId[];
  /**
   * D-279 (CR 712.21a, 712.21b): the pairs of cards a melded permanent became as it left the battlefield for a graveyard, a library or exile, waiting for their
   * owner to order them (the order of two cards in a graveyard or a library, the timestamp order of two exiled cards), asked as state-based actions are
   * next checked. Absent when there are none (so a game without meld hashes as before).
   */
  readonly meldOrders?: readonly MeldOrder[];
  /** Triggered abilities that have triggered and wait to go on the stack (CR 603.3). */
  readonly pendingTriggers: readonly PendingTrigger[];
  /**
   * Delayed triggered abilities created by a spell or ability, waiting for their event (CR 603.7), oldest
   * first. Each triggers once and is removed when it does (D-121: Dash's return to the hand).
   */
  readonly delayedTriggers: readonly DelayedTrigger[];
  /** Cards exiled "until this leaves the battlefield" that wait to return (CR 610.3), oldest first. */
  readonly exileReturns: readonly ExileReturn[];
  /** Continuous effects from resolved spells and abilities, oldest first (CR 611.2, 613.7). */
  readonly continuousEffects: readonly ContinuousEffect[];
  readonly casting: CastingContext | null;
  /** Triggers being put on the stack, paused for a target choice (CR 603.3d); null otherwise. */
  readonly triggering: TriggeringContext | null;
  readonly combat: CombatState | null;
  readonly resolution: ResolutionContext | null;
  /** Number of actions applied so far; the length of the action log. */
  readonly actionCount: number;
  /** The one decision the engine is waiting on (SPEC 17.1 A2), or null when the game is over. */
  /**
   * While turning a permanent face up returns permanents to their owners' hands (CR 702.37e) and a commander among them waits for its owner's answer (CR 903.9b): the permanent turned up
   * and the permanents still to return, the first being the commander. Absent otherwise.
   */
  readonly turnUpReturn?: {
    readonly seat: SeatId;
    readonly source: ObjectId;
    readonly queue: readonly ObjectId[];
  };
  readonly pending: PendingDecision | null;
  readonly result: GameResult | null;
}

/** One optional life payment of a `payLifeColorReduction` ability, made as a spell is cast (CR 118.8, 601.2b, 601.2f): the permanent, the life and the colors it takes off. */
export interface LifeColorReduction {
  readonly source: ObjectId;
  readonly life: number;
  readonly colors: readonly Color[];
}

/**
 * What the exception of a copy effect left or gave the permanent, for the player to see beside what it copied ("..., except its name is Kimahri, Valiant Guardian and it has vigilance
 * and this ability", CR 707.9b). Never read by a rule: the copiable values of the effect hold the same facts.
 */
export interface CopyKept {
  /** "except its name is ~": the permanent kept the name it had. */
  readonly name?: true;
  /** "it has vigilance": the keyword abilities the exception gives, in the order it names them. Never empty. */
  readonly keywords?: readonly Keyword['kind'][];
  /** "and this ability": the ability that made it a copy is one of the copy's. */
  readonly thisAbility?: true;
}
