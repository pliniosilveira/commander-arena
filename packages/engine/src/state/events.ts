/**
 * Events (SPEC 4.2): every change emits typed events. The same stream drives trigger detection,
 * the game log and UI animation. Proposed changes pass through replacement and prevention first
 * (SPEC 17.1 A1); events describe what actually happened.
 */
import type { CastAlternativeKind } from '../ast/features';
import type { DungeonId, DungeonRoom, Zone } from '../ast/types';
import type { PartyType } from '../characteristics';
import type { CardId, ObjectId, SeatId } from '../ids';
import type { ManaColor } from '../mana/types';
import type { ChosenTarget } from './chosen';
import type { AttackTarget } from './combat-types';

/** One vote (CR 701.38a, D-194): the player who voted and the option they chose. */
export interface VoteCast {
  readonly seat: SeatId;
  readonly option: string;
}

/** The steps of a turn (CR 500.1). Defined here, with the events that name them, and re-exported by `./types`. */
export type StepId =
  | 'untap'
  | 'upkeep'
  | 'draw'
  | 'precombatMain'
  | 'beginningOfCombat'
  | 'declareAttackers'
  | 'declareBlockers'
  | 'firstStrikeDamage'
  | 'combatDamage'
  | 'endOfCombat'
  | 'postcombatMain'
  | 'end'
  | 'cleanup';

export type GameEvent =
  | { readonly kind: 'gameStarted'; readonly startingSeat: SeatId; readonly seed: number }
  | { readonly kind: 'mulliganTaken'; readonly seat: SeatId; readonly count: number }
  | { readonly kind: 'handKept'; readonly seat: SeatId }
  /** `extra`: the turn is an extra turn an effect created (CR 500.7). */
  | {
      readonly kind: 'turnBegan';
      readonly seat: SeatId;
      readonly turn: number;
      readonly extra?: true;
      /** CR 723.1: the player who controls this turn's active player. */
      readonly controlledBy?: SeatId;
    }
  /** CR 723.1: `by` will control `seat` during `seat`'s next turn. */
  | { readonly kind: 'turnControlSet'; readonly seat: SeatId; readonly by: SeatId }
  /** CR 700.3: `seat` separated the permanents they control into `piles` (names, in order); a pile may be empty. */
  | {
      readonly kind: 'permanentPilesSeparated';
      readonly seat: SeatId;
      readonly piles: readonly (readonly string[])[];
    }
  /** The pile (1 based) of `seat` chosen at random, whose permanents (`names`) are sacrificed. */
  | {
      readonly kind: 'randomPileChosen';
      readonly seat: SeatId;
      readonly pile: number;
      readonly names: readonly string[];
    }
  /** An effect gave `seat` an extra turn after the current one (CR 500.7). */
  | { readonly kind: 'extraTurnAdded'; readonly seat: SeatId }
  /** An effect reversed the game's turn order (Aeon Engine); `reversed` is whether it is the reverse of the default order afterwards (a second reversal gives the default back). */
  | { readonly kind: 'turnOrderReversed'; readonly reversed: boolean }
  /** An extra turn of `seat` that would have begun was skipped instead (CR 614.10, 500.7). */
  | { readonly kind: 'turnSkipped'; readonly seat: SeatId }
  | { readonly kind: 'stepBegan'; readonly step: StepId; readonly seat: SeatId }
  | {
      readonly kind: 'zoneChanged';
      readonly card: CardId | null;
      readonly from: ObjectId;
      readonly to: ObjectId;
      readonly fromZone: Zone;
      readonly toZone: Zone;
      /**
       * Put onto the battlefield at the same time as the other consecutive `simultaneous` events (CR 603.6a, D-272): one event puts several permanents onto the battlefield,
       * so each of them is checked for the enters triggers of all the others. Only on an event that enters the battlefield.
       */
      readonly simultaneous?: true;
      /**
       * D-277 (CR 712.21, 701.42a): the second card of a melded permanent. A melded permanent is one object represented by two cards, so one permanent
       * enters (or leaves) the battlefield and two cards move: the first card's event is the permanent's and this one is only the other card's own move
       * (a trigger about permanents entering or leaving does not count it again; a trigger about cards does). Only on a move to or from the battlefield. CR 730.2b, 730.3: the same
       * for each component of a merged permanent that is not the permanent itself: the card that merged with a permanent (`toZone` battlefield, `to` the permanent, no enters event), and
       * the cards a merged permanent became when it left.
       */
      readonly component?: true;
      /**
       * The controller of the spell or ability whose resolution moved a permanent from the battlefield to exile (CR 406.1, 603.2c, "a spell or ability you control exiles one or more
       * permanents from the battlefield"; Hero of Bretagard, Ranar the Ever-Watchful). Only on that move; absent for an exile that is a cost, a rule or a replacement effect.
       */
      readonly causedBy?: SeatId;
      /**
       * CR 701.8a, 614.1: the controller of the spell or ability that destroyed the permanent, on its own move to the graveyard. Absent for a sacrifice, a state-based action and a
       * move that is no destruction.
       */
      readonly destroyedBy?: SeatId;
    }
  /**
   * CR 603.6c, 800.4a: a phased-in permanent left the game because its owner (`owner`) left the game. It moved to no zone and became no new object, but a leaves-the-battlefield
   * ability that names no destination triggers on it, looking back at the permanent as it last existed (its last-known information, CR 603.10a). It names no card: a face-down
   * permanent stays hidden (CR 708).
   */
  | { readonly kind: 'permanentLeftGame'; readonly object: ObjectId; readonly owner: SeatId }
  /**
   * D-277 (CR 701.42a): two cards were exiled and melded: `permanent` is the one object that entered the battlefield, `cards` the two cards that
   * represent it (the first card's object entered, the second card is its `meldedWith`), `from` the two exile objects they were.
   */
  | {
      readonly kind: 'melded';
      readonly permanent: ObjectId;
      readonly cards: readonly [CardId, CardId];
      readonly from: readonly [ObjectId, ObjectId];
    }
  /**
   * CR 702.140c, 702.140d, 730.2 (Mutate): the spell `spell` (the object it was on the stack, `card` its card or null for a copy) merged with the permanent `object` as it resolved,
   * on top of it (`over`) or under it. `object` is the same permanent as before (CR 730.2b: it did not enter the battlefield); abilities that trigger "whenever a creature mutates" read this.
   */
  | {
      readonly kind: 'mutated';
      readonly object: ObjectId;
      readonly spell: ObjectId;
      readonly card: CardId | null;
      readonly over: boolean;
    }
  /**
   * D-277 (CR 701.42c): an effect told a player to meld objects that can't be melded (a token, a card that is not part of a meld pair, a card that is
   * no longer where it was); `objects` stay in their zone. `reason` says which rule stopped it.
   */
  | { readonly kind: 'meldFailed'; readonly objects: readonly ObjectId[]; readonly reason: string }
  /**
   * CR 701.40a (Manifest, D-309): `seat` manifested a card: the card was put onto the battlefield face down as a 2/2 creature, `object` is that permanent. The card is
   * not named (hidden information, CR 708.5): the `zoneChanged` event that comes before it has no card either. `from` is the seat whose library it came from (public: a
   * library's owner is, its cards are not): `seat` for "manifest the top card of your library", another seat for "of target opponent's library".
   */
  | {
      readonly kind: 'manifested';
      readonly seat: SeatId;
      readonly from: SeatId;
      readonly object: ObjectId;
      /** CR 701.58a (Cloak): the card was cloaked, a manifest with ward {2}. */
      readonly cloaked?: true;
    }
  /**
   * CR 116.2b, 701.40b, 708.8 (D-310): `seat` turned the face-down permanent `object` face up, a special action that does not use the stack. `card` is the card it
   * represents, which is public from now on; `object` is the same object (no zone change, so nothing entered: no enters ability triggers, CR 708.8). `cost` is the mana
   * symbols paid.
   */
  | {
      readonly kind: 'turnedFaceUp';
      readonly seat: SeatId;
      readonly object: ObjectId;
      readonly card: CardId;
      readonly cost: readonly string[];
    }
  /**
   * CR 708.2a, 708.2b (Obscuring Aether): an effect turned the face-up permanent `object` face down; `seat` controls it. It is the same object (nothing entered, CR 708.8) and a
   * face-down 2/2 creature from now on, so the event names no card (a face-down permanent's card is hidden, CR 708.2).
   */
  | {
      readonly kind: 'turnedFaceDown';
      readonly seat: SeatId;
      readonly object: ObjectId;
    }
  /**
   * CR 702.110b (Exploit; the rules text was not available to check the number): the creature `creature` with exploit exploited a creature: its controller `seat` sacrificed `sacrificed`
   * as its exploit ability resolved (the creature may have sacrificed itself). Emitted just before the sacrifice moves the permanent, so a creature that sacrificed itself is still on the
   * battlefield for the "When this creature exploits a creature" ability it has (CR 603.10a).
   */
  | {
      readonly kind: 'exploited';
      readonly seat: SeatId;
      readonly creature: ObjectId;
      readonly sacrificed: ObjectId;
    }
  /**
   * CR 709.5h (Room): `seat` unlocked the half `door` (0 the left half, 1 the right half) of the permanent `object`: it was given the unlocked designation, as it entered the
   * battlefield because that half was cast (CR 709.5d), by the special action (`cost` is the mana paid, CR 709.5e) or by an effect (CR 709.5f). `cost` is empty when none was paid.
   */
  | {
      readonly kind: 'doorUnlocked';
      readonly seat: SeatId;
      readonly object: ObjectId;
      readonly door: number;
      readonly cost: readonly string[];
    }
  /**
   * `seat` drew a card (CR 121.1): `object` is the card in their hand. `nth` is how many cards they have
   * drawn this turn including this one (D-111), which the `drawn` trigger's `nth` compares.
   */
  | {
      readonly kind: 'cardDrawn';
      readonly seat: SeatId;
      readonly object: ObjectId;
      readonly nth: number;
      /** Present, and `true`, when this was the first card the active player drew in the draw step that is going on (CR 504.1): the `drawn` trigger's `exceptFirstInDrawStep` reads it. */
      readonly firstInDrawStep?: true;
    }
  | { readonly kind: 'drewFromEmptyLibrary'; readonly seat: SeatId }
  /**
   * A draw of `seat` was skipped by the replacement effect `skipDraw` of `source` (D-332, CR 614.11, 121.6): no card was drawn and none was
   * attempted from an empty library.
   */
  | { readonly kind: 'drawSkipped'; readonly seat: SeatId; readonly source: ObjectId }
  /**
   * A draw of `seat` was replaced by `count` draws (D-379, CR 614.1a, 614.11, 614.11a): the permanents in `sources` each applied their `drawInstead` once, so
   * `count` is the number of cards `seat` now draws in its place, which the events that follow show. Not emitted for a draw nothing replaced.
   */
  | {
      readonly kind: 'drawReplaced';
      readonly seat: SeatId;
      readonly sources: readonly ObjectId[];
      readonly count: number;
    }
  /**
   * A draw of two or more cards of `seat` was replaced by one card for the controller of `source` and one for `seat` (Alms Collector, CR 614.1a, 121.2): the draws follow in the events.
   */
  | { readonly kind: 'drawSplit'; readonly seat: SeatId; readonly source: ObjectId }
  /**
   * A draw of `seat` was replaced by the exile of the top card of the library of `from`, face down (Shared Fate, CR 614.1a, 406.3): `card` is the card exiled (absent when that library had
   * no cards), remembered by `source`.
   */
  | {
      readonly kind: 'drawExiled';
      readonly seat: SeatId;
      readonly from: SeatId;
      readonly source: ObjectId;
      readonly card?: ObjectId;
    }
  /** CR 701.24. `by`: the controller of the spell or ability that caused the shuffle (Widespread Panic); absent when none did. */
  | { readonly kind: 'libraryShuffled'; readonly seat: SeatId; readonly by?: SeatId }
  /**
   * CR 706.1, 706.2 (D-271): `seat` rolled a die of `sides` sides; `result` is the natural result, drawn from the seeded generator of the game, and `modifier` (Danse Macabre) the
   * number the roll added to it, when it did (the result the abilities read is the sum). A random event: the host does not let the player undo past it, as for a draw or a shuffle.
   */
  | {
      readonly kind: 'dieRolled';
      readonly seat: SeatId;
      readonly sides: number;
      readonly result: number;
      readonly modifier?: number;
    }
  /**
   * CR 706.1, 603.2 (Vrondiss): `seat` rolled `count` dice (one or more) as one roll, after the `dieRolled` events of the dice that count. Dice a replacement had them ignore (CR 706.6) are
   * not in `count`. "Whenever you roll one or more dice" triggers once from this event.
   */
  | { readonly kind: 'diceRolled'; readonly seat: SeatId; readonly count: number }
  /**
   * CR 701.38a (Vote): every player has voted in a vote of the spell or ability `source` (controlled by `controller`): `cast` is who voted for what, in the order they voted (an option is a word of
   * the card, `seat:<n>` for a player or `object:<id>` for a permanent). With `secret` the votes were hidden until now (the log says nothing about a vote before this event). The trigger
   * `votingFinished` reads it and keeps the record.
   */
  | {
      readonly kind: 'votesRevealed';
      readonly source: ObjectId;
      readonly controller: SeatId;
      readonly cast: readonly VoteCast[];
      readonly secret: boolean;
      /** A secret choice of `eachPlayerChooses` (CR 701.38c): revealed together but not a vote, so `votingFinished` does not trigger. */
      readonly choice?: true;
    }
  /**
   * `seat` chose a player secretly for the permanent `object` ("secretly choose an opponent", `choosePlayer.secret`): the log tells that a choice was made and nothing of which; the player is
   * kept on the permanent (`GameObject.secretChoice`), shown to `seat` only until `playerRevealed`.
   */
  | {
      readonly kind: 'secretlyChose';
      readonly seat: SeatId;
      readonly object: ObjectId;
      /** A number (Wheel of Misfortune); left out, a player. */
      readonly what?: 'number';
    }
  /**
   * `seat` revealed the player it had chosen secretly for the permanent `object` (the cost "Reveal the player you chose", CR 701.20a): `player` is the player chosen, now shown to every player.
   */
  | {
      readonly kind: 'playerRevealed';
      readonly seat: SeatId;
      readonly object: ObjectId;
      readonly player: SeatId;
    }
  /**
   * CR 705.2: `seat` flipped a coin after calling `call`; `result` is the side that came up, drawn from the seeded generator of the game, and `won` is whether the call matched it
   * (the player wins the flip). A random event: the host does not let the player undo past it, as for a die.
   */
  | {
      readonly kind: 'coinFlipped';
      readonly seat: SeatId;
      /** Null for a flip nobody called ("flip five coins", CR 705.2): it is neither won nor lost. */
      readonly call: 'heads' | 'tails' | null;
      readonly result: 'heads' | 'tails';
      readonly won: boolean | null;
    }
  /**
   * CR 701.30d (Clash): `seat` won a clash: the card they revealed had a greater mana value than every other card revealed. "Whenever you win a clash" (`winsClash`) reads it. One event for
   * the winner; a clash nobody wins (equal values, or no card revealed) has none.
   */
  | { readonly kind: 'clashWon'; readonly seat: SeatId }
  /**
   * CR 701.17a (Mill, D-131): `seat` put the top cards of their library into their graveyard, as the new objects they
   * became there (CR 400.7), in the order they were milled (the top card first). One event for each player and each
   * instruction; a player with an empty library mills nothing and no event is emitted for them.
   */
  | { readonly kind: 'milled'; readonly seat: SeatId; readonly objects: readonly ObjectId[] }
  | {
      readonly kind: 'landPlayed';
      readonly seat: SeatId;
      readonly object: ObjectId;
      /** The face played when it is not face 0 (a modal double-faced card's back face, CR 712.12). */
      readonly face?: number;
      /** The zone the land was played from, only when it is not the hand ("Whenever you play a land from exile", CR 305.1). */
      readonly fromZone?: Zone;
      /** The permanent whose `playFromLinkedExile` permission the land was played with, when it was (Share the Spoils, CR 607.2a). */
      readonly viaLinkedExile?: ObjectId;
    }
  | {
      readonly kind: 'spellCast';
      readonly seat: SeatId;
      readonly object: ObjectId;
      readonly fromZone: Zone;
      /** The permanent whose `playFromLinkedExile` permission the spell was cast with, when it was (Share the Spoils, CR 607.2a). */
      readonly viaLinkedExile?: ObjectId;
      /** The permanent whose `castFromTopOfLibrary` permission the spell was cast from the top of the library with, when it was (Galea, Kindler of Hope, CR 601.3). */
      readonly viaLibrary?: ObjectId;
      /** How many spells the caster has cast this turn, this one included (D-229, "their second spell each turn"). */
      readonly nth: number;
      /** Number of targets chosen for this spell as it was cast (D-574). */
      readonly targetCount: number;
      readonly commanderTax: number;
      /** Life paid instead of commander-tax mana, when the card's face replaces it. */
      readonly commanderTaxLife?: number;
      /** Present (true) when a kicker cost was paid, at least once (CR 702.33d). */
      readonly kicked?: true;
      /** How many times the multikicker cost was paid (CR 702.33c); present when it is at least 1. */
      readonly kicks?: number;
      /** How many times the replicate cost was paid (CR 702.56a, D-129); present when it is at least 1. */
      readonly replicas?: number;
      /** Present (true) when the buyback cost was paid (CR 702.27a). */
      readonly boughtBack?: true;
      /** Present (true) when the offspring cost was paid (CR 702.175a). */
      readonly offspring?: true;
      /** The opponent the gift was promised to (CR 702.174a, D-135); present when the caster promised one. */
      readonly gift?: SeatId;
      /**
       * Present when cast by an alternative cost: from the graveyard with flashback (CR 702.34a), or
       * without paying its mana cost (CR 118.9, D-095), or for a named alternative cost (D-121: overload).
       */
      readonly alternative?: CastAlternativeKind;
      /**
       * The face cast, present when it is not face 0: the second half of a split card (CR 709.3),
       * an Adventure (CR 715.3), the back face of a modal double-faced card (CR 712.11b).
       */
      readonly face?: number;
      /** The X announced for the spell (CR 107.3a, D-103); present when it had an X to announce. */
      readonly x?: number;
      /** Present (true) when it was cast as the effect of its suspend ability (CR 702.62a, D-128). */
      readonly suspended?: true;
      /**
       * CR 700.14 (Expend): the mana the caster had spent to cast spells this turn before paying for this one, and after. Present when mana was spent on this spell; "Whenever you
       * expend N" triggers when N is above `before` and at most `after`.
       */
      readonly expend?: { readonly before: number; readonly after: number };
    }
  /**
   * A copy of a spell was put onto the stack (CR 707.10, D-129): by Storm, or by an effect that copies a spell. `copy`
   * is the new object (a spell that was not cast, so there is no `spellCast` for it), `original` the spell it copies (it
   * may have left the stack since), `seat` the player who controls the copy. The copy has the original's targets until
   * its controller has chosen new ones (`becameTarget` follows for each target it ends up with).
   */
  | {
      readonly kind: 'spellCopied';
      readonly seat: SeatId;
      readonly original: ObjectId;
      readonly copy: ObjectId;
    }
  /**
   * The target of a spell or ability on the stack was changed to another legal one (CR 115.7a, 115.7b, D-181): `object` is the spell or ability,
   * `seat` the player whose effect changed it, `from` the target it had and `to` the one it has now. `becameTarget` follows when the new target is
   * an object (Ward and the like). Nothing is emitted when the target could not be changed (CR 115.7a: it stays as it was).
   */
  | {
      readonly kind: 'targetChanged';
      readonly seat: SeatId;
      readonly object: ObjectId;
      readonly from: ChosenTarget;
      readonly to: ChosenTarget;
    }
  /**
   * `seat` committed a crime (CR 700.13, D-464): `object` is the spell they cast, the ability they activated or the triggered ability they put on the
   * stack, and at least one of its targets is an opponent of `seat`, a permanent, spell or ability an opponent controls, or a card in an opponent's
   * graveyard. Emitted once for the object, right after its `becameTarget` events and before its `spellCast` or `abilityActivated`; for a triggered
   * ability, after its `abilityTriggered`. A copy of a spell is put on the stack, not cast, so it makes none.
   */
  | { readonly kind: 'crimeCommitted'; readonly seat: SeatId; readonly object: ObjectId }
  /**
   * `seat` gave a gift (CR 702.174c): `object` is the instant or sorcery spell they control whose gift cost was paid, as it resolves, or the gift triggered ability of a
   * permanent they control, as it resolves (CR 702.174b). Emitted as the resolution begins, before the gift's effect.
   */
  | { readonly kind: 'giftGiven'; readonly seat: SeatId; readonly object: ObjectId }
  /**
   * `objects` phased out (CR 702.26a, 702.26g: those named and what is attached to them). It is no zone change (CR 702.26d): no trigger reads it as one; the scan for
   * triggers reads it to know that the permanents were on the battlefield, and saw the events, until this point (CR 603.2).
   */
  | { readonly kind: 'phasedOut'; readonly objects: readonly ObjectId[] }
  | {
      readonly kind: 'abilityActivated';
      readonly seat: SeatId;
      readonly source: ObjectId;
      readonly abilityIndex: number;
      readonly stackObject: ObjectId | null;
      /** The X announced for the ability (CR 602.2b, D-103); present when its cost had an X. */
      readonly x?: number;
      /** The ability is one of a permanent: its source was on the battlefield as it was activated (CR 602.2, 113.6); absent for an ability of a card in a hand or a graveyard. */
      readonly fromBattlefield?: true;
    }
  /**
   * The modes of a modal spell or ability were chosen (CR 601.2b, 602.2b, 603.3c, 700.2, D-114): for a
   * spell being cast, an ability being activated or a triggered ability being put on the stack.
   * `source` is the spell or ability on the stack; `modes` are indices into its modes, in printed order.
   * `automatic` is true when the engine chose because only one choice was legal.
   */
  | {
      readonly kind: 'modesChosen';
      readonly seat: SeatId;
      readonly source: ObjectId;
      readonly modes: readonly number[];
      readonly automatic: boolean;
    }
  | { readonly kind: 'manaAdded'; readonly seat: SeatId; readonly count: number }
  | { readonly kind: 'manaEmptied'; readonly seat: SeatId; readonly count: number }
  /**
   * A permanent became tapped (CR 701.26a): only an untapped one is tapped, so the event is the change from untapped to tapped. `by` is the player who tapped it
   * (D-510, CR 701.26a: "you tap"): the controller of the effect that tapped it, the player who paid the cost that tapped it (an ability's {T}, a crew or other tap
   * cost, a mana ability) or declared it as an attacker (CR 508.1f), the controller of a permanent regenerated (CR 701.19a: "its controller taps it"); nothing for a
   * permanent that no player tapped. `attacker` is true when it was tapped as it was declared as an attacker.
   */
  | {
      readonly kind: 'tapped';
      readonly object: ObjectId;
      readonly by?: SeatId;
      readonly attacker?: true;
    }
  /**
   * A player tapped a permanent for mana: activated a mana ability of it with {T} in its cost (CR 106.12), right after its `tapped` (D-189). `object` is
   * the permanent as it was tapped; it may be gone by the end of the same ability (a sacrifice is part of it). "Whenever an opponent taps an artifact for
   * mana" reads it.
   */
  | {
      readonly kind: 'tappedForMana';
      readonly object: ObjectId;
      readonly seat: SeatId;
      /** The mana the ability made (the types of it, not any additional mana of a triggered mana ability), added as the activation is completed; "the mana that land produced" (C.A.M.P.) reads it. Absent while the costs are paid. */
      readonly produced?: readonly ManaColor[];
    }
  /**
   * A permanent changed controller (CR 110.2, 613.1b, D-189): a control-changing effect began or ended and who controls the permanent is not who did
   * (`from`) but `to`. `permanent` is removed from combat when it was in it (`removedFromCombat`, CR 506.4).
   */
  | {
      readonly kind: 'controlChanged';
      readonly object: ObjectId;
      readonly from: SeatId;
      readonly to: SeatId;
    }
  /**
   * A spell on the stack changed controller (CR 112.2, 701.12b, Sudden Substitution): `from` controlled it, `to` does now. Not `controlChanged`: that one is about a permanent (its
   * triggers and the combat it leaves). Also emitted when the effect ends as a player leaves the game (CR 800.4a) and the spell goes back to who had it before.
   */
  | {
      readonly kind: 'spellControlChanged';
      readonly object: ObjectId;
      readonly from: SeatId;
      readonly to: SeatId;
    }
  | { readonly kind: 'untapped'; readonly object: ObjectId }
  | { readonly kind: 'priorityPassed'; readonly seat: SeatId }
  | {
      readonly kind: 'attackersDeclared';
      readonly seat: SeatId;
      readonly attackers: readonly { readonly object: ObjectId; readonly target: AttackTarget }[];
    }
  | {
      readonly kind: 'blockersDeclared';
      readonly seat: SeatId;
      readonly blocks: readonly { readonly blocker: ObjectId; readonly attacker: ObjectId }[];
    }
  /**
   * Creatures were put onto the battlefield blocking (CR 506.3e, 509.3a-d: Brimaz, King of Oreskos; Mirror Match): each `blocker` now blocks its `attacker`, without having been declared
   * as a blocker, so no "whenever this blocks" trigger sees it, while "becomes blocked by a creature" does (CR 509.3d). `newlyBlocked` are the attackers that were unblocked creatures
   * until now and became blocked (CR 509.1h): "becomes blocked" triggers for them (CR 509.3c).
   */
  | {
      readonly kind: 'enteredBlocking';
      readonly blocks: readonly { readonly blocker: ObjectId; readonly attacker: ObjectId }[];
      readonly newlyBlocked: readonly ObjectId[];
    }
  | { readonly kind: 'removedFromCombat'; readonly object: ObjectId }
  /**
   * Cards that were exiled went to the bottom of their owner's library in a random order (CR 702.85a, Cascade,
   * D-120). Only the number is told: which card went where is hidden, so no zone change is reported. `ordered` (D-324, CR 401.4: "Put two of them into your
   * hand and the rest on the bottom of your library in any order") says the owner chose the order, not the game's generator; the order is as hidden.
   */
  | {
      readonly kind: 'cardsBottomed';
      readonly seat: SeatId;
      readonly count: number;
      readonly ordered?: true;
    }
  /**
   * A regeneration shield replaced a destruction (CR 701.19a, D-120): the permanent was not destroyed;
   * its damage was removed, it was tapped (a `tapped` event follows when it was untapped) and, if it was
   * attacking or blocking, it was removed from combat (`removedFromCombat`).
   */
  | { readonly kind: 'regenerated'; readonly object: ObjectId }
  /**
   * The Umbra armor of `aura` replaced the destruction of `object` (CR 702.89a, D-417): the permanent was not destroyed and all damage marked on it was
   * removed; the Aura is destroyed next (its own events follow: it may be indestructible or regenerate, which `regenerated` says).
   */
  | { readonly kind: 'umbraArmorUsed'; readonly object: ObjectId; readonly aura: ObjectId }
  | { readonly kind: 'resolved'; readonly object: ObjectId }
  /**
   * The object is removed from the stack without resolving: every target was illegal (CR 608.2b),
   * or `reason` is 'interveningIf' and the "if" of a triggered ability no longer held (CR 603.4).
   */
  | {
      readonly kind: 'fizzled';
      readonly object: ObjectId;
      readonly reason?: 'interveningIf';
    }
  /** CR 701.6a: a spell or ability was countered; `by` is the controller of the spell or ability that countered it. */
  | { readonly kind: 'countered'; readonly object: ObjectId; readonly by: SeatId }
  | {
      readonly kind: 'damageDealt';
      readonly source: ObjectId;
      readonly to:
        | { readonly kind: 'object'; readonly id: ObjectId }
        | { readonly kind: 'player'; readonly seat: SeatId };
      readonly amount: number;
      /** True for combat damage (CR 510); commander damage counts only combat damage. */
      readonly combat: boolean;
      /**
       * Excess damage (CR 120.10): how much of `amount`, dealt to a permanent, was more than lethal damage (or more than a planeswalker's loyalty) as it was before this damage.
       * Present only when it is more than 0, so an event of damage that was not excess is the shape it always had.
       */
      readonly excess?: number;
      /**
       * True when `to` is a permanent that had not been dealt damage this turn before this damage (CR 120.3, `TurnLog.damagedObjects`): "dealt damage for the first time each turn".
       * Present only then, so an event of any other damage is the shape it always had.
       */
      readonly first?: true;
    }
  /**
   * Damage that would have been dealt was prevented by a shield (CR 615.1, 615.6): `amount` is the
   * part that was prevented, and the same step's `damageDealt` (if any) has the rest. Nothing
   * damage does (life loss, marked damage, lifelink) happens for it.
   */
  | {
      readonly kind: 'damagePrevented';
      readonly source: ObjectId;
      readonly to:
        | { readonly kind: 'object'; readonly id: ObjectId }
        | { readonly kind: 'player'; readonly seat: SeatId };
      readonly amount: number;
      readonly combat: boolean;
    }
  /**
   * Damage that would have been dealt to `from` is dealt to `to` instead (CR 614.9, D-192): a redirection effect, such as the one of Ancient
   * Adamantoise. `amount` is what was redirected, dealt by `source` to `to` as its own `damageDealt` (CR 120.3: what it does depends on `to`).
   */
  | {
      readonly kind: 'damageRedirected';
      readonly source: ObjectId;
      readonly from:
        | { readonly kind: 'object'; readonly id: ObjectId }
        | { readonly kind: 'player'; readonly seat: SeatId };
      readonly to:
        | { readonly kind: 'object'; readonly id: ObjectId }
        | { readonly kind: 'player'; readonly seat: SeatId };
      readonly amount: number;
      readonly combat: boolean;
    }
  /**
   * Damage that would have been dealt to `seat` is replaced by that player milling that many cards (CR 614.1a, 701.17a): the effect of Undead Alchemist. `amount` is the damage that is not
   * dealt (CR 120.3: no `damageDealt` follows, so none of its results happens); the `milled` event that follows says which cards went to the graveyard.
   */
  | {
      readonly kind: 'damageMilled';
      readonly source: ObjectId;
      readonly seat: SeatId;
      readonly amount: number;
      readonly combat: boolean;
    }
  /** `seat` had `from` energy counters and has `to` (CR 107.14, 122.1, D-209): gained with "You get {E}{E}", paid with {E}. */
  | {
      readonly kind: 'energyChanged';
      readonly seat: SeatId;
      readonly from: number;
      readonly to: number;
      /** The player who put the counters (CR 122.6), when `to` is more than `from`. */
      readonly by?: SeatId;
      /** These counters were put at the same time as the earlier ones `by` put on this player in the same run of events (CR 603.2c; `rules/counter-together.ts`). */
      readonly together?: true;
    }
  /** `seat` had `from` experience counters and has `to` (CR 122.1): gained with "You get an experience counter" or by proliferating. */
  | {
      readonly kind: 'experienceChanged';
      readonly seat: SeatId;
      readonly from: number;
      readonly to: number;
      /** The player who put the counters (CR 122.6), when `to` is more than `from`. */
      readonly by?: SeatId;
      /** These counters were put at the same time as the earlier ones `by` put on this player in the same run of events (CR 603.2c; `rules/counter-together.ts`). */
      readonly together?: true;
    }
  /** `seat` had `from` rad counters and has `to` (CR 122.1i, 728.1): gained, removed by an effect or by the inherent triggered ability of rad counters, or proliferated. */
  | {
      readonly kind: 'radChanged';
      readonly seat: SeatId;
      readonly from: number;
      readonly to: number;
      /** The player who put the counters (CR 122.6), when `to` is more than `from`. */
      readonly by?: SeatId;
      /** These counters were put at the same time as the earlier ones `by` put on this player in the same run of events (CR 603.2c; `rules/counter-together.ts`). */
      readonly together?: true;
    }
  /** CR 722.3a, 722.3c (D-214): `object` became prepared and the copy of its prepare spell was made in exile. */
  | { readonly kind: 'prepared'; readonly object: ObjectId; readonly copy: ObjectId }
  | {
      readonly kind: 'lifeChanged';
      readonly seat: SeatId;
      readonly from: number;
      readonly to: number;
    }
  /**
   * `seat` gained `amount` life (CR 119.3, 119.7; D-149), after any replacement of the amount (`lifeGainBonus`): one event for each gain,
   * together with its `lifeChanged`. `nth` counts the player's gains this turn, this one included ("for the first time each turn").
   */
  | {
      readonly kind: 'lifeGained';
      readonly seat: SeatId;
      readonly amount: number;
      readonly nth: number;
    }
  /**
   * `seat` investigated (CR 701.16a, issue 128): one event for each time the keyword action was done, whatever replaced the Clue it makes (a replacement effect changes the tokens, not the
   * action: Academy Manufactor's ruling). `nth` counts the player's investigations this turn, this one included ("for the first time each turn").
   */
  | { readonly kind: 'investigated'; readonly seat: SeatId; readonly nth: number }
  /**
   * `seat`'s poison counters changed (CR 120.3b infect damage, CR 120.3g toxic, CR 122.1): `from` and `to`
   * are the totals before and after. Ten or more is a loss at the next state-based action check (CR 704.5c).
   */
  | {
      readonly kind: 'poisonChanged';
      readonly seat: SeatId;
      readonly from: number;
      readonly to: number;
      /** The player who put the counters (CR 122.6), when `to` is more than `from`. */
      readonly by?: SeatId;
      /** These counters were put at the same time as the earlier ones `by` put on this player in the same run of events (CR 603.2c; `rules/counter-together.ts`). */
      readonly together?: true;
    }
  | {
      readonly kind: 'counterAdded';
      readonly object: ObjectId;
      readonly counter: string;
      readonly count: number;
      /** The player who put the counters (CR 122.6a; D-149), when one did: "whenever you put one or more +1/+1 counters on ~". */
      readonly by?: SeatId;
      /** These counters were put at the same time as the earlier ones `by` put on this object in the same run of events (CR 603.2c; `rules/counter-together.ts`). */
      readonly together?: true;
    }
  /** CR 701.37a (D-445): the permanent became monstrous (the monstrosity action; the `counterAdded` event of its counters comes first). */
  | { readonly kind: 'becameMonstrous'; readonly object: ObjectId }
  /** CR 701.64a: the permanent became harnessed. */
  | { readonly kind: 'becameHarnessed'; readonly object: ObjectId }
  /** CR 702.112a: the creature became renowned (the `counterAdded` event of its counters comes first). */
  | { readonly kind: 'becameRenowned'; readonly object: ObjectId }
  /** A crew ability of the Vehicle `object` resolved (CR 702.122e: "whenever this Vehicle becomes crewed"). */
  | { readonly kind: 'becameCrewed'; readonly object: ObjectId }
  /** CR 701.27a, 701.27e: the double-faced permanent `object` transformed (an effect or the day/night change); it is the same object, with its other face up now. */
  | { readonly kind: 'transformed'; readonly object: ObjectId }
  /** CR 710, 110.5: the permanent `object` of a flip card flipped; it is the same object, with the alternative characteristics of its card now (a flipped one is not flipped again, CR 710.4). */
  | { readonly kind: 'flipped'; readonly object: ObjectId }
  /**
   * CR 714.2, 714.2d (Narci, Fable Singer): a chapter ability of the Saga `object` finished resolving (it was not countered, nor removed by an intervening "if"); `final` is whether it is the
   * Saga's ability with the greatest chapter number among those the Saga has then. Emitted only while the Saga is on the battlefield.
   */
  | {
      readonly kind: 'chapterAbilityResolved';
      readonly object: ObjectId;
      readonly chapter: number;
      readonly final: boolean;
    }
  /**
   * CR 701.44a (Explore): the permanent `object` explored, and `revealed` says what the top card of its controller's library `seat` was: a land card, or a nonland card (also when no
   * card was revealed, CR 701.44a: the permanent gets the counter). It comes out as the card is revealed, so a trigger reads the card as it was then (a ruling of Nicanzil).
   */
  | {
      readonly kind: 'explored';
      readonly seat: SeatId;
      readonly object: ObjectId;
      readonly revealed: 'land' | 'nonland';
    }
  /**
   * CR 701.50f (Connive): the permanent `object` connived, controlled by `seat` (CR 701.50b: its last known controller when it had left the battlefield), after the draw, the discard
   * and the counter of CR 701.50a were done, even if some or all of them were impossible.
   */
  | { readonly kind: 'connived'; readonly seat: SeatId; readonly object: ObjectId }
  /** CR 702.100b (Evolve): the creature `object`, controlled by `seat`, evolved: a +1/+1 counter was put on it as its evolve ability resolved. */
  | { readonly kind: 'evolved'; readonly seat: SeatId; readonly object: ObjectId }
  /** CR 701.60a: the creature became suspected (the designation was set; a creature that was suspected already does not become suspected again, CR 701.60d). */
  | { readonly kind: 'becameSuspected'; readonly object: ObjectId }
  /** CR 719.3a, 719.3b: a Case became solved (the designation was set). */
  | { readonly kind: 'becameSolved'; readonly object: ObjectId }
  | {
      readonly kind: 'counterRemoved';
      readonly object: ObjectId;
      readonly counter: string;
      readonly count: number;
      /**
       * The player who removed the counters, when the event says (Watcher of Hours: "Whenever you remove a time counter from this card while it's exiled", CR 122.1, 702.62a): set by
       * the removal of a time counter by Suspend's upkeep ability, which its owner controls. Absent for any other removal, which a trigger that reads who removed it does not count.
       */
      readonly by?: SeatId;
    }
  | {
      readonly kind: 'died';
      readonly object: ObjectId;
      readonly card: CardId | null;
      /** CR 702.2b (Deathtouch): it had been dealt damage by a source with deathtouch, so the page can show that death apart. */
      readonly deathtouch?: true;
    }
  /**
   * CR 701.21 (Sacrifice): `permanent` is the id the permanent had on the battlefield (its
   * last-known information is in `GameState.lki`); emitted after its zone change.
   */
  | { readonly kind: 'sacrificed'; readonly permanent: ObjectId; readonly controller: SeatId }
  /** CR 111.1: a token entered the battlefield. It has no previous object. */
  | {
      readonly kind: 'tokenCreated';
      readonly seat: SeatId;
      readonly object: ObjectId;
      readonly name: string;
      /** The first token this player created this turn (`TurnLog.tokensCreatedBy` did not hold the seat yet): "for the first time each turn". */
      readonly firstOfTurn?: true;
    }
  /** CR 114.1 (D-201): `seat` got an emblem, `object`, in the command zone. */
  | { readonly kind: 'emblemCreated'; readonly seat: SeatId; readonly object: ObjectId }
  /**
   * CR 603.3: a triggered ability was put on the stack as `stackObject`. `chapter` is the chapter
   * number reached, for a Saga's chapter ability (CR 714.2).
   */
  | {
      readonly kind: 'abilityTriggered';
      readonly seat: SeatId;
      readonly source: ObjectId;
      readonly abilityIndex: number;
      readonly stackObject: ObjectId;
      readonly chapter?: number;
      /**
       * The ability triggered because its source, `entered`, entered the battlefield ("When this creature enters", CR 603.6a): what an `entersCausesTrigger` trigger reads
       * (Aboleth Spawn, CR 603.2). Absent for any other cause.
       */
      readonly entered?: ObjectId;
      /**
       * The ability triggered because its source, `attacking`, was declared an attacker (CR 508.1m): what an `attacksCausesTrigger` trigger reads (Firebender Ascension). Absent for
       * any other cause.
       */
      readonly attacking?: ObjectId;
    }
  /**
   * CR 603.3d: a triggered ability was removed as it was to be put on the stack, because a choice it
   * requires had no legal choice: `reason` 'noLegalTargets' says a target slot had fewer legal
   * targets than the ability needs ("destroy target creature an opponent controls" when there is
   * none). It never became an object on the stack, so there is no `abilityTriggered` for it.
   * `source` is the id its source had when it triggered (last-known information when it has left);
   * `chapter` is the chapter reached, for a Saga's chapter ability.
   */
  | {
      readonly kind: 'abilityRemoved';
      readonly seat: SeatId;
      readonly source: ObjectId;
      readonly abilityIndex: number;
      /**
       * `noLegalModes`: a modal ability with no legal choice of modes (CR 603.3c, 700.2b). `noModeChosen` (D-524): "choose up to one" and the controller chose none
       * (CR 700.2b: the ability is removed from the stack, after it was put there to choose).
       */
      readonly reason: 'noLegalTargets' | 'noLegalModes' | 'noModeChosen';
      readonly chapter?: number;
    }
  /**
   * An effect made `seat` choose permanents (CR 608.2d), or a cost did: `'sacrifice'` for the
   * permanents sacrificed, `'effect'` for the permanents an effect moves ("return a land you control
   * to its owner's hand"), `'crew'` for the creatures tapped to pay a crew cost (CR 702.122b; `source`
   * is then the crew ability on the stack). `automatic` is true when the engine chose because only
   * one legal choice existed (or no more than the number required).
   */
  | {
      readonly kind: 'permanentsChosen';
      readonly seat: SeatId;
      readonly source: ObjectId;
      readonly objects: readonly ObjectId[];
      readonly purpose:
        | 'sacrifice'
        | 'crew'
        | 'effect'
        | 'tap'
        | 'bounce'
        | 'exileCost'
        | 'fight'
        | 'blight'
        | 'untapCost'
        | 'waterbendCost'
        | 'removeCountersCost';
      readonly automatic: boolean;
      /** For purpose `'fight'` (D-145): the creature the chosen one is paired with; for the choice of what an Aura enters enchanting (D-149): the Aura. */
      readonly subject?: ObjectId;
    }
  /**
   * CR 700.8d (Stick Together): `seat` chose a party from among the creatures they control: `party` lists the creature that fills each type, empty when they chose none. `automatic`
   * is true when the player controls no creature of a party type, so there was nothing to choose. The creatures left out are sacrificed once the last player has chosen.
   */
  | {
      readonly kind: 'partyChosen';
      readonly seat: SeatId;
      readonly source: ObjectId;
      readonly party: readonly { readonly type: PartyType; readonly object: ObjectId }[];
      readonly automatic: boolean;
    }
  /**
   * CR 701.34a (Proliferate, D-149): `seat` proliferated: each permanent in `objects` and each player in `players` was given one more counter of
   * each kind it had (the `counterAdded` and `poisonChanged` events follow). Emitted even when nothing was chosen, once a choice was offered.
   */
  | {
      readonly kind: 'proliferated';
      readonly seat: SeatId;
      readonly source: ObjectId;
      readonly objects: readonly ObjectId[];
      readonly players: readonly SeatId[];
    }
  /**
   * CR 701.14a (Fight, D-145): the creatures `objects` fought: each dealt damage equal to its power to the other (the damage events follow). Not
   * emitted when one of them was no longer a creature on the battlefield (CR 701.14b).
   */
  | { readonly kind: 'fought'; readonly objects: readonly [ObjectId, ObjectId] }
  /**
   * CR 601.2c, 602.2b, 603.3d: `object` (a permanent or any object) became the target of the spell
   * or ability `by` as its targets were chosen, once per object for each spell or ability. Emitted
   * as the spell is cast or the ability activated, before `spellCast` or `abilityActivated`; for a
   * triggered ability, after its `abilityTriggered` (the ability is on the stack when its targets
   * are chosen).
   */
  | {
      readonly kind: 'becameTarget';
      readonly object: ObjectId;
      readonly by: ObjectId;
      readonly seat: SeatId;
      /** The target was changed to this (CR 115.7), not chosen (CR 601.2c): no `choosesTargets` ability triggers. */
      readonly changed?: true;
    }
  /**
   * `player` became the target of the spell or ability `by` on the stack, whose controller is `seat` (CR 601.2c, 602.2b, 603.3d), emitted with the `becameTarget` events of an object.
   * Read by "Whenever you or a permanent you control becomes the target of a spell or ability an opponent controls" (`Trigger.becomesTarget.orYou`).
   */
  | {
      readonly kind: 'playerBecameTarget';
      readonly player: SeatId;
      readonly by: ObjectId;
      readonly seat: SeatId;
      /** The target was changed to this (CR 115.7), not chosen (CR 601.2c): no `choosesTargets` ability triggers. */
      readonly changed?: true;
    }
  /**
   * CR 704.5j (Legend rule): `seat` controlled several legendary permanents named `name` and chose
   * to keep `kept` (an id on the battlefield); the others went to their owners' graveyards, which
   * their `zoneChanged` events show.
   */
  | {
      readonly kind: 'legendRule';
      readonly seat: SeatId;
      readonly name: string;
      readonly kept: ObjectId;
    }
  /**
   * CR 701.23 (Search): `seat` searched their own library and found `found` cards (0 when they
   * found none or nothing matched). The cards' names are public only through `cardsRevealed`.
   */
  /** `of` is the player whose library was searched, when it is not `seat`'s own. */
  | {
      readonly kind: 'librarySearched';
      readonly seat: SeatId;
      readonly found: number;
      readonly of?: SeatId;
    }
  /** "Look at the top six cards of your library" (D-139): `seat` looked at `count` cards; which they are stays hidden (`cardsRevealed` tells the ones revealed). */
  | { readonly kind: 'topCardsLooked'; readonly seat: SeatId; readonly count: number }
  /**
   * CR 701.22 (Scry): `seat` looked at the top cards of their library and put `top` of them back on
   * top and `bottom` on the bottom (counts: which cards stay hidden). Emitted after the cards moved,
   * also when the library held no card (both 0, CR 701.22d); never for "scry 0" (CR 701.22b).
   */
  | {
      readonly kind: 'scried';
      readonly seat: SeatId;
      readonly top: number;
      readonly bottom: number;
    }
  /**
   * CR 701.25 (Surveil): `seat` looked at the top cards of their library, put `toGraveyard` of them
   * into the graveyard and `top` back on top (counts). The cards that went to the graveyard are
   * public through their own `zoneChanged` events, which follow this one. Never for "surveil 0"
   * (CR 701.25c); with an empty library both are 0 (CR 701.25d).
   */
  | {
      readonly kind: 'surveiled';
      readonly seat: SeatId;
      readonly top: number;
      readonly toGraveyard: number;
    }
  /**
   * CR 702.47a (Splice): `seat` revealed `cards` from their hand and spliced them onto the spell `spell` as it was cast, in the order their text happens (CR 702.47b). `names` are in the order of
   * `cards`. A `cardsRevealed` event from the hand comes just before it.
   */
  | {
      readonly kind: 'spliced';
      readonly seat: SeatId;
      readonly spell: ObjectId;
      readonly cards: readonly CardId[];
      readonly names: readonly string[];
    }
  /**
   * CR 701.20 (Reveal): `seat` showed these cards, from `from`, to every player. Emitted by a
   * search that reveals what it found, before the cards move. `names` are in the order of `cards`.
   */
  | {
      readonly kind: 'cardsRevealed';
      readonly seat: SeatId;
      readonly cards: readonly CardId[];
      readonly names: readonly string[];
      readonly from: Zone;
    }
  /**
   * CR 700.3 (D-303): `seat` separated the revealed cards into two piles; `first` and `second` are the names of the cards of each, in library order. Public: the cards were revealed
   * (`cardsRevealed`) and are still in the library. A pile may be empty (CR 700.3d).
   */
  | {
      readonly kind: 'pilesSeparated';
      readonly seat: SeatId;
      /** Make an Example (CR 700.3): the piles are of the creatures `seat` controls, on the battlefield, not revealed cards of a library. */
      readonly creatures?: true;
      /** Boneyard Parley (CR 700.3c): the piles are of cards exiled by the effect, still in exile, not revealed cards of a library. */
      readonly exiled?: true;
      readonly first: readonly string[];
      readonly second: readonly string[];
    }
  /** D-579: the separator looked at the cards, but only pile 2's identities are public. */
  | {
      readonly kind: 'faceDownPileSeparated';
      readonly seat: SeatId;
      readonly faceUp: readonly string[];
      readonly faceDownCount: number;
    }
  /** CR 800.4g: `seat`, the controller of `source`, chose `by` to make the choice `source` asks of `for`, a player who has left the game. */
  | {
      readonly kind: 'standInChosen';
      readonly seat: SeatId;
      readonly for: SeatId;
      readonly by: SeatId;
      readonly source: ObjectId;
    }
  /** CR 700.3 (D-303): `seat` chose pile `pile` (1 or 2, as `pilesSeparated` lists them); `names` are its cards, which go where the effect says. */
  | {
      readonly kind: 'pileChosen';
      readonly seat: SeatId;
      readonly pile: 1 | 2;
      readonly names: readonly string[];
      readonly faceDown?: true;
    }
  /**
   * CR 608.2d (D-660, "An opponent chooses a nonland card exiled this way"): `seat` chose the cards `objects` (public, face up in exile) as `source`, a spell or ability, resolved.
   * `automatic` is true when there was one card to choose. Nothing is done to them: they are set aside.
   */
  | {
      readonly kind: 'cardsChosen';
      readonly seat: SeatId;
      readonly source: ObjectId;
      readonly objects: readonly ObjectId[];
      readonly automatic: boolean;
    }
  /** CR 603.5: the controller of an optional ("you may") triggered ability answered. */
  | {
      readonly kind: 'optionalAnswered';
      readonly seat: SeatId;
      readonly source: ObjectId;
      readonly accepted: boolean;
    }
  /**
   * The affected player chose which of several effects to apply first to a damage event (CR 616.1, D-191): the answer to a `chooseOption`
   * decision with purpose `'replacement'`. `source` is the source of the damage, `option` the key of the effect and `text` what it does.
   */
  | {
      readonly kind: 'replacementChosen';
      readonly seat: SeatId;
      readonly source: ObjectId;
      readonly option: string;
      readonly text: string;
    }
  /**
   * CR 614.12a (D-100): a player made the choice "As this enters, choose a creature type / a color"
   * for the permanent `source` about to enter (the object that was asked about; for a token, the
   * spell or ability that creates it). `option` is the creature type or the color letter chosen. With purpose `'vote'` (CR 701.38a, D-194) it is
   * one vote of `seat` in a vote of the spell or ability `source`, for the option the card words; a vote is public, so the log says who voted for what.
   */
  | {
      readonly kind: 'optionChosen';
      readonly seat: SeatId;
      /** "For each player, choose friend or foe" (CR 101.4): the player `seat` chose `option` for. */
      readonly forSeat?: SeatId;
      readonly source: ObjectId;
      readonly purpose: // Tibalt's Trickery: a number picked at random ("Choose 1, 2, or 3 at random"), which nobody chose.
        | 'randomNumber'
        | 'resolvingCounterChange'
        | 'creatureType'
        | 'color'
        | 'cardType'
        | 'planeswalkerType'
        | 'basicLandType'
        | 'lifePaid'
        | 'player'
        | 'cardName'
        | 'opponentControl'
        | 'direction'
        | 'twoPlayers'
        | 'twoColors'
        | 'eachPlayerOption'
        | 'option'
        | 'attackTarget'
        | 'assignOpponent'
        | 'redistributeLife'
        | 'effect'
        | 'riot'
        | 'unleash'
        | 'vote'
        | 'protectionColor'
        | 'protectionCardType'
        | 'resolvingColor'
        | 'resolvingCardType'
        | 'resolvingCounterKind'
        | 'resolvingCardName'
        | 'clashOpponent'
        | 'returnUnlessDraw'
        | 'villainousChoice'
        | 'playerChoice'
        | 'chooseOpponent'
        | 'secretNumber'
        | 'numberGuess'
        | 'standIn'
        | 'protector'
        | 'sector'
        | 'dungeonRoom'
        | 'dungeon'
        | 'drawRevealKind'
        // CR 903.4b: the color of a commander chosen before the game began (`source` is the commander in the command zone).
        | 'commanderColor'
        | 'number';
      readonly option: string;
    }
  /**
   * A permanent entered as a copy of another (CR 707.9, D-151): "As this artifact enters, you may have it become a copy of any creature on the
   * battlefield". `object` is the new permanent and `copied` the permanent it copies. `asTurnedUp` (Vesuvan Shapeshifter, CR 708.11: "As ~ enters or is turned face up"): the
   * permanent did not enter, it became the copy as it was turned face up. Absent when it entered.
   */
  | {
      readonly kind: 'enteredAsCopy';
      readonly object: ObjectId;
      readonly copied: ObjectId;
      readonly asTurnedUp?: true;
    }
  /**
   * A card was discarded (CR 701.9a): `object` is the card as it was in the hand, `to` what it became in the graveyard (or in exile, for a card with
   * madness, CR 702.35a); null when it could not be found. "Whenever you discard a card" triggers from this (D-206).
   */
  | {
      readonly kind: 'discarded';
      readonly seat: SeatId;
      readonly object: ObjectId;
      readonly to: ObjectId | null;
      /** The card was put on top of its owner's library instead (`discardToLibraryTop`): a hidden zone, so `to` can't be found (CR 400.7j). */
      readonly toLibrary?: true;
      /** With `toLibrary`: the card was shown as it was discarded, so its characteristics stay defined (CR 701.9c). */
      readonly shown?: true;
    }
  /**
   * A card was cycled (CR 702.29c, 702.29f, D-179): `seat` discarded it to pay an activation cost of a cycling ability (Cycling or typecycling). `object`
   * is the card in the zone it wound up in (the graveyard, or exile for a card with madness); the `discarded` event before it has the id the card had in
   * the hand. "When you cycle this card" triggers from there.
   */
  | {
      readonly kind: 'cycled';
      readonly seat: SeatId;
      readonly object: ObjectId;
      /** The X announced for the cycling cost (Shark Typhoon: "Cycling {X}{1}{U}", CR 702.29a, 107.3); left out when the cost has none. */
      readonly x?: number;
    }
  /**
   * A creature was exerted as it attacked (CR 701.43a, 701.43d, 508.1g): `seat`, its controller, chose to pay the optional cost of attacking its
   * "You may exert ~ as it attacks" ability. It does not untap during their next untap step; the abilities linked to the exert ability ("When you do", CR 607.2h)
   * trigger. It comes with the `attackersDeclared` event of the declaration.
   */
  | { readonly kind: 'exerted'; readonly seat: SeatId; readonly object: ObjectId }
  /**
   * A creature enlisted a creature as it attacked (CR 702.154a, 702.154c, 508.1g): `seat`, its controller, tapped `enlisted` as the cost of the enlist ability of the attacking creature
   * `object`. The "When you do" ability of the keyword (CR 607.2h) triggers. It comes with the `attackersDeclared` event of the declaration, and the `tapped` event of the creature.
   */
  | {
      readonly kind: 'enlisted';
      readonly seat: SeatId;
      readonly object: ObjectId;
      readonly enlisted: ObjectId;
    }
  /**
   * A card with madness was discarded and exiled instead of going to the graveyard (CR 702.35a, D-128). `object` is
   * the card in exile (public: exile is a public zone); the `discarded` event before it has the id the card had in
   * the hand. Its madness ability triggers.
   */
  | { readonly kind: 'madnessExiled'; readonly seat: SeatId; readonly object: ObjectId }
  /**
   * CR 702.94a (Miracle, D-274): `seat` revealed the card `object`, in their hand, as they drew it (the first card they drew this turn); "When
   * you reveal this card this way" triggers from this. The reveal itself is public through the `cardsRevealed` event before it.
   */
  | { readonly kind: 'miracleRevealed'; readonly seat: SeatId; readonly object: ObjectId }
  /**
   * CR 701.20a, 121.1 (Inquisitor Eisenhorn): `seat` revealed the card `object`, in their hand, as they drew it, because a permanent they control lets them reveal the first card
   * they draw each turn (`revealFirstDraw`); "Whenever you reveal ... this way" (`revealsDrawn`) triggers from this. The reveal itself is public through `cardsRevealed` before it.
   */
  | { readonly kind: 'drawRevealed'; readonly seat: SeatId; readonly object: ObjectId }
  /**
   * A card was suspended (CR 702.62a, D-128): `seat` paid its suspend cost and exiled it, face up, with `count` time
   * counters. `object` is the card in exile (public). The `counterAdded` event for the time counters follows.
   */
  | {
      readonly kind: 'suspended';
      readonly seat: SeatId;
      readonly object: ObjectId;
      readonly count: number;
    }
  /**
   * A card was foretold (CR 702.143a, D-128): `seat` paid {2} and exiled it from their hand face down. `object` is the card
   * in exile; nothing in the event says what the card is (the other player is told only that it is there). It names
   * no cost and carries no card id.
   */
  | { readonly kind: 'foretold'; readonly seat: SeatId; readonly object: ObjectId }
  /** The companion was brought (CR 116.2g, 702.139a): `seat` paid {3} and put it into its hand; `object` is the new object there (CR 400.7). Public. */
  | { readonly kind: 'companionBrought'; readonly seat: SeatId; readonly object: ObjectId }
  /** `seat` paid to ignore "players can't search libraries" of `object` until end of turn (CR 116.2d). Public. */
  | { readonly kind: 'searchLockIgnored'; readonly seat: SeatId; readonly object: ObjectId }
  /** A card was plotted (CR 702.170a): `seat` paid its plot cost and exiled it from their hand, face up. `object` is the card in exile (public). */
  | { readonly kind: 'plotted'; readonly seat: SeatId; readonly object: ObjectId }
  /** CR 701.3 (Attach): an Aura or Equipment became attached to a permanent. */
  | { readonly kind: 'attached'; readonly object: ObjectId; readonly to: ObjectId }
  /** An Aura that enchants a player entered attached to that player (CR 303.4b, issue 160, D-629). */
  | { readonly kind: 'attachedToPlayer'; readonly object: ObjectId; readonly seat: SeatId }
  /**
   * CR 701.3d: an Aura or Equipment became unattached from `from` and stays on the battlefield
   * (an Aura that falls off goes to the graveyard, which is its `zoneChanged`). `reason` is
   * 'replaced' when it was attached to another permanent (CR 701.3b: the Equipment moved), 'left'
   * when `from` is no longer on the battlefield (CR 704.5n), 'illegal' when `from` is still there
   * but can no longer be equipped (CR 704.5n, 704.5p), 'effect' when an effect unattached it (Reconfigure, CR 702.151a), 'cost' when it was unattached to pay a cost (CR 701.3d, 118.3: "Unattach this Equipment").
   */
  | {
      readonly kind: 'unattached';
      readonly object: ObjectId;
      readonly from: ObjectId;
      readonly reason: 'left' | 'illegal' | 'replaced' | 'effect' | 'cost';
    }
  | { readonly kind: 'commanderMovedToCommandZone'; readonly card: CardId; readonly from: Zone }
  | { readonly kind: 'playerLost'; readonly seat: SeatId; readonly reason: LossReason }
  | { readonly kind: 'gameEnded'; readonly result: 'win' | 'draw'; readonly winner: SeatId | null }
  | { readonly kind: 'conceded'; readonly seat: SeatId }
  /**
   * The monarch designation moved (CR 725.1, 725.3, 725.4, D-127): `from` is the previous monarch (null if there was
   * none), `to` the new one (null when the monarch left the game and nobody could take over, CR 725.4).
   */
  | {
      readonly kind: 'monarchChanged';
      readonly from: SeatId | null;
      readonly to: SeatId | null;
    }
  /**
   * `seat` took the initiative (CR 726.1, 726.3, 726.5): `from` is the player who had it (null if none; `seat` itself when they already had it, which still triggers the
   * venture of CR 726.2).
   */
  | { readonly kind: 'initiativeTaken'; readonly seat: SeatId; readonly from: SeatId | null }
  /**
   * `seat` moved their venture marker into `room` of `dungeon` (CR 701.49a, 701.49b, 309.4a, 309.5a): `from` is the room it left, null when the dungeon was just put into the
   * command zone. The room ability triggers from this (CR 309.4c).
   */
  | {
      readonly kind: 'ventured';
      readonly seat: SeatId;
      readonly dungeon: DungeonId;
      readonly room: DungeonRoom;
      readonly from: DungeonRoom | null;
    }
  /** `seat` completed `dungeon` (CR 309.7, 701.49c, 704.5t): the dungeon card was removed from the game. */
  | { readonly kind: 'dungeonCompleted'; readonly seat: SeatId; readonly dungeon: DungeonId }
  /** The game became day or night (CR 731.1, 502.2, 702.145d, 702.145g): `from` is what it was (null while it was neither), `to` what it is now. */
  | {
      readonly kind: 'dayNightChanged';
      readonly from: 'day' | 'night' | null;
      readonly to: 'day' | 'night';
    }
  /** `seat` got the city's blessing (CR 702.131b, D-264): they controlled ten or more permanents, one of them with Ascend. Once per player. */
  | { readonly kind: 'citysBlessingGained'; readonly seat: SeatId }
  /** `seat` got an enduring story (Storied): they controlled three permanents that are artifacts, legendary and/or Sagas, one of them with Storied. Once per player. */
  | { readonly kind: 'enduringStoryGained'; readonly seat: SeatId }
  /** `seat` had speed `from` (0: none, CR 702.179b) and has `to` (CR 702.179a, 702.179c, 702.179d). */
  | {
      readonly kind: 'speedChanged';
      readonly seat: SeatId;
      readonly from: number;
      readonly to: number;
    }
  /**
   * The Ring tempted `seat` (CR 701.54a, 701.54d, D-196), once they had done what the rule says, even when some or all of it was impossible.
   * `times` is how often it has tempted them now (the emblem has abilities from 2, 3 and 4), `bearer` the creature they chose as their
   * Ring-bearer (null when they control no creature) and `first` is true when this gave them the emblem named The Ring (CR 701.54c).
   * "Whenever the Ring tempts you" triggers on it.
   */
  | {
      readonly kind: 'ringTempted';
      readonly seat: SeatId;
      readonly times: number;
      readonly bearer: ObjectId | null;
      readonly first: boolean;
    }
  /** A Class permanent reached `level` as its level-bar ability resolved (CR 716.2, D-235). */
  | { readonly kind: 'classLevelReached'; readonly object: ObjectId; readonly level: number }
  /**
   * A creature stopped being the Ring-bearer of `seat` (CR 701.54a), because another creature became it or because another player gained
   * control of it. Not emitted for one that left the battlefield (it is a new object, CR 400.7, and the designation is simply gone).
   */
  | { readonly kind: 'ringBearerLost'; readonly seat: SeatId; readonly object: ObjectId }
  /**
   * Two creatures became paired (CR 702.95a, 702.95b, D-286): `a` is the creature whose soulbond ability paired them and `b` the other (the one that
   * entered, for "whenever another creature you control enters"); `by` is the player who controls both and the ability.
   */
  | {
      readonly kind: 'creaturesPaired';
      readonly a: ObjectId;
      readonly b: ObjectId;
      readonly by: SeatId;
    }
  /**
   * A pair ended while its creature `a` stays on the battlefield (CR 702.95e, D-285): `b` is the one that was its partner. `why`: `left` (the partner left
   * the battlefield, so it is a new object), `control` (another player gained control of one of them) or `notCreature` (one stopped being a creature).
   * Not emitted when both leave together: there is no creature left to say it about.
   */
  | {
      readonly kind: 'creaturesUnpaired';
      readonly a: ObjectId;
      readonly b: ObjectId;
      readonly why: 'left' | 'control' | 'notCreature';
    };

export type LossReason =
  | 'life'
  | 'emptyLibrary'
  | 'poison'
  | 'commanderDamage'
  | 'concede'
  /** An effect said the player loses the game (CR 104.3e, D-269). */
  | 'effect';
