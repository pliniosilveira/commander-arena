/**
 * The segmenter (D-063, proposal 3.4): one normalized ability line in, its skeleton out. The
 * skeleton says where the slots are (trigger, costs, body sentences, modes) and knows no
 * vocabulary: it looks only at punctuation and a handful of structural words (`When`,
 * `Whenever`, `At`, `Choose`, a colon after a cost, `~ enters`). Each slot's span is then handed
 * to the phrase rules of the right family. A modal text ("Choose one —" and its bullet lines, which
 * `splitAbilities` keeps in one line) is `modal`, or the body of a triggered or activated ability
 * (`modalHeader` and `modes`, no sentences; stage P19). A line it cannot place is `other`: the caller
 * tries the keyword family and, by the kind of face, the static or spell reading. A Saga's chapter
 * line ("I, II — ...", numerals and an em dash) is a triggered ability whose trigger is the numerals.
 *
 * Clause splitting inside a sentence ("A, then B") is left to the effect family: a join is a
 * split only where an effect rule reads the words after it, which cannot mis-split silently
 * (proposal section 8, first risk).
 */
import type { Span } from './ir/types';
import { REVEAL_HAND_CHOOSE_SOURCE } from './reveal-hand-filters';
import { CHAPTER_PREFIX } from './roman';
import { THE_SAME_IS_TRUE_SENTENCE } from './rules/keyword/same-is-true';
import { ASSIMILATE_TRIPLE_JOINS } from './segment-assimilate';
import { AURA_TOKENS_EACH_PAIR_JOINS } from './segment-aura-tokens';
import {
  CHOOSE_TARGET_REDIRECT_DIES_SPELL,
  CHOOSE_TARGET_REDIRECT_DIES_TRIPLE_JOINS,
} from './segment-avengers-statics';
import { CAST_ELSEWHERE_PAIR_JOINS, CAST_ELSEWHERE_QUAD_JOINS } from './segment-cast-elsewhere';
import { CLASH_PAIR_JOINS, REPEAT_BY_OPPONENT_PAIR_JOINS } from './segment-clash';
import { COUNTER_BLITZ_C_JOINS } from './segment-counter-blitz-c';
import {
  COUNTER_BLITZ_E_SEARCH_JOIN,
  SEARCH_PUT_IF_NAMED_OTHERWISE_HAND_JOIN,
  SEARCH_PUT_IF_TYPE_OTHERWISE_HAND_JOIN,
  SEARCH_PUT_OTHERWISE_HAND_JOIN,
} from './segment-counter-blitz-e';
import {
  CHOOSE_ANOTHER_ARTIFACT_CREATURE,
  CHOOSE_LAND_YOU_CONTROL,
  CHOOSE_TARGET_CREATURE,
  THEN_SEARCH_SAME_NAME_AS_CHOSEN_LAND,
  WHEN_THAT_CREATURE_DIES_RETURN,
  WHEN_THAT_CREATURE_DIES_RETURN_TAPPED,
} from './segment-counter-group-a';
import { DAMAGE_MULTIPLIER_SPELL } from './segment-damage-multiplier';
import { SEARCH_BECOME_COPY_TRIPLE_JOINS, SPARE_ONE_DESTROY_REST_JOIN } from './segment-draconic-d';
import { ENTROPIC_PAIR_JOINS } from './segment-entropic';
import {
  EXILE_INSTEAD_RETURN_PAIR_JOINS,
  EXILE_INSTEAD_RETURN_SPELL,
} from './segment-exile-instead-return';
import { EXILE_UNTIL_COUNT_PAIR_JOINS } from './segment-exile-until-count';
import { EXTRA_TURN_PAIR_JOINS } from './segment-extra-turn';
import { FACELESS_MENACE_PAIR_JOINS, GILDED_DRAKE_SENTENCES } from './segment-faceless-menace';
import { FLICKER_WITH_AURAS_TRIPLE_JOINS } from './segment-flickerform';
import { FORETELL_PAIR_JOINS, FORETELL_TRIPLE_JOINS } from './segment-foretell';
import { KEYWORD_CARDS_PAIR_JOINS } from './segment-keyword-cards';
import { REVEAL_CHOOSE_KEYWORD_TRIPLE_JOINS } from './segment-keyword-choose';
import { KEYWORD_COUNTERS_TRIPLE_JOINS } from './segment-keyword-counters';
import { KEYWORD_GAIN_PAIR_JOINS } from './segment-keyword-gain';
import { LOOK_PAY_LIFE_TRIPLE_JOINS, LOOK_PUT_COUNTERS_QUAD_JOINS } from './segment-look-pay-life';
import { REVEAL_OPPONENTS_CHOOSE_TRIPLE_JOINS } from './segment-opponents-choose';
import { PAY_IF_ATTACHED_TRIPLE_JOINS } from './segment-pay-if-attached';
import {
  PEACE_OFFERING_PAIR_JOINS,
  PEACE_OFFERING_QUAD_JOINS,
  PEACE_OFFERING_TRIPLE_JOINS,
} from './segment-peace-offering';
import { POWER_HUNGRY_PAIR_JOINS } from './segment-power-hungry';
import {
  CHOOSE_REDIRECT_DAMAGE_SPELL,
  PREVENT_REFLECT_PAIR_JOINS,
  PREVENT_REFLECT_TRIPLE_JOINS,
} from './segment-prevent-reflect';
import { RADIANCE_JOINS } from './segment-radiance';
import { REPEAT_UNLESS_PAIR_JOINS } from './segment-repeat-unless';
import {
  REVEAL_UNTIL_PAIR_JOINS,
  REVEAL_UNTIL_QUAD_JOINS,
  REVEAL_UNTIL_TRIPLE_JOINS,
} from './segment-reveal-until';
import { BARGAIN_CAST_PAIR_JOINS } from './segment-search-bargain';
import { SEARCH_INSTEAD_TRIPLE_JOINS } from './segment-search-instead';
import { SEARCH_OPPONENT_PAIR_JOINS } from './segment-search-opponent';
import { SEARCH_PUT_BOTH_PAIR_JOINS } from './segment-search-put-both';
import { SEARCH_COUNTED_SPLIT_TRIPLE_JOINS, SEARCH_SPLIT_REST_JOIN } from './segment-search-rest';
import { SEARCH_SET_PT_PAIR_JOINS } from './segment-search-set-pt';
import { SEARCH_TOP_PAIR_JOINS } from './segment-search-top';
import { SECRET_NUMBERS_PAIR_JOINS } from './segment-secret-numbers';
import { SEIZE_CONTROL_PAIR_JOINS } from './segment-seize-control';
import {
  SUSPEND_GRANT_PAIR_JOINS,
  SUSPEND_GRANT_QUAD_JOINS,
  SUSPEND_GRANT_TRIPLE_JOINS,
} from './segment-suspend-grant';
import { UNDEAD_UNLEASHED_F_JOINS } from './segment-undead-unleashed-f';
import { UNTAP_ANIMATE_PAIR_JOINS } from './segment-untap-animate';
import { VILLAINOUS_PAIR_JOINS } from './segment-villainous';

export type FaceKind = 'spell' | 'permanent';

export type Head = 'triggered' | 'activated' | 'modal' | 'replacement' | 'other';

export interface AbilitySkeleton {
  readonly text: string;
  readonly head: Head;
  /** What the face is: an instant or sorcery, or a permanent. Decides what `other` means. */
  readonly face: FaceKind;
  /** triggered: the When/Whenever/At word. */
  readonly triggerWord?: Span;
  /** triggered: the trigger condition, up to the first comma outside quotes. */
  readonly trigger?: Span;
  /** triggered: "if ..." right after the trigger (CR 603.4, an intervening if). */
  readonly interveningIf?: Span;
  /**
   * triggered, `~ escapes with "Whenever ..."` (Skyway Robber, CR 702.138c): the ability is one the permanent has only if it escaped, which the lowering reads as the ability's
   * intervening "if it escaped".
   */
  readonly escapesWith?: true;
  /**
   * triggered, a Saga's chapter line (CR 714.2): "I — ...", "I, II — ...". The trigger is the
   * numeral list and there is no trigger word; the sentences are what follows the em dash.
   */
  readonly chapter?: true;
  /** activated: each cost, split on commas outside quotes and braces. */
  readonly costs: readonly Span[];
  /** activated, "Boast — {cost}: ..." (CR 702.142a): the keyword adds "Activate only if this creature attacked this turn and only once each turn". */
  readonly boast?: true;
  /** activated, "Forecast — {cost}, Reveal this card from your hand: ..." (CR 702.57a): a forecast ability, activated from the hand only during the upkeep, once each turn. */
  readonly forecast?: true;
  /** activated: trailing "Activate only ..." sentences. */
  readonly restrictions: readonly Span[];
  /** triggered, activated, other: the sentences of the body, each with its period. */
  readonly sentences: readonly Span[];
  /** modal: the "Choose one —" header and one span per bullet. */
  readonly modalHeader?: Span;
  readonly modes: readonly Span[];
  /**
   * triggered: "..., you may pay {1}. When you do, choose one —" and its bullets (D-511, CR 603.12, 700.2b): the `sentences` are those before "When you do," and these
   * are the header of the reflexive ability's modal text and one span per bullet.
   */
  readonly reflexiveModalHeader?: Span;
  readonly reflexiveModes?: readonly Span[];
  /** replacement: the whole statement. */
  readonly whole: Span;
  /**
   * "• Khans — At the beginning of your upkeep, ..." (stage P34, D-152, CR 607.2d): the name of the option of an "As ~ enters, choose
   * Khans or Dragons" that this ability belongs to. The skeleton is that of the text after the name; its spans are in the whole line.
   */
  readonly option?: string;
}

const TRIGGER_WORD = /^(?:when|whenever|at)\s/i;
/** "Whenever one or more Mutants, Ninjas, and/or Turtles you control ..." (Heroes in a Half Shell): the commas of the list of creature types belong to the trigger's event, so the body starts after it. */
const TRIGGER_TYPE_LIST =
  /^whenever one or more [\p{Lu}][\p{L}-]*s(?:, [\p{Lu}][\p{L}-]*s)*,? and\/or [\p{Lu}][\p{L}-]*s you control /iu;
/**
 * "You may exert ~ as it attacks. When you do, ..." (CR 701.43d, 607.2h, 603.12; Glorybringer): the optional cost of attacking and the ability linked to it, in one
 * paragraph. It is read as a triggered ability whose trigger is the first sentence (`trigger.exerted`) and whose body follows "When you do,".
 */
const EXERT_LEAD =
  /^(?:if (?:~|this creature) hasn['’]t been exerted this turn, )?you may exert (?:~|this creature|it) as it attacks\. when you do, /i;
/** "When you next cast an instant or sorcery spell this turn, " (D-336) and "When you cast your next instant or sorcery spell this turn, " (Twinferno): the lead of a sentence that creates a delayed triggered ability. */
const DELAYED_CAST_LEAD =
  /^when you (?:next cast an? (?:[^,.]+ )?spell|cast your next (?:[^,.]+ )?spell|next cast an instant spell, cast a sorcery spell, or activate a loyalty ability) this turn, /i;
/** "Whenever one or more creatures you control deal combat damage to one or more players this turn, " (Forth Eorlingas!, CR 603.7): the lead of a spell's sentence that creates a delayed triggered ability for the turn. */
const DELAYED_COMBAT_BATCH_LEAD =
  /^whenever one or more creatures you control deal combat damage to one or more players this turn, /i;
/** "Whenever a nontoken creature an opponent controls enters this turn, " (Theoretical Duplication, CR 603.7): the lead of a spell's sentence that creates a delayed triggered ability for the turn. */
const DELAYED_ENTERS_LEAD = /^whenever an? [^,.]+ enters this turn, /i;
/** "Whenever you gain life this turn, " (Vizkopa Guildmage, CR 603.7): the lead of a spell's sentence that creates a delayed triggered ability for the turn. */
const DELAYED_LIFE_GAIN_LEAD = /^whenever you gain life this turn, /i;
/** "Whenever a creature you control attacks this turn, " (Indulge, CR 603.7, 508.1): the lead of a spell's sentence that creates a delayed triggered ability for the turn. */
const DELAYED_ATTACKS_LEAD = /^whenever an? [^,.]+ attacks this turn, /i;
/** "At the beginning of the next main phase this turn, " (Vivien's Stampede, CR 603.7, 603.7a): the lead of a spell's sentence that creates a delayed triggered ability for the turn. */
const DELAYED_MAIN_LEAD = /^at the beginning of the next main phase this turn, /i;
/** "At the beginning of your next upkeep, pay {3}{U}{U}. If you don't, you lose the game." (Pact of Negation, CR 603.7, 118.12a): the lines of a spell that create a delayed triggered ability. */
const DELAYED_UPKEEP_PAY_LEAD =
  /^at the beginning of your next upkeep, pay (?:\{[^}]+\})+\. if you don['’]t, you lose the game\.$/i;
/** A line that starts a modal spell or ability: "Choose one —", "Choose one. If you control ...". */
/** "Tiered" (D-433, CR 702.183a) is the lead line of a modal text whose modes have costs, as "Choose one —" is of the others. */
const MODAL_HEADER =
  /^(?:choose\b|tiered(?:\n|$)|spree(?:\n|$)|you may choose two\. each mode must target a different player\.(?:\n|$))/i;
const REPLACEMENT_ENTERS = /^(?:as )?~ enters\b/i;
/** "As ~ becomes attached to a creature, choose a color." (Sanctuary Blade, CR 701.3): a choice of the Equipment as an effect attaches it. */
const REPLACEMENT_BECOMES_ATTACHED = /^as ~ becomes attached to\b/i;
/** "As ~ is turned face up, put five +1/+1 counters on it." (CR 701.40b, 708.8; Hooded Hydra): a replacement effect of the permanent as it is turned face up. */
const REPLACEMENT_TURNED_UP = /^as ~ is turned face up,/i;
/** "As ~ transforms into ~, it becomes a copy of a creature card exiled with it, except ..." (Ludevic, Necrogenius, CR 701.27, 712.18): the replacement effect of a permanent as it transforms. */
const REPLACEMENT_TRANSFORMS = /^as ~ transforms into\b/i;
/** "You may have ~ enter as a copy of any creature on the battlefield, except ..." (issue 104, CR 614.12): the replacement effect of a permanent that enters as a copy, said without "As". */
const REPLACEMENT_ENTER_AS_COPY = /^you may have ~ enter (?:tapped )?as a copy of\b/i;
/** "You may have ~ enter tapped. If you do, you get two rad counters." (Mariposa Military Base, CR 614.1d, 122.1i): the optional enters-tapped replacement effect of the permanent, with its consequence. */
const REPLACEMENT_MAY_ENTER_TAPPED =
  /^you may have ~ enter (?:the battlefield )?tapped\. if you do,/i;
/** "~ escapes with two +1/+1 counters on it." (D-482, CR 702.138c): the replacement effect of a permanent that escaped. */
const REPLACEMENT_ESCAPES = /^~ escapes with\b/i;
/** `~ escapes with "Whenever ~ deals combat damage to a player, ...."` (Skyway Robber, CR 702.138c): a triggered ability in quotes, the whole text. */
const ESCAPES_WITH_TRIGGERED = /^~ escapes with "((?:whenever|when|at) [^"]+\.)"$/iu;
/** "Umbra armor" (CR 702.89a, D-417): the keyword line of an Aura, which is a replacement effect of the permanent it enchants. */
const REPLACEMENT_UMBRA_ARMOR = /^umbra armor$/i;
/** "If ~ was kicked, it enters with ...": a conditional replacement of the permanent itself. */
const REPLACEMENT_IF_ENTERS = /^if [^,]+, (?:~|it) enters\b/i;
const COST_WORDS =
  /^(?:sacrifice|discard|pay|remove|exile|tap|reveal this card from your hand|reveal the player you chose)\b/i;
/** "Put a -1/-1 counter on ~: Untap ~." (Devoted Druid, CR 118.3, 122.1): counters put on the permanent are a cost with no symbol before it. */
const COST_PUT_COUNTERS_WORDS = /^put (?:an? |\w+ )[^:,]* counters? on ~$/i;
/** "Return a land you control to its owner's hand: ..." (Trench Behemoth, CR 118.3): returning permanents you control as the whole cost, with no symbol before it (`cost.return-to-hand`). */
const COST_RETURN_WORDS =
  /^return (?:~|(?:an?|\w+) [^:,.]*? you control) to (?:its owner['\u2019]s hand|their (?:owner['\u2019]s hand|owners['\u2019] hands))$/iu;
/** "Roll a d8: ..." (CR 602.2b, 706.1): a die rolled as the cost of an activated ability, with no symbol before it (`cost.roll-die`). */
const COST_ROLL_DIE_WORDS = /^roll a d\d+$/i;
/** "Unattach ~: ..." (Sunforger, CR 701.3d, 118.3): the Aura or Equipment unattached as the cost of an activated ability, with no symbol before it (`cost.unattach-this`). */
const COST_UNATTACH_WORDS = /^unattach ~$/i;
/**
 * The loyalty symbol that starts a loyalty ability (CR 606.2, 606.4, 606.5; stage P47, D-202): "+1", "−2" (U+2212, which Oracle text writes; a hyphen-minus and an
 * en dash too), "0", "−X", each with or without the square brackets of the rules text. The colon follows at once.
 */
const LOYALTY_PREFIX = /^\[?(?:[+]\d+|[\u2212\u2013-](?:\d+|X)|0)\]?\s*:/;
/**
 * "{2}, Sacrifice ~: You may cast target instant or sorcery card from your graveyard this turn. If that spell would be put into your graveyard, exile it instead." (D-359,
 * Vohar, Vodalian Desecrator): an activated ability, or a spell, whose permission carries the rider, read before the replacement test below, which "would ... instead" would take.
 */
const ACTIVATED_MAY_CAST_RIDER =
  /^(?:[^:.]+: )?you may cast target [^.,]* cards? from your graveyard (?:this turn|until end of turn)\. if that spell would be put into your graveyard, exile it instead\./i;
/**
 * "You may cast target instant or sorcery card from an opponent's graveyard without paying its mana cost. If that spell would be put into their graveyard, exile it instead." (Arcane Heist,
 * CR 614.1a): a spell whose permission carries the rider, read before the replacement test below, which "would ... instead" would take.
 */
const OPPONENT_GRAVEYARD_CAST_RIDER =
  /^you may cast target [^.,]* cards? from an opponent['’]s graveyard without paying its mana cost\. if that spell would be put into their graveyard, exile it instead\.$/i;

/**
 * "{1}{R}{W}, {T}, Sacrifice a Spirit: Choose target card exiled with ~. You may cast that card this turn without paying its mana cost. If that spell would be put into a graveyard, put it on
 * the bottom of its owner's library instead." (Lorehold group 2, issue 86, Quintorius, Loremaster): an activated ability whose last sentence is the rider of the permission the second gives,
 * read before the replacement test below, which "would ... instead" would take.
 */
const ACTIVATED_CAST_EXILED_RIDER =
  /^[^:.]+: choose target card exiled with ~\. you may cast that card this turn without paying its mana cost\. if that spell would be put into a graveyard, put it on the bottom of its owner['’]s library instead\./i;

/**
 * "{2}{B}{B}, {T}: Return target creature card from your graveyard to the battlefield. It gains haste. Exile it at the beginning of the next end step. If it would leave the battlefield,
 * exile it instead of putting it anywhere else. Activate only as a sorcery." (Gisa deck, group 4, D-459, Whip of Erebos): an activated ability whose last sentence says a replacement
 * effect of the permanent its first sentence put onto the battlefield; read before the replacement test below, which "would ... instead" would take.
 */
const LEAVE_EXILE_RIDER =
  /\. (?:if (?:it|that creature) would leave the battlefield, exile it instead of putting it anywhere else\.|it gains "if ~ would leave the battlefield, exile it instead of putting it anywhere else\."(?:$|\s))/i;

/**
 * "Put target creature card from a graveyard onto the battlefield under your control with a corpse counter on it. You take the initiative. If that creature would leave the
 * battlefield, exile it instead of putting it anywhere else." (From the Catacombs, CR 614.1a): a spell whose first sentence puts a card onto the battlefield and whose last says a
 * replacement effect of the permanent it put there, read before the replacement test below, which "would ... instead" would take.
 */
const SPELL_LEAVE_EXILE_RIDER =
  /^put [^.:]+ onto the battlefield[^.:]*\. (?:[^.:]+\. )*if (?:it|that creature) would leave the battlefield, exile it instead of putting it anywhere else\.$/i;

/** "... play lands and cast spells from your graveyard. If a card would be put into your graveyard from anywhere this turn, exile that card instead." (Magus of the Will). */
const TURN_EXILE_OWN_CARDS =
  /(?:^|\. )if a card would be put into your graveyard from anywhere this turn, exile that card instead\.$/i;

/** "choose an instant or sorcery card in your graveyard. You may cast it this turn. If that spell would be put into your graveyard, exile it instead." (Mission Briefing): the permission with its rider. */
const CHOSEN_CAST_RIDER =
  /(?:^|, then )choose an? [^.:]+ card in your graveyard\. you may cast it this turn\. if that spell would be put into your graveyard, exile it instead\./i;

/**
 * "Once during each of your turns, you may cast an instant or sorcery spell from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead." (Kess,
 * Dissident Mage, CR 601.2a, 614.1a): the rider belongs to the permission the first sentence gives (`static.graveyard-play-once-each-turn`), not to a replacement effect of the permanent.
 * The same rider after "You may cast instant and sorcery spells from your graveyard." (the emblem of Jaya Ballard, `static.graveyard-play-unlimited`).
 */
const GRAVEYARD_PLAY_RIDER =
  /^(?:once during each of your turns, you may cast [^.,:]+ spell|you may cast instant and sorcery spells) from your graveyard\. if a spell cast this way would be put into your graveyard, exile it instead\.$/i;

function isOpenQuote(c: string): boolean {
  return c === '"' || c === '“';
}

/**
 * Whether the comma at `at` is inside the name of a card that "named" introduces (D-278, CR 201.2): the text since the last " named " has no other comma, and what follows
 * the comma is "the", "of" or a capital letter, as the second part of a legendary name is ("Bruna, the Fading Light", "Mishra, Claimed by Gix"), never the verb of the
 * next clause.
 */
function insideNamedCard(text: string, at: number, start: number): boolean {
  const named = text.lastIndexOf(' named ', at);
  if (named < start) return false;
  if (text.slice(named + 7, at).includes(', ')) return false;
  return /^, (?:the |of |[A-Z])/u.test(text.slice(at, at + 6));
}

const EVENT_WORD =
  '(?:enters(?: the battlefield)?|dies|attacks|blocks|becomes (?:tapped|untapped|blocked|the target of a spell))';

/**
 * Whether the comma at `at` separates two events of a trigger's list ("attacks, blocks, or becomes the target of a spell"): an event ends right before it and an event (after an
 * optional "or") follows it. The next comma, the one that ends the list, is followed by the effect. A trigger of one event or of "A or B" has no such comma.
 */
function insideEventList(text: string, at: number): boolean {
  // River Song: "an opponent scries, surveils, or searches their library".
  if (
    /\bopponent scries(?:, surveils)?$/iu.test(text.slice(Math.max(0, at - 40), at)) &&
    /^, (?:surveils|or searches)(?![\p{L}\p{N}])/iu.test(text.slice(at, at + 30))
  ) {
    return true;
  }
  return (
    new RegExp(`${EVENT_WORD}$`, 'iu').test(text.slice(Math.max(0, at - 40), at)) &&
    new RegExp(`^, (?:or )?${EVENT_WORD}(?![\\p{L}\\p{N}])`, 'iu').test(text.slice(at, at + 60))
  );
}

/**
 * Whether the comma at `at` separates two events of the list of one opponent ("Whenever an opponent attacks you with two or more creatures, draws their second card each turn, or casts
 * their second spell each turn, you draw a card"; Trouble in Pairs, CR 603.2c): an event of the sentence's opponent ends right before it and "draws" or "casts" with an ordinal follows.
 * The comma that ends the list is followed by the effect.
 */
function insideOpponentEventList(text: string, at: number): boolean {
  return /\ban opponent attacks you with [^,]{0,40}$/iu.test(
    text.slice(Math.max(0, at - 60), at),
  ) ||
    /\ban opponent attacks you with [^,]{0,40}, draws their \w+ card each turn$/iu.test(
      text.slice(Math.max(0, at - 120), at),
    )
    ? /^, (?:or )?(?:draws their \w+ card|casts their \w+ spell) each turn(?![\p{L}\p{N}])/iu.test(
        text.slice(at, at + 60),
      )
    : false;
}

/** The words that end a clause of a trigger that lists whole clauses ("another creature dies, or a creature card leaves your graveyard"; CR 603.2c). */
const GRAVEYARD_EVENT_END =
  '(?:dies|leaves your graveyard|is put into a graveyard from anywhere other than the battlefield)';

/**
 * Whether the comma at `at` separates two clauses of a trigger of graveyard events ("Whenever another creature dies, or a creature card leaves your graveyard, ..."): a clause ends
 * right before it and another clause that ends with one of those events follows it. The comma that ends the list is followed by the effect.
 */
function insideGraveyardEventList(text: string, at: number): boolean {
  return (
    new RegExp(`${GRAVEYARD_EVENT_END}$`, 'iu').test(text.slice(Math.max(0, at - 90), at)) &&
    new RegExp(
      `^, (?:or )?(?:an?|another) [^,]{0,60}? ${GRAVEYARD_EVENT_END}(?![\\p{L}\\p{N}])`,
      'iu',
    ).test(text.slice(at, at + 160))
  );
}

/**
 * Whether the comma at `at` separates two types of a list of spells in the trigger ("Whenever you cast an Aura, Equipment, or Vehicle spell, draw a card"; D-644; "your first instant, sorcery, or Villain spell each turn", Lady Loki): the words before it are
 * the start of the list after "cast" or "casts", and the words after it end the list with "spell". The comma after "spell" is the one that ends the trigger.
 */
function insideSpellTypeList(text: string, at: number): boolean {
  return (
    /(?:cast|casts) (?:an? |your first |their first )[A-Za-z-]+(?:, [A-Za-z-]+)*$/u.test(
      text.slice(Math.max(0, at - 70), at),
    ) &&
    /^, (?:[A-Za-z-]+, )*(?:or )?[A-Za-z-]+ spells?(?![\p{L}\p{N}])/u.test(text.slice(at, at + 80))
  );
}

/**
 * Whether the comma at `at` separates two numbers of a list of mana values in the trigger ("Whenever you cast a creature spell with mana value 4, 5, or 6, ..."; Kozilek's Unsealing,
 * CR 202.3): a number follows "with mana value" (and the numbers so far), and the list goes on with numbers and ends with "or <number>". The comma after the last number ends the trigger.
 */
function insideManaValueList(text: string, at: number): boolean {
  return (
    /with mana value \d+(?:, \d+)*$/u.test(text.slice(Math.max(0, at - 40), at)) &&
    /^, (?:\d+, )*or \d+(?![\p{L}\p{N}])/u.test(text.slice(at, at + 30))
  );
}

/**
 * Whether the comma at `at` is inside "with mana value, power, or toughness equal to" (Talion, the Kindly Lord; CR 202.3, 208.1): the list of the statistics a spell is compared by.
 */
function insideStatList(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - 40), at);
  const after = text.slice(at, at + 40);
  return (
    (/with mana value$/u.test(before) && /^, power, or toughness equal to /u.test(after)) ||
    (/with mana value, power$/u.test(before) && /^, or toughness equal to /u.test(after))
  );
}

/**
 * Whether the comma at `at` separates two excluded card types of the card a discard names ("Whenever you discard a noncreature, nonland card, draw a card."; Bone Miser, CR 701.9a,
 * 205.2): the words before it are the discard and the first "non" word, and a second "non" word and "card" or "cards" follow it. The comma after "card" ends the trigger condition.
 */
function insideDiscardedNonList(text: string, at: number): boolean {
  return (
    /\bdiscards? (?:an? |one or more )non[a-z]+$/iu.test(text.slice(Math.max(0, at - 60), at)) &&
    /^, non[a-z]+ cards?(?![\p{L}\p{N}])/iu.test(text.slice(at, at + 40))
  );
}

/**
 * Whether the comma at `at` separates two creature types in the subject of a trigger ("Whenever a Hamster, Mouse, Rat, or Squirrel you control enters, ..."; CR 205.3m, 603.2): the
 * words before it are "Whenever a" and the types so far, and the words after it go on with types and end the list with "or <Type>". The comma after the event ends the condition.
 */
function insideSubjectTypeList(text: string, at: number): boolean {
  const TYPE = "\\p{Lu}[\\p{L}'’-]*";
  return (
    // The Great Goblin (CR 122.6): "Whenever you put one or more counters on a Goblin, Orc, or Army you control, ...": the same list, as what the counters are put on.
    new RegExp(
      `(?:[Ww]henever|[Ww]hen) (?:you put one or more (?:\\S+ )?counters on )?(?:an?|another) ${TYPE}(?:, ${TYPE})*$`,
      'u',
    ).test(text.slice(Math.max(0, at - 120), at)) &&
    new RegExp(`^, (?:${TYPE}, )*or ${TYPE}(?![\\p{L}\\p{N}'’-])`, 'u').test(
      text.slice(at, at + 80),
    )
  );
}

const ABILITY_KIND = '(?:artifact|creature|land|enchantment|planeswalker)';

/**
 * Whether the comma at `at` belongs to the trigger condition "an opponent activates an ability of an artifact, creature, or land on the battlefield, if it isn't a mana ability" (Harsh Mentor, CR 602.2,
 * 603.4): a comma between the kinds of permanent, or the one before the intervening "if it isn't a mana ability". The comma after "mana ability" is the one that ends the trigger.
 */
function insideActivationKindList(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - 110), at);
  const after = text.slice(at, at + 90);
  const head = new RegExp(
    `activates? an ability of an? ${ABILITY_KIND}(?:, ${ABILITY_KIND})*$`,
    'iu',
  );
  const tail = new RegExp(
    `^, (?:${ABILITY_KIND}, )*(?:or )?${ABILITY_KIND} on the battlefield, if it`,
    'iu',
  );
  const ifClause = /activates? an ability of an? [a-z, ]+ on the battlefield$/iu;
  // Battlemage's Bracers (CR 602.2, 603.4, 301.5a): "an ability of equipped creature is activated, if it isn't a mana ability, ...": the comma before the intervening "if".
  const attachedIf = /an ability of (?:equipped|enchanted) creature is activated$/iu;
  // Rings of Brighthearth (CR 602.2, 605.1a): "you activate an ability, if it isn't a mana ability, ...": the comma before the intervening "if".
  const plainIf = /you activate an ability$/iu;
  return (
    (plainIf.test(before) && /^, if it (?:isn['’]t|is not) a mana ability,/iu.test(after)) ||
    (head.test(before) && tail.test(after)) ||
    (ifClause.test(before) && /^, if it (?:isn['’]t|is not) a mana ability,/iu.test(after)) ||
    (attachedIf.test(before) && /^, if it (?:isn['’]t|is not) a mana ability,/iu.test(after))
  );
}

/** Offsets of `, ` (comma and space) that are outside quotes and braces. */
function topLevelCommas(text: string, start: number, end: number): number[] {
  const out: number[] = [];
  let quote = false;
  let brace = 0;
  for (let i = start; i < end; i++) {
    const c = text.charAt(i);
    if (isOpenQuote(c) || c === '”') quote = !quote;
    else if (c === '{') brace++;
    else if (c === '}') brace--;
    else if (
      c === ',' &&
      !quote &&
      brace === 0 &&
      text.charAt(i + 1) === ' ' &&
      // Stage P68 (D-230): "a nontoken, non-Angel creature": a comma between two modifiers of a noun, not the end of a trigger condition.
      !(
        text.slice(i - 8, i).toLowerCase() === 'nontoken' && /^, non-/i.test(text.slice(i, i + 6))
      ) &&
      // CR 205.2, 701.9a (Surly Badgersaur): "Whenever you discard a noncreature, nonland card, ...": the comma between the two kinds left out is not the end of the trigger condition.
      !(
        /discards? an? non[a-z]+$/iu.test(text.slice(Math.max(0, i - 40), i)) &&
        /^, non[a-z]+ card(?!s)/iu.test(text.slice(i, i + 20))
      ) &&
      // D-448 (CR 603.2c): "Whenever ~ attacks, blocks, or becomes the target of a spell, ...": a comma between the events of a list is not the end of the trigger condition.
      !insideEventList(text, i) &&
      !insideOpponentEventList(text, i) &&
      !insideGraveyardEventList(text, i) &&
      // D-644: "Whenever you cast an Aura, Equipment, or Vehicle spell, ...": a comma between the types of a list of spells is not the end of the trigger condition.
      !insideSpellTypeList(text, i) &&
      // Kozilek's Unsealing (CR 202.3): "with mana value 4, 5, or 6, ...": a comma between the numbers of the list.
      !insideManaValueList(text, i) &&
      // Talion: "with mana value, power, or toughness equal to the chosen number".
      !insideStatList(text, i) &&
      // CR 205.3m: "Whenever a Hamster, Mouse, Rat, or Squirrel you control enters, ...": a comma between the creature types of the subject.
      !insideSubjectTypeList(text, i) &&
      // Bone Miser (CR 701.9a): "Whenever you discard a noncreature, nonland card, ...": a comma between the excluded types of the card.
      !insideDiscardedNonList(text, i) &&
      // Harsh Mentor (CR 602.2, 603.4): "an ability of an artifact, creature, or land on the battlefield, if it isn't a mana ability, ...": the commas of the condition are not its end.
      !insideActivationKindList(text, i) &&
      // D-278 (CR 201.2): the name of a card may hold a comma ("a creature named Bruna, the Fading Light"): a comma inside the name after "named" is not the end of the clause.
      !insideNamedCard(text, i, start)
    ) {
      out.push(i);
    }
  }
  return out;
}

function trimmed(text: string, start: number, end: number): Span {
  let s = start;
  let e = end;
  while (s < e && /\s/.test(text.charAt(s))) s++;
  while (e > s && /\s/.test(text.charAt(e - 1))) e--;
  return { start: s, end: e };
}

/**
 * The sentence that only says what the player may do with the copy that the sentence before it makes (CR 707.10c,
 * stage P27): it is read with that sentence (`effect.copy-spell`), never alone.
 */
const NEW_TARGETS_SENTENCE = /^you may choose new targets for the copy\.$/i;
/** "You may choose a new target for the copy." (Ancestral Communion, CR 707.10c): the singular sentence, joined only to "copy ~." (`effect.copy-spell`). */
const NEW_TARGET_ONE_SENTENCE = /^you may choose a new target for the copy\.$/i;
const COPY_SELF_END = /(?:^|, )copy ~\.$/i;
/**
 * "You may choose new targets for the copies." (D-337, CR 707.10c): the same sentence for a clause that makes several copies, "copy it for each time you've cast your
 * commander from the command zone this game"; joined only to a sentence that says it (`effect.copy-spell-for-each`).
 */
const NEW_TARGETS_COPIES_SENTENCE = /^you may choose new targets for the copies\.$/i;
const COPY_FOR_EACH =
  /(?:^|, )copy (?:it|that spell) for each (?:time|kind of counter among|other instant and sorcery spell) [^.]*\.$/i;
/** "Copy target instant or sorcery spell an opponent controls twice." (issue 81, Venser, Fervent Forger): its permission to choose new targets for the copies is the next sentence. */
const COPY_TWICE =
  /(?:^|, )(?:copy target [^.]* an opponent controls|copy target instant or sorcery spell|copy target (?:activated or )?triggered ability you control|copy ~) twice\.$/i;
/** Jaya's Phoenix's sibling cards (issue 132): "... copy that ability." and "... copy that spell or ability twice." take the sentence about the new targets of the copies. */
const COPY_ABILITY_COPIES =
  /(?:^|, )(?:until end of turn, whenever you activate an ability of a planeswalker of that type, copy that ability|when you next cast an instant spell, cast a sorcery spell, or activate a loyalty ability this turn, copy that spell or ability twice)\.$/i;
/** Ulalek, Fused Atrocity (CR 707.10c): "copy all spells you control, then copy all other activated and triggered abilities you control." takes the sentence about the copies' new targets. */
const COPY_ALL_ON_STACK =
  /(?:^|, )copy all spells you control, then copy all other activated and triggered abilities you control\.$/i;
/**
 * Increasing Vengeance (CR 601.2a, 707.10): "If this spell was cast from a graveyard, copy that spell twice instead." says how many copies the sentence before it makes of its target
 * spell, so the two are read as one (`effect.copy-spell`), and that one takes the sentence about the new targets of the copies.
 */
const COPY_TWICE_IF_GRAVEYARD_SENTENCE =
  /^if ~ was cast from a graveyard, copy that spell twice instead\.$/i;
const COPY_TARGET_SPELL_YOU_CONTROL_END = /(?:^|, )copy target [^.]* spell you control\.$/i;
/**
 * Tomb of Horrors Adventurer (CR 608.2c, 707.10): "If you've completed a dungeon, copy that spell twice instead." after "copy it." or a copy of a target spell, the same with a condition of the
 * game; `effect.copy-spell` decides which conditions it reads.
 */
const COPY_TWICE_IF_CONDITION_SENTENCE = /^if [^,.]+, copy that spell twice instead\.$/i;
const COPY_ONE_SPELL_END = /(?:^|, )copy (?:it|that spell|target [^.]* spell)\.$/i;
const COPY_TWICE_INSTEAD_END = /\. if [^,.]+, copy that spell twice instead\.$/i;
/** Display of Power (CR 707.10c): "Copy any number of target instant and/or sorcery spells." takes the sentence about the new targets of the copies. */
const COPY_ANY_NUMBER_SPELLS =
  /(?:^|, )copy any number of target instant and\/or sorcery spells\.$/i;

/**
 * "Copy that spell for each other creature you control that the spell could target. Each copy targets a different one of those creatures." (Feather group 3, D-438, CR 707.10e): the
 * second sentence only says where the copies of the first aim, so the two are read as one (`effect.copy-spell-each`). Joined only to a sentence that says it, for "you" and for "that player".
 */
const COPY_EACH_SENTENCE = /^each copy targets a different one of those creatures\.$/i;
const COPY_FOR_EACH_OTHER =
  /(?:^|, )(?:copy that spell|that player copies that spell) for each other creature (?:you|they) control that the spell could target\.$/i;
/**
 * "Exile that card instead of putting it into your graveyard as it resolves. If you do, return it to your hand at the beginning of the next end step." (Feather group 3, D-439, CR 614.1a,
 * 603.7): "if you do" is about the exile of the sentence before it, so the two are read as one (`effect.exile-on-resolve`).
 */
const RETURN_EXILED_SENTENCE =
  /^if you do, return it to your hand at the beginning of the next end step\.$/i;
const EXILE_ON_RESOLVE =
  /(?:^|, )exile that card instead of putting it into your graveyard as it resolves\.$/i;
/**
 * "At the beginning of your upkeep, you may exile ~. If you do, return it to the battlefield under its owner's control." (Estrid's Invocation, CR 400.7j, 110.2): "if you do" is about the
 * exile of the sentence before it, and "it" is the permanent it exiled, so the two are read as one flicker (`effect.flicker-if-you-do`).
 */
const RETURN_BACK_SENTENCE =
  /^if you do, return (?:it|that card) to the battlefield(?: tapped)? under (?:its owner['’]s|your) control\.$/i;
const EXILE_ONE_END = /(?:^|, )(?:you may )?exile (?:~|target [^.,]*)\.$/i;
/** Long River Lurker (CR 603.7c, 400.7j): "Whenever that creature deals combat damage this turn, you may exile it. If you do, return it ...": one delayed flicker (`effect.delayed-combat-flicker`). */
const DELAYED_EXILE_IT_END =
  /(?:^|\. )whenever that creature deals combat damage this turn, you may exile it\.$/i;
/**
 * "For each opponent, tap up to one untapped creature you control. When you do, gain control of target creature that player controls with power less than or equal to the tapped
 * creature's power for as long as you control ~." (Nihiloor, CR 603.12): "that player" and "the tapped creature" of the reflexive ability are those of each choice of the sentence
 * before it, so the two are read as one (`effect.tap-for-each-opponent`).
 */
const STEAL_WHEN_YOU_DO_SENTENCE =
  /^when you do, gain control of target creature that player controls with power less than or equal to the tapped creature['’]s power for as long as you control ~\.$/i;
const TAP_FOR_EACH_OPPONENT =
  /(?:^|, )for each opponent, tap up to one untapped creature you control\.$/i;

/**
 * "Exile it and the top six cards of your library in a face-down pile. If you do, shuffle that pile and put it back on top of your library." (Triumph of Saint Katherine, CR 406.3, 701.24):
 * "that pile" is the pile of the sentence before it, so the two are read as one (`effect.exile-pile-shuffle-back`).
 */
const SHUFFLE_PILE_SENTENCE =
  /^if you do, shuffle that pile and put it back on top of your library\.$/i;
const EXILE_PILE_END =
  /(?:^|, )exile it and the top [a-z0-9]+ cards of your library in a face-down pile\.$/i;

/**
 * "You may have that player return target permanent card from their graveyard to their hand. If you do, that player chooses a permanent card in your graveyard, then you put it onto the
 * battlefield under your control." (Neyam Shai Murad, CR 608.2c, 608.2d): "that player" and "it" of the second sentence are those of the first, so the two are read as one
 * (`effect.may-have-player-return-then-chosen-put`).
 */
const CHOSEN_PUT_SENTENCE =
  /^if you do, that player chooses a permanent card in your graveyard, then you put it onto the battlefield under your control\.$/i;
const PLAYER_RETURN_END =
  /(?:^|, )(?:you may )?have that player return target permanent card from their graveyard to their hand\.$/i;

/**
 * "Copy that spell if it targets a permanent or player, and you may choose new targets for the copy. If you don't copy a spell this way, draw a card." (Shiko and Narset, Unified, CR 608.2c): the
 * second sentence is the "otherwise" of the condition of the first, so the two are read as one (`effect.copy-spell`).
 */
const NOT_COPIED_SENTENCE = /^if you don['’]t copy a spell this way, draw a card\.$/i;
const COPY_IF_TARGETS =
  /(?:^|, )copy that spell if it targets a permanent or player(?:,? and you may choose new targets for the copy)?\.$/i;

/**
 * "..., create a 1/1 red Soldier creature token with haste, then copy that spell. The copy targets that token." (Frontline Heroism, issue 144, CR 707.10e): the second sentence only says what
 * the copy of the first targets, so the two are read as one (`effect.copy-spell`). Joined only to a sentence that ends in the copy of the spell of the trigger.
 */
const COPY_TARGETS_TOKEN_SENTENCE = /^the copy targets that token\.$/i;
const EXILE_ANY_NUMBER_FROM_HAND_FACE_DOWN =
  /exile any number of cards from your hand face down\.$/i;
const PUT_THAT_MANY_FROM_TOP_INTO_HAND =
  /put that many cards from the top of your library into your hand\.$/i;
const LOOK_AT_EXILED_PUT_ON_TOP =
  /^then look at the exiled cards and put them on top of your library in any order\.$/i;

const SEARCH_DIFFERENT_NAMES =
  /^search your library for up to \w+ cards with different names and reveal them\.$/i;
const OPPONENT_CHOOSES_OF_THOSE = /^target opponent chooses \w+ of those cards\.$/i;
const PUT_CHOSEN_INTO_GRAVEYARD =
  /^put the chosen cards into your graveyard and the rest into your hand\.$/i;
const THEN_SHUFFLE = /^then shuffle\.$/i;
/** Intuition (CR 701.23d): the search, the opponent's pick and the two destinations (`effect.search-opponent-picks-to-hand`). */
const SEARCH_AND_REVEAL_COUNTED = /^search your library for \w+ cards and reveal them\.$/i;
const OPPONENT_CHOOSES_ONE = /^target opponent chooses one\.$/i;
const PUT_THAT_CARD_HAND_REST_GRAVEYARD =
  /^put that card into your hand and the rest into your graveyard\.$/i;

const SECRET_NUMBERS_SENTENCE =
  /^each player secretly chooses a number 0 or greater, then all players reveal those numbers simultaneously and determine the highest and lowest numbers revealed this way\.$/i;
const DAMAGE_TO_CHOSE_HIGHEST =
  /^~ deals damage equal to the highest number to each player who chose that number\.$/i;
const NOT_LOWEST_DISCARDS =
  /^each player who didn['’]t choose the lowest number discards their hand, then draws \w+ cards\.$/i;

/** "Round up each time." (Saw in Half, CR 107.1a): the rounding of the halves the copy exception before it says, so it stays with that sentence. */
const ROUND_UP_SENTENCE = /^round up each time\.$/i;
const ROUND_DOWN_SENTENCE = /^round down each time\.$/i;
const HALF_COPY_END = /their toughness is half that creature['’]s toughness\.$/i;
/** Peer into the Abyss (CR 107.1a): the rounding sentence after "... draws cards equal to half ... and loses half their life." covers both halves. */
const HALF_PLAYER_END = /and loses half their life\.$/i;
/**
 * "Whenever you cast a spell from exile, copy it. You may choose new targets for the copy. If it's a permanent spell, the copy gains haste and \"At the beginning of the end step, sacrifice this
 * permanent.\"" (Nalfeshnee, CR 707.10f): the third sentence says what the token a copy of a permanent spell becomes has, so it is read with the copy (`effect.copy-spell`).
 */
const COPY_GAINS_SENTENCE = /^if it['’]s a permanent spell, the copy gains haste and ["“].*["”]$/i;
/**
 * "Whenever you cast an instant or sorcery spell with a single target, you may copy it. If you do, those spells gain wither. You may choose new targets for the copy." (Spinerock Tyrant, CR 707.10,
 * 613.1f): the second sentence says what the spell and its copy gain, so it is read with the copy (`effect.copy-spell`).
 */
const COPY_BOTH_GAIN_SENTENCE = /^if you do, those spells gain [^."“”]*\.$/i;
const COPY_BOTH_GAIN_BEFORE = /(?:^|, )(?:you may )?copy (?:that spell|it)\.$/i;
/**
 * "Copy target creature spell you control. The copy gains haste and \"At the beginning of the end step, sacrifice this token.\"" (Choreographed Sparks, CR 707.10f): the second sentence says what
 * the token the copy of the creature spell becomes has, so it is read with the copy (`effect.copy-spell`).
 */
const TARGET_COPY_GAINS_SENTENCE = /^the copy gains haste and ["“].*["”]$/i;
const COPY_TARGET_CREATURE_END = /(?:^|, )copy target creature spell you control\.$/i;
const COPY_WITH_NEW_TARGETS_END =
  /(?:^|, )copy (?:that spell|it)\.(?: you may choose new targets for the copy\.)?$/i;
const COPY_THAT_SPELL_END = /(?:^|, )(?:then )?copy (?:that spell|it)\.$/i;

/**
 * "You may cast it this turn, and mana of any type can be spent to cast that spell. If that spell would be put into a graveyard, exile it instead." (Dire Fleet Daredevil, CR 614.1a): the second
 * sentence is a rider of the permission the first gives, so the two are read as one (`effect.may-cast-any-type`).
 */
const EXILE_INSTEAD_SENTENCE = /^if that spell would be put into a graveyard, exile it instead\.$/i;
const MAY_CAST_ANY_TYPE_END =
  /(?:^|, )(?:you may )?cast (?:it|that card) this turn, and mana of any type can be spent to cast that spell\.$/i;

/**
 * "Target land you control becomes a 3/3 Elemental creature with haste until end of turn. It's still a land." (Llanowar Loamspeaker, CR 205.1b, issue 110): the second sentence says
 * the types are added to, so the two are read as one (`effect.becomes-creature-with-keywords`).
 */
const STILL_A_TYPE_SENTENCE = /^it['’]s still an? (?:artifact|enchantment|land)\.$/i;
const BECOMES_CREATURE_WITH_END =
  /\bbecomes an? (?:\d+|X)\/(?:\d+|X) [^.]* creature with [^.]* until (?:end of turn(?:, where X is [^.]*)?|your next turn)\.$/i;
/** "... becomes an X/X Elemental creature with trample and haste until end of turn, where X is the number of enchantments you control." (Destiny Spinner): the same, with X defined after the duration. */
const BECOMES_CREATURE_WHERE_X_END =
  /\bbecomes an X\/X [^.]* creature with [^.]* until end of turn, where X is [^.]*\.$/i;
/** "That land becomes a 0/0 Elemental creature with haste. It's still a land." (Waker of the Wilds, CR 205.1b): no duration; the second sentence goes with the first (`effect.that-land-becomes-creature-for-good`). */
const THAT_LAND_BECOMES_CREATURE_END =
  /^that land becomes an? \d+\/\d+ [^.]* creature with [^.]*\.$/i;

/**
 * "You may choose new targets for target instant or sorcery spell. Then copy that spell. You may choose new targets for the copy." (Wild Ricochet, CR 115.7d, 707.10c): the second sentence
 * goes with the first, the third (the sentence about the copy's new targets) then joins as always; `effect.retarget-then-copy-spell` reads the three.
 */
const THEN_COPY_THAT_SPELL_SENTENCE = /^then copy that spell\.$/i;
/** "Copy that card. You may cast the copy without paying its mana cost." (Wildfire Devils, CR 707.12, 608.2g): the second sentence is the other half of the copy instruction (`effect.copy-that-card-and-cast`). */
const MAY_CAST_THE_COPY_SENTENCE = /^you may cast the copy without paying its mana cost\.$/i;
const COPY_THAT_CARD_END = /(?:^|, )copy that card\.$/i;
const RETARGET_TARGET_SPELL_END = /^you may choose new targets for target [^.]* spell\.$/i;

/** Whether `text` at `span` is a sentence about the new targets that goes with the sentence `before` it (stage P27, D-337). */
function newTargetsOf(text: string, before: Span | undefined, span: Span): boolean {
  if (before === undefined) return false;
  const said = text.slice(span.start, span.end);
  const beforeText = text.slice(before.start, before.end);
  if (THEN_COPY_THAT_SPELL_SENTENCE.test(said)) return RETARGET_TARGET_SPELL_END.test(beforeText);
  if (MAY_CAST_THE_COPY_SENTENCE.test(said)) return COPY_THAT_CARD_END.test(beforeText);
  if (EXILE_INSTEAD_SENTENCE.test(said)) return MAY_CAST_ANY_TYPE_END.test(beforeText);
  if (COPY_EACH_SENTENCE.test(said)) return COPY_FOR_EACH_OTHER.test(beforeText);
  if (RETURN_EXILED_SENTENCE.test(said)) return EXILE_ON_RESOLVE.test(beforeText);
  if (RETURN_BACK_SENTENCE.test(said)) {
    return EXILE_ONE_END.test(beforeText) || DELAYED_EXILE_IT_END.test(beforeText);
  }
  if (STEAL_WHEN_YOU_DO_SENTENCE.test(said)) return TAP_FOR_EACH_OPPONENT.test(beforeText);
  if (SHUFFLE_PILE_SENTENCE.test(said)) return EXILE_PILE_END.test(beforeText);
  if (CHOSEN_PUT_SENTENCE.test(said)) return PLAYER_RETURN_END.test(beforeText);
  if (NOT_COPIED_SENTENCE.test(said)) return COPY_IF_TARGETS.test(beforeText);
  if (COPY_TARGETS_TOKEN_SENTENCE.test(said)) return COPY_THAT_SPELL_END.test(beforeText);
  if (COPY_BOTH_GAIN_SENTENCE.test(said)) return COPY_BOTH_GAIN_BEFORE.test(beforeText);
  if (TARGET_COPY_GAINS_SENTENCE.test(said)) return COPY_TARGET_CREATURE_END.test(beforeText);
  if (COPY_GAINS_SENTENCE.test(said)) return COPY_WITH_NEW_TARGETS_END.test(beforeText);
  if (ROUND_UP_SENTENCE.test(said) || ROUND_DOWN_SENTENCE.test(said)) {
    return (
      HALF_PLAYER_END.test(beforeText) ||
      (ROUND_UP_SENTENCE.test(said) && HALF_COPY_END.test(beforeText))
    );
  }
  if (STILL_A_TYPE_SENTENCE.test(said))
    return (
      BECOMES_CREATURE_WITH_END.test(beforeText) ||
      BECOMES_CREATURE_WHERE_X_END.test(beforeText) ||
      THAT_LAND_BECOMES_CREATURE_END.test(beforeText)
    );
  if (COPY_TWICE_IF_GRAVEYARD_SENTENCE.test(said)) {
    return COPY_TARGET_SPELL_YOU_CONTROL_END.test(beforeText);
  }
  if (COPY_TWICE_IF_CONDITION_SENTENCE.test(said)) return COPY_ONE_SPELL_END.test(beforeText);
  if (NEW_TARGETS_SENTENCE.test(said)) return true;
  if (NEW_TARGET_ONE_SENTENCE.test(said)) return COPY_SELF_END.test(beforeText);
  return (
    NEW_TARGETS_COPIES_SENTENCE.test(said) &&
    (COPY_FOR_EACH.test(text.slice(before.start, before.end)) ||
      COPY_TWICE.test(text.slice(before.start, before.end)) ||
      COPY_ABILITY_COPIES.test(text.slice(before.start, before.end)) ||
      COPY_ALL_ON_STACK.test(text.slice(before.start, before.end)) ||
      COPY_ANY_NUMBER_SPELLS.test(text.slice(before.start, before.end)) ||
      COPY_TWICE_INSTEAD_END.test(text.slice(before.start, before.end)))
  );
}

/**
 * "Look at the top six cards of your library. You may reveal an artifact card from among them and put it into your hand. Put the rest on
 * the bottom of your library in a random order." (stage P31, D-140): three sentences that are one instruction (what is looked at, what
 * may be taken from among them, where the rest go), kept together so `effect.look-take` reads them as one. Only all three in a row.
 */
const LOOK_AT_TOP = /^look at the top [^.]* cards of your library\.$/i;
const TAKE_FROM_AMONG =
  /^you may reveal [^.]* from among them and put (?:it|that card|them|those cards) (?:into your hand|onto the battlefield(?: tapped)?)\.$/i;
const PUT_THE_REST = /^put the rest [^.]*\.$/i;
/** "Then put the rest on the bottom of your library in any order." (Ancient Stirrings): the third sentence of `effect.look-take`, with a leading "Then". */
const THEN_PUT_THE_REST = /^then put the rest [^.]*\.$/i;
/**
 * "Each player chooses a number of lands they control equal to the number of lands controlled by the player who controls the fewest, then sacrifices the rest. Players discard cards and
 * sacrifice creatures the same way." (Magus of the Balance, CR 101.4, 608.2d, 701.9, 701.21a): two sentences that are one instruction (`effect.balance`).
 */
const EACH_PLAYER_CHOOSES_FEWEST_LANDS =
  /(?:^|: |, )each player chooses a number of lands they control equal to the number of lands controlled by the player who controls the fewest, then sacrifices the rest\.$/i;
const DISCARD_AND_SACRIFICE_SAME_WAY =
  /^players discard cards and sacrifice creatures the same way\.$/i;
/**
 * "Look at the top four cards of target opponent's library, exile one of them face down, then put the rest on the bottom of that library in a random order. You may cast that card for
 * as long as it remains exiled, and mana of any type can be spent to cast that spell." (Gonti, Lord of Luxury, CR 401.2, 406.3, 609.4b): two sentences that are one instruction
 * (`effect.look-exile-cast-any-type`).
 */
const LOOK_EXILE_ONE_FACE_DOWN =
  /(?:^|, )look at the top [^.]* cards of [^.]* library, exile one of them face down, then put the rest on the bottom of [^.]*\.$/i;
const MAY_CAST_THAT_CARD_ANY_TYPE =
  /^you may cast that card for as long as it remains exiled, and mana of any type can be spent to cast that spell\.$/i;
/**
 * "Look at the top two cards of target opponent's library. Exile one of them face down and put the other on the bottom of that library." (Siphon Insight, CR 401.2, 406.3): the second
 * sentence says what is done with the cards the first one looks at, so the two are one instruction (`effect.look-exile-face-down-one`).
 */
const CONTROLLER_LOOKS_EXILES =
  /(?:^|, )its controller looks at the top card of that opponent['’]s library and exiles it face down\.$/i;
/** Gonti, Night Minister (CR 406.3, 609.4b): the permission and its rider for the card the first sentence exiled: one instruction (`effect.controller-look-exile-may-play`). */
const THEY_MAY_PLAY_THAT_CARD = /^they may play that card for as long as it remains exiled\.$/i;
const MANA_OF_ANY_TYPE_THIS_WAY = /^mana of any type can be spent to cast a spell this way\.$/i;
const LOOK_TOP_TWO_TARGET_OPPONENT =
  /^look at the top two cards of target opponent['’]s library\.$/i;
const EXILE_ONE_FACE_DOWN_OTHER_BOTTOM =
  /^exile one of them face down and put the other on the bottom of that library\.$/i;
/**
 * "For each player, choose up to one target creature card in that player's graveyard. Put those cards onto the battlefield under your control." (issue 102, Afterlife from the Loam,
 * CR 115.1, 608.2c): the second sentence says what is done with the cards the first one targets, so the two are one instruction (`effect.put-one-per-graveyard`).
 */
const CHOOSE_PER_PLAYER_GRAVEYARD =
  /^for each player, choose up to one target creature card in that player['’]s graveyard\.$/i;
/**
 * "Choose an exiled card an opponent owns with a void counter on it. You may play it this turn without paying its mana cost." (issue 102, Dauthi Voidwalker, CR 608.2d, 601.2, 122.1):
 * the second sentence is what is done with the card the first one chooses, so the two are one instruction (`effect.play-chosen-void-card`).
 */
const CHOOSE_EXILED_VOID_CARD =
  /(?:^|: )choose an exiled card an opponent owns with a void counter on it\.$/i;
const MAY_PLAY_IT_FREE = /^you may play it this turn without paying its mana cost\.$/i;
/**
 * "Starting with the next opponent in turn order, each opponent chooses a creature card in your graveyard that hasn't been chosen. Return each card chosen this way to the battlefield
 * under your control." (Rejoin the Fight, CR 101.4, 608.2d): the second sentence says what is done with the cards the first one has the opponents choose, so the two are one instruction
 * (`effect.opponents-choose-graveyard-card`).
 */
const OPPONENTS_CHOOSE_GRAVEYARD_CARD =
  /^(?:then )?starting with the next opponent in turn order, each opponent chooses an? [a-z]+ card in your graveyard that hasn['’]t been chosen\.$/i;
/**
 * "Each opponent chooses a creature card in their graveyard. Put those cards onto the battlefield under your control." (Dredge the Mire, CR 101.4, 608.2d): the second sentence says what is
 * done with the cards the first one has the opponents choose, so the two are one instruction (`effect.opponents-choose-own-graveyard-card`).
 */
const OPPONENTS_CHOOSE_OWN_GRAVEYARD_CARD =
  /^each opponent chooses an? [a-z]+ card in their graveyard\.$/i;
const RETURN_EACH_CARD_CHOSEN =
  /^return each card chosen this way to the battlefield under your control\.$/i;
const PUT_THOSE_CARDS_ONTO = /^put those cards onto the battlefield under your control\.$/i;
/** "You may reveal any number of cards of the chosen type from among them and put the revealed cards into your hand." (For the Ancestors): the middle sentence of the same instruction. */
const TAKE_ANY_OF_CHOSEN_TYPE =
  /^you may reveal any number of cards of the chosen type from among them and put the revealed cards into your hand\.$/i;
/** "You may cast an instant or sorcery spell with mana value less than or equal to ~'s power from among them without paying its mana cost." (Velomachus Lorehold, CR 608.2g): the middle sentence of the same instruction (`effect.look-cast-free`). */
const AT_NEXT_UPKEEP_PAY = /^at the beginning of your next upkeep, pay (?:\{[^}]+\})+\.$/i;
const IF_YOU_DONT_LOSE_THE_GAME = /^if you don['’]t, you lose the game\.$/i;
const COUNTER_TARGET_SPELL = /^counter target [^.]*\.$/i;
/** "If that spell is countered this way, exile it instead of putting it into its owner's graveyard, then you may cast it without paying its mana cost." (Transcendent Dragon, CR 701.6a, 614.1a, 608.2g): what the counter before it does to the spell (`effect.counter-exile-cast`). */
const EXILE_COUNTERED_THEN_CAST =
  /^if that spell is countered this way, exile it instead of putting it into its owner['’]s graveyard, then you may cast it without paying its mana cost\.$/i;
/**
 * "Counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. You may cast that card without paying its mana cost for as long as
 * it remains exiled." (Kheru Spellsnatcher, CR 701.6a, 614.1a, 611.2b): three sentences that are one instruction (`effect.counter-exile-cast-while-exiled`).
 */
const EXILE_COUNTERED_INSTEAD =
  /^if that spell is countered this way, exile it instead of putting it into its owner['’]s graveyard\.$/i;
/** Delay (CR 701.6a, 614.1a, 122.1, 702.62a): the counter's two riders, one instruction with it (`effect.counter-exile-time-counters`). */
const TIME_COUNTERS_COUNTERED_INSTEAD =
  /^if the spell is countered this way, exile it with [a-z0-9]+ time counters on it instead of putting it into its owner['’]s graveyard\.$/i;
/** Invert Polarity (CR 705.2, 112.2): choose a spell and flip, then what winning and losing do (`effect.flip-for-spell-control`). */
const CHOOSE_SPELL_THEN_FLIP = /^choose target spell, then flip a coin\.$/i;
const WIN_TAKE_THAT_SPELL =
  /^if you win the flip, gain control of that spell and you may choose new targets for it\.$/i;
const LOSE_COUNTER_THAT_SPELL = /^if you lose the flip, counter that spell\.$/i;
const GAINS_SUSPEND = /^if it doesn['’]t have suspend, it gains suspend\.$/i;
const BOTTOM_COUNTERED_INSTEAD =
  /^if that spell is countered this way, put it on the bottom of its owner['’]s library instead of into that player['’]s graveyard\.$/i;
/** Memory Lapse (CR 701.6a, 614.1a): the card countered goes on top of its owner's library (`effect.counter-top-instead`). */
const TOP_COUNTERED_INSTEAD =
  /^if that spell is countered this way, put it on top of its owner['’]s library instead of into that player['’]s graveyard\.$/i;
/** Remand (CR 701.6a, 614.1a): the card countered goes to its owner's hand (`effect.counter-hand-instead`). */
const HAND_COUNTERED_INSTEAD =
  /^if that spell is countered this way, put it into its owner['’]s hand instead of into that player['’]s graveyard\.$/i;
/** Hinder (CR 701.6a, 614.1a): the card countered goes where the counter's controller chooses, top or bottom (`effect.counter-top-or-bottom-instead`). */
/** Illusionary Mask (CR 608.2g, 708.4, 614.1): the three sentences of its ability, joined. */
const MASK_CHOOSE_PAYABLE_CREATURE =
  /^you may choose a creature card in your hand whose mana cost could be paid by /iu;
const MASK_MAY_CAST_FACE_DOWN = /^if you do, you may cast that card face down /iu;
const MASK_TURNED_UP_INSTEAD =
  /^if the creature that spell becomes as it resolves has not been turned face up /iu;

const TOP_OR_BOTTOM_COUNTERED_INSTEAD =
  /^if that spell is countered this way, put that card on your choice of the top or bottom of its owner['’]s library instead of into that player['’]s graveyard\.$/i;
const MAY_CAST_FREE_WHILE_EXILED =
  /^you may cast that card without paying its mana cost for as long as it remains exiled\.$/i;
const CAST_FROM_AMONG_FREE = /^you may cast [^.]* from among them without paying its mana cost\.$/i;
/** "You may cast a spell from among them with mana value less than or equal to the greatest power among attacking creatures you control without paying its mana cost." (Cosmic Cube, CR 608.2g): the middle sentence of `effect.look-top-cast-free-mana-value-amount`. */
const CAST_FROM_AMONG_WITH_LIMIT_FREE =
  /^you may cast a spell from among them with mana value less than or equal to [^.]* without paying its mana cost\.$/i;
/** "Reveal the top X cards of your library, where X is that spell's mana value. You may cast a spell with mana value X or less from among cards revealed this way without paying its mana cost. Put the rest ..." (Sunbird's Invocation): the first two sentences of `effect.reveal-x-cast-free`. */
const REVEAL_TOP_X_WHERE = /^reveal the top X cards of your library, where X is [^.]*\.$/i;
const CAST_FROM_AMONG_REVEALED =
  /^you may cast [^.]* from among cards revealed this way without paying its mana cost\.$/i;
/**
 * "Look at the top six cards of your library. You may put an Aura or Equipment card from among them onto the battlefield. If an Equipment is put onto the battlefield this way, you
 * may attach it to a creature you control. Put the rest of those cards on the bottom of your library in a random order." (D-658, Armored Skyhunter): four sentences that are one
 * instruction, kept together for `effect.look-put-attach`.
 */
const PUT_FROM_AMONG_ONTO =
  /^you may put [^.]* from among them onto the battlefield(?: tapped)?\.$/i;
const IF_EQUIPMENT_ATTACH =
  /^if an equipment is put onto the battlefield this way, you may attach it to a creature you control\.$/i;
const PUT_REST_OF_THOSE = /^put the rest of those cards [^.]*\.$/i;
/** "Put any number of nonland permanent cards with total mana value 4 or less from among them onto the battlefield." (stage P68, D-230): the middle sentence of the same instruction. */
/** "Put up to two planeswalker cards from among them onto the battlefield." (Deploy the Gatewatch): the middle sentence of a look at the top cards, for `effect.look-put-up-to`. */
const PUT_UP_TO_FROM_AMONG =
  /^put up to (?:two|three|four|\d+) [^.]* cards from among them onto the battlefield\.$/i;
/** "Put any number of permanent cards from among them onto the battlefield and the rest into your hand." (Genesis Ultimatum): the second sentence of its look at the top cards, for `effect.look-put-any-rest-hand`. */
const PUT_ANY_REST_HAND =
  /^put any number of [^.]* cards from among them onto the battlefield and the rest into your hand\.$/i;
/** Expand the Sphere: the second and third sentences of its look at the top cards, for `effect.look-put-lands-proliferate`. */
const PUT_UP_TO_LANDS_TAPPED_REST =
  /^put up to \w+ land cards from among them onto the battlefield tapped and the rest on the bottom of your library in a random order\.$/i;
const IF_FEWER_LANDS_PROLIFERATE =
  /^if you put fewer than \w+ lands onto the battlefield this way, proliferate a number of times equal to the difference\.$/i;
/** "Choose left or right." and "Until your next turn, each player may attack only the nearest opponent in the last chosen direction and ..." (Teyo): one instruction, kept together. */
const CHOOSE_LEFT_OR_RIGHT = /^choose left or right\.$/i;
const EACH_PLAYER_GAINS_CONTROL_NEXT_DIRECTION =
  /^each player gains control of all nonland permanents other than ~ controlled by the next player in the chosen direction\.$/i;
const THAT_PLAYER_CHOOSES_STEP_TO_SKIP =
  /^that player chooses draw step, main phase, or combat phase\.$/i;
const CHOOSE_TWO_TARGET_CREATURES = /^choose two target creatures\.$/i;
const EXCHANGE_TEXT_BOXES_OF_THOSE =
  /^for as long as ~ remains on the battlefield, exchange the text boxes of those creatures\.$/i;
const PLAYER_SKIPS_CHOSEN_STEP =
  /^the player skips each instance of the chosen step or phase this turn\.$/i;
const ATTACK_ONLY_NEAREST =
  /^until your next turn, each player may attack only the nearest opponent in the last chosen direction and planeswalkers controlled by that opponent\.$/i;
/** Semester's End: the exile of any number of targets, its delayed return and the counters they enter with, one instruction. */
const EXILE_ANY_NUMBER_OWN =
  /^exile any number of target creatures and\/or planeswalkers you control\.$/i;
const RETURN_EACH_OF_THEM_NEXT_END =
  /^at the beginning of the next end step, return each of them to the battlefield under its owner['’]s control\.$/i;
const EACH_OF_THEM_ENTERS_WITH =
  /^each of them enters with an additional \+1\/\+1 counter on it if it['’]s a creature and an additional loyalty counter on it if it['’]s a planeswalker\.$/i;
/** Narset of the Ancient Way: "Add {U}, {R}, or {W}." and the restriction of the mana, one instruction. */
const ADD_ONE_OF_COLORS =
  /^add (?:\{[WUBRG]\}, )+\{[WUBRG]\}, or \{[WUBRG]\}\.$|^add \{[WUBRG]\} or \{[WUBRG]\}\.$/i;
const SPEND_ONLY_NONCREATURE = /^spend this mana only to cast a noncreature spell\.$/i;
const PUT_ANY_TOTAL =
  /^put any number of [^.]* with total mana value \d+ or less from among them onto the battlefield\.$/i;

/**
 * "Reveal the top five cards of your library. Put a land card from among them onto the battlefield and the rest into your graveyard." (Cavalier of Thorns, CR 701.20a, 608.2c): the
 * second sentence says what is done with the cards the first one reveals, so the two are read as one instruction (`effect.reveal-put-one-battlefield`).
 */
const PUT_ONE_AMONG_REST_GRAVEYARD =
  /^put an? [^.]* card from among them onto the battlefield and the rest into your graveyard\.$/i;
/**
 * "Whenever a creature you control enters, you may look at the top X cards of your library, where X is that creature's power. If you do, put one of those cards on top of your
 * library and the rest on the bottom of your library in any order." (Cream of the Crop, CR 401.2, 401.4): the second sentence says what the first one's look leads to, so the two
 * are read as one instruction (`effect.look-top-x-one-on-top`; the first may follow the comma of a trigger).
 */
const LOOK_TOP_X_WHERE =
  /(?:^|, |^then )(?:you may )?look at the top X cards of your library, where X is [^.]*\.$/i;
const IF_YOU_DO_ONE_ON_TOP_REST_BOTTOM =
  /^if you do, put one of those cards on top of your library and the rest on the bottom of your library in any order\.$/i;
/**
 * "Look at the top card of your library. If it's a land card, you may put it onto the battlefield tapped. If you don't put the card onto the battlefield, put it into your hand." (Risen
 * Reef, CR 608.2c): three sentences that are one instruction (the first may follow the comma of a trigger), kept together for `effect.look-top-land-else-hand`.
 */
const IF_ITS_CARD_MAY_PUT_TAPPED =
  /^if it['’]s an? [^.,]* card, you may put it onto the battlefield tapped\.$/i;
/** N'Yami-Class Mother Ship (CR 608.2c): the card put onto the battlefield untapped, and the second sentence naming it "it". */
const IF_ITS_CARD_MAY_PUT =
  /^if it['’]s an? [^.,]* card, you may put it onto the battlefield(?: tapped)?\.$/i;
/** Fecund Greenshell says the same "Otherwise": a card not put onto the battlefield, of the kind or not, goes into the hand. */
const IF_NOT_ONTO_BATTLEFIELD_HAND =
  /^(?:if you don['’]t put (?:the card|it) onto the battlefield|otherwise), put it into your hand\.$/i;

/**
 * "Choose an opponent at random that ~ didn't attack during your last combat. ~ attacks that player this combat if able. If you can't choose an opponent this way, tap ~." (Territorial
 * Hellkite, CR 508.1d): three sentences that are one instruction (the first may follow the comma of a trigger), kept together for `effect.attack-random-opponent`.
 */
const CHOOSE_OPPONENT_AT_RANDOM =
  /(?:^|, )choose an opponent at random that ~ didn['’]t attack during your last combat\.$/i;
const ATTACKS_THAT_PLAYER_THIS_COMBAT = /^~ attacks that player this combat if able\.$/i;
/**
 * "Each player rolls a d20. If one or more opponents had the highest result, ~ can't attack those players or planeswalkers they control this combat." (Chaos Dragon, CR 706.2, 508.1a):
 * the roll and what its result does, one instruction (`effect.each-player-rolls-bar-highest`); the roll may follow the comma of a trigger.
 */
const EACH_PLAYER_ROLLS_D = /(?:^|, )each player rolls a d\d+\.$/i;
const IF_OPPONENTS_HIGHEST_CANT_ATTACK =
  /^if one or more opponents had the highest result, ~ can['’]t attack those players or planeswalkers they control this combat\.$/i;
/**
 * "Flip a coin for each opponent you have. For each flip you win, draw a card. For each flip you lose, ~ deals 3 damage to that player." (Mutalith Vortex Beast, CR 705.2, 101.4): the flip
 * for each opponent and what a won and a lost flip do, one instruction (`effect.flip-coin-each-opponent`); the first sentence may follow the comma of a trigger.
 */
const FLIP_COIN_FOR_EACH_OPPONENT = /(?:^|, )flip a coin for each opponent you have\.$/i;
const FOR_EACH_FLIP_YOU_WIN = /^for each flip you win, [^.]*\.$/i;
const FOR_EACH_FLIP_YOU_LOSE = /^for each flip you lose, [^.]*\.$/i;
/**
 * "Return to your hand the creature card in your graveyard with the greatest power. If two or more cards are tied for greatest power, you choose one of them." (Desecrator Hag,
 * CR 608.2d): the second sentence says how the card the first one names is chosen, one instruction (`effect.return-greatest-power-card-to-hand`).
 */
const RETURN_GREATEST_POWER =
  /(?:^|, )return to your hand the creature card in your graveyard with the greatest power\.$/i;
const TIED_FOR_GREATEST_POWER =
  /^if two or more cards are tied for greatest power, you choose one of them\.$/i;
const CANT_CHOOSE_TAP_IT = /^if you can['’]t choose an opponent this way, tap ~\.$/i;
/**
 * "Mill a card and choose an opponent at random. ~ attacks that player this combat if able." (Ursine Monstrosity, CR 508.1d): the choice may follow a comma, "and" or nothing, and
 * the second sentence says whom the creature must attack, so the two are kept together for `effect.attack-random-opponent-any`.
 */
const CHOOSE_ANY_OPPONENT_AT_RANDOM = /(?:^|, |\band )choose an opponent at random\.$/i;

/**
 * "Look at the top three cards of your library. Put one of them into your hand, put one of them on the bottom of your library, and exile one of them."
 * (stage P63, D-216): two sentences that are one instruction (what is looked at, and where each of the cards goes), kept together for `effect.look-split`.
 */
const SPLIT_THE_TOP =
  /^put \w+ of them into your hand, put \w+ of them on the bottom of your library, and exile \w+ of them\.$/i;

/**
 * "Look at the top five cards of your library. Put two of them into your hand and the rest on the bottom of your library in any order." (Stock Up, D-324, CR 401.4): the second
 * sentence says what is done with the cards the first one looks at, so the two are read as one instruction (`effect.look-take-bottom`).
 */
const PUT_HAND_REST_BOTTOM =
  /^put \w+ of (?:them|those cards) into your hand and the rest on the bottom of your library in (?:any|a random) order\.$/i;
const PUT_HAND_REST_TOP =
  /^put one of them into your hand and the rest on top of your library in any order\.$/i;
const PUT_HAND_OTHER_BOTTOM =
  /^put \w+ of (?:them|those cards) into your hand and the other on the bottom of your library\.$/i;
/**
 * "Look at the top three cards of your library. Put one of those cards into your hand, one on top of your library, and one on the bottom of your library." (Telling Time, CR 401.2,
 * 608.2c): the second sentence says where each of the cards looked at goes, so the two are read as one instruction (`effect.look-split-top`).
 */
const PUT_HAND_TOP_BOTTOM =
  /^put one of those cards into your hand, one on top of your library, and one on the bottom of your library\.$/i;
/**
 * "Look at the top three cards of target player's library, then put them back in any order. You may have that player shuffle." (Portent, CR 401.2, 701.24): the second sentence
 * names the player of the first one and is decided knowing the cards, so the two are read as one instruction (`effect.look-reorder-player`).
 */
const LOOK_REORDER_TARGET_PLAYER =
  /^look at the top [^.]* cards of target (?:player|opponent)['’]s library, then put them back in any order\.$/i;
/**
 * "Look at the top three cards of target player's library. Put one back and the rest into that player's graveyard." (Dimir Charm, CR 401.2, 404.1): the second sentence says what is done
 * with the cards the first one looks at, so the two are one instruction (`effect.look-target-library-put-one-back`).
 */
const LOOK_AT_TOP_TARGET_LIBRARY =
  /^look at the top [^.]* cards of target (?:player|opponent)['’]s library\.$/i;
const PUT_ONE_BACK_REST_THEIR_GRAVEYARD =
  /^put one back and the rest into that player['’]s graveyard\.$/i;
const MAY_HAVE_THAT_PLAYER_SHUFFLE = /^you may have that player shuffle\.$/i;

/**
 * "Add {R} for each card in target opponent's hand. Until end of turn, you don't lose this mana as steps and phases end." (Prismari deck group 2, D-650, CR 500.5): the second sentence
 * says what happens to the mana the first adds, so the two are read as one instruction (`effect.add-mana-stays`).
 */
// Photon, Mighty Marvel: the first sentence may follow the comma of a trigger ("Whenever ~ deals combat damage to a player, add that much mana of any one color.").
const ADD_MANA_SENTENCE = /^(?:(?:when|whenever|at) [^,.]*, )?add [^.]*\.$/i;
/** Neheb, Dreadhorde Champion: "If you do, draw that many cards and add that much {R}.", whose mana the next sentence keeps (`effect.add-that-much-mana`). */
const ADD_THAT_MUCH_SENTENCE = /^[^.]*\badd that much \{[WUBRGC]\}\.$/i;
/**
 * "Whenever ~ attacks, add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells. Until end of turn, you don't lose this
 * mana as steps and phases end." (Klauth, Unrivaled Ancient, CR 106.6, 500.5): the three sentences are one instruction (`effect.add-mana-combination-spells-stays`); the first may follow the comma of a trigger.
 */
const ADD_X_COMBINATION_SENTENCE =
  /^(?:(?:when|whenever|at) [^,.]*, )?add x mana in any combination of colors, where x is [^.]*\.$/i;
const SPEND_ONLY_SPELLS_SENTENCE = /^spend this mana only to cast spells\.$/i;
/**
 * "At the beginning of each combat, creatures you control gain first strike until end of turn if a creature you control has first strike. The same is true for flying, ..." (Odric, Lunarch
 * Marshal, CR 702, 613.1f): the second sentence repeats the first for more keywords, so the two are read as one instruction (`effect.share-keywords`).
 */
const SHARE_KEYWORD_SENTENCE =
  /^(?:(?:when|whenever|at) [^,.]*, )?creatures you control gain [^.]* until end of turn if a creature you control has [^.]*\.$/i;
/**
 * "Return up to X target artifact and/or non-Aura enchantment cards each with mana value X or less from your graveyard to the battlefield. If X is 6 or more, those permanents are 4/4
 * creatures in addition to their other types." (Dance of the Manse, CR 205.1b, 613.4b): the second sentence says what the permanents the first returns are, so the two are read as one
 * instruction (`effect.return-as-creatures-if-x`).
 */
const RETURN_TO_BATTLEFIELD_SENTENCE = /^return [^.]* to the battlefield\.$/i;
const IF_X_THOSE_ARE_CREATURES_SENTENCE =
  /^if x is \d+ or more, those permanents are \d+\/\d+ creatures in addition to their other types\.$/i;
/** Karn, Legacy Reforged: the restriction between the sentence that adds mana and the one that keeps it (`effect.add-mana-stays`). */
const MANA_NOT_NONARTIFACT_SENTENCE = /^this mana can['’]t be spent to cast nonartifact spells\.$/i;
const MANA_STAYS_SENTENCE =
  /^until end of turn, you don['’]t lose this mana as steps and phases end\.$/i;
/** Avatar Roku, Firebender (CR 500.5a, 106.4): the same for the steps of combat, "Until end of combat, you don't lose this mana as steps end." */
const MANA_STAYS_COMBAT_SENTENCE =
  /^until end of combat, you don['’]t lose this mana as steps end\.$/i;

/**
 * "Until end of turn, any time you could activate a mana ability, you may pay 1 life. If you do, add {C}." (Channel, CR 605.1a, 118.3): the second sentence is what the mana ability
 * the first gives does, so the two are read as one instruction (`effect.player-mana-ability`).
 */
const PLAYER_MANA_ABILITY_SENTENCE =
  /^until end of turn, any time you could activate a mana ability, you may pay [^.]*\.$/i;
const IF_YOU_DO_ADD_SENTENCE = /^if you do, add [^.]*\.$/i;

/**
 * "Then choose odd or even. Return each creature with power of the chosen quality to its owner's hand." (Zimone's Hypothesis, CR 608.2d): the choice and the instruction that reads it are one
 * instruction, kept together for `effect.choose-parity-return`.
 */
const CHOOSE_ODD_OR_EVEN = /^(?:then )?choose odd or even\.$/i;
const RETURN_CHOSEN_PARITY =
  /^return each creature with power of the chosen quality to its owner['’]s hand\.$/i;
/** "Choose up to one creature. Destroy the rest." (Duneblast, CR 608.2d): the choice and the instruction that reads it are one instruction, kept together for `effect.choose-up-to-creatures-destroy-the-rest`. */
const CHOOSE_UP_TO_CREATURES = /^choose up to (?:one|two|three|four|five) creatures?\.$/i;
const DESTROY_THE_REST = /^destroy the rest\.$/i;
/** "Whenever you attack, choose odd or even. Creatures with mana value of that quality can't block this turn." (Twins of Discord, issue 115): kept together for `effect.choose-parity-cant-block`. */
const TRIGGER_CHOOSE_ODD_OR_EVEN = /^whenever [^,.]*, choose odd or even\.$/i;
/** "Choose odd or even. Exile each creature with mana value of the chosen quality." (Extinction Event): kept together for `effect.choose-parity-exile`. */
/** "When ~ enters, target creature phases out until ~ leaves the battlefield. Tap that creature as it phases in this way." (Oubliette): kept together for `effect.phase-out-until-leaves`. */
const PHASE_OUT_UNTIL_LEAVES_SENTENCE =
  /^(?:when [^,.]*enters, )?target creature phases out until [^.]* leaves the battlefield\.$/i;
const TAP_AS_IT_PHASES_IN = /^tap that creature as it phases in this way\.$/i;
/** "... create a token. If ~'s emerge cost was paid, instead create X of those tokens, ..." (Adipose Offspring): kept together for `effect.create-token-emerge-instead`. */
const CREATE_TOKEN_SENTENCE = /^(?:when [^,.]*enters, )?create [^.]* token\.$/i;
const EMERGE_PAID_INSTEAD_SENTENCE = /^if [^.]* emerge cost was paid, instead create [^.]*\.$/i;
/** The three sentences of The Day of the Doctor's chapters, each kept together for its rule. */
const EXILE_UNTIL_LEGENDARY_SENTENCE =
  /^exile cards from the top of your library until you exile a legendary card\.$/i;
const PLAY_WHILE_REMAINS_SENTENCE =
  /^you may play that card for as long as ~ remains on the battlefield\.$/i;
const REST_TO_BOTTOM_SENTENCE =
  /^put the rest of those exiled cards on the bottom of your library in a random order\.$/i;
const CHOOSE_UP_TO_SUBTYPE = /^choose up to (?:one|two|three|four|five) \p{L}+s\.$/iu;
const MAY_EXILE_OTHERS = /^you may exile all other creatures\.$/i;
const IF_DO_DAMAGE_YOU = /^if you do, ~ deals \d+ damage to you\.$/i;
/** The three sentences of The Pandorica's ability (`effect.untap-phase-out-while-tapped`). */
const UNTAP_THEN_PHASES_OUT =
  /^(?:\{[^:]*: )?untap another target nonland permanent, then it phases out\.$/i;
const CANT_PHASE_IN_WHILE_TAPPED = /^it can['’]t phase in for as long as ~ remains tapped\.$/i;
const UNTAPPED_OR_LEAVES_PHASES_IN =
  /^when ~ becomes untapped or leaves the battlefield, that permanent phases in\.$/i;
const EXILE_CHOSEN_PARITY = /^exile each creature with mana value of the chosen quality\.$/i;
const CHOSEN_PARITY_CANT_BLOCK =
  /^creatures with mana value of that quality can['’]t block this turn\.$/i;

/**
 * "Prevent all combat damage that would be dealt to you this turn. For each 1 damage prevented this way, create a 2/1 white and black Inkling creature token with flying." (CR 615.5):
 * the second sentence is the additional effect of the prevention the first makes, so the two are read as one instruction (`effect.prevent-all-create-tokens`).
 */
const PREVENT_ALL_SENTENCE = /^prevent all [^.]*\.$/i;
const FOR_EACH_PREVENTED_SENTENCE = /^for each 1 damage prevented this way, create [^.]*\.$/i;
/** "Prevent all damage that would be dealt by creatures this turn. You gain life equal to the damage prevented this way." (Chant of Vitu-Ghazi, CR 615.5): one instruction (`effect.prevent-all-gain-life`). */
const GAIN_LIFE_PREVENTED_SENTENCE = /^you gain life equal to the damage prevented this way\.$/i;

/**
 * "Exile up to one target instant or sorcery card from your graveyard and copy it. You may cast the copy without paying its mana cost." (Prismari deck group 2, D-654, CR 707.12): the
 * second sentence is what is done with the copy the first makes, so the two are read as one instruction (`effect.exile-copy-cast`).
 */
const EXILE_AND_COPY_IT = /^exile [^.]* and copy it\.$/i;
/**
 * "Exile target instant or sorcery card from a graveyard. Copy that card three times. You may cast the copies without paying their mana costs." (Mnemonic Deluge, CR 707.12): the three
 * sentences are one instruction (`effect.exile-copy-card-times`).
 */
const EXILE_CARD_FROM_A_GRAVEYARD = /^exile target [^.]* card from a graveyard\.$/i;
const COPY_THAT_CARD_TIMES = /^copy that card (?:twice|[a-z0-9]+ times)\.$/i;
const MAY_CAST_THE_COPIES = /^you may cast the copies without paying their mana costs\.$/i;
/**
 * "Exile target instant or sorcery card from your graveyard and target instant or sorcery card from an opponent's graveyard. Copy those cards. Cast the copies if able without paying their mana
 * costs." (Spelltwine, issue 874, CR 707.12): the three sentences are one instruction (`effect.exile-two-copy-cast-if-able`).
 */
const EXILE_TWO_CARDS_FROM_GRAVEYARDS =
  /^exile target [^.]* from your graveyard and target [^.]* from an opponent['’]s graveyard\.$/i;
/** "Choose any number of target creatures with equal toughness. Destroy the chosen creatures." (V.A.T.S., CR 115.1, 701.8): two sentences, one instruction (`effect.choose-equal-toughness-destroy`). */
const CHOOSE_EQUAL_TOUGHNESS_TARGETS =
  /^choose any number of target [^.]* with equal toughness\.$/i;
/**
 * "Choose a creature at random. You gain control of that creature until end of turn. Untap it. It gains haste until end of turn. Then destroy all other creatures." (The Nipton Lottery,
 * CR 701.13): five sentences, one instruction (`effect.random-creature-takeover`).
 */
const CHOOSE_CREATURE_AT_RANDOM = /^choose a creature at random\.$/i;
const GAIN_CONTROL_OF_THAT_CREATURE_UNTIL_EOT =
  /^you gain control of that creature until end of turn\.$/i;
const UNTAP_IT = /^untap it\.$/i;
const IT_GAINS_HASTE_UNTIL_EOT = /^it gains haste until end of turn\.$/i;
const THEN_DESTROY_ALL_OTHER_CREATURES = /^then destroy all other creatures\.$/i;
/**
 * "Each player secretly votes for up to one creature, then those votes are revealed. If no creature got votes, each player draws a card. Otherwise, destroy each creature with the most votes
 * or tied for most votes." (Vault 11: Voter's Dilemma, CR 701.38a): three sentences, one instruction (`effect.vote-creature-or-draw`).
 */
const SECRET_VOTE_UP_TO_ONE_CREATURE =
  /^each player secretly votes for up to one creature, then those votes are revealed\.$/i;
const IF_NO_CREATURE_GOT_VOTES_EACH_PLAYER_DRAWS =
  /^if no creature got votes, each player draws a card\.$/i;
const OTHERWISE_DESTROY_MOST_VOTED =
  /^otherwise, destroy each creature with the most votes or tied for most votes\.$/i;
/**
 * "Roll X six-sided dice, where X is the number of Bobbleheads you control. Create a tapped Treasure token for each even result. If you rolled 6 exactly seven times, you win the game."
 * (Luck Bobblehead, CR 706.1, 706.2): three sentences, one instruction (`effect.roll-dice-treasure-per-even-win`).
 */
/**
 * "Choose target creature you control, then roll a d20. If the result is 1 to 14, create ... that token ... If the result is 15 to 20, create one of those tokens. You may roll again."
 * (Delina, Wild Mage, CR 706.2, 706.3a): four sentences of one table, one instruction (`effect.roll-for-copy-token`).
 */
const CHOOSE_THEN_ROLL_D20 = /(?:^|, )choose target creature you control, then roll a d20\.$/i;
// The period inside the quoted ability does not end a sentence, so the two rows are one piece.
const DELINA_ROWS =
  /^if the result is 1 to 14, create a tapped and attacking token [^\n]* if the result is 15 to 20, create one of those tokens\.$/i;
const YOU_MAY_ROLL_AGAIN = /^you may roll again\.$/i;
const ROLL_X_DICE_WHERE_X = /^roll x [a-z]+-sided dice, where x is .+\.$/i;
const TAPPED_TREASURE_PER_EVEN_RESULT = /^create a tapped treasure token for each even result\.$/i;
const IF_ROLLED_EXACTLY_TIMES_WIN = /^if you rolled \d+ exactly [a-z]+ times, you win the game\.$/i;
/**
 * "Create a 3/3 colorless Robot artifact creature token. If you rolled 6 or higher, instead create that token and a Treasure token." (Mr. House, CR 706.2, 608.2c): the second sentence
 * replaces what the first does, so the two are one instruction (`effect.create-token-instead-with-treasure-on-roll`).
 */
const CREATE_A_TOKEN_SENTENCE = /^create (?:a|an|\d+) [^.]+ tokens?\.$/i;
const IF_ROLLED_INSTEAD_TOKEN_AND_TREASURE =
  /^if you rolled \d+ or higher, instead create that token and a treasure token\.$/i;
/**
 * "For each graveyard with an instant or sorcery card in it, exile target instant or sorcery card from that graveyard. If two or more cards are exiled this way, choose one of them at random and
 * copy it. You may cast the copy without paying its mana cost." (Mysterious Stranger, CR 707.12, 608.2d): three sentences, one instruction
 * (`effect.each-graveyard-exile-copy-one-at-random`).
 */
const FOR_EACH_GRAVEYARD_EXILE_TARGET_FROM_THAT_GRAVEYARD =
  /^for each graveyard with an instant or sorcery card in it, exile target instant or sorcery card from that graveyard\.$/i;
const IF_TWO_OR_MORE_EXILED_CHOOSE_AT_RANDOM_AND_COPY =
  /^if two or more cards are exiled this way, choose one of them at random and copy it\.$/i;
const YOU_MAY_CAST_THE_COPY_FREE = /^you may cast the copy without paying its mana cost\.$/i;
const COPY_THOSE_CARDS = /^copy those cards\.$/i;
const CAST_THE_COPIES_IF_ABLE = /^cast the copies if able without paying their mana costs\.$/i;
/**
 * "Each opponent may create X 1/1 red Elemental creature tokens with haste. For each opponent who does, create X 1/1 red Elemental creature tokens with haste." (Tempt with Vengeance, issue 101,
 * CR 101.4, 111.2): the second sentence counts the opponents the first offered the tokens to who took them, so the two are read as one instruction
 * (`effect.opponents-may-create-tokens`).
 */
const EACH_OPPONENT_MAY_CREATE = /^each opponent may create [^.]*\.$/i;
/** "At the beginning of your upkeep, each opponent may create a Treasure token. For each opponent who does, you create a Treasure token." (Tempting Contract): the same offer in a triggered ability. */
const TRIGGER_EACH_OPPONENT_MAY_CREATE =
  /^(?:at|when|whenever) [^,.]*, each opponent may create [^.]*\.$/i;
/**
 * "Its controller may pay 1 life. If they do, they draw a card." (Gix, Yawgmoth Praetor, issue 101, CR 118.3, 608.2c): the offer to another player than the controller of the ability and what
 * the payment buys, one instruction (`effect.its-controller-may-pay-draw`).
 */
const ITS_CONTROLLER_MAY_PAY = /^its controller may pay [^.]*\.$/i;
const IF_THEY_DO_THEY_DRAW = /^if they do, they draw [^.]*\.$/i;
const FOR_EACH_OPPONENT_WHO_DOES_CREATE = /^for each opponent who does, (?:you )?create [^.]*\.$/i;
const MAY_CAST_THE_COPY = /^you may cast the copy without paying its mana cost\.$/i;
/**
 * "Exile up to one target instant or sorcery card from defending player's graveyard. If you do, copy it. You may cast the copy by paying {3} rather than paying its mana cost." (Blue Mage's
 * Cane, CR 707.12, 118.9): the second and third sentences are what is done with the copy of the card the first exiles, read as one instruction (`effect.exile-copy-cast-paying`).
 */
const EXILE_CARD_THEN_COPY = /^exile [^.]* graveyard\.$/i;
const IF_YOU_DO_COPY_IT = /^if you do, copy it\.$/i;
/**
 * "Exile a nonland card at random from your graveyard. Copy it. You may cast the copy without paying its mana cost." (Wondrous Crucible, CR 701.13, 707.12): the second and third sentences are
 * what is done with the card the first exiles, read as one instruction (`effect.exile-nonland-at-random-copy-cast`; the first may follow a "mill" and the comma of a trigger).
 */
const EXILE_NONLAND_AT_RANDOM =
  /(?:^|, then )exile a nonland card at random from your graveyard\.$/i;
const COPY_IT = /^copy it\.$/i;
const MAY_CAST_THE_COPY_PAYING =
  /^you may cast the copy by paying (?:\{[^}]+\})+ rather than paying its mana cost\.$/i;
/**
 * "Exile target card that's an instant or sorcery from your graveyard. For each card exiled this way, copy it, and you may cast the copy without paying its mana cost." (Mizzix's Mastery,
 * issue 121, CR 707.12): the second sentence is what is done with the copy of each card the first exiles, read as one instruction (`effect.exile-copy-cast`).
 */
/**
 * "Then copy each card exiled with ~. You may cast any number of the copies without paying their mana costs." (Arcane Bombardment, issue 121, CR 707.12): the second sentence is what is
 * done with the copies the first makes, read as one instruction (`effect.copy-linked-exiled-and-cast`).
 */
const COPY_EACH_EXILED_WITH = /^(?:then )?copy each card exiled with ~\.$/i;
/**
 * "When you pay this cost one or more times, put that many +1/+1 counters on this creature, then exile up to that many target instant and/or sorcery cards ... and copy them. You may cast any number
 * of the copies without paying their mana costs." (Bloodthirsty Adversary, issue 121, CR 603.12, 707.12): the last sentence is what is done with the copies, part of the reflexive ability.
 */
const PAY_REFLEXIVE_AND_COPY_THEM =
  /^when you pay this cost one or more times, [^.]* and copy them\.$/i;
/**
 * "You may cast up to one target instant card and/or up to one target sorcery card from your graveyard each with mana value X or less without paying their mana costs. If a spell cast this way would
 * be put into your graveyard, exile it instead. If X is 10 or more, copy each of those spells twice. You may choose new targets for the copies." (Finale of Promise, issue 121): the four sentences
 * of one instruction, kept together for `effect.cast-instant-and-sorcery-from-graveyard-x`.
 */
const FINALE_CAST =
  /^you may cast up to one target instant card and\/or up to one target sorcery card from your graveyard each with mana value x or less without paying their mana costs\.$/i;
const FINALE_EXILE_INSTEAD =
  /^if a spell cast this way would be put into your graveyard, exile it instead\.$/i;
const FINALE_COPY_TWICE = /^if x is 10 or more, copy each of those spells twice\.$/i;
const FINALE_NEW_TARGETS = /^you may choose new targets for the copies\.$/i;
const MAY_CAST_ANY_COPIES =
  /^you may cast any number of the copies without paying their mana costs\.$/i;
/**
 * "You may copy the exiled card. If you do, you may cast the copy without paying its mana cost." (Isochron Scepter, CR 707.12, 607.2a): the second sentence is what is done with the copy the
 * first makes, read as one instruction (`effect.copy-the-exiled-card-and-cast`).
 */
const MAY_COPY_THE_EXILED_CARD = /^you may copy the exiled card\.$/i;
const IF_YOU_DO_MAY_CAST_THE_COPY =
  /^if you do, you may cast the copy without paying its mana cost\.$/i;
const EXILE_CARD_SENTENCE = /^exile [^.]* from your graveyard\.$/i;
const FOR_EACH_EXILED_COPY_IT =
  /^for each card exiled this way, copy it, and you may cast the copy without paying its mana cost\.$/i;

/**
 * "Reveal cards from the top of your library until you reveal a land card. Put that card onto the battlefield tapped and the rest on the
 * bottom of your library in a random order." (stage P32, D-147): two sentences that are one instruction (what is revealed until, and where
 * the card found and the rest go), kept together so `effect.reveal-until` reads them as one. Only both in a row. The first may follow one "put a ... counter ..., then" of its own
 * (Janice Rand, Essential Aide: "put a +1/+1 counter on it, then reveal cards ...").
 */
const REVEAL_UNTIL =
  /^(?:then if this is the (?:first|second|third|fourth) time this ability has resolved this turn, |if you do, |put an? [^.,]*, then )?(?:you may )?reveal cards from the top of your library until you reveal [^.]*\.$/i;
const PUT_THAT_CARD =
  /^put (?:that card|those [\p{L}]+ cards|all [\p{L}]+ cards revealed this way) [^.]*\.$/iu;
/**
 * "Exile all creatures you control, then reveal cards from the top of your library until you reveal that many creature cards. Put all creature cards revealed this way onto the
 * battlefield, then shuffle the rest of the revealed cards into your library." (Mass Polymorph): two sentences that are one instruction, kept together for
 * `effect.reveal-until-that-many`.
 */
const EXILE_THEN_REVEAL_THAT_MANY =
  /^exile all [^.]*, then reveal cards from the top of your library until you reveal that many creature cards\.$/i;
/**
 * "Sacrifice X Zombies, then reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies sacrificed this way. Put those cards
 * onto the battlefield and the rest on the bottom of your library in a random order." (Empty the Laboratory): two sentences that are one instruction, kept together for
 * `effect.reveal-until-number-sacrificed`.
 */
const SACRIFICE_THEN_REVEAL_NUMBER =
  /^sacrifice X [^.,]*, then reveal cards from the top of your library until you reveal a number of [^.]* equal to the number of [^.]* sacrificed this way\.$/i;
const PUT_THOSE_BOTTOM_RANDOM =
  /^put those cards onto the battlefield and the rest on the bottom of your library in a random order\.$/i;
const PUT_ALL_REVEALED_SHUFFLE_REST =
  /^put all creature cards revealed this way onto the battlefield, then shuffle the rest of the revealed cards into your library\.$/i;
/**
 * "Reveal cards from the top of your library until you reveal an Aura card. You may put that card onto the battlefield. If you don't, put it into your hand. Put the rest on the
 * bottom of your library in a random order." (D-659, Songbirds' Blessing): four sentences that are one instruction, kept together for `effect.reveal-until-may-put`.
 */
const MAY_PUT_THAT_CARD_ONTO = /^you may put that card onto the battlefield\.$/i;
/**
 * "Reveal cards from the top of your library until you reveal X creature cards of the chosen type, where X is the number of creatures you control of that type. Put those cards onto
 * the battlefield, then shuffle the rest of the revealed cards into your library." (Kindred Summons): two sentences that are one instruction, kept together for
 * `effect.reveal-until-chosen-type`.
 */
const REVEAL_UNTIL_CHOSEN_TYPE_FIRST =
  /^reveal cards from the top of your library until you reveal X creature cards of the chosen type, where X is [^.]*\.$/i;
const PUT_THOSE_CARDS_SHUFFLE_REST =
  /^put those cards onto the battlefield, then shuffle the rest of the revealed cards into your library\.$/i;
/**
 * "Search your library for up to X Plains cards, where X is the number of players who control more lands than you. Reveal those cards, put them into your hand, then shuffle."
 * (Oreskos Explorer, CR 107.3c, 701.23): two sentences that are one instruction, kept together for `effect.search`: the definition of X is a sentence of its own.
 */
const SEARCH_UP_TO_X_FIRST = /^search your library for up to X [^.,]*, where X is [^.]*\.$/i;
const REVEAL_THOSE_PUT_SHUFFLE = /^reveal those cards, put them into your hand, then shuffle\.$/i;
/** "... Put those cards onto the battlefield tapped, then shuffle." (Celebrate the Harvest; untapped: Surveyor's Scope): the put after the definition of X, kept with the search the same way. */
const PUT_THOSE_SHUFFLE = /^put those cards onto the battlefield(?: tapped)?, then shuffle\.$/i;
/**
 * "Search your library for a creature card with mana value X or less, where X is 2 plus the sacrificed creature's mana value. Put that card onto the battlefield, then shuffle."
 * (Eldritch Evolution, CR 107.3c, 701.23): the same two sentences kept for `effect.search`, with the X of the noun defined between them.
 */
const SEARCH_MV_X_FIRST =
  /^search your library for an? [^.,]* with mana value X or less, where X is [^.]*\.$/i;
const PUT_THAT_CARD_BATTLEFIELD_SHUFFLE = /^put that card onto the battlefield, then shuffle\.$/i;
/**
 * "~ deals 3 damage to target creature or planeswalker. If a permanent dealt damage this way would die this turn, exile it instead." (Chandra, Awakened Inferno, CR 614.1a): the damage
 * and the replacement of what it kills are one instruction, kept together for `effect.damage-exile-if-dies`.
 */
const DEALS_DAMAGE_TO_TARGET =
  /^(?:~|it) deals [^.]*?damage[^.]* to (?:(?:any )?target|each)\b[^.]*\.$/i;
/** "Target creature gets -5/-5 until end of turn. If that creature would die this turn, exile it instead." (Ob Nixilis's Cruelty): the change and the replacement, one instruction (`effect.pump-exile-if-dies`). */
const TARGET_GETS_UNTIL_EOT = /^target creature gets [^.]* until end of turn\.$/i;
/** "~ deals 5 damage to target creature. Add {U}{R}{W}. If that creature would die this turn, exile it instead." (Narset's Rebuke): a fixed mana sentence between the two, kept with them. */
const ADD_FIXED_MANA = /^add (?:\{[WUBRGC]\})+\.$/i;
const EXILE_IF_WOULD_DIE_THIS_TURN =
  /^if (?:a (?:permanent|creature) dealt damage this way|that (?:creature or planeswalker|creature|permanent)) would die this turn, exile it instead\.$/i;
/**
 * "~ fights up to one target creature an opponent controls. If that creature would die this turn, exile it instead." (Mawloc, CR 701.14, 614.1a): the fight and the replacement of the creature
 * fought are one instruction, kept together for `effect.fight-exile-if-dies`.
 */
const FIGHTS_TARGET = /^[^.]* fights [^.]*target [^.]*\.$/i;
const EXILE_IF_THAT_WOULD_DIE_THIS_TURN =
  /^if that creature would die this turn, exile it instead\.$/i;
const IF_YOU_DONT_HAND = /^if you don['’]t, put it into your hand\.$/i;
/** "If its mana value is less than or equal to the number of lands you control, put it onto the battlefield." (Part in Friendship, CR 202.3, 608.2c): the test of the card a reveal found, before "Otherwise, put it into your hand." (`effect.reveal-until-mana-value-branch`). */
const IF_ITS_MANA_VALUE_AT_MOST_ONTO =
  /^if its mana value is less than or equal to [^.]*, put it onto the battlefield\.$/i;

/**
 * "Exile cards from the top of your library until you exile a nonland card. You may cast it without paying its mana cost if that spell's
 * mana value is 8 or less. If you don't, put that card into your hand." (stage P34, D-152): three sentences that are one instruction (what
 * is exiled until, what may be cast and what happens to the card when it is not), kept together so `effect.exile-until-cast` reads them
 * as one. Only all three in a row.
 */
const EXILE_UNTIL_NONLAND =
  /^exile cards from the top of your library until you exile a nonland card\.$/i;
/**
 * "Exile cards from the top of your library until you exile a land card. Put that card onto the battlefield and the rest on the bottom of your library in a random order." (Venture Forth,
 * CR 701.13, 401.4): "that card" and "the rest" are the cards the first sentence exiles, so the two are one instruction (`effect.exile-until-put-rest-bottom`).
 */
const EXILE_UNTIL_A_CARD =
  /^exile cards from the top of your library until you exile an? [^.,]*\.$/i;
const PUT_FOUND_REST_BOTTOM =
  /^put that card onto the battlefield and the rest on the bottom of your library in a random order\.$/i;
/** "Put that card onto the battlefield or into your hand." (Illuna, Apex of Wishes): the second sentence of `effect.exile-until-put-battlefield-or-hand`. */
const PUT_FOUND_BATTLEFIELD_OR_HAND = /^put that card onto the battlefield or into your hand\.$/i;
const MAY_CAST_FREE_IF =
  /^you may cast it without paying its mana cost if that spell['’]s mana value is \d+ or less\.$/i;
const ELSE_INTO_HAND = /^if you don['’]t, put that card into your hand\.$/i;
/** Ryan Sinclair: the second and third sentences of `effect.exile-until-cast-by-power`. */
const MAY_CAST_EXILED_BY_POWER =
  /^you may cast the exiled card without paying its mana cost if it['’]s a spell with mana value less than or equal to [^.]+['’]s power\.$/i;
const PUT_NOT_CAST_BOTTOM =
  /^put the exiled cards not cast this way on the bottom of your library in a random order\.$/i;

/**
 * "The owner of target permanent shuffles it into their library, then reveals the top card of their library. If it's a permanent card, they
 * put it onto the battlefield." (stage P34, D-152): two sentences that are one instruction, kept together for `effect.shuffle-reveal-top`.
 */
const SHUFFLE_THEN_REVEAL =
  /^the owner of [^.]* shuffles it into their library, then reveals the top card of their library\.$/i;
const IF_ITS_CARD_PUT_ONTO = /^if it['’]s an? [^.,]* card, they put it onto the battlefield\.$/i;

/**
 * "Choose target creature. Its owner shuffles it into their library, then investigates." (Blink): "it" is the creature the first sentence chose, so the two are one instruction
 * (`effect.owner-shuffles-target`).
 */
const ITS_OWNER_SHUFFLES_IT = /^its owner shuffles it into their library, then investigates\.$/i;

/**
 * "Choose target artifact or enchantment. Its owner shuffles it into their library." (Deglamer, Unravel the Aether, Living Library): the same instruction without the Clue
 * (`effect.owner-shuffles-target`). The first sentence is only the choice of the target, a permanent phrase with no further sentence of its own.
 */
const CHOOSE_TARGET_PERMANENT = /(?:^|: )choose target [^.:,]*\.$/i;
const ITS_OWNER_SHUFFLES_IT_PLAIN = /^its owner shuffles it into their library\.$/i;

/**
 * "You may have an opponent gain control of it. If you do, it's goaded for as long as they control it." (Vislor Turlough): one instruction
 * (`effect.offer-opponent-control-and-goad`).
 */
const OFFER_AN_OPPONENT_CONTROL = /(?:^|, )(?:you may )?have an opponent gain control of it\.$/i;
const IF_YOU_DO_GOADED_WHILE_THEY_CONTROL =
  /^if you do, it['’]s goaded for as long as they control it\.$/i;

/**
 * "Look at the top card of your library. If it's a creature card of the chosen type, you may reveal it and put it into your hand."
 * (stage P34, D-152): two sentences that are one instruction, kept together for `effect.look-top-take`.
 */
const LOOK_AT_TOP_CARD = /^look at the top card of your library\.$/i;
const IF_ITS_CARD_MAY_TAKE =
  /^if it['’]s an? (?:[^.,]* )?card(?: of the chosen type)?, you may reveal it and put it into your hand\.$/i;
/**
 * "Look at the top card of your library. You may exile it face down." (Urianger Augurelt, CR 701.20, 406.3): the second sentence says what is done with the card the first one looked at, so
 * the two are one instruction, kept together for `effect.look-top-may-exile-face-down`.
 */
const YOU_MAY_EXILE_IT_FACE_DOWN = /^you may exile it face down\.$/i;
/**
 * "Until end of turn, you may play cards exiled with ~. Spells you cast this way cost {2} less to cast." (Urianger Augurelt, CR 601.2f): "this way" is the permission the first sentence gives,
 * so the two are one instruction, kept together for `effect.may-play-exiled-with-self-less`.
 */
const UNTIL_EOT_PLAY_CARDS_EXILED_WITH = /^until end of turn, you may play cards exiled with ~\.$/i;
const SPELLS_CAST_THIS_WAY_COST_LESS = /^spells you cast this way cost \{\d+\} less to cast\.$/i;
/** "If you don't put the card into your hand, put it on the bottom of your library." (Vivien's Grizzly, issue 345): the third sentence of the instruction of `LOOK_AT_TOP_CARD`. */
const ELSE_BOTTOM_OF_LIBRARY =
  /^if you don['’]t put the card into your hand, (?:put it on the bottom of your library|you may put it into your graveyard)\.$/i;

/**
 * "Each player exiles a card from their graveyard. When one or more nonland cards are exiled this way, put that many +1/+1 counters on target attacking creature."
 * (stage P70, D-231, CR 603.12): the reflexive ability counts what the first sentence exiled, so the two are read as one instruction.
 */
const EACH_PLAYER_EXILES = /^each player exiles a card from their graveyard\.$/i;
const WHEN_NONLAND_EXILED =
  /^when one or more nonland cards are exiled this way, put that many [^.]*\.$/i;

/**
 * "Exile target card from a graveyard. When a creature card is exiled this way, put a +1/+1 counter on target creature you control." (Agatha's Soul Cauldron, CR 603.12): the
 * reflexive ability reads what the first sentence exiled, one instruction (`effect.exile-card-then-counter`).
 */
const EXILE_TARGET_GRAVEYARD_CARD = /(?:^|: )exile target card from a graveyard\.$/i;
const WHEN_CREATURE_CARD_EXILED = /^when a creature card is exiled this way, put a [^.]*\.$/i;

/**
 * "Each player reveals the top card of their library. For each nonland card revealed this way, you create a Map token." (Storm Fleet Negotiator, CR 701.20a, 608.2c): the second sentence
 * counts the cards the first one revealed, so the two are read as one instruction.
 */
const EACH_PLAYER_REVEALS_TOP = /^each player reveals the top card of their library\.$/i;
/**
 * "Whenever ~ attacks, each player chooses a card name. Then each player reveals the top card of their library. If the card a player revealed has the name they chose, that player puts it
 * into their hand. If it doesn't, that player puts it on the bottom of their library." (Conundrum Sphinx, CR 101.4, 201.4, 701.20a): the reveal reads the names, and the last two sentences
 * the card revealed, so the four are read as one instruction (`effect.each-player-names-then-reveals-top`).
 */
const EACH_PLAYER_CHOOSES_CARD_NAME = /(?:^|, )each player chooses a card name\.$/i;
const THEN_EACH_PLAYER_REVEALS_TOP = /^then each player reveals the top card of their library\.$/i;
const IF_REVEALED_CHOSEN_NAME_HAND =
  /^if the card a player revealed has the name they chose, that player puts it into their hand\.$/i;
const IF_NOT_THAT_PLAYER_BOTTOM =
  /^if it doesn['’]t, that player puts it on the bottom of their library\.$/i;
/** "When you cast this spell, each player reveals the top card of their library. ~ enters with X +1/+1 counters on it, where X is the total mana value of all cards revealed this way." (Naya Soulbeast): one instruction, `effect.reveal-top-enters-with-total-mana-value`. */
/** From the Ashes: the search for each land destroyed and the shuffle of the players who searched, one instruction (`effect.each-destroyed-land-controller-searches`). */
const FOR_EACH_LAND_DESTROYED_SEARCH =
  /^for each land (?:destroyed|sacrificed) this way, its controller may search their library for a basic land card and put it onto the battlefield(?: tapped)?\.$/i;
const EACH_WHO_SEARCHED_SHUFFLES =
  /^then each player who searched their library this way shuffles\.$/i;
/** Magus of the Arena: the two creatures tapped and their fight, one instruction (`effect.tap-fight-opponent-choice`). */
const TAP_MINE_AND_OPPONENT_CHOICE =
  /(?:^|: )tap target creature you control and target creature of an opponent['’]s choice they control\.$/i;
const THOSE_CREATURES_FIGHT = /^those creatures fight each other\.$/i;
/** Goblin Welder: the two targets and the swap that needs both, one instruction (`effect.swap-artifact-with-graveyard-card`). */
const CHOOSE_ARTIFACT_AND_GRAVEYARD_CARD =
  /(?:^|: )choose target artifact a player controls and target artifact card in that player['’]s graveyard\.$/i;
const IF_BOTH_LEGAL_SWAP =
  /^if both targets are still legal as this ability resolves, that player simultaneously sacrifices the artifact and returns the artifact card to the battlefield\.$/i;
const ENTERS_WITH_TOTAL_MV_REVEALED =
  /^~ enters with X \+1\/\+1 counters on it, where X is the total mana value of all cards revealed this way\.$/i;
const FOR_EACH_NONLAND_REVEALED_TOKEN =
  /^for each nonland card revealed this way, you create [^.]*\.$/i;
/**
 * "Each player reveals the top card of their library. For each creature card revealed this way, create a token that's a copy of that card, except it's 1/1, ... If no creature cards were
 * revealed this way, return ~ to its owner's hand." (Haunting Imitation, CR 701.20a, 608.2c): the second and the third sentence count the cards the first one revealed, so the three are read
 * as one instruction.
 */
const FOR_EACH_CREATURE_REVEALED_COPY =
  /^for each creature card revealed this way, create a token that['’]s a copy of that card, except [^.]*\.$/i;
const IF_NO_CREATURE_REVEALED_RETURN =
  /^if no creature cards were revealed this way, return ~ to its owner['’]s hand\.$/i;

/**
 * "For each player, you choose from among the permanents that player controls an artifact, a creature, an enchantment, and a planeswalker. Then each player sacrifices all other
 * nonland permanents they control." (stage P70, D-231): the sacrifice is of what was not chosen, so the two sentences are read as one instruction.
 */
const FOR_EACH_PLAYER_CHOOSE =
  /^for each player, you choose from among the permanents that player controls [^.]*\.$/i;
const THEN_SACRIFICE_OTHERS =
  /^then each player sacrifices all other nonland permanents they control\.$/i;
/**
 * "For each player, choose a creature that player controls. Each player sacrifices all creatures they control not chosen this way." (The Eternal Wanderer, CR 608.2d, 701.21a): the
 * sacrifice is of what was not chosen, so the two sentences are read as one instruction.
 */
const FOR_EACH_PLAYER_CHOOSE_CREATURE =
  /^for each player, choose a creature that player controls\.$/i;
const SACRIFICE_CREATURES_NOT_CHOSEN =
  /^each player sacrifices all creatures they control not chosen this way\.$/i;

/**
 * "Each player puts a vow counter on a creature they control and sacrifices the rest. Each of those creatures can't attack you or planeswalkers you control for as long as it has a vow
 * counter on it." (Promise of Loyalty, issue 89, CR 122.1, 508.1a, 611.2b): "those creatures" are the ones that got the counter, so the two sentences are read as one instruction.
 */
const EACH_PLAYER_VOW_KEEP =
  /^each player puts an? [a-z]+ counter on a creature they control and sacrifices the rest\.$/i;
/**
 * "Each player chooses a creature they control. Destroy the rest." (Divine Reckoning, CR 101.4, 701.8): "the rest" are the permanents not chosen, so the two sentences are read as one
 * instruction.
 */
const EACH_PLAYER_CHOOSES_ONE_THEY_CONTROL =
  /^each player chooses an? (?:artifact|creature|enchantment|land|planeswalker|battle) they control\.$/i;
/**
 * "Each opponent chooses a creature they control. You gain control of those creatures." (Riches, CR 101.4, 608.2d, 613.1b): "those creatures" are the ones the first sentence has each
 * opponent choose, so the two sentences are one instruction (`effect.each-opponent-chooses-gain-control`).
 */
const EACH_OPPONENT_CHOOSES_ONE_THEY_CONTROL =
  /^each opponent chooses an? (?:artifact|creature|enchantment|land|planeswalker) they control\.$/i;
const YOU_GAIN_CONTROL_OF_THOSE = /^you gain control of those [a-z]+\.$/i;
const THOSE_CREATURES_CANT_ATTACK_YOU =
  /^each of those creatures can['’]t attack you or planeswalkers you control for as long as it has an? [a-z]+ counter on it\.$/i;

/**
 * "At the beginning of combat on each opponent's turn, they may pay {2}. If they don't, creatures they control can't attack Jaces you control this turn." (Jace, Multiverse Architect,
 * issue 81, CR 118.12a, 508.1a): the second sentence says what happens when the player does not pay the first one asks, so the two are read as one instruction.
 */
const THEY_MAY_PAY = /(?:^|, )they may pay (?:\{[^}]+\})+\.$/i;
/**
 * "At the beginning of combat on each opponent's turn, if you're the monarch, that opponent may pay {X}, where X is the number of cards in their hand. If they don't, they can't attack you
 * this combat." (Champions of Minas Tirith, CR 118.12a, 508.1a): the same pair of sentences, read as one instruction (`effect.pay-hand-or-cant-attack-you`).
 */
const THAT_OPPONENT_MAY_PAY_HAND =
  /(?:^|, )that opponent may pay \{X\}, where X is the number of cards in their hand\.$/i;
const IF_THEY_DONT_CANT_ATTACK_YOU_COMBAT =
  /^if they don['’]t, they can['’]t attack you this combat\.$/i;
/**
 * "At the beginning of combat on enchanted opponent's turn, that player may pay {1} for each artifact they control. If they don't, creatures can't attack this combat." (Overencumbered,
 * CR 118.12a, 508.1a): the same pair of sentences, read as one instruction (`effect.pay-count-or-cant-attack`).
 */
const THAT_PLAYER_MAY_PAY_COUNT =
  /(?:^|, )that player may pay \{1\} for each [a-z]+ they control\.$/i;
const IF_THEY_DONT_CREATURES_CANT_ATTACK_COMBAT =
  /^if they don['’]t, creatures can['’]t attack this combat\.$/i;
/**
 * "Whenever an opponent draws a card, that player may pay {2}. If the player doesn't, you create a Treasure token." (Smothering Tithe, CR 118.12a): the second sentence says what happens when
 * the player the first asks does not pay, so the two are read as one instruction (`effect.that-player-may-pay-else-create-token`).
 */
const THAT_PLAYER_MAY_PAY_COST = /(?:^|, )that player may pay (?:\{[^}]+\})+\.$/i;
const IF_THE_PLAYER_DOESNT_YOU_CREATE =
  /^if (?:the player|they|that player) (?:doesn['’]t|don['’]t), you create [^.]*\.$/i;
/** "... they may pay {2}. If they don't, you may copy that spell. You may choose new targets for the copy." (Wandering Archaic, CR 118.12a): read as one instruction. */
const IF_THEY_DONT_COPY =
  /^if they don['’]t, you may copy that spell\.(?: you may choose new targets for the copy\.)?$/i;
/** "Each player looks at the top five cards of their library and may reveal ... Each player puts the cards they revealed ..." (Explore the Vastlands): read as one instruction. */
const EACH_PLAYER_LOOKS_AND_MAY_REVEAL =
  /^each player looks at the top [a-z]+ cards of their library and may reveal a land card and\/or an instant or sorcery card from among them\.$/i;
const EACH_PLAYER_PUTS_REVEALED =
  /^each player puts the cards they revealed this way into their hand and the rest on the bottom of their library in a random order\.$/i;
const IF_THEY_DONT_CANT_ATTACK =
  /^if they don['’]t, creatures they control can['’]t attack [\p{L}]+ you control this turn\.$/iu;

/**
 * "When ~ enters, reveal cards from the top of your library until you reveal X creature cards, where X is the number of opponents you have. Put those creature cards onto the battlefield,
 * then shuffle." and "For each of those permanents, choose a different opponent. Each opponent gains control of the permanent for which they were chosen." (Dack Fayden, issue 81): each
 * pair is one instruction, kept together for `effect.reveal-until-opponents` and `effect.assign-control-to-opponents`.
 */
const REVEAL_UNTIL_OPPONENTS_FIRST =
  /(?:^|, )reveal cards from the top of your library until you reveal X creature cards, where X is the number of opponents you have\.$/i;
const PUT_THOSE_CREATURES_SHUFFLE =
  /^put those creature cards onto the battlefield, then shuffle\.$/i;
const FOR_EACH_PERMANENT_DIFFERENT_OPPONENT =
  /^for each of those permanents, choose a different opponent\.$/i;
const EACH_OPPONENT_GAINS_CONTROL =
  /^each opponent gains control of the permanent for which they were chosen\.$/i;

/**
 * "For each opponent, choose an artifact or land that player controls. Destroy the chosen permanents." (Ultimate Magic: Meteor, CR 608.2d): the destruction is of the permanents the
 * first sentence has the controller choose, so the two are read as one instruction (the first may follow the comma of a condition).
 */
const FOR_EACH_OPPONENT_CHOOSE =
  /(?:^|, )for each opponent, choose an? [^.,]* that player controls\.$/i;
const DESTROY_THE_CHOSEN_PERMANENTS = /^destroy the chosen permanents\.$/i;
/** "... choose a creature with the greatest power among creatures that player controls. Destroy those creatures." (Highcliff Felidar, CR 608.2d): the destruction of the creatures just chosen. */
const DESTROY_THOSE_CREATURES = /^destroy those creatures\.$/i;
/** "... choose a nonland permanent that player controls. Destroy one of them chosen at random." (Chaos Defiler, CR 608.2d, 701.8): the destruction of one of the permanents just chosen. */
const DESTROY_ONE_OF_THEM_AT_RANDOM = /^destroy one of them chosen at random\.$/i;

/**
 * "For each opponent, choose up to one target artifact or enchantment that player controls. For each permanent chosen this way, its controller may exile it. Then if one or more of the chosen
 * permanents are still on the battlefield, you search your library for up to that many land cards, put them onto the battlefield tapped, then shuffle." (Disorienting Choice, CR 608.2d): the
 * three sentences are one instruction, the second and third being about the permanents the first has chosen.
 */
const FOR_EACH_OPPONENT_CHOOSE_TARGET =
  /^for each opponent, choose up to one target [^.,]* that player controls\.$/i;
const CONTROLLER_MAY_EXILE_EACH_CHOSEN =
  /^for each permanent chosen this way, its controller may exile it\.$/i;
/**
 * "Exile all attacking creatures target player controls. That player may search their library for that many basic land cards, put those cards onto the battlefield tapped, then shuffle."
 * (Settle the Wreckage, issue 1052, CR 608.2c): the second sentence is about the player the first targets and the creatures it exiled, so the two are one instruction
 * (`effect.exile-group-that-player-searches-that-many`).
 */
const EXILE_ALL_TARGET_PLAYER_CONTROLS = /^exile all [^.]* target (?:player|opponent) controls\.$/i;
const THAT_PLAYER_SEARCHES_THAT_MANY =
  /^that player may search their library for that many basic land cards, put those cards onto the battlefield tapped, then shuffle\.$/i;
const DEALS_DAMAGE_TO_EACH_OF_THOSE = /^~ deals (?:x|\d+) damage to each of those creatures\.$/i;
/**
 * "Choose any target, then choose another target for each time ~ was kicked. ~ deals X damage to each of them." (Comet Storm, CR 702.33c, 601.2b-c, 120.3): the damage is dealt to the
 * targets the first sentence declares, so the two sentences are read as one instruction (`effect.choose-kick-targets-deal-damage`).
 */
const CHOOSE_TARGET_PER_KICK =
  /^choose any target, then choose another target for each time ~ was kicked\.$/i;
const DEALS_DAMAGE_TO_EACH_OF_THEM = /^~ deals (?:x|\d+) damage to each of them\.$/i;
/**
 * "Choose target creature, then choose another target creature for each time ~ was kicked. Put X +1/+1 counters on each of them." (Strength of the Tajuru, CR 702.33c, 601.2b-c, 122.6):
 * the counters go on the creatures the first sentence declares (`effect.choose-kick-creature-targets-put-counters`).
 */
const CHOOSE_CREATURE_PER_KICK =
  /^choose target creature, then choose another target creature for each time ~ was kicked\.$/i;
const PUT_COUNTERS_ON_EACH_OF_THEM = /^put (?:x|a|an|\w+) [^.,]* counters? on each of them\.$/i;
const THEN_IF_CHOSEN_STILL_SEARCH =
  /^then if one or more of the chosen permanents are still on the battlefield, you search your library for up to that many land cards, put them onto the battlefield tapped, then shuffle\.$/i;

/**
 * "Exile the top card of your library. You may play that card until you exile another card with ~." (Furious Rise, CR 607.2a): the permission is of the card the permanent exiled
 * with this ability and ends as it exiles another, so the two sentences are read as one instruction (the first may follow the comma of a condition).
 */
const EXILE_TOP_CARD_SENTENCE = /(?:^|, )exile the top card of your library\.$/i;
const PLAY_UNTIL_EXILE_ANOTHER =
  /^you may play (?:that card|it) until you exile another card with ~\.$/i;
/**
 * "..., you may exile the top card of your library. If you do, you may play that card until you exile another card with ~." (Superior Foes of Spider-Man, CR 607.2a, 608.2c): the same permission,
 * after an offer to exile the card; the two sentences are read as one instruction.
 */
const MAY_EXILE_TOP_CARD_SENTENCE = /(?:^|, )you may exile the top card of your library\.$/i;
const IF_YOU_DO_PLAY_UNTIL_EXILE_ANOTHER =
  /^if you do, you may play (?:that card|it) until you exile another card with ~\.$/i;

/**
 * "An opponent chooses one of the exiled cards. You put that card on the bottom of your library and return the other to the battlefield tapped." (stage P72, D-232): the second
 * sentence says what happens to the card the first one makes the opponent choose, so the two are read as one instruction.
 */
const OPPONENT_CHOOSES_EXILED = /^an opponent chooses one of the exiled cards\.$/i;
const PUT_THAT_CARD_BOTTOM_RETURN_OTHER =
  /^you put that card on the bottom of your library and return the other to the battlefield tapped\.$/i;

/**
 * "Choose a creature card in an opponent's graveyard, then that player chooses a creature card in your graveyard. You may return those cards to the battlefield under their
 * owners' control." (stage P69, D-272): "those cards" are the two chosen, so the two sentences are read as one instruction (the first may follow the comma of a trigger).
 */
const CHOOSE_GRAVEYARD_PAIR =
  /(?:^|, )choose an? [^.,]* card in an opponent['’]s graveyard, then that player chooses an? [^.,]* card in your graveyard\.$/i;
const MAY_RETURN_THOSE_CARDS =
  /^you may return those cards to the battlefield under their owners['’] control\.$/i;

/**
 * "Exile the top four cards of your library in a face-down pile, then exile the top four cards of your library in a face-up pile. An opponent chooses one of those piles. Put that pile into
 * your graveyard. Look at the cards in the other pile." (Prismari deck group 3, D-663, CR 700.3, 406.3): four sentences that are one instruction, kept together for `effect.exile-two-piles`.
 */
const EXILE_TWO_PILES_FIRST =
  /^exile the top [^.]* cards of your library in a face-down pile, then exile the top [^.]* cards of your library in a face-up pile\.$/i;
const OPPONENT_CHOOSES_ONE_PILE = /^an opponent chooses one of those piles\.$/i;
const PUT_THAT_PILE_GRAVEYARD = /^put that pile into your graveyard\.$/i;
const LOOK_AT_OTHER_PILE = /^look at the cards in the other pile\.$/i;
/**
 * "Shuffle your library, then reveal cards from the top of it until you reveal a nonland card. Exile that card and put the rest on the bottom of your library in a random order."
 * (Creative Technique, D-664, CR 701.24, 701.20, 701.13): the second sentence says what is done with the card the first one reveals, so the two are read as one instruction
 * (`effect.shuffle-reveal-until-exile`).
 */
const SHUFFLE_THEN_REVEAL_UNTIL =
  /^shuffle your library, then reveal cards from the top of it until you reveal a [^.]*\.$/i;
const EXILE_THAT_CARD_REST_BOTTOM =
  /^exile that card and put the rest on the bottom of your library in a random order\.$/i;
/**
 * "Whenever a creature you control deals combat damage to a player this turn, copy the exiled card. You may cast the copy without paying its mana cost." (Surge to Victory, D-662,
 * CR 603.7, 707.12): the second sentence is what is done with the copy of the first, so the two are read as one delayed ability (`effect.delayed-combat-damage-copy-exiled`).
 */
const WHENEVER_COPY_EXILED_CARD = /^whenever a [^.]*, copy the exiled card\.$/i;
/**
 * "Exile a card from your graveyard at random. You may play the exiled card this turn." (stage P75, D-235): "the exiled card" is the one the first sentence exiled, so the two
 * are read as one instruction.
 */
const EXILE_AT_RANDOM = /(?:^|, then )exile a card from your graveyard at random\.$/i;
const PLAY_THE_EXILED_CARD = /^you may play the exiled card this turn\.$/i;

/**
 * "You may cast target instant or sorcery card from a graveyard, and mana of any type can be spent to cast that spell. If that spell would be put into a graveyard, exile it
 * instead." (D-350 to D-352 and D-354, CR 614.1a): "that spell" is the one cast, so the second sentence is a rider of the first and the two are read as one instruction
 * (`effect.cast-graveyard-card`; the first may follow the comma of a trigger).
 */
const CAST_TARGET_FROM_GRAVEYARD =
  /(?:^|, )you may cast target [^.,]* cards?(?: with mana value X)? from a graveyard(?:, and mana of any type can be spent to cast that spell| without paying its mana cost)?\.$/i;
const EXILE_THAT_SPELL_INSTEAD =
  /^if that spell would be put into a graveyard, exile it instead\.$/i;

/**
 * "You may cast target instant or sorcery card from an opponent's graveyard without paying its mana cost. If that spell would be put into their graveyard, exile it instead." (Arcane Heist, CR 614.1a):
 * the second sentence is a rider of the cast the first one allows (`effect.cast-opponent-graveyard-card-free`), so the two are read as one instruction.
 */
const CAST_FROM_OPPONENT_GRAVEYARD_FREE =
  /(?:^|, )you may cast target [^.,]* cards? from an opponent['’]s graveyard without paying its mana cost\.$/i;
const EXILE_THAT_SPELL_INSTEAD_THEIR =
  /^if that spell would be put into their graveyard, exile it instead\.$/i;

/**
 * "Whenever ~ deals combat damage to a player, you may cast target instant or sorcery card from that player's graveyard without paying its mana cost. If that spell would be put into a
 * graveyard, exile it instead." (Wrexial, the Risen Deep, CR 614.1a): the second sentence is a rider of the cast the first allows (`effect.cast-that-players-graveyard-card-free`).
 */
const CAST_FROM_THAT_PLAYERS_GRAVEYARD_FREE =
  /(?:^|, )you may cast target [^.,]* cards? from that player['’]s graveyard without paying its mana cost\.$/i;

/**
 * "For each opponent, you may cast up to one target instant or sorcery card from that player's graveyard without paying its mana cost. If a spell cast this way would be put into a
 * graveyard, exile it instead." (First Flight deck, CR 614.1a): "a spell cast this way" is each spell the first sentence cast, so the second sentence is a rider of the first and the
 * two are read as one instruction (`effect.cast-per-opponent-graveyard-free`; the first may follow the comma of a trigger).
 */
const CAST_PER_OPPONENT_FREE =
  /(?:^|, )for each opponent, you may cast up to one target [^.,]* cards? from that player['’]s graveyard without paying its mana cost\.$/i;
const EXILE_A_SPELL_CAST_THIS_WAY_INSTEAD =
  /^if a spell cast this way would be put into a graveyard, exile it instead\.$/i;

/**
 * "You may cast target instant or sorcery card from your graveyard this turn. If that spell would be put into your graveyard, exile it instead." (D-359, CR 614.1a, Vohar,
 * Vodalian Desecrator): the same rider on the permission to cast a card of your own graveyard (`effect.may-cast`), so the two sentences are one instruction.
 */
const MAY_CAST_FROM_YOUR_GRAVEYARD =
  /(?:^|, )you may cast target [^.,]* cards? from your graveyard (?:this turn|until end of turn)\.$/i;
const EXILE_THAT_SPELL_INSTEAD_YOUR =
  /^if that spell would be put into your graveyard, exile it instead\.$/i;
/**
 * "When this creature enters, you may cast an instant or sorcery spell with mana value less than or equal to the number of Spirits you control from a graveyard without paying its mana
 * cost. If that spell would be put into a graveyard, exile it instead." (issue 178, Spectral Arcanist, CR 118.9, 614.1a): the second sentence is a rider of the cast the first one allows
 * (`effect.cast-any-graveyard-spell-spirits-free`).
 */
const CAST_ANY_GRAVEYARD_SPELL_SPIRITS =
  /(?:^|, )(?:you may )?cast an instant or sorcery spell with mana value less than or equal to the number of spirits you control from a graveyard without paying its mana cost\.$/i;
/**
 * "When this creature enters, you may cast target instant or sorcery card with mana value 3 or less from your graveyard without paying its mana cost. If that spell would be put into your
 * graveyard, exile it instead." (issue 144, Goblin Dark-Dwellers, CR 118.9, 614.1a): the second sentence is a rider of the cast the first one allows (`effect.cast-own-graveyard-card-free`).
 */
const CAST_SPELL_FROM_YOUR_GRAVEYARD_FREE =
  /(?:^|, )you may cast an instant or sorcery spell from your graveyard with mana value [1-9] or less without paying its mana cost\.$/i;
/**
 * "Whenever one or more opponents lose life, you may cast target instant or sorcery card from your graveyard. If that spell would be put into your graveyard, exile it instead." (Scions &
 * Spellcraft deck, group G, CR 601.2, 614.1a): the rider of a cast that pays the mana cost (`effect.cast-own-graveyard-card`), so the two sentences are one instruction.
 */
const CAST_FROM_YOUR_GRAVEYARD_PAID =
  /(?:^|, )you may cast target [^.,]* cards?(?: with mana value (?:less than or equal to (?:~['’]s|his|her) power|\d+ or less))? from your graveyard\.$/i;
const CAST_FROM_YOUR_GRAVEYARD_FREE =
  /(?:^|, )you may cast target [^.,]* cards? [^.,]*from your graveyard without paying its mana cost\.$/i;

/**
 * "You may cast target creature card in a graveyard this turn. When you cast it this turn, ~ gains all activated abilities of that card until end of turn." (issue 159, CR 603.7,
 * Havengul Lich): the rider is a delayed ability of the permission (`effect.may-cast-any-graveyard`), so the two sentences are one instruction.
 */
const MAY_CAST_IN_A_GRAVEYARD =
  /(?:^|, )you may cast target [^.,]* cards? in a graveyard (?:this turn|until end of turn)\.$/i;
const WHEN_CAST_IT_GAINS_ABILITIES =
  /^when you cast it this turn, ~ gains all activated abilities of that card until end of turn\.$/i;

/**
 * "Each Horror you control gains all activated abilities of target artifact an opponent controls until end of turn. You may spend blue mana as though it were mana of any color to
 * activate those abilities." (Grell Philosopher, CR 609.4b, 602.2b): the second sentence says how the abilities the first gives are paid for, so the two are one instruction
 * (`effect.gain-abilities-of-target`).
 */
const GAINS_ABILITIES_OF_TARGET =
  /(?:^|, )each [^.,]* gains all activated abilities of target [^.,]* until end of turn\.$/i;
const SPEND_BLUE_AS_ANY_COLOR =
  /^you may spend blue mana as though it were mana of any color to activate those abilities\.$/i;

/**
 * "Choose target card exiled with ~. You may cast that card this turn without paying its mana cost. If that spell would be put into a graveyard, put it on the bottom of its owner's library
 * instead." (Lorehold group 2, issue 86, CR 607.2a, 601.2, 118.9, 614.1a): "that card" is the target of the first sentence and "that spell" the one cast with the permission of the second, so
 * the three sentences (or the first two, with no rider) are one instruction (`effect.cast-exiled-with-self`).
 */
const CHOOSE_EXILED_WITH = /(?:^|: )choose target card exiled with ~\.$/i;

/**
 * "Surveil 2, then choose an instant or sorcery card in your graveyard. You may cast it this turn. If that spell would be put into your graveyard, exile it instead." (Mission Briefing, CR 608.2d,
 * 601.2, 614.1a): "it" is the card chosen by the first sentence and "that spell" the one cast with the permission of the second, so the three sentences (or the first two, with no rider) are one
 * instruction (`effect.choose-graveyard-card-may-cast-it`).
 */
const CHOOSE_GRAVEYARD_CARD_SENTENCE = /(?:^|, then )choose an? [^.:]+ card in your graveyard\.$/i;
const MAY_CAST_IT_THIS_TURN = /^you may cast it this turn\.$/i;
const MAY_CAST_THAT_FREE = /^you may cast that card this turn without paying its mana cost\.$/i;
const BOTTOM_RIDER =
  /^if that spell would be put into a graveyard, put it on the bottom of its owner['’]s library instead\.$/i;

/**
 * "When ~ enters, each player chooses two nontoken, non-Vehicle creatures they control. Exile them until ~ leaves the battlefield." (Foreboding Steamboat, CR 610.3, 101.4, 608.2d): the
 * second sentence says what is done with the creatures the first has each player choose, so the two are one instruction (`effect.each-player-chooses-exile-until`).
 */
const EACH_PLAYER_CHOOSES_CREATURES =
  /(?:^|, )each player chooses \w+ [^.]*creatures they control\.$/i;
const EXILE_THEM_UNTIL_LEAVES = /^exile them until ~ leaves the battlefield\.$/i;

/**
 * "That player exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost. Then that player puts the exiled
 * cards that weren't cast this way on the bottom of their library in a random order." (Grima, Saruman's Footman, CR 701.13, 608.2g, 401.4): the cast and the bottom are of the cards the
 * first sentence exiles, so the three are one instruction (`effect.that-player-exiles-until-cast`; the first may follow the comma of a trigger).
 */
const THAT_PLAYER_EXILES_UNTIL =
  /(?:^|, )that player exiles cards from the top of their library until they exile an? [^.,]*\.$/i;
const THEN_THAT_PLAYER_BOTTOM_RANDOM =
  /^then that player puts the exiled cards that weren['’]t cast this way on the bottom of their library in a random order\.$/i;

/**
 * "Each instant and sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost." (CR 702.34a, 118.9): the second sentence says what the
 * flashback the first gives costs, so the two are one instruction (`effect.gain-flashback-from-mana-cost`).
 */
const GAINS_FLASHBACK =
  /^(?:each|target) [^.,]* cards? in your graveyard gains flashback until end of turn\.$/i;
const FLASHBACK_COST_IS_MANA_COST = /^the flashback cost is equal to its mana cost\.$/i;
/**
 * "Target creature card in your graveyard that's an artifact or that has mana value 3 or less gains escape until end of turn. The escape cost is equal to its mana cost plus exile two other
 * cards from your graveyard." (Desdemona, Freedom's Edge, CR 702.138a, 118.9): the second sentence says what the escape the first gives costs, so the two are one instruction
 * (`effect.gain-escape-from-mana-cost`).
 */
const GAINS_ESCAPE_TARGET =
  /^target [^.,]* cards? in your graveyard(?: that['’]s an artifact or that has mana value \d+ or less)? gains escape until end of turn\.$/i;
const ESCAPE_COST_IS_MANA_COST_PLUS =
  /^the escape cost is equal to its mana cost plus exile \w+ other cards? from your graveyard\.$/i;

/**
 * "Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your graveyard." (D-303, CR 700.3):
 * three sentences that are one instruction (what is revealed, who separates it and where each pile goes), kept together so `effect.reveal-separate-piles` reads them as one. Only all
 * three in a row.
 */
const REVEAL_THE_TOP = /^reveal the top [^.]* cards of your library\.$/i;
const SEPARATES_INTO_PILES = /^an opponent separates those cards into two piles\.$/i;
/** Steam Augury (CR 700.3): the reveal and the split by the controller are one sentence, the opponent's choice the next and the two piles the third. */
const REVEAL_AND_SEPARATE_OWN =
  /^reveal the top [^.]* cards of your library and separate them into two piles\.$/i;
const SEARCH_WITH_MANA_VALUE =
  /^search your library for an? \w+ card with mana value \d+, reveal it, and put it into your hand\.$/i;
/** Firemind's Foresight (CR 701.23): the repeats and the one shuffle are sentences of the same instruction. */
const REPEAT_FOR_MANA_VALUES =
  /^then repeat this process for \w+ cards with mana values \d+ and \d+\.$/i;
const THEN_SHUFFLE_ONLY = /^then shuffle\.$/i;
const PUT_THAT_PILE_HAND_OTHER_GRAVEYARD =
  /^put that pile into your hand and the other into your graveyard\.$/i;
/**
 * "Exile up to five target creature cards from graveyards. An opponent separates those cards into two piles. Put all cards from the pile of your choice onto the battlefield under your
 * control and the rest into their owners' graveyards." (Boneyard Parley, CR 700.3): the last two sentences are one instruction on the cards the first exiled
 * (`effect.separate-those-cards-piles-battlefield`).
 */
const PUT_ALL_FROM_CHOSEN_PILE =
  /^put all cards from the pile of your choice onto the battlefield under your control and the rest into their owners['’] graveyards\.$/i;
/**
 * "Each opponent separates the creatures they control into two piles. For each opponent, you choose one of their piles. Each opponent sacrifices the creatures in their chosen pile."
 * (Make an Example, CR 700.3, 701.21): three sentences that are one instruction (who separates what, who chooses and what happens to the pile chosen), kept together so
 * `effect.opponents-separate-creatures-sacrifice` reads them as one. Only all three in a row.
 */
const OPPONENTS_SEPARATE_CREATURES =
  /^each opponent separates the creatures they control into two piles\.$/i;
/**
 * "Choose target player and another target player. The first player controls the second player during ..." (Cruel Entertainment, CR 723.1) and "Starting with you, each player
 * separates all permanents they control into three piles. Then each player chooses one of their piles at random ..." (Whims of the Fates, CR 700.3): two sentences that are one
 * instruction, kept together so `effect.mutual-turn-control` and `effect.separate-piles-sacrifice-random` read them whole. Only both in a row.
 */
const CHOOSE_TWO_PLAYERS = /^choose target player and another target player\.$/i;
const CONTROL_EACH_OTHER =
  /^the first player controls the second player during the second player['’]s next turn, /i;
const SEPARATES_ALL_PERMANENTS =
  /^starting with you, each player separates all permanents they control into three piles\.$/i;
const SACRIFICE_RANDOM_PILE =
  /^then each player chooses one of their piles at random and sacrifices those permanents\.$/i;
const YOU_CHOOSE_ONE_OF_THEIR_PILES = /^for each opponent, you choose one of their piles\.$/i;
const SACRIFICE_CHOSEN_PILE = /^each opponent sacrifices the creatures in their chosen pile\.$/i;
/**
 * "Reveal the top X cards of your library. Put all land cards from among them onto the battlefield tapped and the rest on the bottom of your library in a random order." (Quandrix
 * Unlimited deck, group D2, Animist's Awakening, CR 701.20): the second sentence says what is done with the cards the first one reveals, so the two are one instruction
 * (`effect.reveal-put-all`).
 */
/**
 * "Reveal the top eight cards of your library. Put up to two noncreature artifact cards with total mana value less than or equal to the sacrificed artifact's mana value from among them onto
 * the battlefield and the rest on the bottom of your library in a random order." (Smelting Vat, CR 701.20a, 202.3): the second sentence is what is done with the cards the first reveals, read as
 * one instruction (`effect.reveal-put-total-sacrificed`).
 */
const PUT_UP_TO_TOTAL_SACRIFICED =
  /^put up to \w+ noncreature artifact cards with total mana value less than or equal to the sacrificed artifact['’]s mana value from among them onto the battlefield and the rest on the bottom of your library in a random order\.$/i;
/**
 * "Reveal the top seven cards of your library. Put all enchantment cards from among them into your hand and the rest on the bottom of your library in a random order." (Marina Vendrell,
 * Muxus, Torsten, CR 701.20a): the second sentence says what is done with the cards the first reveals, so the two are one instruction (`effect.reveal-put-from-among-bottom`).
 */
const PUT_ALL_OR_ANY_FROM_AMONG_BOTTOM =
  /^put (?:all|any number of) [^.]* cards(?: with mana value \d+ or less)? from among them (?:into your hand|onto the battlefield) and the rest on the bottom of your library in a random order\.$/i;
/** Ojer Kaslem: the middle sentence of a reveal of "that many", one card of each of two kinds (`effect.reveal-that-many-put-one-of-each`). */
const PUT_ONE_OF_EACH_FROM_AMONG =
  /^you may put an? [a-z]+ card and\/or an? [a-z]+ card from among them onto the battlefield\.$/i;
const PUT_ALL_FROM_AMONG =
  /^put all [^.]* cards from among them onto the battlefield tapped and the rest on the bottom of your library in a random order\.$/i;
/**
 * "Reveal the top four cards of your library. Put all land cards revealed this way into your hand and the rest into your graveyard." (Death Toll deck, group C, Mulch, CR 701.20a): the
 * second sentence says what is done with the cards the first one reveals, so the two are one instruction (`effect.reveal-put-all-hand`).
 */
const PUT_ALL_REVEALED_HAND =
  /^put all [^.]* cards revealed this way into your hand and the rest (?:into your graveyard|on the bottom of your library in any order)\.$/i;
/**
 * "Look at the top three cards of your library. Put one of them into your hand and the rest into your graveyard." (Professor Onyx, CR 401.2): one instruction in two sentences
 * (`effect.look-take-one-graveyard`).
 */
const PUT_HAND_REST_GRAVEYARD =
  /^put \w+ of (?:them|those cards) into your hand and the (?:rest|other) into your graveyard\.$/i;
/**
 * "When this creature enters, reveal the top two cards of your library. Put one of them into your hand and the other into your graveyard." (Chrome Courier, CR 701.20a, 608.2c): the
 * second sentence says what is done with the two cards the first one reveals, so the two are one instruction (`effect.reveal-take-one-graveyard`).
 */
const PUT_ONE_OTHER_GRAVEYARD =
  /^put one of them into your hand and the other into your graveyard\.$/i;
/**
 * "Reveal the top four cards of your library. Put any number of legendary cards from among them into your hand and the rest into your graveyard." (Dihada, Binder of Wills, CR 701.20a,
 * 608.2d): the second sentence says what is done with the cards the first one reveals, so the two are one instruction (`effect.reveal-put-any-hand-rest-graveyard`).
 */
const PUT_ANY_NUMBER_HAND_REST_GRAVEYARD =
  /^put any number of legendary cards from among them into your hand and the rest into your graveyard\.$/i;
/**
 * "Reveal the top six cards of your library. Put up to three enchantment cards from among them into your hand and the rest of the revealed cards into your graveyard." (Kruphix's Insight,
 * CR 701.20a, 608.2d): the second sentence says what is done with the cards the first one reveals, so the two are one instruction (`effect.reveal-put-up-to-hand-rest-graveyard`).
 */
const PUT_UP_TO_HAND_REST_REVEALED_GRAVEYARD =
  /^put up to \w+ \w+ cards from among them into your hand and the rest of the revealed cards into your graveyard\.$/i;
const PUT_ONE_PILE =
  /^put one pile into your hand and the other (?:into your graveyard|on the bottom of your library in any order)\.$/i;
/**
 * "Reveal the top X cards of your library. You may put any number of permanent cards with mana value X or less from among them onto the battlefield. Then put all cards revealed this
 * way that weren't put onto the battlefield into your graveyard." (Genesis Wave, CR 701.20a): three sentences that are one instruction, kept together for
 * `effect.reveal-any-permanents-x`. Only all three in a row.
 */
const MAY_PUT_ANY_PERMANENTS_X =
  /^you may put any number of permanent cards with mana value X or less from among them onto the battlefield\.$/i;
const THEN_PUT_REST_GRAVEYARD =
  /^then put all cards revealed this way that weren['’]t put onto the battlefield into your graveyard\.$/i;
/**
 * "Reveal the top X cards of your library. You may put any number of artifact cards with mana value X or less from among them onto the battlefield. Then put all cards revealed this way that
 * weren't put onto the battlefield into your graveyard." (CR 701.20a): the second sentence of `effect.reveal-any-artifacts-x`; the third is `THEN_PUT_REST_GRAVEYARD`.
 */
const MAY_PUT_ANY_ARTIFACTS_X =
  /^you may put any number of artifact cards with mana value X or less from among them onto the battlefield\.$/i;
/**
 * "Reveal the top X cards of your library. You may put any number of Aura cards with mana value X or less from among them onto the battlefield. Then put all cards revealed this way that
 * weren't put onto the battlefield on the bottom of your library in a random order." (Knickknack Ouphe, CR 701.20a): three sentences that are one instruction, kept together for
 * `effect.reveal-any-auras-x`. Only all three in a row.
 */
const MAY_PUT_ANY_AURAS_X =
  /^you may put any number of Aura cards with mana value X or less from among them onto the battlefield\.$/i;
const THEN_PUT_REST_BOTTOM_RANDOM =
  /^then put all cards revealed this way that weren['’]t put onto the battlefield on the bottom of your library in a random order\.$/i;
/**
 * "Each opponent reveals the top card of their library. If any of those cards shares a card type with that spell, copy that spell, you may choose new targets for the copy, and each
 * opponent draws a card. Otherwise, you draw a card." (Gandalf, Westward Voyager, CR 701.20a, 608.2c): three sentences that are one instruction (the first may follow the comma of a
 * trigger), kept together for `effect.opponents-reveal-share-type`. Only all three in a row.
 */
const EACH_OPPONENT_REVEALS_TOP = /(?:^|, )each opponent reveals the top card of their library\.$/i;
const IF_ANY_SHARES_TYPE_COPY =
  /^if any of those cards shares a card type with that spell, copy that spell, you may choose new targets for the copy, and each opponent draws a card\.$/i;
const OTHERWISE_YOU_DRAW = /^otherwise, you draw a card\.$/i;
/**
 * "Reveal the top five cards of your library. You may put a creature or enchantment card from among them into your hand. Put the rest into your graveyard." (D-396, CR 701.20a):
 * the second sentence of the same instruction after `REVEAL_THE_TOP` (the cards are revealed, so "reveal" is not said again), kept together with the rest for `effect.reveal-take`.
 */
const PUT_FROM_AMONG_REVEALED =
  /^you may put [^.]* from among them (?:into your hand|onto the battlefield tapped)\.$/i;
/**
 * "When you cast this spell, reveal the top X cards of your library. You may put a nonland permanent card with mana value X or less from among them onto the battlefield. Then shuffle
 * the rest into your library." (Genesis Hydra, CR 701.20, 701.24): three sentences that are one instruction (what is revealed, the card that may be put onto the battlefield and
 * where the rest go), kept together for `effect.reveal-put-shuffle`. The first may follow the comma of a trigger.
 */
const REVEAL_TOP_LEAD = /(?:^|, )reveal the top [^.]* cards of your library\.$/i;
/**
 * "Whenever ~ deals combat damage to a player, you may reveal that many cards from the top of your library. Put an artifact card revealed this way into your hand and the rest into your
 * graveyard." (Glint Raker, CR 701.20a, 608.2c): the second sentence says what is done with the cards the first one reveals, so the two are read as one instruction
 * (`effect.reveal-that-many-take-hand`; the first may follow the comma of a trigger).
 */
const REVEAL_THAT_MANY =
  /(?:^|, )(?:you may )?reveal that many cards from the top of your library\.$/i;
const PUT_ONE_REVEALED_HAND_REST_GRAVEYARD =
  /^put an? [^.]* card revealed this way into your hand and the rest into your graveyard\.$/i;
/**
 * "{3}{U}, {T}: Look at the top X cards of your library, where X is the greatest mana value among artifacts you control. You may put an artifact card from among them onto the battlefield.
 * Put the rest on the bottom of your library in any order." (Muzzio, Visionary Architect, CR 401.2, 401.4): three sentences that are one instruction
 * (`effect.look-top-x-may-put-battlefield-rest-bottom`); the first may follow the colon of a cost as well as the comma of a trigger.
 */
const LOOK_TOP_X_WHERE_ANYWHERE =
  /(?:^|, |: )(?:you may )?look at the top X cards of your library, where X is [^.]*\.$/i;
const THEN_SHUFFLE_THE_REST = /^then shuffle the rest into your library\.$/i;
/**
 * "Choose creature or land. Reveal the top four cards of your library. Put all cards of the chosen type revealed this way into your hand and the rest into your graveyard." (Winding Way,
 * CR 608.2d, 701.20a): three sentences that are one instruction, kept together for `effect.choose-reveal-put-all-hand`.
 */
const CHOOSE_CREATURE_OR_LAND = /^choose creature or land\.$/i;
const PUT_ALL_CHOSEN_TYPE_HAND =
  /^put all cards of the chosen type revealed this way into your hand and the rest into your graveyard\.$/i;
/**
 * "You and target opponent each reveal the top card of your library. You each lose life equal to the mana value of the card revealed by the other player. You each put the card you
 * revealed into your hand." (CR 701.20a, 119.3): three sentences that are one instruction, kept together for `effect.reveal-top-duel`.
 */
const EACH_REVEAL_TOP = /^you and [^.]* each reveal the top card of your library\.$/i;
const EACH_LOSE_LIFE_OTHER =
  /^you each lose life equal to the mana value of the card revealed by the other player\.$/i;
const EACH_PUT_REVEALED_INTO_HAND = /^you each put the card you revealed into your hand\.$/i;
/**
 * "Scry 3, then reveal the top card of your library. If it's a creature or land card, draw a card." and "Whenever you scry, you may reveal the top card of your library. If a land card
 * is revealed this way, put it onto the battlefield tapped." (Galadriel deck, group 1, CR 701.20): the second sentence says what the card revealed by the first one does, so the two
 * are read as one instruction (`effect.reveal-top-then`; the first may follow the comma of a trigger or of "scry N, then").
 */
const REVEAL_TOP_CARD = /(?:^|, )(?:then )?(?:you may )?reveal the top card of your library\.$/i;
const MAY_CAST_THAT_CARD_AT_MOST =
  /^you may cast that card without paying its mana cost if that spell['’]s mana value is equal to or less than [^.]*\.$/i;
const IF_LAND_MAY_PUT_TAPPED =
  /^if it['’]s a land card, you may put it onto the battlefield tapped\.$/i;
const IF_STILL_ON_TOP_DRAW = /^if that card is still on top of your library, draw a card\.$/i;
/** Yennett, Cryptic Sovereign: the free cast of a revealed card with an odd mana value and the draw when it is not cast, kept with the reveal for `effect.reveal-top-cast-odd-draw`. */
const MAY_CAST_IT_IF_ODD =
  /^you may cast it without paying its mana cost if its mana value is odd\.$/i;
/** Vesuvan Drifter: "If you reveal a creature card this way, ~ becomes a copy of that card until end of turn, except it has flying." kept with the reveal for `effect.reveal-top-become-copy`. */
const IF_REVEALED_BECOME_COPY =
  /^if you reveal an? [^.,]* card this way, (?:~|this creature) becomes a copy of that card until end of turn, except it has [^.]*\.$/i;
/** Profane Transfusion: the exchange of life totals and the token sized by the difference, kept together for `effect.exchange-life-create-horror`. */
const TWO_TARGET_PLAYERS_EXCHANGE_LIFE = /(?:^|, )two target players exchange life totals\.$/i;
const CREATE_HORROR_BY_LIFE_DIFFERENCE =
  /^you create an X\/X colorless Horror artifact creature token, where X is the difference between those players['’] life totals\.$/i;
/** Necropotence: the face-down exile of the top card and its delayed move into the hand, kept together for `effect.exile-top-then-into-hand-at-end-step`. */
const EXILE_TOP_CARD_FACE_DOWN = /(?:^|: )exile the top card of your library face down\.$/i;
const PUT_THAT_CARD_INTO_HAND_AT_END_STEP =
  /^put that card into your hand at the beginning of (?:your|the) next end step\.$/i;
/** Planeswalker's Mischief: the random reveal, the exile of an instant or sorcery card, the free cast while exiled and the return, kept together for `effect.reveal-random-exile-cast-or-return`. */
const REVEALS_AT_RANDOM_FROM_HAND =
  /(?:^|: )target opponent reveals a card at random from their hand\.$/i;
const IF_INSTANT_OR_SORCERY_EXILE_IT = /^if it['’]s an instant or sorcery card, exile it\.$/i;
const MAY_CAST_IT_WHILE_EXILED_FREE =
  /^you may cast it without paying its mana cost for as long as it remains exiled\.$/i;
const RETURN_IF_NOT_CAST_AT_END =
  /^at the beginning of the next end step, if you haven['’]t cast it, return it to its owner['’]s hand\.$/i;
/** Master of Predicaments: the card chosen in the hand, the guess of the player and the free cast when it was wrong, kept together for `effect.guess-mana-value-cast`. */
const CHOOSE_CARD_IN_YOUR_HAND = /(?:^|, )choose a card in your hand\.$/i;
const THAT_PLAYER_GUESSES_MANA_VALUE =
  /^that player guesses whether the card['’]s mana value is greater than 4\.$/i;
const IF_GUESSED_WRONG_CAST_FREE =
  /^if the player guessed wrong, you may cast the card without paying its mana cost\.$/i;
/** The Seventh Doctor: the guess, the free cast and the Clue, kept together for `effect.guess-hand-card`. */
const DEFENDING_PLAYER_GUESSES_ARTIFACTS =
  /^defending player guesses whether that card['’]s mana value is greater than the number of artifacts you control\.$/i;
const IF_THEY_GUESSED_WRONG_CAST_FREE =
  /^if they guessed wrong, you may cast it without paying its mana cost\.$/i;
const IF_NO_SPELL_CAST_INVESTIGATE = /^if you don['’]t cast a spell this way, investigate\.$/i;
/** Psychic Battle: the reveal, the player with the greatest mana value, the tie and the exclusion, kept together for `effect.reveal-top-highest-changes-targets`. */
const EACH_PLAYER_REVEALS_TOP_CARD =
  /(?:^|, )each player reveals the top card of their library\.$/i;
const GREATEST_MAY_CHANGE_TARGETS =
  /^the player who reveals the card with the greatest mana value may change the target or targets\.$/i;
const TIED_TARGETS_REMAIN =
  /^if two or more cards are tied for greatest, the target or targets remain unchanged\.$/i;
const CHANGING_DOES_NOT_TRIGGER =
  /^changing targets this way doesn['’]t trigger abilities of permanents named [^.]+\.$/i;
const IF_NOT_CAST_DRAW = /^if you don['’]t cast it, draw a card\.$/i;
/**
 * "Reveal the top card of your library. You may play that card without paying its mana cost. If you don't, exile it." (Djinn of Wishes, CR 701.20a, 608.2g, 305.1): the offer of the
 * card the reveal shows and what is done with it when it is not played, kept with the reveal for `effect.reveal-top-play-free`.
 */
const MAY_PLAY_THAT_CARD_FREE =
  /^you may (?:play|cast) (?:that card|it) without paying its mana cost\.$/i;
const IF_YOU_DONT_EXILE_OR_HAND = /^if you don['’]t, (?:exile it|put it into your hand)\.$/i;
/**
 * "Reveal the top four cards of your library. You may put a creature card from among them onto the battlefield. It gains "...". Then put the rest of the cards revealed this way on the
 * bottom of your library in any order." (Aethermage's Touch, CR 701.20a, 401.4): the quoted ability stays in the sentence of the rest (the splitter keeps the text after a quote), and
 * the three sentences are one instruction for `effect.reveal-put-onto`.
 */
const GAINS_QUOTED_THEN_REST = /^it gains ["“].*["”] then put the rest [^"“”]*\.$/i;
const MAY_PUT_CREATURE_OR_SPACECRAFT =
  /(?:^|: )you may put a creature or spacecraft card from your hand onto the battlefield\.$/i;
const ENTERS_WITH_COUNTERS_BY_KIND =
  /^it enters with X additional [^.]* counters on it if it['’]s an? [^.]*, where X is [^.]*\.$/i;
// Kellan, Daring Traveler (CR 202.3): "If it's a creature card with mana value 3 or less, ...".
const IF_REVEALED_CARD =
  /^if (?:it['’]s an? [^.,]* card(?: with mana value \d+ or less)?|an? [^.,]* card is revealed this way), [^.]*\.$/i;
/**
 * "Reveal the top card of your library. If it's a creature card, create a 1/1 green Saproling creature token. If it's a land card, put that card onto the battlefield under your control.
 * If it's a noncreature, nonland card, you gain 2 life." (Witherbloom Witchcraft, issue 190, CR 701.20a, 608.2c): one reveal and several "if" sentences about the card it shows, kept
 * together for `effect.reveal-top-branches`. A list of types may hold a comma, which `IF_REVEALED_CARD` does not allow.
 */
const IF_REVEALED_BRANCH = /^if it['’]s an? [^.]*? card, [^.]*\.$/i;
/**
 * "Each player reveals the top card of their library, then draws a card. For each nonland card revealed this way, put a +1/+1 counter on ~." (Federation Fleet deck, Ambassador K'Ehleyr, CR
 * 701.20a, 608.2c): the second sentence counts the cards the first one revealed, so the two are one instruction, kept together for `effect.each-player-reveals-then-draws`.
 */
const EACH_PLAYER_REVEALS_THEN_DRAWS_SENTENCE =
  /(?:^|, )each player reveals the top card of their library, then draws a card\.$/i;
/**
 * "Parley — Whenever ~ attacks, each player reveals the top card of their library. For each nonland card revealed this way, you investigate. Then each player draws a card."
 * (Innocuous Researcher, issue 128, CR 701.20a, 701.16a, 121.1, 608.2c): three sentences that are one instruction, kept together for `effect.parley-investigate`.
 */
const FOR_EACH_NONLAND_REVEALED_INVESTIGATE =
  /^for each nonland card revealed this way, you investigate\.$/i;
const THEN_EACH_PLAYER_DRAWS_A_CARD = /^then each player draws a card\.$/i;
/**
 * "Each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library. Each player puts all artifact, creature, and land cards
 * revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards revealed this way that weren't put onto the battlefield on the bottom of their
 * library." (Warp World, CR 701.24, 701.20a, 401.4): the second sentence is about the cards the first one revealed, so the two are read as one instruction.
 */
const EACH_PLAYER_SHUFFLES_OWNED =
  /^each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library\.$/i;
const EACH_PLAYER_PUTS_REVEALED_STAGES =
  /^each player puts all [^.]* cards revealed this way onto the battlefield, then does the same for [^.]* cards, then puts all cards revealed this way that weren['’]t put onto the battlefield on the bottom of their library\.$/i;
/**
 * "Parley — At the beginning of combat on your turn, each player reveals the top card of their library. For each land card revealed this way, you create a 1/1 green and white Citizen creature
 * token. Then creatures you control get +1/+1 until end of turn for each nonland card revealed this way. Then each player draws a card." (Phabine, Boss's Confidant, CR 701.20a, 608.2c): four
 * sentences that are one instruction, kept together for `effect.parley-citizens-pump`.
 */
const FOR_EACH_LAND_REVEALED_TOKEN = /^for each land card revealed this way, you create [^.]*\.$/i;
const THEN_CREATURES_GET_PER_NONLAND =
  /^then creatures you control get \+1\/\+1 until end of turn for each nonland card revealed this way\.$/i;
/**
 * "Whenever ~ enters or deals combat damage to a player, exile up to one target nonland permanent. For as long as that card remains exiled, its owner may cast it." (Aerial Extortionist,
 * issue 128, CR 608.2c, 611.2b): the second sentence is about the card the first one exiled, so the two are read as one instruction by `effect.exile-owner-may-cast`.
 */
const EXILE_UP_TO_ONE_NONLAND = /(?:^|, )exile up to one target nonland permanent\.$/i;
const OWNER_MAY_CAST_WHILE_EXILED =
  /^for as long as that card remains exiled, its owner may cast it\.$/i;
/**
 * "{T}, Sacrifice X Clues: Target opponent reveals the top X cards of their library. You may put a nonland permanent card with mana value X or less from among them onto the battlefield under
 * your control. That player puts the rest on the bottom of their library in a random order." (Lonis, Cryptozoologist, issue 128, CR 701.20a, 110.2, 401.4): three sentences that are one
 * instruction, kept together for `effect.opponent-reveals-put-nonland`.
 */
const OPPONENT_REVEALS_TOP_X =
  /(?:^|: )target opponent reveals the top X cards of their library\.$/i;
const MAY_PUT_NONLAND_MV_X =
  /^you may put a nonland permanent card with mana value X or less from among them onto the battlefield under your control\.$/i;
const THAT_PLAYER_PUTS_REST_BOTTOM =
  /^that player puts the rest on the bottom of their library in a random order\.$/i;
/**
 * "Target opponent exiles the top X cards of their library, where X is the number of differently named lands you control. You may cast an instant or sorcery spell from among them without
 * paying its mana cost. Then that player puts the rest on the bottom of their library in a random order." (Lieutenant Nyota Uhura, CR 701.13, 608.2g, 401.4): three sentences that are one
 * instruction, kept together for `effect.target-player-exiles-top-x-cast-bottom`.
 */
const TARGET_PLAYER_EXILES_TOP_X_WHERE =
  /(?:^|: )target (?:opponent|player) exiles the top X cards of their library, where X is [^.]*\.$/i;
const THEN_THAT_PLAYER_PUTS_REST_BOTTOM =
  /^then that player puts the rest on the bottom of their library in a random order\.$/i;
const MAY_CAST_INSTANT_SORCERY_FROM_AMONG =
  /^you may cast an instant or sorcery spell from among them without paying its mana cost\.$/i;
/**
 * "Exile the top X cards of your library. You may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost. Then put the exiled instant and
 * sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in a random order." (Muse Vortex, CR 701.13, 608.2g, 118.9, 401.4): three sentences that
 * are one instruction, kept together for `effect.exile-top-x-cast-free-split`.
 */
const EXILE_TOP_X_CARDS = /^exile the top X cards of your library\.$/i;
const MAY_CAST_INSTANT_SORCERY_MV_X_FROM_AMONG =
  /^you may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost\.$/i;
const THEN_PUT_EXILED_INSTANTS_SORCERIES_HAND_REST_BOTTOM =
  /^then put the exiled instant and sorcery cards that weren['’]t cast this way into your hand and the rest on the bottom of your library in a random order\.$/i;
const FOR_EACH_REVEALED_THIS_WAY = /^for each [^.]*? card revealed this way, [^.]*\.$/i;
/**
 * "Otherwise, put that card into your hand." (Coiling Oracle, issue 310, CR 608.2c): the third sentence of the instruction of `REVEAL_TOP_CARD`, the card that is not of the kind goes into the
 * hand, or may go to the bottom of the library (Lurking Predators) or into the graveyard (Kellan, Daring Traveler).
 */
const OTHERWISE_PUT_INTO_HAND =
  /^otherwise, (?:you may )?put (?:that card|it) (?:into your hand|into your graveyard|on the bottom of your library)\.$/i;
/** "Otherwise, draw a card." (Thrasios, Triton Hero, CR 121.1): the third sentence of the same instruction. */
const OTHERWISE_DRAW_A_CARD = /^otherwise, draw a card\.$/i;
/**
 * "Reveal the top card of your library. You may cast it without paying its mana cost if it's a spell with lesser mana value. If you don't cast it, put it into your hand."
 * (CR 701.20a, 608.2g): three sentences that are one instruction (what is revealed, what may be cast and what happens to the card when it is not), kept together so
 * `effect.reveal-top-cast` reads them as one. Only all three in a row (the first may follow the comma of a trigger).
 */
const MAY_CAST_IF_LESSER =
  /^you may cast it without paying its mana cost if it['’]s a spell with lesser mana value\.$/i;
const ELSE_CAST_INTO_HAND = /^if you don['’]t cast it, put it into your hand\.$/i;
/** Rashmi and Ragavan (CR 608.2g): the exile, the offer to cast free and the later permission are one instruction about the card exiled. */
const EXILE_OPPONENT_TOP_AND_TREASURE =
  /(?:^|, )exile the top card of target opponent['’]s library and create a treasure token\.$/i;
const MAY_CAST_EXILED_IF_UNDER_ARTIFACTS =
  /^then you may cast the exiled card without paying its mana cost if it['’]s a spell with mana value less than the number of artifacts you control\.$/i;
const ELSE_MAY_CAST_THIS_TURN = /^if you don['’]t cast it this way, you may cast it this turn\.$/i;
/** "You may put that card onto the battlefield if it's a permanent card with mana value 3 or less." (Matter Reshaper, issue 130): the middle sentence of `effect.reveal-top-may-put`, with `OTHERWISE_PUT_INTO_HAND` after it. */
const MAY_PUT_ONTO_IF_CARD = /^you may put that card onto the battlefield if it['’]s an? [^.]*\.$/i;
/** Descendants' Path (CR 701.20a, 205.3m, 608.2g): the same three sentences with a creature card that shares a creature type with a creature you control, and the bottom of the library. */
const MAY_CAST_IF_SHARES =
  /^if it['’]s a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost\.$/i;
const ELSE_CAST_ONTO_BOTTOM = /^if you don['’]t cast it, put it on the bottom of your library\.$/i;
/**
 * "Surveil 2, then you may reveal the top card of your library. Draw a card if it's an artifact card. If you don't draw a card this way, put two +1/+1 counters on ~." (Federation Fleet deck,
 * group D, B'Elanna Torres, Scrapper; CR 701.20a, 608.2c): three sentences that are one instruction (what is revealed, what is drawn when the card is of a kind, and what happens when nothing
 * was drawn), kept together for `effect.reveal-top-draw-else-counters`. Only all three in a row (the first may follow the comma of "Surveil 2, then").
 */
const DRAW_IF_REVEALED = /^draw a card if it['’]s an? [^.,]* card\.$/i;
const ELSE_PUT_COUNTERS = /^if you don['’]t draw a card this way, put [^.]* counters? on ~\.$/i;
/**
 * "Exile the top eight cards of your library. You may put a land card from among them onto the battlefield. Until end of turn, for each nonland card type, you may cast a spell of
 * that type from among the exiled cards without paying its mana cost." (CR 701.13, 608.2d, 611.2a): three sentences that are one instruction ("them" and "the exiled cards" are the
 * cards the first one exiles), kept together so `effect.exile-top-put-cast-each-type` reads them as one. Only all three in a row.
 */
const EXILE_TOP_CARDS = /^exile the top [^.]* cards of your library\.$/i;
const MAY_PUT_FROM_AMONG_ONTO = /^you may put [^.]* from among them onto the battlefield\.$/i;
const UNTIL_EOT_EACH_TYPE =
  /^until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost\.$/i;
/**
 * "Look at the top card of your library. If it's a land card or a creature card with mana value less than or equal to the number of loyalty counters on ~, you may put that card onto
 * the battlefield." (Galadriel deck, group 1, CR 401.2): the second sentence of the instruction of `LOOK_AT_TOP_CARD` that puts the card onto the battlefield (`effect.look-top-put`).
 */
const LOOK_AT_TOP_CARD_COST = /(?:^[+\-−]?\d+: |^|, )look at the top card of your library\.$/i;
const IF_ITS_LAND_OR_MAY_PUT =
  /^if it['’]s a land card or an? [^.,]* card with mana value less than or equal to [^.,]*, you may put that card onto the battlefield\.$/i;
/** "They become 5/5 Elemental creatures with flying and haste until end of turn. They're still lands." (Galadriel deck, group 1, CR 205.1b): the second sentence keeps the old types. */
const THEY_BECOME = /^they become [^.]*\.$/i;
const THEY_ARE_STILL = /^they['’]re still [^.]*\.$/i;
/**
 * "Until your next turn, all lands you control become 2/2 Elemental creatures with reach, indestructible, and haste. They're still lands." (Sylvan Awakening, issue 692, CR 205.1b) and
 * "Whenever a land you control enters, you may have target land you control become a 3/3 Elemental creature with haste until end of turn. It's still a land." (Embodiment of Fury): the
 * second sentence keeps the land type (`effect.all-lands-become-creatures`, `effect.may-have-target-land-become-creature`).
 */
const ALL_LANDS_BECOME = /^(?:until [^.,]*, )?all lands you control become [^.]*\.$/i;
const MAY_HAVE_TARGET_LAND_BECOME =
  /(?:^|, )you may have target land [^.]* become an? \d+\/\d+ [^.]*\.$/i;
/** "Until end of turn, ~ becomes a 2/3 white and blue Bird creature with flying. It's still a land." (issue 81, Restless Anchorage, CR 205.1b): the second sentence keeps the land type. */
const BECOMES_LAND_CREATURE =
  /(?:^|: )until end of turn, ~ becomes an? (?:\d+|X)\/(?:\d+|X) [^.]*\.$/i;
const ITS_STILL_A_LAND = /^it['’]s still a land\.$/i;
/** "Enchanted land is a 6/4 green Elemental creature. It's still a land." (Vastwood Zendikon, CR 205.1b, 303.4b): the second sentence keeps the land type (`static.attached-land-creature`). */
const ENCHANTED_LAND_IS_CREATURE = /^enchanted land is an? \d+\/\d+ [^.]*\.$/i;
/**
 * "Until end of turn, ~ becomes a Human Soldier creature with power and toughness each equal to the number of loyalty counters on him and gains indestructible. He's still a planeswalker."
 * (Gideon, Champion of Justice, CR 205.1b): the second sentence says the types are added to, so the two are read as one (`effect.lead-becomes-creature-counters`).
 */
const BECOMES_CREATURE_COUNTERS =
  /(?:^|: )until end of turn, ~ becomes an? [^.]* creature with power and toughness each equal to the number of loyalty counters on (?:~|him|her|it) and gains [^.]*\.$/i;
const HES_STILL_A_PLANESWALKER = /^(?:he|she|it)['’]s still a planeswalker\.$/i;
/** "Whenever ~ or another enchantment you control enters, until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment." (Cacophony Unleashed, issue 131, CR 205.1b): the second sentence keeps the type. */
const BECOMES_LEGENDARY_CREATURE =
  /(?:^|, )until end of turn, ~ becomes a legendary \d+\/\d+ [^.]* creature with [^.]*\.$/i;
const ITS_STILL_AN_ARTIFACT_OR_ENCHANTMENT = /^it['’]s still an? (?:artifact|enchantment)\.$/i;
/** "... It's still a land. It can't be blocked this turn." (Creeping Tar Pit, CR 509.1b): a third sentence, the restriction of the same land creature for the turn. */
const IT_CANT_BE_BLOCKED_THIS_TURN = /^it can['’]t be blocked this turn\.$/i;
/** "It becomes an 8/8 Elemental creature with trample and haste until end of turn. It's still a land." (Silvanus's Invoker, issue 345): the land the sentence before named keeps its types. */
const IT_BECOMES_LAND_CREATURE = /^it becomes an? \d+\/\d+ [^.]*\.$/i;
/** "{2}{G}{W}: ~ becomes a 3/3 green and white Llama creature until end of turn. It's still a land." (issue 145, Restless Prairie, CR 205.1b): the same, with the duration at the end. */
const BECOMES_LAND_CREATURE_TRAILING = /(?:^|: )~ becomes a \d+\/\d+ [^.]* until end of turn\.$/i;
/**
 * "Whenever another nontoken creature you control dies, you may return it to the battlefield face down under its owner's control. It's a Forest land." (Witherbloom Witchcraft, group C,
 * CR 708.2, 613.2b): the second sentence says what the face-down permanent is, so the two are read as one instruction (`effect.return-it-face-down-forest-land`).
 */
const RETURN_IT_FACE_DOWN =
  /(?:^|, )(?:you may )?return it to the battlefield face down under its owner['’]s control\.$/i;
const ITS_A_FOREST_LAND = /^it['’]s a Forest land\.$/i;
/**
 * "When ~ dies, if it was a creature, return it to the battlefield. It's an Aura enchantment with enchant Forest you control and \"Enchanted Forest has '{T}: Add three mana of any one color.'\"
 * ~ loses all other abilities." (Harold and Bob, First Numens, CR 303.4f, 613.1d, 613.1f): the second sentence says what the returned card is, so the two are read as one instruction
 * (`effect.return-it-as-aura`).
 */
const RETURN_IT_TO_THE_BATTLEFIELD = /(?:^|, )return it to the battlefield\.$/i;
const ITS_AN_AURA_WITH_QUOTED_ABILITY =
  /^it['’]s an Aura enchantment with enchant [^"“]* and ["“].*["”] ~ loses all other abilities\.$/i;
/**
 * "Draw a card and reveal it. Remove a number of loyalty counters equal to that card's mana value from ~." (Galadriel deck, group 3, CR 701.20a, 400.7j): the second sentence
 * reads the card the first one drew and revealed, so the two are read as one instruction (`effect.draw-reveal-remove`; the first may follow a loyalty cost).
 */
const DRAW_AND_REVEAL = /(?:^[+\-−]?\d+: |^|, )draw a card and reveal it\.$/i;
const REMOVE_COUNTERS_MANA_VALUE =
  /^remove a number of [^.]* counters equal to that card['’]s mana value from [^.]*\.$/i;
/** "Count the number of cards in your library. Your life total becomes that number." (issue 145, Invincible Hymn, CR 119.5): the second sentence reads the count of the first. */
const COUNT_LIBRARY = /^count the number of cards in your library\.$/i;
const LIFE_TOTAL_BECOMES_THAT_NUMBER = /^your life total becomes that number\.$/i;
const CREATE_TOKENS = /^create [^.]* tokens(?: [^.]*)?\.$/i;
/**
 * "Create Ragavan, a legendary 2/1 red Monkey creature token. Ragavan enters tapped and attacking." (Kari Zev, CR 508.4, 110.5b): the second sentence is the state the one named token
 * enters in, read as one instruction (`effect.create-token`).
 */
const LOOK_AT_DEFENDERS_HAND = /(?:^|, )look at defending player['’]s hand\.$/i;
const PUT_CREATURE_FROM_IT_ATTACKING =
  /^you may put a creature card from it onto the battlefield under your control tapped and attacking that player or a planeswalker they control\.$/i;
const CREATE_NAMED_TOKEN = /(?:^|, )create [^.]*, a legendary [^.]* creature token(?: [^.]*)?\.$/i;
const NAMED_TOKEN_ENTERS_TAPPED_ATTACKING = /^[^.]+ enters tapped and attacking\.$/i;
/** "Create a token that's a copy of that creature, except it's 1/1. The token enters tapped and attacking that player." (Echoing Assault, CR 508.4, 508.6): one instruction (`effect.create-token`). */
const CREATE_COPY_TOKEN = /(?:^|, )create a token that['’]s a copy of [^.]*\.$/i;
const TOKEN_ENTERS_TAPPED_ATTACKING_THAT_PLAYER =
  /^the token enters tapped and attacking that player\.$/i;
/**
 * "For each card you've discarded this turn, create a token that's a copy of ~, except the token isn't legendary. The tokens enter tapped and attacking." (Living Laser, CR 508.4, 110.5b):
 * the second sentence says how the copies of the first enter, so the two are one instruction (`effect.for-each-create`).
 */
const FOR_EACH_CREATE_COPY_TOKEN =
  /(?:^|, )for each [^.,]*, create a token that['’]s a copy of [^.]*\.$/i;
const TOKENS_ENTER_TAPPED_ATTACKING = /^the tokens enter tapped and attacking\.$/i;
/**
 * "Whenever ~ attacks, populate. The token enters tapped and attacking." (Ghired, Conclave Exile, CR 701.36a, 110.5b, 508.4): the second sentence says how the token the populate made
 * enters, so the two are one instruction (`effect.populate-tapped-attacking`).
 */
const POPULATE_SENTENCE = /(?:^|, )populate\.$/i;
const TOKEN_ENTERS_TAPPED_ATTACKING = /^the token enters tapped and attacking\.$/i;
/**
 * "If you do, choose a player or planeswalker that opponent is attacking. ~ is attacking that player or planeswalker." (Tahngarth, First Mate, CR 508.4): the second sentence says what the
 * choice of the first is for, so the two are one instruction (`effect.choose-attacked-self-attacks`).
 */
const CHOOSE_PLAYER_OR_PLANESWALKER_ATTACKED =
  /^(?:if you do, )?choose a player or planeswalker that opponent is attacking\.$/i;
const SELF_IS_ATTACKING_THAT_PLAYER_OR_PLANESWALKER =
  /^~ is attacking that player or planeswalker\.$/i;
const TOKENS_HAVE_QUOTED_ABILITY = /^they have ["“].*["”]\.?$/i;
/**
 * "At the beginning of the next end step, if any of those cards remain exiled, put them into your graveyard, then create a 0/1 colorless Eldrazi Spawn creature token for each card put
 * into your graveyard this way. Those tokens have \"Sacrifice this token: Add {C}.\"" (issue 144, Glimpse the Impossible, CR 603.7, 111.4): the second sentence says what the tokens the
 * delayed ability makes have, so the two are read as one (`effect.create-token`).
 */
const DELAYED_TOKENS_FOR_EACH_GRAVEYARD =
  /^at the beginning of the next end step, [^.]*create [^.]* tokens? for each card put into your graveyard this way\.$/i;
const THOSE_TOKENS_HAVE_QUOTED_ABILITY = /^those tokens have ["“].*["”]\.?$/i;
/**
 * "If you do, create a 1/1 colorless Eldrazi Scion creature token for each nontoken creature that died under your control this turn. Those tokens have \"Sacrifice this token: Add {C}.\""
 * (Vile Redeemer, issue 115, CR 608.2c, 111.4): the second sentence says what the tokens counted by "for each" have, so the two are read as one (`effect.create-token`).
 */
const CREATE_TOKEN_FOR_EACH = /(?:^|, )create [^.]* tokens? for each [^.]*\.$/i;
/**
 * "For each opponent, choose a creature that player controls. Create a token that's a copy of one of those creatures, except ..." (Benthic Anomaly, issue 115, CR 608.2d, 707.9b): the
 * second sentence copies one of the creatures the first chose, so the two are read as one (`effect.choose-per-opponent-copy-total`).
 */
const CHOOSE_PER_OPPONENT = /(?:^|, )for each opponent, choose a creature that player controls\.$/i;
const COPY_ONE_OF_THOSE =
  /^create a token that['’]s a copy of one of those creatures, except [^.]*\.$/i;
/**
 * "Create a white Aura enchantment token named Contract attached to target creature an opponent controls. The token has enchant creature and \"...\"" (issue 89, CR 303.4f, 702.5a): an
 * Aura token is created attached to a target and the sentence after it says what it enchants and has, so the two are read as one (`effect.create-token`).
 */
const CREATE_AURA_TOKEN = /^create [^.]* Aura enchantment token [^.]*\.$/i;
// Estrid, the Masked (CR 702.5a, 702.89a): "The token has enchant permanent and umbra armor."
const TOKEN_HAS_ENCHANT =
  /^(?:the token|that token|it) has enchant (?:creature|land|permanent)(?:\.| and umbra armor\.?| and ["“].*["”]\.?)$/i;

/**
 * "Look at the top four cards of your library. You may put a land card from among them onto the battlefield tapped. If you don't, put a card from among them into your hand. Put
 * the rest on the bottom of your library in a random order." (Planar Genesis, CR 608.2c): four sentences that are one instruction (the second and third depend on each other and
 * on the cards the first one looks at), kept together for `effect.look-take-else-hand`. Only all four in a row.
 */
/**
 * "Reveal the top six cards of your library. You may put a permanent card from among them onto the battlefield with an indestructible counter on it. You may put a permanent card from
 * among them into your hand. Put the rest into your graveyard." (Wakanda Forever!, CR 701.20a, 122.1b): four sentences that are one instruction, kept together for
 * `effect.reveal-take-counter-hand`. Only all four in a row.
 */
const MAY_PUT_AMONG_WITH_COUNTER =
  /^you may put [^.]* from among them onto the battlefield with an? [^.]* counter on it\.$/i;
const MAY_PUT_AMONG_HAND = /^you may put [^.]* from among them into your hand\.$/i;
const PUT_THE_REST_GRAVEYARD = /^put the rest into your graveyard\.$/i;
const MAY_PUT_AMONG_TAPPED = /^you may put [^.]* from among them onto the battlefield tapped\.$/i;
const IF_NOT_PUT_AMONG_HAND = /^if you don['’]t, put a card from among them into your hand\.$/i;
const PLAYER_REVEALS_UNTIL =
  /^target opponent reveals cards from the top of their library until they reveal [^.]*\.$/i;
const YOU_PUT_AND_LOSE_LIFE =
  /^you put that card onto the battlefield under your control and lose life equal to that permanent['’]s mana value\.$/i;
/**
 * "Until end of turn, you may play one of those cards. If you cast a spell this way, pay life equal to its mana value rather than paying its mana cost." (Nashi, Moon Sage's Scion, CR 118.9,
 * 601.2): the second sentence says how a spell cast with the permission of the first is paid for, so the two are one instruction (`effect.may-play-one-pay-life`).
 */
const MAY_PLAY_ONE_OF_THOSE = /^until end of turn, you may play one of those cards\.$/i;
const CAST_THIS_WAY_PAY_LIFE =
  /^if you cast a spell this way, pay life equal to its mana value rather than paying its mana cost\.$/i;
/**
 * "Whenever ~ attacks, until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. If you cast a spell this way, pay life
 * equal to its mana value rather than pay its mana cost." (Gwenom, Remorseless, CR 118.9, 601.3): the second sentence says how a spell cast with the permission of the first is paid for,
 * so the two are one instruction (`effect.may-look-and-play-top-pay-life`); the first may follow the comma of a trigger.
 */
const MAY_LOOK_AND_PLAY_TOP =
  /(?:^|, )until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library\.$/i;
const CAST_THIS_WAY_PAY_LIFE_PAY =
  /^if you cast a spell this way, pay life equal to its mana value rather than pay its mana cost\.$/i;
/**
 * "Target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. You may cast that card without paying its mana cost. If you cast a
 * creature spell this way, it gains haste and "At the beginning of the end step, sacrifice this creature."" (Strago and Relm, issue 97, CR 701.13, 608.2g): "that card" is the card the
 * first sentence exiles and "this way" the cast of the second, so the two or three sentences are one instruction (`effect.player-exiles-until-cast`).
 */
const PLAYER_EXILES_UNTIL_CAST =
  /^(?:target (?:opponent|player) exiles cards from the top of their library until they exile|exile cards from the top of your library until you exile) [^.]*\.$/i;
/** Plargg, Dean of Chaos (CR 701.20, 401.4): the third sentence of `effect.reveal-until-may-cast`, "Put all revealed cards not cast this way on the bottom of your library in a random order." */
const PUT_REVEALED_NOT_CAST_BOTTOM =
  /^put all revealed cards not cast this way on the bottom of your library in a random order\.$/i;
const MAY_CAST_THAT_CARD_FREE = /^you may cast that card without paying its mana cost\.$/i;
/** Genesis Storm (CR 701.20, 401.4): the second sentence of `effect.reveal-until-may-put-rest-bottom`; the third is `THEN_PUT_REST_BOTTOM_RANDOM`. */
const MAY_PUT_THAT_CARD_ONTO_BATTLEFIELD = /^you may put that card onto the battlefield\.$/i;
/**
 * "Exile it, then exile cards from the top of your library until you exile a nonland card. ~ deals damage to each opponent equal to the difference between that spell's mana value and
 * that nonland card's mana value. You may cast that card without paying its mana cost." (Lady Loki, CR 601.2i, 701.13, 202.3, 608.2g, 118.9): "that card" and "that nonland card" are the card the
 * first sentence found, so the three are one instruction, kept together for `effect.exile-spell-until-damage-cast`.
 */
const EXILE_IT_THEN_UNTIL_NONLAND =
  /(?:^|, )exile it, then exile cards from the top of your library until you exile a nonland card\.$/i;
const DAMAGE_DIFFERENCE_OF_SPELL_AND_FOUND =
  /^~ deals damage to each opponent equal to the difference between that spell['’]s mana value and that nonland card['’]s mana value\.$/i;
/**
 * "Then if you cast it from your hand, exile cards from the top of your library until you exile a nonland card. You may cast that card by paying an amount of {E} equal to its mana value
 * rather than paying its mana cost." (Amped Raptor, CR 701.13, 608.2g, 118.9): "that card" is the card the first sentence exiles, so the two are one instruction
 * (`effect.exile-until-cast-by-discarding`); the first may follow the comma of a condition.
 */
const EXILE_UNTIL_YOU_EXILE =
  /(?:^|, )exile cards from the top of your library until you exile [^.]*\.$/i;
/** Jodah, the Unifier: the third sentence of `effect.exile-until-lesser-cast-free`. */
const PUT_THE_REST_BOTTOM_RANDOM =
  /^put the rest on the bottom of your library in a random order\.$/i;
/** Powerbalance: the two sentences of `effect.reveal-top-may-cast-same-value`. */
const MAY_REVEAL_TOP_CARD = /(?:^|, )you may reveal the top card of your library\.$/i;
const IF_DO_CAST_IF_SAME_VALUE =
  /^if you do, you may cast that card without paying its mana cost if the two spells have the same mana value\.$/i;
const MAY_CAST_THAT_CARD_ENERGY =
  /^you may cast that card by paying an amount of \{E\} equal to its mana value rather than paying its mana cost\.$/i;
/**
 * "Whenever ~ deals combat damage to a player, that player exiles cards from the top of their library until they exile a nonland card. You may cast that card by paying life equal to the
 * spell's mana value rather than paying its mana cost." (Bismuth Mindrender, CR 701.13, 608.2g, 118.9): "that card" is the card the first sentence exiles, so the two are one instruction
 * (`effect.that-player-exiles-until-cast-by-paying-life`); the first may follow the comma of a trigger.
 */
const MAY_CAST_THAT_CARD_LIFE =
  /^you may cast that card by paying life equal to the spell['’]s mana value rather than paying its mana cost\.$/i;
/**
 * "Target opponent reveals their hand. You choose a nonland card from it. Exile that card." (Cruelclaw's Heist, issue 685) and "... That player discards that card." (Duress; CR 701.9,
 * 701.13, 701.20a, 402.3, 608.2d): "it" is the hand the first sentence reveals and "that card" the one the second chooses, so the sentences are one instruction
 * (`effect.reveal-hand-choose-exile`, `effect.reveal-hand-choose-discard`); the first may follow the comma of a trigger ("When this creature enters, ..."). The second names a kind of card and
 * may limit its mana value (`reveal-hand-filters.ts`), and may end with "and exile that card" itself.
 */
const REVEALS_THEIR_HAND = /(?:^|, )target (?:opponent|player) reveals their hand\.$/i;
const YOU_CHOOSE_FROM_IT = new RegExp(`^${REVEAL_HAND_CHOOSE_SOURCE}\\.$`, 'i');
const YOU_CHOOSE_FROM_IT_AND_EXILE = new RegExp(
  `^${REVEAL_HAND_CHOOSE_SOURCE} and exile that card\\.$`,
  'i',
);
/**
 * "Each opponent reveals their hand. For each opponent, exile a creature card they revealed this way until ~ leaves the battlefield." (Valki, God of Lies, issue 143, CR 701.20a, 608.2d, 610.3):
 * "they revealed this way" is the hand the first sentence reveals, so the two are one instruction (`effect.reveal-hands-exile-creature-until-leaves`; the first may follow the comma of a trigger).
 */
const EACH_OPPONENT_REVEALS_HAND = /(?:^|, )each opponent reveals their hand\.$/i;
/** Biting-Palm Ninja (CR 603.12): "When you do, that player reveals their hand and you choose a nonland card from it. Exile that card.": the reveal and choice of the player of the trigger and the exile of "that card" are one instruction (`effect.reveal-hand-choose-exile`). */
const THAT_PLAYER_REVEALS_AND_CHOOSES = new RegExp(
  `(?:^|, )that player reveals their hand and ${REVEAL_HAND_CHOOSE_SOURCE}\\.$`,
  'i',
);
const FOR_EACH_OPPONENT_EXILE_REVEALED_CREATURE =
  /^for each opponent, exile a creature card they revealed this way until ~ leaves the battlefield\.$/i;
/**
 * "Choose a creature card exiled with ~ with mana value X. ~ becomes a copy of that card." (Valki, God of Lies, CR 607.2a, 608.2d, 707.2): "that card" is the card the first sentence chooses,
 * so the two are one instruction (`effect.choose-linked-exile-become-copy`).
 */
const CHOOSE_LINKED_EXILE_MV_X = /^choose a creature card exiled with ~ with mana value X\.$/i;
const BECOMES_A_COPY_OF_THAT_CARD = /^~ becomes a copy of that card\.$/i;
const THAT_PLAYER_DISCARDS_THAT_CARD = /^that player discards that card\.$/i;
const EXILE_THAT_CARD = /^exile that card(?: until ~ leaves the battlefield)?\.$/i;
/**
 * "Choose an opponent at random. Exile the top card of that player's library." (The Ruinous Powers, issue 685, CR 101.4, 701.13): "that player" is the opponent the first sentence chooses, so
 * the two are one instruction (`effect.choose-random-opponent-exile-top`).
 */
const CHOOSE_RANDOM_OPPONENT_PLAIN = /^choose an opponent at random\.$/i;
const EXILE_TOP_THAT_PLAYERS_LIBRARY = /^exile the top card of that player['’]s library\.$/i;
/** The Infamous Cruelclaw (issue 685): the cast of the card found, with a card discarded rather than the mana cost paid. */
const MAY_CAST_THAT_CARD_DISCARD =
  /^you may cast that card by discarding a card rather than paying its mana cost\.$/i;
const CREATURE_THIS_WAY_GAINS = /^if you cast a creature spell this way, it gains haste and ".*"$/i;
/** Chaos Wand (CR 401.4): "Then put the exiled cards that weren't cast this way on the bottom of that library in a random order." closes the three sentences of the exile of a target player. */
const THEN_PUT_EXILED_BOTTOM_THAT_LIBRARY =
  /^then put the exiled cards that weren['’]t cast this way on the bottom of that library in a random order\.$/i;
const THAT_PLAYER_PUTS_REST_RANDOM =
  /^that player puts the rest of the revealed cards on the bottom of their library in a random order\.$/i;
const CONTROLLER_REVEALS_UNTIL =
  /^that creature['’]s controller reveals cards from the top of their library until they reveal [^.]*\.$/i;
/** Wild Magic Surge: the same, said of "its controller" with the rest in a random order. */
const ITS_CONTROLLER_REVEALS_UNTIL =
  /^its controller reveals cards from the top of their library until they reveal [^.]*\.$/i;
const THEY_PUT_RANDOM_ORDER =
  /^they put that card onto the battlefield and the rest on the bottom of their library in a random order\.$/i;
/** Karn, the Great Creator: the second sentence belongs to the choice (`effect.take-owned-artifact-from-outside-or-exile`). */
const REVEAL_OUTSIDE_OR_EXILE =
  /^(?:you may )?reveal an artifact card you own from outside the game or choose a face-up artifact card you own in exile\.$/i;
const PUT_THAT_CARD_INTO_HAND = /^put that card into your hand\.$/i;
/** Eladamri, Korvecdal: the second sentence reads what the first revealed (`effect.reveal-hand-or-top-put-creature`). */
const REVEAL_HAND_OR_TOP = /^reveal a card from your hand or the top card of your library\.$/i;
const IF_REVEALED_CREATURE_PUT =
  /^if you reveal a creature card this way, put it onto the battlefield\.$/i;
const THE_PLAYER_PUTS_ANY_ORDER =
  /^the player puts that card onto the battlefield and the rest on the bottom of their library in any order\.$/i;
/**
 * "Secretly choose a number between 1 and 5 that hasn't been chosen. If you do, an opponent guesses ... If they guessed wrong, ... If they guessed right, sacrifice ~." (The Toymaker's
 * Trap): four sentences that are one instruction, kept together for `effect.secret-number-guess`. Only all four in a row.
 */
const SECRET_NUMBER_CHOOSE =
  /(?:^|, )secretly choose a number between 1 and 5 that hasn['’]t been chosen\.$/i;
const SECRET_NUMBER_GUESSED = /^if you do, an opponent guesses which number you chose, then /i;
const SECRET_NUMBER_WRONG = /^if they guessed wrong, /i;
const SECRET_NUMBER_RIGHT = /^if they guessed right, sacrifice ~\.$/i;

/**
 * "Target opponent whose turn it is may cast a spell from their hand without paying its mana cost. If they do, you copy that spell. You may choose new targets for the copy. If they don't,
 * you draw a card." (Federation Fleet deck, group F, Cmdr. Troi; CR 608.2g, 608.2c, 707.10): four sentences that are one instruction, kept together for
 * `effect.opponent-casts-free-you-copy`. Only all four in a row.
 */
const TROI_CAST =
  /^target opponent whose turn it is may cast a spell from their hand without paying its mana cost\.$/i;
// "You may choose new targets for the copy." stays with the sentence before it (`splitSentences`).
const TROI_COPY = /^if they do, you copy that spell\. you may choose new targets for the copy\.$/i;
const TROI_ELSE_DRAW = /^if they don['’]t, you draw a card\.$/i;

/**
 * "Look at the top four cards of your library. You may exile a creature card from among them. Put the rest on the bottom of your library in any order. For as long as that card remains
 * exiled, you may cast it. That spell has undaunted." (Durnan of the Yawning Portal, CR 401.2, 406.3, 702.125a): five sentences, one instruction (`effect.look-exile-creature-cast-undaunted`).
 */
const LOOK_AT_TOP_OWN = /(?:^|, )look at the top [^.]* cards of your library\.$/i;
const MAY_EXILE_CREATURE_FROM_AMONG = /^you may exile a creature card from among them\.$/i;
const PUT_REST_ANY_ORDER = /^put the rest on the bottom of your library in any order\.$/i;
const CAST_THAT_CARD_WHILE_EXILED = /^for as long as that card remains exiled, you may cast it\.$/i;
const THAT_SPELL_HAS_UNDAUNTED = /^that spell has undaunted\.$/i;
/**
 * "Look at the top three cards of your library. You may exile a nonland card from among them. If you do, it becomes plotted. Put the rest into your hand." (Make Your Own Luck, CR 401.2,
 * 702.170c-d): four sentences, one instruction (`effect.look-exile-nonland-plotted-rest-hand`).
 */
const MAY_EXILE_NONLAND_FROM_AMONG = /^you may exile a nonland card from among them\.$/i;
const IF_YOU_DO_IT_BECOMES_PLOTTED = /^if you do, it becomes plotted\.$/i;
const PUT_REST_INTO_HAND = /^put the rest into your hand\.$/i;
/**
 * "Look at the top six cards of your library. You may put a creature card from among them onto the battlefield tapped and attacking. Put the rest on the bottom of your library in a random
 * order. Return that creature to its owner's hand at end of combat." (Arthur, Marigold Knight, CR 508.4, 603.7c): four sentences, one instruction (`effect.look-put-attacking-return`).
 */
const MAY_PUT_CREATURE_TAPPED_ATTACKING =
  /^you may put [^.]* from among them onto the battlefield tapped and attacking\.$/i;
const PUT_REST_BOTTOM_RANDOM = /^put the rest on the bottom of your library in a random order\.$/i;
const RETURN_THAT_CREATURE_END_OF_COMBAT =
  /^return that creature to its owner['’]s hand at end of combat\.$/i;
/**
 * "Look at the top three cards of your library. Exile one face down and put the rest on the bottom of your library in any order. For as long as it remains exiled, you may cast it if it's a
 * creature spell." (Vivien, Champion of the Wilds, CR 401.2, 406.3): three sentences, one instruction (`effect.look-exile-face-down-cast-creature`).
 */
const EXILE_ONE_FACE_DOWN_REST_ANY_ORDER =
  /^exile one face down and put the rest on the bottom of your library in any order\.$/i;
const CAST_IT_IF_CREATURE =
  /^for as long as it remains exiled, you may cast it if it['’]s a creature spell\.$/i;

/**
 * "Look at the top X cards of your library, where X is the total amount of life your opponents lost this turn. Exile one of those cards and put the rest on the bottom of your library in a
 * random order. You may play the exiled card this turn." (Florian, Voldaren Scion, CR 401.2, 406.3, 119.3): three sentences, one instruction (`effect.look-lost-life-exile-one-play`).
 */
const LOOK_AT_TOP_X_LIFE_LOST =
  /(?:^|, )look at the top X cards of your library, where X is the total amount of life your opponents lost this turn\.$/i;
const EXILE_ONE_REST_BOTTOM_RANDOM =
  /^exile one of those cards and put the rest on the bottom of your library in a random order\.$/i;
const PLAY_THE_EXILED_CARD_THIS_TURN = /^you may play the exiled card this turn\.$/i;

/**
 * "Starting with the next opponent in turn order, each player chooses a creature you don't control. Destroy the chosen creatures." (Sadistic Shell Game, CR 101.4, 608.2d, 701.8): two
 * sentences, one instruction (`effect.each-player-chooses-destroy-chosen`).
 */
const EACH_PLAYER_CHOOSES_CREATURE_YOU_DONT_CONTROL =
  /^starting with the next opponent in turn order, each player chooses a creature you don['’]t control\.$/i;
const DESTROY_THE_CHOSEN_CREATURES = /^destroy the chosen creatures\.$/i;
/**
 * "Starting with you, each player chooses a creature. Destroy each creature chosen this way." (The Horus Heresy, CR 101.4, 608.2d, 701.8): two sentences, one instruction
 * (`effect.starting-with-you-each-player-chooses-destroy`).
 */
const STARTING_WITH_YOU_EACH_PLAYER_CHOOSES_CREATURE =
  /^starting with you, each player chooses a creature\.$/i;
const DESTROY_EACH_CREATURE_CHOSEN_THIS_WAY = /^destroy each creature chosen this way\.$/i;

/**
 * "..., that player adds one mana of any type that land produced. Then that land deals 1 damage to that player." (Barbflare Gremlin, CR 605.1b, 605.4a): two sentences, one instruction
 * (`effect.tapper-adds-produced-type-then-land-damages`).
 */
const THAT_PLAYER_ADDS_PRODUCED_TYPE =
  /(?:^|, )that player adds one mana of any type that land produced\.$/i;
const THEN_THAT_LAND_DEALS_DAMAGE = /^then that land deals \d+ damage to that player\.$/i;

/**
 * "..., you may choose any number of other creatures that spell could target and pay {2} for each of those creatures. If you do, for each of those creatures, copy that spell. The copy
 * targets that creature." (Feather, Radiant Arbiter, CR 707.10e): three sentences, one instruction (`effect.choose-creatures-pay-copy-spell`).
 */
const CHOOSE_CREATURES_AND_PAY =
  /(?:^|, )you may choose any number of other creatures that spell could target and pay (?:\{[^}]+\})+ for each of those creatures\.$/i;
const IF_YOU_DO_COPY_FOR_EACH = /^if you do, for each of those creatures, copy that spell\.$/i;
const THE_COPY_TARGETS_THAT_CREATURE = /^the copy targets that creature\.$/i;

/**
 * "..., repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that card's mana value. If they do, exile that
 * card. Otherwise, put it into your hand." (Protection Racket, CR 701.20a, 119.4, 101.4): five sentences, one instruction (`effect.repeat-process-reveal-pay-life`); the first follows the
 * comma of a trigger.
 */
const REPEAT_PROCESS_EACH_OPPONENT =
  /(?:^|, )repeat the following process for each opponent in turn order\.$/i;
const REVEAL_YOUR_TOP_CARD = /^reveal the top card of your library\.$/i;
const THAT_PLAYER_MAY_PAY_LIFE_MV =
  /^that player may pay life equal to that card['’]s mana value\.$/i;
const IF_THEY_DO_EXILE_THAT_CARD = /^if they do, exile that card\.$/i;
const OTHERWISE_PUT_IT_INTO_YOUR_HAND = /^otherwise, put it into your hand\.$/i;

/**
 * "..., reveal the top card of your library. Any opponent may have you put that card into your graveyard. If a player does, ~ deals damage to that player equal to that card's mana
 * value. Otherwise, put that card into your hand." (Sin Prodder, CR 701.20a, 101.4, 608.2d): four sentences, one instruction (`effect.reveal-top-any-opponent-may`); the first follows the
 * comma of a trigger.
 */
const REVEAL_YOUR_TOP_CARD_LEAD = /(?:^|, )reveal the top card of your library\.$/i;
const ANY_OPPONENT_MAY_HAVE_YOU_BIN_IT =
  /^any opponent may have you put that card into your graveyard\.$/i;
const IF_A_PLAYER_DOES_DAMAGE_MV =
  /^if a player does, ~ deals damage to that player equal to that card['’]s mana value\.$/i;
const OTHERWISE_PUT_THAT_CARD_INTO_YOUR_HAND = /^otherwise, put that card into your hand\.$/i;

/**
 * "When ~ enters, look at the top X cards of your library, where X is your devotion to blue. Put up to one of them on top of your library and the rest on the bottom of your library in a
 * random order. If X is greater than or equal to the number of cards in your library, you win the game." (Thassa's Oracle, CR 401.2, 104.2b): the three sentences are one instruction
 * (`effect.look-top-x-up-to-one-on-top-win-if-library-small`); the first may follow the comma of a trigger.
 */
const LOOK_TOP_X_WHERE_X = /(?:^|, )look at the top x cards of your library, where x is [^.]*\.$/i;
const PUT_UP_TO_ONE_TOP_REST_BOTTOM_RANDOM =
  /^put up to one of them on top of your library and the rest on the bottom of your library in a random order\.$/i;
const IF_X_AT_LEAST_LIBRARY_WIN =
  /^if x is greater than or equal to the number of cards in your library, you win the game\.$/i;

/**
 * "Exile the top card of your library face down. You may look at that card for as long as it remains exiled. You may play that card without paying its mana cost for as long as ~ remains on
 * the battlefield." (Intet, the Dreamer, CR 406.3, 601.2, 611.2b): three sentences that are one instruction (`effect.exile-face-down-play-while-remains`).
 */
const EXILE_OWN_TOP_FACE_DOWN = /(?:^|if you do, )exile the top card of your library face down\.$/i;
const LOOK_AT_THAT_CARD_WHILE_EXILED =
  /^you may look at that card for as long as it remains exiled\.$/i;
const PLAY_THAT_CARD_FREE_WHILE_REMAINS =
  /^you may play that card without paying its mana cost for as long as ~ remains on the battlefield\.$/i;

function joinLookAtTop(text: string, spans: Span[]): Span[] {
  const out: Span[] = [];
  for (let i = 0; i < spans.length; i++) {
    const [a, b, c, d] = [spans[i], spans[i + 1], spans[i + 2], spans[i + 3]];
    const said = (span: Span | undefined, re: RegExp) =>
      span !== undefined && re.test(text.slice(span.start, span.end));
    const e = spans[i + 4];
    // Protection Racket: the process repeated for each opponent, with its four steps.
    if (
      a !== undefined &&
      b !== undefined &&
      c !== undefined &&
      d !== undefined &&
      e !== undefined &&
      said(a, REPEAT_PROCESS_EACH_OPPONENT) &&
      said(b, REVEAL_YOUR_TOP_CARD) &&
      said(c, THAT_PLAYER_MAY_PAY_LIFE_MV) &&
      said(d, IF_THEY_DO_EXILE_THAT_CARD) &&
      said(e, OTHERWISE_PUT_IT_INTO_YOUR_HAND)
    ) {
      out.push({ start: a.start, end: e.end });
      i += 4;
      continue;
    }
    // The Day of the Doctor: its two chapters of three sentences each.
    if (
      a !== undefined &&
      c !== undefined &&
      // Gilded Drake: the exchange, what happens when it is not made and the ability resolving anyway (`effect.exchange-control-or-sacrifice`).
      (GILDED_DRAKE_SENTENCES.every((re, at) => said([a, b, c][at], re)) ||
        (said(a, EXILE_UNTIL_LEGENDARY_SENTENCE) &&
          said(b, PLAY_WHILE_REMAINS_SENTENCE) &&
          said(c, REST_TO_BOTTOM_SENTENCE)) ||
        (said(a, CHOOSE_UP_TO_SUBTYPE) && said(b, MAY_EXILE_OTHERS) && said(c, IF_DO_DAMAGE_YOU)) ||
        (said(a, UNTAP_THEN_PHASES_OUT) &&
          said(b, CANT_PHASE_IN_WHILE_TAPPED) &&
          said(c, UNTAPPED_OR_LEAVES_PHASES_IN)) ||
        (said(a, UNTAP_THEN_PHASES_OUT) &&
          said(b, CANT_PHASE_IN_WHILE_TAPPED) &&
          said(c, UNTAPPED_OR_LEAVES_PHASES_IN)))
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Sin Prodder: the reveal, the opponents' choice, the damage and the hand.
    if (
      a !== undefined &&
      d !== undefined &&
      said(a, REVEAL_YOUR_TOP_CARD_LEAD) &&
      said(b, ANY_OPPONENT_MAY_HAVE_YOU_BIN_IT) &&
      said(c, IF_A_PLAYER_DOES_DAMAGE_MV) &&
      said(d, OTHERWISE_PUT_THAT_CARD_INTO_YOUR_HAND)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
      continue;
    }
    // Thassa's Oracle: the look at the top X cards, the card kept on top and the win when X reaches the library.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, LOOK_TOP_X_WHERE_X) &&
      said(b, PUT_UP_TO_ONE_TOP_REST_BOTTOM_RANDOM) &&
      said(c, IF_X_AT_LEAST_LIBRARY_WIN)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Illusionary Mask: the choice of a card the mana spent on {X} could pay for, the face-down cast and the replacement on the permanent.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, MASK_CHOOSE_PAYABLE_CREATURE) &&
      said(b, MASK_MAY_CAST_FACE_DOWN) &&
      said(c, MASK_TURNED_UP_INSTEAD)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Vault 11: Voter's Dilemma: the vote for up to one creature, the draw if nobody was voted for and the destruction otherwise.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, SECRET_VOTE_UP_TO_ONE_CREATURE) &&
      said(b, IF_NO_CREATURE_GOT_VOTES_EACH_PLAYER_DRAWS) &&
      said(c, OTHERWISE_DESTROY_MOST_VOTED)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Intet, the Dreamer: the card exiled face down, the look at it and the free play while the permanent remains.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, EXILE_OWN_TOP_FACE_DOWN) &&
      said(b, LOOK_AT_THAT_CARD_WHILE_EXILED) &&
      said(c, PLAY_THAT_CARD_FREE_WHILE_REMAINS)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Mysterious Stranger: the exile of a card from each graveyard, the copy of one picked at random and the free cast.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, FOR_EACH_GRAVEYARD_EXILE_TARGET_FROM_THAT_GRAVEYARD) &&
      said(b, IF_TWO_OR_MORE_EXILED_CHOOSE_AT_RANDOM_AND_COPY) &&
      said(c, YOU_MAY_CAST_THE_COPY_FREE)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Mr. House: the token, and the same token with a Treasure when the roll was high.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, CREATE_A_TOKEN_SENTENCE) &&
      said(b, IF_ROLLED_INSTEAD_TOKEN_AND_TREASURE)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Delina: the choice and the roll, the two rows and the offer to roll again.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, CHOOSE_THEN_ROLL_D20) &&
      said(b, DELINA_ROWS) &&
      said(c, YOU_MAY_ROLL_AGAIN)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Luck Bobblehead: the roll of X dice, a tapped Treasure for each even result and the win for a count of one result.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, ROLL_X_DICE_WHERE_X) &&
      said(b, TAPPED_TREASURE_PER_EVEN_RESULT) &&
      said(c, IF_ROLLED_EXACTLY_TIMES_WIN)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // The Nipton Lottery: the random choice, the control, the untap, the haste and the destruction of the others.
    if (
      a !== undefined &&
      e !== undefined &&
      said(a, CHOOSE_CREATURE_AT_RANDOM) &&
      said(b, GAIN_CONTROL_OF_THAT_CREATURE_UNTIL_EOT) &&
      said(c, UNTAP_IT) &&
      said(d, IT_GAINS_HASTE_UNTIL_EOT) &&
      said(e, THEN_DESTROY_ALL_OTHER_CREATURES)
    ) {
      out.push({ start: a.start, end: e.end });
      i += 4;
      continue;
    }
    // Chief Montgomery Scott: the creature or Spacecraft card put onto the battlefield and the counters it enters with.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, MAY_PUT_CREATURE_OR_SPACECRAFT) &&
      said(b, ENTERS_WITH_COUNTERS_BY_KIND)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Commander Spock: the reveal, the free cast within the limit, the land put onto the battlefield and the draw of a card still on top.
    if (
      a !== undefined &&
      d !== undefined &&
      said(a, REVEAL_TOP_CARD) &&
      said(b, MAY_CAST_THAT_CARD_AT_MOST) &&
      said(c, IF_LAND_MAY_PUT_TAPPED) &&
      said(d, IF_STILL_ON_TOP_DRAW)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
      continue;
    }
    // Necropotence: the face-down exile of the top card and its delayed move into the hand.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, EXILE_TOP_CARD_FACE_DOWN) &&
      said(b, PUT_THAT_CARD_INTO_HAND_AT_END_STEP)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Profane Transfusion: the exchange of life totals and the token sized by the difference.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, TWO_TARGET_PLAYERS_EXCHANGE_LIFE) &&
      said(b, CREATE_HORROR_BY_LIFE_DIFFERENCE)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Master of Predicaments: the choice, the guess and the free cast when the guess was wrong.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, CHOOSE_CARD_IN_YOUR_HAND) &&
      said(b, THAT_PLAYER_GUESSES_MANA_VALUE) &&
      said(c, IF_GUESSED_WRONG_CAST_FREE)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // The Seventh Doctor: the choice, the guess, the free cast when it was wrong and the Clue.
    if (
      a !== undefined &&
      d !== undefined &&
      said(a, CHOOSE_CARD_IN_YOUR_HAND) &&
      said(b, DEFENDING_PLAYER_GUESSES_ARTIFACTS) &&
      said(c, IF_THEY_GUESSED_WRONG_CAST_FREE) &&
      said(d, IF_NO_SPELL_CAST_INVESTIGATE)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
      continue;
    }
    // Planeswalker's Mischief: the random reveal, the exile, the free cast while exiled and the return.
    if (
      a !== undefined &&
      d !== undefined &&
      said(a, REVEALS_AT_RANDOM_FROM_HAND) &&
      said(b, IF_INSTANT_OR_SORCERY_EXILE_IT) &&
      said(c, MAY_CAST_IT_WHILE_EXILED_FREE) &&
      said(d, RETURN_IF_NOT_CAST_AT_END)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
      continue;
    }
    // Psychic Battle: the reveal, the greatest mana value, the tie and the exclusion.
    if (
      a !== undefined &&
      d !== undefined &&
      said(a, EACH_PLAYER_REVEALS_TOP_CARD) &&
      said(b, GREATEST_MAY_CHANGE_TARGETS) &&
      said(c, TIED_TARGETS_REMAIN) &&
      said(d, CHANGING_DOES_NOT_TRIGGER)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
      continue;
    }
    // Vesuvan Drifter: the reveal and the copy of the creature card revealed.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, REVEAL_TOP_CARD) &&
      said(b, IF_REVEALED_BECOME_COPY)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Yennett, Cryptic Sovereign: the reveal, the free cast of a card with an odd mana value and the draw when it is not cast.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_TOP_CARD) &&
      said(b, MAY_CAST_IT_IF_ODD) &&
      said(c, IF_NOT_CAST_DRAW)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Djinn of Wishes: the reveal, the offer to play the card for free and what is done with it when it is not played.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_TOP_CARD) &&
      said(b, MAY_PLAY_THAT_CARD_FREE) &&
      said(c, IF_YOU_DONT_EXILE_OR_HAND)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Aethermage's Touch: the reveal, the offer of a card for the battlefield (with an ability it gains) and the rest.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_THE_TOP) &&
      said(b, PUT_FROM_AMONG_ONTO) &&
      (said(c, GAINS_QUOTED_THEN_REST) || said(c, PUT_THE_REST) || said(c, THEN_PUT_THE_REST))
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // The Key to the Vault (issue 1148): the look at "that many" cards, the offer of a nonland card, the rest and the free cast of the card exiled.
    if (
      a !== undefined &&
      d !== undefined &&
      CAST_ELSEWHERE_QUAD_JOINS.some(
        ([first, second, third, fourth]) =>
          said(a, first) && said(b, second) && said(c, third) && said(d, fourth),
      )
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
      continue;
    }
    // Durnan of the Yawning Portal: the look, the offer of a creature card, the rest, the permission and undaunted.
    if (
      a !== undefined &&
      e !== undefined &&
      said(a, LOOK_AT_TOP_OWN) &&
      said(b, MAY_EXILE_CREATURE_FROM_AMONG) &&
      said(c, PUT_REST_ANY_ORDER) &&
      said(d, CAST_THAT_CARD_WHILE_EXILED) &&
      said(e, THAT_SPELL_HAS_UNDAUNTED)
    ) {
      out.push({ start: a.start, end: e.end });
      i += 4;
      continue;
    }
    // Make Your Own Luck: the look, the offer of a nonland card for exile, the plot designation and the rest.
    if (
      a !== undefined &&
      d !== undefined &&
      said(a, LOOK_AT_TOP_OWN) &&
      said(b, MAY_EXILE_NONLAND_FROM_AMONG) &&
      said(c, IF_YOU_DO_IT_BECOMES_PLOTTED) &&
      said(d, PUT_REST_INTO_HAND)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
      continue;
    }
    // Arthur, Marigold Knight: the look, the creature put onto the battlefield attacking, the rest and the return at end of combat.
    if (
      a !== undefined &&
      d !== undefined &&
      said(a, LOOK_AT_TOP_OWN) &&
      said(b, MAY_PUT_CREATURE_TAPPED_ATTACKING) &&
      said(c, PUT_REST_BOTTOM_RANDOM) &&
      said(d, RETURN_THAT_CREATURE_END_OF_COMBAT)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
      continue;
    }
    // Feather, Radiant Arbiter: the choice and payment, the copies, and what each copy targets.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, CHOOSE_CREATURES_AND_PAY) &&
      said(b, IF_YOU_DO_COPY_FOR_EACH) &&
      said(c, THE_COPY_TARGETS_THAT_CREATURE)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Barbflare Gremlin: the mana the player who tapped the land adds, and the damage the land deals to them.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, THAT_PLAYER_ADDS_PRODUCED_TYPE) &&
      said(b, THEN_THAT_LAND_DEALS_DAMAGE)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // V.A.T.S.: the choice of the targets of equal toughness and the destruction of the creatures chosen.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, CHOOSE_EQUAL_TOUGHNESS_TARGETS) &&
      said(b, DESTROY_THE_CHOSEN_CREATURES)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Sadistic Shell Game: each player's choice and the destruction of the creatures chosen.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, EACH_PLAYER_CHOOSES_CREATURE_YOU_DONT_CONTROL) &&
      said(b, DESTROY_THE_CHOSEN_CREATURES)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // The Horus Heresy: each player's choice, the controller first, and the destruction of the creatures chosen.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, STARTING_WITH_YOU_EACH_PLAYER_CHOOSES_CREATURE) &&
      said(b, DESTROY_EACH_CREATURE_CHOSEN_THIS_WAY)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Florian, Voldaren Scion: the look by the life the opponents lost, the card exiled with the rest on the bottom, and the permission to play it this turn.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, LOOK_AT_TOP_X_LIFE_LOST) &&
      said(b, EXILE_ONE_REST_BOTTOM_RANDOM) &&
      said(c, PLAY_THE_EXILED_CARD_THIS_TURN)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Vivien, Champion of the Wilds: the look, the card exiled face down with the rest, and the permission to cast it if it is a creature.
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, LOOK_AT_TOP_OWN) &&
      said(b, EXILE_ONE_FACE_DOWN_REST_ANY_ORDER) &&
      said(c, CAST_IT_IF_CREATURE)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Genesis Wave: the reveal, the take of any number of permanents and the rest into the graveyard (`effect.reveal-any-permanents-x`).
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_THE_TOP) &&
      (said(b, MAY_PUT_ANY_PERMANENTS_X) || said(b, MAY_PUT_ANY_ARTIFACTS_X)) &&
      said(c, THEN_PUT_REST_GRAVEYARD)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Knickknack Ouphe: the reveal, the take of any number of Auras and the rest on the bottom in a random order (`effect.reveal-any-auras-x`).
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_THE_TOP) &&
      said(b, MAY_PUT_ANY_AURAS_X) &&
      said(c, THEN_PUT_REST_BOTTOM_RANDOM)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Gandalf, Westward Voyager: the reveal of each opponent, the copy or the draw it decides and the otherwise (`effect.opponents-reveal-share-type`).
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, EACH_OPPONENT_REVEALS_TOP) &&
      said(b, IF_ANY_SHARES_TYPE_COPY) &&
      said(c, OTHERWISE_YOU_DRAW)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Powerbalance (CR 608.2c, 701.20a): the offer to reveal and the cast of the card revealed are one instruction (`effect.reveal-top-may-cast-same-value`).
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, MAY_REVEAL_TOP_CARD) &&
      said(b, IF_DO_CAST_IF_SAME_VALUE)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Jodah, the Unifier (CR 608.2g, 401.4): the exile until a legendary card, the cast of it and the rest to the bottom are one instruction (`effect.exile-until-lesser-cast-free`).
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, EXILE_UNTIL_YOU_EXILE) &&
      said(b, MAY_CAST_THAT_CARD_FREE) &&
      said(c, PUT_THE_REST_BOTTOM_RANDOM)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Issue 81 (Jhoira, Weatherlight Corsair): "Target opponent reveals cards from the top of their library until they reveal a historic permanent card. You put that card onto the battlefield
    // under your control and lose life equal to that permanent's mana value. That player puts the rest of the revealed cards on the bottom of their library in a random order.": one
    // instruction (`effect.player-reveals-until-you-put`).
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, PLAYER_REVEALS_UNTIL) &&
      said(b, YOU_PUT_AND_LOSE_LIFE) &&
      said(c, THAT_PLAYER_PUTS_REST_RANDOM)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Gwenom, Remorseless: the permission to play the top card of the library until end of turn and how a spell cast with it is paid for.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, MAY_LOOK_AND_PLAY_TOP) &&
      said(b, CAST_THIS_WAY_PAY_LIFE_PAY)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Nashi, Moon Sage's Scion: the permission to play one of the cards exiled and how a spell cast with it is paid for.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, MAY_PLAY_ONE_OF_THOSE) &&
      said(b, CAST_THIS_WAY_PAY_LIFE)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // The Ruinous Powers (issue 685): the opponent chosen at random and the exile from their library are one instruction.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, CHOOSE_RANDOM_OPPONENT_PLAIN) &&
      said(b, EXILE_TOP_THAT_PLAYERS_LIBRARY)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Valki, God of Lies (issue 143): the hands revealed and the creature card exiled from each, and the card chosen from the linked exile and the copy of it.
    if (
      a !== undefined &&
      b !== undefined &&
      ((said(a, EACH_OPPONENT_REVEALS_HAND) &&
        said(b, FOR_EACH_OPPONENT_EXILE_REVEALED_CREATURE)) ||
        (said(a, CHOOSE_LINKED_EXILE_MV_X) && said(b, BECOMES_A_COPY_OF_THAT_CARD)))
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Duress, Cruelclaw's Heist (CR 701.9, 701.13): the hand revealed, the card chosen from it and its discard or exile are one instruction; the choice may end with "and exile that card".
    if (
      a !== undefined &&
      b !== undefined &&
      c !== undefined &&
      said(a, REVEALS_THEIR_HAND) &&
      said(b, YOU_CHOOSE_FROM_IT) &&
      (said(c, THAT_PLAYER_DISCARDS_THAT_CARD) || said(c, EXILE_THAT_CARD))
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    if (
      a !== undefined &&
      b !== undefined &&
      ((said(a, REVEALS_THEIR_HAND) && said(b, YOU_CHOOSE_FROM_IT_AND_EXILE)) ||
        (said(a, THAT_PLAYER_REVEALS_AND_CHOOSES) && said(b, EXILE_THAT_CARD)))
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Strago and Relm (issue 97): the exile until a card is found, the free cast of it and, when there is one, what a creature spell gains.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, PLAYER_EXILES_UNTIL_CAST) &&
      (said(b, MAY_CAST_THAT_CARD_FREE) || said(b, MAY_CAST_THAT_CARD_DISCARD))
    ) {
      const last =
        c !== undefined &&
        (said(c, CREATURE_THIS_WAY_GAINS) || said(c, THEN_PUT_EXILED_BOTTOM_THAT_LIBRARY))
          ? c
          : b;
      out.push({ start: a.start, end: last.end });
      i += last === b ? 1 : 2;
      continue;
    }
    // Amped Raptor: the exile until a nonland card is found and the cast of it for energy.
    if (
      a !== undefined &&
      b !== undefined &&
      ((said(a, EXILE_UNTIL_YOU_EXILE) && said(b, MAY_CAST_THAT_CARD_ENERGY)) ||
        (said(a, THAT_PLAYER_EXILES_UNTIL) && said(b, MAY_CAST_THAT_CARD_LIFE)))
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Eladamri, Korvecdal: the reveal and what it puts onto the battlefield are one instruction.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, REVEAL_HAND_OR_TOP) &&
      said(b, IF_REVEALED_CREATURE_PUT)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Karn, the Great Creator: the choice and "put that card into your hand" are one instruction.
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, REVEAL_OUTSIDE_OR_EXILE) &&
      said(b, PUT_THAT_CARD_INTO_HAND)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Issue 81 (Proteus Staff): "That creature's controller reveals cards from the top of their library until they reveal a creature card. The player puts that card onto the battlefield and
    // the rest on the bottom of their library in any order." (`effect.controller-reveals-until-puts`).
    if (
      a !== undefined &&
      b !== undefined &&
      ((said(a, CONTROLLER_REVEALS_UNTIL) && said(b, THE_PLAYER_PUTS_ANY_ORDER)) ||
        (said(a, ITS_CONTROLLER_REVEALS_UNTIL) && said(b, THEY_PUT_RANDOM_ORDER)))
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // The Toymaker's Trap: the four sentences of the secret number.
    if (
      a !== undefined &&
      d !== undefined &&
      said(a, SECRET_NUMBER_CHOOSE) &&
      said(b, SECRET_NUMBER_GUESSED) &&
      said(c, SECRET_NUMBER_WRONG) &&
      said(d, SECRET_NUMBER_RIGHT)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
      continue;
    }
    // Cmdr. Troi, Outgoing Empath (Federation Fleet deck, group F): the four sentences of one instruction (three spans: the copy and its new targets are one).
    if (
      a !== undefined &&
      c !== undefined &&
      said(a, TROI_CAST) &&
      said(b, TROI_COPY) &&
      said(c, TROI_ELSE_DRAW)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
      continue;
    }
    // Issue 895 (Nissa's Pilgrimage): the search that splits its cards between two places, and the shuffle after it, are one instruction (`effect.search`).
    if (
      a !== undefined &&
      b !== undefined &&
      said(a, SEARCH_SPLIT_REST_JOIN[0]) &&
      said(b, SEARCH_SPLIT_REST_JOIN[1])
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
      continue;
    }
    // Counter Blitz deck, group E (Scholar of New Horizons): the four sentences of a search that may put its card onto the battlefield (`effect.search-reveal-may-put-else-hand`).
    if (
      a !== undefined &&
      d !== undefined &&
      [
        COUNTER_BLITZ_E_SEARCH_JOIN,
        SEARCH_PUT_OTHERWISE_HAND_JOIN,
        SEARCH_PUT_IF_TYPE_OTHERWISE_HAND_JOIN,
        SEARCH_PUT_IF_NAMED_OTHERWISE_HAND_JOIN,
      ].some(
        ([first, second, third, fourth]) =>
          said(a, first) && said(b, second) && said(c, third) && said(d, fourth),
      )
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
    } else if (
      a !== undefined &&
      d !== undefined &&
      [
        ...PEACE_OFFERING_QUAD_JOINS,
        ...SUSPEND_GRANT_QUAD_JOINS,
        ...REVEAL_UNTIL_QUAD_JOINS,
        ...LOOK_PUT_COUNTERS_QUAD_JOINS,
      ].some(
        ([first, second, third, fourth]) =>
          said(a, first) && said(b, second) && said(c, third) && said(d, fourth),
      )
    ) {
      // Illusionist's Gambit: four sentences of one instruction (`segment-peace-offering.ts`).
      out.push({ start: a.start, end: d.end });
      i += 3;
    } else if (
      a !== undefined &&
      c !== undefined &&
      [
        ...KEYWORD_COUNTERS_TRIPLE_JOINS,
        ...REVEAL_CHOOSE_KEYWORD_TRIPLE_JOINS,
        ...REVEAL_OPPONENTS_CHOOSE_TRIPLE_JOINS,
        ...PEACE_OFFERING_TRIPLE_JOINS,
        ...PREVENT_REFLECT_TRIPLE_JOINS,
        ...CHOOSE_TARGET_REDIRECT_DIES_TRIPLE_JOINS,
        ...ASSIMILATE_TRIPLE_JOINS,
        ...SEARCH_INSTEAD_TRIPLE_JOINS,
        ...SEARCH_COUNTED_SPLIT_TRIPLE_JOINS,
        ...SEARCH_BECOME_COPY_TRIPLE_JOINS,
        ...REVEAL_UNTIL_TRIPLE_JOINS,
        ...PAY_IF_ATTACHED_TRIPLE_JOINS,
        ...LOOK_PAY_LIFE_TRIPLE_JOINS,
        ...FLICKER_WITH_AURAS_TRIPLE_JOINS,
        ...SUSPEND_GRANT_TRIPLE_JOINS,
        ...FORETELL_TRIPLE_JOINS,
      ].some(([first, second, third]) => said(a, first) && said(b, second) && said(c, third))
    ) {
      // Tempt with Discovery, Selvala, Explorer Returned: three sentences of one instruction (`segment-peace-offering.ts`).
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      d !== undefined &&
      said(a, FINALE_CAST) &&
      said(b, FINALE_EXILE_INSTEAD) &&
      said(c, FINALE_COPY_TWICE) &&
      said(d, FINALE_NEW_TARGETS)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
    } else if (
      a !== undefined &&
      d !== undefined &&
      said(a, REVEAL_THE_TOP) &&
      said(b, MAY_PUT_AMONG_WITH_COUNTER) &&
      said(c, MAY_PUT_AMONG_HAND) &&
      said(d, PUT_THE_REST_GRAVEYARD)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
    } else if (
      a !== undefined &&
      d !== undefined &&
      said(a, LOOK_AT_TOP) &&
      said(b, MAY_PUT_AMONG_TAPPED) &&
      said(c, IF_NOT_PUT_AMONG_HAND) &&
      said(d, PUT_THE_REST)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
    } else if (
      a !== undefined &&
      d !== undefined &&
      said(a, REVEAL_UNTIL) &&
      said(b, MAY_PUT_THAT_CARD_ONTO) &&
      said(c, IF_YOU_DONT_HAND) &&
      said(d, PUT_THE_REST)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
    } else if (
      a !== undefined &&
      d !== undefined &&
      said(a, REVEAL_UNTIL) &&
      said(b, IF_ITS_MANA_VALUE_AT_MOST_ONTO) &&
      said(c, OTHERWISE_PUT_INTO_HAND) &&
      said(d, PUT_THE_REST)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
    } else if (
      a !== undefined &&
      d !== undefined &&
      said(a, LOOK_AT_TOP) &&
      said(b, PUT_FROM_AMONG_ONTO) &&
      said(c, IF_EQUIPMENT_ATTACH) &&
      said(d, PUT_REST_OF_THOSE)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
    } else if (
      a !== undefined &&
      d !== undefined &&
      said(a, EXILE_TWO_PILES_FIRST) &&
      said(b, OPPONENT_CHOOSES_ONE_PILE) &&
      said(c, PUT_THAT_PILE_GRAVEYARD) &&
      said(d, LOOK_AT_OTHER_PILE)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
    } else if (
      a !== undefined &&
      d !== undefined &&
      said(a, REVEAL_TOP_CARD) &&
      said(b, IF_REVEALED_BRANCH) &&
      said(c, IF_REVEALED_BRANCH) &&
      said(d, IF_REVEALED_BRANCH)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_TOP_CARD) &&
      said(b, IF_REVEALED_BRANCH) &&
      said(c, IF_REVEALED_BRANCH)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, REVEAL_TOP_CARD) &&
      said(b, IF_REVEALED_BRANCH) &&
      !said(b, IF_REVEALED_CARD)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_TOP_CARD) &&
      said(b, IF_REVEALED_CARD) &&
      (said(c, OTHERWISE_PUT_INTO_HAND) || said(c, OTHERWISE_DRAW_A_CARD))
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_TOP_LEAD) &&
      said(b, MAY_PUT_FROM_AMONG_ONTO) &&
      said(c, THEN_SHUFFLE_THE_REST)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, CHOOSE_CREATURE_OR_LAND) &&
      said(b, REVEAL_THE_TOP) &&
      said(c, PUT_ALL_CHOSEN_TYPE_HAND)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, EACH_REVEAL_TOP) &&
      said(b, EACH_LOSE_LIFE_OTHER) &&
      said(c, EACH_PUT_REVEALED_INTO_HAND)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      ((said(a, REVEAL_THE_TOP) && said(b, SEPARATES_INTO_PILES) && said(c, PUT_ONE_PILE)) ||
        (said(a, REVEAL_AND_SEPARATE_OWN) &&
          said(b, OPPONENT_CHOOSES_ONE_PILE) &&
          said(c, PUT_THAT_PILE_HAND_OTHER_GRAVEYARD)) ||
        (said(a, SEARCH_WITH_MANA_VALUE) &&
          said(b, REPEAT_FOR_MANA_VALUES) &&
          said(c, THEN_SHUFFLE_ONLY)))
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      b !== undefined &&
      ((said(a, CHOOSE_TWO_PLAYERS) && said(b, CONTROL_EACH_OTHER)) ||
        (said(a, SEPARATES_ALL_PERMANENTS) && said(b, SACRIFICE_RANDOM_PILE)))
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, OPPONENTS_SEPARATE_CREATURES) &&
      said(b, YOU_CHOOSE_ONE_OF_THEIR_PILES) &&
      said(c, SACRIFICE_CHOSEN_PILE)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, THAT_PLAYER_EXILES_UNTIL) &&
      said(b, MAY_CAST_THAT_CARD_FREE) &&
      said(c, THEN_THAT_PLAYER_BOTTOM_RANDOM)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, CHOOSE_EXILED_WITH) &&
      said(b, MAY_CAST_THAT_FREE) &&
      said(c, BOTTOM_RIDER)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, CHOOSE_GRAVEYARD_CARD_SENTENCE) &&
      said(b, MAY_CAST_IT_THIS_TURN) &&
      said(c, EXILE_THAT_SPELL_INSTEAD_YOUR)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, EXILE_IT_THEN_UNTIL_NONLAND) &&
      said(b, DAMAGE_DIFFERENCE_OF_SPELL_AND_FOUND) &&
      said(c, MAY_CAST_THAT_CARD_FREE)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(
        a,
        /(?:^|, )exile cards from the top of your library until you exile a nonland card\.$/i,
      ) &&
      said(b, MAY_CAST_EXILED_BY_POWER) &&
      said(c, PUT_NOT_CAST_BOTTOM)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, EXILE_UNTIL_NONLAND) &&
      said(b, MAY_CAST_FREE_IF) &&
      said(c, ELSE_INTO_HAND)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, EXILE_UNTIL_A_CARD) &&
      (said(b, PUT_FOUND_REST_BOTTOM) || said(b, PUT_FOUND_BATTLEFIELD_OR_HAND))
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, LOOK_AT_TOP_CARD_COST) &&
      said(b, IF_ITS_CARD_MAY_PUT) &&
      said(c, IF_NOT_ONTO_BATTLEFIELD_HAND)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, LOOK_AT_TOP_CARD) &&
      said(b, IF_ITS_CARD_MAY_TAKE) &&
      said(c, ELSE_BOTTOM_OF_LIBRARY)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      d !== undefined &&
      said(a, EACH_PLAYER_CHOOSES_CARD_NAME) &&
      said(b, THEN_EACH_PLAYER_REVEALS_TOP) &&
      said(c, IF_REVEALED_CHOSEN_NAME_HAND) &&
      said(d, IF_NOT_THAT_PLAYER_BOTTOM)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
    } else if (
      a !== undefined &&
      d !== undefined &&
      said(a, EACH_PLAYER_REVEALS_TOP) &&
      said(b, FOR_EACH_LAND_REVEALED_TOKEN) &&
      said(c, THEN_CREATURES_GET_PER_NONLAND) &&
      said(d, THEN_EACH_PLAYER_DRAWS_A_CARD)
    ) {
      out.push({ start: a.start, end: d.end });
      i += 3;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, EACH_PLAYER_REVEALS_TOP) &&
      said(b, FOR_EACH_CREATURE_REVEALED_COPY) &&
      said(c, IF_NO_CREATURE_REVEALED_RETURN)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, EACH_PLAYER_REVEALS_TOP) &&
      said(b, FOR_EACH_NONLAND_REVEALED_INVESTIGATE) &&
      said(c, THEN_EACH_PLAYER_DRAWS_A_CARD)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, OPPONENT_REVEALS_TOP_X) &&
      said(b, MAY_PUT_NONLAND_MV_X) &&
      said(c, THAT_PLAYER_PUTS_REST_BOTTOM)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, TARGET_PLAYER_EXILES_TOP_X_WHERE) &&
      said(b, MAY_CAST_INSTANT_SORCERY_FROM_AMONG) &&
      said(c, THEN_THAT_PLAYER_PUTS_REST_BOTTOM)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, EXILE_TOP_X_CARDS) &&
      said(b, MAY_CAST_INSTANT_SORCERY_MV_X_FROM_AMONG) &&
      said(c, THEN_PUT_EXILED_INSTANTS_SORCERIES_HAND_REST_BOTTOM)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, EXILE_TOP_CARDS) &&
      said(b, MAY_PUT_FROM_AMONG_ONTO) &&
      said(c, UNTIL_EOT_EACH_TYPE)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_TOP_CARD) &&
      said(b, DRAW_IF_REVEALED) &&
      said(c, ELSE_PUT_COUNTERS)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, EXILE_OPPONENT_TOP_AND_TREASURE) &&
      said(b, MAY_CAST_EXILED_IF_UNDER_ARTIFACTS) &&
      said(c, ELSE_MAY_CAST_THIS_TURN)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_TOP_CARD) &&
      said(b, MAY_CAST_IF_LESSER) &&
      said(c, ELSE_CAST_INTO_HAND)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_TOP_CARD) &&
      said(b, MAY_PUT_ONTO_IF_CARD) &&
      said(c, OTHERWISE_PUT_INTO_HAND)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_TOP_CARD) &&
      said(b, MAY_CAST_IF_SHARES) &&
      said(c, ELSE_CAST_ONTO_BOTTOM)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      // Wheel of Misfortune (CR 608.2c): the numbers, the damage and the wheel are one instruction.
      a !== undefined &&
      c !== undefined &&
      said(a, SECRET_NUMBERS_SENTENCE) &&
      said(b, DAMAGE_TO_CHOSE_HIGHEST) &&
      said(c, NOT_LOWEST_DISCARDS)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      // Gifts Ungiven (CR 608.2c): the search, the opponent's pick, the two destinations and the shuffle are one instruction.
      a !== undefined &&
      spans[i + 3] !== undefined &&
      said(a, SEARCH_DIFFERENT_NAMES) &&
      said(b, OPPONENT_CHOOSES_OF_THOSE) &&
      said(c, PUT_CHOSEN_INTO_GRAVEYARD) &&
      said(spans[i + 3], THEN_SHUFFLE)
    ) {
      out.push({ start: a.start, end: (spans[i + 3] as Span).end });
      i += 3;
    } else if (
      // Intuition (CR 608.2c): the search, the opponent's pick, the two destinations and the shuffle are one instruction.
      a !== undefined &&
      spans[i + 3] !== undefined &&
      said(a, SEARCH_AND_REVEAL_COUNTED) &&
      said(b, OPPONENT_CHOOSES_ONE) &&
      said(c, PUT_THAT_CARD_HAND_REST_GRAVEYARD) &&
      said(spans[i + 3], THEN_SHUFFLE)
    ) {
      out.push({ start: a.start, end: (spans[i + 3] as Span).end });
      i += 3;
    } else if (
      // Scroll Rack (CR 608.2c): the three sentences are one exchange of hand cards with the top of the library.
      a !== undefined &&
      c !== undefined &&
      said(a, EXILE_ANY_NUMBER_FROM_HAND_FACE_DOWN) &&
      said(b, PUT_THAT_MANY_FROM_TOP_INTO_HAND) &&
      said(c, LOOK_AT_EXILED_PUT_ON_TOP)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, EXILE_CARD_THEN_COPY) &&
      said(b, IF_YOU_DO_COPY_IT) &&
      said(c, MAY_CAST_THE_COPY_PAYING)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, EXILE_NONLAND_AT_RANDOM) &&
      said(b, COPY_IT) &&
      said(c, MAY_CAST_THE_COPY)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, BECOMES_LAND_CREATURE) &&
      said(b, ITS_STILL_A_LAND) &&
      said(c, IT_CANT_BE_BLOCKED_THIS_TURN)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, FOR_EACH_OPPONENT_CHOOSE_TARGET) &&
      said(b, CONTROLLER_MAY_EXILE_EACH_CHOSEN) &&
      said(c, THEN_IF_CHOSEN_STILL_SEARCH)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, FLIP_COIN_FOR_EACH_OPPONENT) &&
      said(b, FOR_EACH_FLIP_YOU_WIN) &&
      said(c, FOR_EACH_FLIP_YOU_LOSE)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, CHOOSE_OPPONENT_AT_RANDOM) &&
      said(b, ATTACKS_THAT_PLAYER_THIS_COMBAT) &&
      said(c, CANT_CHOOSE_TAP_IT)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      b !== undefined &&
      ((said(a, REVEAL_THE_TOP) && said(b, PUT_ONE_AMONG_REST_GRAVEYARD)) ||
        (said(a, REVEAL_TOP_LEAD) && said(b, PUT_ONE_OTHER_GRAVEYARD)) ||
        (said(a, LOOK_TOP_X_WHERE) && said(b, IF_YOU_DO_ONE_ON_TOP_REST_BOTTOM)) ||
        (said(a, REVEAL_THAT_MANY) && said(b, PUT_ONE_REVEALED_HAND_REST_GRAVEYARD)) ||
        (said(a, SHUFFLE_THEN_REVEAL) && said(b, IF_ITS_CARD_PUT_ONTO)) ||
        (said(a, CHOOSE_TARGET_CREATURE) && said(b, ITS_OWNER_SHUFFLES_IT)) ||
        (said(a, CHOOSE_TARGET_PERMANENT) && said(b, ITS_OWNER_SHUFFLES_IT_PLAIN)) ||
        (said(a, OFFER_AN_OPPONENT_CONTROL) && said(b, IF_YOU_DO_GOADED_WHILE_THEY_CONTROL)) ||
        (said(a, CREATE_TOKENS) && said(b, TOKENS_HAVE_QUOTED_ABILITY)) ||
        (said(a, CREATE_NAMED_TOKEN) && said(b, NAMED_TOKEN_ENTERS_TAPPED_ATTACKING)) ||
        (said(a, CREATE_COPY_TOKEN) && said(b, TOKEN_ENTERS_TAPPED_ATTACKING_THAT_PLAYER)) ||
        // Thousand-Faced Shadow (CR 508.4): "... a copy of another target attacking creature. The token enters tapped and attacking." names no player.
        (said(a, CREATE_COPY_TOKEN) && said(b, TOKEN_ENTERS_TAPPED_ATTACKING)) ||
        (said(a, FOR_EACH_CREATE_COPY_TOKEN) && said(b, TOKENS_ENTER_TAPPED_ATTACKING)) ||
        (said(a, POPULATE_SENTENCE) && said(b, TOKEN_ENTERS_TAPPED_ATTACKING)) ||
        (said(a, LOOK_AT_DEFENDERS_HAND) && said(b, PUT_CREATURE_FROM_IT_ATTACKING)) ||
        (said(a, CHOOSE_PLAYER_OR_PLANESWALKER_ATTACKED) &&
          said(b, SELF_IS_ATTACKING_THAT_PLAYER_OR_PLANESWALKER)) ||
        (said(a, DELAYED_TOKENS_FOR_EACH_GRAVEYARD) && said(b, THOSE_TOKENS_HAVE_QUOTED_ABILITY)) ||
        (said(a, CREATE_TOKEN_FOR_EACH) && said(b, THOSE_TOKENS_HAVE_QUOTED_ABILITY)) ||
        (said(a, CHOOSE_PER_OPPONENT) && said(b, COPY_ONE_OF_THOSE)) ||
        // Shellshock (CR 608.2d, 115.1): "For each opponent, choose up to one target creature that player controls. ~ deals X damage to each of those creatures."
        (said(a, FOR_EACH_OPPONENT_CHOOSE_TARGET) && said(b, DEALS_DAMAGE_TO_EACH_OF_THOSE)) ||
        // Comet Storm (CR 702.33c, 601.2b-c): "Choose any target, then choose another target for each time ~ was kicked. ~ deals X damage to each of them."
        (said(a, CHOOSE_TARGET_PER_KICK) && said(b, DEALS_DAMAGE_TO_EACH_OF_THEM)) ||
        // Strength of the Tajuru (CR 702.33c, 601.2b-c, 122.6): "Choose target creature, then choose another target creature for each time ~ was kicked. Put X +1/+1 counters on each of them."
        (said(a, CHOOSE_CREATURE_PER_KICK) && said(b, PUT_COUNTERS_ON_EACH_OF_THEM)) ||
        (said(a, CREATE_AURA_TOKEN) && said(b, TOKEN_HAS_ENCHANT)) ||
        (said(a, LOOK_AT_TOP_CARD) && said(b, IF_ITS_CARD_MAY_TAKE)) ||
        (said(a, LOOK_AT_TOP_CARD) && said(b, YOU_MAY_EXILE_IT_FACE_DOWN)) ||
        (said(a, UNTIL_EOT_PLAY_CARDS_EXILED_WITH) && said(b, SPELLS_CAST_THIS_WAY_COST_LESS)) ||
        (said(a, LOOK_AT_TOP_CARD_COST) && said(b, IF_ITS_LAND_OR_MAY_PUT)) ||
        // Explorer's Scope (CR 608.2c): a look at the top card and a land card that may be put onto the battlefield tapped (`effect.look-top-land-may-battlefield`).
        (said(a, LOOK_AT_TOP_CARD_COST) && said(b, IF_ITS_CARD_MAY_PUT_TAPPED)) ||
        (said(a, REVEAL_TOP_CARD) && said(b, IF_REVEALED_CARD)) ||
        (said(a, THEY_BECOME) && said(b, THEY_ARE_STILL)) ||
        (said(a, ALL_LANDS_BECOME) && said(b, THEY_ARE_STILL)) ||
        (said(a, MAY_HAVE_TARGET_LAND_BECOME) && said(b, ITS_STILL_A_LAND)) ||
        (said(a, BECOMES_LAND_CREATURE) && said(b, ITS_STILL_A_LAND)) ||
        (said(a, ENCHANTED_LAND_IS_CREATURE) && said(b, ITS_STILL_A_LAND)) ||
        (said(a, BECOMES_CREATURE_COUNTERS) && said(b, HES_STILL_A_PLANESWALKER)) ||
        (said(a, BECOMES_LEGENDARY_CREATURE) && said(b, ITS_STILL_AN_ARTIFACT_OR_ENCHANTMENT)) ||
        (said(a, IT_BECOMES_LAND_CREATURE) && said(b, ITS_STILL_A_LAND)) ||
        (said(a, RETURN_IT_FACE_DOWN) && said(b, ITS_A_FOREST_LAND)) ||
        (said(a, RETURN_IT_TO_THE_BATTLEFIELD) && said(b, ITS_AN_AURA_WITH_QUOTED_ABILITY)) ||
        (said(a, BECOMES_LAND_CREATURE_TRAILING) && said(b, ITS_STILL_A_LAND)) ||
        (said(a, COUNT_LIBRARY) && said(b, LIFE_TOTAL_BECOMES_THAT_NUMBER)) ||
        (said(a, DRAW_AND_REVEAL) && said(b, REMOVE_COUNTERS_MANA_VALUE)) ||
        (said(a, EACH_PLAYER_EXILES) && said(b, WHEN_NONLAND_EXILED)) ||
        (said(a, EXILE_TARGET_GRAVEYARD_CARD) && said(b, WHEN_CREATURE_CARD_EXILED)) ||
        (said(a, EACH_PLAYER_REVEALS_TOP) && said(b, FOR_EACH_NONLAND_REVEALED_TOKEN)) ||
        (said(a, EACH_PLAYER_REVEALS_TOP) && said(b, ENTERS_WITH_TOTAL_MV_REVEALED)) ||
        (said(a, FOR_EACH_LAND_DESTROYED_SEARCH) && said(b, EACH_WHO_SEARCHED_SHUFFLES)) ||
        (said(a, TAP_MINE_AND_OPPONENT_CHOICE) && said(b, THOSE_CREATURES_FIGHT)) ||
        (said(a, CHOOSE_ARTIFACT_AND_GRAVEYARD_CARD) && said(b, IF_BOTH_LEGAL_SWAP)) ||
        (said(a, EXILE_UP_TO_ONE_NONLAND) && said(b, OWNER_MAY_CAST_WHILE_EXILED)) ||
        (said(a, FOR_EACH_PLAYER_CHOOSE) && said(b, THEN_SACRIFICE_OTHERS)) ||
        (said(a, FOR_EACH_PLAYER_CHOOSE_CREATURE) && said(b, SACRIFICE_CREATURES_NOT_CHOSEN)) ||
        (said(a, EACH_PLAYER_VOW_KEEP) && said(b, THOSE_CREATURES_CANT_ATTACK_YOU)) ||
        (said(a, EACH_PLAYER_CHOOSES_ONE_THEY_CONTROL) && said(b, DESTROY_THE_REST)) ||
        (said(a, EACH_OPPONENT_CHOOSES_ONE_THEY_CONTROL) && said(b, YOU_GAIN_CONTROL_OF_THOSE)) ||
        (said(a, OPPONENT_CHOOSES_EXILED) && said(b, PUT_THAT_CARD_BOTTOM_RETURN_OTHER)) ||
        (said(a, FOR_EACH_OPPONENT_CHOOSE) && said(b, DESTROY_THE_CHOSEN_PERMANENTS)) ||
        (said(a, FOR_EACH_OPPONENT_CHOOSE) && said(b, DESTROY_THOSE_CREATURES)) ||
        (said(a, FOR_EACH_OPPONENT_CHOOSE) && said(b, DESTROY_ONE_OF_THEM_AT_RANDOM)) ||
        (said(a, EACH_PLAYER_SHUFFLES_OWNED) && said(b, EACH_PLAYER_PUTS_REVEALED_STAGES)) ||
        // Counter Blitz deck, group C (Summon: Valefor): each opponent's choice and the move of the permanents chosen.
        COUNTER_BLITZ_C_JOINS.some(([first, second]) => said(a, first) && said(b, second)) ||
        // Tempt with Bunnies: the offer to each opponent and what the controller does for each who accepts.
        [
          ...PEACE_OFFERING_PAIR_JOINS,
          ...PREVENT_REFLECT_PAIR_JOINS,
          ...EXILE_INSTEAD_RETURN_PAIR_JOINS,
          ...SUSPEND_GRANT_PAIR_JOINS,
          ...SEARCH_OPPONENT_PAIR_JOINS,
          ...SEARCH_PUT_BOTH_PAIR_JOINS,
          ...SEARCH_TOP_PAIR_JOINS,
          ...BARGAIN_CAST_PAIR_JOINS,
          ...SEARCH_SET_PT_PAIR_JOINS,
          ...EXILE_UNTIL_COUNT_PAIR_JOINS,
          ...ENTROPIC_PAIR_JOINS,
          ...FACELESS_MENACE_PAIR_JOINS,
          ...SEIZE_CONTROL_PAIR_JOINS,
          // Final Fortune (CR 603.7, 500.7).
          ...EXTRA_TURN_PAIR_JOINS,
          ...SECRET_NUMBERS_PAIR_JOINS,
          ...REVEAL_UNTIL_PAIR_JOINS,
          ...POWER_HUNGRY_PAIR_JOINS,
          ...AURA_TOKENS_EACH_PAIR_JOINS,
          ...REPEAT_UNLESS_PAIR_JOINS,
          ...KEYWORD_CARDS_PAIR_JOINS,
          ...KEYWORD_GAIN_PAIR_JOINS,
          ...UNTAP_ANIMATE_PAIR_JOINS,
          ...VILLAINOUS_PAIR_JOINS,
          SPARE_ONE_DESTROY_REST_JOIN,
          ...FORETELL_PAIR_JOINS,
          ...UNDEAD_UNLEASHED_F_JOINS,
          ...CAST_ELSEWHERE_PAIR_JOINS,
          ...RADIANCE_JOINS,
          ...CLASH_PAIR_JOINS,
          ...REPEAT_BY_OPPONENT_PAIR_JOINS,
        ].some(([first, second]) => said(a, first) && said(b, second)) ||
        (said(a, EXILE_TOP_CARD_SENTENCE) && said(b, PLAY_UNTIL_EXILE_ANOTHER)) ||
        (said(a, MAY_EXILE_TOP_CARD_SENTENCE) && said(b, IF_YOU_DO_PLAY_UNTIL_EXILE_ANOTHER)) ||
        (said(a, EXILE_AT_RANDOM) && said(b, PLAY_THE_EXILED_CARD)) ||
        (said(a, CHOOSE_EXILED_WITH) && said(b, MAY_CAST_THAT_FREE)) ||
        (said(a, CHOOSE_GRAVEYARD_CARD_SENTENCE) && said(b, MAY_CAST_IT_THIS_TURN)) ||
        // Jar of Eyeballs (CR 107.3c): the count "X, where X is ..." of the first sentence, the rest on the bottom in an order the player chooses.
        (said(a, LOOK_TOP_X_WHERE) && said(b, PUT_HAND_REST_BOTTOM)) ||
        (said(a, LOOK_AT_TOP) &&
          (said(b, PUT_HAND_REST_BOTTOM) ||
            said(b, PUT_HAND_REST_TOP) ||
            said(b, PUT_HAND_OTHER_BOTTOM) ||
            said(b, PUT_HAND_TOP_BOTTOM) ||
            said(b, PUT_HAND_REST_GRAVEYARD))) ||
        (said(a, LOOK_REORDER_TARGET_PLAYER) && said(b, MAY_HAVE_THAT_PLAYER_SHUFFLE)) ||
        (said(a, LOOK_AT_TOP_TARGET_LIBRARY) && said(b, PUT_ONE_BACK_REST_THEIR_GRAVEYARD)) ||
        (said(a, CHOOSE_GRAVEYARD_PAIR) && said(b, MAY_RETURN_THOSE_CARDS)) ||
        (said(a, CAST_TARGET_FROM_GRAVEYARD) && said(b, EXILE_THAT_SPELL_INSTEAD)) ||
        (said(a, CAST_PER_OPPONENT_FREE) && said(b, EXILE_A_SPELL_CAST_THIS_WAY_INSTEAD)) ||
        (said(a, CAST_FROM_OPPONENT_GRAVEYARD_FREE) && said(b, EXILE_THAT_SPELL_INSTEAD_THEIR)) ||
        (said(a, CAST_FROM_THAT_PLAYERS_GRAVEYARD_FREE) && said(b, EXILE_THAT_SPELL_INSTEAD)) ||
        (said(a, MAY_CAST_FROM_YOUR_GRAVEYARD) && said(b, EXILE_THAT_SPELL_INSTEAD_YOUR)) ||
        (said(a, CAST_FROM_YOUR_GRAVEYARD_FREE) && said(b, EXILE_THAT_SPELL_INSTEAD_YOUR)) ||
        (said(a, CAST_FROM_YOUR_GRAVEYARD_PAID) && said(b, EXILE_THAT_SPELL_INSTEAD_YOUR)) ||
        (said(a, CAST_SPELL_FROM_YOUR_GRAVEYARD_FREE) && said(b, EXILE_THAT_SPELL_INSTEAD_YOUR)) ||
        (said(a, CAST_ANY_GRAVEYARD_SPELL_SPIRITS) && said(b, EXILE_THAT_SPELL_INSTEAD)) ||
        ((said(a, ADD_MANA_SENTENCE) || said(a, ADD_THAT_MUCH_SENTENCE)) &&
          (said(b, MANA_STAYS_SENTENCE) || said(b, MANA_STAYS_COMBAT_SENTENCE))) ||
        (said(a, RETURN_TO_BATTLEFIELD_SENTENCE) && said(b, IF_X_THOSE_ARE_CREATURES_SENTENCE)) ||
        (said(a, SHARE_KEYWORD_SENTENCE) && said(b, THE_SAME_IS_TRUE_SENTENCE)) ||
        (said(a, CHOOSE_ODD_OR_EVEN) && said(b, RETURN_CHOSEN_PARITY)) ||
        (said(a, CHOOSE_ODD_OR_EVEN) && said(b, EXILE_CHOSEN_PARITY)) ||
        (said(a, PHASE_OUT_UNTIL_LEAVES_SENTENCE) && said(b, TAP_AS_IT_PHASES_IN)) ||
        (said(a, CREATE_TOKEN_SENTENCE) && said(b, EMERGE_PAID_INSTEAD_SENTENCE)) ||
        (said(a, CHOOSE_UP_TO_CREATURES) && said(b, DESTROY_THE_REST)) ||
        ((said(a, CHOOSE_ODD_OR_EVEN) || said(a, TRIGGER_CHOOSE_ODD_OR_EVEN)) &&
          said(b, CHOSEN_PARITY_CANT_BLOCK)) ||
        (said(a, CHOOSE_ANY_OPPONENT_AT_RANDOM) && said(b, ATTACKS_THAT_PLAYER_THIS_COMBAT)) ||
        (said(a, EACH_PLAYER_ROLLS_D) && said(b, IF_OPPONENTS_HIGHEST_CANT_ATTACK)) ||
        (said(a, PLAYER_MANA_ABILITY_SENTENCE) && said(b, IF_YOU_DO_ADD_SENTENCE)) ||
        (said(a, PREVENT_ALL_SENTENCE) && said(b, FOR_EACH_PREVENTED_SENTENCE)) ||
        (said(a, PREVENT_ALL_SENTENCE) && said(b, GAIN_LIFE_PREVENTED_SENTENCE)) ||
        (said(a, EXILE_ALL_TARGET_PLAYER_CONTROLS) && said(b, THAT_PLAYER_SEARCHES_THAT_MANY)) ||
        (said(a, EXILE_AND_COPY_IT) && said(b, MAY_CAST_THE_COPY)) ||
        (said(a, ITS_CONTROLLER_MAY_PAY) && said(b, IF_THEY_DO_THEY_DRAW)) ||
        ((said(a, EACH_OPPONENT_MAY_CREATE) || said(a, TRIGGER_EACH_OPPONENT_MAY_CREATE)) &&
          said(b, FOR_EACH_OPPONENT_WHO_DOES_CREATE)) ||
        (said(a, EXILE_CARD_SENTENCE) && said(b, FOR_EACH_EXILED_COPY_IT)) ||
        (said(a, COPY_EACH_EXILED_WITH) && said(b, MAY_CAST_ANY_COPIES)) ||
        (said(a, MAY_COPY_THE_EXILED_CARD) && said(b, IF_YOU_DO_MAY_CAST_THE_COPY)) ||
        (said(a, PAY_REFLEXIVE_AND_COPY_THEM) && said(b, MAY_CAST_ANY_COPIES)) ||
        (said(a, SEPARATES_INTO_PILES) && said(b, PUT_ALL_FROM_CHOSEN_PILE)) ||
        (said(a, REVEAL_THE_TOP) && said(b, PUT_ALL_FROM_AMONG)) ||
        (said(a, REVEAL_THAT_MANY) && said(b, PUT_ALL_OR_ANY_FROM_AMONG_BOTTOM)) ||
        (said(a, REVEAL_THE_TOP) && said(b, PUT_UP_TO_TOTAL_SACRIFICED)) ||
        (said(a, REVEAL_TOP_LEAD) && said(b, PUT_ALL_OR_ANY_FROM_AMONG_BOTTOM)) ||
        (said(a, REVEAL_TOP_LEAD) && said(b, PUT_ALL_REVEALED_HAND)) ||
        (said(a, REVEAL_TOP_LEAD) && said(b, PUT_ANY_NUMBER_HAND_REST_GRAVEYARD)) ||
        (said(a, REVEAL_TOP_LEAD) && said(b, PUT_UP_TO_HAND_REST_REVEALED_GRAVEYARD)) ||
        (said(a, CHOOSE_PER_PLAYER_GRAVEYARD) && said(b, PUT_THOSE_CARDS_ONTO)) ||
        (said(a, CHOOSE_TARGET_CREATURE) && said(b, WHEN_THAT_CREATURE_DIES_RETURN)) ||
        (said(a, CHOOSE_LAND_YOU_CONTROL) && said(b, THEN_SEARCH_SAME_NAME_AS_CHOSEN_LAND)) ||
        (said(a, CHOOSE_ANOTHER_ARTIFACT_CREATURE) &&
          said(b, WHEN_THAT_CREATURE_DIES_RETURN_TAPPED)) ||
        (said(a, OPPONENTS_CHOOSE_GRAVEYARD_CARD) && said(b, RETURN_EACH_CARD_CHOSEN)) ||
        (said(a, OPPONENTS_CHOOSE_OWN_GRAVEYARD_CARD) && said(b, PUT_THOSE_CARDS_ONTO)) ||
        (said(a, CHOOSE_EXILED_VOID_CARD) && said(b, MAY_PLAY_IT_FREE)) ||
        (said(a, COUNTER_TARGET_SPELL) && said(b, EXILE_COUNTERED_THEN_CAST)) ||
        // Pact of Negation (CR 603.7, 118.12a): "At the beginning of your next upkeep, pay {3}{U}{U}." and "If you don't, you lose the game." are one delayed payment.
        (said(a, AT_NEXT_UPKEEP_PAY) && said(b, IF_YOU_DONT_LOSE_THE_GAME)) ||
        // Force of Negation (CR 701.6a, 614.1a): "Counter target noncreature spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard." (the three-sentence form of Kheru Spellsnatcher is kept whole below).
        (said(a, COUNTER_TARGET_SPELL) &&
          said(b, EXILE_COUNTERED_INSTEAD) &&
          !(c !== undefined && said(c, MAY_CAST_FREE_WHILE_EXILED))) ||
        (said(a, COUNTER_TARGET_SPELL) && said(b, BOTTOM_COUNTERED_INSTEAD)) ||
        (said(a, COUNTER_TARGET_SPELL) && said(b, TOP_COUNTERED_INSTEAD)) ||
        (said(a, COUNTER_TARGET_SPELL) && said(b, HAND_COUNTERED_INSTEAD)) ||
        (said(a, COUNTER_TARGET_SPELL) && said(b, TOP_OR_BOTTOM_COUNTERED_INSTEAD)) ||
        (said(a, SHUFFLE_THEN_REVEAL_UNTIL) && said(b, EXILE_THAT_CARD_REST_BOTTOM)) ||
        (said(a, WHENEVER_COPY_EXILED_CARD) && said(b, MAY_CAST_THE_COPY)) ||
        (said(a, MAY_CAST_IN_A_GRAVEYARD) && said(b, WHEN_CAST_IT_GAINS_ABILITIES)) ||
        (said(a, EACH_PLAYER_CHOOSES_CREATURES) && said(b, EXILE_THEM_UNTIL_LEAVES)) ||
        (said(a, GAINS_ABILITIES_OF_TARGET) && said(b, SPEND_BLUE_AS_ANY_COLOR)) ||
        (said(a, LOOK_AT_TOP) && said(b, PUT_ANY_REST_HAND)) ||
        (said(a, GAINS_FLASHBACK) && said(b, FLASHBACK_COST_IS_MANA_COST)) ||
        (said(a, GAINS_ESCAPE_TARGET) && said(b, ESCAPE_COST_IS_MANA_COST_PLUS)))
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      c !== undefined &&
      (((said(a, LOOK_AT_TOP) || said(a, LOOK_TOP_X_WHERE)) &&
        (said(b, TAKE_FROM_AMONG) ||
          said(b, TAKE_ANY_OF_CHOSEN_TYPE) ||
          said(b, PUT_ANY_TOTAL) ||
          said(b, PUT_UP_TO_FROM_AMONG) ||
          said(b, PUT_FROM_AMONG_ONTO) ||
          said(b, CAST_FROM_AMONG_FREE) ||
          said(b, CAST_FROM_AMONG_WITH_LIMIT_FREE))) ||
        (said(a, REVEAL_THE_TOP) && said(b, PUT_FROM_AMONG_REVEALED)) ||
        (said(a, REVEAL_THAT_MANY) && said(b, PUT_ONE_OF_EACH_FROM_AMONG)) ||
        // Hatchery Spider (CR 701.20a, 107.3c): "You may put a green permanent card with mana value X or less from among them onto the battlefield." after the reveal of X cards.
        (said(a, REVEAL_TOP_X_WHERE) &&
          (said(b, CAST_FROM_AMONG_REVEALED) || said(b, PUT_FROM_AMONG_ONTO)))) &&
      (said(c, PUT_THE_REST) ||
        (said(a, LOOK_AT_TOP) && said(b, TAKE_FROM_AMONG) && said(c, THEN_PUT_THE_REST)))
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, COUNTER_TARGET_SPELL) &&
      said(b, TIME_COUNTERS_COUNTERED_INSTEAD) &&
      said(c, GAINS_SUSPEND)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, CHOOSE_SPELL_THEN_FLIP) &&
      said(b, WIN_TAKE_THAT_SPELL) &&
      said(c, LOSE_COUNTER_THAT_SPELL)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_UNTIL) &&
      said(b, MAY_CAST_THAT_CARD_FREE) &&
      said(c, PUT_REVEALED_NOT_CAST_BOTTOM)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, REVEAL_UNTIL) &&
      said(b, MAY_PUT_THAT_CARD_ONTO_BATTLEFIELD) &&
      said(c, THEN_PUT_REST_BOTTOM_RANDOM)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, LOOK_AT_TOP) &&
      said(b, PUT_UP_TO_LANDS_TAPPED_REST) &&
      said(c, IF_FEWER_LANDS_PROLIFERATE)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, LOOK_TOP_X_WHERE_ANYWHERE) &&
      said(b, PUT_FROM_AMONG_ONTO) &&
      said(c, PUT_THE_REST)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, COUNTER_TARGET_SPELL) &&
      said(b, EXILE_COUNTERED_INSTEAD) &&
      said(c, MAY_CAST_FREE_WHILE_EXILED)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, EXILE_ANY_NUMBER_OWN) &&
      said(b, RETURN_EACH_OF_THEM_NEXT_END) &&
      said(c, EACH_OF_THEM_ENTERS_WITH)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      b !== undefined &&
      c !== undefined &&
      ((said(a, ADD_X_COMBINATION_SENTENCE) && said(b, SPEND_ONLY_SPELLS_SENTENCE)) ||
        (said(a, ADD_MANA_SENTENCE) && said(b, MANA_NOT_NONARTIFACT_SENTENCE))) &&
      said(c, MANA_STAYS_SENTENCE)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, EXILE_CARD_FROM_A_GRAVEYARD) &&
      said(b, COPY_THAT_CARD_TIMES) &&
      said(c, MAY_CAST_THE_COPIES)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      b !== undefined &&
      c !== undefined &&
      said(a, EXILE_TWO_CARDS_FROM_GRAVEYARDS) &&
      said(b, COPY_THOSE_CARDS) &&
      said(c, CAST_THE_COPIES_IF_ABLE)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, EACH_PLAYER_CHOOSES_FEWEST_LANDS) &&
      said(b, DISCARD_AND_SACRIFICE_SAME_WAY)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, LOOK_EXILE_ONE_FACE_DOWN) &&
      said(b, MAY_CAST_THAT_CARD_ANY_TYPE)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      c !== undefined &&
      said(a, CONTROLLER_LOOKS_EXILES) &&
      said(b, THEY_MAY_PLAY_THAT_CARD) &&
      said(c, MANA_OF_ANY_TYPE_THIS_WAY)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, LOOK_TOP_TWO_TARGET_OPPONENT) &&
      said(b, EXILE_ONE_FACE_DOWN_OTHER_BOTTOM)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, LOOK_AT_TOP) &&
      said(b, SPLIT_THE_TOP)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, RETURN_GREATEST_POWER) &&
      said(b, TIED_FOR_GREATEST_POWER)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, REVEAL_UNTIL) &&
      said(b, PUT_THAT_CARD)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, REVEAL_UNTIL_CHOSEN_TYPE_FIRST) &&
      said(b, PUT_THOSE_CARDS_SHUFFLE_REST)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      c !== undefined &&
      said(a, DEALS_DAMAGE_TO_TARGET) &&
      said(b, ADD_FIXED_MANA) &&
      said(c, EXILE_IF_WOULD_DIE_THIS_TURN)
    ) {
      out.push({ start: a.start, end: c.end });
      i += 2;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, DEALS_DAMAGE_TO_TARGET) &&
      said(b, EXILE_IF_WOULD_DIE_THIS_TURN)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, FIGHTS_TARGET) &&
      said(b, EXILE_IF_THAT_WOULD_DIE_THIS_TURN)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, TARGET_GETS_UNTIL_EOT) &&
      said(b, EXILE_IF_THAT_WOULD_DIE_THIS_TURN)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, CHOOSE_LEFT_OR_RIGHT) &&
      said(b, ATTACK_ONLY_NEAREST)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, CHOOSE_LEFT_OR_RIGHT) &&
      said(b, EACH_PLAYER_GAINS_CONTROL_NEXT_DIRECTION)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, THAT_PLAYER_CHOOSES_STEP_TO_SKIP) &&
      said(b, PLAYER_SKIPS_CHOSEN_STEP)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, CHOOSE_TWO_TARGET_CREATURES) &&
      said(b, EXCHANGE_TEXT_BOXES_OF_THOSE)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, ADD_ONE_OF_COLORS) &&
      said(b, SPEND_ONLY_NONCREATURE)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, SEARCH_UP_TO_X_FIRST) &&
      (said(b, REVEAL_THOSE_PUT_SHUFFLE) || said(b, PUT_THOSE_SHUFFLE))
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, SEARCH_MV_X_FIRST) &&
      said(b, PUT_THAT_CARD_BATTLEFIELD_SHUFFLE)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, EXILE_THEN_REVEAL_THAT_MANY) &&
      said(b, PUT_ALL_REVEALED_SHUFFLE_REST)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, SACRIFICE_THEN_REVEAL_NUMBER) &&
      said(b, PUT_THOSE_BOTTOM_RANDOM)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, EACH_PLAYER_LOOKS_AND_MAY_REVEAL) &&
      said(b, EACH_PLAYER_PUTS_REVEALED)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, THEY_MAY_PAY) &&
      (said(b, IF_THEY_DONT_CANT_ATTACK) || said(b, IF_THEY_DONT_COPY))
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, THAT_PLAYER_MAY_PAY_COST) &&
      said(b, IF_THE_PLAYER_DOESNT_YOU_CREATE)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, THAT_OPPONENT_MAY_PAY_HAND) &&
      said(b, IF_THEY_DONT_CANT_ATTACK_YOU_COMBAT)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, THAT_PLAYER_MAY_PAY_COUNT) &&
      said(b, IF_THEY_DONT_CREATURES_CANT_ATTACK_COMBAT)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, REVEAL_UNTIL_OPPONENTS_FIRST) &&
      said(b, PUT_THOSE_CREATURES_SHUFFLE)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, FOR_EACH_PERMANENT_DIFFERENT_OPPONENT) &&
      said(b, EACH_OPPONENT_GAINS_CONTROL)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (
      a !== undefined &&
      b !== undefined &&
      said(a, EACH_PLAYER_REVEALS_THEN_DRAWS_SENTENCE) &&
      said(b, FOR_EACH_REVEALED_THIS_WAY)
    ) {
      out.push({ start: a.start, end: b.end });
      i += 1;
    } else if (a !== undefined) out.push(a);
  }
  return out;
}

/**
 * Sentences of `[start, end)`: split after a period that is followed by white space or the end,
 * outside quotes. A sentence keeps its period (the sentence parser reads it); a last sentence
 * with no period is kept as it is, and then fails where the period should be. "You may choose new
 * targets for the copy." stays with the sentence before it (stage P27).
 */
export function splitSentences(text: string, start: number, end: number): Span[] {
  const out: Span[] = [];
  let quote = false;
  let from = start;
  for (let i = start; i < end; i++) {
    const c = text.charAt(i);
    if (isOpenQuote(c) || c === '”') {
      const closes = quote;
      quote = !quote;
      // A quote that closes right after its own period, with an "Activate only ..." restriction after it, ends the sentence (stage P69, D-276):
      // `It gains "You can't lose the game." Activate only as a sorcery.` The restriction is always a sentence of its own; the period inside the
      // quote is the one of the sentence (the sentence parser reads a quote that ends the text as its end). Any other text after a quote stays in the
      // sentence, as before ("Create a token with "Draw a card." Draw a card." is one).
      // Issue 685 (At Knifepoint): `... create a token with "..." This ability triggers only once each turn.` is the same, the last sentence being the limit of the trigger.
      // The same after a quoted enchant ability (issue 89, Animate Dead, CR 702.5a): `... gains "enchant creature put onto the battlefield with ~." Return ...`.
      if (
        closes &&
        /\.['’]?$/u.test(text.slice(from, i)) &&
        (/^\s+(?:activate\b|this ability costs\b|this ability triggers only once each turn\b)/iu.test(
          text.slice(i + 1, end),
        ) ||
          // Song of Totentanz (CR 608.2c): `... tokens with "This token can't block." Creatures you control gain haste until end of turn.`: the next sentence is another instruction.
          /^\s+creatures you control gain\b/iu.test(text.slice(i + 1, end)) ||
          // Issue 81 (White Sun's Twilight): a token's quoted ability ends with its period and the next sentence is the condition on X: `... "This token can't block." If X is 5 or more, ...`.
          /^\s+if x is\b/iu.test(text.slice(i + 1, end)) ||
          // Issue 948 (Kuja, Genome Sorcerer): a token's quoted ability ends with its period and the next sentence is an instruction under a condition: `... "...each opponent." Then if you control four or more Wizards, transform ~.`.
          /^\s+then if\b/iu.test(text.slice(i + 1, end)) ||
          // Jaxis, the Troublemaker (CR 603.7): the token's quoted ability ends the sentence and the next one says when the token is sacrificed: `... "When ~ dies, draw a card." Sacrifice it ...`.
          /^\s+sacrifice (?:it|them) at the beginning of the next end step\b/iu.test(
            text.slice(i + 1, end),
          ) ||
          // Issue 138 (Nettling Nuisance): a token's quoted ability ends with its period and the next sentence goads it for good: `... "This token can't block." The token is goaded for the rest of the game.`.
          /^\s+the tokens? (?:is|are) goaded for the rest of the game\.?$/iu.test(
            text.slice(i + 1, end),
          ) ||
          // Nissa, Who Shakes the World: `You get an emblem with "Lands you control have indestructible." Search your library ...`: the emblem's quote ends the sentence.
          (/(?:^|\s)you get an emblem with ["“][^"”]*$/iu.test(text.slice(from, i)) &&
            /^\s+[A-Z]/u.test(text.slice(i + 1, end))) ||
          // The same after "it becomes an Aura with "enchant creature put onto the battlefield with ~."" (Necromancy, CR 303.4, 702.5a).
          (/\s(?:gains|becomes an aura with) "enchant [^"]*$/iu.test(text.slice(from, i)) &&
            /^\s+\S/u.test(text.slice(i + 1, end))))
      ) {
        const span = trimmed(text, from, i + 1);
        if (span.end > span.start) out.push(span);
        from = i + 1;
      }
    } else if (c === '.' && !quote && (i + 1 === end || /\s/.test(text.charAt(i + 1)))) {
      const span = trimmed(text, from, i + 1);
      const before = out[out.length - 1];
      if (before !== undefined && newTargetsOf(text, before, span)) {
        out[out.length - 1] = { start: before.start, end: span.end };
      } else if (span.end > span.start) out.push(span);
      from = i + 1;
    }
  }
  const rest = trimmed(text, from, end);
  const last = out[out.length - 1];
  if (last !== undefined && newTargetsOf(text, last, rest)) {
    out[out.length - 1] = { start: last.start, end: rest.end };
  } else if (rest.end > rest.start) out.push(rest);
  return joinLookAtTop(text, out);
}

/** The colon that ends a cost list: the first one outside quotes and braces. */
function costColon(text: string): number {
  let quote = false;
  let brace = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (isOpenQuote(c) || c === '”') quote = !quote;
    else if (c === '{') brace++;
    else if (c === '}') brace--;
    else if (c === '.' && !quote && brace === 0)
      return -1; // a sentence ended first
    else if (c === ':' && !quote && brace === 0) return i;
  }
  return -1;
}

/**
 * The costs of an activated ability, one span each (CR 118.1: costs are separated by commas). Grave Danger (issue 159, Grimoire of the Dead): the last cost may
 * join "sacrifice it" (or, issue 114, "exile it") to the one before with "and" ("Remove three study counters from ~ and sacrifice it"): it is two costs, the second read by `cost.sacrifice`.
 */
function costSpans(text: string, end: number): Span[] {
  const spans: Span[] = [];
  let from = 0;
  // Counter Intelligence deck, group 2 (Tekuthal): "Remove three counters from among other artifacts, creatures, and planeswalkers you control" is one cost: the commas of a list of
  // the permanents the counters come off do not separate costs.
  const lists = [
    ...text
      .slice(0, end)
      .matchAll(/\bfrom among (?:other )?[a-z]+s(?:, [a-z]+s)+,? and [a-z]+s you control\b/giu),
  ].map((m) => ({ start: m.index ?? 0, end: (m.index ?? 0) + m[0].length }));
  // Greater Gargadon: "Sacrifice an artifact, creature, or land" is one cost: the commas of a list of card types the player chooses among do not separate costs.
  lists.push(
    ...[
      ...text.slice(0, end).matchAll(/\bsacrifice an? [a-z]+(?:, [a-z]+)+,? or [a-z]+(?= *$|,)/giu),
    ].map((m) => ({ start: m.index ?? 0, end: (m.index ?? 0) + m[0].length })),
  );
  for (const comma of topLevelCommas(text, 0, end)) {
    if (lists.some((list) => comma > list.start && comma < list.end)) continue;
    spans.push(trimmed(text, from, comma));
    from = comma + 1;
  }
  const last = trimmed(text, from, end);
  // Issue 114 (Hourglass of the Lost): "Remove X time counters from ~ and exile it", the second cost read by `cost.exile-this`.
  const joined = /^(.*~) and ((?:sacrifice|exile) it)$/isu.exec(text.slice(last.start, last.end));
  if (joined !== null && joined[1] !== undefined && joined[2] !== undefined) {
    spans.push({ start: last.start, end: last.start + joined[1].length });
    spans.push({ start: last.end - joined[2].length, end: last.end });
  } else {
    spans.push(last);
  }
  return spans;
}

/**
 * The lead line and the bullets of a modal text that starts at `from` (stage P19, CR 700.2): a line
 * that starts with "Choose" followed by one or more bullet lines ("• ..."), as `splitAbilities` joins
 * them. The header span is the first line; each mode span is a bullet's text without its "• ". Null
 * when there is no bullet, so "Choose two target creature cards in your graveyard." is not a modal
 * text. A bullet that is empty keeps an empty span, and the mode reading fails on it.
 */
function modalBody(text: string, from: number): { header: Span; modes: Span[] } | null {
  if (!MODAL_HEADER.test(text.slice(from))) return null;
  const lines = text.slice(from).split('\n');
  const [first = '', ...bullets] = lines;
  if (bullets.length === 0 || !bullets.every((line) => line.startsWith('•'))) return null;
  const modes: Span[] = [];
  let at = from + first.length + 1;
  for (const bullet of bullets) {
    const start = at + (/^•\s*/.exec(bullet)?.[0].length ?? 0);
    modes.push(trimmed(text, start, at + bullet.length));
    at += bullet.length + 1;
  }
  return { header: trimmed(text, from, from + first.length), modes };
}

/**
 * "You may pay {1}. When you do, choose one —" and its bullets (D-511, CR 603.12, 700.2b): the sentences of a triggered ability's body up to a sentence that starts "When you do,
 * choose" and the modal text it holds (header and bullets). Null when the body has no such sentence, or it is the first (a body of nothing but the reflexive ability has nothing
 * that creates it).
 */
function reflexiveModal(
  text: string,
  from: number,
): { sentences: Span[]; header: Span; modes: Span[] } | null {
  const lead = /\. When you do, (?=choose\b)/i.exec(text.slice(from));
  if (lead === null) return null;
  const headerStart = from + lead.index + lead[0].length;
  const modal = modalBody(text, headerStart);
  if (modal === null) return null;
  return {
    sentences: splitSentences(text, from, from + lead.index + 1),
    header: modal.header,
    modes: modal.modes,
  };
}

/** "Lightning — ": the name of a chapter of a Saga, between its numeral and its text. */
// "Hall of Sorrow — " (Summon: Primal Odin): an "of" may join the two words.
const CHAPTER_NAME = /^\p{Lu}[\p{L}']*(?: (?:of )?\p{Lu}[\p{L}']*)? — /u;

/** "Boast — " before the cost of an activated ability (CR 702.142a). */
const BOAST_PREFIX = /^Boast — /u;
/** "Forecast — " before the cost of an activated ability of a card in hand (CR 702.57a). */
const FORECAST_PREFIX = /^Forecast — /u;

const EMPTY = { costs: [], restrictions: [], sentences: [], modes: [] } as const;

/** "• Khans — ": the bullet of a choice among named options and the name (stage P34, D-152). */
const OPTION_BULLET = /^•\s*(\p{Lu}[^—•\n]*?) — /u;

function shiftSpan(span: Span, by: number): Span {
  return { start: span.start + by, end: span.end + by };
}

/** The skeleton of text that begins `by` characters into the line, with its spans in the whole line. */
function shifted(sk: AbilitySkeleton, text: string, by: number): AbilitySkeleton {
  const optional = <K extends keyof AbilitySkeleton>(key: K) =>
    sk[key] === undefined ? {} : { [key]: shiftSpan(sk[key] as Span, by) };
  return {
    ...sk,
    text,
    whole: shiftSpan(sk.whole, by),
    costs: sk.costs.map((s) => shiftSpan(s, by)),
    restrictions: sk.restrictions.map((s) => shiftSpan(s, by)),
    sentences: sk.sentences.map((s) => shiftSpan(s, by)),
    modes: sk.modes.map((s) => shiftSpan(s, by)),
    ...optional('triggerWord'),
    ...optional('trigger'),
    ...optional('interveningIf'),
    ...optional('modalHeader'),
    ...optional('reflexiveModalHeader'),
    ...(sk.reflexiveModes === undefined
      ? {}
      : { reflexiveModes: sk.reflexiveModes.map((s) => shiftSpan(s, by)) }),
  };
}

/**
 * An activated ability's skeleton, the costs before the colon at `colon` and the effect after it (CR 602.1): modal, or sentences with
 * the "Activate only ..." restrictions that follow the effect.
 */
/**
 * "Choose one. Activate only as a sorcery." and its bullets (issue 105, Aetheric Amplifier; CR 700.2a, 602.5): the lead line of a modal activated ability that says its restriction right
 * after "Choose one". The header is "Choose one" (the `modal.choose-bare` rule), the restriction is read as any other `restrictions` entry of an activated ability, and the bullets
 * are the modes.
 */
function restrictedModalBody(
  text: string,
  from: number,
): { header: Span; restriction: Span; modes: Span[] } | null {
  const lead = /^(choose (?:one|two|one or both|one or more))\. (activate only [^\n•]*\.)\n•/i.exec(
    text.slice(from),
  );
  if (lead === null) return null;
  const lines = text.slice(from).split('\n');
  const [first = '', ...bullets] = lines;
  if (!bullets.every((line) => line.startsWith('•'))) return null;
  const headerEnd = from + (lead[1] ?? '').length;
  const restrictionStart = headerEnd + 2;
  const modes: Span[] = [];
  let at = from + first.length + 1;
  for (const bullet of bullets) {
    const start = at + (/^•\s*/.exec(bullet)?.[0].length ?? 0);
    modes.push(trimmed(text, start, at + bullet.length));
    at += bullet.length + 1;
  }
  return {
    header: trimmed(text, from, headerEnd),
    restriction: trimmed(text, restrictionStart, from + first.length),
    modes,
  };
}

function activatedSkeleton(
  text: string,
  colon: number,
  base: Omit<AbilitySkeleton, 'head'>,
): AbilitySkeleton {
  // "{4}, {T}: Choose one. Activate only as a sorcery." and its bullets (issue 105).
  const restricted = restrictedModalBody(text, trimmed(text, colon + 1, text.length).start);
  if (restricted !== null) {
    return {
      ...base,
      head: 'activated',
      costs: costSpans(text, colon),
      restrictions: [restricted.restriction],
      modalHeader: restricted.header,
      modes: restricted.modes,
    };
  }
  // "{2}, {T}: Choose one —" and its bullets (stage P19, CR 700.2a): the body is the modes.
  const modes = modalBody(text, trimmed(text, colon + 1, text.length).start);
  if (modes !== null) {
    // Marath, Will of the Wild (CR 107.3a, 602.2b): every mode ends with "X can't be 0.", so the X announced as the ability is activated is at least 1 whatever mode is
    // chosen: the sentence is the ability's restriction, taken off each mode. When only some modes say it, nothing is taken off and those modes do not read.
    const notZero = / X can['’]t be 0\.$/iu;
    const ends = modes.modes.map((m) => notZero.exec(text.slice(m.start, m.end)));
    if (modes.modes.length > 0 && ends.every((e) => e !== null)) {
      const last = modes.modes[modes.modes.length - 1] as Span;
      return {
        ...base,
        head: 'activated',
        costs: costSpans(text, colon),
        restrictions: [trimmed(text, last.end - "X can't be 0.".length, last.end)],
        modalHeader: modes.header,
        modes: modes.modes.map((m, i) => ({
          start: m.start,
          end: m.end - (ends[i]?.[0].length ?? 0),
        })),
      };
    }
    return {
      ...base,
      head: 'activated',
      costs: costSpans(text, colon),
      modalHeader: modes.header,
      modes: modes.modes,
    };
  }
  const all = splitSentences(text, colon + 1, text.length);
  // "Activate only ..." (CR 602.5) and "This ability costs {4} less to activate if ..." (stage P30, CR 601.2f) follow the effect.
  const firstRestriction = all.findIndex((s) =>
    /^(?:activate\b|this ability costs\b|only your opponents may activate\b|any player may activate\b|only the player ~ is attacking may activate\b|x can['’]t be 0\.|you can['’]t activate this ability\b)/i.test(
      text.slice(s.start),
    ),
  );
  const body = firstRestriction === -1 ? all : all.slice(0, firstRestriction);
  const restrictions = firstRestriction === -1 ? [] : all.slice(firstRestriction);
  return {
    ...base,
    head: 'activated',
    costs: costSpans(text, colon),
    restrictions,
    sentences: body,
  };
}

/** Splits one normalized ability line into its skeleton. `face` is what kind of card it is on. */
export function segment(text: string, face: FaceKind): AbilitySkeleton {
  const bullet = OPTION_BULLET.exec(text);
  if (bullet !== null) {
    const by = bullet[0].length;
    return {
      ...shifted(segment(text.slice(by), face), text, by),
      option: bullet[1] ?? '',
    };
  }
  // "Boast — Sacrifice another creature or artifact: ..." (CR 702.142a): the keyword word and its dash, then an ordinary activated ability.
  const boast = BOAST_PREFIX.exec(text);
  if (boast !== null) {
    const by = boast[0].length;
    const inner = segment(text.slice(by), face);
    if (inner.head === 'activated') return { ...shifted(inner, text, by), boast: true };
  }
  // "Forecast — {2}{U}, Reveal this card from your hand: ..." (CR 702.57a): the keyword word and its dash, then an ordinary activated ability.
  const forecast = FORECAST_PREFIX.exec(text);
  if (forecast !== null) {
    const by = forecast[0].length;
    const inner = segment(text.slice(by), face);
    if (inner.head === 'activated') return { ...shifted(inner, text, by), forecast: true };
  }
  // CR 702.138c (Skyway Robber): `~ escapes with "Whenever ...."`: the permanent that escaped has the triggered ability in quotes.
  const escapesWith = ESCAPES_WITH_TRIGGERED.exec(text);
  if (escapesWith !== null) {
    const by = escapesWith[0].length - (escapesWith[1]?.length ?? 0) - 1;
    const inner = segment(escapesWith[1] ?? '', face);
    if (inner.head === 'triggered' && inner.interveningIf === undefined && inner.chapter !== true) {
      return { ...shifted(inner, text, by), escapesWith: true };
    }
  }
  const whole = { start: 0, end: text.length };
  const base = { text, face, whole, ...EMPTY };

  const chapter = CHAPTER_PREFIX.exec(text);
  if (chapter !== null) {
    // CR 714.2: a chapter symbol is a keyword ability that represents a triggered ability. The
    // numerals are the trigger; the body is read like the body of any triggered ability.
    const numerals = chapter[1] ?? '';
    // A chapter may carry a name of its own before its text ("I — Lightning — ..."): a flavor name of one or two capitalized words, which is no rule (CR 714.2).
    const name = CHAPTER_NAME.exec(text.slice(chapter[0].length));
    // "I, II, III — Choose one at random —" and its bullets (CR 714.2, 700.2b): the body of the chapter is the modes.
    const chapterModal = modalBody(text, chapter[0].length);
    if (chapterModal !== null) {
      return {
        ...base,
        head: 'triggered',
        trigger: { start: 0, end: numerals.length },
        chapter: true,
        modalHeader: chapterModal.header,
        modes: chapterModal.modes,
      };
    }
    return {
      ...base,
      head: 'triggered',
      trigger: { start: 0, end: numerals.length },
      chapter: true,
      sentences: splitSentences(text, chapter[0].length + (name?.[0].length ?? 0), text.length),
    };
  }

  // "You may exert ~ as it attacks. When you do, ~ deals 4 damage to target creature." (CR 701.43d, 607.2h): the first sentence is the trigger, the rest the body.
  const exert = EXERT_LEAD.exec(text);
  if (exert !== null) {
    return {
      ...base,
      head: 'triggered',
      trigger: trimmed(text, 0, text.indexOf('.')),
      sentences: splitSentences(text, exert[0].length, text.length),
    };
  }

  // "When you next cast an instant or sorcery spell this turn, copy that spell." (D-336, CR 603.7): a spell's sentence that creates a delayed triggered ability,
  // not a triggered ability of a permanent; it is read as the sentences of the body (`sentence.delayed`).
  if (
    TRIGGER_WORD.test(text) &&
    !DELAYED_CAST_LEAD.test(text) &&
    !DELAYED_COMBAT_BATCH_LEAD.test(text) &&
    !DELAYED_ENTERS_LEAD.test(text) &&
    !DELAYED_LIFE_GAIN_LEAD.test(text) &&
    !DELAYED_ATTACKS_LEAD.test(text) &&
    !DELAYED_MAIN_LEAD.test(text) &&
    !DELAYED_UPKEEP_PAY_LEAD.test(text)
  ) {
    const word = /^\S+/.exec(text) ?? [''];
    const wordSpan = { start: 0, end: word[0].length };
    const bodyFrom = word[0].length + 1;
    const typeList = TRIGGER_TYPE_LIST.exec(text)?.[0].length ?? 0;
    const commas = topLevelCommas(text, bodyFrom, text.length).filter((c) => c >= typeList);
    const comma = commas[0];
    if (comma === undefined) {
      // "When ~ dies" with nothing after it: the trigger is everything, the body is missing.
      return {
        ...base,
        head: 'triggered',
        triggerWord: wordSpan,
        trigger: trimmed(text, bodyFrom, text.length),
      };
    }
    const trigger = trimmed(text, bodyFrom, comma);
    let bodyStart = comma + 2;
    let interveningIf: Span | undefined;
    if (/^if\s/i.test(text.slice(bodyStart))) {
      const ifCommas = topLevelCommas(text, bodyStart, text.length);
      // "if A, B, and C, <effect>" (Happily Ever After): three conditions in a list; the one that is said after ", and " ends at the comma after it (`condition.and-list`).
      const listed =
        ifCommas.length >= 3 && /^and\s/i.test(text.slice((ifCommas[1] ?? 0) + 2))
          ? ifCommas[2]
          : undefined;
      const next = listed ?? ifCommas[0];
      if (next !== undefined) {
        interveningIf = trimmed(text, bodyStart, next);
        bodyStart = next + 2;
      }
    }
    // "When ~ enters, choose one —" and its bullets (stage P19, CR 700.2b): the body is the modes.
    const modal = modalBody(text, bodyStart);
    // "..., you may pay {1}. When you do, choose one —" and its bullets (D-511, CR 603.12, 700.2b): the sentences before it, and the modes of the reflexive ability.
    const reflexive = modal === null ? reflexiveModal(text, bodyStart) : null;
    return {
      ...base,
      head: 'triggered',
      triggerWord: wordSpan,
      trigger,
      ...(interveningIf === undefined ? {} : { interveningIf }),
      ...(modal === null
        ? reflexive === null
          ? { sentences: splitSentences(text, bodyStart, text.length) }
          : {
              sentences: reflexive.sentences,
              reflexiveModalHeader: reflexive.header,
              reflexiveModes: reflexive.modes,
            }
        : { modalHeader: modal.header, modes: modal.modes }),
    };
  }

  // CR 606.2 (stage P47, D-202): a loyalty ability, read before the replacement test below ("... would be put into your graveyard, exile it instead").
  const loyalty = LOYALTY_PREFIX.exec(text);
  if (loyalty !== null) return activatedSkeleton(text, loyalty[0].length - 1, base);

  const modal = modalBody(text, 0);
  if (modal !== null) {
    return { ...base, head: 'modal', modalHeader: modal.header, modes: modal.modes };
  }

  if (ACTIVATED_MAY_CAST_RIDER.test(text)) {
    const colon = costColon(text);
    if (colon > 0) return activatedSkeleton(text, colon, base);
    // A spell of the same two sentences: the rider belongs to the permission, not to a replacement effect of a permanent.
    return { ...base, head: 'other', sentences: splitSentences(text, 0, text.length) };
  }

  if (OPPONENT_GRAVEYARD_CAST_RIDER.test(text)) {
    return { ...base, head: 'other', sentences: splitSentences(text, 0, text.length) };
  }

  // Finale of Promise (issue 121): "If a spell cast this way would be put into your graveyard, exile it instead." belongs to the permission the first sentence gives, not to a replacement
  // effect of a permanent: the text is a spell of four sentences.
  if (FINALE_CAST.test(text.split(/(?<=\.) /u)[0] ?? '')) {
    return { ...base, head: 'other', sentences: splitSentences(text, 0, text.length) };
  }

  // Mission Briefing (CR 608.2d, 614.1a): "..., then choose an instant or sorcery card in your graveyard. You may cast it this turn. If that spell would be put into your graveyard, exile it
  // instead.": the rider belongs to the permission the sentence before it gives, so the text is a spell and not a replacement effect of a permanent.
  if (CHOSEN_CAST_RIDER.test(text) && costColon(text) <= 0) {
    return { ...base, head: 'other', sentences: splitSentences(text, 0, text.length) };
  }

  if (GRAVEYARD_PLAY_RIDER.test(text)) {
    return { ...base, head: 'other', sentences: splitSentences(text, 0, text.length) };
  }

  // Magus of the Will (CR 611.2a, 614.1a): the second sentence is a replacement effect the ability or spell makes for the turn, not one of a permanent.
  if (TURN_EXILE_OWN_CARDS.test(text)) {
    const colon = costColon(text);
    return colon > 0
      ? activatedSkeleton(text, colon, base)
      : { ...base, head: 'other', sentences: splitSentences(text, 0, text.length) };
  }

  if (ACTIVATED_CAST_EXILED_RIDER.test(text)) {
    const colon = costColon(text);
    if (colon > 0) return activatedSkeleton(text, colon, base);
  }

  // Gideon's Sacrifice (CR 614.9): "... is dealt to the chosen permanent instead" belongs to the redirection effect the spell makes, not to a replacement effect of a permanent: the text is a spell of
  // two sentences (`effect.choose-redirect-damage`).
  if (
    (CHOOSE_REDIRECT_DAMAGE_SPELL.test(text) || CHOOSE_TARGET_REDIRECT_DIES_SPELL.test(text)) &&
    costColon(text) <= 0
  ) {
    return { ...base, head: 'other', sentences: splitSentences(text, 0, text.length) };
  }

  // Isengard Unleashed (CR 611.2a, 614.1a): "If a source you control would deal damage this turn to ..., it deals triple that damage instead." is the effect of a spell for the turn.
  if (DAMAGE_MULTIPLIER_SPELL.test(text) && costColon(text) <= 0) {
    return { ...base, head: 'other', sentences: splitSentences(text, 0, text.length) };
  }

  // Cosmic Intervention (CR 611.2a, 614.1a): "If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead. Return it ...": the replacement is
  // made by the spell for the turn, so the text is a spell of two sentences (`effect.exile-instead-this-turn-return`).
  if (EXILE_INSTEAD_RETURN_SPELL.test(text)) {
    return { ...base, head: 'other', sentences: splitSentences(text, 0, text.length) };
  }

  // Angel's Grace (CR 611.2a, 614.1a): "Until end of turn, damage that would reduce your life total ..." is the effect of a spell for the turn, not a replacement effect of a permanent.
  if (/(?:^|\. )until end of turn, damage that would reduce your life total /iu.test(text)) {
    return { ...base, head: 'other', sentences: splitSentences(text, 0, text.length) };
  }

  // Don't Blink (CR 611.2a, 614.1a): "Until end of turn, if one or more creatures would enter from exile ..." is the effect of a spell for the turn, not a replacement effect of a permanent.
  if (
    /^until end of turn, if one or more creatures would enter from exile or after /iu.test(text)
  ) {
    return { ...base, head: 'other', sentences: splitSentences(text, 0, text.length) };
  }

  if (SPELL_LEAVE_EXILE_RIDER.test(text)) {
    return { ...base, head: 'other', sentences: splitSentences(text, 0, text.length) };
  }

  if (LEAVE_EXILE_RIDER.test(text)) {
    const colon = costColon(text);
    if (colon > 0 && text.slice(0, colon).includes('{'))
      return activatedSkeleton(text, colon, base);
  }

  if (
    REPLACEMENT_ENTERS.test(text) ||
    REPLACEMENT_BECOMES_ATTACHED.test(text) ||
    REPLACEMENT_TURNED_UP.test(text) ||
    REPLACEMENT_TRANSFORMS.test(text) ||
    REPLACEMENT_ENTER_AS_COPY.test(text) ||
    REPLACEMENT_MAY_ENTER_TAPPED.test(text) ||
    REPLACEMENT_ESCAPES.test(text) ||
    REPLACEMENT_UMBRA_ARMOR.test(text) ||
    REPLACEMENT_IF_ENTERS.test(text) ||
    // Raphael, the Muscle (CR 614.1a): "Double all damage that creatures you control with counters on them would deal." is a replacement effect of the permanent, said without "instead".
    /^double all damage that (?:creatures you control with counters on them|sources you control of the chosen type) would deal\.$/iu.test(
      text,
    ) ||
    // Mana Reflection (CR 106.12, 614.1a): "If you tap a permanent for mana, it produces twice as much of that mana instead."
    /^if you tap a permanent for mana, it produces (?:twice|three times) as much of that mana instead\.$/iu.test(
      text,
    ) ||
    // Issue 81 (Omnath): "If you would lose unspent mana, that mana becomes colorless instead." is a static ability of the permanent about its controller's pool (`static.unspent-mana-colorless`).
    (/ would /.test(text) &&
      / instead\b/.test(text) &&
      // Chandra, Awakened Inferno: the second sentence of an instruction that deals damage is a rider of it, not a replacement effect of the ability.
      !/\. if (?:a (?:permanent|creature) dealt damage this way|that (?:creature or planeswalker|creature|permanent)) would die this turn, exile it instead\.$/iu.test(
        text,
      ) &&
      !/^if you would lose unspent mana, that mana becomes colorless instead\.$/iu.test(text) &&
      // The Eighth Doctor: a permission to play from the graveyard whose rider gives the permanent the replacement (`static.graveyard-play-once-each-turn`).
      !/^once during each of your turns, you may play a historic land /iu.test(text) &&
      // Illusionary Mask: an activated ability whose text goes on to describe the replacement on the creature it casts.
      !/^\{x\}: you may choose a creature card in your hand whose mana cost could be paid by /iu.test(
        text,
      ) &&
      // Aven Mindcensor: "If an opponent would search a library, that player searches the top four cards of that library instead." is a static ability of the permanent (`static.opponent-search-top-only`).
      !/^if an opponent would search a library, that player searches the top \w+ cards of that library instead\.$/iu.test(
        text,
      ) &&
      // Trouble in Pairs: "If an opponent would begin an extra turn, that player skips that turn instead." is a static ability of the permanent (`static.opponents-skip-extra-turns`).
      !/^if an opponent would begin an extra turn, that player skips that turn instead\.$/iu.test(
        text,
      ) &&
      // Gerrard's Hourglass Pendant: "If a player would begin an extra turn, that player skips that turn instead." (`static.players-skip-extra-turns`).
      !/^if a player would begin an extra turn, that player skips that turn instead\.$/iu.test(
        text,
      ) &&
      // Phytohydra, Lichenthrope: "If damage would be dealt to ~, put that many +1/+1 counters on it instead." is a static ability of the permanent (`static.damage-to-self-put-counters`).
      !/^if damage would be dealt to ~, put that many [+-]1\/[+-]1 counters on it instead\.$/iu.test(
        text,
      ))
  ) {
    return { ...base, head: 'replacement' };
  }

  const colon = costColon(text);
  if (colon > 0) {
    const costText = text.slice(0, colon);
    if (
      costText.includes('{') ||
      COST_WORDS.test(costText) ||
      COST_PUT_COUNTERS_WORDS.test(costText) ||
      COST_RETURN_WORDS.test(costText) ||
      COST_ROLL_DIE_WORDS.test(costText) ||
      COST_UNATTACH_WORDS.test(costText)
    ) {
      return activatedSkeleton(text, colon, base);
    }
  }

  return { ...base, head: 'other', sentences: splitSentences(text, 0, text.length) };
}
