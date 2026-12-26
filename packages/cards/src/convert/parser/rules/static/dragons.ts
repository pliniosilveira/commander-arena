/**
 * Static ability rules of stage P34 (D-151, D-152): what the engine's Dragons slice reads. Mana that does not empty as steps and phases end (CR
 * 500.5), casting spells from the top of the library (CR 601.3, 401.5) and what a permanent is while a condition holds ("~ is a Dragon with base
 * power and toughness 4/4, flying, and "{R}: ..."", CR 613.1d, 613.4b, 613.1f), which `static.conditional-prefix` reads as one of its statements.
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
  satisfy,
  sequence,
} from '../../combinators';
import type { IrFilter, IrNoun, IrStatic, IrStaticEffect } from '../../ir/types';
import { BASE_PT, CREATURE_TYPE_LIST } from '../effect/becomes';
import { KEYWORD_WORDS } from '../keyword/list';
import { readCreatureType } from '../noun/creature-types';
import {
  CARD_TYPES,
  comparisonSuffix,
  SUBTYPE_WORD,
  typeChoice,
  typeWords,
  withComparison,
} from '../noun/phrases';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule, family, quietly } from '../registry';
import type { StaticUnit } from './grants';
import { QUOTED_ABILITY, TOKEN_QUOTED_ABILITY } from './quoted';

const COLOR_LETTERS: Readonly<Record<string, string>> = {
  white: 'W',
  blue: 'U',
  black: 'B',
  red: 'R',
  green: 'G',
  colorless: 'C',
};

function youNoun(rule: string, pos: number): IrNoun {
  return {
    kind: 'noun',
    det: 'you',
    filter: { raw: 'You' },
    upTo: false,
    plural: false,
    other: false,
    span: { start: pos, end: pos + 3 },
    rule,
  };
}

/**
 * `static.unspent-mana`: "You don't lose unspent red mana as steps and phases end." (CR 500.5, 106.4: mana empties from a player's pool as each
 * step and phase ends; this ability keeps the mana of the color it names). One color word, or none for mana of every color.
 */
export const STATIC_UNSPENT_MANA = defineRule<IrStatic>({
  id: 'static.unspent-mana',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 500.5 (Beginning of Turn)',
    'CR 106.4 (Mana)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "You don't lose unspent red mana as steps and phases end.",
    'You don’t lose unspent green mana as steps and phases end.',
    "You don't lose unspent mana as steps and phases end.",
    "You don't lose unspent colorless mana as steps and phases end.",
  ],
  rejects: [
    "You don't lose unspent red mana as steps and phases end",
    "You don't lose unspent red mana as steps end.",
    "You don't lose unspent red and green mana as steps and phases end.",
    "You don't lose unspent red mana as phases end.",
    "You don't lose red mana as steps and phases end.",
    "You don't lose unspent red mana as steps and phases end and you gain 1 life.",
    "Each player doesn't lose unspent red mana as steps and phases end.",
    "You don't lose unspent red mana as steps and phases end until end of turn.",
    'You lose unspent red mana as steps and phases end.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you don['’]t lose unspent (?:(white|blue|black|red|green|colorless) )?mana as steps and phases end\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const word = (r.value[1] ?? '').toLowerCase();
    const colors = word === '' ? ['W', 'U', 'B', 'R', 'G', 'C'] : [COLOR_LETTERS[word] ?? ''];
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youNoun('static.unspent-mana', pos),
        effects: [{ kind: 'unspentManaStays', colors }],
        span: { start: pos, end: r.pos },
        rule: 'static.unspent-mana',
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.attack-only-nearest-chosen`: "Each player may attack only the nearest opponent in the last chosen direction and planeswalkers controlled by that opponent." (Mystic Barrier; CR 508.1a,
 * 604.1, 101.4): a rule for every player while the permanent is on the battlefield, read in the direction its own "choose left or right" last chose. "In the chosen direction"
 * (Pramikon, Sky Rampart) reads the same direction, chosen as it entered. The engine's static
 * `attackOnlyNearestChosen`. Not read: "until your next turn" (an effect, Teyo), another group of players, "may attack" without "only".
 */
export const STATIC_ATTACK_ONLY_NEAREST_CHOSEN = defineRule<IrStatic>({
  id: 'static.attack-only-nearest-chosen',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 508.1a (Declare Attackers Step)',
    'CR 604.1 (Handling Static Abilities)',
    'CR 101.4 (General)',
  ],
  examples: [
    'Each player may attack only the nearest opponent in the last chosen direction and planeswalkers controlled by that opponent.',
    // Pramikon, Sky Rampart: the direction chosen as it entered (`asEntersChoose` of `direction`), the same `chosen.direction`.
    'Each player may attack only the nearest opponent in the chosen direction and planeswalkers controlled by that opponent.',
  ],
  rejects: [
    'Each player may attack only the nearest opponent in the last chosen direction and planeswalkers controlled by that opponent',
    'Each player may attack only the nearest opponent in the last chosen direction.',
    'Each player may attack only the nearest opponent in the chosen direction.',
    'Each player may attack only the nearest opponent in the first chosen direction and planeswalkers controlled by that opponent.',
    'Each opponent may attack only the nearest opponent in the last chosen direction and planeswalkers controlled by that opponent.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /each player may attack only the nearest opponent in the (?:last )?chosen direction and planeswalkers controlled by that opponent\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youNoun('static.attack-only-nearest-chosen', pos),
        effects: [{ kind: 'attackOnlyNearestChosen' }],
        span: { start: pos, end: r.pos },
        rule: 'static.attack-only-nearest-chosen',
      },
      pos: r.pos,
    };
  },
});

const COUNT_WORDS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

/**
 * `static.surveil-look-additional`: "You may look at an additional two cards each time you surveil." (Enhanced Surveillance; CR 701.25a, 604.1: each surveil of the controller looks at that
 * many more cards). A number of one to six, written as a word; "one" takes the singular "card". Not read: a digit, another player, "scry", "whenever", a missing period, a second sentence.
 */
export const STATIC_SURVEIL_LOOK_ADDITIONAL = defineRule<IrStatic>({
  id: 'static.surveil-look-additional',
  family: 'static',
  leading: ['you'],
  cites: ['CR 701.25a (Surveil)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    'You may look at an additional two cards each time you surveil.',
    'You may look at an additional card each time you surveil.',
    'You may look at an additional three cards each time you surveil.',
  ],
  rejects: [
    'You may look at an additional two cards each time you surveil',
    'You may look at an additional 2 cards each time you surveil.',
    'You may look at an additional two cards each time you scry.',
    'You may look at an additional two cards each time an opponent surveils.',
    'You may look at an additional two cards whenever you surveil.',
    'You may look at an additional card each time you surveil. Draw a card.',
    'You may look at an additional two card each time you surveil.',
    'You may look at an additional one cards each time you surveil.',
    'You may look at two additional cards each time you surveil.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may look at an additional (?:(card)|(one|two|three|four|five|six) (cards)) each time you surveil\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const word = (r.value[2] ?? '').toLowerCase();
    // "an additional card" is one, and "one cards" is not English.
    if (word === 'one') return fail(ctx, pos);
    const count = word === '' ? 1 : (COUNT_WORDS[word] ?? 0);
    if (count < 1) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youNoun('static.surveil-look-additional', pos),
        effects: [{ kind: 'surveilLookAdditional', count }],
        span: { start: pos, end: r.pos },
        rule: 'static.surveil-look-additional',
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.extra-vote`: "While voting, you may vote an additional time." (Tivit, Seller of Secrets; CR 701.38d, 604.1): the controller of the permanent may cast one more vote in every vote
 * they take part in, which the engine reads from the ability of each permanent they control (several add up). Not read: a count other than one additional vote, "an opponent may", a
 * missing "While voting", another condition.
 */
export const STATIC_EXTRA_VOTE = defineRule<IrStatic>({
  id: 'static.extra-vote',
  family: 'static',
  leading: ['while'],
  cites: ['CR 701.38d (Vote)', 'CR 604.1 (Handling Static Abilities)'],
  examples: ['While voting, you may vote an additional time.'],
  rejects: [
    'While voting, you may vote an additional time',
    'While voting, you may vote two additional times.',
    'While voting, an opponent may vote an additional time.',
    'You may vote an additional time.',
    'While voting, you may vote an additional time. Draw a card.',
    'While voting, you may vote one additional time.',
    'While voting, you may vote an additional time each turn.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/while voting, you may vote an additional time\./iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youNoun('static.extra-vote', pos),
        effects: [{ kind: 'extraVote' }],
        span: { start: pos, end: r.pos },
        rule: 'static.extra-vote',
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.extra-villainous-choice`: "If an opponent would face a villainous choice, they face that choice an additional time." (The Valeyard; CR 701.55c, 604.1). Not read: another
 * player, another number of times, a condition.
 */
export const STATIC_EXTRA_VILLAINOUS_CHOICE = defineRule<IrStatic>({
  id: 'static.extra-villainous-choice',
  family: 'static',
  leading: ['if'],
  cites: ['CR 701.55c (Face a Villainous Choice)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    'If an opponent would face a villainous choice, they face that choice an additional time.',
  ],
  rejects: [
    'If an opponent would face a villainous choice, they face that choice an additional time',
    'If a player would face a villainous choice, they face that choice an additional time.',
    'If an opponent would face a villainous choice, they face that choice twice.',
    'If an opponent would face a villainous choice, they face that choice an additional time. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /if an opponent would face a villainous choice, they face that choice an additional time\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youNoun('static.extra-villainous-choice', pos),
        effects: [{ kind: 'extraVillainousChoice' }],
        span: { start: pos, end: r.pos },
        rule: 'static.extra-villainous-choice',
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.play-surveiled-graveyard`: "You may play lands and cast spells from among cards in your graveyard you've surveilled this turn. If you cast a spell this way, you pay life equal to its
 * mana value rather than paying its mana cost." (Eye of Duskmantle; CR 701.25a, 601.2a, 305.1, 118.9: the cards a surveil of the controller put into the graveyard this turn, played at the
 * timing of their types, the spells paid for with life). Both sentences, as the card prints them. Not read: another player's graveyard, another span than "this turn", only lands or only
 * spells, a payment other than life equal to the mana value, a missing second sentence.
 */
export const STATIC_PLAY_SURVEILED_GRAVEYARD = defineRule<IrStatic>({
  id: 'static.play-surveiled-graveyard',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 701.25a (Surveil)',
    'CR 601.2a (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 118.9 (Costs)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "You may play lands and cast spells from among cards in your graveyard you've surveilled this turn. If you cast a spell this way, you pay life equal to its mana value rather than paying its mana cost.",
    'You may play lands and cast spells from among cards in your graveyard you’ve surveilled this turn. If you cast a spell this way, you pay life equal to its mana value rather than paying its mana cost.',
  ],
  rejects: [
    "You may play lands and cast spells from among cards in your graveyard you've surveilled this turn.",
    "You may play lands and cast spells from among cards in your graveyard you've surveilled this turn. If you cast a spell this way, you pay life equal to its mana value rather than paying its mana cost. Draw a card.",
    "You may play lands from among cards in your graveyard you've surveilled this turn. If you cast a spell this way, you pay life equal to its mana value rather than paying its mana cost.",
    "You may play lands and cast spells from among cards in a graveyard you've surveilled this turn. If you cast a spell this way, you pay life equal to its mana value rather than paying its mana cost.",
    "You may play lands and cast spells from among cards in your graveyard you've surveilled. If you cast a spell this way, you pay life equal to its mana value rather than paying its mana cost.",
    "You may play lands and cast spells from among cards in your graveyard you've scried this turn. If you cast a spell this way, you pay life equal to its mana value rather than paying its mana cost.",
    "You may play lands and cast spells from among cards in your graveyard you've surveilled this turn. If you cast a spell this way, you pay twice its mana value in life rather than paying its mana cost.",
    "You may play lands and cast spells from among cards in your graveyard you've surveilled this turn. If you cast a spell this way, you pay life equal to its mana value.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may play lands and cast spells from among cards in your graveyard you['’]ve surveilled this turn\. if you cast a spell this way, you pay life equal to its mana value rather than paying its mana cost\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youNoun('static.play-surveiled-graveyard', pos),
        effects: [{ kind: 'playSurveiledFromGraveyard' }],
        span: { start: pos, end: r.pos },
        rule: 'static.play-surveiled-graveyard',
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.play-cards-from-graveyard-your-turn`: "During your turn, you may play cards from your graveyard." (Hades, Sorcerer of Eld; CR 601.2a, 305.1, 604.1: while it is the controller's
 * turn, any card of their graveyard is played at the timing of its type, a land as the turn's land play, paying all its costs). The engine's `playFromGraveyardYourTurn`. Not read: another
 * player's graveyard, "lands" or "spells" alone, another turn, a count, more text.
 */
export const STATIC_PLAY_CARDS_FROM_GRAVEYARD_YOUR_TURN = defineRule<IrStatic>({
  id: 'static.play-cards-from-graveyard-your-turn',
  family: 'static',
  leading: ['during'],
  cites: ['CR 601.2a (Casting Spells)', 'CR 305.1 (Lands)', 'CR 604.1 (Handling Static Abilities)'],
  examples: ['During your turn, you may play cards from your graveyard.'],
  rejects: [
    'During your turn, you may play cards from your graveyard',
    "During an opponent's turn, you may play cards from your graveyard.",
    'During your turn, you may play lands from your graveyard.',
    "During your turn, you may play cards from an opponent's graveyard.",
    'During your turn, you may play a card from your graveyard.',
    'During your turn, you may play cards from your graveyard. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/during your turn, you may play cards from your graveyard\./iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youNoun('static.play-cards-from-graveyard-your-turn', pos),
        effects: [{ kind: 'playFromGraveyardYourTurn' }],
        span: { start: pos, end: r.pos },
        rule: 'static.play-cards-from-graveyard-your-turn',
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.space-sculptor`: "Space sculptor" (Space Beleren, Unfinity), written `~ sculptor` once the first word of the card's name is read as the card: the ability that divides the
 * battlefield into the sectors alpha, beta and gamma. The engine's `spaceSculptor`. The reminder text is not part of the line. Not read: another word after it, a cost or a keyword.
 */
export const STATIC_SPACE_SCULPTOR = defineRule<IrStatic>({
  id: 'static.space-sculptor',
  family: 'static',
  leading: ['~'],
  cites: ['CR 604.1 (Handling Static Abilities)'],
  examples: ['~ sculptor'],
  rejects: ['~ sculptor.', '~ sculptor flying', '~ sculptors', '~ deals damage'],
  parse: (ctx, pos) => {
    const r = pattern(/~ sculptor(?![\p{L}\p{N}.])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youNoun('static.space-sculptor', pos),
        effects: [{ kind: 'spaceSculptor' }],
        span: { start: pos, end: r.pos },
        rule: 'static.space-sculptor',
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.play-library-graveyards`: "During each of your turns, you may play a land and cast a spell from among cards in graveyards that were put there from libraries this turn."
 * (Coram, the Undertaker; CR 601.2a, 305.1, 404.1, 400.7, 604.1: one land and one spell in the controller's own turn, from the graveyards of all players, the cards put there from a
 * library this turn). The sentence as the card prints it. Not read: "once during each of your turns", only lands or only spells, your graveyard alone, a discard instead of a library,
 * another span than "this turn".
 */
export const STATIC_PLAY_LIBRARY_GRAVEYARDS = defineRule<IrStatic>({
  id: 'static.play-library-graveyards',
  family: 'static',
  leading: ['during'],
  cites: [
    'CR 601.2a (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 404.1 (Graveyard)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'During each of your turns, you may play a land and cast a spell from among cards in graveyards that were put there from libraries this turn.',
  ],
  rejects: [
    'During each of your turns, you may play a land and cast a spell from among cards in graveyards that were put there from libraries this turn',
    'During each of your turns, you may play a land from among cards in graveyards that were put there from libraries this turn.',
    'During each of your turns, you may play a land and cast a spell from among cards in your graveyard that were put there from libraries this turn.',
    'During each of your turns, you may play a land and cast a spell from among cards in graveyards that were put there from your library this turn.',
    'During each of your turns, you may play a land and cast a spell from among cards in graveyards that were put there from libraries.',
    'Once during each of your turns, you may play a land and cast a spell from among cards in graveyards that were put there from libraries this turn.',
    'During each of your turns, you may play a land and cast a spell from among cards in graveyards that were put there from hands this turn.',
    'During each of your turns, you may play a land and cast a spell from among cards in graveyards that were put there from libraries this turn. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /during each of your turns, you may play a land and cast a spell from among cards in graveyards that were put there from libraries this turn\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youNoun('static.play-library-graveyards', pos),
        effects: [{ kind: 'playFromGraveyardsPutFromLibraries' }],
        span: { start: pos, end: r.pos },
        rule: 'static.play-library-graveyards',
      },
      pos: r.pos,
    };
  },
});

/** The kind of spell a cast-from-the-top permission names: card types, one creature type, or a choice of creature types. */
interface SpellKind {
  readonly types: string[];
  readonly subtypes: string[];
  readonly anyOfSubtypes?: readonly string[];
  /** "artifact spells and colorless spells" (Mystic Forge): the card types of a spell that is either of those or colorless. */
  readonly orColorless?: readonly string[];
  /** "instant and sorcery spells" (Melek, Izzet Paragon): a spell of either card type. */
  readonly anyOfTypes?: readonly string[];
  /** "noncreature spells" (Elsha of the Infinite): a spell that is not of the card type. */
  readonly notTypes?: readonly string[];
}

/**
 * `static.cast-from-top`: "You may cast creature spells with power 4 or greater from the top of your library. If you cast a creature spell this
 * way, it gains haste until end of turn." (CR 601.3, 401.5, 702.10: the player may cast the top card of their library when it is a spell of the
 * kind, at the timing of its type and for its ordinary cost). The kind is the card types and the comparisons of a card ("with power 4 or greater",
 * "with mana value 3 or less"); the second sentence is only said of creature spells. It does not let the player look at the card, which is the
 * ability "You may look at the top card of your library any time." by itself.
 */
export const STATIC_CAST_FROM_TOP = defineRule<IrStatic>({
  id: 'static.cast-from-top',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 601.3 (Casting Spells)',
    'CR 401.5 (Library)',
    'CR 702.10 (Haste)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'You may cast creature spells with power 4 or greater from the top of your library. If you cast a creature spell this way, it gains haste until end of turn.',
    'You may cast creature spells from the top of your library.',
    'You may cast artifact spells with mana value 3 or less from the top of your library.',
    'You may cast spells from the top of your library.',
    // Issue 144 (Conspicuous Snoop): a creature type.
    'You may cast Goblin spells from the top of your library.',
    // Nalia de'Arnise (CR 205.3m): spells with any of several creature types.
    'You may cast Cleric, Rogue, Warrior, and Wizard spells from the top of your library.',
    'You may cast Cleric and Rogue spells from the top of your library.',
    // Sliver Swarm deck, group C (Realmwalker): the creature type the permanent chose as it entered.
    'You may cast creature spells of the chosen type from the top of your library.',
    // Death Toll deck, group D (CR 601.2b, 118.8): an additional cost for each such spell.
    'You may cast spells from the top of your library by sacrificing a nonland permanent in addition to paying their other costs.',
    // Mystic Forge (CR 105.2c): a spell that is an artifact or colorless.
    'You may cast artifact spells and colorless spells from the top of your library.',
    // Galea, Kindler of Hope (CR 205.3): spells with either of two artifact or enchantment subtypes.
    'You may cast Aura and Equipment spells from the top of your library.',
    // Melek, Izzet Paragon (CR 205.2a): spells of either of two card types.
    'You may cast instant and sorcery spells from the top of your library.',
    'You may cast instant, sorcery, and creature spells from the top of your library.',
    // Elsha of the Infinite (CR 601.3b, 702.8a): a spell that is not a creature, cast at the timing of an instant when it is cast this way.
    'You may cast noncreature spells from the top of your library. If you cast a spell this way, you may cast it as though it had flash.',
    'You may cast noncreature spells from the top of your library.',
  ],
  rejects: [
    'You may cast noncreature spells from the top of your library. If you cast a spell this way, you may cast it as though it had flash',
    'You may cast noncreature spells from the top of your library. If you cast a spell this way, you may cast it as though it had haste.',
    'You may cast noncreature spells from the top of your library. If you cast a creature spell this way, it gains haste until end of turn.',
    'You may cast nongoblin spells from the top of your library.',
    'You may cast creature spells from the top of your library. If you cast a spell this way, you may cast it as though it had flash. Draw a card.',
    'You may cast noncreature spells from the top of your library by sacrificing a nonland permanent in addition to paying their other costs. If you cast a spell this way, you may cast it as though it had flash.',
    'You may cast instant or sorcery spells from the top of your library.',
    'You may cast instant and sorcery spells from the top of your library. If you cast a creature spell this way, it gains haste until end of turn.',
    'You may cast instant and sorcery from the top of your library.',
    'You may cast Aura and Equipment spells from the top of your library. If you cast a creature spell this way, it gains haste until end of turn.',
    'You may cast artifact spells and colorless spells with mana value 3 or less from the top of your library.',
    'You may cast artifact spells and colorless spells from the top of your library. If you cast a creature spell this way, it gains haste until end of turn.',
    'You may cast artifact spells and blue spells from the top of your library.',
    'You may cast spells from the top of your library by sacrificing a nonland permanent in addition to paying their other costs',
    'You may cast spells from the top of your library by sacrificing a creature in addition to paying their other costs.',
    'You may cast spells from the top of your library by sacrificing a nonland permanent.',
    'You may cast spells from the top of your library by sacrificing a nonland permanent instead of paying their mana costs.',
    'You may cast creature spells from the top of your library by sacrificing a nonland permanent in addition to paying their other costs. If you cast a creature spell this way, it gains haste until end of turn.',
    'You may cast spells from the top of your library by sacrificing two nonland permanents in addition to paying their other costs.',
    'You may cast creature spells from the top of your library',
    'You may cast creature spells from the top of your graveyard.',
    'You may cast creature spells from the top of an opponent’s library.',
    'You may cast creature spells with power 4 or greater from the top of your library. If you cast a creature spell this way, it gains flying until end of turn.',
    'You may cast artifact spells from the top of your library. If you cast a creature spell this way, it gains haste until end of turn.',
    'You may cast creature spells from the top of your library. If you cast a creature spell this way, it gains haste.',
    'You may cast creature spells from the top of your library and the bottom of your library.',
    'You may cast a creature spell from the top of your library.',
    'You may cast creature spells from the top of your library once each turn.',
    'You may play lands from the top of your library.',
    'You may cast creature spells from the top of your library. You may look at the top card of your library any time.',
    'You may cast creature cards from the top of your library.',
    'You may cast Goblins spells from the top of your library.',
    'You may cast Cleric, Rogue, Warrior, or Wizard spells from the top of your library.',
    'You may cast Cleric, Rogue, Goblins spells from the top of your library.',
    'You may cast Goblin from the top of your library.',
    'You may cast Goblin Warrior spells from the top of your library. If you cast a creature spell this way, it gains haste until end of turn.',
    'You may cast creature spells of the chosen color from the top of your library.',
    'You may cast creature spells of the chosen type from the top of your graveyard.',
    'You may cast creature spells of the chosen type of the chosen type from the top of your library.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.cast-from-top';
    const r = sequence(
      literal('you may cast '),
      optional(
        choice(
          // Elsha of the Infinite (CR 205.2a): "noncreature spells", a spell that is not of the card type.
          map(
            sequence(literal('non'), typeWords(CARD_TYPES, false), literal(' ')),
            ([, types]): SpellKind => ({ types: [], subtypes: [], notTypes: types }),
          ),
          // Melek, Izzet Paragon (CR 205.2a, 601.3): "instant and sorcery spells", a spell of either card type.
          map(
            sequence(typeChoice(CARD_TYPES, false, 'and'), literal(' ')),
            ([types]): SpellKind => ({ types: [], subtypes: [], anyOfTypes: types }),
          ),
          // Mystic Forge (CR 105.2c, 601.3): "artifact spells and colorless spells", a spell that is an artifact or has no color (either one).
          map(
            sequence(typeWords(CARD_TYPES, false), literal(' spells and colorless ')),
            ([types]): SpellKind => ({ types: [], subtypes: [], orColorless: types }),
          ),
          map(sequence(typeWords(CARD_TYPES, false), literal(' ')), ([types]) => ({
            types,
            subtypes: [] as string[],
          })),
          // Galea, Kindler of Hope (CR 205.3): "Aura and Equipment spells", a spell with either of those subtypes.
          map(literal('aura and equipment '), () => ({
            types: [] as string[],
            subtypes: [] as string[],
            anyOfSubtypes: ['Aura', 'Equipment'],
          })),
          // Nalia de'Arnise (CR 205.3m): "Cleric, Rogue, Warrior, and Wizard spells", a spell with any of two or more creature types.
          map(
            sequence(
              satisfy(typeChoice(SUBTYPE_WORD, true, 'and'), (list) =>
                list.every((w) => readCreatureType(w)?.plural === false),
              ),
              literal(' '),
            ),
            ([list]) => ({ types: [] as string[], subtypes: [] as string[], anyOfSubtypes: list }),
          ),
          // Issue 144 (Conspicuous Snoop): "Goblin spells", a creature type.
          map(
            sequence(
              satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
              literal(' '),
            ),
            ([w]) => ({ types: [] as string[], subtypes: [w.subtype] }),
          ),
        ),
        { types: [] as string[], subtypes: [] as string[] },
      ),
      literal('spells'),
      // Sliver Swarm deck, group C (Realmwalker): "creature spells of the chosen type", the creature type the permanent chose as it entered (CR 607.2d).
      optional(
        map(pattern(/ of the chosen type(?![\p{L}\p{N}])/iu), () => true),
        false,
      ),
      optional(
        map(comparisonSuffix(['power', 'toughness', 'manaValue']), (c) => c),
        undefined,
      ),
      pattern(
        / from the top of your library(?:\.| by sacrificing a nonland permanent in addition to paying their other costs\.)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, kind, , chosenType, compared, ended] = r.value;
    const { types, subtypes } = kind;
    const anyOfSubtypes = (kind as SpellKind).anyOfSubtypes;
    const orColorless = (kind as SpellKind).orColorless;
    const anyOfTypes = (kind as SpellKind).anyOfTypes;
    const notTypes = (kind as SpellKind).notTypes;
    const sacrifice = /by sacrificing/iu.test(ended[0] ?? '');
    // "artifact spells and colorless spells" names two kinds of spell; a word after it ("of the chosen type", "with mana value 3 or less") would say of which one.
    if (orColorless !== undefined && (chosenType || compared !== undefined || sacrifice)) {
      return fail(ctx, pos);
    }
    const base: IrFilter = {
      ...(types.length > 0 ? { types } : {}),
      ...(subtypes.length > 0 ? { subtypes } : {}),
      ...(anyOfSubtypes === undefined
        ? {}
        : { anyOf: anyOfSubtypes.map((w): IrFilter => ({ subtypes: [w], raw: w })) }),
      ...(anyOfTypes === undefined
        ? {}
        : { anyOf: anyOfTypes.map((t): IrFilter => ({ types: [t], raw: t })) }),
      ...(orColorless === undefined
        ? {}
        : {
            anyOf: [
              { types: [...orColorless], raw: orColorless.join(' ') },
              { colorless: true as const, raw: 'colorless' },
            ],
          }),
      ...(notTypes === undefined ? {} : { notTypes }),
      ...(chosenType ? { chosen: 'type' as const } : {}),
      raw: ctx.text.slice(pos, r.pos),
    };
    const spells = withComparison(base, compared);
    // "If you cast a creature spell this way, it gains haste until end of turn.": said of creature spells.
    const haste = pattern(
      / if you cast a creature spell this way, it gains haste until end of turn\./iu,
    )(ctx, r.pos);
    if (haste.ok && !types.includes('creature')) return fail(ctx, r.pos);
    // The sacrifice is said of "spells" in general, with nothing after it: a line that also gives haste is another ability.
    if (haste.ok && sacrifice) return fail(ctx, r.pos);
    // Galea, Kindler of Hope (CR 601.3, 603.2, 613.1f): "When you cast an Equipment spell this way, it gains \"When ~ enters, attach it to target creature you control.\"": a trigger of
    // the permanent about the spells cast with this permission, which gives the spell an enters trigger. Said of a permission with no haste rider and no sacrifice.
    const riderLead = pattern(/ when you cast an equipment spell this way, it gains /iu)(
      ctx,
      r.pos,
    );
    const rider = riderLead.ok ? TOKEN_QUOTED_ABILITY(ctx, riderLead.pos) : null;
    if (riderLead.ok && (haste.ok || sacrifice || rider === null || !rider.ok)) {
      return fail(ctx, r.pos);
    }
    // Elsha of the Infinite (CR 601.3b, 702.8a): "If you cast a spell this way, you may cast it as though it had flash.": the timing of an instant for the spells cast with this
    // permission. Said of a permission with no other rider and no sacrifice.
    const flash = pattern(
      / if you cast a spell this way, you may cast it as though it had flash\./iu,
    )(ctx, r.pos);
    if (flash.ok && sacrifice) return fail(ctx, r.pos);
    const end = flash.ok ? flash.pos : rider?.ok ? rider.pos : haste.ok ? haste.pos : r.pos;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youNoun(id, pos),
        effects: [
          {
            kind: 'castFromTop',
            spells,
            gainsHaste: haste.ok,
            ...(flash.ok ? { asThoughFlash: true as const } : {}),
            ...(rider?.ok ? { onCast: { subtype: 'Equipment', quoted: rider.value } } : {}),
            ...(sacrifice ? { sacrifice: { notTypes: ['land'], raw: 'a nonland permanent' } } : {}),
          },
        ],
        span: { start: pos, end },
        rule: id,
      },
      pos: end,
    };
  },
});

/**
 * What `~` is while a condition holds: "~ is a Dragon with base power and toughness 4/4, flying, and "{R}: Dragons you control get +1/+0 until end
 * of turn."" (CR 613.1d, 613.4b, 613.1f). Creature types that replace its own (the card types stay), base power and toughness, keywords, and an
 * ability in quotes, each its own effect of the statement, as the layers apply them. A unit of `static.conditional-prefix`.
 */
export const SELF_BECOMES_UNIT: Parser<StaticUnit> = (ctx, pos) => {
  const self = quiet(family<IrNoun>('noun', { only: ['noun.self'] }))(ctx, pos);
  if (!self.ok) return self;
  const is = sequence(
    pattern(/ is an? /iu),
    CREATURE_TYPE_LIST,
    optional(
      map(sequence(literal(' with '), BASE_PT('static.conditional-prefix')), ([, pt]) => pt),
      null,
    ),
  )(ctx, self.pos);
  if (!is.ok) return is;
  const [, subtypes, basePt] = is.value;
  const effects: IrStaticEffect[] = [{ kind: 'replaceTypes', cardTypes: [], subtypes }];
  if (basePt !== null) {
    effects.push({ kind: 'basePt', power: basePt.power, toughness: basePt.toughness });
  }
  let at = is.pos;
  const keywords = sequence(literal(', '), KEYWORD_WORDS)(ctx, at);
  if (keywords.ok) {
    for (const keyword of keywords.value[1]) effects.push({ kind: 'grantKeyword', keyword });
    at = keywords.pos;
  }
  const quoted = sequence(choice(literal(', and '), literal(' and ')), QUOTED_ABILITY)(ctx, at);
  if (quoted.ok) {
    effects.push(...quoted.value[1]);
    at = quoted.pos;
  }
  // A statement that is nothing but a creature type and numbers is `static.attached-becomes`'s way of speaking; here at least one thing more
  // than the type is said, or the keywords and the ability.
  if (basePt === null && !keywords.ok && !quoted.ok) return fail(ctx, pos);
  return { ok: true, value: { noun: self.value, effects }, pos: at };
};

export const DRAGON_STATIC_RULES = [
  STATIC_UNSPENT_MANA,
  STATIC_ATTACK_ONLY_NEAREST_CHOSEN,
  STATIC_SURVEIL_LOOK_ADDITIONAL,
  STATIC_EXTRA_VOTE,
  STATIC_EXTRA_VILLAINOUS_CHOICE,
  STATIC_SPACE_SCULPTOR,
  STATIC_PLAY_SURVEILED_GRAVEYARD,
  STATIC_PLAY_CARDS_FROM_GRAVEYARD_YOUR_TURN,
  STATIC_PLAY_LIBRARY_GRAVEYARDS,
  STATIC_CAST_FROM_TOP,
].map(quietly);
