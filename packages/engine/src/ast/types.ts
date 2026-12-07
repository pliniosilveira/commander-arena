/**
 * The ability AST (SPEC 4.3). Card behavior is data: the Oracle parser and hand-written
 * overrides both produce this, and one interpreter executes it. Everything here is plain JSON.
 *
 * Conventions:
 * - Every node has a `kind` discriminant.
 * - Targets are selectors with a stable `id` (for example "t1") so the casting sequence can
 *   choose them (CR 601.2c) and the interpreter can read them back on resolution.
 * - "this" means the object the ability belongs to; "thisSpell" the spell being cast.
 */
import type { CardType, Characteristics, Color, Subtype, Supertype } from '../characteristics';
import type { CardId, ObjectId, SeatId } from '../ids';
import type { ManaColor, ManaSymbol } from '../mana/types';

// ---- Zones (CR 400.1)

export const ZONES = [
  'library',
  'hand',
  'battlefield',
  'graveyard',
  'stack',
  'exile',
  'command',
  // D-234 (CR 702.26): a permanent that has phased out: treated as though it does not exist. No card text names it; the engine keeps such permanents here.
  'phased',
] as const;
export type Zone = (typeof ZONES)[number];

// ---- Amounts

export type Amount =
  | number
  /**
   * The X announced for the spell or activated ability this amount belongs to (CR 107.3a, 601.2b,
   * 602.2b, D-103): read as the effect runs, while the spell or ability is on the stack it was
   * announced for. Valid in the effect of a spell whose cost has an {X} or "pay X life", and of an
   * activated ability whose cost does; X is 0 for a spell cast without paying its mana cost (CR
   * 107.3b). Nowhere else (a triggered or static ability, an ability the object has gained, CR 107.3j).
   */
  | { readonly kind: 'x' }
  /**
   * "When this creature enters, draw X cards" (CR 107.3m, Hylda group 3): the X the spell had that became the permanent with the ability, read as the enters
   * trigger resolves (from last-known information when the permanent has left); 0 for a permanent that was not cast (CR 107.3g: put onto the battlefield by an
   * effect, a flicker included). Valid only in a triggered ability whose trigger is `entersBattlefield` of `this`, on a card whose mana cost has an {X}.
   */
  | { readonly kind: 'enteredX' }
  /**
   * "When this creature becomes monstrous, goad up to X target creatures" (CR 701.37c, 107.3c): the X of the monstrosity that made the permanent monstrous ("Monstrosity X" of one of its
   * activated abilities), which the permanent remembers (`GameObject.monstrousX`), read as the trigger is put on the stack and as it resolves (last-known information when the permanent
   * has left). Valid only in a triggered ability whose trigger is `becomesMonstrous` of `this`, on a face with a `monstrosity` effect.
   */
  | { readonly kind: 'monstrousX' }
  /**
   * "Create an X/X token, where X is the life paid as this artifact entered" (CR 119.4, 614.12, 400.7): the life the permanent paid as it entered (`asEntersChoose` of
   * `lifePaid` on the same face), which the permanent remembers (`GameObject.chosen.lifePaid`), read from last-known information once it has left (CR 113.7a). Needs
   * that choice on the face; nothing was paid (0) for a permanent that made no choice.
   */
  | { readonly kind: 'lifePaidAsEntered' }
  /**
   * "Draw a card for each Aura you controlled that was attached to it" (CR 603.10a, 113.7a, 303.4e, D-654): the Auras `controlledBy` ("you": the controller of the ability) controlled that
   * were attached to the permanent the trigger is about as it left the battlefield, from its last-known information. Valid only in a triggered ability whose trigger has a permanent
   * as its subject (`dies`, `leavesBattlefield`).
   */
  | { readonly kind: 'aurasAttachedToTriggerSubject'; readonly controlledBy: 'you' }
  /**
   * "Scry X, where X is the result" (CR 706.2, 706.3b; Galadriel group 3): the natural result of the latest `rollDie` of the same resolution (the engine has no modifier of a
   * roll). Valid only after a `rollDie` earlier in the same sequence (`validateCard` checks it), as the condition `dieResult` is.
   */
  | { readonly kind: 'dieResult' }
  /**
   * "Then create a number of Treasure tokens equal to the other result" (Reckless Endeavor, CR 706.1, 706.3): the result of the two dice rolled by a `rollDie` with `count` 2 that the controller
   * did not choose. Valid only after such a roll in the same sequence (`validateCard` checks it).
   */
  | { readonly kind: 'otherDieResult' }
  /**
   * The power of an object a reference names, including a chosen target (`target`) or what an
   * earlier instruction moved (`moved`). Read as it is now when the object is where the effect
   * expected it, and from last-known information if it left (CR 608.2h, 113.7a): "Its controller
   * gains life equal to its power" after the creature was exiled gives the power it last had,
   * counters and effects included.
   */
  | { readonly kind: 'powerOf'; readonly of: ObjectRef }
  /**
   * The mana value (CR 202.3) of an object a reference names, from last-known information if it
   * left (CR 608.2h): "You lose life equal to that card's mana value". An {X} counts as the number
   * announced while the object is a spell on the stack and as 0 anywhere else (CR 202.3e); the
   * last-known information of a spell that left the stack has lost its X (`docs/ROADMAP.md`).
   */
  | { readonly kind: 'manaValueOf'; readonly of: ObjectRef }
  /**
   * "For each of that spell's colors" (issue 145, Ancient Cornucopia; CR 105.2, 601.2i): how many of the five colors the object has (a color counts once, colorless is no color, CR 105.2c),
   * read as it is now, or from last-known information once it has left (CR 608.2h). Valid where `manaValueOf` is: of a target or of the `triggerSubject` spell of a cast trigger.
   */
  | { readonly kind: 'colorsOf'; readonly of: ObjectRef }
  /**
   * "The difference" between a number and the mana value of a card (D-151, "If the discovered card's mana value is less than 10, create a number of tapped
   * Treasure tokens equal to the difference"): `limit` less the mana value of the object `of` names (read as `manaValueOf` is), and 0 when that is
   * not more than 0 or when `of` names nothing (no card was discovered).
   */
  | { readonly kind: 'shortfall'; readonly limit: number; readonly of: ObjectRef }
  /**
   * "A number of poison counters equal to the difference" between nine and the poison counters a player has (CR 122.1, 107.1b; Vraska, Betrayal's Sting): `limit` less the poison
   * counters the first player `player` names has as the instruction runs, and 0 when that is not more than 0 or when no player is named.
   */
  | { readonly kind: 'poisonShortfall'; readonly limit: number; readonly player: PlayerSelector }
  /**
   * "For each creature on the battlefield", "equal to the number of lands you control", "for each
   * card in your hand" (D-095): the number of objects in the filter's zone (the battlefield unless
   * `filter.zone` says otherwise) that match it, counted when the effect or the cost is determined:
   * as an effect's instruction runs (CR 608.2c, so after any earlier instruction of the same spell),
   * or at CR 601.2f for a cost reduction. `controller` is read as for every filter, relative to the
   * ability's controller; `other` leaves out the ability's source. `owner` is not read here. A spell
   * being cast is on the stack (CR 601.2a), so it counts as nothing in the zone it came from.
   */
  | { readonly kind: 'countOf'; readonly filter: ObjectFilter }
  /**
   * "For each time it was kicked" (CR 702.33c, 702.33d, D-110): how many times the spell that is
   * resolving, or the permanent the source is (an enters trigger of a permanent that was cast kicked),
   * was kicked: the count the caster chose for Multikicker, 1 for a spell kicked once with Kicker, 0
   * for one that was not kicked. Read from the source's own stack data, from the permanent that
   * remembers it, or from last-known information once it has left (CR 113.7a), as `kicked` is.
   */
  | { readonly kind: 'timesKicked' }
  /**
   * "The amount of mana spent to cast it", "for each mana from an artifact source spent to cast it" (CR 601.2h, D-183): how much mana was spent on
   * the cost of the spell in all, or, with `fromType`, how much of it was made by a source with that card type ("artifact": a Treasure, a Sol Ring, an
   * artifact creature) or subtype ("Desert": Cataclysmic Prospecting, "for each mana from a Desert spent to cast this spell"). The spell is the source of a "When you cast this spell" ability (`castSpell` with `self`: read from its stack data, or from
   * last-known information if it has left the stack, CR 113.7a), and the permanent that enters, for the `count` of `othersEnterWithCounters`
   * (a permanent that did not come from a spell cast for mana has 0). Mana that paid the activation cost of a mana ability, life paid for
   * Phyrexian mana and what Convoke, Improvise or Delve paid are not counted; a copy of a spell was not cast and has 0 (CR 707.10).
   */
  | {
      readonly kind: 'manaSpent';
      readonly fromType?: string;
      /**
       * "for each {S} spent to cast this spell" (D-260, CR 107.4h, 106.3, 601.2h): only the mana that a snow source made. Not with `fromType`. In the
       * effect of the spell itself as well as in "When you cast this spell": the spell is the source of its own effect (a copy has 0, CR 707.10).
       */
      readonly snow?: true;
      /**
       * "the number of colors of mana spent to cast this spell" (Converge, issue 310, CR 105.1, 601.2h): how many of the five colors the mana spent had, whatever the
       * amount of it (colorless mana is no color). Not with `fromType` or `snow`; read where the spell is the source, as the rest of `manaSpent`.
       */
      readonly colors?: true;
      /**
       * "the amount of mana spent to cast that spell" (D-217, CR 601.2h, 113.7a): the spell a target slot of the ability named, as it is or as it last was
       * (a countered spell is gone). Only the target of the same spell or ability.
       * D-646 (CR 601.2h, 113.7a, Manaform Hellkite): or `{ kind: 'triggerSubject' }`, the spell that was cast, in a `castSpell` trigger ("Whenever you cast a noncreature spell, create an
       * X/X token, where X is the amount of mana spent to cast that spell"), read from the spell on the stack or from its last-known information.
       */
      readonly of?:
        | { readonly kind: 'target'; readonly id: string }
        | { readonly kind: 'triggerSubject' };
    }
  /**
   * "The total life lost this way" (CR 702.101a, Extort, D-120): the sum of the life that the `loseLife`
   * instructions of this same resolution made players lose, before this amount is read. Only valid in a
   * `gainLife` (or other amount) that follows a `loseLife` in the same sequence.
   */
  | { readonly kind: 'lifeLostThisWay' }
  /**
   * "The life that player lost this turn" (CR 119.3, D-365; the Hashaton deck, Archfiend of Despair): the life the player an effect affects has lost
   * this turn (`SeatState.lifeLostThisTurn`, from damage, life loss and life paid), read for each of them as the effect applies to them, before that
   * player loses any more. It is the whole `amount` of a `loseLife` effect and nothing else (a `loseLife` of "each opponent" reads each opponent's own
   * number: two opponents who lost 3 and 5 lose 3 and 5), so it is not valid inside another amount or in any other effect.
   */
  | { readonly kind: 'lifeLostThisTurn' }
  /**
   * "The number of creatures attacking them" (issue 101, Within Range: "each opponent loses life equal to the number of creatures attacking them"; CR 508.1b, 506.3): the creatures
   * declared as attackers whose attack target is the player the effect applies to (as a player: an attack on a planeswalker or a battle they control is not an attack on them), read for
   * each of them as the effect applies to them. It is the whole `amount` of a `loseLife` and nothing else, as `lifeLostThisTurn` is.
   */
  | { readonly kind: 'attackersOfAffected' }
  /**
   * "The number of cards in that player's hand" (CR 402.1, 120.3; Stormbreath Dragon: "deals damage to each opponent equal to the number of cards in that player's hand"):
   * the hand size of the player the effect applies to, read for each of them as the damage is dealt to them. It is the whole `amount` of a `dealDamage` whose recipient
   * is a player selector and nothing else (as `lifeLostThisTurn` is for a `loseLife`), so it is not valid inside another amount or in any other effect.
   */
  | { readonly kind: 'cardsInHandOfAffected' }
  /** Life actually gained by this instruction's controller this turn, before this instruction runs. */
  | { readonly kind: 'lifeGainedThisTurn' }
  /**
   * "The amount of life you lost this turn" (Betor, Ancestor's Voice; CR 119.3, 608.2h): the life the controller of the ability has lost this turn (`SeatState.lifeLostThisTurn`: damage, life
   * loss and life paid), read as the instruction runs or as a filter's limit is read. Unlike `lifeLostThisTurn` it is always the controller's own and valid anywhere an amount is.
   */
  | { readonly kind: 'controllerLifeLostThisTurn' }
  /**
   * "Each 1 life your opponents have lost this turn" (Bloodsoaked Insight, CR 119.3, 102.2): the total of the life that the controller's opponents who are still in the game have lost this
   * turn (`SeatState.lifeLostThisTurn` of each: damage, life loss and life paid), read as the amount is counted. Valid anywhere an amount is.
   */
  | { readonly kind: 'opponentsLifeLostThisTurn' }
  /**
   * "The amount of life you gained this turn or the amount of life you lost this turn, whichever is greater" (CR 119.3, 608.2h): the larger of the life the controller has
   * gained this turn (`TurnLog.lifeGainedTotal`) and the life the controller has lost this turn (`SeatState.lifeLostThisTurn`), read as the instruction runs.
   */
  | { readonly kind: 'lifeGainedOrLostThisTurn' }
  /**
   * "Draw X cards, where X is the greatest power among creatures you controlled as you cast this spell" (Lifestream's Blessing; CR 601.2i, 107.3c, 608.2c): `of` is worked out once, as
   * the spell is cast (when it becomes cast, CR 601.2i, with its costs paid), and the number is kept on the spell (`StackData.castAmount`); the amount reads that number as the spell
   * resolves, from its last-known information if it has left the stack. Only in the text of a spell (an ability on the stack has no cast, CR 602.2b): one `asCast` amount is kept for
   * a spell, so a spell with two of them must have the same `of` in both. A copy of a spell (CR 707.10) has the number of the spell it copies. `of` is an amount that reads the game
   * (a count, an aggregate), never a target or the X of the spell.
   */
  | { readonly kind: 'asCast'; readonly of: Amount }
  /** Entries or deaths recorded at the event, including objects that have since left their destination. */
  | {
      readonly kind: 'enteredThisTurn';
      readonly types?: readonly CardType[];
      readonly token?: boolean;
      readonly controller: 'you' | 'any';
    }
  | {
      readonly kind: 'diedThisTurn';
      readonly types?: readonly CardType[];
      readonly token?: boolean;
      readonly controller: 'you' | 'any';
      /**
       * "A modified creature died under your control this turn" (CR 700.9, 700.4, 603.10a): only the permanents that were modified as they left the battlefield (a counter on
       * it, an Equipment attached, or an Aura its controller controlled attached), read from the game as they left, not from the card in the graveyard.
       */
      readonly modified?: true;
      /**
       * "A permanent left the battlefield under your control this turn" (Revolt, an ability word: CR 207.2c; CR 400.7): counts the permanents that left the battlefield for any
       * zone, a token included (the Revolt rulings), read from `TurnLog.left`, not only those put into a graveyard. Not with `modified`.
       */
      readonly leftBattlefield?: true;
    }
  /**
   * The toughness of an object a reference names, read as `powerOf` is (D-131): "you gain life equal to that
   * creature's toughness". From last-known information when the object left (CR 608.2h, 113.7a). `of` may be the
   * `triggerSubject` permanent of a trigger.
   */
  | { readonly kind: 'toughnessOf'; readonly of: ObjectRef }
  /**
   * "For each +1/+1 counter on it" (D-131): how many counters of the kind the object a reference names has, as it is
   * now or from last-known information if it left (CR 113.7a). `counter` is the counter's name as the engine writes
   * it ("+1/+1", "-1/-1", "stun", "page", ...). Left out (Puca's Covenant, "the number of counters on that creature"): the counters of every kind added together (in a static ability's
   * condition too, of the permanent itself: "as long as this Equipment has four or more counters on it", Gavel of the Righteous; counters belong to no layer, CR 613.8).
   */
  | {
      readonly kind: 'countersOn';
      readonly of: ObjectRef;
      readonly counter?: string;
      /**
       * "Draw a card for each kind of counter on it" (Blitzball Stadium, CR 122.1): the number of different kinds of counter the object has (as it is, or as it last was), not the number of
       * counters. Never with `counter`.
       */
      readonly kinds?: true;
    }
  /**
   * "The greatest power among creatures you control", "the total power of creatures you control", "the greatest
   * mana value among artifacts you control" (D-131): over the objects `filter` matches (in its zone, the battlefield
   * unless it says otherwise), the largest or the sum of the stat as `derive` gives it now (an {X} counts as the
   * announced value on the stack, CR 202.3e). No object matched is 0; a negative result is read as 0 (CR 107.1b). An
   * object with no such stat (a noncreature has no power) is left out.
   */
  | {
      readonly kind: 'aggregate';
      readonly how: 'greatest' | 'total';
      /**
       * `counters` (CR 122.1, 608.2c; "the number of counters among creatures target player controls"): the counters of every kind on the object, added together; an
       * object with none counts 0, so no object is left out.
       */
      readonly stat: 'power' | 'toughness' | 'manaValue' | 'counters';
      readonly filter: ObjectFilter;
      /**
       * "The total power of those creatures" (Benthic Anomaly, issue 115; CR 608.2c, 608.2h): the objects are the permanents an earlier `chooseObjects` of this resolution remembered
       * under this id (each as it is now, or as it last was if it has left the battlefield), not the ones the filter finds; the filter is then empty.
       */
      readonly chosen?: string;
    }
  /**
   * "The greatest power among those creatures" (CR 508.1, 603.2; D-149's attack batch): over the creatures the attack event of this `attackBatch` trigger declared as attackers,
   * the largest power as the ability resolves (the creature as it last existed if it has left the battlefield, CR 608.2h; a creature put onto the battlefield attacking was never declared and
   * is not one of them). 0 when none has a power; a negative result is read as 0 (CR 107.1b). Valid only in the effect of an `attackBatch` trigger (`validateCard`).
   */
  | { readonly kind: 'attackersGreatestPower' }
  /**
   * "You gain life equal to the greatest power among creatures sacrificed this way" (Shadowgrange Archfiend, CR 701.21a, 608.2h, 113.7a): over every permanent that the `sacrifice` effects
   * earlier in this resolution made any player sacrifice (each opponent, with several players), the largest `stat`, as the permanent last was on the battlefield. Nothing sacrificed is 0; a
   * negative result is read as 0 (CR 107.1b). Valid only in the sequence after a `sacrifice` effect, or in the reflexive ability after one (`validateCard`).
   */
  | { readonly kind: 'greatestAmongSacrificed'; readonly stat: 'power' | 'toughness' }
  /**
   * "The number of card types among cards in your graveyard" (CR 205.2a, Delirium, an ability word: CR 207.2c, D-518): how many of the card types (artifact, battle, creature, enchantment,
   * instant, kindred, land, planeswalker, sorcery) the objects `filter` matches have between them, each counted once however many have it; supertypes and subtypes are not
   * card types. The filter names a zone other than the battlefield and the stack ("cards in your graveyard": `zone: 'graveyard'`, `controller: 'you'` for the graveyard of the
   * controller of the ability) and reads no power, toughness, combat or source: the types are those of the cards as they are there, read as the effect runs or the condition
   * is read (an `amountIs` condition, so as an intervening "if" it is read when the event happens and again as the ability resolves).
   * `also` (Happily Ever After, "card types among permanents you control and/or cards in your graveyard"): a second filter whose objects, in the zone it names (the battlefield or
   * another zone, never the stack), add their types to the same set, each type still counted once. Not in a static ability's condition or count (CR 613.8: battlefield types move with layer 4).
   */
  | { readonly kind: 'cardTypesAmong'; readonly filter: ObjectFilter; readonly also?: ObjectFilter }
  /**
   * "The number of different mana values among instant and sorcery cards in your graveyard" (Eris, Roar of the Storm, issue 121, CR 202.3): how many distinct mana values the objects
   * `filter` matches have between them, each counted once however many cards have it (a card with no mana cost has mana value 0, CR 202.1b). The filter names a zone other than the
   * battlefield and the stack and reads no power, toughness, combat or source, as `cardTypesAmong`'s does; the values are those of the cards as they are there.
   */
  | { readonly kind: 'differentManaValuesAmong'; readonly filter: ObjectFilter }
  /**
   * "The number of differently named tokens you control" (issue 101, Neriv, Crackling Vanguard; CR 201.2, 111.4): how many distinct names the permanents `filter` matches on the
   * battlefield have between them, each counted once however many have it (a name as the permanent has it now, after copy effects, CR 201.2). The filter names the battlefield (or
   * leaves it out) and reads no combat, source power, power or toughness.
   */
  | { readonly kind: 'differentNamesAmong'; readonly filter: ObjectFilter }
  /**
   * "You control three or more creatures with different powers" (Augur of Autumn, coven; CR 208.1, 613.4): how many distinct powers the battlefield permanents `filter` matches have
   * between them, each counted once however many have it, as the permanents have them now (all layers; a permanent with no power is not counted). A creature with different power
   * from each of N others is the same as N distinct powers, so "N or more creatures with different powers" is this amount at least N. The filter names the battlefield (or leaves it
   * out) and reads no combat, source power, power or toughness (the powers are the permanents', not a limit on them).
   */
  | { readonly kind: 'differentPowersAmong'; readonly filter: ObjectFilter }
  /**
   * "~ costs {1} less to cast for each creature type among creatures you control" (Valiant Changeling, CR 205.3m, 205.3d): how many distinct creature types the battlefield permanents
   * `filter` matches have between them, each counted once however many have it (a creature with every creature type, CR 702.73a, counts all of them), as the permanents have them now
   * (layers 1 and 4). Subtypes that are not creature types (Equipment, Aura, ...) are not counted. The filter names the battlefield (or leaves it out) and reads no power, toughness,
   * combat or source power.
   */
  | { readonly kind: 'creatureTypesAmong'; readonly filter: ObjectFilter }
  /**
   * "where X is the greatest number of creatures you control that have a creature type in common" (Skemfar Shadowsage, CR 205.3m, 608.2c): over the battlefield permanents `filter`
   * matches, the most of them that share one creature type, as they have them now (layers 1 and 4: a creature with every creature type, CR 702.73a, shares each). A group of
   * creatures with a creature type in common is the creatures with that type, so this is the largest such group; no creature with a creature type is 0. The filter names the
   * battlefield (or leaves it out) and reads no power, toughness, combat or source power.
   */
  | { readonly kind: 'greatestSharedCreatureType'; readonly filter: ObjectFilter }
  /**
   * "Create a number of 5/5 Elemental tokens equal to the number of colors among permanents you control", "each opponent loses X life, where X is the number of colors among
   * permanents you control" (CR 105.2, 608.2c; Vivid): how many of the five colors the permanents `filter` matches on the battlefield have between them, each counted once
   * however many have it, colorless being no color (CR 105.2c). Read as the instruction runs, through the layers like a count. The filter names the battlefield (or leaves it out) and
   * reads no combat, source power, power or toughness. The same node, read as the board changes, is a static ability's "+1/+1 for each color among ..." (`StaticPtAmount`).
   */
  | { readonly kind: 'colorsAmong'; readonly filter: ObjectFilter }
  /**
   * "Your devotion to black", "your devotion to white and blue" (CR 700.5, D-131): the number of mana symbols that
   * are one of the `colors` (a hybrid symbol counts for each of its colors, once; a symbol that is generic or
   * colorless counts for none) among the mana costs of the permanents the controller of the ability controls. The
   * mana cost is the one the permanent has now, after copy effects (CR 700.5a).
   */
  | { readonly kind: 'devotion'; readonly colors: readonly Color[] }
  /**
   * "The number of colors in your commander's color identity" (CR 903.4, D-131): how many of the five colors the
   * controller's commanders (all of them) have in their color identity. 0 for a player with no commander.
   */
  | { readonly kind: 'commanderColors' }
  /**
   * "The greatest mana value among your commanders" (CR 903.3, 202.3, D-145): the largest mana value among the commanders (all of them) of
   * the controller, wherever they are (the command zone, the battlefield, any other zone): the mana value of the card as printed (a copy
   * effect on a commander on the battlefield is not read, `docs/ROADMAP.md`). 0 for a player with no commander. Also readable by a static
   * ability's power or toughness (`StaticPtAmount`: "Equipped creature gets +X/+X, where X is ...").
   * `zones` (Visions of Glory, CR 903.3, 108.3, 202.3: "the greatest mana value of a commander you own on the battlefield or in the command zone"): only the commanders of the controller
   * that are in one of these zones count, as the card is now (the object on the battlefield, or the card in the command zone); a commander anywhere else does not. Not in a static ability's
   * power or toughness.
   */
  | { readonly kind: 'commanderManaValue'; readonly zones?: readonly ('battlefield' | 'command')[] }
  /** The value a `chooseCommanderValue` effect earlier in the same sequence had its controller choose (Stinging Study, CR 608.2d). */
  | { readonly kind: 'chosenValue' }
  /**
   * "The number of times you've cast your commander from the command zone this game" (CR 903.8, D-229): the sum, over the commanders of the
   * controller (`SeatState.commanders`), of the times each was cast from the command zone (the count the commander tax is made from, `GameState.commanderCasts`).
   * 0 for a player with no commander. Also readable by a static ability's power or toughness ("Spirits you control get +1/+1 for each time ...").
   */
  /**
   * `of: 'triggerSubject'` (D-229): not the sum over the commanders but the times the one commander that is the trigger's subject (the spell the mana was spent on,
   * "the number of times it's been cast from the command zone") was cast from the command zone.
   */
  | {
      readonly kind: 'commanderCasts';
      readonly of?: 'triggerSubject';
      /**
       * "Target player draws X cards plus an additional card for each time they've cast a commander from the command zone this game" (CR 903.8): the times the commanders of this
       * player (a target or any player selector, read as the effect runs) were cast from the command zone, instead of the controller's. Not with `of`.
       */
      readonly player?: PlayerSelector;
    }
  /** A player's current life total, read when the containing instruction resolves (CR 119.1). */
  | { readonly kind: 'lifeTotalOf'; readonly player: PlayerSelector }
  /**
   * "Draw cards equal to the damage dealt to target opponent this turn" (Knollspine Dragon; CR 120.3, 608.2c): all the damage dealt to the player the selector names so far this
   * turn, by every source and of every kind (`TurnLog.damageTaken`), whether or not it changed their life total; damage that was prevented was not dealt. Read as the amount is read. One player.
   */
  | { readonly kind: 'damageDealtToThisTurn'; readonly player: PlayerSelector }
  /**
   * "~ costs {X} less to cast, where X is the greatest number of artifacts an opponent controls" (Cavern-Hoard Dragon; CR 109.4, 608.2c, 601.2f): for each opponent still in the game,
   * the number of objects `filter` matches that player controls, and the greatest of those numbers (0 with no opponent). `filter` names no controller, owner or `controlledBy`: the
   * controller is each opponent in turn. Read as the amount is read (for a cost reduction, as the total cost is determined).
   */
  | {
      readonly kind: 'greatestCountOfAnOpponent';
      readonly filter: ObjectFilter;
      /**
       * "... the greatest number of creatures a player controls" (Investigator's Journal; CR 109.4, 614.12): every player still in the game counts, the controller too, not only the
       * opponents.
       */
      readonly anyPlayer?: true;
    }
  /**
   * "For each player who lost life this turn", "the number of your opponents who were dealt combat damage by this creature or a Dragon this turn" (CR 102.1, 608.2c): how many players
   * `of` names, as the amount is read (the player selectors that read the game: `lostLifeThisTurn`, `combatDamagedThisTurn`, `eachPlayer`, `eachOpponent`, ...). Not a static
   * ability's power or toughness.
   */
  | { readonly kind: 'playerCount'; readonly of: PlayerSelector }
  /**
   * "Half the number of ..., rounded down" (D-131): `of` divided by two and rounded as `round` says (CR 107.1a:
   * the rounding is stated; a fraction is never left).
   */
  | {
      readonly kind: 'half';
      readonly of: Amount;
      readonly round: 'down' | 'up';
      /** "A third of their life, rounded up" (CR 107.1a, Dire Fleet Ravager): `of` divided by 3 instead of 2 and rounded as `round` says. Absent: half. */
      readonly divisor?: 3;
    }
  /**
   * "Twice the number of ...", "2 life for each ..." (D-131): a whole number of 2 or more times `of`. (A multiple
   * of a power or toughness that may be negative is `times` of a `PtAmount`.)
   */
  | { readonly kind: 'multiple'; readonly factor: number; readonly of: Amount }
  /**
   * "The number of cards in your hand minus 4" (CR 107.1b, D-321): `of` less `by`, a negative result counting as 0 (CR 107.1b: "if a calculation or
   * comparison would use a negative number, it uses 0 instead"). `by` is a whole number of 1 or more. Read as the instruction runs, like the amount it
   * is made of. Not for a static ability's power or toughness.
   */
  | { readonly kind: 'minus'; readonly of: Amount; readonly by: number }
  /** "The number of Zombies on the battlefield plus the number of Zombie cards in all graveyards" (D-131): the sum of two or more amounts. */
  | { readonly kind: 'sum'; readonly of: readonly Amount[] }
  /**
   * "The number of Zombies you control or the number of Zombie cards in your graveyard, whichever is greater" (CR 608.2c, 107.1): the greater (`pick: 'greater'`) or
   * the lesser (`'lesser'`) of two or more amounts, each read as the instruction runs. Not for a static ability's power or toughness.
   */
  | {
      readonly kind: 'extreme';
      readonly pick: 'greater' | 'lesser';
      readonly of: readonly Amount[];
    }
  /**
   * "The difference between that creature's power and its toughness" (Jaws of Defeat, CR 107.1, 608.2c): the larger of the two amounts less the smaller, so never below 0. The
   * words are the same for either order, so an amount that is smaller than the other one still gives the positive gap.
   */
  | { readonly kind: 'difference'; readonly of: readonly [Amount, Amount] }
  /**
   * "The number of cards in defending player's hand minus the number of cards in your hand" (Mr. Foxglove, CR 107.1b, 608.2c): the first amount less the second, each read as the
   * instruction runs, a negative result counting as 0 (CR 107.1b). The `minus` of an amount, not a whole number. Not for a static ability's power or toughness.
   */
  | { readonly kind: 'subtract'; readonly of: readonly [Amount, Amount] }
  /**
   * What an earlier instruction of this same resolution did (D-131), as `lifeLostThisWay` does for life: "for each
   * creature sacrificed this way" (`sacrificed`: the permanents the earlier `sacrifice` effects made their
   * controllers sacrifice), "for each creature destroyed this way" (`destroyed`: the permanents an earlier
   * `destroy` effect destroyed, indestructible or regenerated ones not counted; `destroyedValue`: their mana values added) and "for each opponent who drew a
   * card this way" (`playersDrew`: the players who drew at least one card in an earlier `draw` effect) and, D-139, "gets +X/+0
   * where X is the number of Myr tapped this way" (`tapped`: the permanents an earlier `tap` effect tapped). Counted over
   * the whole resolution so far; valid only after an effect of that kind in the same sequence.
   */
  | { readonly kind: 'thisWay'; readonly what: ThisWayKind }
  /**
   * "That much" for the damage that caused a trigger (D-133, CR 120.3): the amount of damage the source dealt in the
   * event of a `dealtDamage` or `dealsCombatDamage` trigger ("you gain that much life", "that player loses that much
   * life"). Valid only in the effect of a triggered ability with one of those triggers.
   */
  | { readonly kind: 'triggerDamage' }
  /** Number of targets chosen for the spell that caused a cast trigger (D-574). */
  | { readonly kind: 'triggerTargetCount' }
  /**
   * "Put X +1/+1 counters on this creature" in a "whenever you cast a spell with {X} in its mana cost" ability (Quandrix Unlimited deck, group E, CR 107.3, 601.2b, 113.7a): the X announced for
   * the spell that caused the trigger (its `triggerSubject`), read as the spell is on the stack or as it last was; 0 for a spell that has no X. Valid only in a trigger about a spell
   * being cast (`castSpell` without `self`).
   */
  | { readonly kind: 'triggerSpellX' }
  /**
   * "When you cycle this card, create an X/X ... token" (Shark Typhoon, CR 702.29a, 702.29c, 107.3): the X announced for the cycling cost that made this trigger (0 when the cost has no X).
   * Valid only in a `cycled` trigger.
   */
  | { readonly kind: 'triggerCycleX' }
  /**
   * "Whenever one or more Sphinxes you control attack, each player mills that many cards" (issue 81, The Ur-Sphinx, CR 508.1, 603.2): the number of creatures of the declaration the
   * `attackBatch` trigger's filter names, read as the attack is declared. Valid only in the effect of an `attackBatch` trigger.
   */
  | { readonly kind: 'triggerAttackerCount' }
  /**
   * "You create a Treasure token for each opponent dealt damage" (Malcolm, CR 603.2c, 120.2): the number of different opponents of the controller that the sources of a `damageBatch`
   * trigger with `to: 'opponents'` dealt damage to in the event. Valid only in the effect of such a trigger.
   */
  | { readonly kind: 'triggerDamagedPlayerCount' }
  /**
   * "Each opponent loses 1 life for each card type among those cards" (Polluted Cistern, CR 205.2a, 603.2c, 608.2c): the number of card types (artifact, battle, creature, enchantment,
   * instant, kindred, land, planeswalker, sorcery) the cards that caused the trigger have between them, each counted once however many have it; supertypes and subtypes are no card type.
   * "Those cards" are the cards of the batch (`triggerCards`: the cards put into the graveyard together by a `putIntoGraveyard` trigger with `batch`), as they are now or as they last were.
   * Valid only in the effect of a triggered ability with such a trigger.
   */
  | { readonly kind: 'cardTypesAmongTriggerCards' }
  /**
   * "For each opponent who has more life / cards in hand / creatures than you" (D-131): the number of opponents still
   * in the game whose `stat` is greater than the controller's, now.
   */
  | {
      readonly kind: 'opponentsWithMore';
      readonly stat: PlayerStat;
      /** D-626 (issue 160, "for each opponent who controls fewer creatures than you"): the opponents whose `stat` is less than the controller's. */
      readonly fewer?: true;
    }
  /**
   * "If that player has more cards in hand than you, draw cards equal to the difference" (Slithermuse; CR 608.2c, 119.1, 402.1): how much the player a `choosePlayer` before it in the same
   * resolution chose has more of `stat` than the controller, now: the difference when it is positive, 0 when the chosen player has no more or nobody was chosen. As the whole amount of a
   * condition (`amountIs` at least 1) it is "has more ... than you".
   */
  | { readonly kind: 'chosenPlayerLead'; readonly stat: PlayerStat }
  /**
   * "Searches their library for a number of basic land cards less than or equal to the difference" (Scholarship Sponsor; CR 608.2c, 102.1): how much more of `stat` the player who has the
   * most of it has than the controller, now (0 for the player who has the most). In a `search` `maxAmount` it is read for each searching player, as that player.
   */
  | { readonly kind: 'statGapToMost'; readonly stat: PlayerStat }
  /**
   * "The number of opponents you have" (CR 102.2, 102.3): the opponents of the controller still in the game, now. Not for a static ability's power or toughness.
   */
  | { readonly kind: 'opponentCount' }
  /**
   * "The amount of damage dealt to this creature this turn by sources they controlled" (Grothama, All-Devouring; CR 120.3, 608.2h, 603.10a): the damage the permanent the ability
   * belongs to has been dealt this turn, after prevention, combat or not, by sources the controller of the effect controlled as each dealt its damage (`by: 'you'`; in a `forEachPlayer`
   * with `runsAs: 'each'` that is each player in turn). The permanent is the object it was on the battlefield: once it has left, what it was dealt before it left is still read
   * (a leaves-the-battlefield ability looks back in time), and a permanent that came back is a new object that was dealt none of it (CR 400.7). Only in an ability of a permanent.
   */
  | { readonly kind: 'damageToThisThisTurn'; readonly by: 'you' }
  /**
   * "Each opponent you attacked this combat" (CR 702.121a Melee, 508.6; Tifa, Martial Artist): how many of the controller's opponents still in the game were attacked, as players,
   * by the controller's creatures in the combat phase in progress (`GameState.combatAttacks`: a creature attacking a planeswalker or a battle attacks that permanent, not its controller),
   * each opponent once however many creatures attacked them. 0 outside a combat phase of the controller. Not for a static ability's power or toughness.
   */
  | { readonly kind: 'opponentsAttackedThisCombat' }
  /**
   * "That much" after cards were put somewhere (Valakut Exploration, CR 608.2c): the number of objects `moved` names, the cards the instruction before it moved
   * (`moveToZone`, `exile`, `exileTop`), counted as the amount is read. 0 when it moved nothing. Not for a static ability.
   */
  | {
      readonly kind: 'movedCount';
      /**
       * "For each card of the chosen color exiled this way" (Oona, Queen of the Fae, CR 608.2c, 105.1): only the objects `moved` names that this filter matches, each as it is now (a
       * card that was exiled keeps its colors). The filter names no zone and no controller; `chosenColor` reads the color a `chooseColor` of the same resolution chose.
       */
      readonly filter?: ObjectFilter;
    }
  /**
   * "For each of those cards that are still exiled" (D-151): the cards the effect before this one in the sequence that created the delayed trigger
   * exiled (`moved`), counted when the delayed trigger resolves: those that are still in exile, as the same objects (a card that left exile
   * is a new object, CR 400.7, and is not counted). Valid only in the effect of a `delayedTrigger` that follows an effect that put cards in
   * exile (`exileTop`) in the same sequence; the engine writes the cards into the trigger as it is created (`cardsStillExiled`).
   */
  | { readonly kind: 'exiledStillThere' }
  /** The engine's own form of `exiledStillThere` once the delayed trigger has its cards (D-151): the number of `objects` still in exile. Never in a card. */
  | { readonly kind: 'cardsStillExiled'; readonly objects: readonly ObjectId[] }
  /**
   * "The number of profit votes" (CR 701.38a, D-194): how many players voted for `option` in the latest `vote` effect of this same resolution, which
   * has run before this amount is read ("twice the number of profit votes" is a `multiple` of it). `option` is one of the options of that `vote`
   * (the words of the card, as it wrote them). 0 when nobody voted for it. Valid only after a `vote` effect in the same sequence that offers `option`.
   */
  | { readonly kind: 'votesFor'; readonly option: string }
  /**
   * "Each player draws a card for each vote they received" (CR 701.38a, 701.38b, Círdan the Shipwright): the number of votes of the latest vote of this resolution (or, in a `votingFinished`
   * trigger, of the vote that finished) that were for the player who is "you" where the amount is read (the controller, or each player in a `forEachPlayer` that runs as each). Valid
   * only after a `voteFor` of players in the same sequence, or in a `votingFinished` ability.
   */
  | { readonly kind: 'votesReceived' }
  /**
   * "Put that many stun counters on it" (CR 701.38b, Trap the Trespassers): the number of votes for the object `of` names (a permanent, usually `eachObject`) in the latest vote of this
   * resolution. Valid only after a `voteFor` of objects in the same sequence.
   */
  | { readonly kind: 'votesForObject'; readonly of: ObjectRef }
  /**
   * "For each card you've drawn this turn" (CR 121.1, 608.2h; D-450, the Feather deck's Fists of Flame): the number of cards the controller of the spell or
   * ability has drawn this turn (`SeatState.cardsDrawnThisTurn`), counted as the instruction runs, so a card drawn by an earlier instruction of the same
   * resolution counts. A draw that was replaced (the commander going to the command zone instead, CR 903.9b) is not a card drawn. Not valid in a static
   * ability, a trigger's subject or a characteristic-defining ability: nothing refreshes a layer effect when a card is drawn.
   */
  | { readonly kind: 'cardsDrawnThisTurn' }
  /**
   * "For each creature that attacked this turn" (Rowdy Research; CR 508.1, 601.2f): the number of different creatures that were declared as attackers this turn by any player, in any combat
   * phase (a creature that attacked twice counts once; one put onto the battlefield attacking was never declared, CR 508.4; one that has since left the battlefield still counts), read from
   * `TurnLog.attackedWith`. Read as the amount is evaluated (a cost reduction reads it as the cost is determined). Not for a static ability's power or toughness.
   */
  | { readonly kind: 'creaturesAttackedThisTurn' }
  /**
   * "For each {E} you've paid or lost this turn" (Blaster Hulk, Izzet Generatorium; CR 107.14, 601.2f): the energy counters the controller of the spell or ability (the caster, for a
   * cost reduction) paid or otherwise lost this turn, on any player's turn (`TurnLog.energyPaidOrLost`): a cost paid with {E}, a "you may pay {E}" and counters an effect removes all
   * count. Read as the amount is evaluated (a cost reduction reads it as the cost is determined, so no energy paid while casting the spell counts). Not for a static ability's power or
   * toughness.
   */
  | { readonly kind: 'energyPaidOrLostThisTurn' }
  /**
   * "The number of experience counters you have" (CR 122.1, Meren of Clan Nel Toth): the experience counters the controller of the spell or ability has now
   * (`SeatState.experience`, 0 when they have none), read as the instruction runs. A state amount, so valid wherever an amount is; a static ability is not refreshed when
   * the number changes (`validateCard` refuses it there).
   */
  | { readonly kind: 'experienceCounters' }
  /**
   * "Where X is the amount of {E} you have" (CR 107.14, 122.1, Razorfield Ripper): the energy counters the controller of the spell or ability has now (`SeatState.energy`, 0 when
   * they have none), read as the instruction runs (the ruling: once, as the ability resolves). Valid wherever an amount of an effect is; not in a static ability.
   */
  | { readonly kind: 'energyCounters' }
  /**
   * "Where X is that excess damage" after "if that creature was dealt excess damage this turn" (CR 120.10, Overclocked Electromancer): the excess damage the creature the combat damage
   * of a `dealsCombatDamage` trigger with `to: 'creature'` was dealt to has been dealt this turn (`TurnLog.excessDamage`, by the id it had as it was dealt the damage, so it is read
   * once it died, CR 400.7). Read as the instruction runs. Only in such a trigger.
   */
  | { readonly kind: 'damagedExcessThisTurn' }
  /**
   * "The number of creatures in your party" (CR 700.8, 700.8a, 700.8b; Archpriest of Iona, Malakir Blood-Priest): how many creatures are in the party of the controller of the spell or
   * ability (up to one Cleric, one Rogue, one Warrior and one Wizard among the creatures they control, a creature with several of the types filling one slot and the most creatures
   * counting), 0 to 4, read from the types the creatures have as the instruction runs. "You have a full party" (CR 700.8c) is `amountIs` of this equal to 4. A state amount, so valid wherever an
   * amount is; as the amount of a characteristic-defining ability it is read through layers 1 and 4 like a count (`DefinedPtAmount`).
   */
  | { readonly kind: 'partySize' }
  /**
   * "One plus the number of instant and sorcery spells you've cast this turn" (Prismari deck, group 1, CR 601.2i, 707.10): how many spells the controller of the spell or ability
   * has cast this turn (`TurnLog.castSpells`: a spell counts once it is on the stack with its costs paid, whether or not it resolved or was countered; a copy is not cast, and an
   * opponent's spell is not the controller's), read as the instruction runs. `ofTypes`: only the spells that have at least one of those card types, as they were cast; left out,
   * every spell counts. Not valid in a static ability: nothing refreshes a layer effect when a spell is cast.
   */
  | {
      readonly kind: 'spellsCastThisTurn';
      readonly ofTypes?: readonly CardType[];
      /**
       * "For each other instant and sorcery spell you've cast this turn" (Lock and Load, issue 121): the spell that is resolving is not counted (it is the source of the instruction, and a
       * copy of a spell, which is not cast, CR 707.10, has none to leave out). Only on an instant or sorcery spell's own text; the other spells are counted by their object.
       */
      readonly otherThanThis?: true;
    }
  /**
   * "The greatest mana value among instant and sorcery spells you've cast this turn" (Prismari deck, group 2, D-646, CR 202.3, 202.3e, 601.2i, 707.10): the largest mana value
   * of the spells the controller of the spell or ability has cast this turn, each as it was cast (`TurnLog.castSpells`: an {X} counts as the number announced, as it does for a
   * spell on the stack, CR 202.3e; a copy is not cast, CR 707.10, and an opponent's spell is not the controller's), read as the instruction runs. `ofTypes`: only the spells that
   * have at least one of those card types, as they were cast; left out, every spell counts. 0 when none was cast. Not valid in a static ability: nothing refreshes a layer
   * effect when a spell is cast.
   */
  | { readonly kind: 'greatestManaValueCast'; readonly ofTypes?: readonly CardType[] }
  /**
   * "Create X tapped 2/2 black Zombie Druid creature tokens, where X is the number of cards that were put into your graveyard from your hand or library this turn" (issue 102, Welcome the
   * Dead; CR 404.1, 400.3, 603.2): how many cards the controller of the spell or ability owns that went to a graveyard this turn from one of these zones (`TurnLog.graveyardEntries`: a
   * card that was put there from the zone, whether or not it is still there; a token is not a card), read as the instruction runs. Not valid in a static ability: nothing refreshes a
   * layer effect when a card is put into a graveyard.
   */
  | {
      readonly kind: 'cardsToGraveyardThisTurn';
      readonly from: readonly ('hand' | 'library')[];
    }
  /**
   * "For each creature sacrificed this way" (CR 118.8, 701.21a, 707.10, D-491, Plumb the Forbidden): the number of permanents sacrificed to pay the additional cost of the
   * spell the effect belongs to (the spell is the source of its own "When you cast this spell" ability, or of its own text), read from the spell on the stack or from its last-known
   * information once it has left (CR 113.7a). 0 when none was. Only in the abilities of a spell that name `castSpell` with `self` and in its own text, of a face whose additional
   * cost sacrifices any number of permanents (`validateCard`).
   * D-584 (CR 602.2b, 701.21a): also the number of permanents sacrificed to pay the cost of the activated ability the effect belongs to ("Sacrifice one or more artifacts: ... for each
   * artifact sacrificed this way"), read from the resolving ability (`ResolutionContext.costSacrificed`); only in the effect of an activated ability whose cost sacrifices any number
   * of permanents (`Cost` `sacrifice` with `anyNumber` and `atLeastOne`).
   */
  | { readonly kind: 'sacrificedAsCost' }
  /** "For each card exiled this way" as an additional spell cost: the chosen cards for the cast, read at CR 601.2f. */
  | { readonly kind: 'exiledAsCost' }
  /**
   * "Exile each creature and planeswalker with mana value less than the revealed card's mana value" (Calamity of the Titans), "... its power is less than or equal to the revealed card's
   * power" (Titan's Presence; CR 608.2h, 113.7a): the mana value or power the card revealed for the additional cost of the spell (`Cost` `behold` with `handOnly`) had as it was revealed, read
   * as the spell resolves, so the card need not still be in the hand. 0 when nothing was revealed (the power of a card with none is 0). Only in the text of a spell whose face lists such a cost.
   */
  | { readonly kind: 'revealedCard'; readonly stat: 'manaValue' | 'power' }
  /**
   * "Put charge counters equal to its power on this permanent" (CR 702.184a, Station): the power the creature tapped to pay the cost of the activated ability had as it was
   * tapped (CR 608.2h, 113.7a: the ability resolves later, and the creature may have changed or be gone), added up when the cost taps more than one. Only in the effect of an
   * activated ability whose cost is `tapPermanents` (`validateCard`); 0 for any other.
   */
  | { readonly kind: 'tappedAsCostPower' }
  /**
   * "Put X +1/+1 counters on it, where X is the number of charge counters removed this way" (Geometric Nexus; CR 602.2b, 608.2h, 122.1): the number of counters the `removeAllCounters`
   * cost of the activated ability that is resolving took off its source, counted as they were removed (the ability resolves later, and the source may have changed or be gone). Only in
   * the effect of an activated ability whose cost is a `removeAllCounters` (`validateCard`).
   */
  | { readonly kind: 'countersRemovedAsCost' };

/** What a `thisWay` amount counts (D-131). */
export type ThisWayKind =
  | 'sacrificed'
  | 'sacrificedOwn'
  | 'destroyed'
  // D-230: "for each nontoken creature you controlled that was destroyed this way" (Ceaseless Conflict): the creatures the controller of the effect controlled as they were destroyed.
  | 'destroyedOwnNontoken'
  // CR 701.8, 608.2h (Blood Money): "for each nontoken creature destroyed this way": the nontoken creatures a `destroy` destroyed, whoever controlled them.
  | 'destroyedNontokenCreatures'
  // CR 202.3, 608.2h: "the total mana value of permanents destroyed this way" (Convert to Slime): the mana values the permanents a `destroy` destroyed had on the battlefield, added.
  | 'destroyedValue'
  // D-231: "When one or more nonland cards are exiled this way, put that many +1/+1 counters" (Augusta): the nonland cards `exileOwnGraveyardCard` exiled (CR 603.12).
  | 'exiledNonland'
  // Mass Polymorph (CR 608.2c): "that many creature cards", the creatures an earlier `exile` effect of this resolution exiled from the battlefield, tokens included.
  | 'exiledCreatures'
  // Grey Host Reinforcements (CR 608.2c, 404.1): "the number of creature cards exiled this way": the creature cards (never tokens) an `exile` effect of this resolution exiled, from a graveyard or anywhere else.
  | 'exiledCreatureCards'
  // Occult Epiphany (CR 205.2a, 608.2c): "for each card type among cards discarded this way": how many different card types the cards `discard` effects discarded have.
  | 'discardedTypeCount'
  | 'playersDrew'
  // Communal Brewing (CR 121.1, 608.2c): "for each card drawn this way": the cards the `draw` effects of this resolution really drew, whoever drew them (a card a replacement drew instead of is not counted).
  | 'cardsDrawn'
  // Audacious Reshapers (CR 701.20a, 608.2c): "damage equal to the number of cards revealed this way": the cards the `revealUntil` effects of this resolution revealed, the card found included.
  | 'cardsRevealed'
  | 'tapped'
  | 'discarded'
  // D-210: "the total mana value of those cards" milled this way, and "if a creature card (a noncreature card) was discarded this way".
  | 'milledValue'
  // Dread Summons (CR 701.17a): "for each creature card put into a graveyard this way": the creature cards the `mill` effects of this resolution milled, whoever's they are.
  | 'milledCreature'
  // Dune Chanter (CR 701.17a, 608.2c): "for each land card milled this way": the land cards the `mill` effects of this resolution milled, whoever's they are.
  | 'milledLand'
  // CR 701.9, 701.21, 608.2c (Eumidian Wastewaker): "for each land card put into a graveyard this way": the land cards (never tokens) that `discard` and `sacrifice` effects of this resolution put into a graveyard.
  | 'landCardsToGraveyard'
  | 'discardedCreature'
  | 'discardedNoncreature'
  // Federation Fleet deck, group D (CR 608.2c, 603.12): "When you discard a nonland card this way": the nonland cards `discard` effects discarded.
  | 'discardedNonland'
  // CR 202.3, 608.2c (Summon: Kujata): "that card's mana value": the total mana value of the cards `discard` effects discarded.
  | 'discardedValue'
  // Federation Fleet deck, group D (CR 122.6, 608.2c): "If you put two or more +1/+1 counters on creatures this way": the counters `addCounters` effects of this resolution put on objects.
  | 'countersPut'
  // D-358: "If you discarded an instant or sorcery card this way" (Vohar, Vodalian Desecrator): the instant and sorcery cards `discard` effects discarded.
  | 'discardedInstantOrSorcery'
  // Issue 279 (Windfall): "the greatest number of cards a player discarded this way": the most cards one player discarded to the `discard` effects of this resolution (CR 608.2c).
  | 'discardedMost'
  // Lorehold group 1: "If you search your library this way, shuffle." (CR 701.23): the `search` instructions of this resolution the player went through with (a "may" search they accepted).
  | 'searched'
  // Tempt with Bunnies (CR 101.4, 608.2d): "For each opponent who does": the players who accepted the offer of a `playersMay` effect of this resolution.
  | 'playersAccepted'
  // Nexus Mentality: "Draw a card for each counter removed this way": the counters the `removeAllCounters` effects of this resolution took off (CR 122.1, 608.2c).
  | 'countersRemoved'
  // Issue 159 (Enter the God-Eternals): "you gain life equal to the damage dealt this way": the damage the `dealDamage` effects of this resolution dealt (what was prevented is not counted, CR 615.6).
  | 'damageDealt'
  // Issue 144 (CR 120.10, 608.2c): "the amount of excess damage dealt to that creature this way": the damage the `dealDamage` effects of this resolution dealt to creatures
  // (and planeswalkers) beyond lethal damage (beyond the loyalty, for a planeswalker), read as each was dealt.
  | 'excessDamageDealt'
  // Oversimplify: "the total power of creatures they controlled that were exiled this way": read only by an `addCounters` with `perController`, as the total power of the creatures that
  // player controlled (as they were just before they left, CR 608.2h) that the `exile` effects of this resolution really exiled.
  | 'exiledPowerOwn'
  // Deadly Tempest (CR 608.2c, 608.2h): "each player loses life equal to the number of creatures they controlled that were destroyed this way": the whole amount of a `loseLife`, read for
  // each player it affects as the number of creatures that player controlled (as they were just before they died) that the `destroy` effects of this resolution destroyed.
  | 'destroyedCreaturesOfAffected'
  // Revival Experiment (CR 608.2c): "You lose 3 life for each card returned this way": the cards a `moveToZone` of a `choose` selector put from a graveyard onto the battlefield in this resolution.
  | 'returned'
  // Disorienting Choice (CR 608.2c, 400.7): "the chosen permanents ... still on the battlefield": the permanents a `controllersMayExile` effect of this resolution named that are, as this is read, still on the
  // battlefield as the same objects (one that was exiled, or left any other way, is a new object and is not counted).
  | 'chosenStillOnBattlefield'
  // Havoc Eater (CR 701.15a, 701.15d, 608.2c): "the total power of creatures goaded this way": the power, as each was goaded, of the creatures the `goad` effects of this resolution goaded
  // (one the same player had goaded already is not goaded again, so it is not counted).
  | 'goadedPower';

/**
 * A designation a player can have (CR 725.1, D-131): the monarch (one player at most, `GameState.monarch`) and the city's blessing (CR 702.131c, D-264:
 * any number of players, `SeatState.citysBlessing`) and the initiative (CR 726.1, one player at most, `GameState.initiative`).
 */
export type Designation = 'monarch' | 'citysBlessing' | 'initiative';

/**
 * A dungeon card a player can venture into (CR 309, 701.49): Undercity, the one that "venture into Undercity" and the initiative name (CR 701.49d, 726.2), and the three dungeons of
 * Adventures in the Forgotten Realms, among which "venture into the dungeon" chooses (CR 701.49a). The cards are data (`rules/dungeon-data.ts`).
 */
export type DungeonId =
  | 'undercity'
  | 'lostMineOfPhandelver'
  | 'dungeonOfTheMadMage'
  | 'tombOfAnnihilation';

/** The rooms of Undercity (CR 309.4), by name: Secret Entrance is the topmost, Throne of the Dead Three the bottommost (`rules/dungeon-data.ts`). */
export type UndercityRoom =
  | 'secretEntrance'
  | 'forge'
  | 'lostWell'
  | 'trap'
  | 'arena'
  | 'stash'
  | 'archives'
  | 'catacombs'
  | 'throneOfTheDeadThree';

/** The rooms of Lost Mine of Phandelver (CR 309.4): Cave Entrance is the topmost, Temple of Dumathoin the bottommost. */
export type LostMineRoom =
  | 'caveEntrance'
  | 'goblinLair'
  | 'mineTunnels'
  | 'storeroom'
  | 'darkPool'
  | 'fungiCavern'
  | 'templeOfDumathoin';

/** The rooms of Dungeon of the Mad Mage (CR 309.4): Yawning Portal is the topmost, Mad Wizard's Lair the bottommost. */
export type MadMageRoom =
  | 'yawningPortal'
  | 'dungeonLevel'
  | 'goblinBazaar'
  | 'twistedCaverns'
  | 'lostLevel'
  | 'runestoneCaverns'
  | 'muiralsGraveyard'
  | 'deepMines'
  | 'madWizardsLair';

/** The rooms of Tomb of Annihilation (CR 309.4): Trapped Entry is the topmost, Cradle of the Death God the bottommost. */
export type TombRoom =
  | 'trappedEntry'
  | 'veilsOfFear'
  | 'sandfallCell'
  | 'oubliette'
  | 'cradleOfTheDeathGod';

/** The rooms of each dungeon, by its id. */
export interface DungeonRooms {
  readonly undercity: UndercityRoom;
  readonly lostMineOfPhandelver: LostMineRoom;
  readonly dungeonOfTheMadMage: MadMageRoom;
  readonly tombOfAnnihilation: TombRoom;
}

/** A room of any dungeon (the keys are distinct across the dungeons). */
export type DungeonRoom = DungeonRooms[DungeonId];

/** The key of the inherent ability that stands for a room ability (CR 309.4c): the dungeon's id and the room's. */
export type RoomAbilityKey = { [D in DungeonId]: `${D}:${DungeonRooms[D]}` }[DungeonId];

/** What two players are compared by in "has more [life | cards in hand | creatures] than you" (D-131). */
export type PlayerStat = 'life' | 'cardsInHand' | 'creatures' | 'lands';

/** The `countOf` amount alone: the only counted shape a static ability or a characteristic-defining ability reads. */
export type CountAmount = Extract<Amount, { readonly kind: 'countOf' }>;

/** The `manaSpent` amount alone (D-183): what a replacement effect of a group of permanents may count besides objects. */
export type ManaSpentAmount = Extract<Amount, { readonly kind: 'manaSpent' }>;

/**
 * An amount that is added to power or toughness, or that sets one (D-109, D-115): any `Amount`, or a
 * multiple of one. "-X/-X" is `{ kind: 'times', factor: -1, of: { kind: 'x' } }`, "+X/+0" has `{ kind:
 * 'x' }` for power and 0 for toughness, "+1/+1 for each artifact you control" has `{ kind: 'countOf', ...
 * }` for both and "-2/-2 for each ..." has a `times` with factor -2. A plain number stays a number.
 * `times` is not an `Amount`: a count of cards or of life is never negative, and `validateCard` refuses
 * it everywhere but in a power or toughness.
 *
 * In the effect of a spell or ability it is worked out once, as the effect resolves, and stays (CR 611.2c,
 * 608.2h): `x` is the X of the resolving spell or ability. In a static ability it is worked out every
 * time the permanent's characteristics are (CR 611.3a), so it follows the board.
 */
export type PtAmount =
  | Amount
  | {
      readonly kind: 'times';
      /** A whole number other than 0: negative for "-1/-1 for each ...". */
      readonly factor: number;
      readonly of: Amount;
    }
  /**
   * "Double the power and toughness of each creature you control" (D-145, CR 701.10a, 701.10b): the power or toughness the creature the
   * effect affects has as the spell or ability resolves, each creature its own, signed (a creature with a negative power is "doubled"
   * by getting that much more of it, CR 701.10c). `power: { kind: 'affected', stat: 'power' }` with `toughness: { kind: 'affected', stat:
   * 'toughness' }` is "double its power and toughness"; either alone doubles only that. Only in the amounts of a `modifyPt` effect; it
   * makes one continuous effect for each creature affected, all read from the game before any of them applies.
   */
  | { readonly kind: 'affected'; readonly stat: 'power' | 'toughness' };

/**
 * What a static ability may add to power or toughness (D-115): a number, a count of objects, or a
 * multiple of one. It never reads another object's power or toughness, an X or a spell's kicks, which
 * keeps layer 7 free of loops (CR 613.8): `validateCard` refuses the rest.
 */
export type StaticPtAmount =
  | number
  /** "The greatest mana value among your commanders" (D-145): see the `Amount` of that name. */
  | { readonly kind: 'commanderManaValue' }
  /** "For each time you've cast your commander from the command zone this game" (D-229): see the `Amount` of that name. */
  | { readonly kind: 'commanderCasts' }
  /**
   * "The number of colors among permanents you control" (CR 105.2, D-179): how many of the five colors at least one permanent the filter
   * matches has (a color counts once however many have it, colorless is no color), read through the layers 1, 4 and 5 like a count (`typeViewOf`).
   * `filter` names no zone but the battlefield, and reads no power, toughness, keyword, combat or source power (as a `countOf` here).
   */
  | { readonly kind: 'colorsAmong'; readonly filter: ObjectFilter }
  /**
   * "The greatest power among creature cards in your graveyard" (CR 613.4c, 208.2, 604.3): the largest power the cards the filter matches have, a static ability's +X/+0.
   * `filter` names a zone other than the battlefield and the stack (the cards of a graveyard), reads no power, toughness, keyword, combat or source power, and the power read
   * is the one printed on the card (the value a characteristic-defining ability gives it, CR 604.3, for a `*`), never a layer 7 result: that keeps layer 7 free of loops
   * (CR 613.8). Plain (+X/+X) only; no card matched is 0.
   */
  | { readonly kind: 'greatestPowerAmong'; readonly filter: ObjectFilter }
  /**
   * "Each creature you control gets +1/+0 for each time it has attacked this turn" (D-187, CR 508.1): how many times the creature this static ability
   * affects was declared as an attacker this turn (a creature that attacks in two combat phases counts twice), read from the turn log (`TurnLog.attacked`).
   * Plain (+N/+N) only, in a `modifyPt` whose subject is a group of permanents, so "it" is each of them; read for the permanent being looked at.
   */
  | { readonly kind: 'timesAttacked' }
  /**
   * "Omnath gets +1/+1 for each unspent mana you have" (issue 81, CR 106.4, 613.4c): the number of mana in the pool of the controller of the ability, read each time the characteristics
   * are worked out. Plain (+N/+N) only, in a `modifyPt` of the permanent itself.
   */
  | { readonly kind: 'unspentMana' }
  /**
   * "Creatures you control get +X/+X, where X is the number of cards you've drawn this turn" (issue 128, Knowledge Is Power; CR 121.1, 613.4c, 611.3a): the cards the controller of the
   * ability has drawn so far this turn (`SeatState.cardsDrawnThisTurn`), read each time the characteristics are worked out. Plain (+N/+N) only, in a `modifyPt` of any subject.
   */
  | { readonly kind: 'cardsDrawnThisTurn' }
  /**
   * "Creatures you control get +1/+1 for each unity counter on this enchantment" (CR 122.1, 613.4c, 611.3a): the counters of the kind `counter` on the permanent that has the
   * static ability (not on the permanent it affects), read each time the characteristics are worked out. Left out ("Equipped creature gets +1/+1 for each counter on this Equipment",
   * Gavel of the Righteous): the counters of every kind on it added together. Plain (+N/+N) only, in a `modifyPt` of any subject.
   */
  | { readonly kind: 'countersOnSource'; readonly counter?: string }
  /**
   * "Anya gets +3/+3 for each opponent whose life total is less than half their starting life total" (CR 119.1, 102.2, 903.7, 613.4c, 611.3a): the number of opponents of the controller of
   * the ability, still in the game, whose life total is below half the life total the players started with, times `factor` (a whole number, not 0; 1 when left out), read each time the
   * characteristics are worked out so it follows each change of life. Plain (+N/+N) only, in a `modifyPt`.
   */
  | { readonly kind: 'opponentsBelowHalfStartingLife'; readonly factor?: number }
  /**
   * "Rampant Frogantua gets +10/+10 for each player who has lost the game" (CR 104.3, 800.4a, 613.4c, 611.3a): the number of players, the controller included, who have lost the game
   * (`SeatState.hasLost`), times `factor` (a whole number, not 0; 1 when left out), read each time the characteristics are worked out. Plain (+N/+N) only, in a `modifyPt`.
   */
  | { readonly kind: 'playersLost'; readonly factor?: number }
  | CountAmount
  | { readonly kind: 'times'; readonly factor: number; readonly of: CountAmount }
  | { readonly kind: 'sum'; readonly of: readonly (CountAmount | StaticPtSumPart)[] };

/**
 * A part of a characteristic-defining ability's sum besides a count (CR 604.3, 208.2a): a whole number ("1 plus the number of ..." for a printed `1+*`) or the number of card types among
 * cards in a zone other than the battlefield ("the number of card types among cards in your opponents' graveyards"); a plain "+N/+N" sum reads counts only (`validateCard`).
 */
export type StaticPtSumPart = number | Extract<Amount, { readonly kind: 'cardTypesAmong' }>;

/** What a characteristic-defining ability sets a power or toughness to: a count, or a multiple of one (CR 604.3). */
export type DefinedPtAmount =
  | CountAmount
  | Extract<Amount, { readonly kind: 'cardTypesAmong' }>
  | Extract<Amount, { readonly kind: 'devotion' }>
  /** "~'s power is equal to the number of creatures in your party" (CR 700.8, 604.3): the party size of the controller of the object, read through layers 1 and 4. */
  | { readonly kind: 'partySize' }
  /**
   * "~'s power and toughness are each equal to your life total" (issue 145, CR 604.3, 119.1): the life total of the controller of the object (its owner outside the battlefield
   * and the stack), read each time the characteristics are worked out. Only `you`; a life total below 0 is 0 (CR 208.1: a negative power or toughness is 0 for state-based
   * actions, and a characteristic-defining ability sets the number as it is).
   */
  | { readonly kind: 'lifeTotalOf'; readonly player: { readonly kind: 'you' } }
  /**
   * "~'s power is equal to the number of +1/+1 counters on lands you control" (Toph, the Blind Bandit; CR 122.1, 604.3, 208.2a): the counters of the kind `counter` (every kind when it is
   * left out) on the battlefield permanents `filter` matches, added together, read each time the characteristics are worked out. The filter reads no power, toughness, combat, source power
   * or keyword, and the permanents it matches are those after layers 1, 4 and 5 (counters belong to no layer, CR 613.8, so the count cannot loop). A characteristic-defining ability only.
   */
  | { readonly kind: 'countersAmong'; readonly filter: ObjectFilter; readonly counter?: string }
  | { readonly kind: 'times'; readonly factor: number; readonly of: CountAmount }
  | { readonly kind: 'sum'; readonly of: readonly (CountAmount | StaticPtSumPart)[] };

// ---- Filters and selectors

/**
 * Who controls a permanent: `you` (the controller of the ability), `opponent`, `any`, and (D-151) `triggerPlayer`: "that opponent", the player the
 * event that triggered the ability is about ("Destroy target artifact that opponent controls"); only in a triggered ability whose event is about a
 * player, as the selector `triggerPlayer` is. And (D-151) `defendingPlayer`: "target creature defending player controls" (CR 508.5): controlled by the player the
 * source of the ability, an attacking creature, is attacking; only in an ability of a creature that attacks. And `monarch` (CR 725.1, "creatures the monarch controls"): controlled by
 * the player who is the monarch as the filter is read (nothing matches when there is none); only as the `blockers` of a `cantBeBlockedBy` or of a `restrict`, where it is read as blockers are declared.
 */
export type ControllerFilter =
  | 'you'
  | 'opponent'
  | 'any'
  | 'triggerPlayer'
  | 'defendingPlayer'
  | 'monarch'
  // CR 607.2d ("the chosen player's graveyard", Sewer Nemesis): the player the permanent with the ability chose as it entered (`asEntersChoose` of `player`), or, in an `objectMatches` of an ability the permanent itself carries (Stalking Leonin), the player it chose secretly (`GameObject.secretChoice`); with no choice nothing matches.
  | 'chosenPlayer'
  // CR 508.6, 603.2c (Karazikar, the Eye Tyrant): "target creature that player controls" after "whenever you attack a player": controlled by the one player this occurrence of
  // the trigger attacked (the selector `triggerAttackedPlayer`), not the attacking player; nothing matches once that player has left the game. Valid where that selector is.
  | 'triggerAttackedPlayer';

/**
 * A comparison with a whole number (D-111): "power 4 or greater" is `{ cmp: 'atLeast', value: 4 }`,
 * "mana value 3 or less" `{ cmp: 'atMost', value: 3 }`, "mana value 2" `{ cmp: 'equal', value: 2 }`.
 */
export interface NumberComparison {
  readonly cmp: 'atLeast' | 'atMost' | 'equal';
  readonly value: number;
}

/** Which objects an effect may affect. Every field is a conjunction; omitted fields match all. */
export interface ObjectFilter {
  readonly zone?: Zone;
  readonly types?: readonly CardType[];
  readonly notTypes?: readonly CardType[];
  readonly supertypes?: readonly Supertype[];
  /** "Nonbasic land", "nonlegendary creature" (D-135, CR 205.4): none of these supertypes. */
  readonly notSupertypes?: readonly Supertype[];
  readonly subtypes?: readonly Subtype[];
  /** "Non-Zombie creature" (D-133, CR 205.3d): none of these creature types (or other subtypes). */
  readonly notSubtypes?: readonly Subtype[];
  /**
   * "Outlaw creature", "outlaws you control", "outlaw card", "outlaw spell", "non-outlaw creature" (CR 700.12): `true` matches an object that has at least one of the Assassin,
   * Mercenary, Pirate, Rogue and Warlock creature types, `false` one that has none. Outlaw is no creature type, so it is no `subtypes` entry. Read from the object's types as it is now
   * (a permanent through layers 1, 4 and 5, a card as printed, a spell as it is on the stack), so it works in every zone.
   */
  readonly outlaw?: boolean;
  readonly colors?: readonly Color[];
  /** "Nonblack creature", "nonartifact, nonblack creature" (CR 105.2, 205.4): the object has none of these colors (a colorless object has none, CR 105.2c). */
  readonly notColors?: readonly Color[];
  /** "Colorless creature" (D-133, CR 105.2c): the object has no color. */
  readonly colorless?: true;
  /**
   * "Two or more colors", "exactly one color", "one or more colors" (D-139, CR 105.1, 105.2): the number of colors the object has,
   * compared with a whole number (CR 105.2a: monocolored is one color, CR 105.2b: multicolored is two or more; `equal` 0 is
   * colorless). Read from the colors the object has now (the same as `colors`).
   */
  readonly colorCount?: NumberComparison;
  /**
   * "With mana value X" (D-139, CR 202.3, 107.3a): the object's mana value is the X announced for the spell or activated ability the effect
   * belongs to (a `destroy each` or similar, `each` selector of an ability with an {X} in its cost). Refused where there is no X.
   */
  readonly manaValueX?: true;
  /**
   * "When you do, you may cast target instant or sorcery card with mana value X from a graveyard" after "you may pay {X}" (Halo Forager, CR 107.3f, 202.3, 603.12): the object's mana
   * value is the number the controller paid for the `payAnyAmount` that created the reflexive ability this filter is read in (`triggerDamage`, "that much"). Read in a target slot of
   * that reflexive ability; anywhere else there is no such number and the filter matches nothing.
   */
  readonly manaValueTriggerAmount?: true;
  /**
   * "Whose controller was dealt combat damage by this creature this turn" (D-139, CR 510.2, 120.2): the object's controller is a player who was
   * dealt combat damage this turn by the source of the ability (a creature, read by its id even if it has left). It reads the game: refused
   * in a static ability, as `attacking` is.
   */
  readonly controllerDealtDamageBySource?: true;
  /**
   * "Controlled by a player who was dealt combat damage by three or more Pirates this turn" (Ahoy Mateys deck, group 7, CR 510.2, 120.2a): the object's controller is a player who
   * was dealt combat damage this turn by at least `atLeast` different sources, each of which had all of these `subtypes` as it dealt the damage (read from the turn log, so a source that
   * has left still counts as it was; the same source dealing damage twice, as with double strike, counts once). Read where the filter is matched against the game (a target slot, an
   * `each` selector); refused in a static ability, as `enteredThisTurn` is.
   */
  readonly controllerDealtCombatDamageByAtLeast?: {
    readonly atLeast: number;
    readonly subtypes: readonly Subtype[];
  };
  /**
   * "That was put there from the battlefield this turn" (D-179, CR 700.4): the card is in a graveyard and was put into it from the battlefield
   * during this turn (a creature that died, an artifact that was destroyed; not a token, not a card discarded or milled). Read from the turn
   * log where the filter is matched against the game; refused in a static ability, as `attacking` is.
   */
  readonly putFromBattlefieldThisTurn?: true;
  /**
   * "That was discarded or put there from a library this turn" (Ahoy Mateys deck, Ghost of Ramirez DePietro; CR 701.9 discard, CR 701.17 mill, CR 404.1): the card is in a graveyard
   * and, during this turn, was put into it by being discarded or from a library (milled, or any other move from a library). A card put there from the battlefield or from the stack
   * is not. Read from the turn log where the filter is matched; refused in a static ability, as `putFromBattlefieldThisTurn` is.
   */
  readonly discardedOrFromLibraryThisTurn?: true;
  /**
   * "That was put there from their library this turn" (Captain N'ghathrod; CR 404.1, 701.17 mill, 400.3): the card is in a graveyard and was put into it, during this turn, from a library
   * (milled, or any other move from a library). A card that was discarded, or put there from the battlefield or the stack, is not. Read from the turn log where the filter is matched;
   * refused in a static ability, as `putFromBattlefieldThisTurn` is.
   */
  readonly putFromLibraryThisTurn?: true;
  /**
   * "Spells you cast from anywhere other than your hand" (CR 601.2a, 601.2f, D-235): the spell on the stack was cast from a zone other than the hand (the graveyard, exile, the command
   * zone, the library). Read from the spell itself as it is cast, so only a spell is matched; in a cost reduction (`costReduction.spells`) it is read as the cost is determined.
   */
  readonly notCastFromHand?: true;
  /**
   * "Whenever you cast an instant or sorcery spell with mana value 5 or greater from your hand" (Prismari deck, group 1, CR 601.2a, 601.2i): the spell on the stack was cast from its
   * caster's hand. Read from the spell itself as it is cast (the zone it came from), so only a spell is matched. Not with `notCastFromHand`.
   */
  readonly castFromHand?: true;
  /**
   * "Whenever a player casts a spell from a graveyard" (issue 102, River Kelpie, CR 601.2a, 601.2i): the spell on the stack was cast from a graveyard. Read from the spell itself as it is
   * cast (the zone it came from), so only a spell is matched. Not with `notCastFromHand` or `castFromHand`.
   */
  readonly castFromGraveyard?: true;
  /**
   * "Whenever you cast a spell from exile" (Exit from Exile deck, Faldorn, Nalfeshnee; CR 601.2a, 406.1): the spell on the stack was cast from exile. Read from the spell itself as it is
   * cast (the zone it came from), so only a spell is matched. Not with `notCastFromHand`, `castFromHand` or `castFromGraveyard`.
   */
  readonly castFromExile?: true;
  /**
   * "Spells you cast from your graveyard" (Emet-Selch of the Third Seat, CR 601.2a, 404.1, 108.3): the spell on the stack was cast from the caster's own graveyard, that is, from a
   * graveyard and the card is owned by its caster (a graveyard is its owner's). Read from the spell itself as it is cast (the zone it came from, `castFrom`), so only a spell is
   * matched; in a cost reduction (`costReduction.spells`) it is read as the cost is determined. Not with `notCastFromHand`, `castFromHand` or `castFromGraveyard`.
   */
  readonly castFromOwnGraveyard?: true;
  /**
   * "Spells you cast from your graveyard or from exile" (Doc Aurlock, Grizzled Genius, CR 601.2a, 404.1, 406.1, 108.3): the spell on the stack was cast from exile, or from a graveyard
   * the card's owner is the caster of (as `castFromOwnGraveyard`). Read from the spell itself as it is cast (the zone it came from, `castFrom`), so only a spell is matched; in a cost
   * reduction (`costReduction.spells`) it is read as the cost is determined. Not with `notCastFromHand`, `castFromHand`, `castFromGraveyard`, `castFromExile` or `castFromOwnGraveyard`.
   */
  readonly castFromOwnGraveyardOrExile?: true;
  /**
   * "Whenever you cast a spell with {X} in its mana cost" (Quandrix Unlimited deck, group E, CR 107.3, 202.1, 601.2i): the spell's mana cost has at least one {X} symbol, read from the
   * characteristics of the card or the spell as it is (a copy has the cost of what it copies). In a cost reduction (`costReduction.spells`) it is read as the cost is determined.
   */
  readonly xInManaCost?: true;
  /**
   * "Your first spell with {X} in its mana cost each turn" (Quandrix Unlimited deck, group E, CR 601.2i, 603.2): no other spell with an {X} in its mana cost was cast this turn by the
   * caster of this one, before it (`TurnLog.castSpells`; a copy is not cast, CR 707.10). Meant with `xInManaCost`. Read from the turn log, so it is read as the spell is cast (a cast
   * trigger) or as its cost is determined (a cost reduction, where the spell is not yet logged); refused in a static ability that nothing refreshes (a layer effect).
   */
  readonly firstXSpellThisTurn?: true;
  /**
   * "The first spell you cast from exile each turn" (Wild-Magic Sorcerer, CR 601.2i, 601.2a): no other spell was cast from exile by the caster of this one this turn, before it
   * (`TurnLog.castSpells`; a copy is not cast, CR 707.10). Meant with `castFromExile`. Read as `firstXSpellThisTurn` is.
   */
  readonly firstCastFromExileThisTurn?: true;
  /**
   * "A spell that mana from a Treasure was spent to cast" (Rain of Riches, CR 601.2h, 106.1, 205.3i): the spell on the stack had mana spent on it that a source with this subtype made
   * ("Treasure": a Treasure token, an artifact with the subtype), as the mana of `StackData.manaSpent` records it (a copy was not cast, CR 707.10, and has none; a spell cast without
   * paying its mana cost has none). Read from the spell itself once it has been paid, so only a spell is matched, and only as it is cast or after (a cost reduction or an alternative
   * cost is worked out before the mana is paid: not read there). A subtype name, as `subtypes` has them.
   */
  readonly manaSpentFromSubtype?: string;
  /**
   * "Whenever you discard a card, if it has madness" (Anje Falkenrath, CR 702.35a, 603.4): the card has madness: one of its faces lists a madness cost (`CardFace.alternativeCosts`). Read from
   * the card itself, so it also reads a card in a graveyard or in exile, where it has no permanent to have a keyword. `true` only.
   */
  readonly hasMadness?: true;
  /**
   * "The first spell you cast each turn that mana from a Treasure was spent to cast" (Rain of Riches, CR 601.2i): no other spell its caster cast this turn, before it, had mana spent on
   * it that a source of the subtype `manaSpentFromSubtype` made (`TurnLog.castSpells`; a copy is not cast, CR 707.10). Needs `manaSpentFromSubtype`. Read as `firstXSpellThisTurn` is.
   */
  readonly firstManaSpentFromSubtypeThisTurn?: true;
  /**
   * "The second spell you cast each turn" (Alisaie Leveilleur, CR 601.2f, 601.2i, 604.2): the spell is the `nthSpellThisTurn`th spell its caster casts this turn, that is, exactly
   * `nthSpellThisTurn - 1` other spells were cast by that caster before it (`TurnLog.castSpells`; a copy is not cast, CR 707.10, and the spell itself is left out of the count
   * whether or not it is logged yet). A whole number of 2 or more. Read from the turn log, so it is read as the cost is determined (a cost reduction, where the spell is not yet
   * logged); refused in a static ability that nothing refreshes (a layer effect).
   */
  readonly nthSpellThisTurn?: number;
  /**
   * "The first artifact spell you cast each turn" (Artifact Class, CR 601.2f, 601.2i, 604.2): the spell is the first spell of a type in `types` its caster casts this turn, that is, none
   * of the other spells that caster cast before it (`TurnLog.castSpells`, with the card types each had as it was cast; a copy is not cast, CR 707.10, and the spell itself is left out
   * of the count whether or not it is logged yet) has one of those types. Needs `types`. Read from the turn log, so it is read as the cost is determined (a cost reduction, where the
   * spell is not yet logged); refused in a static ability that nothing refreshes (a layer effect).
   */
  readonly firstOfTypeThisTurn?: true;
  /**
   * "That entered this turn" (group 4 of the Vraska deck, CR 400.7, 110.1): the permanent entered the battlefield during this turn and is still the same
   * object (one that left and came back is a new object). Read from the turn log where the filter is matched against the game (a target slot, an `each`
   * selector); refused in a static ability, as `attacking` is, and for a zone other than the battlefield.
   */
  readonly enteredThisTurn?: true;
  /**
   * "Destroy target creature that was dealt damage this turn", "~ costs {3} less to cast if it targets a creature that was dealt damage this turn" (Bitter Downfall, CR 120.3, 400.7): the
   * permanent has been dealt damage this turn (any source, any kind, damage that was prevented excluded) and is still the same object. Read from the turn log where the filter is matched
   * against the game (a target slot, an `each` selector, a `spellTargets` condition); refused in a static ability, as `enteredThisTurn` is, and for a zone other than the battlefield.
   */
  readonly dealtDamageThisTurn?: true;
  /**
   * "Whenever a creature dealt damage by this creature this turn dies" (Vampiric Dragon, CR 120.3, 400.7, 603.10a): the permanent has been dealt damage this turn (combat or not, damage that was
   * prevented excluded) by the source of the ability, as the same object. Read from the turn log where the filter is matched against the game with the source (the subject of a trigger, a target
   * slot, an `each` selector), through the id it had on the battlefield once it has died; refused in a static ability, as `enteredThisTurn` is, and for a zone other than the battlefield.
   */
  readonly dealtDamageBySourceThisTurn?: true;
  /**
   * "A creature you control that was turned face up this turn" (Kaust, Eyes of the Glade, CR 701.40b, 708.8, 400.7): the permanent was turned face up during this turn, by the special
   * action or by an effect, and is still the same object (it stays one when it is turned up; one that left and came back is a new one). Read from the turn log where the filter is matched
   * against the game (a target slot, an `each` selector, the subject of a trigger); refused in a static ability, as `enteredThisTurn` is, and for a zone other than the battlefield.
   */
  readonly turnedFaceUpThisTurn?: true;
  /**
   * "Destroy target creature that dealt damage to you this turn" (Otherworldly Escort, CR 120.3, 400.7): the permanent dealt damage this turn (combat or not, damage that was prevented
   * excluded) to the controller of the ability or spell the filter is read for, and is still the same object as it dealt it. Read from the turn log where the filter is matched against
   * the game (a target slot, an `each` selector); refused in a static ability, as `enteredThisTurn` is, and for a zone other than the battlefield.
   */
  readonly dealtDamageToYouThisTurn?: true;
  /**
   * "Target card exiled with this creature" (Lorehold group 2, CR 607.2a, 400.7): the object is a card in exile that the permanent the ability belongs to exiled with its linked
   * ability (`exile.linked`, `GameObject.linkedExile`): a card another permanent exiled, or that this one exiled before it left the battlefield and came back (a new object, CR 400.7),
   * does not match. Read where the filter is matched against the game with the source (a target slot, an `each` selector); the filter's zone is `exile`. Refused in a static ability,
   * as `attacking` is, and in a face with no ability whose exile is linked.
   */
  readonly exiledWithSource?: true;
  /**
   * "Target creature card exiled this way" (Espers to Magicite, CR 603.12, 400.7j): the object is one of the cards the effect before the `reflexive` ability that has this slot exiled in the
   * resolution that created it (`reflexive.carriesMoved`: the cards it moved). A card that left exile since is a new object (CR 400.7) and does not match. Read only in a target slot of
   * such a reflexive ability; the filter's zone is `exile`.
   */
  readonly exiledThisWay?: true;
  /**
   * "Target creature with power less than or equal to the amassed Army's power" (Grishnákh, Brash Instigator; CR 603.12, 701.47a, 208.1): the object's power now is at most the power of the
   * first object the resolution that created the reflexive ability moved (`reflexive.carriesMoved`: the Army an `amass` chose), as that object is now. An object with no power matches
   * nothing, and so does any when the ability carries no object. Read only in a target slot of such a reflexive ability.
   */
  readonly powerAtMostMoved?: true;
  /**
   * "Creature put onto the battlefield with this Aura" (CR 303.4, 400.7, 702.5a; Animate Dead): the object is a permanent that an effect of the source of the filter (an Aura) put
   * onto the battlefield with `moveToZone.putWithSource`, and it is still that same object (one that left and came back is a new object, CR 400.7). Read where the filter is matched
   * against the game with the source: an enchant ability's filter (the Aura it belongs to is the source), a target slot, an `each` selector. The filter's zone is the battlefield.
   */
  readonly putWithSource?: true;
  /**
   * "If it wasn't cast" (Rapid Augmenter, CR 601.2a, 603.4, 400.7): the object is a permanent that did not come from a spell that was cast (it was put onto the battlefield by an
   * effect, or came from a copy of a spell, CR 707.10): it remembers no zone it was cast from (`GameObject.castFrom`). Read from the permanent itself, so it works in a trigger's
   * intervening "if" about another permanent that entered (`subjectMatches`); the filter's zone is the battlefield.
   */
  readonly notCast?: true;
  /**
   * "A card named Regna, the Redeemer" (CR 201.2, D-489): the object's name (the name of its front face outside the battlefield, CR 711.4 analogue) is exactly this text. Read where the
   * filter is matched against the game (a target slot, an `each` selector, a search of a library); refused in a static ability, as `attacking` is.
   */
  readonly named?: string;
  /**
   * "Token" (`true`) or "nontoken" (`false`) (D-133, CR 111.1): a token is a permanent that is not represented by a
   * card, and so is a copy of a permanent spell that became one (CR 707.10f). Read from the object as it is or, for
   * one that has left, as it was. Left out, tokens and nontokens match alike.
   */
  readonly token?: boolean;
  /**
   * "With flying", "without flying" (D-133, CR 702): the object has all of the keywords in `keywords`, and none of
   * those in `notKeywords`, among the abilities `derive` gives it now (printed and granted, or those it last had when it
   * has left, CR 113.7a). Only keywords without parameters (`GRANTABLE_KEYWORDS`). Refused in a static ability's
   * subject and in a count a static ability reads: they would depend on the layer they apply in (CR 613.8).
   */
  readonly keywords?: readonly Keyword['kind'][];
  readonly notKeywords?: readonly Keyword['kind'][];
  /**
   * "Creatures you control with no abilities", "target creature card with no abilities from your graveyard" (Ruxa, Patient Professor; CR 113.12, 613.1f, 613.8): the object has no
   * abilities at all: nothing in its rules text (a keyword, a static, triggered or activated ability, or an ability that works only in another zone such as cycling or flashback),
   * whether printed or given. A permanent has none when it has lost them (CR 613.1f), and an ability an effect gives it ("has flying") takes it out of the set; an effect that only states a quality
   * ("can't be blocked", "is red") gives no ability (CR 113.12). A card in another zone is read from its printed abilities. Like `keywords` it depends on layer 6, so it is refused in the
   * places that read filters without abilities (a count in a static ability, a condition of one) and in a static ability that gives an ability or a keyword (the set would change as it applied).
   */
  readonly noAbilities?: true;
  /**
   * "Destroy up to X target artifacts without mana abilities" (Midnight Arsonist; CR 605.1, 605.1a, 605.1b, 113.12): the object has no mana ability, neither an activated one (an ability of
   * kind `mana`) nor a triggered one (a trigger of `tappedForMana`, which is always a triggered mana ability), printed or given. Read like `noAbilities`, from the abilities `derive` gives it now (or those it last had when it has
   * left, CR 113.7a), and a permanent that lost its abilities has none; like it, it depends on layer 6, so `validateCard` refuses it in a static ability's subject and in a count a static ability reads.
   */
  readonly noManaAbilities?: true;
  readonly controller?: ControllerFilter;
  /**
   * Only cards whose owner the selector names ("target player's graveyard" is
   * `{ zone: 'graveyard', owner: { kind: 'target', id } }`, CR 108.3). Read where the filter is used
   * as the `each` selector of an effect, which knows its targets; anywhere else (a target slot, a
   * trigger, a condition, a static ability, a search, a cost) it is refused by `validateCard`, and
   * must not be set on an `anyOf` member.
   */
  readonly owner?: PlayerSelector;
  /**
   * Only permanents the selector's players control ("each creature that player controls", with the player a target, CR 109.4, D-179): as `owner`,
   * for the controller of a permanent instead of the owner of a card. Read where the filter is the `each` selector of an effect, which knows
   * its targets, and (Hylda group 3, D-499: "for each tapped creature target opponent controls") in a `countOf` of an effect, where the player must be a `target`;
   * refused anywhere else by `validateCard`.
   */
  readonly controlledBy?: PlayerSelector;
  readonly tapped?: boolean;
  /**
   * Comparisons with the object's power, toughness or mana value (D-111, CR 202.3, 208.1). They read
   * the values the object has now (`derive`, with an {X} on a spell on the stack counting as the
   * announced X, CR 202.3e), or, for an object that has left the battlefield and is read by a look-back
   * trigger, its last-known information (CR 603.10a). An object with no power or toughness (a
   * noncreature permanent, a card that is not a creature in a zone where it shows none) matches no
   * power or toughness comparison, not even `atMost`.
   */
  readonly power?: NumberComparison;
  readonly toughness?: NumberComparison;
  readonly manaValue?: NumberComparison;
  /**
   * "Return each creature with power of the chosen quality" (Zimone's Hypothesis, after "choose odd or even"): the object's power now is an odd number or an even number (zero is even).
   * An object with no power matches neither.
   */
  readonly powerParity?: 'odd' | 'even';
  /**
   * "Creatures with mana value of that quality" (Twins of Discord, issue 115, after "choose odd or even"; CR 202.3): the object's mana value now is odd or even (zero is even:
   * a token that copies nothing, a face-down creature and an {X} on the battlefield count 0, CR 202.3b, 202.3e). An object with no mana value matches neither.
   */
  readonly manaValueParity?: 'odd' | 'even';
  /** Only objects that are not this ability's source ("another creature"). */
  readonly other?: boolean;
  /**
   * "Whenever a creature you control with a counter on it dies, you may return another target permanent card ... from your graveyard to your hand" (Puca's Covenant, CR 400.7, 603.10a,
   * 109.1): the card the permanent the trigger is about became in the graveyard (`triggerCard`) is not matched: "another" is besides the creature that died, not besides the permanent with
   * the ability (which is no card in a graveyard). Only in the target filter or the `choose` filter of a trigger about a permanent (`validateCard`); where there is no such card nothing is left out.
   */
  readonly notTriggerCard?: true;
  /**
   * "With a counter on it", "with a +1/+1 counter on it" (D-145, CR 122.1): the object has at least one counter of any kind (`true`) or of
   * the named kind (a counter named as the engine writes it: "+1/+1", "stun", "page"). Read from the object as it is, or as it last was
   * when it has left (CR 113.7a). Counters belong to no layer, so a static ability may name them in its subject.
   */
  readonly hasCounter?: true | string;
  /**
   * "That land had a nonbasic land type" (Wonderscape Sage, CR 205.3i, 305.6): the object has at least one subtype that is a land type but not a basic land type (Cave, Desert, Urza's,
   * ...), as the characteristics it has (after layer 4, or as it last was) say. The land types come from `LAND_TYPES` and `BASIC_LAND_TYPES`. Only `true`.
   */
  readonly nonbasicLandType?: true;
  /**
   * "Without a counter on it", "without a +1/+1 counter on it" (CR 122.1; Wave Goodbye): the object has no counter of any kind (`true`) or none of the named kind. Read like `hasCounter`
   * (as the object is, or as it last was), and the two may be given together.
   */
  readonly noCounter?: true | string;
  /**
   * "Modified creature", "enchant modified creature", "other modified creatures you control" (CR 700.9, D-416): the permanent has a counter on it, is
   * equipped (an Equipment is attached to it), or is enchanted by an Aura that its controller controls (an Aura an opponent controls is no modification).
   * Read where the filter is matched against the game with the permanent's attachments (`select.ts`: a target slot, an `each` selector, an enchant
   * ability, a trigger's subject); refused in a static ability's subject and in a count a static ability reads, as `attacking` is, because `derive`
   * matches those before the attachments are known.
   */
  readonly modified?: true;
  /**
   * "A goaded creature" (CR 701.15a, 701.15b): the permanent is goaded by some player now (the designation an effect of `goad` gave it that has not ended). Read where the
   * filter is matched against the game (a target slot, an `each` selector, a trigger's subject); refused in a static ability's subject and in a count a static ability reads, as
   * `modified` is, because `derive` matches those before the designation is known.
   */
  readonly goaded?: true;
  /**
   * "A suspected creature", "all suspected creatures" (CR 701.60a, 701.60b): the permanent has the suspected designation (`GameObject.suspected`), which no layer changes. Read where
   * the filter is matched against the game (a target slot, an `each` selector, a trigger's subject); refused in a static ability's subject and in a count a static ability reads, as
   * `goaded` is, because `derive` matches those before the designation is known.
   */
  readonly suspected?: true;
  /**
   * "All goaded and/or suspected creatures" (Hot Pursuit, CR 701.15b, 701.60a): the permanent is goaded (`goaded`) or suspected (`suspected`) or both. Read where the filter is matched
   * against the game, and refused in a static ability's subject, as `goaded` is.
   */
  readonly goadedOrSuspected?: true;
  /**
   * "Face-down permanents", "face-up nontoken creatures" (CR 708.2, 701.40): `down` is a face-down permanent, `up` a face-up one (the status the permanent has now, which no
   * layer changes, CR 708.2). Only a permanent on the battlefield is face down; read where the filter is matched against the game (a count, a selector, a trigger's subject), never in the
   * subject of a static ability (`derive` does not read it).
   */
  readonly facing?: 'down' | 'up';
  /**
   * "Target commander", "your commanders" (D-145, CR 903.3): the object is a card a player designated as their commander (a token or a
   * permanent that copies one is not). Whose commander it is does not matter; `controller` says whose it must be to control. `'yours'`
   * (D-149, "your commander", "whenever your commander enters or attacks") is a commander its owner designated and that owner is the
   * controller of the ability that reads the filter (a commander card the player owns, whoever controls it now). Read where
   * the filter is matched against the game (a target slot, an `each` selector, a trigger subject, a condition) and, since D-443
   * (CR 903.3: no layer changes it), in a static ability's subject ("Commander creatures you control get +2/+2"); refused in a
   * count a static ability reads, as `attacking` is.
   */
  readonly commander?: true | 'yours';
  /**
   * "Each noncommander creature" (CR 903.3, Subjugate the Hobbits): the object is not a card a player designated as their commander (a token or a permanent that copies a commander
   * is not one either, so it matches). Read where the filter is matched against the game (a target slot, an `each` selector), refused where `commander` is.
   */
  readonly notCommander?: true;
  /**
   * Only attacking creatures (CR 506.4, D-120): a creature that was declared as an attacker and is still on
   * the battlefield and in combat. Read where the filter is matched against the game (a target slot, an
   * `each` selector, a trigger subject); refused in a static ability, a count read by a static ability
   * and a characteristic-defining ability, which `derive` reads without the combat.
   */
  readonly attacking?: true;
  /** "Nonattacking creatures" (D-573): battlefield permanents not in the attackers of the combat in progress. */
  readonly notAttacking?: true;
  /**
   * Only blocking creatures (CR 509.1g): a creature declared as a blocker that is still in combat ("blocking creatures with flying get +0/+2 until end of turn").
   * Read where the filter is matched against the game (an `each` selector, a trigger subject).
   */
  readonly blocking?: true;
  /**
   * Only unblocked attackers (CR 509.1h): a creature declared as an attacker that is still in combat and no creature blocked, once the blockers are declared (the declare blockers step
   * and later; before it no attacker is unblocked). Read where `attacking` is read, and refused where it is refused. UNVERIFIED rule number: the CR text is not in the repository.
   * The engine writes it for the return cost of Ninjutsu.
   */
  readonly unblocked?: true;
  /**
   * Only creatures attacking the controller of this ability as a player (CR 508.1b, D-131): "creatures attacking
   * you" counts the attackers whose attack target is that player, not one attacking a planeswalker or battle they
   * control. It implies `attacking`. Read where `attacking` is read, and refused where it is refused. `'orPlaneswalkers'` ("creature that's attacking you or a planeswalker you control",
   * CR 508.1b, 506.3): also the attackers whose attack target is a planeswalker the controller of this ability controls (a battle is never covered).
   */
  readonly attackingYou?: true | 'orPlaneswalkers';
  /**
   * Only creatures attacking an opponent of the controller of this ability as a player, or a planeswalker or battle that opponent controls or protects
   * (CR 508.1b, 506.3, D-218): "creatures attacking your opponents and/or planeswalkers they control". It implies `attacking`. Read where `attacking` is
   * read, and refused where it is refused. `'players'` (D-650): "creatures attacking one of your opponents", only the attackers whose attack target is an opponent as a player,
   * not one attacking a planeswalker or battle (CR 508.1b). `'triggerAttacked'` (Echoing Assault, "target nontoken creature that's attacking that player", CR 508.1b, 508.6): only
   * the attackers whose attack target is the one player the trigger is about (`triggerAttackedPlayer`, valid where that selector is); with no such player, or with no combat, nothing matches.
   */
  readonly attackingOpponents?: true | 'players' | 'triggerAttacked';
  /**
   * Only creatures that are attacking or blocking (CR 506.4, 508.1k, 509.1g, D-229): "target attacking or blocking creature". A creature declared as an
   * attacker or as a blocker that is still in combat. Read where `attacking` is read, and refused where it is refused.
   */
  readonly attackingOrBlocking?: true;
  /**
   * "Return target nonland permanent card with mana value X or less from your graveyard, where X is this creature's power" and "... where X is the amount of damage this
   * creature dealt to that player" (CR 202.3, 601.2c, D-230): the mana value of the object is at most the amount, read when the filter is read (as the targets are chosen
   * and again as the ability resolves; CR 608.2b). The amount is one that needs no target and no earlier instruction: the power of this ability's source (`powerOf` `this`), a
   * `triggerDamage`, a number the game reads (`countOf`, `commanderCasts`...). Not in a static ability or a trigger's subject. "with mana value less than or equal to
   * that spell's mana value" is the amount `manaValueOf` the `triggerSubject` of a `castSpell` trigger, read as the targets are chosen and again as the ability resolves
   * (CR 603.3d, 608.2b); the spell stays on the stack with the ability (`rules/trigger-subject.ts`).
   * `{ kind: 'x' }` ("put a permanent card with mana value X or less from your hand onto the battlefield", CR 107.3a): the X announced for the spell or ability the effect belongs to,
   * in the `choose` selector of a `moveToZone` only. The mana value of a card in a hand counts an {X} in its cost as 0 (CR 202.3e).
   */
  readonly manaValueAtMost?: Amount;
  /**
   * "a creature card with mana value equal to that spell's mana value" (CR 202.3, 603.3d): with `manaValueAtMost`, the mana value of the object must be exactly the amount, not at
   * most it. Only with `manaValueAtMost`, whose amounts it takes.
   */
  readonly manaValueExact?: true;
  /**
   * "a spell with lesser mana value" (CR 202.3, Baral and Kari Zev): as `manaValueAtMost` with the limit not included: the mana value of the object is less than the amount
   * (the same amounts, `manaValueOf` of the `triggerSubject` of a `castSpell` trigger among them). A filter has one mana value limit.
   */
  readonly manaValueBelow?: Amount;
  /**
   * Only objects whose power is less than the power of this ability's source (CR 702.134a, Mentor, D-120):
   * "target attacking creature with power less than this creature's power". The source's power is read as it
   * is now, or from last-known information if it has left the battlefield (CR 113.7a). Refused where
   * `derive` matches filters (static abilities).
   */
  readonly powerLessThanSource?: true;
  /**
   * Only objects whose power is greater than the power of this ability's source (Conformer Shuriken, CR 208.1, 608.2c): "If that creature has greater power than this creature",
   * of the object a condition's reference names. The source's power is read as it is now, or from last-known information if it has left the battlefield (CR 113.7a). Refused where
   * `derive` matches filters (static abilities), as `powerLessThanSource` is.
   */
  readonly powerGreaterThanSource?: true;
  /**
   * "Aura attached to it", "Equipment attached to enchanted creature", "Aura you control that's attached to a creature" (CR 301.5, 303.4, 701.3, D-422): the object
   * is a permanent attached to another one (an Aura, an Equipment, a Fortification) and that other permanent is `source` (the permanent that has the ability: "attached
   * to it", "attached to this creature"), `host` (the permanent the source is attached to: "attached to enchanted creature") or a permanent that matches `filter` (a
   * type, subtype, color or supertype and a controller: "attached to a creature"). Read from the attachment itself (`GameObject.attachedTo`), which no layer
   * changes, so a static ability may count it; the host named by `matching` is read through layers 1, 4 and 5 there (CR 613.8). It is the Aura's own type that says "Aura": put
   * `subtypes: ['Aura']` beside it. A source that is attached to nothing has no host: `host` matches nothing then.
   */
  readonly attachedTo?: AttachedTo;
  /**
   * "Creatures that aren't enchanted", "enchanted creature" (CR 303.4, D-422): `true` the permanent has at least one Aura attached to it, `false` it has none. An Equipment
   * attached to it is no Aura (`equipped` is not read). Read from the attachments, which no layer changes (the Aura's subtype through layers 1, 4 and 5).
   */
  readonly enchanted?: boolean;
  /**
   * "Equipped creature", "creatures that are equipped" (CR 301.5, 301.5a, 700.9; Limit Break deck group 1): `true` the permanent has at least one Equipment attached to it, `false` it has
   * none. An Aura attached to it is no Equipment. Read from the attachments (the Equipment's subtype through layers 1, 4 and 5) where the filter is matched against the game, as
   * `enchanted` is, so a static ability's group cannot name it (`validateCard`).
   */
  readonly equipped?: boolean;
  /**
   * "Each creature that's enchanted by an Aura you control" (CR 303.4e, D-647): the permanent has at least one Aura attached to it that is controlled by the player the filter is read
   * for ("you": the controller of the source of the ability). An Aura an opponent controls does not count (the same words as the Auras that modify a creature, CR 700.9). Read from
   * the attachments (the Aura's subtype through layers 1, 4 and 5). Only `true`; with `enchanted: false` it is a contradiction (`validateCard`).
   */
  readonly enchantedByYou?: true;
  /**
   * "Enchant creature with another Aura attached to it" (Daybreak Coronet, CR 303.4a, 702.5a, 303.4d): the permanent has at least one Aura attached to it that is not the source of the
   * filter (the Aura whose enchant ability reads it, or the Aura spell). An Aura of any controller counts. Read from the attachments (the Aura's subtype through layers 1, 4 and 5)
   * where the filter is matched against the game, as `enchanted` is, so a static ability's group cannot name it (`validateCard`). Only `true`; with `enchanted: false` it is a
   * contradiction (`validateCard`).
   */
  readonly enchantedByOther?: true;
  /**
   * "Enchanted creature", "equipped creature" as the object a filter describes (CR 301.5a, 303.4b, D-422): the object is the permanent the source of the ability (an Aura or an
   * Equipment) is attached to. Used where the object is another one's host ("Aura spells you cast that target enchanted creature": `targetsObject` of it). Matches nothing when the
   * source is attached to nothing.
   */
  readonly hostOfSource?: true;
  /**
   * "Creatures you control each with power greater than its base power" (CR 208.4, 208.4b, D-431): the object's power as it is now is more than its base power,
   * the power layer 7b leaves (what a characteristic-defining ability or an effect that sets power gives it), before counters and "+N/+N" effects (layer 7c).
   * An object with no power matches nothing. Read from the object as it is, or as it last was when it has left (CR 113.7a). Refused where `derive` matches filters
   * (a static ability's subject, a count a static ability reads), as `powerLessThanSource` is.
   */
  readonly powerAboveBase?: true;
  /**
   * "Creatures you control with base power 0" (CR 208.4b): the object's base power, the power layer 7b leaves before counters and "+N/+N" effects, is this whole number. An object with no power
   * matches nothing. Read from the object as it is, or as it last was when it has left (CR 113.7a). Refused where `derive` matches filters, as `powerAboveBase` is, except in the count of a
   * "+N/+N" static ability (Zinnia, Valley's Voice: "+X/+0, where X is the number of other creatures you control with base power 1"), which reads the base values of the objects it counts
   * without their own static abilities, as `basePowerOrToughnessIs` does (CR 613.8); not in a characteristic-defining ability.
   */
  readonly basePowerIs?: number;
  /** "Creatures you control with base power and toughness 2/2" (Duskana, CR 208.4b), beside `basePowerIs`: the object's base toughness is this whole number. Read as `basePowerIs` is. */
  readonly baseToughnessIs?: number;
  /**
   * "Creatures you control with base power or toughness 1" (CR 208.4b): the object's base power or its base toughness (what layer 7b leaves, before counters and "+N/+N"
   * effects) is this whole number. An object with no power and toughness matches nothing. Read from the object as it is, or as it last was when it has left (CR 113.7a). A count a
   * "+N/+N" static ability reads may use it (the count reads base values of the objects it counts without their own static abilities, so it cannot loop, CR 613.8); refused in a
   * characteristic-defining ability, in the subject of a static ability and wherever else `derive` matches filters, as `basePowerIs` is.
   */
  readonly basePowerOrToughnessIs?: number;
  /**
   * "Creatures each with base power or toughness 1 or less" (Angelic Aberration, CR 208.4b): the object's base power or its base toughness (what layer 7b leaves, before counters and
   * "+N/+N" effects) is at most this whole number. An object with no power and toughness matches nothing. Read from the object as it is, or as it last was when it has left (CR 113.7a).
   * Refused wherever `derive` matches filters (a static ability's subject or count), as `powerAboveBase` is.
   */
  readonly basePowerOrToughnessAtMost?: number;
  /**
   * "Destroy all creatures with power greater than target creature's power" (CR 208.1, 608.2c): the object's power as it is now is more than the power of the object
   * this reference names, read as the effect resolves, with every effect and counter. Read only in the filter of an `each` selector of an effect, which knows the targets
   * (as `controlledBy` is). An object with no power, or a reference that names nothing, matches nothing.
   */
  readonly powerGreaterThan?: ObjectRef;
  /**
   * "Destroy all creatures with power greater than or equal to the chosen number" (Expel the Interlopers, CR 208.1, 608.2c): the object's power as it is now is at least the
   * number a `chooseNumber` effect earlier in the same resolution had its controller choose. Read only in the filter of an `each` selector of an effect after that `chooseNumber`.
   * An object with no power matches nothing.
   */
  readonly powerAtLeastChosenNumber?: true;
  /**
   * "Exile each creature with power greater than the number of cards in your hand" / "... less than ..." (Nightmare Unmaking, CR 208.1, 402.1, 608.2c): the object's power as it is now is
   * more (`greater`) or less (`less`) than the number of cards in the hand of the controller of the effect, read as the effect resolves. Read only in the filter of an `each` selector
   * of an effect. An object with no power matches nothing.
   */
  readonly powerComparedToHandSize?: 'greater' | 'less';
  /**
   * "Exile each permanent unless it's colorless or it's only the color its controller chose" (Selective Obliteration, CR 105.1, 105.2a, 105.2c, 101.4, 608.2d): the object has at least
   * one color and is not exactly the one color its controller chose in the latest `eachPlayerChooses` of this resolution (an option is a color word, "white" to "green"). A
   * multicolored object always matches, whatever was chosen; a controller who chose nothing (or a word that is no color) keeps none of their colored objects. Read only in the filter
   * of an `each` selector of an effect after an `eachPlayerChooses` of the same sequence.
   */
  readonly notColorlessNorOnlyChosenColor?: true;
  /**
   * "Each creature you control with power equal to the amount of {E} paid this way" (Localized Destruction, issue 114; CR 107.3a, 107.3f, 208.1, 608.2c): the object's power as it
   * is now is the X of the spell or ability that is resolving (the X announced for it, or, in the `ifPaid` of a `payAnyAmount`, the number paid). Read only in the filter of an
   * `each` selector of an effect where an X is defined, as `manaValueX` is. An object with no power matches nothing.
   */
  readonly powerX?: true;
  /**
   * "Return target creature card and all other cards with the same name as that card from your graveyard to your hand" (Echoing Return, CR 201.2, 608.2c): the object has the same
   * name as the object this reference names (the target card included, which has its own name), read as the effect resolves. Read only in the filter of an `each` selector of an effect,
   * which knows the targets (as `powerGreaterThan` is). A reference that names nothing matches nothing.
   */
  readonly sameNameAs?: ObjectRef;
  /**
   * "Other creatures with the same name as this creature are goaded" (Mocking Doppelganger, CR 201.2, 701.15): the object has the same name as the permanent whose static ability
   * this filter is the subject of, as each is now (a copy has the name it copies). Read only in the subject of a static ability (`rules/static-subject.ts`); anywhere else the
   * source's name is not known and the filter matches nothing.
   */
  readonly sameNameAsSource?: true;
  /**
   * "Of the chosen type" (D-100) or "of that type" after a resolving choice (D-566): the object has
   * the creature type the source permanent chose as it entered, or the resolving instruction chose
   * in this resolution. Matches nothing without either choice.
   */
  readonly chosenType?: true;
  /** "Aren't of the chosen type" after a creature-type choice made as an effect resolves (D-566). */
  readonly notChosenType?: true;
  /**
   * "that shares a creature type with it" (D-261, CR 205.3m, 603.10a, 113.7a): the object has at least one creature type that the creature the trigger is
   * about has (`triggerSubject`: the one that died), as that creature last was on the battlefield; a changeling has every creature type (CR 702.73a).
   * Only in the filter of a `revealUntil` in the effect of a "dies" trigger.
   * `source` (Titan of Littjara: "each other creature you control that shares a creature type with it", CR 205.3m, 702.73a): the creature types of the source of the ability, as it is or as it
   * last was (CR 113.7a); read anywhere a filter is matched against the game. `sacrificed` (Descendants' Fury: "a creature card that shares a creature type with the sacrificed creature",
   * CR 701.21a, 113.7a): the creature types the first permanent an earlier `sacrifice` of this resolution sacrificed last had on the battlefield, in the filter of a `revealUntil` that
   * follows that sacrifice (or the `may` of one) in the same sequence. `controlled` (Descendants' Path: "a creature card that shares a creature type with a creature you control", CR 205.3m,
   * 702.73a): a creature type that at least one creature the controller of the ability controls has, read as the filter is matched.
   */
  readonly sharesCreatureTypeWith?: 'triggerSubject' | 'source' | 'sacrificed' | 'controlled';
  /**
   * "Each other attacking creature that shares a creature type with it" (CR 508.1, 205.3m, Shared Animosity): the permanent the trigger is about (`triggerSubject`, a creature that
   * attacks) is not matched, whoever controls it: "other" is besides that creature, not besides the permanent with the ability. Only in a count read by a trigger about a permanent
   * (`validateCard`); a trigger that kept no subject on the stack would not know it.
   */
  readonly otherThanTriggerSubject?: true;
  /**
   * "Each creature you control but don't own", "a noncreature spell you don't own" (CR 108.3): the object's owner (the player whose deck it started in, or who
   * created it as a token) is not the controller of the ability that reads the filter. Unlike `owner`, which names a player of an effect, this needs no target, so a static
   * ability, a trigger and a count may use it.
   */
  readonly notOwnedByYou?: true;
  /**
   * "Target permanent you own" (CR 108.3, 115.1, Staff of Compleation): the object's owner (the player whose deck it started in, or who created it as a token) is the controller
   * of the ability that reads the filter, whoever controls it now. The reverse of `notOwnedByYou`; like it, it needs no target, so a target slot, a trigger and a count may use it.
   */
  readonly ownedByYou?: true;
  /**
   * "that shares a card type with it" (CR 205.2a, 603.3d, Baral and Kari Zev): the object has at least one card type that the spell the trigger is about (`triggerSubject` of a
   * `castSpell` trigger) has, as that spell is on the stack or as it last was. Read in the filter of a `castFree` in the effect of that trigger.
   * `sacrificed` (CR 205.2a, 701.21a, 113.7a; Braids, Arisen Nightmare): the permanent an earlier `sacrifice` of this resolution sacrificed (the first one), with the card types it
   * last had on the battlefield: "each opponent may sacrifice a permanent that shares a card type with it" matches a permanent with ANY of them. Read in the filter of a `choose` of
   * a `sacrifice` that comes after that sacrifice (or the `may` of one) in the same sequence.
   * `target` (CR 205.2a, 608.2c; Spirit-Sister's Call): the first object target of the spell or ability that is resolving, a card in a graveyard ("sacrifice a permanent that shares a
   * card type with the chosen card"), with the card types it has now; a target that is not a legal object any more shares nothing. Read in the filter of a `sacrifice`.
   */
  readonly sharesCardTypeWith?: 'triggerSubject' | 'sacrificed' | 'target';
  /**
   * "A card that shares a color with a legendary creature you control" (CR 105.1, 105.2, 109.4, Ringsight): the object has at least one color that at least one permanent on
   * the battlefield matching this filter has, read now (so a colorless object shares none: colorless is no color, CR 105.2c). The filter names its own controller ("you control"); its
   * zone is the battlefield and it has no `sharesColorWith` of its own. Read anywhere a filter is matched against the game, and in particular in the filter of a `search`.
   */
  readonly sharesColorWith?: ObjectFilter;
  /** "Of the chosen color" (D-100): as `chosenType`, for `chosen.color` and an `asEntersChoose` of `color`. */
  readonly chosenColor?: true;
  /**
   * "Of the chosen type" said of planeswalkers (CR 205.3j, 607.2d; Deification): the object has the planeswalker type the source permanent chose as it entered
   * (`GameObject.chosen.planeswalkerType`, an `asEntersChoose` of `planeswalkerType`). Matches nothing without that choice.
   */
  readonly chosenPlaneswalkerType?: true;
  /**
   * "Spells you cast of the chosen type" said of card types (CR 205.2a, 607.2d; Cloud Key): the object has the card type the source permanent chose as it entered
   * (`GameObject.chosen.cardType`, an `asEntersChoose` of `cardType`). Matches nothing without that choice. Read for a spell as the cost is determined (`costReduction`).
   */
  readonly chosenCardType?: true;
  /**
   * For stack objects: spells only, abilities only, or (D-207, CR 113.3c, 603.1) triggered abilities only ("target triggered ability"). A member of an
   * `anyOf` may set it when the outer filter does not ("target triggered ability or colorless spell": the outer filter has `zone: 'stack'`, one member
   * `stackKind: 'triggeredAbility'` and one `stackKind: 'spell'` with `colorless`).
   */
  readonly stackKind?: 'spell' | 'ability' | 'triggeredAbility';
  /**
   * "Target spell or ability with a single target" (CR 115.9a, D-181): a spell or ability on the stack that was put there with exactly one target
   * (the number of times an object or player was chosen as a target, not how many of them are legal now; one object chosen twice is two).
   * Only for a target slot (a stack object), read where `stackKind` is; refused anywhere `derive` matches filters.
   */
  readonly singleTarget?: true;
  /** A spell was cast with at least this many chosen targets (D-574). */
  readonly targetCountAtLeast?: number;
  /**
   * "An instant or sorcery spell that targets a creature" (CR 115.1, 601.2c, D-206): a spell or ability on the stack with at least one chosen target that
   * is an object matching this filter (a player target never does). Read where a filter is matched against the game with the spell on the stack (a
   * cast trigger's filter, a target slot): the targets are chosen before the spell is cast (CR 601.2c). Only with `zone` `stack` or `stackKind`; refused in a
   * static ability and where `derive` matches filters.
   */
  readonly targetsObject?: ObjectFilter;
  /**
   * "Counter target activated or triggered ability from an artifact or enchantment source" (Green Slime, CR 113.7a, 113.3b, 109.1): an ability on the stack whose source (the object that
   * generated it, as it is or as it last was on the battlefield) is an object this filter matches. Only with `stackKind` `ability` (or `activatedAbility`/`triggeredAbility`); the
   * inner filter names permanents on the battlefield and no stack kind. Read where a filter is matched against the game (a target slot); refused in a static ability and where `derive`
   * matches filters.
   */
  readonly abilitySource?: ObjectFilter;
  /**
   * "A spell that targets a player" (CR 115.1, 601.2c, Shiko and Narset, Unified: "copy that spell if it targets a permanent or player", read as a disjunction of `targetsObject`
   * of a permanent and this): a spell or ability on the stack with at least one chosen target that is a player. Read as `targetsObject` is, with the same limits.
   * `'you'` (Siren Stormtamer: "counter target spell or ability that targets you or a creature you control", CR 115.1, 601.2c): the target is the player the filter is read for
   * ("you": the controller of the ability or spell that reads it), not any player.
   */
  readonly targetsPlayer?: true | 'you';
  /**
   * "A spell that targets only this creature" (CR 115.9c, D-437): a spell or ability on the stack whose chosen targets are one object, whatever
   * the number of times it was chosen (an object chosen for two instances of the word "target" is still one), and that object is one this filter matches
   * (a player target is none, and a spell with a second different target does not match). Read where `targetsObject` is, with the same limits.
   */
  readonly targetsOnly?: ObjectFilter;
  /**
   * "This creature" as the object a filter describes (D-437): the object is the source of the ability that reads the filter. It is the inner
   * filter of `targetsObject` or `targetsOnly` ("a spell that targets this creature"), and nothing else (`validateCard`).
   */
  readonly isSource?: true;
  /**
   * A disjunction: the object must match every field above AND at least one of these filters
   * ("artifact or enchantment" is `{ anyOf: [{ types: ['artifact'] }, { types: ['enchantment'] }] }`).
   * `zone` and `stackKind` belong to the outer filter, because they say where to look (CR 115.1,
   * 601.2c); the members describe the object and may not set them. Must not be empty.
   */
  readonly anyOf?: readonly ObjectFilter[];
}

/**
 * What `ObjectFilter.attachedTo` names (D-422): the permanent with the ability (`source`), the permanent it is attached to (`host`), or any permanent that matches `filter`.
 * `filter` describes a permanent on the battlefield by what no effect of layers 6 and 7 changes (`types`, `notTypes`, `supertypes`, `subtypes`, `colors`, `controller`) and
 * names no zone.
 */
export type AttachedTo =
  | { readonly kind: 'source' }
  | { readonly kind: 'host' }
  /**
   * "An Equipment that was attached to ~" in an activated ability whose cost sacrificed ~ (Zack Fair, CR 113.7a, 701.21, 301.5): the object was attached to a permanent sacrificed to pay the cost
   * of the ability that is resolving, as that permanent left the battlefield (its last-known information; the Equipment itself is not attached to anything by then, CR 704.5n). Valid
   * only in an activated ability whose cost sacrifices something (`validateCard`).
   */
  | { readonly kind: 'sacrificedCost' }
  | { readonly kind: 'matching'; readonly filter: ObjectFilter };

/**
 * Which players a player target may be: any, an opponent of the controller, or (`opponentWhoseTurn`, CR 115.1, 500.1: "target opponent whose turn it is", Cmdr. Troi) the opponent
 * whose turn it is, which is a legal target only during the turn of an opponent.
 */
export type PlayerFilter =
  | 'any'
  | 'opponent'
  | 'opponentWhoseTurn'
  /** "Another target player" of a trigger about a player (The Lord of Pain; CR 115.1, 603.2): any player but the one the event is about (`triggerPlayer`). With no such player nothing is a legal target. */
  | 'otherThanTriggerPlayer';

/**
 * The counters a permanent enters the battlefield with (`moveToZone.withCounters`, CR 122.6, 614.1c): `count` counters of the kind `counter`, and `also` more kinds ("with a vigilance counter
 * and a lifelink counter on it", Gilraen), all put on as it enters.
 */
export interface EnteringCounters {
  readonly counter: string;
  readonly count: number;
  readonly also?: readonly { readonly counter: string; readonly count: number }[];
}

/** A reference to one or more objects or players, resolved by the interpreter. */
export type ObjectRef =
  | { readonly kind: 'this' }
  | { readonly kind: 'thisSpell' }
  | { readonly kind: 'target'; readonly id: string }
  /** "It" for the object chosen by an earlier resolving instruction (CR 608.2d). */
  | { readonly kind: 'chosen'; readonly id: string }
  /**
   * "It", for what an earlier instruction of the same resolution moved (CR 400.7j): the new
   * object or objects that the previous `exile`, `destroy` or `moveToZone` effect produced, by
   * their ids in the zone they went to. Empty when that effect moved nothing, and for a token
   * that left the battlefield (it cannot come back, CR 111.8). Valid only after such an effect in
   * the same sequence.
   */
  | { readonly kind: 'moved' }
  /**
   * "Each creature that had a double strike counter put on it this way" (Spectacular Showdown, CR 608.2c, 122.6): the objects an `addCounters` effect earlier in the same resolution really
   * put counters on (a replacement or a prevention may stop them), each once. `counter` names the kind ("a double strike counter"): only the objects that got a counter of that kind; left out
   * ("counters put on it this way"), any kind. Empty when no counters were put.
   */
  | { readonly kind: 'putCountersOn'; readonly counter?: string }
  /**
   * "Remove all attacking creatures from combat and untap them" (Illusionist's Gambit, CR 506.4, 608.2c): the creatures the `removeFromCombat` effects earlier in the same resolution
   * really took out of combat (each was attacking or blocking as it was removed), each once, by their ids; one that has left the battlefield since is a new object (CR 400.7) and is
   * not found by the effects that read permanents. Empty when nothing was removed. Valid only after a `removeFromCombat` in the same sequence (`validateCard`).
   */
  | { readonly kind: 'removedFromCombat' }
  /**
   * "Put a +1/+1 counter on each of those Vampires" after "You may tap any number of untapped Vampire creatures you control" (Urge to Feed, CR 701.26a, 608.2c): the permanents the `tap` effects
   * earlier in the same resolution really tapped (one already tapped is not), each once, still on the battlefield. Empty when none were. Valid only after a `tap` in the same sequence (`validateCard`).
   */
  | { readonly kind: 'tappedThisWay' }
  /**
   * "For each permanent put into a graveyard this way, its controller creates ..." (Terastodon, CR 608.2c, 608.2h, 400.7): the permanents the `destroy` effects before it in the resolution
   * really put into a graveyard, each once, by the id they had on the battlefield, so that `controllerOf` reads the player who controlled each as it left (last-known information).
   * A permanent that was not destroyed (indestructible, regenerated, gone before the effect resolved) or that went to another zone instead (a replacement effect exiled it) is not in it.
   * Empty when there were none.
   */
  | { readonly kind: 'putIntoGraveyardThisWay' }
  /**
   * "It" in the body of a triggered ability, for the object whose event caused the trigger: the
   * spell or ability that targeted this permanent (Ward, CR 702.21a), the spell that was cast, the
   * permanent that entered or attacked. Valid only where the engine reads it: the `counterUnlessPays`
   * object of a trigger whose subject is a spell or ability, and the `createToken` copy source of a
   * trigger whose subject is a permanent (`ast/validate-parts.ts`).
   */
  | { readonly kind: 'triggerSubject' }
  /**
   * "It", for the card an ability's source became in another zone when it left the battlefield, as long
   * as it is still there (CR 400.7, 603.10a): Persist's "return it to the battlefield" names the card
   * in the graveyard that the permanent became. Resolves to nothing when the source is still where it was
   * or when the card has left that zone since (it would be a new object again, CR 400.7).
   */
  | { readonly kind: 'thisCard' }
  /**
   * "That card" in the body of a trigger about a permanent that went to a graveyard ("Whenever a nontoken creature you control dies, return that card to the battlefield", D-230,
   * CR 400.7, 603.10a): the card the `triggerSubject` permanent became, if it is still in the graveyard (`zone` `graveyard`). Resolves to nothing when the card has left that zone
   * since (it would be a new object again) or the subject was a token. Valid only as the object of `moveToZone` or `exile` in a triggered ability whose subject is a permanent.
   */
  | { readonly kind: 'triggerCard'; readonly zones?: readonly ('graveyard' | 'exile')[] }
  /**
   * "Those creatures" in the body of a `combatDamageBatch` trigger (Tamiyo, Upriser Crowned; CR 603.2c, 510.2, 400.7): the permanents `what` names that dealt the combat damage that
   * triggered the ability, as long as each is still the same permanent on the battlefield (one that left is a new object, or none, and is skipped).
   */
  | { readonly kind: 'triggerSources' }
  /**
   * "Those creatures" in the body of an `attackBatch` trigger (Champions from Beyond: "Whenever you attack with eight or more creatures, those creatures get +4/+4 until end of turn";
   * CR 508.1, 603.2, 400.7): the creatures the attack event declared as attackers, as long as each is still the same permanent on the battlefield (one that left is a new object, or none,
   * and is skipped). Valid only in the effect of an `attackBatch` trigger (`validateCard`).
   */
  | { readonly kind: 'triggerAttackers' }
  /**
   * "Each creature that convoked this spell" (Lethal Scheme, CR 702.51a, 702.51c, 400.7): the creatures the caster tapped to pay for the spell with Convoke (`StackData.convokedBy`), as
   * long as each is still that creature on the battlefield (one that left is a new object, or none, and is skipped). Only in the effect of a spell: an ability has no cost paid by Convoke.
   */
  | { readonly kind: 'convokers' }
  /**
   * "The sacrificed creature", "it" for the permanent or permanents sacrificed to pay the cost of this activated ability
   * (D-133, CR 602.2c, 118.3): the objects as they were on the battlefield, read from last-known information once they are gone
   * (CR 113.7a, 608.2h), which is always the case when the effect resolves. Valid only as the object of an amount that reads a
   * value of an object (`powerOf`, `toughnessOf`, `manaValueOf`, `countersOn`) in an activated ability whose cost sacrifices something
   * (`validateCard`); for a cost of "sacrifice two artifacts" the first one is read.
   */
  | { readonly kind: 'sacrificedCost' }
  /**
   * "That creature", for the object an `addCounters` with `perObject` is putting counters on right now (Canopy Gargantuan: "put a number of +1/+1 counters on each other creature you control
   * equal to that creature's toughness", CR 608.2c): read in an amount only (`validateCard`), as the permanent as it is as that placement is worked out.
   */
  | { readonly kind: 'eachObject' }
  /**
   * "Each creature with one or more votes" (CR 701.38a, 701.38b, Trap the Trespassers): the permanents on the battlefield that got at least one vote in the latest `voteFor` of objects of this
   * resolution, in the order they were first voted for. Valid only after such a `voteFor` in the same sequence (`validateCard`).
   */
  | { readonly kind: 'votedObjects' }
  /**
   * "Each permanent with the most votes or tied for most votes" (CR 701.38a, 701.38b, Council's Judgment): of the permanents voted for in the latest `voteFor` of objects of this resolution
   * that are still on the battlefield, those with the greatest number of votes (every one of a tie), in the order they were first voted for. Nothing when no permanent got a vote. Valid
   * only after such a `voteFor` in the same sequence (`validateCard`).
   */
  | { readonly kind: 'mostVotedObjects' }
  /**
   * The engine's own form of `moved` inside a delayed triggered ability (D-639, CR 603.7c, 400.7): "Exile them at the beginning of the next end step" is one delayed ability about
   * the very objects (`ids`) the effects before it made as it was created, found now only if each is still the same object on the battlefield (a token that left has ceased to exist,
   * and a card that left and came back is a new object with a new id). Never written in a card (`validateCard`): the engine writes it when it creates the delayed ability.
   */
  | {
      readonly kind: 'boundObjects';
      readonly ids: readonly ObjectId[];
      /**
       * D-662 (CR 603.7c, 400.7): the zone the objects are expected in; left out, the battlefield (D-639). A card that left it is a new object with a new id and is not found.
       * Surge to Victory's delayed ability is about the card it exiled, `exile`. `graveyard` and `stack` (Endless Detour: the owner of a card of a graveyard or of a spell chooses where it goes) name
       * the object the effect was about where it is as the effect runs.
       */
      readonly zone?: 'exile' | 'library' | 'graveyard' | 'stack';
    }
  /**
   * "That creature", "it" for the permanent an earlier `sacrifice` effect of the same resolution sacrificed (D-177, CR 701.21, 603.12, 608.2h): in
   * the same sequence after the `sacrifice` (or the `may` of one), and in the `reflexive` ability that follows it ("you may sacrifice another
   * creature. When you do, ~ deals damage equal to that creature's power to any target"; the permanent is carried to the reflexive ability as it
   * goes on the stack). The permanent as it last was on the battlefield (CR 113.7a), always gone when the amount is read. Valid only as the object
   * of an amount that reads a value of an object (`powerOf`, `toughnessOf`, `manaValueOf`, `countersOn`); the first permanent sacrificed is read.
   * `byController` (Danse Macabre, CR 701.21a, 113.7a: "the toughness of the creature you sacrificed this way"): only the permanents that the controller of the effect controlled as they
   * were sacrificed count, so nothing is read when the controller sacrificed none, whatever the other players sacrificed.
   */
  | { readonly kind: 'sacrificed'; readonly byController?: true }
  /**
   * "Enchanted creature", "equipped creature" in the effect or the condition of an ability of an Aura or an Equipment (D-139, CR
   * 303.4b, 301.5a): the permanent the permanent with the ability is attached to, as it is now, or as it was (CR 113.7a) when the
   * ability's source has left. "When this Aura enters, tap enchanted creature" is `tap` of this; "unless that player is the monarch"
   * is `controllerOf` of this in a condition. Nothing when the source is attached to nothing.
   */
  | { readonly kind: 'attached' }
  /**
   * "That creature" for the permanent an effect of this permanent put onto the battlefield with `moveToZone.putWithSource` (CR 400.7, 603.10a; Animate Dead): the permanents on the
   * battlefield that were put there with the permanent the ability belongs to, as it is, or as it was when it has left (an Aura's "When this Aura leaves the battlefield, that
   * creature's controller sacrifices it"). Nothing when it put none there, or when they have left (a permanent that left and came back is a new object).
   */
  | { readonly kind: 'putWithThis' }
  /**
   * "Your Ring-bearer" (CR 701.54e, Galadriel, Elven-Queen: "put a +1/+1 counter on your Ring-bearer"): the creature that is the Ring-bearer of the controller of the
   * effect, as it is now: on the battlefield under their control with their Ring-bearer designation. Nothing when they have none (the Ring has not tempted them, or the
   * creature has left or changed controller).
   */
  | { readonly kind: 'ringBearer' }
  /**
   * The permanent whose static ability gives the ability this reference is in (Grothama, All-Devouring: "Other creatures have \"Whenever this creature attacks, you may have it fight
   * Grothama, All-Devouring.\"", CR 113.6, 201.5, 613.1f): inside the quotation `this` is the creature that has the ability and the card's name is the permanent that grants it. A card
   * writes it without `object` and only inside the `ability` of a static `grantAbility`; the engine fills in `object` as the static ability gives the ability to a permanent (`derive`),
   * so the instance each permanent has names the one permanent that gave it. It is that permanent while it is on the battlefield as the same object: nothing once it has left (CR 400.7),
   * so an ability already on the stack then does nothing with it.
   */
  | { readonly kind: 'granter'; readonly object?: ObjectId }
  /**
   * "The exiled card" in an ability that an effect gives to an object (Timothar, Baron of Bats: "create a 1/1 Bat token. It gains \"When this token deals combat damage to a player,
   * sacrifice it and return the exiled card to the battlefield tapped.\"", CR 400.7, 603.7c, 608.2c): the card an earlier instruction of the resolution that gave the ability exiled.
   * A card writes it without `ids` and only inside the `abilities` of a `grantAbility` effect; the engine fills in `ids` as the effect gives the ability (`rules/granted-exiled.ts`),
   * so the instance each object gets names the card of the resolution that gave it (a second resolution gives its own). It is that card while it is still in exile as the same
   * object: nothing once it has left (a new object, CR 400.7), so the instruction that returns it does nothing.
   */
  | { readonly kind: 'exiledThisResolution'; readonly ids?: readonly ObjectId[] }
  /**
   * "The exiled card" of a linked ability (D-145, CR 607.2a, 702.75a Hideaway): the cards the permanent the ability belongs to exiled with its
   * linked ability (`exile.linked`, or the exile of Hideaway) that are still in exile, in the order they were exiled. Nothing when the
   * permanent has left the battlefield (the link is the permanent's own, CR 400.7) or exiled nothing. Valid only on a face that has such a
   * linked ability (`validateCard`).
   */
  | {
      readonly kind: 'linkedExile';
      /**
       * "Put each creature card exiled with this artifact onto the battlefield" (D-460, CR 607.2a): only the linked cards a filter of cards in exile matches
       * (card types, subtypes, colors, mana value; no zone, controller or owner). Left out: all of them.
       */
      readonly filter?: ObjectFilter;
    };

export type ObjectSelector =
  | ObjectRef
  | {
      readonly kind: 'each';
      readonly filter: ObjectFilter;
      /**
       * "Each other creature" where the one left out is a creature the effect names (D-151, "Target creature you control deals damage equal to its power to
       * each other creature"): the object this reference names is not among those selected. `filter.other` leaves out the source of the spell or ability
       * instead.
       */
      readonly except?: ObjectRef;
      /**
       * "Exile target nonland permanent an opponent controls and all tokens that player controls with the same name as that permanent" (Legions to Ashes, CR 608.2c): the object this
       * reference names is selected too, besides the objects the filter matches, when it is in the zone the filter names (once if the filter matches it as well). Read as the effect
       * resolves, with the targets: a reference that names nothing adds nothing.
       */
      readonly plus?: ObjectRef;
    };

export type PlayerSelector =
  | { readonly kind: 'you' }
  | { readonly kind: 'eachPlayer' }
  | { readonly kind: 'eachOpponent' }
  /**
   * "Each other opponent" (D-151): the opponents of the controller who are still in the game, except the player the event of the trigger is
   * about ("This creature deals 4 damage to each other opponent" after "deal combat damage to an opponent"). Only in a triggered ability whose event is
   * about a player, as `triggerPlayer` is. With two players there is no other opponent, and nobody is named.
   */
  | { readonly kind: 'eachOtherOpponent' }
  /**
   * "Each other player" in "its owner draws that many cards and each other player loses that much life" (Oft-Nabbed Goat; CR 102.1, 101.4): the players still in the game besides the
   * ones `except` names, in the order of CR 101.4. `except` names its players as the effect resolves (`ownerOf` the source, `you`, ...).
   */
  | { readonly kind: 'eachPlayerExcept'; readonly except: PlayerSelector }
  /**
   * "Each player who controls a creature with power 4 or greater" (Shatter the Sky; CR 102.1, 109.4, 101.4): the players still in the game who control at least one battlefield permanent that
   * matches `filter`, read as the effect resolves, in the order of CR 101.4. The filter names no controller of its own (each player is read as "you" in turn).
   */
  | {
      readonly kind: 'eachPlayerControlling';
      readonly filter: ObjectFilter;
      /** "The number of opponents who control a creature with power 4 or greater" (CR 102.2, 109.4): only the opponents of the controller (never the controller). */
      readonly opponentsOnly?: true;
    }
  /**
   * "The number of players who control more lands than you" (CR 102.1, 109.4, 101.4; Oreskos Explorer): the players still in the game, other than the controller, who control more
   * battlefield permanents that match `filter` than the controller does, read as the effect resolves, in the order of CR 101.4. The filter names no controller of its own (each
   * player is read as "you" in turn).
   */
  | { readonly kind: 'eachPlayerControllingMore'; readonly filter: ObjectFilter }
  /**
   * "Each player who controls fewer lands than the player who controls the most lands" (Scholarship Sponsor; CR 102.1, 101.4): the players still in the game whose `stat` is less than the
   * greatest `stat` among the players still in the game, read as the effect resolves, in the order of CR 101.4. With nobody ahead, no one.
   */
  | { readonly kind: 'eachPlayerWithFewerThanMost'; readonly stat: PlayerStat }
  /**
   * Several selectors at once (D-131): "you and target opponent" is `all` of `you` and a `target` player. The players
   * they name together, each once (a player named twice acts once), in the order CR 101.4 gives (the active player
   * first, then in turn order): the order in which each acts in a draw, a life change, a sacrifice or a token
   * creation, and in which each makes a choice. Usable wherever an effect takes a `player`.
   */
  | { readonly kind: 'all'; readonly of: readonly PlayerSelector[] }
  /**
   * "Each player who received no votes" (CR 701.38a, 101.4, Círdan the Shipwright): the players still in the game that no vote of the latest `voteFor` of players of this resolution was
   * for, in the order of CR 101.4. Valid only after such a `voteFor` in the same sequence (`validateCard`).
   */
  | { readonly kind: 'eachPlayerWithoutVotes' }
  /**
   * "For each player who chose fame" (CR 101.4, 608.2d, Seize the Spotlight): the players still in the game who chose `option` in the latest `eachPlayerChooses` of this resolution, in the order
   * of CR 101.4. Valid only after such an effect in the same sequence that offers `option` (`validateCard`).
   */
  | { readonly kind: 'eachPlayerWhoChose'; readonly option: string }
  /**
   * "Each opponent who voted for a choice you voted for" / "who voted for a choice you didn't vote for" (CR 701.38a, 701.38d, Erestor of the Council, Model of Unity): the opponents of the
   * controller still in the game who, in the vote of this resolution or the vote that triggered this ability (the record of who voted for what), voted for at least one choice the
   * controller voted for (`same`) or for at least one the controller did not vote for (`different`); with several votes a player may be both. In the order of CR 101.4. Valid only
   * in a `votingFinished` ability (`validateCard`).
   */
  | { readonly kind: 'eachOpponentWhoVoted'; readonly choice: 'same' | 'different' }
  | { readonly kind: 'controllerOf'; readonly of: ObjectRef }
  | { readonly kind: 'ownerOf'; readonly of: ObjectRef }
  | { readonly kind: 'target'; readonly id: string }
  /**
   * "Defending player" (CR 508.5, 702.86a Annihilator): the player the source creature is attacking,
   * the controller of the planeswalker it is attacking or the protector of the battle it is attacking;
   * if it is no longer attacking, the player it was attacking before it was removed from combat. Only meaningful for an
   * ability of an attacking creature, and resolves to nobody when the combat that source was in has
   * ended.
   */
  | { readonly kind: 'defendingPlayer' }
  /**
   * "The player to your right" (Hithlain Rope): the player who comes before the controller of the ability in turn order among the players still in the game
   * (turn order passes to the left, so the player to the right is the previous one). With two players that is the opponent; nobody when the controller is
   * the only player left.
   */
  | { readonly kind: 'playerToYourRight' }
  /**
   * "That player" after "Choose a player with the most life or tied for most life" (The Black Gate, CR 608.2d): the player the `choosePlayer` effect before it in the same resolution
   * chose. Nobody when no such effect ran, or the chosen player has left the game.
   */
  | { readonly kind: 'chosenPlayer' }
  /**
   * "The chosen player" of "As this creature enters, choose a player" (Stuffy Doll, CR 614.12a, 607.2d): the player the permanent with the ability chose as it entered
   * (`GameObject.chosen.player`), read from it or from its last-known information once it has left (CR 113.7a). Nobody when it chose none or the player has left the game.
   * Valid only on a face with an `asEntersChoose` of `player`.
   */
  | { readonly kind: 'enteredChosenPlayer' }
  /**
   * "That player", "that creature's controller", "its controller" in a triggered ability (D-133): the player the
   * event that caused the trigger is about. For `drawn` the player who drew; for `dealsCombatDamage` to a player the
   * player who was damaged; for `castSpell` the player who cast the spell, for `becomesTarget` the controller of the
   * spell or ability that targeted, for `attacks` the attacking player, for `permanentSacrificed` the player who
   * sacrificed and for `dealtDamage` the controller of the source of the damage (last-known information, CR 113.7a).
   * Valid only in the effect of a triggered ability with one of those triggers (`validateCard`); a trigger with no player
   * (a step, a death, an entering) has none.
   */
  | { readonly kind: 'triggerPlayer' }
  /**
   * "That opponent" in a `playerAttacksOpponent` trigger (CR 508.6, D-648): the player the declaration attacked that made the ability trigger. Valid only in the effect or the
   * intervening "if" of such a trigger, or of an `attackBatch` trigger (issue 144, General Kreat: a token "that's tapped and attacking" attacks the first player the declaration
   * attacked; CR 508.4 lets the controller choose, `docs/ROADMAP.md`) (`validateCard`); nobody once that player has left the game.
   */
  | { readonly kind: 'triggerAttackedPlayer' }
  /** The player whose `playersMay` answer declined the current `otherwise` effect (D-576). */
  | { readonly kind: 'declinedPlayer' }
  /**
   * "Each opponent attacking that player" (issue 159, CR 508.6: a player is "attacking [a player]" if they control a creature that is attacking that player): in the effect of an
   * `attackBatch` trigger, whose `triggerPlayer` is the player who declared the attackers, that player when they are an opponent of the controller of the ability and still in the
   * game, and nobody otherwise (the controller who attacks is not an opponent). Valid only where `triggerPlayer` is.
   */
  | { readonly kind: 'opponentsAttackingTriggerPlayer' }
  /**
   * "Each of those opponents" in a `damageBatch` trigger to your opponents (Breeches, Brazen Plunderer; CR 603.2c, 120.2): the opponents of the controller that the group of sources dealt
   * damage to in the one event, in the order of CR 101.4, those still in the game. Valid only in the effect of such a trigger.
   */
  | { readonly kind: 'triggerDamagedPlayers' }
  /**
   * "The controller of those creatures" in a `combatDamageBatch` trigger (Nelly Borca, Impulsive Accuser; CR 603.2c, 510.2, 608.2h): the controller of each permanent that dealt the combat
   * damage that triggered the ability (`triggerSources`), each player once, in the order of CR 101.4, those still in the game. A source that has left the battlefield by now is read as
   * it last was (its controller as it dealt the damage), so a creature that died in the same damage step still counts. Valid only in the effect of such a trigger.
   */
  | { readonly kind: 'triggerSourceControllers' }
  /**
   * "The chosen player", "they" in the gift ability (CR 702.174a, D-135): the opponent the caster chose when they promised the
   * gift, read from the spell on the stack, from the permanent that remembers it, or from last-known information (CR 113.7a).
   * Nobody when no gift was promised. Valid only where the engine writes the gift ability, and in a card's text that reads
   * `giftPromised`.
   */
  | { readonly kind: 'giftRecipient' }
  /**
   * "Each player who discarded a card this way" (D-210, CR 701.9): the players who discarded at least one card to the `discard` effects of this same resolution
   * so far, in the order CR 101.4 gives. Valid after a `discard` effect (or a `playersMay` of one) in the same sequence.
   */
  | {
      readonly kind: 'discardedThisWay';
      /**
       * "Each opponent who discarded their hand this way" (Snort; CR 701.9a, 101.4): with `hand`, the players whose `discard` of `hand` of this resolution ran, whatever their hand held (a player
       * who discards an empty hand has discarded their hand), instead of those who discarded at least one card.
       */
      readonly hand?: true;
      /** Only the players this selector (`eachPlayer` or `eachOpponent`) names, as the effect resolves; every player when left out. */
      readonly of?: PlayerSelector;
    }
  /**
   * "If a player does, creatures that player controls can't attack you ..." after "each player may put two +1/+1 counters on a creature they control" (Orzhov Advokist; CR 608.2c, 122.6,
   * 101.4): the players who control a creature the `addCounters` effects of this same resolution really put counters on (of the kind `counter`, any kind when left out), each once, in the
   * order CR 101.4 gives, those still in the game. A player who accepted and had no creature to choose is not one of them. Valid after an `addCounters` effect in the same sequence.
   */
  | { readonly kind: 'putCountersThisWay'; readonly counter?: string }
  /**
   * "Each player who can't" after "each player sacrifices a creature or planeswalker of their choice"(CR 701.21a, 101.4, Plaguecrafter): the players for whom a `sacrifice` effect of
   * this same resolution had nothing to sacrifice (no permanent they control matched, so they sacrificed nothing), in the order CR 101.4 gives. A player who chose to sacrifice nothing
   * ("any number") is not one of them. Valid after a `sacrifice` effect in the same sequence.
   */
  | { readonly kind: 'couldntSacrificeThisWay' }
  /**
   * "Each player who sacrificed a creature this way" (Infernal Offering; CR 701.21a, 101.4): the players who really sacrificed a permanent to a `sacrifice` effect of this same resolution
   * so far, still in the game, in the order of CR 101.4. A player with nothing to sacrifice is not one. Valid after such an effect in the same sequence.
   */
  | { readonly kind: 'sacrificedThisWay' }
  /**
   * "Each player who drew a card this way" (Kwain, Itinerant Meddler; CR 121.1, 101.4) and "each player who searched a library this way" (Tempt with Discovery; CR 701.23, 101.4): the
   * players who drew at least one card to a `draw` effect (`drew`), or who searched a library to a `search` effect (`searched`, a search that found nothing included, CR 701.23c), of this
   * same resolution so far, still in the game, in the order CR 101.4 gives. `of` (`eachPlayer` or `eachOpponent`) narrows them to that group. Valid after such an effect in the same sequence.
   */
  | {
      readonly kind: 'actedThisWay';
      readonly act: 'drew' | 'searched';
      readonly of?: PlayerSelector;
    }
  /**
   * "Each player this creature attacked this turn" (D-269, CR 508.6): the players the creature the ability belongs to was declared as an attacker
   * attacking this turn, in any combat phase, each once, in the order CR 101.4 gives; the players who have left the game are not named. An
   * attack on a planeswalker or a battle is not an attack on its controller or protector. Read from the turn log under the id the ability's source
   * has, so a source that has left the battlefield by the time the ability resolves is read as it was (CR 608.2h, last-known information). `of` is
   * `this`, the permanent of the ability; no other creature's attacks are read.
   */
  | { readonly kind: 'attackedPlayers'; readonly of: { readonly kind: 'this' } }
  /**
   * "Each opponent dealt combat damage this game by a creature named Gollum, Obsessed Stalker" (CR 120.2a, 510.2, 102.2; Gollum, Obsessed Stalker): the opponents of the controller who
   * are still in the game and have been dealt combat damage by a creature with this name at any time this game, whoever controlled that creature, in the order CR 101.4 gives. The
   * name is the one the creature had as it dealt the damage (`GameState.combatDamagedByNames`). Read from the game history, so it works in a spell or an ability.
   */
  | { readonly kind: 'combatDamagedByNamed'; readonly name: string }
  /**
   * "Each opponent who lost life this turn", "each player who lost life this turn" (CR 119.3, 102.1, 102.2): the players `of` names (`eachPlayer` or `eachOpponent`) who have lost life
   * this turn (`SeatState.lifeLostThisTurn`, from damage, life loss and life paid, kept by `loseLifeBy`), still in the game, in the order of CR 101.4. Read as the effect applies, so
   * life lost after the ability went on the stack counts.
   */
  | { readonly kind: 'lostLifeThisTurn'; readonly of: PlayerSelector }
  /**
   * "Each opponent whose life total is less than half their starting life total" (CR 119.1, 102.2, 903.7): the players `of` names (`eachPlayer` or `eachOpponent`), still in the game,
   * whose life total is below half the life total the players started with (`GameSettings.startingLife`), in the order of CR 101.4. Read as it is asked, so the amount of a static
   * ability follows each change of life.
   */
  | { readonly kind: 'lifeBelowHalfStarting'; readonly of: PlayerSelector }
  /**
   * "Each opponent who drew two or more cards this turn", "each opponent who had two or more lands enter the battlefield under their control this turn" (CR 121.1, 400.7, 102.2): the
   * players `of` names (`eachPlayer` or `eachOpponent`) for whom the turn's count `what` is `atLeast` (a whole number from 1): `cardsDrawn` is the cards the player has drawn this turn
   * (`SeatState.cardsDrawnThisTurn`), `landsEntered` the lands that entered the battlefield under their control this turn, however they came (`TurnLog.entered`, which keeps a permanent
   * that has since left). Still in the game, in the order of CR 101.4. Read as the effect applies.
   */
  | {
      readonly kind: 'playersWithTurnCount';
      readonly of: PlayerSelector;
      readonly what: 'cardsDrawn' | 'landsEntered';
      readonly atLeast: number;
    }
  /**
   * "Each of your opponents who was dealt combat damage by this creature or a Dragon this turn" (CR 120.2a, 510.2): the players `of` names (`eachPlayer` or `eachOpponent`) who were
   * dealt combat damage this turn by `byThis` (the permanent of the ability, read under the id it has, CR 608.2h) or by a source that matches `by` as it was when it dealt the damage
   * (its card types, subtypes and, with `controller`, who controlled it relative to the controller of the ability: `you` or `opponent`), still in the game, in the order of CR 101.4.
   * Read from the turn log (`TurnLog.combatDamaged`); damage that was entirely prevented is not there. At least one of `byThis` and `by` is given, and `by` names `types`, `subtypes`
   * and `controller` and nothing else.
   */
  | {
      readonly kind: 'combatDamagedThisTurn';
      readonly of: PlayerSelector;
      readonly byThis?: true;
      readonly by?: ObjectFilter;
    };

/**
 * A target declaration (CR 115). "any target" is a creature, player, planeswalker or battle
 * (CR 115.4). Count defaults to exactly one.
 */
export interface TargetSpec {
  readonly id: string;
  /**
   * The slot exists only in the named branch of the spell's gift decision (D-135): a `true` slot is chosen only if it was promised,
   * a `false` slot only if it was not. Only a spell's slot of a face with Gift.
   */
  readonly ifGiftPromised?: boolean;
  /**
   * "Draw a card. If this spell was kicked, destroy target creature." (CR 702.33g, 601.2c, D-181): the slot exists only if the spell was kicked
   * (with `kicker`): a spell that was not kicked is cast as if it did not have it. Only a slot of a spell's own text, not of a modal one, of a
   * face with Kicker (not Multikicker), and the effect uses it only in the `then` of a `kicked` conditional.
   */
  readonly ifKicked?: true;
  /**
   * "Exile target artifact or enchantment. If you cast this spell during your main phase, you may exile up to one other target artifact or enchantment." (CR 601.2c, issue 244):
   * the slot exists only if the spell was cast during its controller's main phase (a main phase of a turn of that player, so they are the active player); a spell cast at any
   * other time is cast as if the slot was not in its text. Only a slot of a spell's own text, and the effect uses it only in the `then` of a `castInOwnMainPhase` conditional.
   */
  readonly ifCastInOwnMain?: true;
  /**
   * "Exile target artifact or enchantment. If this spell was kicked, exile target nonland permanent instead." (CR 601.2c: "a spell may require
   * alternative targets only if an alternative or additional cost was chosen for it", D-181): the slot exists only if the spell was not kicked, so a
   * kicked spell chooses the targets of its `ifKicked` slots only. As `ifKicked` for the rest, and used only in the `else` of a `kicked` conditional.
   */
  readonly unlessKicked?: true;
  readonly what:
    | { readonly kind: 'object'; readonly filter: ObjectFilter }
    | { readonly kind: 'player'; readonly filter: PlayerFilter }
    /**
     * "Any target" (CR 115.4), or "any target that isn't a Dinosaur" (Wrathful Raptors, CR 115.1, 205.3): with `excluding`, a creature, planeswalker or battle that the filter matches
     * is not a legal target (the filter has no zone, controller or owner; a player is never excluded: no player is a Dinosaur).
     */
    | { readonly kind: 'anyTarget'; readonly excluding?: ObjectFilter }
    /**
     * "Target player or planeswalker", "target opponent or planeswalker" (CR 115.1, 120.2, D-200): a player (`player`: any player, or an
     * opponent) or a permanent the filter matches. The filter names planeswalkers, battles or both and nothing else ("target player
     * or creature" is not a thing the engine reads), or is empty: any permanent ("target permanent or opponent", Mutated Cultist, issue 115). A chosen target is a player or an object, as for `anyTarget`, so `dealDamage` and every
     * selector that takes a target reads it either way; the controller of the object is named by `controllerOf` of the target.
     */
    | {
        readonly kind: 'playerOrObject';
        readonly player: PlayerFilter;
        readonly filter: ObjectFilter;
      }
    /**
     * "Up to three other target creatures from the battlefield and/or creature cards from graveyards" (CR 115.1, 115.2, 601.2c, 603.3d, D-270): one slot
     * whose targets are objects of two zones. A target is a permanent on the battlefield that `filter` matches or a card in a graveyard (any owner's) that
     * `card` matches; the same slot takes some of each, up to its `max`. `filter` has no zone (the battlefield) and `card` has `zone: 'graveyard'` and no
     * `other`, controller or stack kind. Every selector reads the chosen targets as objects; they are legal again as the ability resolves (CR 608.2b) only
     * where each now is (a card that left its graveyard is a new object, CR 400.7). Only `exile` reads such a slot, and a trigger's, so far.
     */
    | {
        readonly kind: 'objectOrGraveyardCard';
        readonly filter: ObjectFilter;
        readonly card: ObjectFilter;
      }
    /**
     * "Return target spell or creature to its owner's hand" (CR 115.1, 601.2c, 405.1, issue 81, Fatehold Charm): one slot whose target is a permanent on the battlefield that `filter`
     * matches (no zone) or a spell on the stack that `spell` matches (`stackKind: 'spell'`, no zone). The slot is legal again as the ability resolves (CR 608.2b) where each now is.
     */
    | {
        readonly kind: 'objectOrSpell';
        readonly filter: ObjectFilter;
        readonly spell: ObjectFilter;
        /**
         * "Target spell, nonland permanent, or card in a graveyard" (Endless Detour, CR 115.1, 601.2c, 404.1): a third kind of target, a card of any graveyard that this filter matches
         * (`zone: 'graveyard'`, no other, controller, owner or stackKind), as `objectOrGraveyardCard`'s `card`. The permanents come first, then the spells, then the cards.
         */
        readonly card?: ObjectFilter;
      };
  readonly min?: number;
  readonly max?: number;
  /**
   * "Any number of other target creatures you control phase out" (CR 115.1, 601.2c, D-234): none at least, and as many as there are legal targets at most; `min` and `max` are
   * left out. Not with `divide` (a division reads the total), `onePerOpponent` or `upToThatMany`.
   */
  readonly anyNumber?: true;
  /**
   * "Deals X damage divided as you choose among any number of target creatures" (CR 601.2d, D-145): the caster divides `total` among the
   * targets of this slot as the spell is cast, each target getting at least 1. `total` is read once, as the spell is cast ("where X is the
   * greatest power among creatures you control as you cast this spell"): any amount that reads the game then (no target), or the X a spell's own text announces ("pay X life"). `max`
   * left out means any number (at most `total`, as each target needs 1); `min` defaults to 0 here. With a total of 0 no target can be chosen.
   * Only a slot of a spell's own text or of an activated or triggered ability (CR 601.2d, 602.2b, 603.3d: the division is announced as the ability is put on
   * the stack), a reflexive ability included (CR 603.12: put on the stack as a triggered ability, Blaster Hulk), not of a mode; a `dealDividedDamage` effect of the same spell or
   * ability must name it.
   */
  readonly divide?: {
    readonly total: Amount;
    /**
     * "Distribute up to that many +1/+1 counters among any number of other target creatures" (CR 601.2d, 603.3d): the controller may divide fewer than `total` (each target
     * still gets at least 1, and none may be chosen); the shares add up to at most `total`, not exactly it.
     */
    readonly upTo?: true;
    /**
     * "If this spell's madness cost was paid, it deals X damage divided as you choose among those permanents and/or players instead" (Avacyn's Judgment, CR 601.2d, 702.35a, 608.2c): when the
     * spell was cast for the alternative cost `alternative` names, the caster divides `total` instead of the slot's own total. Read as the spell is cast, from the alternative cost the spell
     * was cast for (its X, when it has one, is announced before the targets are chosen). A spell of the face that lists that alternative cost only.
     */
    readonly ifCastFor?: { readonly alternative: 'madness'; readonly total: Amount };
  };
  /**
   * "For each opponent, exile up to one target nonland permanent that player controls" (CR 115.1, 601.2c, 603.3d, D-149): the slot takes at most
   * one target for each opponent of the controller who is still in the game, each controlled by that opponent: `what` is an `object`
   * filter whose `controller` is `opponent`, `min` is 0 or left out ("up to one": nobody has to be targeted) and `max` left out means one
   * for each opponent. Two targets controlled by the same player are not allowed. Only a slot of an ability or a spell with no `divide`.
   */
  readonly onePerOpponent?: true;
  /**
   * "Destroy any number of target tapped creatures with different controllers" (CR 115.1, 601.2c, 603.3d, Hylda group 3): no two targets of this slot are controlled by the same
   * player (the controllers may include the controller of the spell, unlike `onePerOpponent`). The slot takes any number of targets (`anyNumber`) or `max` of them, and the
   * most that can be chosen is one for each player still in the game. `what` is an `object` filter (permanents on the battlefield); with `onePerOpponent`, `divide`, `countX`
   * or `upToThatMany` it is refused. The controllers are read as the targets are chosen; a later change of control does not make a target illegal (CR 608.2b reads only the filter).
   */
  readonly differentControllers?: true;
  /**
   * "For each player, choose target nonenchantment, nonland permanent that player controls" (CR 115.1, 601.2c, 603.3d, Guff Rewrites History): with `differentControllers`, the slot must take
   * a target for each player who controls a legal one, not just any number of them (so exactly one for every player who has a choice, and none for a player who has none). The spell or
   * ability is still put on the stack when no player has a legal target. Only with `differentControllers` and `anyNumber`.
   */
  readonly everyController?: true;
  /**
   * "Return any number of target creature cards with total power 10 or less from your graveyard to the battlefield" (Reunion of the House, CR 115.1, 601.2c, 208.1): the
   * targets of this slot (`anyNumber`, objects) have total power of at most this number, each read as the creature or card it is now (a card in a graveyard has its printed
   * power, a characteristic-defining ability's value included, CR 604.3; a negative power subtracts). As the spell or ability resolves the total is read again: if it is more
   * than the limit the whole selection of this slot is illegal (CR 608.2b) and none of its targets is affected. A whole number, 0 or more; with `divide`, `countX`,
   * `onePerOpponent`, `differentControllers` or `upToThatMany` it is refused.
   */
  readonly totalPowerAtMost?: number;
  /**
   * "Target player shuffles up to three target cards from their graveyard into their library" (CR 115.1, 608.2b): the slot's targets are cards in the graveyard of
   * the player chosen for the earlier player slot this id names (`what` is an `object` filter of `zone` `graveyard`). A target of another player's graveyard is not
   * legal; as the spell or ability resolves, the cards are legal only while they are still in that player's graveyard.
   */
  readonly ownedByTarget?: string;
  /**
   * "Deals 4 damage to any target and 3 damage to each of up to two other targets" (CR 115.3, D-151): none of the targets of this slot may be a target
   * of the slot `differentFrom` names (an earlier slot of the same ability). The word "other" is what makes them different: two slots of an ability may
   * otherwise share a target.
   */
  readonly differentFrom?: string;
  /**
   * "Target creature an opponent controls deals damage equal to its power to another target creature that player controls" (CR 115.1, 109.4, 608.2b, Breaking of the Fellowship): every target of
   * this slot is a permanent controlled by the controller of the target of the earlier object slot this id names. They are chosen together (the decision's `group` is the controller), and as the
   * spell or ability resolves a target is legal only while it is controlled by the controller of that slot's target, when that target is still on the battlefield.
   */
  readonly sameControllerAs?: string;
  /**
   * "Destroy target nonland permanent of that player's choice that one of your opponents controls" (Bladegriff Prototype, CR 115.1, 603.3d, 109.4, ruling 2020-11-10): the player the event of the
   * trigger is about (`triggerPlayer`: the player dealt the combat damage) chooses the target of this slot as the ability is put on the stack, among the legal targets (the filter is read for the
   * controller of the ability, "your opponents"); the controller of the ability stays its controller (hexproof, ward, and who "you" is). If that player has left the game, the first opponent of the
   * controller in turn order who is still in the game chooses. Only a triggered ability with no modes whose event is about a player, and it is the only target slot.
   */
  readonly chosenBy?: 'triggerPlayer';
  /**
   * "Put a -1/-1 counter on target creature, two -1/-1 counters on another target creature, and three -1/-1 counters on a third target creature" (CR 115.3): also none of the
   * targets of these earlier slots of the same ability (`differentFrom` names the nearest one; a third target differs from both). Only with `differentFrom`.
   */
  readonly alsoDifferentFrom?: readonly string[];
  /**
   * "When you do, up to that many target creatures gain double strike" (CR 603.12, 601.2c, D-187): the slot takes up to as many targets as the
   * resolution that created this reflexive ability sacrificed permanents (none to that many); the number is fixed as the ability is created, and
   * the engine writes it into `max` (and a `min` of 0) of the ability that goes on the stack. Only a slot of a `reflexive` ability after a
   * `sacrifice`, with `min` and `max` left out.
   * `'discarded'` (Loamcrafter Faun, "you may discard one or more land cards. When you do, return up to that many target nonland permanent cards from your graveyard to your hand";
   * CR 603.12, 601.2c, 701.9): as many targets as the cards the resolution that created the reflexive ability discarded (`thisWay` `discarded`); only a slot of a `reflexive` ability with
   * `ifThisWay` `discarded`, which is created only when at least one was.
   */
  readonly upToThatMany?: true | 'discarded';
  /**
   * "Tap up to X target nonland permanents, where X is the number of cards looked at while scrying this way" (CR 603.3d, 701.22, D-513): the slot takes up to as many targets as
   * the number the trigger event carries (`triggerDamage`: the cards looked at by the scry, or the X announced for the cycling cost of "When you cycle this card", CR 702.29a), none to that many; the number is fixed as the ability is put on the stack, and the
   * engine writes it into `max` (and a `min` of 0) of the ability that goes on the stack. Only a slot of a triggered ability whose trigger is `scries` or `cycled`, with `min` and `max` left out.
   */
  readonly upToTriggerAmount?: true;
  /**
   * "Return up to X target Zombie cards from your graveyard to the battlefield, where X is the number of opponents you have" (CR 107.3c, 603.3d, 601.2c): the slot takes up to as many
   * targets as this amount is as the ability is put on the stack (none to that many); the number is fixed then, and the engine writes it into `max` (and a `min` of 0) of the ability that
   * goes on the stack. The amount reads the game only (no target, no announced X; the enters trigger of the permanent itself may read `enteredX`, CR 107.3m, "support X"): a count of objects, of opponents, and what is made of them. With 0 the ability has no target and, having
   * nothing else to do for it, is not put on the stack. Only a slot of a triggered ability, with `min` and `max` left out.
   */
  readonly upToAmount?: Amount;
  /**
   * "Return X target creature cards from your graveyard to your hand" (CR 107.3a, 601.2b, 601.2c, D-386): the slot takes exactly as many
   * targets as the X the caster announced for the spell. X is announced before the targets (CR 601.2b), so `chooseX` offers no X larger than the
   * number of legal targets, and with X = 0 the slot has no target (the spell is cast and does nothing for it). Only a slot of a spell's own text or of a mode of it (modes are chosen before X, CR 601.2b; not an
   * ability or a trigger), of a face whose costs have an X; `min`, `max`, `anyNumber`, `divide`, `onePerOpponent` and `upToThatMany` are left out.
   * A copy of the spell keeps the X (CR 707.10) and so the count.
   */
  readonly countX?: true;
}

// ---- Costs (CR 118)

export type Cost =
  | {
      readonly kind: 'mana';
      readonly symbols: readonly ManaSymbol[];
      /**
       * "Spend only mana of the chosen color to activate this ability." (issue 144, Throne of Eldraine; CR 602.2b): every mana that pays this cost is of the color the permanent chose as it
       * entered (an `asEntersChoose` of `color` on the same face); with no color chosen none can pay it. Only the mana cost of an ordinary activated ability.
       */
      readonly onlyChosenColor?: true;
      /**
       * "You may spend blue mana as though it were mana of any color to activate those abilities." (Grell Philosopher; CR 609.4b, 602.2b): blue mana (and no other) pays a symbol of
       * any color of this cost. Set on the copies of the abilities a `gainActivatedAbilitiesOf` with `blueAsAnyColor` gives, never written by a card.
       */
      readonly blueAsAnyColor?: true;
    }
  | { readonly kind: 'tap' }
  | { readonly kind: 'untap' }
  /**
   * "Exert ~" (issue 144, CR 701.43a, 701.43b): as the cost of a mana ability, the permanent itself does not untap during its controller's next untap step (the `restrict` of
   * `doesntUntap` of the exert of an attacker, `rules/exert.ts`). It may be exerted whether or not it is tapped and whether or not it was already exerted. No `exerted` event is
   * made: that event is of an exerted attacker, for the abilities linked to "You may exert ~ as it attacks". Only the cost of a mana ability, with the permanent itself.
   */
  | { readonly kind: 'exert' }
  /**
   * "Pay 2 life" (CR 119.4, 118.3), or (D-135) "Pay life equal to the number of colors in your commanders' color identity": an
   * `Amount` that reads the game as the ability is activated, once (the validator allows what an `amountIs` condition does:
   * no target, no X, no trigger). Only the cost of an activated ability takes an `Amount`; the costs of spells, mana
   * abilities, "unless pays" and "enters tapped unless you pay" are numbers.
   */
  | { readonly kind: 'payLife'; readonly amount: Amount }
  /**
   * "Pay X life" (CR 107.3a, 119.4, D-103): the X announced for the spell or ability, as an additional
   * cost to cast a spell (`CardFace.additionalCosts`) or a cost of an activated ability. Paid with the
   * rest of the life (the cast keeps at least 1 life, as for a fixed `payLife`, D-101). The caster
   * announces X as it is cast (`chooseX`), so X is offered only up to the life they can pay.
   */
  | { readonly kind: 'payXLife' }
  /**
   * "Discard X cards" (CR 107.3a, 701.9, 118.8, D-386): as an additional cost to cast a spell (`CardFace.additionalCosts`), the X announced
   * for the spell (`chooseX`), as many cards of the caster's hand as that, the caster's choice (all of the hand when it holds exactly that many). X is
   * offered only up to the number of cards in the hand besides the spell (CR 601.2b, 118.3). The cards are discarded when the other costs are paid
   * (CR 601.2h), after the targets were chosen, so a discarded card is no target of the spell. Not in the cost of an ability.
   */
  | { readonly kind: 'discardX' }
  /** "As an additional cost, you may exile any number of cards from your hand" (D-575). */
  | { readonly kind: 'exileFromHand'; readonly filter: ObjectFilter }
  | {
      readonly kind: 'sacrifice';
      /**
       * `{ kind: 'target', id }` (Enchanter's Bane, Star Athlete; CR 701.21a, 118.12a): in the cost of an `unlessPays` only, the permanent a target of the ability names ("unless that player sacrifices
       * it"), sacrificed by the player who pays, who must control it. Read when the effect resolves.
       */
      readonly what:
        | { readonly kind: 'this' }
        | { readonly kind: 'target'; readonly id: string }
        | ObjectFilter;
      /**
       * "Sacrifice two artifacts" (D-133): how many permanents are sacrificed, 2 or more; left out for one. Only in the
       * cost of an activated ability (not an additional cost of a spell or the cost of a mana ability), and not with
       * `this`. The player chooses among the permanents they control that match, with a `choosePermanent` decision of
       * purpose `sacrifice` and `forCost` (the engine takes them all when there are exactly that many). The sacrificed
       * permanents are what `sacrificedCost` names.
       */
      readonly count?: number;
      /**
       * "Sacrifice X creatures" (CR 107.3a, 602.2b, 118.3, D-488): the number of permanents sacrificed is the X announced as the ability is activated, 0 or more (with X = 0
       * nothing is sacrificed); X is offered only up to the number of permanents the player could sacrifice. The ability's effect reads that X. Only in the cost of an activated
       * ability (not an additional cost of a spell, not a mana ability), with a filter and never with `this` or `count`.
       */
      readonly countX?: true;
      /**
       * "As an additional cost to cast this spell, you may sacrifice one or more creatures" (CR 118.8, 601.2b, 601.2h, 701.21a, D-491): the caster chooses any number of the
       * permanents they control that match, none to all of them (none is the "may" declined), as the cost is paid after the mana. The spell is castable with none. Only an additional
       * cost of a spell (`CardFace.additionalCosts`), alone as its sacrifice, with a filter and never with `this`, `count` or `countX`. What was sacrificed is what the amount and
       * the condition `sacrificedAsCost` read.
       * D-583 (CR 602.2b, 701.21a): with `atLeastOne`, "Sacrifice one or more artifacts" in the cost of an activated ability (not a mana ability): the player chooses one to all of
       * the permanents they control that match as the cost is paid (nothing is chosen for zero, so with none that match the ability can't be activated, CR 118.3). In an activated ability `anyNumber` is
       * valid only with `atLeastOne`, and an additional cost of a spell has no `atLeastOne`.
       */
      readonly anyNumber?: true;
      /** D-583: with `anyNumber`, at least one permanent: "Sacrifice one or more artifacts" as the cost of an activated ability. Not for an additional cost of a spell. */
      readonly atLeastOne?: true;
      /**
       * "Sacrifice a Swamp and a Forest" (CR 701.21a, 118.3, 602.2b): one more permanent for each filter, each a different permanent from the others and from the one `what` names,
       * so `what` and `alongside` are the parts of one cost. A permanent that matches several parts pays only one of them (a land that is both a Swamp and a Forest is one land):
       * the cost can be paid when each part can be given its own permanent, and the answer must be such an assignment. Only the cost of an activated ability, with a filter in `what`
       * and no `count`, `countX` or `anyNumber`.
       */
      readonly alongside?: readonly ObjectFilter[];
    }
  /**
   * "Tap two untapped artifacts you control", "Tap three untapped Zombies you control" (D-133, CR 118.3): the player taps
   * `count` untapped permanents they control that match `filter`, as part of the cost of an activated ability. The
   * source may be one of them unless the filter says `other` ("tap another untapped creature"); a creature that came
   * under their control this turn may be tapped for it, because only its own {T} ability is held back by summoning
   * sickness (CR 302.6). With more candidates than `count` a `choosePermanent` decision of purpose `tap` and `forCost`
   * asks, with exactly as many the engine taps them. The filter's controller is the player (`you` or left out), its zone
   * the battlefield, and it does not say `tapped`. The engine pays it before the sacrifice and the discard and refuses it
   * together with a mana cost (the player could tap the permanents for mana first, see docs/ROADMAP.md), another tap cost
   * or `tapCreatures`; it differs from `tapCreatures` (Crew), which counts total power.
   */
  | { readonly kind: 'tapPermanents'; readonly filter: ObjectFilter; readonly count: number }
  /**
   * "Tap X untapped tokens you control" (Hazel of the Rootbloom, CR 118.3, 107.3, 602.2b, 605.3b): the player taps any number of untapped permanents they control that match `filter`,
   * as part of the cost of a mana ability; X is the number they tap, which they choose as the ability is activated (a mana ability never uses the stack, so X is not announced: it is
   * the length of the list the activation names, `Action.tappedMany`). X may be 0. As for `tapPermanents`, a creature that came under their control this turn may be tapped (CR 302.6:
   * only its own {T} ability is held back), and the source may be one of them only when its own cost leaves it untapped. Only in a mana ability whose production is
   * `anyCombinationTapped` (`validateCard`), and the other way round.
   */
  | { readonly kind: 'tapPermanentsX'; readonly filter: ObjectFilter }
  /**
   * "Remove any number of storage counters from this land" (Mage-Ring Network; CR 118.3, 122.1, 107.1b, 605.3b): the cost of a mana ability, which takes counters of the named kind off
   * its own permanent, as many as the player chooses: at least one, at most the permanent has. The number is chosen as the ability is activated (`Action.removed`; a mana ability uses no
   * stack to announce an X), and is what the production `perCounterRemoved` of the same ability counts. A permanent with none cannot pay it. Only in a mana ability that has that production, and
   * the other way round (`validateCard`), and never with another cost that removes or puts counters.
   */
  | { readonly kind: 'removeCountersAnyNumber'; readonly counter: string }
  /**
   * "Untap two tapped creatures you control" (CR 701.26b, 118.3, 602.2b): the player untaps `count` tapped permanents they control that match `filter`, as part of the cost of an
   * activated ability. Only a tapped permanent can be untapped, so a player with fewer than `count` of them cannot pay (CR 118.3). The costs are paid in the order the player likes
   * (CR 601.2h): this one is paid after the mana, so a creature tapped for the mana of the cost may be one of them, and a creature that came under the player's control this turn
   * may be untapped (CR 302.6: only its own {T} ability is held back). With more candidates than `count` a `choosePermanent` decision of purpose `untapCost` and `forCost` asks. A
   * permanent that would not untap (a stun counter, CR 122.1d) is untapped as every effect untaps it. The filter's controller is the player (`you` or left out), its zone the
   * battlefield, and it does not say `tapped`. Different from `untap` (the permanent the ability belongs to, {Q}); refused with another cost that taps permanents of a
   * filter, a crew cost or a blight cost, and in a mana ability, a spell's additional cost or an alternative cost.
   */
  | { readonly kind: 'untapPermanents'; readonly filter: ObjectFilter; readonly count: number }
  /**
   * "Blight 1" (D-407, CR 701.68): the player puts `count` -1/-1 counters on a creature they control, as part of the cost of an activated ability. The
   * player chooses the creature with a `choosePermanent` decision of purpose `blight` and `forCost` (the engine chooses when only one creature can take the
   * counters, and says so). A creature that can't have -1/-1 counters put on it (`cantHaveCounters`) is not a choice, and a player with no creature that can take
   * them can't pay (CR 701.68b). The source itself may be the creature, as it may be sacrificed after it was blighted. Paid with the sacrifice, after the permanents
   * to tap and before the sacrifice; refused with a crew cost (`tapCreatures`), another blight cost or in a mana ability or an alternative cost.
   * `optional` ("As an additional cost to cast this spell, you may blight 1", CR 118.8, 601.2b, 701.68a): the one form of a spell's additional cost (`CardFace.additionalCosts`): once the
   * mana is paid the caster chooses a creature they control that can take the counters, or none (the spell is cast without paying it, and with no creature that can take them nothing is asked).
   * When it is paid the spell remembers it (`StackData.blighted`), which the condition `additionalCostPaid` reads. Not in the cost of an activated ability or of Ward.
   * As the cost of Ward (CR 702.21a, 118.12a: "Ward—Blight 2") it is the only cost of the ward ability (`validateCard`): the player who controls the spell or ability chooses a creature they
   * control as they pay (a `choosePermanent` decision of purpose `blight`), and one who controls none that can take the counters can't pay (CR 701.68b), so it is countered.
   */
  | { readonly kind: 'blight'; readonly count: number; readonly optional?: true }
  /**
   * "Discard a card", "discard two cards" (CR 701.9, 118.8): the paying player chooses `count` cards
   * from their hand (the whole hand when it holds exactly that many), with a `chooseCards` decision
   * of purpose `discard` and `forCost` set. A player with fewer cards than `count` cannot pay (CR
   * 118.3). Run as an additional cost to cast a spell (`CardFace.additionalCosts`), as a cost of an
   * activated ability (not one that functions from the hand) and as the cost of Ward. The spell
   * being cast is on the stack, not in the hand, so it is never one of the cards discarded.
   */
  | {
      readonly kind: 'discard';
      readonly count: number;
      /**
       * "Discard a legendary card" (D-207, CR 701.9, 118.8): the cards that may be discarded are those of the hand the filter matches (types, supertypes,
       * colors; no zone, no controller). Only in a cost of an activated ability (an additional cost and Ward's discard take no filter).
       */
      readonly filter?: ObjectFilter;
      /**
       * "Discard another card named ~" (D-207): the card has the name of the permanent the ability belongs to, and is not that permanent (a card in the
       * hand). Only in a cost of an activated ability.
       */
      readonly named?: true;
      /**
       * "Discard a card with mana value X: Counter target spell with mana value X" (Kozilek, the Great Distortion; CR 202.3, 602.2b, 701.9, 118.8): the card discarded has the mana value of the
       * spell the first target slot of the ability chose (the targets are chosen before the costs are paid), so the target determines X. Only in a cost of an activated ability whose first
       * target slot is a spell on the stack, with a count of 1 and no filter, name, `hand` or `countX`. The question "may this be activated at all?" and the targets offered ask that some
       * card of the hand has the mana value of the spell (a card in the hand counts an {X} in its mana cost as 0, a spell counts the X it was cast with, CR 202.3e).
       */
      readonly manaValueOfTarget?: true;
      /**
       * "Discard your hand" (D-626, CR 701.9, issue 160): every card of the hand, none chosen; `count` is 0 and unread, and a player with an empty hand pays it with
       * nothing to discard. Only in a cost of an activated ability.
       */
      readonly hand?: true;
      /**
       * "Discard X cards" in the cost of an activated ability (issue 101, Gix, Yawgmoth Praetor; CR 107.3a, 602.2b, 701.9, 118.3): as many cards of the hand as the X announced as the
       * ability is activated, the player's choice (all of the hand when it holds exactly that many); X is offered only up to the number of cards in the hand. `count` is 0 and
       * unread, with no filter, name or `hand`. The ability's effect reads that X. Not an additional cost of a spell (that is `discardX`).
       */
      readonly countX?: true;
    }
  /**
   * "Behold a Jace" (CR 701.4, D-151): as an additional cost to cast a spell, reveal a matching
   * card from the caster's hand or choose a matching permanent they control. The filter describes
   * the card or permanent, with no zone or controller; not a cost of an activated ability.
   */
  | {
      readonly kind: 'behold';
      readonly filter: ObjectFilter;
      /**
       * "As an additional cost to cast this spell, reveal a colorless creature card from your hand" (Calamity of the Titans, Titan's Presence; CR 701.20a, 118.8, 601.2b): only a card of the
       * hand is revealed, never a permanent, and the spell remembers its mana value and power as it was revealed (`StackData.revealedCard`), which the amount `revealedCard` reads.
       */
      readonly handOnly?: true;
    }
  /**
   * "Discard this card" (CR 702.29a, Cycling): the source itself goes from the hand to the
   * graveyard, so there is no choice to make. Only valid on an ability that functions in the hand. `cycling` (D-179) marks the cost of a cycling
   * ability, which the engine writes itself when it expands Cycling and typecycling: paying it is cycling the card (CR 702.29c, 702.29f), which triggers
   * "when you cycle this card". A card cannot write it (`validateCard`).
   */
  | { readonly kind: 'discardThis'; readonly cycling?: true }
  /**
   * "Reveal this card from your hand" (CR 701.20a, 118.1, D-462): the source card is shown to every player as the cost is paid and stays in the hand, so
   * the ability can be activated again. Only valid on an ability that functions in the hand (Tetzimoc, Primal Death). The event `cardsRevealed` tells the table what the
   * card is.
   */
  | { readonly kind: 'revealThis' }
  /**
   * "Reveal the player you chose" (Stalking Leonin; CR 701.20a, 118.1, 602.2b): the player the permanent's controller chose secretly as it entered (`choosePlayer.secret`) is shown to every
   * player as the cost is paid. It can be paid only by the player who chose, while the permanent is on the battlefield: with no choice (a copy of the permanent, a permanent another player took
   * control of) it cannot. The effect then reads the player as `ObjectFilter.controller` 'chosenPlayer' in an `objectMatches`, even after the permanent left (CR 113.7a).
   */
  | { readonly kind: 'revealChosenPlayer' }
  /**
   * "Exile this card from your graveyard" (CR 118.1, 400.7, D-185): the source itself goes from its owner's graveyard to exile, so there is no
   * choice to make; paid with the rest of the cost that needs no mana and no choice. Only the cost of an activated ability that functions from
   * the graveyard (the engine writes it for Encore, CR 702.141a); the ability is on the stack when the card is already in exile, so the
   * effect reads the card as it last was in the graveyard (CR 113.7a, 608.2h).
   */
  | { readonly kind: 'exileThis' }
  /**
   * "Tap any number of untapped creatures you control with total power N or greater" (CR 702.122a,
   * Crew): the player chooses the creatures with a `choosePermanent` decision (`purpose: 'crew'`),
   * and their total power, as `derive` gives it, must be at least `totalPower`. The source itself is
   * never one of them ("other" untapped creatures). Summoning-sick creatures may be tapped for it:
   * it is not their own {T} ability (CR 302.6). The engine runs it alone in an ability's cost:
   * combined with a mana or sacrifice cost it is refused (see `docs/ROADMAP.md`).
   */
  | { readonly kind: 'tapCreatures'; readonly totalPower: number }
  /**
   * "Exile N cards from your graveyard" (CR 118.3, 406.1). Also the cost of a mana ability (Sunken Palace, "{1}{U}, {T}, Exile seven cards from your graveyard: Add {U}.", CR 605.3b, 601.2b): a fixed
   * number of cards (no `countX`, no `manaValueX`), paid as the ability is activated. By hand the activation names the cards (`Action.exiled`); when it names none, and when the payment planner
   * activates it, the oldest cards of the graveyard that the filter matches are exiled (the engine's default choice). It cannot be activated with fewer matching cards than that.
   */
  | {
      readonly kind: 'exileFromGraveyard';
      readonly filter: ObjectFilter;
      readonly count: number;
      /**
       * "{X}, {T}, Exile X cards from your graveyard: ..." (issue 102, Necropolis Fiend; CR 107.3a, 602.2b): the number of cards is the X announced for the ability (none for
       * X = 0). Only in the cost of an activated ability that has {X} in its mana cost; `count` is 1.
       */
      readonly countX?: true;
    }
  /**
   * "Put a creature card exiled with ~ into its owner's graveyard" (Shelob, Dread Weaver; CR 607.2a, 118.3, 602.2b, 400.7): as the cost of an activated ability of a permanent, the
   * player chooses one of the cards the permanent exiled with its linked ability (`exile.linked`) that are still in exile and that `filter` matches (a filter of cards in exile: card
   * types, subtypes, colors, mana value; no zone, controller or owner), and puts it into its owner's graveyard. The player chooses with a `chooseCards` decision of purpose `exile` and
   * `forCost` (the engine takes the card when only one can be chosen), and with no such card the ability cannot be activated (CR 118.3). Only the cost of an ordinary activated ability.
   */
  | { readonly kind: 'putLinkedExileInGraveyard'; readonly filter: ObjectFilter }
  /**
   * "Put a card an opponent owns from exile into that player's graveyard" (Void Attendant; CR 108.3, 118.3, 602.2b, 400.7, 404.1): as the cost of an activated ability, the player chooses
   * a face-up card in exile that an opponent of theirs owns and that `filter` matches (a filter of cards in exile: card types, subtypes, colors, mana value; no zone, controller or
   * owner) and puts it into its owner's graveyard. The player chooses with a `chooseCards` decision of purpose `exile` and `forCost` (the engine takes the card when only one can be
   * chosen), and with no such card the ability cannot be activated (CR 118.3). A card exiled face down cannot be chosen (`docs/ROADMAP.md`). Only the cost of an ordinary activated
   * ability of a permanent.
   * `count` (Ulamog's Nullifier, CR 608.2d, 118.3): "you may put two cards your opponents own from exile into their owners' graveyards. If you do, ...": that many cards, which may be owned
   * by different opponents, each put into its owner's graveyard; a player with fewer such cards cannot do it (CR 608.2d: an impossible option cannot be chosen). Only in the cost of a
   * `mayPay`, paid as `rules/pay-unless.ts` pays it. Left out, one card.
   */
  | {
      readonly kind: 'putOpponentExileInGraveyard';
      readonly filter: ObjectFilter;
      readonly count?: number;
    }
  | {
      readonly kind: 'removeCounters';
      /**
       * The kind of counter. Left out ("Remove a counter from this Equipment", "Remove three counters from among other artifacts, creatures, and planeswalkers you control", "Remove X
       * counters from an artifact or creature you control"; CR 118.3, 122.1, 602.2b): counters of any kind, the player choosing the permanent and the kind of each (a `chooseOption` decision
       * of purpose `counterPick` and `forCost`, asked while more than one counter could be the next; with no choice the engine removes them and says so). Only the cost of an ordinary
       * activated ability or of a keyword's activated ability (Equip): `validateCard` refuses it in a mana ability.
       */
      readonly counter?: string;
      readonly count: number;
      /**
       * "Remove X counters from an artifact or creature you control" (Moxite Refinery; CR 107.3a, 602.2b): the number of counters is the X announced for the ability (none for X = 0, and no
       * permanent is asked for then). `count` is 1. The ability has no {X} in its mana cost: this is the X it announces (the most is the most counters one permanent that matches has, or
       * all that match have without `fromOne`).
       */
      readonly countX?: true;
      /**
       * "Remove X counters from an artifact or creature you control" (CR 118.3, 122.1): all the counters come off the one permanent `among` matches that the player chooses (the first
       * counter they pick decides it), which must have at least as many as the cost asks. Needs `among`.
       */
      readonly fromOne?: true;
      /**
       * "Remove two +1/+1 counters from among creatures you control" (Federation Fleet deck, group D, CR 118.3, 122.1, 602.2b): the counters come off the permanents on the battlefield the filter
       * matches (the player's own: `controller` is `you` or left out), the player choosing the permanent for each counter (a `choosePermanent` decision of purpose `removeCountersCost`
       * and `forCost`, asked once for each counter while more than one permanent could give it; with no choice the engine removes them and says so). The cost can't be paid with fewer than
       * `count` counters of the kind among them (CR 118.3). Only the cost of an ordinary activated ability of a permanent: no mana ability, no cost next to a crew, blight or untap cost, and
       * the filter names no zone, owner or stack kind.
       */
      readonly among?: ObjectFilter;
      /**
       * "Remove a counter from a nonland permanent you control" (O'aka, Traveling Merchant; Scholar of New Horizons; CR 118.3, 122.1, 602.2b): with `among`, one counter of any kind
       * comes off one permanent the filter matches (the player's own); the player chooses the permanent and the kind together (a `chooseOption` decision of purpose `counterPick` and
       * `forCost`, not asked when only one counter could be taken). `counter` is the empty string and `count` is 1. The cost can't be paid when none of those permanents has a counter.
       * The same limits as `among` hold (an ordinary activated ability, one such cost).
       */
      readonly anyKind?: true;
    }
  /**
   * The loyalty symbol of a loyalty ability (CR 606.2, 606.4, 606.5, D-200): `change` is the number of loyalty counters the permanent
   * the ability belongs to gets (positive, "[+1]") or loses (negative, "[-2]"), 0 for "[0]", and the string `'x'` for "[-X]" (X is announced
   * as the ability is activated, CR 107.3a, and is at most the permanent's loyalty). An activated ability with this cost is a loyalty ability
   * (CR 606.2): it is activated only at sorcery timing, and only once a turn for each permanent, by the ones who control it, whatever
   * ability it is (CR 606.3, `GameState.turnLog.activated`); a negative cost cannot be paid with fewer loyalty counters than it removes
   * (CR 606.6). The cost of an ability of a planeswalker (a face or a token) on the battlefield, at most one in an ability, never with
   * `oncePerTurn` or `functionsIn`.
   */
  | { readonly kind: 'loyalty'; readonly change: number | 'x' }
  /**
   * "Put a page counter on this artifact" as a cost (D-139, CR 118.3, 122.1): `count` counters of the named kind are put on the permanent
   * the ability belongs to as the ability is activated (a counter is named as the engine writes it: "page", "+1/+1", ...). Paid with the
   * {T} and the life, before the mana, so the counters are there when anything triggers from them (a state trigger, CR 603.8).
   * Only the cost of an activated ability of a permanent on the battlefield.
   */
  | { readonly kind: 'putCounters'; readonly counter: string; readonly count: number }
  /**
   * "Remove all charge counters from this artifact" (Geometric Nexus; CR 118.3, 122.1, 602.2b): every counter of the named kind comes off the permanent the ability belongs to as the
   * ability is activated, however many there are, none included (the cost is paid all the same, CR 118.3). How many came off is remembered for the effect, which reads it with the
   * amount `countersRemovedAsCost` ("the number of charge counters removed this way"). Only the cost of an ordinary activated ability of a permanent on the battlefield (`validateCard`
   * refuses it in a mana ability), and the counters can't be paid when they can't be removed (`counterRemovalLocked`).
   */
  | { readonly kind: 'removeAllCounters'; readonly counter: string }
  /**
   * "{6}, Roll a d8: Monstrosity X, where X is the result" (Clay Golem; CR 706.1, 706.2, 602.2b, 118.3): the controller rolls one die of `sides` sides as the ability is activated,
   * with the other costs that need no mana; the roll is a draw of the seeded generator and a `dieRolled` event, so "whenever you roll a die" triggers from it. The result is
   * remembered with the ability on the stack and is what the amount and the condition `dieResult` read as it resolves ("the result"). The cost can always be paid. Only the cost of an
   * ordinary activated ability (`validateCard` refuses it in a mana ability), once.
   */
  | { readonly kind: 'rollDie'; readonly sides: number }
  /**
   * "{T}, Mill a card: Add {C}" (CR 701.17a, 701.17b, 118.3, D-208): the cost of a mana ability: the top `count` cards of the controller's library go to their
   * graveyard. A player cannot pay it with fewer cards in the library (CR 701.17b). Only in the cost of a mana ability (`validateCard`).
   */
  | { readonly kind: 'mill'; readonly count: number }
  /**
   * "{E}{E}" as a cost (CR 107.14, 122.1, D-209): the payer removes `count` energy counters from themselves. A player with fewer cannot pay it (CR 118.3).
   * The cost an `unlessPays` or a `mayPay` effect asks the player to pay ("discard a card at random unless you pay {E}{E}"), and (issue 105, "Pay {E}{E}: ...") the cost of an
   * activated ability and of a mana ability; the supported gate refuses it as the cost of a spell.
   */
  | {
      readonly kind: 'energy';
      readonly count: number;
      /**
       * "Pay X {E}" (Sphinx of the Revelation, issue 114; CR 107.3a, 107.14, 118.3, 602.2b): the number of energy counters is the X announced as the ability is activated (none for
       * X = 0); X is offered only up to the energy the player has. `count` is 1 and unread. Only in the cost of an ordinary activated ability (not a mana ability, a spell's cost or
       * the cost of an offer); the ability's effect reads that X.
       */
      readonly countX?: true;
    }
  /**
   * "You may pay an amount of {E} equal to that permanent's mana value" (issue 105, Confiscation Coup; CR 107.14, 118.3, 608.2c): the energy the `mayPay` asks for is `amount`, worked out
   * once as the instruction resolves into a plain `energy` cost the question and the payment read (`rules/life-amounts.ts`). Only in the cost of a `mayPay`; an amount of 0 or less is
   * a cost of no energy, still asked (CR 118.5: Jolted Awake returns a card with mana value 0 for no energy). Satya, Aetherflux Genius (CR 118.12a, 118.5): also the cost of an `unlessPays` ("sacrifice that token unless you pay an amount of {E} equal to its
   * mana value"), where an amount of 0 or less is a cost of no energy, still asked.
   */
  | { readonly kind: 'energyAmount'; readonly amount: Amount }
  /**
   * "Return an artifact you control to its owner's hand" as a cost (D-139, CR 118.3, 701.21a analogue): `this` returns the permanent
   * the ability belongs to; a filter names the permanents the player may choose among (the ones they control, on the battlefield),
   * `count` of them (2 or more; one is the default). With more candidates than are needed a `choosePermanent` decision of purpose
   * `bounce` and `forCost` asks, with exactly as many the engine returns them. Each goes to its owner's hand (CR 108.3); a token
   * ceases to exist (CR 111.7); a commander's owner may put it into the command zone instead (CR 903.9b: a `commanderZone`
   * question asked in the middle of the activation, answered before the rest of the cost is paid). Paid after the sacrifice and
   * before the discard. Only the cost of an activated ability.
   */
  | {
      readonly kind: 'returnToHand';
      readonly what: { readonly kind: 'this' } | ObjectFilter;
      readonly count?: number;
      /**
       * "Put this creature on the bottom of its owner's library" as a cost (CR 118.3, 401.4, 108.3): the permanent the ability belongs to goes to the bottom of its
       * owner's library instead of their hand (a commander's owner may still put it into the command zone, CR 903.9b). Only with `what` `this`.
       */
      readonly toLibraryBottom?: true;
    }
  /**
   * "Exile a face-down permanent you control face up" as a cost (Primordial Mist; CR 118.3, 406.3, 708.9, 602.2b): the player chooses one permanent they control on the battlefield that
   * `filter` matches (with more candidates than one a `choosePermanent` decision of purpose `exileCost` and `forCost` asks; with exactly one the engine takes it) and it goes to
   * exile, face up (a face-down permanent is revealed as it moves, CR 708.9; a token ceases to exist). The card it becomes in exile is what `moved` names in the effect of the
   * ability (CR 400.7: "that card"), so a `mayPlay` of `moved` lets its controller play it. Paid with the return cost's pieces, after the sacrifice and before the discard. Only the
   * cost of an activated ability of a permanent; `filter` names the battlefield and the player's own permanents, no owner or stack kind.
   */
  | { readonly kind: 'exilePermanent'; readonly filter: ObjectFilter };

/** The named alternative costs that are paid with mana instead of the mana cost (D-121). */
export type NamedAlternativeKind =
  | 'overload'
  | 'evoke'
  | 'dash'
  | 'bestow'
  | 'spectacle'
  | 'freerunning'
  | 'escape'
  | 'harmonize'
  | 'madness'
  | 'miracle'
  | 'foretell'
  | 'morph'
  | 'disguise'
  | 'tapPermanents'
  | 'sacrificeFromGraveyard'
  | 'sacrificePermanents'
  | 'payLife'
  | 'payMana'
  | 'impending'
  | 'blitz';

/**
 * What a permanent remembers about how it got onto the battlefield (D-121, D-124): that its evoke, dash or
 * escape cost was paid as its spell was cast, or that it was returned by unearth (CR 702.84a, an ability, not a
 * cast). Each is the new object's own: any zone change makes a new object without it (CR 400.7).
 */
export type PermanentAlternativeKind =
  | Extract<NamedAlternativeKind, 'evoke' | 'dash' | 'escape' | 'bestow' | 'impending' | 'blitz'>
  | 'unearth'
  | 'suspend';

/**
 * An alternative cost a card's text lets its controller pay rather than its mana cost (CR 118.9),
 * on `CardFace.alternativeCosts`: a list with at most one of each kind (CR 118.9a: one applies to a
 * spell as it is cast, and the caster names it with the action, CR 601.2b).
 * - `free`: "You may cast this spell without paying its mana cost" (CR 118.9), usually with a
 *   condition ("If you control a commander, ...", CR 903.3d);
 * - `overload` (D-121, CR 702.96): the `cost` (mana only, no X) is paid instead of the mana cost,
 *   and the spell's text changes: each "target" becomes "each", so it has no targets. The change is
 *   made by the engine from the face's spell text (`ast/overload.ts`), which `validateCard` checks
 *   it can make.
 * - `evoke` (D-121, CR 702.74): the `cost` (and, with `exileFromHand`, the exile of a card of the hand) is paid instead of the mana cost of a permanent spell, and the
 *   permanent that spell becomes has "When this permanent enters, if its evoke cost was paid, its
 *   controller sacrifices it": the engine adds that triggered ability to a permanent that entered from an
 *   evoked spell (`GameObject.alt`, `rules/derive-alt.ts`), so the card lists only the cost.
 * - `dash` (D-121, CR 702.109): the `cost` is paid instead of the mana cost of a creature spell; the
 *   permanent has haste as long as its dash cost was paid, and a delayed triggered ability created as
 *   the spell resolves returns it to its owner's hand at the beginning of the next end step (the engine
 *   adds both: `GameObject.alt`, `GameState.delayedTriggers`, `rules/derive-alt.ts`).
 * - `bestow` (CR 702.103, not checked against the rules text): the `cost` is paid instead of the mana cost of a creature spell; the spell is an Aura enchantment
 *   spell, not a creature spell, with "enchant creature" (it targets a creature), and if that target is illegal as it resolves it resolves as a creature instead (CR 702.103e). The
 *   permanent is an Aura enchantment, not a creature, only while it is attached, and a bestow permanent that becomes unattached stays as a creature (CR 702.103f). The engine reads
 *   all of it from `GameObject.alt` and `attachedTo` (`rules/derive-alt.ts`, `rules/attach.ts`), so the card lists only the cost.
 * - `spectacle` (D-124, CR 702.137a): the `cost` is paid instead of the mana cost of a spell, but only if an
 *   opponent lost life this turn. The engine reads that condition itself (`GameState` seats'
 *   `lifeLostThisTurn`, at the first casting step), so the card lists only the cost; a `condition` of the
 *   card is read as well.
 * - `freerunning` (CR 702.173a, 118.9, 601.2b, Petty Larceny): the `cost` is paid instead of the mana cost of a spell, but only if the caster dealt combat damage to a player this turn
 *   with an Assassin or a commander they controlled. The engine reads that condition itself (`TurnLog.combatDamaged`, at the first casting step), so the card lists only the cost.
 * - `escape` (D-124, CR 702.138): the card is cast from its owner's graveyard (the only alternative that is
 *   cast from there besides flashback), paying `cost` (mana only) instead of the mana cost and exiling `exile`
 *   other cards from that graveyard as part of the cost; the caster chooses them (`chooseCards`, purpose
 *   'exile'). The spell is an ordinary spell otherwise: it goes to the graveyard when it leaves the stack, and
 *   the permanent remembers that it escaped (`GameObject.alt`), which the `escaped` condition and the
 *   `ifEscaped` flag of `entersWithCounters` read ("escapes with a +1/+1 counter", CR 702.138c).
 * - `harmonize`: CR 702.180a, the card is cast from its owner's graveyard by paying `cost` (mana, an {X} allowed, CR 107.3a) instead of its mana cost,
 *   and the caster may tap one untapped creature they control to reduce the total cost by that creature's power in generic mana (chosen as the cost is
 *   announced, `StackData.harmonizeTap`); the spell is exiled instead of going anywhere else as it leaves the stack. Only on an instant or a sorcery.
 * - `madness` (D-128, CR 702.35): the `cost` (mana only; an {X} is allowed, CR 107.3a, announced as the card is cast) is paid instead of the mana cost, but only when the
 *   card is cast as its madness trigger resolves: a card with it that would be discarded is exiled instead (a
 *   replacement the engine applies to every discard), and its owner may then cast it from exile for this cost
 *   or put it into the graveyard. It is never offered as a cast from a hand. On a card that is not a land.
 * - `miracle` (D-274, CR 702.94): the `cost` (mana only; an {X} is allowed, CR 107.3a) is paid instead of the mana cost, but only when
 *   the card is cast as its miracle trigger resolves: its owner may reveal the card as they draw it when it is the first card they have
 *   drawn this turn, and when they do, the trigger lets them cast it from the hand for this cost. It is never offered as a cast from a
 *   hand. On a card that is not a land.
 * - `foretell` (D-128, CR 702.143): the `cost` (the foretell cost, mana only, no X) is paid instead of the mana
 *   cost to cast the card from exile, after the turn it was foretold has ended. The card is put there face down
 *   by the special action the engine derives from this entry: "any time you have priority during your turn, pay
 *   {2} and exile this card from your hand face down". It is never offered as a cast from a hand. On a card that
 *   is not a land.
 * - `morph` (CR 702.37a, 702.37c, 708.4): the `cost` (mana only, no X) is the MORPH cost, paid to turn the permanent face up (CR 702.37e); the cast it allows is of the card as a 2/2
 *   face-down creature spell with no name, text or mana cost, paying {3} rather than its mana cost, from any zone the card could be cast from. The engine adds the {3}, the
 *   face-down status of the spell and of the permanent it becomes, and the special action; the card lists only the morph cost. On a creature card (CR 701.40b: a face-down
 *   permanent is a creature).
 * - `disguise` (CR 702.168a, 702.168c, 708.4): as `morph`, with the DISGUISE cost (mana only, no X) that turns the permanent face up (CR 702.168d); the face-down creature is a 2/2
 *   with ward {2} (CR 702.168a). On a creature card.
 * - `tapPermanents` (D-149, CR 118.9): "You may pay {W} and tap four untapped creatures you control with flying rather than pay this
 *   spell's mana cost": the `cost` (mana only, no X) is paid instead of the mana cost, and the caster also taps `count` untapped
 *   permanents they control that match `filter` as part of it (CR 118.3, 601.2h). A permanent that came under their control this
 *   turn may be tapped for it (CR 302.6: only its own {T} ability is held back by summoning sickness). The engine pays the mana
 *   first and plans it so as to leave enough permanents to tap; then the caster chooses which (a `choosePermanent` decision of
 *   purpose `tap` and `forCost`, none when exactly `count` qualify). The filter's controller is `you` or left out, its zone the
 *   battlefield, and it does not say `tapped`. Not with Convoke, Improvise or Delve, and not on a land.
 * - `sacrificeFromGraveyard` (issue 159, CR 118.9, 601.2h, 701.21a): "You may cast this creature from your graveyard by paying {B}{B} and sacrificing two creatures rather than
 *   paying its mana cost": the card is cast from its owner's graveyard, the `cost` (mana only, no X) is paid instead of the mana cost, and the caster also sacrifices
 *   `count` permanents they control that match `filter` as part of it (the sacrifice is chosen with the same question as the sacrifice of an additional cost). The spell is an
 *   ordinary spell otherwise: it goes to the graveyard when it leaves the stack. Not on a land; not with Convoke, Improvise or Delve.
 * - `sacrificePermanents` (CR 118.9, 601.2h, 701.21a, Flare of Malice): "You may sacrifice a nontoken black creature rather than pay this spell's mana cost": cast from the hand (or any zone the
 *   card is cast from), the `cost` (mana only, no X, possibly none) is paid instead of the mana cost, and the caster also sacrifices `count` permanents they control that match `filter`
 *   as part of it, chosen as the sacrifice of an additional cost is. Not on a land; not with Convoke, Improvise or Delve.
 * - `payLife` (CR 118.9, 118.4, 119.4, 601.2b, 601.2h, Snuff Out): "If you control a Swamp, you may pay 4 life rather than pay this spell's mana cost": cast from the hand (or any zone the card
 *   is cast from), the `cost` (mana only, {0} when there is none besides the life) is paid instead of the mana cost, and the caster also pays `life` life as part of it (a player can pay
 *   life only if their life total is at least that much, CR 119.4). The spell is an ordinary spell otherwise. Not on a land; not with Convoke, Improvise or Delve.
 * - `impending` (issue 81, CR 702.176a, Overlord of the Mistmoors): the `cost` (mana only, no X) is paid instead of the mana cost of a permanent spell, and the permanent it becomes enters
 *   with `counters` time counters, is not a creature while it has one, and loses one at the beginning of its controller's end step (the engine reads all of it from `GameObject.alt` and
 *   the counters, `rules/derive-alt.ts`, so the card lists the cost and the number).
 * - `blitz` (CR 702.152a, not checked against the rules text): the `cost` (mana only, no X) is paid instead of the mana cost of a creature spell, and the caster also discards `discard` cards
 *   from their hand as part of it ("Blitz—{2}{R}{R}, Discard a card."; none when left out). The permanent it becomes has haste and "When this creature dies, draw a card" as long as its blitz cost
 *   was paid, and a delayed triggered ability created as the spell resolves sacrifices it at the beginning of the next end step (the engine adds all three: `GameObject.alt`,
 *   `GameState.delayedTriggers`, `rules/derive-alt.ts`). A copy of the permanent (not of the spell) has none of it. It is cast from the hand, and from the graveyard when the card
 *   has the `castFromGraveyard` static ability with `using: 'blitz'`.
 * The `castSpell` action chooses one with `alternative`; the card is cast from the zones it could be
 * cast from anyway. Additional costs, commander tax and cost reductions still apply to it (CR
 * 118.9d, 601.2f, 903.8). `condition` is read for the player casting, with the card as the source;
 * left out, the cost may always be paid. Flashback is a keyword (`Keyword` `flashback`).
 */
export type AlternativeCost =
  | {
      readonly kind: 'free';
      readonly condition?: Condition;
    }
  | {
      readonly kind: Exclude<
        NamedAlternativeKind,
        | 'escape'
        | 'tapPermanents'
        | 'sacrificeFromGraveyard'
        | 'sacrificePermanents'
        | 'payLife'
        | 'impending'
        | 'blitz'
      >;
      /**
       * `payMana` is "You may pay {1}{B} rather than pay this spell's mana cost" (Baleful Mastery, CR 118.9, 601.2b, 601.2f): the mana `cost` is paid in place of the mana cost, with no
       * other effect on the spell; a condition on the alternative cost paid is `castForAlternative`.
       */
      readonly cost: readonly Cost[];
      /**
       * `evoke` only (CR 702.74a, 118.9, 601.2b, 601.2h: "Evoke—Exile a red card from your hand"): besides the `cost` (mana, {0} when it has none) the caster exiles one other card
       * from their hand that matches the filter, chosen as the spell is cast (`chooseCards`, purpose `additionalExile`). The cost can be paid only while such a card is in the hand; the
       * card cast is never that card (it is on the stack by then, CR 601.2a).
       */
      readonly exileFromHand?: ObjectFilter;
      /**
       * `morph` only (CR 702.37b, Megamorph): the `cost` is a megamorph cost, which is a morph cost, and as the permanent is turned face up for it a +1/+1 counter is put on it. Not for a
       * permanent turned face up some other way (a manifested one is turned up for its mana cost, CR 701.40b).
       */
      readonly megamorph?: true;
      readonly condition?: Condition;
    }
  | {
      readonly kind: 'blitz';
      readonly cost: readonly Cost[];
      /** The cards of the caster's hand discarded as part of the cost (CR 118.3, 701.9a): at least 1; absent for none. */
      readonly discard?: number;
      readonly condition?: Condition;
    }
  | {
      readonly kind: 'impending';
      readonly cost: readonly Cost[];
      /** The time counters the permanent enters with: at least 1. */
      readonly counters: number;
      readonly condition?: Condition;
    }
  | {
      readonly kind: 'tapPermanents';
      readonly cost: readonly Cost[];
      /** The permanents tapped as part of the cost (D-149): untapped ones the caster controls that match. */
      readonly filter: ObjectFilter;
      /** How many: at least 1. */
      readonly count: number;
      readonly condition?: Condition;
    }
  | {
      readonly kind: 'sacrificeFromGraveyard';
      readonly cost: readonly Cost[];
      /** The permanents sacrificed as part of the cost (issue 159): ones the caster controls that match. */
      readonly filter: ObjectFilter;
      /** How many: at least 1. */
      readonly count: number;
      readonly condition?: Condition;
    }
  | {
      readonly kind: 'sacrificePermanents';
      /** The mana paid besides the sacrifice: {0} for "You may sacrifice a nontoken black creature rather than pay this spell's mana cost" (Flare of Malice). */
      readonly cost: readonly Cost[];
      /** The permanents sacrificed as part of the cost (CR 118.9, 601.2h, 701.21a): ones the caster controls that match. */
      readonly filter: ObjectFilter;
      /** How many: at least 1. */
      readonly count: number;
      readonly condition?: Condition;
      /**
       * Emerge (CR 702.119a, 702.119b): "Emerge [cost]": the total cost is reduced by an amount of generic mana equal to the sacrificed permanent's mana value (never the
       * colored mana, CR 601.2f). The permanent is chosen as the cost is announced (CR 702.119c, 601.2b, before X and the targets: `StackData.emergeSacrifice`), stays on the
       * battlefield while the cost is worked out and the mana paid, and is sacrificed as the total cost is paid (CR 601.2h). Only with `count` 1.
       */
      readonly reduceByManaValue?: true;
    }
  | {
      readonly kind: 'payLife';
      /** The mana paid besides the life: {0} for "You may pay 4 life rather than pay this spell's mana cost" (Snuff Out). */
      readonly cost: readonly Cost[];
      /** The life paid as part of the cost (CR 118.4): a positive whole number. */
      readonly life: number;
      readonly condition?: Condition;
    }
  | {
      readonly kind: 'escape';
      readonly cost: readonly Cost[];
      /** How many OTHER cards of the caster's graveyard are exiled as part of the cost: at least 1 (CR 702.138a). */
      readonly exile: number;
      readonly condition?: Condition;
    };

// ---- Tokens (CR 111)

/** A token defined by the effect that creates it (CR 111.3): its characteristics and abilities. */
/** The values of one half of a Room (CR 709.5b): its printed characteristics and abilities. */
export interface DoorValues {
  readonly characteristics: Characteristics;
  readonly abilities: readonly Ability[];
}

export interface TokenDefinition extends Characteristics {
  readonly abilities: readonly Ability[];
  /**
   * The back face of a double-faced token (CR 111.10i, 701.27a, issue 81: the Incubator token): the permanent is the same object when it transforms, so counters and the rest stay. The back face
   * has no back face of its own. `transform` turns the token over; the characteristics and abilities of the face that is up are the ones it has (layer 1).
   */
  readonly back?: Omit<TokenDefinition, 'back' | 'prepareOf'>;
  /** The two halves of a token copy of a Room (CR 709.5, 709.5b: part of the copiable values). Only the engine sets it, when it copies. */
  readonly doors?: readonly [DoorValues, DoorValues];
  /** The card whose prepare spell a token copy of a preparation card has (CR 722.2b, D-225). Only the engine sets it, when it copies. */
  readonly prepareOf?: CardId;
  /** Set by the engine on a token that is a copy (CR 707.2): the view marks the permanent as a copy. */
  readonly copy?: true;
}

/** Predefined tokens (CR 111.10) the engine knows by name. See `cards/tokens.ts`. */
export type TokenPreset =
  | 'Treasure'
  | 'Food'
  | 'Clue'
  | 'Gold'
  | 'Map'
  | 'Gingerbrute'
  | 'Tarmogoyf'
  | 'Incubator'
  | 'Lander'
  | 'Wicked Role'
  | 'Virtuous Role'
  | 'Monster Role'
  | 'Royal Role'
  | 'Sorcerer Role'
  | 'Junk'
  | 'Blood'
  | 'Powerstone';

export type TokenSpec =
  | { readonly kind: 'preset'; readonly preset: TokenPreset }
  | {
      readonly kind: 'custom';
      readonly definition: TokenDefinition;
      /**
       * "Create an X/X blue Illusion creature token, where X is the mana value of the exiled card" (D-231, CR 111.4): the power and the toughness of the token are this amount, read
       * as the token is created (the numbers of `definition` are placeholders).
       */
      readonly ptAmount?: Amount;
    }
  /**
   * "Create a token that's a copy of target creature" / "of it" (CR 707.2, 111.4): a token with the
   * copiable values of the permanent `object` names (printed characteristics as modified by copy
   * effects; not counters, damage, attachments or other effects), so it is legendary if the
   * original is. Read from last-known information when the permanent has left the battlefield.
   * `object` is `this`, a `target` or the `triggerSubject` permanent.
   */
  | {
      readonly kind: 'copyOf';
      readonly object: ObjectRef;
      /**
       * "..., except it's a Spirit in addition to its other types" (D-230, CR 707.9b, 205.1b): the token has these creature types besides the ones it copies; they are part of
       * the token's copiable values (a copy of it has them).
       */
      readonly addSubtypes?: readonly Subtype[];
      /**
       * "..., except it's a 4/4 Dragon creature with flying in addition to its other types" (issue 103, CR 707.9b, 707.9d): the token has these card types besides the ones it
       * copies, part of its copiable values. Never empty.
       */
      readonly addTypes?: readonly CardType[];
      /**
       * "..., except it's an artifact and it loses all other card types" (Espers to Magicite, CR 707.9b): the copy has exactly these card types, instead of the ones it copies; its creature
       * types go with the creature type it loses (the subtypes of the types it keeps stay). Part of the copiable values. Never empty, and not with `addTypes`.
       */
      readonly setTypes?: readonly CardType[];
      /**
       * "..., except it's a 4/4 black Zombie" (D-382, CR 707.9b, 707.9d): the copy is exactly these creature types, instead of the ones it copies (the other subtypes of the
       * original stay: they belong to card types the copy keeps). A characteristic-defining ability that defines creature types (changeling) is not copied. Not with `addSubtypes`.
       */
      readonly setCreatureTypes?: readonly Subtype[];
      /** "..., except it's black" (D-382, CR 707.9b, 707.9d): the copy is exactly these colors; a color-defining ability (devoid) is not copied. */
      readonly setColors?: readonly Color[];
      /**
       * "..., except their power is half that creature's power and their toughness is half that creature's toughness. Round up each time." (Saw in Half, CR 707.9b, 107.1a, 608.2h): the
       * copy has half the power and half the toughness the copied object had, rounded up, as it was (its last-known information when it has left the battlefield: power and toughness with
       * every effect and counter on it). Part of the copiable values. Not with `setPt`.
       */
      readonly halfPt?: true;
      /** "..., except it's 4/4" (D-382, CR 707.9b, 707.9d): the copy has this power and toughness; a characteristic-defining ability that defines either is not copied. */
      readonly setPt?: { readonly power: number; readonly toughness: number };
      /**
       * "..., except its power is equal to the total power of those creatures, its toughness is equal to the total toughness of those creatures" (Benthic Anomaly, issue 115; CR 707.9b,
       * 707.9d, 608.2h): the amounts are read once, as the token is created, and become the copy's power and toughness, part of its copiable values as `setPt`'s are. Not with `setPt`
       * or `halfPt`.
       */
      readonly ptAmounts?: { readonly power: Amount; readonly toughness: Amount };
      /** "..., except it has no mana cost" (D-382, CR 707.9b, 202.1b): the copy's mana cost is nothing, so its mana value is 0. */
      readonly noManaCost?: true;
      /** "..., except it's not legendary" (Galadriel group 3, CR 707.9b, 205.4a): the copy does not have the supertype legendary; its other supertypes stay. Only `true`. */
      readonly notLegendary?: true;
      /**
       * "..., except its starting loyalty is 1" (Galadriel group 3, CR 707.9b, 306.5b): the copy's loyalty, a copiable value, is this number, so a token copy of a planeswalker
       * enters with that many loyalty counters. A whole number from 0; a copy of anything that is not a planeswalker has no loyalty counters to enter with, so the exception
       * does nothing to it.
       */
      readonly startingLoyalty?: number;
      /** "... and it has \"When this token leaves the battlefield, return the exiled card to its owner's graveyard\"" (D-230, CR 707.9b): the abilities the token has besides the ones it copies. */
      readonly abilities?: readonly Ability[];
      /**
       * The token remembers the cards the effect before this one in the sequence put into exile (`moved`) as its linked exile (D-230, CR 607.2a): the ability the token has
       * reads them with `linkedExile` ("return the exiled card"). The link is the token's own and is read from last-known information when it has left the battlefield.
       */
      readonly linkExiled?: true;
      /**
       * The token is "embalmed" (CR 702.128b, Embalm): it is created by a resolving embalm ability. Only the token the effect creates is embalmed, not a copy of it; a replacement
       * effect of the token that reads it (`entersAsCopy.ifEmbalmed`) asks as it enters.
       */
      readonly embalmed?: true;
    };

// ---- Effects

export type Duration = 'untilEndOfTurn' | 'permanent';

/** How long a `gainControl` lasts (D-189): see that node. */
export type ControlDuration =
  | 'untilEndOfTurn'
  | 'untilEndOfYourNextTurn'
  | 'forAsLongAsYouControlThis'
  /** "For as long as this creature remains on the battlefield" (CR 611.2b, issue 103): ends, for good, as the permanent with the ability leaves, whoever controls it. */
  | 'forAsLongAsThisRemains'
  | 'permanent';

/**
 * How long a permission to play exiled cards lasts (D-151): `endOfTurn` ("this turn", "until end of turn"), `endOfYourNextTurn` ("until the end
 * of your next turn": the next turn of the controller of the effect, the current one not counted even when it is theirs) and `yourNextEndStep`
 * ("until your next end step": it ends as the next end step of the controller's begins, this turn's when it is theirs and that step has not
 * begun) and (D-187) `whileExiled` ("for as long as they remain exiled": no end of its own; a card that leaves exile is a new object, CR 400.7,
 * so the permission is gone with it) and `untilSourceExilesAnother` ("You may play that card until you exile another card with this enchantment", Furious Rise, CR 607.2a,
 * 611.2a: the card is one the ability of a permanent exiled with `exileTop` `linked`; the permission has no end of its own but the card leaving exile, and it also ends as that
 * permanent exiles its next card that way, which `exileTop` `linked` does as it exiles).
 */
export type PlayUntil =
  | 'endOfTurn'
  | 'endOfYourNextTurn'
  | 'yourNextEndStep'
  | 'whileExiled'
  | 'untilSourceExilesAnother';

/**
 * What a `sacrifice` effect sacrifices (CR 701.21). Only permanents the effect's controller
 * controls can be sacrificed (CR 701.21a). `choose` is "sacrifice a creature" or "sacrifice another
 * permanent": the controller picks among the permanents the filter matches, always limited to their
 * own (a `controller` of 'opponent' in the filter is invalid). `count` defaults to one.
 */
export type SacrificeSelector = ObjectSelector | ChooseSelector;

/**
 * "A land you control", chosen by the controller of the effect when it resolves (CR 608.2d):
 * the permanents the filter matches among those the controller controls; `count` (default one)
 * of them are chosen. Used by `sacrifice` and by `moveToZone` (return to hand, put into the
 * graveyard or library; onto the battlefield only a card chosen from the hand or the graveyard, D-139) and (D-139) by `tap`
 * ("tap X untapped Myr you control": `anyNumber` or `count`, the untapped permanents the controller controls that match).
 * With `filter.zone` `hand` or `graveyard` (D-139, "an artifact card from your hand") it is a choice among the cards the controller
 * owns there, for `moveToZone` only.
 */
export interface ChooseSelector {
  readonly kind: 'choose';
  readonly filter: ObjectFilter;
  /** How many: a number, or an `Amount` read as the effect runs ("sacrifices X creatures", D-131). Default one. */
  readonly count?: Amount;
  /**
   * "Any number of other permanents" (D-135, CR 701.21): the player chooses none, some or all of the permanents the filter
   * matches, so `count` is left out. Only for `sacrifice`.
   */
  readonly anyNumber?: true;
  /**
   * "Untap up to three lands" (D-216, CR 701.26a): the player chooses none up to `count` of the tapped permanents the filter matches, on the battlefield
   * (the filter's `controller` is as written: left out, the permanents of any player). Only for `untap`, with `count`.
   */
  readonly upTo?: true;
  /**
   * "You may sacrifice one or more Treasures" (D-187, CR 701.21): with `anyNumber`, the player who says yes chooses at least one of the candidates,
   * not none. Only for `sacrifice`, and only with `anyNumber`.
   */
  readonly atLeastOne?: true;
  /**
   * "A creature with the greatest power among creatures they control" (D-135): the choice is limited to the permanents the
   * filter matches that have the greatest value of this stat among them (the player chooses among the tied ones). Read as
   * the choice is made, with the stat as `derive` gives it. Only for `sacrifice`, and for a `moveToZone` choice with `players` (Dispersal) or `player`.
   */
  readonly greatest?: 'power' | 'toughness' | 'manaValue';
  /**
   * "A creature with the least power among creatures they control" (CR 701.21a, 608.2d; the mirror of `greatest`): the choice is limited to the permanents the filter matches
   * that have the smallest value of this stat among them (the player chooses among the tied ones). Only for `sacrifice`, and not with `greatest`.
   */
  readonly least?: 'power' | 'toughness' | 'manaValue';
  /**
   * "You may put an artifact card from your hand onto the battlefield" (D-139): the controller chooses none up to `count` of the
   * candidates instead of exactly `count` (a question is asked whenever there is a candidate). Only for `moveToZone`.
   */
  readonly optional?: true;
  /**
   * "Return a nonland card of an opponent's choice from your graveyard to your hand" (issue 102, Tasigur, the Golden Fang; CR 608.2d, 101.4): an opponent of the controller chooses the
   * card, among the cards the controller owns in the zone the filter names (the opponent is asked; the cards are the controller's). With more than two players the controller has no
   * say in which opponent: it is the first one in turn order who is still in the game, as for `opponentChoosesCard`. Only for `moveToZone`, with `filter.zone` `graveyard` and `controller` `you`,
   * not with `optional`, `fromMoved`, `alsoGraveyard` or `anyNumber`.
   */
  readonly chosenBy?: 'opponent';
  /**
   * "Mill three cards, then return a land card or Elf card from your graveyard to your hand. If you can't, draw a card" (Roots of Wisdom, CR 608.2c, 608.2d): the choice is the instruction
   * "If you can't" reads, so what `didPrevious` counts starts again at 0 as it is made (the cards the mill before it moved are not "done" for it) and only the card returned counts. A
   * choice that must be made (no `optional`) among the cards the controller owns in their graveyard, put into the hand: with `filter.zone` `graveyard`, and no `optional`, `fromMoved`,
   * `chosenBy`, `alsoGraveyard`, `anyNumber`, `fromAnyGraveyard` or `players`. Only for `moveToZone` to the hand.
   */
  readonly startsDid?: true;
  /**
   * "Mill four cards. You may put a land card from among them into your hand" (D-411, CR 608.2c, 608.2d, 400.7j): the candidates are only the cards the effect
   * before it moved (`moved`: the new objects of the cards a `mill` put into the graveyard) that are still in the graveyard and that the filter matches, not
   * every card the controller has there. Only for `moveToZone` to the hand, with `filter.zone` `graveyard`, after an effect that moved cards (`validateCard`).
   * Like every choice it starts "what the player did" again: `didPrevious` ("If you don't, put a +1/+1 counter on this creature") then reads only whether a
   * card was put into the hand, not the cards the mill moved.
   */
  readonly fromMoved?: true;
  /**
   * "Each player sacrifices a nontoken creature ... Return a creature card put into a graveyard this way to the battlefield under your control" (Danse Macabre, CR 701.21a, 608.2c, 400.7j):
   * the candidates are the cards that the permanents sacrificed earlier in this resolution became in graveyards (a token ceases to exist, so none), in any player's graveyard, among those the
   * filter matches; `optional` with a `count` chooses none up to that many ("up to two"). Only for `moveToZone` to the battlefield, with `filter.zone` `graveyard`, `fromAnyGraveyard`, after a
   * `sacrifice` of the same sequence; not with `fromMoved`.
   */
  readonly fromSacrificed?: true;
  /**
   * "Destroy all creatures, then return a creature card put into a graveyard this way to the battlefield under your control" (issue 159, CR 608.2c, 400.7j): with
   * `fromMoved`, the candidates are the cards the effect before it moved that are in any player's graveyard (not only the chooser's), and they may be put onto the
   * battlefield as well as into the hand. Without `fromMoved` (Extract from Darkness, "you put a creature card from a graveyard onto the battlefield under your control", CR 404.1,
   * 608.2d): the candidates are the matching cards in every player's graveyard, with `filter.zone` `graveyard`; the chooser (the controller) picks without targeting.
   */
  readonly fromAnyGraveyard?: true;
  /**
   * "Put a land card from your hand or graveyard onto the battlefield" (Galadriel deck, group 2, D-544, CR 608.2d, 110.2a): the candidates are the matching cards of the
   * controller's hand and of their graveyard together (the filter's `zone` is `hand`, the graveyard is the one added). Only for `moveToZone` onto the battlefield, with
   * `filter.zone` `hand` and no `fromMoved`. The question is the `chooseCards` of purpose `move`, which lists both places.
   */
  readonly alsoGraveyard?: true;
  /**
   * `minCardTypes`: "You may exile any number of cards from your graveyard with four or more card types among them" (Death Toll deck, CR 205.2a, 608.2d): the player chooses none or
   * any number of the candidates (`count` is left out), and a choice of cards is legal only when the cards chosen together have at least `minCardTypes` different card types
   * (a supertype or a subtype is no card type); the empty choice is the player saying no. With no way to reach that many types among the candidates nothing is asked and nothing
   * happens. Only with `optional` and `anyNumber`, for a `moveToZone` of cards chosen from the graveyard into exile (`anyNumber` is otherwise a sacrifice's).
   */
  readonly minCardTypes?: number;
  /**
   * "Return any number of permanent cards with different names from your graveyard to the battlefield" (Eerie Ultimatum, CR 201.2b, 608.2d): no two of the cards chosen have the same name
   * (the names the cards have in the graveyard). The player chooses none or any number of the candidates (`count` is left out) and the cards chosen move together. Only with `anyNumber` and
   * `optional`, for a `moveToZone` of cards chosen from the graveyard; not with `minCardTypes`.
   */
  readonly differentNames?: true;
  /**
   * "Look at defending player's hand. You may put a creature card from it onto the battlefield" (CR 608.2d, 400.1, 402.3): the candidates are the matching cards in the hand of the
   * player this selector names (one player), not in the hand of the chooser; the chooser still makes the choice. Only for `moveToZone` onto the battlefield, with `filter.zone` `hand`,
   * and no `fromMoved` or `alsoGraveyard`. The chooser sees only the cards they can choose (`docs/ROADMAP.md`).
   */
  readonly fromHandOf?: PlayerSelector;
  /**
   * "Target opponent reveals their hand. You choose a nonland card from it. Exile that card." (Cruelclaw's Heist, CR 701.20a, 402.3, 608.2d): with `fromHandOf`, the hand is revealed to every
   * player (one public `cardsRevealed` event) before the choice. Only with `fromHandOf`.
   */
  readonly revealHand?: true;
  /**
   * "You may put any number of land cards that player owns from exile onto the battlefield under your control" (Oblivion Sower, CR 608.2d, 108.3, 406.3): the candidates are the matching
   * cards in exile that the player this selector names owns, whoever exiled them and whenever (not only the cards an earlier effect moved); the chooser still makes the choice. Only for
   * `moveToZone` onto the battlefield, with `filter.zone` `exile` and no `fromMoved`, `fromHandOf` or `alsoGraveyard`.
   */
  readonly fromExileOf?: PlayerSelector;
  /**
   * "Then you may exile a creature or planeswalker card from each graveyard" (King Narfi's Betrayal, CR 608.2d, 404.1): one choice for each graveyard, in turn order from the controller,
   * each among the cards in that player's graveyard that the filter matches (the controller chooses in all of them: the cards are not theirs). With `optional`, one card or none from
   * each, with `count` 1. Only for `moveToZone` to exile, with `filter.zone` `graveyard` and no `fromMoved`.
   */
  readonly eachGraveyard?: true;
  /**
   * "Each opponent returns a nonland permanent they control with the greatest mana value among permanents they control to its owner's hand" (Discovery // Dispersal, CR 608.2d, 101.4,
   * 701.21a's wording for a return): each player the selector names chooses among the permanents they control that `filter` matches (`filter.controller` is `you`, read for each chooser)
   * and the permanents chosen move together once the last has chosen, the players choosing in APNAP order; with `greatest` the choice is among the ties for the greatest value of that stat
   * among the matching permanents. Only for `moveToZone` to the hand, or to exile (Foreboding Steamboat: "each player chooses two nontoken, non-Vehicle creatures they control. Exile them
   * until ~ leaves the battlefield", with `count` 2: a player who controls fewer chooses all of them, CR 608.2d), with a `filter.zone` of the battlefield (left out), no `optional` and no other quantity than `count`.
   */
  readonly players?: PlayerSelector;
  /** Excludes the cards the permanents you sacrificed earlier in this resolution became. */
  readonly exceptSacrificed?: true;
  /**
   * "You may sacrifice one of them" (Descendants' Fury, CR 603.2c, 701.21a, 400.7): the candidates are only the creatures that dealt the combat damage of a `combatDamageBatch` trigger
   * (`triggerSources`) that are still the same permanent on the battlefield under the chooser's control. Only for `sacrifice`, in the effect of such a trigger.
   */
  readonly fromTriggerSources?: true;
  /**
   * "Each opponent sacrifices a creature of their choice that dealt combat damage to you this turn" (Witch-king of Angmar, CR 510.2, 701.21a, 608.2d): the candidates are only the permanents that
   * dealt combat damage this turn to the controller of the ability (`TurnLog.combatDamaged`, kept as the damage is dealt, so every damage step of the turn counts), that are still the same
   * permanent on the battlefield. Only for `sacrifice`.
   */
  readonly dealtCombatDamageToYou?: true;
}

/**
 * "The player or planeswalker it's attacking" (CR 508.1b, 506.3, D-139): the recipient of a `dealDamage` that is whatever the attacking
 * creature `of` was declared to attack, a player, a planeswalker or a battle. If that creature is no longer attacking (it left combat, or
 * the combat ended) there is no recipient and no damage is dealt (CR 506.4).
 */
export interface AttackedBySelector {
  readonly kind: 'attackedBy';
  readonly of: ObjectRef;
}

/**
 * Where some of the cards a `search` effect found go (CR 701.23). The first `count` cards the
 * player found go to the first destination, the next `count` to the second, and `'rest'` (last
 * entry only) takes whatever is left. `tapped` applies to the battlefield only. `library` is "shuffle and put that card on top"
 * (D-405, CR 701.24b): the card found stays in the library, is left out of the shuffle and is put on top of it afterwards; the search's
 * `shuffle` is then true.
 */
export interface SearchDestination {
  readonly zone: 'battlefield' | 'hand' | 'graveyard' | 'library' | 'exile';
  readonly tapped?: boolean;
  readonly count: number | 'rest';
}

/**
 * Counters a permanent enters the battlefield with (CR 122.6, 614.1c): `count` of the kind, and with `ifType` only when the permanent has that card type as it enters (Semester's End: "an
 * additional +1/+1 counter on it if it's a creature and an additional loyalty counter on it if it's a planeswalker", the characteristics of each permanent as it returns).
 */
export interface EntryCounter extends EnteringCounters {
  readonly ifType?: 'creature' | 'planeswalker';
}

/** Which damage a prevention effect covers (CR 615.1): all of it, or only combat or noncombat damage (CR 120.2). */
export type PreventScope = 'all' | 'combat' | 'noncombat';

/**
 * Whom a prevention effect protects (CR 615.1). `any` is every creature, planeswalker, battle and
 * player ("Prevent all combat damage that would be dealt this turn"). A player selector protects
 * those players; an object selector protects those permanents, and `target` may name either a
 * player or a permanent (an "any target" slot), like the `to` of `dealDamage`.
 */
export type PreventRecipient = { readonly kind: 'any' } | PlayerSelector | ObjectSelector;

/** One of the instructions a `chooseOne` offers: the words shown to the player and what it does (D-175). */
export interface InlineChoice {
  readonly label: string;
  readonly effect: Effect;
}
export type Effect =
  /** A resolving choice of up to `count` matching permanents, remembered by `id` for later instructions. */
  | {
      readonly kind: 'chooseObjects';
      readonly id: string;
      readonly filter: ObjectFilter;
      readonly count: number;
      /** "Put two +1/+1 counters on a creature you control" (D-653): the controller must choose `count` permanents (or all there are when fewer), not up to that many. */
      readonly exactly?: true;
      /**
       * "That player chooses an attacking creature" (Mirkwood Trapper, CR 608.2d, 603.2): the player this selector names (one player; the first when it names several) makes the choice, not the
       * controller of the ability, among the permanents the filter matches whoever controls them. Nothing is asked when that player is no longer in the game.
       */
      readonly chooser?: PlayerSelector;
      /**
       * "For each fellowship vote, the voter chooses a creature they control" (CR 701.38a, 608.2d, Elrond of the White Council): one choice of up to `count` permanents for each vote for the option
       * `perVote` of the latest vote of this resolution (or of the vote that triggered the ability), made by the player who cast it, in the order the votes were cast, with the filter
       * read for that voter as "you". The choices are all remembered under `id` (a permanent chosen for several votes once). Valid only after a vote offering the option, or in a `votingFinished`
       * ability; with `exactly` the voter must choose; not with `chooser`.
       */
      readonly perVote?: string;
      /**
       * "For each player who chose fame, gain control of a creature that player controls" (CR 101.4, 608.2d, Seize the Spotlight): one choice of `count` permanents for each player who chose the
       * option `perChoice` in the latest `eachPlayerChooses` of this resolution, made by the controller of the ability, among the permanents the filter matches that THAT player controls (the
       * filter's own `controller` is left out). The choices are all remembered under `id`. Valid only after such an effect that offers the option; with `exactly` the controller must choose
       * (when the player controls a match); not with `chooser` or `perVote`.
       */
      readonly perChoice?: string;
      /**
       * "Starting with the next opponent in turn order, each player chooses a creature you don't control" (Sadistic Shell Game; CR 101.4, 608.2d): each player still in the game chooses `count`
       * permanents the filter matches, one player after the other, in turn order starting with the next opponent of the controller and ending with the controller, each seeing the choices before
       * theirs. The filter is read for the controller of the ability ("you don't control"), whoever chooses; all the choices are remembered under `id` (a permanent chosen by several players
       * once). Not with `chooser`, `perVote`, `perChoice`, `anyNumber` or `fromMoved`.
       */
      readonly perPlayer?: true;
      /**
       * "For each opponent, choose a creature that player controls" (Benthic Anomaly, issue 115; CR 101.4, 608.2d): one choice of `count` permanents for each opponent of the controller
       * still in the game, in turn order from the controller, made by the controller (not targeted), among the permanents the filter matches that THAT opponent controls (the filter's own
       * `controller` is left out). Nothing is asked for an opponent with none. The choices are all remembered under `id`. Not with `chooser`, `perVote`, `perChoice`, `perPlayer`,
       * `anyNumber`, `fromMoved`, `fromChosen` or `damageSource`.
       */
      readonly perOpponent?: true;
      /**
       * "Create a token that's a copy of one of those creatures" (Benthic Anomaly, issue 115; CR 608.2d): the candidates are only the permanents an earlier `chooseObjects` of this
       * resolution remembered under this id that are still on the battlefield, among those the filter matches; the controller chooses. Not with `chooser`, `perVote`, `perChoice`,
       * `perPlayer`, `perOpponent`, `fromMoved` or `damageSource`.
       */
      readonly fromChosen?: string;
      /**
       * "Proliferate, then choose any number of permanents you control that had a counter put on them this way" (Ripples of Potential, CR 608.2d, 701.34a): the controller chooses none, some
       * or all of the candidates, so `count` is not a limit (write 1). Not with `exactly`.
       */
      readonly anyNumber?: true;
      /**
       * "Choose any number of artifact tokens and/or creature tokens you control with different names" (Battle for Bretagard, CR 608.2d, 201.2): no two of the permanents chosen have the same
       * name (read as each is now, tokens too). Only with `anyNumber`, and not with `chooser`, `perVote`, `perChoice`, `perPlayer` or `damageSource`.
       */
      readonly differentNames?: true;
      /**
       * "... that had a counter put on them this way" (CR 608.2c): the candidates are only the permanents the effect before it produced (`moved`: the permanents a `proliferate` put a
       * counter on), among those the filter matches. After an effect that produces `moved` (`validateCard`).
       */
      readonly fromMoved?: true;
      /**
       * "A source of your choice" (Deflecting Palm, CR 609.7a): the candidates are the sources of damage the player may choose: the permanents on the battlefield and the spells on the stack
       * (the filter, which names no zone, is read for each), whoever controls them. The choice is made as the effect resolves; the source is fixed then (CR 609.7a). A card in another zone,
       * an ability on the stack and a face-up object in the command zone are not offered. With `count` 1 and `exactly`, the controller must choose when there is a candidate.
       */
      readonly damageSource?: true;
    }
  /**
   * "Choose a color" as the effect resolves (CR 105.1, 608.2d; Oona, Queen of the Fae): the controller chooses one of the five colors, a `chooseOption` decision of purpose
   * `resolvingColor`. The color is what `chosenColor` of an object filter reads in the instructions after it, in the same resolution (the filter reads the permanent's own choice
   * when nothing chose one while resolving).
   */
  | { readonly kind: 'chooseColor' }
  /**
   * "The mana value of a commander you own on the battlefield or in the command zone" (Stinging Study, CR 903.3, 108.3, 202.3, 608.2d): the controller chooses one of the mana values
   * their commanders in those zones have (a `chooseOption` decision of purpose `resolvingValue`, the options the distinct values, least first); nothing is asked with one value, and with
   * no commander the value is 0. The value is what the amount `chosenValue` reads in the effects after it, in the same sequence, so that "draw X cards and lose X life" shares one X.
   */
  | {
      readonly kind: 'chooseCommanderValue';
      readonly zones: readonly ('battlefield' | 'command')[];
    }
  /**
   * "Choose a creature type" as the effect resolves (CR 205.3m, 608.2d): the controller chooses. With `players` (Harsh Mercy: "Each player chooses a creature type", CR 101.4): each player the
   * selector names chooses one, one after the other in turn order (the active player first), and the creature types chosen are what `notChosenType` and `chosenType` read afterwards (an
   * object matches `chosenType` with any of them; `notChosenType` with none of them).
   */
  | {
      readonly kind: 'chooseCreatureType';
      readonly players?: PlayerSelector;
      /**
       * "Choose a nonbasic land type" (March from Velis Vel, CR 205.3i, 608.2d): the options are the land types that are not basic (`NONBASIC_LAND_TYPES`), not the creature types. The land type
       * chosen is what `chosenType` of an object filter reads in the instructions after it, in the same resolution ("each land you control of that type"). Not with `players` or `planeswalker`.
       */
      readonly landType?: 'nonbasic';
      /**
       * "Choose a planeswalker type" (CR 205.3j, 608.2d, Leori, Sparktouched Hunter): the options are the planeswalker types, not the creature types. The type chosen is read by the
       * `delayedCopy` after it (`activation.ofChosenType`). Not with `players`.
       */
      readonly planeswalker?: true;
    }
  /**
   * "Choose a number between 0 and 10" as the effect resolves (Expel the Interlopers, CR 608.2d, 107.1): the controller chooses a whole number from `min` to `max`, both
   * included (a `chooseX` decision of purpose `chooseNumber`, asked even when only one number could be chosen: the choice is the player's). The number is what
   * `powerAtLeastChosenNumber` of an object filter reads in the instructions after it, in the same resolution.
   */
  | { readonly kind: 'chooseNumber'; readonly min: number; readonly max: number }
  /**
   * "Add X mana in any combination of {R} and/or {G}, where X is the number of creatures you control." (Xenagos, the Reveler, CR 106.1b, 608.2d, 107.3c): an effect (not a mana ability: it
   * uses the stack) that adds `amount` mana, read as the effect runs, each of the first or the second color: the controller chooses how many of the first (a whole number from 0 to the amount,
   * a `chooseX` decision of purpose `chooseNumber`), the rest are the second. The two colors are different. Nothing is asked, and nothing added, for an amount of 0 or less.
   * With more colors (Plasm Capture, "Add X mana in any combination of colors": all five, CR 106.1b, 105.1) the controller chooses how many of each in turn, in the order listed, and the last
   * color takes what is left (nothing is asked for it); a number of mana that is all taken by the colors before it asks no more.
   */
  | {
      readonly kind: 'addManaCombination';
      readonly colors: readonly ManaColor[];
      readonly amount: Amount;
      /**
       * "Spend this mana only to cast spells." (Klauth, Unrivaled Ancient; CR 106.6): the mana the effect adds can be spent only as the restriction says: `anySpell` alone (a spell of
       * any kind, never an ability's cost) or `notTypes`.
       */
      readonly spendOnly?: NonNullable<ManaAbility['spendOnly']>;
      /**
       * "Until end of turn, you don't lose this mana as steps and phases end." (Klauth, CR 500.5, 106.4): the mana stays in the pool until the turn ends, as `addMana` of `fixed` mana has it.
       */
      readonly staysUntilEndOfTurn?: true;
    }
  /**
   * `effect` is done once for each player `players` names, by the controller of the ability (a "for each opponent" that repeats an effect). With `runsAs: 'each'` (Sail into the West:
   * "Each player returns up to two cards from their graveyard to their hand", CR 101.4, 608.2d) each player in turn order does it themselves: that player is "you" in `effect`,
   * and the choices in it are theirs. A player who has lost the game does nothing.
   */
  | {
      readonly kind: 'forEachPlayer';
      readonly players: PlayerSelector;
      readonly effect: Effect;
      readonly runsAs?: 'each';
    }
  /**
   * "For each Redhorn Pass vote, search your library for a basic land card ..." (CR 608.2c, 701.38b, Travel Through Caradhras): `effect` is done as many times as `times` says as the
   * effect runs, one after the other (each time asks its own choices; an amount of 0 or less does it never). `times` reads the game as it is then, usually a `votesFor` tally of the
   * `vote` earlier in the sequence.
   */
  | { readonly kind: 'repeat'; readonly times: Amount; readonly effect: Effect }
  /**
   * "For each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it." (Liberated Livestock, CR 608.2c, 400.7j, 303.4f): `effect` is
   * done once for each token the `createToken` effects before it in this resolution made (those still on the battlefield), one after the other, with `moved` naming that one token alone
   * while it runs (so `attachTo` `moved` is that token). Valid only after a `createToken` in the same sequence.
   */
  | { readonly kind: 'forEachCreatedToken'; readonly effect: Effect }
  | { readonly kind: 'prepare'; readonly objects: ObjectSelector }
  /**
   * "Populate." (CR 701.36a, 701.36b, D-639): "choose a creature token you control and create a token that's a copy of that creature token." The controller of the effect
   * chooses among the creature tokens they control (a `choosePermanent` decision of purpose 'populate', asked only with two or more) and creates a token with the copiable values
   * of the one chosen (CR 707.2, 111.10: a copy of a token that is itself a copy has the copiable values of the original token). With no creature token to choose nothing is created
   * (CR 701.36b). The token is made as any token is (the replacement effects of its creation apply; a question it asks as it enters is asked) and is what `moved` names after
   * this effect ("The token created this way gains haste", "Sacrifice it at the beginning of the next end step").
   */
  | { readonly kind: 'populate' }
  /**
   * "Exile up to one target instant or sorcery card from your graveyard and copy it. You may cast the copy without paying its mana cost." (CR 707.12, 707.2, 608.2g, 704.5e, D-654,
   * Renegade Bull): the copy of the card `objects` names (`moved`: the card the effect before it exiled, read as it is in exile) is created in exile, with its copiable values (CR 707.2); the
   * controller of the effect may cast it without paying its mana cost, following the steps of CR 601.2a-i as CR 608.2g says, with no player receiving priority (a copy
   * that cannot be cast, for lack of a legal target, is not offered). Once cast it is a copy of a spell on the stack: it resolves (and ceases to exist as it leaves the stack, CR 707.10a)
   * or is countered, and it counts as a spell cast. A copy that is not cast ceases to exist (CR 704.5e); the card it copied stays where it is. Nothing happens when `objects` names no
   * card in exile.
   */
  | {
      readonly kind: 'copyCardAndCast';
      readonly objects: Extract<
        ObjectRef,
        { readonly kind: 'moved' | 'boundObjects' | 'linkedExile' }
      >;
      /**
       * "Copy that card three times. You may cast the copies without paying their mana costs." (CR 707.12, Mnemonic Deluge): the number of copies made of each card, 2 or more (omitted:
       * one). The controller may cast any number of the copies, one after the other.
       */
      readonly times?: number;
      /**
       * "You may cast the copy by paying {3} rather than paying its mana cost." (Blue Mage's Cane, CR 118.9, 601.2f, 707.12): the alternative cost the copy is cast for, mana only, in place of
       * the cost of not paying one. Left out, the copy is cast without paying its mana cost. A copy the controller cannot pay for is not offered (CR 601.2h).
       */
      readonly cost?: readonly Cost[];
    }
  /**
   * "Choose target creature with a counter on it. When that creature dies this turn, return that card to its owner's hand." (CR 603.7, 603.7c, 603.7d, 603.10a, 700.4, 514.2, Together
   * Forever): for each permanent `objects` names as the effect resolves, a delayed triggered ability of the controller of the spell or ability, created as it resolves, that triggers when
   * that permanent dies (is put into a graveyard from the battlefield) before the end of the turn, once, and ends with the turn if it has not (CR 514.2). It is about that object only
   * (CR 603.7c): the permanent need not have any of the qualities it was chosen for as it dies. `effect` runs when it triggers, with the controller as "you": only `moveToZone` of
   * `triggerCard` to the owner's hand (the card the permanent became, if it is still in the graveyard; a token that died has ceased to exist, CR 111.8).
   */
  | {
      readonly kind: 'delayedDies';
      readonly objects: ObjectSelector;
      readonly effect: Effect;
    }
  /**
   * "When this creature deals combat damage to a player this combat, ..." (the prepare trigger) and "Until your next turn, whenever either of those creatures deals combat damage, you
   * draw a card." (Tamiyo, Field Researcher; CR 603.7, 603.7b, 603.7c, 603.7e, 510.2, 500.1): for each permanent `objects` names as the effect resolves, a delayed triggered ability of
   * the controller of the spell or ability that triggers each time that permanent deals combat damage, about that object only (CR 603.7c: it still triggers when the permanent changes
   * controller; it is the controller of the ability who is "you"). Left out, `to` is a player and the ability ends with the combat; `to` `any` is any recipient, once for each
   * permanent in each combat damage event however many objects and players it damages (CR 510.2: the damage of one step is dealt at once), and `until` `yourNextTurn` ends it as the
   * next turn of the controller begins (CR 500.1), whether or not the source of the ability is still on the battlefield. `effect` runs each time, with the controller as "you".
   */
  | {
      readonly kind: 'delayedCombatDamage';
      readonly objects: ObjectSelector;
      readonly effect: Effect;
      readonly to?: 'any';
      readonly until?: 'yourNextTurn';
    }
  | { readonly kind: 'sequence'; readonly effects: readonly Effect[] }
  /**
   * A prevention shield (CR 615), a continuous effect until end of turn. Damage that would be dealt
   * to a recipient `to` names, in the `scope` (all, combat or noncombat damage), is prevented: all of
   * it with `amount: 'all'`, otherwise the next `amount` damage (CR 615.7), and the shield is used up
   * when that much has been prevented. `by` limits it to damage dealt by that source ("dealt by target
   * creature", CR 609.7a): a `this` or `target` reference, never `each`; the source is fixed now.
   * What a shield protects is fixed now for `this`, `target`, `you`, `each opponent` and `each player`
   * (players, not permanents entering later, are the recipients). For an `each` object selector with
   * `amount: 'all'` the filter is checked as damage would be dealt (CR 611.2c: a prevention effect
   * changes the rules of the game, so a creature that enters later is covered); with a number it makes
   * one shield for each permanent matched now (CR 615.11). Damage that "can't be prevented" (CR 615.12)
   * is not supported (docs/ROADMAP.md).
   */
  | {
      readonly kind: 'preventDamage';
      readonly scope: PreventScope;
      readonly amount: number | 'all';
      readonly to: PreventRecipient;
      readonly by?: ObjectRef;
      /**
       * "Prevent all combat damage that would be dealt this turn by non-Spider creatures" (D-145, CR 615.1, 609.7a, 611.2c): only damage
       * dealt by a source that matches the filter. It is read as each damage event would happen (a prevention effect changes the rules
       * of the game, so a creature that enters later is covered), with the controller of the spell or ability as "you", against the
       * source as it is (or, if it has left the battlefield, as it last was). A spell or ability that is not a permanent never matches a
       * filter that names a type of permanent; a filter of colors only matches a spell on the stack as well (Hylda group 3: "black and/or red sources"). Not with `by`. The filter names no zone, owner or X.
       */
      readonly byFilter?: ObjectFilter;
      /**
       * "For each 1 damage prevented this way, create a 2/1 white and black Inkling creature token with flying" (CR 615.5, 615.6, 111.2): the additional effect of the
       * prevention, which happens as the damage is prevented. For each point of damage this shield prevents, the controller of the effect creates one `token`
       * (a preset or a custom token without `ptAmount`), made with the replacement effects of token creation applied (CR 614.1). Nothing for damage the shield does not prevent.
       */
      readonly perPrevented?: {
        readonly token: Extract<TokenSpec, { readonly kind: 'preset' | 'custom' }>;
      };
      /**
       * "If damage would be dealt to that creature this turn, prevent that damage and put that many +1/+1 counters on it" (Gatta and Luzzu, CR 615.5, 122.6): the additional effect of the
       * prevention, which happens as the damage is prevented: the controller of the effect puts as many counters of this kind on the permanent the damage would have been dealt to as this
       * shield prevents. Only for a recipient that is a permanent, and with `amount: 'all'`. Not with `perPrevented`.
       */
      readonly countersPrevented?: string;
      /**
       * "The next time a source of your choice would deal damage to you this turn, prevent that damage" (Deflecting Palm, CR 615.8, 609.7a): the shield is used up by the first
       * damage event it prevents, whatever the amount (the next instance of damage from that source); damage dealt after it is dealt normally. Only with `amount: 'all'`.
       */
      readonly once?: true;
      /**
       * "If damage is prevented this way, ~ deals that much damage to that source's controller" (Deflecting Palm, CR 615.5): the additional effect of the prevention, which happens as
       * the damage is prevented. The spell or ability that made the shield is the source of the new damage (not the original source, so its keywords do not apply, and it is not
       * combat damage), dealt in an amount equal to the damage prevented. `sourceController`: to the controller of the source of the prevented damage (read as it last was when it has
       * left, CR 113.7a). `creatureOrController` (Comeuppance): to that source when it is a creature, if it is still on the battlefield, otherwise to its controller. Only with `amount: 'all'`.
       */
      readonly reflect?: 'sourceController' | 'creatureOrController';
      /** `forAsLongAsThisRemains` (D-207, CR 611.2b, 615): the shield ends when the permanent with the ability leaves the battlefield; only in an ability of a permanent. */
      readonly duration: 'untilEndOfTurn' | 'forAsLongAsThisRemains';
    }
  /**
   * "All damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead (if it's still on the battlefield)." (Gideon's Sacrifice,
   * CR 614.9, 614.5, 616.1, 120.3): a redirection effect, a continuous effect until end of turn. The damage that would be dealt to the controller of the effect and to the other
   * permanents they control is dealt by the same source to `to`, a permanent an earlier `chooseObjects` of the resolution chose, as long as it is on the battlefield and a creature,
   * planeswalker or battle when the damage would be redirected (CR 614.9); it does not apply to damage dealt to `to` itself. With nothing chosen, nothing happens. It gets one
   * opportunity for each damage event (CR 614.5) and is one of the effects the affected player orders (CR 616.1, `rules/damage-order.ts`). `to` is a `chosen` reference.
   */
  | {
      readonly kind: 'redirectDamageTo';
      readonly to: ObjectRef;
      readonly duration: 'untilEndOfTurn';
    }
  /**
   * CR 120.3: damage is dealt by a source to a recipient. Left out, the source is the spell or ability's own (a spell
   * "deals" the damage, a permanent's ability is its permanent). With `from` (D-131) the source is a creature: "Target
   * creature you control deals damage equal to its power to target creature you don't control" (a "bite", one-sided: the
   * recipient deals nothing back, unlike a fight, CR 701.14) and "it deals damage equal to its power to any target"
   * (`triggerSubject`). The damage is that creature's: its lifelink, deathtouch, infect and wither apply (CR 120.3), a
   * prevention effect for that source applies (CR 615), and the damage is not combat damage. `from` is a `target` or
   * `this` or the `triggerSubject` permanent; if it is no longer a legal target or has left the battlefield without
   * being named by the trigger, no damage is dealt (CR 608.2b); a `triggerSubject` or `this` that left deals the damage
   * as it last existed (CR 113.7a, 608.2h).
   */
  | {
      readonly kind: 'dealDamage';
      readonly amount: Amount;
      readonly to: ObjectSelector | PlayerSelector | AttackedBySelector;
      readonly from?: ObjectRef;
      /**
       * "If the creature you control has trample, excess damage is dealt to that creature's controller instead" (D-145, CR 702.19b, 120.3):
       * when `from`'s creature has trample as the damage is dealt, each creature that is the recipient is dealt only the damage that is
       * lethal to it (its toughness less the damage already marked on it, CR 120.6; 1 when the source has deathtouch, CR 702.2c) and the
       * rest goes to its controller, as one damage event each by the same source. Nothing else changes: without trample, or for a
       * recipient that is not a creature, the whole amount goes to the recipient. Only with `from`, and a recipient that is an object.
       */
      readonly trampleExcess?: true;
    }
  /**
   * The damage a spell divided as it was cast (CR 601.2d, 120.3, D-145): each target of the slot `to` names, if it is still legal as the
   * spell resolves (CR 608.2b), is dealt the share the caster gave it, by the spell. A target that became illegal gets none, and its share
   * is not given to the others. `to` is a `target` of a slot whose `TargetSpec` has `divide`.
   */
  | {
      readonly kind: 'dealDividedDamage';
      readonly to: { readonly kind: 'target'; readonly id: string };
    }
  /**
   * "Distribute X +1/+1 counters among any number of target creatures you control" (CR 601.2d, 122.6, 608.2b): the counters of a kind a spell divided as it was cast, put on each
   * target of the slot `to` names, if it is still legal as the spell resolves, in the share the caster gave it; a target that became illegal gets none, and its share is not given to the
   * others. The counters are put by the controller through the same placement as `addCounters` (a replacement such as `countersPlus` applies to each target's share). `to` is a `target`
   * of a slot whose `TargetSpec` has `divide`; with the total `{ kind: 'x' }` the spell announces an X (CR 107.3a).
   */
  | {
      readonly kind: 'distributeCounters';
      readonly to: { readonly kind: 'target'; readonly id: string };
      readonly counter: string;
    }
  /**
   * "Each creature deals damage to itself equal to its power" (CR 120.3, 120.3a-e, 608.2c; Lorehold group 1): every object `objects` names is a source and its own
   * recipient, and is dealt damage equal to its power as the effect begins. Each is a source of its own damage, so deathtouch, lifelink, infect and wither apply as for any damage
   * (CR 120.3), a prevention effect for that source applies, and the damage is not combat damage. Powers are read before any damage is dealt (CR 608.2h: the information is determined once, when the effect is applied; CR 120.4a speaks of damage dealt at the same time).
   * An object that is not a creature (no power), is not on the battlefield or has power 0 or less deals none (CR 120.8). `objects` is `each` or a reference (not a `choose`).
   */
  | {
      readonly kind: 'dealDamageToSelf';
      readonly objects: ObjectSelector;
    }
  /**
   * "Each Dragon you control deals 1 damage to that creature" (CR 120.3, 608.2c; Sarkhan the Masterless): every object `sources` names (`each`, on the battlefield) is a source of one
   * damage event of its own, of `amount`, to each object `to` names (a reference: the permanent the trigger is about, or a target). Each source deals damage as any source does (deathtouch,
   * lifelink, infect and wither, prevention effects for that source; not combat damage). A source that is not on the battlefield deals none. `amount` is a positive whole number.
   */
  | {
      readonly kind: 'dealDamageFromEach';
      readonly sources: ObjectSelector;
      readonly to: ObjectSelector;
      readonly amount: number;
    }
  /**
   * "Each creature deals 1 damage to its controller" (CR 120.3, 120.8, 608.2h; issue 279, Rakdos Charm): every object `objects` names on the battlefield is a source and deals `amount`
   * damage to the player who controls it, the controller read as the effect begins (CR 109.4, 608.2h). Each is a source of its own damage event, so lifelink and a prevention effect for
   * that source apply as for any damage (CR 120.3), and the damage is not combat damage. An object that is not on the battlefield deals none; `amount` is read once, and 0 or less deals
   * none (CR 120.8). `objects` is `each` or a reference (not a `choose`).
   */
  | {
      readonly kind: 'dealDamageToController';
      readonly objects: ObjectSelector;
      readonly amount: Amount;
    }
  /**
   * CR 701.17 (Mill): each player `player` names puts the top `count` cards of their library into their graveyard (all of
   * them when they have fewer, and nobody loses for it: milling is not drawing, CR 121.4). `count` 0 does nothing. The
   * cards go one after another from the top; a commander milled goes to the graveyard like any card (its owner may
   * then put it into the command zone, CR 903.9a). D-131.
   */
  | { readonly kind: 'mill'; readonly player: PlayerSelector; readonly count: Amount }
  /**
   * CR 701.40 (Manifest, D-309): the player `player` names manifests the top card of a library: it is put onto the battlefield face down as a 2/2 creature
   * (CR 701.40a, 708.2a) under that player's control, and stays one until it is turned face up (the special action `turnFaceUp`, CR 701.40b). The library is
   * the same player's, or `fromLibraryOf`'s when that is given ("the top card of target opponent's library"). "Its controller manifests the top card of their
   * library" is `player: controllerOf` the exiled object (last-known information). An empty library manifests nothing (CR 701.40f: the card stays where it
   * was; milling and manifesting from an empty library lose nothing). Manifest dread (CR 701.62) is another effect, not built.
   * `cloak` (CR 701.58a, "cloak the top card of your library"): the same, and the face-down creature also has ward {2}; it is turned face up like a manifested one.
   */
  | {
      readonly kind: 'manifest';
      readonly player: PlayerSelector;
      readonly fromLibraryOf?: PlayerSelector;
      readonly cloak?: true;
    }
  /**
   * "Turn that creature face up" (CR 701.40g, 708.8, Staff Room): each face-down permanent `objects` names is turned face up by the effect, with no cost paid (the special action
   * `turnFaceUp` is the one that pays). It is the same object with the characteristics of its card, nothing enters, and the `turnedFaceUp` event comes out. A permanent that is
   * not face down is left alone; a manifested permanent whose card is an instant or sorcery is revealed and stays face down (CR 701.40g). A `choose` selector (Zimone, Mystery Unraveler,
   * "you may turn a permanent you control face up", CR 608.2d): the controller chooses one of the face-down permanents they control that the filter matches (`filter.controller` `you`,
   * `filter.zone` the battlefield or left out); with `optional` they may choose none.
   */
  | { readonly kind: 'turnFaceUp'; readonly objects: ObjectSelector | ChooseSelector }
  /**
   * "Turn ~ face down" (CR 708.2a, 708.2b, 712.16, Obscuring Aether): each face-up permanent `objects` names on the battlefield becomes a 2/2 face-down creature with no name, other
   * types, abilities or mana cost, the same object (nothing enters or leaves, CR 708.8), and the `turnedFaceDown` event comes out. It is face down as a morph is (`morph`): it can be
   * turned face up for its morph cost if the card has one and never otherwise. A permanent that is already face down, a double-faced permanent (CR 712.16) and a token (no card
   * stands behind it) are left alone.
   */
  | { readonly kind: 'turnFaceDown'; readonly objects: ObjectSelector }
  /**
   * CR 701.8 (Destroy). `cantBeRegenerated` is "It can't be regenerated" (CR 701.19c, D-120): the
   * regeneration shields of the permanents it destroys are not applied (they stay until they end).
   */
  | {
      readonly kind: 'destroy';
      readonly objects: ObjectSelector;
      readonly cantBeRegenerated?: true;
    }
  /**
   * CR 701.19a (Regenerate), D-120: "Regenerate [permanent]" creates a regeneration shield for each permanent
   * `objects` names, a replacement effect that protects it the next time it would be destroyed this turn:
   * instead, all damage marked on it is removed, its controller taps it, and if it is an attacking or blocking
   * creature it is removed from combat (CR 701.19a). The shield is used up by the first destruction it
   * replaces and ends with the turn (CR 514.2). It does nothing for a permanent that is sacrificed, put
   * into a graveyard by a state-based action other than lethal damage (0 toughness, the legend rule),
   * or exiled, nor when the destruction says it can't be regenerated (CR 701.19c). The activated form
   * "{1}{B}: Regenerate this creature." is an ordinary activated ability with this effect.
   */
  | {
      readonly kind: 'regenerate';
      readonly objects: ObjectSelector;
      readonly duration: 'untilEndOfTurn';
    }
  /**
   * "You may pay [cost]. If you do, [effect]" (CR 702.101a Extort, D-120): the controller of the resolving
   * ability is asked whether to pay (the same question and payment as Ward's, `rules/pay-unless.ts`, purpose
   * 'mayPay'); a player who cannot pay the whole cost is not asked and does nothing (CR 118.3). When they pay,
   * `effect` runs next, with the life lost by its `loseLife` readable as `lifeLostThisWay`. Only `mana`
   * and `payLife` costs without X.
   * D-364 (CR 119.4, 608.2c; the Hashaton deck, Niv-Mizzet, Ghost Counsel): the life paid may be an `Amount` that reads the game as the instruction
   * resolves, `triggerDamage` ("Whenever you gain life, you may pay that much life. If you do, draw that many cards."): it is worked out once, when the
   * player is asked, and the player can pay only when their life total is at least that high (CR 119.4); a payment of 0 life is no question and does nothing.
   */
  | {
      readonly kind: 'mayPay';
      readonly cost: readonly Cost[];
      /**
       * "You may pay {1} and exile it. If you do, ..." (Timothar, Baron of Bats; CR 118.3, 608.2c, 608.2d, 400.7): the object this reference names (`triggerSubject`, the card a
       * dying permanent became) is exiled as part of paying, before `effect` runs. The offer is made only when the card can be exiled: one that has left its zone since (it is a new
       * object, CR 400.7) cannot be, so nothing is paid and `effect` does not run. The card exiled is what `exiledThisResolution` names in the abilities `effect` gives.
       */
      readonly exiling?: Extract<ObjectRef, { readonly kind: 'triggerSubject' }>;
      readonly effect: Effect;
      /**
       * "Its controller may pay 1 life. If they do, they draw a card." (issue 101, Gix, Yawgmoth Praetor; CR 118.3, 608.2d): the player asked, and who pays, is the one this selector names
       * (the first it names), not the controller of the ability; the effect names the player who benefits itself. Not with a reflexive effect.
       */
      readonly by?: PlayerSelector;
    }
  /**
   * "You may [do something]" inside an effect (D-135, CR 608.2d): the controller is asked, as this instruction comes up,
   * whether to do `effect`; declining does nothing and the rest of the spell or ability goes on. What was done is
   * remembered for the `didPrevious` condition and for `reflexive` that follow in the same sequence ("you may discard a
   * card. If you do, draw a card"). Only an effect whose doing is a measurable event: `discard`, `sacrifice`, `exile`,
   * `moveToZone`, `draw` or `mill` (`validateCard`); an effect that did nothing (an empty hand, nothing to sacrifice) was
   * not done.
   */
  | { readonly kind: 'may'; readonly effect: Effect }
  /**
   * "Create a Food token or a Treasure token" (CR 608.2d, D-175): an instruction that offers two or more instructions, and its controller
   * chooses one of them as it resolves (the choice is not made when the spell or ability goes on the stack, as the modes of a modal
   * text are, CR 700.2). Two to eight `options`, each a `label` the player is shown ("a Treasure token": the words of the text, distinct
   * in one instruction) and the `effect` that runs when it is chosen; the others do nothing. The controller is asked with a `chooseOption`
   * decision (`purpose` 'effect') whose options are the labels in order. Targets are declared by the spell or ability as for any effect, so
   * an option may use them; the option runs as the rest of the effect does, with its own `thisWay` count.
   */
  | {
      readonly kind: 'chooseOne';
      readonly options: readonly InlineChoice[];
      /** Repeat the choice independently this many times, read once when the effect starts. */
      readonly times?: Amount;
      /**
       * "You may tap or untap target creature" (CR 608.2d, 701.26, Hylda group 3): the chooser may also choose none of the offered instructions: one more option,
       * `DECLINE_OPTION` ("Do nothing"), comes after the labels and does nothing. Left out, one of the instructions is chosen.
       */
      readonly optional?: true;
      /**
       * "Target player adds one mana of any color" (D-229, CR 608.2d, 106.1b): the one player this selector names (a target) makes the choice, not the
       * controller of the effect. Left out, the controller chooses. A chooser that is no longer there (the target was illegal) is skipped with the effect.
       */
      readonly chooser?: PlayerSelector;
    }
  /**
   * "Starting with you, each player votes for profit or security" (CR 701.38a, 701.38b, D-194): each player still in the game, starting with the
   * player `startingWith` names and proceeding in turn order, chooses one of the `options` (two to eight words with no rules meaning, distinct,
   * each connected to an effect the rest of the text gives: the amount `votesFor` counts the votes for one). One vote for each player (CR 701.38d,
   * extra votes, is not supported). Each voter is asked with a `chooseOption` decision (`purpose` 'vote') as the effect resolves, and sees the votes
   * already cast (a vote is public as it is made). The tally is kept for the rest of this resolution; a second `vote` in one sequence replaces it.
   * `startingWith` is `you`, the controller of the spell or ability, the only wording the engine reads today.
   */
  | {
      readonly kind: 'vote';
      readonly options: readonly string[];
      readonly startingWith: 'you';
      /**
       * "Each player secretly votes for fellowship or aid, then those votes are revealed" (CR 701.38a, Elrond of the White Council): no voter sees the votes of the players before them: the
       * decision carries no votes, the log says nothing until every player has voted, then one `votesRevealed` event shows them all together, and the agents decide without
       * knowing them.
       */
      readonly secret?: true;
    }
  /**
   * "Each opponent chooses fame or fortune" (CR 101.4, 608.2d, Seize the Spotlight): each player `players` names chooses one of the `options` (two to eight distinct words with no rules
   * meaning, each connected to an instruction the rest of the text gives), in the order of CR 101.4 (the active player first); a later player sees the earlier choices. It is a choice, not a
   * vote (CR 701.38c): nothing is revealed together and "whenever players finish voting" does not trigger. Each player is asked with a `chooseOption` decision (`purpose` 'vote', the
   * question marked `choice`). What each chose is kept for the rest of this resolution: the selector `eachPlayerWhoChose` and `chooseObjects.perChoice` read it; a later `eachPlayerChooses`
   * replaces it. A player who has left the game is not asked.
   */
  | {
      readonly kind: 'eachPlayerChooses';
      readonly players: PlayerSelector;
      readonly options: readonly string[];
      /**
       * "Each opponent secretly chooses silence or snitch, then the choices are revealed" (CR 701.38a read for a choice, Prisoner's Dilemma): no player sees the choices of the players before
       * them, nothing is logged until every player has chosen, then one `votesRevealed` event (marked `choice`: not a vote, CR 701.38c, so no "players finish voting" trigger) shows them all.
       */
      readonly secret?: true;
    }
  /**
   * "Each player votes for a player" / "each player secretly votes for a creature you don't control" (CR 701.38a, 701.38b, Círdan the Shipwright, Trap the Trespassers): a vote whose choices
   * are players (every player still in the game) or the permanents on the battlefield a filter names (read for the controller of the effect), not words. Each voter is asked in turn
   * order from the controller with a `chooseOption` decision of purpose 'vote' (an option is `seat:<n>` or `object:<id>`). One vote for each player (CR 701.38d is not supported). A voter
   * with no choice to vote for (no permanent matches) does not vote. The tally (votes for each player or object), the record (who voted for what) and `secret` are kept as for `vote`.
   * The amounts `votesReceived` and `votesForObject`, the object `votedObjects` and the player selectors `eachPlayerWithoutVotes` and `eachOpponentWhoVoted` read what was voted.
   */
  | {
      readonly kind: 'voteFor';
      readonly choices:
        | { readonly kind: 'players' }
        | { readonly kind: 'objects'; readonly filter: ObjectFilter };
      readonly startingWith: 'you';
      readonly secret?: true;
      /** "Each player votes for another player" (CR 701.38b, Mob Verdict): a voter may not vote for themselves (`players` only); a voter with nobody to vote for does not vote. */
      readonly other?: true;
    }
  /**
   * A reflexive triggered ability (CR 603.12, D-135): "When you do, [effect]" after a `may` effect of the same
   * sequence. If the player did what the `may` offered, a triggered ability is created at once; it goes on the stack the next
   * time a player would receive priority (CR 603.3), its controller (the controller of this spell or ability) choosing its
   * `targets` then, as any triggered ability does (CR 603.3d), so a target that the first part made available (a card it
   * put into the graveyard) can be chosen, and an ability with no legal target is removed. If the player did not, nothing
   * is created. Its source is the source of this ability. Only the last effect of the sequence.
   */
  | {
      readonly kind: 'reflexive';
      readonly targets?: readonly TargetSpec[];
      readonly effect: Effect;
      /**
       * "When one or more nonland cards are exiled this way, ..." (D-231, CR 603.12): the ability is created when this resolution counted at least one of what the kind says,
       * not when it merely did something, and `thisWay` of that kind in its effect is the number counted (fixed as the ability is created).
       */
      readonly ifThisWay?: ThisWayKind;
      /**
       * "You may pay {1}. When you do, choose one —" (D-511, CR 603.12, 700.2b, 603.3c): the reflexive ability is modal, as a triggered ability with `modes` is: its `effect` is
       * then the empty sequence and `targets` is absent, the modes (two to eight, each with its own targets) are chosen as the ability goes on the stack, and the
       * controller of this spell or ability chooses them.
       */
      readonly modes?: readonly SpellMode[];
      readonly chooseModes?: ModeChoice;
      /**
       * "You may pay {1}. When you do, ..." (D-511, CR 603.12, 118.1): what makes the reflexive ability trigger is the payment itself, not an earlier instruction that did
       * something: the ability is created whenever this effect runs, which is when the cost of the `mayPay` it is the effect of was paid. Only the `effect` of a `mayPay`.
       */
      readonly afterPayment?: true;
      /**
       * "Create a 2/1 Inkling creature token. When you do, return up to one target Aura or Equipment card from your graveyard to the battlefield attached to that token" (issue 89,
       * CR 603.12, 400.7j): `moved` in the ability is what the resolution that created it made or moved last (the tokens of a `createToken`), fixed as the ability is created. The
       * instruction before the reflexive ability is a `createToken` (whose doing is a token created) or one of the kinds a `may` wraps.
       */
      readonly carriesMoved?: true;
      /**
       * "Exile the top card of your library. ... When you exile a card this way, target creature you control gets +X/+0 until end of turn, where X is that card's mana value" (Cait
       * Sith, Fortune Teller; CR 603.12, 701.13): the ability is created when the effect before it in the sequence moved a card (`moved` is not empty), not when the player merely did
       * something. Always with `carriesMoved`: the card is what `moved` names in the ability. An exile of the top card of an empty library moves nothing and creates none.
       */
      readonly ifMoved?: true;
      /**
       * "Reveal cards from the top of your library until you reveal a creature card. Put that card into your hand and the rest on the bottom of your library. When you reveal a
       * creature card this way, ..." (Yuna's Whistle; CR 603.12, 701.20): with `ifMoved`, the ability is created only when one of the objects the effects before it moved matches this
       * filter (a card of that kind, wherever it went: the filter names no zone), and carries just the ones that match, which are what `moved` names in it.
       */
      readonly ifMovedMatches?: ObjectFilter;
      /**
       * "Put a quest counter on ~. When you do, if it has four or more quest counters on it, ..." (CR 603.12, 603.4): the intervening "if" of the reflexive ability. It is read as the
       * ability is created (no ability is created when it is false) and again as the ability resolves, with the source of this ability as "this".
       */
      readonly interveningIf?: Condition;
    }
  /**
   * "You may cast target [filter] card from your graveyard this turn" (D-135, CR 601.2, 113.6, 611.2a): until end of turn
   * each card the selector names (a target, typically) that is in its owner's graveyard may be cast by the controller of
   * this effect from there, at the timing of its type, paying its ordinary cost (no alternative cost, no commander tax) and
   * with no other change (it is not exiled afterwards). The permission names the card as it is now: if it leaves the
   * graveyard it is a new object (CR 400.7) and the permission is gone. `duration` is `untilEndOfTurn`.
   * Mission Briefing (CR 608.2d, 601.2, 611.2a): `objects` may be a `choose` selector of the controller's graveyard (the filter says zone `graveyard`, no count): the controller chooses one
   * card the filter matches as the effect resolves, nothing is asked with one candidate and nothing happens with none, and the chosen card is the one given the permission. Not a target.
   * `exileInstead` (D-359, CR 614.1a, "If that spell would be put into your graveyard, exile it instead"): the spell cast with this permission is exiled instead
   * of going to a graveyard when it would leave the stack for one (resolved, countered, fizzled); it is written onto the permission and read as the spell is cast.
   * Lorehold group 2 (Quintorius, Loremaster; CR 601.2, 118.9, 614.1a, 400.7): `from: 'exile'` is the same permission for a card in exile that the target names ("Choose target card
   * exiled with this creature. You may cast that card this turn without paying its mana cost."), whoever owns it: it is a `playPermission` that lets the card be cast (never played as a
   * land) until end of turn, at the timing of its type. `free` ("without paying its mana cost", CR 118.9): the card is cast for no mana cost (X is 0, CR 107.3b; additional costs are paid, CR 118.9d),
   * the one way to cast it with this permission. `bottomInstead` ("If that spell would be put into a graveyard, put it on the bottom of its owner's library instead", CR 614.1a): the spell
   * cast with the permission goes to the bottom of its owner's library instead of a graveyard when it would leave the stack for one (resolved, countered, fizzled); a permanent spell that
   * resolves is not put into a graveyard. Both only with `from: 'exile'`.
   */
  | {
      readonly kind: 'mayCast';
      /**
       * A target card of a graveyard; or (Hildibrand Manderville, issue 98) the card the permanent with the ability became in its owner's graveyard: `thisCard` in an ability of
       * a permanent that dies, `triggerCard` in a trigger about a permanent that died. Only with `adventure`.
       */
      readonly objects: ObjectSelector | ChooseSelector;
      /**
       * `untilEndOfTurn`, or `untilEndOfNextTurn` ("until the end of your next turn", CR 611.2a, 500.1, 514.2): it ends as the next turn of the controller of this effect that
       * begins after the effect resolves ends, this turn not counted even when it is theirs. Only with `adventure`.
       */
      readonly duration: 'untilEndOfTurn' | 'untilEndOfNextTurn';
      /**
       * "When ~ dies, you may cast it from your graveyard as an Adventure until the end of your next turn" (Hildibrand Manderville, issue 98, CR 715.3, 715.3d, 601.2): the permission
       * is to cast the Adventure half of an adventurer card, never its creature half (a card with no Adventure is not cast at all). The spell is cast as any Adventure is, paying
       * its mana cost; as it resolves it is exiled "on an adventure" and its creature half may be cast from exile (CR 715.3d). Needs a graveyard card, not `exileInstead`,
       * `anyGraveyard`, `from`, `free` or `bottomInstead`.
       */
      readonly adventure?: true;
      readonly exileInstead?: true;
      readonly from?: 'exile';
      readonly free?: true;
      readonly bottomInstead?: true;
      /**
       * "You may cast target creature card in a graveyard this turn" (issue 159, CR 601.2, 108.3): the card may be in the graveyard of any player, not only the controller's. The
       * spell is cast by the controller of this effect, who controls the permanent it becomes; if it does not resolve it goes to its owner's graveyard (CR 108.3).
       */
      readonly anyGraveyard?: true;
      /**
       * "When you cast it this turn, this creature gains all activated abilities of that card until end of turn" (issue 159, CR 603.7, 603.7a): a delayed triggered ability of
       * the controller, created with the permission, that triggers once when the card is cast this turn (the spell is its `triggerSubject`) and ends with the turn. Its source is
       * the source of this effect. `effect` may name only the permanent with the ability (`this`) and the spell cast (`triggerSubject`).
       */
      readonly whenCast?: Effect;
    }
  /**
   * "This creature gains all activated abilities of that card until end of turn" (issue 159, CR 613.1f, 113.6): the permanent `to` has, until end of turn, every activated and mana
   * ability that `from` (a card or spell, read as it is as the effect resolves, or as it last was) has. They are abilities of `to`: their text says "this creature" and means it.
   * In the `whenCast` effect of a `mayCast`, where `from` is the spell cast and `to` the permanent itself; or (Grell Philosopher, "each Horror you control gains all activated
   * abilities of target artifact an opponent controls until end of turn", CR 611.2c, 613.1f) a group `to` the effect names as it resolves (fixed then) that gets the abilities of a
   * `target`, read as they are as the effect resolves. `blueAsAnyColor` ("You may spend blue mana as though it were mana of any color to activate those abilities", CR 609.4b):
   * the copies of the activated abilities given carry `blueAsAnyColor` on their mana costs, so blue mana pays any color of them (the permanent's own abilities are not changed).
   */
  | {
      readonly kind: 'gainActivatedAbilitiesOf';
      readonly to: ObjectSelector;
      readonly from: ObjectRef;
      readonly duration: 'untilEndOfTurn';
      readonly blueAsAnyColor?: true;
    }
  /**
   * "You may cast Zombie spells from your graveyard this turn" (issue 159, CR 601.2, 611.2a): until end of turn the controller of this effect may cast, from their own graveyard,
   * every card there that `spells` describes (a Zombie card: its types, subtypes, mana value, as the card it is; the filter names no zone, controller or owner), at the timing of its
   * type and paying its ordinary cost (no alternative cost, no commander tax). It names the cards as they are whenever the turn asks, so a card that enters the graveyard later this
   * turn is covered too. `duration` is `untilEndOfTurn`.
   */
  | {
      readonly kind: 'mayCastSpells';
      readonly spells: ObjectFilter;
      readonly duration: 'untilEndOfTurn';
    }
  /**
   * "Until end of turn, you may cast a spell from among those cards" after a mill (Locke, Treasure Hunter; CR 701.17a, 601.2, 611.2a, 400.7j): until end of turn the controller of
   * this effect may cast one spell from among the cards the latest `mill` of the resolution milled (`ResolutionContext.milledCards`), whoever owns them, from the graveyard they are
   * in now (a card that left it is a new object and not covered). It is one spell for all the cards together: casting one uses up the permission for the others. The spell is cast
   * at the timing of its type, paying its ordinary cost; a land card is no spell and is not covered. `duration` is `untilEndOfTurn`.
   */
  | { readonly kind: 'mayCastOneMilled'; readonly duration: 'untilEndOfTurn' }
  /**
   * "Each instant and sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost." (CR 702.34a, 613.1f, 611.2a, 611.2c): the instant
   * and sorcery cards that `what` describes in the controller's graveyard as the effect resolves have flashback until the end of the turn, with the cost equal to their own mana cost
   * (CR 118.9). The cards are fixed as the effect resolves (CR 611.2c: an effect that changes characteristics affects the objects there then), so a card that enters the graveyard
   * later this turn does not get it, and a card that leaves it is a new object (CR 400.7) with nothing. `what` names no zone, controller or owner. `duration` is `untilEndOfTurn`.
   */
  | {
      readonly kind: 'gainFlashbackFromManaCost';
      readonly what: ObjectFilter;
      readonly duration: 'untilEndOfTurn';
    }
  /**
   * "Target instant or sorcery card in your graveyard gains jump-start until end of turn" (Filigree Racer; CR 702.133a, 611.2a, 611.2c): each card `objects` names (a target) that is
   * in its owner's graveyard, owned by the controller of this effect, as the effect resolves has jump-start until the end of the turn: its owner may cast it from there by discarding a
   * card in addition to its other costs, at the timing of its type, and it is exiled whenever it leaves the stack (as a printed jump-start, `Keyword` `jumpStart`). A card that leaves
   * the graveyard is a new object without it (CR 400.7). Only an instant or a sorcery can be cast with it. `duration` is `untilEndOfTurn`.
   */
  | {
      readonly kind: 'gainJumpStart';
      readonly objects: ObjectSelector;
      readonly duration: 'untilEndOfTurn';
    }
  /**
   * "Until end of turn, each creature card in your graveyard gains the escape ability "Escape, {3}{B}, exile four other cards from your graveyard" (Ahoy Mateys deck, The Grim Captain's Locker; CR 702.138a,
   * 611.2a, 611.2c, 613.1f): the cards that `what` describes in the controller's graveyard as the effect resolves have escape until the end of the turn, with the cost `cost` (mana only) and
   * `exile` other cards of their owner's graveyard exiled as part of it. A card cast that way is cast as one with a printed escape is (`CastAlternative` `escape`). The cards are fixed as
   * the effect resolves (CR 611.2c), so a card that enters the graveyard later this turn does not get it. A card with an escape ability of its own keeps it. `what` names no zone,
   * controller or owner. `duration` is `untilEndOfTurn`.
   */
  | {
      readonly kind: 'gainEscape';
      readonly what: ObjectFilter;
      readonly cost: readonly Cost[];
      /** How many OTHER cards of the graveyard are exiled as part of the cost: at least 1. */
      readonly exile: number;
      readonly duration: 'untilEndOfTurn';
    }
  /**
   * "Exile the top card of your library", "Exile the top two cards of your library", "Exile the top X cards of your library, where X is the
   * number of creatures you control with power 4 or greater" (CR 701.13 Exile, 401, D-151): the controller exiles the top `count` cards of their
   * library one after the other (fewer when it holds fewer; 0 or less does nothing). They are face up, and are what `moved` names afterwards
   * ("you may play those cards", `mayPlay`; "those cards that are still exiled", `exiledStillThere`).
   */
  | {
      readonly kind: 'exileTop';
      readonly count: Amount;
      /**
       * "Choose an opponent at random. Exile the top card of that player's library." (The Ruinous Powers, CR 701.13, 401.1, 101.4): the library is that of one opponent of the controller who is still
       * in the game, picked by the game's seeded generator as the effect runs (nothing is exiled when there is none). Not with `from`.
       */
      readonly randomOpponent?: true;
      /**
       * "Exile the top two cards of target opponent's library face down" (CR 406.3, 701.13, D-187): whose library, a selector that names exactly one player
       * (a target or an opponent); left out, the controller's own. The cards belong to that player (a card is exiled from its owner's library).
       * Issue 279 (Etali, Primal Storm): `eachPlayer` ("exile the top card of each player's library") names every player: the top `count` cards of each library are exiled, one player after
       * the other in the order CR 101.4 gives, and all of them are what `moved` names afterwards.
       */
      readonly from?: PlayerSelector;
      /**
       * "... face down" (CR 406.3, 406.3a, D-187): the cards are exiled face down: nobody may look at them (they have no characteristics) until an effect
       * allows it (`mayPlay` with `lookAt`), and a card turns face up as it is cast or played. Also with `from` left out (the controller's own library).
       */
      readonly faceDown?: true;
      /**
       * "Exile the top card of your library. ... cards exiled with this enchantment" (Valakut Exploration, CR 607.2a): the cards exiled are remembered by the permanent the ability belongs
       * to, as `exile.linked` does, for the `linkedExile` reference or the `exiledWithSource` filter of another ability of the same face. Only in an ability of a permanent, face up.
       */
      readonly linked?: true;
      /**
       * "Look at the top card of each opponent's library and exile those cards face down" (Lobelia, Defender of Bag End, CR 406.3, 607.2a): with `linked` and `faceDown`, the controller looked at each card
       * as it was exiled and may go on looking at it (only they, even if another player gains control of the permanent), while it stays in exile.
       * "Exile the top card of your library face down and look at it" (Ugin, the Ineffable, CR 406.3): with `faceDown` and no `linked`, the controller's own library; the controller looks the same way.
       */
      readonly lookAt?: true;
      /**
       * "Exile the bottom card of each opponent's library face down" (Arvinox, the Mind Flail, CR 401.1, 406.3, 701.13): the cards exiled are the bottom `count` of each library `from` names
       * (the last cards of it, the one at the very bottom last) and not the top ones. Not with `linked`, `lookAt` or `randomOpponent`.
       */
      readonly bottom?: true;
    }
  /**
   * "Each player exiles a card from their graveyard" (CR 701.13, 101.4, D-231): each player `players` names, in turn order starting with the active player, chooses a card
   * in their own graveyard and exiles it; a player with an empty graveyard exiles nothing, one with a single card exiles it without a choice. The nonland cards exiled
   * count as `thisWay` `exiledNonland`, for the `reflexive` that follows ("When one or more nonland cards are exiled this way"). Only the cards that went to exile count (a
   * commander the owner puts into the command zone instead was not exiled).
   */
  | { readonly kind: 'exileOwnGraveyardCard'; readonly players: PlayerSelector }
  /**
   * "Starting with the next opponent in turn order, each opponent chooses a creature card in your graveyard that hasn't been chosen. Return each card chosen this way to the
   * battlefield under your control." (Rejoin the Fight; CR 101.4, 608.2d, 404.1, 110.2a): each opponent of the controller still in the game, in turn order beginning with the one
   * after the controller, chooses one card of the controller's graveyard that `filter` matches and no opponent chose before (a `chooseCards` decision of purpose `move`, nothing
   * asked when exactly one card is left, nothing chosen when none is). Once the last has chosen, all the cards chosen enter the battlefield together under the controller's control.
   * `filter` has `zone` `graveyard`, no controller or owner.
   */
  | { readonly kind: 'eachOpponentChoosesGraveyardCard'; readonly filter: ObjectFilter }
  /**
   * "You may exile one of them from your graveyard" (CR 603.2c, 608.2d, 400.7, Lorehold group 1): of the cards that triggered this ability (`triggerCards`: the cards a batch
   * `discarded` trigger saw discarded, as the objects they became) the ones still in the graveyard of the controller, the controller chooses none or one and the card is exiled
   * (the choice is the offer: nothing is asked when no card is there). The card exiled is what `moved` names afterwards ("If you do, you may cast it this turn") and what
   * `didPrevious` reads. Only in a triggered ability whose trigger is a batch `discarded` (`validateCard`).
   */
  | { readonly kind: 'exileFromTriggerCards' }
  /**
   * "Choose an exiled card an opponent owns with a void counter on it. You may play it this turn without paying its mana cost." (issue 102, Dauthi Voidwalker; CR 608.2d, 601.2, 305.1, 118.9,
   * 122.1): the controller chooses one of the cards in exile that an opponent owns and that has a `counter` counter on it (nothing is asked with one; nothing happens with none), then, until
   * end of turn, may play it (a land) or cast it (a spell) as though it were in their hand, paying no mana cost when `free` (additional costs are paid). The card chosen is what `moved` names.
   */
  | {
      readonly kind: 'mayPlayCounterCard';
      readonly counter: string;
      readonly free?: true;
    }
  /**
   * "Whenever one or more creature cards are put into your graveyard from your library, put one of them onto the battlefield." (issue 102, Colossal Grave-Reaver; CR 603.2c, 608.2d,
   * 400.7, 110.2a): of the cards that triggered this ability (`triggerCards`: the cards a batch `putIntoGraveyard` trigger saw put into a graveyard, as the objects they became) the ones
   * still in a graveyard, the controller chooses one (nothing is asked with one; nothing happens with none) and puts it onto the battlefield under their control. The card put there is
   * what `moved` names afterwards. Only in a triggered ability whose trigger is a batch `putIntoGraveyard` (`validateCard`).
   */
  | { readonly kind: 'putOneOfTriggerCards' }
  /**
   * "Create a token that's a copy of one of them." (CR 603.2c, 608.2d, 707.2, 111.4, Twilight Diviner): of the permanents that triggered this ability (`triggerCards`: the batch an
   * `entersBatch` trigger saw enter) the ones still on the battlefield, the controller chooses one (nothing is asked with one; with none nothing is created) and creates a token with its
   * copiable values, as `populate` makes one. The token made is what `moved` names afterwards. Only in a triggered ability whose trigger is an `entersBatch` (`validateCard`).
   */
  | { readonly kind: 'copyOneOfTriggerCards' }
  /**
   * "For each player, you choose from among the permanents that player controls an artifact, a creature, an enchantment, and a planeswalker. Then each player
   * sacrifices all other nonland permanents they control" (Tragic Arrogance; CR 608.2d, 701.21a, 101.4, D-231): the controller of the effect chooses, for each player
   * (the active player first) and each type of `types` in order, one permanent of that type the player controls (none when there is none; the same permanent may be
   * chosen for several of its types), then every player sacrifices the nonland permanents they control that were not chosen, together. Only this whole instruction.
   */
  | {
      readonly kind: 'sparePermanents';
      readonly types: readonly CardType[];
      /**
       * "For each player, choose a creature that player controls. Each player sacrifices all creatures they control not chosen this way." (The Eternal Wanderer; CR 608.2d, 701.21a):
       * the controller of the effect chooses for every player (not with `own`), and only the permanents of the card types `types` names are sacrificed when they are not chosen;
       * the other permanents, lands included, stay.
       */
      readonly typesOnly?: true;
      /**
       * "Each opponent chooses a permanent they control of each permanent type and sacrifices the rest." (Liliana, Dreadhorde General; CR 608.2d, 701.21a, 101.4,
       * D-484): each player `players` names (`eachPlayer` or `eachOpponent`; the active player first) makes the choices for their own permanents, one of each type of
       * `types` they control (none when they control none; the same permanent may be chosen for several of its types), and then sacrifices every other permanent they control,
       * lands included, all of them together. Without `own` the controller of the effect chooses for every player and the lands are kept (Tragic Arrogance).
       */
      readonly own?: {
        readonly players: PlayerSelector;
        /**
         * "Each player puts a vow counter on a creature they control and sacrifices the rest." (Promise of Loyalty; CR 122.1, 701.21a): only the permanents of the card types
         * `types` names are sacrificed when they are not kept (the lands and the rest stay).
         */
        readonly typesOnly?: true;
        /**
         * "Each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the rest." (Cataclysmic
         * Gearhulk; CR 701.21a): a land is never chosen (an artifact land is no artifact to choose) and never sacrificed. Not with `typesOnly`.
         */
        readonly nonland?: true;
        /** The kind of counter put on each permanent kept (`vow`), as the choices are made and before the rest are sacrificed (CR 122.1). */
        readonly counter?: string;
        /**
         * "Each of those creatures can't attack you or planeswalkers you control for as long as it has a vow counter on it." (CR 508.1a, 611.2b): each permanent kept (a
         * creature) can't attack the controller of the effect or the planeswalkers they control, until it no longer has the `counter` (it ends for good, CR 611.2b). Needs `counter`.
         */
        readonly cantAttackYou?: true;
      };
    }
  /**
   * "[Cost]: Level 2" (CR 716.2a, 716.2c, D-235): "This Class's level becomes N": the permanent the ability belongs to has level `level`, a designation that stays while it is on
   * the battlefield (CR 716.2b) and is not copiable. Nothing happens when the permanent has left the battlefield. Only the effect of an activated ability whose `activateOnlyIf`
   * is `classLevelIs` of the level before and that is at sorcery timing (`validateCard`).
   */
  | { readonly kind: 'gainLevel'; readonly level: number }
  /**
   * "This Case becomes solved." (CR 719.3a, 719.3b, 702.169): the effect of the triggered ability "To solve" stands for: the permanent the ability belongs to gets the solved designation
   * (`GameObject.solved`), which stays until it leaves the battlefield and is not copiable. Nothing happens when the permanent has left the battlefield or is solved already. Only in
   * an ability of a permanent.
   */
  | { readonly kind: 'solve' }
  /**
   * "Monstrosity 5" (CR 701.37a, 701.37b, D-445): "If this permanent isn't monstrous, put N +1/+1 counters on it and it becomes monstrous." `count` is N, an amount read as the effect
   * resolves. The permanent is the one the ability belongs to; nothing happens when it has left the battlefield or is monstrous already. Monstrous is a designation (`GameObject.monstrous`) that
   * stays until the permanent leaves the battlefield and is not copiable. A permanent that can't have +1/+1 counters (D-380) still becomes monstrous. Only in an ability of a permanent.
   */
  | { readonly kind: 'monstrosity'; readonly count: Amount }
  /**
   * "Exile a card from your graveyard at random" (CR 701.13, D-235): the controller exiles one card of their graveyard chosen at random by the game's generator (none when it is empty);
   * it is what `moved` names afterwards ("You may play the exiled card this turn", `mayPlay`).
   */
  | { readonly kind: 'exileRandomFromGraveyard' }
  /**
   * "Choose a card at random in your graveyard", "return two creature cards at random from your graveyard to the battlefield" (CR 608.2c, 400.7; Death Toll deck group B): the
   * controller's graveyard cards that `filter` names (a filter of cards with no zone, controller or owner; every card when left out), `count` of them (all there are when fewer),
   * picked by the game's seeded generator: nobody chooses and nobody sees the order. Nothing moves: the cards chosen are what `moved` names for the instructions after it (a move
   * of them, "If it's a creature card"). With no card to pick `moved` is empty and the instructions after it do nothing.
   */
  | {
      readonly kind: 'chooseRandomFromGraveyard';
      readonly count: number;
      readonly filter?: ObjectFilter;
    }
  /**
   * "Return two of them at random to the battlefield and put the other on the bottom of your library" (CR 608.2c, 608.2b, 401.4; Sinister Waltz): of the objects `objects` names (the
   * legal targets of the spell, the cards of a graveyard), `count` are picked by the game's seeded generator (nobody chooses; all of them when fewer are named) and put onto the
   * battlefield under the control of the effect's controller together (CR 110.2a), and the others go to the bottom of their owner's library. With several others they go in the order the
   * objects are named, which only the card with a single one in the rest relies on (a pool of `count` plus one). Only for cards in a graveyard.
   */
  | {
      readonly kind: 'randomSplit';
      readonly objects: ObjectRef;
      readonly count: number;
      readonly picked: 'battlefield';
      readonly rest: 'libraryBottom';
    }
  /**
   * "That source's controller exiles a card from their hand at random" (CR 701.13, 406.3, 400.7, D-393 provisional): the player `player` names exiles one card of their own hand chosen at
   * random by the game's generator (none when the hand is empty, and nobody is asked), face up and public: the card is named by the exile, and nothing is revealed before it. It is what
   * `moved` names afterwards ("If it's a land card, you may put it onto the battlefield under your control. Otherwise, you may cast it without paying its mana cost"). `moved` is empty
   * when the hand was empty. One player, never several: with `eachOpponent` the cards of the players would have no single "it".
   */
  | { readonly kind: 'exileRandomFromHand'; readonly player: PlayerSelector }
  /**
   * "Any number of other target creatures you control phase out." (Guardian of Faith; CR 702.26a-p, D-234): each permanent `objects` names on the battlefield phases out,
   * and so do the Auras, Equipment and Fortifications attached to it (CR 702.26g: indirectly). A phased-out permanent is treated as though it does not exist (CR 702.26b):
   * it is taken out of combat, it is not a legal target, nothing sees it, and it triggers nothing (no zone change, CR 702.26d); it keeps its counters, damage, tapped
   * status and attachments. It phases in as the untap step of the player who controlled it as it phased out begins, before that player untaps (CR 702.26a), also with no zone change.
   */
  | { readonly kind: 'phaseOut'; readonly objects: ObjectSelector }
  /**
   * "..., then you may have this creature become a copy of an artifact or creature card from among those cards until end of turn" (Spirit of Resilience; CR 707.2, 613.2a,
   * 400.7, D-232): the cards that made the trigger trigger ("Whenever one or more cards leave your graveyard": those cards, as they are in the zones they went to) that have one
   * of the `types` are the cards to copy from; the controller chooses one when there are several (none when there is none). Each permanent `objects` names gets the copiable
   * values of the card, as they are now (CR 707.2b), until end of turn (a layer 1 effect, counters and damage stay, CR 707.3, 707.4). Only in a triggered ability whose
   * trigger is `leftGraveyard` (`validateCard`); the `may` before it asks whether to.
   */
  | {
      readonly kind: 'becomeCopyOfCard';
      readonly objects: ObjectSelector;
      /** The card has one of these card types (as the card it is now, in the zone it went to). */
      readonly types: readonly CardType[];
      readonly duration: 'untilEndOfTurn';
    }
  /**
   * "An opponent chooses one of the exiled cards. You put that card on the bottom of your library and return the other to the battlefield tapped." (Coin of Fate; CR 608.2d,
   * 400.7, 110.2a, D-232): an opponent of the controller (the first one in turn order still in the game) chooses one of the cards that exiling as a cost of this activated ability
   * put into exile (`exileFromGraveyard` cost); the chosen card goes to the bottom of the controller's library, and the other one, if it is still in exile, onto the battlefield
   * tapped under the controller's control. Only in an activated ability whose cost exiles cards from the graveyard (`validateCard`). A card that left exile since is not
   * moved (CR 400.7). The wording is fixed: the effect names where each card goes.
   */
  | {
      readonly kind: 'splitCostExiled';
      readonly chosenTo: 'libraryBottom';
      readonly otherTo: 'battlefieldTapped';
    }
  /**
   * "Choose a creature card in an opponent's graveyard, then that player chooses a creature card in your graveyard. You may return those cards to the battlefield under their
   * owners' control." (Dawnbreak Reclaimer; CR 608.2c, 608.2d, 110.2a, 400.3, D-272). The controller chooses a card of `cardType` among the cards in the graveyards of their
   * opponents (one still in the game); the owner of that card ("that player") chooses a card of `cardType` in the controller's graveyard; then the controller may return the cards
   * chosen, both or neither, to the battlefield under their owners' control. A choice that cannot be made (no such card) is not made (CR 608.2d): with no card in an opponent's
   * graveyard nobody is "that player" and the second choice is not made either, and with no card in the controller's graveyard the first card alone may be returned. The wording
   * is fixed: the effect names who chooses, where, and where the cards go.
   */
  | { readonly kind: 'returnGraveyardPair'; readonly cardType: CardType }
  /**
   * "After this phase, there is an additional combat phase" (CR 500.8, 500.10, D-151): when the phase that is now going on is over, one more combat
   * phase follows it (beginning of combat, declare attackers, ... end of combat), then the turn goes on as it would have. Several of them add up, the
   * most recently created occurring first (CR 500.8); the phase is added to the turn state (`TurnState.addedPhases`) and may follow a main phase as well
   * as a combat phase (D-187: "there's an additional combat phase after this phase"). Only in a triggered ability of an attack (`attacks`), one whose
   * intervening "if" is `yourMainPhase`, or the effect of a `conditional` whose condition is `yourCombatPhase` (issue 144): the places the phase that is going on is known
   * to be a main phase or a combat phase.
   * `atBeginning` (D-187): "At the beginning of that combat, untap all creatures you control": an effect that a delayed triggered ability of the same
   * controller runs as the beginning of combat step of that added phase begins (CR 603.7); it names no target.
   */
  | {
      readonly kind: 'extraCombat';
      readonly atBeginning?: Effect;
      /**
       * "Each of those creatures attacks that combat if able. They can't attack you or planeswalkers you control that combat." (Illusionist's Gambit, CR 508.1c, 508.1d, 506.1): the
       * permanents `objects` names as the effect resolves (the set is fixed then, CR 611.2c) get, for the added combat phase only, the requirement to attack if able
       * (`attackIfAble`) and the restriction that they can't attack the controller of the effect or the planeswalkers that player controls (`cantAttackYou`). Both are put in
       * place as the added phase begins and end with it (`until` `endOfCombat`); nothing else in the turn is changed. At least one of the two.
       */
      readonly those?: {
        readonly objects: ObjectSelector;
        readonly attackIfAble?: true;
        readonly cantAttackYou?: true;
      };
    }
  /**
   * "There is an additional beginning phase after this phase" (CR 500.8, 500.10, 502-504; Sphinx of the Second Sun, D-356): when the phase that is now going
   * on is over, a whole beginning phase follows it (untap, upkeep and draw steps, in which the active player untaps, triggers and draws again), then the turn
   * goes on as it would have. Several of them add up (CR 500.8), the phase is added to the turn state (`TurnState.addedPhases`). Only in a triggered
   * ability of "the beginning of your postcombat main phase" (`main2`), the place the phase that is going on is known and a beginning phase can not recur on its own.
   */
  | { readonly kind: 'extraBeginningPhase' }
  /**
   * "You may pay any amount of {R}. When you do, it deals that much damage to any target" (D-151, CR 603.12 reflexive triggers, 118.1): the controller
   * chooses how many times to pay one `symbol` of mana, from 0 to as many as they could pay now (a `chooseX` decision of purpose 'payAnyAmount',
   * not asked when none could be paid), and pays that much like any cost (`payMana`, `cancel` means not paying). When they have paid at least one,
   * a reflexive triggered ability `reflexive` is created (as `reflexive` after a `may` effect is) in which `triggerDamage` ("that much") is the number
   * of times they paid. Nothing happens for 0. `paid` is the engine's own (the number paid, on the effect that runs once the payment is made) and is never
   * written in a card.
   * D-257, "you may pay {X}, where X is less than or equal to the amount of life you gained. If you do, draw X cards": `symbol` may be `'1'`, a generic
   * {1} paid X times, and `atMost` caps X (an amount read as the effect starts: `triggerDamage`, the life gained, or a number; the cap and the mana the controller
   * could pay both limit the answer). With `ifPaid` instead of `reflexive` it is "If you do" (CR 608.2c): the effect runs as the next instruction of the same
   * resolution when at least one was paid, and its `{ kind: 'x' }` amounts are the number paid (CR 107.3f); no reflexive ability is created. Exactly one of
   * `reflexive` and `ifPaid`.
   */
  | {
      readonly kind: 'payAnyAmount';
      /**
       * Issue 105 (CR 107.14, 118.3): `'E'` is the energy symbol: "You may pay one or more {E}. If you do, ..." asks how many energy counters to pay, from none to as many as the
       * controller has (and `atMost`), and removes them as the cost.
       */
      readonly symbol?: 'W' | 'U' | 'B' | 'R' | 'G' | 'C' | '1' | 'E';
      /**
       * "You may pay {2}{R} any number of times" (Bloodthirsty Adversary, issue 121, CR 118.1, 603.12): what one payment costs, in place of `symbol` (a card names one of them): the mana symbols of
       * the cost (numbers and colors, no X or hybrid), paid as many times as the controller chooses, from none to as many times as they could pay now.
       */
      readonly cost?: readonly string[];
      readonly atMost?: Amount;
      readonly reflexive?: {
        readonly targets?: readonly TargetSpec[];
        readonly effect: Effect;
      };
      readonly ifPaid?: Effect;
      readonly paid?: number;
    }
  /**
   * "Behold a Dragon" (CR 701.4, D-151): the controller reveals a card from their hand that `filter` matches or chooses a permanent they control on the
   * battlefield that it matches, in one question (a `chooseCards` decision of purpose 'behold' whose `legal` cards are in the hand or on the battlefield).
   * A card of the hand is revealed (`cardsRevealed`). It is what "If you do" after a `may` effect reads: it was done when a card or permanent was
   * beheld, and nothing is beheld when none matches. `filter` describes the card or the permanent: no zone, controller or owner.
   */
  | { readonly kind: 'behold'; readonly filter: ObjectFilter }
  /**
   * "The owner of target permanent shuffles it into their library, then reveals the top card of their library. If it's a permanent card, they put it onto
   * the battlefield" (CR 701.20 Reveal, D-151): each player `player` names reveals the top card of their own library (nothing for an empty library, and no
   * card is revealed for a player who has none), and when `ifMatches` describes it (`filter` for cards in a library: no zone, controller or owner, nothing
   * read from the game) puts it onto the battlefield under their control, `tapped` or not, or into their hand (`to`); otherwise it stays on top.
   * Galadriel group 1 (Track Down: "Scry 3, then reveal the top card of your library. If it's a creature or land card, draw a card."; Galadriel of Lothlorien:
   * "you may reveal the top card of your library. If a land card is revealed this way, put it onto the battlefield tapped"): instead of `to`, `onMatch` is what
   * is done when the filter matches the card revealed: the effect runs once for each player who revealed a matching card, as that player ("you" is the player who revealed),
   * and the card stays on top. Exactly one of `to` and `onMatch` is written. "You may reveal" is a `may` effect around it (the choice is made before anything is shown).
   */
  | {
      readonly kind: 'revealTop';
      readonly player: PlayerSelector;
      readonly ifMatches: ObjectFilter;
      readonly to?: 'battlefield' | 'hand';
      readonly tapped?: true;
      readonly onMatch?: Effect;
      /**
       * "Reveal the top card of your library. If it's a land card, put it onto the battlefield. Otherwise, put that card into your hand." (CR 701.20, 608.2c, issue 310):
       * where the card goes when it does not match `ifMatches`, instead of staying on top. Only with `to`, and only into the hand.
       */
      readonly otherwiseTo?: 'hand';
      /**
       * "Reveal the top card of your library. You may put that card onto the battlefield if it's a permanent card with mana value 3 or less. Otherwise, put that card into your hand." (Matter
       * Reshaper, CR 701.20a, 608.2c, 608.2d): a card that matches is put onto the battlefield only if the player who revealed it says so (a `may`); when they decline, it goes where
       * `otherwiseTo` says, as a card that does not match does. Only with `to` and `otherwiseTo`.
       */
      readonly optional?: true;
    }
  /**
   * "Reveal the top card of your library. If it's a creature card, create a 1/1 green Saproling creature token. If it's a land card, put that card onto the battlefield under
   * your control. If it's a noncreature, nonland card, you gain 2 life." and "Whenever ~ attacks, reveal the top card of your library. If it's a creature card, you gain life
   * equal to that card's toughness, lose life equal to its power, then put it into your hand." (CR 701.20a Reveal, 608.2c, 608.2h): each player `player` names reveals the top
   * card of their own library once (a `cardsRevealed` event; nothing for an empty library), and then each branch of `branches` whose `ifMatches` describes the card as it was
   * revealed is done, in the order written (a card both a creature and a land is a match of both). A branch first runs its `onMatch` effect as that player ("you" is the player
   * who revealed; `moved` names the card revealed, still in the library, so "that card's toughness" is `toughnessOf` `moved`), then puts the card into the place `to` names. A
   * branch that moves the card away leaves a later branch that moves it nothing to move (a card that is no longer on top of the library stays where it went). The card stays on top
   * when no branch moves it.
   */
  | {
      readonly kind: 'revealTopBranches';
      readonly player: PlayerSelector;
      readonly branches: readonly {
        readonly ifMatches: ObjectFilter;
        readonly onMatch?: Effect;
        readonly to?: 'battlefield' | 'hand';
        readonly tapped?: true;
        /**
         * "Each player reveals the top card of their library. For each nonland card revealed this way, you create a Map token." (Storm Fleet Negotiator, CR 701.20a, 608.2c): `onMatch`
         * is done by the controller of the ability for each player whose card matched, not by the player who revealed it ("you" is the controller). Needs `onMatch`.
         */
        readonly asController?: true;
      }[];
    }
  /**
   * "At the beginning of your upkeep, you and target opponent each reveal the top card of your library. You each lose life equal to the mana value of the card
   * revealed by the other player. You each put the card you revealed into your hand." (CR 701.20a Reveal, 119.3, 202.3): each of the two players `players` names reveals the top
   * card of their own library (nothing for an empty library: the other player then loses no life), each loses life equal to the mana value of the card the OTHER player revealed,
   * and each puts the card they revealed into their hand. `players` is `{ kind: 'all', of: [a, b] }` of two selectors that name different players, so "the other player" is
   * defined; the cards are all revealed before any life is lost, and the mana values are read from the cards as they were revealed.
   */
  | { readonly kind: 'revealTopDuel'; readonly players: PlayerSelector }
  /**
   * "Scry 3, then reveal the top card of your library. Draw cards equal to that card's mana value." (CR 701.20a Reveal, 400.7j, 202.3, 608.2c): each player `player` names reveals
   * the top card of their own library (a `cardsRevealed` event; nothing for an empty library) and the card stays on top. The card revealed is what `moved` names for the effects after
   * it in the same sequence ("that card's mana value"); `moved` is empty when no card was revealed, so an amount read from it is 0. With several players, `moved` is every card revealed,
   * in the order of the players (Gandalf, Westward Voyager: "each opponent reveals the top card of their library. If any of those cards shares a card type with that spell").
   */
  | { readonly kind: 'revealTopCard'; readonly player: PlayerSelector }
  /**
   * "It loses \"enchant creature card in a graveyard\" and gains \"enchant creature put onto the battlefield with this Aura.\"" (CR 702.5a, 613.1f, 611.2a, 303.4c; Animate Dead): the
   * Aura `objects` names (`this`) stops having the enchant ability `loses` and has the enchant ability `gains` instead, for as long as it stays on the battlefield (a layer 6 continuous
   * effect with its own timestamp; the permanent that leaves and returns is a new object, CR 400.7). What it may be attached to, and what state-based actions check (CR 704.5m), is read
   * from the abilities it has now, so after this a graveyard card is no longer a legal object for it. Nothing happens when the Aura is not on the battlefield, or does not have `loses`.
   */
  | {
      readonly kind: 'replaceEnchant';
      readonly objects: Extract<ObjectRef, { readonly kind: 'this' }>;
      readonly loses: Extract<Keyword, { readonly kind: 'enchant' }>;
      readonly gains: Extract<Keyword, { readonly kind: 'enchant' }>;
    }
  /**
   * "When this enchantment enters, if it's on the battlefield, it becomes an Aura with \"enchant creature put onto the battlefield with this enchantment.\"" (CR 303.4, 702.5a, 613.1d,
   * 613.1f, 205.3h; Necromancy): the permanent `objects` names (`this`) is an Aura, with the enchant ability `enchant`, from now on, for as long as it stays on the battlefield (two continuous
   * effects of its own, layer 4 and layer 6; the permanent that leaves and returns is a new object, CR 400.7). It keeps the card types it has (CR 205.1b: an Aura is an enchantment). What it
   * may be attached to, and what state-based actions check (CR 704.5m), is read from the abilities it has now, so with this an `attach` of the permanent to what the enchant ability allows
   * works. Nothing happens when the permanent is not on the battlefield. Only in an ability of a permanent that is not an Aura already.
   */
  | {
      readonly kind: 'becomeAura';
      readonly objects: Extract<ObjectRef, { readonly kind: 'this' }>;
      readonly enchant: Extract<Keyword, { readonly kind: 'enchant' }>;
    }
  /**
   * "Put a Dragon creature card from your hand onto the battlefield tapped and attacking" (CR 508.4, 506.3, D-151): the second half, after an
   * effect of the same sequence that put the creature onto the battlefield (`moveToZone` with `tapped`): each creature `objects` names ('moved') that
   * is on the battlefield and is not attacking now starts attacking. It attacks the player the source of this ability attacks (or the first
   * opponent when the source is not attacking); it was never declared as an attacker, so no "whenever this attacks" triggers (CR 508.4) and the
   * turn log does not count it. Nothing happens outside a combat phase after attackers were declared. Only in a triggered ability of an attack
   * (`attacks`), when the combat is on. The controller then chooses what each creature attacks (CR 508.4): a player, a planeswalker or a battle of an opponent, with a
   * `chooseOption` decision of purpose 'attackTarget' (nothing is asked when there is only one target). With `thatPlayerOrTheirPlaneswalkers` ("attacking that player or a planeswalker
   * they control") only the player the source attacks and the planeswalkers that player controls may be chosen.
   */
  | {
      readonly kind: 'enterAttacking';
      readonly objects: Extract<ObjectRef, { readonly kind: 'moved' }>;
      /**
       * Written by the engine for Ninjutsu (CR 702.49a, UNVERIFIED): the creature enters attacking what the creature returned as the cost had been attacking (`StackData.returnedAttack`),
       * with no choice of target (CR 508.4 does not apply to it), and in any step after the blockers were declared. A card cannot write it (`validateCard`).
       */
      readonly asReturned?: true;
      readonly thatPlayerOrTheirPlaneswalkers?: true;
    }
  /**
   * "You may play that card this turn", "Until the end of your next turn, you may play those cards", "You may play those cards until your next end step"
   * (CR 601.2, 305.1, 611.2a, D-151): until the moment `until` names, the controller of this effect may cast each card `objects` names that is
   * in exile (and play it, when it is a land) as though it were in their hand: at the timing of its type, paying its ordinary cost
   * (additional costs and increases as usual; an alternative cost only if the card has one). The permission names the card as it is now: if it
   * leaves exile it is a new object (CR 400.7) and the permission is gone. `objects` is `moved` (what an earlier `exileTop`, `exile`
   * or `moveToZone` put in exile). Cards that are not in exile are left out.
   */
  | {
      readonly kind: 'mayPlay';
      /**
       * `moved`, or (Lobelia, Defender of Bag End, CR 607.2a) `linkedExile`: "you may play a card exiled with ~": each card the permanent the ability belongs to exiled with its linked ability and that is
       * still in exile as this resolves.
       */
      readonly objects: Extract<ObjectRef, { readonly kind: 'moved' | 'linkedExile' }>;
      /**
       * "... without paying its mana cost" (Lobelia, CR 118.9): each spell cast with this permission is cast for no mana cost (X is 0, CR 107.3b; additional costs are paid), the one way to cast it; a land
       * card is played as usual. With `objects` `linkedExile`, or (issue 101, Gix, Yawgmoth Praetor: "play lands and cast spells from among cards exiled this way without paying their mana costs") `moved`.
       */
      readonly free?: true;
      /**
       * "You may cast it this turn" (Lorehold group 1, CR 601.2, 305.1): the permission is to cast the card, never to play it as a land, so a land card among `moved` stays where it
       * is. Without it ("you may play that card") a land card is played as a land (a land drop, CR 305.2) and a spell is cast.
       */
      readonly castOnly?: true;
      /**
       * "Until end of turn, you may cast noncreature spells from among those cards without paying their mana costs" (Narset, Enlightened Master; CR 601.2, 118.9): only the cards of
       * `objects` that this filter matches (as cards in exile: card types, subtypes, mana value) get the permission; the others stay exiled with none. Needs `castOnly` (a land card is
       * never a spell). The filter names no zone, controller or owner.
       */
      readonly cards?: ObjectFilter;
      /**
       * "During any turn you attacked with a commander, you may play those cards." (issue 101, Neriv, Crackling Vanguard; CR 903.3, 508.1, 611.2): the permission can be used only in a
       * turn in which the controller declared a commander of theirs as an attacker (any combat phase), read from the turn log; it lasts as `lasts` says (`whileExiled`). Not with `castOnly`.
       */
      readonly duringTurnsAttackedWithCommander?: true;
      /** How long the permission lasts. Named `lasts`, not `until`: `exile` has an `until` of another kind, which would make it a discriminant of the union. */
      readonly lasts: PlayUntil;
      /**
       * "You may look at and play those cards for as long as they remain exiled" (CR 406.3, D-187): the controller may also look at each of the cards
       * that is face down, until it leaves exile (CR 406.3: once a player is allowed to look, they may go on looking, even if the effect that allowed it
       * no longer applies). Needs cards exiled face down.
       */
      readonly lookAt?: true;
      /**
       * "Until end of turn, you may cast that card and you may spend mana as though it were mana of any color to cast that spell" (issue 144, CR 609.4b): the spell cast with this permission
       * can be paid with mana of any color for any colored symbol of its cost (colorless mana still pays generic mana only). With `castOnly` or without (Breeches: "play those cards ... to cast those spells"): a land card is then played as usual.
       */
      readonly anyManaColor?: true;
      /**
       * "You may cast that card for as long as it remains exiled, and mana of any type can be spent to cast that spell" (Hostage Taker, CR 609.4b): the spell cast with this permission can be
       * paid with any mana for any symbol of its cost, colored or colorless (`StackData.anyManaType`). With `castOnly`, or without it (Lidless Gaze: "you may play those cards, and mana of any type can be spent to cast those spells": a land card is played as usual).
       */
      readonly anyManaType?: true;
      /**
       * "If that spell would be put into a graveyard, exile it instead" (Dire Fleet Daredevil, CR 614.1a): the spell cast with this permission carries `StackData.exileInstead`. Needs `castOnly`.
       */
      readonly exileInstead?: true;
      /**
       * "Spells you cast this way cost {2} less to cast" (Urianger Augurelt, CR 601.2f, 118.7a): a spell cast from exile with this permission costs this much generic mana less (a
       * reduction of the total cost, never below the colored and hybrid symbols). A land card is played as usual. A positive whole number; not with `free` (there is nothing to reduce).
       */
      readonly lessGeneric?: number;
      /**
       * "That spell has undaunted." (Durnan of the Yawning Portal, CR 702.125a, 702.125b, 601.2f): a spell cast with this permission costs {1} less to cast for each opponent of its caster still in
       * the game, counted as the cost is determined. A cost reduction like `lessGeneric`: not with `free`.
       */
      readonly undaunted?: true;
      /**
       * "For as long as it remains exiled, you may cast it if it's a creature spell." (Vivien, Champion of the Wilds, CR 601.2, 611.2a): the permission is to cast the card only when it is a
       * creature card (a card of any other kind stays where it is). Needs `castOnly`.
       */
      readonly creatureSpellsOnly?: true;
      /**
       * "You may play one of those cards. If you cast a spell this way, pay life equal to its mana value rather than paying its mana cost." (Nashi, Moon Sage's Scion; CR 118.9, 119.4, 601.2f):
       * a spell cast with this permission is cast by the alternative cost `lifeForMana` (no mana cost, life equal to its mana value, an {X} counting as the X announced) and not paying its
       * mana cost; a land card is played as usual. Not with `free`, `lessGeneric`, `undaunted`, `anyManaColor` or `anyManaType` (there is no mana cost to change).
       */
      readonly lifeForMana?: true;
      /**
       * "For as long as that card remains exiled, its owner may cast it." (issue 128, Aerial Extortionist; CR 601.2, 108.3, 611.2b, 406.3): the player who may cast each card is its owner, not
       * the controller of this effect. Needs `castOnly` and `lasts` `whileExiled`.
       */
      readonly byOwner?: true;
      /**
       * "Until end of turn, you may play cards you own exiled with ~." (Kayla's Music Box; CR 607.2a, 108.3, 601.2, 305.1): only the cards of `objects` that the controller of this effect owns get the
       * permission; a card another player owns stays exiled with none (the permanent may have changed hands). Only with `objects` `linkedExile`.
       */
      readonly ownedOnly?: true;
      /**
       * "Until end of turn, you may play one of those cards" (Nashi, CR 601.2, 305.1): the permission is for one card among all the cards `objects` names: casting or playing one of them ends
       * the permissions of the others (`rules/play-permission-one.ts`).
       */
      readonly oneOf?: true;
      /**
       * "When you cast a spell this way, its owner loses life equal to its mana value." (The Ruinous Powers, CR 603.7, 603.7a, 603.2, 118.4): a delayed triggered ability of the controller for
       * each card of `objects`, created with the permission, that triggers once when that card is cast this turn (the spell is its `triggerSubject`) and ends with the turn. Its effect is
       * exactly `loseLife` of the `ownerOf` the spell, an amount of the `manaValueOf` the spell. Needs `lasts` `endOfTurn`.
       */
      readonly whenCast?: Effect;
    }
  /**
   * CR 702.85a (Cascade), D-120: the controller exiles cards from the top of their library until they exile a
   * nonland card whose mana value is less than the mana value of the source spell, may cast that card
   * without paying its mana cost (if the spell's mana value is less than the source's, which it is: the mana
   * value of a card in a library is the same as that of the spell cast from it, X counting as 0, CR 107.3b),
   * then puts the exiled cards that were not cast on the bottom of their library in a random order. Only the
   * effect of a `castSpell` trigger with `self`: the source is the spell on the stack, read from last-known
   * information if it has left (CR 113.7a).
   */
  | { readonly kind: 'cascade' }
  /**
   * "Exile cards from the top of your library until you exile a nonland card. You may cast it without paying its mana cost if that spell's mana value is 8 or
   * less. If you don't, put that card into your hand." and "Discover N" (CR 701.57, D-151): the controller exiles cards from the top of their library, one at a
   * time and face up, until a nonland card is exiled (`foundAtMost`: one with mana value N or less, Discover; the library may run out first and nothing is
   * found). They may cast the card found without paying its mana cost (CR 608.2g; the same cast as Cascade's, a card with a mana value above `castAtMost`
   * may not be), and put it into their hand when they don't or can't. The other cards exiled go on the bottom of the library in a random order
   * (`bottomRandom`, Discover) or stay in exile (`stayExiled`). The card found is what `moved` names afterwards (a spell it was cast as is a new
   * object, read from last-known information): "the discovered card".
   */
  | {
      readonly kind: 'exileUntilCast';
      /** An amount read as the effect runs ("Discover X, where X is its toughness", CR 701.57a, 608.2c; a dead creature is read from last-known information, CR 113.7a). */
      readonly foundAtMost?: Amount;
      readonly castAtMost?: number;
      readonly rest: 'bottomRandom' | 'stayExiled';
    }
  /**
   * "Until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost" (CR 601.2, 118.9, 611.2a):
   * until the moment `lasts` names, the controller of this effect may cast, for each card type a spell can have (artifact, battle, creature, enchantment, instant,
   * kindred, planeswalker, sorcery), one of the cards in exile `objects` names (`moved`: what an earlier `exileTop` exiled) that has that type, without paying its mana cost.
   * It is cast at the timing of its type, not as this resolves (an instant at any time they have priority, a sorcery only at sorcery timing), with its additional costs
   * paid and an {X} of 0 (CR 107.3b); no alternative cost can be used. Each type is used once: a card with several types is cast as any one of them, and uses that type's
   * permission only, so another card of an unused type of it can still be cast. The permission names the cards as they are now: a card that leaves exile is a new object
   * (CR 400.7), and a land card is not cast.
   */
  | {
      readonly kind: 'mayCastEachType';
      readonly objects: Extract<ObjectRef, { readonly kind: 'moved' }>;
      readonly lasts: PlayUntil;
    }
  /**
   * "The next instant or sorcery spell you cast this turn costs {X} less to cast" and "the next instant or sorcery spell you cast this turn has storm" (Kaza, Roil Chaser, Crackling
   * Spellslinger, Smoldering Stagecoach, issue 121, CR 601.2f, 118.7a, 702.40a, 702.85a, 611.2a): until end of turn, the first spell the controller of this effect casts that `spells`
   * describes (a spell being cast, as `costReduction`'s filter does: no zone) is changed. `lessGeneric` is read as this resolves (Kaza: "the number of Wizards you control as this ability
   * resolves") and takes that much off the generic part of the spell's cost (CR 601.2f, 118.7a: never below zero); `grants` gives the spell the keyword (only storm and cascade, which
   * work as the spell is cast: CR 702.40a, 702.85a). The effect is used up by the cast that matches (a spell that does not match leaves it for a later one) and ends with the turn.
   */
  | {
      readonly kind: 'nextSpellModifier';
      readonly spells: ObjectFilter;
      readonly lessGeneric?: Amount;
      readonly grants?: 'storm' | 'cascade';
      /**
       * "The next spell of the chosen type you cast this turn can be cast as though it had flash" (Progenitor's Icon, CR 601.3b, 702.8a): the spell `spells` describes may be cast at
       * the timing of an instant (it gets no flash keyword). `chosenType` in `spells` reads the choice of the source as this resolves (CR 607.2d); the cast that matches uses it up.
       */
      readonly flash?: true;
    }
  /**
   * "Until your next turn, instant, sorcery, and planeswalker spells that player casts cost {2} less to cast." (CR 601.2f, 118.7a, 611.2a, 500.1; Will Kenrith): each player `player` names
   * (fixed as the effect resolves, CR 611.2c) casts the spells `spells` describes (a spell being cast, as `costReduction`'s filter does: no zone) for `amount` generic mana less, never below
   * zero, until the next turn of the controller of the effect begins (the turn it resolves in not counted). It applies to every spell that matches, not once. `duration` is `untilYourNextTurn`.
   */
  | {
      readonly kind: 'playerSpellsCostLess';
      readonly player: PlayerSelector;
      readonly spells: ObjectFilter;
      readonly amount: number;
      readonly duration: 'untilYourNextTurn';
    }
  /**
   * "Rather than pay the mana cost of the next spell you cast this turn, you may pay life equal to that spell's mana value" (`nextSpellPayLife`, Marshland Bloodcaster, CR 118.9, 601.2b,
   * 601.2f, 202.3e, 119.4, 611.2a): until end of turn, the controller may cast the next spell they cast by the alternative cost `lifeForMana`: no mana cost, and life equal to the spell's
   * mana value (an {X} counts as the X announced). The effect is used up by the next spell the controller casts, used or not, and ends with the turn (`rules/next-spell-life.ts`).
   */
  | { readonly kind: 'nextSpellPayLife' }
  /**
   * "Reveal the top card of your library. You may cast it without paying its mana cost if it's a spell with lesser mana value. If you don't cast it, put it into your hand"
   * (CR 701.20a Reveal, 608.2g, 118.9, 107.3b, 202.3e): the controller reveals the top card of their library (nothing happens with an empty library; the card stays on top
   * while the question is asked). When it is not a land card, its mana value (an {X} in a library counts as 0) is less than `manaValueBelow` and it could be cast now (a legal
   * target for each of its targets, additional costs payable), they may cast it without paying its mana cost, from the library, as CR 608.2g says: the steps of CR 601.2a-i,
   * no timing restriction, no player receives priority and the effect goes on resolving (an {X} is 0, CR 107.3b). When they do not, or cannot, it is put into their hand (a land
   * card too). `manaValueBelow` is read as the effect runs; "lesser mana value" than the spell that caused a cast trigger is `manaValueOf` the `triggerSubject`, which keeps the
   * spell as it last was on the stack once it has left (CR 113.7a, 608.2h: the spell may have been countered in response to the trigger).
   */
  | {
      readonly kind: 'revealTopCast';
      /** The card must have a mana value below this (an amount read as the effect runs). One of `manaValueBelow` and `ifMatches` is written. */
      readonly manaValueBelow?: Amount;
      /**
       * "If it's a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost" (Descendants' Path, CR 701.20a, 608.2g): the card
       * may be cast only when this filter describes it as it was revealed (in a library); a land card is never cast.
       */
      readonly ifMatches?: ObjectFilter;
      /** "If you don't cast it, put it on the bottom of your library": where the card goes when it is not cast, instead of into the hand. */
      readonly otherwiseTo?: 'bottom';
    }

  /**
   * "Each player exiles cards from the top of their library until they exile a nonland card." (CR 701.13, 101.4, D-660, Plargg and Nassari): each player `players` names, the
   * active player first and then in turn order, exiles cards from the top of their own library one at a time and face up until one that matches `filter` is exiled, or until
   * their library is empty (a library with no such card is exiled to its end). Every card exiled, by every player, is what `moved` names afterwards ("the other cards exiled this
   * way", `opponentChoosesCard`, `castFree`, `moveToZone`). A card is exiled from its owner's library. `filter` describes cards in a library: no zone, controller or owner.
   */
  | {
      readonly kind: 'exileUntilFound';
      readonly players: PlayerSelector;
      readonly filter: ObjectFilter;
      /**
       * "Exile cards from the top of your library until you exile a land card. Put that card onto the battlefield and the rest on the bottom of your library in a random order." (Venture Forth,
       * CR 701.13, 401.4, 110.2a): what is done with the cards as the effect ends. The card found, if any, goes onto the battlefield under the control of the player; the other cards go on the
       * bottom of that player's library in a random order from the seeded generator. Only for `players` `you`.
       */
      readonly outcome?: { readonly found: 'battlefield'; readonly rest: 'bottomRandom' };
      /**
       * "... until they exile a nonland card, then puts the rest on the bottom of their library in a random order" (CR 701.13, 401.4, Guff Rewrites History): the cards each player exiled
       * other than the one the filter matched go to the bottom of that player's library in an order the seeded generator makes, and only the matching cards are what `moved` names afterwards.
       */
      readonly restToBottom?: true;
    }
  /**
   * "Target opponent chooses X cards from their hand. Look at those cards." and "Look at that player's hand." (Extract Brain, Silent-Blade Oni; CR 608.2d, 402.3): `player` names one
   * player (a target, the player of a trigger). With `count` that player chooses that many cards of their own hand, as many as they can when it holds fewer (a `chooseCards` decision of
   * purpose `handChoice`; the cards stay hidden from the other players); without it every card of the hand is named. The cards named stay in the hand and are what `moved` names afterwards;
   * the controller looks at them as the `castFree` with `fromHand` after it asks which one to cast. Nothing is moved.
   */
  | { readonly kind: 'handCards'; readonly player: PlayerSelector; readonly count?: Amount }
  /**
   * "An opponent chooses a nonland card exiled this way." (CR 608.2d, 101.4, D-660, Plargg and Nassari): an opponent of the controller (the first one in turn order who is still in
   * the game: with more than two players the controller does not choose which, as for `revealAndSeparate`) chooses one of the cards `moved` names that `filter` matches, among the
   * cards that are public (face up in exile). The card chosen is set aside: afterwards `moved` names the other cards (the ones not chosen: the cards the filter does not match
   * stay in it), which "the other cards exiled this way" names. With no card to choose nothing is asked and `moved` is unchanged. The chosen card is not moved and nothing
   * else is done to it: it simply is not one of the others. Only with `objects` `moved`.
   */
  | {
      readonly kind: 'opponentChoosesCard';
      readonly objects: Extract<ObjectRef, { readonly kind: 'moved' }>;
      readonly filter: ObjectFilter;
      /**
       * "Exile the top two cards of your library. Choose one of them. Until the end of your next turn, you may play that card." (Tectonic Giant, CR 608.2d, 701.13): the controller of the effect
       * chooses, not an opponent (which opponent is not asked), and what `moved` names afterwards is the card chosen (`keepChosen`), not the others. Not without `keepChosen`.
       */
      readonly byController?: true;
      /** With `byController`: afterwards `moved` names the cards chosen, and the others are left out. */
      readonly keepChosen?: true;
    }
  /**
   * "Exile the top four cards of your library in a face-down pile, then exile the top four cards of your library in a face-up pile. An opponent chooses one of those piles. Put that
   * pile into your graveyard. Look at the cards in the other pile." (CR 700.3, 406.3, 701.13, D-663, Abstract Performance): the controller exiles the top `count` cards of their
   * library face down (the first pile), then the top `count` cards face up (the second pile); each pile is `count` cards, or fewer when the library runs out (a pile may have no
   * card, CR 700.3d). The cards stay in exile while they are grouped (CR 700.3c). An opponent (the first in turn order still in the game) chooses one pile, a `chooseOption`
   * decision of purpose `pile` in which the face-down pile shows only how many cards it has (the cards of the face-up pile are public). The chosen pile is put into the graveyard
   * (`chosenTo`; the cards are the controller's own, so it is theirs); the cards of the other pile
   * are the ones `moved` names afterwards, and the controller may look at those that are face down for as long as they stay in exile (CR 406.3), which `castFree` needs to cast one
   * of them (CR 406.3b). Only this whole instruction.
   */
  | {
      readonly kind: 'exilePiles';
      readonly count: Amount;
      readonly chosenTo: 'graveyard';
    }
  /**
   * "As many times as you choose, you may exile the top card of your library." (CR 701.13, 608.2d, D-661, Dance with Calamity): the controller is asked whether to exile the
   * top card of their library, and again after each card, until they decline or their library is empty (nothing is asked of an empty library). The cards are exiled face up, one
   * at a time, and the player sees each before choosing again. Every card exiled is what `moved` names afterwards ("the cards exiled this way"). Only this whole instruction.
   */
  | { readonly kind: 'exileTopAnyNumber' }
  /**
   * "Whenever a creature you control deals combat damage to a player this turn, copy the exiled card." (CR 603.7, 603.7c, 510.3a, D-662, Surge to Victory): a delayed triggered ability of
   * the controller of the spell or ability, created as it resolves, that triggers each time a source `filter` names (a creature the controller controls, as it is when the damage is
   * dealt) deals combat damage to a player until the end of the turn (CR 514.2), once for each such creature and each player it damages (CR 603.2c), however many times that happens.
   * `effect` runs each time, with the controller of the spell or ability as "you". It names only what the effect creating it had: the card an earlier effect of the same sequence
   * moved (`moved`) is written into the ability as it is created (`boundObjects`, CR 603.7c: the card is the same object only while it stays in exile), and no target.
   */
  | {
      readonly kind: 'delayedCombatDamageTurn';
      readonly filter: ObjectFilter;
      readonly effect: Effect;
    }
  /**
   * "Whenever one or more creatures you control deal combat damage to one or more players this turn, you become the monarch." (CR 603.7, 603.2c, 510.2, 514.2, Forth Eorlingas!): a
   * delayed triggered ability of the controller of the spell or ability, created as it resolves, that triggers until the end of the turn (CR 514.2) as the `combatDamageBatch` trigger
   * does: once for each player damaged in one combat damage event, however many of the sources `filter` names damaged them. `effect` runs each time, with the controller of the spell
   * or ability as "you"; it names no target and reads nothing of the spell (CR 603.7c: nothing of it is left to name later).
   */
  | {
      readonly kind: 'delayedCombatDamageBatchTurn';
      readonly filter: ObjectFilter;
      readonly effect: Effect;
    }
  /**
   * "Whenever a creature dies this turn, each creature other than ~ gets -1/-1 until end of turn." (CR 603.7, 603.7c, 603.10a, 700.4, 514.2, Massacre Girl): a delayed triggered ability of
   * the controller of the spell or ability, created as it resolves (a creature that dies before, while the ability that makes it is still on the stack, does not trigger it), that
   * triggers each time a permanent `filter` names dies (is put into a graveyard from the battlefield, as it was on the battlefield, controllers of any player) until the end of the turn,
   * once for each such permanent that dies, however many die at once (CR 603.2c), and ends with the turn (CR 514.2). Its source is the source of the spell or ability that made it, which
   * may be gone. `effect` runs each time, with the controller of the spell or ability as "you"; it names no target and reads nothing of the spell.
   */
  | {
      readonly kind: 'delayedDiesTurn';
      readonly filter: ObjectFilter;
      readonly effect: Effect;
    }
  /**
   * "Whenever a nontoken creature an opponent controls enters this turn, create a token that's a copy of that creature." (CR 603.7, 603.7c, 603.6a, 514.2, Theoretical Duplication): a
   * delayed triggered ability of the controller of the spell or ability, created as it resolves (a creature that enters before, while the spell is still on the stack, does not trigger it),
   * that triggers each time a permanent `filter` names (read as it is on the battlefield, relative to the controller of the ability: "an opponent controls" is any player but them)
   * enters until the end of the turn, once for each such permanent, and ends with the turn. Its source is the source of the spell that made it, which may be gone. `effect` runs
   * each time, with the controller of the spell as "you"; the permanent that entered is its `triggerSubject` (the only thing of the game it can name) and it names no target.
   */
  | {
      readonly kind: 'delayedEntersTurn';
      readonly filter: ObjectFilter;
      readonly effect: Effect;
    }
  /**
   * "Choose target opponent. Whenever a creature you control deals combat damage to that player this turn, create a tapped Treasure token." (CR 603.7, 603.7c, 510.3a, 514.2, issue 144,
   * Great Train Heist): a delayed triggered ability of the controller of the spell or ability, created as it resolves, that triggers each time a source `filter` names (a creature the
   * controller controls, as it is when the damage is dealt) deals combat damage to the one player `player` names, until the end of the turn (CR 514.2), once for each such creature
   * (CR 603.2c). The player is fixed as the ability is created (CR 603.7c: nothing of the spell is left to name later), and is a target of the spell or ability; one who is no longer a
   * legal target as it resolves, or who has left the game, makes none (CR 608.2b). `effect` runs each time, with the controller of the spell or ability as "you"; it names no target,
   * and reads nothing of the spell.
   */
  | {
      readonly kind: 'delayedCombatDamageToPlayer';
      readonly filter: ObjectFilter;
      readonly player: Extract<PlayerSelector, { readonly kind: 'target' }>;
      readonly effect: Effect;
    }
  /**
   * CR 707.10, 707.10c (D-129): "Copy target instant or sorcery spell. You may choose new targets for the copy." Puts
   * a copy of the spell `spell` names onto the stack (also, with `triggerSubject` of an `activatesAbility` trigger, a copy of the activated ability on the stack, "copy that spell or ability":
   * it has the ability's text, targets and X, is controlled by the player who has it put on the stack and is not a spell, CR 707.10, 113.7a) under the control of the effect's controller. A copy of a spell
   * is a spell that is not cast (it triggers nothing that watches casting): it copies the characteristics and every
   * choice made for the original (its modes, targets, X, kicker and the alternative cost it was cast for), and
   * ceases to exist if it leaves the stack (CR 707.10a); a permanent spell's copy becomes a token (CR 707.10f).
   * `newTargets` is `'may'`: its controller may choose new targets for the copy, leaving any of them as they are even
   * if they are illegal (CR 707.10c); `'no'`: the copy has the targets of the original ("copy that spell"). A spell
   * with no targets asks nothing. `spell` is a `target` slot of a spell on the stack (the effect does nothing if
   * the target is not a spell on the stack as it resolves, CR 608.2b), or the `triggerSubject` of a trigger about a
   * cast spell. A `triggerSubject` spell that left the stack since (countered in response to the trigger) is
   * copied from its last-known information (CR 113.7a), as Storm's is; a `target` that left is an illegal
   * target (CR 608.2b), so the effect does nothing. `thisSpell` (D-230): "you may copy this spell" as it resolves, in a spell's own text.
   */
  | {
      readonly kind: 'copySpell';
      readonly spell: ObjectRef;
      readonly newTargets: 'may' | 'no';
      /**
       * "Copy it for each time you've cast your commander from the command zone this game" (D-337, CR 707.10, 707.10c, 903.8): how many copies, an amount read as the
       * effect resolves (a controller, no X and no target: the validator allows what a delayed effect's amount may read). Left out, one copy. Zero is a legal count and
       * makes none. Each copy may have new targets when `newTargets` is `may` (CR 707.10c).
       */
      readonly count?: Amount;
      /**
       * "Copy that spell for each other creature you control that the spell could target. Each copy targets a different one of those creatures." (CR 707.10, 707.10e, 115.3,
       * D-438): instead of one copy there is one for each permanent this filter names (read for the controller of the copy, with the source of the ability as
       * the source: "other" leaves it out) that is a legal target for each instance of the word "target" that the spell's targets stand for (CR 707.10e: otherwise the copy is
       * not created). Each copy has that one permanent as the target of every instance, and nobody chooses (`newTargets` is `no`, and there is no `count`). The copies are put onto the
       * stack in the order the permanents are in on the battlefield. The spell is the one the trigger is about (`triggerSubject`) or a target; its targets must be one object
       * (a spell that targets something else more is changed in none of its instances, which the card's trigger leaves out with `targetsOnly`).
       */
      readonly forEach?: ObjectFilter;
      /**
       * "That player copies that spell" (D-438, CR 707.10): the copy is put onto the stack under the control of the player the event of the trigger is about
       * (`triggerPlayer`: the player who cast the spell), not the controller of the ability. Without it the controller of the ability copies.
       * `opponent` (D-665, CR 702.144a, Demonstrate): "choose an opponent. That player copies the spell and may choose new targets for that copy": the first opponent in turn
       * order who is still in the game (with more than two players the controller does not choose which, as for `revealAndSeparate`), who has the copy put onto the stack under
       * their control and, with `newTargets` `may`, is the one who chooses its new targets.
       * `chooser` (Tempt with Mayhem, CR 101.4, 707.10, 707.10c): "each opponent may copy that spell and may choose new targets for the copy they control": inside a `playersMay` with `runsAs`
       * `chooser`, the copy belongs to the player asked (who is "you" in the effect it runs), not to the controller of the ability. The spell is a target (or the `triggerSubject`), one copy
       * (or `count` copies), with no `forEach`.
       */
      readonly copier?: 'triggerPlayer' | 'opponent' | 'chooser';
      /**
       * "The copy targets that token." (CR 707.10e, 115.3, Frontline Heroism): the object the one copy has as the target of every instance of the word "target" (the `moved` of the
       * `createToken` before it). Nobody chooses (`newTargets` is `no`, no `count`, no `forEach`). If the object is not a legal target for each instance of the word "target", the copy is
       * not created (CR 707.10e); when the effect before it made several objects (a replacement effect doubled the tokens), the first that is a legal target is the one (the choice
       * CR 707.10e gives the controller is not asked, see docs/ROADMAP.md).
       */
      readonly newTarget?: Extract<ObjectRef, { readonly kind: 'moved' }>;
      /**
       * "If it's a permanent spell, the copy gains haste and \"At the beginning of the end step, sacrifice this permanent.\"" (Nalfeshnee, CR 707.10f, 608.3f, 613.1f): the abilities the
       * permanent a copy of a permanent spell becomes (a token) has for as long as it stays on the battlefield. A copy of an instant or a sorcery spell never becomes a permanent and gives
       * nothing. Only with one copy made by the effect of a trigger about a cast spell (no `count`, `forEach`, `copier` or `newTarget`).
       */
      readonly permanentGains?: readonly Ability[];
      /**
       * "You may choose any number of other creatures that spell could target and pay {2} for each of those creatures. If you do, for each of those creatures, copy that spell. The copy
       * targets that creature." (Feather, Radiant Arbiter; CR 707.10, 707.10e, 115.3, 601.2h, 118.3): the controller of the ability chooses none, some or all of the permanents `filter`
       * names (read for them, with the source of the ability as the source: "other" leaves it out) that are a legal target for each instance of the word "target" the spell's targets stand for
       * (the permanents CR 707.10e would give a copy), pays `cost` once for each one chosen (the mana of one payment: its symbols are paid again for each creature), and, when the whole payment is
       * made, a copy of the spell is put onto the stack for each one chosen, each with that one permanent as the target of every instance (nobody chooses new targets). A player who chose
       * none, or cannot pay for all of those chosen, or backs out of the payment, makes no copy. Only one copy-making form of the effect: the spell is the `triggerSubject`, `newTargets`
       * is `no`, and there is no `count`, `forEach`, `copier`, `newTarget` or `permanentGains`.
       */
      readonly chooseAndPay?: {
        readonly filter: ObjectFilter;
        readonly cost: readonly ManaSymbol[];
      };
      /**
       * "..., choose one of those permanents. Copy that spell. The copy targets the chosen permanent." (Exterminator Magmarch; CR 707.10, 707.10e, 115.3): the controller of the ability chooses
       * one of the permanents `filter` names (read for them, with the source of the ability as the source) that are a legal target for each instance of the word "target" the spell's
       * targets stand for (the permanents CR 707.10e would give a copy), with no payment, and a copy of the spell is put onto the stack that has it as the target of every instance (nobody
       * chooses new targets). The choice is taken at once when there is only one; when there is none, nothing happens. With `exceptTargetController` the permanents controlled by a player who
       * controls an object the spell targets are not among them ("another opponent controls"). Only one copy-making form of the effect: the spell is the `triggerSubject`, `newTargets`
       * is `no`, and there is no `count`, `forEach`, `copier`, `newTarget`, `permanentGains` or `chooseAndPay`.
       */
      readonly chooseOne?: {
        readonly filter: ObjectFilter;
        readonly exceptTargetController?: true;
      };
    }
  /**
   * "Exile that card instead of putting it into your graveyard as it resolves. If you do, return it to your hand at the beginning of the next end step." (CR 614.1a, 608.2n,
   * 603.7, 603.7c, D-439): a replacement effect the spell `spell` names (the spell whose casting caused the trigger: `triggerSubject`) carries from now on: when it resolves
   * as an instant or sorcery and would be put into its owner's graveyard, it is exiled instead (a spell that is countered, or fizzles, or is not a card, or is put into exile
   * by another effect is not changed: the "if you do" is false for it) and its controller's delayed triggered ability returns the card to its owner's hand at the beginning of the next
   * end step (the one that is exiled; one that left exile since is a new object, CR 400.7). Does nothing when the spell has left the stack as this resolves.
   */
  | {
      readonly kind: 'exileOnResolve';
      readonly spell: ObjectRef;
      /**
       * "You may exile that spell instead of putting it into its owner's graveyard as it resolves" (Forger's Foundry, issue 121, CR 607.2a): the card is exiled as it resolves and the
       * permanent the ability belongs to remembers it as exiled with it (`linkedExile`), and it is not returned to the hand. Only in an ability of a permanent.
       */
      readonly linked?: true;
    }
  /**
   * "Double the value of X." (CR 107.3, 107.3a, Unbound Flourishing): the X announced for the spell `spell` names (the spell whose casting caused the trigger: `triggerSubject`)
   * becomes twice its value, as it is on the stack: every X in its text and in the permanent it becomes ("enters with X counters", CR 107.3m) reads the new value, and so does a copy
   * made after. The cost already paid does not change (CR 601.2f: the total cost was determined as it was cast). Does nothing when the spell has left the stack as this resolves, and for
   * a spell with no X announced.
   */
  | { readonly kind: 'doubleSpellX'; readonly spell: ObjectRef }
  /**
   * "Exile this spell with three time counters on it." (CR 608.2n, 122.1, 702.62b, D-651, Rousing Refrain): the last instruction of an instant or sorcery's own text: as the spell
   * finishes resolving it is exiled, with `count` time counters on it, instead of being put into its owner's graveyard (or its owner's hand, or exile as it would by flashback or as an
   * Adventure: this instruction decides). A card with Suspend that is in exile with a time counter is suspended (CR 702.62b) and its upkeep trigger removes the counters (the engine's
   * suspend abilities); with no Suspend ability it simply stays in exile. A spell that is countered or does not resolve is not exiled by it, and a copy of the spell (not a card) ceases
   * to exist. Only in the text of an instant or sorcery spell, not in an ability, and not twice.
   */
  | { readonly kind: 'exileSpellWithTimeCounters'; readonly count: number }
  /**
   * "Change the target of target spell or ability with a single target." (CR 115.7a, 115.7b, D-181): the controller of the resolving spell or
   * ability changes the one target of the spell or ability `object` names (a `target` slot, as `copySpell`'s `spell`, whose filter says "with a single
   * target", `ObjectFilter.singleTarget`) to another legal target for that slot, a target the spell or ability could have chosen as it was put on
   * the stack, as it is now (hexproof, shroud and the slot's own wording count). If it cannot be changed to another legal target it stays as it
   * is, even if it is illegal by then (CR 115.7a). The spell or ability keeps what it divides (CR 115.7f). A `target` that is no longer on the stack
   * as this resolves is illegal (CR 608.2b), so the effect does nothing. "Change a target" or "any targets" are other effects.
   */
  /**
   * "Change a target of target spell or ability to this creature." (CR 115.7b, Spellskite; unchecked against the CR text): with `to`, the controller of the resolving ability
   * changes ONE target of the spell or ability `object` names (any number of targets) to the object `to` names, only if `to` is a legal target for that target's slot as the
   * spell or ability could have chosen it and is not already a target of that slot. Which target is changed is chosen when several can be (a `targets` decision, `forChange`); if no
   * target can be changed, nothing happens.
   */
  | { readonly kind: 'changeTarget'; readonly object: ObjectRef; readonly to?: ObjectRef }
  /**
   * "You may choose new targets for any number of other spells and/or abilities." (CR 115.7, 115.7d, 115.7e, 115.7f, Boltbender): for each spell or ability on the stack other than the
   * resolving ability that has a target, from the top of the stack down, the controller of the resolving ability may choose new targets for it (a `targets` decision with `forCopy`
   * and `subject`), leaving any number of its targets unchanged even if illegal; each new target must be legal for its slot as the spell or ability could have chosen it (for its
   * own controller, as it is now) and the whole final set is checked together. What it divides stays divided. An object with nothing to change is not asked about. Takes no
   * arguments: the objects are every other spell and ability on the stack when it resolves.
   */
  | { readonly kind: 'chooseNewTargets' }
  /**
   * CR 702.40a (Storm, D-129): "copy it for each other spell that was cast before it this turn. If the spell has any
   * targets, you may choose new targets for any of the copies." The effect of "When you cast this spell" and nothing
   * else (the engine expands the keyword, `rules/derive-keywords.ts`): the source is the spell on the stack, read
   * from last-known information if it has left (CR 113.7a), and the number is the one `StackData.spellsCastBefore`
   * recorded as it was cast (spells cast since, in response, do not count). Copies of a spell that has left the
   * stack are made from that information (CR 707.10).
   */
  | { readonly kind: 'storm'; readonly gravestorm?: true }
  /**
   * CR 702.56a (Replicate, D-129): "copy it for each time its replicate cost was paid. If the spell has any targets, you
   * may choose new targets for any of the copies." The effect of the trigger the engine expands the keyword into and
   * nothing else, like `storm`: the source is the spell on the stack, read from last-known information if it has left,
   * and the number is the one `StackData.replicated` recorded as it was cast.
   */
  | { readonly kind: 'replicate' }
  /**
   * CR 702.84a (Unearth, D-124): return the source card from its owner's graveyard to the battlefield, with the
   * unearth marks (see the keyword). Does nothing if the card is no longer in a graveyard as the same object
   * (CR 400.7). Only the effect of an activated ability that functions from the graveyard (the engine's
   * expansion of the keyword).
   */
  | { readonly kind: 'unearth' }
  /**
   * CR 702.141a (Encore, D-185): "For each opponent, create a token that's a copy of this card that attacks that opponent this turn if able. The
   * tokens gain haste. Sacrifice them at the beginning of the next end step." The card is the source of the ability, exiled as a cost before the
   * effect resolves, so it is read from its last-known information in the graveyard (CR 113.7a). Each copy is a token that enters like any token
   * (a question it asks as it enters is asked), is required to attack the player it was made for if able (`mustAttackPlayer`), has haste until
   * end of turn and is sacrificed by a delayed triggered ability at the beginning of the next end step. Only the effect of an activated ability
   * that functions from the graveyard (the engine's expansion of the keyword).
   */
  | { readonly kind: 'encore' }
  /**
   * CR 702.24a (Cumulative upkeep, D-127): if the source is on the battlefield under the control of the ability's
   * controller, put an age counter on it, then the controller may pay `cost` for each age counter on it (the cost
   * repeated that many times: partial payments are not allowed); if they do not (or cannot, CR 118.3), they
   * sacrifice it. The same question and payment as `unlessPays` (`rules/pay-unless.ts`). Only the effect of the
   * engine's expansion of the keyword.
   */
  | { readonly kind: 'cumulativeUpkeep'; readonly cost: readonly Cost[] }
  /**
   * "Copy all spells you control, then copy all other activated and triggered abilities you control. You may choose new targets for the copies." (Ulalek, Fused Atrocity; CR 707.10,
   * 707.10c, 113.7a, 605.3b): one copy of each object on the stack that the controller of the effect controls as this resolves: `spells` the spells (a copy of a spell is one too), and
   * `abilities` the activated and triggered abilities other than the one that is resolving (mana abilities never use the stack, CR 605.3b). The copies are made as `copySpell`'s are,
   * from the bottom of the stack up (the controller does not choose that order), under the control of the effect's controller; with `newTargets` `may` they may choose new targets for
   * each copy (CR 707.10c). A copy of a spell is not cast and a copy of an ability is not activated (CR 707.10), so neither triggers what watches that.
   */
  | {
      readonly kind: 'copyStackObjects';
      readonly what: 'spells' | 'abilities';
      readonly newTargets: 'may' | 'no';
    }
  /**
   * "[Do this] at the beginning of the next [step]" (CR 603.7, D-128): the effect creates a delayed triggered
   * ability, a new triggered ability that waits for the beginning of the next `at.step` and then triggers once
   * (CR 603.7b). `at.whose` is the turn it waits for, relative to the controller of the spell or ability that
   * created it: `each` ("the next turn's upkeep": whoever's turn it is) or `you` ("your next upkeep"). The
   * ability belongs to the controller of the spell or ability as it resolved (CR 603.7d, 603.7e) and exists
   * whatever happens to its source (it is not an ability of any object). A step that has already begun this turn
   * does not trigger it (CR 603.7a). `effect` is run when it triggers, with that controller as "you". It names no
   * object (nothing of a spell is left to name, CR 603.7c) and no target: `validateCard` allows only `draw`,
   * `gainLife` and `loseLife` of a player selector and a fixed amount. The ability goes on the stack, can be
   * responded to and is ordered with the controller's other triggers, as any triggered ability.
   */
  | {
      readonly kind: 'delayedTrigger';
      /**
       * `step` `nextMain` (D-217, CR 603.7a, 500.1): "at the beginning of your next main phase": the first main phase of the controller's turns that begins
       * after the ability is created, found as it is created (this turn's postcombat main phase when it is created before it, otherwise the precombat main phase of
       * the controller's next turn); `whose` is then `you`.
       */
      readonly at: {
        readonly step: TriggerStep | 'nextMain';
        /**
         * `owner` (CR 603.7, 603.7c, The Eternal Wanderer: "Return that card to the battlefield under its owner's control at the beginning of that player's next end step"): only with a
         * `moveToZone` of `moved` onto the battlefield at the `endStep`; one delayed ability for each card the exile before it moved, waiting for the end step of that card's owner
         * (`DelayedTrigger.turnOf`, fixed as the ability is created). This turn's end step counts when the owner is the active player (it has not begun, CR 603.7a).
         */
        readonly whose: 'you' | 'each' | 'owner';
      };
      readonly effect: Effect;
    }
  /**
   * "When you next cast an instant or sorcery spell this turn, copy that spell" (D-336, CR 603.7, 603.7a, 603.7b, 603.7c, 603.7d, 514.2): the effect creates a delayed
   * triggered ability of the controller of the spell or ability that creates it (CR 603.7d), whose trigger is `castSpell` by that player of a spell `filter`
   * names. It waits for an event after it was created (CR 603.7a: the spell that made it is not one it sees), triggers once, at the next such cast (CR 603.7b: a spell
   * that does not match does not use it up), and ends with the turn if it has not (the cleanup step, CR 514.2: "this turn"). Its source is the source of the
   * spell or ability that created it, which may be gone (the creature sacrificed to activate it, CR 603.7d, 603.7e), and it does not depend on it. `effect` is what the ability does when it triggers; it is about the spell cast
   * (`triggerSubject`), the only thing it can name (CR 603.7c: nothing else of the spell or ability is left to name): `copySpell` of the spell cast, with a
   * count that is an `Amount` of the game as it resolves. `filter` is a filter of spells (`stackKind: 'spell'`, as the `castSpell` trigger's).
   */
  | {
      readonly kind: 'delayedCast';
      readonly filter: ObjectFilter;
      readonly effect: Effect;
      /**
       * "Whenever you cast a noncreature spell this turn, create a token that's a copy of a non-Saga token you control" (Summon: Good King Mog XII, CR 603.7, 603.7c, 514.2): the delayed
       * ability triggers at every such cast until the end of the turn, not only the next one. Its effect may also choose a permanent (`chooseObjects`) and copy the one chosen.
       */
      readonly repeat?: true;
    }
  /**
   * "Copy the next loyalty ability you activate this turn when you activate it", "Until end of turn, whenever you activate an ability of a planeswalker of that type, copy that ability", "When
   * you next cast an instant spell, cast a sorcery spell, or activate a loyalty ability this turn, copy that spell or ability twice" (CR 603.7, 603.7a, 603.7b, 707.10, 707.10c, 514.2; Jaya's
   * Phoenix, Leori, Repeated Reverberation): a delayed triggered ability of the controller, made as this resolves, that waits for the first of the events it names after it was made
   * (`casts`: a spell the filter names is cast by the controller; `activation`: the controller activates an ability that uses the stack) and then copies the spell or the ability on the
   * stack (the `copySpell` of the `triggerSubject`), `count` times (one when left out), each copy with new targets as its controller chooses (CR 707.10c). Once, and it ends with the turn;
   * with `repeat` at every such event until the end of the turn. The copy is not cast or activated, so it triggers nothing that watches that.
   * `activation.loyalty`: only a loyalty ability (CR 606.2). `activation.ofChosenType` (the planeswalker type the effect before it chose, `chooseCreatureType` with `planeswalker`): only an
   * ability of a planeswalker that has that type (read as it was as the ability was activated, CR 113.7a).
   */
  | {
      readonly kind: 'delayedCopy';
      readonly casts?: readonly ObjectFilter[];
      readonly activation?: { readonly loyalty?: true; readonly ofChosenType?: true };
      readonly count?: number;
      readonly repeat?: true;
    }
  /**
   * "Until your next turn, whenever a creature an opponent controls attacks, it gets -1/-0 until end of turn." (CR 603.7, 603.7c, 500.1, 508.1, 611.2a; Jace, Architect of Thought): a delayed
   * triggered ability of the controller, made as this resolves, that triggers at each attack of a creature of a player who is an opponent of the controller and gives it `power` and
   * `toughness` until end of turn (as the attack is declared), until the controller's next turn begins (the turn it resolves in not counted). It is no ability of any object, so it
   * goes on whatever happens to the source.
   */
  | {
      readonly kind: 'delayedAttackerPump';
      readonly power: number;
      readonly toughness: number;
    }
  /**
   * "That creature enters with two additional +1/+1 counters on it" (Yuna, Grand Summoner, CR 614.1c, 122.6, 603.7): only in the effect of a `delayedCast` whose filter names creature spells: the spell
   * that was cast (the `triggerSubject`) remembers that the permanent it becomes enters with `count` counters of the kind `counter` on it, with those it already enters with. Does nothing when
   * the spell has left the stack as the ability resolves. `count` may be an amount (Communal Brewing: "X additional +1/+1 counters on it, where X is the number of ingredient counters on
   * ~"), read as the ability resolves (CR 608.2h), the permanent with the ability as it last existed when it has left (CR 113.7a); nothing for 0.
   * It is also the body of a cast trigger (`castSpell`) whose filter names creature spells.
   */
  | { readonly kind: 'spellEntersWithCounters'; readonly counter: string; readonly count: Amount }
  /**
   * "Whenever you cast an artifact creature spell, it gains sunburst." (CR 702.44a, 702.44d, 400.7, 611.2): the spell `spell` names, a spell on the stack (the `triggerSubject` of a cast
   * trigger or of a `delayedCast`), gains the keyword for as long as it is a spell: it is kept in its stack data (`StackData.gainedKeywords`), and the permanent the spell becomes reads it as
   * it enters (a new object, CR 400.7, so no continuous effect of the stack lasts, but Sunburst works as the object enters). Only Sunburst and Bloodthirst (CR 702.54a: "Whenever you cast a Vampire creature spell, it gains bloodthirst 3"), the keywords that put counters on the permanent as it
   * enters, read from the spell it came from; each time it is gained is one more instance (CR 702.44d). Does nothing when the spell is no longer on the stack as this resolves, and for a copy of a
   * spell or an ability (CR 707.10: not cast, so no mana was spent).
   */
  | {
      readonly kind: 'spellGainsKeyword';
      readonly spell: ObjectRef;
      readonly keyword: Extract<Keyword, { readonly kind: 'sunburst' | 'bloodthirst' }>;
    }
  /**
   * CR 702.62a (Suspend, D-128): "remove a time counter from it", where "it" is the source: a card in exile that is
   * suspended (it has a time counter). Does nothing if the source is no longer that card in exile (CR 603.4: the
   * intervening "if this card is suspended" is checked again as the ability resolves). Only the effect of the
   * engine's own suspend ability (`validateCard` refuses it anywhere else).
   */
  | { readonly kind: 'removeTimeCounter' }
  /**
   * CR 702.62a, 702.35a (D-128): the source card, in exile, is cast as its ability resolves (CR 608.2g: no player
   * gets priority, the spell goes on the stack and the ability goes on resolving). `mode` `suspend`: "you may play
   * it without paying its mana cost if able. If you don't, it remains exiled. If you cast a creature spell this
   * way, it gains haste" (the spell remembers it, `StackData.suspended`); `madness`: "its owner may cast it by
   * paying [its madness cost] rather than paying its mana cost. If that player doesn't, they put this card into
   * their graveyard"; `miracle` (D-274, CR 702.94a): the source card is in its owner's hand, not in exile, and "you may
   * cast it by paying [its miracle cost] rather than its mana cost"; declining leaves it in the hand. The question is asked only when the card could be cast (a legal target for each of its
   * targets, the cost payable). Only the effect of the engine's own suspend and madness abilities
   * (`validateCard` refuses it anywhere else).
   */
  | { readonly kind: 'castExiled'; readonly mode: 'suspend' | 'madness' | 'miracle' }
  /**
   * "[Player] becomes the monarch" (CR 725.1, 725.3, D-127): the designation moves to the player the selector
   * names (one player), and the previous monarch ceases to be the monarch. Nothing happens when that player is
   * already the monarch or has left the game. The designation belongs to the player: it stays when the source
   * leaves the battlefield.
   */
  /**
   * "Earthbend N" (the keyword action of Avatar: The Last Airbender; rulings of 2025-10-02): the land `objects` names (a target land the controller controls) becomes a 0/0 land
   * creature with haste in addition to its other types, for good (it keeps its land type, subtypes and abilities); then `count` +1/+1 counters are put on it; and a delayed triggered
   * ability of the controller, about that permanent only (CR 603.7c, 603.7e), returns it to the battlefield tapped under the controller's control when it dies or is exiled
   * (the card it became in a graveyard or in exile; a land that goes to any other zone, or a token, is not returned). A land that is no longer a land on the battlefield as the effect
   * resolves is not affected and nothing is done (CR 608.2b); a land already a creature gets the counters and the 0/0 base power and toughness again. The counters put are something done, so a "When you do"
   * reflexive ability may follow (Earth Rumble, CR 603.12).
   */
  | {
      readonly kind: 'earthbend';
      readonly objects: ObjectSelector;
      readonly count: Amount;
    }
  | { readonly kind: 'becomeMonarch'; readonly player: PlayerSelector }
  /**
   * "[Player] takes the initiative" (CR 726.1, 726.3, 726.5): the player the selector names (one player) has the initiative and the player who had it ceases to. A player who
   * already has it takes it again: nothing changes but the "whenever a player takes the initiative" ability (CR 726.2) triggers and they venture into Undercity again. Nothing
   * happens for a player who has left the game. The designation belongs to the player: it stays when the source leaves the battlefield. See `rules/initiative.ts`.
   */
  | { readonly kind: 'takeInitiative'; readonly player: PlayerSelector }
  /**
   * "[Player] ventures into Undercity" (`dungeon: 'undercity'`, CR 701.49d, 726.2) and "venture into the dungeon" (`dungeon: 'any'`, CR 701.49a-c, 309): each player the selector names
   * (in APNAP order) enters a dungeon if they are in none, else moves their venture marker to the next room, choosing which when two arrows leave the room (a `chooseOption` decision of
   * purpose `dungeonRoom`), else (on the bottommost room) completes the dungeon and enters one again. Entering, "the dungeon" chooses among the dungeons other than Undercity, one already
   * completed included (a `chooseOption` decision of purpose `dungeon`); "Undercity" enters Undercity. A player already in a dungeon goes on in it either way (CR 701.49d). Moving into a
   * room triggers its room ability (CR 309.4c). See `rules/dungeon.ts`.
   */
  | {
      readonly kind: 'venture';
      readonly player: PlayerSelector;
      readonly dungeon: 'undercity' | 'any';
    }
  /**
   * "Take an extra turn after this one", "target player takes an extra turn after this one" (CR 500.7): each player the selector names (in APNAP order when several)
   * is given a turn that is added directly after the current one; the most recently created extra turn is taken first, and afterwards the turn order goes on from the
   * player whose turn they followed. A player who has left the game takes none.
   */
  | { readonly kind: 'extraTurn'; readonly player: PlayerSelector }
  /**
   * "Each player who owns a spell you cast this way loses life equal to its mana value" (Kefka, Dancing Mad, issue 97; CR 202.3, 119.3, 101.4): of the objects `spells` names (`moved`) only those that are
   * spells on the stack count (the ones a `castFree` with `remember` cast: they are still there while the ability resolves, CR 608.2g); for each, in APNAP order of their owners, its owner loses life equal to
   * its mana value (an {X} counts as the X announced, CR 202.3e).
   */
  | {
      readonly kind: 'loseLifeManaValue';
      readonly spells: Extract<ObjectRef, { readonly kind: 'moved' }>;
    }
  /**
   * CR 406.1 (Exile). With `linked` (D-139, CR 607.2a: "Imprint", "exiled with this creature"): the cards exiled are remembered by the
   * permanent the ability belongs to, in the order they were exiled, for the static `takeFromLinkedExile` that reads them. The link is
   * the permanent's own: it is lost when the permanent leaves the battlefield (CR 400.7), and a card that leaves exile is not
   * linked any more. Only in an ability of a permanent (`validateCard` also needs a static ability of the face that reads them).
   */
  | {
      readonly kind: 'exile';
      readonly objects: ObjectSelector;
      readonly linked?: true;
      /**
       * "Exile an instant or sorcery card at random from your graveyard" (Arcane Bombardment, issue 121, CR 701.13): of the objects `objects` names, one is exiled, picked by the game's seeded
       * generator (nobody chooses); with one or none there is nothing to pick. With `each` of a filter of cards in a zone outside the battlefield.
       */
      readonly atRandom?: true;
      /**
       * "Exile a card at random from each opponent's graveyard" (Kefka, Dancing Mad, issue 97; CR 701.13, 101.4): with `atRandom`, one card is picked for each owner of the objects `objects` names
       * (one seeded pick per graveyard, owners in APNAP order), not one overall. An owner with no card has none exiled.
       */
      readonly perOwner?: true;
      /**
       * "Exile target nonland permanent ... until this enchantment leaves the battlefield" (CR 610.3, D-149): the cards are returned to the battlefield
       * under their owners' control (CR 610.3c) when the permanent the ability belongs to leaves the battlefield. If it has left already as the
       * effect would exile them (the ability was on the stack when it did), nothing is exiled (CR 610.3a, 610.3b). The return is made by a
       * delayed triggered ability the exile creates for each card, which goes on the stack and resolves as any ability does (CR 610.3 says the
       * return is immediate: `docs/ROADMAP.md`); a card that left exile in the meantime is a new object and is not returned (CR 400.7), a token
       * has ceased to exist (CR 111.7). Only in an ability of a permanent.
       * `opponentBecomesMonarch` (D-231, "Exile target creature an opponent controls until an opponent becomes the monarch", Palace Jailer): the cards are returned, as the
       * second one-shot effect of CR 610.3, when a player other than the controller of the ability becomes the monarch (CR 725.3, 725.4 too); if one did since the ability
       * triggered, as the exile would happen, nothing is exiled (CR 610.3b). Not tied to the permanent: it may leave and the cards stay exiled.
       */
      readonly until?: 'sourceLeaves' | 'opponentBecomesMonarch' | 'targetLeaves';
      /**
       * `until` `targetLeaves` (Calix, Destiny's Hand: "Exile target creature or enchantment you don't control until target enchantment you control leaves the battlefield", CR 610.3, 115.1):
       * the permanent the cards come back for is another target of the spell or ability, not its source. If that target has left the battlefield or is no longer legal as the effect
       * would exile them, nothing is exiled (CR 610.3a, 610.3b, 608.2b). Only with `until` `targetLeaves`, and then required.
       */
      readonly untilTarget?: { readonly kind: 'target'; readonly id: string };
    }
  /**
   * CR 701.21: the controller of the effect sacrifices (`player` left out), or, with `player`, the
   * player or players that selector names, each one choosing among the permanents they control ("Defending
   * player sacrifices two permanents", Annihilator CR 702.86a; "each opponent sacrifices a creature").
   * `player` is only for a `choose` selector: the others name permanents, which only their controller
   * can sacrifice (CR 701.21a). `byController` (D-196, "the blocking creature's controller sacrifices it"): each permanent the effect names
   * (a reference or `each`, not a `choose`) is sacrificed by the player who controls it as the effect resolves, whoever that is, not by the
   * controller of the effect; one that has left the battlefield is skipped. Not with `player`.
   */
  | {
      readonly kind: 'sacrifice';
      readonly objects: SacrificeSelector;
      readonly player?: PlayerSelector;
      readonly byController?: true;
      /**
       * The sacrifice of Exploit's ability (CR 702.110a, 702.110b): what is sacrificed is "exploited" by the creature with the ability, which the `exploits` trigger of that creature reads. Only the
       * engine's own Exploit ability writes it (`validateCard` refuses it in card data); with a `choose` selector and no `player`.
       */
      readonly exploit?: true;
    }
  /**
   * "Each player chooses a number of lands they control equal to the number of lands controlled by the player who controls the fewest, then sacrifices the rest. Players discard cards and
   * sacrifice creatures the same way." (Magus of the Balance, CR 101.4, 608.2d, 701.21a, 701.9): one of the three parts, as an effect of its own (a card says them in a row: `lands`,
   * `hand`, `creatures`). Every player still in the game counts the lands (or creatures) they control, or the cards in their hand; the smallest number is what each player keeps. The
   * players choose which to keep in APNAP order (a player with no more than that number keeps all and chooses nothing), and then all the others are sacrificed (discarded) at once.
   */
  | {
      readonly kind: 'balance';
      readonly what: 'lands' | 'hand' | 'creatures';
    }
  /**
   * "Each player chooses any number of creatures they control with total power 4 or less, then sacrifices all other creatures they control" (Slaughter the Strong, CR 608.2d,
   * 701.21a, 101.4, 208.1): each player the selector names, in APNAP order, chooses among the permanents that match `filter` that they control (the matching permanents of one
   * player only) any set whose power adds up to at most `totalPowerAtMost` (power as `derive` gives it as the effect resolves, a negative power subtracting, CR 208.1), the ones
   * chosen already known to the later players. Nothing is sacrificed until the last has chosen; then every permanent that matches and was not chosen is sacrificed at once
   * (one that can't be sacrificed, CR 101.2, stays). `filter` has no controller of its own, no zone but the battlefield, and `totalPowerAtMost` is a whole number of 0 or more.
   */
  | {
      readonly kind: 'keepOrSacrifice';
      readonly players: PlayerSelector;
      readonly filter: ObjectFilter;
      /** The limit on the total power of what is kept; exactly one of this, `keepAtMost` and `keepExactly`. */
      readonly totalPowerAtMost?: number;
      /**
       * "That player chooses up to two creatures they control, then sacrifices the rest" (CR 608.2d, 701.21a, 101.4; Archfiend of Depravity): the limit is on how many are kept, 0 or more,
       * instead of on their total power. The player may keep fewer; one who controls no more than that many sacrifices nothing.
       */
      readonly keepAtMost?: number;
      /**
       * "Each player chooses six lands they control, then sacrifices the rest" (Planetary Annihilation, CR 608.2d, 701.21a, 101.4): the limit is on how many are kept, and the player keeps
       * exactly that many (all of them when they control no more, which chooses nothing), 0 or more, instead of at most that many. The choices are made in APNAP order, then the rest are sacrificed at once.
       */
      readonly keepExactly?: number;
    }
  /**
   * "Each player chooses a party from among creatures they control, then sacrifices the rest" (Stick Together, CR 700.8d, 701.21a, 101.4): each player the selector names, in APNAP
   * order, chooses a party among the creatures they control (up to one each of Cleric, Rogue, Warrior and Wizard, every one a different creature, `chooseParty` decision), the ones
   * chosen already known to the later players. Nothing is sacrificed until the last has chosen; then every creature a player controls that is not in their party is sacrificed at once
   * (one that can't be sacrificed, CR 101.2, stays).
   */
  | {
      readonly kind: 'chooseParty';
      readonly players: PlayerSelector;
    }
  | {
      readonly kind: 'moveToZone';
      /**
       * What moves: references and `each` as for any effect, or `choose` ("return a land you control
       * to its owner's hand"): the controller picks among the permanents they control that match,
       * with a `choosePermanent` decision (purpose `effect`) unless no more qualify than are needed
       * (CR 608.2d). `choose` needs `controller: 'you'` in its filter and `to` other than the
       * battlefield.
       */
      readonly objects: ObjectSelector | ChooseSelector;
      /**
       * "Each opponent chooses a creature with the greatest mana value among creatures they control. Return those creatures to their owners' hands." (Summon: Valefor, CR 608.2d, 101.4): each
       * player the selector names, in APNAP order, chooses among the permanents they control that the `choose` matches (with `greatest` or `least` of it, `count` of them), the choices already
       * made known to the players after; once the last has chosen, the permanents chosen move, each player's together (CR 603.10a). Only with a `choose` of battlefield permanents and a `to` of `hand`,
       * `library`, `graveyard` or `exile`, not optional; a player with nothing to choose lets the next one choose. Without `player` the controller of the effect chooses.
       */
      readonly player?: PlayerSelector;
      /**
       * `exile` (CR 406.1, 608.2d): only for a `choose` of cards in the hand or the graveyard ("you may exile a creature card from your graveyard"): the player chooses
       * and the cards are exiled; what was exiled is what `moved` names afterwards ("If you do, create a token that's a copy of that card"). Any other exile is the `exile` effect.
       * `command` (issue 103, CR 903.9, Hellkite Courser): "Return it to the command zone at the beginning of the next end step", only in the effect of a `delayedTrigger` about the
       * commander an earlier effect put onto the battlefield (`moved`); the card goes to the command zone of its owner.
       */
      readonly to: 'hand' | 'graveyard' | 'library' | 'battlefield' | 'exile' | 'command';
      /**
       * "Exile a creature or planeswalker card from each graveyard ... cards exiled with this Saga" (King Narfi's Betrayal, CR 607.2a): the cards exiled are remembered by the permanent the ability
       * belongs to, as `exile.linked` does, for `linkedExile`. Only with `to` `exile` and a `choose` selector, in an ability of a permanent.
       */
      readonly linked?: true;
      /**
       * "Each player chooses two nontoken, non-Vehicle creatures they control. Exile them until this Vehicle leaves the battlefield" (Foreboding Steamboat, CR 610.3, 610.3a, 610.3c, 101.4): as
       * `exile.until`, the cards are returned to the battlefield under their owners' control when the permanent the ability belongs to leaves it, and nothing is exiled when it has left
       * already as the exile would happen. Only with `to` `exile` and a `choose` selector with `players` (the cards chosen are exiled from the battlefield), in an ability of a permanent.
       */
      readonly until?: 'sourceLeaves';
      /**
       * For library: `top`, `bottom`, or a number N of 2 or more, "Nth from the top" ("third from the top" is 3): the card
       * goes below the first N - 1 cards, or on the bottom when the library has fewer than N cards (CR 401.7, D-135).
       * For battlefield: tapped.
       */
      readonly position?: 'top' | 'bottom' | number;
      /**
       * "Put target creature into its owner's library just beneath the top X cards of that library, where X is the result" (Underdark Rift, CR 401.7, 706.2): the object goes below the
       * first `beneathTop` cards of its owner's library (the top when the amount is 0), or on the bottom when the library has fewer cards. Read as the effect runs. Only with `to` `library`,
       * no `position`, and a selector that is no `choose`.
       */
      readonly beneathTop?: Amount;
      /**
       * "Put the rest on the bottom of your library in a random order" (D-655, CR 401.4, 701.20): the cards the effect names (more than one) are put at the bottom in an order
       * the seeded generator makes, nobody choosing and nobody seeing it. Only with `to` `library` and `position` `bottom`.
       */
      readonly random?: true;
      /**
       * "Put all creatures on the bottom of their owners' libraries" (CR 401.4, 108.3, 400.3): each owner of two or more of the cards that reach the bottom of their library arranges
       * them there in an order they choose and do not reveal (an `arrangeCards` decision of purpose `bottom`, the owners asked in turn order, CR 101.4). A token ceases to exist
       * (CR 111.7) and a commander its owner puts into the command zone (CR 903.9b) is not among them. Only with `to` `library`, `position` `bottom`, a selector that is no
       * `choose`, and without `random`.
       */
      readonly ownersArrange?: true;
      readonly tapped?: boolean;
      /**
       * For battlefield: "under its owner's control" (`owner`) or "under your control" (`you`, the
       * controller of the spell or ability). Left out it means `you`: CR 110.2a puts an object an
       * effect puts onto the battlefield under the control of the player performing the effect
       * unless the effect states otherwise. (An omitted control once meant the control the object
       * had where it was, the owner's for a card; that was wrong.)
       */
      readonly controller?: 'owner' | 'you';
      /**
       * "Return it to the battlefield face down ... It's a Forest land" (CR 708.2, 708.3, 613.2b): the permanents enter face down, as a land with the Forest subtype and no other
       * characteristic (the face-down status `forestLand`); the card's own enters replacements and triggers do not apply (CR 708.3). Only with `to` `battlefield` and a selector
       * that is not `choose`. A face-down permanent of this kind is never turned face up.
       * `morph` (CR 708.2a, 708.3, 702.37e, Deathmist Raptor: "return this card ... to the battlefield face down"): the card enters as a 2/2 face-down creature with no characteristics
       * of its own; it can be turned face up for its morph cost if it has one (and for its megamorph cost, with the counter), and cannot be turned face up if it has none. Not with a `choose` selector.
       * `manifest` (CR 701.40a, 701.40b, Scroll of Fate: "Manifest a card from your hand"): the card the player chooses among the cards of their hand (a `choose` selector with `filter.zone`
       * `hand`, and `to` `battlefield`) is put onto the battlefield face down as a manifested 2/2 creature under their control, which can be turned face up as any manifested card can.
       */
      readonly faceDownAs?: 'forestLand' | 'manifest' | 'morph';
      /**
       * For battlefield: the permanents enter with `count` counters of the kind on them ("return it to
       * the battlefield with a -1/-1 counter on it", Persist, CR 702.79a), put on as they enter (CR 122.6
       * and 614.1c: a replacement effect), so they are there when anything triggers from the entering.
       */
      readonly withCounters?: EntryCounter | readonly EntryCounter[];
      /**
       * "Return a creature card from your graveyard to the battlefield with a number of +1/+1 counters on it equal to that result" (Grave Endeavor; CR 122.6, 614.1c, 608.2h): as
       * `withCounters` with `amount` counters of the kind, the amount read once as the instruction runs; none when it is 0. Only with `to` `battlefield`, and not with `withCounters`.
       */
      readonly withCountersAmount?: { readonly counter: string; readonly amount: Amount };
      /**
       * "Return this card from your graveyard to the battlefield attached to target creature you control with power 1 or less" (CR 303.4f, 303.4g,
       * D-207): the Aura card enters the battlefield already attached to the target the effect names, which is not a choice of its controller. Only
       * with `to` `battlefield`; a `target` of the ability, an object. A card that cannot enchant it stays where it is (CR 303.4g).
       * `moved` ("... to the battlefield attached to that token", "... attached to that creature"; issue 89, CR 303.4f, 303.4i, 400.7j): the object an earlier effect of the
       * same sequence made or put onto the battlefield, or, in a `reflexive` ability with `carriesMoved`, the one the resolution that created it made. An Aura it cannot enchant
       * stays where it is; an Equipment enters unattached when the object is not a creature (rules text unchecked, see docs/ROADMAP.md); nothing named is nothing moved.
       * In a `delayedTrigger` the object is the one that was named as the ability was created.
       */
      readonly attachTo?:
        | { readonly kind: 'target'; readonly id: string }
        | { readonly kind: 'moved' }
        // Mantle of the Ancients (CR 303.4f, 303.4b): "... to the battlefield attached to enchanted creature": the permanent the source is attached to (`ObjectRef` `attached`), as it is or as it was.
        | { readonly kind: 'attached' }
        | Extract<ObjectRef, { readonly kind: 'boundObjects' }>;
      /**
       * "Return enchanted creature card to the battlefield under your control" for an Aura that then enchants it (CR 400.7, 303.4; Animate Dead): the permanent the card becomes remembers it
       * was put onto the battlefield with the source of this ability (`GameObject.putWith`, read by `ObjectFilter.putWithSource` and `ObjectRef` `putWithThis`). Only with `to` `battlefield`
       * and a source that is a permanent (the ability of an Aura).
       */
      readonly putWithSource?: true;
      /**
       * "Return each Aura card from your graveyard to the battlefield. Only creatures can be enchanted this way." (CR 303.4f, 303.4g, Retether): an Aura card put onto the battlefield by this
       * effect enters only if what it is attached to as it enters has one of these types, on top of what its own enchant ability allows; one with no such object stays where it is. Only with
       * `to` `battlefield`, and not with `attachTo`.
       */
      readonly hostTypes?: readonly CardType[];
      /**
       * "You may exile any number of non-Angel creatures you control until this creature leaves the battlefield" (Glorious Protector, CR 610.3, 608.2d): the permanents chosen as the effect
       * resolves (a `choose` selector with `anyNumber` and `optional`, among the battlefield permanents the controller controls) are exiled and return to the battlefield under their
       * owners' control when the permanent the ability belongs to leaves it, as `exile.until` does (CR 610.3a, 610.3b: if it has left already, nothing is exiled; a token is gone, CR 111.7).
       * Only with `to` `exile`, in an ability of a permanent.
       */
      readonly untilSourceLeaves?: true;
    }
  /**
   * "Counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard" (CR 701.6a, 614.1a): with `exileInstead` each spell
   * countered is exiled, not put into its owner's graveyard; the card exiled is what `moved` names afterwards ("then you may cast it without paying its mana cost"), and `moved`
   * is empty when nothing was countered (a spell that can't be countered stays on the stack).
   */
  | { readonly kind: 'counter'; readonly objects: ObjectSelector; readonly exileInstead?: true }
  /**
   * "Counter [it] unless its controller pays [cost]" (CR 702.21a Ward, 701.6): the controller of
   * each spell or ability named is asked, as this resolves, whether to pay; if they decline, or
   * cannot pay, it is countered. Only `mana` and `payLife` costs without X. `objects` is the
   * `triggerSubject` of a trigger whose subject is a spell or ability (the question has purpose
   * `ward`), or a `target` ("Counter target spell unless its controller pays {3}", purpose
   * `counterUnlessPays`; a target that already left the stack is skipped, CR 608.2b).
   */
  | {
      readonly kind: 'counterUnlessPays';
      readonly objects: ObjectSelector;
      readonly cost: readonly Cost[];
      /**
       * "Counter target spell unless its controller pays mana equal to the greatest power among creatures you control" (CR 118.12a, 202.1; Galadriel group 3): the payer must also pay
       * that much generic mana, the amount read as this effect resolves (CR 608.2c), before the payer is asked. `cost` is then empty, or one generic mana cost the amount is added to ("pays {2} plus an additional {1} for each Faerie you control", CR 118.12a). An amount of 0 is a payment of nothing, so
       * nothing is countered. Only a target spell (not the triggering spell of a Ward).
       */
      readonly genericAmount?: Amount;
    }
  /**
   * "[Do something] unless [a player] pays [cost]" (CR 118.12a, D-111): "you may draw a card unless that
   * player pays {1}". It means "[the player] may pay [cost]. If they don't, [do something]": as this
   * resolves, each player `player` names (a `controllerOf` the `triggerSubject` is "that player") is
   * asked whether to pay, with the same question and payment as Ward's (rules/pay-unless.ts); a player who
   * cannot pay the whole cost is not asked (CR 118.3) and has not paid. For each player who does not pay,
   * `effect` runs once, with the controller of the ability as "you" (a different player pays, the
   * effect is still the controller's). With `optional: true` the controller is asked "you may" before
   * each time `effect` would run (after the payment question, CR 118.12a). Only `mana`, `payLife` and
   * `discard` costs without X, as for Ward.
   */
  | {
      readonly kind: 'unlessPays';
      readonly player: PlayerSelector;
      readonly cost: readonly Cost[];
      readonly effect: Effect;
      readonly optional?: true;
      /**
       * "That opponent may pay {X}, where X is the number of cards in their hand" (Champions of Minas Tirith, CR 107.3, 118.12a): the {X} symbols of the mana cost are the number of cards in the
       * hand of the player asked, counted as that player is asked (a player with no card in hand pays nothing and is not asked: the cost is paid). Only a mana cost whose symbols are {X}.
       */
      readonly xIsHandSize?: true;
      /**
       * Marks the payment of an Echo trigger (CR 702.30a, D-127): the decisions it asks carry `upkeep: 'echo'`
       * so that the player is told why they are paying. Only the engine's expansion of Echo sets it.
       */
      readonly upkeep?: 'echo';
    }
  /**
   * `upTo` (D-217, CR 121.1, 608.2d): "may draw up to two cards": the player the selector names (one player) chooses how many, from none to `count`, as the
   * instruction comes up (a `chooseX` decision of purpose `drawUpTo`, asked of that player, not of the controller of the effect).
   */
  | {
      readonly kind: 'draw';
      readonly player: PlayerSelector;
      readonly count: Amount;
      readonly upTo?: true;
      /**
       * "Draw a card and reveal it" (CR 701.20a, 400.7j; Galadriel group 3): the card drawn is revealed as it is drawn (the event `cardsRevealed`, from the hand) and is what
       * the later `moved` reference of the same resolution names ("that card's mana value"). "Draw three cards and reveal them" (Mad Wizard's Lair): each card is revealed as it is
       * drawn and `moved` names all of them. Only a number of cards (`validateCard` checks it), never with `upTo`. A draw that
       * draws no card (an empty library, a replacement) reveals nothing and leaves `moved` empty.
       */
      readonly reveal?: true;
    }
  /**
   * CR 701.9 (Discard). With `unless` (D-139: "Discard two cards unless you discard an artifact card"): the player discards `count` cards, or
   * instead one card the filter matches: they choose, and may discard only that one card if they have one (a hand with none that matches
   * discards `count` as usual). The filter describes cards in the hand, so it sets no zone or controller.
   */
  | {
      readonly kind: 'discard';
      readonly player: PlayerSelector;
      readonly count: Amount;
      readonly unless?: ObjectFilter;
      /**
       * "Discard a card at random" (CR 701.9b, D-209): the cards come from the hand as the game's seeded generator picks them: nobody chooses. `count` cards,
       * or the whole hand when it holds fewer. Never with `anyNumber` or `unless`.
       */
      readonly random?: true;
      /**
       * "Discard any number of cards" (D-151, CR 701.9): the player chooses none, some or all of the cards in their hand; `count` is 0 and
       * unread. What was discarded is what a later `thisWay` `discarded` amount counts ("then draw that many cards").
       */
      readonly anyNumber?: true;
      /**
       * "Discard any number of land cards" (CR 701.9, Nantuko Cultivator): the cards that may be chosen are those of the hand the filter matches (types, supertypes, subtypes;
       * no zone, no controller); the others stay. Only with `anyNumber`. What was discarded is what a later `thisWay` `discarded` amount counts.
       */
      readonly cards?: ObjectFilter;
      /**
       * "Discard up to two cards" (CR 701.9, 107.1c; Cathartic Pyre): the player chooses none, one or as many as `count` of the cards in their hand (all of a smaller hand may be chosen). What was
       * discarded is what a later `thisWay` `discarded` amount counts ("then draw that many cards"). Never with `anyNumber`, `hand`, `random`, `unless` or `together`.
       */
      readonly upTo?: true;
      /**
       * "Each player discards their hand" (Lorehold group 3, CR 701.9a, 402.1): every card of the hand of each player the selector names, as many as that player's hand holds when the
       * instruction comes up (so the plural selectors discard each their own hand); nobody chooses. `count` is 0 and unread. Never with `anyNumber`, `unless` or `random`.
       */
      readonly hand?: true;
      /**
       * "Each player who can't discards a card" (CR 701.9, 101.4, Plaguecrafter): with several players named, each chooses their cards in turn order, knowing nothing of the others' choices, and
       * only when the last has chosen are all the chosen cards discarded at once. Left out, each player's discard happens as that player's turn to act comes. Never with `random` or `hand`.
       */
      readonly together?: true;
    }
  | { readonly kind: 'gainLife'; readonly player: PlayerSelector; readonly amount: Amount }
  | { readonly kind: 'loseLife'; readonly player: PlayerSelector; readonly amount: Amount }
  /**
   * "<Players> lose the game." (CR 104.3e: an effect may state that a player loses the game, D-269): each player the selector names, who is
   * still in the game, loses it at once, together (CR 104.4a: if every player remaining loses simultaneously the game is a draw). A player who
   * "can't lose the game" (`cantLoseGame`, CR 101.2: the "can't" wins) does not. The player leaves the game as a conceding player does (CR 104.5); the
   * game ends when one player is left (CR 104.2a). Any player selector is meant: "you", "that player", "target player", "each opponent", "each
   * player" and "each player this creature attacked this turn" are all read (CR 104.3e: the effect names the player).
   */
  | { readonly kind: 'loseGame'; readonly player: PlayerSelector }
  /**
   * "You win the game." (CR 104.2b: an effect may state that a player wins the game; CR 104.1: the game ends immediately when a player wins): the one player the selector names
   * wins at once and the game ends, whoever else is in it (a player who "can't lose the game" does not stop it ending). When an opponent of the player has a permanent that says "your
   * opponents can't win the game" (`opponentsCantWin`) the player does not win: the "can't" effect wins (CR 101.2). Nothing happens for a player who has left the game. The selector
   * must name one player ("you", "that player", "target player").
   */
  | { readonly kind: 'winGame'; readonly player: PlayerSelector }
  /**
   * "Exile them, then meld them into R." (CR 701.42a, 701.42b, 701.42c, 712.4a, D-278), the ability of a meld card: it exiles the permanent it belongs to
   * and the creature named `partner` that its controller both owns and controls, then puts the two cards onto the battlefield as one melded permanent
   * (CR 712.14c), under the control of the controller of the ability. The cards can be melded only if they are the two cards of one meld pair, neither a token
   * (`rules/melded.ts`, `meldPairIssue`: the data of the cards must say so, and the name of their combined face must be `result`) and both are still in exile;
   * otherwise they stay where they are (CR 701.42c, a `meldFailed` event). When several creatures with that name qualify, the one that can be melded is taken.
   * Only in a triggered ability of a meld card (`validateCard`); the condition that goes with it is `ownsAndControlsNamed`.
   */
  | { readonly kind: 'meld'; readonly partner: string; readonly result: string }
  /**
   * "Target player's life total becomes 1." (CR 119.5, D-201): each player the selector names gains or loses the life that takes their life total
   * to `amount`, a whole number of 0 or more (the life gained or lost triggers what it triggers, CR 119.9; nothing happens to a player who already has
   * that total). `amount` can read a current player life total and perform arithmetic on it.
   */
  | { readonly kind: 'setLifeTotal'; readonly player: PlayerSelector; readonly amount: Amount }
  /**
   * "Exchange target opponent's life total with this creature's toughness" (CR 701.12a, 701.12g, 119.5, 119.7, 119.8, 613.4b): the one player `player` names and the one permanent `object`
   * names swap the values: the player gains or loses the life that makes their life total equal the permanent's `stat` as the effect resolves (replacement effects may modify it, and
   * the life gained or lost triggers what it triggers), and a continuous effect of layer 7b with no end sets the permanent's base `stat` to the life total the player had. If the entire
   * exchange can't be completed (the player has left the game or the permanent is not on the battlefield, no `stat` of it, a player who can't gain life would be given a higher total, or whose
   * life total can't change would be given another) nothing happens (CR 701.12a). A player who can't lose life is not read (the engine has no such effect).
   */
  | {
      readonly kind: 'exchangeLifeWithPt';
      readonly player: PlayerSelector;
      readonly object: ObjectRef;
      readonly stat: 'power' | 'toughness';
    }
  /**
   * CR 701.26a (Tap). `objects` may (D-139) be a `choose` selector, "you may tap X untapped Myr you control" (`anyNumber`, the
   * controller chooses none, some or all of the untapped permanents they control that match, so the X is how many they chose) or
   * "tap two untapped creatures you control" (`count`): the choice is the controller's (CR 608.2d), the filter says `controller`
   * 'you' and is read as untapped. Summoning sickness does not matter (CR 302.6). What was tapped is what a later `thisWay`
   * `tapped` amount counts and what `didPrevious` ("if you do") reads: nothing tapped is not "doing it".
   */
  | { readonly kind: 'tap'; readonly objects: ObjectSelector | ChooseSelector }
  /**
   * "For each opponent, tap up to one untapped creature you control. When you do, gain control of target creature that player controls with power less than or equal to the tapped
   * creature's power for as long as you control ~." (Nihiloor; CR 603.12, 608.2d, 701.26a, rulings 2021-07-23): the controller chooses, for each opponent still in the game in turn
   * order from them, up to one untapped permanent they control that `filter` matches (not one chosen already), then taps all the chosen at the same time. Then one `reflexive` ability
   * is created for each permanent tapped (none when none was): its "that player" is the opponent it was chosen for (`controller: 'triggerPlayer'` in its targets) and it carries that
   * permanent (`moved`: `powerAtMostMoved` reads its power, from last-known information once it has left, CR 608.2h). `reflexive` has `carriesMoved` and no other option.
   */
  | {
      readonly kind: 'tapForEachOpponent';
      readonly filter: ObjectFilter;
      readonly reflexive: Extract<Effect, { readonly kind: 'reflexive' }>;
    }
  /**
   * "You may reselect which player or permanent target attacking creature is attacking" (CR 508.7, D-139): the controller of the effect
   * (not the creature's controller) chooses what each creature `objects` names that is attacking attacks from now on: a player who
   * is an opponent of its controller, a planeswalker such an opponent controls or a battle such an opponent protects (CR 508.7c).
   * The creature's current target is among the options, so keeping it is the "may" not. The creature stays in combat, is not
   * declared as an attacker again, no attack trigger happens again and no requirement or restriction on declaring attackers applies
   * (CR 508.7a, 508.7b). A creature that is not attacking, or has no other target, is left as it is.
   */
  | { readonly kind: 'reselectAttack'; readonly objects: ObjectSelector }
  /**
   * CR 701.26a (Untap). `objects` may (D-216) be a `choose` selector with `upTo`, "Untap up to three lands." (Frantic Search): the controller chooses
   * none up to `count` of the tapped permanents on the battlefield the filter matches (CR 608.2d; not targets, so a permanent that cannot be
   * targeted may be chosen). A permanent with a stun counter loses one instead of untapping (CR 122.1d).
   */
  | { readonly kind: 'untap'; readonly objects: ObjectSelector | ChooseSelector }
  /**
   * "For each creature target player controls, create a token that's a copy of that creature, except it has haste and \"At the beginning of the end step, ...\"" (D-213, CR 707.2,
   * 707.9b, 111.4): one token for each permanent `objects` names (an `each` selector), made by the controller of the effect, with the copiable values of that permanent as
   * they are now (last-known information for one that left, CR 608.2h), and `abilities` besides the ones it copies (the exceptions: a keyword is a `keyword` ability, a
   * quoted ability is the ability). A token that asks a question as it enters (devour, riot, a land) asks it as `createToken` does.
   */
  | {
      readonly kind: 'createCopies';
      readonly objects: ObjectSelector;
      readonly abilities?: readonly Ability[];
      /**
       * "..., create a tapped and attacking token that's a copy of that token" (Prismari deck, group 1, D-639, CR 110.5b, 508.4): the tokens enter the battlefield tapped, as
       * `createToken`'s `tapped` does. The attacking half is the `enterAttacking` effect after this one, which names the tokens made (`moved`).
       */
      readonly tapped?: true;
    }
  /**
   * "Remove all counters from it" (CR 122.1, 122.2, D-207): every counter of every kind on each permanent the selector names (a lore or a stun counter too),
   * one `counterRemoved` event for each kind. Nothing for a permanent that has none or has left.
   */
  | {
      readonly kind: 'removeAllCounters';
      readonly objects: ObjectSelector;
      /**
       * "Remove all charge counters from this artifact" (Coalition Relic, issue 114; CR 122.1): only the counters of this kind come off, the others stay. Left out, every kind.
       */
      readonly counter?: string;
    }
  /**
   * "Remove all counters from target opponent" (CR 122.1): every poison, energy and experience counter of each player the selector names; the number removed is what `thisWay`
   * `countersRemoved` reads afterwards, added to the counters a `removeAllCounters` of the same resolution took off permanents (Mutated Cultist, issue 115).
   */
  | { readonly kind: 'removeAllPlayerCounters'; readonly player: PlayerSelector }
  /**
   * "Move all counters from target nonland permanent you control onto another target nonland permanent you control" (CR 122.1, 122.6): every counter of every kind on the
   * permanent `from` names is removed from it and put on the permanent `to` names, one `counterRemoved` and one `counterAdded` event for each kind. A kind of counter the
   * second permanent can't have (CR 122.6) stays where it is. Nothing is moved when either is no longer on the battlefield as the effect runs, or when they are the same permanent.
   */
  | { readonly kind: 'moveAllCounters'; readonly from: ObjectRef; readonly to: ObjectRef }
  /**
   * "Put ~'s counters on that creature" (Zack Fair, CR 122.1, 122.6, 113.7a, 608.2h): every counter, of every kind, that the permanent `from` named had on the battlefield (as it is,
   * or as it last was when it has left: the sacrificed permanent of the cost) is put onto the permanent `to` names, one `counterAdded` event for each kind, as any counters put on a
   * permanent are (a replacement effect or a prevention of counters applies). They are not taken off `from`. Nothing when `to` is gone. `from` is `this`, `sacrificedCost` (only in an activated ability
   * whose cost sacrifices something) or `triggerSubject` (Resourceful Defense, CR 603.10a: "Whenever a permanent you control leaves the battlefield, if it had counters on it, put those
   * counters on target permanent you control": the permanent a trigger about a permanent is about, as it last was); `validateCard` checks each.
   */
  | { readonly kind: 'putCountersOf'; readonly from: ObjectRef; readonly to: ObjectRef }
  /**
   * "Move a counter from target permanent you control onto a second target permanent" (CR 122.5, 122.1, 608.2d; Nesting Grounds): exactly one counter comes off the permanent `from`
   * names and is put on the one `to` names; the controller chooses its kind (a `chooseOption` decision of purpose `counterPick`, not asked when only one kind can go). A kind the second
   * permanent can't have (CR 122.6) can't be chosen. Nothing is moved when the two are the same permanent, the first has no counter the second can have, or either is no longer on the
   * battlefield as the effect runs (CR 122.5). With `anyNumber` ("Move any number of counters from target permanent you control onto a second target permanent you control", Resourceful
   * Defense): the controller moves as many counters as they like, one at a time, and chooses to stop (the last option of the `counterPick` decision, `Done`), so a move may be none.
   * `from` may name several permanents ("Move any number of +1/+1 counters from other permanents you control onto this creature", Aetherborn Marauder: an `each` selector): the counters
   * come off any of them, the permanent and the kind chosen each time. `counter` limits the move to one kind of counter ("+1/+1 counters"); left out, any kind may go.
   */
  | {
      readonly kind: 'moveCounter';
      readonly from: ObjectSelector;
      readonly to: ObjectRef;
      readonly anyNumber?: true;
      readonly counter?: string;
    }
  /**
   * "Remove any number of counters from among permanents on the battlefield" and "Remove up to three counters from target permanent" (CR 122.1, 608.2d; Eventide's Shadow, Glissa
   * Sunslayer): the controller takes counters of any kind off the permanents `objects` names, one at a time, choosing the permanent and the kind each time (a `chooseOption` decision of
   * purpose `counterPick`), as many as they like up to `upTo` (any number when it is left out) and no more than the permanents have. The counters taken are counted for `thisWay`
   * `countersRemoved` ("equal to the number of counters removed this way"), one `counterRemoved` event for each. A permanent that has left the battlefield by the time the effect runs is skipped.
   */
  | {
      readonly kind: 'removeChosenCounters';
      readonly objects: ObjectSelector;
      readonly upTo?: number;
      /**
       * "Remove a hit counter from a card that player owns in exile" (Mari, the Killing Quill; CR 122.1): only counters of this kind may be taken. The permanents `objects` names may be
       * cards in exile as well as permanents on the battlefield (CR 122.1: counters stay on a card in exile). Left out, any kind.
       */
      readonly counter?: string;
      /**
       * "Remove a hit counter from a card that player owns in exile" (Mari, the Killing Quill): the controller takes `upTo` counters when there are that many to take, with no
       * choice to stop (the question lists no "Done"). An offer in the text ("you may") is the `optional` of the ability or a `may` around this, not the last option of the question.
       */
      readonly required?: true;
    }
  /**
   * "Each player may discard their hand and draw seven cards" and "target opponent may have you draw three cards. If the player doesn't, ..." (D-210, CR 608.2d,
   * 101.4): each player `players` names, in the order CR 101.4 gives, is asked whether to do `effect`; a player who accepts has it done, a player who declines
   * has `otherwise` done, if there is one. `effect` is done by the controller of the ability, or, with `runsAs: 'chooser'`, by the player asked (they are "you" in
   * it: "discard their hand" is `discard` of `you`). Nothing is asked of a player who has lost; the effect is never run for them.
   */
  | {
      readonly kind: 'playersMay';
      readonly players: PlayerSelector;
      readonly effect: Effect;
      readonly runsAs?: 'chooser';
      readonly otherwise?: Effect;
    }
  /**
   * "Create a 1/1 black and green Insect creature token, then mill a card. If an Insect card was milled this way, put a loyalty counter on this planeswalker and repeat this
   * process." (Death Toll deck, group C, Grist, the Hunger Tide; CR 608.2c): `effects` are done, then, when `condition` holds (read as a `conditional` reads it, after them: `moved` is
   * what the last of them moved), `beforeAgain` is done and the whole is done again, as often as the condition holds. The last of `effects` is a `mill`, so each pass takes cards out of a
   * library (the repeat ends when none of the cards milled matches, or the library is empty: nothing is milled and the condition is false). Not with targets or an X (the process
   * would ask again). `beforeAgain` may be left out.
   */
  | {
      readonly kind: 'repeatWhile';
      readonly effects: readonly Effect[];
      readonly condition: Condition;
      readonly beforeAgain?: readonly Effect[];
    }
  /**
   * "You get {E}{E}" (CR 107.14, 122.1, D-209): each player the selector names gets `amount` energy counters (a player's own counters, kept for the rest of the
   * game), one `energyChanged` event. Nothing for an amount of 0 or less.
   */
  | { readonly kind: 'gainEnergy'; readonly player: PlayerSelector; readonly amount: Amount }
  /**
   * "You get an experience counter" (CR 122.1, Meren of Clan Nel Toth): each player the selector names gets `amount` experience counters (a player's own counters, kept
   * for the rest of the game), one `experienceChanged` event. Nothing for an amount of 0 or less.
   */
  | { readonly kind: 'gainExperience'; readonly player: PlayerSelector; readonly amount: Amount }
  /**
   * "Double the number of each kind of counter you have" (issue 105, Aetheric Amplifier; CR 701.10, 122.1, 122.6): each player the selector names gets as many more counters of each kind
   * they have as they have of it as the effect resolves (poison, energy and experience, the counters the engine keeps on players), each kind its own count, one event for each kind
   * that changed. A player with none of a kind gets none of it.
   */
  | { readonly kind: 'doublePlayerCounters'; readonly player: PlayerSelector }
  /**
   * "They get a number of poison counters equal to the difference" (CR 122.1, 704.5c; Vraska, Betrayal's Sting): each player the selector names gets `amount` poison counters
   * (a player's own counters, kept for the rest of the game), one `poisonChanged` event each. Nothing for an amount of 0 or less. A player with ten or more is out of the game
   * as a state-based action (CR 704.5c).
   */
  | { readonly kind: 'givePoison'; readonly player: PlayerSelector; readonly amount: Amount }
  /**
   * "Increase your speed by 1" (CR 702.179c, 702.179d): each player the selector names has `amount` more speed; a player with no speed gets that value (CR 702.179c). Speed does not
   * go past 4, the speed of max speed (CR 702.179e; the repository's CR text does not state a cap: unverified). One `speedChanged` event for each. Nothing for an amount of 0 or less.
   */
  | { readonly kind: 'increaseSpeed'; readonly player: PlayerSelector; readonly amount: Amount }
  /**
   * "You have no maximum hand size for the rest of the game" (CR 402.2, 514.1): the controller of the effect has no maximum hand size from now on, so a cleanup step makes them
   * discard nothing. Not a static ability: it works for the player, not a permanent, and does not end when a permanent leaves. No event; it stays in `SeatState.noMaximumHandSize`.
   */
  | { readonly kind: 'noMaxHandSizeForGame' }
  /**
   * "Up to one target creature you control connives" (CR 701.50a, 701.50b, D-209): each creature the selector names that is still on the battlefield: its
   * controller draws a card, then discards a card (their choice); if the card discarded is a nonland card, they put a +1/+1 counter on it. A creature that left is
   * not conniving (nothing happens: the engine reads no last-known controller of it).
   */
  | { readonly kind: 'connive'; readonly objects: ObjectSelector }
  | {
      readonly kind: 'addMana';
      readonly mana: ManaProduction;
      /**
       * "Target player adds one mana of any color" (D-229, CR 106.4): the pool of the one player this selector names gets the mana, not the controller's.
       * Only the fixed production of a spell or ability that uses the stack (a mana ability has no target, CR 605.1a), which a `chooseOne` offers.
       */
      readonly player?: PlayerSelector;
    }
  | {
      readonly kind: 'addCounters';
      readonly objects: ObjectSelector;
      readonly counter: string;
      readonly count: Amount;
      /**
       * "They put the same number and kind of counters on this creature" (Bold Plagiarist, CR 122.6, 603.3d): the kind is the one the `countersAdded` event of the trigger put on, written
       * into the ability as it goes on the stack. `counter` is then the empty string in the card and `count` is `triggerDamage`. Only in a triggered ability of `countersAdded`.
       */
      readonly counterOfTrigger?: true;
      /**
       * "Each player creates a 0/0 ... token and puts a number of +1/+1 counters on it equal to the total power of creatures they controlled that were exiled this way" (Oversimplify,
       * CR 122.6, 608.2c, 608.2h): `count` is read once for each object, for the player who controls that object, so the `thisWay` count `exiledPowerOwn` is that player's own total.
       * The only amount that reads the player this way is `exiledPowerOwn` (`validateCard` refuses it elsewhere).
       */
      readonly perController?: true;
      /**
       * "Put a number of +1/+1 counters on each other creature you control equal to that creature's toughness" (Canopy Gargantuan, CR 608.2c, 122.6): `count` is worked out once for
       * each object `objects` names, with the object `eachObject` reading that very object. A creature that gets no counters (an amount of 0) is skipped. Not with `perController`.
       */
      readonly perObject?: true;
    }
  /**
   * "Double the number of +1/+1 counters on target creature you control" (CR 701.10 Double, CR 122.6): each object `objects` names that has
   * `counter` counters, as the effect resolves, gets as many more of them as it has (each its own count). Counters it can't have (CR 122.6,
   * 101.2) are not put; an object with none gets none. With no `counter` ("Double the number of each kind of counter on target creature", Ferrafor): every kind of counter
   * the object has as the effect resolves is doubled, each its own count.
   */
  | {
      readonly kind: 'doubleCounters';
      readonly objects: ObjectSelector;
      readonly counter?: string;
    }
  | {
      readonly kind: 'modifyPt';
      readonly objects: ObjectSelector;
      readonly power: PtAmount;
      readonly toughness: PtAmount;
      /** `untilYourNextTurn` (CR 611.2a, 500.1; Fungi Cavern, a room of Lost Mine of Phandelver): the objects named as the effect resolves (CR 611.2c) get it until the next turn of the controller begins, the turn it resolves in not counted. */
      readonly duration: Duration | 'untilYourNextTurn';
    }
  /**
   * "Target creature has base power and toughness 1/1 until end of turn": a continuous effect in
   * layer 7b (CR 613.4b). Counters and +N/+N effects still apply on top (layer 7c).
   */
  | {
      readonly kind: 'setPt';
      readonly objects: ObjectSelector;
      readonly power: PtAmount;
      readonly toughness: PtAmount;
      /** `untilYourNextTurn` (CR 611.2a, 500.1; Will Kenrith): the objects named as the effect resolves (CR 611.2c) have it until the next turn of the controller begins, the turn it resolves in not counted. */
      readonly duration: Duration | 'untilYourNextTurn';
    }
  /**
   * "Switch this creature's power and toughness until end of turn" (CR 613.4d, layer 7d): each object `objects` names, fixed as the effect resolves (CR 611.2c), has its power
   * and toughness switched after every other power and toughness effect and counter has applied, whatever the timestamps. Several switches each switch again.
   */
  | {
      readonly kind: 'switchPt';
      readonly objects: ObjectSelector;
      readonly duration: Duration;
    }
  /**
   * "Target creature loses all abilities until end of turn": layer 6 (CR 613.1f). Abilities it
   * has at that timestamp go, printed and granted; abilities granted later still apply
   * (CR 613.7).
   */
  | {
      readonly kind: 'loseAllAbilities';
      readonly objects: ObjectSelector;
      /**
       * `forAsLongAsThisRemains` (issue 103, CR 611.2b): "for as long as this creature remains on the battlefield", in the ability of a permanent. `untilYourNextTurn` (CR 611.2a, 500.1;
       * Will Kenrith): the objects named as the effect resolves (CR 611.2c) lose their abilities until the next turn of the controller begins, the turn it resolves in not counted.
       * `forAsLongAsThisRemainsTapped` (Immovable Rod, CR 611.2b): "for as long as this artifact remains tapped", in the ability of a permanent: ends, for good, as that permanent
       * untaps or leaves the battlefield; does nothing when it is untapped or gone as the effect would begin.
       */
      readonly duration:
        | Duration
        | 'forAsLongAsThisRemains'
        | 'forAsLongAsThisRemainsTapped'
        | 'untilYourNextTurn';
    }
  /**
   * "Until end of turn, creatures your opponents control lose hexproof and shroud and can't have hexproof or shroud." (CR 702.11b, 702.18a, 613.1f, 611.2c, D-649):
   * each creature `objects` names, fixed when the effect resolves, loses the abilities hexproof and shroud and can't have them again while the effect lasts, whatever
   * gives them later (an ability a permanent loses is lost at its timestamp, but "can't have" holds for every timestamp). Protection and every other ability stays.
   */
  | {
      readonly kind: 'loseHexproofShroud';
      readonly objects: ObjectSelector;
      readonly duration: Duration;
    }
  /**
   * "Target creature becomes a Frog" (a subtype), "becomes an artifact" (a card type): layer 4
   * (CR 613.1d). The new card types replace the old ones (CR 205.1a; an instant or sorcery keeps
   * its type); the new subtypes replace the creature types (CR 205.3d keeps the others). Either
   * list may be left out to leave that part alone, but not both. With `additive: true` ("becomes an
   * artifact creature", "in addition to its other types", CR 205.1b) nothing is replaced: the new
   * card types and subtypes are added to all the object has, creature types included.
   */
  | {
      readonly kind: 'setTypes';
      readonly objects: ObjectSelector;
      readonly types?: readonly CardType[];
      readonly subtypes?: readonly Subtype[];
      readonly additive?: true;
      /**
       * "becomes a legendary 6/6 Nightmare God creature" (Cacophony Unleashed, CR 205.4a, 613.1d): supertypes added to the ones the objects have, in layer 4 with the card types. Needs `additive`
       * (CR 205.4a: a supertype is not replaced by a type change; no effect here takes one away).
       */
      readonly supertypes?: readonly Supertype[];
      /**
       * "She's a land named Moon" (Princess Yue, CR 612.8, 201.2): the object's name becomes this one and it loses any names it had. Needs `types`. A continuous effect that sets
       * a name is applied with the type-changing ones, in timestamp order (no effect that depends on another is modelled, `docs/ROADMAP.md`).
       */
      readonly name?: string;
      /**
       * "Creatures you control gain all creature types" (CR 205.3m, 613.1d, 702.73a): every creature type is added to the objects, in addition to the ones they have
       * (so it is `additive` by nature, the flag is not set with it) and with no `types` or `subtypes` of its own. The same layer 4 effect a changeling is, for the
       * objects the selector named as the effect began (CR 611.2c).
       */
      readonly allCreatureTypes?: true;
      /**
       * "Each noncreature artifact you control becomes a 4/4 artifact creature until end of turn" (D-217, CR 613.4b, 611.2c): the same permanents also have
       * these base power and toughness (a `setPt` of the objects the selector named as the effect began: the selector is not read again, so "noncreature" does
       * not stop matching once they are creatures). Applies in the same duration.
       */
      readonly basePt?: { readonly power: number; readonly toughness: number };
      /**
       * "For as long as that creature has a shadow counter on it, it's a Wraith in addition to its other types" (Minas Morgul, CR 611.2b, 122.1): each object the selector
       * names as the effect begins has the change only while it is on the battlefield with a counter of this kind, and for good no longer once it stops (a counter put
       * on again later does not bring it back). An object with no such counter as the effect begins gets nothing. With `duration` `permanent`, and no `basePt`.
       */
      readonly whileHasCounter?: string;
      /** `untilYourNextTurn` (CR 611.2a, 500.1; Sylvan Awakening): the objects named as the effect resolves (CR 611.2c) have the change (and `basePt`) until the next turn of the controller begins, the turn it resolves in not counted. */
      readonly duration: Duration | 'untilYourNextTurn';
    }
  /**
   * "Target creature becomes blue": layer 5 (CR 613.1e). The new colors replace the old ones
   * (CR 105.3); an empty list makes the object colorless.
   */
  | {
      readonly kind: 'setColors';
      readonly objects: ObjectSelector;
      readonly colors: readonly Color[];
      readonly duration: Duration;
      /** "... is a black Zombie in addition to its other colors and types" (issue 159, CR 105.3, 613.1e): the colors are added to the ones the object has instead of replacing them. */
      readonly additive?: true;
    }
  /**
   * "Change the text of that creature by replacing all instances of one creature type with Vampire." (New Blood, CR 612.1, 612.2, 613.1c, 611.2a): layer 3, for the rest of the game
   * (`duration: 'permanent'`, CR 611.2a). Each permanent the selector names as the effect resolves (CR 611.2c) has every instance of the creature type `chooseCreatureType` chose earlier in
   * the same resolution replaced by `to`, in the creature types of its type line and in the creature type words of the abilities printed on it (a filter's subtypes, a created token's
   * types, a group a static ability names); never its name (CR 612.2, 201.2) and never an ability an effect gave it (CR 612.3). Needs a `chooseCreatureType` before it in the same
   * spell or ability (`validateCard`): with no type chosen it changes nothing. The chosen type need not appear in the text, and `to` is a creature type.
   */
  | {
      readonly kind: 'changeText';
      readonly objects: ObjectSelector;
      readonly to: Subtype;
      readonly duration: 'permanent';
    }
  /**
   * "It also gains the non-backup abilities of this creature printed below this one until end of turn" (Backup, CR 702.165a, 613.1f, D-230), and a resolving spell that grants an activated,
   * triggered or mana ability (D-568): layer 6, each permanent the selector
   * names (a `target`, fixed now, CR 611.2c) has the abilities in `abilities` (any ability but a static one or a keyword that cannot be granted: keywords without parameters,
   * activated, triggered and mana abilities) until `duration`. A card may write the temporary form when its resolving effect grants one of those abilities.
   * D-275 (CR 611.2a, 613.1f): "It gains \"You can't lose the game and your opponents can't win the game.\"" with no duration: `duration: 'permanent'`, for
   * the rest of the game (the object a zone change makes is a new one, CR 400.7). A card may write only this form, and only with static abilities
   * `cantLoseGame` and `opponentsCantWin`, the ones read from the abilities the object has after the layers (`rules/player-protection.ts`).
   */
  | {
      readonly kind: 'grantAbility';
      readonly objects: ObjectSelector;
      readonly abilities: readonly Ability[];
      /**
       * `untilYourNextTurn` (issue 145, Song of Freyalise, CR 611.2a, 500.1): "Until your next turn, creatures you control gain \"{T}: Add one mana of any color.\"": the permanents
       * `objects` names as the effect resolves (CR 611.2c) have the abilities until the next turn of the controller of the effect begins (the turn it resolves in not counted).
       * Only an activated, triggered or mana ability, as for `untilEndOfTurn`.
       */
      readonly duration: 'untilEndOfTurn' | 'untilYourNextTurn' | 'permanent';
    }
  /**
   * "Target creature gains flying until end of turn": layer 6 (CR 613.1f), a keyword without parameters. D-451 (CR 702.16): or a protection, from named colors
   * (`from: 'color'`) or card types (`from: 'cardType'`), or from the color of the controller's choice (`from: 'colorOfChoice'`, asked as the effect resolves, see
   * `Keyword`); the other protection qualities need a permanent that chose or a commander, so only a static ability gives them.
   */
  | {
      readonly kind: 'grantKeyword';
      readonly objects: ObjectSelector;
      readonly keyword: Keyword;
      /**
       * "... with \"During your turn, this creature has first strike.\"" (CR 604.1, 613.1f, 109.5, D-653, Restless Spire): the keyword is given only while it is its controller's turn (the
       * controller of the object as it is then, a layer 2 effect read first, CR 613.1b), the way a granted static ability "during your turn" is. Only a keyword without parameters.
       */
      readonly duringYourTurn?: true;
      /**
       * `forAsLongAsThisRemains` (D-207, CR 611.2b): "gains hexproof for as long as this Saga remains on the battlefield": ends, for good, when the
       * permanent with the ability leaves the battlefield; does nothing when it is not there as the effect would begin. Only in an ability of a permanent.
       * `forAsLongAsYouControlThis` (D-229, CR 611.2b): "gains indestructible for as long as you control this creature": ends, for good, when the
       * permanent with the ability leaves the battlefield or is no longer controlled by the controller of the effect; does nothing when that is already so.
       * `untilYourNextTurn` (CR 611.2a, 500.1, Emeria's Call): "Non-Angel creatures you control gain indestructible until your next turn": the permanents `objects` names as the effect
       * resolves (CR 611.2c) have the keyword until the next turn of the controller of the effect begins (the turn it resolves in not counted). Only a keyword without parameters.
       */
      readonly duration:
        | Duration
        | 'forAsLongAsThisRemains'
        | 'forAsLongAsYouControlThis'
        | 'untilYourNextTurn';
    }
  /**
   * "Target creature can't be blocked this turn", "target creature attacks this turn if able": a
   * rules-modifying continuous effect (CR 613.11) that gives each object `objects` names the
   * restriction until the duration ends. It is not an ability, so "loses all abilities" does not
   * remove it (CR 613.11 applies it after the layers); the set is fixed when it begins (CR 611.2c).
   * `cantBlock`, `cantBeBlocked` and `attacksEachCombat` run with `untilEndOfTurn`. "Doesn't untap during its controller's next untap step"
   * (D-517, CR 502.3, 611.2a) is `restriction: 'doesntUntap'` with `duration: 'untilNextUntapStep'` (or, in the ability of a permanent, `forAsLongAsYouControlThis`, CR 611.2b: "for as long as you control this creature", Merchant Raiders), the only pairs for that restriction: each
   * permanent the effect named keeps the restriction until the next untap step of its controller (as it is then) has come, and is let go as that step
   * ends, whether or not it was tapped. "Can't be countered" is about a spell, so it is not accepted here. With `forAsLongAsYouControlThis` (D-196, "Up to one target creature can't
   * block for as long as you control this Saga", CR 611.2b): as for `gainControl`, the effect does nothing when the permanent with the ability is not
   * on the battlefield under its controller's control as it would begin, and otherwise ends, for good, as that stops being so. Only in the ability
   * of a permanent, with `cantBlock`, `cantBeBlocked` or `attacksEachCombat`. "That token attacks this combat if able" (CR 508.1d, 506.1, 611.2a) is `attacksEachCombat` with
   * `duration: 'thisCombat'`, the only pair for that duration: the requirement lasts until the end of combat step ends (`expireEndOfCombatEffects`), and binds the objects the effect
   * named, as it began (CR 611.2c), at the declare attackers step of the combat it is made in or of a later one before it ends.
   */
  | {
      readonly kind: 'restrict';
      readonly objects: ObjectSelector;
      readonly restriction: Restriction;
      /**
       * "Can't be blocked this turn except by Spirits" (CR 509.1b, 611.2a): only with `restriction: 'cantBeBlocked'`, the creatures that can't block each object the effect names
       * (an attacker, as it is declared), the engine's `cantBeBlockedBy` of a static ability for the duration of the effect. Without it the objects can't be blocked at all.
       * Not an ability: "loses all abilities" leaves it (CR 613.11).
       */
      readonly blockers?: ObjectFilter;
      readonly duration:
        | Duration
        | 'forAsLongAsYouControlThis'
        | 'forAsLongAsThisRemains'
        /** Immovable Rod (CR 611.2b): "for as long as this artifact remains tapped", with `cantAttack` or `cantBlock`, in the ability of a permanent (as for `loseAllAbilities`). */
        | 'forAsLongAsThisRemainsTapped'
        | 'untilNextUntapStep'
        | 'thisCombat'
        /**
         * "Until your next turn, those creatures can't block" (CR 611.2a, 500.1; Taunt from the Rampart) and "Until your next turn, target creature can't be blocked" (Sly Instigator): only with `cantBlock` or `cantBeBlocked`; the objects named as the effect resolves (CR 611.2c) can't block until the next turn
         * of the controller of the effect begins, the turn it resolves in not counted (as `grantKeyword` does).
         */
        | 'untilYourNextTurn';
    }
  /**
   * "You gain hexproof until end of turn" (CR 702.11b, 611.2, 514.2; Hylda group 3): each player the selector names has hexproof until end of turn: spells and abilities their
   * opponents control can't target them. The players are fixed as the effect begins (CR 611.2c). `player` names players ("you", "each opponent"; never an object); the
   * duration is until end of turn only, and shroud for a player is not built.
   */
  | {
      readonly kind: 'grantPlayerHexproof';
      readonly player: PlayerSelector;
      readonly duration: 'untilEndOfTurn';
    }
  /**
   * "You may cast spells this turn as though they had flash." (CR 601.3b, 702.8a, 611.2, 514.2; Alchemist's Refuge): each player the selector names may cast any spell at
   * the timing of an instant until end of turn. The players are fixed as the effect begins (CR 611.2c). It is only a permission about when (the spells get no flash keyword,
   * as `castAsThoughFlash` does not give it), so it is a "may" by nature and asks nothing.
   */
  | {
      readonly kind: 'grantCastAsThoughFlash';
      readonly player: PlayerSelector;
      readonly duration: 'untilEndOfTurn';
    }
  /**
   * "Until end of turn, any time you could activate a mana ability, you may pay 1 life. If you do, add {C}." (CR 605.1a, 605.3a, 118.3, 611.2, 514.2; Channel): each player the
   * selector names has a mana ability that belongs to no permanent until end of turn: pay `life` life (a positive whole number, a cost, CR 118.3) to add one `mana`. It
   * may be activated any number of times, whenever the player could activate a mana ability, and uses no stack. The spell that gives it is the source of the mana.
   */
  | {
      readonly kind: 'grantPlayerManaAbility';
      readonly player: PlayerSelector;
      readonly life: number;
      readonly mana: ManaColor;
      readonly duration: 'untilEndOfTurn';
    }
  /**
   * "You and target permanent you control each gain protection from the chosen player until end of turn", the part about the player (Guardian Archon, CR 702.16k, 702.16b, 702.16e): the
   * players `player` names have protection from the player the permanent with the ability chose secretly, as the effect resolves (last-known information, CR 113.7a), until end of turn:
   * spells and abilities that player controls can't target them and damage from objects that player controls is prevented. Nothing happens when the permanent chose no player.
   */
  | {
      readonly kind: 'grantPlayerProtectionFromChosenPlayer';
      readonly player: PlayerSelector;
      readonly duration: 'untilEndOfTurn';
    }
  /** "Target player gains protection from everything until their next turn" (D-607, CR 702.16). */
  | {
      readonly kind: 'grantPlayerProtectionEverything';
      readonly player: PlayerSelector;
      readonly duration: 'untilNextTurn';
    }
  /**
   * "You can't cast additional spells this turn" and "Target player can't cast spells this turn" (CR 101.2, 601.2, 611.2a): until end of turn the players `player` names (as the effect
   * resolves) can't cast spells: a spell they cast earlier this turn is not affected, and no way of casting asks (a cast from a hand, a graveyard, with an alternative cost, for free
   * as an effect resolves): "can't" beats "can" (CR 101.2). Playing a land and activating abilities are not casting a spell. `duration` is `untilEndOfTurn`.
   */
  | {
      readonly kind: 'playerCantCastSpells';
      readonly player: PlayerSelector;
      /**
       * `untilYourNextTurn` (issue 128, Innocuous Researcher: "If you do, you can't cast spells until your next turn", CR 611.2a, 500.1): the effect ends as the next turn of the controller of
       * the spell or ability begins (the turn it resolves in is not counted).
       */
      readonly duration: 'untilEndOfTurn' | 'untilYourNextTurn';
    }
  /** "Target player's life total can't change until their next turn" (D-607): blocks every life-total increase and decrease. */
  | {
      readonly kind: 'preventPlayerLifeTotalChange';
      readonly player: PlayerSelector;
      readonly duration: 'untilNextTurn';
    }
  /**
   * "The Ring tempts you" (CR 701.54a, 701.54c, 701.54d, D-196): the controller of the effect gets the emblem named The Ring if they have none, the
   * Ring has tempted them one more time (its abilities turn on at 2, 3 and 4 times: `rules/ring.ts`), and they choose a creature they control to
   * be their Ring-bearer (a `choosePermanent` decision of purpose 'ringBearer', not asked when they control one creature or none). The creature is
   * the Ring-bearer until another one becomes it or another player gains control of it. "Whenever the Ring tempts you" triggers even when
   * there was no creature to choose (CR 701.54d). No operand: only "you".
   */
  | { readonly kind: 'ringTempts' }
  /**
   * "You may pair this creature with another unpaired creature you control" (CR 702.95a, 702.95c, 702.95d, D-286), the effect of the two abilities soulbond
   * stands for. As it resolves it checks, against the game now, everything CR 702.95c asks: both creatures are still creatures on the battlefield under the
   * control of the player who controls the ability, and both are unpaired; if not, nobody is paired. `partner: 'choose'` asks the controller which creature
   * (a `choosePermanent` decision of purpose 'soulbond' with `min` 0: choosing none is the "may", CR 603.5; a pair is never formed over another); `'triggerSubject'`
   * pairs it with the creature that entered, and asks only whether to. Engine only: refused in card data.
   */
  | { readonly kind: 'pair'; readonly partner: 'choose' | 'triggerSubject' }
  /**
   * "You get an emblem with \"Creatures you control get +2/+2 and have flying.\"" (CR 114.1, 114.2, D-201): the controller of the effect gets an emblem, an
   * object in their command zone that has the quoted abilities (static or triggered, at least one) and nothing else (no types, no mana cost, no colors;
   * CR 114.3). The abilities work from the command zone (CR 114.4) for as long as the game lasts (CR 114.5: an emblem cannot be removed). "This emblem" in
   * the text is the emblem itself. `text` is the quoted text, as the emblem shows it.
   */
  | {
      readonly kind: 'createEmblem';
      readonly abilities: readonly Ability[];
      readonly text: string;
      /**
       * "Target opponent gets an emblem with \"Whenever a player draws a card, you lose 2 life.\"" (Ob Nixilis Reignited; CR 114.1, 114.2): the player the selector names gets the emblem, owns and
       * controls it, so "you" in its abilities is that player. Left out, the controller of the effect gets it. Each player the selector names gets one.
       */
      readonly player?: PlayerSelector;
    }
  /**
   * "Empower Jace N" (CR 701.71a, D-201): "If you don't control a Jace planeswalker token, create a blue Jace planeswalker token with 0 loyalty,
   * '[-1]: Surveil 1,' and '[-3]: Draw a card.' Choose a Jace planeswalker token you control. Put N loyalty counters on it." The controller of the
   * effect is the player; the token is the engine's own (`JACE_TOKEN`, `cards/tokens.ts`); the choice is a `choosePermanent` decision of purpose
   * 'empowerJace', not asked with one token. `amount` is a positive whole number.
   */
  | { readonly kind: 'empowerJace'; readonly amount: number }
  /**
   * "Amass Zombies 1" (CR 701.47a, D-367): "If you don't control an Army creature, create a 0/0 black Zombie Army creature token. Choose an Army creature you
   * control. Put N +1/+1 counters on that creature. If it isn't a Zombie, it becomes a Zombie in addition to its other types." The controller of the effect is
   * the player. The token is made as any token is (`makeSettled`: the replacement effects of its creation apply, so a doubler makes more Armies); with two or more
   * Armies the controller is asked which one (a `choosePermanent` decision of purpose 'amass', not asked with one); the type it becomes lasts for good (CR 611.2a,
   * 205.1b: a permanent continuous effect of layer 4). `subtype` is the creature type of the token and of the change; `count` is N, read as the effect runs.
   */
  | { readonly kind: 'amass'; readonly subtype: Subtype; readonly count: Amount }
  /**
   * "Populate." (CR 701.36, issue 160, D-627): the controller chooses a creature token they control and creates a token that is a copy of it (CR 707.2); with none, nothing
   * is created (CR 701.36b). With two or more creature tokens the controller is asked which (a `choosePermanent` decision of purpose 'populate'); with one it is chosen.
   */
  | { readonly kind: 'populate' }
  /**
   * "Bolster N." (CR 701.39a): the controller chooses a creature they control with the least toughness, or tied for it, among the creatures they control and puts `count`
   * +1/+1 counters on it. With a tie the controller is asked which (a `choosePermanent` decision of purpose 'bolster'); with one candidate it is chosen; with no creature
   * nothing happens. `count` is N, read as the effect runs (CR 608.2h).
   */
  | { readonly kind: 'bolster'; readonly count: Amount }
  /**
   * "Blight 1." as an instruction (CR 701.68a, 701.68b): the controller puts `count` -1/-1 counters on a creature they control (a whole number of at least 1). They choose it with a
   * `choosePermanent` decision of purpose `blight` (not asked with one candidate, and said by `permanentsChosen` with `automatic`); a creature that can't have -1/-1 counters put on it
   * (CR 122.6, `cantHaveCounters`) is not offered, and with no creature that can take them the player can't blight and nothing happens. The counters go on as the effect of a spell or ability,
   * so a replacement effect that changes counters put on a permanent applies (CR 614.1a).
   */
  | { readonly kind: 'blight'; readonly count: number }
  /**
   * "Move any number of +1/+1 counters from this creature onto other creatures." (issue 230, Forgotten Ancient; CR 122.1, 122.6, 608.2d): the controller moves, one at a time, a
   * counter of the kind `counter` from the permanent with the ability onto a permanent `to` matches (the source itself is left out), as many times as they choose, up to the
   * counters on it. Each move is a choice of a permanent among those it may go to or of none (a `choosePermanent` decision of purpose 'moveCounters'), asked again after every
   * move until the player chooses none, no counter is left on the source or nothing can receive one. A counter a permanent can't have (CR 122.6) stays where it is. Only the
   * effect of a triggered or activated ability of a permanent, whose source is that permanent.
   */
  | { readonly kind: 'moveCountersOnto'; readonly counter: string; readonly to: ObjectFilter }
  /**
   * "For each planeswalker you control, you may activate one of its loyalty abilities once this turn as though none of its loyalty abilities have been activated this turn." (The Chain Veil;
   * CR 606.3, 400.7): each permanent `objects` names (planeswalkers, as the effect resolves) is as though no loyalty ability of it was activated this turn, so one more may be activated
   * (and the limit of its controller counts from there). The activations still happened for what reads the turn (`loyaltyAbilityActivatedThisTurn`). Nothing is forced: the player activates
   * or not. `objects` is `each`.
   */
  | { readonly kind: 'forgetLoyaltyActivations'; readonly objects: ObjectSelector }
  /**
   * "Move a loyalty counter from this artifact onto that planeswalker." (CR 122.1, 122.6; Gatewatch Beacon): up to `count` counters of the kind `counter` are taken off the permanent with the
   * ability and put on each permanent `to` names (the one the trigger is about, `triggerSubject`), as the effect runs. With none on the source, or the source gone, nothing moves; a
   * permanent that can't have counters of the kind (CR 122.6) gets none, and the counters taken off are gone. The counters go on as the effect of a spell or ability, so a replacement
   * of counters put on a permanent applies (CR 614.1a). Only the effect of an ability of a permanent, whose source is that permanent.
   */
  | {
      readonly kind: 'moveCounterFromThis';
      readonly counter: string;
      readonly count: number;
      readonly to: ObjectSelector;
    }
  /**
   * "You may play an additional land this turn." (CR 305.2, 305.2a, issue 208): the controller's land plays for this turn go up by `count` (a positive whole number). Only the
   * active player plays lands (CR 305.3), so the effect adds nothing when its controller is not the active player. It does not carry over to another turn.
   * "You may play X additional lands this turn." (Nahiri's Lithoforming, CR 107.3a, 305.2): `count` may be an amount, read as the effect runs; with 0 or less nothing is added.
   */
  | { readonly kind: 'additionalLandDropThisTurn'; readonly count: Amount }
  /**
   * "Damage can't be prevented this turn." (Stomp of Bonecrusher Giant, CR 615.12, 101.2, 611.2a): until the end of this turn no damage is prevented, whoever deals it and whoever or
   * whatever it is dealt to; the prevention effects still apply once each and prevent nothing (as for the static `damageCantBePrevented`). It begins as the effect resolves and ends
   * with the turn.
   */
  | { readonly kind: 'damageCantBePreventedThisTurn' }
  /**
   * "Creature spells you cast this turn can't be countered." (Domri, Anarch of Bolas; CR 101.2, 701.6a, 611.2a): until the end of this turn the spells `spells` matches (the spell as it is
   * on the stack: its types, colors, mana value; `controller` is relative to the controller of the effect: "you") are not countered by a spell or ability that tries to; they stay on the
   * stack and resolve. It begins as the effect resolves and applies to a spell cast before or after that, as long as the turn lasts. A spell or ability that counters can still target the
   * spell, and its other effects still happen. Read where a counter is applied (`canBeCountered`, `rules/restrictions.ts`).
   */
  | { readonly kind: 'spellsCantBeCounteredThisTurn'; readonly spells: ObjectFilter }
  /**
   * The engine's own effect of the Ring's third ability (CR 701.54c, D-196: "Whenever your Ring-bearer becomes blocked by a creature, the blocking
   * creature's controller sacrifices it at end of combat"): creates a delayed triggered ability (CR 603.7) about the creature whose event
   * triggered this one (`triggerSubject`), that sacrifices it, by its controller, as the next combat ends. Only the effect of an inherent ability
   * of the Ring (`validateCard` refuses it anywhere else). `of: 'this'` (D-478, CR 702.147a Decayed): the creature the ability belongs to ("When this creature
   * attacks, sacrifice it at end of combat") and not the creature whose event triggered it; the same delayed triggered ability, the same end of combat.
   */
  | { readonly kind: 'delayedSacrifice'; readonly of?: 'this' }
  /**
   * The engine's own effect of Myriad (CR 702.116a, D-151): "for each opponent other than defending player, you may create a token that's a copy of this creature that's tapped and
   * attacking that player or a planeswalker they control. If one or more tokens are created this way, exile the tokens at end of combat." Written only by `derive` for the keyword
   * (`validateCard` refuses it anywhere else). Without `opponent` it asks the controller about each opponent other than the defending player; with `opponent` (a seat, set by the
   * engine for the answer it asks) it makes that opponent's token.
   */
  | { readonly kind: 'myriad'; readonly opponent?: SeatId }
  /**
   * "If a permanent dealt damage this way would die this turn, exile it instead." (CR 614.1a, 614.6, 700.4; Chandra, Awakened Inferno): each permanent `objects` names that is on the
   * battlefield is marked until the end of this turn (`GameObject.exileIfDiesTurn`): if it would be put into a graveyard from the battlefield that turn, for any reason (lethal damage,
   * destroy, sacrifice, state-based actions), it is exiled instead. It belongs to the object, not to an ability. A card puts it behind a `conditional` on the damage the effects before it
   * dealt, so a permanent that took no damage (it was prevented) is not marked.
   */
  | {
      readonly kind: 'exileIfDiesThisTurn';
      readonly objects: ObjectSelector;
      /**
       * "dealt damage this way": only when the `dealDamage` effects of this resolution before it dealt some damage (`thisWay` `damageDealt`, at least 1: damage that was prevented is not
       * dealt, CR 615.6); with none, nothing is marked. Needs a `dealDamage` before it in the same resolution.
       */
      readonly ifDamageDealt?: true;
    }
  /**
   * "If it would leave the battlefield, exile it instead of putting it anywhere else." (CR 614.1a, 614.6, D-459): the second half of a reanimation like
   * Whip of Erebos', after the effect of the same sequence that put the permanents onto the battlefield (`moveToZone`, `objects` is `moved`): each permanent it names that is
   * on the battlefield is marked (`GameObject.exileIfLeaves`), and from then on, whatever would move it from the battlefield to another zone moves it to exile instead
   * (destroyed, sacrificed, bounced, dying in combat: it never dies). It belongs to the object, not to an ability, so it holds when the permanent lost its abilities
   * (CR 614.6); a new object after any zone change (CR 400.7) is not marked. A commander so exiled is offered the command zone (CR 903.9a). Unearth does the same through
   * `GameObject.alt`.
   */
  | {
      readonly kind: 'exileIfLeaves';
      readonly objects: Extract<ObjectRef, { readonly kind: 'moved' }>;
    }
  /**
   * "Until your next turn, creatures your opponents control attack each combat if able and attack a player other than you if able" and "Creatures your
   * opponents control attack this turn if able" (CR 508.1d, 611.2a, 611.2c, D-179): a requirement on a group of creatures. It changes the rules of the
   * game and no characteristic, so it is read whenever attackers are declared, for the creatures `creatures` matches then, not for a set fixed when the
   * effect resolved (CR 611.2c: a creature that arrives later is required too). `creatures` is read for the controller of the effect ("your
   * opponents" is `controller: 'opponent'`) and names no zone. `duration` is `untilEndOfTurn` or `untilYourNextTurn`: it ends as the next turn of the
   * controller of the effect begins (CR 500.1), not counting the turn it resolves in. With `awayFromYou` each such creature that is able to attack a
   * player other than the controller of the effect attacks one (CR 508.1d); when it cannot (two players: every player it could attack is the
   * controller), it is only required to attack.
   */
  | {
      readonly kind: 'requireAttack';
      readonly creatures: ObjectFilter;
      readonly duration: 'untilEndOfTurn' | 'untilYourNextTurn';
      readonly awayFromYou?: true;
    }
  /**
   * "Until your next turn, creatures can't attack you." (CR 508.1a, 611.2a, 611.2c, 500.1, Chronomantic Escape): a restriction on a group of creatures that is not a set fixed as the effect
   * resolved: whenever attackers are declared, no creature `creatures` matches then (read for the controller of the effect as "you") can be declared attacking the controller of the effect
   * as a player; a planeswalker they control and another player stay open to it. It lasts until the next turn of the controller begins (the turn it resolves in not counted); `duration`
   * is `untilYourNextTurn` only. A creature with no one left to attack is not able to attack.
   */
  | {
      readonly kind: 'creaturesCantAttackYou';
      readonly creatures: ObjectFilter;
      /**
       * `thisCombat` (Champions of Minas Tirith: "they can't attack you this combat", CR 508.1a, 511.3): it ends as the end of combat step ends (`expireEndOfCombatEffects`), not at the end of the turn.
       */
      readonly duration: 'untilYourNextTurn' | 'thisCombat';
      /**
       * "That opponent can't attack you this combat" (CR 508.1a, 603.7c): only the creatures this one player controls are barred (the first player the selector names as the effect runs, fixed
       * then; `creatures` still narrows them, as it does without this). Nobody is named once that player has left the game: nothing is barred.
       */
      readonly player?: PlayerSelector;
      /**
       * "If a player does, creatures that player controls can't attack you or planeswalkers you control until your next turn." (Orzhov Advokist; CR 508.1a, 611.2a, 608.2c): the
       * restriction is made for each player this selector names as the effect runs (one effect for each, fixed then), each barring only the creatures that player controls from attacking
       * the controller of the effect; `creatures` still narrows them. Not with `player` or `tax`.
       */
      readonly players?: PlayerSelector;
      /**
       * "... can't attack you or planeswalkers you control" (Orzhov Advokist; CR 508.1a, 506.3): the planeswalkers the controller of the effect controls are barred too, not only the player.
       * Not with `tax`.
       */
      readonly planeswalkers?: true;
      /**
       * "Until your next turn, creatures can't attack you unless their controller pays {2} for each of those creatures." (CR 508.1d, 508.1h, 611.2c; Summon: Yojimbo): the creatures are not barred
       * but taxed: each creature `creatures` matches that is declared attacking the controller of the effect as a player costs `tax` (mana only, no {X}) to its own controller, as an `attackTax`
       * static ability does (`rules/attack-tax.ts`); planeswalkers are not covered. Several taxes add up.
       */
      readonly tax?: readonly Cost[];
    }
  /**
   * "Until your next turn, each player may attack only the nearest opponent in the last chosen direction and planeswalkers controlled by that opponent." (Teyo, Geometric Tactician; CR
   * 508.1a, 611.2a, 101.4, 500.1): whenever attackers are declared until the controller's next turn begins (the turn it resolves in not counted), a creature may be declared attacking only
   * the nearest player still in the game that is not its controller, going `direction` (`left`: the player whose turn comes next; `right`: the one whose turn comes just before), or a
   * planeswalker that player controls. The direction is fixed as the effect resolves (a `chooseOne` of the two asks the controller). Players and planeswalkers of other opponents, and battles,
   * are not open. It changes no target of a spell or ability.
   */
  | {
      readonly kind: 'attackOnlyNearestOpponent';
      readonly direction: 'left' | 'right';
      readonly duration: 'untilYourNextTurn';
    }
  /**
   * "Creatures you control with defender can attack this turn as though they didn't have defender." (CR 609.4, 702.3b, 611.2a, 611.2c, 514.2; Wakestone Gargoyle): a rule-changing effect on a
   * group of creatures that is not a set fixed as the effect resolved (it does not modify characteristics, so a creature that matches later in the turn is affected too): each creature
   * `creatures` matches (read for the controller of the effect as "you") has the restriction `restriction` (`canAttackAsThoughNoDefender` or `assignsDamageByToughness`) until end of turn.
   */
  | {
      readonly kind: 'restrictGroup';
      readonly creatures: ObjectFilter;
      readonly restriction:
        | 'canAttackAsThoughNoDefender'
        | 'assignsDamageByToughness'
        | 'cantBlock';
      readonly duration: 'untilEndOfTurn';
    }
  /**
   * "Choose an opponent at random that this creature didn't attack during your last combat. This creature attacks that player this combat if able. If you can't choose an opponent this
   * way, tap this creature." (CR 508.1d, 508.6, 506.1, 701.26a): the controller of the effect "chooses" among their opponents still in the game that `creature` was not declared
   * attacking in the last combat phase of that controller before this one (`GameState.lastCombatAttacks`; the combat of a creature that was not there is a combat it did not attack in),
   * by the game's seeded generator: nobody decides. The creature, when it is on the battlefield, is required to attack that player this combat if able (`mustAttackPlayer`, until the
   * combat ends). When no opponent can be chosen the creature is tapped. Only `this`: the creature of the ability.
   * `anyOpponent` ("Choose an opponent at random. This creature attacks that player this combat if able."): every opponent still in the game is a candidate, whatever the creature
   * attacked in the last combat, and nothing is tapped when there is none.
   */
  | {
      readonly kind: 'attackRandomOpponent';
      readonly creature: { readonly kind: 'this' };
      readonly anyOpponent?: true;
    }
  /**
   * "During target opponent's next turn, creatures that player controls attack this planeswalker if able." (CR 508.1d, 508.1a, 611.2a, 611.2c): a requirement on the
   * creatures the player `player` controls, read whenever that player declares attackers, for the creatures they control then (a creature that arrives later is required too,
   * CR 611.2c is about characteristics). Each such creature that is able to attack the permanent with the ability attacks it. It lasts through the end of that player's next turn
   * (the turn it resolves in not counted). Only in the ability of a permanent; the player is fixed as the effect resolves (a target player).
   * `anything` ("During target player's next turn, each creature that player controls attacks if able", CR 508.1d): the requirement is only to attack, a player or a permanent, not
   * the permanent with the ability; it is the group requirement of `requireAttack` for the creatures that player controls, so it needs no permanent and holds when the source has left.
   */
  | {
      readonly kind: 'requireAttackSource';
      readonly player: PlayerSelector;
      readonly duration: 'untilEndOfTheirNextTurn';
      readonly anything?: true;
    }
  /**
   * "Goad target creature" (D-639, CR 701.15a-d): each creature `objects` names is goaded by the controller of the effect until their next turn begins (CR 500.1, the
   * turn it resolves in not counted): it attacks each combat if able and attacks a player other than that controller if able (CR 701.15b). The set is fixed
   * when the effect resolves (CR 611.2c); a creature already goaded by the same player is not goaded again and the first goad keeps its end (CR 701.15d).
   * `forever` (CR 701.15a, 611.2b): "The tokens are goaded for the rest of the game": the goad has no end, so the creatures stay goaded as long as they are in the game.
   */
  | {
      readonly kind: 'goad';
      readonly objects: ObjectSelector;
      readonly forever?: true;
      /**
       * "As long as this enchantment remains on the battlefield, that creature is also goaded" (Hot Pursuit, CR 701.15a, 611.2b): the goad ends, for good, as the permanent with the
       * ability leaves the battlefield instead of at the goader's next turn; when it has left already as the effect resolves, nothing is goaded. Only in an ability of a permanent
       * (`validateCard`), and not with `forever`.
       */
      readonly whileSourceRemains?: true;
    }
  /**
   * "Suspect target creature" (CR 701.60a-d): each creature `objects` names that is on the battlefield becomes suspected: it has the designation (`GameObject.suspected`) until it
   * leaves the battlefield, and has menace and "this creature can't block" for as long as it is suspected (CR 701.60c, `rules/derive.ts`). A permanent that is suspected already can't
   * become suspected again (CR 701.60d): it is left as it is. Suspecting a creature does not stop any other from being suspected. The set is fixed when the effect resolves (CR 611.2c).
   */
  | { readonly kind: 'suspect'; readonly objects: ObjectSelector }
  /**
   * "For as long as that creature has a duty counter on it, it is goaded, can't attack you or a permanent you control, and can't block creatures you control." (Immortal Obligation;
   * CR 611.2b, 122.1, 701.15a, 508.1a, 509.1a): each creature `objects` names that is on the battlefield with a counter of the kind `counter` as the effect resolves (CR 611.2b: with none
   * it does nothing) gets, for as long as it has such a counter, whichever of these the node says: `goaded` (goaded by the controller of the effect, as `goad` does, but ending with the
   * counter), `cantAttackYou` (can't attack the controller of the effect as a player, nor a planeswalker they control; battles are not attackable in this engine), `cantBlockYours` (can't
   * block creatures the controller of the effect controls). One continuous effect for each, ending for good as the counter is gone or the creature leaves the battlefield. At least one.
   */
  | {
      readonly kind: 'heldByCounter';
      readonly objects: ObjectSelector;
      readonly counter: string;
      readonly goaded?: true;
      readonly cantAttackYou?: true;
      readonly cantBlockYours?: true;
    }
  /**
   * "Then each creature you control is no longer goaded" (issue 128, Serene Sleuth; CR 701.15a, 611.2c): each creature `objects` names is no longer goaded by any player: the goads that
   * `goad` effects made on it end. The set is fixed when the effect resolves. The designation of an Aura's static "is goaded" is not an effect of the game and stays.
   */
  | { readonly kind: 'endGoad'; readonly objects: ObjectSelector }
  /**
   * "Remove enchanted creature from combat" (CR 506.4, Observed Stasis): each creature `objects` names that is attacking or blocking is taken out of the combat in progress, as a
   * permanent that changes controller is (`rules/combat-removal.ts`): it stops attacking or blocking, a creature it blocked stays blocked (CR 509.1h) and no combat damage is dealt by or
   * to it. It is not tapped, untapped or dealt anything else. A permanent that is in no combat, or is not on the battlefield, is not changed.
   */
  | { readonly kind: 'removeFromCombat'; readonly objects: ObjectSelector }
  /**
   * "For each of those permanents, choose a different opponent. Each opponent gains control of the permanent for which they were chosen." (issue 81, Dack Fayden, CR 613.1b, 611.2a, 101.4):
   * for each permanent `objects` names (the ones an earlier effect moved), in order, the controller of the effect chooses an opponent not yet chosen for another one of them (a
   * `chooseOption` decision of purpose `assignOpponent`; no question when one opponent is left, and a permanent with none left stays where it is); then each opponent gains control of the
   * permanent they were chosen for, with no duration, one layer 2 effect for each. A permanent that left the battlefield meanwhile is skipped.
   */
  | {
      readonly kind: 'assignControlToOpponents';
      readonly objects: Extract<ObjectRef, { readonly kind: 'moved' }>;
    }
  /**
   * "Until end of turn, if one or more tokens would be created under your control, twice that many of those tokens are created instead." (issue 101, Kaya, Geist Hunter; CR 614.1a,
   * 111.2, 611.2a, 614.5): the same replacement as the `tokensInstead` of mode `double`, a permanent's ability, here an effect of the game that lasts until the turn ends: while it lasts,
   * the tokens `tokens` matches (as they would be on the battlefield, read for the controller of the effect as "you") that the controller of the effect would create are created twice
   * over. It is applied once to one event (CR 614.5), so two of them make four. It does not depend on the source: it goes on if the source leaves the battlefield.
   */
  | { readonly kind: 'doubleTokens'; readonly tokens: ObjectFilter }
  /**
   * "Each token that would be created under an opponent's control this turn is created under your control instead." (Crafty Cutpurse, CR 614.1a, 111.2, 616.1, 611.2a): a replacement
   * effect of the game that lasts until the turn ends: while it lasts, every token a player other than the controller of the effect would create (an opponent in any number of seats) is
   * created under the controller's control instead, and the controller is then the one the replacement effects of the creation (doubling, "instead" effects) are read for. The creator
   * still owns the token (CR 111.2). It is not retroactive and does not change who controls a delayed triggered ability of the effect that creates the token. Two of them, of different
   * players, apply at most once each to one token (CR 614.5), the oldest first.
   */
  | { readonly kind: 'redirectOpponentTokens' }
  /**
   * "Until your next turn, creatures your opponents control enter tapped." (CR 614.1c, 614.12, 611.2a, D-519): a replacement effect of the game for a group of
   * permanents that is not a set fixed as the effect resolves (CR 611.2c is about changes to characteristics): every permanent `permanents` matches as it would enter the
   * battlefield (a card put there from any zone, a token) enters tapped while the effect lasts, read for the controller of the effect ("your opponents" is
   * `controller: 'opponent'`) and with no zone. `duration` is `untilEndOfTurn` or `untilYourNextTurn` (it ends as the next turn of the controller of the effect begins,
   * the turn it resolves in not counted, CR 500.1). A permanent that enters untapped by a stronger effect ("Lands you control enter untapped", CR 616.1) does so.
   */
  | {
      readonly kind: 'permanentsEnterTapped';
      readonly permanents: ObjectFilter;
      readonly duration: 'untilEndOfTurn' | 'untilYourNextTurn';
    }
  /**
   * "Gain control of target creature until end of turn", "Gain control of that artifact until the end of your next turn", "Gain control of target
   * creature for as long as you control this" (CR 613.1b, 611.2, D-189): a layer 2 continuous effect that gives the controller of the effect control of
   * each permanent `objects` names, which must be a `target`, the `triggerSubject` permanent, `this` or a group (`each`: "gain control of all artifacts that player controls"). The set is fixed when it begins (CR 611.2c); a permanent
   * that is no longer on the battlefield is skipped (CR 608.2b; a Treasure sacrificed for the mana that triggered the ability is such an object).
   * The effect has a timestamp (CR 613.7b): the one that began last decides when several give control of the same permanent. `duration`:
   * `untilEndOfTurn` (cleanup, CR 514.2), `untilEndOfYourNextTurn` (the end of the next turn of the controller that comes after this moment, even
   * when this is the turn of the controller, D-151), `forAsLongAsYouControlThis` (CR 611.2b: ends as the permanent with the ability, this one, leaves the
   * battlefield or is no longer controlled by the controller of the effect; the effect does nothing at all when that is already so as it would begin;
   * only in the ability of a permanent) and `permanent` (no duration stated, CR 611.2a: until the game ends or something else changes control).
   * Unless `player` is present, the controller of the effect gains control. `player` names the one player who will control the permanents.
   */
  | {
      readonly kind: 'gainControl';
      readonly objects: ObjectSelector;
      readonly player?: PlayerSelector;
      readonly duration: ControlDuration;
      /**
       * "You gain control of that creature for as long as it has a shield counter on it" (Shield Broker, CR 611.2b, 122.1, 613.1b): each permanent the selector names as the effect
       * begins is controlled by the player only while it is on the battlefield with a counter of this kind, and for good no longer once it stops (a counter put on again later does
       * not bring it back); a permanent with none as the effect begins is not taken. With `duration` `permanent`.
       */
      readonly whileHasCounter?: string;
    }
  /**
   * "Each player gains control of all creatures they own." (issue 160, D-628, CR 613.1b, 613.7b, 611.2a, 611.2c): for each owner, one layer 2 effect with no duration gives that
   * player control of the permanents `objects` names that they own, as they are named now (CR 611.2c). The effect has a timestamp (CR 613.7b): it decides over an earlier
   * effect that gave the permanent to another player, and a later one decides over it. A permanent that changed controller leaves combat (CR 506.4).
   */
  | { readonly kind: 'returnControlToOwners'; readonly objects: ObjectSelector }
  /**
   * "Exchange control of this enchantment and target nonland permanent" (CR 701.12a, 701.12b, 613.1b, 611.2a; Galadriel group 3): the two permanents `first` and `second` name
   * (each `this` or a `target`) swap controllers as this resolves. If the entire exchange can't be completed (one of them is no longer a permanent on the battlefield, or one of
   * the two selectors names nothing) no part of it happens; if the same player controls both, it does nothing (CR 701.12b). Otherwise each of the two players gains control
   * of the permanent the other controlled: two layer 2 effects of the kind `gainControl` makes, with no duration (CR 611.2a, until the game ends or another effect changes
   * control), made at the same moment (CR 701.12b: simultaneously), each giving control to the controller of the other permanent as it is now. A permanent that changed
   * controller leaves combat (CR 506.4) as for `gainControl`.
   */
  | {
      readonly kind: 'exchangeControl';
      readonly first: ObjectSelector;
      readonly second: ObjectSelector;
    }
  /**
   * "You and that opponent each gain control of all creatures the other controls until end of turn." (CR 701.12a, 613.1b, 611.2a, 611.2c): `objects` is an `each` selector naming a
   * kind of permanent; `player` names one other player (a target, or the player an earlier instruction named). The permanents it names that the controller of the effect controls
   * go to that player and the ones that player controls go to the controller, both groups fixed as the effect begins and exchanged at the same moment (a layer 2 effect for each
   * permanent, with `duration`: the turn, or no duration). Permanents of any other player are left alone. Afterwards `moved` names every permanent exchanged ("those creatures").
   * A permanent that changed controller leaves combat (CR 506.4). The same player twice does nothing.
   */
  | {
      readonly kind: 'exchangeControlOfAll';
      readonly objects: ObjectSelector;
      readonly player: PlayerSelector;
      readonly duration: Duration;
    }
  /**
   * "Remove a number of loyalty counters equal to that card's mana value from ~" (CR 122.1, 122.2; Galadriel group 3): each permanent `objects` names loses `count` counters of the
   * kind `counter`, or all it has when it has fewer (nothing happens for a number of 0 or a permanent with none, and an event is emitted only when a counter came off). A planeswalker
   * with no loyalty counter left is put into its owner's graveyard by the state-based actions (CR 704.5i).
   */
  | {
      readonly kind: 'removeCounters';
      readonly objects: ObjectSelector;
      readonly counter: string;
      readonly count: Amount;
    }
  /**
   * "Target creature becomes a copy of target creature until end of turn" (CR 707.2, 613.2a): a
   * layer 1 continuous effect that gives each object `objects` names the copiable values of the one
   * permanent `of` names, as they are when this resolves (CR 707.2b), whatever the object had
   * printed. Counters, damage and other effects stay (CR 707.3, 707.4). "Enters as a copy" (a
   * replacement effect, CR 707.5) is not this node.
   */
  | {
      readonly kind: 'becomeCopy';
      readonly objects: ObjectSelector;
      readonly of: ObjectRef;
      readonly duration: Duration;
      /**
       * "..., except its name is Gogo, Mysterious Mime" (D-212, CR 707.9a): each permanent that becomes the copy keeps the name it has now; every other
       * copiable value is the original's. Only `true`.
       */
      readonly keepName?: true;
      /**
       * "..., except it's an artifact in addition to its other types" (D-217, CR 707.9b): the copiable values the permanent gets have these card types in
       * addition to the original's, so it is the original and also an artifact. Never empty.
       */
      readonly addTypes?: readonly CardType[];
      /**
       * "..., except it's legendary in addition to its other types" (issue 103, CR 707.9b, 205.4a): the copiable values the permanent gets have these supertypes in
       * addition to the original's. Never empty.
       */
      readonly addSupertypes?: readonly Supertype[];
      /**
       * "..., except it has myriad" (D-640, CR 707.9b): the abilities the copy has besides the ones it copies; they are part of the copiable values the
       * copy effect gives (a keyword is a `keyword` ability). Never empty.
       */
      readonly abilities?: readonly Ability[];
      /**
       * "..., except it has this ability" (Lazav, the Multifarious; "..., except its name is Kimahri, Valiant Guardian and it has vigilance and this ability", Kimahri, Valiant Guardian; CR 707.9b): the
       * activated or triggered ability that is resolving is one of the abilities the copy has besides the ones it copies (after those of `abilities`), as part of the copiable values the copy
       * effect gives (so a copy of the copy has it too). Only `true`, and only in an activated or a triggered ability.
       */
      readonly withThisAbility?: true;
    }
  /**
   * CR 701.27 (Transform): each permanent `objects` names that is represented by a double-faced
   * card is turned over so its other face is up (CR 701.27a). It stays the same object: counters,
   * attachments, damage, tapped status and the effects that apply to it carry over (CR 712.18).
   * Nothing happens to a permanent that is not a double-faced card (CR 712.9), such as a token or a
   * single-faced card, or whose other face is an instant or sorcery face (CR 712.10). An ability of
   * the permanent itself that tries to transform it does so only if it has not transformed since the
   * ability was put on the stack (CR 701.27f). "Converted", day and night and entering transformed
   * are not this node.
   */
  | { readonly kind: 'transform'; readonly objects: ObjectSelector }
  /**
   * "Target creature you control explores." (CR 701.44, issue 81): each permanent `objects` names that is on the battlefield explores, one after the other: its controller reveals the
   * top card of their library; a land card goes into their hand, otherwise the permanent gets a +1/+1 counter and the controller may put the revealed card into their graveyard.
   * An empty library reveals nothing, so the permanent gets the counter (CR 701.44a, 701.44b). The permanent explores even when the counter cannot be put on it.
   */
  | {
      readonly kind: 'explore';
      readonly objects: ObjectSelector;
      /**
       * Made by the engine only, for the explores that follow the first one of a list: the `exploreAgain` replacement effects were already applied to the list (CR 614.5), so a
       * permanent named more than once explores that many times and no replacement is applied again.
       */
      readonly repeated?: true;
    }
  /**
   * "The owner of up to one other target nonland permanent puts it on their choice of the top or bottom of their library" (CR 108.3, 401.4, issue 81, Plan for All Outcomes): each
   * permanent `objects` names that is on the battlefield is put into its owner's library, where the owner (not the controller) chooses between the top and the bottom. The owners are
   * asked one permanent at a time, in the order the selector names them. A token ceases to exist (CR 111.7). Also a spell on the stack and a card in a graveyard (Endless Detour: "The owner
   * of target spell, nonland permanent, or card in a graveyard puts it on their choice of the top or bottom of their library", CR 108.3, 401.4, 400.3): the object named, wherever it is
   * (the battlefield, the stack as a spell, a graveyard), goes into its owner's library, the owner choosing; a copy of a spell ceases to exist.
   */
  | { readonly kind: 'ownerPutsOnLibrary'; readonly objects: ObjectSelector }
  /** CR 701.24 (Shuffle): each player `player` names shuffles their library ("Its controller shuffles"). */
  | { readonly kind: 'shuffle'; readonly player: PlayerSelector }
  /**
   * "Roll a four-sided die" (CR 706.1, D-271): the controller of the effect rolls one die of `sides` sides, a whole number from 2 up (CR 706.1a: a die has N
   * equally likely outcomes, numbered 1 to N). The natural result (CR 706.2: the engine has no modifiers of a roll) is drawn from the seeded generator of the
   * game state (`nextInt`, one draw), emitted as the `dieRolled` event and kept for the rest of the resolution of this spell or ability: the condition
   * `dieResult` of a later `conditional` reads it ("If the result is 1, ..."; CR 706.3b: the roll, what is done with its result and a results table are
   * one ability). A later roll of the same resolution replaces it. Only one die, rolled by the controller; rerolls are not built (`docs/ROADMAP.md`). Replacements of the roll (`rollDiceExtraIgnoreLowest`) apply to it, and every roll ends in a `diceRolled` event.
   */
  | {
      readonly kind: 'rollDie';
      readonly sides: number;
      /**
       * "Roll a d20 and add the toughness of the creature you sacrificed this way" (Danse Macabre, CR 706.2): the amount, read as the die is rolled, that modifies the roll. `dieResult`
       * and the conditions of the results table then read the result after the modification (the natural result plus it); the `dieRolled` event keeps the natural result and the modifier.
       * Not with `count`.
       */
      readonly plus?: Amount;
      /**
       * "Roll two d12 and choose one result" (Reckless Endeavor, CR 706.1, 706.3): two dice of `sides` sides are rolled and the controller chooses one result, with a `chooseOption` decision
       * ("the higher", "the lower": the other result is the one the text calls "the other result"); `dieResult` is then the result chosen and `otherDieResult` the other. Not with `plus`.
       */
      readonly count?: 2;
      /**
       * "Roll two d20 and ignore the lower roll" (Berserker's Frenzy, CR 706.1, 706.6): the controller rolls two dice of `sides` sides and ignores the lowest roll, which is considered never to
       * have happened (no event, nothing triggers); `dieResult` is the one roll that is kept (alike dice that tie keep one result either way). Not with `plus` or `count`.
       */
      readonly ignoreLowest?: true;
    }
  /**
   * What the engine itself puts in the choice of one of two dice (`rollDie` with `count` 2): the result chosen is the higher or the lower of `results`, the other one is the other result.
   * It is never in card data (`validateCard` refuses it).
   */
  | {
      readonly kind: 'pickDieResult';
      readonly pick: 'higher' | 'lower';
      readonly results: readonly [number, number];
    }
  /**
   * "You choose which creatures block this turn and how those creatures block." (Berserker's Frenzy, CR 509.1, 509.1a): from the resolution of the effect to the end of the turn the
   * controller of the effect, not the defending player, answers each declare blockers decision of the turn (that of every defending player, in turn order): they choose which creatures
   * block and which attacker each blocks, within what the rules allow (the restrictions and requirements of CR 509.1b and 509.1c apply as ever, and a cost to block is paid by the player
   * who controls the creature, CR 509.1d: when they do not pay it the declaration is asked for again). With several such effects in one turn the latest decides. No parameters.
   */
  | { readonly kind: 'controlBlocks' }
  /**
   * "Each player rolls a d20. If one or more opponents had the highest result, this creature can't attack those players or planeswalkers they control this combat." (CR 706.1, 706.2,
   * 508.1a, 506.1): every player still in the game rolls one die of `sides` sides in turn order from the active player (`dieRolled` for each); the opponents of the controller whose
   * result is the highest of all (a tie counts) can't be attacked, nor the planeswalkers they control, by the creature of the ability until the end of combat step ends. Only `this`, in the
   * ability of a permanent. It sets no `dieResult`.
   */
  | {
      readonly kind: 'eachPlayerRollsBarHighest';
      readonly sides: number;
      readonly creature: { readonly kind: 'this' };
    }
  /**
   * One coin flip with a call made (CR 705.2: "flip a coin" for an effect that does not only care about heads or tails): the controller's coin is flipped with a draw of the seeded
   * generator of the game (SPEC 4.2), the event `coinFlipped` says the call, the result and whether they match, and the controller wins the flip when they do (CR 705.2), which "whenever you win a
   * coin flip" (`winsCoinFlip`) reads. The call is the player's: "flip a coin" is lowered to a `chooseOne` of one `coinFlip` for each call, so the player is asked as it resolves. Only
   * there (`validateCard`): the flip of another player is not run.
   */
  | { readonly kind: 'coinFlip'; readonly call: 'heads' | 'tails' }
  /**
   * "Clash with an opponent" (CR 701.30a-d, 701.30b): the controller chooses an opponent (nothing is asked with one opponent in the game; with none the effect does nothing), then the two
   * each reveal the top card of their library at the same time (a player with no card reveals none), then the two decide in turn order (CR 101.4) whether to put the card they revealed on the
   * bottom of their library, and the cards move at the same time. The controller wins the clash if the card they revealed has a higher mana value than every other card revealed (CR 701.30d):
   * the condition `clashWon` of a later `conditional` or `repeatWhile` of the same resolution reads it. A later clash of the same resolution replaces it. Only the controller clashing
   * with an opponent: "each player clashes", "clash with target opponent" and a clash that more than two players join are not built.
   * `against` (Marvo, Deep Operative: "clash with defending player", CR 508.5): the opponent is that player, not one the controller chooses; with none (the source is no longer in
   * combat) nothing happens. Only `defendingPlayer`, in an ability of an attacking creature.
   */
  | { readonly kind: 'clash'; readonly against?: { readonly kind: 'defendingPlayer' } }
  /**
   * CR 701.22 (Scry): look at the top `count` cards of the library, put any number of them on the
   * bottom in any order and the rest on top in any order. `player` is left out or `you`: the
   * controller of the effect scries (another player's scry is not supported, `docs/ROADMAP.md`).
   * "Scry 0" does nothing and no scry event occurs (CR 701.22b).
   */
  | { readonly kind: 'scry'; readonly player?: PlayerSelector; readonly count: Amount }
  /**
   * CR 701.25 (Surveil): look at the top `count` cards of the library, put any number of them into
   * the graveyard and the rest on top in any order. `player` as for `scry`. "Surveil 0" does
   * nothing and no surveil event occurs (CR 701.25c).
   */
  | { readonly kind: 'surveil'; readonly player?: PlayerSelector; readonly count: Amount }
  /**
   * "Look at the top six cards of your library. You may reveal an artifact card from among them and put it into your hand. Put the rest on
   * the bottom of your library in a random order." (D-139, CR 701.20 Reveal): the controller looks at the top `count` cards of their library
   * (fewer when it holds fewer; which they are stays hidden from everyone else), may reveal none up to `take.max` of those that
   * `take.filter` matches (a question only when one matches) and puts them into their hand; the rest go where `rest` says, on the bottom
   * of the library in a random order from the game's generator, or into the graveyard. `take.filter` describes cards in a library: no zone,
   * controller or owner.
   */
  | {
      readonly kind: 'lookAtTop';
      readonly count: Amount;
      /**
       * "Look at the top four cards of target opponent's library, exile one of them face down, then put the rest on the bottom of that library in a random order" (Gonti, Lord of Luxury,
       * CR 401.2, 406.3, 608.2d): whose library is looked at, a selector that names exactly one player (a target or an opponent); left out, the controller's own. The controller looks at
       * the cards and chooses; the cards belong to the owner of the library, which is where the rest go (the bottom). Only with `take.to` `exileFaceDownUnlinked`, `hand`... (see
       * `rules/look-take.ts`): with `exileFaceDownUnlinked` and no other `take` field but `min` and `max` (equal: with `from`, any number of cards, Black Cat, Cunning Thief "exile two of them face down"; without `from`, 1), and `rest` `bottomRandom` (Thief of Sanity: `graveyard`, "then put the rest into their graveyard").
       */
      readonly from?: PlayerSelector;
      /**
       * "Reveal the top five cards of your library. You may put a creature or enchantment card from among them into your hand. Put the rest into your graveyard."
       * (D-396, CR 701.20a): the cards are revealed, not looked at: all of the cards (the top `count`, fewer when the library holds fewer) are shown to every
       * player (one `cardsRevealed` event, public, before anything is taken) and the cards taken are not revealed again; no `topCardsLooked`. They stay in the library
       * while the player chooses (CR 701.20b). Not with `take.hidden` or `take.to: 'exileFaceDown'` (those are about cards nobody sees).
       */
      readonly revealAll?: true;
      readonly take: {
        readonly filter: ObjectFilter;
        /** The most cards taken. 0 with `rest` `top` (Orcish Spy, "Look at the top three cards of target player's library"): the cards are looked at and none may be taken; `from` may then name any player. */
        readonly max: number;
        /**
         * Where the cards taken go (D-145): into the hand (the default), or onto the battlefield under the controller's control,
         * `tapped` or not ("You may reveal a creature card ... and put it onto the battlefield"), or into exile face down
         * (`exileFaceDown`, Hideaway, CR 702.75a: "exile one of them face down"): remembered by the permanent the ability belongs to
         * (`linkedExile`) and visible only to the player who controls that permanent, for as long as it stays on the battlefield; the
         * cards taken are not revealed. `castFree` ("You may cast an instant or sorcery spell with mana value less than or equal to this creature's power from among
         * them without paying its mana cost", CR 608.2g, 118.9): the controller may cast one card that matches (and that they could cast now) from the library, where
         * it still is, without paying its mana cost; nothing is revealed but the spell. `max` is 1, with no `min`, `tapped`, `totalManaValue` or `hidden`; the cards not
         * cast are the rest. `top` ("Put one of those cards on top of your library and the rest on the bottom of your library in any order", Cream of the Crop, CR 401.2,
         * 401.4): the card taken stays where it is, in the library, unrevealed, and what is left goes where `rest` says (the bottom), so it is the top card afterwards; with `hidden`,
         * `min` and `max` of 1, no `tapped`, `totalManaValue`, `all` or `elseAnyToHand`, and `rest` the bottom or the graveyard.
         */
        // `exile` (Durnan of the Yawning Portal, CR 406.3, 701.13): "You may exile a creature card from among them": the card taken is exiled face up (no permanent remembers it); it is what `moved` names
        // afterwards, for a `mayPlay` of it (`whileExiled`). `min` and `max` of 1 or `max` of 1 with "you may"; the rest goes where `rest` says.
        // `exileFaceDownUnlinked` (Gonti, CR 406.3): exiled face down as `exileFaceDown` is, but no permanent remembers the card: it is what `moved` names afterwards, for a `mayPlay` of it
        // (`lookAt`, `castOnly`, `anyManaType`, `whileExiled`). Only with `from`, `min` equal to `max`, and the rest on the bottom in a random order.
        // `manifest` (Manifest dread, CR 701.62a): "Look at the top two cards of your library. Manifest one of them, then put the cards you looked at that were not manifested this way into your
        // graveyard." The card taken is put onto the battlefield face down as a manifested 2/2 creature under the controller's control (CR 701.40a), unrevealed (nobody sees it, CR 708.5); what
        // `moved` names afterwards is that permanent. `min` and `max` of 1 and `hidden`, with `rest` the graveyard (a single card is manifested with no question, CR 701.62a).
        // `reveal` (Fisher's Talent, CR 701.20a, 701.20b, 608.2c): "Look at the top card of your library. You may reveal it if it's a land card.": the card taken is only revealed to every player
        // and stays where it is (revealing does not move a card); the reveal is what "if you revealed it this way" after it reads (`didPrevious`). `max` of 1 with no `min`, `hidden`, `tapped`,
        // `totalManaValue`, `all`, `any`, `kinds` or `elseAnyToHand`, no `revealAll` or `from`, and `rest` `top`.
        readonly to?:
          | 'hand'
          | 'battlefield'
          | 'exileFaceDown'
          | 'exileFaceDownUnlinked'
          | 'exile'
          | 'castFree'
          | 'top'
          | 'manifest'
          | 'reveal';
        /**
         * The fewest cards that must be taken when some can be (D-145, Hideaway: "exile one of them"): the player is not asked "none"; 0 or
         * left out means "you may". At most `max`.
         */
        readonly min?: number;
        readonly tapped?: true;
        /**
         * "... with mana value less than or equal to the number of lands you control" (D-145, CR 202.3): only cards whose mana value is at
         * most this amount, worked out as the effect runs (an `Amount` the effect could read anywhere: a count, a greatest, ...).
         */
        readonly manaValueAtMost?: Amount;
        /**
         * "Put any number of nonland permanent cards with total mana value 4 or less from among them onto the battlefield" (Ao, the Dawn Sky; D-230, CR 202.3): the cards taken
         * have this total mana value or less (their mana values added), not each. With `to: 'battlefield'`; `max` is the most cards (the number looked at).
         */
        readonly totalManaValue?: number;
        /**
         * "Put two of them into your hand" (Stock Up, D-324): the cards taken are put into the hand without being revealed, so the other players learn nothing of them
         * (CR 401.5, 701.20a: nothing says reveal). Only with `to: 'hand'` (or left out); every other take reveals (the cards go to the hand or the battlefield) or hides
         * already (`exileFaceDown`). With `min` equal to `max` and as many cards matching as `min`, nothing is asked: they are all taken.
         */
        readonly hidden?: true;
        /**
         * "Put a creature card from among them onto the battlefield with three +1/+1 counters on it" (Throne of the Dead Three, CR 122.6, 614.1c): the cards taken enter the battlefield with
         * these counters on them, put on as they enter (a creature with toughness 0 does not die first). Only with `to: 'battlefield'`.
         */
        readonly withCounters?: EnteringCounters;
        /**
         * "You may put a land card from among them onto the battlefield tapped. If you don't, put a card from among them into your hand" (Planar Genesis, CR 608.2c, 608.2d): when
         * no card was taken above (the player declined, or no card matched), the player must put one card of any kind from among the cards looked at into their hand,
         * without revealing it. Only with `to: 'battlefield'`, `hidden` and no `min`; the rest then go where `rest` says.
         */
        readonly elseAnyToHand?: true;

        /**
         * "Put all land cards from among them onto the battlefield tapped" (CR 701.20, 608.2c, Animist's Awakening): every card of the cards looked at that the filter matches is taken, with no
         * question (`max` is 1 and unread). The cards taken are what `moved` names for the effects after it ("untap those lands"). Only with `revealAll` and `to: 'battlefield'` or `'hand'` ("Put all land cards revealed this way into your hand", Mulch).
         */
        readonly all?: true;
        /**
         * "You may reveal a Cleric card, a Rogue card, a Warrior card, and/or a Wizard card from among them and put those cards into your hand" (Harper Recruiter, CR 701.20, 608.2d): one
         * card for each filter, none or one, each a different card (the player is asked for the filters in this order, and a card already chosen is not offered again). `max` is the number of
         * filters and `filter` is left empty (`{}`). Only with `to` the hand (or left out), and with no `min`, `hidden`, `all`, `tapped`, `totalManaValue`, `manaValueAtMost` or `elseAnyToHand`.
         */
        readonly kinds?: readonly ObjectFilter[];
        /**
         * "You may put any number of permanent cards with mana value X or less from among them onto the battlefield" (Genesis Wave, CR 701.20, 608.2c, 202.3): the player may take any
         * number of the cards that match, up to every card looked at, whose number is not known until the effect runs (`count` may be X); `max` is 1 and unread. Only with `revealAll` and
         * `to: 'battlefield'`, with no `all`, `min`, `totalManaValue`, `hidden` or `elseAnyToHand`.
         */
        readonly any?: true;
        /**
         * "You may put up to one land card from among them onto the battlefield tapped and up to one Elf card from among them into your hand" (Bounty of Skemfar, CR 701.20, 608.2d): after the
         * take above, the player may also put up to one card this filter matches, from the cards revealed and not taken, into their hand (a `chooseCards` decision of its own, asked only when a
         * card matches). Only with `revealAll` and `to: 'battlefield'`, `max` of 1, and no `all`, `any`, `min`, `kinds`, `hidden`, `totalManaValue`, `manaValueAtMost` or `elseAnyToHand`.
         */
        readonly alsoHand?: ObjectFilter;
      };
      /**
       * What happens to the cards looked at and not taken: the bottom of the library in a random order, the graveyard, or (D-151, "look at the top card of
       * your library. If it's a creature card of the chosen type, you may reveal it and put it into your hand") `top`: they stay where they are. `bottomChosen`
       * (D-324, "the rest on the bottom of your library in any order", CR 401.4): the bottom of the library in the order the controller (who owns the cards
       * looked at) chooses, an `arrangeCards` decision of purpose `bottom`; the order stays hidden.
       */
      readonly rest: 'bottomRandom' | 'graveyard' | 'top' | 'bottomChosen' | 'topChosen';
    }
  /**
   * "Proliferate" (CR 701.34a, D-149): the controller chooses any number of permanents and/or players that have a counter, and each chosen
   * permanent and player is given one more counter of each kind it already has (for a player, poison counters: the only counters the
   * engine keeps on players). The permanents are the battlefield's, whoever controls them; the counters are put by the controller of the
   * spell or ability (CR 122.6, so "whenever you put one or more +1/+1 counters" counts them). With nothing to choose from nothing
   * happens and nobody is asked; otherwise a `choosePermanent` decision of purpose `proliferate` asks (`legal`: the permanents with a
   * counter, `players`: the players with poison counters), and the answer may be empty. `times` ("Proliferate X times", CR 701.34a): the
   * whole action is done that many times in a row, each with its own choice; the amount is read once as the effect starts.
   */
  | { readonly kind: 'proliferate'; readonly times?: Amount }
  /**
   * "Starting with you, each player may choose an artifact or enchantment you don't control. Destroy each permanent chosen this way." (Druid of Purification, issue 105; CR 101.4, 608.2d,
   * 701.8): every player still in the game, in turn order starting with the controller of the effect (CR 101.4), may choose one permanent `filter` matches (a `choosePermanent` decision,
   * none allowed; `filter.controller` is read from the controller of the effect), each choosing knowing the choices before. Then every permanent chosen is destroyed together. A permanent
   * chosen by two players is destroyed once. Nothing is asked of a player with no candidate. See rules/choose-each.ts.
   */
  | { readonly kind: 'eachPlayerChoosesDestroy'; readonly filter: ObjectFilter }
  /**
   * "For each opponent, choose an artifact or land that player controls. Destroy the chosen permanents." (Ultimate Magic: Meteor; CR 608.2d, 701.8, 102.2): the controller of the effect
   * chooses one permanent `filter` matches (a permanent on the battlefield) from the permanents each opponent still in the game controls, in turn order (a `choosePermanent` decision
   * of purpose 'effect', exactly one), asked of the controller and not of the opponent; nothing is asked for an opponent with no candidate. Then every permanent chosen is destroyed
   * together. `filter` names what a permanent is, with no controller (the opponent is the player the choice is for). Works for any number of opponents. See rules/choose-each.ts.
   */
  | { readonly kind: 'chooseOnePerOpponentDestroy'; readonly filter: ObjectFilter }
  /**
   * "For each permanent chosen this way, its controller may exile it." (Disorienting Choice; CR 608.2d, 101.4, 701.13): `objects` is a target slot (the permanents chosen as the spell was cast); each
   * of them that is still a legal target and on the battlefield is offered to the player who controls it now, which of them that player exiles (a `choosePermanent` decision of purpose 'effect',
   * none to all of them, asked of that player), the players asked in turn order starting with the controller of the effect and each choosing knowing the choices before. Nothing is asked of a player
   * who controls none of them. Then every permanent chosen is exiled together. The permanents named are remembered for `thisWay` `chosenStillOnBattlefield` ("if one or more of the chosen permanents are
   * still on the battlefield"), which counts those still there as the same objects. Works for any number of opponents. See rules/choose-each.ts.
   */
  | {
      readonly kind: 'controllersMayExile';
      readonly objects: Extract<ObjectRef, { readonly kind: 'target' }>;
    }
  /**
   * "You may cast a spell with mana value 5 or less from your hand without paying its mana cost" and "You may play the exiled card without
   * paying its mana cost" (D-145, CR 608.2g, 118.9, 305.1): as this resolves the controller may choose one of the cards `objects` names that
   * they could cast (or, with `play`, also play) and does so without paying its mana cost, as CR 608.2g says: the steps of CR 601.2a-i
   * (modes, targets, additional costs; no timing restriction), no player receives priority and the effect goes on resolving. `objects` is a
   * `choose` selector over the controller's hand (`filter.zone` 'hand': "a spell with mana value 5 or less from your hand") or a reference:
   * `moved` (what an earlier effect put in a zone) or `linkedExile` (Hideaway). A land card is playable only with `play`: it is put onto the
   * battlefield as a land play (CR 305.1: it uses the controller's land drop, CR 305.2a, and only on their own turn, CR 305.3), not cast. A
   * card that could not be cast or played is not offered; with none the effect does nothing. Declining (choosing no card) does nothing.
   */
  | {
      readonly kind: 'castFree';
      /**
       * `target` (Horde of Notions, "You may play target Elemental card from your graveyard without paying its mana cost", CR 115.1, 608.2b, 608.2g): a target card of the controller's own
       * graveyard that is still there, as the same object, when this resolves; the question is about that one card, which is cast, or with `play` played if it is a land. Not with `max`,
       * `perOwner`, `player` or `remember`.
       */
      readonly objects:
        | Extract<
            ObjectRef,
            { readonly kind: 'moved' | 'linkedExile' | 'target' | 'triggerSubject' }
          >
        | ChooseSelector;
      readonly play?: true;
      /**
       * "You may cast an instant or sorcery spell from your graveyard with mana value 4 or less without paying its mana cost. If that spell would be put into your graveyard, exile it
       * instead." (issue 102, Diviner of Mist; CR 608.2g, 118.9, 614.1a): `objects` is a `choose` selector whose filter says zone `graveyard` (the cards the controller owns there, chosen as
       * the effect resolves, not targeted); `exileInstead` is the rider of that one spell: when it would be put into a graveyard it is exiled. Only with a `choose` from the graveyard.
       */
      readonly exileInstead?: true;
      /**
       * "Each player mills three cards. For each player, you may cast a card that player milled this way without paying its mana cost" (issue 81, The Ur-Sphinx, CR 608.2g, 101.4):
       * one question for each owner of the cards `moved` names (in a graveyard now), in turn order from the active player, each asking for one of that owner's cards, cast from the
       * graveyard it is in. Only with `moved`, and with neither `play`, `max` nor `filter`.
       */
      readonly perOwner?: true;
      /**
       * "Each player may cast the nonland card they exiled without paying its mana cost" (CR 608.2g, 101.4, 118.9, Guff Rewrites History): with `perOwner`, the cards are in exile and each
       * owner is the one who is asked and casts (not the controller of the effect), in turn order from the active player. Only with `perOwner`.
       */
      readonly byOwner?: true;
      /**
       * "You may cast an Aura spell from among them without paying its mana cost" (D-655, CR 608.2g): only the cards of `objects` this filter matches are offered, read for the
       * card as it is in exile (card types, subtypes, mana value, colors). With `objects` a `choose` selector the selector's own filter says it, so this is for `moved` and `linkedExile`.
       */
      readonly filter?: ObjectFilter;
      /**
       * "You may cast up to two spells from among the other cards exiled this way without paying their mana costs", "You may cast any number of spells from among those
       * cards without paying their mana costs" (D-660, CR 608.2g, 601.2, 118.9): the most spells the controller may cast as this resolves, a whole number of 2 or more or `'any'`
       * (every card that can be cast); left out, one. The controller is asked again after each spell is cast, among the cards still there that can be cast now (a card is
       * offered only while it is in exile, and a spell cast earlier is already on the stack), and may stop at any question. All of them are cast during the resolution (CR 608.2g),
       * so they go on the stack together and resolve after it, the last one cast first. Only with `objects` a `moved` reference, and not with `play`.
       */
      readonly max?: number | 'any';
      /**
       * "You may cast any number of spells from among cards exiled with this artifact with total mana value X or less without paying their mana costs" (Rod of Absorption; CR 608.2g,
       * 202.3, 107.3a): the mana values of the spells cast this way add up to no more than this amount, read as the effect begins (the X of the ability). A card is offered only while
       * its mana value in exile (an {X} in its cost counts 0) fits in what is left. Only with `max` `'any'` and `objects` `linkedExile`.
       */
      readonly totalManaValueAtMost?: Amount;
      /**
       * "Its controller exiles cards from the top of their library until they exile a nonland card, then they may cast that card without paying its mana cost" (CR 608.2g, 118.9):
       * the player who may cast, when it is not the controller of the effect: one player the selector names (`controllerOf` of a target, `triggerPlayer`...). They are the one asked and
       * the one who casts the spell (and controls it), whoever owns the card. Only with `objects` a `moved` reference, whose cards are in exile.
       */
      readonly player?: PlayerSelector;
      /**
       * "Target opponent may cast a spell from their hand without paying its mana cost. If they do, you copy that spell." (CR 608.2g, 707.10, Cmdr. Troi): the spell cast is what `moved`
       * names afterwards (a `copySpell` of it). With `player` and a `choose` selector of the hand of that player: they choose among the spells in their own hand that they could cast.
       * With `max` (Kefka, Dancing Mad, issue 97) the spells cast are all added to `moved`, and the cards offered stay those `moved` named as the effect began.
       */
      readonly remember?: true;
      /**
       * "If you cast a creature spell this way, it gains haste and \"At the beginning of the end step, sacrifice this creature.\"" (Strago and Relm, CR 608.2g, 613.1f, 400.7): the
       * abilities the permanent a creature spell cast by this effect becomes has for as long as it stays on the battlefield (one `grantAbility` effect each, permanent, as the spell
       * resolves; a spell that is not a creature, or does not resolve, gives nothing). Only with `objects` a `moved` reference, and not with `max`, `perOwner` or `play`.
       */
      readonly creatureGains?: readonly Ability[];
      /**
       * "You may cast an instant or sorcery card exiled with this Saga, and mana of any type can be spent to cast that spell" (Summon: Esper Valigarmanda, issue 97; CR 608.2g, 601.2, 609.4b):
       * the spell is cast as this resolves paying its mana cost (not for free), with the mana the effects before it added to the pool or any other the controller can pay. Only with `objects`
       * `linkedExile`, or (Sanwell, Avenger Ace: "You may cast a Vehicle or artifact creature spell from among them", with `filter`) `moved`, and with no `play`, `max`, `perOwner`, `player`, `remember` or `exileInstead`.
       */
      readonly paying?: true;
      /** "... and mana of any type can be spent to cast that spell" (CR 609.4b): the spell cast with `paying` can be paid with any mana for any symbol of its cost. Needs `paying`. */
      readonly anyManaType?: true;
      /**
       * "You may cast a spell from among those cards without paying its mana cost" after "look at that player's hand" (Silent-Blade Oni, Extract Brain; CR 608.2g, 118.9, 402.3): the cards
       * `moved` names (`handCards`) are in a hand, whoever's it is; the controller looks at them and casts one from there, as the cast of CR 608.2g says. The spell is the controller's
       * and its card stays its owner's. Only with `objects` a `moved` reference, and with no `play`, `max`, `perOwner`, `player`, `remember`, `paying` or `creatureGains`.
       */
      readonly fromHand?: true;
      /**
       * "You may cast that card by discarding a card rather than paying its mana cost" (The Infamous Cruelclaw, CR 118.9, 601.2b, 601.2h, 701.9a): the spell is cast as this resolves, with the
       * alternative cost named instead of its mana cost: here one `discard` cost of 1, a card of the hand the caster chooses (the spell cast is in exile, never in the hand). A card is
       * offered only when the caster has a card to discard. Only with `objects` a `moved` reference, and with no `play`, `max`, `perOwner`, `player`, `remember`, `paying`, `fromHand`
       * or `creatureGains`.
       */
      readonly payInstead?: readonly Cost[];
      /**
       * "You may cast that card by paying an amount of {E} equal to its mana value rather than paying its mana cost" (Amped Raptor, CR 118.9, 107.14, 202.3, 107.3b): the spell is cast as this
       * resolves with the alternative cost of that many energy counters instead of its mana cost: the mana value of the card as it is in exile (an {X} counts as 0, CR 107.3b, since the cost
       * paid has no X). A card is offered only when the caster has that many counters. Only with `objects` a `moved` reference, and with no `play`, `max`, `perOwner`, `player`, `remember`,
       * `paying`, `fromHand`, `creatureGains` or `payInstead`.
       */
      readonly energyForMana?: true;
      /**
       * "You may cast that card by paying life equal to the spell's mana value rather than paying its mana cost" (Bismuth Mindrender, CR 118.9, 119.4, 202.3, 107.3b): as `energyForMana`,
       * with life instead of energy: the alternative cost is paying that much life, the mana value of the card as it is in exile (an {X} counts as 0). A card is offered only when the
       * caster can pay that life (CR 119.4: a life total of at least the amount; paying 0 life is always possible). Same restrictions as `energyForMana`, and not with it.
       */
      readonly lifeForMana?: true;
    }
  /**
   * "You may cast target instant or sorcery card from a graveyard, and mana of any type can be spent to cast that spell. If that spell would be put into a graveyard, exile it
   * instead" (D-350, CR 608.2g, 601.2, 609.4b, 614.1a, 400.7): as this resolves the controller may cast the card `object` names (a target, a card in a graveyard of any
   * player: the effect names it, so the card need not be theirs) paying its mana cost as the cast of CR 608.2g says: the steps of CR 601.2a-i (modes, targets, additional
   * costs; no timing restriction), no player receives priority and the effect goes on resolving. The card is asked about only when it could be cast now (its targets, its
   * cost payable: a card that could not be is left where it is). The two riders belong to that one spell, as it is on the stack: `anyManaType` ("mana of any type can be spent to
   * cast that spell", CR 609.4b: any mana pays any symbol of its cost, colored or colorless, while a restriction of the mana itself and the snow of {S} still apply) and
   * `exileInstead` ("If that spell would be put into a graveyard, exile it instead": when it leaves the stack for a graveyard, resolved, countered or any other way, it goes
   * to exile; the card keeps its owner, and exile is not a zone of anyone, CR 400.7). A permanent spell that resolves is not put into a graveyard, so the replacement does nothing
   * to it until it would be.
   */
  | {
      readonly kind: 'castCard';
      /**
       * A target, or `this` (Sproutback Trudge: "At the beginning of your end step, if you gained life this turn, you may cast this creature from your graveyard", CR 113.6b,
       * 608.2g): the card with the ability, in the graveyard it works from (only in a triggered ability with `functionsIn: 'graveyard'`).
       */
      readonly object: Extract<ObjectRef, { readonly kind: 'target' | 'this' | 'moved' }>;
      readonly anyManaType?: true;
      readonly exileInstead?: true;
      /**
       * "If X is 10 or more, copy each of those spells twice" (Finale of Promise, issue 121, CR 608.2g, 707.10): the spells cast this way are what `moved` names afterwards, added to those
       * an earlier `castCard` with `remember` in the same resolution cast.
       */
      readonly remember?: true;
      /**
       * "You may cast up to one target instant or sorcery card from that player's graveyard without paying its mana cost" (CR 608.2g, 118.9): the spell is cast without paying its mana cost
       * (its additional costs, and the costs of the modes it must choose, are still paid, as for `castFree`). `object` may name a slot of several targets (one for each opponent,
       * `TargetSpec.onePerOpponent`): each card still a legal target is asked about, and cast, in the order the targets were chosen. Not with `anyManaType`.
       */
      readonly free?: true;
    }
  /**
   * CR 701.14 (Fight, D-145): each creature in `fighters` fights a creature in `against`: the two deal damage equal to their own power to
   * each other at the same time, noncombat damage dealt by the creatures themselves (lifelink, deathtouch, a prevention effect and the
   * rest apply, CR 120.3); if either is no longer a creature on the battlefield, no damage is dealt (CR 701.14b). Without `pairing` both name
   * one creature (a target, `this`, "it"): "Target creature you control fights target creature you don't control". With `pairing:
   * 'differentChosen'` (Ezuri's Predation: "Each of those tokens fights a different one of those creatures") `against` is a group: the
   * controller of the effect chooses, for each creature that fights (in the order the selector lists them), which creature of the group it
   * fights, a different one each time (a creature with none left to choose fights nothing; with exactly one left it is not asked); the
   * fights are then made one after the other. The creatures are read as the effect begins (`moved` of an earlier `createToken`,
   * an `each` filter over the battlefield).
   */
  | {
      readonly kind: 'fight';
      readonly fighters: ObjectSelector;
      readonly against: ObjectSelector;
      readonly pairing?: 'differentChosen';
    }
  /**
   * "Reveal cards from the top of your library until you reveal a land card. Put that card onto the battlefield tapped and the rest on the
   * bottom of your library in a random order." (D-145, CR 701.20 Reveal, 401.4): the controller reveals the top card of their library, then
   * the next, until one matches `filter` (all of them, when none does: the library is revealed to its end), every revealed card public. The
   * card found is put where `put` says (the battlefield, under the controller's control, `tapped` or not; or their hand), the rest go on the
   * bottom of the library in a random order from the game's generator (a commander among them asks its owner, CR 903.9b). The card found is
   * what `moved` ("it") names afterwards, nothing if none matched. `filter` describes cards in a library: no zone, controller or owner.
   */
  | {
      readonly kind: 'revealUntil';
      readonly filter: ObjectFilter;
      /**
       * "Target opponent reveals cards from the top of their library until they reveal a historic permanent card" (issue 81, Jhoira, Weatherlight Corsair; "That creature's controller reveals ...",
       * Proteus Staff, CR 701.20): whose library is revealed, when it is not the controller's own. The player is the one `from` names (one player: the first it names), read as the effect
       * resolves; a player with no library to reveal does nothing. The cards revealed are theirs: the rest go on the bottom of THEIR library (`rest`), and the card found enters under the control
       * of the controller of the effect (`put: 'battlefield'`, "You put that card onto the battlefield under your control") unless `putUnder` says the player who revealed it.
       */
      readonly from?: PlayerSelector;
      /**
       * "The player puts that card onto the battlefield" (Proteus Staff, CR 110.2a): the card found enters under the control of the player whose library was revealed, not the controller of the
       * effect. Only with `from` and `put: 'battlefield'`.
       */
      readonly putUnder?: 'revealer';
      /**
       * `exile` (D-664, CR 701.13, 701.20a, 400.7, Creative Technique: "Exile that card and put the rest on the bottom of your library in a random order"): the card found is
       * exiled, face up, and is what `moved` names ("the exiled card": `castFree`); the rest of the cards revealed still go on the bottom of the library in a random order.
       *
       * `graveyard` (Death Toll deck group B, CR 701.20, 401.4, Old Stickfingers: "Put all creature cards revealed this way into your graveyard, then put the rest on the bottom of your library in a random order"): every card found goes into its owner's graveyard (it is put there, not milled); the rest still go on the bottom in a random order.
       *
       * `none` (D-659, "You may put that card onto the battlefield. If you don't, put it into your hand."): the card found is not moved by this effect; it stays in the library
       * (revealed) and is what `moved` names for the effects after it, which put it somewhere or not; the rest go to the bottom as always.
       */
      readonly put: 'battlefield' | 'hand' | 'exile' | 'graveyard' | 'none';
      readonly tapped?: true;
      /**
       * "Reveal cards from the top of your library until you reveal a creature card for each wild vote" (CR 701.20, 701.38b, issue 103, Selvala's Stampede): the cards are
       * revealed until this many match (read as the effect runs; default one; none are revealed when it is 0 or less), the library to its end when it holds fewer. Every
       * card found goes where `put` says ("Put those creature cards onto the battlefield", together). Not with `put: 'none'`.
       */
      readonly count?: Amount;
      /**
       * `stay` ("then shuffle the rest into your library", CR 701.24): the cards revealed that were not put anywhere are not moved by this effect; they stay in the library, for the
       * `shuffle` effect after it to place. `bottomChosen` (issue 81, Proteus Staff: "the rest on the bottom of their library in any order", CR 401.4): the player whose library it is chooses the order
       * they go on the bottom in (`rules/arrange.ts`). Without it they go to the bottom in a random order (CR 401.5).
       */
      readonly rest?: 'stay' | 'bottomChosen' | 'graveyard';
      /**
       * "Each opponent reveals cards from the top of their library until they reveal a land card, then puts those cards into their graveyard" (issue 102, Consuming Aberration; CR 701.20,
       * 101.4): the effect is done for every player `from` names, in the order it names them, each with their own library. Only with `from`, `put` `graveyard` and `rest` `graveyard` (no
       * choice is asked, so each player's cards are moved together).
       */
      readonly perPlayer?: true;
    }
  /**
   * "Look at the top N cards of your library, then put them back in any order": the controller
   * looks at the top `count` cards and puts all of them back on top in the order they choose. It is
   * not the keyword action scry, so no scry event occurs and nothing triggers.
   * `from` ("Look at the top three cards of target player's library, then put them back in any order", CR 401.2, 115.1): whose library it is, a selector that names exactly one
   * player (the controller may be that player); left out, the controller's own. The controller of the effect looks and chooses the order; only they see the cards, which stay
   * in that player's library. A library with fewer cards has those looked at, and one with none nothing (no card is drawn, so nobody loses).
   */
  | { readonly kind: 'lookAndReorder'; readonly count: Amount; readonly from?: PlayerSelector }
  /**
   * "Look at the top three cards of your library. Put one of them into your hand, put one of them on the bottom of your library, and exile one of
   * them." (Expressive Iteration, D-216, CR 401.2, 608.2c): the controller looks at the top `count` cards and sorts them, in this order: `hand` of
   * them into their hand, `bottom` of them on the bottom of their library, `exile` of them into exile; they choose the first two piles, the rest is
   * exiled. `count` is `hand + bottom + exile`. With fewer cards in the library the first instructions are done and the last are not. What was
   * exiled is `moved` for the effect after it ("You may play the exiled card this turn": `mayPlay`). Not the keyword action scry.
   * `top` ("Put one of those cards into your hand, one on top of your library, and one on the bottom of your library", CR 401.2, 608.2c): the piles are, in this order, `hand`
   * into the hand, `top` (1) left on top of the library and `bottom` (1) on the bottom; the player chooses the first two, the card left goes to the bottom, and `exile` is 0.
   * `count` is `hand + top + bottom`. With fewer cards the first instructions are done and the last are not (one card: the hand; two: the hand, then the top).
   */
  | {
      readonly kind: 'lookAndSplit';
      readonly count: Amount;
      readonly hand: number;
      readonly bottom: number;
      readonly exile: number;
      readonly top?: number;
    }
  /**
   * "Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your graveyard." (Fact or Fiction,
   * D-303, CR 700.3, 701.20): the controller reveals the top `count` cards of their library (fewer when it holds fewer; the cards stay in the library while they are sorted, CR 700.3c).
   * One player separates them into two piles, either of which may be empty (CR 700.3a, 700.3d), and the other player chooses a pile: the first opponent in turn order still in the
   * game and the controller. `separator` says who makes the piles: `opponent` ("An opponent separates those cards into two piles", the controller then chooses) or `you` ("separate
   * them into two piles. An opponent chooses one of those piles"). The pile that is chosen goes to `chosenTo` and the other to `otherTo` (the hand or the graveyard of the
   * controller; the two differ), the chosen pile first, each from the top of the library down. A library of fewer than two cards has nothing to separate (D-303).
   */
  | {
      readonly kind: 'revealAndSeparate';
      readonly count: Amount;
      readonly separator: 'opponent' | 'you';
      readonly chosenTo: 'hand' | 'graveyard';
      /**
       * `libraryBottom` (CR 401.4, Jace, Architect of Thought: "Put one pile into your hand and the other on the bottom of your library in any order"): the other pile goes to the bottom of
       * the controller's library in the order the controller chooses (`arrange`, purpose `bottom`). Only for the pile not chosen into the hand.
       */
      readonly otherTo: 'hand' | 'graveyard' | 'libraryBottom';
      /** The separator privately looks at the cards; pile 1 is face down, pile 2 face up (D-579). */
      readonly faceDownPile?: true;
    }
  /**
   * "Put N cards from your hand on top of your library in any order" (Brainstorm's second half): the
   * controller chooses `count` cards from their hand (all of it when it holds fewer) and puts them on
   * top of their library in the order they choose, the first chosen on top.
   */
  | { readonly kind: 'putFromHandOnTop'; readonly count: Amount }
  /**
   * "Put a card from your hand on the bottom of your library" (Jace, Multiverse Architect, CR 401.4, issue 81): the controller chooses one card of their hand (the hand when it holds
   * one) and puts it on the bottom of their library. Only one card: with more, the order they go in would matter and nothing asks it.
   */
  | { readonly kind: 'putFromHandOnBottom' }
  | {
      readonly kind: 'choosePlayer';
      /** `mostLife`: "Choose a player with the most life or tied for most life" (CR 608.2d, 119.1): the controller of the effect chooses among the players with the greatest life total; one candidate is chosen without asking. */
      readonly among: 'mostLife' | 'opponent';
      /** "Choose an opponent at random" (Vial Smasher the Fierce; CR 701.13, 102.2): one opponent still in the game, picked by the seeded generator, nobody is asked. Only with `among` "opponent". */
      readonly random?: true;
      /**
       * "When this creature enters, secretly choose an opponent" (Stalking Leonin; CR 102.2: an opponent; the CR has no rule for choosing a player secretly): the controller of the effect chooses an opponent still in the game
       * and nobody else is told which: the answer is kept on the permanent with the ability (`GameObject.secretChoice`), shown to its controller only until `revealChosenPlayer` pays it
       * (CR 701.20a), and the sample an agent plays on does not hold it for another seat. Only with `among` "opponent", without `random`, in an ability of a permanent; a permanent that
       * has left the battlefield keeps nothing (CR 400.7). It is not the player "that player" means afterwards.
       */
      readonly secret?: true;
      /**
       * "Choose an opponent who controls more lands than you" (Boreas Charger, CR 608.2d, 102.2): only the opponents with more of `stat` than the controller of the effect are candidates;
       * with none, nobody is chosen (and `chosenPlayerLead` reads 0). Only with `among` "opponent", without `random` or `secret`.
       */
      readonly moreThanYou?: PlayerStat;
    }
  /**
   * "~ deals damage equal to that spell's mana value to that player or a planeswalker that player controls" (Vial Smasher the Fierce; CR 120.2, 608.2d): the damage of `amount`, read as
   * the effect resolves, is dealt to the player a `choosePlayer` before it in the same resolution chose, or to a planeswalker that player controls, as the controller of the effect chooses
   * as it resolves (nothing is targeted, so hexproof and protection do not apply to the choice). A player with no planeswalker is dealt the damage without a question. The source is the
   * permanent with the ability. Valid only after a `choosePlayer` (`validateCard`).
   */
  | { readonly kind: 'dealDamageToChosenPlayerOrPlaneswalker'; readonly amount: Amount }
  /**
   * "Target creature can't be blocked by creatures that player controls this turn" (The Black Gate, CR 509.1b, 611.2a): until end of turn each object the selector names as the effect begins
   * can't be blocked by a creature controlled by a player `player` names as it resolves (a creature that enters or changes control later counts, as it is read when blockers are declared).
   */
  | {
      readonly kind: 'cantBeBlockedByPlayer';
      readonly objects: ObjectSelector;
      readonly player: PlayerSelector;
    }
  /**
   * "You can't attack that player this turn" (Call for Aid, CR 508.1a, 611.2a): until end of turn no creature the controller of the effect controls (as they are when attackers are declared, a creature that
   * arrives or changes control later too) can be declared attacking a player `players` names as the effect resolves (CR 611.2c). Only the players: their planeswalkers and battles can still be attacked.
   */
  | {
      readonly kind: 'youCantAttackPlayers';
      readonly players: PlayerSelector;
      readonly duration: 'untilEndOfTurn';
    }
  /**
   * "You can't sacrifice those creatures this turn" (Call for Aid, CR 701.21a, 101.2, 611.2a, 611.2c): until end of turn the controller of the effect can't sacrifice the permanents `objects` names as the
   * effect resolves, while they control them: `sacrifice` does nothing for them and they are no choice for a cost or an effect that has their controller sacrifice (as `cantBeSacrificed` of a static ability). A
   * permanent another player controls is not held by it (CR 701.21a: only its controller can sacrifice it).
   */
  | {
      readonly kind: 'youCantSacrifice';
      readonly objects: ObjectSelector;
      readonly duration: 'untilEndOfTurn';
    }
  /**
   * "Creatures they control can't attack Jaces you control this turn" (CR 508.1a, 611.2a, Jace, Multiverse Architect, issue 81): the creatures `objects` names (fixed as the effect
   * begins) can't be declared attacking a planeswalker of the subtype `subtype` that the controller of the effect controls, until end of turn. The player and their other
   * planeswalkers can still be attacked.
   */
  | {
      readonly kind: 'cantAttackPlaneswalkers';
      readonly objects: ObjectSelector;
      readonly subtype: string;
    }
  /**
   * CR 701.23 (Search): `player` looks through their own library (so `filter` sets neither `zone`
   * nor `controller`) for up to `max` cards matching `filter`, may find fewer (CR 701.23b), and
   * puts the cards found where `destinations` say, in the order they were chosen, under their own
   * control (CR 110.2a). `player` is the controller (`you`) or another player ("Its controller may
   * search their library ..."), who then makes the choices; each player a selector names searches in
   * turn. `optional` is "may": the searching player is asked first (CR 608.2d), and declining does
   * the whole search, the put and the shuffle, not at all. `reveal` shows the found cards to
   * everyone (CR 701.23e: not otherwise); `shuffle` shuffles that player's library afterwards
   * (CR 701.24).
   */
  | {
      readonly kind: 'search';
      readonly player: PlayerSelector;
      readonly optional?: true;
      readonly filter: ObjectFilter;
      readonly max: number;
      /**
       * "Search your library for up to two basic land cards that share a land type" (D-262, CR 205.3i, 701.23): the cards found must share a land type, which is a
       * condition on the choice as a whole: any one card may be found, two only when some land type is on both. The land cards are of `filter`; `max` is at least 2.
       */
      readonly sharedLandType?: true;
      /**
       * "Search your graveyard, hand, and/or library for a card named God-Pharaoh's Gift" (CR 701.23a, 701.23b, 701.23d): the zones of the searcher that are searched,
       * two or more of `graveyard`, `hand` and `library` (without it, the library alone). The cards of `filter` in all of them are offered in one choice. "And/or"
       * lets the player search only some of the zones, so the library counts as searched (`librarySearched`, `thisWay` `searched`, which "If you search your library
       * this way" reads) unless the cards found came from the graveyard or the hand alone; a search that finds nothing searched every zone. `shuffle` and a
       * `reveal` are not built with it ("If you search your library this way, shuffle." is a `conditional` on `thisWayAtLeast` `searched`).
       */
      readonly zones?: readonly ('graveyard' | 'hand' | 'library')[];
      /**
       * "Search your library for up to X basic land cards, where X is the number of tapped creatures you control" (D-626, issue 160): the most cards that may be found is
       * this amount, worked out as the search begins (CR 608.2c, 107.3c); `max` is 1 and unread, the destinations are one `rest`, and no `sharedLandType`. A count of 0 or
       * less finds nothing (the player still searches and shuffles, CR 701.23c).
       */
      readonly maxAmount?: Amount;
      /**
       * "Search your library for any number of creature cards with total mana value 6 or less" (CR 701.23, 202.3): any number of cards of `filter` may be found (none
       * included, CR 701.23b) as long as their mana values add up to at most this. A card's mana value in a library counts an {X} as 0 (CR 202.3e). `max` is 1 and unread, the
       * destinations are one `rest`, and no `sharedLandType`, `zones` or `maxAmount`.
       */
      readonly totalManaValue?: number;
      /**
       * "Search your library for any number of creature cards" (CR 701.23, 701.23b; Bilbo, Birthday Celebrant): any number of the cards of `filter` may be found, none included,
       * with no limit but the library (the decision's `min` is 0 and its `max` is every card offered). `max` is 1 and unread, the destinations are one `rest`, and no `sharedLandType`,
       * `zones`, `maxAmount` or `totalManaValue`; the filter states a quality, as "any number of cards" finds one that is a card of a kind.
       */
      readonly anyNumber?: true;
      /**
       * "Search your library for a Plains card and reveal it. If an opponent controls more lands than you, you may put that card onto the battlefield tapped. If you don't put the card
       * onto the battlefield, put it into your hand. Then shuffle." (CR 701.23, 608.2c, 608.2d; Scholar of New Horizons): once the card is found, `condition` is read as that instruction
       * comes up, after the search and before the shuffle; when it holds the searching player is asked (`confirmOptional`, purpose `searchPut`) whether to put the card onto the battlefield
       * (`tapped` says how it enters); a "no", or a condition that does not hold, leaves the card to `destinations`, which is the one `hand` of the card (`max` 1, no `sharedLandType`,
       * `zones`, `maxAmount`, `totalManaValue` or `anyNumber`, `reveal` and `shuffle` as the text says).
       */
      readonly mayPut?: { readonly condition: Condition; readonly tapped?: true };
      /**
       * "For each player, search that player's library for a nonland card and exile it, then that player shuffles" (CR 701.23a, 701.24, 101.4; Jace, Architect of Thought): the controller of the
       * effect, not the owner of the library, looks through each library `player` names and chooses the cards (every question goes to the controller, in turn order of the libraries);
       * the owner's library is shuffled after it, when `shuffle` says so. A card found goes to its owner's zone `destinations` names, and is what `moved` names after the effect when a
       * destination is `exile`. Only with a `player` that is not `you`, an `exile` destination and no `optional`, `zones`, `mayPut`, `reveal`.
       */
      readonly byController?: true;
      readonly destinations: readonly SearchDestination[];
      readonly reveal: boolean;
      readonly shuffle: boolean;
    }
  /**
   * CR 111: `controller` (default: the controller of the effect) creates `count` tokens and owns
   * them (CR 111.2). "Its controller creates a 3/3 green Beast creature token" names the controller
   * of a target, from last-known information if the target left (CR 608.2h).
   */
  | {
      readonly kind: 'createToken';
      readonly token: TokenSpec;
      readonly count: Amount;
      readonly controller?: PlayerSelector;
      /**
       * "Investigate", "investigate twice" (CR 701.16a, issue 128): the Clue is made by the keyword action, which the player does `count` times (each time making one Clue), so each time is
       * an `investigated` event, whatever the replacement effects of the tokens made (Academy Manufactor) do to the tokens. Only with the preset Clue.
       */
      readonly investigate?: true;
      /**
       * "Create two tapped Treasure tokens" (CR 110.5b, 614.1c, D-131): the tokens enter the battlefield tapped (they are
       * not tapped afterwards: nothing triggers from becoming tapped, CR 603.2e). A token that would enter tapped
       * anyway still does.
       */
      readonly tapped?: true;
      /**
       * "Create a tapped 2/1 ... creature token that's attacking that opponent" (CR 508.4, 506.3, D-648): each creature token created, while a combat is on, starts attacking the
       * player `at` names (the first one it names): it was never declared as an attacker, so nothing that triggers on an attack sees it and the turn log does not count it.
       * Nothing happens outside a combat after attackers were declared. A token that is not a creature is not put in combat.
       */
      /**
       * With `controllerChooses` ("tapped and attacking" naming no player, CR 508.4) the tokens enter attacking the player `at` names and their controller then chooses what each attacks:
       * a player, planeswalker or battle of an opponent (a `chooseOption` decision of purpose 'attackTarget', none when there is one target).
       */
      readonly attacking?: { readonly at: PlayerSelector; readonly controllerChooses?: true };
      /**
       * "For each opponent, create two 3/3 ... tokens that attack that opponent this turn if able" (CR 111.2, 508.1d, 101.4, D-652, Furygale Flocking): the controller of the effect creates
       * `count` tokens for each opponent still in the game (in turn order from the next player), and each token is required to attack the player it was made for this turn if able
       * (the requirement of `mustAttackPlayer`, as Encore's tokens have it; it does not give haste, and a token that cannot attack that player, or is not able to attack, is not
       * required to). `{ attacking: true }` (issue 101, Adeline: "for each opponent, create a 1/1 token that's tapped and attacking that player", CR 508.4): the tokens made for each opponent enter the combat attacking that opponent instead (with `tapped`; nothing happens outside a combat); choosing a planeswalker of that player is not offered (`docs/ROADMAP.md`). `moved` names all of the tokens afterwards. The token is a custom token whose abilities are keywords, so it asks nothing as it enters; no `controller`.
       */
      readonly forEachOpponent?: { readonly mustAttack: true } | { readonly attacking: true };
      /**
       * "Create a white Aura enchantment token named Contract attached to target creature an opponent controls" (CR 303.4f, 303.4g, 111.2, 701.3; issue 89): the Aura token enters
       * attached to the object the effect names, which is not a choice of its controller. Only with a custom token that is an Aura (the subtype and an `enchant` ability that is
       * not "enchant player"), whose host is a target of the ability; the token is attached when it is created, so no player can respond between the two.
       */
      readonly attachTo?:
        | { readonly kind: 'target'; readonly id: string }
        /** "Create a Royal Role token attached to that creature" (Gylwain, CR 303.7, 603.6a): the permanent whose entering triggered the ability (a trigger about a permanent). */
        | { readonly kind: 'triggerSubject' };
      /**
       * "Create a 2/2 colorless Spirit creature token. When that token leaves the battlefield, put the exiled card into your hand." (Ugin, the Ineffable; CR 603.7, 603.7c, 603.7e,
       * 603.6c): for each token created, a delayed triggered ability of the controller of the effect, about that token only, that triggers the first time it leaves the battlefield
       * (whoever controls it then, whatever became of the source) and puts the cards the effect before this one exiled (`moved`, bound as the ability is created) into their owner's
       * hand, each only if it is still that card in exile (CR 400.7). Two tokens made at once (a replacement effect) make one ability each about the same cards: the first to resolve
       * takes them and the other finds nothing. Nothing exiled, no ability. Only after an `exileTop` of the controller's own library in the same sequence (`validateCard`).
       */
      readonly exiledToHandWhenLeaves?: true;
    }
  /**
   * CR 701.3 (Attach): `object` (an Aura or Equipment) becomes attached to `to`. If it cannot be
   * attached there (CR 701.3b) it does not move: an Aura only to what its enchant ability allows
   * (CR 303.4a), an Equipment only to a creature other than itself (CR 301.5). Moving it from
   * another permanent unattaches it first. `to` may be the permanent the trigger is about (`triggerSubject`, D-406, CR 303.4j): "Whenever a creature
   * enters, you may attach this Aura to that creature". An Aura is attached only if it could legally enchant that permanent; otherwise it stays where it is.
   */
  | { readonly kind: 'attach'; readonly object: ObjectRef; readonly to: ObjectRef }
  /**
   * CR 701.3d (Attach), 702.151a (Reconfigure): `object` (an Aura or Equipment) becomes unattached from the permanent it is attached to and stays on the battlefield. One that is attached to nothing
   * does nothing. The second ability of the Reconfigure keyword is this effect on "this permanent".
   */
  | { readonly kind: 'unattach'; readonly object: ObjectRef }
  /**
   * "Attach this Aura to another one of your opponents chosen at random" (Maddening Hex, CR 303.4m, 701.3, 101.4): `object`, an Aura that enchants a player, becomes attached to one opponent of
   * the controller of the effect, picked by the game's seeded generator as the effect runs, among the opponents still in the game that it could enchant (CR 303.4c, 702.16c). With
   * `other`, the player it enchants now is left out; with none left (one opponent, who already is the player enchanted) nothing happens and it stays attached where it is. Only for an Aura
   * that enchants a player (`validateCard`); an object that is not one on the battlefield, or enchants objects, is not moved.
   */
  | {
      readonly kind: 'attachToRandomOpponent';
      readonly object: ObjectRef;
      readonly other?: true;
    }
  /**
   * An instruction that depends on the game as it is when the instruction runs (CR 608.2c: "If
   * [condition], [effect]. Otherwise, [else]"): `condition` is checked at that moment, not when the
   * spell or ability was put on the stack, and `effect` runs if it holds, else `else` (when there is
   * one). Instructions before it have already happened. "If you do" (a result of an earlier
   * instruction) and the intervening "if" of a triggered ability (CR 603.4) are not this node.
   */
  | {
      readonly kind: 'conditional';
      readonly condition: Condition;
      readonly effect: Effect;
      readonly else?: Effect;
    };

export type ManaProduction =
  /**
   * "{T}: Each player reveals the top card of their library. For each nonland card revealed this way, add {G} and you gain 1 life. Then each player draws a card." (Selvala, Explorer
   * Returned; issue 128; CR 605.1a, 605.3b, 701.20a): a mana ability that makes its mana only through its effects (`ManaAbility.also`, run at once, in order, as a short resolution
   * that may reveal, add mana with `addMana`, gain life and draw). It adds nothing as it is activated, so what it will make is not known in advance: the payment planner does not
   * count on it, and a player activates it by hand. A decision a draw would ask (a commander drawn, CR 903.9b) is answered "no".
   */
  | { readonly kind: 'byEffects' }
  | {
      readonly kind: 'fixed';
      readonly mana: readonly ManaColor[];
      /**
       * "Add {R} for each tapped land your opponents control" (D-151, CR 106.1): the mana listed is added once for each of the amount (an `Amount` read
       * as the effect runs; 0 adds nothing). In a mana ability (CR 605.1a, 605.3b, Uthros, Titanic Godcore: "Add {U} for each artifact you control") it is read as the ability
       * is activated and only a state amount is valid; a cost that gives up a permanent or takes counters off is refused with it (`validateCard`).
       */
      readonly times?: Amount;
      /**
       * "Until end of turn, you don't lose this mana as steps and phases end" (CR 500.5, 106.4, D-650, Rousing Refrain): the mana this effect adds stays in its player's mana
       * pool as steps and phases end, until the turn does (the cleanup step: the effect ends then, CR 514.2, and the mana empties as that step ends). Only the `addMana` effect of
       * a spell or a triggered ability, not a mana ability.
       */
      readonly staysUntilEndOfTurn?: true;
      /**
       * "Until end of combat, you don't lose this mana as steps and phases end" (CR 702.189a, 500.5a, Firebending): as `staysUntilEndOfTurn`, but the effect that keeps the mana ends with
       * the combat phase, so the mana empties as the end of combat step ends. Not with `staysUntilEndOfTurn`.
       */
      readonly staysUntilEndOfCombat?: true;
      /**
       * "Add {R}. Spend this mana only to cast a noncreature spell." (Narset of the Ancient Way; CR 106.6): the mana an `addMana` effect adds can be spent only as the restriction says
       * (the same as a mana ability's `spendOnly`, with `notTypes`). Only the `addMana` effect of a spell or ability that uses the stack, not a mana ability (which has its own).
       */
      readonly spendOnly?: NonNullable<ManaAbility['spendOnly']>;
    }
  /**
   * "Add two mana in any combination of colors." (D-151, CR 106.1b, 605.3b): `count` mana, each of a color of the five (colorless is not a color), chosen
   * independently as the ability resolves, so the activation names the combination (the same `combination` answer a filter land gets). At
   * least 2. `distinct: true` (D-319, "Add two mana of different colors."): no color is chosen twice, so the combinations are the sets of `count` different
   * colors of the five (ten pairs for two mana; colorless is not a color, CR 105.1, 106.1b, so never one of them). At most 8 mana (issue 115), the most whose combinations are listed one by one.
   */
  | {
      readonly kind: 'anyCombination';
      readonly count: number;
      readonly distinct?: true;
      /**
       * "Add two mana in any combination of {U}, {B}, and/or {R}." (CR 106.1b, 605.3b): each mana is one of these colors (two or more different ones, in any order)
       * rather than any of the five; with `distinct` it is a set of different ones. Left out: any of the five colors.
       */
      readonly colors?: readonly ('W' | 'U' | 'B' | 'R' | 'G')[];
    }
  | {
      readonly kind: 'anyColor';
      /**
       * "Add two mana of any one color" (D-145, CR 106.1b, 605.3b): `count` mana, all of the one color the player chooses as the
       * ability resolves (2 or more; one mana when left out). Not "in any combination of colors": every mana is the same color.
       */
      readonly count?: number;
    }
  /**
   * "Add {U} or {B}" (the types of mana are in CR 106.1b): one mana of a color chosen from a list of at least two distinct
   * ones, chosen as the ability resolves (CR 605.3b), so the chosen color is part of the activation.
   */
  | { readonly kind: 'oneOf'; readonly colors: readonly ManaColor[] }
  /** Command Tower: any color in your commander's color identity (CR 903.4). */
  | { readonly kind: 'commanderIdentity' }
  /**
   * "Add one mana of the chosen color." (D-149, CR 106.1, 614.12, 607.2d): one mana of the color its permanent chose as it entered (an
   * `asEntersChoose` of `color` on the same face, linked abilities); nothing when it made no choice.
   */
  | {
      readonly kind: 'chosenColor';
      /**
       * "{T}: Add four mana of the chosen color." (issue 144, Throne of Eldraine; CR 106.1, 614.12, 607.2d): this many mana (2 or more) of the chosen color instead of one. Not with `or`.
       */
      readonly count?: number;
      /**
       * "{T}: Add {U} or one mana of the chosen color." (issue 184, Thriving Isle; CR 106.1, 605.3b, 607.2d): the ability adds one mana of this color or of the
       * chosen one, chosen as it resolves (so the activation names it). Left out, the mana is of the chosen color alone.
       */
      readonly or?: ManaColor;
    }
  /**
   * "{2}, {T}: Choose a color. Add an amount of mana of that color equal to your devotion to that color." (Nykthos, Shrine to Nyx; CR 605.3b, 700.5): the
   * player chooses one of the five colors as the ability resolves (so the activation names it, like `anyColor`) and as many mana of that color as the
   * controller's devotion to it (CR 700.5, 700.5a: the mana symbols of that color, hybrid ones counted, among the mana costs of the permanents they control,
   * read as the ability resolves). A color the controller has no devotion to adds nothing, so it is not on offer; with no devotion at all the ability makes
   * no mana. Only a mana ability (`validateCard`): a spell or a triggered ability has no way to ask the color.
   */
  | { readonly kind: 'anyColorDevotion' }
  /**
   * "{T}: Add X mana of any one color, where X is this creature's power." (Kami of Whispered Hopes) and "{T}: Choose a color. Add one mana of that color for each charge
   * counter on this artifact." (Astral Cornucopia; CR 106.1b, 605.3b): the player chooses one of the five colors as the ability resolves (so the activation names it, like
   * `anyColor`) and as many mana of it as `amount`, read as the ability is activated for its controller with its permanent as "this" (a mana ability resolves at once). An
   * amount of 0 or less makes no mana, so no color is on offer. Only a state-reading amount that needs no target, X or earlier instruction (`validateCard`); a cost that gives
   * the permanent up or takes counters off it is refused where the lowering reads this, as the amount is counted before costs are paid.
   */
  | { readonly kind: 'anyColorAmount'; readonly amount: Amount }
  /**
   * "{T}: Add one mana of any color among legendary creature cards in your graveyard." (The Grey Havens; CR 106.1b, 105.2, 605.3b): one mana of a color that the objects
   * `filter` matches have between them (colorless is no color), in the zone the filter names (the battlefield when it names none), chosen as the ability resolves (so the
   * activation names it, like `anyColor`). The colors are read as the ability is activated, for its controller with its permanent as "this"; a filter's `controller` is relative
   * to that controller (in a graveyard or exile, the owner), so in a game of several players "you" never means another seat. With no such color the ability makes no mana.
   * Only a mana ability (`validateCard`).
   */
  | { readonly kind: 'anyColorAmong'; readonly filter: ObjectFilter }
  /**
   * "{G}, {T}: Add X mana in any combination of colors, where X is the greatest power among creatures you control." (Selvala, Heart of the Wilds; CR 106.1b, 605.3b, 107.3c): as
   * `anyCombination` with as many mana as `amount`, read as the ability is activated for its controller with its permanent as "this" (a mana ability resolves at once); each mana is a color of the
   * five chosen on its own, so the activation names the combination. An amount of 0 or less makes no mana. Only a mana ability, and an amount and costs as for `anyColorAmount`.
   */
  | { readonly kind: 'anyCombinationAmount'; readonly amount: Amount }
  /**
   * "{T}, Pay 2 life, Tap X untapped tokens you control: Add X mana in any combination of colors." (Hazel of the Rootbloom; CR 106.1b, 107.3, 605.3b): X is the number of permanents the
   * `tapPermanentsX` cost of the same ability taps, each mana a color of the five chosen on its own, so the activation names the permanents (`Action.tappedMany`) and the combination
   * (`Action.combination`, as many colors as permanents). No X is announced and none is read from the game, so no listing of the combinations is possible before the player chooses
   * X: the priority options hold a few representative ones and the engine accepts any other the activation names. Only a mana ability that has a `tapPermanentsX` cost, and the
   * other way round (`validateCard`); never part of the payment planner's sources (the player activates it at priority, or names it in a `payManual`).
   */
  | { readonly kind: 'anyCombinationTapped' }
  /**
   * "{T}, Remove X storage counters from this land: Add X mana in any combination of colors." (Crucible of the Spirit Dragon; CR 106.1b, 118.3, 122.1, 107.3, 605.3b): X is the number
   * of counters the `removeCountersAnyNumber` cost of the same ability removes, which the activation names (`Action.removed`, at least 1 and at most the counters the permanent has: an
   * X of 0 would only tap the land), and each mana is a color of the five chosen on its own (`Action.combination`, as many colors as counters removed). No outcome can be listed from
   * the game alone, so the priority options hold a few representative combinations for each number and the engine accepts any other the activation names; never part of the payment
   * planner's sources (the player activates it at priority or names it in a `payManual`). Only a mana ability that has that cost, and the other way round (`validateCard`).
   */
  | { readonly kind: 'anyCombinationRemoved'; readonly counter: string }
  /**
   * "{T}, Remove any number of storage counters from this land: Add {C} for each storage counter removed this way." (Mage-Ring Network; CR 106.1, 118.3, 122.1, 605.3b): `mana` once for
   * each `counter` the `removeCountersAnyNumber` cost of the same ability (the same kind of counter) removed, so the activation names the number (`Action.removed`, at least 1 and at most the counters the permanent
   * has) and no other choice is made. Only a mana ability that has that cost, and the other way round (`validateCard`); the payment planner may use it, and then takes off only as
   * many counters as the mana it needs from this source.
   */
  | { readonly kind: 'perCounterRemoved'; readonly mana: ManaColor; readonly counter: string }
  /**
   * "{T}: For each color among permanents you control, add one mana of that color." (Faeburrow Elder; CR 105.2, 106.1b, 605.3b): one mana of each of the colors the permanents
   * `filter` matches on the battlefield have between them (the `colorsAmong` count, colorless is no color), read as the ability is activated for its controller with its permanent as
   * "this" (a mana ability resolves at once). Nothing is chosen: the mana is one fixed list, empty when no permanent has a color. Only a mana ability (`validateCard`), and not with
   * a cost that gives up a permanent, which could change the colors counted.
   */
  | { readonly kind: 'eachColorAmong'; readonly filter: ObjectFilter }
  /**
   * "{T}: Add one mana of any color that a land an opponent controls could produce." (Exotic
   * Orchard, Fellwar Stone) and "... of any type that a land you control could produce." (Reflecting
   * Pool), D-099: one mana of a type that a permanent matching `lands` could produce (CR 106.7),
   * chosen as the ability resolves (CR 605.3b). What a permanent could produce is read when the
   * ability is activated, from the mana abilities its permanents have then, ignoring whether their
   * costs could be paid (CR 106.7); another "could produce" ability counts for what it could produce
   * in turn, so two Exotic Orchards alone produce nothing from each other, but an Orchard that faces a
   * Forest produces {G} for both (the example of CR 106.7). `lands` describes permanents on the
   * battlefield: `controller` is relative to this ability's controller. With no type to name the
   * ability produces no mana. "Any color" leaves out colorless (CR 106.1a, 106.1b); `anyType: true`
   * ("any type") keeps it.
   */
  | {
      readonly kind: 'couldProduce';
      readonly lands: ObjectFilter;
      readonly anyType?: boolean;
      /**
       * "If this creature has a +1/+1 counter on it, add three mana of that type instead" (Incubation Druid; CR 106.7, 605.3b): this many mana (2 or more), all of the one type the
       * player chooses; one mana when left out. Written as the production an `instead` gives.
       */
      readonly count?: number;
    }
  /**
   * "Add {R}{R}, {R}{W}, or {W}{W}." (a filter land, D-099): exactly one of the listed combinations
   * of mana, chosen as the ability resolves (CR 605.3b), so the choice is part of the activation.
   * At least two combinations that differ as multisets; the order inside one does not matter.
   */
  | { readonly kind: 'combination'; readonly options: readonly (readonly ManaColor[])[] }
  /**
   * "Whenever you tap a land for mana, add one mana of any type that land produced." (Mirari's Wake, Vorinclex, Voice of Hunger; CR 106.12a, 605.1b, 605.4a): one mana
   * of a type the mana ability that was tapped for mana produced (colorless is a type, CR 106.1b). With a single type produced there is nothing to choose; with several (a
   * land that makes {W}{U}) the activation names the type, like `anyColor`. Only the effect of a `tappedForMana` trigger (`validateCard`): a mana ability or a spell has no
   * mana ability that produced mana for it to read.
   */
  | { readonly kind: 'producedType' };

// ---- Triggers (CR 603)

/**
 * "A or B" trigger conditions ("whenever this enters or attacks") are written as one triggered
 * ability per condition: the two events cannot be the same event for one object, so the result is
 * the same as one ability with two conditions.
 */
/** What a trigger names as its permanent: this one, the permanent this Aura or Equipment is attached to, or a filter. */
export type TriggerSubject =
  | { readonly kind: 'this' }
  /**
   * "Equipped creature", "enchanted creature" (D-111): the permanent the permanent with this ability is
   * attached to (CR 301.5a, 303.4b). For a trigger that looks back in time (CR 603.10a: dies, leaves the
   * battlefield) it is the permanent that was attached when the event happened, even if the host is
   * what left (the attachment is read from last-known information when it left too).
   */
  | { readonly kind: 'attached' }
  | ObjectFilter;

/** The steps and phases an ability can trigger "at the beginning of" (CR 500.2, 503 to 514). */
export type TriggerStep =
  | 'upkeep'
  | 'draw'
  | 'main1'
  | 'beginCombat'
  | 'combatEnd'
  | 'main2'
  | 'endStep';

export const TRIGGER_STEPS: readonly TriggerStep[] = [
  'upkeep',
  'draw',
  'main1',
  'beginCombat',
  'combatEnd',
  'main2',
  'endStep',
];

export type Trigger =
  | {
      readonly kind: 'entersBattlefield';
      readonly what: { readonly kind: 'this' } | ObjectFilter;
      /**
       * "When this land enters untapped" (`false`) or "enters tapped" (`true`) (D-135, CR 603.6a): how the permanent entered,
       * read as it is the moment the event is noticed, which is before anything else can tap or untap it (it is the state
       * its enters replacements, CR 614.1c, left it in). Left out, either way triggers.
       */
      readonly tapped?: boolean;
      /**
       * "Whenever this creature or another permanent enters from a graveyard" (issue 102, River Kelpie; CR 603.6a, 400.7): only a permanent that came onto the battlefield from a
       * graveyard (the zone it moved from, read as the event happens), never a token and not a spell that was merely cast from there.
       */
      readonly fromGraveyard?: true;
      /**
       * "Whenever this creature or another creature enters from your graveyard" (CR 603.6a, 400.7, 404.1: a graveyard is its owner's): the graveyard it came from is one of the controller of
       * this ability, that is, the permanent is owned by that player. Only with `fromGraveyard`.
       */
      readonly graveyardOwner?: 'you';
      /**
       * "Whenever a land you control enters from exile" (Exit from Exile deck, Faldorn; CR 603.6a, 400.7, 406.1): only a permanent that came onto the battlefield from exile (the zone it
       * moved from, read as the event happens), never a token. Not with `fromGraveyard`.
       */
      readonly fromExile?: true;
    }
  | { readonly kind: 'dies'; readonly what: TriggerSubject; readonly graveyardOwner?: 'you' }
  /**
   * "When you cycle this card" (CR 702.29c, 702.29f, D-179): the ability of a card that was just cycled, that is, discarded to pay an activation cost of a
   * cycling ability (Cycling or typecycling; a card discarded any other way is not cycled). It triggers from whatever zone the card winds up in
   * (the graveyard, or exile for a card with madness) and the card is "this". Only a card with a cycling or typecycling keyword (`validateCard`).
   */
  | { readonly kind: 'cycled' }
  /**
   * "When you do" after "You may exert ~ as it attacks." (CR 701.43d, 607.2h, 603.12): this creature was exerted as it attacked. The ability is linked to the
   * creature's `exertOnAttack` static ability, which the same face must have (`validateCard`); the event is the engine's, made as the attack is declared.
   */
  | { readonly kind: 'exerted' }
  /**
   * "Whenever [a creature] attacks" (CR 508.1, 603.2). With `alone: true`: "attacks alone", only when it
   * is the only creature declared as an attacker in that declare attackers step (CR 506.5; Exalted,
   * CR 702.83a).
   */
  | {
      readonly kind: 'attacks';
      readonly what: TriggerSubject;
      readonly alone?: true;
      /**
       * "Whenever this creature attacks for the first time each turn" (D-151): only the first time this creature has been declared as an attacker this
       * turn (it may attack again in an additional combat phase, CR 500.8).
       */
      readonly firstTimeEachTurn?: true;
      /**
       * Whom it attacks (D-133, CR 508.1b): "attacks you" (`you`: declared as attacking the controller of this
       * ability as a player) or "attacks you or a planeswalker you control" (`youOrPlaneswalkers`: also an attack on a
       * planeswalker that controller controls). Left out, an attack on anyone triggers it.
       * `defendingYou` ("..., if you're the defending player", CR 508.5): the controller of this ability is the defending player of the creature as it was declared:
       * the player it attacks, the controller of the planeswalker or the protector of the battle it attacks.
       * `yourOpponents` ("attacks one of your opponents", CR 508.5): the defending player of the creature as it was declared (read as for `defendingYou`) is an opponent of the controller of this ability.
       */
      readonly at?: 'you' | 'youOrPlaneswalkers' | 'defendingYou' | 'opponent';
    }
  /**
   * "Whenever you cast a spell", "whenever an opponent casts a spell" (CR 601.2i, 603.2): `by` is the
   * caster, relative to the controller of this ability (D-111: `opponent`). The spell is the subject
   * (`triggerSubject`).
   */
  | {
      readonly kind: 'castSpell';
      readonly filter: ObjectFilter;
      /** `chosenPlayer` (CR 603.2, 607.2d): only a spell the player this permanent chose as it entered casts (`asEntersChoose` of `player`). */
      /**
       * `enchantedPlayer` (Maddening Hex, CR 303.4m, 601.2i, 603.2): only a spell the player the Aura with this ability is attached to casts; an Aura that enchants no player never triggers.
       * Only in an Aura that enchants a player (`validateCard`).
       */
      readonly by: 'you' | 'opponent' | 'any' | 'chosenPlayer' | 'enchantedPlayer';
      /**
       * "Whenever an opponent casts their second spell each turn" (CR 601.2i, 603.2, D-229): only the spell the caster casts as their `nth` of the turn
       * (a spell cast this turn counts, whoever it was cast by, whatever it is: the filter reads the spell that triggers, not the count). Not with `self`.
       */
      readonly nth?: number;
      /**
       * "Whenever you cast your first instant or sorcery spell each turn" (CR 601.2i, 603.2): only the first spell of the card types `filter` names (`types` or the `types` of its `anyOf`
       * members) that the caster casts this turn, whatever other spells they cast before it. Not with `nth` or `self`; the filter names at least one card type, or (issue 81, "your first noncreature spell each turn") one it must not have (`notTypes`), or (Discreet Retreat, CR 700.12) is `outlaw: true`: the first outlaw spell the caster casts this turn.
       */
      readonly firstOfKind?: true;
      /**
       * Whose turn the spell is cast in, relative to the controller of this ability (CR 603.2: the ability triggers only for an event that fits its words): `opponent` for "during
       * each opponent's turn", only while the active player is an opponent; `you` for "an opponent casts a spell during your turn", only while the active player is the controller.
       */
      readonly duringTurn?: 'you' | 'opponent';
      /**
       * "When you cast this spell" (CR 702.85a Cascade, 603.2, D-120): the ability of a spell that works while
       * the spell is on the stack and triggers only for that very spell (so `by` is 'you' and the filter is
       * `{ stackKind: 'spell' }`). Without it, a `castSpell` ability is the ability of a permanent on the
       * battlefield.
       */
      readonly self?: true;
      /**
       * "Whenever you cast or copy an instant or sorcery spell" (Magecraft, D-218, CR 707.10, 603.2): also a copy of a spell put onto the stack under the
       * control of the player `by` names, which is not cast. The copy is the subject (`triggerSubject`). Not with `self`.
       */
      readonly orCopy?: true;
    }
  /**
   * "Whenever one or more [tokens you control] enter" (D-218, CR 603.2c, 603.6a): a batch trigger. Every permanent `what` names that enters in one batch of
   * events (a token effect makes them together, a spell that puts several onto the battlefield too) is one occurrence: the ability triggers once however
   * many entered. `what` is read as the permanent is as it enters (the controller of this ability is "you" in the filter). `triggerSubject` is the first of them.
   * `fromGraveyard` ("..., if they entered or were cast from a graveyard", CR 603.4, 603.6a, 601.2a): only a permanent that entered from a graveyard, or that was a spell cast from a
   * graveyard, is part of the batch (the zone each came from is read as the event happens, so the others do not count, and a batch with none of them does not trigger). The ability's
   * `triggerCards` are the permanents of the batch that the trigger names, in the order they entered.
   */
  | {
      readonly kind: 'entersBatch';
      readonly what: ObjectFilter;
      readonly fromGraveyard?: true;
      /**
       * "Whenever one or more lands enter under an opponent's control without being played" (Deep Gnome Terramancer, CR 305.1, 603.2c): a land put onto the battlefield by an effect,
       * not played (no `landPlayed` event for it in the events being looked at), is part of the batch; a played land is not.
       */
      readonly notPlayed?: true;
    }
  /**
   * "Whenever [a creature] blocks" (CR 509.1g, 702.45a, D-120): once for each creature declared as a blocker
   * in the declare blockers step, the blocker being the subject. A creature that blocks two attackers
   * (it cannot, without a special effect) would trigger once for the declaration.
   */
  | { readonly kind: 'blocks'; readonly what: TriggerSubject }
  /**
   * "Whenever [a creature] becomes blocked" (CR 509.1h, 702.45a, D-120): once for each attacking creature
   * that has one or more creatures declared as blockers for it, however many there are; the attacker is the
   * subject. It does not trigger for a creature that is already blocked when more blockers are added (no such
   * effect exists yet).
   */
  | { readonly kind: 'becomesBlocked'; readonly what: TriggerSubject }
  /**
   * "Whenever [a creature] attacks and isn't blocked" (CR 509.1h, 603.2): once for each attacking creature of the player `what` names that has no creature declared as a blocker for it, as
   * the declaration of blockers is made (the declaration is an event even when no creature blocks). The creature is the subject (`triggerSubject`); "defending player" in the effect is
   * the player it attacks (CR 508.5). A creature that is blocked, even if its blockers leave later, is not unblocked.
   */
  | { readonly kind: 'becomesUnblocked'; readonly what: TriggerSubject }
  /**
   * "Whenever [a creature] becomes blocked by a creature [without flanking]" (CR 509.3d, 702.25a, Flanking): once for each creature declared as a blocker of an attacking creature
   * `what` names (so two blockers of one attacker are two occurrences); the attacker is the subject (`triggerSubject`) and the blocker is what `triggerSources` names in the effect
   * ("the blocking creature"). `by` is the filter the blocker must match, read as it blocks (a blocker that has flanking is not one).
   */
  | { readonly kind: 'becomesBlockedBy'; readonly what: TriggerSubject; readonly by: ObjectFilter }
  /** "Whenever a land enters under your control" (landfall). */
  | { readonly kind: 'landfall' }
  /**
   * "Whenever you play a card with two or more card types" (CR 305.1, 601.2, 205.2a, 603.2): once each time the controller plays a card, as a land (a land play, a special action) or as a
   * spell (cast). The card is the subject (`triggerSubject`): the land as it is on the battlefield, the spell as it is on the stack. `minCardTypes` is the least number of card types
   * (artifact, battle, creature, enchantment, instant, kindred, land, planeswalker, sorcery: not supertypes or subtypes) the card has, 1 or more; none is any card.
   */
  | {
      readonly kind: 'playsCard';
      readonly minCardTypes?: number;
      /**
       * "Whenever you play a land from exile or cast a spell from exile" (Urianger Augurelt, CR 305.1, 601.2a, 603.2): only the land played from exile, or the spell cast from exile,
       * triggers it; a card played or cast from anywhere else does not.
       */
      readonly fromExile?: true;
      /**
       * "Whenever a player plays a land or casts a spell from among cards exiled with ~" (Share the Spoils, CR 305.1, 601.2a, 607.2a, 603.2): the player is the one `who` names, relative to the
       * controller of the ability (`you` when left out); `triggerPlayer` is the player who played the card. With `fromLinkedExile`, only a card played with the permission of this permanent's
       * `playFromLinkedExile` triggers it.
       */
      readonly who?: 'you' | 'opponent' | 'any';
      readonly fromLinkedExile?: true;
    }
  /**
   * "Whenever an opponent loses the game" (CR 104.3, 603.2, 800.4a; Share the Spoils): once each time the player `who` names (relative to the controller of this ability) loses the game, for
   * whatever reason (the event `playerLost`: conceding, state-based actions, an effect). The player who lost is `triggerPlayer`. A permanent the player controlled has left the game with them
   * (CR 800.4a), so a player's own permanents never trigger on their own loss.
   */
  | { readonly kind: 'losesGame'; readonly who: 'you' | 'opponent' | 'any' }
  /**
   * "Whenever the Ring tempts you" (CR 701.54d, D-196): once each time the Ring tempts the controller of the ability, as they have done what
   * CR 701.54a says, even when some or all of it was impossible (no creature to choose). The creature they chose is in the event, not the
   * subject of the trigger. `bearerChosen` narrows the event to times a creature was actually chosen, as in CR 701.54a.
   */
  | { readonly kind: 'ringTempted'; readonly bearerChosen?: true }
  /** "Whenever you complete a dungeon" (CR 309.7, 701.49c; the `dungeonCompleted` event): once each time the dungeon of the controller of the ability is completed. */
  | { readonly kind: 'dungeonCompleted' }
  /**
   * "Whenever you expend N" (CR 700.14): the controller of the ability pays a cost to cast a spell, and the mana they spent to cast spells this turn was less than `amount` before
   * that payment and is at least `amount` after it (`TurnLog.manaSpentOnSpells`, the `expend` of the `spellCast` event). At most once a turn, since the total never goes down; it
   * counts the mana actually spent, whatever the cost was, and the mana spent before the permanent with the ability entered.
   */
  | { readonly kind: 'expend'; readonly amount: number }
  /** "When this Class becomes level N" (CR 716.2, D-235): once as its level changes to `level`. */
  | { readonly kind: 'classLevel'; readonly level: number }
  /**
   * "Whenever you commit a crime" (CR 700.13, 603.2, D-464): once each time the player `who` names (relative to the controller of this ability) casts a
   * spell, activates an ability or puts a triggered ability on the stack and that spell or ability targets at least one opponent of that player, at least
   * one permanent, spell or ability an opponent of that player controls, and/or at least one card in an opponent's graveyard. One occurrence for the spell
   * or ability, however many such targets it has (a copy of a spell is not cast, so it commits none). `triggerSubject` is the spell or ability and
   * `triggerPlayer` the player who committed the crime. The ability is found as the targets are chosen, so it goes on the stack above the spell or ability.
   */
  | { readonly kind: 'crimeCommitted'; readonly who: 'you' | 'opponent' | 'any' }
  /**
   * "Whenever you create a token" (CR 111.2, 111.1, 603.2, D-465): once for each token the player `who` names (relative to the controller of this
   * ability) creates, as it enters the battlefield (a token a player creates is theirs even if control of it changes later, CR 111.2). A copy of a
   * permanent spell that becomes a permanent is a token that nobody created (CR 707.10f) and is not counted. `triggerSubject` is the token,
   * `triggerPlayer` the player who created it.
   */
  | { readonly kind: 'tokenCreated'; readonly who: 'you' | 'opponent' | 'any' }
  /**
   * "Whenever a creature entering under an opponent's control causes a triggered ability of that creature to trigger" (Aboleth Spawn, CR 603.2, 603.6a): a triggered ability of a
   * permanent, `what`, that triggered because that permanent entered the battlefield (its own "When this creature enters" ability, as it is put on the stack) under the control of
   * the player `who` names (relative to the controller of this ability). The ability that triggered is on the stack and is the `triggerSubject`, which a `copySpell` of it can copy;
   * it goes on the stack after the ability it names, so it resolves before it.
   */
  | {
      readonly kind: 'entersCausesTrigger';
      readonly who: 'you' | 'opponent' | 'any';
      readonly what: ObjectFilter;
    }
  /**
   * "Whenever an opponent activates an ability of a permanent that isn't a mana ability" (CR 602.2, 603.2, 605.1a, D-NEW): once each time the player `who`
   * names (relative to the controller of this ability) activates an activated ability, loyalty abilities included, of a permanent (its source was on the
   * battlefield as it was activated), as the ability goes on the stack. A mana ability (CR 605.1a) is never put on the stack and never triggers it; neither
   * does an ability of a card in a hand or graveyard (Cycling, Unearth). `triggerSubject` is the ability on the stack and `triggerPlayer` the player who
   * activated it.
   */
  | {
      readonly kind: 'activatesAbility';
      readonly who: 'you' | 'opponent' | 'any';
      /**
       * "Whenever you cast an instant or sorcery spell or activate an ability, if that ability's activation cost contains {X}" (Unbound Flourishing, CR 107.3, 602.2b, 603.4): only an ability
       * activated with an {X} symbol in the mana of its cost ("Pay X life" and "-X" are no {X}). The condition is about the event itself, so it is read as the ability is activated.
       */
      readonly xCost?: true;
      /**
       * "Whenever you activate an ability" (CR 602.2, 605.1a): any ability that uses the stack, also one of a card in a hand or a graveyard (cycling, a loyalty ability is included in
       * both readings), not only an ability of a permanent. Without it only an ability of a permanent counts. A mana ability is never put on the stack and never triggers it.
       */
      readonly anySource?: true;
      /**
       * "Whenever an opponent activates an ability of an artifact they control" (Avalanche of Sector 7, CR 602.2, 603.2): only an ability whose source is a permanent that matches this
       * filter, as it was as the ability was activated (last-known information once it has left, CR 113.7a). The filter's `controller` is read against the players of the event:
       * `triggerPlayer` is the player who activated the ability ("they control"), `you` the controller of this ability. It names no zone.
       */
      readonly ofSource?: ObjectFilter;
      /**
       * "Whenever an ability of equipped creature is activated" (Battlemage's Bracers, CR 602.2, 603.2, 301.5a): only an ability whose source is the permanent the permanent with this
       * ability is attached to, as it was as the ability was activated (the attachment is read from last-known information if the source has left, CR 113.7a). Whoever activated it
       * (`who` names the player). Not together with `ofSource`; a permanent attached to nothing never matches.
       */
      readonly ofAttached?: true;
      /**
       * "Copy the next loyalty ability you activate this turn" (CR 606.2, 602.2, Jaya's Phoenix): only a loyalty ability, an activated ability with a loyalty symbol in its cost.
       */
      readonly loyalty?: true;
    }
  | { readonly kind: 'upkeep'; readonly whose: 'you' | 'each' }
  | { readonly kind: 'endStep'; readonly whose: 'you' | 'each' }
  /**
   * "At the beginning of the next cleanup step" (CR 514.3a, 603.7, 603.2b; Necromancy): the engine's own trigger of a delayed triggered ability it creates itself (the sacrifice of a
   * permanent whose spell was cast at instant speed with `castAsThoughFlash.sacrificeIfCastAtInstantSpeed`); `validateCard` refuses it in card data. It triggers as a cleanup step
   * begins, whoever's turn it is, and the players then get priority in it (CR 514.3a).
   */
  | { readonly kind: 'cleanupStep' }
  /**
   * "At the beginning of [your | each | each opponent's] [step or phase]" (CR 503 to 514, 603.2, D-111):
   * triggers as the step begins (`stepBegan`, CR 500.2), the turn's active player being the player
   * `whose` names, relative to the controller of this ability (`you`: its controller's turn; `opponent`:
   * a turn of another player; `each`: every turn). `upkeep` and `endStep` here are the same as the
   * kinds of those names, which stay. `main1` and `main2` are the precombat and postcombat main phases.
   * The draw step's trigger waits for the turn-based draw (CR 504.1): the card is drawn first, then the
   * trigger goes on the stack the next time a player would receive priority (CR 504.2, 603.3).
   */
  | {
      readonly kind: 'step';
      readonly step: TriggerStep;
      /**
       * `monarch` (Archivist of Gondor, "At the beginning of the monarch's end step", CR 725.2, 603.2b): the turn of the player who is the monarch as the step begins;
       * with no monarch it never triggers. `triggerPlayer` is that player.
       */
      /**
       * `enchantedPlayer` (Tenuous Truce, "At the beginning of enchanted opponent's end step", CR 303.4m, 603.2b): the turn of the player the Aura with this ability is attached to;
       * attached to no player, it never triggers. Only in an Aura that enchants a player (`validateCard`). `triggerPlayer` is that player.
       */
      readonly whose: 'you' | 'each' | 'opponent' | 'monarch' | 'enchantedPlayer';
      /**
       * "At the beginning of each of your main phases" (CR 505.1, 603.2b; issue 103): it triggers as `alsoStep` begins too, a second step of the same turn.
       * Never the same as `step`.
       */
      readonly alsoStep?: TriggerStep;
    }
  /**
   * "Whenever you draw a card", "whenever an opponent draws a card" (CR 121.1, D-111): once for each card
   * drawn by the player `who` names, relative to the controller of this ability. `nth` limits it to the
   * nth card that player has drawn this turn ("your second card each turn"): the turn's draws are
   * counted from `SeatState.cardsDrawnThisTurn`, so a card that was replaced by the command zone
   * (CR 903.9b) is not drawn and does not count. The card drawn is not read by the ability.
   */
  | {
      readonly kind: 'drawn';
      readonly who: 'you' | 'opponent' | 'any';
      readonly nth?: number;
      /**
       * "Whenever an opponent draws a card except the first one they draw in each of their draw steps" (Orcish Bowmasters, CR 504.1, 121.1): every draw but the one that is the first the
       * active player makes in their draw step. Not with `nth`.
       */
      readonly exceptFirstInDrawStep?: true;
    }
  /**
   * "Whenever [a creature] deals combat damage [to a player | to a creature]" (CR 120.2a, 510.2, 603.2,
   * D-111). `what` is the source of the damage, the trigger's subject (`triggerSubject`, last-known
   * information is not needed: the source is on the battlefield as the damage is dealt). `to` says what it
   * damaged: a player (`player`, or only a player the controller of this ability does not control,
   * `opponent`), the controller of this ability (`you`, Teysa, Envoy of Ghosts: "deals combat damage to you"), a creature (`creature`, narrowed by `filter` when present), or anything (`any`: a player, a
   * creature, a planeswalker or a battle). It triggers once for each object or player a source damages, in
   * the step that damage is dealt: a double striker deals damage in two steps and triggers twice, and
   * damage that is entirely prevented triggers nothing (CR 603.2g). `filter` only goes with `to: 'creature'`. `playerOrPlaneswalker` (D-373,
   * "deals combat damage to a player or planeswalker"): a player, or a permanent that is a planeswalker (as it is, or as it last was if it already
   * left, CR 113.7a); a creature or a battle is not. It has no "that player": the damaged object may be a planeswalker (`triggerPlayer` is not valid).
   */
  | {
      readonly kind: 'dealsCombatDamage';
      readonly what: TriggerSubject;
      readonly to: 'player' | 'opponent' | 'you' | 'creature' | 'any' | 'playerOrPlaneswalker';
      readonly filter?: ObjectFilter;
    }
  /**
   * "Whenever [enchanted creature | this creature] deals damage to an opponent" (CR 120.2, 603.2, 603.2c, 603.2g): damage of any kind (combat or not,
   * CR 120.2a, 120.2b) that the permanent `what` names deals to a player, once for each player it damages in one damage event. `to` is `opponent` (a
   * player the controller of this ability does not control: for an ability an Aura grants, its host's controller, CR 113.7a) or `player`. Damage that is
   * prevented entirely, or is 0, is not dealt and triggers nothing (CR 120.8, 603.2g). `triggerDamage` is the amount and `triggerPlayer` the player damaged.
   */
  | {
      readonly kind: 'dealsDamage';
      readonly what: TriggerSubject;
      /**
       * `any` (Exalted Angel, "Whenever ~ deals damage, you gain that much life"): damage to a player, a creature, a planeswalker or a battle, once for each recipient (CR 120.2, 603.2c).
       * `you` ("Whenever a permanent deals damage to you", Dissipation Field): the controller of this ability. `spellCaster` ("When this permanent deals damage to the player who cast
       * Hellish Rebuke", CR 603.2, 608.2h): the player who cast the spell whose resolution gave this ability to the permanent, which `grantAbility` writes into `caster` as it resolves; an
       * ability with no `caster` (given by anything but a spell that was cast, a copy of a spell included) never triggers.
       */
      readonly to: 'opponent' | 'player' | 'you' | 'any' | 'spellCaster';
      /** The player `to` `spellCaster` names: filled in by the resolving `grantAbility`, never written on a card. */
      readonly caster?: SeatId;
    }
  /**
   * "Whenever a source you control deals noncombat damage to an opponent" (CR 120.2b, 603.2, 603.2c, D-333): once for each source and each player it
   * damages, as the damage is dealt, however it was dealt (a spell, an ability, a permanent's trigger) except combat damage (CR 120.2a). Any
   * object can be the source, a spell on the stack and a permanent that has left included (its controller is read as it last was, CR 113.7a), so it is
   * not a permanent with a filter: `by` names whose source it is (`you`: a source the controller of this ability controls; `any`) and `to` the player
   * damaged (`opponent`: a player the controller of this ability does not control; `player`: any player). Damage that is prevented entirely, or is 0,
   * is not dealt (CR 120.8, 603.2g) and triggers nothing; damage that is redirected to a permanent (CR 614.9) is not dealt to a player. Damage that
   * several sources deal at once, or one source deals to several players, is several events and triggers once for each (CR 603.2c). `triggerDamage` is
   * the amount that source dealt to that player ("that much") and `triggerPlayer` the player damaged.
   */
  | {
      readonly kind: 'noncombatDamageDealt';
      readonly by: 'you' | 'any';
      readonly to: 'opponent' | 'player';
      /**
       * Dragonborn Champion (CR 120.2, 120.2a, 603.2c): "Whenever a source you control deals 5 or more damage to a player": damage of any kind, combat too, counts. Still one occurrence for
       * each source and each player in one damage event (a double striker's two steps are two events).
       */
      readonly anyDamage?: true;
      /** "5 or more damage" (Dragonborn Champion): the source dealt at least this much to the player in the one event; smaller amounts do not add up across events (the official ruling). */
      readonly atLeast?: number;
    }
  /**
   * "Whenever you're dealt damage" (CR 120.2, 120.3, 603.2, 603.2c, 603.2g; Sun Droplet): damage of any kind, from any source, that a player `who` names is dealt (`you`: the controller of
   * this ability; `opponent`: a player the controller does not control, CR 113.7a; `player`: any player), once for each source and each player it damages in one damage event.
   * Damage that is prevented entirely, or is 0, is not dealt and triggers nothing (CR 120.8, 603.2g). `triggerDamage` is the amount that source dealt to that player ("that many")
   * and `triggerPlayer` the player damaged.
   */
  | {
      readonly kind: 'dealtDamageToPlayer';
      readonly who: 'you' | 'opponent' | 'player';
    }
  /**
   * "Whenever damage that would be dealt to you is prevented" (Selfless Squire; CR 615.6, 120.2, 603.2c): damage of any kind, from any source, that would have been dealt to a player `who`
   * names (`you`: the controller of this ability; `opponent`: a player the controller does not control, CR 113.7a; `player`: any player) and that a prevention effect prevented, once for each
   * source and each player in one damage event, when at least 1 point was prevented. `triggerDamage` is the amount prevented ("that many") and `triggerPlayer` the player whose damage it was.
   * Damage that was not prevented, or that was redirected, is not this event (CR 614.9).
   */
  | {
      readonly kind: 'damageToPlayerPrevented';
      readonly who: 'you' | 'opponent' | 'player';
    }
  /**
   * "Whenever [a creature | this] is dealt damage" (CR 120.3, 603.2, D-133): once for each source that deals damage to
   * the permanent `what` names (a creature, a planeswalker or a battle), in the moment the damage is dealt, so it
   * triggers for damage that kills it, and not for damage that is entirely prevented (CR 603.2g). `combat: true` is
   * "is dealt combat damage". `triggerSubject` is the permanent that was damaged, `triggerDamage` the amount of that
   * source's damage and `triggerPlayer` the controller of the source that dealt it.
   * `noncombat: true` is "is dealt noncombat damage" (CR 120.2b: not combat damage); it does not go with `combat`.
   * `excess: true` is "is dealt excess damage" (CR 120.10, Fall of Cair Andros): it triggers only for damage that was more than lethal damage to the permanent as it was before that
   * damage (`damageDealt.excess`), and `triggerDamage` is then the excess amount ("that excess damage"), not the whole damage.
   */
  | {
      readonly kind: 'dealtDamage';
      readonly what: TriggerSubject;
      readonly combat?: true;
      readonly noncombat?: true;
      readonly excess?: true;
    }
  /**
   * "Whenever [this | a permanent] leaves the battlefield" (CR 603.6c, 603.10a, D-111): looks back in time,
   * so the permanent is read as it last was, and a permanent that leaves sees itself leave. `to` limits
   * where it went (`graveyard`, `exile`, `hand`, `library`, `command`); `dies` is the special case of a
   * creature put into a graveyard. A token leaves too, when it goes to another zone.
   */
  | {
      readonly kind: 'leavesBattlefield';
      readonly what: TriggerSubject;
      /**
       * One zone, or several ("dies or is put into exile from the battlefield" is `['graveyard', 'exile']`, D-135): the
       * trigger fires when the permanent went to any of them. A list has at least two zones.
       */
      readonly to?: Zone | readonly Zone[];
    }
  /**
   * "Whenever you sacrifice a permanent" (CR 701.21): `by` is who sacrificed it, `filter` limits
   * the permanent, as it was on the battlefield (CR 603.10a). No filter means any permanent.
   */
  | {
      readonly kind: 'permanentSacrificed';
      /** `opponent` ("Whenever an opponent sacrifices a nontoken permanent", CR 701.21, Nazgûl Battle-Mace): a player who is not the controller of this ability. */
      readonly by: 'you' | 'opponent' | 'any';
      readonly filter?: ObjectFilter;
      /** "Whenever you sacrifice another nontoken permanent during your turn" (Szarel, CR 603.2): only while the active player is the controller of this ability. */
      readonly duringTurn?: 'you';
    }
  /**
   * "Whenever this becomes tapped" (CR 603.2e): not when it enters tapped.
   * D-510 (CR 701.26a, 603.2c, 508.1f): "Whenever a creature an opponent controls becomes tapped, if it isn't being declared as an attacker" and "Whenever you tap an
   * untapped creature an opponent controls": one occurrence for each permanent that changes from untapped to tapped (a permanent already tapped is not tapped again, so
   * an effect that taps it triggers nothing). `by` limits who tapped it, relative to the controller of this ability: `you` (the controller of the effect or the player who paid
   * the cost, `GameEvent` `tapped`'s `by`), or `opponent`; left out, whoever and however it was tapped, a permanent that no player tapped included. `notAsAttacker` leaves out a
   * permanent tapped as it was declared as an attacker (CR 508.1f; the event's `attacker`): it is part of the trigger event, read as it happens, not an intervening "if". `batch`
   * ("Whenever you tap one or more untapped creatures your opponents control", CR 603.2c) makes the permanents tapped in one run of events one occurrence, however many
   * `what` names; `triggerSubject` is the first of them. A `by` of `you` and a `batch` need a `what` that is a filter, not `this` or `attached`.
   */
  | {
      readonly kind: 'becomesTapped';
      readonly what: TriggerSubject;
      readonly by?: 'you' | 'opponent';
      readonly notAsAttacker?: true;
      readonly batch?: true;
    }
  /**
   * "Whenever an Aura you control becomes attached to a creature you control" (Siona, Captain of the Pyleas; CR 701.3, 303.4f, 603.2, 603.10: no leaves-the-battlefield look back): once
   * each time an Aura or Equipment becomes attached to a permanent (the event `attached`: an Aura that enters attached to a permanent (CR 303.4f) and one that moves from another
   * permanent, but not an attach to the permanent it is attached to already, which is no event, CR 701.3b). `what` is the attachment and `to` the permanent it became attached to; both are
   * read as they are when the ability triggers (an Aura that became attached and made its host a non-creature, or an Aura now of another controller, is read as it is now), relative to the
   * controller of this ability ("you"), on the battlefield. A permanent that lost its abilities with the attach never had this one to trigger. `triggerSubject` is the attachment.
   */
  | {
      readonly kind: 'becomesAttached';
      readonly what: ObjectFilter;
      readonly to: ObjectFilter;
    }
  /**
   * "Whenever you scry" (CR 701.22, 603.2, D-513): once each time the player `who` names (relative to the controller of this ability) scries (the event `scried`: also a scry
   * of a library with no card, CR 701.22d; never "scry 0", CR 701.22b). `triggerDamage` is the number of cards looked at while scrying (the cards put back on top and on
   * the bottom, so at most the cards the library held), which `TargetSpec.upToTriggerAmount` and "that many" read.
   */
  | { readonly kind: 'scries'; readonly who: 'you' | 'opponent' | 'any' }
  /**
   * "Whenever you give a gift" (CR 702.174c, 603.2; Jolly Gerbils): once each time the player `who` names (relative to the controller of this ability) gives a gift: an instant
   * or sorcery spell they control whose gift cost was paid resolves, or the gift triggered ability of a permanent they control resolves (the event `giftGiven`). What the gift
   * became or whether the chosen player received it does not matter. `triggerPlayer` is the player who gave it.
   */
  | { readonly kind: 'givesGift'; readonly who: 'you' | 'opponent' | 'any' }
  /**
   * "Whenever you surveil" (CR 701.25, 603.2; Galadriel group 1): once each time the player `who` names (relative to the controller of this ability) surveils (the event `surveiled`:
   * also a surveil of a library with no card, CR 701.25d; never "surveil 0", CR 701.25c). "Whenever you scry or surveil" is two abilities with one body, as every "or" of events is.
   * `firstEachTurn` (Whispering Snitch: "Whenever you surveil for the first time each turn", CR 603.2): only the first surveil of that player in the turn (the turn log counts them); only with `who` "you".
   */
  | {
      readonly kind: 'surveils';
      readonly who: 'you' | 'opponent' | 'any';
      readonly firstEachTurn?: true;
    }
  /**
   * "Whenever you remove a time counter from this card while it's exiled" (Watcher of Hours, CR 122.1, 113.6b, 702.62a, 603.2): an ability of a card in exile, which the engine finds when the
   * owner of the card removes a counter of the kind `counter` from it there (today Suspend's upkeep ability removes a time counter, and says who removed it in the event `counterRemoved`; a
   * removal that does not say is not counted). It works from exile only and never on the battlefield (`rules/later-triggers.ts`); it has no subject, no target of its own and no intervening "if".
   */
  | { readonly kind: 'removesCounterWhileExiled'; readonly counter: string }
  /**
   * "Whenever a player mills one or more creature cards" (CR 701.17a, 603.2c, 701.17: Mill): once each time the player `who` names (relative to the controller of the ability) mills
   * cards (one `mill` instruction for one player is one event, however many cards) and at least one of the cards matches `filter` (read against the card in the graveyard, so no zone,
   * controller or owner; left out, any card). A library that is empty mills nothing and triggers nothing. `triggerPlayer` is the player who milled.
   */
  | {
      readonly kind: 'milled';
      readonly who: 'you' | 'opponent' | 'any';
      readonly filter?: ObjectFilter;
    }
  /**
   * "Whenever you roll a die's highest natural result" (CR 706.1a, 706.2, 603.2; Galadriel group 3): once each time the player `who` names (relative to the controller of
   * this ability) rolls a die and its natural result (the number on the top face before any modifier) is the greatest the die can show: its number of sides (a d4 rolls 4).
   * Every die of a roll counts apart. The roll that triggers it is the roll of `rollDie` (the event `dieRolled`).
   */
  | { readonly kind: 'rollsHighest'; readonly who: 'you' | 'opponent' | 'any' }
  /**
   * "Whenever you roll one or more dice" (CR 706.1, 706.6, 603.2; Vrondiss, Barbarian Class): once each time the player `who` names (relative to the controller of this ability)
   * rolls dice, however many: a roll of two dice is one occurrence (the event `diceRolled`), and a die ignored by a replacement of the roll (`rollDiceExtraIgnoreLowest`) was never
   * rolled and does not count. A roll-off is one roll for each player.
   */
  | { readonly kind: 'rollsDice'; readonly who: 'you' | 'opponent' | 'any' }
  /**
   * "Whenever you win a coin flip" (CR 705.2, 705.3, 603.2; Setzer, Wandering Gambler): once each time the player `who` names (relative to the controller of this ability) wins a coin
   * flip, which is the flip of a `coinFlip` whose call matched the result. A flip that nobody wins or loses (CR 705.2: an effect that only cares about heads or tails) is not run.
   */
  | { readonly kind: 'winsCoinFlip'; readonly who: 'you' | 'opponent' | 'any' }
  /**
   * "Whenever you win a clash" (CR 701.30d, 603.2; Marvo, Deep Operative): once each time the player `who` names (relative to the controller of this ability) wins a clash (the event
   * `clashWon`): the card they revealed had a greater mana value than every other card revealed.
   */
  | { readonly kind: 'winsClash'; readonly who: 'you' | 'opponent' | 'any' }
  /**
   * "Whenever players finish voting" (CR 701.38a, 603.2, Erestor of the Council, Model of Unity): once each time every player has voted in a vote (the event `votesRevealed`, for a vote of any
   * spell or ability and of any controller), after the spell or ability that made them vote has finished resolving. The votes are the record the ability reads (`eachOpponentWhoVoted`,
   * `perVote`, `votesReceived`): who voted for what, as the vote ended.
   */
  | { readonly kind: 'votingFinished' }
  /**
   * "Whenever this artifact becomes untapped" (CR 701.26a, 603.2e, D-206): a permanent that untaps, in the untap step or by an effect. A permanent that a
   * stun counter keeps tapped (CR 122.1d) does not untap, so it triggers nothing; a permanent that enters untapped does not "become" untapped.
   */
  | { readonly kind: 'becomesUntapped'; readonly what: TriggerSubject }
  /**
   * "When this creature becomes monstrous" (CR 701.37a, 701.37b, 603.2): a permanent that becomes monstrous by the monstrosity action (the event `becameMonstrous`); it triggers
   * once each time, and a permanent that is monstrous already does nothing when told to become monstrous, so it triggers nothing.
   */
  | { readonly kind: 'becomesMonstrous'; readonly what: TriggerSubject }
  /**
   * "Whenever the final chapter ability of a Saga you control resolves" (Narci, Fable Singer; CR 714.2, 714.2d, 603.2): a chapter ability that is the one with the greatest chapter number its
   * Saga has (CR 714.2d) finished resolving (the event `chapterAbilityResolved`; one that was countered or had all its targets illegal did not resolve). `what` is
   * the Saga, read as it is on the battlefield then, and is what `triggerSubject` names ("that Saga's mana value"); a Saga that has left the battlefield triggers nothing.
   */
  | { readonly kind: 'finalChapterResolves'; readonly what: TriggerSubject }
  /**
   * "Whenever a creature you control explores", "... explores a land card", "... explores a nonland card" (CR 701.44a, 603.2): a permanent explored (the event `explored`), once for
   * each time it explores. It triggers also when the permanent has left the battlefield before the effect told it to explore (it is read as it was). `revealed`: only when the card
   * revealed was a land card (`land`) or a nonland card (`nonland`; no card revealed counts as nonland, since the permanent gets the counter). `triggerSubject` is the exploring permanent.
   */
  | {
      readonly kind: 'explores';
      readonly what: TriggerSubject;
      readonly revealed?: 'land' | 'nonland';
    }
  /**
   * "Whenever a permanent you control is turned face up", "When this creature is turned face up", "Whenever you turn a permanent face up" (CR 701.40b, 708.8, 603.2, 116.2b): a face-down
   * permanent that is turned face up (the special action, the event `turnedFaceUp`). It is the same object afterwards (CR 708.8), so `what` is read as the permanent is now, face up, with
   * the abilities it has face up: "When this creature is turned face up" is the ability of the permanent itself, which has it once it is up. It does not trigger for a face-down permanent that
   * leaves the battlefield, and nothing that has to do with entering the battlefield triggers (CR 708.8). `by` `you` ("Whenever you turn a permanent face up"): the player who turned it
   * face up is the controller of this ability (the player who took the special action); left out, whoever did. `triggerSubject` is the permanent; "it" in the effect names it.
   */
  | { readonly kind: 'turnedFaceUp'; readonly what: TriggerSubject; readonly by?: 'you' }
  /**
   * "Whenever you discard a card" (CR 701.9a, 603.2, D-206): once for each card the player `who` names (relative to the controller of the ability)
   * discards, however it came to be (an effect, a cost, the cleanup step). `triggerSubject` is the card in the graveyard it became (or in exile,
   * for madness), so "you may exile that card from your graveyard" can name it; `triggerPlayer` is the player who discarded it. A card that is
   * cycled is discarded to pay the cost of its cycling ability (CR 702.29a), so this also is "Whenever you cycle or discard a card", which
   * triggers once for a cycled card (CR 702.29d). `another` (D-374, "another card"): not the card with this ability itself.
   * for madness), so "you may exile that card from your graveyard" can name it; `triggerPlayer` is the player who discarded it. `filter` (D-383, "whenever you discard
   * a creature card"): the card must match it, read against the card where it went (the graveyard, or exile for madness; so the filter has no zone, controller or owner).
   */
  | {
      readonly kind: 'discarded';
      readonly who: 'you' | 'opponent' | 'any';
      readonly another?: boolean;
      readonly filter?: ObjectFilter;
      /**
       * "Whenever you discard one or more nonland cards" (CR 603.2c, 701.9a, Lorehold group 1): a batch trigger. The cards discarded in one run of events (a `discard` of two
       * cards, the cleanup step, a cost) that `who`, `another` and `filter` name are one occurrence: the ability triggers once however many. `triggerSubject` is the first of the
       * cards and `triggerCards` all of them (as the objects they became in the graveyard, or in exile for madness), so "you may exile one of them" can choose among them.
       */
      readonly batch?: true;
    }
  /**
   * "Whenever one or more other creatures and/or artifacts you control die" (CR 603.10a, 603.2c, 700.4, D-206): a batch trigger. The permanents that
   * die in one event (a state-based action, a destroy effect, combat damage) are one occurrence: the ability triggers once however many `what` names
   * died together, each as it was on the battlefield (the controller of this ability is "you" in the filter). It looks back in time, so a permanent
   * that dies with the others is seen. `triggerSubject` is the first of them.
   */
  | { readonly kind: 'diesBatch'; readonly what: ObjectFilter }
  /**
   * "Whenever one or more cards leave your graveyard" (CR 400.7, 603.2c, D-229): a batch trigger. The cards that leave the graveyard of the controller of
   * this ability for any other zone in one run of events (a spell that returns two of them, a cost that exiles them) are one occurrence: the ability
   * triggers once however many left. A card that goes from a graveyard to a graveyard (its owner's, the same) does not leave it. `triggerSubject` is none;
   * the cards are what `triggerCards` names (Spirit of Resilience, "from among those cards"). Only the graveyard of the controller (`who: 'you'`).
   */
  | {
      readonly kind: 'leftGraveyard';
      readonly who: 'you';
      /**
       * "Whenever one or more creature cards leave your graveyard" (CR 400.7, 603.2c): only the cards this filter names, read as they were in the graveyard
       * (`types` or `notTypes`, no zone, controller or owner). Left out, any card.
       */
      readonly filter?: ObjectFilter;
      /**
       * "Whenever a creature card leaves your graveyard" (CR 603.2, 400.7): not a batch, the ability triggers once for each card that leaves, even when several leave
       * together. `triggerCards` is then that card.
       */
      readonly each?: true;
      /** "Whenever a card leaves your graveyard during your turn" (issue 102, Kishla Skimmer, CR 603.2): only while the controller of this ability is the active player. */
      readonly duringTurn?: 'you';
    }
  /**
   * "Whenever a land card is put into your graveyard from anywhere" and "Whenever one or more land cards are put into your graveyard from anywhere for the first time each
   * turn" (CR 603.2, 603.2c, 400.7, 404.1): a card put into the graveyard of the player `who` names (`you`: the controller of this ability, who owns the card, CR 404.1) from
   * `from` (`anywhere`, or only the player's `library`: "from your library"). A token is not a card and never counts. The permanent with this ability must be on the battlefield
   * as the card is put there (it does not look back in time). `filter` describes the card as it is in the graveyard (`types` or `notTypes` only, no zone, controller or
   * owner). Without `batch` the ability triggers once for each card, and `triggerSubject` is that card; with `batch` the cards put into a graveyard in one run of events are one
   * occurrence, however many. `firstTimeEachTurn` (batch only): only when no card the filter names was put into the player's graveyard earlier this turn.
   */
  | {
      readonly kind: 'putIntoGraveyard';
      /**
       * `you`: the graveyard of the controller of this ability. `any` ("a creature card is put into a graveyard from anywhere other than the battlefield", CR 603.2,
       * 404.1): the graveyard of any player; not with `firstTimeEachTurn`. `opponent` ("a card is put into an opponent's graveyard from anywhere", CR 404.1): the graveyard of
       * a player other than the controller (any of them, with several opponents); not with `firstTimeEachTurn`, `batch` or `self`.
       */
      readonly who: 'you' | 'any' | 'opponent';
      /** `notBattlefield` (CR 700.4): any zone but the battlefield, so a permanent that dies is not counted. */
      /**
       * `handOrLibrary` (CR 603.2, 404.1, Desert Warfare): "from your hand or library": a card put into the graveyard from the hand (discarded) or from the library (milled), and from
       * no other zone (a permanent that dies or is sacrificed comes from the battlefield, a spell from the stack). Not with `self`.
       */
      readonly from: 'anywhere' | 'library' | 'notBattlefield' | 'handOrLibrary';
      readonly filter?: ObjectFilter;
      readonly batch?: true;
      readonly firstTimeEachTurn?: true;
      /**
       * "When ~ is put into a graveyard from anywhere" (CR 603.2, 603.6c, 603.10a, 404.1): the card with this ability is the card put into the graveyard, wherever it came from
       * (the battlefield, a hand, a library, the stack, exile); the ability is found on the card in the graveyard it became (the source of the ability is that object, so `this`
       * names it), whether or not the ability works from the graveyard. Only with `who` `any` and `from` `anywhere`, without `filter`, `batch` or `firstTimeEachTurn`.
       */
      readonly self?: true;
    }
  /**
   * "When you unlock this door" (CR 709.5h, 709.5f, 709.5e): a half of a Room, the one whose rules text has this ability (`door: 'this'`), is given its unlocked designation by `who`
   * ("you": the controller of the ability), whether as the permanent enters because that half was cast (CR 709.5d), by the special action (CR 709.5e) or by an effect (CR 709.5f).
   * The ability is the half's own: unlocking the other half does not trigger it. `triggerSubject` is the Room.
   */
  | { readonly kind: 'doorUnlocked'; readonly who: 'you'; readonly door: 'this' }
  /**
   * "Whenever you fully unlock a Room" (CR 709.5i, 709.5h; Fear of Sleep Paralysis): the player `who` ("you": the controller of the ability) gave a Room (a permanent with a shared type
   * line) the unlocked designation it lacked, so that it now has both: when one door was already unlocked, or when both become unlocked at once. Any Room, not only the permanent with the
   * ability. `triggerSubject` is the Room.
   */
  | { readonly kind: 'roomFullyUnlocked'; readonly who: 'you' }
  /**
   * "When this creature exploits a creature" (CR 702.110b, Exploit; the rules text was not available to check the number): the creature with this ability, whose exploit ability
   * resolved and whose controller sacrificed a creature (itself or another) as it did. The trigger of the creature itself only. `triggerSubject` is the creature. It triggers also when the
   * creature sacrificed itself (it is looked at as it was on the battlefield, CR 603.10a).
   */
  | { readonly kind: 'exploits' }
  /**
   * "Whenever one or more cards are put into exile from your library and/or your graveyard" (CR 603.2c, 400.7, D-229): a batch trigger on the cards of the
   * controller of this ability that are put into exile from their library or from their graveyard in one run of events. Once, however many. A card put
   * into exile from a hand, the battlefield, the stack or an opponent's zones is not counted.
   */
  | { readonly kind: 'exiledFromLibraryOrGraveyard'; readonly who: 'you' }
  /**
   * "Whenever one or more artifact creatures you control deal combat damage to a player" (CR 510.2, 603.2c, D-139): a batch trigger. All
   * combat damage in a step is dealt at once, and the ability triggers once for each player damaged in it, however many of the sources
   * `what` names damaged that player (`atLeast` is the fewest sources: "two or more creatures ..."; one when left out). The sources are
   * read as they are as the damage is dealt, the controller of this ability being "you" in the filter; damage that is entirely
   * prevented does not count (CR 603.2g). `to` is `player` (any player) or `opponent`; `triggerPlayer` is the player damaged and `triggerDamage` (issue 103, "that damage")
   * all the combat damage those sources dealt to that player in the event. The
   * damage of a first strike step and of the regular step are different events: each can trigger it.
   * `opponents` (issue 508, Mindblade Render, "whenever your opponents are dealt combat damage, if any of that damage was dealt by a Warrior"): once for the whole event if any opponent
   * of the controller was dealt combat damage by sources `what` names, however many opponents, sources or points of damage (the official ruling of that card); `triggerDamage` is all of it
   * and there is no `triggerPlayer`, as with `damageBatch` to `opponents`. The sources may be any player's, so `what` carries no controller.
   */
  | {
      readonly kind: 'combatDamageBatch';
      readonly what: ObjectFilter;
      /** `you`: only the controller of this ability ("deal combat damage to you", Tamiyo, Upriser Crowned); the others as above. */
      readonly to: 'player' | 'opponent' | 'opponents' | 'you';
      readonly atLeast?: number;
      /**
       * "... while you're the monarch" (CR 725.2, 603.2: part of the event): the controller of this ability was the monarch as the damage was dealt, before the damage moved the
       * designation to the player who dealt it. Read from the `monarchChanged` event of the same damage, or the monarch now when there is none.
       */
      readonly whileMonarch?: true;
    }
  /**
   * "Whenever one or more Pirates you control deal damage to a player | to your opponents" (CR 120.2, 603.2c, 120.8, 603.2g; Francisco, Malcolm): a batch trigger on damage of any
   * kind (combat or not, CR 120.2a, 120.2b) that a group of sources `what` names (read as they are, or as they last were, the controller of this ability being "you" in the filter)
   * deals to players in one run of events (all the damage of one step, or of one spell or ability). Damage that is 0 or entirely prevented is not dealt and does not count. `to` is
   * `player`: once for each player damaged (`triggerPlayer` is that player, "that player"), the combat batch's way; or `opponents`: once for the whole run if any opponent of the
   * controller was damaged, and `triggerDamagedPlayerCount` is how many opponents were ("for each opponent dealt damage"). `atLeast` is the fewest sources (one when left out).
   */
  | {
      readonly kind: 'damageBatch';
      readonly what: ObjectFilter;
      readonly to: 'player' | 'opponents';
      readonly atLeast?: number;
    }
  /**
   * "Whenever you tap a permanent for {C}, add an additional {C}" (CR 605.1b, 605.4, D-139): a triggered mana ability. It triggers as a
   * mana ability of a permanent that `what` matches is activated with {T} in its cost (CR 106.12: tapping a permanent for mana) by the
   * controller of this ability (`by` is `you`: the added mana is its controller's), and, with `mana`, only when that ability made mana of that
   * type. Its effect is `addMana` of fixed mana, or of `anyColor` (one mana of any color, which the player names as the mana ability is activated: `extraColors` of the
   * action, CR 106.1b, 605.3b), and nothing else (no target, no "may", no intervening "if"), and it does not
   * use the stack: it resolves as soon as the mana ability that triggered it has, and the mana is added to the same pool (CR 605.4a).
   * The planner that pays costs counts the mana as made by the source, so it never taps more than it must.
   */
  | {
      readonly kind: 'tappedForMana';
      readonly what: ObjectFilter;
      /**
       * `you`: the permanent is tapped by the controller of this ability. `tapper` (CR 106.12, 605.1b, 303.4): whoever taps it, and the mana is theirs ("Whenever enchanted land is tapped for
       * mana, its controller adds an additional one mana of any color": an Aura's controller need not control the land, and only the player who controls the land can tap it).
       */
      readonly by: 'you' | 'tapper';
      readonly mana?: ManaColor;
      /**
       * "Whenever you tap a land for mana while you're the monarch, add an additional one mana of any color" (CR 725.2, 605.1b): only while the controller of this ability is the monarch, read as the
       * mana ability is activated. Only with `by: 'you'`.
       */
      readonly whileMonarch?: true;
    }
  /**
   * "Whenever an opponent taps an artifact for mana" (CR 106.12, 603.2, D-189): once each time a player `who` names (relative to the controller of this
   * ability) activates a mana ability with {T} in its cost of a permanent `what` matches, as that permanent was when it was tapped (a Treasure that is
   * sacrificed as part of the same ability is still the artifact that was tapped for mana). The trigger is an ordinary triggered ability that uses
   * the stack, not a triggered mana ability (CR 605.1b: this one adds no mana; `tappedForMana` is the other); it goes on the stack the next time a
   * player would receive priority (CR 603.3), after the spell or ability whose mana was being paid for, and it does not depend on what the mana was
   * for. Whoever's mana ability it was, `triggerPlayer` is the player who tapped the permanent and `triggerSubject` the permanent.
   */
  | {
      readonly kind: 'tapsForMana';
      readonly who: 'you' | 'opponent' | 'any';
      readonly what: ObjectFilter;
    }
  /**
   * "When there are four or more page counters on this artifact" (CR 603.8, D-139): a state trigger. It triggers when `condition` holds
   * for the controller of the permanent, with the permanent as the source, as the game state is looked at after any change; and it
   * triggers only once each time the condition becomes true: not again until the ability has resolved, been countered or otherwise left
   * the stack (if the condition still holds then, it triggers again). It is the ability of a permanent on the battlefield. The
   * condition is a plain one (it needs no target, trigger subject or earlier instruction): a count of the counters on this
   * permanent (`amountIs` with `countersOn` of `this`), of permanents, a life total, ...
   */
  | { readonly kind: 'state'; readonly condition: Condition }
  /**
   * "Whenever you gain life", "whenever you gain life for the first time each turn", "whenever an opponent gains life" (CR 119.9, D-149):
   * once for each life gain event of the player `who` names (relative to the controller of this ability), after any replacement of the
   * amount; a gain of 0 life is no event and triggers nothing. `firstEachTurn` limits it to the first gain of that player in the turn
   * (CR 603.2: the trigger "for the first time each turn" is one that counts the player's gains, not this ability's resolutions).
   * `triggerPlayer` is the player who gained the life.
   */
  | {
      readonly kind: 'lifeGained';
      readonly who: 'you' | 'opponent' | 'any';
      readonly firstEachTurn?: true;
    }
  /**
   * "Whenever you investigate for the first time each turn" (CR 701.16a, 603.2, issue 128, Erdwal Illuminator): once for each time the player `who` names (relative to the controller of this
   * ability) investigates, the keyword action of a `createToken` with `investigate`; "investigate twice" is two investigations. `firstEachTurn` limits it to the first investigation of that
   * player in the turn (CR 603.2: the trigger counts the player's investigations, not this ability's resolutions). `triggerPlayer` is the player who investigated.
   */
  | {
      readonly kind: 'investigated';
      readonly who: 'you' | 'opponent' | 'any';
      readonly firstEachTurn?: true;
    }
  /**
   * "Whenever you lose life", "whenever you lose life for the first time each turn", "whenever an opponent loses life" (CR 119.3, 119.9, CR 603.2): once for each event in which
   * the player `who` names (relative to the controller of this ability) loses life (damage, a life-loss effect, life paid: every reduction of a life total). A loss of 0 life is no
   * event. `firstEachTurn` limits it to the first such event of that player in the turn (CR 603.2: the trigger counts the player's losses, not this ability's resolutions).
   * `triggerPlayer` is the player who lost the life.
   */
  | {
      readonly kind: 'lifeLost';
      readonly who: 'you' | 'opponent' | 'any';
      readonly firstEachTurn?: true;
      /**
       * "Whenever an opponent loses life for the first time during each of their turns" (Valgavoth, Harrower of Souls; CR 119.3, 603.2): only a loss that happens during a turn of the
       * player who loses the life, and with `firstEachTurn` the first loss of that player in that turn. Not with `batch`.
       */
      readonly duringTheirTurn?: true;
      /**
       * "Whenever one or more opponents lose life" (CR 603.2c, 119.3): one trigger for the whole run of events in which any player `who` names lost life, however many players
       * lost it and however many times, not one for each player. `triggerPlayer` is the first of them. Not with `firstEachTurn`, and not with `who` "you" (one player is one event).
       */
      readonly batch?: true;
    }
  /**
   * "Whenever you put one or more +1/+1 counters on this creature" (CR 122.6, 122.6a, D-149): once each time counters are put on a
   * permanent `what` names by the player `by` says ("you": the controller of this ability; `any`: whoever). `counter` limits the kind (as
   * the engine writes it, "+1/+1"); left out, any kind. Counters put by the permanent's own entering ("enters with") are put by its
   * controller (CR 122.6a). One event for one instance of putting, however many counters.
   */
  | {
      readonly kind: 'countersAdded';
      readonly what: TriggerSubject;
      readonly counter?: string;
      /** `opponent` (Bold Plagiarist, CR 122.6): a player other than the controller of this ability put them. */
      readonly by: 'you' | 'opponent' | 'any';
      /**
       * "Whenever an opponent puts one or more counters on a creature they control" (Bold Plagiarist, CR 122.6, 109.4): only when the player who put the counters controls the
       * permanent they were put on. Needs `by` "opponent".
       */
      readonly byControls?: true;
      /**
       * "When the twelfth hour counter is put on this artifact" (Midnight Clock, issue 121, CR 122.6, 603.2): only the instance of putting that makes the number of `counter` counters on
       * the permanent reach this number or go past it (from fewer than `reaches` to `reaches` or more). Needs `counter`; a whole number of 2 or more.
       */
      readonly reaches?: number;
      /**
       * "Whenever a -1/-1 counter is put on a creature" (Flourishing Defenses, CR 122.6, 603.2): the singular wording triggers once for each counter, not once for the instance of putting, so
       * an instance that puts three counters triggers it three times. Not with `reaches`.
       */
      readonly each?: true;
    }
  /**
   * "When the last time counter is removed from this permanent" (CR 702.63a, Vanishing, 603.2): once each time an instance of removing counters takes the last counter of kind `counter` off
   * the permanent the ability belongs to (it had some, and has none now). The ability of the keyword that has it (`rules/derive-keywords.ts`); a permanent that left the battlefield has no ability to trigger.
   */
  | {
      readonly kind: 'lastCounterRemoved';
      readonly what: { readonly kind: 'this' };
      readonly counter: string;
    }
  /**
   * "Whenever you attack" (`atLeast` 1, D-187), "Whenever you attack with two or more creatures", "whenever another player attacks with two or more creatures" (CR 508.1, 603.2, D-149):
   * once when a player declares attackers and at least `atLeast` of the creatures declared match `what` (all of them when it is left
   * out). `who` is the attacking player, relative to the controller of this ability: `you` or `opponent` ("another player"). The creatures
   * are read as they are as they are declared. `triggerPlayer` is the attacking player, and the `attackersAttackedYou` condition reads whom
   * they attacked.
   */
  | {
      readonly kind: 'attackBatch';
      /** `any` (D-218): "Whenever one or more creatures attack": whoever declares them. */
      readonly who: 'you' | 'opponent' | 'any';
      readonly atLeast: number;
      readonly what?: ObjectFilter;
      /**
       * "Whenever enchanted player is attacked" (issue 160, D-629, CR 303.4m, 508.1b): only when at least one creature of the declaration was declared as attacking the player this
       * Aura enchants (as a player: an attack on their planeswalker or battle is not an attack on them). The ability must be an Aura's that enchants a player (`validateCard`);
       * it triggers once for the declaration, however many creatures attack. `triggerPlayer` is the attacking player.
       */
      readonly attackedEnchantedPlayer?: true;
      /**
       * "When you attack enchanted opponent or a planeswalker they control" (Tenuous Truce, CR 303.4m, 508.1b, 508.6, 603.2c): only when at least one creature of the declaration was
       * declared as attacking the player this Aura enchants or a planeswalker that player controls (a battle is neither); once for the declaration, however many creatures attack.
       * Only in an Aura that enchants a player (`validateCard`). Not with `attackedEnchantedPlayer`, `attackedYou`, `attackedYouOrPlaneswalkers` or `eachAttackedPlayer`.
       */
      readonly attackedEnchantedPlayerOrPlaneswalkers?: true;
      /**
       * "When they attack you" after "enchanted opponent" (Tenuous Truce, CR 303.4m, 508.1, 603.2): only a declaration of attackers by the player this Aura enchants. Only with `who`
       * `any`, in an Aura that enchants a player (`validateCard`).
       */
      readonly byEnchantedPlayer?: true;
      /**
       * "Whenever an opponent attacks you" (CR 508.1b, 603.2; Lulu, Stern Guardian): only when at least one creature of the declaration was declared as attacking the controller of this
       * ability as a player (an attack on their planeswalker or battle is not an attack on them); it triggers once for the declaration, however many creatures attack. `triggerPlayer` is the
       * attacking player.
       */
      readonly attackedYou?: true;
      /**
       * "Whenever an opponent attacks you and/or one or more planeswalkers you control" (Cunning Rhetoric, CR 508.1b, 508.6, 603.2c): only when at least one creature of the declaration was
       * declared as attacking the controller of this ability as a player or a planeswalker they control (an attack on a battle is neither); it triggers once for the declaration, however
       * many creatures attack. `triggerPlayer` is the attacking player. Not with `attackedYou`, `attackedEnchantedPlayer`, `attackedInitiativeHolder` or `eachAttackedPlayer`.
       */
      readonly attackedYouOrPlaneswalkers?: true;
      /**
       * "Whenever you attack the player who has the initiative" (Loot Dispute, CR 726.1, 508.1b, 603.2c): only when at least one creature of the declaration was declared as attacking
       * the player who has the initiative as a player (an attack on their planeswalker or battle is not an attack on them); it triggers once for the declaration, however many
       * creatures attack. Not with `attackedYou`, `attackedEnchantedPlayer` or `eachAttackedPlayer`.
       */
      readonly attackedInitiativeHolder?: true;
      /**
       * "Whenever an opponent attacks another one of your opponents" (Karazikar, the Eye Tyrant, CR 508.1b, 508.6, 603.2c): only when at least one creature of the declaration was
       * declared as attacking, as a player, an opponent of the controller of this ability who is not the attacking player (an attack on the controller, on a planeswalker or on a battle
       * does not count); it triggers once for the declaration, however many creatures attack. `triggerPlayer` is the attacking player. Only with `who` `opponent`; not with `attackedYou`,
       * `attackedEnchantedPlayer`, `attackedInitiativeHolder`, `eachAttackedPlayer` or `eachAttackedOpponent`.
       */
      readonly attackedOtherOpponent?: true;
      /**
       * "Whenever one or more Demons you control attack a player" (CR 508.1b, 508.6, 603.2c, Demonic Covenant): one occurrence for each player the declaration attacks (as a player: an
       * attack on a planeswalker or a battle is not an attack on its controller or protector), counting only the creatures declared as attacking that player: the ability triggers once for
       * each player attacked with `atLeast` or more creatures `what` names, whoever declares them. `triggerAttacked` is that player alone. Not with `attackedEnchantedPlayer`.
       */
      readonly eachAttackedPlayer?: true;
      /**
       * "Whenever one or more Dragons you control attack an opponent" (Firkraag, CR 508.1b, 508.6, 603.2c): as `eachAttackedPlayer`, but only for the players who are opponents of the
       * controller of this ability, and `triggerPlayer` ("that player") is the opponent attacked, not the attacking player (`triggerAttackedPlayer` is the same player). Only with `who` `you`;
       * not with `eachAttackedPlayer`, `attackedEnchantedPlayer` or `attackingYourOpponents`.
       */
      readonly eachAttackedOpponent?: true;
      /**
       * "Whenever ~ and at least two other creatures attack" (Frontline Medic, CR 508.1, 603.2c): the permanent with the ability must itself be one of the creatures the declaration
       * holds that match `what`, and `atLeast` counts it (so "and at least two other creatures" is `atLeast` 3). Only with `who` `you`: the creature is the controller's own attacker.
       */
      readonly includesSource?: true;
      /**
       * "Whenever one or more creatures attack one of your opponents or a planeswalker they control" (Frontier Warmonger, CR 508.1b, 506.3, 603.2c): only the creatures declared as
       * attacking an opponent of the controller of this ability as a player, or a planeswalker an opponent controls, are counted (a creature attacking the controller, a planeswalker
       * of the controller or a battle is not), whoever declares them. `triggerAttackers` is then those creatures alone ("those creatures"). Not with `eachAttackedPlayer` or
       * `attackedEnchantedPlayer`.
       */
      readonly attackingYourOpponents?: true;
      /**
       * "Whenever you attack with creatures with total power 6 or greater" (Ugin's Mastery, CR 508.1, 208.1, 603.2c): only when the creatures counted (`what`, as `atLeast` counts them) have this
       * much power together as they are declared (a whole number of 1 or more); once for the declaration.
       */
      readonly totalPowerAtLeast?: number;
    }
  /**
   * "Whenever one or more creatures an opponent controls attack you and aren't blocked" (CR 509.1h, 603.2, 508.1b): once for each player `who` names (relative to the controller
   * of this ability: only `opponent`) who controls at least one attacking creature that attacks the controller of this ability as a player (an attack on a planeswalker or a battle
   * is not an attack on them) and that no creature was declared to block, as the declare blockers step's blockers are declared (also when nobody can block, or the defending
   * player declares none). The creatures are read after the blockers are declared. `triggerPlayer` is the player who controls those creatures ("that player").
   */
  | { readonly kind: 'unblockedAttackBatch'; readonly who: 'opponent' }
  /**
   * "Whenever a player attacks one of your opponents" (CR 508.1, 508.6, 603.2c, D-648): once for each player the declaration attacks (an attack on a planeswalker or a battle is not an
   * attack on its controller or protector, CR 508.6) who is not the controller of this ability, whoever declares the attackers and however many creatures attack that player.
   * `triggerPlayer` is the attacking player ("that attacking player") and `triggerAttackedPlayer` the player attacked ("that opponent").
   */
  | { readonly kind: 'playerAttacksOpponent' }
  /**
   * "Whenever [this permanent] becomes the target of a spell or ability [an opponent controls]"
   * (CR 603.2, 702.21a Ward): `what` is the permanent targeted, `by` whose spell or ability it is
   * (relative to the controller of this ability). The triggering spell or ability is the trigger's
   * subject (`triggerSubject`). It triggers once for each spell or ability that targets it, when
   * the targets are chosen (CR 601.2c), and goes on the stack above that spell or ability.
   */
  | {
      readonly kind: 'becomesTarget';
      readonly what: TriggerSubject;
      readonly by: 'you' | 'opponent' | 'any';
      /**
       * "Whenever this creature becomes the target of a spell" (D-177, CR 603.2, 601.2c): only a spell (a card cast, or a copy of a spell) triggers
       * it, not an ability. Left out: a spell or an ability.
       */
      readonly spellOnly?: true;
      /**
       * "Whenever one or more creatures you control become the target of an activated ability" (Professor Hojo, CR 603.2, 602.2, 601.2c): only an activated ability triggers it (a
       * loyalty ability is one), not a spell or a triggered ability. Not with `spellOnly`.
       */
      readonly activatedOnly?: true;
      /**
       * "One or more" (CR 603.2c): the ability triggers once for the spell or ability that chose the targets, however many of the permanents `what` names it targets, not once for each of them.
       */
      readonly batch?: true;
    }
  /**
   * A chapter ability of a Saga (CR 714.2): "I", "II", "I, II" and so on. `from` and `to` are the
   * chapter numbers it covers, inclusive ("I, II" is `from: 1, to: 2`; "III" alone is 3 and 3).
   * "{rN}-[Effect]" triggers when lore counters are put on the Saga and their number was less than
   * N and became at least N (CR 714.2b); a range triggers once for each chapter reached (CR 714.2c).
   * Only a Saga (layout `saga`, subtype Saga) has chapter abilities.
   */
  | { readonly kind: 'chapter'; readonly from: number; readonly to: number };

// ---- Restrictions and requirements (CR 101.2, 508.1d, 509.1b, 502.3, 701.6)

/**
 * Something an object can't do, or must do, as the rules read it (D-094):
 * - `cantBlock`: it can't block (CR 509.1b);
 * - `cantAttack`: it can't attack (CR 508.1a, D-145);
 * - `cantBeBlocked`: it can't be blocked (CR 509.1b, an evasion restriction);
 * - `canBlockOnlyFlying`: it can block only creatures with flying (CR 509.1b, D-648: "This creature can block only creatures with flying"; flying, not reach: a creature with reach
 *   that does not fly is not one it can block);
 * - `cantBeBlockedExceptByHaste`: it can't be blocked except by creatures with haste (CR 509.1b, issue 81, Gingerbrute: "{1}: This token can't be blocked this turn except by creatures with
 *   haste"; the blocker's haste is read as the blockers are declared);
 * - `cantAttackPlayersAlreadyAttacked`: it can't be declared attacking a player it has already attacked this turn (CR 508.1a, 508.6: "~ can't attack a player it has already attacked this turn",
 *   read from `turnLog.attackedPlayers`; an attack on a planeswalker or a battle is not an attack on a player);
 * - `canAttackAsThoughNoDefender`: it can attack as though it didn't have defender (CR 609.4, 702.3b, 508.1a: "Creatures you control can attack as though they didn't have defender"; a permission,
 *   read where attackers are declared: only the defender keyword is set aside, haste and the rest of the rules about attacking still apply);
 * - `canAttackAsThoughNoDefenderVsLastTurnAttackers`: the same, but only against players who attacked its controller during their last turn (CR 609.4, 702.3b, 508.1a: "~ can attack players who
 *   attacked you during their last turn as though it didn't have defender", `GameState.attackedLastTurn`); "you" is the controller of the creature;
 * - `mayAssignDamageAsUnblocked`: its controller may have it assign its combat damage as though it weren't blocked (CR 510.1b, 510.1c; "For each creature you control with no abilities, you may
 *   have that creature assign its combat damage as though it weren't blocked", Ruxa, Patient Professor): a blocked attacker with it gets a choice as damage is assigned, just before it deals
 *   its damage: its damage all goes to the blockers by the usual rules, or all to what it attacks (no split, no matter how many creatures block it);
 * - `assignsDamageByToughness`: it assigns combat damage equal to its toughness rather than its power (CR 510.1a, 609.4: "Each creature you control assigns combat damage equal to its toughness
 *   rather than its power"); it changes only the amount assigned, never the creature's power, so every other rule reads the real values;
 * - `cantBeBlockedExceptByThreeOrMore`: it can't be blocked except by three or more creatures (CR 509.1b, the way menace, CR 702.111b, asks two: a lone blocker, or two, is not a legal block;
 *   with `cantBeBlockedByMoreThanOne` nothing can block it);
 * - `cantBeBlockedByMoreThanOne`: no more than one creature can block it (D-133, CR 509.1b: "can't be blocked by more than
 *   one creature"; with menace nothing can block it, CR 702.111b);
 * - `attacksEachCombat`: it attacks each combat if able (CR 508.1d, a requirement);
 * - `mustBeBlocked`: it must be blocked if able (CR 509.1c, a requirement on the defending player, D-206);
 * - `mustBlock`: it must block this turn if able (CR 509.1b, a requirement on its controller);
 * - `doesntUntap`: it doesn't untap during its controller's untap step (CR 502.3);
 * - `cantBeCountered`: a spell that can't be countered (CR 101.2, 701.6, 113.6g);
 * - `cantActivateAbilities`: its activated abilities, mana abilities and loyalty abilities included, can't be activated (CR 602.5, 605.1a; Galadriel group 3:
 *   "Its activated abilities can't be activated this turn"). Only an effect gives it (`restrict`, until end of turn).
 * An object gets one from a static ability (`StaticEffect` `restriction`, which "loses all abilities"
 * removes) or from a continuous effect (`restrict`, which it does not, CR 613.11).
 */
export type Restriction =
  | 'cantBlock'
  | 'cantAttack'
  | 'cantBeBlocked'
  | 'cantBeBlockedExceptByHaste'
  | 'cantBeBlockedExceptByThreeOrMore'
  | 'cantAttackPlayersAlreadyAttacked'
  | 'canBlockOnlyFlying'
  | 'canAttackAsThoughNoDefender'
  | 'canAttackAsThoughNoDefenderVsLastTurnAttackers'
  | 'assignsDamageByToughness'
  | 'mayAssignDamageAsUnblocked'
  | 'cantBeBlockedByMoreThanOne'
  | 'mustBeBlocked'
  | 'mustBlock'
  | 'attacksEachCombat'
  | 'doesntUntap'
  | 'cantBeCountered'
  | 'cantActivateAbilities';

// ---- Keywords (CR 702). Parameters where the keyword takes them.

/**
 * The condition of a Companion ability (CR 702.139a), a closed set: a card is read as a companion only when its condition is one of these. Each member is the condition of a real
 * card's wording; the other companions are added with their own Oracle text, never from memory.
 * - `noRepeatedManaSymbol`: "No card in your starting deck has more than one of the same mana symbol in its mana cost." The symbols are compared exactly as printed, so {X}{X} and {R/G}{R/G} count as repeats.
 */
export type CompanionCondition = { readonly kind: 'noRepeatedManaSymbol' };

export type Keyword =
  | { readonly kind: 'flying' }
  | { readonly kind: 'firstStrike' }
  | { readonly kind: 'doubleStrike' }
  | { readonly kind: 'deathtouch' }
  | { readonly kind: 'defender' }
  | { readonly kind: 'haste' }
  | { readonly kind: 'hexproof' }
  | { readonly kind: 'shroud' }
  | { readonly kind: 'indestructible' }
  | { readonly kind: 'lifelink' }
  | { readonly kind: 'menace' }
  | { readonly kind: 'reach' }
  | { readonly kind: 'trample' }
  | { readonly kind: 'vigilance' }
  | { readonly kind: 'flash' }
  /**
   * CR 702.14 (Landwalk): "[type]walk": the creature can't be blocked as long as the defending
   * player controls a land with that land type ("islandwalk": `landType: 'Island'`), or a land that
   * is not basic ("nonbasic landwalk": `landType: 'nonbasic'`, CR 702.14c). A snow or artifact
   * landwalk is not supported. D-473 (CR 702.14e): it can be granted ("Other Zombie creatures have swampwalk", "gains swampwalk until end of turn");
   * landwalks of different land types are different abilities and the same one twice is redundant.
   */
  | { readonly kind: 'landwalk'; readonly landType: Subtype | 'nonbasic' }
  /** CR 702.36 (Fear): can't be blocked except by artifact creatures and/or black creatures. */
  | { readonly kind: 'fear' }
  /** CR 702.13 (Intimidate): can't be blocked except by artifact creatures and/or creatures sharing a color with it. */
  | { readonly kind: 'intimidate' }
  /** CR 702.28 (Shadow): can block and be blocked only by creatures with shadow. */
  | { readonly kind: 'shadow' }
  /**
   * CR 702.108a (Prowess): "Whenever you cast a noncreature spell, this creature gets +1/+1 until
   * end of turn." A triggered ability; the engine expands it when it derives the object's
   * abilities (`rules/derive.ts`), one trigger per instance (CR 702.108b).
   */
  | { readonly kind: 'prowess' }
  /**
   * CR 702.29a (Cycling): "Cycling [cost]" means "[Cost], Discard this card: Draw a card", an
   * activated ability that functions only from the hand. The engine expands it when it derives the
   * object's abilities (`rules/derive.ts`). Only `mana` and `payLife` costs are supported.
   */
  | { readonly kind: 'cycling'; readonly cost: readonly Cost[] }
  /**
   * CR 702.5a (Enchant): "Enchant [object]" restricts what an Aura spell can target (CR 303.4a) and
   * what it can stay attached to (CR 704.5m). `filter` describes the objects; it is read relative to the Aura's controller ("Enchant creature you control" sets
   * `controller: 'you'`). `zone` is unset (the battlefield) or `graveyard` ("Enchant creature card in a graveyard", Animate Dead: the spell targets such a card, the Aura enters
   * attached to it, CR 608.3c, and stays legal while that card is a card of the graveyard that matches the filter, CR 704.5m; `GameObject.attachedTo` then names the card).
   */
  | {
      readonly kind: 'enchant';
      readonly filter: ObjectFilter;
      /**
       * "Enchant player" (CR 702.5a, 303.4, 303.4b; issue 160, D-629): the Aura enchants a player, not a permanent: its spell targets a player, it enters attached to that player
       * (`GameObject.attachedToPlayer`) and is put into its owner's graveyard when that player has left the game or has protection from it (CR 303.4c, 704.5m, 702.16c).
       * `filter` is `{}` and unread then.
       */
      readonly player?: true;
      /**
       * "Enchant opponent" (Tenuous Truce; CR 702.5a, 303.4a, 102.2, 102.3): with `player`, the player must be an opponent of the Aura's controller: its spell targets an opponent,
       * and it is put into its owner's graveyard when the player it enchants is no longer an opponent of its controller (CR 303.4c, 704.5m).
       */
      readonly opponent?: true;
    }
  /**
   * CR 702.6a (Equip): "Equip [cost]" means "[Cost]: Attach this permanent to target creature you
   * control. Activate only as a sorcery." The engine expands it when it derives the object's
   * abilities (`rules/derive.ts`). Only `mana` and `payLife` costs are supported.
   */
  | {
      readonly kind: 'equip';
      readonly cost: readonly Cost[];
      /**
       * "Equip—Pay {3} or remove a counter from this Equipment." (Gavel of the Righteous; CR 702.6a, 702.6d, 118.3): the player may activate the equip ability by paying `cost` or by paying
       * this cost instead. The engine expands the keyword into two equip abilities, one for each way to pay, which the player chooses between by activating one: the same ability with the same
       * effect and the same restriction, so abilities that look for an equip ability being activated see one either way. Only the cost of removing a counter from the permanent itself
       * (a `removeCounters` with no `among`, `countX` or `fromOne`), alone, besides mana and life.
       */
      readonly orCost?: readonly Cost[];
      /**
       * "Equip Wizard {1}" (CR 702.6c, D-220): the equip ability attaches only to a creature this filter also matches (a creature you control as always): a creature
       * type here. The permanent may have other equip abilities, each with its own cost and restriction. "Equip commander {3}" (D-259) is `{ commander: true }`:
       * a creature that is a card a player designated as a commander (CR 903.3); it is still a creature the activating player controls (CR 702.6c).
       */
      readonly restriction?: ObjectFilter;
      /**
       * "Equip {2}. This ability costs {2} less to activate if you have one or fewer cards in hand." (Arm-Mounted Anchor, CR 601.2f, 602.2b, 702.6a): the reduction of the activated
       * ability the keyword expands to (`Ability.costReducedIf` of it, with the same meaning): when the condition holds as the ability is activated, `generic` is taken off the
       * generic part of the equip cost.
       */
      readonly costReducedIf?: { readonly generic: number; readonly condition: Condition };
    }
  /**
   * CR 702.151a (Reconfigure): "Reconfigure [cost]" means "[Cost]: Attach this permanent to another target creature you control. Activate only as a sorcery." and "[Cost]: Unattach this
   * permanent. Activate only if this permanent is attached to a creature and only as a sorcery." The engine expands it when it derives the object's abilities (`rules/derive-keywords.ts`);
   * CR 702.151b: while it is attached, the Equipment is not a creature (`rules/derive-view.ts`), and CR 301.5c lets an Equipment that is a creature equip only with this keyword.
   */
  | {
      readonly kind: 'reconfigure';
      readonly cost: readonly Cost[];
      /**
       * "Reconfigure—Pay {2} or {E}{E}{E}." (CR 702.151a, 107.14, 601.2b): the player may activate each of the two abilities by paying `cost` or by paying this cost instead, chosen as
       * the ability is activated. The engine expands the keyword into the two abilities for `cost` and the same two for this one (after them), so the player picks the way to pay by
       * activating one; each has the same effect and restriction. Costs as for `cost`: mana, life or energy.
       */
      readonly orCost?: readonly Cost[];
    }
  /**
   * CR 702.87a (Level Up): "Level up [cost]" means "[Cost]: Put a level counter on this permanent. Activate only as a sorcery." The engine expands it into that activated ability
   * (`rules/derive-keywords.ts`); the level counters are counters of the kind `level`, which the `levelBand` abilities of a leveler card read (CR 711).
   */
  | { readonly kind: 'levelUp'; readonly cost: readonly Cost[] }
  /**
   * CR 702.33a (Kicker): "Kicker [cost]" means "You may pay an additional [cost] as you cast this
   * spell." The caster is asked while casting (CR 601.2b, before targets), and a kicked spell pays
   * the cost on top of its other costs (CR 601.2f). One kicker or multikicker ability per
   * card: two kicker costs (CR 702.33b) are not supported; Multikicker (CR 702.33c) is its own keyword. Only `mana` and `payLife` costs.
   * What a kicked spell does is written with the `kicked` condition.
   */
  /**
   * An {X} in the mana kicker cost ("Kicker {X}. X can't be 0.", Thieving Skydiver, CR 702.33a, 107.3a, 601.2b): the X is announced when the spell is kicked (not at all when it is not, X is
   * then 0), after the kicker question and before the targets, and the kicker costs that much generic mana (every {X} of the mana cost and of the kicker is the same X). It is the X the
   * permanent remembers (`enteredX`, CR 107.3m). `xNotZero` ("X can't be 0"): a kicked spell announces an X of at least 1, so the kicker is offered only when it can be paid with X 1.
   */
  | { readonly kind: 'kicker'; readonly cost: readonly Cost[]; readonly xNotZero?: true }
  /**
   * CR 702.33b (Kicker): "Kicker [cost 1] and/or [cost 2]" means "Kicker [cost 1], kicker [cost 2]": two kicker costs, each paid or not. The caster is asked about the first, then
   * about the second (CR 601.2b, before the targets), and pays each one chosen on top of the other costs (CR 601.2f). The spell is kicked when either was paid (CR 702.33d);
   * which ones were is kept (`StackData.kickers`) for "if it was kicked with its [A] kicker" (the `kicked` condition's `withKicker`, CR 702.33f). Exactly two costs, each a
   * mana cost with no X; not on a face that also has Kicker or Multikicker.
   */
  | { readonly kind: 'kickerAndOr'; readonly costs: readonly (readonly Cost[])[] }
  /**
   * CR 702.27a (Buyback): "Buyback [cost]" means "You may pay an additional [cost] as you cast this spell" and "If the buyback cost was paid, put this spell into its owner's hand
   * instead of into that player's graveyard as it resolves." An instant or a sorcery; the caster is asked while casting (CR 601.2b, after the kicker questions and before X and the
   * targets), and a spell that was bought back pays the cost on top of its others (CR 601.2f). One buyback per card, only `mana` costs. A spell that is countered, or that is not
   * on the stack as it would resolve, goes where it goes: the card returns to the hand only as the spell resolves. A copy of the spell is not a card and goes nowhere.
   */
  | { readonly kind: 'buyback'; readonly cost: readonly Cost[] }
  /**
   * CR 702.175a (Offspring): two abilities of a permanent card. An optional additional cost: the caster is asked while casting (CR 601.2b, after the kicker, replicate and buyback
   * questions and before the gift, X and the targets) and a spell whose offspring cost was paid pays it on top of its others (CR 601.2f), once. And an enters trigger with an
   * intervening "if its offspring cost was paid" (`offspringPaid`, CR 603.4) that creates a token that's a copy of the permanent, except it's 1/1, which the engine writes from
   * the keyword (`rules/derive-keywords.ts`): a permanent that has lost the keyword as it enters does not trigger, and the copy is made from last-known information when the
   * permanent has left (CR 608.2h). The spell and the permanent it becomes remember the payment (`StackData.offspringPaid`, `GameObject.offspringPaid`); a token is not cast, so
   * the copy makes no other. One offspring per card (CR 702.175b is not supported), only `mana` costs without {X}.
   */
  | { readonly kind: 'offspring'; readonly cost: readonly Cost[] }
  /**
   * CR 702.34a (Flashback), on an instant or sorcery: it may be cast from its owner's graveyard by
   * paying `cost` rather than its mana cost (an alternative cost, CR 118.9), and a spell cast that
   * way is exiled instead of going anywhere else when it leaves the stack. `mana` and `payLife` costs, and one `sacrifice` of `count` permanents that match a filter
   * ("Flashback—Sacrifice three creatures", CR 118.9, 601.2h, 701.21a): chosen after the targets, like the sacrifice of an additional cost.
   */
  | { readonly kind: 'flashback'; readonly cost: readonly Cost[] }
  | { readonly kind: 'ward'; readonly cost: readonly Cost[] }
  /**
   * CR 702.122a (Crew): "Crew N" means "Tap any number of other untapped creatures you control with
   * total power N or greater: This permanent becomes an artifact creature until end of turn." An
   * activated ability of a Vehicle (CR 301.7); the engine expands it when it derives the object's
   * abilities (`rules/derive.ts`). `power` is N, a positive integer.
   */
  | { readonly kind: 'crew'; readonly power: number }
  /**
   * CR 702.184a (Station): "Tap another untapped creature you control: Put a number of charge counters on this permanent equal to the tapped creature's power. Activate only as a
   * sorcery." An activated ability of a station card (CR 702.184b, 721.4: it works at every number of charge counters); the engine expands it when it derives the object's
   * abilities (`rules/derive-keywords.ts`).
   */
  | { readonly kind: 'station' }
  /**
   * `exceptSource` (D-652): only what `chosenColor` becomes once applied, never written in a card: the object whose attachment this protection does not stop (CR 702.16d).
   */
  | {
      readonly kind: 'protection';
      readonly from: 'color';
      readonly colors: readonly Color[];
      readonly exceptSource?: ObjectId;
    }
  /**
   * "Protection from each color that's not in your commander's color identity" (CR 702.16h, 702.16i, 903.4, 903.4f; D-259): protection from each of
   * the colors the controller's commanders (all of them, as `commanderIdentity`) do not have in their color identity. "Your" is the controller of the
   * ability that gives the keyword (a static ability's controller, `grantKeyword`), or of the permanent itself when the keyword is printed on it. A
   * player without a commander has no such colors: the quality is undefined and the keyword does nothing (CR 903.4f). Read where a permanent's
   * protection is read (`rules/protection.ts`) and, for a static grant, resolved to plain colors as the grant is applied (`rules/derive-statics.ts`).
   * Only a printed keyword or a static `grantKeyword` may carry it: an effect that gives a keyword for a duration takes the keywords without a parameter.
   */
  | { readonly kind: 'protection'; readonly from: 'colorsNotInCommanderIdentity' }
  /**
   * "Protection from artifacts", "protection from the chosen card type" (CR 702.16a, 702.16b to 702.16f; D-376, the Hashaton deck's Serra's Emissary): protection
   * from a card type. It applies to sources that are permanents with that type and to any source not on the battlefield of that type: a spell (its card types), an
   * ability's source (a permanent, or last-known information once it left), and a card in any zone. A source with several types (an artifact creature) matches
   * when any of them is among `types`. `from: 'cardType'` names the types; `from: 'chosenCardType'` is the card type the permanent with the ability chose as it
   * entered (`asEntersChoose` of `cardType`, linked abilities CR 607.2d, `GameObject.chosen.cardType`): printed on the permanent it is read from the permanent
   * itself, in a static `grantKeyword` it is the choice of the permanent that gives the keyword and is resolved to `cardType` as the grant is applied
   * (`rules/derive-statics.ts`); nothing is granted when that permanent chose nothing. Read where protection is read (`rules/protection.ts`): targeting, damage,
   * attaching and blocking. Only a printed keyword or a static `grantKeyword` may carry it.
   */
  | { readonly kind: 'protection'; readonly from: 'cardType'; readonly types: readonly CardType[] }
  | { readonly kind: 'protection'; readonly from: 'chosenCardType' }
  /**
   * "Protection from multicolored" (CR 702.16a, 105.2: a multicolored object is two or more colors): protection from every source that has two or more colors. A
   * colorless or monocolored source is not stopped by it. Read where protection is read (`rules/protection.ts`). Only a printed keyword or a static `grantKeyword` may
   * carry it.
   */
  | { readonly kind: 'protection'; readonly from: 'multicolored' }
  /**
   * "Protection from mana value 3 or greater" (CR 702.16a, 202.3; Mistmeadow Skulk): protection from every source whose mana value compares as stated: `atLeast` ("N or
   * greater"), `atMost` ("N or less") or `equal` ("mana value N"). The mana value of a source is read as it is, or as it last was (CR 113.7a, 608.2h): a spell on the stack
   * counts the X it was cast with (CR 202.3e), a token or a land has 0. Read where protection is read (`rules/protection.ts`). Only a printed keyword or a static
   * `grantKeyword` may carry it.
   */
  | {
      readonly kind: 'protection';
      readonly from: 'manaValue';
      readonly cmp: 'atLeast' | 'atMost' | 'equal';
      readonly value: number;
    }
  /**
   * "Enchanted creature has protection from the chosen color. This effect doesn't remove this Aura." (CR 702.16a, 607.2d, D-652; Flickering Ward): protection from the
   * color the permanent that gives the keyword chose as it entered (needs `asEntersChoose` `color`); it chose none: nothing is given. `exceptSource`: the Aura that gives
   * it is not stopped by it (an Aura of the chosen color stays attached, CR 702.16d, 704.5m).
   */
  | { readonly kind: 'protection'; readonly from: 'chosenColor'; readonly exceptSource?: true }

  /** Protection from a creature that currently has the Ring-bearer designation (D-577). */
  | { readonly kind: 'protection'; readonly from: 'ringBearer' }
  /**
   * "Target creature you control gains protection from the color of your choice until end of turn" (CR 702.16, 608.2d; D-451, the Feather deck's Gods Willing
   * and Shelter): the controller of the spell or ability chooses one of the five colors as the effect resolves (a `chooseOption` decision of purpose
   * `protectionColor`, not when it is put on the stack, so nobody can respond knowing it), and the creature gains protection from that color. Only a `grantKeyword`
   * effect may carry it (it is replaced by `{ protection, from: 'color', colors: [the color] }` before the continuous effect is made, so no derived ability has it);
   * a printed keyword or a static `grantKeyword` cannot, since nothing there asks.
   */
  | { readonly kind: 'protection'; readonly from: 'colorOfChoice' }
  /**
   * "Another target creature you control gains protection from the card type of your choice until end of turn" (CR 702.16a, 608.2d, D-514): as `colorOfChoice`, but the
   * controller chooses one of the nine card types (`CARD_TYPES`) as the effect resolves, with a `chooseOption` decision (purpose `protectionCardType`), and the permanents the
   * grant affects gain protection from that card type. Only a `grantKeyword` effect may carry it.
   */
  | { readonly kind: 'protection'; readonly from: 'cardTypeOfChoice' }
  /**
   * "You and target permanent you control each gain protection from the chosen player until end of turn" (CR 702.16k, 607.2d; Guardian Archon): protection from the player the permanent
   * with the ability chose secretly (`GameObject.secretChoice`), read as the effect resolves, from last-known information when the permanent is gone (CR 113.7a); nothing is given when it chose none.
   * Only a `grantKeyword` effect may carry it, and it is replaced by `from: 'player'` before the continuous effect is made.
   */
  | { readonly kind: 'protection'; readonly from: 'chosenPlayer' }
  /** What `from: 'chosenPlayer'` becomes once applied (CR 702.16k), never written in a card: protection from each object `player` controls, and each object they own that nobody else controls. */
  | { readonly kind: 'protection'; readonly from: 'player'; readonly player: SeatId }
  /**
   * CR 702.73a (Changeling): a characteristic-defining ability, "This object is every creature type"
   * (CR 604.3), in layer 4 first (CR 613.3), working in every zone, also in a hand or a library. The
   * creature types are the CR 205.3m list (`CREATURE_TYPES`). It is read from the object's printed
   * (copiable) abilities, so a copy has it and a layer 6 effect that takes the abilities away does not
   * undo what layer 4 already gave. It cannot be granted (D-110).
   */
  | { readonly kind: 'changeling' }
  /**
   * CR 702.114a (Devoid): a characteristic-defining ability, "This object is colorless", in layer 5
   * first, working in every zone; the colored mana symbols of its mana cost stay (CR 202.2). It cannot
   * be granted (D-110).
   */
  | { readonly kind: 'devoid' }
  /**
   * CR 702.124 (Partner): a deck-construction ability (CR 702.124a): no effect in the game. Accepted so
   * that a commander with it validates; `packages/cards` checks the pair of commanders (D-053).
   */
  | { readonly kind: 'partner' }
  /**
   * "A deck can have up to nine cards named Nazgûl" (CR 100.2a, 702.124 does not apply: a deck-construction rule, Nazgûl): no effect in the game, as Partner has none. Accepted so that
   * the card is supported; `packages/cards` reads the limit from the stored card's text when it checks a deck (`validate/deck.ts`). `limit` is a whole number of at least 2.
   */
  | { readonly kind: 'deckLimit'; readonly limit: number }
  /**
   * CR 702.124j (Partner with [name], D-490): "You may designate two legendary cards as your commander rather than one if each has a 'partner with [name]' ability with the
   * other's name" (a deck-construction ability: `packages/cards` reads it from the stored card, D-053) and "When this permanent enters, target player may search their library for a
   * card named [name], reveal it, put it into their hand, then shuffle": the second is a triggered ability the engine builds for the keyword (`rules/derive-keywords.ts`), so the card
   * lists only the name. Printed only: it cannot be granted.
   */
  | { readonly kind: 'partnerWith'; readonly name: string }
  /**
   * CR 702.124k (Choose a Background, D-175): a deck-construction ability, like `partner`: it lets its card be a commander together with a
   * legendary Background enchantment card, and does nothing in the game. Accepted so that a card with it validates; `packages/cards`
   * checks the pair of commanders (D-053). It cannot be granted.
   */
  | { readonly kind: 'chooseBackground' }
  /**
   * CR 903.3, 113.6n ("[this card] can be your commander", D-200): a deck-construction ability, like `partner`: it lets a card that is
   * not a legendary creature (a planeswalker) be a commander, and does nothing in the game. Accepted so that a card with it validates;
   * `packages/cards` reads the line when it checks a commander (D-053). It cannot be granted.
   */
  | { readonly kind: 'canBeCommander' }
  /**
   * CR 702.139a (Companion): a deck-construction ability that functions only outside the game (it does nothing in the game); `condition` is the deck-building condition the card
   * names (CR 702.139b: it is checked against the starting deck, which in a Commander game includes the commander(s)). Accepted so that a card with it is supported;
   * `packages/cards` checks the deck (`validate/companion.ts`). Printed only: it cannot be granted.
   */
  | { readonly kind: 'companion'; readonly condition: CompanionCondition }
  /**
   * CR 702.150a (Compleated): a static ability found on some planeswalker cards: "If this permanent would enter with one or more loyalty counters on it and the player who cast it chose
   * to pay life for any part of its cost represented by Phyrexian mana symbols, it instead enters the battlefield with that many loyalty counters minus two for each of those mana
   * symbols." Read as the planeswalker enters from its spell (`rules/zones.ts`, `StackData.phyrexianLifePaid`). It cannot be granted.
   */
  | { readonly kind: 'compleated' }
  /**
   * CR 702.131b (Ascend on a permanent, D-264): a static ability, "Any time you control ten or more permanents and you don't have the city's blessing, you get
   * the city's blessing for the rest of the game." The engine checks it with the state-based actions (`rules/city-blessing.ts`) for the controller of
   * a permanent that has it. The instant and sorcery form (CR 702.131a) is a spell ability and is not built. It cannot be granted.
   */
  | { readonly kind: 'ascend' }
  /**
   * CR 702.179a (Start your engines!): a static ability, "If a player controls a permanent with start your engines! and that player has no speed, their speed becomes 1"
   * (a state-based action, CR 704.5aa, `rules/speed.ts`). The speed itself is the designation `SeatState.speed`. Printed only: it cannot be granted.
   */
  | { readonly kind: 'startYourEngines' }
  /**
   * CR 702.95a (Soulbond, D-286): "Soulbond is a keyword that represents two triggered abilities": when this creature enters, if you control both it and
   * another creature and both are unpaired, you may pair them; and whenever another creature you control enters, if you control both it and this one and
   * both are unpaired, you may pair them. `derive` expands it into those two abilities (`rules/derive-keywords.ts`); the pair is the designation
   * `GameObject.paired` (`rules/pairing.ts`). Printed only: it cannot be granted, and a face that is not a creature is refused.
   */
  | { readonly kind: 'soulbond' }
  /**
   * CR 702.145b (Daybound): found on the front face of a transforming double-faced card; it stands for three static abilities, run by `rules/day-night.ts` and not expanded by
   * `derive`: it enters transformed when it is night, it transforms as it becomes night, and it can't transform otherwise. A permanent with it makes it day when the game is
   * neither (CR 702.145d). Printed only: it cannot be granted, and the layout check refuses it off the front face.
   */
  | { readonly kind: 'daybound' }
  /**
   * CR 702.145e (Nightbound): found on the back face of a transforming double-faced card; it stands for two static abilities: it transforms as it becomes day, and it can't
   * transform otherwise. It makes it night when the game is neither and no permanent has daybound (CR 702.145g). Printed only, like Daybound.
   */
  | { readonly kind: 'nightbound' }
  /**
   * CR 702.83a (Exalted): "Whenever a creature you control attacks alone, that creature gets +1/+1 until
   * end of turn." A triggered ability; `derive` expands it (`rules/derive-keywords.ts`), one trigger per
   * instance.
   */
  | { readonly kind: 'exalted' }
  /**
   * CR 702.86a (Annihilator): "Annihilator N" means "Whenever this creature attacks, defending player
   * sacrifices N permanents." `count` is N, a positive integer. Each instance triggers separately
   * (CR 702.86b).
   */
  | { readonly kind: 'annihilator'; readonly count: number }
  /**
   * CR 702.189a (Firebending): "Firebending N" means "Whenever this creature attacks, add N {R}. Until end of combat, you don't lose this mana as steps and phases end." A triggered
   * ability the engine writes when it derives the object's abilities (`rules/derive-keywords.ts`); each instance triggers separately. `count` is N, a positive integer. Grantable:
   * "Target creature you control gains firebending 4 until end of turn."
   */
  | { readonly kind: 'firebending'; readonly count: number }
  /**
   * CR 702.130a (Afflict, D-472): "Afflict N" means "Whenever this creature becomes blocked, defending player loses N life." A triggered ability the
   * engine writes when it derives the object's abilities (`rules/derive-keywords.ts`); each instance triggers separately (CR 702.130b), so a creature that
   * has it printed and is given it again triggers twice. `count` is N, a positive integer. Grantable: "Other Zombies you control have afflict 3."
   */
  | { readonly kind: 'afflict'; readonly count: number }
  /**
   * CR 702.52a (Dredge, issue 102): "Dredge N" means "If you would draw a card, you may instead mill N cards and return this card from your graveyard to your hand." A static ability of a
   * card that works in its owner's graveyard, as the draw is about to be made (`rules/dredge.ts`): offered only when the library has at least N cards (CR 702.52b), and a card returned
   * that way is not drawn. `count` is N, a positive integer. Not grantable.
   */
  | { readonly kind: 'dredge'; readonly count: number }
  /**
   * CR 702.181a (Mobilize, issue 101): "Mobilize N" means "Whenever this creature attacks, create N 1/1 red Warrior creature tokens. Those tokens enter tapped and attacking.
   * Sacrifice them at the beginning of the next end step." A triggered ability the engine writes when it derives the object's abilities (`rules/derive-keywords.ts`); each instance
   * triggers separately. `count` is N, a positive integer, or 'power' ("mobilize X, where X is its power": the power of the creature as the ability resolves). The sacrifice is a
   * triggered ability of each token (it is created in combat, so the next end step is this turn's). Grantable.
   */
  | { readonly kind: 'mobilize'; readonly count: number | 'power' }
  /**
   * CR 702.135a (Afterlife): "Afterlife N" means "When this permanent is put into a graveyard from the battlefield, create N 1/1 white and black Spirit creature tokens with flying." A
   * triggered ability the engine writes when it derives the object's abilities (`rules/derive-keywords.ts`); each instance triggers separately (CR 702.135b). `count` is N, a positive
   * integer. Printed only.
   */
  | { readonly kind: 'afterlife'; readonly count: number }
  /**
   * CR 702.123a (Fabricate, issue 101): "Fabricate N" means "When this permanent enters, you may put N +1/+1 counters on it. If you don't, create N 1/1 colorless Servo artifact creature
   * tokens." A triggered ability the engine writes when it derives the object's abilities (`rules/derive-keywords.ts`), asked as `playersMay`; each instance triggers separately
   * (CR 702.123b). `count` is N, a positive integer. Printed only.
   */
  | { readonly kind: 'fabricate'; readonly count: number }
  /**
   * CR 702.58a, 702.58b (Graft): "Graft N" means "This permanent enters with N +1/+1 counters on it" (a static ability, `entersWithCounters` of `rules/enters.ts`) and "Whenever another creature
   * enters, if this permanent has a +1/+1 counter on it, you may move a +1/+1 counter from this permanent onto that creature" (a triggered ability the engine writes in `derive`, whichever
   * player controls the creature that enters). Each instance works separately. `count` is N, a positive integer. Printed only.
   */
  | { readonly kind: 'graft'; readonly count: number }
  /**
   * CR 702.54a, 702.54c (Bloodthirst, issue 115): "Bloodthirst N" means "If an opponent was dealt damage this turn, this permanent enters with N +1/+1 counters on it." A static ability
   * applied as the permanent enters (`rules/enters-group.ts`), from its own instances and from the ones a static ability of a permanent on the battlefield gives it as it would be there
   * (CR 614.12: "Each other colorless creature you control has bloodthirst 2", Twins of Discord); "an opponent" is one of its controller's opponents, the damage any damage dealt this turn
   * (the turn log). Each instance applies separately. `count` is N, a positive integer.
   */
  | { readonly kind: 'bloodthirst'; readonly count: number }
  /**
   * CR 702.165a (Backup, D-230): "Backup N" means "When this creature enters, put N +1/+1 counters on target creature. If that's another creature, it also gains the
   * non-backup abilities of this creature printed below this one until end of turn." A triggered ability the engine writes when it derives the object's abilities
   * (`rules/derive-keywords.ts`), from the abilities printed after the keyword; they are fixed as the ability goes on the stack (CR 702.165d).
   * `count` is N, a positive integer.
   */
  | { readonly kind: 'backup'; readonly count: number }
  /**
   * CR 702.79a (Persist): "When this permanent is put into a graveyard from the battlefield, if it had no
   * -1/-1 counters on it, return it to the battlefield under its owner's control with a -1/-1 counter on
   * it." A triggered ability that looks back in time (CR 603.10a).
   */
  | { readonly kind: 'persist' }
  /** CR 702.93a (Undying): as Persist, with +1/+1 counters. */
  | { readonly kind: 'undying' }
  /**
   * CR 702.90 (Infect): damage dealt to a player by the source is poison counters instead of life loss, and
   * damage dealt to a creature is -1/-1 counters instead of marked damage (CR 120.3b, 120.3d). Read from
   * the source's last-known information if it has left (CR 702.90d). Grantable.
   */
  | { readonly kind: 'infect' }
  /**
   * CR 702.80 (Wither): damage dealt to a creature by the source is -1/-1 counters instead of marked
   * damage (CR 120.3d). Grantable.
   */
  | { readonly kind: 'wither' }
  /**
   * CR 702.164 (Toxic): "Toxic N": combat damage dealt to a player by the creature also gives that player
   * N poison counters (CR 120.3g); several instances add (CR 702.164b). `count` is N, a positive integer.
   */
  | { readonly kind: 'toxic'; readonly count: number }
  /**
   * CR 702.61a (Split second): as long as the spell is on the stack, players can't cast spells or
   * activate abilities that aren't mana abilities; mana abilities, special actions and triggered
   * abilities go on as normal (CR 702.61b).
   */
  | { readonly kind: 'splitSecond' }
  /**
   * CR 702.29e (Typecycling): "[Type]cycling [cost]" means "[Cost], Discard this card: Search your library
   * for a [type] card, reveal it, and put it into your hand. Then shuffle your library." `filter` is the
   * type ("basic landcycling" is `{ types: ['land'], supertypes: ['basic'] }`, "Islandcycling" is
   * `{ subtypes: ['Island'] }`); as for a `search` effect it sets neither zone nor controller. An
   * activated ability that functions only from the hand, like Cycling (CR 702.29f). Only `mana` and
   * `payLife` costs are supported.
   */
  | { readonly kind: 'typecycling'; readonly filter: ObjectFilter; readonly cost: readonly Cost[] }
  /**
   * Ninjutsu (CR 702.49a, UNVERIFIED: the CR text is not in the repository): "Ninjutsu [cost]" means "[Cost], Return an unblocked attacker you control to hand: Put this card onto the
   * battlefield from your hand tapped and attacking." An activated ability that functions only from the hand, expanded by the engine (`rules/derive-keywords.ts`); it can be activated
   * only while an unblocked attacker you control exists (the declare blockers step and later). The card enters attacking the same player, planeswalker or battle the returned creature
   * attacked (recorded as the cost is paid, `StackData.returnedAttack`). Only `mana` costs are supported.
   */
  | { readonly kind: 'ninjutsu'; readonly cost: readonly Cost[] }
  /**
   * CR 702.33c (Multikicker): "Multikicker [cost]" means "You may pay an additional [cost] any number of
   * times as you cast this spell." A kicker cost (CR 702.33c): the caster is asked how many times to pay
   * as the spell is cast (CR 601.2b), up to what they can afford, and the count is kept on the spell and
   * the permanent it becomes (`timesKicked`, `kicked`). One kicker or multikicker ability per card. Only
   * `mana` and `payLife` costs, no X (D-110).
   */
  | { readonly kind: 'multikicker'; readonly cost: readonly Cost[] }
  /** CR 702.118 (Skulk): an evasion ability: it can't be blocked by creatures with greater power (702.118b). */
  | { readonly kind: 'skulk' }
  /**
   * CR 702.91a (Battle cry): "Whenever this creature attacks, each other attacking creature gets +1/+0 until
   * end of turn." A triggered ability that `derive` expands (`rules/derive-keywords.ts`, D-120); each
   * instance triggers separately (CR 702.91b).
   */
  | { readonly kind: 'battleCry' }
  /**
   * CR 702.134a (Mentor): "Whenever this creature attacks, put a +1/+1 counter on target attacking creature
   * with power less than this creature's power." Expanded by `derive`; each instance triggers separately.
   */
  | { readonly kind: 'mentor' }
  /**
   * CR 702.100a (Evolve): "Whenever a creature you control enters, if that creature's power is greater than this
   * creature's power and/or that creature's toughness is greater than this creature's toughness, put a +1/+1
   * counter on this creature." Expanded by `derive`; the "if" is checked as it triggers and as it resolves.
   */
  | { readonly kind: 'evolve' }
  /**
   * CR 702.45a (Bushido): "Bushido N" means "Whenever this creature blocks or becomes blocked, it gets +N/+N
   * until end of turn." Expanded by `derive` into one ability for blocking and one for being blocked, for each
   * instance (CR 702.45b). `count` is N, a positive integer.
   */
  | { readonly kind: 'bushido'; readonly count: number }
  /**
   * CR 702.25a (Flanking): "Flanking" means "Whenever this creature becomes blocked by a creature without flanking, the blocking creature gets -1/-1 until end of turn."
   * Expanded by `derive` into one `becomesBlockedBy` trigger for each instance (CR 702.25b), which triggers once for each blocking creature without flanking.
   */
  | { readonly kind: 'flanking' }
  /**
   * CR 702.101a (Extort): "Whenever you cast a spell, you may pay {W/B}. If you do, each opponent loses 1 life
   * and you gain life equal to the total life lost this way." Expanded by `derive`; each instance triggers
   * separately (CR 702.101b).
   */
  | { readonly kind: 'extort' }
  /**
   * CR 702.41a (Affinity): "Affinity for [text]" means "This spell costs {1} less to cast for each [text] you
   * control." A static ability that functions on the stack: the cost reduction of `rules/cast-cost.ts`
   * counts the objects `filter` matches ("Affinity for artifacts" is `{ types: ['artifact'] }`; the count is of
   * the permanents the caster controls, so `controller` is set by the engine, not by the card). Every instance
   * applies (CR 702.41b).
   */
  | { readonly kind: 'affinity'; readonly filter: ObjectFilter }
  /**
   * CR 702.125a (Undaunted): "This spell costs {1} less to cast for each opponent you have." A static ability that functions on the stack: the cost reduction of
   * `rules/cast-cost.ts` by the number of opponents the caster has still in the game (CR 702.125b). Every instance applies (CR 702.125c).
   */
  | { readonly kind: 'undaunted' }
  /**
   * CR 702.51a (Convoke): while the spell is being cast, the caster may tap untapped creatures they control
   * for the colored and generic mana of the total cost (CR 601.2f-h). Not an additional or alternative cost
   * (CR 702.51b). Multiple instances are redundant (CR 702.51d). See the `payOptions` stage of casting.
   */
  | { readonly kind: 'convoke' }
  /** CR 702.126a (Improvise): as Convoke, tapping untapped artifacts for generic mana only. */
  | { readonly kind: 'improvise' }
  /** CR 702.66a (Delve): as Convoke, exiling cards from the caster's graveyard for generic mana only. */
  | { readonly kind: 'delve' }
  /**
   * CR 702.125a (Undaunted): "This spell costs {1} less to cast for each opponent." A static ability that functions on the stack: a cost reduction of the spell itself by the number
   * of the caster's opponents still in the game, read as the cost is determined (CR 601.2f).
   */
  | { readonly kind: 'undaunted' }
  /**
   * CR 702.85a (Cascade): "When you cast this spell, exile cards from the top of your library until you
   * exile a nonland card whose mana value is less than this spell's mana value. You may cast that card
   * without paying its mana cost if the resulting spell's mana value is less than this spell's mana value.
   * Then put all cards exiled this way that weren't cast on the bottom of your library in a random order."
   * A triggered ability of the spell that `derive` expands (`castSpell` with `self`); each instance
   * triggers separately (CR 702.85c).
   */
  | { readonly kind: 'cascade' }
  /**
   * CR 702.144a (Demonstrate, D-665): "When you cast this spell, you may copy it and you may choose new targets for the copy. If you copy the spell, choose an opponent. That player
   * copies the spell and may choose new targets for that copy." A triggered ability of the spell that `derive` expands (`castSpell` with `self`): a `may` of `copySpell` with new
   * targets, and, if it was done, a `copySpell` with the `opponent` as the copier. Each instance triggers separately, as the keyword abilities of a spell do.
   */
  | { readonly kind: 'demonstrate' }
  /**
   * CR 702.81a (Retrace, D-667): "You may cast this card from your graveyard by discarding a land card as an additional cost to cast it." A static ability that functions while the
   * card is in its owner's graveyard: the card is cast from there, at the timing of its type, paying its mana cost and discarding a land card from the hand as an additional cost
   * (CR 601.2b, 601.2f-h). The engine offers it as its own way of casting (`castSpell` with `alternative` `retrace`: it is not an alternative cost, CR 118.9, but a permission
   * that, like Flashback and Escape, is used by naming it). Not for a land card (a land is played, not cast).
   */
  | { readonly kind: 'retrace' }
  /**
   * CR 702.133a (Jump-start): "You may cast this card from your graveyard by discarding a card in addition to paying its other costs. If you do, exile this card instead of putting it
   * anywhere else any time it would leave the stack." A static ability that functions while the card is in its owner's graveyard: the card is cast from there, at the timing of its
   * type, paying its mana cost and discarding a card from the hand as an additional cost (CR 601.2b, 601.2f-h). The engine offers it as its own way of casting (`castSpell` with
   * `alternative` `jumpStart`: it is not an alternative cost, CR 118.9, but a permission used by naming it, like Retrace). An instant or a sorcery.
   */
  | { readonly kind: 'jumpStart' }
  /**
   * CR 702.127a (Aftermath): "You may cast this half of this split card from your graveyard", "This half of this split card can't be cast from any zone other than a graveyard" and "If this
   * spell was cast from a graveyard, exile it instead of putting it anywhere else any time it would leave the stack." Three static abilities of one half of a split card (CR 709). It is not an
   * alternative cost: the half is cast paying its own mana cost, at the timing of its type, so the engine offers it as an ordinary `castSpell` with that `face` for a card in a graveyard
   * (`castZone`); the spell on the stack carries `StackData.aftermath` and is exiled whenever it leaves the stack (`rules/zones.ts`). Only on a face of a split card.
   */
  | { readonly kind: 'aftermath' }
  /**
   * CR 702.40a (Storm, D-129): "When you cast this spell, copy it for each other spell that was cast before it this
   * turn. If the spell has any targets, you may choose new targets for any of the copies." A triggered ability of the
   * spell, expanded by `derive` (`rules/derive-keywords.ts`) into `castSpell` with `self` and the `storm` effect. Each
   * instance triggers separately (CR 702.40b).
   */
  | { readonly kind: 'storm' }
  | { readonly kind: 'gravestorm' }
  /**
   * CR 702.88a (Rebound, Transpose): "If this spell was cast from your hand, instead of putting it into your graveyard as it resolves, exile it and, at the beginning of your next
   * upkeep, you may cast this card from exile without paying its mana cost." A static ability of an instant or a sorcery that works while the spell is on the stack: as it resolves
   * (not when it is countered or fizzles, which send it to the graveyard) the card is exiled and the engine creates the delayed triggered ability (`rules/rebound.ts`). Multiple instances
   * are redundant (CR 702.88c).
   */
  | { readonly kind: 'rebound' }
  /**
   * CR 702.99 (Cipher; the number as the task gave it, unverified): "Then you may exile this spell card encoded on a creature you control. Whenever that creature deals combat damage to a
   * player, its controller may cast a copy of the encoded card without paying its mana cost." A static ability of an instant or a sorcery that works while the spell is on the stack: as it
   * resolves, after its other effects, its controller may choose a creature they control and the card is exiled, encoded on it, instead of going to the graveyard (`rules/cipher.ts`).
   * A copy of the spell is not a card and is not encoded. Multiple instances are redundant.
   */
  | { readonly kind: 'cipher' }
  /**
   * CR 702.56a (Replicate, D-129): "Replicate [cost]" means "As an additional cost to cast this spell, you may pay
   * [cost] any number of times" and "When you cast this spell, if a replicate cost was paid for it, copy it for each
   * time its replicate cost was paid. If the spell has any targets, you may choose new targets for any of the
   * copies." The count is asked as the spell is cast, like Multikicker's (`chooseX`, purpose 'replicate'), and kept on
   * the spell (`StackData.replicated`); the engine expands the keyword (`rules/derive-keywords.ts`) into a trigger
   * of the spell whose intervening "if" is the `replicated` condition and whose effect is `replicate`. Mana only, no X;
   * one replicate ability per face (a second is not run, CR 702.56b).
   */
  | { readonly kind: 'replicate'; readonly cost: readonly Cost[] }
  /**
   * CR 702.84a (Unearth, D-124): "[Cost]: Return this card from your graveyard to the battlefield. It gains
   * haste. Exile it at the beginning of the next end step. If it would leave the battlefield, exile it instead
   * of putting it anywhere else. Activate only as a sorcery." An activated ability that functions from the
   * graveyard; the engine expands the keyword (`rules/derive-keywords.ts`) and the effect does the rest: the
   * card returns as a new object that remembers it was unearthed (`GameObject.alt`: haste and the exile
   * replacement), and a delayed triggered ability exiles it at the beginning of the next end step.
   */
  | { readonly kind: 'unearth'; readonly cost: readonly Cost[] }
  /**
   * CR 702.141a (Encore, D-185): "Encore [cost]" means "[Cost], Exile this card from your graveyard: For each opponent, create a token that's a
   * copy of this card that attacks that opponent this turn if able. The tokens gain haste. Sacrifice them at the beginning of the next end step.
   * Activate only as a sorcery." An activated ability that functions from the graveyard; the engine expands the keyword
   * (`rules/derive-keywords.ts`) into that ability with the `exileThis` cost and the `encore` effect. Mana only, no X; one encore ability on a
   * permanent card.
   */
  | { readonly kind: 'encore'; readonly cost: readonly Cost[] }
  /**
   * CR 702.129a (Eternalize, D-384): "Eternalize [cost]" means "[Cost], Exile this card from your graveyard: Create a token that's a copy of this card, except it's black, it's 4/4,
   * it has no mana cost, and it's a Zombie in addition to its other types. Activate only as a sorcery." An activated ability that functions from the graveyard; the engine expands
   * the keyword (`rules/derive-keywords.ts`) into that ability: the `exileThis` cost and a `createToken` of a `copyOf` `this` with the exceptions `setColors`, `setPt`,
   * `noManaCost` and `addSubtypes`. Mana only, no X; one eternalize ability on a permanent card.
   */
  | { readonly kind: 'eternalize'; readonly cost: readonly Cost[] }
  /**
   * CR 702.128a (Embalm): "Embalm [cost]" means "[Cost], Exile this card from your graveyard: Create a token that's a copy of this card, except it's white, it has no mana cost,
   * and it's a Zombie in addition to its other types. Activate only as a sorcery." An activated ability that functions from the graveyard; the engine expands the keyword
   * (`rules/derive-keywords.ts`) into that ability: the `exileThis` cost and a `createToken` of a `copyOf` `this` with `setColors`, `noManaCost`, `addSubtypes` and `embalmed`
   * (CR 702.128b: the token is "embalmed"). Mana only, no X; one embalm ability on a permanent card.
   */
  | { readonly kind: 'embalm'; readonly cost: readonly Cost[] }
  /**
   * CR 702.82a (Devour, D-185): "Devour N" means "As this object enters, you may sacrifice any number of creatures. This permanent enters with N
   * +1/+1 counters on it for each creature sacrificed this way." A static ability, applied as the permanent enters (CR 614.12): its controller
   * is asked which creatures they control to sacrifice (`choosePermanent` of purpose `devour`, none is a legal answer), before it is on the
   * battlefield, so it cannot sacrifice itself. `count` is N, a positive whole number. One devour ability on a permanent card or a token. It cannot be granted.
   * `of` is the variant "Devour Food 3" (CR 702.82c, the Devour rulings: "it allows you to sacrifice Foods rather than creatures, but otherwise functions identically"): a
   * subtype that is not a creature type (an artifact type); the permanents sacrificed are the ones of that subtype the controller controls, creature or not. Left out, creatures.
   */
  | { readonly kind: 'devour'; readonly count: number; readonly of?: string }
  /**
   * CR 702.136a (Riot, D-185): "You may have this permanent enter with an additional +1/+1 counter on it. If you don't, it gains haste." A static
   * ability, applied as the permanent enters (CR 614.12): its controller chooses between the counter and haste (`chooseOption` of purpose
   * `riot`) before it is on the battlefield. Each instance works separately (CR 702.136b), so a creature with two of them (its own and one another
   * permanent gives it) is asked twice. Grantable: "Nontoken creatures you control have riot" is read from the permanents on the battlefield as the
   * creature enters (CR 614.12), and a permanent that has it only after it entered is not asked.
   */
  | { readonly kind: 'riot' }
  /**
   * CR 702.98a (Unleash): two static abilities, "You may have this permanent enter with an additional +1/+1 counter on it" and "This permanent can't block as long as it has a
   * +1/+1 counter on it". The first is applied as the permanent enters (CR 614.12), as riot's is: its controller chooses (`chooseOption` of purpose `unleash`, the counter or none)
   * before it is on the battlefield, once for each instance. The second is the static ability `restriction` `cantBlock` of the permanent, with a condition on a +1/+1 counter of any
   * origin (`rules/derive-keywords.ts`). Grantable like riot: "Other Dogs you control have unleash" is read from the permanents on the battlefield as the creature enters, and a
   * permanent that has it only after it entered is not asked (but it can't block while it has a +1/+1 counter).
   */
  | { readonly kind: 'unleash' }
  /**
   * CR 702.44a (Sunburst): "If this object is entering as a creature, ignoring any type-changing effects that would affect it, it enters with a +1/+1 counter on it for each color of mana
   * spent to cast it. Otherwise, it enters with a charge counter on it for each color of mana spent to cast it." A static ability that works as the object enters (CR 614.12), read
   * from the spell the permanent came from: the colors of the mana spent are in its stack data (CR 601.2h, 105.1), counters are put only when it enters from the stack as a resolving
   * spell (CR 702.44b: a token, a copy of a spell and a card put onto the battlefield by an effect get none). Each instance works separately (CR 702.44d): the printed ones and the ones
   * the spell gained as it was cast (`spellGainsKeyword`). It cannot be granted to a permanent. The use of Sunburst as the number of another ability (CR 702.44c, "Modular-Sunburst") is not
   * supported.
   */
  | { readonly kind: 'sunburst' }
  /**
   * CR 702.30a (Echo, D-127): "Echo [cost]" means "At the beginning of your upkeep, if this permanent came under
   * your control since the beginning of your last upkeep, sacrifice it unless you pay [cost]." A triggered
   * ability that `derive` expands (`rules/derive-keywords.ts`): the intervening "if" is the
   * `cameUnderControlSinceLastUpkeep` condition (CR 603.4) and the effect is `unlessPays` with the sacrifice.
   * Mana only, no X (`validateCard` says why for any other cost). Each instance triggers separately.
   */
  | { readonly kind: 'echo'; readonly cost: readonly Cost[] }
  /**
   * CR 702.24a (Cumulative upkeep, D-127): "Cumulative upkeep [cost]" means "At the beginning of your upkeep, if
   * this permanent is on the battlefield, put an age counter on this permanent. Then you may pay [cost] for each
   * age counter on it. If you don't, sacrifice it." Expanded by `derive` into a triggered ability of the
   * `cumulativeUpkeep` effect. Mana, "Pay N life" and "Discard a card" costs (what `unlessPays` pays), no X.
   */
  | { readonly kind: 'cumulativeUpkeep'; readonly cost: readonly Cost[] }
  /**
   * CR 702.62a (Suspend, D-128): "Suspend N—[cost]". Three abilities the engine runs itself
   * (`rules/suspend.ts`): a special action that works from the hand ("If you could begin to cast this card, you
   * may pay [cost] and exile it with N time counters on it", the action `suspend`, CR 116.2f), and two triggered
   * abilities that work from exile ("At the beginning of your upkeep, if this card is suspended, remove a time
   * counter from it" and "When the last time counter is removed from this card, if it's exiled, you may play it
   * without paying its mana cost if able. If you cast a creature spell this way, it gains haste"). `count` is N,
   * a positive whole number; `cost` is mana only, with no {X}. One suspend ability on a card that is not a land.
   */
  | { readonly kind: 'suspend'; readonly count: number; readonly cost: readonly Cost[] }
  /**
   * CR 702.170a (Plot): "Plot [cost]": a special action that works from the hand ("Any time you have priority during your main phase while the stack is empty, you may exile this
   * card from your hand and pay [cost]. It becomes a plotted card", the action `plot`, CR 702.170b). A plotted card is exiled face up and its owner may cast it from exile
   * without paying its mana cost during their main phase while the stack is empty, in any later turn (CR 702.170d); the engine reads that from `GameObject.plottedTurn`.
   * `cost` is mana only, with no {X}. One plot ability on a card that is not a land.
   */
  | { readonly kind: 'plot'; readonly cost: readonly Cost[] }
  /**
   * "Gift a card" (CR 702.174, D-135): as an additional cost to cast the spell the caster may choose an opponent (the gift is
   * promised, CR 702.174k); asked after the kicker and replicate questions and before X and the targets (CR 601.2b). Of a
   * permanent: "When this permanent enters, if its gift cost was paid, the chosen player draws a card"; of an instant or sorcery:
   * "if its gift cost was paid, the chosen player draws a card", before the other effects, and not at all if the spell is
   * countered or leaves the stack (CR 702.174j). The engine writes both abilities itself (`giftRecipient`, `giftPromised`);
   * the card adds its own text that reads `giftPromised`. `gift` names what is given (`rules/gift-effect.ts`): a card (CR 702.174e), a tapped
   * 1/1 blue Fish (CR 702.174f), an extra turn after this one (CR 702.174g) or an 8/8 blue Octopus (CR 702.174i).
   */
  | { readonly kind: 'gift'; readonly gift: 'card' | 'tappedFish' | 'extraTurn' | 'octopus' }
  /**
   * CR 702.75a (Hideaway, D-145): "Hideaway N" means "When this permanent enters, look at the top N cards of your library. Exile one of them face
   * down and put the rest on the bottom of your library in a random order. The exiled card gains 'The player who controls the permanent that
   * exiled this card may look at this card in the exile zone.'" A triggered ability the engine writes itself (`rules/derive-keywords.ts`): a
   * `lookAtTop` that takes one card into exile face down, linked to the permanent. The card's own "enters tapped" is a separate replacement
   * (CR 702.75b: older cards have it as its own ability). `count` is N, a positive whole number.
   */
  | { readonly kind: 'hideaway'; readonly count: number }
  /**
   * CR 702.63a, 702.63b (Vanishing): "Vanishing N" means "This permanent enters with N time counters on it", "At the beginning of your upkeep, if this permanent has a time counter on it,
   * remove a time counter from it" and "When the last time counter is removed from this permanent, sacrifice it". Vanishing with no number (`count` left out) is the last two. The counters
   * are put as the permanent enters (`rules/enters.ts`); the other two abilities are written by `derive` (`rules/derive-keywords.ts`), and each instance works separately (CR 702.63c).
   * `count` is a positive whole number.
   */
  | { readonly kind: 'vanishing'; readonly count?: number }
  /**
   * CR 702.105a (Dethrone, D-151): "Whenever this creature attacks the player with the most life or tied for most life, put a +1/+1 counter on
   * it." A triggered ability that `derive` writes (`rules/derive-keywords.ts`), with the condition `attackingMostLife` as part of the trigger.
   */
  | { readonly kind: 'dethrone' }
  /**
   * CR 702.121a (Melee; Tifa, Martial Artist): "Whenever this creature attacks, it gets +1/+1 until end of turn for each opponent you attacked this combat." A triggered ability that
   * `derive` writes (`rules/derive-keywords.ts`): a `modifyPt` of the creature by the amount `opponentsAttackedThisCombat`, counted as the ability resolves. Each instance triggers separately.
   */
  | { readonly kind: 'melee' }
  /**
   * CR 702.147a (Decayed, D-478): "This creature can't block" and "When this creature attacks, sacrifice it at end of combat." `derive` expands it into a static
   * `restriction` `cantBlock` of the creature and a triggered ability (`rules/derive-keywords.ts`). Grantable, and a decayed counter gives it (CR 122.1b).
   */
  | { readonly kind: 'decayed' }
  /**
   * CR 702.116a (Myriad, D-151): "Whenever this creature attacks, for each opponent other than defending player, you may create a token that's a
   * copy of this creature that's tapped and attacking that player or a planeswalker they control. Exile the tokens at end of combat." `derive` expands
   * it into a triggered ability of the engine's own `myriad` effect (`rules/myriad.ts`); with two players there is no opponent other than the defending player, so nothing is asked.
   */
  | { readonly kind: 'myriad' }
  /**
   * CR 702.155 (Read ahead, D-151): "Read ahead" on a Saga is "As this Saga enters, choose a number between one and this Saga's final chapter
   * number" and "This Saga enters with the chosen number of lore counters on it" (CR 714.3b, replacement effects that take the place of the lore
   * counter every Saga enters with), and its chapter abilities cannot trigger the turn it entered unless it has exactly the number of lore counters
   * the chapter symbol says (CR 702.155a). The choice is a `chooseOption` decision (`purpose: 'option'`) whose options are "1" to the final chapter.
   * Only a Saga with chapter abilities has it.
   */
  | { readonly kind: 'readAhead' }
  /**
   * CR 702.120a (Escalate, D-145): "Escalate [cost]" means "For each mode you choose beyond the first as you cast this spell, you pay an
   * additional [cost]": a static ability of a modal spell that works on the stack. The cost is added to the total cost of the spell
   * (CR 601.2f) once for each mode chosen beyond the first; a set of modes whose escalate cost the caster could not pay is not offered.
   * Mana only, no {X}. On a face whose spell text is modal and lets more than one mode be chosen (`validateCard`).
   */
  | { readonly kind: 'escalate'; readonly cost: readonly Cost[] }
  /**
   * CR 702.92a (Living weapon, D-139): "When this Equipment enters, create a 0/0 black Phyrexian Germ creature token, then attach this
   * Equipment to it." A triggered ability the engine writes itself (`rules/derive-keywords.ts`); only on an Equipment (`validateCard`).
   */
  | { readonly kind: 'livingWeapon' }
  /**
   * CR 702.110a (Exploit; the rules text was not available to check the number): "When this creature enters, you may sacrifice a creature." The engine expands the keyword
   * (`rules/derive-keywords.ts`) into that triggered ability, whose sacrifice makes the creature "exploit a creature" for its own "When this creature exploits a creature" abilities (the
   * `exploits` trigger). The creature may sacrifice itself.
   */
  | { readonly kind: 'exploit' }
  /**
   * CR 702.156a (Ravenous; the number was not checked against the repository's CR text, which was not available): "This permanent enters with X +1/+1 counters on it. When this
   * permanent enters, if X is 5 or more, draw a card." The X is the one of the spell it came from (CR 107.3m; 0 for a permanent that was not cast). `entersWithCounters` reads
   * the keyword for the counters and the engine expands it into the triggered ability (`rules/derive-keywords.ts`). Only on a card whose mana cost has an {X} (`validateCard`).
   */
  | { readonly kind: 'ravenous' }
  /**
   * CR 702.182a (Job select, D-206): "When this Equipment enters, create a 1/1 colorless Hero creature token, then attach this to it." A triggered
   * ability the engine writes itself (`rules/derive-keywords.ts`), as for Living weapon; only on an Equipment (`validateCard`).
   */
  | { readonly kind: 'jobSelect' };

// ---- Conditions

/**
 * A condition on the game as it is when something is checked (a replacement effect applying as a
 * permanent enters, CR 614.12, a `conditional` effect as it runs, CR 608.2c, or the intervening "if"
 * of a triggered ability, CR 603.4). `controlsAtLeast`
 * counts the battlefield permanents the condition's controller controls that match the filter
 * ("two or more basic lands"; set `other` for "other lands"); `opponentsAtLeast` counts the
 * opponents still in the game.
 */
export type Condition =
  | { readonly kind: 'controlsAtLeast'; readonly filter: ObjectFilter; readonly count: number }
  /**
   * "As long as Kianne's power is even", "... is odd" (Kianne, Corrupted Memory; CR 107.1: the numbers of the game are integers, a power may be below zero; CR 208.1): the power of the permanent the condition belongs to, as it is now through
   * every layer, is an even or an odd number. A permanent with no power meets neither. Read where a rule acts (a permission to cast), never in a layer of `derive`: a static ability takes it
   * only on `castAsThoughFlash` and `castFromTopOfLibrary`.
   */
  | { readonly kind: 'thisPowerParity'; readonly parity: 'even' | 'odd' }
  /**
   * "If you both own and control this creature and a creature named Bruna, the Fading Light" (CR 603.4, 701.42a, D-278): the permanent the ability belongs
   * to is on the battlefield and both owned and controlled by the controller of the ability, and so is another permanent of that card type whose name is
   * `name` (its name as it is now, after copy effects, CR 201.2). Read as the ability triggers and again as it resolves (an intervening "if").
   */
  | { readonly kind: 'ownsAndControlsNamed'; readonly name: string; readonly type: CardType }
  | { readonly kind: 'opponentsAtLeast'; readonly count: number }
  /**
   * "If two or more players have lost the game" (Hot Pursuit, CR 104.3, 800.4a): at least `count` players, whoever they are, have lost the game (they are out of it: a player who
   * lost stays counted for the rest of the game). Read as the ability triggers (an intervening "if", CR 603.4) and again as it resolves.
   */
  | { readonly kind: 'playersLostAtLeast'; readonly count: number }
  /** "An opponent has three or more poison counters" (D-601): true when any opponent meets the threshold. */
  | { readonly kind: 'opponentPoisonAtLeast'; readonly count: number }
  /**
   * CR 702.33d (Kicker): the object was kicked. Read from the spell that is resolving, or, for an
   * ability of a permanent ("When this enters, if it was kicked"), from the permanent, which keeps
   * the fact from the spell it came from (and from its last-known information once it has left).
   */
  | {
      readonly kind: 'kicked';
      /**
       * "If it was kicked with its {G} kicker" (CR 702.33f): only the kicker cost of the face's "Kicker [A] and/or [B]" whose mana is these symbols counts. Absent: any kicker
       * cost (CR 702.33d). Only on a face with `kickerAndOr` and one of its two costs (`validateCard`).
       */
      readonly withKicker?: readonly ManaSymbol[];
    }
  /**
   * "If you cast this spell during your main phase" (CR 505.1, 601.2, issue 244): the spell is on the stack having been cast (not a copy) during a main phase of a turn of its
   * controller. A phase cannot end with a spell on the stack, so the turn's phase and active player as the spell resolves are those it was cast in. Read from the spell.
   */
  | { readonly kind: 'castInOwnMainPhase' }
  /**
   * "If X is 5 or more" (CR 107.3a, 608.2c, issue 233): the X announced for the spell is at least `value` (a whole number of at least 1). Read from the spell as the instruction
   * comes up; a spell with no X in its cost has X 0 and never meets it. Only the effect of a spell.
   */
  | { readonly kind: 'xAtLeast'; readonly value: number }
  /**
   * CR 702.56a (Replicate, D-129): "if a replicate cost was paid for it": the spell was cast with its replicate cost
   * paid at least once. Read from the spell, or from its last-known information once it has left (CR 113.7a).
   * Needs a replicate ability on the card.
   */
  | { readonly kind: 'replicated' }
  /**
   * "If the {1}{B} cost was paid" (Baleful Mastery, CR 118.9, 601.2b, 608.2c): the spell that is resolving was cast for the alternative cost `alternative` names (`payMana`: the face's
   * "You may pay {1}{B} rather than pay this spell's mana cost"). Read from the spell, or from its last-known information once it has left (CR 113.7a); a copy of the spell was cast the
   * same way (CR 707.10c). Only on a face that lists that alternative cost.
   */
  | { readonly kind: 'castForAlternative'; readonly alternative: 'payMana' | 'madness' }
  /**
   * "If this spell was foretold" (CR 702.143a, 702.143c: a spell is foretold when it is cast from exile for its foretell cost): the spell that is resolving was cast for its
   * foretell cost. Read from the spell, or from its last-known information once it has left (CR 113.7a). Only on a face that lists a foretell cost.
   */
  | { readonly kind: 'foretold' }
  /**
   * "If this spell's additional cost was paid" (CR 118.8, 601.2b, 608.2c, 701.68a): the spell was cast with the optional additional cost of its face paid (a `blight` cost with `optional`).
   * Read from the spell as it resolves, or from its last-known information once it has left (CR 113.7a). Only the effect of a spell whose face has such a cost (`validateCard`).
   */
  | { readonly kind: 'additionalCostPaid' }
  /**
   * "If you sacrificed one or more creatures to cast it" (CR 118.8, 701.21a, D-491): the spell was cast with at least one permanent sacrificed for its additional cost
   * (`Cost` `sacrifice` with `anyNumber`). Read from the spell, or from its last-known information once it has left (CR 113.7a). The intervening "if" of the spell's own
   * "When you cast this spell" ability (CR 603.4).
   */
  | { readonly kind: 'sacrificedAsCost' }
  /**
   * "If you control a commander" (CR 903.3d): the condition's controller controls a permanent on the
   * battlefield that is a commander (a card designated as a commander, CR 903.3: a token or a permanent
   * copying a commander is not one). Whose commander it is does not matter. A commander in the
   * command zone, or a spell, is not controlled.
   */
  | {
      readonly kind: 'controlCommander';
      /**
       * "If you control your commander" (D-133, CR 903.3): only a commander that is the condition's controller's own
       * (a card the player designated as their commander, which they own) counts, not another player's commander that
       * they control. Without it, as above, whose commander it is does not matter.
       */
      readonly yours?: true;
    }
  /**
   * "As long as you have 30 or more life", "if you have at least 7 life more than your starting life total" (D-133, CR
   * 119.1, 903.7): the condition's controller's life total (`aboveStarting`: the difference from the life total each
   * player started the game with) compared with a whole number. Without `aboveStarting` the number is not negative; with
   * it, it may be.
   */
  | {
      readonly kind: 'lifeTotal';
      readonly compare: NumberComparison;
      readonly player?: 'opponent';
      readonly aboveStarting?: true;
    }
  /**
   * "As long as an opponent's life total is less than half their starting life total" (CR 119.1, 103.4, 903.7, 107.1c: half of an odd number is a fraction): some player still in the game,
   * an opponent of the condition's controller (`player`: `opponent`) or the controller itself (absent), has a life total below half the life total the players started the game with
   * (`GameSettings.startingLife`, the same for every player). Read from the seat's life as it is now, so a static ability reads it continuously.
   */
  | { readonly kind: 'lifeBelowHalfStarting'; readonly player?: 'opponent' }
  /**
   * "As long as it's untapped", "if this is a Zombie" (D-133): the permanent the condition belongs to (`this`) matches
   * the filter (its types, subtypes, colors, tapped status, ...), read as it is now, or as it last was when it has left.
   * The filter's `zone`, `owner` and `controller: 'opponent'` have no meaning here: it is checked against the one
   * permanent, as its controller's.
   */
  | { readonly kind: 'thisMatches'; readonly filter: ObjectFilter }
  /**
   * "It had a -1/-1 counter on it" (CR 702.79a Persist, 702.93a Undying): the source of the ability has at
   * least one counter of the kind, as it is now or, once it has left the battlefield, as it last existed
   * (CR 603.10a, 113.7a). "If it had no -1/-1 counters" is `not` of this.
   */
  | {
      readonly kind: 'sourceHasCounter';
      readonly counter: string;
      /** "If it has four or more quest counters on it" (CR 122.1, 603.4, Earthbender Ascension): at least this many counters of the kind (1 when left out). */
      readonly atLeast?: number;
    }
  /**
   * "That creature's power is greater than this creature's power and/or that creature's toughness is greater
   * than this creature's toughness" (CR 702.100a, Evolve, D-120): the trigger's subject (the creature that
   * entered) against the source of the ability. Both are read as they are now, or from last-known
   * information if one has left (CR 113.7a); a source with no power or toughness (a noncreature permanent,
   * CR 702.100c) is never exceeded. Only valid as the intervening "if" of an `entersBattlefield` trigger.
   */
  | {
      readonly kind: 'subjectGreaterPt';
      /**
       * "If it has greater power than ~" (Federation Fleet deck, group D; CR 208.1, 603.4, 702.100a): only the power is compared, not the toughness. Left out, it is Evolve's
       * "power and/or toughness".
       */
      readonly onlyPower?: true;
    }
  /**
   * "If that player controls more lands than you" (D-229, CR 603.4, 109.4): the controller of the object whose event caused the trigger (the land that
   * entered, `triggerSubject`) has a greater `stat` than the controller of this ability. Read as the ability triggers and again as it resolves (an
   * intervening "if"), the subject as it is or as it last was. Only the intervening "if" of a trigger that has a permanent as its subject
   * (`entersBattlefield`, `landfall`, `dies` and the like); fails when there is none.
   */
  | { readonly kind: 'subjectControllerHasMore'; readonly stat: PlayerStat }
  /**
   * "Draw a card if you control that creature. If you don't control it, its controller loses 1 life." (Auntie Ool, Cursewretch; CR 603.10a, 608.2h, 109.4): the controller of this
   * ability controls the permanent whose event caused the trigger, read as it is or as it last was once it has left (the controller it had then). `not` of it is "if you don't
   * control it". Read in a conditional effect, or as the intervening "if", of a trigger about a permanent (`entersBattlefield`, `dies`, `countersAdded` and the like); false where
   * there is none.
   */
  | { readonly kind: 'subjectControlledByYou' }
  /**
   * "If that creature had to attack this combat" (Firkraag, Cunning Instigator; CR 508.1d, 701.15b): the creature the trigger is about was required to attack as the attackers of the
   * combat in progress were declared (a goad, "attacks each combat if able") and was able to. False when it was not in that combat, and outside combat. Valid as the intervening "if" of
   * a trigger about a permanent, or in a conditional effect of one.
   */
  | { readonly kind: 'subjectHadToAttack' }
  /**
   * "When enchanted creature dies, if that creature was a Horror, ..." (Endless Evil; CR 603.4, 603.10a, 113.7a): the permanent whose event caused the trigger matches `filter`, as it
   * is now or as it last was once it has left (a creature that died is read with the types it had on the battlefield). The filter describes the object: it names no zone, controller or
   * owner. Read as the ability triggers and again as it resolves, in the intervening "if" or a conditional effect of a trigger about a permanent; false where there is none.
   */
  | { readonly kind: 'subjectMatches'; readonly filter: ObjectFilter }
  /**
   * "If its power is greater than each other creature's power" (Selvala, Heart of the Wilds; CR 603.10a, 113.7a, 208.1, 608.2c): the `stat` of the permanent whose event caused the trigger (as it
   * is now, or as it last was once it has left) is greater than that of every other battlefield permanent the `filter` matches, whoever controls it. The permanent itself is left
   * out; one with no such stat (a noncreature has no power) is left out too. With no other such permanent it holds. False where the trigger has no permanent. Where it may stand is as for
   * `subjectStat`: a conditional effect of a trigger about a permanent. The filter names no zone, controller or owner.
   */
  | {
      readonly kind: 'subjectGreaterThanEach';
      readonly filter: ObjectFilter;
      readonly stat: 'power' | 'toughness';
    }
  /**
   * "If its toughness was less than 1" (Massacre Girl, Known Killer; CR 603.10a, 113.7a, 208.1): the power or toughness of the permanent whose event caused the trigger against a
   * whole number, as it is or as it last was once it has left (a creature put into a graveyard by state-based actions for a toughness of 0 or less is read with that toughness, which
   * may be negative: `atMost` 0 is "less than 1"). Where it may stand is as for `subjectControlledByYou`; false where there is no such permanent.
   */
  | {
      readonly kind: 'subjectStat';
      readonly stat: 'power' | 'toughness';
      readonly compare: NumberComparison;
    }
  /**
   * "If you put a counter on a creature this turn" (Lasting Tarfire; CR 122.6, 603.4): the controller of this ability has put at least one counter, of the kind `counter` names (any
   * kind when left out), on a permanent of the card type `onType` (any when left out) this turn, as the turn log recorded it (`TurnLog.countersPut`: the counters a player is
   * recorded as putting, `counterAdded` events with a `by`, on a permanent with that card type as it got them). Counters put by the controller's opponents, counters that came with
   * no player putting them (a creature's wither damage) and counters put in an earlier turn do not count.
   */
  | {
      readonly kind: 'putCountersThisTurn';
      readonly counter?: string;
      readonly onType?: CardType;
    }
  /**
   * "At the beginning of your end step, if a counter was put on this creature this turn" (Wakka, Devoted Guardian; CR 122.6, 603.4): at least one counter, of the kind `counter` names (any
   * kind when left out), was put on the permanent that has the ability this turn by anyone (or by no player, as a wither source does), as the turn log recorded it
   * (`TurnLog.countersPutOn`). Counters put on it in an earlier turn, or on another permanent, do not count.
   */
  | { readonly kind: 'counterPutOnThisThisTurn'; readonly counter?: string }
  /**
   * "Put a +1/+1 counter on that creature if its power is less than ~'s power. Otherwise, put a +1/+1 counter on ~." (Shelinda, Yevon Acolyte; CR 208.1, 608.2c, 113.7a): the power of the
   * permanent whose event caused the trigger (as it is now, or as it last was once it has left) is less than the power of the permanent that has the ability (as it is, or as it last was).
   * Read as the instruction comes up (a conditional effect of a trigger about a permanent); false where either has no power.
   */
  | { readonly kind: 'subjectPowerLessThanThis' }
  /**
   * "If that player controls more creatures than you" (CR 603.4, 110.2; the Bruna deck, Keeper of the Accord): the player the event of the trigger is
   * about (`triggerPlayer`: the active player of a `step`, `upkeep` or `endStep` trigger, the player who drew, who cast, ...) has a greater `stat` than
   * the controller of this ability. Read as the ability triggers and again as it resolves (an intervening "if"), so the player stays on the stack
   * with the ability. Only the intervening "if" of a trigger whose event is about a player; fails when there is none.
   */
  | { readonly kind: 'triggerPlayerHasMore'; readonly stat: PlayerStat }
  /**
   * "If it isn't that player's turn" (Tataru Taru, CR 603.4, 500.1: the active player is the player whose turn it is; `not` of this): the player the event of the trigger is about
   * (`triggerPlayer`: the player who drew, who cast, ...) is the active player. Read as the ability triggers and again as it resolves (an intervening "if"), so the player stays on the
   * stack with the ability. Only the intervening "if" of a trigger whose event is about a player; fails when there is none.
   */
  | { readonly kind: 'triggerPlayerTurn' }
  /**
   * "If the player is your opponent" (Fevered Visions; CR 603.2b, 102.2, 608.2c): the player the event of the trigger is about (`triggerPlayer`: the active player of a step
   * trigger, the player who drew, ...) is an opponent of the controller of the ability, as the instruction comes up. False when there is no such player. Only in a `conditional`
   * effect of a triggered ability whose event is about a player, not an intervening "if" (which would read the player as the ability triggers).
   */
  | { readonly kind: 'triggerPlayerIsOpponent' }
  /**
   * "If the player ... has four or more cards in hand" (Fevered Visions; CR 402.1, 119.1, 608.2c): the player the event of the trigger is about has a `stat` that meets `compare`,
   * as the instruction comes up (the number of cards in their hand, their life total, the creatures or lands they control). False when there is no such player. Only in a
   * `conditional` effect of a triggered ability whose event is about a player, as `triggerPlayerIsOpponent`.
   */
  | {
      readonly kind: 'triggerPlayerStat';
      readonly stat: PlayerStat;
      readonly compare: NumberComparison;
    }
  /**
   * "Unless they control a commander" (Crimson Honor Guard; CR 903.3d, 608.2c; `not` of this): the player the event of the trigger is about (`triggerPlayer`) controls a permanent on the
   * battlefield that is a commander (whose commander it is does not matter), as the instruction comes up. False when there is no such player. Only in a `conditional` effect of a triggered
   * ability whose event is about a player, as `triggerPlayerIsOpponent`.
   */
  | { readonly kind: 'triggerPlayerControlsCommander' }
  /**
   * "As long as there are fewer than eight cards in your graveyard" (D-229, CR 404.1): the number of cards in the graveyard of the controller of the thing
   * that asks meets the comparison (`atMost` 7 is "fewer than eight"). It reads no characteristic, so a static ability that works in layer 4 may have it.
   */
  | {
      readonly kind: 'cardsInGraveyard';
      readonly compare: NumberComparison;
      /**
       * "If an opponent has seven or more cards in their graveyard" (Into the Story, CR 404.1, 102.2): instead of the controller's graveyard, some opponent still in the game (CR 800.4a)
       * has a graveyard whose number of cards meets the comparison, each opponent's own graveyard counted separately, never the sum. Left out, the controller's.
       */
      readonly player?: 'anOpponent';
    }
  /**
   * "As long as there are no cards in your library", "while your library has no cards in it" (D-331, CR 401.1): the number of cards in the library of the
   * controller of the thing that asks meets the comparison (`atMost` 0 is "no cards"). Like `cardsInGraveyard` it reads no characteristic, so a static
   * ability that works in layer 4 or 7b may have it; it is also the `while` of a `skipDraw` replacement.
   */
  | { readonly kind: 'cardsInLibrary'; readonly compare: NumberComparison }
  /**
   * "If a player has one or fewer cards in hand" (Lorehold group 3, CR 402.1, 603.4): some player still in the game, the controller or an opponent, has a number of cards in hand that
   * meets the comparison (`atMost` 1 is "one or fewer"). Read as the ability triggers and again as it resolves (an intervening "if"); a player who has left the game has no hand to count.
   */
  | { readonly kind: 'aPlayerCardsInHand'; readonly compare: NumberComparison }
  /**
   * "If it escaped", "unless it escaped" (CR 702.138b, D-124): the spell that is resolving, or the permanent (and
   * its last-known information once it has left), was cast from a graveyard with an escape ability.
   * "Unless it escaped" is `not` of this. Only on a face that lists an escape cost.
   */
  | { readonly kind: 'escaped' }
  /**
   * "If this permanent came under your control since the beginning of your last upkeep" (CR 702.30a Echo, D-127):
   * the source of the ability is on the battlefield under the control of the condition's controller, and it came
   * under that control (CR 302.6: its timestamp, `GameObject.timestamp`) after the beginning of the controller's
   * previous turn (`SeatState.previousTurnStartTimestamp`; nothing can happen between the start of a turn and its
   * upkeep, CR 502.4). Read as the ability triggers and again as it resolves (CR 603.4); a source that has left
   * the battlefield fails it, so the ability is removed. Only the intervening "if" of an `upkeep` or `step` trigger
   * of "your upkeep".
   */
  | { readonly kind: 'cameUnderControlSinceLastUpkeep' }
  /**
   * "If creatures you control have total power 8 or greater", "if you have seven or more creature cards in your
   * graveyard" (D-131): any state-reading amount compared with a whole number, as it is when the condition is read
   * (CR 603.4: as the ability triggers and as it resolves, for an intervening "if"). `amount` is a count of objects
   * (`countOf`), an `aggregate`, a `devotion`, `commanderColors`, `countersOn` of `this`, `opponentsWithMore`, or a
   * `half`, `multiple` or `sum` of those: nothing that needs a target, an X, a trigger subject or an earlier
   * instruction.
   */
  | { readonly kind: 'amountIs'; readonly amount: Amount; readonly compare: NumberComparison }
  /**
   * "If you control a prime number of lands" (Zimone, All-Questioning): a state-reading amount (as for `amountIs`) is a prime number, a whole number of 2 or more that has no divisor
   * but 1 and itself (2, 3, 5, 7, 11, ...); 0 and 1 are not prime. Read as it is when the condition is read (CR 603.4: as the ability triggers and as it resolves, for an intervening "if").
   * There is no comprehensive rule for it: the card says what a prime number is in its reminder text.
   */
  | { readonly kind: 'amountIsPrime'; readonly amount: Amount }
  /**
   * "If you're the monarch", "if an opponent is the monarch" (CR 725, D-131): the holder of the designation is one of
   * the players `player` names (relative to the controller of the thing that asks: `you`, `eachOpponent`, ...). A
   * designation is something a player has, not a permanent or an emblem (CR 725.1: "the monarch is a designation");
   * today only the monarch. Nobody has it
   * until an effect gives it (CR 725.1).
   */
  | {
      readonly kind: 'playerHasDesignation';
      readonly player: PlayerSelector;
      readonly designation: Designation;
    }
  /**
   * "Max speed -- [ability]", "if you have max speed" (CR 702.178a, 702.179e): one of the players `player` names has max speed (speed 4, `SeatState.speed`). A player with no speed
   * does not (CR 702.179b). A static ability may use it (a designation-like read that no layer changes) and so may an activated or a mana ability (`activateOnlyIf`).
   */
  | { readonly kind: 'maxSpeed'; readonly player: PlayerSelector }
  /**
   * "Activate only if you've completed a dungeon" (Sarevok's Tome, CR 309.7, 701.49c): one of the players `player` names has completed a dungeon at some time in the game
   * (`SeatState.dungeonsCompleted`). A condition has no targets and reads no trigger subject.
   */
  | { readonly kind: 'completedDungeon'; readonly player: PlayerSelector }
  /**
   * "Activate only if this Class is level 1" (CR 716.2a, 716.2d, D-235): the source permanent is at level `level` now; a permanent with no level is at level 1.
   * Read for the permanent the ability belongs to (an activated ability's `activateOnlyIf`).
   */
  | { readonly kind: 'classLevelIs'; readonly level: number }
  /**
   * "If it's a Zombie card", "if it's an Angel" (D-135): an object a reference names against a filter, as it is now or as it
   * last was if it has left (CR 113.7a, 608.2h): the target of a spell whose card an earlier instruction moved is read as it
   * was when it left, so "return target creature card from your graveyard to your hand. If it's a Zombie card, draw a card"
   * reads the card whatever zone it is in now. Only in a `conditional` effect (`validateCard`), with a `target` or `moved`
   * reference, or (D-149, "If that land is a Plains") the `triggerSubject` of a trigger whose subject is a permanent; the filter names no zone,
   * controller or owner (it describes the object). D-646 (CR 202.3, 608.2h, "If that spell's mana value is 5 or greater"): also the `triggerSubject` of a `castSpell` trigger, the spell
   * that was cast, as it is on the stack or as it last was once it has left (its `manaValue` filter counts the X announced).
   * `inZone` (D-412, "If you put a Town card into your hand this way", CR 608.2c, 400.7j): the object must also be in that zone as it is now (or was, once it has
   * left): the card an earlier instruction put into the hand or exiled, not one that went anywhere else. Only in a `conditional` effect (a static ability does not read it).
   */
  | {
      readonly kind: 'objectMatches';
      readonly of: ObjectRef;
      readonly filter: ObjectFilter;
      readonly inZone?: 'hand' | 'exile';
      /**
       * "If at least one Zombie card is milled this way" (issue 159, CR 608.2c, 400.7j): with `of: moved`, true when any of the objects the instruction before it
       * moved matches the filter, not only the first. Only with the `moved` reference. The filter may say `sharesCardTypeWith: 'triggerSubject'` in the effect of a trigger about a cast
       * spell ("if any of those cards shares a card type with that spell", CR 205.2a, 608.2c).
       */
      readonly any?: true;
    }
  /**
   * "If another opponent controls one or more nonland permanents that spell could target" (Exterminator Magmarch, CR 603.4, 707.10e, 115.3): the spell the reference names (the `triggerSubject` of
   * a `castSpell` trigger, as it is on the stack) could be aimed, in every instance of the word "target" its chosen targets stand for, at a permanent `filter` names (read for the controller of
   * the ability, with the source of the ability as the source) that is a legal target for the controller of the ability (hexproof, shroud, protection and the wording of the slot count). With
   * `exceptTargetController` the permanents controlled by a player who controls an object the spell targets are left out ("another opponent"). False when the spell has left the stack.
   */
  | {
      readonly kind: 'spellCouldTarget';
      readonly spell: ObjectRef;
      readonly filter: ObjectFilter;
      readonly exceptTargetController?: true;
    }
  /**
   * "If the discarded card was a creature card" (Moria Scavenger, CR 602.2b, 701.9a, 608.2h): the card the cost of this activated ability discarded matches the filter, as it is in
   * the graveyard or as it last was once it has left (a card discarded for madness is in exile). With several discarded cards, any of them. The filter describes the card (type,
   * subtype, color, ...): no zone, controller, owner or stackKind. Only in a `conditional` effect of an activated ability whose cost discards cards from the hand (`validateCard`).
   */
  | { readonly kind: 'discardedAsCostMatches'; readonly filter: ObjectFilter }
  /**
   * "Then discard a card unless that land had a nonbasic land type" (Wonderscape Sage, CR 602.2b, 118.3, 608.2h): the permanent the cost of this activated ability returned to its
   * owner's hand matches the filter, as it last was on the battlefield (last-known information, CR 113.7a: the subtypes it had there, not the card it became in the hand). With several
   * returned permanents, any of them. The filter describes the permanent (type, subtype, ...): no zone, controller, owner or stackKind. Only in a `conditional` effect of an activated
   * ability whose own cost returns a permanent to its owner's hand (`validateCard`).
   */
  | { readonly kind: 'returnedAsCostMatches'; readonly filter: ObjectFilter }
  /**
   * "During your first, second, or third turn of the game" (CR 500.1, D-149): it is the turn of the player the condition is read for and
   * the number of turns they have had, this one included, satisfies the comparison (`atMost` 3 is the first three).
   */
  | { readonly kind: 'ownTurnNumber'; readonly compare: NumberComparison }
  /**
   * "You control three or more lands with the same name" (D-149): among the battlefield permanents the condition's controller controls that match
   * `filter`, at least `count` share a name (as the permanents have it now, after copy effects: two basic Plains, or a Plains and a copy of
   * one). `filter` names no zone or controller.
   */
  | { readonly kind: 'sameNameAtLeast'; readonly filter: ObjectFilter; readonly count: number }
  /**
   * "None of those creatures attacked you" (CR 508.1b, D-149): at least one of the creatures declared as attackers in the event of an
   * `attackBatch` trigger was declared as attacking the controller of this ability as a player (not a planeswalker or a battle they
   * control). It reads the declaration, so a creature removed from combat since still counts. "None of those creatures attacked you" is
   * `not` of this. Valid only in the effect of an `attackBatch` trigger (`validateCard`).
   */
  | { readonly kind: 'attackersAttackedYou' }
  /**
   * "If two or more of those creatures are attacking you and/or planeswalkers you control" (CR 508.1b, 603.4, D-643): at least `count` of the creatures declared as
   * attackers in the event of an `attackBatch` trigger were declared attacking the controller of this ability as a player or a planeswalker that controller controlled
   * as they were declared (a battle is not counted). It reads the declaration, so a creature removed from combat since still counts. Only the intervening "if" of an
   * `attackBatch` trigger (`validateCard`): it is read as the attack is declared and again as the ability resolves, from the declaration.
   */
  | { readonly kind: 'attackersAtYouAtLeast'; readonly count: number }
  /**
   * "If that opponent has more life than another of your opponents" (CR 603.4, 508.6, D-648): the player a `playerAttacksOpponent` trigger is about has more life than at least one
   * other opponent of the controller who is still in the game (the controller's own life is not compared). Only the intervening "if" of such a trigger (`validateCard`): it is read
   * as the attack is declared and again as the ability resolves, from the player the declaration attacked.
   */
  | { readonly kind: 'attackedHasMoreLifeThanOtherOpponent' }
  /**
   * "If this is the second time this ability has resolved this turn" (Galadriel group 1, Elrond, Lord of Rivendell; CR 608.2c, 603.4): the triggered ability this
   * effect belongs to, counted with every other time it has begun to resolve this turn for the same permanent (a resolution is counted as it begins, so this one is
   * included: the second resolution reads 2; a countered ability never resolves and is not counted), has resolved exactly `times` times. Two abilities of one
   * permanent that have the same effect count together (the engine writes "~ or another creature enters" as one ability for each of its two events, and they are one
   * printed ability). Only in a `conditional` effect of a triggered ability (`validateCard`); the engine keeps the count (`TurnLog.resolved`) only for an ability that reads it.
   */
  | { readonly kind: 'abilityResolvedTimes'; readonly times: number }
  /**
   * "If you chose a creature other than ~ as your Ring-bearer" (Galadriel group 1, Galadriel of Lothlorien; CR 701.54a, 701.54d): the creature the Ring tempted its
   * controller to choose, the event of this `ringTempted` trigger, is a creature (the player chose one: with no creature to choose nothing was chosen) and, with `other`,
   * is not the permanent with this ability. Read as the ability triggers and again as it resolves (CR 603.4), from the choice of that tempting. Only the intervening "if"
   * of a `ringTempted` trigger (`validateCard`).
   */
  | { readonly kind: 'ringBearerChosen'; readonly other?: true }
  /**
   * "If you do" (CR 603.12, 608.2c, D-135, as Learn reads in CR 701.48a): the player did what the nearest `may` effect before it in the same sequence
   * offered (it was accepted and the doing happened). False when it was declined or could not be done. Only in a
   * `conditional` effect that follows a `may` in its sequence.
   */
  | { readonly kind: 'didPrevious' }
  /**
   * "If the total mana value of the cards exiled this way is 13 or less" (CR 202.3, 608.2c, D-661, Dance with Calamity): the mana values of the cards the earlier effects of
   * this resolution moved (`moved`), added together, compare as `compare` says. The mana value of a card in exile is that of the card (CR 202.3: a split card the two halves'
   * costs together, CR 202.3d; the front face of a double-faced card, CR 202.3b; an {X} is 0 where the card is not on the stack, CR 202.3e), and a land counts 0. A card of `moved`
   * that is no longer there counts 0; with no card the total is 0. Only in a `conditional` effect that follows a moving effect in its sequence.
   */
  | { readonly kind: 'movedTotalManaValue'; readonly compare: NumberComparison }
  /**
   * "If two cards that share all their card types were milled this way" (CR 205.2a, 608.2c, Demonic Covenant): among the cards the earlier effects of this resolution moved (`moved`:
   * the cards a `mill` put into a graveyard), at least two have the same card types, no more and no fewer (supertypes and subtypes are not card types: a creature and a legendary
   * creature share all their card types; a land and an artifact land do not). A card of `moved` that is no longer there is read as it last was; with fewer than two cards the test is false.
   * Only in a `conditional` effect that follows a moving effect in its sequence.
   */
  | { readonly kind: 'movedShareAllCardTypes' }
  /**
   * "If that card's mana value is less than or equal to the number of experience counters you have" (CR 202.3, 608.2c, Meren of Clan Nel Toth): the mana value of the
   * object `of` names (a target, the object that was moved or the one that caused the trigger; as it is, or as it last was, CR 608.2h; an {X} counts 0 anywhere but on
   * the stack, CR 202.3e) is at most `amount`, a state amount read now. False when `of` names nothing. Only in a `conditional` effect.
   */
  | { readonly kind: 'manaValueAtMostAmount'; readonly of: ObjectRef; readonly amount: Amount }
  /**
   * "Put a +1/+1 counter on it if the exiled card's mana value is 4 or greater" (CR 202.3, 608.2c, 608.2h, Summoner's Sending): the mana value of the object `of` names (read as
   * `manaValueAtMostAmount` reads it, from last-known information when it has moved) is at least `amount`, a state amount read now. False when `of` names nothing. Only in a `conditional` effect.
   */
  | { readonly kind: 'manaValueAtLeastAmount'; readonly of: ObjectRef; readonly amount: Amount }
  /**
   * "Exile target creature if its power is less than or equal to the revealed card's power" (CR 208.1, 608.2c, 608.2h, Titan's Presence): the power of the object `of` names (a target, as it
   * is now) is at most `amount`, a state amount read now. False when `of` names nothing or the object has no power. Only in a `conditional` effect.
   */
  | { readonly kind: 'powerAtMostAmount'; readonly of: ObjectRef; readonly amount: Amount }
  /**
   * "If a creature card was discarded this way" (D-210, CR 608.2c): the `thisWay` count `what` of this same resolution is at least `count`. Only in a
   * `conditional` effect after an effect that makes the count (`discardedCreature` and `discardedNoncreature` after a discard).
   */
  | { readonly kind: 'thisWayAtLeast'; readonly what: ThisWayKind; readonly count: number }
  /**
   * "If that creature dies this way" (Saw in Half, CR 700.4, 608.2c, 608.2h): the object `of` names (a target of the spell) was destroyed by a `destroy` effect earlier in this
   * resolution and went to a graveyard as a result, as it last existed (a token, which goes to the graveyard and then ceases to exist, counts). It is false when the destroy did nothing
   * (indestructible, regenerated) or the creature was exiled or otherwise moved instead of dying. Only in a `conditional` effect after a `destroy` of the same sequence.
   */
  | { readonly kind: 'diedThisWay'; readonly of: ObjectRef }
  /**
   * "If the gift was promised" (CR 702.174k, D-135): the spell was cast with its gift cost paid (an opponent chosen), or the
   * permanent came from such a spell. Read from the spell on the stack, from the permanent that remembers it, or from last-known
   * information once either has left (CR 113.7a), as `kicked` is. The face must have the Gift keyword (`validateCard`).
   */
  | { readonly kind: 'giftPromised' }
  /**
   * "If its offspring cost was paid" (CR 702.175a, 603.4): the spell was cast with its offspring cost paid, or the permanent came from such a spell. Read from the spell on the
   * stack, from the permanent that remembers it, or from last-known information once either has left (CR 113.7a), as `kicked` is. Written by the engine for the Offspring
   * keyword, which the face must have (`validateCard`).
   */
  | { readonly kind: 'offspringPaid' }
  /**
   * "If an opponent controls four or more nonbasic lands" (D-135): some one opponent of the controller controls at least
   * `count` permanents on the battlefield that match the filter (not the opponents together). `filter` names no zone or
   * controller.
   */
  | {
      readonly kind: 'opponentControlsAtLeast';
      readonly filter: ObjectFilter;
      readonly count: number;
    }
  /**
   * "If you control the artifact with the greatest mana value or tied for the greatest mana value", "if you control the creature with
   * the greatest power" (D-139): among all the battlefield permanents the filter matches, whoever controls them, the one or ones with
   * the largest `stat` (as `derive` gives it now; a permanent with no such stat, a noncreature's power, is left out); true when the
   * condition's controller controls one of those, so a tie counts for both. Nobody matched makes it false. The filter sets no
   * `controller` (it is the condition that names "you" and "anyone"), no zone other than the battlefield and no `owner`.
   */
  | {
      readonly kind: 'controlsGreatest';
      readonly filter: ObjectFilter;
      readonly stat: 'power' | 'toughness' | 'manaValue';
    }
  /**
   * "When this artifact enters during the declare attackers step" (D-139, CR 500.1, 506.1): true while the game is in that step of
   * any turn. Read where the condition is read, so as an `interveningIf` it holds when the event happens and again as the ability
   * resolves: the stack empties before a step ends (CR 117.4, 500.2), so that is the same step.
   */
  | { readonly kind: 'duringStep'; readonly step: CombatStep }
  /**
   * "Cast this spell only before combat or during combat before blockers are declared." (Berserker's Frenzy, CR 500.1, 506.1, 509.1): true in the untap, upkeep, draw and precombat main
   * steps, the beginning of combat step and the declare attackers step of any turn: every step before the declare blockers step. In a later step (a postcombat main phase, or the
   * declare blockers step on) it is false, so a `cantCastThis` with its negation is the restriction.
   */
  | { readonly kind: 'beforeBlockers' }
  /**
   * "Whenever a land you control enters, if it's your main phase, ..." (D-187, CR 505.1): true while the game is in the precombat or the postcombat
   * main phase of a turn of the condition's controller. Read where the condition is read, so as an `interveningIf` it holds when the event happens and
   * again as the ability resolves (CR 603.4); the stack empties before a phase ends (CR 117.4), so that is the same phase.
   */
  | { readonly kind: 'yourMainPhase' }
  /**
   * "If it's your combat phase, there is an additional combat phase after this phase." (issue 144, CR 506.1, 500.8): true while the game is in the combat phase of a turn of
   * the condition's controller. Read where the condition is read; the stack empties before a phase ends (CR 117.4), so a spell resolving in a combat step is read in that phase.
   * `first` (Tifa, Martial Artist: "If it's the first combat phase of your turn"): it is also the first combat phase of this turn to have begun (`TurnLog.combatPhases`), an additional one counting as a combat phase.
   */
  | { readonly kind: 'yourCombatPhase'; readonly first?: true }
  /**
   * "During your turn, equipped creature has flying." (CR 611.3a, 613.8, D-206): true while the active player is the controller of the ability
   * or static ability. The active player is no characteristic and no layer changes it, so a static ability may read it. Read where the condition is
   * read (a static ability's `condition` each time its effect is looked at; an `interveningIf` as the event happens and as the ability resolves).
   */
  | { readonly kind: 'yourTurn' }
  /**
   * "During each opponent's end step, you may cast spells as though they had flash." (CR 513.1, 601.3b, 611.3a): true while the game is in the end step of a turn of an
   * opponent of the condition's controller (the active player is another player). Read where the condition is read: by the permission of a `castAsThoughFlash` static
   * ability (`rules/legality.ts`) and as an `interveningIf` as the event happens and as the ability resolves; the stack empties before a step ends (CR 117.4).
   */
  | { readonly kind: 'opponentsEndStep' }
  /**
   * "Activate only during your upkeep." (Eternal Dragon; CR 503.1, 602.5b): true while the game is in the upkeep step of a turn of the condition's controller. Read where the
   * condition is read (an activation restriction as the ability is activated).
   */
  | { readonly kind: 'yourUpkeep' }
  /**
   * "Activate only during the end of combat step." (Desert; CR 511.1, 602.5b): true while the game is in the end of combat step of any turn. Read where the condition is read (an
   * activation restriction as the ability is activated).
   */
  | { readonly kind: 'endOfCombatStep' }
  /**
   * "As long as you've sacrificed a nontoken permanent this turn" (Evendo Brushrazer, CR 701.21a, 603.4, 611.3a): the controller of the ability has sacrificed at least one permanent this turn
   * that `types` (each of them) and `token` describe, as it was as it was sacrificed (a permanent that has left since still counts), read from the turn log
   * (`TurnLog.sacrificed`). With neither, any permanent. A token is a permanent too (CR 111.1), so `token: false` is "nontoken". No layer changes it, so a static ability may read it.
   */
  | {
      readonly kind: 'sacrificedThisTurn';
      readonly types?: readonly CardType[];
      readonly token?: boolean;
    }
  /**
   * "If a card left your graveyard this turn" (CR 603.4, 400.7, D-206): a card of the controller's (owned by them) left a graveyard, to any zone, since
   * the turn began (a card cast from it, exiled, returned, shuffled in; a card that moved on from there is a new object and counts once, as it left).
   * Read from the turn log, so it is read as the event happens and again as the ability resolves.
   */
  | { readonly kind: 'cardLeftYourGraveyard' }
  /**
   * "If you descended this turn" (Enterprising Scallywag; the Descend rule is not verified against the CR text here, CR 603.4, 404.1, 400.7): a permanent card owned by the controller
   * was put into their graveyard from anywhere since the turn began (a token is not a card). Read from the turn log, as the event happens and again as the ability resolves.
   */
  | { readonly kind: 'descendedThisTurn' }
  /**
   * "If you played a land this turn" (River of Tears, CR 305.1, 305.2): the controller has played a land since the turn began (`SeatState.landsPlayedThisTurn`, which counts the
   * land plays of the player, as the special action or as an effect says, and starts again at 0 every turn). A land another player played, or a land put onto the battlefield
   * without being played, does not count. Read as the instruction or the mana ability is used.
   */
  | { readonly kind: 'playedLandThisTurn' }
  /**
   * "If at least four mana was spent to cast it" (CR 601.2h, 603.4, D-206): the spell that caused a cast trigger (its `triggerSubject`) was cast with at
   * least `count` mana spent on its cost in all (the mana of Convoke, Improvise and Delve and life paid for Phyrexian mana are not counted, as
   * for `manaSpent`). Only in the intervening "if" of a `castSpell` trigger.
   */
  | { readonly kind: 'manaSpentAtLeast'; readonly count: number }
  /**
   * "If the amount of mana spent to cast it was less than its mana value" (Ancient Cellarspawn, CR 601.2h, 202.3, 603.4): the spell that caused a cast trigger (its `triggerSubject`) was cast
   * with less mana spent on its cost (`StackData.manaSpent.total`: what Convoke, Improvise and Delve paid and life paid for Phyrexian mana are not counted) than its mana value, which counts
   * the X the spell was cast with while it is on the stack (CR 202.3e) and, once it has left the stack (countered, resolved), is its last-known information (CR 113.7a, 608.2h); a spell cast
   * for free has spent 0. Only in the intervening "if" of a `castSpell` trigger of other spells, read as the event happens and again as the ability resolves.
   */
  | { readonly kind: 'manaSpentLessThanManaValue' }
  /**
   * "If mana from a Treasure was spent to cast it" (Smaug, Wicked Worm, CR 601.2h, 603.4, 205.3i): the spell that caused a cast trigger (its `triggerSubject`) was paid, in part, with
   * mana that a source with the subtype `subtype` made (`StackData.manaSpent.fromSubtypes`, as the filter `manaSpentFromSubtype` reads it). A copy of a spell was not cast and has none
   * (CR 707.10). Only in the intervening "if" of a `castSpell` trigger, or "if" of its effect, like `manaSpentAtLeast`.
   */
  | { readonly kind: 'manaSpentFromSubtype'; readonly subtype: string }
  /**
   * "If at least three colorless mana was spent to cast this spell" (Desecrate Reality, CR 106.1, 601.2h, 608.2c): the source, a spell on the stack (or what it was as it left it), was
   * cast with at least `count` colorless mana among the mana spent on its cost (`StackData.manaSpent.colorless`: mana that was paid as {C}, a colorless mana of a land or any other source;
   * the mana of Convoke, Improvise and Delve and life paid for Phyrexian mana are not counted). A copy was not cast and has none (CR 707.10). Read in the effect of the spell itself.
   */
  | { readonly kind: 'colorlessManaSpentAtLeast'; readonly count: number }
  /**
   * "If this spell was cast from a graveyard" (CR 601.2, 603.4, D-206): the source, a spell on the stack (or what it was as it left it), was cast from
   * `zone`: a card cast with Flashback or any other permission from its owner's graveyard is cast from the graveyard.
   */
  | { readonly kind: 'castFromZone'; readonly zone: Zone }
  /**
   * "If you've cast another spell named ~ this game" (CR 601.2i, 400.7; Approach of the Second Sun): the controller has cast a spell with the source's name, other than the source itself,
   * at any time this game (`GameState.spellsCastThisGame`). Another object: the same card cast on a later turn counts, a copy of a spell is not cast and never does (CR 707.10), and a spell
   * that was countered or has left the stack still counts. Read in the effect of the spell itself.
   */
  | { readonly kind: 'castAnotherSameNameThisGame' }
  /**
   * "When this creature enters, if you cast it, ..." (CR 601.2a, 603.4): the source, a permanent that has just entered (or what it was as it left), came from a spell that
   * was cast (from any zone), not from an effect that put it onto the battlefield and not from a copy of a spell. The intervening "if" of an enters trigger of the permanent itself,
   * or (with `from`) the "if" of an instruction of that trigger's effect, read as it resolves (CR 608.2c).
   */
  | {
      readonly kind: 'wasCast';
      /** "Then if you cast it from your hand, ..." (Amped Raptor, CR 601.2a, 608.2c): the spell was cast from its caster's hand (`GameObject.castFrom`). Left out, from any zone. */
      readonly from?: 'hand';
    }
  /**
   * "This spell costs {3} less to cast if it targets a tapped creature" (CR 601.2c, 601.2f, D-207): at least one of the targets the source spell has chosen
   * is an object the filter matches (a player never is). The targets are chosen before the total cost is determined (CR 601.2c comes before 601.2f), so
   * the condition of a `costReduction` of the spell itself reads them. Only for the source spell (`this`); with no target chosen it does not hold.
   */
  | { readonly kind: 'spellTargets'; readonly filter: ObjectFilter }
  /**
   * "Khans — At the beginning of your upkeep, ..." (D-151, CR 607.2d, 614.12a): the permanent this condition belongs to chose `option` as it entered (an
   * `asEntersChoose` of `option` on the same face), read from the permanent, or from last-known information once it has left (CR 113.7a). The condition
   * that makes an ability a linked ability of that choice; as `triggerCondition` it is read as the event happens.
   */
  | { readonly kind: 'chosenOption'; readonly option: string }
  /**
   * "As long as two or more nonland permanents entered the battlefield under your control this turn" (Celebration, D-151): at least `count`
   * permanents entered the battlefield under the control of the condition's controller this turn, counting those that have left since, each
   * as it was as it entered (CR 400.7). `types` and `notTypes` are card types it must (all) and must not (none) have, `token` limits it to
   * tokens or to cards; all optional. Reads the turn log only, so a static ability may use it in any layer.
   */
  | {
      readonly kind: 'enteredThisTurn';
      readonly count: number;
      readonly types?: readonly CardType[];
      readonly notTypes?: readonly CardType[];
      /** "If a Food entered the battlefield under your control this turn": subtypes (all of them) it had as it entered. */
      readonly subtypes?: readonly string[];
      readonly token?: boolean;
      /**
       * "If another Human entered the battlefield under your control this turn" (Éowyn, Shieldmaiden; CR 400.7): the permanent with the ability does not count, whatever it is. Only where
       * a permanent has the condition (a triggered ability's intervening "if", a static ability); another reading of the condition fails it.
       */
      readonly other?: true;
    }
  /**
   * "As long as this Aura entered this turn" (D-423, CR 400.7, 611.3a): the permanent the condition belongs to entered the battlefield during this turn and is still the same
   * object (one that left and came back is a new object, and it entered this turn as that new object). Reads the turn log only, so a static ability may use it in any layer.
   * `true` of the object itself, not of "a permanent of yours" (that is `enteredThisTurn`).
   */
  | { readonly kind: 'thisEnteredThisTurn' }
  /**
   * "If an opponent was dealt 7 or more damage this turn" (D-151, CR 120.3): the damage the players the selector names were dealt this turn, by
   * any source, combat or not, as it was dealt after prevention (the damage of the whole turn so far, from every source): `opponent` is true
   * when some one opponent of the condition's controller was dealt at least `atLeast`, `you` when the controller was. Reads the turn log only.
   */
  | {
      readonly kind: 'playerDealtDamage';
      readonly player: 'you' | 'opponent';
      readonly atLeast: number;
    }
  /**
   * "If a player was dealt combat damage by a Zombie this turn" (D-475, CR 120.2a, 510.2): some combat damage a player was dealt this turn came from a source
   * that matches `filter` as it was when it dealt the damage (its card types, its subtypes and, with `controller`, who controlled it relative to the controller of
   * the condition: `you` or `opponent`; a source that has left the battlefield counts as it last was, CR 113.7a). Reads the turn log only (`TurnLog.combatDamaged`);
   * damage that was entirely prevented is not there. `filter` names `types`, `subtypes` and `controller` and nothing else. Not for a static ability.
   */
  | { readonly kind: 'combatDamagedBy'; readonly filter: ObjectFilter }
  /**
   * "If it's attacking the player with the most life or tied for most life" (Dethrone, CR 702.105a, D-151): the source is an attacking creature
   * whose attack target is a player (not a planeswalker or a battle) with at least as much life as every other player still in the game. As
   * a `triggerCondition` it is read with the event; as an `interveningIf` also as the ability resolves. Not for a static ability.
   */
  | { readonly kind: 'attackingMostLife' }
  /**
   * "If you attacked with creatures with total power 6 or greater this combat" (Pack tactics, D-151): the creatures the controller of the
   * condition has attacking now have at least `atLeast` total power, as `derive` gives it. Not for a static ability.
   */
  | { readonly kind: 'attackersTotalPower'; readonly atLeast: number }
  /**
   * "If you gained 3 or more life this turn" (CR 119.3, 603.4, D-252): the controller of the condition gained at least `atLeast` life in all this turn (every gain
   * after replacement, summed; a gain of 0 is no event, CR 119.9). Reads the turn log only, so it is read as the event happens and again as the ability resolves.
   */
  | { readonly kind: 'lifeGainedThisTurn'; readonly atLeast: number }
  /** "If you gained and lost life this turn": at least one gain and one life lost by this player. */
  | { readonly kind: 'lifeGainedAndLostThisTurn' }
  /**
   * "If a player lost 4 or more life this turn" (CR 119.3, 603.4): some player still in the game, any player, lost at least `atLeast` life in all this turn (damage, life loss and life paid,
   * summed: `SeatState.lifeLostThisTurn`). Reads the seats' counters only, so it is read as the event happens and again as the ability resolves. Not for a static ability.
   */
  | {
      readonly kind: 'aPlayerLostLifeThisTurn';
      readonly atLeast: number;
      /**
       * "If an opponent lost 3 or more life this turn" (CR 119.3, 102.2; Sygg, River Cutthroat): only the other players count, and a player who has since left the game still counts
       * (the 2008 ruling: it checks a player who was an opponent when they left), since their per-turn counter stays on the seat.
       */
      readonly opponent?: true;
    }
  /**
   * "Activate only if you've cast three or more spells this turn" (CR 602.5b, 601.2i, D-318): the controller of the condition has cast at least
   * `atLeast` spells this turn (`SeatState.spellsCastThisTurn`: a spell counts once it is on the stack with its costs paid, whether or not it
   * resolved or was countered; a copy is not cast, CR 707.10, and an opponent's spell is not the controller's). Reads a count, so it is read as
   * the ability is activated; a static ability may have it as an "as long as" (Lyse Hext: the turn log, which no layer changes). `ofTypes` (D-444, "Activate only if you've cast an instant or sorcery spell this turn"): only the
   * spells that have at least one of those card types, as they were cast, count (`TurnLog.castSpells`); left out, every spell counts.
   */
  | {
      readonly kind: 'spellsCastThisTurn';
      readonly atLeast: number;
      readonly ofTypes?: readonly CardType[];
      /**
       * "As long as you've cast two or more noncreature spells this turn" (Lyse Hext, CR 601.2i, 205.2a): only the spells that have none of these card types, as they were cast,
       * count (`TurnLog.castSpells`). Not with `ofTypes`. Being a read of the turn log, it is a condition a static ability may have (no layer changes what was cast, CR 613.8).
       */
      readonly notOfTypes?: readonly CardType[];
    }
  /**
   * "If no spells were cast last turn", "if a player cast two or more spells last turn" (issue 345, CR 601.2i, 603.4): read from `GameState.lastTurnSpellsCast`, the spells each player cast in
   * the turn before the current one (a copy is not cast, CR 707.10). `none`: no player cast one. `aPlayerAtLeast`: some player cast at least `atLeast` (two or more). With no turn before
   * (the first turn) nobody cast any. It does not change during a turn, so it is read as the ability triggers and as it resolves. Not for a static ability.
   */
  | {
      readonly kind: 'spellsCastLastTurn';
      readonly mode: 'none' | 'aPlayerAtLeast';
      readonly atLeast?: number;
    }
  /**
   * "If you attacked with three or more creatures this turn" (issue 279, CR 508.1): the controller of the condition declared at least `atLeast` different
   * creatures as attackers this turn, in any combat phase (a creature that attacks twice counts once), from `TurnLog.attackedWith`; a creature that has died
   * since still counts. Reads the turn log only, so it is read as the ability is activated or resolves. Not for a static ability.
   */
  | { readonly kind: 'attackedWithCreaturesThisTurn'; readonly atLeast: number }
  /**
   * "If you didn't activate a loyalty ability of a planeswalker this turn" is `not` of this (CR 606.2, 606.3; The Chain Veil): the controller of the condition activated a loyalty ability
   * this turn, read from the turn log (`TurnLog.activated` with `loyalty` and the player who activated it). An activation counts even when a later effect lets the permanent activate
   * another (`forgetLoyaltyActivations`).
   */
  | { readonly kind: 'loyaltyAbilityActivatedThisTurn' }
  /**
   * "Activate only if this creature attacked this turn" (CR 702.142a, Boast): the permanent the condition belongs to was declared as an attacker this turn, in any combat
   * phase, from `TurnLog.attacked` (kept by the id the creature has now: a permanent that left and came back is a new object, CR 400.7). Reads the turn log only.
   */
  | { readonly kind: 'thisAttackedThisTurn' }
  /**
   * "If you've cast a spell from a graveyard or activated an ability of a card in a graveyard this turn" (issue 159, CR 601.2a, 602.2, 603.4): the controller of the condition has
   * cast a spell from a graveyard this turn, or activated an ability of a card that was in a graveyard as it was activated (`TurnLog.castSpells` and `TurnLog.activated`, the
   * `fromGraveyard` marks). Reads the turn log only, so it is read as the event happens and again as the ability resolves.
   */
  | { readonly kind: 'castFromGraveyardThisTurn' }
  /**
   * "If the result is 1", "if the result is 10 or more" (CR 706.2, 706.3a, D-271): the result of the latest `rollDie` of this resolution against a whole number.
   * Only in a `conditional` after a `rollDie` of the same sequence (`validateCard` checks it); false if no die was rolled.
   */
  | { readonly kind: 'dieResult'; readonly compare: NumberComparison }
  /**
   * "If the result is greater than the damage dealt" (Sword of Hours, CR 706.2, 706.3b): the result of the latest `rollDie` of this resolution is strictly more than the amount `than`
   * (an amount read as the condition is: `triggerDamage` in a trigger about damage dealt, or a number). Only in a `conditional` after a `rollDie` of the same sequence (`validateCard`
   * checks it); false if no die was rolled.
   */
  | { readonly kind: 'dieResultAbove'; readonly than: Amount }
  /**
   * "If you win" after "clash with an opponent" (CR 701.30d): the controller won the latest `clash` of this resolution. Only in a `conditional` or a `repeatWhile` after a `clash` of the
   * same sequence (`validateCard` checks it); false if no clash happened.
   */
  | { readonly kind: 'clashWon' }
  /**
   * "If time gets more votes" (CR 701.38a, Plea for Power): the option got more votes than each other option of the latest `vote` of this resolution (the tally of that vote,
   * `ResolutionContext.votes`). Only in a `conditional` after a `vote` of the same sequence that offers `option` (`validateCard` checks it); false if nobody voted for it.
   */
  | { readonly kind: 'voteMost'; readonly option: string }
  /**
   * "If the vote is tied" (CR 701.38a, Plea for Power): more than one option got the most votes of the latest `vote` of this resolution, so with several options two others
   * may trail behind (a tie is only between the options that lead). Only in a `conditional` after a `vote` of the same sequence (`validateCard` checks it).
   */
  | { readonly kind: 'voteTied' }
  /**
   * "If each opponent chose silence" (CR 101.4, 608.2d, Prisoner's Dilemma): every player who made a choice in the latest `eachPlayerChooses` of this resolution (the players it named who
   * are still in the game) chose `option`, and at least one did. Only in a `conditional` after an `eachPlayerChooses` of the same sequence that offers `option` (`validateCard` checks it).
   */
  | { readonly kind: 'allChose'; readonly option: string }
  /**
   * "If this card is in your graveyard" (CR 113.6b, 603.4, D-271): the source of the condition is an object that is in its owner's graveyard, and the
   * controller of the condition is that owner. Read from the object itself (not from last-known information: once the card leaves, it is a new object
   * and the condition is false, CR 400.7), as the event happens and again as the ability resolves. Only for an ability that works from the graveyard
   * (`functionsIn: 'graveyard'`).
   */
  | { readonly kind: 'thisInYourGraveyard' }
  /**
   * "If this card is suspended" (CR 702.62b, 603.4): the card the condition belongs to is in exile, has a Suspend ability and has a time counter on it. Read from the object itself
   * (once the card leaves exile it is a new object, CR 400.7), as the event happens and again as the ability resolves. Only for an ability that works from exile (`functionsIn: 'exile'`).
   */
  | { readonly kind: 'thisSuspended' }
  /**
   * "This Case is solved" (CR 719.3a, 719.3b): the permanent the condition belongs to is on the battlefield and has the solved designation. Read live (a permanent that left is another
   * object, CR 400.7), as the event happens and again as the ability resolves; `not` of it is the "and this Case is not solved" of "To solve".
   */
  | { readonly kind: 'thisSolved' }
  /**
   * "If it's on the battlefield" (CR 603.4, 400.7; Animate Dead): the permanent the condition belongs to is on the battlefield now, the same object that triggered (an object that has
   * left is a new object elsewhere, so this reads the live object, never last-known information). Read as the event happens and again as the ability resolves.
   */
  | { readonly kind: 'thisOnBattlefield' }
  /**
   * "If you control your Ring-bearer" (CR 701.54e, D-196): the controller of the condition has a creature that is on the battlefield under their
   * control and is their Ring-bearer. Not for a static ability.
   */
  | { readonly kind: 'controlsRingBearer' }
  /**
   * "If this creature is your Ring-bearer" (CR 701.54e, Frodo, Adventurous Hobbit): the permanent the condition belongs to is on the battlefield under the control of the
   * controller of the condition and has their Ring-bearer designation. Not for a static ability.
   */
  | { readonly kind: 'thisIsRingBearer' }
  /**
   * "If the Ring has tempted you two or more times this game" (CR 701.54a, 701.54c): the number of times the Ring has tempted the controller of the condition (`SeatState.ring`) is at
   * least `times`, a whole number of 1 or more. Not for a static ability.
   */
  | { readonly kind: 'ringTemptedAtLeast'; readonly times: number }
  /**
   * "This creature is paired with another creature" (CR 702.95b, D-286): the permanent the condition belongs to is paired with a creature now, and both are
   * on the battlefield (a pair with a member that is phased out, CR 702.26b, gives nothing meanwhile). Read from the pair (`rules/pairing.ts`, `partnerOf`),
   * never from a characteristic, so a layer 6 grant may depend on it. Its negation is "isn't paired".
   */
  | { readonly kind: 'paired' }
  /**
   * The intervening "if" of the two abilities soulbond stands for (CR 702.95a, 603.4, D-286): this creature is on the battlefield under its controller's
   * control and unpaired and, `with: 'another'`, the controller has another creature that is unpaired; `with: 'triggerSubject'`, the creature the trigger is
   * about (that entered) is also on the battlefield under their control and unpaired. Engine only: built by `derive` for the keyword, refused in card data.
   */
  | { readonly kind: 'soulbondReady'; readonly with: 'another' | 'triggerSubject' }
  /**
   * "If that creature was dealt excess damage this turn" (CR 120.10, 603.4, Overclocked Electromancer): the creature the combat damage of a `dealsCombatDamage` trigger with
   * `to: 'creature'` was dealt to has been dealt excess damage this turn (`damagedExcessThisTurn` is more than 0). Only the intervening "if" of such a trigger.
   */
  | { readonly kind: 'damagedDealtExcessThisTurn' }
  | { readonly kind: 'and' | 'or'; readonly terms: readonly Condition[] }
  | { readonly kind: 'not'; readonly term: Condition };

/** The steps of the combat phase (CR 506.1) a `duringStep` condition can name. */
export type CombatStep =
  | 'beginningOfCombat'
  | 'declareAttackers'
  | 'declareBlockers'
  | 'firstStrikeDamage'
  | 'combatDamage'
  | 'endOfCombat';

export const COMBAT_STEPS: readonly CombatStep[] = [
  'beginningOfCombat',
  'declareAttackers',
  'declareBlockers',
  'firstStrikeDamage',
  'combatDamage',
  'endOfCombat',
];

// ---- Replacement effects (CR 614)

export type Replacement =
  /**
   * "This permanent enters tapped." With `unless`: "enters tapped unless <condition>" (CR 614.1c,
   * 614.12); the condition is checked as it enters, without the permanent on the battlefield.
   */
  | { readonly kind: 'entersTapped'; readonly unless?: Condition }
  /**
   * "As this enters, you may pay 2 life. If you don't, it enters tapped" (CR 614.1c, 614.12, a
   * shock land). The controller is asked before it enters; paying makes it enter untapped. Only
   * `payLife` costs are supported.
   */
  | { readonly kind: 'entersTappedUnlessPays'; readonly cost: readonly Cost[] }
  /**
   * "As this land enters, you may reveal a Mountain or Plains card from your hand. If you don't, this land enters tapped" and "you may behold a Jace"
   * (CR 614.1c, 614.12, 701.20, 701.4, D-208, the checklands of the Vraska deck's set): the controller is asked before it enters (the question of
   * `entersTappedUnlessPays`, with no cost, and the words `words` for the dialog); revealing makes it enter untapped and reveals a card of the hand the
   * `filter` matches (CR 701.20a). With `fromBattlefield` (behold) a permanent the controller controls that matches also does, and is only chosen, not
   * revealed. Nothing is asked when no card (or permanent) qualifies: it enters tapped. The card revealed is the first the engine lists; which one does
   * not change the game, only what the opponent learns (`docs/ROADMAP.md`).
   */
  /**
   * "This creature enters prepared." (CR 722.3a, 722.3c, D-214): the permanent that enters gets the designation "prepared" and its controller makes the copy of its
   * prepare spell in exile. Only on the first face of a card of the layout `prepare` (a permanent cannot be prepared without a prepare spell).
   */
  | { readonly kind: 'entersPrepared' }
  /**
   * "As ~ is turned face up, put five +1/+1 counters on it." (CR 701.40b, 708.8, 614.1c; Hooded Hydra): as the permanent is turned face up, by the special action or by an effect, `count`
   * `counter` counters are put on it, before anything that triggers on its being turned face up is put on the stack. The ability is on the card's face-up side and is read from the
   * card, since a face-down permanent has no abilities. Only a whole number of 1 or more.
   */
  | { readonly kind: 'asTurnedFaceUp'; readonly counter: string; readonly count: number }
  | {
      readonly kind: 'entersTappedUnlessReveals';
      readonly filter: ObjectFilter;
      readonly words: string;
      readonly fromBattlefield?: true;
      /**
       * "... enters tapped unless you revealed a Dragon card this way or you control a Dragon" (CR 614.1c, 614.12): a second way to enter untapped. Checked as it
       * enters, without the permanent on the battlefield; when it holds nothing is asked (the reveal could change only what the opponent learns).
       */
      readonly orIf?: Condition;
    }
  /**
   * "This permanent enters with N <counter> counters on it." `count` is `{ kind: 'x' }` for "enters
   * with X +1/+1 counters on it": the X of the spell it entered from (CR 107.3m), 0 when it was not
   * cast (CR 107.3g, a flicker or a token). Only on a card whose mana cost has an {X}. A `countOf` is "a +1/+1
   * counter on it for each Zombie card in your graveyard" (D-131): counted as it enters, for its controller,
   * looking at the game without it (CR 614.12), so a card that comes from the stack or the graveyard is not counted
   * where it was.
   */
  | {
      readonly kind: 'entersWithCounters';
      readonly counter: string;
      /**
       * `timesKicked` (D-254, CR 702.33c, 614.1c): "enters with a charge counter on it for each time it was kicked", the kicks of the spell the permanent came from.
       * `x` with `times` (an integer of 2 or more): "enters with twice X +1/+1 counters on it" (CR 107.3m, 122.6), X multiplied by `times`.
       */
      readonly count:
        | number
        | { readonly kind: 'x'; readonly times?: number }
        | { readonly kind: 'timesKicked' }
        /**
         * "... for each color of mana spent to cast it" (Converge, CR 105.1, 601.2h, 614.12): `manaSpent` without `of`, read from the spell the permanent entered from (its stack data);
         * 0 for a permanent that was not cast with mana (a token, a card an effect put onto the battlefield, a copy of a spell, CR 707.10).
         */
        | Extract<Amount, { readonly kind: 'manaSpent' }>
        | CountAmount
        /** "... equal to the number of creatures that died this turn" (issue 101, Bone Devourer, CR 614.12, 700.4): read from the turn's history as the permanent enters. */
        | Extract<Amount, { readonly kind: 'diedThisTurn' }>
        /** "... where X is the total toughness of other creatures you control" (Towering Titan, CR 614.12, 208.1): the greatest or the total of a stat over a group, read as the permanent enters, without it. */
        | Extract<Amount, { readonly kind: 'aggregate' }>
        /** "... equal to the greatest number of creatures a player controls" (Investigator's Journal, CR 614.12, 109.4): the most of those one player controls, read as the permanent enters, without it. */
        | Extract<Amount, { readonly kind: 'greatestCountOfAnOpponent' }>
        /**
         * "... for each other Zombie you control and each Zombie card in your graveyard" (issue 159): the counts, each counted as it enters, added. A part may be a whole number of 1 or
         * more ("... equal to one plus the number of other creatures you control", Boss's Chauffeur).
         */
        | { readonly kind: 'sum'; readonly of: readonly (CountAmount | number)[] }
        /**
         * "... where X is twice the number of counters removed this way" (Sin, Unending Cataclysm, CR 614.12, 122.1): the counters the controller took off permanents as it entered
         * (`asEntersRemoveCounters` on the same face), multiplied by `times` (2 or more; 1 when absent). 0 for a permanent that removed none.
         */
        | { readonly kind: 'countersRemovedAsEntered'; readonly times?: number }
        /**
         * "... a number of +1/+1 counters on it equal to the total of those results" (Neverwinter Hydra, CR 614.12, 706.2): the total of the dice the permanent rolled as it entered
         * (`asEntersRollDice` on the same face), 0 for one that rolled none.
         */
        | { readonly kind: 'diceTotalAsEntered' };
      /**
       * "This permanent escapes with a +1/+1 counter" (CR 702.138c, D-124): the counters are put on it only if it
       * escaped, i.e. its spell was cast from a graveyard for its escape cost. Only on a face with an escape cost.
       */
      readonly ifEscaped?: true;
      /**
       * "If this permanent was kicked, it enters with ..." (Myriad Construct, CR 702.33d, 614.1c): the counters are put on it only if its spell was kicked. Only on a face with a kicker
       * (`validateCard`).
       */
      readonly onlyIfKicked?: true;
    }
  /**
   * "As this enters, choose a creature type" / "choose a color" (CR 614.1c, 614.12, 614.12a; D-100). The
   * controller of the permanent chooses before it enters, whether it was cast, put onto the battlefield
   * by an effect, or is a token or a copy of such a permanent (CR 614.12: Voice of All's token copy). The
   * answer is stored on the permanent (`GameObject.chosen`) and read by `chosenType` and `chosenColor`
   * filters and by a static `setTypes` ("the chosen type"), which are linked to this ability (CR 607.2d).
   * A face has at most one ability that asks a question as it enters (this, or `entersTappedUnlessPays`).
   */
  | {
      readonly kind: 'asEntersChoose';
      /**
       * `cardType` (D-376, CR 205.2a): "As this creature enters, choose a card type", one of the card types in `CARD_TYPES`; read by a `protection` from `chosenCardType`.
       * `planeswalkerType` (CR 205.3j, "As this enchantment enters, choose a planeswalker type"): one of `PLANESWALKER_TYPES`; read by the `chosenPlaneswalkerType` quality of a filter.
       * `lifePaid` ("As this artifact enters, pay any amount of life", CR 119.4, 614.12): the controller chooses an amount from 0 to their life total (CR 119.4b: 0 can always be
       * `player` (CR 614.12a, Stuffy Doll: "As this creature enters, choose a player"): the controller chooses one of the players in the game (any, themselves included); the answer is
       * kept on the permanent (`GameObject.chosen.player`) and read by the player selector `enteredChosenPlayer`.
       * paid) and loses that much life as the permanent enters; the amount is kept on the permanent (`GameObject.chosen.lifePaid`) and read by the amount `lifePaidAsEntered`.
       * `player` ("As this creature enters, choose a player", CR 614.12a, 607.2d): any player still in the game, the controller included; kept as `GameObject.chosen.player` and read by the
       * controller filter `chosenPlayer` and the cast trigger's `by: 'chosenPlayer'`. `cardName` ("choose a nonland card name"): the name is free text (the question lists the names the
       * game shows as suggestions; any non-empty name is accepted, the engine has no list of every card), kept as `GameObject.chosen.cardName` and read by the static `cantActivateChosenName`.
       */
      readonly what:
        | 'creatureType'
        | 'color'
        | 'option'
        | 'cardType'
        | 'planeswalkerType'
        | 'lifePaid'
        | 'player'
        | 'cardName'
        | 'secretOpponent'
        | 'opponentControl';
      /**
       * `secretOpponent` ("As this creature enters, secretly choose an opponent", Guardian Archon, CR 614.12a, 102.2): the controller chooses one of their opponents still in the game as the permanent
       * enters; the answer is kept as the permanent's secret choice (`GameObject.secretChoice`, shown only to the player who chose it until it is revealed) and read by what reads that choice
       * ("Reveal the player you chose", `chosenPlayer`), never as `GameObject.chosen`.
       * `opponentControl` ("This artifact enters under the control of an opponent of your choice", Pendant of Prosperity, CR 614.12a, 110.2): the controller chooses one of their opponents still in the game and the
       * permanent enters under that player's control; the answer decides the controller only and is kept nowhere else.
       * For `what: 'option'` (D-151, "As this enchantment enters, choose Khans or Dragons"): the names the controller chooses among, at least two
       * different ones, as the card writes them. The answer is kept on the permanent (`GameObject.chosen.option`) and read by the condition
       * `chosenOption` of the abilities that are linked to it ("Khans — ...", CR 607.2d). With `what: 'cardType'` (Cloud Key, CR 205.2a: "choose artifact, creature, enchantment,
       * instant, or sorcery") the card types the controller may choose among, at least two different ones: the question offers only those. Absent for the other kinds.
       */
      readonly options?: readonly string[];
      /**
       * For `what: 'color'` (issue 184, Thriving Isle: "choose a color other than blue"): a color that cannot be chosen. It is left out of the options the question
       * offers, and an answer that names it is refused. Absent for the other kinds and when any color may be chosen.
       */
      readonly except?: Color;
    }
  /**
   * "As this creature enters, roll X d6" (Neverwinter Hydra, CR 614.12, 706.1, 706.2, 107.3m): as the permanent enters, its controller rolls X dice of `sides` sides, X being the X of the
   * spell it came from (no dice for a permanent that was not cast, CR 107.3g). The dice are rolled one after the other (`dieRolled` events) and the total of the results is what an
   * `entersWithCounters` of `diceTotalAsEntered` reads. Only on a face whose mana cost has an {X}.
   */
  | { readonly kind: 'asEntersRollDice'; readonly sides: number }
  /**
   * "As this creature enters, remove all counters from any number of artifacts, creatures, and enchantments" (Sin, Unending Cataclysm, CR 614.12, 122.1): before the permanent
   * enters, its controller chooses any number (none included) of the permanents on the battlefield that `filter` matches, those of every player; every counter of every kind on each
   * comes off, one `counterRemoved` event for each kind, and the total is what `entersWithCounters` of `countersRemovedAsEntered` reads. Cast, put onto the battlefield by an effect, a token
   * or a copy: the choice is made whichever way the permanent enters. The question is a `choosePermanent` decision of purpose `entersRemoveCounters`. `filter` has no zone, controller or
   * owner: the battlefield, any player. A face has at most one question that is asked as it enters (`validateCard`).
   */
  | {
      readonly kind: 'asEntersRemoveCounters';
      readonly filter: ObjectFilter;
      /**
       * "As this creature enters, remove all counters from all permanents" (Thief of Blood, CR 614.12, 122.1): no choice, every permanent `filter` matches (the empty filter is every permanent)
       * loses all its counters as it enters, and nothing is asked. Absent: the controller chooses any number of them.
       */
      readonly all?: true;
    }
  /**
   * "If a nontoken creature an opponent controls would die, instead exile that card and create a 2/2 black Zombie creature
   * token" (D-133, CR 614.1a, 700.4): a replacement effect of a permanent on the battlefield, for each creature that
   * `what` matches (read as a permanent, relative to the controller of the permanent with this ability: `controller:
   * 'opponent'` is its controller's opponents) that would be put into a graveyard from the battlefield, by any means
   * (destroy, lethal damage, a sacrifice, zero toughness). It is exiled instead (`instead`), so it never dies: no "dies"
   * ability triggers, while "leaves the battlefield" abilities do (CR 603.10a). With `alsoCreate` the controller of the
   * permanent with the ability creates `count` tokens at the same time. It is the ability of a permanent on the
   * battlefield (CR 614.6, it is lost with "loses all abilities"); permanents that die at the same time as the permanent
   * with the ability are still replaced (CR 614.12: the replacement is read from the battlefield as the event begins). When
   * several apply to one creature the one of the oldest permanent is used and no choice is offered (CR 616.1, see
   * `docs/ROADMAP.md`).
   */
  /**
   * "If a card would be put into an opponent's graveyard from anywhere, instead exile it with a void counter on it." (issue 102, Dauthi Voidwalker; CR 614.1a, 400.3, 122.1): a replacement
   * effect of a permanent on the battlefield for every card (never a token) that would be put into the graveyard of an opponent of its controller, from any zone (the battlefield, a hand,
   * a library, the stack): it is exiled instead, with one `counter` counter on it, so a creature never dies. It is the ability of a permanent on the battlefield, lost with "loses all abilities".
   * When several apply to one card the oldest permanent's is used and no choice is offered (CR 616.1, see `docs/ROADMAP.md`).
   */
  | {
      readonly kind: 'exileInsteadOfOpponentGraveyard';
      /** The counter the card is exiled with ("with a void counter on it"). */
      readonly counter: string;
    }
  | {
      readonly kind: 'wouldDie';
      readonly what: ObjectFilter;
      readonly instead: 'exile';
      readonly alsoCreate?: {
        readonly token: Extract<TokenSpec, { readonly kind: 'preset' | 'custom' }>;
        readonly count: number;
      };
      /**
       * "..., instead exile it and you gain 2 life" (The Darkness Crystal, CR 614.1a, 119.1): the controller of the permanent with the ability also gains this much life (a positive
       * whole number) as the creature is exiled.
       */
      readonly alsoGainLife?: number;
      /**
       * "... exile it instead" with another ability of the permanent that reads "exiled with ~" (CR 607.2a, linked abilities): the exiled card is remembered by the permanent with the
       * replacement as one it exiled (`GameObject.linkedExile`), as `exile.linked` does. Set by the card's lowering when exactly one other ability reads the link.
       */
      readonly linkExiled?: true;
    }
  /**
   * "If one or more artifact tokens would be created under your control, that many 5/5 red Dragon creature tokens with flying are created instead" (`thatMany`)
   * and "..., those tokens plus an additional 1/1 colorless Thopter artifact creature token with flying are created instead" (`plus`) (D-219, CR 614.1a, 111.2,
   * 616.1): a replacement effect of a permanent on the battlefield for the creation of tokens under its controller's control. It applies to the tokens one
   * effect would create at once that `what` matches (as they would be on the battlefield: a token's own characteristics, `controller: 'you'` the controller of the
   * permanent); `thatMany` replaces those tokens with as many of `token`, `plus` leaves them and adds one `token`. It is applied once to one event (CR 614.5)
   * and the replacements of several permanents apply in timestamp order, the oldest first, the tokens it made being looked at by the next (CR 616.1: the
   * affected player's choice of order is not offered, `docs/ROADMAP.md`). The tokens it makes enter untapped and with none of the choices of the original.
   * It is the ability of a permanent on the battlefield, lost with "loses all abilities". `what` names no zone, owner, X, combat or stack kind.
   * `plusThatMany` (Chatterfang, Squirrel General): "..., those tokens plus that many 1/1 green Squirrel creature tokens are created instead": the tokens `what` matches stay
   * and as many of `token` as each of them are added, with what the instruction said about them (tapped) as for the original.
   * `double` (D-378; the Hashaton deck, Bard, King of Dale): "If one or more tokens would be created under your control, twice that many of those tokens are
   * created instead." The tokens `what` matches stay what they are (the same definition and what the instruction said about them, tapped for one) and are
   * made twice over: there is no `token`. It is applied once to one event (CR 614.5), so two of them make four; it does not change which tokens, so the order
   * of it and of the other effects never changes the result of a `thatMany` (the same number of the other token) and is only asked when it can.
   * `swap` (Fisher's Talent): "If you would create a Fish token, create a 3/3 blue Shark creature token instead." Each token `what` matches is replaced by one `token`, and what the
   * instruction said about it still applies (the card's ruling of 2024-07-26: tapped, attacking, "that token gains haste"); only the characteristics change. It applies to the tokens of any
   * effect its controller creates, and a second `swap` sees the tokens the first made (CR 614.5, 616.1f: a Fish becomes a Shark, then the Shark an Octopus).
   */
  | {
      readonly kind: 'tokensInstead';
      readonly what: ObjectFilter;
      readonly mode: 'thatMany' | 'plus' | 'plusThatMany' | 'swap';
      readonly token: Extract<TokenSpec, { readonly kind: 'preset' | 'custom' }>;
    }
  | { readonly kind: 'tokensInstead'; readonly what: ObjectFilter; readonly mode: 'double' }
  /**
   * "The first time you would create one or more tokens during each of your turns, you may instead choose a creature other than ~ and create that many tokens that are copies of that
   * creature." (Esix, Fractal Bloom; issue 128; CR 614.1a, 614.5, 616.1, 707.2, 111.4): a replacement effect of a permanent on the battlefield that applies only on its controller's turn and
   * only to the first creation of tokens by that player in the turn, whether or not anything applied to an earlier one (`TurnLog.tokensCreatedBy`: a token made before the permanent came under
   * its control that turn counts). It is optional: the player is asked, among the effects that can apply, whether to apply it and which creature to copy (the creatures on the battlefield but the
   * permanent with the ability); declining uses it up for the turn. It applies before any other effect of the creation (it replaces the tokens as the instruction described them, before anything
   * that changes how they enter), and every token of the event becomes a copy (`what` names the tokens it applies to: all of them). The copies are made as the creature is now (its copiable
   * values; counters and damage are not copied), under the controller's control, untapped and with none of what the instruction said about the original tokens. Not with a `token`.
   */
  | { readonly kind: 'tokensInstead'; readonly what: ObjectFilter; readonly mode: 'copyChosen' }
  /**
   * "If you would create a Clue, Food, or Treasure token, instead create one of each." (Academy Manufactor, CR 614.1a, 111.2, 614.5): every token `what` matches among the ones its
   * controller would create at once is replaced by one of each of the predefined tokens `tokens` for each such token (a count of N is N of each), so a Treasure becomes a Clue, a
   * Food and a Treasure. The tokens it makes are the ones it names (what the instruction said about the replaced ones, tapped for one, does not carry over, as for `thatMany`). It is
   * applied once to one event (CR 614.5): a second one sees the tokens the first made and replaces each of them again, so two make three times as many of each (the rulings of the card).
   * Not an `investigate` or any other action: only the creation of the tokens is replaced. `tokens` names at least two different presets and `what` names only them.
   */
  | {
      readonly kind: 'tokensInstead';
      readonly what: ObjectFilter;
      readonly mode: 'eachOf';
      readonly tokens: readonly TokenPreset[];
    }
  /**
   * "As this artifact enters, you may have it become a copy of any creature on the battlefield until end of turn, except it has haste." (CR 707.9,
   * 614.1c, 614.12, 707.2, D-151): as the permanent enters, its controller may choose a permanent on the battlefield that `what` matches (`optional`:
   * none is allowed; a permanent with no choice to make asks nothing), and it enters as a copy of it: for as long as `duration` says it has the copiable values
   * of that permanent as they are as it enters (CR 707.2: not counters or damage), plus the keyword abilities `gains` ("except it has haste": CR
   * 707.9b, they are part of what is copied). It is a copy as it enters, so the enters abilities of what it copies trigger (CR 603.6a). A copy that lasts
   * `untilEndOfTurn` becomes what it was before at the cleanup step (CR 514.2). Only the ability of a permanent that is not a land; a token is not asked
   * (`docs/ROADMAP.md`).
   */
  | {
      readonly kind: 'entersAsCopy';
      readonly what: ObjectFilter;
      readonly optional?: true;
      readonly duration: Duration;
      readonly gains?: readonly Keyword[];
      /**
       * "..., except it enters with X additional +1/+1 counters on it" (CR 707.9b, 614.12, 107.3m, 122.6): the permanent that enters as the copy also enters with this many
       * counters of the kind, the X of the spell it came from (0 when it was not cast). Counters are not copied (CR 707.2), so they come from the exception, and only
       * when the copy is made. Only on a card whose mana cost has an {X}.
       */
      readonly withX?: { readonly counter: string };
      /**
       * "..., except it has \"Other creatures with the same name as this creature are goaded.\"" (Mocking Doppelganger, CR 707.9b, 707.9a): static abilities the permanent has besides the
       * ones it copies, part of its copiable values. Never empty; each is a static ability.
       */
      readonly addStatics?: readonly Ability[];
      /**
       * "..., except it's an Illusion in addition to its other types and it has \"When this creature becomes the target of a spell or ability, sacrifice it.\"" (Phantasmal Image,
       * CR 707.9b, 707.9a): triggered abilities the permanent has besides the ones it copies, part of its copiable values (a copy of it has them too). Never empty; each is a
       * triggered ability, whose `this` is the permanent that entered.
       */
      readonly addTriggered?: readonly Ability[];
      /**
       * "..., except it's a Dragon in addition to its other types and it has flying" (issue 103, CR 707.9b): the creature types the permanent has besides the ones it copies,
       * part of its copiable values. Never empty.
       */
      readonly addSubtypes?: readonly Subtype[];
      /**
       * "..., except it's an artifact in addition to its other types" (Phyrexian Metamorph, CR 707.9b, 205.1b): the card types the permanent has besides the ones it copies, part of its
       * copiable values (the copy of a creature is also an artifact). Never empty.
       */
      readonly addTypes?: readonly CardType[];
      /**
       * "You may have ~ enter as a copy of any creature card in your graveyard that was put there from the battlefield this turn" (Federation Fleet deck, CR 614.12, 707.9, 707.2,
       * 700.4): what is copied is a card in the graveyard of the controller, not a permanent on the battlefield. `what` then names the zone `graveyard` (and may carry
       * `putFromBattlefieldThisTurn`); without this flag it names no zone. The card stays in the graveyard (a copy takes the values, not the card).
       */
      readonly fromGraveyard?: true;
      /**
       * "As The Mimeoplasm enters, you may exile two creature cards from graveyards. If you do, it enters as a copy of one of those cards with a number of additional +1/+1 counters on it equal
       * to the power of the other card." (CR 614.12, 707.9b, 122.6, 707.2): what is copied is a card in ANY graveyard (`what` names the zone `graveyard` and the cards the filter matches, with
       * no `fromGraveyard`); the controller chooses the card to copy (none is an answer, and with fewer than two such cards nothing is asked) and then the other card, and both are exiled as
       * the permanent enters. The permanent enters as a copy of the first with the values it had in the graveyard, and with as many counters of `counter` as the power of the other card
       * (0 for a card whose power is not a number, CR 208.3). Needs `optional` and `duration` `permanent`. Only the ability of a card: a token that is a copy of one asks nothing (`docs/ROADMAP.md`).
       */
      readonly exileTwoFromGraveyards?: { readonly counter: string };
      /**
       * "..., except her name is ~" (CR 707.9a): the permanent that enters keeps the name it has as a card, every other copiable value is the original's. Only `true`.
       */
      readonly keepName?: true;
      /**
       * "You may have ~ enter tapped as a copy of any land on the battlefield" (Vesuva, CR 614.1c, 614.12): the permanent enters tapped when it enters as the copy; declining the
       * copy enters it as itself, untapped (the card's rulings). Only `true`.
       */
      readonly entersTapped?: true;
      /**
       * "..., except she's a legendary Trill in addition to her other types" (CR 707.9b, 205.4a): the supertypes the permanent has besides the ones it copies, part of its
       * copiable values (the creature types are `addSubtypes`). Never empty.
       */
      readonly addSupertypes?: readonly Supertype[];
      /**
       * "..., except it isn't legendary" (Spark Double; CR 707.9b, 205.4a): the supertype legendary is not among the copiable values of the permanent; its other supertypes stay.
       * Only `true`.
       */
      readonly notLegendary?: true;
      /**
       * "..., except it enters with an additional +1/+1 counter on it if it's a creature, it enters with an additional loyalty counter on it if it's a planeswalker" (Spark Double; CR
       * 707.9b, 614.12, 122.6): for each entry whose card type the permanent has as the copy (a creature that is also a planeswalker gets both), one more counter of the kind as
       * it enters, besides those a copied planeswalker enters with (CR 306.5b). Counters are not copied (CR 707.2), so they come from the exception. Never empty.
       */
      readonly extraCounters?: readonly {
        readonly type: 'creature' | 'planeswalker';
        readonly counter: string;
      }[];
      /**
       * "..., except if this creature was embalmed, the token has no mana cost, it's white, and it's a Zombie in addition to its other types" (CR 707.9b, 702.128b): the
       * exceptions that apply only when the permanent that enters is an embalmed token (they are part of its copiable values). A card cast from the hand, or a token that is not
       * embalmed, is not changed by them.
       */
      readonly ifEmbalmed?: {
        readonly setColors?: readonly Color[];
        readonly noManaCost?: true;
        readonly addSubtypes?: readonly Subtype[];
      };
    }
  /**
   * "If you would gain life, you gain that much life plus 1 instead." (D-149, CR 119.10, 614.1a): a replacement effect of a permanent on the
   * battlefield, for every gain of life of its controller (the effect `gainLife` and lifelink alike): the player gains `amount` more than
   * the amount that would have been gained. Several of them each apply once and add up. A gain of 0 life is no event and is not replaced
   * (CR 119.10). It is the ability of the permanent (lost with "loses all abilities") and applies to its controller only.
   */
  | { readonly kind: 'lifeGainBonus'; readonly amount: number }
  /** "If you would gain life, you gain twice that much life instead" (CR 614.1a): applies once to a life-gain event. */
  | { readonly kind: 'lifeGainDouble' }
  /**
   * "If you would proliferate, proliferate twice instead." (Tekuthal, Inquiry Dominus; CR 701.34a, 614.1a, 614.5): a replacement effect of a permanent on the battlefield: each time its
   * controller would proliferate (the `proliferate` effect, with its `times`) they proliferate twice, each its own choice. Each such effect applies once (CR 614.5), so two make four.
   * It is the ability of the permanent (lost with "loses all abilities") and applies to its controller only.
   */
  | { readonly kind: 'proliferateDouble' }
  /**
   * "If you tap a permanent for mana, it produces twice as much of that mana instead." (Mana Reflection; CR 106.12, 614.1a, 614.5, 605.3b): a replacement effect of a permanent on the
   * battlefield for every mana ability with {T} in its cost (tapping a permanent for mana, CR 106.12) of a permanent its controller controls: the mana the ability makes (each of
   * the mana, whatever the choice of color or combination) is made twice. The mana carries what the ability puts on it (a restriction, a rider). Each such effect applies once (CR 614.5),
   * so two of them make four times as much. A triggered mana ability ("Whenever you tap a permanent for mana, add ...") is not affected. It is the ability of the permanent (lost with
   * "loses all abilities") and applies to the permanents of its controller only.
   */
  | { readonly kind: 'manaDouble' }
  /**
   * "If a creature you control would explore, instead it explores, then it explores again." (Topography Tracker; CR 701.44a, 614.1a, 614.5): a replacement effect of a permanent on
   * the battlefield: each time a creature its controller controls would explore, it explores twice, one explore after the other (each reveals its own card and each is an `explored`
   * event, so "whenever a creature explores" triggers twice). Each such effect applies once to the explore (CR 614.5), so two of them make four, as for `proliferateDouble`. A permanent
   * that is not a creature, and a creature of another player, is not replaced. It is the ability of the permanent (lost with "loses all abilities").
   */
  | { readonly kind: 'exploreAgain' }
  /**
   * "If you would get one or more {E}, you get twice that many {E} instead." (`energyGainDouble`, Aether Refinery) and "..., you get that many plus one {E} instead."
   * (`energyGainBonus`, Izzet Generatorium) (CR 107.14, 122.1, 614.1a, 614.5, 616.1): a replacement effect of a permanent on the battlefield for every getting of energy counters by
   * its controller: an effect that gives energy, proliferate and the doubling of a player's counters alike. Each applies once to an event (CR 614.5), so two doublers make four times
   * as many; when the order of a doubling and an addition changes the result, the player who gets the energy chooses it (CR 616.1, the rulings). It is the ability of the permanent
   * (lost with "loses all abilities") and applies to its controller only. `amount` is a positive whole number.
   */
  | { readonly kind: 'energyGainDouble' }
  | { readonly kind: 'energyGainBonus'; readonly amount: number }
  /**
   * "If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll." (Barbarian Class; CR 614.1a, 706.1, 706.6): a replacement effect of a
   * permanent on the battlefield for every roll of one or more dice by its controller, whatever rolls it (an effect, a cost, a roll-off). The player rolls one die more than asked
   * and ignores the lowest roll: the ignored roll never happened (CR 706.6), so it is no `dieRolled` event, triggers nothing and is not a result. Each such effect applies once
   * (CR 614.5), so with two of them the player rolls two more and ignores the two lowest (the rulings of Barbarian Class). It is the ability of the permanent (lost with "loses all
   * abilities") and applies to its controller only.
   */
  | { readonly kind: 'rollDiceExtraIgnoreLowest' }
  /**
   * "If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead." (CR 614.1a, 122.6,
   * 616.1): a replacement effect of a permanent on the battlefield for every putting of counters of the kind `counter` on a permanent that `what` matches
   * (`controller: 'you'` is the controller of the permanent with the ability, `other` leaves that permanent out; what is read is the permanent as it is, or as it would
   * be on the battlefield when it enters with the counters). The permanent gets `extra` more counters than would have been put on it. Each such effect applies once to
   * one putting of counters (CR 614.5) and, as they only add, their order never changes the result. Counters an effect puts, counters a permanent or a token enters
   * with, proliferate and the like are all covered; moving a counter from one permanent to another is not (docs/ROADMAP.md). It is the ability of the permanent (lost
   * with "loses all abilities"). `what` names no zone, owner, X, combat or stack kind.
   */
  | {
      readonly kind: 'countersPlus';
      readonly what: ObjectFilter;
      readonly counter: string;
      readonly extra: number;
    }
  /**
   * "If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on that creature instead." (Branching Evolution; CR 614.1a, 122.6,
   * 614.5): as `countersPlus` (the same permanents, the same places that put counters, the ability of the permanent), but the number put on is multiplied by two. Each such effect
   * applies once to one putting of counters, so two make four times as many. When effects that add and effects that double both name the permanent the order changes the result (CR 616.1:
   * the player chooses it); the engine always adds first and then doubles, the order that gives the most counters (docs/ROADMAP.md).
   */
  | {
      readonly kind: 'countersDouble';
      readonly what: ObjectFilter;
      readonly counter: string;
    }
  /**
   * "Each other Angel you control enters with an additional +1/+1 counter on it for each Angel you already control", "Each other creature
   * you control of the chosen type enters with an additional +1/+1 counter on it" (D-149, CR 614.1c, 614.12, 122.6): a replacement effect of
   * a permanent on the battlefield for the permanents that enter the battlefield and that `what` matches (`controller: 'you'` is the
   * controller of the permanent with the ability and `other` leaves that permanent out; `chosenType` and `chosenColor` read its choice;
   * what is read is the entering permanent as it would be on the battlefield). It puts `count` counters of the kind on each as it
   * enters (they are there when anything triggers from its entering): a number, or a `countOf`, counted for the controller of the
   * permanent with the ability without the entering permanent ("for each Angel you already control"). They are in addition to counters it
   * enters with otherwise. Cards, tokens and copies that become tokens are covered. It is the ability of a permanent on the battlefield:
   * it does nothing for itself, and is lost with "loses all abilities". `what` names no zone, owner, X, combat or stack kind.
   */
  | {
      readonly kind: 'othersEnterWithCounters';
      readonly what: ObjectFilter;
      readonly counter: string;
      /** A number, a count of permanents, or (D-183, "for each mana from an artifact source spent to cast it") the mana spent to cast the entering permanent. */
      readonly count:
        | number
        | CountAmount
        | ManaSpentAmount
        | Extract<Amount, { kind: 'enteredThisTurn' | 'diedThisTurn' }>
        /**
         * "equal to ~'s toughness" (Arwen, Weaver of Hope, CR 614.12, 208.1): the toughness of the permanent with the ability (`of` is `this`), read as the other permanent
         * enters, so a permanent that enters together with it gets nothing from it.
         */
        | { readonly kind: 'toughnessOf'; readonly of: { readonly kind: 'this' } }
        /**
         * "equal to ~'s power" (Master Biomancer, CR 614.12, 208.1): the power of the permanent with the ability (`of` is `this`), read as the other permanent enters
         * (the ruling: use its power as that creature is entering), so a permanent that enters together with it gets nothing from it.
         */
        | { readonly kind: 'powerOf'; readonly of: { readonly kind: 'this' } }
        /**
         * "... where X is the number of +1/+1 counters on ~" (Bloodspore Thrinax, CR 614.12, 122.1): the counters of the kind (every kind when `counter` is absent) on the permanent with the
         * ability (`of` is `this`), read as the other permanent enters, so a permanent that enters together with it is not counted.
         */
        | {
            readonly kind: 'countersOn';
            readonly of: { readonly kind: 'this' };
            readonly counter?: string;
          };
      /**
       * "... and as a Mutant in addition to its other types" (Master Biomancer, CR 614.1c, 205.1b, 205.3m): the creature types each permanent the effect applies to enters
       * with, besides its own (a replacement effect of its entering: it has them from then on, as one lasting type-adding effect on the permanent). Never empty.
       */
      readonly addSubtypes?: readonly Subtype[];
    }
  /**
   * "Lands you control enter untapped." (CR 614.1c, 614.12, 616.1, D-179): a replacement effect of a permanent on the battlefield for the permanents
   * that enter the battlefield and that `what` matches (`controller: 'you'` is the controller of the permanent with the ability, read against the
   * entering permanent as it would be on the battlefield): they enter untapped, whatever else would have them enter tapped (their own "enters
   * tapped", "enters tapped unless", "you may pay life, if you don't it enters tapped", or an effect that puts them onto the battlefield tapped).
   * When both could apply, CR 616.1 lets the controller of the permanent choose the order; the engine does not ask and takes the order the controller
   * would choose, untapped (`docs/ROADMAP.md`). A land that would ask whether to pay life as it enters is not asked. It is the ability of a
   * permanent on the battlefield (lost with "loses all abilities") and does nothing for itself; a token is not covered. `what` names no zone, owner,
   * X, combat or stack kind.
   */
  | { readonly kind: 'groupEntersUntapped'; readonly what: ObjectFilter }
  /**
   * "Creatures your opponents control enter tapped." (CR 614.1c, 614.12): a replacement effect
   * of a permanent on the battlefield for matching permanents as they enter.
   */
  | { readonly kind: 'groupEntersTapped'; readonly what: ObjectFilter }
  /**
   * "All damage that would be dealt to you and other permanents you control is dealt to this creature instead." (D-192, CR 614.9, 614.1a,
   * 614.5, 616.1, 120.3): a redirection effect of a creature on the battlefield. It replaces damage that would be dealt to the controller of
   * the creature (`you`) and to the other permanents that `permanents` matches (read for the controller of the creature: `controller: 'you'`
   * is required, so the player affected by the effect is the one who chose it) with the same damage dealt to this creature, by the same source
   * (CR 120.3: marked damage, wither, infect, deathtouch and lifelink are those of the creature that receives it; a player is not dealt
   * damage, so no life loss, commander damage or "dealt combat damage" follows). It does nothing when this creature is not on the battlefield
   * or is no longer a creature when the damage would be redirected (CR 614.9), and does not apply to damage dealt to this creature itself.
   * It gets one opportunity per damage event (CR 614.5), so two such creatures do not redirect forever, and it is one of the effects the
   * affected player orders (CR 616.1, `rules/damage-order.ts`). It is the ability of the permanent: lost with "loses all abilities".
   * Redirecting to a creature controlled by another player is not covered by the form above (only on a face that is a creature).
   * `to: 'attached'` (Pariah, CR 614.9, 303.4): the ability of an Aura, "All damage that would be dealt to you is dealt to enchanted creature
   * instead": the damage is dealt to the permanent the Aura is attached to, whoever controls it (the player it was dealt to is the controller of
   * the Aura; the recipient is "you" alone), while that permanent is on the battlefield and a creature, planeswalker or battle (CR 614.9). Combat
   * damage stays combat damage (CR 120.3). Several such Auras are ordered by the affected player (CR 616.1); each applies once (CR 614.5).
   */
  | {
      readonly kind: 'redirectDamage';
      /** The controller of the creature is among the recipients ("you"). */
      readonly you: boolean;
      /** The other permanents among the recipients ("other permanents you control"): no zone, `controller: 'you'`. */
      readonly permanents?: ObjectFilter;
      /** Absent: the damage is dealt to the permanent with the ability. `attached`: to the permanent it is attached to (an Aura; `you` only). */
      readonly to?: 'attached';
    }
  /**
   * "If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead."
   * (CR 614.1a, 614.5, 616.1, 120.3; Torbran, Thane of Red Fell, Mechanized Warfare): a replacement effect of a permanent on the battlefield for
   * every damage event, combat or not, whose source `sources` matches and whose recipient is an opponent of the controller of the permanent with the
   * ability or a permanent such an opponent controls. The same source deals `amount` more damage than it would have (the source is the original
   * source, not the permanent with the ability, CR 120.3); an event of 0 damage is no event and is not replaced. `sources` is read for the source as it is,
   * or as it last was when it has left the battlefield (CR 113.7a), in the zone it is in (a spell on the stack is a source, CR 609.7), with
   * `controller: 'you'` required: the source is controlled by the controller of the permanent with the ability. Each such effect applies once to an event
   * (CR 614.5), so two of them add up, and the player dealt the damage orders them with the effects that prevent or redirect it (CR 616.1,
   * `rules/damage-order.ts`): damage that is all prevented is no longer replaced. Damage a spell divides or a creature assigns is divided before this applies
   * (CR 120.3: each amount is its own event). It is the ability of the permanent (lost with "loses all abilities").
   */
  | {
      readonly kind: 'damageBonus';
      readonly sources: ObjectFilter;
      readonly amount: number;
      /** "If a source you control would deal noncombat damage to an opponent, it deals that much damage plus 2 instead" (Spiked Corridor, CR 120.2b): only damage that is not combat damage. */
      readonly noncombatOnly?: true;
      /** The same card: only damage dealt to an opponent of the controller, not to a permanent an opponent controls (CR 102.2). */
      readonly opponentPlayersOnly?: true;
    }
  /**
   * "If a source you control would deal damage to a permanent or player, it deals double that damage to that permanent or player instead." (Angrath's Marauders, CR 614.1a, 120.3):
   * a replacement effect of a permanent on the battlefield for every damage event, combat or not, whose source `sources` matches (read as for `damageBonus`, `controller: 'you'`
   * required) and whatever the recipient: a player or a permanent of any controller. The same source deals twice the damage; an event of 0 damage is no event. It applies once to an
   * event (CR 614.5) and the player dealt the damage orders it with the other effects that change the event (CR 616.1, `rules/damage-order.ts`). It is the ability of the permanent.
   * With `zone: 'battlefield'` in `sources`, "If a creature you control would deal damage ..." (Gratuitous Violence, CR 109.2): only a permanent, as it is or as it last
   * was on the battlefield, never a spell or a card elsewhere.
   * With `recipients`, only damage dealt to the opponents of the controller (every opponent, at any number of seats, CR 102.2): `opponentPlayers` "to an opponent" (Fiendish Duo:
   * players only), `opponents` "to an opponent or a permanent an opponent controls" (Gisela, Blade of Goldnight: also a creature, planeswalker or battle such an opponent
   * controls). Then `sources` names no controller: the source is any source, whoever controls it, and the doubled damage is still dealt by it (CR 120.3).
   * `chosenPlayer` (Sawhorn Nemesis, CR 607.2d, 614.1a): "to the chosen player or a permanent they control": only the player the permanent with the ability chose as it entered
   * (`asEntersChoose` of `player`) and the creatures, planeswalkers and battles that player controls; nothing applies when no player was chosen.
   */
  | {
      readonly kind: 'damageDouble';
      readonly sources: ObjectFilter;
      readonly recipients?: 'opponents' | 'opponentPlayers' | 'chosenPlayer';
    }
  /**
   * "If you would draw a card, skip that draw instead." (D-332, CR 614.1a, 614.11, 121.6): a replacement effect of a permanent on the battlefield
   * for every card its controller would draw, by an effect or by the draw step. The draw simply does not happen: no card moves, nothing was
   * drawn (no "whenever you draw" ability triggers, CR 121.1) and, as the draw was not attempted, the player does not lose for an empty library
   * (CR 121.4, 704.5b). It applies even when the library has no cards (CR 614.11, 121.6a). With `while`, "If you would draw a card while your library
   * has no cards in it, skip that draw instead": it applies only while the condition holds for the controller as the draw would happen (a plain
   * condition: `PLAIN_CONDITIONS` of `validate-static-condition.ts`). It is the ability of the permanent (lost with "loses all abilities"). When
   * the other cards of a sequence of draws are not skipped they are still drawn (CR 614.11a, 121.6b): each draw is replaced on its own.
   */
  | { readonly kind: 'skipDraw'; readonly while?: Condition }
  /**
   * "As long as you control a creature, if damage dealt to a planeswalker you control of the chosen type would result in all loyalty counters on it being removed, instead all but
   * one of those counters are removed." (CR 614.1a, 120.3c, 704.5i; Deification): a replacement effect of a permanent on the battlefield for the damage dealt to a planeswalker
   * that `planeswalkers` matches (read for the planeswalker as it is, with `controller: 'you'` required: the controller of the permanent with the ability; `chosenPlaneswalkerType`
   * reads the choice of the permanent with the ability). It replaces the result of the damage, not the damage: when the damage would remove every loyalty counter the planeswalker
   * has (and it has at least one), all but one are removed. `while` is the "as long as" condition, read for the controller of the permanent as the damage is dealt
   * (`controlsAtLeast`, `lifeTotal`, `controlCommander`, `cardsInGraveyard`, `cardsInLibrary`, `yourTurn`, `and`, `or`, `not`). It is the ability of the permanent (lost with "loses all abilities").
   */
  | {
      readonly kind: 'keepOneLoyalty';
      readonly planeswalkers: ObjectFilter;
      readonly while?: Condition;
    }
  /**
   * "If you would draw a card except the first one you draw in each of your draw steps, draw two cards instead." (D-379, CR 614.1a, 614.11, 614.11a,
   * 614.5, 504.1; the Hashaton deck, Bard, King of Dale): a replacement effect of a permanent on the battlefield for the cards its controller would
   * draw. Each draw it applies to is replaced by `count` draws; they are separate draws (a "whenever you draw" ability triggers for each card, the commander
   * question of CR 903.9b is asked for each) and all of them are made before the sequence the replaced draw belonged to goes on (CR 614.11a). It is applied
   * even when the library has no cards (CR 614.11): each of the new draws then draws from an empty library. Every such effect applies once to one draw
   * (CR 614.5: it does not replace the draws it made), so two of them make four draws, and a draw that a `skipDraw` replaces is skipped first (CR 616.1:
   * the engine chooses that order; the player is not asked). `exceptFirstInDrawStep` is required (always `true`): the first draw of each of the controller's
   * draw steps (CR 504.1) is not replaced; a replacement of every draw with no such exception is not built (`docs/ROADMAP.md`). It is the ability of the
   * permanent: lost with "loses all abilities".
   */
  | {
      readonly kind: 'drawInstead';
      readonly count: number;
      readonly exceptFirstInDrawStep: true;
    }
  /**
   * "If an opponent would draw a card except the first one they draw in each of their draw steps, instead that player skips that draw and you draw a card." (Notion Thief, CR 614.1a,
   * 614.11, 504.1, 121.6): a replacement effect of a permanent on the battlefield for the cards each opponent of its controller (every other player) would draw, by an effect or
   * after the first card of their draw step (CR 504.1; `exceptFirstInDrawStep` is required, always `true`: a replacement of every draw is not built). The draw does not happen (nothing
   * was drawn, as for `skipDraw`) and the controller of the permanent draws a card, a draw of their own that can be replaced in turn by the effect of another permanent that applies to it
   * (CR 614.5: this effect applies once to the draw it replaced, so two of them never make the controller draw twice). It is applied even when the library has no cards (CR 614.11).
   * It goes before `drawInstead` (dredge and `drawRevealUntil` are asked before it, so the player may apply them first), and when effects of different controllers apply to one draw the oldest permanent applies first: the player who
   * would draw is not asked which (`docs/ROADMAP.md`, CR 616.1). It is the ability of the permanent (lost with "loses all abilities").
   */
  | { readonly kind: 'drawRedirect'; readonly exceptFirstInDrawStep: true }
  /**
   * "If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your
   * hand and put all other cards revealed this way on the bottom of your library in any order." (Abundance, CR 614.1a, 614.11, 701.20, 401.4, 616.1): an optional replacement effect of a
   * permanent on the battlefield for each card its controller would draw (a draw of several cards is replaced one card at a time, CR 121.2). The controller is asked whether to use it, then
   * "land or nonland", and the cards are revealed from the top of the library until one of the kind is found (the whole library when none is); that card goes to the hand and the others
   * to the bottom in the order the controller chooses. A replaced draw is not a draw (CR 121.1): nothing that triggers on drawing triggers, the cards drawn this turn do not change, and an
   * empty library loses nothing (no card was to be drawn). When several optional replacements apply to one draw (this and dredge, or a second one), the controller chooses which to apply
   * first, by answering each question in turn, and the mandatory replacements (`drawInstead`, `drawRedirect`) apply when none is accepted (CR 616.1). It is the ability of the permanent: lost
   * with "loses all abilities".
   */
  | { readonly kind: 'drawRevealUntil' }
  /**
   * "Umbra armor" (CR 702.89a, D-417): "If enchanted permanent would be destroyed, instead remove all damage marked on it and destroy this Aura." A
   * replacement effect of an Aura on the battlefield for the destruction of the permanent it is attached to: by the effect `destroy`, or by the
   * state-based actions for lethal damage or damage from a deathtouch source (CR 704.5g, 704.5h). The destruction does not happen (the permanent stays, with
   * its damage removed, and is neither tapped nor removed from combat), and the Aura is destroyed. Nothing replaces the destruction of an indestructible
   * permanent (it is not destroyed at all), a sacrifice, zero toughness or the legend rule (CR 701.8, 704.5f, 704.5j: they are no destruction). It is the
   * ability of the Aura (lost with "loses all abilities"); a regeneration shield and a second Umbra armor on the same permanent apply to the same
   * destruction, and the affected player chooses which applies (CR 616.1: the question of `rules/destroy-replacement.ts`). Only on an Aura face.
   */
  | { readonly kind: 'umbraArmor' };

// ---- Static abilities (CR 604)

/**
 * Which permanents a static ability affects (CR 611.3, 613). `attached` is "Equipped creature" or
 * "Enchanted creature": the permanent the source is attached to (CR 301.5a, 303.4b). `filter` is
 * "Creatures you control" or "Other creatures you control": the battlefield permanents the filter
 * matches, relative to the source's controller; `other` excludes the source itself (as does
 * `filter.other`). The set is not fixed when the ability starts to apply: it is whatever the text
 * describes at any moment (CR 611.3a), so a creature that enters later is included.
 */
export type StaticSubject =
  /** The permanent (or, for `cantBeCountered`, the spell) the ability belongs to: "~ can't block". */
  | { readonly kind: 'this' }
  | {
      readonly kind: 'attached';
      /**
       * The host must have every one of these types ("Enchanted creature" is `['creature']`, which
       * an `Enchant permanent` Aura needs: on a land host it grants nothing). Left out, any host.
       * Read from the host's characteristics before layers 6 and 7, like a `filter` subject.
       */
      readonly types?: readonly CardType[];
      /** The host must have every one of these supertypes ("Enchanted legendary creature"). */
      readonly supertypes?: readonly Supertype[];
      /**
       * "~ and enchanted creature each get +1/+1" (a bestow card, CR 702.103): the permanent the ability belongs to as well as the one it is attached to, whatever it is
       * (it is a creature when it is not attached). Only for a modification of power and toughness (`validateCard` refuses the rest).
       */
      readonly andThis?: true;
    }
  | {
      readonly kind: 'filter';
      readonly filter: ObjectFilter;
      readonly other?: boolean;
      /**
       * "This creature and land creatures you control get +2/+2" (Sylvan Advocate, CR 611.3a, 613.4c): the permanent the ability belongs to as well as the group, whether or not
       * the filter matches it. Only for a modification of power and toughness or a granted keyword (`validateCard` refuses the rest).
       */
      readonly andThis?: true;
    }
  /**
   * "Each of those creatures", "both creatures" of a soulbond card (CR 702.95b, 611.3a, D-286): the permanent the ability belongs to and the creature it is
   * paired with, whatever the pair is at any moment (`rules/pairing.ts`, `partnerOf`): none while it is unpaired. Only for a modification of power and
   * toughness, a granted keyword or a granted ability, which read the subject through one function (`validateCard` refuses the rest).
   */
  | { readonly kind: 'pair' };

/** What a static ability does while its permanent is on the battlefield (CR 604, 611.3). */
export type StaticEffect =
  /** CR 205.3a (D-578): a permanent gives every creature card in specified ownership/control scopes every creature subtype. */
  | { readonly kind: 'allCreatureTypes'; readonly scope: 'youControl' | 'youOwn' }
  /**
   * "Each creature card in your hand has cycling {1}{U}." (issue 104, CR 702.29a, 613.1f, 604.3, 611.3a): a static ability of a permanent on the battlefield that gives the cards in
   * its controller's hand that `what` matches the keyword `keyword`, in layer 6 with the permanent's timestamp. The cards are the controller's own ("your hand"), read as the cards
   * are looked at (a card that enters the hand has it at once, a card that leaves does not). Only Cycling (a cycling ability, `{cost}, Discard this card: Draw a card`, which works only
   * from the hand and is expanded as printed Cycling is); a card that already has the keyword with the same cost has it once. `what` is a filter of the card as it is in hand (its types
   * and the like after layers 4 and 5), with no zone, controller, owner, stack kind or combat. A permanent that lost all its abilities gives nothing (CR 613.1f).
   */
  | {
      readonly kind: 'grantKeywordToHandCards';
      readonly what: ObjectFilter;
      readonly keyword: Extract<Keyword, { readonly kind: 'cycling' }>;
    }
  /**
   * "Creature spells you cast have demonstrate." (CR 702.144a, 702.51a, 613.1f, 604.2, 611.3a): a static ability of a permanent on the battlefield that gives the keyword `keyword` to the
   * spells its controller casts that `what` matches, in layer 6 with the permanent's timestamp, from the moment the spell is on the stack (CR 601.2a: it is cast from there), so that the
   * keyword is there as the spell is cast (the triggered ability of Demonstrate, "When you cast this spell", is found once the spell is on the stack, CR 601.2i, 603.2) and when its total
   * cost is determined (Convoke, CR 702.51b). Only Demonstrate, Convoke and Improvise (CR 702.126a, "Nonartifact spells you cast have improvise"), the keywords the engine reads from a spell as it is cast. Each grant of Demonstrate is one more instance (each
   * triggers on its own); Convoke instances are redundant (CR 702.51d). A copy of a spell is not cast (CR 707.10) and gets nothing, nor does an ability on the stack. `what` is a filter of
   * the spell as it is on the stack (its types, colors, mana value and the like after layers 4 and 5) with `controller: 'you'` (the permanent's controller, "spells you cast"), and no zone,
   * owner, stack kind, keyword, combat or source test. A permanent that lost all its abilities gives nothing (CR 613.1f).
   *
   * `replicateAtManaCost` ("Each Sliver spell you cast has replicate. The replicate cost is equal to its mana cost.", CR 702.56a, 118.9): the spell has a Replicate ability whose cost is
   * the mana cost of that spell as it is on the stack (after copy effects), asked as its other Replicate is, with the count the caster chooses as the spell is cast (`StackData.replicated`).
   * A spell with no mana cost or with {X} in it gets none. A spell that has a replicate cost of its own keeps that one (CR 702.56b: more than one replicate ability is redundant).
   *
   * `offspring` ("Creature spells you cast gain offspring {2} as you cast them.", Zinnia, Valley's Voice, CR 702.175a, 601.2b, 613.1f): the spell has an Offspring ability with that cost, which the
   * caster is asked about as it is cast (`rules/cast-offspring.ts`). A spell with an offspring cost of its own is asked about that one only. The permanent a spell that paid the granted cost
   * becomes still has the trigger that makes the token (`StackData.offspringGranted`, `GameObject.offspringGranted`), whether or not the permanent that gave the cost is still there.
   */
  | {
      readonly kind: 'grantKeywordToSpells';
      readonly what: ObjectFilter;
      readonly keyword:
        | Extract<
            Keyword,
            {
              readonly kind: 'demonstrate' | 'convoke' | 'improvise' | 'cascade' | 'offspring';
            }
          >
        | { readonly kind: 'replicateAtManaCost' };
    }
  /**
   * "Each instant and sorcery card in your graveyard has flashback. The flashback cost is equal to that card's mana cost." (CR 702.34a, 613.1f, 604.3, 611.3a): a static ability of a permanent
   * on the battlefield that gives the instant and sorcery cards in its controller's graveyard that `what` matches flashback, with the cost equal to the card's own mana cost (CR 118.9: an
   * alternative cost). Read where casting is decided (`rules/flashback-grant.ts`); the card is cast from the graveyard and exiled when it leaves the stack, as with a printed flashback. A card
   * with no mana cost is not offered (a cost equal to nothing cannot be paid). A card that has a flashback cost of its own is cast for that one. `what` is a filter of the card as it is in the
   * graveyard, with no zone, controller, owner, stack kind or combat. A permanent that lost all its abilities gives nothing (CR 613.1f).
   */
  | { readonly kind: 'grantFlashbackToGraveyardCards'; readonly what: ObjectFilter }
  /**
   * "Each enchantment card in your hand has miracle. Its miracle cost is equal to its mana cost reduced by {4}." and "Each enchantment card in your graveyard has escape. The escape
   * cost is equal to the card's mana cost plus exile three other cards from your graveyard." (CR 702.94a, 702.138a, 118.9, 613.1f, 604.3): a static ability of a permanent on the
   * battlefield that gives the cards `what` matches, in its controller's hand (`miracle`) or graveyard (`escape`), a keyword whose cost is made from the card's own mana cost:
   * `miracle` with the generic mana of it reduced by `reduce` (CR 118.7a: only the generic part), `escape` with `exile` other cards of the graveyard exiled besides. Read where the
   * reveal and the cast are decided (`rules/mana-cost-keyword-grant.ts`), never by `derive`. A card with no mana cost gets a cost that cannot be paid (CR 118.6); a card that prints the
   * keyword is cast for its printed cost. The {X} of the mana cost is announced as the spell is cast (CR 107.3a). `what` is a filter of the card as it is in that zone, with no zone,
   * controller, owner, stack kind or combat. A permanent that lost all its abilities gives nothing (CR 613.1f).
   */
  | {
      readonly kind: 'grantKeywordFromManaCost';
      readonly what: ObjectFilter;
      readonly grant:
        | { readonly kind: 'miracle'; readonly reduce: number }
        | { readonly kind: 'escape'; readonly exile: number }
        // "Merfolk and Druid cards in your graveyard have retrace." (CR 702.81a): the cards of the graveyard `what` names have retrace; the cost is the card's own mana cost plus discarding a land card.
        | { readonly kind: 'retrace' }
        // "Each Vampire creature card you own that isn't on the battlefield has madness. The madness cost is equal to its mana cost." (Falkenrath Gorger, CR 702.35a, 118.9): the cards `what` names
        // that the controller owns have madness while in their hand (a discard exiles them instead, CR 702.35a) and in exile (the cast that follows is for the mana cost); a card with no mana
        // cost has a madness cost that cannot be paid (CR 118.6); a card that prints madness is cast for its printed cost. Cards in other zones never meet a madness rule, so only those two are read.
        | { readonly kind: 'madness' };
    }
  /**
   * "Elemental permanent spells you cast from your hand gain evoke {4} as you cast them." (Ashling, the Limitless; CR 702.74a, 118.9, 613.1f, 601.2b): a static ability of a permanent
   * on the battlefield that gives the spells its controller casts from `from` (only the hand) that `what` matches an alternative cost, only evoke so far (`alt`, a mana cost). The
   * spell is cast for it as for a printed evoke cost (`CastAlternative` `evoke`), unless the card has an evoke cost of its own. The grant is read as the spell is cast and kept on the
   * spell (`StackData.evokeGrant`, `GameObject.evokeGranted`): the permanent it becomes still has the evoke sacrifice trigger when the permanent that gave it has left (rulings of the
   * card). A copy of the spell is not cast and has none. `what` is a filter of the spell as it is on the stack, with `controller: 'you'` and no zone, owner, stack kind or combat. A
   * permanent that lost all its abilities gives nothing (CR 613.1f).
   */
  | {
      readonly kind: 'grantAlternativeCostToSpells';
      readonly what: ObjectFilter;
      readonly from: 'hand';
      readonly alt: { readonly kind: 'evoke'; readonly cost: readonly Cost[] };
    }
  /**
   * "You may pay eight {E} rather than pay the mana cost for permanent spells you cast." (Nissa, Worldsoul Speaker, issue 105; CR 118.9, 601.2b, 107.14, 613.1f): a static ability of a
   * permanent on the battlefield that gives the permanent spells its controller casts from their hand an alternative cost of `energy` energy counters and no mana (`CastAlternative`
   * `energyGrant`), read as the spell is cast. A player with fewer counters can not cast that way. `what` is a filter of the spell as it is on the stack, `controller: 'you'`, no zone,
   * owner, stack kind or combat. A permanent that lost all its abilities gives nothing (CR 613.1f).
   */
  | {
      readonly kind: 'grantEnergyAlternative';
      readonly what: ObjectFilter;
      readonly energy: number;
      /**
       * "Once each turn, you may pay {0} rather than pay the mana cost for a creature spell you cast from exile." (Tlincalli Hunter, CR 118.9, 601.2b, 601.2a): the zone the spell is cast
       * from, the hand when left out. Only a card in exile the player may cast (a play permission); the alternative cost is paid in place of the mana cost.
       */
      readonly from?: 'hand' | 'exile';
      /**
       * "Once each turn" (CR 601.2b): the permanent gives the alternative cost to one spell in a turn; the cast is recorded in the turn log (`TurnLog.oncePerTurnGrants`). With it `energy` may
       * be 0: paying {0} is paying nothing, rather than the mana cost.
       */
      readonly oncePerTurn?: true;
      /**
       * "Once each turn, you may pay {0} rather than pay the mana cost for a colorless spell you cast from your hand." (Darksteel Monolith, CR 118.9, 601.2b): the grant is for spells of any
       * kind `what` matches, not only permanent spells (the default, as Nissa's "permanent spells"). Only with `oncePerTurn`, and `what` then names a kind of spell (a type or `colorless`).
       */
      readonly anySpell?: true;
    }
  /**
   * "Once during each of your turns, you may cast an enchantment spell by paying life equal to its mana value rather than paying its mana cost." (Demon of Fate's Design), "... you may
   * cast a spell from your hand or the top of your library without paying its mana cost." (One with the Multiverse; CR 118.9, 118.9a, 601.2b, 601.2f, 107.3b, 119.4, 613.1f): a static
   * ability of a permanent on the battlefield that, in each turn of its controller, lets that player cast one spell `spells` matches for the alternative cost `alternative`: `lifeForMana`
   * (no mana cost; life equal to the spell's mana value) or `free` (nothing for the mana cost). The spell is cast as `CastAlternative` `lifeForMana` or `free`, beside the ordinary cast:
   * at the timing of its types, with its additional costs and cost increases paid, with no other alternative cost, and with X 0 when its mana cost has an {X}. `from` names the zones the
   * card may be in: the hand, the top of the controller's own library (the ability is then also the permission to cast it from there); left out, the card is cast from where its
   * controller could cast it anyway (the hand, the command zone, the top of the library when another ability lets it be cast from there). The use is recorded for the permanent
   * (`TurnLog.oncePerTurnGrants`) as the spell becomes cast: each permanent with the ability gives its own use, and a permanent that left and came back is a new object with a new one
   * (CR 400.7). `spells` is a filter of the spell as it is on the stack, with no zone, owner, controller, stack kind or combat. A permanent that lost all its abilities gives nothing.
   */
  | {
      readonly kind: 'castOnceEachTurn';
      readonly spells: ObjectFilter;
      readonly from?: readonly ('hand' | 'libraryTop')[];
      readonly alternative: 'lifeForMana' | 'free';
      /**
       * "You may cast spells from your hand without paying their mana costs." (the emblem of Tamiyo, Field Researcher; CR 118.9, 601.2b, 601.2f, 107.3b): the permission has no
       * limit: every spell `spells` matches, in any turn (at the timing of its types, CR 601.3), and nothing is recorded as used. Only with `from` `hand` and `free`.
       */
      readonly unlimited?: true;
    }
  /**
   * "As long as ~ isn't on the battlefield, it's a 1/1 Insect creature in addition to its other types." (Death Toll deck, group C, Grist, the Hunger Tide; CR 604.3, 613.1d, 613.4a):
   * a characteristic-defining ability of the card it is printed on, working in every zone but the battlefield (a hand, a library, a graveyard, the stack, exile): the object is also a
   * creature of the creature types `subtypes` (layer 4, applied first like Changeling) and its power and toughness are `power` and `toughness` (layer 7a). The ability is of the
   * object itself, so its subject is the object; it does nothing on the battlefield, where the card is only what it prints. It cannot be granted.
   */
  | {
      readonly kind: 'creatureOffBattlefield';
      readonly power: number;
      readonly toughness: number;
      readonly subtypes: readonly Subtype[];
    }
  | {
      /** CR 402.2: "You have no maximum hand size." */
      readonly kind: 'noMaximumHandSize';
    }
  /**
   * "Your maximum hand size is twenty." (CR 402.2: the maximum hand size is normally seven; CR 514.1: the active player discards down to it as the cleanup step begins): the
   * controller's maximum hand size is `size`. CR 613.11: effects that change a game rule apply in timestamp order, so of this and "You have no maximum hand size" (a permanent's, or
   * an effect's for the rest of the game) the one with the latest timestamp decides (`maximumHandSizeOf`).
   */
  | { readonly kind: 'maximumHandSize'; readonly size: number }
  /**
   * "If this card is in your opening hand, you may begin the game with it on the battlefield." (CR 103.6, unchecked here: the Leylines): after the mulligans and before the first turn
   * begins, starting with the starting player in turn order, each player who kept a hand with such a card in it is asked, card by card, whether it begins on the battlefield. It does
   * nothing on the battlefield or in any other zone, and it cannot be granted.
   */
  | { readonly kind: 'beginGameOnBattlefield' }
  /**
   * "You may play an additional land on each of your turns." and "You may play two additional lands on each of
   * your turns." (CR 305.2, D-125): the number of lands its controller can play in a turn is raised by `count`
   * (a positive whole number) for as long as the permanent is on the battlefield with the ability (CR 305.2a:
   * the number a player can play is compared with the number already played). Several of them add up (CR 305.2,
   * "continuous effects may increase this number"). With `eachPlayer` the ability is "Each player may play an
   * additional land on each of their turns.": every player gets it, whoever controls the permanent. Lands are
   * played in one's own turn only (CR 305.3), so the extra drops of an opponent's permanent do nothing for you
   * unless `eachPlayer`.
   */
  | {
      readonly kind: 'additionalLandDrops';
      readonly count: number;
      readonly eachPlayer?: true;
    }
  /**
   * "You don't lose unspent red mana as steps and phases end." (CR 500.5, 106.4, D-151): while the permanent has the ability, mana of these colors
   * (`C` is colorless) in its controller's mana pool does not empty as a step or a phase ends. It empties as any mana does when the ability is gone
   * (the next step end finds it).
   */
  | { readonly kind: 'unspentManaStays'; readonly colors: readonly ManaColor[] }
  /**
   * "If you would lose unspent mana, that mana becomes colorless instead" (Omnath, Locus of the Void; issue 81, CR 106.4, 500.5, 614.1a): as steps and phases end, the mana in the pool of the
   * controller of this ability is not lost: each mana in it becomes colorless mana ({C}) and stays, which `emptyManaPools` reads. It is the ability of the permanent.
   */
  | { readonly kind: 'unspentManaBecomesColorless' }
  /**
   * "You may look at an additional two cards each time you surveil." (Enhanced Surveillance, CR 701.25a, 604.1): each time the controller of the permanent surveils, they look at
   * `count` more cards of the top of the library than the surveil says, so surveil N looks at the top N + `count`, puts any number of them into the graveyard and the rest on top in any
   * order. Several of them add up. Only the controller's own surveils (the permanent's "you"); another player's are not changed. The offer ("you may look") is never asked: looking at more
   * cards can never be worse (the extra cards go back on top in the order they lay in, which is what not looking would have left), so the engine always shows them.
   */
  | { readonly kind: 'surveilLookAdditional'; readonly count: number }
  /**
   * "You may look at the top card of your library any time." (CR 401.5, D-125): while the permanent is on the
   * battlefield with the ability, its controller may look at the top card of their own library. Nothing is
   * revealed: the other players never learn it. It shows in the controller's view (`SeatView.libraryTop`),
   * not in the state or the events, and a new top card that appears while a spell is being cast or an ability
   * activated stays hidden until that is done (CR 401.5). "Play with the top card of your library revealed"
   * is a different ability and is not this one.
   */
  | { readonly kind: 'lookAtTopOfLibrary' }
  /**
   * "Play with the top card of your library revealed." (CR 401.5, 701.20, Oracle of Mul Daya): while the permanent is on the battlefield with the ability, the top card of its
   * controller's library is revealed: every player sees it (`SeatView.libraryTop` in each view), not only the controller. A new top card that appears while a spell is being
   * cast or an ability activated stays hidden until that is done (CR 401.5). It says nothing about what may be played from there (`playLandsFromTopOfLibrary`).
   */
  | { readonly kind: 'revealTopOfLibrary' }
  /**
   * "You may play lands from the top of your library." (CR 305.1, 401.5, 604.1, Oracle of Mul Daya): while the permanent has the ability, its controller may play the top card of their
   * library as a land play if it is a land card `lands` matches (any land when absent; as the card it is: its types and subtypes, `zone`, `owner` and `controller` are not read). When
   * a land may be played, and how many, are those of the turn (CR 305.2, 505.6b): the permission only adds where the land may come from, and it is not used up. The player sees the
   * card only through another ability (`lookAtTopOfLibrary`, `revealTopOfLibrary`), as with `castFromTopOfLibrary`.
   */
  | { readonly kind: 'playLandsFromTopOfLibrary'; readonly lands?: ObjectFilter }
  /**
   * "Creatures can't attack you unless their controller pays {2} for each creature they control that's
   * attacking you." (CR 508.1d, 508.1h, D-125): while the permanent is on the battlefield, each creature
   * declared as an attacker of its controller costs `cost` (mana only, no {X}) to its own controller, paid as
   * the attack is declared; the total is locked in once the attackers are chosen (CR 508.1h). Several of them
   * add up. With `planeswalkers` the ability is "Creatures can't attack you or planeswalkers you control
   * unless their controller pays {M} for each of those creatures.": attacks on the planeswalkers its
   * controller controls cost the same; a battle is never taxed. A creature that attacks someone else costs
   * nothing, and a player is never required to pay (CR 508.1d).
   */
  | {
      readonly kind: 'attackTax';
      readonly cost: readonly Cost[];
      readonly planeswalkers?: true;
      /**
       * "Creatures can't attack planeswalkers you control unless their controller pays {1} for each creature they control that's
       * attacking a planeswalker you control." (CR 508.1d, 508.1h, 506.3): only attacks on the planeswalkers its controller controls
       * cost `cost`; an attack on the controller as a player is free. Replaces `planeswalkers` (set both: invalid).
       */
      readonly planeswalkersOnly?: true;
      /**
       * "Each creature with one or more counters on it can't attack you ... unless its controller pays {X}, where X is the
       * number of counters on that creature." (CR 508.1d, 508.1h, 122.1): only a creature with a counter of any kind is
       * taxed, and it pays `cost` once for each counter on it.
       */
      readonly perCounter?: true;
      /**
       * "... unless their controller pays {X} for each of those creatures, where X is the number of enchantments you control." (CR 508.1d, 508.1h, 118.12a; Sphere of Safety): `cost`
       * is paid `times` times for each attacker, `times` a state amount (`countOf`, ...) read for the controller of the ability as the attackers are declared. 0 taxes nothing. Not
       * with `perCounter`.
       */
      readonly times?: Amount;
    }
  /**
   * "Inklings can't attack you or planeswalkers you control." (CR 508.1a, 506.3, D-647): while the permanent has the ability, no creature `creatures` describes can be declared as
   * attacking its controller (as a player) and, with `planeswalkers`, the planeswalkers that controller controls (a battle is never covered). `creatures` is a filter of
   * battlefield permanents read for the controller of the permanent ("you" is its controller) and with the permanent as the source; the creatures of its own controller are described
   * too but never attack that controller. Another player or another player's planeswalker may still be attacked. It is read from the derived abilities of the permanent (CR 604.1:
   * a permanent that lost its abilities restricts nothing) where attackers are declared, and a creature with no one left to attack is not able to attack (CR 508.1c).
   */
  | {
      readonly kind: 'cantAttackYou';
      readonly creatures: ObjectFilter;
      readonly planeswalkers?: true;
    }
  /**
   * "Stun counters can't be removed from permanents your opponents control." (Fear of Sleep Paralysis, CR 122.1, 122.1d, 614.1, 701.26b): while the permanent has the ability, no counter of
   * the kind `counter` is removed from a permanent on the battlefield that `permanents` describes (a filter read for the controller of the permanent: "you" is its controller, `controller`
   * `opponent` any of its opponents), whatever removes it: the stun counter that would be removed instead of untapping stays (the permanent stays tapped, and a tapped permanent with a
   * stun counter can't be untapped to pay a cost either), an effect that removes or moves the counter takes none off. It is read from the derived abilities of the permanents on the
   * battlefield (CR 604.1), as the counters are about to come off.
   */
  | {
      readonly kind: 'cantRemoveCounters';
      readonly counter: string;
      readonly permanents: ObjectFilter;
    }
  /**
   * "Creatures can't block unless their controller pays {1} for each of those creatures." (CR 509.1b, 509.1d, 118.12a, D-149): while the permanent has the
   * ability, each creature declared as a blocker costs `cost` (mana only, no {X}) to its own controller, paid as the blockers are declared; the
   * total is locked in once the blockers are chosen (CR 509.1d), and a declaration the defending player could not pay for is refused (a
   * player is never required to pay, CR 509.1c). Several of them add up. With `whileAttacking` ("As long as this creature is attacking") it
   * applies only while the permanent with the ability is a creature declared as an attacker and still in combat. The cost is paid with the mana the
   * player has after the blockers are chosen (a blocker that can tap for mana may, blocking does not tap it), by `payMana` with purpose `blockTax`.
   */
  | {
      readonly kind: 'blockTax';
      readonly cost: readonly Cost[];
      readonly whileAttacking?: true;
    }
  /**
   * "You may choose not to untap ~ during your untap step." (CR 502.3, D-125): as its controller's untap step
   * begins, a tapped permanent with the ability is not untapped with the others: its controller is asked
   * which of those permanents untap (a \`choosePermanent\` decision with purpose 'untap') and the rest stay tapped. It
   * is the ability of the permanent itself; one that also keeps itself from untapping (\`doesntUntap\`) is not asked.
   */
  | { readonly kind: 'optionalUntap' }
  /**
   * "You may exert ~ as it attacks." (CR 701.43d, 508.1g): an optional cost to attack. As the creature is declared as an attacker its controller is asked whether
   * to exert it; if they do, it does not untap during their next untap step (CR 701.43a: the engine makes the `restrict` of `doesntUntap` that lasts until
   * that step has run, CR 701.43b) and the `exerted` event triggers the abilities linked to this one (`trigger` `exerted`: "When you do, ...", CR 607.2h).
   * It is the ability of the creature itself: its own attack only.
   */
  | {
      readonly kind: 'exertOnAttack';
      /**
       * "If ~ hasn't been exerted this turn, you may exert it as it attacks" (Combat Celebrant; CR 701.43b: a permanent can be exerted more than once in a turn, so the printed
       * condition is what limits it): the creature is asked only if it has not been exerted yet this turn, by this or any other exert (`TurnLog.exerted`).
       */
      readonly unlessExertedThisTurn?: true;
    }
  /**
   * "This creature saddles Mounts and crews Vehicles as though its power were 2 greater." (CR 702.122a, 702.171a, 613.4; Galadriel group 3): when its controller taps the creature to pay a
   * crew cost (`tapCreatures`), its power counts `amount` more than the power it has (the power it has is not changed). The engine has Crew and not Saddle, so the part of the ability
   * about Mounts has no cost to apply to yet: when Saddle is built, its cost reads this ability in the same place (`rules/crew.ts`). It is the ability of the creature itself: its own power only.
   */
  | { readonly kind: 'crewSaddleBonus'; readonly amount: number }
  /**
   * "Untap all creatures you control during each other player's untap step." (CR 502.3, 611.3, D-229): as the untap step of a player other than the
   * controller of the permanent begins, the permanents the filter names that the controller controls untap together with that player's own (the
   * controller of the ability is "you" in the filter). A stun counter is removed instead (CR 122.1d), and "doesn't untap" does not stop it: that is said
   * of the controller's own untap step. Read from the permanent's abilities, so a permanent that lost them does nothing.
   * `self: true` instead of `what` (D-320, "Untap this artifact during each other player's untap step."): the permanent itself is the one that untaps, in the
   * untap step of every player but its controller as it is then (a stolen one has its new controller). Exactly one of `what` and `self`.
   */
  | {
      readonly kind: 'untapInOthersUntapStep';
      readonly what?: ObjectFilter;
      readonly self?: true;
    }
  /**
   * "You may cast this card from your graveyard [as long as you control a Zombie]." (D-133, CR 113.6b, 601.2a): the ability of
   * a card, working while that card is in its owner's graveyard: its owner may cast it from there, at the timing its type
   * allows, paying its ordinary mana cost (additional costs and cost changes as usual; no commander tax, CR 903.8). With
   * the ability's `condition` ("as long as ...") it may be cast only while that holds, read as the spell is cast with the
   * owner as "you" and the card as "this" (`controlsAtLeast`, `lifeTotal`, a commander, a designation); the cast is a
   * cast like any other, and the spell goes to the graveyard again if it does not resolve onto the battlefield. A card
   * has it once, it is not a land (a land is played, not cast), and a copy that has the ability has it too.
   */
  | {
      readonly kind: 'castFromGraveyard';
      /**
       * "You may cast this card from your graveyard by paying {2}{W} rather than paying its mana cost." (CR 118.9, 601.2f, D-656): the alternative cost paid when the card is cast from
       * the graveyard through this ability, instead of its mana cost (mana only, no {X}). Left out, the mana cost is paid. A cast of the card from the graveyard another way (a permission
       * an effect gave it, flashback) is not changed by it.
       */
      readonly cost?: readonly Cost[];
      /**
       * "You may cast this card from your graveyard using its blitz ability." (CR 702.152a, 601.2a): the card may be cast from its owner's graveyard only for the alternative cost of that
       * kind, which the face must list; the permission is not one to cast it for its mana cost (it is not "cast from your graveyard" for `mayCastFromGraveyard`). Not with `cost`.
       */
      readonly using?: 'blitz';
    }
  /**
   * "+N/+N" to the subject, in layer 7c (CR 613.4c). Negative numbers are allowed. The amounts may
   * count ("Equipped creature gets +1/+1 for each artifact you control", D-115): worked out each time
   * the subject's characteristics are, so the effect follows the board (CR 611.3a). A count is by the
   * ability's controller and source (`controller: 'you'`, `other`), over the types, colors, subtypes,
   * controller and zone of the objects it counts as layer 4 leaves them: it never reads a power or a
   * toughness (CR 613.8), so a filter with `power` or `toughness` is refused.
   */
  | {
      readonly kind: 'modifyPt';
      readonly subject: StaticSubject;
      readonly power: StaticPtAmount;
      readonly toughness: StaticPtAmount;
    }
  /**
   * A characteristic-defining ability that defines power, toughness or both (CR 604.3, 208.2a, 613.4a):
   * "~'s power and toughness are each equal to the number of cards in your hand.", "~'s power is equal to the
   * number of creatures you control." It is the ability of the card it is printed on, so its face prints
   * `'*'` for exactly the characteristics it defines (`validateCard`) and it applies to the object
   * itself, in layer 7a, before effects that set (7b) and modify (7c) power and toughness. It functions in
   * every zone (CR 604.3): a creature card in a graveyard, a hand or on the stack has the number it
   * defines, from the zones that object sees. A copy of the object has it (CR 707.2); an object that
   * loses all abilities does not (CR 613.1f), and a printed `'*'` with no such ability is 0.
   */
  | {
      readonly kind: 'characteristicPt';
      readonly power?: DefinedPtAmount;
      readonly toughness?: DefinedPtAmount;
    }
  /**
   * "has flying" and the like, in layer 6 (CR 613.1f). Only keywords without parameters can be
   * granted: flying, trample, haste, vigilance, lifelink, deathtouch, first strike, double strike,
   * menace, reach, hexproof, indestructible and defender.
   */
  | {
      readonly kind: 'grantKeyword';
      readonly subject: StaticSubject;
      readonly keyword: Keyword;
    }
  /**
   * "Equipped creature gets +10/+10 and loses flying." (Colossus Hammer, CR 613.1f, 604.1): the subject loses the keyword `keyword` (one without parameters: flying, trample, ...) in
   * layer 6, in timestamp order with the effects that give keywords, so a keyword given later still applies (CR 613.7). Every instance of the keyword goes; the other abilities stay.
   */
  | {
      readonly kind: 'loseKeyword';
      readonly subject: StaticSubject;
      readonly keyword: Keyword;
      /**
       * "Creatures your opponents control lose flying and can't have or gain flying." (Archetype of Imagination, CR 613.1f, 613.7): the subject also can't have the keyword from any
       * other effect, whatever its timestamp (a later effect that gives it is ignored while this applies). The ability applies to the creatures the subject describes at any moment,
       * whenever they came to be.
       */
      readonly cantHave?: true;
    }
  /**
   * "~ can't block", "Equipped creature can't be blocked", "~ attacks each combat if able", "~
   * doesn't untap during your untap step", "This spell can't be countered" (D-094): the subject has
   * the restriction while this ability applies. It is read where the rule acts (blocks, the untap
   * step, declaring attackers, counter effects), not in a layer. `cantBeCountered` is a spell's own
   * ability (CR 113.6g: it functions on the stack), so its subject is `this`.
   */
  | {
      readonly kind: 'restriction';
      readonly subject: StaticSubject;
      readonly restriction: Restriction;
    }
  /**
   * "Enchanted creature gets +2/+2 and is goaded." (issue 201, Shiny Impetus; CR 701.15, 508.1d): the subject is goaded by the controller of the permanent with the ability, for as long
   * as the ability applies: it attacks each combat if able (it has the restriction `attacksEachCombat`) and attacks a player other than that controller if able (the players it could
   * attack are narrowed as the attack is declared; with no other player to attack it attacks them, CR 701.15b). Read where attackers are declared, not in a layer.
   */
  | { readonly kind: 'goaded'; readonly subject: StaticSubject }
  /**
   * "The monarch controls enchanted creature." (Fealty to the Realm; CR 613.1b, 613.7, 725.1): the permanent this one is attached to is controlled by the monarch, a layer 2 effect
   * (`rules/control.ts`, `controllerOf`) with the timestamp of the permanent with the ability, which an Aura gets as it becomes attached (CR 613.7e) and a new monarch does not change.
   * While there is no monarch it does nothing (the permanent stays with the controller the other layer 2 effects leave it). It ends when the permanent with the ability leaves the
   * battlefield, stops being attached or loses its abilities (CR 611.3a, 613.1f).
   */
  | { readonly kind: 'controlAttached'; readonly by: 'monarch' }
  /**
   * "Rhonas can't attack or block unless you control another creature with power 4 or greater" (D-145, CR 508.1a, 509.1a, 113.6): the
   * permanent has the restrictions `restrictions` (`cantAttack`, `cantBlock`) except while `unless` holds. `unless` is a full condition, read
   * for the controller of the permanent with the permanent as "this" (a count of permanents may compare power, toughness or keywords),
   * as the attack or the block is declared and in the legal-action lists, never in a layer. It is the ability of the permanent itself
   * (`this`) and is gone when the permanent loses its abilities.
   */
  | {
      readonly kind: 'restrictionUnless';
      readonly subject: { readonly kind: 'this' };
      readonly restrictions: readonly ('cantAttack' | 'cantBlock')[];
      readonly unless: Condition;
    }
  /**
   * "~ costs {1} less to cast for each creature on the battlefield", "Artifact spells you cast cost
   * {1} less to cast" (D-095): `amount` generic mana less for the spells `spells` names, applied to
   * the total cost of a spell being cast at CR 601.2f, after additional costs and increases (commander
   * tax, kicker). It affects only the generic mana of the cost and never reduces it below zero (CR
   * 118.7a, 601.2f). `spells: { kind: 'this' }` is the spell's own ability: it functions on the stack
   * (CR 113.6d), so it counts while the spell is being cast and nowhere else; an `ObjectFilter` is a
   * static ability of a permanent on the battlefield (CR 604.2) that reduces the spells that match
   * (the filter describes the spell on the stack: `zone` and `stackKind` are not set; `controller:
   * 'you'` is "spells you cast", relative to the permanent's controller). `amount` is a number or a
   * `countOf`; counted for a permanent's ability with that permanent as the source.
   */
  | {
      readonly kind: 'costReduction';
      readonly spells: { readonly kind: 'this' } | ObjectFilter;
      readonly amount: Amount;
      /**
       * "Flashback {8}{W}{W}. This spell costs {X} less to cast this way" (Visions of Glory, CR 702.34a, 118.9, 601.2f): the spell's own reduction applies only while the spell is cast for the
       * alternative cost named (`flashback`), not when it is cast from the hand for its mana cost. Only the spell's own reduction (`spells: this`).
       */
      readonly forAlternative?: 'flashback';
      /**
       * Eminence (issue 81, The Ur-Sphinx; CR 113.6, 903.8): "As long as ~ is in the command zone or on the battlefield": the reduction also applies while the card with it is one
       * of its owner's commanders in the command zone, with that player as "you". Only with a filter of spells, not `this`.
       */
      readonly inCommandZone?: true;
    }
  /**
   * "Spells your opponents cast that target this creature cost {2} more to cast." (CR 601.2f, 601.2c, 604.2, 113.6, D-149): a static ability of a permanent (its own, or one a
   * `grantAbility` gives it, read from the abilities it has after layer 6, CR 613.1f) that adds `amount` generic mana to the total cost of each spell `spells` describes, as the cost is
   * determined, after the targets are chosen (CR 601.2c). The filter describes a spell being cast as `costReduction`'s does (`controller` is relative to the permanent's controller,
   * `targetsObject: { isSource: true }` is "that target this creature": the permanent that has the ability). The increase comes before any reduction (CR 601.2f); every instance applies.
   */
  | {
      readonly kind: 'costIncrease';
      readonly spells: ObjectFilter;
      readonly amount: number;
      /**
       * "During your turn, spells your opponents cast cost {1} more to cast" (Tithe Taker, CR 601.2f, 604.2): the tax applies only while it is the turn of the controller of the
       * permanent that has it.
       */
      readonly duringYourTurn?: true;
    }
  /**
   * "Strive — ~ costs {2}{R} more to cast for each target beyond the first." (Prismari deck, group 1, D-641, CR 601.2f, 601.2c, 118.8; Strive is an ability word, CR 207.2c): a
   * static ability of the spell itself, which works on the stack (CR 113.6d), that adds `cost` (mana only, no X) to the total cost once for each target the spell has beyond the first
   * (a spell with no target, or one, costs nothing more). The targets are chosen before the total cost is determined (CR 601.2c, 601.2f), so the number of targets is the
   * number chosen; a slot of any number of targets offers no more targets than the caster could pay for. The increase is part of the cost before the reductions (CR 601.2f).
   */
  | { readonly kind: 'costPerExtraTarget'; readonly cost: readonly Cost[] }
  /**
   * "Abilities your opponents activate that target a Merfolk you control cost {2} more to activate." (Kopala, Warden of Waves; CR 601.2f, 602.2b, 602.2c, 118.8, 604.2): a static ability of a
   * permanent on the battlefield that adds `amount` generic mana to the cost of each activated ability (a loyalty ability and an Equip ability included, a mana ability never: it has no target)
   * that a player who is an opponent of its controller activates (`activators`) when one of the targets the activation chose is an object `targeting` matches (read with the permanent that
   * has this ability as the source and its controller as "you"). The targets are chosen before the total cost is determined (CR 602.2b), so the increase is worked out after them; it comes
   * before any reduction (CR 601.2f) and every instance applies. A cost with no mana gets one ({2} is a mana cost of its own). The targets offered are those that leave the cost payable, as for a
   * spell (`costIncrease`), and an ability whose every target is taxed beyond what the player can pay is not offered. A permanent that lost all its abilities has none (CR 613.1f).
   */
  | {
      readonly kind: 'abilityCostIncrease';
      readonly activators: 'opponents';
      /**
       * The object the activation targets. Absent (Tithe Taker, "abilities your opponents activate cost {1} more to activate unless they're mana abilities", CR 601.2f, 602.2b): every
       * activated ability that is not a mana ability, whatever it targets, is taxed; it is worked out with the cost as the ability is put on the stack (`adjustedAbility`).
       */
      readonly targeting?: ObjectFilter;
      readonly amount: number;
      /** "During your turn, abilities your opponents activate cost {1} more" (Tithe Taker): only while it is the turn of the controller of the permanent that has it. */
      readonly duringYourTurn?: true;
    }
  /**
   * "Equip abilities you activate that target enchanted creature cost {3} less to activate." (D-425, CR 601.2f, 602.2b, 118.7, 702.6a): a static ability of a permanent on the
   * battlefield that takes `amount` generic mana off the generic part of the mana cost of the Equip abilities (`abilities: 'equip'`) its controller activates, when one of the
   * targets the activation chose is an object `targeting` matches (read with the permanent that has this ability as the source: `hostOfSource` is the permanent it is attached
   * to). The targets are chosen before the total cost is determined (CR 602.2b), so the cost is worked out after them; the question "may this ability be activated at all?" assumes
   * the most favourable target (as `spellTargets` does for a spell, D-207). Never below zero, only the generic part (CR 601.2f), and it adds to the other reductions of the ability.
   */
  | {
      readonly kind: 'abilityCostReduction';
      readonly abilities: 'equip';
      readonly targeting: ObjectFilter;
      readonly amount: Amount;
    }
  /**
   * "The first activated ability you activate during your turn that targets a creature you control costs {2} less to activate." (Professor Hojo, CR 601.2f, 602.2b, 118.7, 602.2): a static ability of a
   * permanent on the battlefield that takes `amount` generic mana off the generic part of the mana cost of an activated ability (a loyalty ability and an Equip ability included) its controller activates
   * during their own turn when one of the targets the activation chose is a creature that player controls, and no activated ability that player activated earlier this turn had such a target
   * (`TurnLog.activated`: `targetedOwnCreature`, recorded as each activation is finished, whatever permanent the static ability is on). The targets are chosen before the total cost is determined
   * (CR 602.2b), so the cost is worked out after them; the question "may this ability be activated at all?" assumes the most favourable target, as for the Equip reduction. Never below zero, only the
   * generic part, and it adds to the other reductions of the ability.
   */
  | {
      readonly kind: 'abilityCostReduction';
      readonly abilities: 'firstTargetingYourCreature';
      readonly amount: Amount;
    }
  /**
   * "Plotting cards from your hand costs {2} less." (Doc Aurlock, Grizzled Genius, CR 702.170a, 118.7): a static ability of a permanent on the battlefield that takes
   * `amount` generic mana off the generic part of the plot cost of each card its controller plots from their hand. Plotting is a special action, not a spell or an ability, so
   * this is no `costReduction`; it never takes the cost below zero and changes no colored mana, and every instance applies.
   */
  | { readonly kind: 'plotCostReduction'; readonly amount: number }
  /**
   * "Spells of the chosen type you cast cost {W}{U}{B}{R}{G} less to cast. This effect reduces only the amount of colored mana you pay." (Morophon, the Boundless, issue 115;
   * CR 601.2f, 118.7, 118.7e, 118.7f, 604.2): a static ability of a permanent on the battlefield that takes up to one mana of each color of `colors` off the total cost of each spell
   * `spells` describes (a spell being cast, as `costReduction`'s filter does), as that cost is determined, with the other reductions. It reduces only colored mana: a color the cost
   * has no symbol of reduces nothing (the second sentence sets aside CR 118.7b and 118.7c, which would turn it into generic mana). A symbol of the color goes first, then a
   * Phyrexian symbol of it (CR 118.7f); a hybrid symbol with the color as one half is reduced by choosing that half (CR 118.7e; the rulings: the caster chooses the halves before the
   * total cost is determined), as many hybrid symbols as the colors left can take. Every instance applies.
   */
  | {
      readonly kind: 'colorCostReduction';
      readonly spells: ObjectFilter;
      readonly colors: readonly Color[];
    }
  /**
   * "Activated abilities of creature cards in your graveyard cost {1} less to activate." (D-461, CR 601.2f, 602.2b, 118.7, 113.6b): a static ability of a permanent on the
   * battlefield that takes `amount` generic mana off the generic part of the first mana cost of every activated ability (not a mana ability) of an object `objects` describes, whoever
   * activates it. The object is a card in the graveyard (`zone` is `graveyard`, `controller: 'you'` is "your graveyard", relative to the controller of the permanent with this ability)
   * whose ability works there (Unearth, Encore, Eternalize, an ability that says it functions from the graveyard). Worked out as the ability is activated, with the other
   * reductions (`costReducedIf`, `costReducedBy`); never below zero, only the generic part, so a cost with no generic mana is not changed.
   */
  | {
      readonly kind: 'abilityCostReduction';
      readonly abilities: 'ofObjects';
      readonly objects: ObjectFilter;
      readonly amount: Amount;
      /**
       * "This effect can't reduce the mana in that cost to less than one mana" (issue 345, Agatha of the Vile Cauldron, CR 601.2f, 118.7): the reduction of this static ability leaves
       * at least this many mana in the cost (a generic number counts its value, any other symbol one, X none). With it `objects` may name creatures on the battlefield
       * (`zone: 'battlefield'`) as well as cards in a graveyard.
       */
      readonly minTotal?: number;
      /**
       * "The first activated ability of an artifact you activate each turn costs {2} less to activate." (Tezzeret, Betrayer of Flesh; issue 128, CR 601.2f, 602.2b, 605.1a): the reduction applies
       * only to the first ability of a permanent `objects` describes (an artifact; the controller's own) that its controller activates in the turn, a mana ability included, whatever it is: later
       * ones, and the first one of another player, are unaffected. Counted from `TurnLog.artifactActivated`, kept while some permanent has this ability. Only a battlefield filter that names
       * the card type artifact and `controller: 'you'`.
       */
      readonly firstOfArtifactEachTurn?: true;
    }
  /**
   * "Lands you control have "{T}: Add one mana of any color."" (D-099): the subject has the mana
   * ability, in layer 6 (CR 613.1f), in timestamp order with the other ability-changing effects, so
   * "loses all abilities" on the subject removes it and one that comes later does not. A mana ability can be
   * granted, and (D-151) an activated or a triggered ability: "has '{R}: Dragons you control get +1/+0 until end of turn'", "has 'Whenever
   * this creature attacks, it deals 7 damage to target creature defending player controls'". It is added after the subject's other
   * abilities, a granted ability for each source that grants one. With `activateOnlyIf` or a cost it is the ability the
   * subject has, activated by its own controller; a triggered one triggers as the subject's own, with the subject as its source.
   */
  | {
      readonly kind: 'grantAbility';
      readonly subject: StaticSubject;
      readonly ability:
        | ManaAbility
        | Extract<Ability, { readonly kind: 'activated' | 'triggered' }>
        // D-149 (CR 604.1, 613.1f): a static ability of the kind `costIncrease`, the only static ability a static ability gives.
        | (Extract<Ability, { readonly kind: 'static' }> & {
            readonly static: Extract<StaticEffect, { readonly kind: 'costIncrease' }>;
          })
        // Dancer's Chakrams (CR 604.1, 613.1f, 613.8): "Equipped creature ... has \"Other commanders you control get +2/+2 and have lifelink,\"": a "+N/+N" or a keyword the
        // permanent that has the ability gives to a group (a filter subject, "other" and "you" read against that permanent and its controller). `derive` reads it from the abilities the
        // permanent has after layer 6 and applies it in a second pass, so a creature that loses all abilities loses what it gave.
        | (Extract<Ability, { readonly kind: 'static' }> & {
            readonly static: Extract<StaticEffect, { readonly kind: 'modifyPt' | 'grantKeyword' }>;
          })
        // Umbra Mystic (CR 702.89a, 613.1f): "Auras attached to permanents you control have umbra armor": the one replacement ability a static ability gives. The engine reads the
        // Umbra armor of an Aura from the abilities it has after layer 6, so a granted one protects the permanent as a printed one does; the subject is an Aura (the `umbraArmor` of
        // anything else does nothing).
        | (Extract<Ability, { readonly kind: 'replacement' }> & {
            readonly replacement: Extract<Replacement, { readonly kind: 'umbraArmor' }>;
          });
    }
  /**
   * "~ is the chosen type in addition to its other types." (D-100): the subject also has the creature
   * type its permanent chose as it entered, in layer 4 (CR 613.1d) with the permanent's timestamp.
   * Only the permanent itself (`this`) and only the chosen type are supported for now, always
   * additive. It is a layer 4 effect, so "loses all abilities" (layer 6) does not take it away once it
   * applies (CR 613.6). Needs `asEntersChoose` of `creatureType` on the same face.
   */
  | {
      readonly kind: 'setTypes';
      readonly subject: StaticSubject;
      readonly chosenType: true;
      readonly additive: true;
    }
  /**
   * "Other creatures you control are Juggernauts in addition to their other creature types" (D-139, CR 613.1d, 205.1b): the subject has
   * `subtypes` and `types` (at least one list, never both empty) in addition to everything it has, in layer 4, with the permanent's
   * timestamp. What the subject matches is read from the object's types after layer 1 and the continuous effects of resolved spells (CR
   * 613.8: no effect of this kind depends on another one, so each reads the same view); it has no condition ("as long as").
   */
  | {
      readonly kind: 'setTypes';
      readonly subject: StaticSubject;
      /**
       * `true`: "in addition to its other types". Left out (D-145, CR 205.1a, 205.3d): "Enchanted creature ... is a green Elk creature": the
       * card types listed replace the object's card types (an instant or sorcery stays one), and the subtypes listed replace its
       * creature types (the other kinds of subtype stay), as the continuous effect `setTypes` does.
       */
      readonly additive?: true;
      readonly chosenType?: undefined;
      readonly subtypes?: readonly Subtype[];
      readonly types?: readonly CardType[];
    }
  /**
   * "Enchanted creature is a green Elk creature" (D-145, CR 613.1e, 105.3): the subject's colors are replaced by `colors` (an empty list
   * makes it colorless), in layer 5, with the permanent's timestamp; the last effect of the layer wins (CR 613.7).
   */
  | {
      readonly kind: 'setColors';
      readonly subject: StaticSubject;
      readonly colors: readonly Color[];
    }
  /**
   * "Enchanted creature loses all abilities" (D-145, CR 613.1f, 604.1): the permanent the Aura or Equipment is attached to loses every
   * ability it has when this effect applies in layer 6 (timestamp order with the keywords and abilities granted: one granted later still
   * applies, CR 613.7), its own static abilities included, and has none of its printed abilities left to apply for the rules. The subject is
   * `attached` with no host type or supertype (an Aura that can be attached only to a creature, CR 303.4m, is checked by its own enchant
   * ability). A filter subject ("Non-Horror creatures with slime counters on them lose all abilities", CR 613.1f, 613.8) is matched by what no layer 6 effect changes: the types,
   * colors and counters of the objects as they are before layer 6 (a filter that reads keywords or abilities is refused, `validateCard`), so no dependency arises; when the permanent
   * with the ability itself matches the group of an older permanent's ability, it loses its own and applies nothing (CR 613.7: timestamp order).
   */
  | {
      readonly kind: 'loseAllAbilities';
      readonly subject: { readonly kind: 'attached' } | Extract<StaticSubject, { kind: 'filter' }>;
    }
  /**
   * "Activated abilities of sources with the chosen name can't be activated." (Phyrexian Revoker, CR 602.5, 605.1a, 607.2d): no activated ability, mana abilities and loyalty abilities
   * included, of an object whose name is the one this permanent chose as it entered (`asEntersChoose` of `cardName`) can be activated, wherever the object is (a card in a hand with cycling too).
   * Abilities that are not activated (triggered, static) are not affected. Needs `asEntersChoose` of `cardName` on the same face; with no name chosen nothing is stopped.
   */
  | { readonly kind: 'cantActivateChosenName' }
  /**
   * "As long as there are fewer than eight cards in your graveyard, ~ isn't a creature" (D-229, CR 613.1d, 205.1a): in layer 4 the subject loses these card types
   * (with the permanent's timestamp). The subtypes correlated with a type that is removed go with it unless the object still has another type they belong to
   * (CR 205.1a: a creature that stops being a creature is no longer a God). Only the permanent itself (`this`).
   */
  | {
      readonly kind: 'loseTypes';
      readonly subject: StaticSubject;
      readonly types: readonly CardType[];
    }
  /**
   * "Each non-Equipment artifact and non-Aura enchantment you control with mana value 4 or greater is a 4/4 Elemental creature in addition to its other types and has indestructible, haste,
   * and "Whenever this creature deals combat damage to a player, draw a card."" (Bello, Bard of the Brambles; CR 613.1d, 613.1f, 613.4b, 205.1b): one effect that applies in three layers.
   * Each permanent the subject names has `types` and `subtypes` in addition to everything it has (layer 4), has the `keywords` and `abilities` (layer 6) and has base power and toughness
   * `power`/`toughness` (layer 7b), each with the timestamp of the permanent that has this ability (CR 613.7a). What the subject matches is read as a static `setTypes` reads it. CR 613.6: the
   * effect starts to apply in layer 4, so it goes on applying in the later layers even when its permanent loses all abilities in layer 6, which the separate static abilities
   * `setTypes`, `setPt` and `grantKeyword` do not do; an effect that takes the abilities of the affected permanent away later (layer 6, timestamp order) still removes what this one gave.
   * A condition is one a static `setTypes` may have (it reads no characteristic: "during your turn").
   */
  | {
      readonly kind: 'animate';
      readonly subject: Extract<StaticSubject, { readonly kind: 'filter' }>;
      /** The card types added, never empty ("creature"). */
      readonly types: readonly CardType[];
      readonly subtypes?: readonly Subtype[];
      readonly power: number;
      readonly toughness: number;
      /**
       * "has base power and base toughness each equal to its mana value" (Starfield of Nyx; CR 613.4b, 202.3): the base power and toughness of each permanent the effect applies to
       * are its own mana value, read as the permanents are looked at; `power` and `toughness` are then 0 and not read.
       */
      readonly baseFromManaValue?: true;
      /** Keywords without parameters (`GRANTABLE_KEYWORDS`), each given in layer 6. */
      readonly keywords?: readonly Keyword[];
      /** Activated, triggered and mana abilities given in layer 6, each read as the affected permanent's own. */
      readonly abilities?: readonly (
        | ManaAbility
        | Extract<Ability, { readonly kind: 'activated' | 'triggered' }>
      )[];
    }
  /**
   * "Other creatures you control have base power and toughness 5/3" (D-139, CR 613.4b): the subject's power and toughness are set to
   * these numbers in layer 7b, in timestamp order with the other effects that set them (the permanent's own timestamp); counters
   * and +N/+N effects still apply on top (layer 7c). No condition. A subject with no power and toughness (a noncreature) is set too
   * (CR 208.3a) but still has none unless it is a creature, as `setPt` of an effect.
   */
  | {
      readonly kind: 'setPt';
      readonly subject: StaticSubject;
      readonly power: number;
      readonly toughness: number;
    }
  /**
   * "Juggernauts you control can't be blocked by Walls" (D-139, CR 509.1b): each object the subject names can't be blocked by a creature
   * that `blockers` matches (types, subtypes, colors, ... of the blocking creature as it is now; `controller` is relative to the controller of
   * the permanent with this ability, which usually says nothing). It is a restriction of blocking (CR 613.11: read where the rule acts, not
   * in a layer) and is gone with the ability.
   */
  | {
      readonly kind: 'cantBeBlockedBy';
      readonly subject: StaticSubject;
      readonly blockers: ObjectFilter;
    }
  /**
   * "As long as a card exiled with this creature is a creature card, this creature has the power, toughness, and creature types of the last
   * creature card exiled with it. It's still a Shapeshifter." (D-139, CR 607.2a, 613.1d, 613.4b): `from` names the card among those the
   * permanent exiled with its linked ability (`exile.linked`) that counts: the last one in the order they were exiled that matches it. When there is
   * such a card the permanent, which must be the subject (`this`), has that card's printed power and toughness (layer 7b) and its creature
   * types in place of its own, besides `alsoSubtypes` (layer 4); with none the ability does nothing. The words "as long as" are
   * this: there is no separate condition. Only `this`.
   */
  | {
      readonly kind: 'takeFromLinkedExile';
      readonly subject: { readonly kind: 'this' };
      readonly from: ObjectFilter;
      readonly alsoSubtypes?: readonly Subtype[];
    }
  /**
   * "As long as the top card of your library is a Goblin card, this creature has all activated abilities of that card." (issue 144, Conspicuous Snoop; CR 613.1f, 113.6, 604.1, 401.5):
   * while the top card of its controller's library matches `card` (a filter describing the card as it is printed: its card types, subtypes, colors; no zone, owner or controller), the
   * permanent, which must be the subject (`this`), has every activated and mana ability of that card, in layer 6 with the permanent's timestamp, after its own abilities; with no card
   * on top, or one that does not match, it has none. The words "as long as" are this: there is no separate condition. Read from the card as printed (it is in a library: no layer but a copy
   * effect changes it there), each time the permanent's abilities are looked at, so a new top card changes them at once. Only `this`.
   */
  | {
      readonly kind: 'grantActivatedAbilitiesOfTopCard';
      readonly subject: { readonly kind: 'this' };
      readonly card: ObjectFilter;
    }
  /**
   * "Creatures you control have all activated abilities of all land cards exiled with this creature." (issue 102, Steward of the Harvest; CR 613.1f, 607.2a, 113.6): while the permanent has
   * the ability, every permanent `subject` names has every activated and mana ability of each card in exile that the permanent exiled with its linked ability (`exile.linked`) and that `from`
   * matches (a filter describing the card as printed: card types, subtypes, colors; no zone, owner or controller), in layer 6 with the permanent's timestamp, after their own abilities. A card
   * that leaves exile is no longer one of them. Read each time the abilities of a permanent are looked at.
   */
  | {
      readonly kind: 'grantActivatedAbilitiesOfLinkedExile';
      readonly subject: StaticSubject;
      readonly from: ObjectFilter;
    }
  /**
   * "You have hexproof." (CR 702.11b, 113.6, D-149): the controller of the permanent with the ability can't be the target of spells or
   * abilities their opponents control, while the permanent has the ability (the same as hexproof of a permanent, for the player). A player's
   * own spells and abilities can still target them. Read where targets are chosen and again as the spell or ability resolves (CR 608.2b).
   */
  | { readonly kind: 'playerHexproof' }
  /**
   * "You have protection from the chosen card type." (CR 702.16a, 702.16b, 702.16e; D-376): while the permanent has the ability, its controller has protection
   * from a card type: spells and abilities from a source of that type can't target the player (CR 702.16b), and damage that would be dealt to the player by
   * such a source is prevented (CR 702.16e). `from: 'chosenCardType'` is the type the permanent chose as it entered (needs `asEntersChoose` of `cardType`, nothing
   * is protected when it chose none); `from: 'cardType'` names the types. Read from the abilities of the permanents on the battlefield after the layers
   * (`rules/player-protection.ts`), so a permanent that lost its abilities protects nobody. Auras that enchant a player are not modelled (see `docs/ROADMAP.md`).
   */
  | { readonly kind: 'playerProtection'; readonly from: 'chosenCardType' }
  | {
      readonly kind: 'playerProtection';
      readonly from: 'cardType';
      readonly types: readonly CardType[];
    }
  /**
   * "You can't lose the game" (CR 104.3, 104.3b, D-149): while the permanent has the ability, its controller does not lose the game for having
   * 0 or less life, for drawing from an empty library, for ten poison counters or for 21 combat damage from one commander
   * (state-based actions, CR 704.5a-c, 704.6c); the numbers stay what they are, and the player loses when the ability is gone and a
   * state-based action then finds the condition still true. It does not stop a player from conceding (CR 104.3a).
   */
  | { readonly kind: 'cantLoseGame' }
  /**
   * "This creature can't attack its owner." (CR 508.1a, 113.1, 113.6; Elrond of the White Council gives it to the creatures it takes): the creature can't be declared as attacking its owner (the
   * player, not planeswalkers or battles they control or protect). Read from the abilities the creature has after the layers, where attackers are declared; given for good by `grantAbility`.
   */
  | { readonly kind: 'cantAttackItsOwner' }
  /**
   * "Your opponents can't win the game" (CR 104.2, D-149): while the permanent has the ability, no effect makes the opponents of its controller
   * win the game. The engine has no effect that says a player wins; a player who is the last one in the game wins by CR 104.2a, which
   * "overrides all effects that would preclude that player from winning the game", so this ability changes nothing the engine does today.
   */
  | { readonly kind: 'opponentsCantWin' }
  /**
   * "Your opponents can't gain life." (CR 119.7, 604.1, D-363; the Hashaton deck, Archfiend of Despair): while the permanent has the ability, no opponent of its
   * controller can gain life. Every gain of life goes through `rules/life-gain.ts`: a gain by such a player does not happen (no life change, no `lifeGained` event,
   * nothing for a "whenever you gain life" trigger or the turn log to count), the replacement effects that would change the gain do nothing (CR 119.7), and an
   * effect that sets a life total does not raise one (`setLifeTotal`). `who` is `opponents`, the only group the engine reads. Read from the abilities of the
   * permanents on the battlefield after the layers (`rules/player-protection.ts`); a permanent that lost its abilities protects nobody. No condition.
   */
  | { readonly kind: 'cantGainLife'; readonly who: 'opponents' | 'players' }
  /**
   * "If an opponent would begin an extra turn, that player skips that turn instead." (CR 614.10, 500.7; Trouble in Pairs): while the permanent has the ability, an extra turn of an
   * opponent of its controller that would begin is skipped: it is taken off the turns waiting and does not begin (`turnSkipped` event), and the turn order goes on with the next extra turn
   * waiting or with the next player. An extra turn is created whether or not the permanent is there; only the turn about to begin is skipped (CR 614.10: once a turn has started it
   * can no longer be skipped). Read from the abilities of the permanents on the battlefield after the layers (`rules/skip-turns.ts`); a permanent that lost its abilities skips nothing.
   */
  | { readonly kind: 'opponentsSkipExtraTurns' }
  /**
   * "Each opponent can't draw more than one card each turn." (CR 121.2b, 604.1; Narset, Parter of Veils): while the permanent has the ability, no player `who` names (the opponents of its
   * controller, or every player) draws more than `max` cards in a turn. It applies to individual card draws, so an instruction to draw several cards draws up to the limit and the
   * draws past it do not happen (no card moves, no `cardDrawn` event, no loss for an empty library). The draws counted are those the player made this turn, including the ones made before the
   * permanent entered (`SeatState.cardsDrawnThisTurn`). Read from the abilities of the permanents on the battlefield after the layers; a permanent that lost its abilities limits nobody.
   */
  /**
   * "No more than one creature can attack each combat." / "No more than one creature can block each combat." (CR 508.1c, 509.1b, 604.1; Silent Arbiter): while the permanent has the
   * ability, no more than `max` creatures can be declared as attackers (`attack`: by the attacking player, in one declaration) or as blockers (`block`: by all the defending players
   * together, in one combat) in a combat. It is a restriction: a declaration with more is illegal, and a requirement ("attacks each combat if able") is obeyed as far as the restriction
   * lets it be (CR 508.1d). Several such abilities give the least `max`. Read from the abilities of the permanents on the battlefield after the layers.
   * With `against: 'this'` ("No more than one creature can attack The Eternal Wanderer each combat", `what` is `attack`) the limit counts only the creatures declared as attacking the
   * permanent that has the ability, not those attacking a player or another permanent; it is a limit of its own (`attackLimitsAgainst`), several on one permanent give the least.
   */
  | {
      readonly kind: 'combatCreatureLimit';
      readonly what: 'attack' | 'block';
      readonly max: number;
      readonly against?: 'this';
    }
  | { readonly kind: 'drawLimit'; readonly who: 'opponents' | 'players'; readonly max: number }
  /**
   * "Damage can't be prevented." (CR 615.12, 101.2, 604.1; Everlasting Torment): while the permanent has the ability, no damage is prevented, whoever deals it and
   * whoever or whatever it is dealt to. The prevention effects still apply to the damage event, once each (CR 615.12a), and prevent nothing, but their additional
   * effects take place (a counter a static prevention removes); a shield is not reduced and none is reported as `damagePrevented`. Read from the abilities of the
   * permanents on the battlefield after the layers (`rules/global-statics.ts`); a permanent that lost its abilities does nothing. No condition.
   */
  | { readonly kind: 'damageCantBePrevented' }
  /**
   * "All damage is dealt as though its source had wither." (CR 702.80a, 120.3d, 604.1; Everlasting Torment): while the permanent has the ability, all damage dealt to
   * a creature is -1/-1 counters its source's controller puts on it, not marked damage, as if each source had wither. Damage to a player, planeswalker or battle
   * is as usual. Read from the abilities of the permanents on the battlefield after the layers. A source that already has wither or infect changes nothing. No condition.
   */
  | { readonly kind: 'damageAsThoughWither' }
  /**
   * "If an opponent would search a library, that player searches the top four cards of that library instead." (Aven Mindcensor, CR 701.23, 614.1a, 604.1): while the permanent has the
   * ability, a search of a library by an opponent of its controller finds only among the top `count` cards of that library (the library is shuffled afterwards as the search says). Read from
   * the abilities of the permanents on the battlefield after the layers (`rules/global-statics.ts`); with several, the smallest number applies. No condition.
   */
  | { readonly kind: 'opponentSearchTopOnly'; readonly count: number }
  /**
   * "Creatures you control can't have -1/-1 counters put on them." (D-380, CR 122.6, 101.2, 604.1; the Hashaton deck, Darksteel Angel): while the permanent has the
   * ability, no counter of the kind `counter` is put on a permanent `subject` names (a group, `this`, or `attached`), by any means: an effect that puts counters
   * on it, proliferate, wither and infect damage, a connive or a loyalty cost, a counter it would enter with (CR 122.6: counters put on an object as it enters the
   * battlefield are put on it too, so a creature that returns with a +1/+1 counter or an Angel that would enter with one enters without it), a Saga's lore counter.
   * Nothing is put on it, so there is no `counterAdded` event and nothing for a "whenever one or more counters are put on" ability to see; the rest of what the
   * effect did still happens (CR 101.2: a "can't" effect makes the instruction do nothing, it does not undo the rest). Counters it already has stay, and the
   * ability does not stop them being removed. The subject is read as the permanent is on the battlefield (as it would be, for one that enters), from the
   * permanents on the battlefield as the new one enters; a permanent never stops itself getting a counter as it enters. Counters in other zones (a suspended card's
   * time counters) are not read. `counter` is the name of the kind (`-1/-1`, `+1/+1`, `loyalty`...). The ability of the permanent: lost with "loses all abilities".
   */
  | { readonly kind: 'cantHaveCounters'; readonly subject: StaticSubject; readonly counter: string }
  /**
   * "This artifact can't be sacrificed." (CR 701.21a, 101.2, 604.1; Hithlain Rope): while the permanent has the ability, no player can sacrifice it. A sacrifice
   * that names it does nothing (CR 101.2: a "can't" effect makes the instruction do nothing) and a cost that sacrifices it can't be paid; it is also no choice for a
   * cost or an effect that sacrifices a permanent of a kind (`rules/sacrifice-prevention.ts`), so such a cost is not paid without a sacrifice. Said of the permanent
   * itself. The ability of the permanent: lost with "loses all abilities".
   */
  | { readonly kind: 'cantBeSacrificed' }
  /**
   * "Room abilities of dungeons you own trigger an additional time." (Hama Pashar, Ruin Seeker; CR 603.2d, 309.4c): while the permanent has the ability, each room ability of the dungeon
   * of its controller (the dungeon they own in the command zone) triggers once more as the venture marker moves into the room: the same room ability, a second time, and the marker does
   * not move further. Each permanent with the ability adds one. No subject or condition.
   */
  | { readonly kind: 'roomAbilitiesTriggerAgain' }
  /**
   * "If a triggered ability of a Shaman or another Wizard you control triggers, that ability triggers an additional time." and "If a triggered ability of
   * equipped creature triggers, that ability triggers an additional time." (D-220, CR 603.2d): each time a triggered ability of a permanent `subject` names
   * triggers, it triggers one more time, an exact copy of the trigger (the same event, so the same targets are chosen for each and each is put on the stack
   * and resolves on its own). Each permanent with the ability adds one, so two of them make three. It applies to the triggered abilities of permanents on the
   * battlefield (not to delayed triggered abilities or to those of an emblem or the monarch), as they trigger, whatever the effect of the ability. `subject`
   * is a group of permanents (`controller: 'you'` the controller of the permanent with this ability, `other` leaves it out) or `attached`.
   * `cause` (D-339, group 3-b of the Niv-Mizzet deck): "If you casting or copying an instant or sorcery spell causes a triggered ability of a permanent you
   * control to trigger, that ability triggers an additional time." Only a trigger whose event is the cause counts: the controller of this ability casting a
   * spell (`castSpell`) or copying one (`castSpell` with `orCopy`) that `spell` names (the spell as it is on the stack, or as it last was). The abilities
   * that trigger on that cast event are doubled (a `castSpell` trigger, a magecraft one too); one that merely follows from the spell (it entering, or a
   * permanent becoming its target) is another event and is not doubled. Without `cause` every trigger of the permanents `subject` names is doubled.
   * `permanentEnters` (Yarok, the Desecrated): only the triggers of a permanent entering, whoever controls it, are doubled.
   */
  | {
      readonly kind: 'doubleTriggers';
      readonly subject: StaticSubject;
      readonly cause?:
        | { readonly kind: 'castOrCopySpell'; readonly spell: ObjectFilter }
        // Issue 81 (Windcrag Siege, CR 603.2d, 508.1m): "If a creature attacking causes a triggered ability of a permanent you control to trigger": only a trigger whose event is a creature attacking (`attacks`, `attackBatch`) counts.
        | {
            readonly kind: 'creatureAttacks';
            /** Wulfgar of Icewind Dale (CR 603.2d): "If a creature you control attacking causes": the attacking creature is one the doubler's controller controls. */
            readonly byYou?: true;
          }
        // Felix Five-Boots (CR 603.2d, 510.2): "If a creature you control dealing combat damage to a player causes a triggered ability of a permanent you control to trigger": only a trigger whose event is a creature the doubler's controller controls dealing combat damage to a player (`dealsCombatDamage` to a player, or a `combatDamageBatch` of creatures you control) counts.
        | { readonly kind: 'creatureDealsCombatDamageToPlayer' }
        // Panoptic Projektor (CR 603.2d, 701.40b, 708.8): "If turning a face-down permanent face up causes a triggered ability of a permanent you control to trigger": only a trigger whose event is a permanent turned face up (`turnedFaceUp`, the permanent's own "When this creature is turned face up" included), whoever turned it, counts. A replacement effect ("As this is turned face up") is not a trigger and is not doubled.
        | { readonly kind: 'permanentTurnedFaceUp' }
        // Wayta, Trainer Prodigy (CR 603.2d, 120.3): "If a creature you control being dealt damage causes a triggered ability of a permanent you control to trigger": only a trigger whose event is a creature the doubler's controller controls being dealt damage (`dealtDamage`, the creature's own "Whenever this creature is dealt damage" included) counts.
        | { readonly kind: 'creatureDealtDamage' }
        // Yarok, the Desecrated (CR 603.2d, 603.6a): "If a permanent entering causes a triggered ability of a permanent you control to trigger": only a trigger whose event is a permanent entering the battlefield, under any player's control (`entersBattlefield`, `entersBatch`, `landfall`) counts.
        | {
            readonly kind: 'permanentEnters';
            /**
             * Issue 105 (Panharmonicon, CR 603.2d): "If an artifact or creature entering causes a triggered ability of a permanent you control to trigger": only a permanent that has
             * one of these card types as it enters counts (the object whose entering caused the trigger). A batch trigger names no one object, so it is not doubled with this.
             */
            readonly entering?: readonly CardType[];
          };
    }
  /**
   * "You can't cast ~ during your first, second, or third turns of the game." (CR 101.2, 601.2, 113.6, D-149): the ability of a card that works
   * where the card could be cast from (the hand, the command zone, a graveyard or exile): the card can't be cast, by any means (an alternative cost
   * or a free cast too, CR 101.2), while the ability's `condition` holds as it would be cast, read for the player who would cast it with the card as
   * "this" (`ownTurnNumber` is "your first, second, or third turn"). The condition is required: without it the card could never be cast.
   */
  | { readonly kind: 'cantCastThis' }
  /**
   * "Prevent all combat damage that would be dealt to this creature" (CR 615.1, 113.6, D-149): a static ability of a permanent: while it has the
   * ability all the damage of the `scope` (`combat`: combat damage, `noncombat`, `all`) that would be dealt to it is prevented, as an
   * effect that prevents all damage does (CR 615.6: it is never dealt, so no marked damage, no life loss from it, no lifelink,
   * no deathtouch). It reads the abilities the permanent has as the damage would be dealt, so it is lost with "loses all abilities". It
   * is about the permanent itself (`this`), or, on an Aura or Equipment, about the permanent it is attached to (`attached`, "prevent all damage that would be
   * dealt to equipped creature", CR 303.4, 301.5): the prevention effect then comes from the attaching permanent, so a creature that loses its abilities is still
   * protected, and the effect's `condition` ("as long as you have a full party") is read for the attaching permanent's controller.
   */
  | {
      readonly kind: 'preventDamageToThis';
      readonly subject: { readonly kind: 'this' } | { readonly kind: 'attached' };
      readonly scope: PreventScope;
      /**
       * "If this creature would be dealt damage, prevent that damage and remove a +1/+1 counter from it." (issue 159, CR 615.1, 122.1): each
       * damage event this ability prevents also removes one counter of this kind from the permanent, if it has one (the damage is prevented
       * either way). The counter is a power and toughness counter, `+1/+1` or `-1/-1`.
       */
      readonly removeCounter?: string;
    }
  /**
   * "Prevent all combat damage that would be dealt by this creature" and "Prevent all noncombat damage that would be dealt to you and other permanents you control"
   * (CR 615.1, 113.6, 120.3; Planeswalker Party deck): a static ability of a permanent that prevents all the damage of the `scope` (`combat`, `noncombat`, `all`) of one kind
   * of event, as an effect that prevents all damage does (CR 615.6: it is never dealt). `dealtByThis`: every event whose source is this permanent, whoever or whatever is
   * the recipient. `dealtToYouAndYourOtherPermanents`: every event whose recipient is the controller of the permanent or another permanent that controller controls (a
   * permanent on the battlefield; not this one: it is said as `preventDamageToThis`), whatever the source. It reads the abilities the permanent has as the damage would be dealt (lost
   * with "loses all abilities") and the controller as it is then (CR 613.1b). It is about permanents on the battlefield only.
   */
  | {
      readonly kind: 'preventDamageAround';
      readonly scope: PreventScope;
      /**
       * `dealtToYouAndYourPlaneswalkers` ("If a source would deal damage to you or a planeswalker you control", Ajani Steadfast's emblem, CR 114.4, 120.3): the recipient is the
       * controller or a planeswalker permanent that controller controls (this one included, which is why it is said apart from `dealtToYouAndYourOtherPermanents`).
       */
      readonly events:
        | 'dealtByThis'
        | 'dealtToYouAndYourOtherPermanents'
        | 'dealtToYouAndYourPlaneswalkers'
        | 'dealtToYouAndYourPermanents'
        | 'dealtToYourOther'
        | 'dealtToYour';
      /**
       * `dealtToYour` ("Prevent all combat damage that would be dealt to attacking artifact creatures you control", Losheel, Clockwork Scholar, CR 615.1, 120.2, 611.2c): like
       * `dealtToYourOther`, but this permanent is covered too when `recipients` matches it. The filter is read as each damage event would be dealt, so it may name `attacking`.
       * `dealtToYourOther` ("If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage", Temple Altisaur, CR 615.1, 120.3, 109.4): the recipient is a
       * permanent on the battlefield that the controller of the permanent with the ability controls (as it is then), other than the permanent with the ability, and that `recipients`
       * matches. Required with `dealtToYourOther` and only there; it names no zone, controller, owner or stackKind (the event says them).
       */
      readonly recipients?: ObjectFilter;
      /**
       * "Prevent all but 1 of that damage" (CR 615.1): the damage of an event that is more than `keep` is prevented but for `keep` of it; the damage of 0 or of `keep` or less is not
       * touched. Left out, all of it is prevented. A whole number of 1 or more.
       */
      readonly keep?: number;
      /**
       * "Prevent half that damage, rounded up" (Gisela, Blade of Goldnight, CR 615.1, 107.1a): half of the damage of an event, rounded up, is prevented and the rest is dealt. Applied
       * once to an event (CR 614.5), whatever else changes the amount before or after it. Not with `keep`.
       * `dealtToYouAndYourPermanents`: the recipient is the controller or any permanent on the battlefield they control, this one included.
       */
      readonly half?: true;
    }
  /**
   * "Damage isn't removed from this creature during cleanup steps." (CR 514.2, 113.6, D-192): a static ability of a permanent: at the cleanup
   * step the damage marked on it, and the memory that a source with deathtouch dealt it damage, stay; the "until end of turn" effects still end.
   * It is read from the abilities the permanent has then (lost with "loses all abilities"). A permanent with it that has lethal damage dies
   * as any other does (CR 704.5g); regeneration and leaving the battlefield still clear the damage.
   */
  | { readonly kind: 'keepsDamage'; readonly subject: { readonly kind: 'this' } }
  /**
   * "You may cast creature spells with power 4 or greater from the top of your library. If you cast a creature spell this way, it gains haste until
   * end of turn." (CR 601.3, 601.2a, 702.10, D-151): while the permanent has the ability, its controller may cast the top card of their library if it
   * is a spell `spells` matches (as the card it is: its types, power, mana value; `controller` is not read), at the timing of its type and paying its
   * ordinary cost. A creature spell cast this way, with `gainsHaste`, becomes a permanent with haste until end of turn. The player looks at the top
   * card only through another ability (`lookAtTopOfLibrary`): casting does not reveal it before it is cast, and every player may see the spell on the
   * stack. Several such abilities each give the permission.
   */
  | {
      readonly kind: 'castFromTopOfLibrary';
      readonly spells: ObjectFilter;
      readonly gainsHaste?: true;
      /**
       * "You may cast spells from the top of your library by sacrificing a nonland permanent in addition to paying their other costs." (CR 601.2b, 601.2f, 118.8): a spell cast
       * from the library through this ability has the sacrifice of one permanent `sacrifice` matches (the caster controls it) as an additional cost, paid as the others are; with no
       * such permanent the spell cannot be cast that way. A cast of the card from another zone is not changed by it.
       */
      readonly sacrifice?: ObjectFilter;
    }
  /**
   * "Once during each of your turns, you may play a land from your graveyard or cast a permanent spell with mana value 3 or less from your graveyard. If you do, it gains
   * "When this permanent is put into a graveyard from the battlefield, exile it and you gain 2 life."" and "Once during each of your turns, you may cast an artifact spell
   * from your graveyard. If you cast a spell this way, that artifact enters tapped." (CR 601.2a, 305.1, 113.6, D-232): while the permanent has the ability, its controller
   * may, in their own turn and once in each turn for each such ability, play a land card from their graveyard (`land`) or cast a spell from it that `cast` matches (as the
   * card it is: types, mana value; `zone`, `owner` and `controller` are not read), at the timing of its type and paying its ordinary cost. Whichever they do uses the one
   * permission. The permanent the card becomes, as a land or as a spell, `entersTapped` if that is said and gains `gains` (a triggered ability) for as long as it lasts.
   */
  | {
      readonly kind: 'playFromGraveyardOnceEachTurn';
      readonly cast?: ObjectFilter;
      readonly land?: true;
      readonly entersTapped?: true;
      readonly gains?: Ability;
      /**
       * "Once during each of your turns, you may cast a creature spell from your graveyard by exiling three other cards from your graveyard in addition to paying its other costs." (issue 102,
       * Kotis, Sibsig Champion; CR 601.2b, 601.2f, 118.8): a spell cast from the graveyard with this permission has this many other cards of the graveyard exiled as an additional cost, chosen
       * as the cost is paid (the spell cannot be cast that way with fewer). Only with `cast`.
       */
      readonly exileOthers?: number;
      /**
       * "Once during each of your turns, you may cast a permanent spell from your graveyard by sacrificing a land in addition to paying its other costs." (Exploration Broodship; CR 601.2b,
       * 601.2f, 118.8, 701.21a): a spell cast from the graveyard with this permission has the sacrifice of one permanent `sacrifice` matches (the caster controls it) as an additional
       * cost, paid as the others are; with no such permanent the spell cannot be cast that way. Only with `cast`; a land played with `land` is not a spell and sacrifices nothing.
       */
      readonly sacrifice?: ObjectFilter;
      /**
       * "Once during each of your turns, you may cast a creature spell from among cards in your graveyard that were put there from anywhere other than the battlefield this turn." (Banon,
       * the Returners' Leader; CR 601.2a, 404.1, 400.7): only a card that was put into the graveyard this turn from a zone other than the battlefield (a hand, a library, the stack; read from
       * `TurnLog.graveyardedElsewhere`, so a card that moved on and came back is a new object and does not count). Only with `cast`, and not with `land`.
       */
      readonly putElsewhereThisTurn?: true;
    }
  /**
   * "During each of your turns, you may play a land and cast a permanent spell of each permanent type from your graveyard." (CR 601.2a, 305.1, 113.6): while the permanent has the
   * ability, its controller may, in their own turn, play a land card from their graveyard and cast from it one spell of each other permanent type (artifact, battle, creature,
   * enchantment, planeswalker): a slot for each type, used once a turn by this permanent. A card with several permanent types is played or cast as one of them and uses only that
   * type's slot (the land slot is the land play, which also uses the turn's land drop). The timing and the cost of the card are its own.
   */
  | { readonly kind: 'playFromGraveyardEachType' }
  /**
   * "You may play lands and cast spells from among cards in your graveyard you've surveilled this turn. If you cast a spell this way, you pay life equal to its mana value rather than paying
   * its mana cost." (Eye of Duskmantle, CR 701.25a, 601.2a, 305.1, 118.9, 119.4, 202.3, 604.1): while the permanent has the ability, its controller may play a land from their graveyard, or cast
   * a spell from it, when a surveil of theirs put that card into the graveyard this turn (`TurnLog.surveiledCards`: a card that has since left the graveyard is a new object and no longer
   * qualifies). The permission is not used up and is not limited to the controller's own turn: the card is played at the timing its type allows (a land in the controller's main phase with
   * the stack empty, CR 305.1, an instant at any time the controller has priority). A spell cast this way is cast for the alternative cost `lifeForMana` only (the life paid is its mana
   * value, with the X announced counted, CR 202.3e), never for its mana cost; a card with its own way to be cast from the graveyard keeps it.
   */
  | { readonly kind: 'playSurveiledFromGraveyard' }
  /**
   * "During each of your turns, you may play a land and cast a spell from among cards in graveyards that were put there from libraries this turn." (Coram, the Undertaker; CR 601.2a,
   * 305.1, 404.1, 400.7, 604.1): while the permanent has the ability, its controller may, in their own turn, play one land and cast one spell (each a slot of its own, used once a turn
   * by this permanent) from among the cards of any player's graveyard that were put there from a library this turn (`TurnLog.graveyardedFromLibrary`: a card that has since left the
   * graveyard is a new object and no longer qualifies; a discarded card is not one). The land play is the turn's land drop; the timing and the cost of the card are its own. No parameters.
   */
  | { readonly kind: 'playFromGraveyardsPutFromLibraries' }
  /**
   * "You may play Forests from your graveyard." and "You may play lands from your graveyard." (CR 305.1, 601.2a, 604.1, 113.6): while the permanent has the ability, its controller may
   * play a land card of their graveyard that `lands` matches (as the card it is: its types and subtypes; `zone`, `owner` and `controller` are not read; none is any land), as a
   * land play. When a land may be played, and how many, are those of the turn (CR 305.2, 505.6b): the permission only adds where the land may come from, and it is not used up
   * (unlike `playFromGraveyardOnceEachTurn`, which it may stand beside).
   */
  | { readonly kind: 'playLandsFromGraveyard'; readonly lands?: ObjectFilter }
  /**
   * "During your turn, as long as you've sacrificed a nontoken permanent this turn, you may play cards exiled with this creature." (Evendo Brushrazer, CR 607.2a, 601.2a, 305.1, 604.1): while the
   * permanent has the ability (and its `condition`, read where the card is played, as `evaluateCondition` reads it for its controller), its controller may play each card in exile that the
   * permanent exiled with its linked ability (`exile.linked`, `GameObject.linkedExile`), whoever owns it: a land as a land play (the turn's land drop, CR 305.2) and a spell cast at the timing of
   * its type paying its ordinary cost. The permission is not used up and lasts only while the permanent with the ability is on the battlefield with the condition true.
   */
  | {
      readonly kind: 'playFromLinkedExile';
      /**
       * "During each player's turn, that player may play a land or cast a spell from among cards exiled with this enchantment, and they may spend mana as though it were mana of any color to
       * cast that spell" (Share the Spoils, CR 607.2a, 601.2a, 305.1, 609.4b, 604.1): the holder of the permission is the player whose turn it is, whoever controls the permanent (a player who
       * has lost the game is no holder), and each of them plays one card, a land or a spell, in each turn of theirs (the permission is used up for the turn, and the land drop of the turn still
       * applies). `anyManaColor`: the mana to cast such a spell may be spent as though it were mana of any color (CR 609.4b). The `condition` of the static ability is not read.
       */
      readonly turnPlayer?: { readonly anyManaColor?: true };
    }
  /**
   * "You may activate abilities of creatures you control as though those creatures had haste." (CR 702.10b, 302.6, issue 345): while the permanent has the ability, a creature `creatures`
   * describes (read for the controller of the permanent: "you" is usual, the source is the permanent) is not held back by summoning sickness from an ability with {T} or {Q} in its
   * cost. It is no haste: the creature still cannot attack, and it is not shown with the keyword. A creature of another player never gets it.
   */
  | { readonly kind: 'activateAsThoughHaste'; readonly creatures: ObjectFilter }
  /**
   * "You may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once." (CR 606.3, 606.4): while the permanent has the ability, the
   * loyalty abilities of each planeswalker `planeswalkers` describes (battlefield permanents, read for the controller of the permanent with the permanent as the source) may
   * be activated `timesEachTurn` times in a turn instead of once; the limit is still counted for the planeswalker as a whole, over all its loyalty abilities, and the
   * loyalty cost of each activation is paid in full (CR 606.4). Sorcery timing still applies. The greatest `timesEachTurn` among the permanents that apply is the limit.
   */
  | {
      readonly kind: 'loyaltyActivationLimit';
      readonly planeswalkers: ObjectFilter;
      readonly timesEachTurn: number;
    }
  /**
   * "You may cast artifact spells as though they had flash" (D-139, CR 601.3b, 702.8a): its controller may cast the spells `spells` names at
   * the timing of an instant. `spells` describes the spell as it is cast (its card types, colors, mana value, ...; `controller` relative
   * to the controller of the permanent: "you" is usual, and a spell of another player never gets it, as the permission is the
   * controller's). The permission is only about when the spell may be cast: it gives the spell no flash keyword.
   *
   * `spells: { kind: 'this' }` (D-408, CR 601.3b, 601.3d, 113.6d): the spell's own ability, "You may cast this spell as though it had flash if it targets a
   * commander." It works on the card being cast, in the hand or any zone it is cast from, not on the battlefield, and takes the ability's `condition`
   * (none: always). A `spellTargets` condition is read as CR 601.3b and 601.3d say: the caster may begin to cast the spell as though it had flash if the choice
   * of targets could meet it, and the targets are then chosen from what meets it (`CastingContext.flashTargets`). Another condition is read as the spell is cast.
   *
   * `anyPlayer: true` ("Any player may cast Sliver spells as though they had flash.", CR 601.3b, 702.8a): every player, not only the controller of the permanent, may cast the spells
   * `spells` names at the timing of an instant (the caster is whoever casts the spell, so `controller` in the filter is read relative to the caster). Only with a filter of spells.
   */
  | {
      readonly kind: 'castAsThoughFlash';
      readonly spells: { readonly kind: 'this' } | ObjectFilter;
      readonly anyPlayer?: true;
      /**
       * "If you cast it any time a sorcery couldn't have been cast, the controller of the permanent it becomes sacrifices it at the beginning of the next cleanup step." (CR 307.1, 601.3b,
       * 603.7, 514.3a; Necromancy): the spell's own rider. When the spell is cast at a time a sorcery could not have been (it is not its caster's main phase with an empty stack), the
       * permanent it becomes has a delayed triggered ability (created as the spell resolves, CR 603.7a) that has its controller then sacrifice it at the beginning of the next cleanup
       * step; a spell that is countered, or cast when a sorcery could have been, has none. Only with `spells: { kind: 'this' }`, and only in a face with no condition on the permission.
       */
      readonly sacrificeIfCastAtInstantSpeed?: true;
      /**
       * "You may cast this spell as though it had flash by tapping three untapped creatures you control with flying in addition to paying its other costs." (Tegwyll's Scouring, CR 601.3b,
       * 601.2h, 118.8, 302.6): the spell's own permission costs these permanents, tapped as one of the costs of the cast (`filter` describes them, `count` of them, untapped, a cost that
       * is not {T}, so summoning sickness does not hold them back). It is paid exactly when the permission is what lets the spell be cast now: in a main phase of its caster with an empty
       * stack nothing is tapped, as a sorcery is cast; the spell can be cast at another time only when that many matching untapped permanents can be tapped. Only with `spells: this`.
       */
      readonly instantSpeedTap?: { readonly filter: ObjectFilter; readonly count: number };
      /**
       * "You may cast this spell as though it had flash if you pay {2} more to cast it." (Rout, CR 601.3b, 601.2f, 118.8): the spell's own permission costs this mana in addition to
       * the other costs (a `mana` cost, plain symbols), added to the total cost exactly when the permission is what lets the spell be cast now: in a main phase of its caster with an
       * empty stack nothing more is paid. Only with `spells: this`.
       */
      readonly instantSpeedMana?: readonly Cost[];
    }
  /**
   * "Your opponents can't cast spells during your turn." (CR 101.2, 601.2, 604.1, D-179): while the permanent has the ability (and its `condition`
   * holds, read for the permanent with `staticConditionHolds`), no opponent of its controller can cast a spell during a turn of that controller, by any
   * means (from the hand, with an alternative cost, for free as an effect resolves: "can't" beats "can", CR 101.2). Activated abilities, lands and
   * special actions are not spells and are not stopped. Read where the engine decides whether a card can be cast (`rules/cast-restrictions.ts`).
   */
  | { readonly kind: 'opponentsCantCastOnYourTurn' }
  /**
   * "Your opponents can't cast spells with mana value 3 or less." (CR 101.2, 601.2, 604.1, 202.3, D-282): while the permanent has the ability, no opponent of its
   * controller can cast a spell that `spells` describes (the spell as it is on the stack, CR 601.2a: its mana value, types, colors; the filter names no zone and no
   * controller), by any means. A spell with an {X} in its mana cost has the mana value its announced X gives it (CR 202.3e), so its X can not be less than what takes it
   * out of the filter (the announcement offers only those values, and the spell can be cast only if one of them can be paid). Activated abilities, lands and
   * special actions are not spells and are not stopped. Read where the engine decides whether a card can be cast (`rules/cast-restrictions.ts`).
   */
  | { readonly kind: 'opponentsCantCastSpells'; readonly spells: ObjectFilter }
  /**
   * "Creature spells you control can't be countered." (CR 101.2, 701.6a, 604.1, D-185): while the permanent has the ability, a spell on the stack
   * that `spells` matches, as it is on the stack (its types, colors, mana value; `controller` is relative to the controller of the permanent: "you"),
   * is not countered by a spell or ability that tries to (it stays on the stack and resolves). It is a static ability of a permanent on the
   * battlefield, so a permanent that lost its abilities gives none. The spell's own "can't be countered" is the `restriction` of its own face.
   */
  | { readonly kind: 'spellsCantBeCountered'; readonly spells: ObjectFilter }
  /**
   * "The "legend rule" doesn't apply to Slivers you control." (CR 704.5j, 604.1): while the permanent has the ability, the legend rule is not applied to the permanents on the battlefield that
   * `what` matches, as they are after the layers (`controller` is relative to the controller of the permanent: "you"). They are not counted as legendary duplicates: two of them with the
   * same name stay, and one of them does not make another permanent of that name, which the rule still covers, a duplicate. Read where state-based actions are checked (`rules/sba.ts`). A
   * permanent that lost all its abilities gives none (CR 613.1f).
   */
  | { readonly kind: 'legendRuleDoesntApply'; readonly what: ObjectFilter }
  /**
   * "Slivers you control and nontoken creatures you control are the chosen type in addition to their other creature types. The same is true for creature spells you control and
   * creature cards you own that aren't on the battlefield." (CR 205.3m, 613.1d, 604.3, 607.2d): the permanents on the battlefield that `what` matches (`controller` is relative to the
   * controller of the permanent: "you"), as they are after layer 3, also have the creature type this permanent chose as it entered, in layer 4 with the permanent's timestamp.
   * With `alsoCardsAndSpells` the same is true for the creature spells its controller controls and the creature cards its controller owns outside the battlefield (a graveyard, a
   * hand, a library, exile, the command zone: the effect works in every zone, as Changeling does, CR 702.73a). Without a type chosen, nothing is given. Needs `asEntersChoose` of
   * `creatureType` on the same face. What `what` matches is read from the object before this effect (CR 613.8: no effect of this kind depends on another one).
   */
  | {
      readonly kind: 'giveChosenCreatureType';
      readonly what: ObjectFilter;
      readonly alsoCardsAndSpells?: true;
    }
  /**
   * "Lands you control and land cards you own that aren't on the battlefield are Deserts in addition to their other types." (Dune Chanter, CR 613.1d, 205.1b, 604.3, 305.6): the cards its
   * controller owns outside the battlefield and the stack (a graveyard, a hand, a library, exile, the command zone: the effect works in every zone, as Changeling does, CR 702.73a) that
   * `what` matches (`controller` is absent or "you", read as "you own"; no zone, owner or combat) also have these `subtypes` and `types`, in layer 4 with the permanent's timestamp. At least one list
   * is not empty. The permanents on the battlefield are the business of a `setTypes` static of their own. What `what` matches is read from the object before this effect (CR 613.8: no effect of
   * this kind depends on another one). A permanent that lost all its abilities gives nothing (CR 613.1f).
   */
  | {
      readonly kind: 'giveTypesToCardsOffBattlefield';
      readonly what: ObjectFilter;
      readonly subtypes?: readonly Subtype[];
      readonly types?: readonly CardType[];
    }
  /**
   * "Nonland permanents you control and permanent spells you control are enchantments in addition to their other types." (Secret Arcade, CR 613.1d, 205.1b, 604.3, 110.4a): the permanent spells
   * its controller controls on the stack (a spell that is an artifact, creature, enchantment, planeswalker or battle spell, as it is after layer 1 and the effects of resolved spells) also
   * have these `types`, in layer 4 with the permanent's timestamp, so a trigger or a count about "an enchantment spell" sees it as it is cast. At least one type. The permanents on the
   * battlefield are the business of a `setTypes` static of their own. A permanent that lost all its abilities gives nothing (CR 613.1f).
   */
  | { readonly kind: 'giveTypesToPermanentSpells'; readonly types: readonly CardType[] }
  /**
   * "Each Sliver creature card in your graveyard has encore {X}, where X is its mana value." (CR 702.141a, 613.1f, 604.3, 202.3): a static ability of a permanent on the battlefield that
   * gives the cards in its controller's graveyard that `what` matches (the cards as they are in the graveyard: its types and the like; no zone, controller or owner) an Encore ability
   * whose cost is the generic mana of the card's own mana value. It works from the graveyard only (the ability functions there), is read as the cards are looked at (a card that enters
   * a graveyard has it at once, a card that leaves does not), and is not given to a card that has an Encore of its own (it keeps that one). A permanent that lost all its abilities
   * gives nothing (CR 613.1f).
   */
  | {
      readonly kind: 'grantEncoreToGraveyardCards';
      readonly what: ObjectFilter;
      /**
       * `manaCost` (Wire Surgeons, "Its encore cost is equal to its mana cost", CR 702.141a, 118.9): the cost is the card's own mana cost, symbol by symbol, instead of the generic mana of its
       * mana value. An {X} in it counts as 0 away from the stack (CR 202.3), so it is left out; a card with no mana cost gets no Encore (its cost could not be paid, CR 118.6).
       */
      readonly cost?: 'manaCost';
    }
  /**
   * "Each creature card in your graveyard that's a Cleric, Rogue, Warrior, and/or Wizard has unearth {1}{B}." (Solemn Doomguide, CR 702.84a, 613.1f, 604.3): as `grantEncoreToGraveyardCards`, a static
   * ability of a permanent on the battlefield that gives the cards of its controller's graveyard that `what` matches an Unearth ability with the fixed cost `cost`. It works from the graveyard only,
   * is read as the cards are looked at, and a card that has an Unearth of its own has one instance of the keyword. A permanent that lost all its abilities gives nothing (CR 613.1f).
   */
  | {
      readonly kind: 'grantUnearthToGraveyardCards';
      readonly what: ObjectFilter;
      readonly cost: readonly Cost[];
    };

// ---- Abilities (CR 113)

export type Ability =
  | { readonly kind: 'keyword'; readonly keyword: Keyword }
  /**
   * The abilities printed with a class level bar (CR 716.2, 716.2a, D-235): "[Cost]: Level 2" and what follows it in the same section of the text box. The permanent has `abilities`
   * as long as its level is `level` or greater (a permanent with no level is at level 1, CR 716.2d); the level bar itself is the activated ability with `gainLevel` (a card lists it
   * before this node). The abilities are not themselves `level` abilities. Levels are not copiable (CR 716.2b): a copy of the Class has the abilities its own level gives it.
   */
  | { readonly kind: 'level'; readonly level: number; readonly abilities: readonly Ability[] }
  /**
   * "{LEVEL N1-N2} [Abilities] [P/T]" and "{LEVEL N3+} [Abilities] [P/T]" (CR 711.2, 711.2a, 711.2b, Leveler): a level symbol with what is printed in its striation. The permanent has
   * `abilities` as long as it has at least `min` level counters on it and, with a `max`, no more than `max`, read each time its abilities are looked at (nothing is locked in, CR 611.3a);
   * the abilities of the card that no level symbol gates, its level up ability included, are there at every count (CR 711.4). The power and toughness box of the striation is a static
   * `setPt` among `abilities` (base power and toughness, layer 7b), so with fewer than `min` counters, and in every zone but the battlefield (CR 711.5, 711.6), the card has the power and
   * toughness of its uppermost box. The counters are the permanent's own (not copiable, CR 707.2): a copy has the abilities its own counters give it. Only a leveler card (layout leveler).
   */
  | {
      readonly kind: 'levelBand';
      readonly min: number;
      readonly max?: number;
      readonly abilities: readonly Ability[];
    }
  /**
   * "Solved -- [Ability text]" (CR 702.169a-d, 719.3c): the permanent has `abilities` as long as it has the solved designation (`GameObject.solved`), read each time its abilities are looked
   * at: a static ability then applies ("as long as this Case is solved", CR 702.169b), a triggered one triggers ("triggers only if this Case is solved", 702.169c) and an activated one can
   * be activated ("activate only if", 702.169d). Without the designation it does not have them. The designation is not copiable (CR 719.3b): a copy of a Case has the abilities its own
   * designation gives it. Only on a Case (layout case); the abilities are not themselves `solved` abilities.
   */
  | { readonly kind: 'solved'; readonly abilities: readonly Ability[] }
  /**
   * "12+ | {G}, {T}: Add {G} for each creature you control." (CR 721.2, 721.2a, Station): what follows a station symbol. The permanent has `abilities` as long as it has `threshold` or
   * more charge counters on it, read each time its abilities are looked at (nothing is locked in, CR 611.3a); with fewer it does not have them, and the abilities of the card that
   * no symbol gates, the station ability included, are there at every count (CR 721.4). A card lists it after the abilities it gates nothing of. The power and toughness box of the striation (CR 721.2b) is
   * two more abilities of the symbol: a static `setTypes` (creature, additive) and a static `setPt`, so the permanent is a creature with that base power and toughness from `threshold` counters on. A copy of a station permanent has the abilities its own counters give it, as counters are not copiable (CR 707.2).
   */
  | {
      readonly kind: 'stationLevel';
      readonly threshold: number;
      readonly abilities: readonly Ability[];
    }
  /**
   * A static ability of a permanent (CR 604.1), in force while it is on the battlefield. With `condition` it applies
   * only "as long as" the condition holds (D-133, CR 611.3a: read each time the effect is looked at, nothing is
   * locked in). Only the statics that act in a layer or are read at one place with the condition (`modifyPt`, `grantKeyword`,
   * `grantAbility`, `restriction` but not `cantBeCountered`, `attackTax`, `castFromGraveyard`) take one, and the condition may read only what no layer 7 effect changes
   * (CR 613.8): a count of permanents by type, subtype, color, controller or tapped status, the controller's life
   * total, a commander, a designation, whether this very permanent is tapped or has a type, and combinations
   * (`validateCard` refuses power, toughness, keywords, combat, X, kicks and counters). `you` is the controller of the
   * permanent and "this" the permanent.
   */
  | {
      readonly kind: 'static';
      readonly static: StaticEffect;
      readonly condition?: Condition;
      /**
       * "As long as this card is in your graveyard and you control a Mountain, creatures you control have haste." (CR 113.6b, 604.2, D-151): the
       * ability works while its card is in its owner's graveyard, and not on the battlefield. Only a `grantKeyword` or a `modifyPt` of
       * a `filter` subject (the card has no characteristics there to change), whose "you" is the owner of the card.
       */
      readonly functionsIn?: 'graveyard';
    }
  | {
      readonly kind: 'replacement';
      readonly replacement: Replacement;
      /**
       * "As long as this card is in your graveyard, each Human creature you control enters with an additional +1/+1 counter on it." (Dearly Departed, CR 113.6b, 614.1c, 614.12): the
       * replacement works while its card is in its owner's graveyard, and not on the battlefield; "you" is the owner of the card. Only an `othersEnterWithCounters` replacement.
       */
      readonly functionsIn?: 'graveyard';
    }
  | {
      readonly kind: 'triggered';
      readonly trigger: Trigger;
      readonly targets?: readonly TargetSpec[];
      /**
       * What it does. A modal ability (`modes`) has its effects in the modes: `effect` is then the
       * empty sequence `{ kind: 'sequence', effects: [] }` and `targets` is absent (D-114).
       */
      readonly effect: Effect;
      /**
       * "When ~ enters, choose one —" (CR 700.2b, 603.3c, D-114): the modes, in printed order; the
       * controller chooses `chooseModes` of them as the ability goes on the stack. Needs `chooseModes`.
       */
      readonly modes?: readonly SpellMode[];
      readonly chooseModes?: ModeChoice;
      /** "you may": the controller chooses on resolution (CR 603.5). */
      readonly optional?: boolean;
      /**
       * The intervening "if" clause (CR 603.4): "When/Whenever/At [trigger event], if [condition],
       * [effect]". The ability triggers only if the condition is true when the trigger event
       * occurs, and it is checked again as the ability resolves; if it is false then, the ability
       * is removed from the stack and does nothing. `you` is the ability's controller, and "this"
       * the source, which `kicked` reads from its last-known information once it has left.
       */
      readonly interveningIf?: Condition;
      /**
       * "Whenever this creature attacks while you don't control another Dinosaur" (D-145, CR 603.2): a condition that is part of the
       * trigger event itself, read once, as the event happens, with the controller of the ability as "you" and the source as "this". It
       * is not an intervening "if" (CR 603.4): it is not checked again as the ability resolves. Not on a `state` trigger (its
       * condition is the event).
       */
      readonly triggerCondition?: Condition;
      /**
       * "This ability triggers only once each turn." (CR 603.2, D-149): once this ability of this object has triggered in a turn it does not
       * trigger again until the next turn begins (the second event of the turn is not noticed at all). It is the object's own count: a
       * permanent that left and came back is a new object (CR 400.7).
       */
      readonly oncePerTurn?: true;
      /**
       * "Whenever you gain life, you may put that many +1/+1 counters on each creature you control. Do this only once each turn." (CR 603.2h, D-256):
       * the ability triggers only if its controller has not yet taken the action it represents this turn. The action is taken as the ability resolves
       * and its effect is begun: for an ability with "you may" only when the controller accepts, so a declined ability can trigger again the same
       * turn, and an ability that triggers twice before the first resolves resolves twice. Not with `oncePerTurn`, which counts the triggering.
       */
      readonly doOnlyOnceEachTurn?: true;
      /**
       * The gift triggered ability of a permanent (CR 702.174b): "When this permanent enters, if its gift cost was paid, [gift]". Written only by the engine as it derives the
       * ability from the Gift keyword (`rules/derive-keywords.ts`), never by a card: its resolution is the giving of a gift (CR 702.174c, the event `giftGiven`).
       */
      readonly giftAbility?: true;
      /**
       * "Whenever a Dragon you control enters, you may pay {R}. If you do, return this card from your graveyard to your hand." (CR 113.6b, 603.2, D-151):
       * the ability triggers while its card is in its owner's graveyard, and not on the battlefield. The card is "this" (`this` names it while it
       * is still in the graveyard as the same object, CR 400.7); the controller of the ability is the owner of the card.
       * `exile` ("Whenever a card is put into an opponent's graveyard from anywhere, if this card is suspended, you may remove a time counter from this card", CR 113.6b, 702.62b): the
       * ability triggers while its card is in exile (checked by the intervening `thisSuspended`), where "this" is that card and the controller of the ability is its owner (CR 108.4).
       */
      readonly functionsIn?: 'graveyard' | 'exile';
    }
  | {
      readonly kind: 'activated';
      readonly cost: readonly Cost[];
      readonly targets?: readonly TargetSpec[];
      /** As for a triggered ability: a modal ability has an empty sequence here and its effects in `modes`. */
      readonly effect: Effect;
      /** "{2}: Choose one —" (CR 700.2a, 602.2b, D-114): chosen as the ability is activated. Needs `chooseModes`. */
      readonly modes?: readonly SpellMode[];
      readonly chooseModes?: ModeChoice;
      /** Loyalty abilities and "activate only as a sorcery" (CR 606, 602.5d). Default instant. */
      readonly timing?: 'instant' | 'sorcery';
      /**
       * The zone the ability functions from (CR 113.6b). Default the battlefield; Cycling uses the hand and
       * Unearth (CR 702.84a, D-124) the graveyard.
       */
      readonly functionsIn?: 'battlefield' | 'hand' | 'graveyard' | 'exile';
      /**
       * "This ability costs {4} less to activate if an opponent controls four or more nonbasic lands" (D-135, CR 601.2f, 602.2b):
       * when the condition holds as the ability is activated, `generic` is taken off the generic part of its mana cost (never
       * below zero, and only the generic part: CR 601.2f). The condition reads the game as it is then, for the controller of
       * the source. Only `mana` costs (a cost without generic mana is not reduced).
       */
      readonly costReducedIf?: { readonly generic: number; readonly condition: Condition };
      /**
       * "This ability costs {1} less to activate for each other artifact you control" (D-139, CR 601.2f, 602.2b): `amount` generic
       * mana is taken off the generic part of its mana cost as it is activated (never below zero, only the generic part), `amount` an
       * `Amount` that reads the game now (the same set as an `amountIs` condition: a count, a greatest or total, devotion, ...,
       * and `multiple` of one for "{2} less for each"), counted for the controller with the source as "this". It applies after
       * `costReducedIf`. Only `mana` costs.
       */
      readonly costReducedBy?: { readonly amount: Amount };
      /**
       * "This ability costs {2} less to activate if it targets two creatures you control" (Wayta, CR 601.2c, 601.2f, 602.2b): the targets are chosen before the total cost is determined, so once
       * they are, `generic` is taken off the generic part of the mana cost (never below zero, only the generic part) when at least `count` (default 1) of the chosen objects match `filter`, read
       * for the controller of the ability with the source as "this" (a player target never matches). The question "may this be activated at all?" reads the cost without it. Only `mana` costs.
       */
      readonly costReducedIfTargets?: {
        readonly generic: number;
        readonly filter: ObjectFilter;
        readonly count?: number;
      };
      /**
       * "Activate only once each turn." (CR 602.5b, D-139): once this ability of this object has been activated in a turn, it cannot be
       * activated again until the next turn begins. It is the object's own count: a permanent that left and came back is a new object
       * (CR 400.7) and may activate it again. Counted when the activation is complete (a cancelled one does not count).
       */
      readonly oncePerTurn?: true;
      /**
       * "{X}{G}: ... X can't be 0." (Lair of the Hydra, CR 107.3a, 602.2b): the X announced as the ability is activated is at least 1, so the ability can be
       * activated only when its cost can be paid with X = 1. The cost has an {X}.
       */
      readonly xNotZero?: true;
      /**
       * "Exhaust — {10}{R}{G}: ..." (issue 345, CR 702.177a) and "Activate only once." (Stalking Leonin): "Activate only once", the whole life of the object: once this ability of this object has been activated it cannot be
       * activated again, in any turn. It is the object's own count (`GameObject.exhaustUsed`): a permanent that left and came back is a new object (CR 400.7). Counted when the
       * activation is complete. Only an ordinary activated ability, never a mana ability or a loyalty ability.
       */
      readonly exhaust?: true;
      /**
       * "Only your opponents may activate this ability" (CR 602.2, 602.1; Oft-Nabbed Goat): the ability of a permanent is activated by a player who does not control the
       * permanent (an opponent of its controller), never by its controller; the ability is then controlled by the player who activated it (CR 602.2a), so "you" in its
       * effect is that player. Only an ability of the battlefield, never a loyalty ability or a mana ability.
       */
      readonly activator?: 'opponents';
      /**
       * "Activate only if you control five or more lands." (CR 602.5b, D-099): a restriction on
       * activating the ability, read for its controller with the permanent as the source, when it is
       * activated. Not a cost: it is ignored when another ability asks what this permanent could
       * produce (CR 106.7).
       */
      readonly activateOnlyIf?: Condition;
      /**
       * The ability is the one an Equip keyword expands to (CR 702.6a, D-425): what `abilityCostReduction` of `equip` names. The engine writes it when it expands the keyword;
       * a card never does (`validateCard` refuses it).
       */
      readonly equip?: true;
    }
  /** A mana ability (CR 605.1a): no target, produces mana, not a loyalty ability. */
  | ManaAbility;

/** A mana ability (CR 605.1a), also the ability a static `grantAbility` gives (D-099). */
export interface ManaAbility {
  readonly kind: 'mana';
  /**
   * {T}, "Sacrifice this permanent", "Pay N life" (CR 119.4, 605.3) and mana, which may use hybrid
   * symbols (CR 107.4e): {R/W}, {T}: Add {R}{R}, {R}{W} or {W}{W}.
   */
  readonly cost: readonly Cost[];
  readonly production: ManaProduction;
  /**
   * "{T}: Put a charge counter on this artifact. Add X mana of any one color, where X is the number of charge counters on this artifact." (Empowered Autogenerator; CR 605.1a, 605.3b,
   * 122.6): `count` counters of the kind are put on the permanent the ability belongs to as the first thing it does, before the mana is added, so the amount of the production
   * (`anyColorAmount`, `anyCombinationAmount`, `fixed` with `times`) counts after them. The placement is the one any effect has: a permanent that can't have the counters gets none
   * (CR 122.6) and an effect that adds to the number put on applies (`countersPlus`, CR 614.1a). Only an ordinary mana ability of a permanent on the battlefield (`validateCard`).
   */
  readonly putCounter?: { readonly counter: string; readonly count: number };
  /**
   * "{T}: A player of your choice adds {C}." (Victory Chimes), "{T}: Choose a player. That player adds one mana of any color they choose." (Spectral Searchlight; CR 605.1a, 106.4, 608.2d): the mana
   * goes to the pool of a player the controller chooses as the ability is activated (the activation names them, `Action.forPlayer`; none means the controller). When the player is another one and
   * the production is a choice of color, that player chooses the color (a `chooseOption` decision of purpose `manaColor`). The payment planner counts the source for its controller only, which is
   * the choice of the controller as the player. Only an ordinary mana ability of a permanent on the battlefield with a fixed production or one mana of any color: no `also`, `putCounter`, `instead`,
   * `spendOnly` or `spentRider` (`validateCard`).
   */
  readonly toChosenPlayer?: true;
  /**
   * Other effects of the same ability (CR 605.1a allows them): "~ deals 1 damage to you." They
   * run right after the mana is added, in the same resolution (CR 605.3b). Only effects with
   * no target and no decision are valid: damage to you, you lose life, you gain life.
   */
  readonly also?: readonly Effect[];
  /** "Activate only if you control a Swamp." (CR 602.5b, D-099): see the activated ability. */
  readonly activateOnlyIf?: Condition;
  /**
   * "Activate only once each turn." (CR 602.5b, 605.1a): once this mana ability of this object has been activated in a turn, whether by hand or as part of paying a
   * cost, it cannot be activated again until the next turn begins. The object's own count, as `ActivatedAbility.oncePerTurn` has it.
   */
  readonly oncePerTurn?: true;
  /**
   * "Spend this mana only to cast an Angel spell." (CR 106.6, D-149): the mana the ability adds can be spent only on a spell (never on an
   * ability's cost) that is of one of `types` (when given) and of one of `subtypes` (when given); until then it stays in the pool as
   * restricted mana, which empties as any mana does (CR 106.4).
   */
  readonly spendOnly?: {
    readonly types?: readonly CardType[];
    /**
     * "Spend this mana only to cast a noncreature spell." (Narset of the Ancient Way; CR 106.6, 205.2a): the spell has none of these card types as it is cast. Alone with
     * no `types`, `subtypes`, `chosenType` or `qualities`.
     */
    readonly notTypes?: readonly CardType[];
    readonly subtypes?: readonly Subtype[];
    /**
     * "Spend this mana only to cast instant, sorcery, Demon, and Spirit spells." (Séance Board; CR 106.6, 205.2a, 205.3m): with both `types` and `subtypes`, the spell is of one of the
     * card types OR of one of the creature types, not of both as it is without this flag. Needs both lists. Not with `notTypes`, `chosenType`, `qualities` or `alsoAbilities`.
     */
    readonly typesOrSubtypes?: true;
    /**
     * "Spend this mana only to cast spells." (Klauth, Unrivaled Ancient; CR 106.6): the mana can pay for a spell of any kind, never for an ability. Alone: no other `spendOnly` field.
     */
    readonly anySpell?: true;
    /**
     * "Spend this mana only to cast spells with mana value 5 or greater or spells with {X} in their mana costs." (CR 106.6, 202.3, 107.3): the spell has at least one of
     * these qualities, as it is cast: `manaValueAtLeast` its mana value (an {X} in the cost counts as the value announced for it on the stack, 0 in a hand, CR 202.3e) is at
     * least the number; `hasX` there is an {X} in its mana cost, whatever X is. With `types` or `subtypes`, the spell is of those as well. Not with `chosenType`.
     */
    readonly qualities?: readonly (
      | { readonly kind: 'manaValueAtLeast'; readonly value: number }
      | { readonly kind: 'hasX' }
    )[];
    /**
     * "Spend this mana only to cast Dragon spells or activate abilities of Dragons." (D-151): the mana may also be spent on an activated ability of
     * a permanent that has at least one of the card types and at least one of the subtypes (each when given), besides the spells it names.
     */
    readonly alsoAbilities?: true;
    /**
     * "Spend this mana only to cast a creature spell of the chosen type." (CR 106.6, 614.12, 607.2d; issue 199): the spell must have the creature type the permanent
     * chose as it entered (`GameObject.chosen.creatureType`, `asEntersChoose` of `creatureType`), read as the mana is made. With no type chosen the mana can be spent
     * on no spell. Replaces `subtypes`: a card gives one or the other, never both.
     */
    readonly chosenType?: true;
    /**
     * "Spend this mana only on costs that contain {X}." (Quandrix Unlimited deck, group E, CR 106.6, 107.3; Elementalist's Palette): the mana can pay only the mana cost of a spell
     * with an {X} in it or the activation cost of an ability with an {X} in it. Alone: no `types`, `subtypes` or `chosenType`.
     */
    readonly xCost?: true;
    /**
     * "Spend this mana only to activate abilities." (issue 345, Redshift, Rocketeer Chief; CR 106.6): the mana can pay the cost of an activated ability and nothing else, never a
     * spell. Alone: no `types`, `subtypes`, `chosenType`, `qualities`, `alsoAbilities` or `xCost`.
     */
    readonly abilitiesOnly?: true;
    /**
     * "Spend this mana only to cast monocolored spells of that color." (issue 144, Throne of Eldraine; CR 106.6, 105.2a): the spell has exactly one color, the color the permanent chose
     * as it entered (`GameObject.chosen.color`), read as the mana is made; with no color chosen the mana can be spent on no spell. Alone: no `types`, `subtypes`, `chosenType` or
     * `qualities`.
     */
    readonly monocoloredChosen?: true;
    /**
     * "This mana can't be spent to pay generic mana costs." (CR 106.6; Jegantha, the Wellspring): the mana can pay for any spell or ability, but never a generic mana cost (a {N}, an
     * {X}, the generic part of a hybrid symbol such as {2/W}); it pays colored symbols. Alone: no `types`, `subtypes`, `chosenType`, `qualities`, `alsoAbilities`, `xCost`,
     * `abilitiesOnly` or `monocoloredChosen`.
     */
    readonly notGeneric?: true;
    /**
     * "Spend this mana only to cast a spell from your graveyard." (issue 102, Lord of the Forsaken; CR 106.6, 601.2a): the mana can pay for a spell that is cast from a graveyard, never
     * for one cast from a hand or another zone, and never for an ability. Alone: no `types`, `subtypes`, `chosenType`, `qualities`, `alsoAbilities`, `xCost`, `abilitiesOnly` or
     * `monocoloredChosen`.
     */
    readonly fromGraveyard?: true;
    /**
     * "Spend this mana only to cast spells you don't own." (Thieving Varmint; CR 106.6, 108.3): the mana can pay for a spell whose owner is not the player who casts it, never for
     * a spell of their own and never for an ability. Alone: no `types`, `subtypes`, `chosenType`, `qualities`, `alsoAbilities`, `xCost`, `abilitiesOnly`, `monocoloredChosen`,
     * `notGeneric` or `fromGraveyard`.
     */
    readonly notOwned?: true;
    /**
     * "Spend this mana only to cast colorless spells." (Shrine of the Forsaken Gods; CR 106.6, 105.2c): the mana can pay for a spell that has no color (the colors it has as it is cast), never
     * for a colored spell and never for an ability. Alone, or (issue 115, Eldrazi Temple: "Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless
     * Eldrazi.") with `subtypes`, `alsoAbilities` and `abilitiesOfPermanents`: the spell is colorless and of one of the subtypes, and the abilities are of colorless permanents of one of them.
     */
    readonly colorless?: true;
    /**
     * "... or activate abilities of colorless Eldrazi" (issue 115, Eldrazi Temple; CR 109.2: a description with a subtype and no word "card", "spell" or "source" means a permanent on the
     * battlefield): with `alsoAbilities`, the ability is of a permanent on the battlefield, never of a card in another zone (the card's ruling: not an Eldrazi card's ability in a hand).
     */
    readonly abilitiesOfPermanents?: true;
    /**
     * "Spend this mana only to cast a spell with devoid." (issue 115, Corrupted Crossroads; CR 106.6, 702.114a): the mana can pay for a spell that has devoid as it is cast, never for
     * another spell (a colorless one included, the card's ruling) and never for an ability. Alone: no other `spendOnly` field.
     */
    readonly devoid?: true;
    /**
     * "Spend this mana only to turn permanents face up." (Overgrown Zealot; CR 106.6, 116.2b, 701.40b): the mana can pay only the cost of the special action of turning a face-down
     * permanent face up (a morph cost, the mana cost of a manifested creature card), never a spell and never an ability. Alone: no other `spendOnly` field.
     */
    readonly turnFaceUp?: true;
    /**
     * "This mana can't be spent to cast a nonartifact spell." (Powerstone; CR 106.6, 111.10): the mana can pay for a spell with at least one of these card types, and for any ability or
     * special action (a cost of an ability of a nonartifact permanent included), but never for a spell without one of them. Alone: no other `spendOnly` field.
     */
    readonly noSpellsWithout?: readonly CardType[];
  };
  /**
   * "{T}: Add {R}. If that mana is spent on a Dragon creature spell, it gains haste until end of turn." (D-151, CR 106.6, 702.10): the mana the ability
   * adds carries a rider: when it is spent on a spell with at least one of the card types and at least one of the subtypes (each when given), that
   * spell, if it becomes a permanent, has haste until end of turn.
   *
   * "{T}: Add one mana of any color in your commander's color identity. When that mana is spent to cast a creature spell that shares a creature
   * type with your commander, scry 1." (group 4 of the Vraska deck, CR 106.6, 603.2, 701.22): `grants` is `{ scry: 1 }` and `sharesTypeWithCommander`
   * narrows the spells; when the mana is spent on a spell that matches, the controller of the permanent scries (a triggered ability of the permanent
   * that made the mana, put on the stack above the spell).
   *
   * "{T}: Add {R}. When that mana is spent to cast a red instant or sorcery spell, copy that spell and you may choose new targets for the copy."
   * (D-328, CR 106.6, 603.2, 603.7a, 707.10, 707.10c): `grants` is `{ copySpell: 'may' }` ('no': "copy that spell", the copy keeps the targets of the
   * original) and `spells` may have `colors`; when the mana is spent on a spell that matches, a triggered ability of the permanent that made the
   * mana goes on the stack above the spell and puts a copy of it on the stack, so the copy resolves first. Each mana spent is its own trigger.
   */
  readonly spentRider?: {
    /**
     * "When you spend this mana to cast a spell or activate an ability, copy that spell or ability. You may choose new targets for the copy." (Sunken Palace, CR 106.6, 603.2, 707.10, 707.10c): the
     * rider also triggers when the mana pays for an activated ability (a mana ability is never a stack object, CR 605.3b), and the ability on the stack is what is copied. Only with `grants` `copySpell`,
     * and then `spells` is empty: any spell.
     */
    readonly orAbility?: true;
    readonly spells: {
      readonly types?: readonly CardType[];
      readonly subtypes?: readonly Subtype[];
      readonly sharesTypeWithCommander?: true;
      /** "When you spend this mana to cast your commander" (D-229, CR 903.3): the spell is a card its caster owns that is designated a commander. */
      readonly commander?: true;
      /**
       * "... to cast a red instant or sorcery spell" (D-328, CR 105.2): the spell is of at least one of these colors, as it is on the stack as the mana is
       * spent (a spell with no color is none of them). With `types` it is "a red instant or sorcery spell": of a color and of a type.
       */
      readonly colors?: readonly Color[];
      /** "... to cast an instant or sorcery spell with mana value 3 or less" (issue 121, CR 202.3e): the mana value of the spell as it is cast (the X announced counts) is no more than this. */
      readonly manaValueAtMost?: number;
    };
    /**
     * `{ scryCommanderCasts: true }` (D-229): "scry X, where X is the number of times it's been cast from the command zone this game": X is the number of
     * times the commander cast with this mana has been cast from the command zone (this cast included; CR 903.8), read as the scry resolves.
     */
    readonly grants:
      | 'haste'
      | { readonly scry: number }
      | { readonly scryCommanderCasts: true }
      /**
       * `{ countersCommanderCasts: true }` (issue 241, Opal Palace, CR 106.6, 122.6, 903.8): "If you spend this mana to cast your commander, it enters with a number of additional
       * +1/+1 counters on it equal to the number of times it's been cast from the command zone this game": the commander cast with this mana enters with that many more
       * +1/+1 counters (this cast included), for each such mana spent on it. Read as the permanent enters.
       */
      | { readonly countersCommanderCasts: true }
      | { readonly copySpell: 'may' | 'no' }
      /**
       * `{ exileLinked: true }` (issue 121, Forger's Foundry, CR 106.6, 603.2, 607.2a): "When you spend this mana to cast an instant or sorcery spell with mana value 3 or less, you may exile that
       * spell instead of putting it into its owner's graveyard as it resolves": a triggered ability of the permanent that made the mana goes on the stack above the spell, and when its
       * controller chooses to, the spell is exiled as it resolves and the permanent remembers it (`linkedExile`). Each mana spent is its own trigger.
       */
      | { readonly exileLinked: true };
  };
  /**
   * "{T}: Add one mana of any color. If you control a creature with power 4 or greater, add two mana of any one color instead." (D-145,
   * CR 605.3b, 608.2c): while `condition` holds the ability makes `production` instead of its own. The condition is read for the
   * controller of the permanent with the permanent as "this", when the ability is activated and whenever the engine asks what it can make
   * (the payment planner, the legal actions): a mana ability resolves at once, so the game is the same as it resolves.
   * Any `Condition` the engine reads for a permanent (a count of permanents may compare power).
   */
  readonly instead?: { readonly condition: Condition; readonly production: ManaProduction };
}

/** What a spell does when it resolves (CR 608), for instants, sorceries and permanent spells. */
export interface SpellText {
  /**
   * "Choose one —" (CR 700.2, D-114): two to eight modes in printed order; with `chooseModes`. A modal
   * spell has no `effect` and no `targets` of its own: each mode has them, and the target ids are
   * unique across the modes.
   */
  readonly modes?: readonly SpellMode[];
  readonly chooseModes?: ModeChoice;
  readonly targets?: readonly TargetSpec[];
  readonly effect?: Effect;
  /**
   * The effect reads X (`Amount` `x`): true when the spell has an {X} in its mana cost or "pay X
   * life" as an additional cost (CR 107.3a). X is announced as the spell is cast (D-103).
   */
  readonly x?: boolean;
  /**
   * "X can't be greater than the number of players in the game." (CR 107.3a, 601.2b): the most X that may be announced for the spell, worked out as it is cast (an `Amount` the game reads: a
   * count, the opponents plus one...). Only with `x`. A spell with no legal X (the limit is below the least) cannot be cast.
   */
  readonly xAtMost?: Amount;
}

/**
 * How many modes a modal spell or ability has its controller choose (CR 700.2, D-114): "choose one" is
 * `{ min: 1, max: 1 }`, "choose two" `{ min: 2, max: 2 }`, "choose one or both" `{ min: 1, max: 2 }`,
 * "choose one or more" `{ min: 1, max: <number of modes> }`. The same mode is never chosen twice (CR
 * 700.2d) unless `repeatable` says it may be.
 */
export interface ModeChoice {
  readonly min: number;
  readonly max: number;
  /**
   * "If you control a commander as you cast ~, you may choose both instead." (D-114): when `condition`
   * holds for the controller as the modes are chosen, `max` is replaced by this `max` (never below the
   * ordinary one, at most the number of modes). The condition is read with the spell or ability as the
   * source.
   */
  readonly maxIf?: { readonly condition: Condition; readonly max: number };
  /**
   * "Choose one that hasn't been chosen this turn" (D-151): a mode that this source (the permanent that has the ability) chose earlier this turn cannot
   * be chosen again; with every mode chosen the ability is removed from the stack as it would be with no legal mode (CR 603.3c). Only a triggered ability.
   */
  readonly notRepeatedThisTurn?: true;
  /** "Choose one that hasn't been chosen": choices stay unavailable for this source object across turns and reset on a zone change. */
  readonly notRepeatedBySource?: true;
  /**
   * "Choose three. You may choose the same mode more than once." (CR 700.2d, D-344): the same mode may be chosen more than once, so the modes chosen are a
   * multiset of between `min` and `max` of them (`max` may be more than the number of modes). Every instance of a mode is a mode of its own: a targeted
   * mode gets a target slot for each instance (the slot of the first instance keeps the slot's id, the later ones are `<id>#2`, `<id>#3`, ...), and the same
   * target may be chosen for each. `min` may be 0 here ("Choose up to three. You may choose the same mode more than once."), except on a triggered ability (no mode chosen removes it from the stack, CR 700.2b). Not with `maxIf`
   * or `notRepeatedThisTurn`.
   */
  readonly repeatable?: true;
  /**
   * "At the beginning of combat on your turn, you may choose two." (CR 700.2, 700.2b): the controller chooses no mode at all or exactly `max` of them, never fewer. `min`
   * is 0. Only a triggered ability (no mode chosen removes it from the stack), not with `repeatable` or `maxIf`, and `max` is at least 2.
   */
  readonly allOrNone?: true;
  /**
   * "At the beginning of combat on your turn, choose one at random —" (CR 700.2): the engine, not the controller, chooses the mode, as the triggered ability goes on the stack,
   * with a draw of the seeded generator of the game among the modes that can be chosen (a mode with no legal target cannot, CR 603.3c); no `chooseModes` decision is asked. Only a
   * triggered ability that chooses exactly one mode (`min` 1, `max` 1), without `repeatable`, `maxIf`, `allOrNone` or `differentTargets`.
   */
  readonly random?: true;
  /**
   * "Each mode must target a different player." (CR 700.2d): no target is chosen for two of the chosen modes (the targets of one mode may still be several). A set of modes
   * for which each target slot cannot get a target of its own is not offered. Not with `repeatable`.
   */
  readonly differentTargets?: true;
}

export interface SpellMode {
  readonly text: string;
  /**
   * "Cure — {0} — Target permanent gains hexproof and indestructible until end of turn." (CR 700.2h, 702.183a, D-433): the mode has a cost listed before its effect, an
   * additional cost paid as the spell is cast if the mode is chosen; with several such modes chosen, all their costs are paid (CR 700.2h). Added to the total cost of the spell
   * (CR 601.2f) with the others. Mana only, no X, and only the modes of a spell (`validateCard`), never of a repeatable choice. A set of modes whose costs the caster could not pay
   * is not offered.
   */
  readonly cost?: readonly Cost[];
  readonly targets?: readonly TargetSpec[];
  readonly effect: Effect;
}
