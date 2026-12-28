import type {
  Ability,
  AlternativeCost,
  Amount,
  Cost,
  Effect,
  ModeChoice,
  ObjectFilter,
  ObjectRef,
  ObjectSelector,
  PlayerSelector,
  PlayUntil,
  SpellMode,
  TargetSpec,
} from '@commander-arena/engine';
import type { IrAmount, Span } from '../ir/types';
import type { FeatureRef } from './features';

/** What lowering knows about the face an ability is on, and what it collects while reading. */
export interface LowerContext {
  /** 'spell' for the text of an instant or sorcery (`thisSpell`), 'ability' otherwise (`this`). */
  readonly owner: 'ability' | 'spell';
  /** The sentence that says what the mana of a join forces buys is being lowered (`payTogether`): "where X is the total amount of mana paid this way" is that total. */
  paidTogether?: boolean | undefined;
  readonly faceTypes: readonly string[];
  /** The face's subtypes ("Aura", "Equipment", "Elf"): what an attached static ability needs. */
  readonly faceSubtypes: readonly string[];
  /** The target declarations met so far, in order of appearance (t1, t2, ...). */
  readonly targets: TargetSpec[];
  /** True when an amount was X (the spell then needs {X} in its cost, CR 107.3). */
  usesX: boolean;
  /** True inside the "If you do" of "you may pay {X}" (Taj-Nar Swordsmith, CR 107.3f): X is the number paid, which a search's "mana value X or less" reads. */
  xPaid: boolean;
  /**
   * True in the body of "When ~ enters, ..." (every event of the trigger is the permanent itself entering, Hylda group 3, CR 107.3m): an X there is the X of the spell the
   * permanent came from (the engine's `enteredX`), which `validateCard` checks against the {X} of the card's mana cost; it does not make the ability read an announced X.
   */
  entersX: boolean;
  /**
   * True in the body of "When ~ becomes monstrous, ..." (every event of the trigger is the permanent itself becoming monstrous, Death Kiss, CR 701.37c): an X there is the X of the
   * monstrosity that made it monstrous (the engine's `monstrousX`), which `validateCard` checks against a "Monstrosity X" of the face; it does not make the ability read an announced X.
   */
  monstrousX: boolean;
  /**
   * True in the body of "When ~ is turned face up, ..." (every event of the trigger is the permanent itself being turned face up, Bane of the Living, CR 702.37e): an X there is the X
   * paid for the morph cost that turned it up (the engine's `turnedUpX`), which `validateCard` checks against a morph cost of the face with an {X}; it does not make the ability read an
   * announced X.
   */
  turnedUpX: boolean;
  /**
   * True in the body of "Whenever [another] source you control deals [exactly 1] damage to a permanent or player" (a `sourceDealsDamage` trigger that is not a batch, CR 120.2, 603.2c):
   * "that permanent or player" is what that damage went to, the engine's `triggerDamagedRecipient`. In any other ability it is not read.
   */
  damagedRecipient: boolean;
  /**
   * True when the permanent the ability is on is gone by the time the effect runs: a "dies"
   * trigger of `~` itself, or an ability whose cost sacrifices `~` (CR 400.7: it is a new object
   * in the graveyard). An effect that acts on `~` as a permanent (tap, untap, exile, return it to
   * its owner's hand) would find nothing, so it is not lowered.
   */
  selfGone: boolean;
  /**
   * D-583 (CR 602.2b, 701.21a): the kind of permanent ("artifact", or "" for none that a word names) the cost of this activated ability sacrifices one or more of, or null when
   * its cost has no such sacrifice. "For each artifact sacrificed this way" in its text counts them (the engine's `sacrificedAsCost`), where no earlier instruction sacrificed.
   */
  costSacrifice: string | null;
  /**
   * Geometric Nexus (CR 602.2b, 122.1): the kind of counter ("charge") the cost "Remove all charge counters from ~" of this activated ability takes off, or null when its cost has
   * none. "The number of charge counters removed this way" in its text counts them (the engine's `countersRemovedAsCost`).
   */
  costRemovedAll: string | null;
  /** Kozilek, the Great Distortion (CR 202.3, 602.2b): the cost of this activated ability is "Discard a card with mana value X", the mana value of the spell its effect targets. */
  costDiscardsByTargetManaValue: boolean;
  /**
   * True when "it" in the text of this ability is the object the ability belongs to: a triggered
   * ability whose every event is about `~` itself (stage P17: "for each time it was kicked" reads the
   * source's kicks). A spell sets nothing: in spell text "it" may be a target.
   */
  itIsSelf: boolean;
  /** "if ~ is an enchantment, it becomes ..." (CR 603.4): the "it" of the effects after the intervening "if" of the permanent's own type is that permanent. */
  itIsConditionSubject: boolean;
  /**
   * Set only while the trailing condition of a sentence whose instructions name no object (players aside) is lowered (Tribute to the World Tree: "draw a card if its power is 3 or
   * greater"): "its" there can only be the permanent the trigger is about.
   */
  sentenceNamesNoObject: boolean;
  /**
   * True in the body of "When you cast this spell" (stage P39, D-184): the ability of the spell itself, whose source is the spell on the stack. The
   * amount "the amount of mana spent to cast it" is read there only.
   */
  selfCast: boolean;
  /**
   * True in the body of "Whenever you cast an instant or sorcery spell" (issue 25): every event of the trigger is a spell being cast (not a copy, not the
   * spell itself), so "that spell" is the spell that caused the trigger, which the engine reads as its `triggerSubject` (CR 601.2h).
   */
  castTrigger: boolean;
  /** The triggers are all "whenever you cast a spell with {X} in its mana cost": an X in the body is the X of that spell (Quandrix Unlimited group E, CR 107.3). */
  castTriggerX: boolean;
  /** The triggers are all "When you cycle this card": an X in the body is the X announced for the cycling cost (issue 81, Shark Typhoon, CR 702.29a, 107.3). */
  cycleTriggerX: boolean;
  /** The one intervening "if" of the triggered ability is "if you gained life this turn" (CR 603.4): "that many" in its body is the life gained this turn (Lathiel). */
  lifeGainedIf: boolean;
  /** One of the events of the trigger is an ability being activated (`activatesAbility`): "copy that spell or ability" has an ability to copy (Unbound Flourishing, CR 707.10). */
  activateTrigger: boolean;
  /**
   * What the events of the trigger are, when every one is a permanent becoming the target (`becomesTarget`): 'spell' for spells only, 'both' for spells and abilities. "Counter that
   * spell or ability unless its controller pays {2}" names the spell or ability that targeted, the engine's `triggerSubject` there (Diffusion Sliver, CR 702.21a, 603.2).
   */
  becomesTargetOf: 'spell' | 'both' | null;
  /**
   * The ids of targets an earlier instruction of this text sent away from the battlefield (destroy,
   * exile, return, sacrifice): "it" after them is the card in its new zone, which a tap or an untap
   * cannot reach. Filled by `lowerSentences` as each clause is lowered.
   */
  readonly removed: Set<string>;
  /**
   * True once an instruction of this text created a token (stage P69, D-276, CR 111.1): "it" and "that creature" after it name the new token (or
   * are ambiguous), not an earlier target, so a rule that reads "it" as the target refuses. Filled by `lowerSentences` as each clause is lowered.
   */
  madeAToken: boolean;
  /**
   * True right after manifest dread, and through the counters or the turning face up that follow it (CR 701.62a, 608.2c, 400.7j): "it" and "that creature" are the creature it manifested, the
   * engine's `moved` (the card put into the graveyard is not what `moved` names). Any other instruction makes it false. Filled by `lowerSentences` as each clause is lowered.
   */
  manifestedCreature: boolean;
  /**
   * True right after one `moveToZone` that put one object onto the battlefield (Not Dead After All, CR 400.7j, 303.7): "then create a Wicked Role token attached to it" names the new object
   * the return made, the engine's `moved`. Any other instruction makes it false. Filled by `lowerSentences` as each clause is lowered.
   */
  returnedToBattlefield: boolean;
  /**
   * The id of the target slot of an "any number of target ... cards in graveyards" that a "choose" sentence added (Command the Dreadhorde, CR 115.1, 202.3): "the total mana value of those
   * cards" is the total of that slot's targets. Null before such a sentence, and again after a mill (which "those cards" would name instead).
   */
  chosenCardsSlot: string | null;
  /**
   * The id of the target slot of an object that a "choose target ..." sentence added, or null: "all other creatures" of a later sentence leaves out that object, not the
   * permanent with the ability (CR 115.1, 608.2c).
   */
  chosenObjectSlot: string | null;
  /**
   * True right after an instruction that made the tokens the engine's `moved` names (D-643, Prismari group 1: `createToken`, `createCopies`, `populate`): "They gain haste.",
   * "The token created this way gains haste.", "Exile them at the beginning of the next end step." and "Sacrifice those tokens." are about exactly those tokens, and are lowered only
   * then. Any later instruction that moves, destroys, exiles or sacrifices something else makes it false again. Filled by `lowerSentences` as each clause is lowered.
   */
  tokensMade: boolean;
  /**
   * The last `createToken` effect of a token that is a copy this text lowered (D-643): "create five of those tokens instead" makes that many tokens of the same kind, which this
   * effect (with its target and its exceptions) says. Null before one. Filled by `lowerSentences` as each clause is lowered.
   */
  /** The `createToken` the instruction before made, of any kind of token (D-643, D-646): what "create five of those tokens instead" makes more of. */
  lastToken: Effect | null;
  /**
   * The number of instructions of this text lowered so far (D-287): "return it" after an earlier instruction may name what that one made or moved, so a rule that reads
   * "it" as the object of the trigger itself needs this to be 0. Filled by `lowerSentences` as each clause is lowered.
   */
  lowered: number;
  /**
   * What "that player" means in the body of a triggered ability (stage P18, D-111), with the engine
   * features that reading needs: the controller of the spell that was cast (`controllerOf` the
   * triggering spell, CR 608.2h) for a cast trigger, "you" when the trigger is about you. Null when the
   * trigger names no player the engine can point at (an opponent who drew a card, the player whose turn
   * it is): "that player" is then not lowered.
   */
  thatPlayer: { readonly selector: PlayerSelector; readonly needs: readonly FeatureRef[] } | null;
  /** The sentence of "If they don't" after a "may" sentence the asked player does themselves is being lowered: "they" and "that player" are the player who declined (`declinedPlayer`). */
  declinedPlayer: boolean;
  /** The clauses of a sentence "each player may ..." that the player asked does as "you" (`runsAs: 'chooser'`) are being lowered: "a creature they control" is then the asked player's own (CR 101.4, 608.2d). */
  askedActs: boolean;
  /** D-648: "that opponent" of a trigger about a player attacking one of your opponents (the player attacked), the engine's `triggerAttackedPlayer`; null for any other trigger. */
  attackedPlayer: {
    readonly selector: PlayerSelector;
    readonly needs: readonly FeatureRef[];
  } | null;
  /** Jolene (CR 508.1b, 603.2c): the trigger is about a player attacking one or more of your opponents, so there is no one "that opponent": the words are not read. */
  noThatOpponent: boolean;
  /** "that's tapped and attacking" of a trigger about the creatures you control attacking (CR 508.4): the player the declaration attacked, the engine's `triggerAttackedPlayer`; null for any other trigger. */
  attackBatchPlayer: {
    readonly selector: PlayerSelector;
    readonly needs: readonly FeatureRef[];
  } | null;
  /**
   * "that's tapped and attacking that player" of a trigger that has one occurrence for each player attacked ("Whenever you attack a player", CR 508.4, 508.6): that player, the
   * engine's `triggerAttackedPlayer`; null for any other trigger.
   */
  eachAttackedPlayer: {
    readonly selector: PlayerSelector;
    readonly needs: readonly FeatureRef[];
  } | null;
  /** True in the body of "Whenever enchanted player is attacked" (issue 160, D-629): every event of the trigger is the Aura's player being attacked, so "each opponent attacking that player" is the attacking player. */
  enchantedPlayerTrigger: boolean;
  /**
   * True in the body of "Whenever equipped creature attacks" (and the like, Lothlórien Blade, issue 98): every event of the trigger is about the permanent the Equipment or Aura is attached to,
   * so "it" is the creature whose event it was, the engine's `triggerSubject` (CR 603.2, 113.7a), where a stat or a source of damage cannot name `attached`.
   */
  attachedTrigger: boolean;
  /**
   * "..., where X is the number of Zombies you control." (stage P28, CR 107.3c): while the clauses of that
   * sentence are lowered, an X in them is this amount, written into each slot that says X. `used` is set when a slot
   * read it, so a definition no slot reads is refused. Null where X is the announced X (D-103).
   */
  xIs: {
    readonly amount: IrAmount;
    used: boolean;
    /** The engine amount the definition stands for (stage P68, D-230): read by a target slot (`mana value X or less`), which cannot import the amounts. */
    readonly lower?: () => LowerResult<Amount>;
  } | null;
  /**
   * Set only while the number of targets of an activated ability ("up to X target creatures", Endurance Bobblehead) is lowered: an X defined "as you activate this ability" is read as
   * the ability is activated (CR 602.2b), which no other slot may do.
   */
  asActivatedX: boolean;
  /**
   * The id of the target that the last `exile`, `destroy` or `moveToZone` instruction of this text put onto the battlefield
   * (stage P30, D-135): after it "it" is a new object (CR 400.7), which the engine names as `moved`. Null otherwise.
   */
  movedOnto: string | null;
  /**
   * True when the last instruction of this text was the return of a target the instruction before it exiled ("Exile target creature you control, then return it to the battlefield",
   * Splash Portal, CR 400.7, 400.7j): `movedOnto` names that target, and a later test of it is of the permanent the return made, which must be on the battlefield (a token does not come back).
   */
  flickered: boolean;
  /**
   * Whether the last `exile` or `moveToZone` instruction of this text moved the card of the ability itself (Cosima: "you may exile ~. If you do, it gains ..."): after it "it" is the new object
   * the card became (CR 400.7), which the engine names `moved`.
   */
  selfMoved: boolean;
  /**
   * Whether the last `exile` or `moveToZone` instruction of this text moved the card the permanent with the ability became (`thisCard`, Lucius the Eternal: "When ~ dies, exile it"): the card in
   * exile is then the engine's `moved`, which a delayed ability that returns it names.
   */
  exiledThisCard: boolean;
  /**
   * Whether an ability of the card itself may work from the graveyard (stage P30, D-135, CR 113.6b): only the lowering of an
   * ordinary activated ability sets it, and "Return this card from your graveyard to the battlefield" is lowered only then.
   */
  graveyardSource: boolean;
  /** Whether the activated ability being lowered discards the card itself as a cost (`discardThis`): only then does it reach the card in the graveyard it became (Kogla and Yidaro). */
  discardsSelf: boolean;
  /**
   * Whether the ability being lowered works from exile (CR 113.6b, Cosima: its intervening "if" is "if ~ is exiled"): "return ~ to the battlefield with X counters on it" is then the engine's
   * `moveToZone` of the card itself (`this`), which is in exile as the ability resolves.
   */
  exileSource: boolean;
  /**
   * Whether "it" of the body of the triggered ability being lowered is the card itself in its owner's graveyard, which its intervening "if this card is in your graveyard" says (Skyclave Shade):
   * "you may cast it from your graveyard this turn" is then the engine's `mayCast` of that card.
   */
  graveyardIt: boolean;
  /**
   * Whether "it" of the body of the triggered ability being lowered is the card itself while suspended, which its intervening "if this card is suspended" says (Deep-Sea Kraken: "remove a
   * time counter from it", CR 702.62b).
   */
  suspendedIt: boolean;
  /**
   * True while the body of an ordinary activated ability is lowered (Demolition Field, CR 608.2d): an activated ability has no "you may" of its own, so a lone optional
   * search is the engine's `search` with `optional`, asked where it comes up.
   */
  activatedBody: boolean;
  /**
   * True while the body of an ordinary activated ability whose cost exiles something is lowered (Osgir, the Reconstructor): "the exiled card" is then the card the cost exiled. Without
   * such a cost it is the card the permanent exiled with its linked ability (Prototype Portal, CR 607.2a).
   */
  costExiles: boolean;
  /** Set when a lowering used `graveyardSource`: the ability functions from the graveyard. */
  usedGraveyardSource: boolean;
  /** Set when a lowering used the card itself in the hand ("Put this card from your hand onto the battlefield", CR 113.6b): the ability functions from the hand. */
  usedHandSource: boolean;
  /** Set when a lowering used the card itself in the command zone ("Put ~ onto the battlefield from the command zone", CR 113.6b): the ability functions from there. */
  usedCommandSource: boolean;
  /**
   * The number of sides of the die the text rolled before this point (D-271, CR 706.2): the instruction "roll a four-sided die" sets it, and "the result is 1"
   * reads it. Null before any roll; a second roll in one text is refused.
   */
  dieSides: number | null;
  /** True after a roll of two dice of which one result is chosen: "the other result" has something to read (CR 706.3). */
  twoDice: boolean;
  /** True after a roll that adds an amount to the natural result: the results table that reads it has no last number (CR 706.2, Danse Macabre). */
  dieModified: boolean;
  /**
   * In the sentence before a results table whose rows say what X is (Wand of Wonder, CR 706.3a, 107.3c): the X of the row being lowered; `used` is set by the sentence that reads it.
   */
  dieTableX?: { readonly value: number; used: boolean } | null;
  /**
   * In a row of a results table (Revivify, CR 706.3, 608.2c): the cards of a graveyard the row before it moved all of ("Return all creature cards in your graveyard that were put there
   * from the battlefield this turn to your hand"), which "those cards" of this row names again. Null anywhere else.
   */
  dieRowGroup: ObjectFilter | null;
  /** True after a clause that sacrificed permanents, until a later clause destroys, exiles or moves something else (Danse Macabre): "the creature you sacrificed this way" and "a creature card put into a graveyard this way" name what it sacrificed. */
  sacrificedEarlier: boolean;
  /** True once the text clashed (CR 701.30b): "If you win" reads who won it. A second clash in one text is refused. */
  clashed: boolean;
  /** True once the text flipped a coin (CR 705.2): "If you win the flip" reads it. */
  flipped: boolean;
  /** True when the flip the text made was another player's ("that player flips a coin", CR 705.2): "If they lose the flip" reads it, and "you" does not. */
  flippedByOther: boolean;
  /** True once the text chose a number ("Choose a number between 1 and 5.", CR 608.2d): "flip that many coins" reads it. */
  numberChosen: boolean;
  /** True once the text flipped coins that the tally counts (CR 705.2): "for each flip you win", "for each coin that comes up heads" read it. */
  coinTallied: boolean;
  /** True once "You choose target creature an opponent controls, and that opponent chooses target creature" gave the ability its two slots, t1 and t2 (Mogg Assassin, CR 602.2b). */
  eachSideTargets: boolean;
  /**
   * Turf War (CR 603.4, 109.4): the intervening "if" "that player controls one or more lands with contested counters on them" counted these permanents of the player of the event,
   * which "one of those lands" after it is. Null before such a condition.
   */
  thoseControlled: ObjectFilter | null;
  /** Risky Move: an earlier instruction of the ability chose a creature and an opponent (`chosenCreature`, the chosen player), which "that opponent gains control of that creature" reads. */
  chosenCreatureAndOpponent: boolean;
  /** "If you lose a flip, ~ has no effect" (Fiery Gambit, CR 705.2): the instructions after it run only when the last flip was not lost. */
  noEffectOnLoss: boolean;
  /**
   * The groups of "each" a text named so far, by the reference the binding pass gave them (D-517, CR 608.2c): "Tap all creatures target player controls. Those creatures don't
   * untap during that player's next untap step." reads "those creatures" as the same group, which the engine names by the selector again (the group is the same one as the
   * effect runs). Only a clause that says it reads it (`RefOptions.eachMention`).
   */
  readonly eachMentions: Map<string, ObjectSelector>;
  /** References to resolving choices whose selected objects later text calls "it". */
  readonly chosenObjectRefs: Set<string>;
  /**
   * The normalized text of the ability the spans of the IR point into (D-287): the one place a lowering can tell the "you" the text says (the controller) from the "you"
   * the engine reads for a player asked who acts (`runsAs: 'chooser'`). Empty where the lowering has no text (a quotation lowered on its own): a rule that needs it refuses then.
   */
  text: string;
  /**
   * True only while the "as long as" condition of a static ability is lowered (D-287, CR 604.1, 611.3a): the one place `paired` is read, because `derive` evaluates it
   * while the permanent is on the battlefield. Anywhere else the permanent may be gone when the condition is read (CR 400.7, 603.4, 608.2h) and the engine keeps no
   * last-known information of a pair.
   */
  staticCondition: boolean;
  /**
   * True only while the "as long as" condition of a static ability is lowered and every subject of that ability is `~` itself (D-287): "it" in "as long as it's paired" is
   * the source then. With another subject ("Each creature you control has flying as long as it's paired") "it" has no antecedent the engine could read, so a rule refuses.
   */
  staticSubjectIsSelf: boolean;
  /**
   * True only while the "as long as" condition of a static ability is lowered and every subject of that ability is the permanent an Aura or Equipment is attached to ("Equipped creature
   * has first strike as long as it's blocking ..."; CR 301.5a, 303.4b): "it" in the condition is that permanent.
   */
  staticSubjectIsAttached: boolean;
  /** True only while the intervening "if" of a triggered ability is lowered (D-271): the one place "~ is in your graveyard" is read. */
  interveningCondition: boolean;
  /**
   * True while the body of a trigger about other permanents dying is lowered ("Whenever a creature you control with a counter on it dies", Puca's Covenant, CR 603.10a): "another target
   * ... card from your graveyard" is then besides the card the creature that died became (`ObjectFilter.notTriggerCard`).
   */
  deathOfOther: boolean;
  /**
   * True in the body of "Whenever a permanent you control leaves the battlefield, if it had counters on it, ..." (Resourceful Defense, CR 603.10a, 122.1): the trigger is about another
   * permanent that had a counter of some kind, which `foldHadCounters` made a part of the trigger's filter; "those counters" are the counters that permanent had as it last was.
   */
  hadCountersTrigger: boolean;
  /**
   * The player the last instruction lowered was said of (a `player` of the effect): "each other player" is every player but that one ("its owner draws that many cards and each
   * other player loses that much life"). Null before the first instruction and after one that names no player.
   */
  lastPlayer: PlayerSelector | null;
  /**
   * The name of the creature the intervening "if" of the ability named ("if you both own and control ~ and a creature named X", D-278, CR 701.42a): "exile them,
   * then meld them into Y" reads it. Null where no such condition came before.
   */
  meldPartner: string | null;
  /**
   * True once the intervening "if" of the ability said "there are cards exiled with ~" (Valakut Exploration, CR 607.2a): "put them into their owner's graveyard" then names those
   * cards (the engine's `linkedExile`). False where no such condition came before.
   */
  exiledWithCondition: boolean;
  /**
   * True when "it" in the body of a triggered ability is the card the permanent became (stage P30, D-135): every event of the
   * trigger is `~` dying or leaving the battlefield, so "exile it" and "put it into its owner's library" name `thisCard`.
   */
  itIsCard: boolean;
  /**
   * True in the body of "Whenever a permanent deals damage to you, return it to its owner's hand" (Dissipation Field, CR 120.3, 400.7): every event of the trigger is a
   * permanent dealing damage, so "it" is that permanent (the engine's `triggerSubject`, read from last-known information once it has left, where nothing is moved).
   */
  itIsDamageSource: boolean;
  /**
   * True when every event of the trigger is a creature becoming blocked or unblocked (CR 509.1h, 509.3c): the permanent the trigger is about is still on the battlefield, in combat, when the
   * ability resolves, so "it" in "return it to its owner's hand" names it (the engine's `triggerSubject`; a permanent that left meanwhile is a new object, CR 400.7, and nothing moves).
   */
  itStaysInCombat: boolean;
  /**
   * The one player the instruction being lowered is about, where "their" in a count names them ("defending player loses 1 life for each card in their graveyard", CR 108.3, 404.1): set only
   * while the amount of a loss of life is lowered, for a player the engine can name as one (a target, the defending player, the player of the trigger); null anywhere else.
   */
  theirPlayer: PlayerSelector | null;
  /**
   * True in the body of "When ~ is put into a graveyard from anywhere" (Troyan 2 deck, CR 603.6c, 400.7): "it" is the card of the ability itself, in the graveyard it is in as the
   * ability resolves, which the engine names `this` (the ability is found on that card).
   */
  selfGraveyardEntry: boolean;
  /**
   * True when "it" in the body of a triggered ability is the card of a creature that died (D-284, CR 603.10a): every event of the trigger is `~` dying (not leaving the
   * battlefield some other way, where the card may be anywhere). A subset of `itIsCard`.
   */
  itDied: boolean;
  /** True in any dies trigger body, including a trigger about another creature (D-599). */
  diesTrigger: boolean;
  /**
   * Unquenchable Fury (CR 700.4, 108.3, 404.1): true in the body of "When ~ is put into your graveyard from the battlefield": the card is in the graveyard of its owner, who is the
   * player of the ability, so "your hand" and "its owner's hand" are one hand.
   */
  diesOwnGraveyard: boolean;
  /**
   * The zones "that card" may be found in, in the body of a trigger about a permanent that went to a graveyard or to exile (Athreos, CR 400.7, 603.10a): the zones the
   * `leavesBattlefield` events name, when every event is a `dies` or a `leavesBattlefield` with `to`. Undefined elsewhere (the graveyard, the engine's default).
   */
  triggerCardZones: readonly ('graveyard' | 'exile')[] | undefined;
  /** True in the body of a trigger about a batch of combat damage (issue 81): "those creatures" are the creatures that dealt it (the engine's `triggerSources`). */
  damageBatchTrigger: boolean;
  /** True when every combat damage batch of the trigger is of the creatures an opponent controls: "the controller of those creatures" is then another player than you (CR 603.2c). */
  opponentsCreaturesBatchTrigger: boolean;
  /**
   * True in the body of "Whenever one or more creatures an opponent controls deal combat damage to you" (Norn's Decree, CR 603.2c): "that opponent" is the controller of the creatures
   * that dealt the damage, the engine's `triggerSourceControllers`, not the player damaged (who is the controller of the ability).
   */
  opponentCreaturesDamagedYou: boolean;
  /**
   * True in the body of "Whenever a creature blocks ~" (Extraction Integrant, CR 509.3d) and of "Whenever a creature deals combat damage to ~" (Vraska the Unseen, CR 120.3): the
   * trigger's subject is the blocker or the creature that dealt the damage, which the engine names `triggerSources` (its own `triggerSubject` is the permanent blocked or damaged),
   * so "that creature" is read as `triggerSources` and nothing else may name the subject.
   */
  blockerTrigger: boolean;
  /** True in the body of a trigger whose every event is a permanent entering (Tiller Engine, CR 603.6a): "that land" is the permanent that entered, which is still on the battlefield. */
  entersTrigger: boolean;
  /** Every event of the trigger is "~ enters attached to a creature" (Infinite Reflection): "that creature" is the one it entered attached to, the engine's `triggerHost`. */
  entersAttachedCreature?: boolean | undefined;
  /** True in the body of a trigger whose every event is a permanent becoming tapped (Captain America, Living Legend, CR 701.26a): "untap it" is the permanent that became tapped, still on the battlefield. */
  tapsTrigger: boolean;
  /**
   * True in the body of "Whenever you attack with eight or more creatures" (Champions from Beyond, CR 508.1, 603.2): the trigger has no filter on the creatures but "creature", so
   * "those creatures" are every creature of the declaration (the engine's `triggerAttackers`).
   */
  attackBatchThose: boolean;
  /** True in the body of "Whenever you attack with one or more Insects" (Vrestin, CR 508.1, 603.2c): a batch of attackers of a kind, whose "each of them" are the ones counted. */
  attackBatchKind: boolean;
  /** True in the body of "Whenever one or more Devils you control attack one or more players" (Zurzoth, CR 508.6, 603.2c): "those players" are the players the counted creatures attack. */
  attackedPlayersTrigger: boolean;
  /** True in the body of "Whenever this creature attacks" (issue 144, CR 508.4): the source is the attacker, so a token "tapped and attacking" attacks whom it attacks (`enterAttacking`). */
  selfAttackTrigger: boolean;
  /** True in the body of "When ~ enters, if it's attacking" (Thousand-Faced Shadow, CR 603.4, 508.4): the source attacks as the ability resolves, so a token "tapped and attacking" joins the combat and its controller chooses whom it attacks (`enterAttacking`). */
  attackingSourceEntersTrigger: boolean;
  /** True in the body of "Whenever equipped creature attacks" and any other trigger that is only of `attacks` (Inquisitorial Rosette, CR 508.4): a token "that's attacking" joins the combat and its controller chooses whom it attacks. */
  attacksTrigger: boolean;
  /** True while lowering "Whenever a creature attacks this turn, ..." of a spell (Indulge, CR 603.7, 508.4): a token "tapped and attacking" enters attacking as the attacker does (`enterAttacking`). */
  delayedAttackTrigger: boolean;
  /** True in the body of "Whenever ~ blocks a creature" (Brimaz, CR 509.3b): a token "that's blocking that creature" blocks the creature blocked (`enterBlocking`, `triggerSources`). */
  blocksCreatureTrigger: boolean;
  /** True in the body of "Whenever you attack ..." (every event is an attack batch of the controller's creatures; CR 508.1, 508.4): a permanent may enter "tapped and attacking" (`enterAttacking`). */
  youAttackBatchTrigger: boolean;
  /**
   * True in the body of a triggered ability whose every event is the card itself entering the battlefield or attacking (Titan of Littjara): "it" in "shares a creature type with it" is
   * the source of the ability, the one case the engine's `sharesCreatureTypeWith: 'source'` is read from the words.
   */
  selfEntersOrAttacksTrigger: boolean;
  /**
   * True when the source of the triggered ability is an Aura whose own trigger is "when enchanted creature dies" (D-657, CR 603.10a, 303.4f): every event is `dies` of the attached
   * permanent, so the Aura has gone to the graveyard with the creature by the time the effect runs, and "this card" is that card (the engine's `thisCard`).
   */
  auraDies: boolean;
  /**
   * True when every event of the triggered ability is the attached permanent dying or leaving the battlefield for the zones it names (Kaya's Ghostform: "When enchanted permanent dies
   * or is put into exile", CR 603.6c, 603.10a): "that card" is the card the host became in one of those zones (`triggerCard` with `zones`).
   */
  attachedLeaves: boolean;
  /**
   * True after the instruction "return that card to the battlefield" of the dies trigger of an Aura's enchanted creature has been lowered (issue 89, Gift of Immortality, CR 400.7, 603.10a):
   * the creature that returned is what "that creature" of the next instruction is (the engine's `moved`), not the one that died.
   */
  returnedDyingCard: boolean;
  /**
   * True while the total of a divided damage is lowered (stage P32, D-147, CR 601.2d): "..., where X is the greatest power among
   * creatures you control as you cast this spell" is read once, as the spell is cast, and only there.
   */
  readAsCast: boolean;
  /**
   * The filter of the creatures the last instruction made a token for ("For each creature your opponents control, create a 4/4 ... token",
   * stage P32, D-147): "those creatures" of the sentence after it. Null once any other instruction has been lowered.
   */
  createdPer: ObjectFilter | null;
  /** True once a sentence's definition of X was read by a slot: this text defines its own X (stage P28). */
  xDefined: boolean;
  /**
   * What an earlier instruction of this text exiled (stage P34, D-152): `top` the cards of the top of the library ("exile the top card of
   * your library", the cards "that card" and "those cards" name), `cast` the card found by exiling until a card is found (Discover, "the
   * discovered card"), `milled` (D-327) the cards the controller milled ("Mill a card. You may play that card this turn."), `cards` (Lorehold group 1) the card an
   * `exile` of the text exiled from where it was ("you may exile that card from your graveyard. If you do, you may play that card this turn"). Null before any. The
   * engine's `moved` names them.
   */
  exiled: 'top' | 'cast' | 'milled' | 'cards' | null;
  /** True when the cards the last "exile the top ... cards" exiled were exiled face down (stage P41, D-188, CR 406.3): "you may look at and play those cards". */
  exiledFaceDown: boolean;
  /** True when the controller looked at the face-down card as it was exiled (Thief of Sanity, Gonti, Siphon Insight: `lookAtTop` then "exile it face down"): they may go on looking at it, CR 406.3. */
  exiledLookedAt: boolean;
  /** How long the last `mayPlay` of this text lasts (Ignite the Future: "you may play cards this way without paying their mana costs" lasts as the permission before it does), or null. */
  mayPlayLasts: PlayUntil | null;
  /**
   * What "that many" counts (stage P34, D-152): the permanents the last instruction that sacrificed some sacrificed, or the cards the last
   * "discard any number of cards" discarded. The engine's `thisWay` names which.
   */
  thisWay: 'sacrificed' | 'discarded';
  /** Dark Deal: the several players the last whole-hand discard of the text was of, so that "that many" of a draw by the same players is each one's own; else null. */
  eachDiscarded: string | null;
  /**
   * The last instruction of the text that a player may be unable to perform, for "each opponent who can't" (CR 609.3): a sacrifice (Plaguecrafter, the engine's
   * `couldntSacrificeThisWay`) or a discard (Entropic Battlecruiser, `couldntDiscardThisWay`). Null before either.
   */
  couldntAfter: 'sacrifice' | 'discard' | null;
  /** True while the reflexive ability of "When you discard a card this way" is lowered (Summon: Kujata): "that card's mana value" is the mana value of the card the discard before it discarded. */
  discardedCardValue: boolean;
  /** What the discards of the text so far were: none, the one card the controller discarded ("the discarded card", Spellbound Dragon), or anything else. */
  discards: 'none' | 'oneCard' | 'other';
  /** True while the reflexive ability of "When that permanent enters, ..." is lowered (Jailbreak): "equal or lesser mana value" compares with the permanent the instruction before it put onto the battlefield. */
  afterMoved: boolean;
  /** True while the sentences of a text whose later instruction compares the cards discarded this way (Scythe Specter: "the greatest mana value among cards discarded this way") are lowered: each player chooses in turn, and the chosen cards are discarded together (CR 101.4). */
  discardTogether: boolean;
  /** True in the body of a triggered ability whose every event is life being gained (D-256, CR 119.9): `triggerDamage` is the life gained. */
  lifeGainTrigger: boolean;
  /** True in the body of a triggered ability whose every event is an activation that paid life (Verrak, Warped Sengir, CR 602.2b, 119.4): `triggerDamage` is the life paid, which "pay that much life again" pays once more. */
  lifePaidTrigger: boolean;
  /** True in the body of a triggered ability whose every event is one card put into a graveyard (Lorcan, CR 603.2, 404.1): "it" is that card, the engine's `triggerCard`, and its mana value the engine's `triggerSubject`. */
  graveyardCardTrigger: boolean;
  /** True in the body of a triggered ability whose every event is one card discarded by you (Oskar, Rubbish Reclaimer, CR 701.9a, 603.2): "it" is that card, the engine's `triggerSubject`, in the graveyard it went to. */
  discardedCardTrigger: boolean;
  /** True in the body of a triggered ability whose every event is one card discarded, by any player (Tinybones, Bauble Burglar, CR 701.9a, 603.2): "it" is that card, in the graveyard it went to. */
  anyDiscardedCardTrigger: boolean;
  /**
   * True in the body of a triggered ability whose every event is a permanent sacrificed or one card put into a graveyard (Desert Warfare, CR 603.2, 701.21, 404.1): "that card" is the card
   * of the event, the engine's `triggerCard` (the card the sacrificed permanent became, or the card put into the graveyard).
   */
  graveyardCardOfEvent: boolean;
  /** True while the ability a resolving spell gives ("gain \"When this permanent ...\"") is lowered: only there "the player who cast ¤" has a player to point at (Hellish Rebuke). */
  spellGrant: boolean;
  /** True in the body of a triggered ability whose every event is a player scrying (D-513, CR 701.22): the cards looked at are the number its event carries. */
  scryTrigger: boolean;
  /**
   * The kind of card of a "whenever one or more nonland cards are milled" trigger (CR 701.17a): `nonland`, `creature`... or the empty text for any card; null in the body of any other
   * ability. "The number of nonland cards milled this way" reads the number the milled event carries only when the kind is the trigger's own.
   */
  milledTrigger: string | null;
  /** Every trigger of the ability is "is dealt excess damage" (CR 120.10): "that excess damage" is the amount of its event. */
  excessDamageTrigger: boolean;
  /** Every trigger of the ability is "is dealt damage" (CR 120.3, Phyrexian Obliterator): "that many" with no instruction before it is the damage of its event. */
  dealtDamageTrigger: boolean;
  /**
   * Every trigger of the ability is "~ deals combat damage to a creature" (CR 510.2, 120.10, Overclocked Electromancer): "that creature" is the creature damaged, and "that excess damage"
   * after "if that creature was dealt excess damage this turn" is the excess it was dealt this turn.
   */
  combatDamageToCreatureTrigger: boolean;
  /** Every trigger of the ability is "~ deals combat damage to a player" (CR 510.2, Glint Raker): "that many" is the damage its event carries (`triggerDamage`). */
  combatDamageToPlayerTrigger: boolean;
  /** True while the reflexive ability of a payment made any number of times is lowered (issue 121, CR 603.12): the number of times paid is the number its event carries. */
  payReflexive: boolean;
  /** True while the reflexive ability of "you may pay {X}. When you do, ..." is lowered (Rose Room Treasurer, CR 107.3f, 603.12): X is the number paid, which its event carries (`triggerDamage`). */
  payXReflexive: boolean;
  /** True while the "If you do" sentence of "you may pay one or more {E}" is lowered (issue 105, CR 107.14, 608.2c): "that many" is the number of energy counters paid, the X of the payment. */
  payEnergyX: boolean;
  /** True while the body of a combat damage batch trigger to your opponents is lowered (Hordewing Skaab, CR 603.2c): the opponents it damaged are counted (`triggerDamagedPlayerCount`). */
  damagedPlayerCountTrigger: boolean;
  /** True while the body of an `exiledBatch` trigger is lowered (Hero of Bretagard, CR 603.2c): "that many" is the cards and permanents the batch exiled (`triggerDamage`). */
  exiledBatchTrigger: boolean;
  /** True in the body of a triggered ability (CR 603.3d): the number of targets of a slot ("up to X target ...") may be read as it triggers. */
  triggeredBody: boolean;
  /** True once a `search` of the text was lowered (Lorehold group 1): "If you search your library this way" asks what a search before it did. */
  didSearch: boolean;
  /** True once a `search` of the text exiled its card face down (CR 406.3): "the exiled card" names it. */
  searchedFaceDown: boolean;
  /** True once players manifested cards from their hands (Kozilek, the Broken Reality): "for each card manifested this way" counts them. */
  manifestedFromHand?: true;
  /** Who the `draw` instructions lowered so far make draw (Mr. Foxglove: "If you didn't draw cards this way" needs the controller alone): null before any, 'other' once one is another player's. */
  drewBefore: 'you' | 'other' | null;
  /** The counters the `addCounters` instructions lowered so far put, by kind and whether every object they go on is a creature (Federation Fleet group D: "If you put two or more +1/+1 counters on creatures this way"). */
  putCounters: { counter: string; creatures: boolean }[];
  /** True in the body of a triggered ability whose every event is a batch of cards discarded (Lorehold group 1, CR 603.2c): "one of them" names the cards that triggered it. */
  discardBatchTrigger: boolean;
  /** Issue 102: the trigger is about a batch of cards put into a graveyard, whose cards "one of them" names (`triggerCards`). */
  graveyardBatchTrigger: boolean;
  /** True in the body of a triggered ability whose every event is a batch of permanents entering (Twilight Diviner, CR 603.2c): "one of them" names the permanents that triggered it. */
  entersBatchTrigger: boolean;
  /**
   * True in the body of a triggered ability whose intervening "if" says the permanent that entered "wasn't put onto the battlefield with this ability" (Kodama of the East Tree, CR 400.7):
   * the card the body puts onto the battlefield is remembered as put there by this ability (`moveToZone.putWithSource`).
   */
  putWithThis: boolean;
  /** True in the body of a triggered ability about one permanent that enters (not the source itself): "that permanent's mana value" is a limit the body may read (`manaValueOf` the `triggerSubject`). */
  entersPermanentTrigger: boolean;
  /**
   * What "it" and "that land" mean after a search (stage P36, D-178, CR 400.7j, 701.23): the reference of the noun the last search looked for, which
   * the engine's `moved` names (the cards that search put somewhere). Null before a search and after any other move, destroy or exile.
   */
  searched: string | null;
  /**
   * What the last search looked for, when it put every card it found onto the battlefield (Hunting Wilds, CR 608.2c): the reference of its noun (`searched` while that holds) and the land
   * types its filter names, so "untap all Forests put onto the battlefield this way" is read only for the cards that search moved. Null before one, after a search that put cards elsewhere.
   */
  searchedOntoBattlefield: { readonly ref: string; readonly subtypes: readonly string[] } | null;
  /**
   * The reference of the noun the last "put a creature card from your hand onto the battlefield" put (U.S.S. Farragut, CR 400.3, 401.3): the card came from the controller's own hand,
   * so "put it on the bottom of your library" is the same as the owner's. Null before one; "it" is read so only while `searched` is still this reference.
   */
  putFromHandRef: string | null;
  /**
   * What "that token" and "it" mean after "create a 2/2 red Dwarf creature token" (stage P48, D-205, CR 111.2, 400.7j): the reference the binding pass gave the token
   * (`tk1`), which the engine's `moved` names for the instructions that follow, until another instruction moves or makes objects. Null before one token and after.
   */
  madeToken: string | null;
  /**
   * What "that creature" means in an amount after "you may return another creature you control to its owner's hand, then put ... counters equal to that creature's power" (First Responder,
   * CR 608.2h, 113.7a, 400.7): the reference the binding pass gave the permanent the return chose, which the engine's `movedFrom` names (the object as it last was where it was). Null otherwise.
   */
  movedFromRef: string | null;
  /**
   * True while the reflexive ability after "exile another creature you control until ~ leaves the battlefield" is lowered (Yannik, Scavenging Sentinel; CR 603.12, 608.2h, 113.7a): "the
   * exiled creature" names the permanent that exile chose, which the engine's `movedFrom` names in the ability (the object as it last was on the battlefield).
   */
  exiledCreature: boolean;
  /**
   * True while the reflexive ability after an amass is lowered ("Amass Orcs 2. When you do, ~ deals X damage to target creature an opponent controls, where X is the amassed Army's power.",
   * Foray of Orcs; CR 603.12, 701.47a): "the amassed Army" names the Army the amass chose, which the ability carries (`moved`).
   */
  amassReflexive: boolean;
  /** The mention of the last "tap any number of untapped ..." lowered (Urge to Feed, CR 608.2c): "each of those Vampires" of that mention names the permanents the tap tapped (the engine's `tappedThisWay`). Null before one. */
  tappedRef: string | null;
  /**
   * True right after a clause that was the exile of a card the player chose from their graveyard (issue 104, "you may exile a creature card from your graveyard. If you do, create a token
   * that's a copy of that card"): "that card" names the card that exile put into exile, which the engine's `moved` holds until another instruction moves, destroys or exiles something.
   */
  chosenExiled: boolean;
  /**
   * The id of the target spell the clause just before exiled from the stack (Aven Interrupter: "exile target spell. It becomes plotted."), or null: "it" bound to that target is then
   * the card in exile, which the engine names `moved`. Any other clause lowered after it makes it null again.
   */
  exiledSpellTarget: string | null;
  /**
   * True right after a clause that was one mill of the controller's own library (D-411, CR 701.17a): "them" and "the cards milled this way" of "you may put a land card from
   * among them into your hand" are the cards that mill put into the graveyard. Any other clause lowered after it makes it false again.
   */
  milled: boolean;
  /**
   * True right after a clause that was one mill by each player (Locke, Treasure Hunter, CR 701.17a, 608.2c): "If a land card was milled this way" reads the cards every player
   * milled. Any other clause lowered after it makes it false again.
   */
  /** True right after a clause that was one mill by a target player (Predict, CR 701.17a): "If a card with the chosen name was milled this way" reads it. */
  milledTarget: boolean;
  milledEach: boolean;
  /**
   * True right after a clause that was one mill by the player a trigger is about (Anowon, the Ruin Thief, CR 701.17a, 608.2c): "If the player mills at least one creature card this way" reads
   * the cards that mill put into the graveyard. Any other clause lowered after it makes it false again.
   */
  milledTriggerPlayer: boolean;
  /**
   * True once a mill by the controller or by each player was lowered (Locke, Treasure Hunter): "a spell from among those cards" names the cards the latest mill of the
   * resolution milled (`mayCastOneMilled`), whatever was done in between. Never reset.
   */
  milledBefore: boolean;
  /**
   * True right after a clause that was a `destroy` (issue 159, Necromantic Selection): "a creature card put into a graveyard this way" names the cards that destroy
   * put into graveyards, which the engine's `moved` holds until another instruction moves something.
   */
  destroyed: boolean;
  /**
   * The `createToken` the clause before it lowered to, when it was the only effect and made the tokens for the controller (issue 159, Curse of Disturbance): "Each opponent attacking
   * that player does the same" makes the same tokens for other players. Null after any other clause.
   */
  createdToken: Extract<Effect, { kind: 'createToken' }> | null;
  /**
   * The `moveToZone` of every card a graveyard holds that match a filter onto the battlefield, when the clause before it lowered to exactly that (Estrid, the Masked): "then do the
   * same for Aura cards" moves the cards of another kind the same way. Null after any other clause.
   */
  returnedAllFromGraveyard: Extract<Effect, { kind: 'moveToZone' }> | null;
  /**
   * The plain `draw` or `gainLife` of the controller the clause before it lowered to, when it was the only effect (Curse of Verbosity, Curse of Vitality): "Each opponent attacking
   * that player does the same" does it for the other players. Null after any other clause.
   */
  didForYou: Extract<Effect, { kind: 'draw' | 'gainLife' }> | null;
  /**
   * True right after a clause that was one `moveToZone` to the hand (D-412, CR 400.7j): "If you put a Town card into your hand this way" asks about the card that move put there,
   * and "onto the battlefield this way" about a card put there; the condition is read only after the move it says (a card put into the hand is not "put onto the battlefield").
   */
  movedToHand: boolean;
  /**
   * True right after a clause that was one surveil by the controller (Chandra, Chill of Compliance, CR 701.25a, 608.2c): "If you put a noncreature, nonland card into your graveyard this
   * way" asks about the card that surveil put into the graveyard (the engine's `moved` holds only those).
   */
  surveiled: boolean;
  /**
   * True right after a clause that was the exile of "any number of cards from your graveyard with four or more card types among them" (Death Toll deck, Winter, Cynical Opportunist,
   * CR 608.2c): "them" of "put a permanent card from among them onto the battlefield" are the cards that exile moved. Any other clause lowered after it makes it false again.
   */
  exiledAnyCardTypes: boolean;
  /**
   * True after "each player exiles all creature cards from their graveyard" (Living Death, CR 608.2c): the cards that exile moved are what "all cards they exiled this way" names, kept
   * through a sacrifice and false after any other instruction that moves, destroys or exiles.
   */
  exiledOwnGraveyards: boolean;
  /**
   * What "it" means in "If you do, return it to the battlefield ... at the beginning of the next end step" (stage P48, D-205, CR 603.7c, 400.7j): the reference of the
   * target the last instruction exiled, which the engine's `moved` names. Null before an exile of a target and after any other move, destroy or sacrifice.
   */
  exiledRef: string | null;
  /**
   * True after an instruction that exiled a whole group no target names ("Exile all nontoken creatures you control", Lae'zel's Acrobatics, CR 400.7) and after the exile of `moved` that
   * follows its return: "those cards" of the next sentences are the cards that exile moved. Any other move, destroy or exile makes it false again.
   */
  exiledAll: boolean;
  /**
   * The object the last instruction dealt damage to (Marauding Raptor, CR 608.2c): "If a Dinosaur is dealt damage this way" is read only after one `dealDamage` to one object that a target
   * of the text or the trigger names. Null before such a `dealDamage` and after any other instruction.
   */
  damagedRef: Extract<ObjectRef, { readonly kind: 'target' | 'triggerSubject' | 'this' }> | null;
  /**
   * The kind of the last instruction lowered (Prismari deck group 3, D-664): "the other cards exiled this way" is read only after the opponent's choice among the cards exiled, "them"
   * and "those cards" only after an instruction that exiled cards, and "the rest" only after the spells were cast from among them. Null before the first.
   */
  lastEffectKind: string | null;
  /** The last instruction lowered was an offer to a player to draw cards (`playersMay` of a `draw`, Willie Lumpkin): "If they do" then names the players who drew (`actedThisWay`). */
  lastWasDrawOffer: boolean;
  /** The last instruction lowered was a `lookAtTop` whose `moved` names only the cards its rest put into the graveyard (`movedIsRest`, Dihada). */
  lastLookRestMoved: boolean;
  /** The last instruction lowered was a `moveToZone` of cards into exile: "for each card exiled this way" counts the cards it moved (`movedCount`, Grime Gorger). */
  lastMovedToExile: boolean;
  /** The last instruction lowered was an `exileTop` from every player's library (Pako, Arcane Retriever): "each of them" then names the cards it exiled (`moved`). */
  lastExiledEachLibrary: boolean;
  /**
   * What the engine's `moved` names now are the cards an `exile` or an `exileTop` exiled, kept through the counters put on them (Pako, Arcane Retriever, CR 608.2c): "for each noncreature card
   * exiled this way" after "put a fetch counter on each of them" counts those cards. False after any other instruction.
   */
  movedAreExiled: boolean;
  /**
   * True when the last instruction lowered was a `castFree` that remembers the spells it cast (Kefka, Dancing Mad, issue 97): "each player who owns a spell you cast this way" reads them. Set after
   * every instruction, so it holds only right after that cast.
   */
  lastCastRemembered: boolean;
  /**
   * The targets of the control effect the instruction just lowered gave (In the Darkness Bind Them, "Untap those creatures. They gain haste until end of turn."), or
   * the group of "each" the instruction just lowered put counters on (Ardbert, Warrior of Darkness, CR 608.2c, 611.2c): "Put a +1/+1 counter on each legendary creature you control. They
   * gain vigilance until end of turn." reads "they" as that group, which the engine names by the selector again. Null after any other instruction. Filled by `lowerSentences`.
   */
  lastCounteredGroup: ObjectSelector | null;
  /**
   * True after a `gainControl` of a group of "each" (Call for Aid, CR 611.2c, 400.7j): "those creatures" and "they" of the instructions after it are the permanents it took, the engine's `moved`,
   * until an instruction that moves, destroys, exiles, sacrifices or makes other objects is lowered. Filled by `lowerSentences`.
   */
  gainedGroup: boolean;
  /**
   * The id of the target the instruction just lowered made a creature for good (Depthshaker Titan, CR 603.7c: "any number of target noncreature artifacts you control become 3/3
   * artifact creatures. Sacrifice them at the beginning of the next end step."): "them" is those targets. Null after any other instruction. Filled by `lowerSentences`.
   */
  becameTarget: string | null;
  /**
   * True after an instruction that picked cards of the controller's graveyard at random (Death Toll deck group B, CR 608.2c): what the engine's `moved` names are cards of the graveyard of
   * the controller, which "put it into your hand" may move to their owner's hand, which is theirs. Set by the lowering of `chooseRandomGraveyardCard`, never cleared inside one ability.
   */
  randomYardCard: boolean;
  /**
   * True after "Reveal the top card of your library" (Twilight Prophet, CR 701.20a, 608.2c): what the engine's `moved` names is the card revealed, a card of the controller's own library,
   * which "put it into your hand" moves to its owner's hand, which is theirs. Set by `lowerSentences`, never cleared inside one ability.
   */
  revealedTopCard: boolean;
  /**
   * True after "surveil N" of the controller (Enlightened Confidant, CR 701.25a, 608.2c): what the engine's `moved` names are the cards the surveil put into the controller's own graveyard,
   * which "put that card into your hand" moves to their owner's hand, which is theirs. Set by `lowerSentences`, never cleared inside one ability.
   */
  surveiledOwn: boolean;
  /**
   * True after "Choose a player with the most life or tied for most life" (The Black Gate, CR 608.2d): "that player" of the instructions after it is the player chosen, the engine's `chosenPlayer`.
   * Set by the lowering of `choosePlayer`, never cleared inside one ability.
   */
  choseAPlayer: boolean;
  /** Strax: a `choosePlayer` at random came before, so "that player controls" of a reflexive ability names the player it chose. */
  choseRandomPlayer: boolean;
  /** True after "do all of the above" (Multiple Choice, CR 608.2c): the line repeats the instructions of the spell lines before it, which `parseFaceText` fills in (`SpellParts.allAbove`). */
  doesAllAbove: boolean;
  /** The stat "that player has more cards in hand than you" compared (Slithermuse), which "equal to the difference" after it is of. Null before one. */
  /** The zones of a commander whose mana value the controller chooses ("the mana value of a commander you own on the battlefield or in the command zone", Stinging Study); null before one is read. */
  commanderValueZones: readonly ('battlefield' | 'command')[] | null;
  /** True once the `chooseCommanderValue` effect has been put into the sequence of this ability. */
  commanderValueAsked: boolean;
  comparedStat: 'life' | 'cardsInHand' | 'creatures' | 'lands' | null;
  /**
   * The counters of one kind on one object that a count read before ("if it has eight or more night counters on it"), which "remove all of them" after it takes off (Replicating Ring).
   * Null before one is read.
   */
  countedCounters: { readonly of: ObjectRef; readonly counter: string } | null;
  /**
   * The object whose power "that creature has greater power than ~" compared with the source's (Conformer Shuriken), which "equal to the difference" after it is of: the gap between the
   * two powers. Null before one.
   */
  comparedPowerOf: ObjectRef | null;
  /**
   * Ancient Cellarspawn (CR 601.2h, 202.3): the intervening "if" "the amount of mana spent to cast it was less than its mana value" compared the mana spent on the spell of a cast trigger with its mana value,
   * which "equal to the difference" after it is of. False before one.
   */
  comparedSpellMana: boolean;
  /**
   * Kozilek, the Great Distortion (CR 402.1): the intervening "if" "you have fewer than seven cards in hand" compared the cards in the controller's hand with this number, which "equal to
   * the difference" after it is of. Null before one.
   */
  comparedHandLimit: number | null;
  /**
   * What "that creature" means after a sacrifice (stage P36, D-178, CR 603.12, 608.2h): the reference of the noun the last sacrifice of one chosen
   * permanent named, which the engine's `sacrificed` names. Null before a sacrifice of one.
   */
  sacrificedRef: string | null;
  /**
   * What "it" means in a later "sacrifice it" (Spinal Embrace, CR 701.21a, 613.1b): the reference of the target whose control an earlier `gainControl` with no duration took, so the
   * permanent is the controller's to sacrifice. Null before one.
   */
  gainedControlRef: string | null;
  /**
   * What "that creature" means in the count of "put a number of +1/+1 counters on each other creature you control equal to that creature's toughness" (Canopy Gargantuan, CR 608.2c): the
   * reference of the "each" noun the counters go on, which the engine's `eachObject` names. Null outside the count of such an instruction.
   */
  eachRef: string | null;
  /**
   * True when the text of the card puts its own name inside a quotation (stage P36, D-178): there `~` may be the card and not the permanent that
   * has the quoted ability, so an ability granted to a group is not read from it.
   */
  namedInQuotes: boolean;
  /**
   * The card types an Aura or Equipment makes the permanent it is attached to (In Too Deep, CR 613.1d: "Enchanted permanent is a colorless Clue artifact with \"{2}, Sacrifice ~: Draw a card\""):
   * set while the effects of one static statement are lowered, after the one that replaces the types, so an activated ability it grants is lowered for a permanent of those types. Unset elsewhere.
   */
  attachedBecomes?: readonly string[];
  /**
   * The card's own name, or '' when it is not known: the text of a mode of a modal spell is shown to
   * the player with `~` replaced by it (stage P19).
   */
  readonly cardName: string;
  /**
   * The name the card gives itself in its text (D-266): the shortest of the names that normalization writes as `~` ("Ajani" for "Ajani, Strength of the Pride"),
   * or '' when it is not known (a context made for a quoted ability or a mode, where `~` is not the card). The name of a token that begins with the card's own
   * ("named Ajani's Pridemate") is written back from it.
   */
  selfName: string;
  /** True when the text of the face says "named" and then the card's whole name, so a "named ~" in it is the whole name (`cardName`), though `selfName` cannot say which name a token used. */
  namedWholeName: boolean;
}

export function newContext(
  owner: 'ability' | 'spell',
  faceTypes: readonly string[],
  faceSubtypes: readonly string[] = [],
  cardName = '',
): LowerContext {
  return {
    owner,
    faceTypes,
    faceSubtypes,
    targets: [],
    usesX: false,
    xPaid: false,
    entersX: false,
    monstrousX: false,
    turnedUpX: false,
    damagedRecipient: false,
    selfGone: false,
    costSacrifice: null,
    costRemovedAll: null,
    costDiscardsByTargetManaValue: false,
    staticSubjectIsSelf: false,
    staticSubjectIsAttached: false,
    itIsSelf: false,
    itIsConditionSubject: false,
    sentenceNamesNoObject: false,
    selfCast: false,
    castTrigger: false,
    castTriggerX: false,
    cycleTriggerX: false,
    lifeGainedIf: false,
    activateTrigger: false,
    becomesTargetOf: null,
    removed: new Set(),
    madeAToken: false,
    manifestedCreature: false,
    returnedToBattlefield: false,
    chosenCardsSlot: null,
    chosenObjectSlot: null,
    tokensMade: false,
    lastToken: null,
    lowered: 0,
    thatPlayer: null,
    declinedPlayer: false,
    askedActs: false,
    attackedPlayer: null,
    noThatOpponent: false,
    attackBatchPlayer: null,
    eachAttackedPlayer: null,
    enchantedPlayerTrigger: false,
    attachedTrigger: false,
    xIs: null,
    asActivatedX: false,
    xDefined: false,
    exiled: null,
    exiledFaceDown: false,
    exiledLookedAt: false,
    mayPlayLasts: null,
    thisWay: 'sacrificed',
    eachDiscarded: null,
    couldntAfter: null,
    discardedCardValue: false,
    discards: 'none',
    afterMoved: false,
    discardTogether: false,
    lifeGainTrigger: false,
    lifePaidTrigger: false,
    graveyardCardTrigger: false,
    discardedCardTrigger: false,
    anyDiscardedCardTrigger: false,
    graveyardCardOfEvent: false,
    spellGrant: false,
    scryTrigger: false,
    milledTrigger: null,
    excessDamageTrigger: false,
    dealtDamageTrigger: false,
    combatDamageToCreatureTrigger: false,
    combatDamageToPlayerTrigger: false,
    payReflexive: false,
    payXReflexive: false,
    payEnergyX: false,
    damagedPlayerCountTrigger: false,
    exiledBatchTrigger: false,
    triggeredBody: false,
    discardBatchTrigger: false,
    graveyardBatchTrigger: false,
    entersBatchTrigger: false,
    putWithThis: false,
    entersPermanentTrigger: false,
    didSearch: false,
    searchedFaceDown: false,
    drewBefore: null,
    putCounters: [],
    searched: null,
    searchedOntoBattlefield: null,
    putFromHandRef: null,
    sacrificedRef: null,
    gainedControlRef: null,
    eachRef: null,
    madeToken: null,
    movedFromRef: null,
    exiledCreature: false,
    amassReflexive: false,
    tappedRef: null,
    chosenExiled: false,
    exiledSpellTarget: null,
    milled: false,
    milledEach: false,
    milledTarget: false,
    milledTriggerPlayer: false,
    milledBefore: false,
    destroyed: false,
    createdToken: null,
    returnedAllFromGraveyard: null,
    didForYou: null,
    movedToHand: false,
    surveiled: false,
    exiledAnyCardTypes: false,
    exiledOwnGraveyards: false,
    exiledRef: null,
    exiledAll: false,
    damagedRef: null,
    lastEffectKind: null,
    lastWasDrawOffer: false,
    lastLookRestMoved: false,
    lastMovedToExile: false,
    lastExiledEachLibrary: false,
    movedAreExiled: false,
    lastCastRemembered: false,
    lastCounteredGroup: null,
    gainedGroup: false,
    becameTarget: null,
    randomYardCard: false,
    revealedTopCard: false,
    surveiledOwn: false,
    choseAPlayer: false,
    choseRandomPlayer: false,
    doesAllAbove: false,
    commanderValueZones: null,
    commanderValueAsked: false,
    comparedStat: null,
    countedCounters: null,
    comparedPowerOf: null,
    comparedSpellMana: false,
    comparedHandLimit: null,
    namedInQuotes: false,
    readAsCast: false,
    createdPer: null,
    movedOnto: null,
    flickered: false,
    selfMoved: false,
    exiledThisCard: false,
    graveyardSource: false,
    discardsSelf: false,
    exileSource: false,
    graveyardIt: false,
    suspendedIt: false,
    activatedBody: false,
    costExiles: false,
    usedGraveyardSource: false,
    usedHandSource: false,
    usedCommandSource: false,
    dieSides: null,
    twoDice: false,
    dieModified: false,
    dieRowGroup: null,
    sacrificedEarlier: false,
    clashed: false,
    flipped: false,
    flippedByOther: false,
    numberChosen: false,
    coinTallied: false,
    eachSideTargets: false,
    thoseControlled: null,
    chosenCreatureAndOpponent: false,
    noEffectOnLoss: false,
    eachMentions: new Map(),
    chosenObjectRefs: new Set(),
    staticCondition: false,
    text: '',
    interveningCondition: false,
    deathOfOther: false,
    hadCountersTrigger: false,
    lastPlayer: null,
    meldPartner: null,
    exiledWithCondition: false,
    itIsCard: false,
    itIsDamageSource: false,
    itStaysInCombat: false,
    theirPlayer: null,
    selfGraveyardEntry: false,
    auraDies: false,
    attachedLeaves: false,
    returnedDyingCard: false,
    itDied: false,
    diesTrigger: false,
    diesOwnGraveyard: false,
    triggerCardZones: undefined,
    damageBatchTrigger: false,
    opponentsCreaturesBatchTrigger: false,
    opponentCreaturesDamagedYou: false,
    blockerTrigger: false,
    entersTrigger: false,
    tapsTrigger: false,
    attackBatchThose: false,
    attackBatchKind: false,
    attackedPlayersTrigger: false,
    selfAttackTrigger: false,
    attackingSourceEntersTrigger: false,
    attacksTrigger: false,
    delayedAttackTrigger: false,
    blocksCreatureTrigger: false,
    youAttackBatchTrigger: false,
    selfEntersOrAttacksTrigger: false,
    cardName,
    selfName: '',
    namedWholeName: false,
  };
}

export interface LowerFailure {
  readonly ok: false;
  /**
   * The engine features that are missing. Empty only when the IR is valid and the engine could
   * run it but no lowering is written for it yet.
   */
  readonly needs: readonly FeatureRef[];
  /** The IR node the lowering stopped at. */
  readonly at: Span;
  /** The id of the rule that produced that node. */
  readonly rule: string;
}

export type LowerResult<T> =
  | { readonly ok: true; readonly value: T; readonly rule: string }
  | LowerFailure;

/** One lowering: the IR head it handles, what it needs from the engine, and how it builds. */
export interface Lowering<I, A> {
  /** A verb for clauses, a kind for abilities. */
  readonly head: string;
  /** The id reported when this lowering built the node (`mana.tap-add`). */
  readonly id: string;
  /** Every engine feature the produced node can use, checked before `lower` runs. */
  readonly needs: readonly FeatureRef[];
  /** True when `lower` reads `IrClause.duration`; a duration on any other verb is not lowered. */
  readonly takesDuration?: true;
  /**
   * True for an instruction that "you may" makes no choice of: a permission the player may use or not (stage P34, "You may play that card
   * this turn"). The clause is lowered as it is, whether or not its words were read as the optional "you may" of the sentence.
   */
  readonly acceptsOptional?: true;
  /**
   * True for an instruction that may carry its own test of an object ("put a +1/+1 counter on it if it's a creature", group 4 of the Vraska deck): the
   * clause is lowered without it and each effect is wrapped in the engine's `conditional` (CR 608.2c).
   */
  readonly takesObjectTest?: true;
  lower(node: I, ctx: LowerContext): LowerResult<A>;
}

/** The pieces of a spell's text one line yields; the lines of a face are joined by `finishSpell`. */
export interface SpellParts {
  /**
   * "If X is 4 or more, do all of the above." (Multiple Choice, CR 608.2c): the line's effect is a test around an empty instruction, which `parseFaceText` fills with the instructions of the
   * spell lines before it (read without their own tests); a line with no such lines before it is refused.
   */
  readonly allAbove?: true;
  readonly targets: readonly TargetSpec[];
  readonly effects: readonly Effect[];
  readonly x: boolean;
  /**
   * A modal spell (stage P19, CR 700.2): "Choose one —" and its modes. The spell has no effect or
   * targets of its own then (`targets` and `effects` are empty) and cannot share its text with another
   * line; `parseFaceText` refuses a face that does.
   */
  readonly modal?: { readonly modes: readonly SpellMode[]; readonly chooseModes: ModeChoice };
}

/**
 * What a line says about the cost of casting its card (stage P13): the face's `additionalCosts` and
 * `alternativeCosts`. They are fields of the face, not abilities, so a line that yields them is
 * neither an ability nor spell text; the lines of a face are joined by `parseFaceText`.
 */
export interface FaceCosts {
  readonly additionalCosts: readonly Cost[];
  readonly alternativeCosts: readonly AlternativeCost[];
  /** "Sacrifice an artifact or creature or pay {4}" (stage P38, D-182): the face's `additionalCostChoice`. */
  readonly additionalCostChoice?: readonly (readonly Cost[])[];
  /** The abilities the line makes besides the cost (D-492): "When you do, copy ~ for each creature sacrificed this way" is a "When you cast this spell" ability of the card. */
  readonly abilities?: readonly Ability[];
}
