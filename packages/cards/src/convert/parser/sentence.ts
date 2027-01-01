/**
 * Sentences of a body: effect clauses joined by "and" or "then" (or none), ending in a period.
 * Whether a join splits two clauses is decided by the effect family: it does only where an effect
 * rule reads the words after it, so "Destroy target artifact and target creature" is one clause
 * with two operands and "Destroy target creature and draw a card" is two.
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  quiet,
  sequence,
} from './combinators';
import type { IrAmount, IrClause, IrCondition, IrNoun, IrSentence } from './ir/types';
import { CHOSEN_PLAYER_CONDITION_RULES } from './rules/condition/chosen-player';
import { CONDITION_THIS_HAS_COUNTER_COUNT } from './rules/condition/counter-count';
import { LEAD_GAME_STATE_CONDITIONS } from './rules/condition/game-state';
import { CLAUSE_JOIN, connectorOf, listWithJoins } from './rules/effect/operands';
import { spellPhrase, withoutZone } from './rules/noun/phrases';
import { family, spanned } from './rules/registry';
import { makeNoun, triggerSubject } from './rules/trigger/subjects';

/**
 * The end of a sentence: its period, or, when the sentence ends with an ability in quotes, the period inside the closing quote (stage P35, D-176):
 * `create a 1/1 black and green Pest creature token with "When this token dies, you gain 1 life."` has no other (a quote inside the quote
 * closes first: `.'"`), and an ability in single quotes the same (an emblem's inside a granted ability: `You get an emblem with '... cast an instant.'`). Nothing is read; the quote must be the last character, as the segmenter keeps a quote's own period inside the sentence and so cannot end a sentence after one.
 */
const QUOTE_ENDS_SENTENCE: Parser<string> = (ctx, pos) =>
  pos === ctx.text.length &&
  /\.(?:['’]?["”]|['’])$/u.test(ctx.text.slice(Math.max(0, pos - 3), pos))
    ? { ok: true, value: '', pos }
    : fail(ctx, pos);

const SENTENCE_END: Parser<string> = choice(literal('.'), QUOTE_ENDS_SENTENCE);

/**
 * The bare comma between the instructions of a list of three or more ("Shuffle your graveyard into your library, draw X cards, untap up to five lands, and you
 * have no maximum hand size", CR 608.2c: followed in the order written): only when the sentence goes on to a closing ", and " (the last join of the list), so a
 * comma that ends an instruction before something else ("..., where X is ...") is not taken for one. The list may close with ", then " as well
 * ("Amass Orcs 5, mill five cards, then return a creature card from your graveyard to the battlefield", CR 608.2c).
 */
const LIST_COMMA: Parser<string> = (ctx, pos) => {
  const comma = literal(', ')(ctx, pos);
  if (!comma.ok) return comma;
  return /^[^.]*, (?:and |then )/u.test(ctx.text.slice(comma.pos)) ? comma : fail(ctx, pos);
};

const CLAUSE_ITEM = family<readonly IrClause[]>('effect');

/** A group of clauses, with the definition of X that may follow it in the middle of the sentence (`CLAUSE_GROUP`). */
interface ClauseGroup {
  readonly clauses: readonly IrClause[];
  readonly where?: IrAmount;
}

/**
 * "Scry X, where X is the greatest mana value among permanents you control, then draw three cards." (Ugin's Insight, CR 107.3c, 608.2c): the definition of X may close the
 * group of clauses that says X and come before the ", then " of the next instruction, not only at the end of the sentence. Read only when ", then " follows it, so a
 * definition that ends the sentence stays `WHERE_X`'s; a sentence has one definition at most. Palantír of Orthanc: ", and that player ..." follows it too.
 */
const CLAUSE_GROUP: Parser<ClauseGroup> = (ctx, pos) => {
  const clauses = CLAUSE_ITEM(ctx, pos);
  if (!clauses.ok) return clauses;
  const where = WHERE_X(ctx, clauses.pos);
  if (
    where.ok &&
    (literal(', then ')(ctx, where.pos).ok || literal(', and that player ')(ctx, where.pos).ok)
  ) {
    return { ok: true, value: { clauses: clauses.value, where: where.value }, pos: where.pos };
  }
  return { ok: true, value: { clauses: clauses.value }, pos: clauses.pos };
};

const CLAUSES: Parser<{ items: ClauseGroup[]; joins: string[] }> = listWithJoins(
  CLAUSE_GROUP,
  choice(CLAUSE_JOIN, LIST_COMMA),
);

/** The join of "..., then you may ..." (CR 608.2d): the instruction after it is an offer. */
export const THEN_YOU_MAY = ', then you may ';

/**
 * The joins of "..., and you may ..." and "... and you may ..." (Sword of Light and Shadow: "you gain 3 life and you may return up to one target creature card ..."; CR 608.2d, 603.5):
 * the instruction after it is an offer, and what is before it is not.
 */
const AND_YOU_MAY = ' and you may ';
/** The instructions that are already a choice of none to all ("any number of"), which `lowerAndMay` of a sentence of two offers leaves as they are. */
const ANY_NUMBER_OFFER_VERBS: ReadonlySet<string> = new Set([
  'attachAnyNumberToSource',
  'putAurasAttachedToIt',
]);
const COMMA_AND_YOU_MAY = ', and you may ';
const isOfferJoin = (join: string | undefined): boolean =>
  join === THEN_YOU_MAY || join === AND_YOU_MAY || join === COMMA_AND_YOU_MAY;

/**
 * "Create a Food token, then you may exile three cards from your graveyard." (Squirreled Away deck, group 4, CR 608.2d): the join of an offer that follows an instruction in the same
 * sentence. Only where the plain ", then" with what follows does not read (a text the grammar read before keeps its reading), so a "you may" the clause rules already know is theirs.
 */
const THEN_MAY_JOIN: Parser<string> = (ctx, pos) => {
  const join = choice(
    literal(THEN_YOU_MAY),
    literal(AND_YOU_MAY),
    literal(COMMA_AND_YOU_MAY),
  )(ctx, pos);
  if (!join.ok) return join;
  const plain = CLAUSE_JOIN(ctx, pos);
  if (plain.ok && CLAUSE_ITEM(ctx, plain.pos).ok) return fail(ctx, pos);
  return join;
};

/** The clauses of a sentence of a body that offers things (`may: true`): the same list, with the join of an offer in the middle. */
const CLAUSES_WITH_OFFER: Parser<{ items: ClauseGroup[]; joins: string[] }> = listWithJoins(
  CLAUSE_GROUP,
  choice(THEN_MAY_JOIN, CLAUSE_JOIN, LIST_COMMA),
);

/**
 * The conditions of stage P30 (D-135) that may begin a sentence: "If it's a Zombie card, draw a card." (CR 608.2c: what an
 * object an earlier instruction moved is) and "If the gift was promised, return target creature card ..." (CR 702.174k).
 */
const RECURSION_LEAD_CONDITIONS = [
  'condition.exiled-this-way',
  // Veloci-Ramp-Tor deck, group B (issue 137): "If a Dinosaur is dealt damage this way, ~ gets +2/+0 until end of turn."
  'condition.dealt-damage-this-way',
  'condition.it-matches',
  // Issue 128 (Tezzeret, Betrayer of Flesh): "If it isn't a Vehicle, ...".
  'condition.it-isnt-a',
  // Katsumasa, the Animator: "If it's not a Vehicle, it has base power and toughness 1/1 until end of turn."
  'condition.it-is-not-a-type',
  // Uglúk of the White Hand: "If that creature was a Goblin or Orc, put two +1/+1 counters on ~ instead."
  'condition.that-was-either',
  // Prowling Geistcatcher: "If that creature was a token, put a +1/+1 counter on ~."
  'condition.that-was-token',
  // Moria Scavenger (CR 602.2b, 701.9a): "If the discarded card was a creature card, amass Orcs 1." in the body of an activated ability whose cost discards.
  'condition.discarded-card-matches',
  // Nasty End (CR 118.8, 608.2h): "If the sacrificed creature was legendary, draw three cards instead." in the text of a spell whose additional cost sacrifices a creature.
  'condition.sacrificed-permanent-matches',
  // D-298: "If its mana value was 3 or less, scry 1."
  'condition.its-mana-value',
  'condition.gift-promised',
  // Stage P37 (D-180): "If you put a Cave onto the battlefield this way, you gain 4 life."
  'condition.put-this-way',
  'condition.another-returned-this-way',
  // Issue 159 (Liliana, Untouched by Death): "If at least one Zombie card is milled this way, each opponent loses 2 life."
  'condition.milled-this-way',
  // Predict (CR 201.4, 701.17a): "If a card with the chosen name was milled this way, you draw two cards."
  'condition.chosen-name-milled-this-way',
  // Anowon, the Ruin Thief: "If the player mills at least one creature card this way, you draw a card."
  'condition.that-player-mills-this-way',
  // Ugin's Labyrinth (CR 607.2a): "If a card is exiled with ~, add {C}{C} instead."
  'condition.a-card-exiled-with-self',
  // D-412 (Danitha deck group 2): "If you control a Squirrel or returned a Squirrel card to your hand this way, create a Food token."
  'condition.control-or-returned',
  // Stage P49 (D-206): "Then if this spell was cast from a graveyard, put two +1/+1 counters on that token."
  'condition.cast-from-graveyard',
  // Issue 244 (Return to Dust): "If you cast this spell during your main phase, you may exile up to one other target artifact or enchantment."
  'condition.cast-in-own-main-phase',
  // CR 702.143a (Haunting Voyage): "If this spell was foretold, return all creature cards of that type from your graveyard to the battlefield instead."
  'condition.foretold',
  // Burning Curiosity (CR 118.8, 701.68a): "If this spell's additional cost was paid, exile the top three cards instead."
  'condition.additional-cost-paid',
  // Analyze the Pollen (CR 701.59c): "If evidence was collected, draw three cards instead."
  'condition.evidence-collected',
  // Osseous Exhale (CR 701.4): "If a Dragon was beheld, you gain 2 life."
  'condition.beheld',
  // Baleful Mastery (CR 118.9): "If the {1}{B} cost was paid, an opponent draws a card."
  'condition.alt-cost-paid',
  // Avacyn's Judgment (CR 702.35a): "If this spell's madness cost was paid, it deals X damage divided as you choose among those permanents and/or players instead."
  'condition.madness-cost-paid',
  // CR 702.76a (Notorious Throng): "If ~'s prowl cost was paid, take an extra turn after this one."
  'condition.prowl-cost-paid',
  // Issue 233 (Martial Coup): "If X is 5 or more, destroy all other creatures."
  'condition.x-at-least',
  // Multiple Choice: "If X is 3, create a 4/4 blue and red Elemental creature token."
  'condition.x-exactly',
  // Yavimaya Bloomsage: "Then if that creature has power 7 or greater, ~ becomes prepared."
  'condition.that-object-power',
  // Hadana's Climb: "Then if that creature has three or more +1/+1 counters on it, transform ~."
  'condition.that-object-counters',
  // Conformer Shuriken: "If that creature has greater power than ~, put a number of +1/+1 counters on ~ equal to the difference."
  'condition.that-object-greater-power-than-self',
  // C.A.M.P.: "If that creature shares a color with the mana that land produced, create a Junk token."
  'condition.shares-trigger-mana-color',
  // Meren of Clan Nel Toth: "If that card's mana value is less than or equal to the number of experience counters you have, return it to the battlefield."
  'condition.that-mana-value-at-most',
  // Enlightened Confidant (issue 1052): "If you put a card with mana value less than or equal to the amount of life you gained this turn into your graveyard this way, put that card into your hand."
  'condition.put-card-mana-value-at-most-into-graveyard-this-way',
] as const;

/**
 * The tests of a count of permanents, the greatest of a stat and a commander (stage P32, D-147, CR 608.2c): "If you control a creature with
 * power 4 or greater, add two mana of any one color instead.", "... draw two cards if you control the creature with the greatest power or
 * tied for the greatest power." The lowering reads them as the engine's `controlsAtLeast`, `controlsGreatest` and `controlCommander`.
 */
const CONTROL_CONDITIONS = [
  'condition.control-greatest',
  'condition.control-a-greatest-among',
  'condition.control-a',
  // Altar of the Pantheon: "If you control a God, a Demigod, or a legendary enchantment, you gain 1 life."
  'condition.control-a-list',
  'condition.dont-control-a',
  'condition.control-at-least',
  // Edge of Autumn: "If you control four or fewer lands, search your library for ...".
  'condition.control-at-most',
  'condition.control-none',
  // The Urza's lands: "{T}: Add {C}. If you control an Urza's Power-Plant and an Urza's Tower, add {C}{C} instead." (CR 205.3i, 605.3b).
  'condition.control-land-kinds',
  // Issue 128 (Mechanized Production): "Then if you control eight or more artifacts with the same name as one another, you win the game."
  'condition.same-name',
  // Maze's End (issue 140): "If you control ten or more Gates with different names, you win the game."
  'condition.control-different-names',
  // Leinore, Autumn Sovereign (coven): "Then if you control three or more creatures with different powers, draw a card."
  'condition.control-different-powers',
  'condition.control-named-self',
  'condition.control-commander',
  'condition.control-your-commander',
  // Auntie Ool, Cursewretch: "draw a card if you control that creature. If you don't control it, ...".
  'condition.control-that-creature',
] as const;

/** "If the creature you control has trample, excess damage is dealt to that creature's controller instead." (stage P32). */
const OBJECT_LEAD_CONDITIONS = ['condition.object-has-keyword'] as const;

/** "none of those creatures attacked you" (stage P33, D-150, CR 508.1b): the attackers that triggered an ability about an attack. */
const ATTACKERS_CONDITIONS = ['condition.those-attacked-you'] as const;

/**
 * "an opponent was dealt 7 or more damage this turn" (stage P34, D-152, CR 120.3): a test of the turn, said before or after an instruction
 * ("You may play the exiled card without paying its mana cost if an opponent was dealt 7 or more damage this turn.").
 */
const TURN_CONDITIONS = [
  'condition.creature-died-this-turn',
  'condition.creatures-died-at-least',
  'condition.player-dealt-damage',
  // Chandra, Fire of Kaladesh: "If ~ has dealt 3 or more damage this turn, exile her, then return her to the battlefield transformed" (CR 120.3).
  'condition.self-has-dealt-damage-this-turn',
  // Issue 279: "You may play the exiled card without paying its mana cost if you attacked with three or more creatures this turn."
  'condition.attacked-with-creatures',
  // Stage P69 (D-252, D-253): the Bruna deck, "if you gained 3 or more life this turn", "... if your life total is greater than your starting life total".
  'condition.life-gained-this-turn',
  'condition.life-above-starting',
  // Issue 159 (Laboratory Drudge): "draw a card if you've cast a spell from a graveyard or activated an ability of a card in a graveyard this turn".
  'condition.cast-from-graveyard-this-turn',
  // Conduit of Worlds: "If you haven't cast a spell this turn, you may cast that card."
  'condition.no-spell-cast-this-turn',
  // Issue 144 (Great Train Heist): "If it's your combat phase, there is an additional combat phase after this phase." (CR 506.1, 500.8).
  'condition.your-combat-phase',
  // Fated Return: "If it's your turn, scry 2." (CR 500.1, 608.2c).
  'condition.your-turn',
  // Grim Reaper's Sprint: "If it's your main phase, there is an additional combat phase after this phase." (CR 505.1, 500.8).
  'condition.your-main-phase',
  // Merciful Mandate: "If it's a combat phase, you may end the combat phase." (CR 506.1, 724.2).
  'condition.a-combat-phase',
  // Limit Break deck, group 4 (Tifa, Martial Artist): "If it's the first combat phase of your turn, there is an additional combat phase after this phase."
  'condition.first-combat-phase',
  // Y'shtola Rhul: "Then if it's the first end step of the turn, there is an additional end step after this step." (CR 513.1, 500.9).
  'condition.first-end-step',
  // Food and Fellowship deck, group B (Motivated Pony): "If a Food entered the battlefield under your control this turn, untap those creatures ..." (CR 400.7: the turn log).
  'condition.entered-this-turn',
  // Mind Flayarrrs deck (River of Tears): "{T}: Add {U}. If you played a land this turn, add {B} instead." (CR 305.1, 605.3b).
  'condition.played-land-this-turn',
] as const;

/**
 * "If you have at least 15 life more than your starting life total, exile ~ and each artifact and creature your opponents control." (D-267, CR 608.2c:
 * the test of the sentence's own instruction, made as it resolves): the life total of the player the ability is controlled by. Read before an instruction only: the
 * trailing form is not read, and a triggered ability's own "if" before its effect is the trigger's (the intervening "if", CR 603.4).
 */
const LIFE_LEAD_CONDITIONS = ['condition.life-total'] as const;

/**
 * "If the result is 1, ..." (D-271, CR 706.2, 706.3a): the result of the roll before it. A sentence may start with it, or end with it after one
 * instruction; the lowering reads it only after a roll of the same text.
 */
const DIE_CONDITIONS = [
  'condition.die-result',
  'condition.die-result-range',
  // Sword of Hours (CR 706.2): "the result is greater than the damage dealt or the result is 12".
  'condition.die-result-above-damage',
] as const;

/**
 * "If five or more mana was spent to cast that spell, ~ deals 3 damage to each opponent instead." (issue 25, CR 601.2h, 608.2c): the mana spent on the spell a
 * cast trigger is about; the lowering reads it in the body of such a trigger only.
 */
const MANA_SPENT_CONDITIONS = [
  'condition.mana-spent-or-more',
  // Prismari deck, group 3 (issue 87, D-661): "If the total mana value of the cards exiled this way is 13 or less, you may cast any number of spells ..." (CR 202.3, 608.2c).
  'condition.total-mana-value-exiled-this-way',
  // Prismari deck, group 2 (issue 87, D-646): "If that spell's mana value is 5 or greater, create three of those tokens instead." (CR 202.3).
  'condition.spell-mana-value-or-more',
] as const;

/**
 * "If that spell's power is 4 or greater, draw a card." (CR 208.1, 608.2c): a stat of the spell a cast trigger is about, read as the instruction comes up; the lowering
 * reads it in the body of such a trigger only.
 */
const TRIGGER_SPELL_CONDITIONS = ['condition.that-spells-stat'] as const;

/**
 * Galadriel deck, group 1 (issue 43): "If this is the second time this ability has resolved this turn, the Ring tempts you." (CR 608.2c). Food and Fellowship deck (Frodo,
 * Adventurous Hobbit): "Then if ~ is your Ring-bearer and the Ring has tempted you two or more times this game, draw a card." (CR 701.54).
 */
const RESOLUTION_CONDITIONS = [
  'condition.resolved-times',
  'condition.activated-times',
  'condition.ring-bearer-and-tempted',
  'condition.this-is-ring-bearer',
  'condition.ring-tempted-times',
] as const;

const LEAD_CONDITIONS = [
  // Phelia: the sentence after a delayed return, folded into it by the binding pass.
  'condition.it-entered-under-your-control',
  ...MANA_SPENT_CONDITIONS,
  ...TRIGGER_SPELL_CONDITIONS,
  ...RESOLUTION_CONDITIONS,
  ...DIE_CONDITIONS,
  // Regenerations Restored (CR 122.1, 608.2c): "Then if ~ has no time counters on it, exile it." after other instructions.
  'condition.this-has-no-counters',
  // CR 701.30d (Hoarder's Greed): "If you win, repeat this process." after a clash.
  'condition.you-win-clash',
  // CR 705.2: "If you win the flip, ..." / "If you lose the flip, ..." after "flip a coin".
  'condition.you-win-the-flip',
  // CR 705.2 (Squee's Revenge): "If you win all the flips, ...".
  'condition.you-win-all-the-flips',
  // CR 705.2 (Yusri): "If you won five flips this way, ...".
  'condition.you-won-n-flips',
  // CR 705.2 (Fiery Gambit): "If you win two or more flips, ...".
  'condition.you-win-n-or-more-flips',
  // CR 400.7 (Frenetic Sliver): "If ~ is on the battlefield, ...".
  'condition.self-on-battlefield',
  // Stage P52 (D-210): "If a creature card was discarded this way, ..." after a discard.
  'condition.discarded-this-way',
  // D-358: "If you discarded an instant or sorcery card this way, ..." after a discard.
  'condition.discarded-spell-this-way',
  // Federation Fleet deck, group D: "If you put two or more +1/+1 counters on creatures this way, draw a card." after counters put on creatures.
  'condition.put-counters-this-way',
  // Flood of Tears: "If you return four or more nontoken permanents you control this way, you may put a permanent card from your hand onto the battlefield." after a return to hand.
  'condition.returned-own-nontoken-this-way',
  // Lorehold group 1: "If you search your library this way, shuffle." after a search.
  'condition.searched-this-way',
  // Bolg of the North: "If excess damage was dealt this way, amass Goblins X, where X is that excess damage." after damage.
  'condition.excess-damage-this-way',
  // Mr. Foxglove: "If you didn't draw cards this way, you may put a creature card from your hand onto the battlefield." after a draw.
  'condition.didnt-draw-this-way',
  // Bounty of the Luxa: "If no counters were removed this way, ..." after a removal of counters.
  'condition.no-counters-removed-this-way',
  // Elven Council deck: "If time gets more votes, ..." after a vote.
  'condition.vote-result',
  // Azor's Gateway (CR 202.3, 607.2a): "If cards with five or more different mana values are exiled with ~, you gain 5 life, untap ~, and transform it." after an exile.
  'condition.different-mana-values-exiled-with-self',
  // Prisoner's Dilemma: "If each opponent chose silence, ..." after a choice.
  'condition.each-opponent-chose',
  // Expert-Level Safe: "If they match, ..." after a choice of several players.
  'condition.choices-match',
  // Death Toll deck, group B: "If two cards that share all their card types were milled this way, sacrifice ~." after a mill.
  'condition.two-milled-cards-share-all-types',
  'condition.two-milled-nonland-cards-share-color',
  // Death Toll deck, group D: "If a creature is destroyed this way, you gain life equal to its toughness." after a destroy.
  'condition.destroyed-this-way',
  // Saw in Half: "If that creature dies this way, ..." after a destroy.
  'condition.dies-this-way',
  // Death Toll deck: "Delirium — Then if there are four or more card types among cards in your graveyard, create ..." (CR 205.2a, 608.2c).
  'condition.card-types-among',
  // Prize Pig: "Then if there are three or more ribbon counters on ~, remove those counters and untap it." (CR 122.1, 608.2c).
  'condition.there-are-counters-on-self',
  // Treasure Map: "Then if there are three or more landmark counters on it, remove those counters, transform ~, and create three Treasure tokens." (CR 122.1, 608.2c).
  'condition.there-are-kind-counters-on-it',
  // Kes, Evolving Telepath: "Then if she has nine or more time counters on her, sacrifice her." (CR 122.1, 608.2c).
  'condition.this-counter-count',
  // Ordeal of Nylea: "Then if it has three or more +1/+1 counters on it, sacrifice ~." (CR 122.1, 608.2c): "it" is the object the sentence before named, not the permanent with the ability
  // (`itCounterCondition` below).
  // Replicating Ring: "Then if it has eight or more night counters on it, remove all of them and ..." after a counter was put on ~ (CR 122.1, 608.2c).
  'condition.this-has-counter-count',
  // Incubation Druid: "If ~ has a +1/+1 counter on it, add three mana of that type instead." (CR 122.1, 608.2c).
  'condition.this-has-counter',
  // Fevered Visions: "If the player is your opponent and has four or more cards in hand, ~ deals 2 damage to that player." (CR 603.2b, 402.1, 608.2c).
  'condition.the-player-is-opponent-with-cards',
  // Wiretapping (CR 402.1, 608.2c): "Then if you have nine or more cards in hand, you may play the exiled card without paying its mana cost." after a draw.
  'condition.you-have-many-cards-in-hand',
  // Transpose (CR 702.88a): "If this spell was cast from your hand, ..." in the text of a spell.
  'condition.cast-from-hand',
  // Amped Raptor (CR 601.2a, 608.2c): "Then if you cast it from your hand, ..." in the effect of a trigger about the permanent itself.
  'condition.was-cast-from-hand',
  // Foretell spells (Lifestream's Blessing): "If this spell was cast from exile, ..." in the text of a spell.
  'condition.cast-from-exile',
  // Approach of the Second Sun (CR 601.2i): "If this spell was cast from your hand and you've cast another spell named ~ this game, ..." in the text of a spell.
  'condition.cast-another-same-name-this-game',
  // Desecrate Reality (CR 601.2h, 608.2c): "If at least three colorless mana was spent to cast ~, ..." in the text of a spell.
  'condition.colorless-mana-spent-at-least',
  // Adamant (CR 601.2h, 608.2c): "If at least three red mana was spent to cast ~, ..." in the text of a spell.
  'condition.color-mana-spent-at-least',
  // Approach of the Second Sun: two joinable conditions with " and " (`condition.and`), "If this spell was cast from your hand and you've cast another spell named ~ this game, ...".
  'condition.and',
  ...LEAD_GAME_STATE_CONDITIONS,
  // Stillness in Motion (CR 401.1, 608.2c): "Then if your library has no cards in it, exile ~ ..." after "mill three cards".
  'condition.cards-in-library',
  // Slithermuse: "If that player has more cards in hand than you, ..." after "Choose an opponent.".
  ...CHOSEN_PLAYER_CONDITION_RULES.map((r) => r.id),
  ...TURN_CONDITIONS,
  ...LIFE_LEAD_CONDITIONS,
  ...RECURSION_LEAD_CONDITIONS,
  ...CONTROL_CONDITIONS,
  ...OBJECT_LEAD_CONDITIONS,
  ...ATTACKERS_CONDITIONS,
];

/**
 * "If ~ was kicked, " (and, in a triggered ability's body, "If you do, " after an offer to pay, stage P21):
 * the condition a sentence may start with, and the comma after it. `quiet`: a sentence that starts with
 * some other "If" (or "If ~ was kicked" and a stop later) reports its stop where it always did, not after
 * the "If".
 */
/**
 * Ordeal of Nylea (CR 122.1, 608.2c): "Then if it has three or more +1/+1 counters on it" at the start of a sentence: "it" is the object the sentences before it named (the enchanted
 * creature of an Aura trigger), not the permanent with the ability that `condition.this-has-counter-count` ("as long as it has ...") says. So here the same words are the engine's
 * `objectMatches` with `countersAtLeast`, whose "it" the binding pass binds. "Or fewer" has no such test and stays as it was.
 */
function itCounterCondition(condition: IrCondition): IrCondition {
  const { test } = condition;
  if (
    condition.rule !== 'condition.this-has-counter-count' ||
    test.kind !== 'amountIs' ||
    test.amount.kind !== 'countersOn' ||
    test.amount.counter === undefined ||
    test.compare.cmp !== 'atLeast'
  ) {
    return condition;
  }
  const { of } = test.amount;
  return {
    ...condition,
    test: {
      kind: 'objectMatches',
      who: { ...of, det: 'anaphor', filter: { raw: 'it' } },
      filter: {
        countersAtLeast: { counter: test.amount.counter, count: test.compare.value },
        raw: 'it',
      },
    },
  };
}

function leadCondition(ifYouDo: boolean): Parser<IrCondition> {
  return quiet(
    map(
      sequence(
        // Stage P49 (D-206): "Then if ..." says only that the sentence follows the one before it, as every sentence does (CR 608.2c).
        // Meren deck, Braids: "For each opponent who doesn't, ..." starts the sentence the way "If they don't, ..." does; its rule reads the words.
        pattern(/(?:then )?(?:if |(?=for each opponent who doesn['’]t))/iu),
        family<IrCondition>('condition', {
          only: ifYouDo
            ? [
                'condition.kicked',
                'condition.if-you-do',
                // Vault 112: Sadistic Simulation (CR 608.2c): "If you paid one or more {E} this way, ..." after "Pay any amount of {E}."
                'condition.if-you-paid-energy',
                // Helmut Zemo, Mastermind (CR 608.2g): "If you cast a spell this way, ..." after "you may cast target ... card from your graveyard."
                'condition.if-you-cast-this-way',
                // Stage P52 (D-210): "If the player doesn't," after "target opponent may have you ...".
                'condition.player-declines',
                // Palantír of Orthanc: "If that player doesn't," after the same question put to one player.
                'condition.that-player-declines',
                // Curse of Chaos (CR 608.2c): "If the player does," after "that attacking player may discard a card."
                'condition.asked-player-does',
                'condition.each-opponent-declines',
                // D-403 (Danitha deck, Cosmic Rebirth): "If you don't put it onto the battlefield, put it into your hand."
                'condition.you-dont-put-it-onto-battlefield',
                // D-411 (Danitha deck group 2): "If you don't, put a +1/+1 counter on this creature." after "You may put a land card from among them into your hand."
                'condition.if-you-dont',
                // Eldrazi Monument (CR 701.21a): "If you can't, sacrifice ~." after "sacrifice a creature."
                'condition.if-you-cant',
                // Wasitora, Nekoru Queen: "If the player can't, ..." after "that player sacrifices a creature of their choice."
                'condition.if-the-player-cant',
                ...LEAD_CONDITIONS,
              ]
            : ['condition.kicked', ...LEAD_CONDITIONS],
        }),
        literal(', '),
      ),
      ([, condition]) => itCounterCondition(condition),
    ),
  );
}

const IF_KICKED = leadCondition(false);

/**
 * ", where X is the number of Zombies you control" (stage P28, CR 107.3c): what the text defines X as, which ends a
 * sentence. The clauses before it say X; the lowering writes the definition into each slot that does.
 */
const WHERE_X: Parser<IrAmount> = quiet(
  map(
    sequence(
      literal(', '),
      family<IrAmount>('amount', {
        only: [
          'amount.where-x',
          'amount.where-x-as-activated',
          'amount.where-x-exiled-creatures',
          'amount.where-x-destroyed-creatures',
          'amount.where-x-destroyed-nonartifact-creatures',
          'amount.where-x-energy-paid',
          'amount.where-x-revealed-card',
          'amount.where-x-mana-paid',
          'amount.where-x-cards-revealed-this-way',
        ],
      }),
    ),
    ([, amount]) => amount,
  ),
);
const IF_KICKED_OR_YOU_DO = leadCondition(true);

/**
 * The tests a sentence may end with, " if you control the creature with the greatest power or tied for the greatest power" (stage P32,
 * D-147, CR 608.2c: the instruction is followed only when the condition holds as it comes up): counts of permanents, the greatest of a
 * stat, a commander, and the tests of the game. A trailing "if" is read only after one instruction, so the condition cannot be taken
 * for another instruction's; the lowering is the lead condition's (`conditional`). `quiet`: a sentence that ends in some other " if"
 * stops where it always did.
 */
const TRAILING_CONDITIONS = [
  ...DIE_CONDITIONS,
  ...LEAD_GAME_STATE_CONDITIONS,
  ...TURN_CONDITIONS,
  ...CONTROL_CONDITIONS,
  ...ATTACKERS_CONDITIONS,
  // Issue 89: "it gets +2/+0 until end of turn if it's attacking one of your opponents" (CR 508.1b).
  'condition.it-attacking-opponents',
  // Issue 101 (Zurgo Stormrender): "draw a card if it was attacking" (CR 506.4, 603.10a).
  'condition.it-was-attacking',
  // Deathbringer Liege: "you may destroy target creature if it's tapped" (CR 608.2c); `trailingTapped` below turns it into a test of the object "it" names.
  'condition.this-tapped',
  // Cait, Cage Brawler (CR 202.3, 608.2c): "put two +1/+1 counters on ~ if you discarded the card with the greatest mana value among those cards or tied for greatest", after a discard.
  'condition.discarded-greatest-this-way',
  // Cryptic Pursuit: "exile it if it's an instant or sorcery card" (CR 608.2c): the test of the object "it" names, as `trailingTapped` makes the tapped test.
  'condition.it-matches',
  // Pyroblast (CR 608.2c): "counter target spell if it's blue".
  'condition.it-is-color',
  // Marcus, Mutant Mayor: "draw a card if that creature has a +1/+1 counter on it" (CR 122.1, 608.2c): the test of the creature the trigger is about.
  'condition.object-has-counter',
  // Selvala, Heart of the Wilds: "its controller may draw a card if its power is greater than each other creature's power" (CR 608.2c).
  'condition.its-stat-greater-than-each-other',
  // Shelinda, Yevon Acolyte: "put a +1/+1 counter on that creature if its power is less than ~'s power" (CR 608.2c).
  'condition.its-power-less-than-self',
  // Lily Bowen: "double the number of +1/+1 counters on ~ if its power is 16 or less" (CR 608.2c); the lowering reads "its" only for an instruction that names nothing but `~`.
  'condition.its-stat-was',
  // Limit Break deck, group 4 (Vincent, Vengeful Atoner): "it deals that much damage to each other opponent if ~'s power is 7 or greater".
  'condition.this-power',
  // Summoner's Sending: "put a +1/+1 counter on it if the exiled card's mana value is 4 or greater".
  'condition.exiled-mana-value-at-least',
  // Descend upon the Sinful, Unholy Heat (CR 207.2c, 205.2a): "Create a 4/4 ... token if there are four or more card types among cards in your graveyard." (Delirium).
  'condition.card-types-among',
  // Zimone, Mystery Unraveler: "manifest dread if this is the first time this ability has resolved this turn. Otherwise, ..." (CR 608.2c).
  'condition.resolved-times',
  'condition.activated-times',
  // Twenty-Toed Toad: "you win the game if there are twenty or more counters on it or you have twenty or more cards in hand" (CR 122.1, 402.1, 608.2c).
  'condition.or',
  'condition.there-are-counters-on-it',
  'condition.you-have-many-cards-in-hand',
  // Plan the Heist (CR 402.1, 608.2c): "Surveil 3 if you have no cards in hand. Then draw three cards."
  'condition.you-have-no-cards-in-hand',
  // Vexing Radgull (CR 122.1i, 728.1, 608.2c): "that player gets two rad counters if they don't have any rad counters. Otherwise, proliferate."
  'condition.they-have-no-rad-counters',
  // Veil of Summer (CR 601.2i, 608.2c): "Draw a card if an opponent has cast a blue or black spell this turn."
  'condition.opponent-cast-spell-this-turn',
  // Ludevic, Necro-Alchemist (CR 119.3, 608.2c): "that player may draw a card if a player other than you lost life this turn".
  'condition.a-player-lost-life-this-turn',
  // Battle Angels of Tyr (CR 608.2c): "draw a card if that player has more cards in hand than each other player".
  'condition.that-player-has-most',
  // Fatal Push (CR 202.3, 608.2c): "Destroy target creature if it has mana value 2 or less."
  'condition.its-mana-value',
  // Fatal Push: the Revolt test its second sentence ends with.
  'condition.permanent-left-under-control',
] as const;

/**
 * The tests of the turn a sentence may end with after " unless " (Chart a Course: "Then discard a card unless you attacked this turn.", CR 608.2c): the instruction is
 * followed only when the test does not hold as it comes up, so the sentence's condition is the negation of the test.
 */
const TRAILING_UNLESS_CONDITIONS = [
  'condition.attacked-with-creatures',
  // Wonderscape Sage (CR 602.2b, 205.3i): "Then discard a card unless that land had a nonbasic land type." in the body of an activated ability whose cost returns a land.
  'condition.returned-land-had-nonbasic-land-type',
  // Crimson Honor Guard: "~ deals 4 damage to that player unless they control a commander." (CR 903.3d, 608.2c).
  'condition.the-player-controls-commander',
  // Anthropological Mission (CR 122.1, 608.2c): "Then discard a card unless ~ has three or more quest counters on it." after a draw, in a trigger's body.
  'condition.this-counter-count',
  // Tainted Indulgence (CR 202.3, 608.2c): "Then discard a card unless there are five or more mana values among cards in your graveyard."
  'condition.mana-values-among',
  // Shoreline Looter (CR 608.2c): "Then discard a card unless there are seven or more cards in your graveyard."
  'condition.amount-count',
] as const;

/**
 * "... if it's tapped" at the end of a sentence (Deathbringer Liege: "you may destroy target creature if it's tapped", CR 608.2c, 302.6): the "it" is an object the sentence names (its target),
 * not the permanent with the ability, so the test of `condition.this-tapped` becomes the test of the object "it" names (`objectMatches`), which the binding pass resolves after the clauses.
 */
function trailingTapped(condition: IrCondition): IrCondition {
  const test = condition.test;
  if (test.kind !== 'thisMatches' || test.who !== 'it') return condition;
  const it: IrNoun = {
    kind: 'noun',
    det: 'anaphor',
    filter: { raw: 'it' },
    upTo: false,
    plural: false,
    other: false,
    span: condition.span,
    rule: condition.rule,
  };
  return { ...condition, test: { kind: 'objectMatches', who: it, filter: test.filter } };
}

const TRAILING_IF: Parser<{ readonly condition: IrCondition; readonly instead: boolean }> = quiet(
  choice(
    // Fatal Push (CR 608.2c, 614.1a): "Destroy that creature if it has mana value 4 or less instead if <test>.": the replacement happens only when the test holds, and then
    // only for an object the first test ("it has mana value 4 or less") passes.
    map(
      sequence(
        literal(' if '),
        family<IrCondition>('condition', { only: ['condition.its-mana-value'] }),
        literal(' instead if '),
        family<IrCondition>('condition', { only: TRAILING_CONDITIONS }),
      ),
      ([, its, , when]) => ({
        condition: {
          kind: 'condition' as const,
          test: { kind: 'and' as const, terms: [when, its] },
          span: its.span,
          rule: its.rule,
        },
        instead: true,
      }),
    ),
    map(
      sequence(
        choice(literal(' instead if '), literal(' if ')),
        family<IrCondition>('condition', { only: TRAILING_CONDITIONS }),
        optional(literal(' instead'), null),
      ),
      ([lead, condition, tail]) => ({
        condition: trailingTapped(condition),
        instead: lead.startsWith(' instead') || tail !== null,
      }),
    ),
    map(
      sequence(
        literal(' unless '),
        family<IrCondition>('condition', { only: TRAILING_UNLESS_CONDITIONS }),
      ),
      ([, condition]) => ({
        condition: {
          kind: 'condition' as const,
          test: { kind: 'not' as const, term: condition },
          span: condition.span,
          rule: condition.rule,
        },
        instead: false,
      }),
    ),
  ),
);

interface SentenceOptions {
  /**
   * "You may ..." is read and every clause of the sentence is optional (CR 603.5). `'discard'` (stage P56, D-214, P63 D-216): only "You may discard ..." and
   * "You may shuffle." are read, the offers of a spell ("You may discard a card. If you do, draw a card.", Ponder's "You may shuffle."); a "may" of a spell the
   * engine does not run stays unread. D-403 (Danitha deck, Cosmic Rebirth): "You may put it onto the battlefield." too, the offer
   * of a card a target phrase of the spell named, which only the pair of sentences of `lowerMayElse` runs.
   */
  readonly may: boolean | 'discard' | 'afterTest';
  /**
   * "If ~ was kicked, ..." may start the sentence and " instead" end it (CR 608.2c, 614.1a). Only
   * the bodies whose lowering handles a conditional sentence ask for it, so a condition is never
   * dropped by a lowering that does not know it.
   */
  readonly conditional: boolean;
  /**
   * "... unless that player pays {1}" may end the sentence (stage P18, CR 118.12a): the instruction runs
   * unless a player pays. It follows one clause, and only a triggered ability's body asks for it, where
   * the lowering knows who "that player" is.
   */
  readonly unless?: boolean | 'energy' | 'repeat' | 'repeatOrPays';
  /**
   * "If you do, ..." may start the sentence (stage P21, CR 608.2c): what a payment offered by the sentence
   * before it ("You may pay {4}.") buys. Only a triggered ability's body asks for it, where the offer can be
   * made and the lowering joins the two sentences.
   */
  readonly ifYouDo?: boolean;
  /**
   * "When you do, ..." may start the sentence (stage P30, CR 603.12): the reflexive triggered ability the "you may" sentence
   * before it creates when the player did what it offered. Only a triggered ability's body asks for it.
   */
  readonly reflexive?: boolean;
  /**
   * "When you discard a nonland card this way, ..." may start the sentence (Federation Fleet deck, group D, CR 603.12): the reflexive ability the discards of the sentence before it create.
   * The activated and triggered abilities' bodies ask for it, where the lowering joins the two.
   */
  readonly afterDiscard?: boolean;
  /**
   * "When you exile a card this way, ..." may start the sentence (Cait Sith, Fortune Teller, CR 603.12): the reflexive ability the exile of the sentences before it creates. Only the body
   * of a triggered ability asks for it, where the lowering joins the two.
   */
  readonly afterExile?: boolean;
  /**
   * "When you sacrifice one or more Zombies this way, ..." may start the sentence (Ravenous Rotbelly, CR 603.12): the reflexive ability the "you may sacrifice" sentence before it creates.
   * Only the body of a triggered ability asks for it, where the lowering joins the two.
   */
  readonly afterSacrifice?: boolean;
  /**
   * "When that permanent enters, ..." may start the sentence (Jailbreak, CR 603.12): the reflexive ability of the permanent the sentence before it put onto the battlefield. The text of a spell
   * asks for it.
   */
  readonly afterEnters?: boolean;
  /**
   * "When you reveal a creature card this way, ..." may start the sentence (Yuna's Whistle, CR 603.12): the reflexive ability the "reveal cards until" before it creates. The text of a spell asks for it.
   */
  readonly afterReveal?: boolean;
  /**
   * "Whenever a card is drawn this way, ..." may start the sentence (Explosion of Riches, CR 603.12): the reflexive ability the "may draw" before it creates for each card drawn. The text of a
   * spell asks for it.
   */
  readonly afterDraw?: boolean;
  /**
   * "When you do, if it has four or more quest counters on it, ..." may start the sentence (Earthbender Ascension, CR 603.12, 603.4): the reflexive ability of the counter put by the sentence
   * before it. Only the body of a triggered ability asks for it, where the lowering joins the two.
   */
  readonly afterCounters?: boolean;
  /**
   * "1—9 | Tap all creatures your opponents control." (Hylda deck, group 2, D-525, CR 706.3a): a row of the results table of a die roll starts the sentence with its range
   * ("N", "N—M", "N+") and a bar. The sentence is read after the bar and carries the range (`IrSentence.dieRow`); the sentences after it, up to the next row, are the same row. Only the
   * text of a spell asks for it, where the lowering of the whole text (`lowerSentences`) joins the roll and its rows.
   */
  readonly dieRows?: boolean;
  /**
   * "At the beginning of your next end step, ..." may start the sentence (stage P34, D-152, CR 603.7): what a delayed triggered ability does.
   * Only the bodies whose lowering wraps the sentence in the engine's `delayedTrigger` ask for it.
   */
  readonly delayed?: boolean;
}

/** "When you next cast an instant or sorcery spell this turn, " (D-336), and "When you cast your next instant or sorcery spell this turn, " (Twinferno): the spell is the subject of what the sentence does. */
const NEXT_CAST_LEAD: Parser<NonNullable<IrSentence['delayed']>> = map(
  spanned(
    sequence(
      choice(
        map(sequence(literal('when you next cast '), pattern(/an? /iu)), () => null),
        map(literal('when you cast your next '), () => null),
      ),
      map(spellPhrase(), withoutZone),
      // Quandrix Unlimited group E (Brass Infiniscope, CR 107.3): "a spell with {X} in its mana cost".
      optional(
        pattern(
          / with (?:\{X\} in its mana cost|a mana cost that contains \{X\})(?= this turn, )/iu,
        ),
        null,
      ),
      literal(' this turn, '),
    ),
  ),
  ({ value, span }) => ({
    step: 'nextCast' as const,
    whose: 'you' as const,
    spell: makeNoun(
      'sentence.delayed-cast',
      span,
      'a',
      value[2] === null ? value[1] : { ...value[1], xInManaCost: true },
    ),
  }),
);

/** "Whenever you cast a noncreature spell this turn, " (Summon: Good King Mog XII, CR 603.7): a delayed ability of the turn that triggers at every such cast. */
const EACH_CAST_LEAD: Parser<NonNullable<IrSentence['delayed']>> = map(
  spanned(
    sequence(
      literal('whenever you cast '),
      pattern(/an? /iu),
      map(spellPhrase(), withoutZone),
      literal(' this turn, '),
    ),
  ),
  ({ value, span }) => ({
    step: 'nextCast' as const,
    whose: 'you' as const,
    repeat: true as const,
    spell: makeNoun('sentence.delayed-cast', span, 'a', value[2]),
  }),
);

/** "Until end of turn, whenever you cast a spell, " (Jace Reawakened, CR 603.7, 514.2): the same delayed ability of the turn, said with the duration first. */
const EACH_CAST_UNTIL_END_OF_TURN_LEAD: Parser<NonNullable<IrSentence['delayed']>> = map(
  spanned(
    sequence(
      literal('until end of turn, whenever you cast '),
      pattern(/an? /iu),
      map(spellPhrase(), withoutZone),
      literal(', '),
    ),
  ),
  ({ value, span }) => ({
    step: 'nextCast' as const,
    whose: 'you' as const,
    repeat: true as const,
    spell: makeNoun('sentence.delayed-cast', span, 'a', value[2]),
  }),
);

/** "Whenever a nontoken creature an opponent controls enters this turn, " (Theoretical Duplication): the permanent that enters is the subject (`triggerSubject`) of what the sentence does. */
const ENTERS_THIS_TURN_LEAD: Parser<NonNullable<IrSentence['delayed']>> = map(
  sequence(
    literal('whenever '),
    triggerSubject('sentence.delayed-enters'),
    literal(' enters this turn, '),
  ),
  ([, subject]) => ({
    step: 'permanentEnters' as const,
    whose: 'you' as const,
    spell: subject,
  }),
);

/** "Whenever you gain life this turn, " (Vizkopa Guildmage): each life gain of the controller, for the rest of the turn; "that much" is the life gained. */
const LIFE_GAIN_THIS_TURN_LEAD: Parser<NonNullable<IrSentence['delayed']>> = map(
  literal('whenever you gain life this turn, '),
  () => ({ step: 'lifeGainThisTurn' as const, whose: 'you' as const }),
);

/** "Whenever a creature blocks this turn, " (Noxious Assault, CR 603.7, 509.1g): the creature that blocks is the subject (`triggerSubject`) of what the sentence does. */
const BLOCKS_THIS_TURN_LEAD: Parser<NonNullable<IrSentence['delayed']>> = map(
  sequence(
    literal('whenever '),
    triggerSubject('sentence.delayed-blocks'),
    literal(' blocks this turn, '),
  ),
  ([, subject]) => ({
    step: 'creatureBlocks' as const,
    whose: 'you' as const,
    spell: subject,
  }),
);

/** "Until end of turn, whenever a creature an opponent controls blocks, " (Benefactor's Draught, CR 603.7, 509.1g, 514.2): the same delayed ability of the turn, said with the duration first. */
const BLOCKS_UNTIL_END_OF_TURN_LEAD: Parser<NonNullable<IrSentence['delayed']>> = map(
  sequence(
    literal('until end of turn, whenever '),
    triggerSubject('sentence.delayed-blocks'),
    literal(' blocks, '),
  ),
  ([, subject]) => ({
    step: 'creatureBlocks' as const,
    whose: 'you' as const,
    spell: subject,
  }),
);

/** "Whenever a creature you control attacks this turn, " (Indulge, CR 603.7, 508.1): the creature that attacks is the subject (`triggerSubject`) of what the sentence does. */
const ATTACKS_THIS_TURN_LEAD: Parser<NonNullable<IrSentence['delayed']>> = map(
  sequence(
    literal('whenever '),
    triggerSubject('sentence.delayed-attacks'),
    literal(' attacks this turn, '),
  ),
  ([, subject]) => ({
    step: 'creatureAttacks' as const,
    whose: 'you' as const,
    spell: subject,
  }),
);

/** "Until end of turn, whenever a nontoken creature you control dies, " (Infested Thrinax): the permanent that dies is the subject (`triggerSubject`) of what the sentence does. */
/** "Until end of turn, whenever a creature deals combat damage to you, " (Right of Vengeance, issue 77): the creature that damaged the controller is the subject of what the sentence does. */
const COMBAT_DAMAGE_TO_YOU_TURN_LEAD: Parser<NonNullable<IrSentence['delayed']>> = map(
  sequence(
    literal('until end of turn, whenever '),
    triggerSubject('sentence.delayed-combat-damage-to-you'),
    literal(' deals combat damage to you, '),
  ),
  ([, subject]) => ({
    step: 'combatDamageToYouTurn' as const,
    whose: 'you' as const,
    spell: subject,
  }),
);

const DIES_UNTIL_END_OF_TURN_LEAD: Parser<NonNullable<IrSentence['delayed']>> = map(
  sequence(
    literal('until end of turn, whenever '),
    triggerSubject('sentence.delayed-dies'),
    literal(' dies, '),
  ),
  ([, subject]) => ({
    step: 'creatureDies' as const,
    whose: 'you' as const,
    spell: subject,
  }),
);

/** "At the beginning of your next end step, " and "At the beginning of the next end step, " (stage P34, D-152): the delayed trigger's moment. */
const DELAYED_LEAD: Parser<NonNullable<IrSentence['delayed']>> = quiet(
  choice<NonNullable<IrSentence['delayed']>>(
    map(literal('at the beginning of your next end step, '), () => ({
      step: 'endStep' as const,
      whose: 'you' as const,
    })),
    map(literal('at the beginning of the next end step, '), () => ({
      step: 'endStep' as const,
      whose: 'each' as const,
    })),
    // Vivien's Stampede (CR 603.7, 603.7a, 500.1): the next main phase of this turn, whoever's turn it is.
    map(literal('at the beginning of the next main phase this turn, '), () => ({
      step: 'nextMainThisTurn' as const,
      whose: 'each' as const,
    })),
    // Vanish into Memory (CR 603.7, 603.7c): the controller's next upkeep.
    // Pact of Negation (CR 603.7, 118.12a): "At the beginning of your next upkeep, pay {3}{U}{U}. If you don't, you lose the game." is one instruction of its own (`effect.delayed-pay-or-lose`), not a delayed "pay".
    (ctx, pos) =>
      /^at the beginning of your next upkeep, pay (?:\{[^}]+\})+\. if you don['’]t, you lose the game/iu.test(
        ctx.text.slice(pos),
      )
        ? fail(ctx, pos)
        : map(literal('at the beginning of your next upkeep, '), () => ({
            step: 'upkeep' as const,
            whose: 'you' as const,
          }))(ctx, pos),
    // The Eagles Are Coming! (CR 603.7, 603.7a): the next upkeep of whoever's turn it is.
    map(literal('at the beginning of the next upkeep, '), () => ({
      step: 'upkeep' as const,
      whose: 'each' as const,
    })),
    // Full Throttle (CR 603.7, 603.7b, 514.2): every beginning of combat step left in this turn, whoever's turn it is.
    map(literal('at the beginning of each combat this turn, '), () => ({
      step: 'eachCombatThisTurn' as const,
      whose: 'each' as const,
    })),
    // Stage P41 (D-188): the combat phase the sentence before it added (the lowering folds it into that sentence's effect).
    map(literal('at the beginning of that combat, '), () => ({
      step: 'thatCombat' as const,
      whose: 'you' as const,
    })),
    // Issue 144 (CR 603.7, 603.7c, 510.3a): "Whenever a creature you control deals combat damage to that player this turn, ": the player a target before it named.
    map(
      literal('whenever a creature you control deals combat damage to that player this turn, '),
      () => ({
        step: 'combatDamageToThatPlayer' as const,
        whose: 'you' as const,
      }),
    ),
    // Forth Eorlingas! (CR 603.7, 603.2c, 510.2): the creatures that deal combat damage in one event to players, this turn.
    map(
      literal(
        'whenever one or more creatures you control deal combat damage to one or more players this turn, ',
      ),
      () => ({
        step: 'combatDamageBatch' as const,
        whose: 'you' as const,
      }),
    ),
    // Tamiyo, Field Researcher (CR 603.7, 603.7c, 510.2, 500.1): the creature or creatures a target before it named, each time it deals combat damage, until the controller's next turn.
    map(
      pattern(
        /until your next turn, whenever (either of those creatures|that creature) deals combat damage, /iu,
      ),
      (m) => ({
        step: 'combatDamageUntilNextTurn' as const,
        whose: 'you' as const,
        those: (m[1]?.toLowerCase() === 'that creature' ? 'one' : 'several') as 'one' | 'several',
      }),
    ),
    // Kang Dynasty (CR 603.7, 603.7c, 510.2, 500.1, 115.1): "Until your next turn, whenever any of those creatures deals combat damage to a player, ": a delayed ability for each creature the
    // slot before it chose with one target for each opponent, until the next turn of the controller.
    map(
      literal(
        'until your next turn, whenever any of those creatures deals combat damage to a player, ',
      ),
      () => ({
        step: 'combatDamageUntilNextTurn' as const,
        whose: 'you' as const,
        those: 'perOpponent' as const,
      }),
    ),
    // Love on the Battlefield (CR 603.7, 603.7c, 510.2): "Whenever either of those creatures deals combat damage to a player this combat, ": the creatures an attack batch trigger
    // named, for the combat; the creature that dealt the damage is the subject (`triggerSubject`) of what the sentence does.
    map(
      spanned(
        literal('whenever either of those creatures deals combat damage to a player this combat, '),
      ),
      ({ span }) => ({
        step: 'combatDamageThoseAttackers' as const,
        whose: 'you' as const,
        spell: {
          kind: 'noun' as const,
          det: 'triggerSubject' as const,
          filter: { raw: 'either of those creatures', types: ['creature' as const] },
          upTo: false,
          plural: false,
          other: false,
          span,
          rule: 'sentence.delayed-those-attackers',
        },
      }),
    ),
    // Hunter's Insight (CR 603.7, 603.7c, 514.2): the creature a target before it named, each time it deals combat damage to a player or planeswalker, this turn.
    map(
      literal('whenever that creature deals combat damage to a player or planeswalker this turn, '),
      () => ({
        step: 'combatDamageThatCreatureTurn' as const,
        whose: 'you' as const,
      }),
    ),
    // Okoye, Mighty and Adored (CR 603.7, 603.7c, 508.1b, 514.2): the creature a target before it named, each time it attacks the monarch, this turn; it is the subject of what the sentence does.
    map(spanned(literal('whenever that creature attacks the monarch this turn, ')), ({ span }) => ({
      step: 'thatCreatureAttacksMonarchTurn' as const,
      whose: 'you' as const,
      spell: {
        kind: 'noun' as const,
        det: 'triggerSubject' as const,
        filter: { raw: 'that creature', types: ['creature' as const] },
        upTo: false,
        plural: false,
        other: false,
        span,
        rule: 'sentence.delayed-that-creature-attacks-monarch',
      },
    })),
    // Fight for the Throne (CR 603.7, 603.7c, 603.4, 514.2): "When the creature an opponent controls dies this turn, if you control your commander, ": the creature the target slot of an
    // opponent's creature before it named, once; the test after the lead is the intervening "if" of the delayed ability.
    map(
      sequence(
        literal('when the creature an opponent controls dies this turn, '),
        optional(IF_KICKED, null),
      ),
      ([, condition]) => ({
        step: 'thatCreatureDiesTurn' as const,
        whose: 'you' as const,
        ...(condition === null ? {} : { interveningIf: condition }),
      }),
    ),
    // Kelsien, the Plague (CR 603.7, 603.7c, 700.4, 514.2): "When that creature dies this turn, ": the creature the one target slot before it named, once.
    map(literal('when that creature dies this turn, '), () => ({
      step: 'targetCreatureDiesTurn' as const,
      whose: 'you' as const,
    })),
    // Human Torch (CR 603.7, 603.7c, 510.2, 514.2): the creature with the ability (`~`, or "he"/"she" of it), each time it deals combat damage to an opponent, this turn.
    map(
      pattern(/until end of turn, whenever (?:~|he|she) deals combat damage to an opponent, /iu),
      () => ({
        step: 'combatDamageSelfOpponentTurn' as const,
        whose: 'you' as const,
      }),
    ),
    // Lyra, Tolarian Archangel (CR 603.7, 603.7c, 510.2, 514.2): the permanent with the ability, each time it deals combat damage to a player, this turn.
    map(pattern(/until end of turn, whenever ~ deals combat damage to a player, /iu), () => ({
      step: 'combatDamageSelfPlayerTurn' as const,
      whose: 'you' as const,
    })),
    // Dovin, Grand Arbiter (CR 603.7, 603.2c, 510.3a, 514.2): each creature the controller has that deals combat damage to a player, for the rest of the turn.
    map(
      literal(
        'until end of turn, whenever a creature you control deals combat damage to a player, ',
      ),
      () => ({
        step: 'combatDamageCreaturePlayerTurn' as const,
        whose: 'you' as const,
      }),
    ),
    // T'Pring, Never Parted (CR 701.14, 603.7, 603.10a): the creatures that fought this way, for the rest of the turn.
    map(literal('whenever a creature that fought this way dies this turn, '), () => ({
      step: 'fightersDie' as const,
      whose: 'you' as const,
    })),
    // Ghired's Belligerence (CR 603.7, 603.7c, 120.3): the creatures the damage of the sentence before it was really dealt to, for the rest of the turn.
    map(literal('whenever a creature dealt damage this way dies this turn, '), () => ({
      step: 'damagedDie' as const,
      whose: 'you' as const,
    })),
    // Massacre Girl (CR 603.7, 603.10a, 700.4): the creatures that die, any player's, for the rest of the turn.
    map(literal('whenever a creature dies this turn, '), () => ({
      step: 'creatureDies' as const,
      whose: 'you' as const,
    })),
    // Infested Thrinax (CR 603.7, 603.10a, 700.4): "Until end of turn, whenever a nontoken creature you control dies, ": the creatures that die, for the rest of the turn; the creature that died
    // is the subject (`triggerSubject`) of what the sentence does.
    DIES_UNTIL_END_OF_TURN_LEAD,
    // Right of Vengeance (issue 77, CR 603.7, 510.2): "Until end of turn, whenever a creature deals combat damage to you, ".
    COMBAT_DAMAGE_TO_YOU_TURN_LEAD,
    // Theoretical Duplication (CR 603.7, 603.6a): "Whenever a nontoken creature an opponent controls enters this turn, ": the permanents that enter, for the rest of the turn; the permanent
    // that entered is the subject of what the sentence does.
    ENTERS_THIS_TURN_LEAD,
    // Vizkopa Guildmage (CR 603.7, 119.9): "Whenever you gain life this turn, ".
    LIFE_GAIN_THIS_TURN_LEAD,
    // Noxious Assault (CR 603.7, 509.1g): "Whenever a creature blocks this turn, ": the creatures declared as blockers, for the rest of the turn; the blocker is the subject of what the sentence does.
    BLOCKS_THIS_TURN_LEAD,
    BLOCKS_UNTIL_END_OF_TURN_LEAD,
    // Indulge (CR 603.7, 508.1): "Whenever a creature you control attacks this turn, ": the creatures declared as attackers, for the rest of the turn.
    ATTACKS_THIS_TURN_LEAD,
    // D-336 (CR 603.7, 603.7a): "When you next cast an instant or sorcery spell this turn, ": the next spell of that kind its controller casts.
    NEXT_CAST_LEAD,
    EACH_CAST_LEAD,
    // Jace Reawakened (CR 603.7, 514.2): "Until end of turn, whenever you cast a spell, ": the same, with the duration said first.
    EACH_CAST_UNTIL_END_OF_TURN_LEAD,
  ),
);

/**
 * "Each player may ", "Target opponent may have you " (stage P52, D-210, CR 608.2d, 101.4): the players a triggered ability asks whether to do the instructions of the
 * sentence, and, with "have you", that the controller does them. A player noun and "may"; "you may" is the sentence's own prefix.
 */
const PLAYER_MAY: Parser<NonNullable<IrSentence['mayBy']>> = quiet((ctx, pos) => {
  // Looked at first, so that a sentence about a player that does not say "may" stops where it always did. "Its controller may search ..." stays with `effect.search-by` (White Orchid
  // Phantom, CR 701.23a), which reads the search of that controller's own library; "Its controller may pay 1 life. If they do, they draw a card." is one instruction of its own (Gix,
  // Yawgmoth Praetor, `effect.its-controller-may-pay-draw`). "Each opponent may create a Treasure token. For each opponent who does, you create a Treasure token." (Tempting Contract) is one
  // instruction of its own too (`effect.opponents-may-create-tokens`). "Each player may put a land card from their hand onto the battlefield, then each opponent who didn't draws a card." (Kynaios and Tiro of Meletis) is one too (`effect.each-player-may-put-from-hand-then-didnt-draw`). "that attacking player may create" (Curse of Shallow Graves) asks that player.
  const ahead = pattern(
    /(?=(?:each (?:other )?(?:player|opponent)|target (?:player|opponent)) may (?!create [^.]*\. for each opponent who does, |put an? [^.,]* card from their hand onto the battlefield, then each opponent who didn['’]t draws a card)|(?:its|that (?:creature|permanent|land|artifact|enchantment|planeswalker)['’]s) controller may (?!search |pay [^.]*\. if they do, they draw )|(?:they|that player) may (?:tap|draw )|that attacking player may (?:discard |create )|each player who discarded a card this way may )/iu,
  )(ctx, pos);
  if (!ahead.ok) return ahead;
  return map(
    sequence(
      // "Its controller may draw a card" (Synapse Sliver, CR 109.4, 608.2d): the controller of an object the text named is the player asked.
      family<IrNoun>('noun', {
        only: [
          'noun.player',
          'noun.its-controller',
          'noun.they',
          'noun.that-player',
          // Curse of Chaos (CR 508.1, 603.2c): the player who declared the attackers of the trigger.
          'noun.that-attacking-player',
          // Borderland Explorer (CR 608.2d, 701.9): "Each player who discarded a card this way may search their library ...": the players of the discard before it.
          'noun.each-player-discarded',
        ],
      }),
      literal(' may '),
      optional(literal('have you '), null),
    ),
    ([who, , haveYou]) => ({ who, haveYou: haveYou !== null }),
  )(ctx, pos);
});

/** "Target opponent may ..." at the start of an activated ability's sentence (CR 602.2, 608.2d): the other players a "may" names stay a trigger's or a spell's. */
const TARGET_PLAYER_MAY: Parser<NonNullable<IrSentence['mayBy']>> = (ctx, pos) => {
  const ahead = quiet(pattern(/(?=target (?:player|opponent) may )/iu))(ctx, pos);
  return ahead.ok ? PLAYER_MAY(ctx, pos) : ahead;
};

/** "Each player may discard ..." at the start of a spell's sentence (CR 608.2d, 101.4): each player is asked whether to discard, and the rest of the sentence is theirs if they do. */
const EACH_PLAYER_MAY_DISCARD: Parser<NonNullable<IrSentence['mayBy']>> = (ctx, pos) => {
  const ahead = quiet(pattern(/(?=each player may discard )/iu))(ctx, pos);
  return ahead.ok ? PLAYER_MAY(ctx, pos) : ahead;
};

/** " unless you pay {E}{E}" (stage P51, D-209, CR 107.14): the payment of energy only, which a spell's sentence reads (the other costs stay a trigger's). */
const UNLESS_ENERGY: Parser<IrCondition> = (ctx, pos) => {
  // Looked at quietly first: a sentence that does not end so stops where it always did.
  const ahead = quiet(pattern(/(?= unless you pay \{E\})/u))(ctx, pos);
  if (!ahead.ok) return ahead;
  return quiet(
    map(
      sequence(literal(' '), family<IrCondition>('condition', { only: ['condition.unless-pays'] })),
      ([, condition]) => condition,
    ),
  )(ctx, pos);
};

/** " unless you pay {3} and repeat this process" (Crooked Scales, CR 118.12a): the payment that runs the process of an activated ability again. */
const UNLESS_REPEAT: Parser<IrCondition> = map(
  sequence(
    literal(' '),
    family<IrCondition>('condition', { only: ['condition.unless-pays-repeat'] }),
  ),
  ([, condition]) => condition,
);

/**
 * " unless that player pays {1}": the cost that stops the instruction before it; and, since stage P23, " unless
 * it escaped" (CR 702.138b), the permanent's own history that does. The lowering of a triggered ability decides
 * which of them it can run.
 */
const UNLESS_PAYS: Parser<IrCondition> = map(
  sequence(
    literal(' '),
    family<IrCondition>('condition', {
      only: [
        'condition.unless-pays',
        'condition.unless-pays-x-power',
        'condition.unless-escaped',
        // Patagia Viper (CR 601.2h, 400.7d): " unless {U} was spent to cast it", also the permanent's own history.
        'condition.unless-mana-color-spent',
        'condition.unless-return',
        'condition.unless-controller-has-source-deal-damage',
        // Moon-Circuit Hacker (CR 400.7): " unless ~ entered this turn", the permanent's own history.
        'condition.unless-this-entered-this-turn',
      ],
    }),
  ),
  ([, condition]) => condition,
);

/**
 * A sentence parser. With `may`, "You may ..." is read and every clause of the sentence is
 * optional (CR 603.5: the controller chooses as the ability resolves). Only triggered abilities
 * ask for it: the engine has no "may" on spell effects or activated abilities yet, so there the
 * words stay unread. With `conditional`, a leading "If ~ was kicked, " is the sentence's condition
 * and a trailing " instead" says that it replaces the sentence before it.
 */
/** "1—9 | ", "20 | ": the range of a row of a results table (CR 706.3a: "a single number" or "a range of numbers with two endpoints in the form N1–N2"). */
const DIE_ROW: Parser<{ from: number; to: number; open?: true }> = (ctx, pos) => {
  const r = pattern(/(\d+)(?:[—–-](\d+)|(\+))? \| /u)(ctx, pos);
  if (!r.ok) return r;
  const from = Number(r.value[1]);
  const to = r.value[2] === undefined ? from : Number(r.value[2]);
  // "15+ | ...": every result from 15 up (Danse Macabre, the last row of a roll with a modifier).
  return {
    ok: true,
    value: { from, to, ...(r.value[3] === undefined ? {} : { open: true }) },
    pos: r.pos,
  };
};

function sentenceParser(options: SentenceOptions): Parser<IrSentence> {
  const plain = plainSentence(options);
  // "Then discard two cards unless ..." (stage P31, D-140): "then" at the start of a sentence says only that it comes after the one
  // before, which every sentence does (CR 608.2c). A sentence that does not read after it stops where it always did, at "Then".
  return (ctx, pos) => {
    // D-525 (CR 706.3a): a row of the results table of a die roll.
    if (options.dieRows === true) {
      const row = DIE_ROW(ctx, pos);
      if (row.ok) {
        const read = plain(ctx, row.pos);
        if (!read.ok) return read;
        return {
          ...read,
          value: {
            ...read.value,
            dieRow: row.value,
            span: { start: pos, end: read.pos },
          },
        };
      }
    }
    const then = literal('then ')(ctx, pos);
    if (then.ok) {
      const read = quiet(plain)(ctx, then.pos);
      if (read.ok)
        return { ...read, value: { ...read.value, span: { start: pos, end: read.pos } } };
    }
    return plain(ctx, pos);
  };
}

function plainSentence(options: SentenceOptions): Parser<IrSentence> {
  return (ctx, pos) => {
    const start = pos;
    let at = start;
    let condition: IrCondition | undefined;
    let reflexive = false;
    let reflexiveThey = false;
    let reflexiveSacrificed = false;
    let afterDiscard: IrSentence['afterDiscard'];
    let afterExile = false;
    let afterSacrifice: IrNoun | undefined;
    let afterEnters = false;
    let afterReveal: string | undefined;
    let afterDraw = false;
    let afterCounters: IrSentence['afterCounters'];
    if (options.afterCounters === true) {
      const lead = sequence(
        literal('when you do, if '),
        CONDITION_THIS_HAS_COUNTER_COUNT.parse,
        literal(', '),
      )(ctx, start);
      const test = lead.ok ? lead.value[1].test : undefined;
      if (
        lead.ok &&
        test?.kind === 'amountIs' &&
        test.amount.kind === 'countersOn' &&
        test.amount.counter !== undefined &&
        test.compare.cmp === 'atLeast'
      ) {
        reflexive = true;
        afterCounters = { counter: test.amount.counter, atLeast: test.compare.value };
        at = lead.pos;
      }
    }
    if (options.afterReveal === true) {
      const lead = pattern(/when you reveal an? ([a-z]+) card this way, /iu)(ctx, start);
      if (lead.ok) {
        reflexive = true;
        afterReveal = (lead.value[1] ?? '').toLowerCase();
        at = lead.pos;
      }
    }
    if (options.afterDraw === true) {
      const lead = literal('whenever a card is drawn this way, ')(ctx, start);
      if (lead.ok) {
        reflexive = true;
        afterDraw = true;
        at = lead.pos;
      }
    }
    if (options.afterDiscard === true) {
      // "When you discard a card this way, ..." (Summon: Kujata) is made by any card, the nonland one by a card that is not a land.
      const lead = choice(
        map(literal('when you discard a nonland card this way, '), () => 'nonland' as const),
        map(literal('when you discard a card this way, '), () => 'any' as const),
      )(ctx, start);
      if (lead.ok) {
        // The sentence is read as a reflexive one (no test of its own, no "you may"), and says which discards make it.
        reflexive = true;
        afterDiscard = lead.value;
        at = lead.pos;
      }
    }
    if (options.afterEnters === true && !reflexive) {
      const lead = literal('when that permanent enters, ')(ctx, start);
      if (lead.ok) {
        reflexive = true;
        afterEnters = true;
        at = lead.pos;
      }
    }
    if (options.afterSacrifice === true && !reflexive) {
      // "When you sacrifice one or more Zombies this way, ..." (Ravenous Rotbelly): made by a sacrifice of at least one permanent of the kind.
      const lead = sequence(
        literal('when you sacrifice '),
        family<IrNoun>('noun', { only: ['noun.one-or-more-permanents'] }),
        literal(' this way, '),
      )(ctx, start);
      if (lead.ok) {
        reflexive = true;
        afterSacrifice = lead.value[1];
        at = lead.pos;
      }
    }
    if (options.afterExile === true && !reflexive) {
      const lead = literal('when you exile a card this way, ')(ctx, start);
      if (lead.ok) {
        reflexive = true;
        afterExile = true;
        at = lead.pos;
      }
    }
    if (options.reflexive === true && !reflexive) {
      // Issue 121 (Bloodthirsty Adversary): "When you pay this cost one or more times, ..." is the reflexive ability of a payment made any number of times.
      const lead = choice(
        literal('when you do, '),
        literal('when you pay this cost one or more times, '),
        // Yes Man, Personal Securitron (CR 603.12): "Target opponent gains control of ~. When they do, ...": the reflexive ability of what the player named before it did.
        map(literal('when they do, '), () => 'when they do, '),
        // Three Dog, Galaxy News DJ (CR 603.12): "you may pay {2} and sacrifice an Aura attached to ~. When you sacrifice an Aura this way, ...": the reflexive ability of the sacrifice the payment made.
        map(
          literal('when you sacrifice an aura this way, '),
          () => 'when you sacrifice an aura this way, ',
        ),
      )(ctx, start);
      if (lead.ok) {
        reflexive = true;
        if (lead.value === 'when they do, ') reflexiveThey = true;
        if (lead.value === 'when you sacrifice an aura this way, ') reflexiveSacrificed = true;
        at = lead.pos;
      }
    }
    if (options.conditional && !reflexive) {
      const lead = (options.ifYouDo === true ? IF_KICKED_OR_YOU_DO : IF_KICKED)(ctx, start);
      if (lead.ok) {
        condition = lead.value;
        at = lead.pos;
      }
    }
    // "If there are seven or more cards in your graveyard, instead search your library for ..." (stage P36, D-178, CR 608.2c, 614.1a): "instead" after the
    // leading test says the same as it does at the end of the sentence, that it replaces the sentence before it.
    let otherwise = false;
    if (options.conditional && condition === undefined && !reflexive) {
      // Marcus, Mutant Mayor (CR 608.2c): "If it doesn't, put a +1/+1 counter on it." after "draw a card if that creature has a +1/+1 counter on it" is the other case of that test, as "otherwise" is.
      const word = pattern(/(?:otherwise|if it doesn['’]t), /iu)(ctx, at);
      if (word.ok) {
        otherwise = true;
        at = word.pos;
      }
    }
    let leadingInstead = false;
    if (condition !== undefined) {
      const word = literal('instead ')(ctx, at);
      if (word.ok) {
        leadingInstead = true;
        at = word.pos;
      } else {
        // Finale of Glory (CR 608.2c): "If X is 10 or more, also create X 4/4 ..." says the instruction is done in addition to the sentences before it, which is what a
        // leading test with no "instead" does already: "also" adds nothing to the reading.
        const also = literal('also ')(ctx, at);
        if (also.ok) at = also.pos;
      }
    }
    let delayed: IrSentence['delayed'];
    if (options.delayed === true && !reflexive) {
      const lead = DELAYED_LEAD(ctx, at);
      if (lead.ok) {
        delayed = lead.value;
        at = lead.pos;
      }
    }
    const may: Parser<'you' | NonNullable<IrSentence['mayBy']> | null> =
      options.may === 'discard' && !reflexive
        ? optional(
            choice<'you' | NonNullable<IrSentence['mayBy']>>(
              map(
                (c, p) => {
                  const ahead = pattern(
                    // Issue 244 (Return to Dust): "you may exile up to one other target ..." after a test of how the spell was cast.
                    // Urge to Feed (CR 701.26a, 608.2d): "You may tap any number of untapped Vampire creatures you control. If you do, ...".
                    // Merciful Mandate (CR 724.2): "If it's a combat phase, you may end the combat phase."
                    // Jolted Awake (issue 114): "Then you may pay an amount of {E} equal to that card's mana value.", the offer of energy as a sentence of its own.
                    /(?=you may (?:sacrifice |discard |mill |shuffle\.|put it onto the battlefield|put (?:an? [+-]\d+\/[+-]\d+ counter|two [+-]\d+\/[+-]\d+ counters) on a creature(?: you control)?\.|exile up to one other target |pay an amount of \{E\} |tap (?:X|any number of) untapped |end the combat phase))/iu,
                  )(c, p);
                  return ahead.ok ? literal('you may ')(c, p) : ahead;
                },
                () => 'you' as const,
              ),
              // "Each player may discard their hand and draw five cards." (CR 608.2d, 101.4): the players of a spell are asked in turn order too (`playersMay`).
              EACH_PLAYER_MAY_DISCARD,
            ),
            null,
          )
        : // Issue 345 (Soulbright Flamekin, CR 608.2c): "If this is the third time this ability has resolved this turn, you may add ...": "you may" after a leading test only.
          // Dream Eater (CR 603.12): "When you do, you may return target ..." reads its "you may" after the lead of a reflexive ability too; the lowering of each reflexive reading
          // refuses the offer unless it is one it can run.
          options.may === true || (options.may === 'afterTest' && !reflexive)
          ? optional(
              choice<'you' | NonNullable<IrSentence['mayBy']>>(
                map(
                  (c, p) => {
                    // After a leading test only the offer of mana is read here; another "you may" is the clause's own (Conduit of Worlds: "you may cast that card").
                    // Demolition Field (CR 701.23, 608.2d): "You may search your library for a basic land card, ...", the second instruction of an activated ability, is the controller's choice at resolution.
                    const ahead =
                      options.may === 'afterTest'
                        ? pattern(
                            condition === undefined
                              ? // Temur Sabertooth (CR 608.2d): "You may return another creature you control to its owner's hand. If you do, ...".
                                // Heart-Shaped Herb (CR 608.2c, 701.21a): "You may sacrifice a creature. If you do, ...".
                                /(?=you may (?:search |return that card to the battlefield |return (?:an?|another) [^.]*? you control to its owner['’]s hand\.|sacrifice (?:an?|another) [^.]*?\.))/iu
                              : /(?=you may (?:add|search ))/iu,
                          )(c, p)
                        : undefined;
                    if (ahead !== undefined && !ahead.ok) return ahead;
                    // CR 305.2 (Way of the Paradox): "You may play an additional land this turn" is a permission the effect gives, not an offer made at resolution: the clause reads
                    // the whole of it (`effect.additional-land-this-turn`).
                    // CR 707.10c (Malicious Affliction): "you may copy ~ and may choose a new target for the copy" is one instruction of two choices, read whole
                    // by `effect.copy-this-spell`.
                    // Trench Gorger (CR 608.2d): "you may search ... exile them, then shuffle. If you do, ..." is one instruction (`effect.search-exile-set-pt`).
                    return pattern(
                      /you may (?!play (?:an|x) additional lands? this turn(?![\p{L}\p{N}])|copy ~ and may choose a new target for the copy|search your library for any number of [a-z]+ cards, exile them, then shuffle\. if you do, ~ has base power)/iu,
                    )(c, p);
                  },
                  () => 'you' as const,
                ),
                // An activated ability asks only a targeted player ("Target opponent may draw a card.", CR 602.2, 608.2d).
                options.may === 'afterTest' ? TARGET_PLAYER_MAY : PLAYER_MAY,
              ),
              null,
            )
          : () => ({ ok: true as const, value: null, pos: at });
    const prefix = may(ctx, at);
    if (!prefix.ok) return prefix;
    // " instead" belongs to a conditional sentence; without a condition it is left unread, and the
    // period that should follow the clauses is what fails.
    const insteadWord: Parser<boolean> =
      condition === undefined || leadingInstead
        ? (_ctx, p) => ({ ok: true, value: leadingInstead, pos: p })
        : map(optional(literal(' instead'), null), (word) => word !== null);
    const unless: Parser<IrCondition | null> =
      options.unless === true
        ? optional(UNLESS_PAYS, null)
        : options.unless === 'energy'
          ? optional(UNLESS_ENERGY, null)
          : options.unless === 'repeat'
            ? optional(UNLESS_REPEAT, null)
            : options.unless === 'repeatOrPays'
              ? optional(choice(UNLESS_REPEAT, UNLESS_PAYS), null)
              : (_ctx, p) => ({ ok: true, value: null, pos: p });
    const trailing: Parser<{ readonly condition: IrCondition; readonly instead: boolean } | null> =
      options.conditional && condition === undefined && !reflexive
        ? optional(TRAILING_IF, null)
        : (_ctx, p) => ({ ok: true, value: null, pos: p });
    const r = sequence(
      options.may === true || options.may === 'afterTest' ? CLAUSES_WITH_OFFER : CLAUSES,
      trailing,
      optional(WHERE_X, null),
      unless,
      insteadWord,
      SENTENCE_END,
    )(ctx, prefix.pos);
    if (!r.ok) return r;
    const [list, trailingIf, endWhere, unlessPays, instead] = r.value;
    const { joins } = list;
    const items = list.items.map((g) => g.clauses);
    // One definition of X in a sentence: in the middle (`CLAUSE_GROUP`) or at its end.
    const wheres = [
      ...list.items.flatMap((g) => (g.where === undefined ? [] : [g.where])),
      ...(endWhere === null ? [] : [endWhere]),
    ];
    if (wheres.length > 1) return fail(ctx, prefix.pos);
    const where = wheres[0] ?? null;
    // The test after the instruction is the sentence's own only when it is one instruction, and the sentence has no test before it.
    if (trailingIf !== null && (items.length !== 1 || (items[0]?.length ?? 0) !== 1)) {
      return fail(ctx, prefix.pos);
    }
    if (trailingIf !== null) condition = trailingIf.condition;
    // The cost stops one instruction; after several clauses "unless" would say which of them.
    if (unlessPays !== null && (items.length !== 1 || (items[0]?.length ?? 0) !== 1)) {
      return fail(ctx, prefix.pos);
    }
    const optionalClauses = prefix.value === 'you';
    // "..., then you may ...": the offer is the last group only (the "you may" covers what follows it, and nothing is read between two offers).
    // Bruna, Light of Alabaster (CR 608.2d): "you may attach to it any number of Auras on the battlefield and you may put onto the battlefield attached to it any number of Aura
    // cards ...": two offers, each a choice of none to all that its own instruction asks, so neither covers the other. Read only for those instructions.
    const twoAnyNumberOffers =
      optionalClauses &&
      items.length === 2 &&
      items.every((g) => g.every((c) => ANY_NUMBER_OFFER_VERBS.has(c.verb)));
    if (
      joins.some(
        (j, i) =>
          isOfferJoin(j) && (i !== joins.length - 1 || (optionalClauses && !twoAnyNumberOffers)),
      )
    ) {
      return fail(ctx, prefix.pos);
    }
    // "Each player may discard a card.", "Target opponent may have you draw three cards." (stage P52, D-210): the question is the sentence's, not each clause's.
    const mayBy = prefix.value === null || prefix.value === 'you' ? undefined : prefix.value;
    const clauses = items.flatMap((group, i) => {
      const join = joins[i];
      const offered = optionalClauses || (i > 0 && isOfferJoin(joins[i - 1]));
      const marked = (offered ? group.map((c) => ({ ...c, optional: true })) : group).map((c) =>
        unlessPays === null ? c : { ...c, condition: unlessPays },
      );
      if (join === undefined) return marked;
      // The join after a group connects its last clause to the next group.
      return marked.map((c, j) =>
        j === marked.length - 1 ? { ...c, connector: connectorOf(join) } : c,
      );
    });
    return {
      ok: true,
      value: {
        kind: 'sentence',
        clauses,
        ...(condition === undefined ? {} : { condition }),
        // Nissa's Pilgrimage (issue 895): "... search your library for up to three basic Forest cards instead of two." says its own "instead" (`effect.search-instead`).
        ...(instead ||
        trailingIf?.instead === true ||
        (condition !== undefined && clauses.length === 1 && clauses[0]?.verb === 'searchInstead')
          ? { instead: true }
          : {}),
        ...(otherwise ? { otherwise: true as const } : {}),
        ...(where === null ? {} : { where }),
        ...(reflexive &&
        afterDiscard === undefined &&
        !afterExile &&
        afterSacrifice === undefined &&
        !afterEnters &&
        afterReveal === undefined &&
        !afterDraw &&
        afterCounters === undefined
          ? {
              reflexive: true as const,
              ...(reflexiveThey ? { reflexiveBy: 'they' as const } : {}),
              ...(reflexiveSacrificed ? { reflexiveBy: 'sacrificedAura' as const } : {}),
            }
          : {}),
        ...(afterReveal === undefined ? {} : { afterReveal }),
        ...(afterDraw ? { afterDraw: true as const } : {}),
        ...(afterCounters === undefined ? {} : { afterCounters }),
        ...(afterExile ? { afterExile: true as const } : {}),
        ...(afterSacrifice === undefined ? {} : { afterSacrifice }),
        ...(afterEnters ? { afterEnters: true as const } : {}),
        ...(afterDiscard === undefined ? {} : { afterDiscard }),
        ...(delayed === undefined ? {} : { delayed }),
        ...(mayBy === undefined ? {} : { mayBy }),
        span: { start: pos, end: r.pos },
        rule: 'body.sentence',
      },
      pos: r.pos,
    };
  };
}

/** One sentence: clauses joined by "and" or "then", ending in a period. */
export const SENTENCE: Parser<IrSentence> = sentenceParser({ may: false, conditional: false });

/** A sentence of a spell: "If ~ was kicked, ..." and "... instead" are read. */
export const SPELL_SENTENCE: Parser<IrSentence> = sentenceParser({
  // Stage P56 (D-214): "You may discard a card. If you do, draw a card." (Improvised Act).
  may: 'discard',
  ifYouDo: true,
  conditional: true,
  // Stage P51 (D-209): "Then discard a card at random unless you pay {E}{E}." of a spell: the energy cost only, so that "Counter target spell unless
  // that player pays {3}" stays as it was.
  unless: 'energy',
  delayed: true,
  // D-525 (CR 706.3): the rows of a results table.
  dieRows: true,
  // Tip the Scales (CR 603.12): "Sacrifice a creature. When you do, ...": the lowering reads a reflexive ability only after an instruction it can tell was done.
  reflexive: true,
  // Yuna's Whistle: "When you reveal a creature card this way, put X +1/+1 counters on target creature you control, where X is the mana value of that card."
  afterReveal: true,
  // Explosion of Riches: "Whenever a card is drawn this way, ~ deals 5 damage to target opponent chosen at random from among your opponents."
  afterDraw: true,
  // Jailbreak: "When that permanent enters, return up to one target permanent card with equal or lesser mana value from your graveyard to the battlefield."
  afterEnters: true,
  // Fiery Encore: "Discard a card, then draw a card. When you discard a nonland card this way, ~ deals damage equal to that card's mana value to target creature or planeswalker."
  afterDiscard: true,
});

/**
 * A sentence of an activated ability's body (stage P32, D-147): the leading and trailing tests of a spell's sentence ("If it was a
 * creature card, ...", "... if creatures you control have total power 10 or greater"). The lowering of an activated ability reads
 * them as it reads any body (`lowerSentences`), and refuses them in a mana ability.
 */
export const ACTIVATED_SENTENCE: Parser<IrSentence> = sentenceParser({
  may: 'afterTest',
  conditional: true,
  // Tergrid's Lantern (CR 118.12a): "Target player loses 3 life unless they sacrifice ... or discard a card", with the repeat of Crooked Scales.
  unless: 'repeatOrPays',
  // D-525 (CR 706.3): the rows of a results table after a roll in the body of an activated ability (Wand of Wonder).
  dieRows: true,
  // Federation Fleet deck, group D (Seven of Nine, Tertiary Adjunct): "When you discard a nonland card this way, put two charge counters on up to one target artifact."
  afterDiscard: true,
  // Conduit of Worlds: "If you haven't cast a spell this turn, you may cast that card. If you do, you can't cast additional spells this turn." (CR 608.2c): the lowering
  // reads an "If you do" only after an instruction it can tell was done, and refuses it anywhere else.
  ifYouDo: true,
  // Yes Man, Personal Securitron (CR 603.12): "{T}: Target opponent gains control of ~. When they do, you draw two cards ...": the lowering reads a reflexive ability only after an
  // instruction it can tell was done, and refuses it anywhere else.
  reflexive: true,
  delayed: true,
});

/**
 * A sentence of a loyalty ability's body (stage P47, D-202): what the sentence of a triggered ability reads, the choices and follow-ups the
 * planeswalkers' abilities use ("You may sacrifice another permanent. If you do, you gain 1 life and draw a card.", CR 606.2). The other activated abilities
 * keep `ACTIVATED_SENTENCE`.
 */
export const LOYALTY_SENTENCE: Parser<IrSentence> = sentenceParser({
  may: true,
  conditional: true,
  unless: true,
  ifYouDo: true,
  reflexive: true,
  // Narset of the Ancient Way: "Draw a card, then you may discard a card. When you discard a nonland card this way, ~ deals damage equal to that card's mana value to target creature or planeswalker."
  afterDiscard: true,
  delayed: true,
});

/** A sentence of a triggered ability's body: "You may ..." and "If ~ was kicked, ..." are read. */
export const TRIGGER_SENTENCE: Parser<IrSentence> = sentenceParser({
  may: true,
  conditional: true,
  unless: true,
  ifYouDo: true,
  reflexive: true,
  // Summon: Kujata (chapter III): "Discard a card, then draw two cards. When you discard a card this way, ~ deals damage equal to that card's mana value to each opponent."
  afterDiscard: true,
  delayed: true,
  // Cait Sith, Fortune Teller: "When you exile a card this way, target creature you control gets +X/+0 until end of turn, where X is that card's mana value."
  afterExile: true,
  // Ravenous Rotbelly: "When you sacrifice one or more Zombies this way, each opponent sacrifices that many creatures of their choice."
  afterSacrifice: true,
  // Earthbender Ascension: "Put a quest counter on ~. When you do, if it has four or more quest counters on it, put a +1/+1 counter on target creature you control."
  afterCounters: true,
});
