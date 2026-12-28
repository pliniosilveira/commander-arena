/**
 * Replacement rules for "this permanent enters ..." statements (CR 614.1c, 614.1d, 614.12): a
 * replacement effect that changes how a permanent enters the battlefield, and not a triggered
 * ability (CR 603.6d). The segmenter hands the whole statement over, period included.
 */
import { choice, fail, literal, pattern, sequence } from '../../combinators';
import type { IrAbility, IrChoiceArg, IrClause } from '../../ir/types';
import { defineRule } from '../registry';
import { ADAMANTOISE_REPLACEMENT_RULES } from './adamantoise';
import { ANGEL_REPLACEMENT_RULES } from './angels';
import { AS_ENTERS_BECOMES_CHOICE_REPLACEMENT_RULES } from './as-enters-become';
import { ATTACHED_CHOOSE_REPLACEMENT_RULES } from './attached-choose';
import { CATS_DOGS_G3_REPLACEMENT_RULES } from './cats-dogs-g3';
import { COPY_EXCEPT_REPLACEMENT_RULES } from './copy-except';
import { COPY_EXCEPT_QUOTED_REPLACEMENT_RULES } from './copy-except-quoted';
import { COPY_EXCEPT_TYPES_MANA_REPLACEMENT_RULES } from './copy-except-types-mana';
import { COPY_EXCEPT_VEHICLE_REPLACEMENT_RULES } from './copy-except-vehicle';
import { COPY_EXCEPT_WHEN_YOU_DO_RULES } from './copy-except-when-you-do';
import { COPY_GRAVEYARD_EXCEPT_REPLACEMENT_RULES } from './copy-graveyard-except';
import { COPY_KEEPS_OWN_REPLACEMENT_RULES } from './copy-keeps-own';
import { COPY_PLAIN_REPLACEMENT_RULES } from './copy-plain';
import { COPY_SPELL_REPLACEMENT_RULES } from './copy-spell';
import { COPY_TURNED_UP_REPLACEMENT_RULES } from './copy-turned-up';
import { COUNTER_BLITZ_G_REPLACEMENT_RULES } from './counter-blitz-g';
import { COUNTER_INTELLIGENCE_G2_REPLACEMENT_RULES } from './counter-intelligence-g2';
import { COUNTERS_PLUS_REPLACEMENT_RULES } from './counters-plus';
import { DAMAGE_BONUS_REPLACEMENT_RULES } from './damage-bonus';
import { DAMAGE_DOUBLE_COUNTERS_REPLACEMENT_RULES } from './damage-double-counters';
import { DAMAGE_MILL_REPLACEMENT_RULES } from './damage-mill';
import { DAMAGE_YOUR_SOURCES_REPLACEMENT_RULES } from './damage-your-sources';
import { DANITHA_G4_REPLACEMENT_RULES } from './danitha-g4';
import { DIE_REPLACEMENT_RULES } from './die';
import { DRAGON_REPLACEMENT_RULES } from './dragons';
import { DRAW_REDIRECT_REPLACEMENT_RULES } from './draw-redirect';
import { DRAW_REVEAL_REPLACEMENT_RULES } from './draw-reveal';
import { EDHREC_REPLACEMENT_RULES } from './edhrec';
import { EMBALM_REPLACEMENT_RULES } from './embalm';
import { EMPTY_LIBRARY_DRAW_RETURN_REPLACEMENT_RULES } from './empty-library-draw-return';
import { ENERGY_GAIN_REPLACEMENT_RULES } from './energy-gain';
import { ENTERS_AS_COPY_COUNTERS_RULES } from './enters-as-copy-counters';
import { ENTERS_AS_COPY_CREATURE_BONUS_RULES } from './enters-as-copy-creature-bonus';
import { ENTERS_COUNTER_CHOICE_REPLACEMENT_RULES } from './enters-counter-choice';
import { ENTERS_DISCARD_REPLACEMENT_RULES } from './enters-discard';
import { ENTERS_EMBLEM_REPLACEMENT_RULES } from './enters-emblem';
import { ENTERS_EXILE_REPLACEMENT_RULES } from './enters-exile';
import { ENTERS_TURN_FACE_DOWN_REPLACEMENT_RULES } from './enters-turn-face-down';
import { EXCHANGE_TEXT_BOX_REPLACEMENT_RULES } from './exchange-text-box';
import { EXILE_PAIR_COPY_REPLACEMENT_RULES } from './exile-pair-copy';
import { EXILE_UNCAST_REPLACEMENT_RULES } from './exile-uncast';
import { EXPLORE_AGAIN_REPLACEMENT_RULES } from './explore-again';
import { GISA_G5_REPLACEMENT_RULES } from './gisa-g5';
import { HASHATON_G3_REPLACEMENT_RULES } from './hashaton-group-3';
import { KEEP_ONE_LOYALTY_REPLACEMENT_RULES } from './keep-one-loyalty';
import { KICKED_REPLACEMENT_RULES } from './kicked';
import { LIFE_LOSS_DOUBLE_REPLACEMENT_RULES } from './life-loss-double';
import { LOSE_GAME_INSTEAD_REPLACEMENT_RULES } from './lose-game-instead';
import { MANA_DOUBLE_REPLACEMENT_RULES } from './mana-double';
import { MILL_PLUS_REPLACEMENT_RULES } from './mill-plus';
import { PAY_LIFE_REPLACEMENT_RULES } from './pay-life';
import { PLANECHASE_REPLACEMENT_RULES } from './planechase';
import { REDIRECT_SOURCE_CONTROLLER_REPLACEMENT_RULES } from './redirect-source-controller';
import { REVEAL_REPLACEMENT_RULES } from './reveal';
import { ROLL_DICE_REPLACEMENT_RULES } from './roll-dice';
import { countersTail, ENTERS, replacement } from './shared';
import { SHUFFLE_INSTEAD_REPLACEMENT_RULES } from './shuffle-instead';
import { SKIP_DRAW_REPLACEMENT_RULES } from './skip-draw';
import { SQUIRREL_G1_REPLACEMENT_RULES } from './squirrel-g1';
import { TEN_MASTERS_REPLACEMENT_RULES } from './ten-masters';
import { TOKEN_COPY_CHOSEN_REPLACEMENT_RULES } from './token-copy-chosen';
import { TOKEN_EACH_OF_REPLACEMENT_RULES } from './token-each-of';
import { TOKEN_PLUS_PREDEFINED_REPLACEMENT_RULES } from './token-plus-predefined';
import { TOKEN_SWAP_REPLACEMENT_RULES } from './token-swap';
import { TOKENS_TRIPLE_REPLACEMENT_RULES } from './tokens-triple';
import { TRANSFORM_COPY_REPLACEMENT_RULES } from './transform-copy';
import { UNLESS_RULES } from './unless';
import { UNLESS_CAST_FROM_HAND_REPLACEMENT_RULES } from './unless-cast-from-hand';
import { WIN_INSTEAD_OF_DRAW_REPLACEMENT_RULES } from './win-instead-of-draw';
import { YOUR_GRAVEYARD_EXILE_REPLACEMENT_RULES } from './your-graveyard-exile';

/**
 * `replacement.enters-tapped`: "~ enters tapped." and "~ enters the battlefield tapped." A
 * condition ("... tapped unless you control two or more other lands") is not covered, so the line
 * stays unparsed and the diagnostic points at the condition.
 */
export const REPLACEMENT_ENTERS_TAPPED = defineRule<IrAbility>({
  id: 'replacement.enters-tapped',
  family: 'replacement',
  leading: ['~'],
  cites: ['CR 614.1d (Replacement Effects)', 'CR 614.12 (Replacement Effects)', 'CR 603.6d'],
  examples: ['~ enters tapped.', '~ enters the battlefield tapped.', '~ Enters Tapped.'],
  rejects: [
    '~ enters tapped unless you control two or more other lands.',
    '~ enters tapped and with a +1/+1 counter on it.',
    '~ enters tapped',
    '~ enters untapped.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(ENTERS, literal(' tapped'), literal('.'))(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersTapped',
      args: {},
      optional: false,
      span,
      rule: 'replacement.enters-tapped',
    };
    return { ok: true, value: replacement('replacement.enters-tapped', span, event), pos: r.pos };
  },
});

/**
 * The names of "choose Khans or Dragons" (CR 614.12, 607.2d): "A or B", "A, B, or C", each name capitalized words, none twice (anything else is not
 * how a card says it). Null when the words are not such a list.
 */
function optionNames(text: string): readonly string[] | null {
  const parts = text.split(/, or | or |, /);
  const separators = [...text.matchAll(/, or | or |, /g)].map((m) => m[0]);
  const shaped =
    separators.length === parts.length - 1 &&
    separators.slice(0, -1).every((sep) => sep === ', ') &&
    separators[separators.length - 1] === (parts.length === 2 ? ' or ' : ', or ');
  const name = /^\p{Lu}[\p{L}'’-]*(?: \p{Lu}[\p{L}'’-]*)*$/u;
  if (!shaped || parts.length < 2 || !parts.every((part) => name.test(part))) return null;
  return new Set(parts).size === parts.length ? parts : null;
}

const CARD_TYPE_WORDS = [
  'artifact',
  'creature',
  'enchantment',
  'instant',
  'sorcery',
  'land',
  'planeswalker',
  'battle',
];

/**
 * The card types of "choose artifact, creature, enchantment, instant, or sorcery" (Cloud Key, CR 205.2a): "A or B", "A, B, or C", each a card type in lowercase, none twice. Null
 * when the words are not such a list.
 */
function cardTypeNames(text: string): readonly string[] | null {
  const parts = text.split(/, or | or |, /);
  const separators = [...text.matchAll(/, or | or |, /g)].map((m) => m[0]);
  const shaped =
    separators.length === parts.length - 1 &&
    separators.slice(0, -1).every((sep) => sep === ', ') &&
    separators[separators.length - 1] === (parts.length === 2 ? ' or ' : ', or ');
  if (!shaped || parts.length < 2 || !parts.every((part) => CARD_TYPE_WORDS.includes(part))) {
    return null;
  }
  return new Set(parts).size === parts.length ? parts : null;
}

const EXCLUDED_COLORS: Readonly<Record<string, 'W' | 'U' | 'B' | 'R' | 'G'>> = {
  white: 'W',
  blue: 'U',
  black: 'B',
  red: 'R',
  green: 'G',
};

/**
 * `replacement.as-enters-choose`: "As ~ enters, choose a creature type." and "As ~ enters, choose a
 * color." (CR 614.1c, 614.12, 614.12a: "as this enters" is a replacement effect, and the choice is made
 * before the permanent is on the battlefield; D-100). The words that read the choice are other
 * abilities of the card ("Creatures you control of the chosen type get +1/+1."). A choice with more
 * words ("choose two colors"; "other than" a color is read, issue 184), another kind of choice (a card
 * name, a number, a basic land type, an opponent) and "you may choose" are not read: the engine asks the two questions it has and no other.
 */
export const REPLACEMENT_AS_ENTERS_CHOOSE = defineRule<IrAbility>({
  id: 'replacement.as-enters-choose',
  family: 'replacement',
  leading: ['as'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 614.12a (Replacement Effects)',
    'CR 607.2d (Linked Abilities)',
  ],
  examples: [
    'As ~ enters, choose a creature type.',
    'As ~ enters, choose a color.',
    'As ~ enters, choose a basic land type.',
    'As ~ enters the battlefield, choose a creature type.',
    'as ~ enters, choose a color.',
    // Stage P34 (D-152): a choice among names the card gives.
    'As ~ enters, choose Khans or Dragons.',
    'As ~ enters, choose a number between 1 and 10.',
    'As ~ enters, choose Khans, Dragons, or Wolves.',
    // Hashaton deck group 6 (D-376): a card type.
    'As ~ enters, choose a card type.',
    'As ~ enters the battlefield, choose a card type.',
    // Issue 184 (Thriving Isle): a color other than one.
    'As ~ enters, choose a color other than blue.',
    // Sewer Nemesis and Phyrexian Revoker (CR 614.12a, 607.2d): a player, a nonland card name.
    'As ~ enters, choose a player.',
    'As ~ enters, choose a nonland card name.',
    // Cloud Key (CR 205.2a): some of the card types.
    'As ~ enters, choose artifact, creature, enchantment, instant, or sorcery.',
    'As ~ enters, choose creature or artifact.',
    // Stuffy Doll (CR 614.12a, 607.2d): a player.
    'As ~ enters, choose a player.',
    'As ~ enters the battlefield, choose a player.',
    // Guardian Archon (CR 614.12a): a secret choice of an opponent.
    'As ~ enters, secretly choose an opponent.',
    // Pramikon, Sky Rampart (CR 614.12a, 101.4): a direction.
    'As ~ enters, choose left or right.',
    // Bitter Feud (CR 614.12a, 607.2d): two players.
    'As ~ enters, choose two players.',
    // Seal of the Guildpact (CR 614.12a, 607.2d, 105.2): two colors.
    'As ~ enters, choose two colors.',
    // Archangel of Strife (CR 101.4, 614.12a).
    'As ~ enters, each player chooses war or peace.',
  ],
  rejects: [
    'As ~ enters, each player chooses a color.',
    'As ~ enters, each player chooses war or war.',
    'As ~ enters, each opponent chooses war or peace.',
    'As ~ enters, choose two opponents.',
    'As ~ enters, choose three players.',
    'As ~ enters, choose left or right',
    'As ~ enters, choose left.',
    'As ~ enters, choose right or left.',
    'As ~ enters, choose left or right or up.',
    'As ~ enters, choose Khans, Dragons or Wolves.',
    'As ~ enters, choose Khans or Khans.',
    'As ~ enters, choose Khans.',
    'As ~ enters, choose khans or dragons.',
    'As ~ enters, choose Khans and Dragons.',
    'As ~ enters, you may choose Khans or Dragons.',
    'As ~ enters, choose Khans or Dragons',
    'As ~ enters, choose a creature type',
    'As ~ enters, choose a color other than gold.',
    'As ~ enters, choose a color other than blue or red.',
    'As ~ enters, choose two colors',
    'As ~ enters, choose three colors.',
    'As ~ enters, choose a card name.',
    'As ~ enters, choose a land card name.',
    'As ~ enters, choose a number.',
    'As ~ enters, choose a player',
    'As ~ enters, choose a nonland card name',
    'As ~ enters, choose a nonland card.',
    'As ~ enters, choose an opponent.',
    'As ~ enters, secretly choose a player.',
    'As ~ enters, you may secretly choose an opponent.',
    'As ~ enters, secretly choose an opponent',
    'As ~ enters, you may choose a player.',
    'As ~ enters, choose a player other than you.',
    'As ~ enters, you may choose a color.',
    'As ~ enters, choose a creature type and a color.',
    'As ~ enters, choose a card type',
    'As this enchantment enters, choose a planeswalker type.',
    'As ~ enters, choose a card type other than creature.',
    'As ~ enters, choose two card types.',
    'As ~ enters, you may choose a card type.',
    'As ~ enters, choose a supertype.',
    'As ~ enters, choose artifact, creature, enchantment, instant, or sorcery',
    'As ~ enters, choose artifact, creature, enchantment, instant and sorcery.',
    'As ~ enters, choose artifact, creature, enchantment, instant, sorcery.',
    'As ~ enters, choose artifact, artifact, or creature.',
    'As ~ enters, choose artifact, creature, or goblin.',
    'As ~ enters, choose artifact.',
    'As ~ enters, you may choose artifact or creature.',
    'As ~ enters, choose a creature type. ~ enters with a fellowship counter on it.',
    '~ enters, choose a color.',
    'As ~ attacks, choose a color.',
  ],
  parse: (ctx, pos) => {
    // "As it enters" is the second sentence of "~ enters tapped. As it enters, choose a color.": the
    // segmenter sends a line to this family only when it starts with `~`, so the pronoun is read only
    // there (`readReplacement` reads each sentence of such a line).
    const r = sequence(
      pattern(/as /i),
      choice(ENTERS, literal('it enters the battlefield'), literal('it enters')),
      choice(
        // Hashaton deck group 6 (D-376, CR 205.2a): "choose a card type".
        pattern(
          /, choose a (creature type|color|card type|planeswalker type|player|nonland card name|basic land type)\./i,
        ),
        // Issue 184 (Thriving Isle, CR 614.12): "choose a color other than blue".
        pattern(/, choose a (color) other than (white|blue|black|red|green)\./i),
        // Guardian Archon (CR 614.12a, 102.2): the choice is kept secret; the engine keeps it as the permanent's secret choice.
        pattern(/, secretly choose an (opponent)\./i),
        // Pramikon, Sky Rampart (CR 614.12a, 101.4): "choose left or right", kept as the permanent's chosen direction.
        pattern(/, choose (left or right)\./i),
        // Archangel of Strife (CR 101.4, 614.12a, 607.2d): every player chooses one of the card's two lowercase names.
        pattern(/, (each player) chooses ([a-z]+ or [a-z]+)\./),
        // Bitter Feud (CR 614.12a, 607.2d): "choose two players", kept as the permanent's chosen players.
        // Talion (CR 614.12a, 607.2d): "choose a number between 1 and 10", each number one of the options.
        pattern(/, choose a number between (1) and (10)\./i),
        pattern(/, choose (two players)\./i),
        // Seal of the Guildpact (CR 614.12a, 105.2): "choose two colors", two different ones.
        pattern(/, choose (two colors)\./i),
        // Stage P34 (D-152, CR 614.12, 607.2d): "As ~ enters, choose Khans or Dragons." The names are the card's own, capitalized.
        pattern(/, choose (\p{Lu}[^.,—•\n]*(?:(?:, or | or |, )\p{Lu}[^.,—•\n]*)+)\./u),
        // CR 205.2a (Cloud Key): "choose artifact, creature, enchantment, instant, or sorcery": some of the card types, in lowercase.
        pattern(/, choose ((?:[a-z]+)(?:(?:, or | or |, )[a-z]+)+)\./u),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, , tail] = r.value;
    const span = { start: pos, end: r.pos };
    const id = 'replacement.as-enters-choose';
    const kind = (tail[1] ?? '').toLowerCase();
    // "each player chooses war or peace": its two names are one capture.
    const eachNames = kind === 'each player' ? (tail[2] ?? '').split(' or ') : null;
    // "A number between 1 and 10": the capture is the two bounds, and the options are the numbers in between.
    const numbers =
      kind === '1' && tail[2] === '10' ? Array.from({ length: 10 }, (_, i) => String(i + 1)) : null;
    if (eachNames !== null && eachNames[0] === eachNames[1]) return fail(ctx, pos);
    const plain =
      eachNames !== null ||
      kind === 'color' ||
      kind === 'creature type' ||
      kind === 'card type' ||
      kind === 'planeswalker type' ||
      kind === 'basic land type' ||
      kind === 'player' ||
      kind === 'opponent' ||
      kind === 'left or right' ||
      kind === 'two players' ||
      kind === 'two colors' ||
      kind === 'nonland card name';
    // Cloud Key: a choice among card types listed in lowercase (the capitalized names of Khans or Dragons are the card's own).
    const types = plain || numbers !== null ? null : cardTypeNames(tail[1] ?? '');
    const names = numbers ?? (plain || types !== null ? null : optionNames(tail[1] ?? ''));
    if (!plain && types === null && names === null) return fail(ctx, pos);
    const excluded =
      eachNames === null ? EXCLUDED_COLORS[(tail[2] ?? '').toLowerCase()] : undefined;
    const what: IrChoiceArg =
      eachNames !== null
        ? { kind: 'choiceKind', what: 'eachPlayerOption', options: eachNames, span, rule: id }
        : types !== null
          ? { kind: 'choiceKind', what: 'cardType', options: types, span, rule: id }
          : names === null
            ? {
                kind: 'choiceKind',
                what:
                  kind === 'color'
                    ? 'color'
                    : kind === 'card type'
                      ? 'cardType'
                      : kind === 'basic land type'
                        ? 'basicLandType'
                        : kind === 'planeswalker type'
                          ? 'planeswalkerType'
                          : kind === 'opponent'
                            ? 'secretOpponent'
                            : kind === 'player'
                              ? 'player'
                              : kind === 'nonland card name'
                                ? 'cardName'
                                : kind === 'left or right'
                                  ? 'direction'
                                  : kind === 'two players'
                                    ? 'twoPlayers'
                                    : kind === 'two colors'
                                      ? 'twoColors'
                                      : 'creatureType',
                ...(excluded === undefined ? {} : { except: excluded }),
                span,
                rule: id,
              }
            : { kind: 'choiceKind', what: 'option', options: names, span, rule: id };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersChoose',
      args: { what },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.enters-with-counters`: "~ enters with two +1/+1 counters on it." The count is a
 * number, a number word or "a"/"an", or "X" (stage P16: the X of the spell it was cast as, CR
 * 107.3m; the card needs an {X} in its mana cost). The counter is "+1/+1", "-1/-1" or a named
 * kind ("charge") (CR 122.6, 614.1c). Since stage P28 (D-131) the count may be counted by what the permanent finds as it
 * enters: "~ enters with a +1/+1 counter on it for each Zombie card in your graveyard." (CR 614.12: counted as it
 * enters, for its controller).
 */
export const REPLACEMENT_ENTERS_WITH_COUNTERS = defineRule<IrAbility>({
  id: 'replacement.enters-with-counters',
  family: 'replacement',
  leading: ['~'],
  cites: ['CR 122.6 (Counters)', 'CR 614.1c (Replacement Effects)'],
  examples: [
    '~ enters with two +1/+1 counters on it.',
    '~ enters with 3 +1/+1 counters on it.',
    '~ enters with a +1/+1 counter on it.',
    '~ enters the battlefield with four +1/+1 counters on it.',
    '~ enters with ten -1/-1 counters on it.',
    '~ enters with three charge counters on it.',
    '~ enters with X +1/+1 counters on it.',
    '~ enters with twice X +1/+1 counters on it.',
    // Towering Titan (CR 614.12): X is defined by the clause and read as the permanent enters.
    '~ enters with X +1/+1 counters on it, where X is the total toughness of other creatures you control.',
    '~ enters with X charge counters on it.',
    '~ enters the battlefield with X +1/+1 counters on it.',
    '~ enters with a +1/+1 counter on it for each Zombie card in your graveyard.',
    '~ enters with a +1/+1 counter on it for each creature you control.',
    // Sautekh Immortal (CR 614.12, 700.4): counted as it enters, from what died this turn.
    '~ enters with a +1/+1 counter on it for each creature that died this turn.',
    // Grave Danger (issue 159): two counts joined by "and each".
    '~ enters with a +1/+1 counter on it for each other Zombie you control and each Zombie card in your graveyard.',
    // Ascendant Acolyte (CR 122.1, 614.12): the counters of one kind on the other creatures you control, counted as it enters.
    '~ enters with a +1/+1 counter on it for each +1/+1 counter among other creatures you control.',
    // Ulasht, the Hate Seed (CR 614.12): the same kind of counter twice, each with its own count.
    '~ enters with a +1/+1 counter on it for each other red creature you control and a +1/+1 counter on it for each other green creature you control.',
    // Stage P69 (D-254): Everflowing Chalice.
    '~ enters with a +1/+1 counter on it for each time it was kicked.',
    '~ enters with a charge counter on it for each time it was kicked.',
    // The Swarmlord (CR 903.8, 614.12): a multiple of the times the commander was cast from the command zone.
    "~ enters with two +1/+1 counters on it for each time you've cast your commander from the command zone this game.",
    "~ enters with a +1/+1 counter on it for each time you've cast your commander from the command zone this game.",
    // Issue 101 (Bone Devourer, CR 614.12): a count of what died this turn.
    '~ enters with a number of +1/+1 counters on it equal to the number of creatures that died this turn.', // Centaur Vinecrasher (CR 614.12): a count of the cards in graveyards, counted as it enters.
    '~ enters with a number of +1/+1 counters on it equal to the number of land cards in all graveyards.',
    // Kurbis (CR 601.2h, 614.12): the whole amount of mana spent on the spell it came from.
    '~ enters with a number of +1/+1 counters on it equal to the amount of mana spent to cast it.',
    '~ enters with a number of +1/+1 counters on it equal to the number of creature cards in your graveyard.',
    // Thought Sponge (CR 121.1, 614.12): the most cards one other player has drawn this turn, read as it enters.
    '~ enters with a number of +1/+1 counters on it equal to the greatest number of cards an opponent has drawn this turn.',
  ],
  rejects: [
    '~ enters with a +1/+1 counter on it for each other red creature you control and a -1/-1 counter on it for each other green creature you control.',
    '~ enters with a +1/+1 counter on it for each other red creature you control and a +1/+1 counter for each other green creature you control.',
    '~ enters with a +1/+1 counter on it for each +1/+1 counter among other creatures you control and a +1/+1 counter on it for each.',
    '~ enters with two +1/+1 counters on it for each +1/+1 counter among other creatures you control.',
    '~ enters with two +1/+1 counters on it for each creature you control.',
    '~ enters with two +1/+1 counters on it for each time it was kicked.',
    '~ enters with X +1/+1 counters on it for each creature you control.',
    "~ enters with X +1/+1 counters on it for each time you've cast your commander from the command zone this game.",
    "~ enters with two +1/+1 counters on it for each time you've cast your commander from the command zone.",
    '~ enters with X +1/+1 counters on it, where X is the total toughness of other creatures you control',
    '~ enters with X +1/+1 counters on it, where Y is the total toughness of other creatures you control.',
    '~ enters with a +1/+1 counter on it for each creature.',
    '~ enters with a +1/+1 counter on it for each creature you control and each.',
    '~ enters with a +1/+1 counter on it for each creature you control and creature cards in your graveyard.',
    '~ enters with Y +1/+1 counters on it.',
    '~ enters with twice Y +1/+1 counters on it.',
    '~ enters with twice X +1/+1 counters on it for each creature you control.',
    '~ enters with X on it.',
    '~ enters with up to X +1/+1 counters on it.',
    '~ enters with zero +1/+1 counters on it.',
    '~ enters with 0 +1/+1 counters on it.',
    '~ enters with two +1/+1 counters on it and draw a card.',
    '~ enters with a number of +1/+1 counters on it equal to the number of creatures that died this turn and draw a card.',
    '~ enters with a number of +1/+1 counters on it equal to the number of creatures that died last turn.',
    '~ enters with a number of +1/+1 counters on it equal to the number of land cards in all graveyards and draw a card.',
    '~ enters with a number of +1/+1 counters on it equal to the number of land cards in all graveyards',
    '~ enters with a number of +1/+1 counters on it equal to the number of',
  ],
  parse: (ctx, pos) => {
    const r = sequence(ENTERS, countersTail('replacement.enters-with-counters', true, true))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const { count, counter } = r.value[1];
    const span = { start: pos, end: r.pos };
    const id = 'replacement.enters-with-counters';
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersWithCounters',
      args: { count, counter },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.enters-tapped-with-counters`: "~ enters tapped with two charge counters on it." (issue 245, Vivid Grove; CR 614.1c, 614.1d, 122.6): the two replacement effects of
 * a permanent that enters tapped and with counters, read as one sentence. A whole number of counters (the lowering refuses another count); the counter is "+1/+1", "-1/-1" or a
 * named kind. Not read: a condition, "and with", the counters without "tapped", or more after the sentence.
 */
export const REPLACEMENT_ENTERS_TAPPED_WITH_COUNTERS = defineRule<IrAbility>({
  id: 'replacement.enters-tapped-with-counters',
  family: 'replacement',
  leading: ['~'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 614.1d (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 122.6 (Counters)',
  ],
  examples: [
    '~ enters tapped with two charge counters on it.',
    '~ enters the battlefield tapped with three charge counters on it.',
    '~ enters tapped with a +1/+1 counter on it.',
  ],
  rejects: [
    '~ enters tapped and with two charge counters on it.',
    '~ enters with two charge counters on it.',
    '~ enters tapped with two charge counters on it',
    '~ enters tapped with two charge counters on it and draw a card.',
    '~ enters untapped with two charge counters on it.',
    '~ enters tapped unless you control a Forest with two charge counters on it.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      ENTERS,
      literal(' tapped'),
      countersTail('replacement.enters-tapped-with-counters', true, true),
    )(ctx, pos);
    if (!r.ok) return r;
    const { count, counter } = r.value[2];
    const span = { start: pos, end: r.pos };
    const id = 'replacement.enters-tapped-with-counters';
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersTappedWithCounters',
      args: { count, counter },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.enters-under-opponent-control`: "~ enters under the control of an opponent of your choice." (Pendant of Prosperity; CR 614.1c, 614.12a, 110.2: the permanent's controller is the
 * player a replacement effect names as it enters). The controller chooses one of their opponents still in the game as it enters and it enters under that player's control. The engine's
 * `asEntersChoose` of `opponentControl`. Not read: "a player of your choice", "an opponent at random", "target opponent", "tapped", a permanent that is not the card itself, no period.
 */
export const REPLACEMENT_ENTERS_UNDER_OPPONENT_CONTROL = defineRule<IrAbility>({
  id: 'replacement.enters-under-opponent-control',
  family: 'replacement',
  leading: ['~'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 614.12a (Replacement Effects)',
    'CR 110.2 (Permanents)',
  ],
  examples: [
    '~ enters under the control of an opponent of your choice.',
    '~ enters the battlefield under the control of an opponent of your choice.',
  ],
  rejects: [
    '~ enters under the control of a player of your choice.',
    '~ enters under the control of an opponent of your choice',
    '~ enters under the control of target opponent.',
    '~ enters under the control of an opponent at random.',
    '~ enters tapped under the control of an opponent of your choice.',
    '~ enters under your control.',
    'Another creature enters under the control of an opponent of your choice.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(ENTERS, pattern(/ under the control of an opponent of your choice\./i))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const id = 'replacement.enters-under-opponent-control';
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersChoose',
      args: { what: { kind: 'choiceKind', what: 'opponentControl', span, rule: id } },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const REPLACEMENT_RULES = [
  REPLACEMENT_ENTERS_TAPPED,
  REPLACEMENT_ENTERS_TAPPED_WITH_COUNTERS,
  REPLACEMENT_AS_ENTERS_CHOOSE,
  REPLACEMENT_ENTERS_UNDER_OPPONENT_CONTROL,
  REPLACEMENT_ENTERS_WITH_COUNTERS,
  // Issue 171 (Denry Klin): "~ enters with your choice of a +1/+1, first strike, or vigilance counter on it."
  ...ENTERS_COUNTER_CHOICE_REPLACEMENT_RULES,
  ...UNLESS_RULES,
  // Stage P51 (D-208): "As ~ enters, you may reveal a Mountain or Plains card from your hand. If you don't, ~ enters tapped."
  ...REVEAL_REPLACEMENT_RULES,
  ...TRANSFORM_COPY_REPLACEMENT_RULES,
  ...KICKED_REPLACEMENT_RULES,
  // Epochrasite (issue 211): "~ enters with three +1/+1 counters on it if you didn't cast it from your hand."
  ...UNLESS_CAST_FROM_HAND_REPLACEMENT_RULES,
  ...DIE_REPLACEMENT_RULES,
  // Blightsteel Colossus: "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead."
  ...SHUFFLE_INSTEAD_REPLACEMENT_RULES,
  // Primeval Spawn: "If ~ would enter and it wasn't cast or no mana was spent to cast it, exile it instead."
  ...EXILE_UNCAST_REPLACEMENT_RULES,
  // Stage P33 (D-150): "If you would gain life, you gain that much life plus 1 instead."
  ...ANGEL_REPLACEMENT_RULES,
  // Bloodletter of Aclazotz: "If an opponent would lose life during your turn, they lose twice that much life instead."
  ...LIFE_LOSS_DOUBLE_REPLACEMENT_RULES,
  ...ENERGY_GAIN_REPLACEMENT_RULES,
  // The Water Crystal (issue 1101): "If an opponent would mill one or more cards, they mill that many cards plus four instead."
  ...MILL_PLUS_REPLACEMENT_RULES,
  // Hades, Sorcerer of Eld (issue 1101): "If a card or token would be put into your graveyard from anywhere, exile it instead."
  ...YOUR_GRAVEYARD_EXILE_REPLACEMENT_RULES,
  // Barbarian Class: "If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll."
  ...ROLL_DICE_REPLACEMENT_RULES,
  // Twinning Staff: "If you would copy a spell one or more times, instead copy it that many times plus an additional time."
  ...COPY_SPELL_REPLACEMENT_RULES,
  ...COUNTER_INTELLIGENCE_G2_REPLACEMENT_RULES,
  // Mana Reflection: "If you tap a permanent for mana, it produces twice as much of that mana instead."
  ...MANA_DOUBLE_REPLACEMENT_RULES,
  ...EXPLORE_AGAIN_REPLACEMENT_RULES,
  // The Golden Throne: "If you would lose the game, instead exile ~ and your life total becomes 1."
  ...LOSE_GAME_INSTEAD_REPLACEMENT_RULES,
  // Quandrix Unlimited deck, group A: "If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead."
  ...COUNTERS_PLUS_REPLACEMENT_RULES,
  // Stage P34 (D-152): "As ~ enters, you may have it become a copy of any creature on the battlefield ...".
  ...DRAGON_REPLACEMENT_RULES,
  // Issue 104: "You may have ~ enter as a copy of any creature on the battlefield, except if ~ was embalmed, ...".
  ...EMBALM_REPLACEMENT_RULES,
  // Quandrix Unlimited deck, group D2: "You may have ~ enter as a copy of any creature on the battlefield, except it enters with X additional +1/+1 counters on it."
  ...ENTERS_AS_COPY_COUNTERS_RULES,
  // Everyone's Invited deck, group G3 (Moritte of the Frost): "... except it's legendary and snow in addition to its other types and, if it's a creature, it enters with two additional +1/+1 counters on it and has changeling."
  ...ENTERS_AS_COPY_CREATURE_BONUS_RULES,
  // Issue 103: "You may have ~ enter as a copy of a creature you control with power 4 or greater, except it's a Dragon in addition to its other types ...".
  ...COPY_EXCEPT_REPLACEMENT_RULES,
  ...COPY_GRAVEYARD_EXCEPT_REPLACEMENT_RULES,
  ...EXCHANGE_TEXT_BOX_REPLACEMENT_RULES,
  ...COPY_EXCEPT_QUOTED_REPLACEMENT_RULES,
  ...COPY_KEEPS_OWN_REPLACEMENT_RULES,
  ...COPY_TURNED_UP_REPLACEMENT_RULES,
  // Mishra deck, group C (Machine God's Effigy): "..., except it's an artifact and it has \"{T}: Add {U}.\"".
  ...COPY_EXCEPT_TYPES_MANA_REPLACEMENT_RULES,
  // Buckle Up deck (issue 176, Imposter Mech): "... except it's a Vehicle artifact with crew 3 and it loses all other card types."
  ...COPY_EXCEPT_VEHICLE_REPLACEMENT_RULES,
  ...COPY_EXCEPT_WHEN_YOU_DO_RULES,
  // Miracle Worker deck build (issue 109), Mirrormade: "You may have ~ enter as a copy of any artifact or enchantment on the battlefield."
  ...COPY_PLAIN_REPLACEMENT_RULES,
  // Grand Larceny deck (issue 119), The Mimeoplasm: "As ~ enters, you may exile two creature cards from graveyards. If you do, it enters as a copy of one of those cards ...".
  ...EXILE_PAIR_COPY_REPLACEMENT_RULES,
  // Stage P43 (D-193): "All damage that would be dealt to you and other permanents you control is dealt to ~ instead."
  ...ADAMANTOISE_REPLACEMENT_RULES,
  ...PLANECHASE_REPLACEMENT_RULES,
  // Tannuk deck (issue 347): "If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead."
  ...DAMAGE_BONUS_REPLACEMENT_RULES,
  // Solphim, Fiery Emancipation, Twinflame Tyrant: the damage of "a source you control", doubled, tripled or increased, to any recipient or to the opponents' side.
  ...DAMAGE_YOUR_SOURCES_REPLACEMENT_RULES,
  ...TEN_MASTERS_REPLACEMENT_RULES,
  // Teenage Mutant Ninja Turtles Commander deck (Raphael, the Muscle): "Double all damage that creatures you control with counters on them would deal."
  ...DAMAGE_DOUBLE_COUNTERS_REPLACEMENT_RULES,
  // Undead Unleashed deck (Undead Alchemist): "If a Zombie you control would deal combat damage to a player, instead that player mills that many cards."
  ...DAMAGE_MILL_REPLACEMENT_RULES,
  ...REDIRECT_SOURCE_CONTROLLER_REPLACEMENT_RULES,
  // Stage P66 (D-219): "If one or more artifact tokens would be created under your control, ... are created instead."
  ...EDHREC_REPLACEMENT_RULES,
  // Issue 25 (D-332): "If you would draw a card while your library has no cards in it, skip that draw instead."
  ...EMPTY_LIBRARY_DRAW_RETURN_REPLACEMENT_RULES,
  ...SKIP_DRAW_REPLACEMENT_RULES,
  ...WIN_INSTEAD_OF_DRAW_REPLACEMENT_RULES,
  // Hashaton deck, group 3 (D-378, D-379): the two replacement effects of Bard, King of Dale.
  ...HASHATON_G3_REPLACEMENT_RULES,
  // Ojer Taq, Deepest Foundation: "If one or more creature tokens would be created under your control, three times that many of those tokens are created instead."
  ...TOKENS_TRIPLE_REPLACEMENT_RULES,
  // Squirreled Away deck, group 1: "..., those tokens plus that many ... are created instead" and "..., instead create one of each".
  ...SQUIRREL_G1_REPLACEMENT_RULES,
  // Donatello, the Brains: "..., those tokens plus a Mutagen token are created instead."
  ...TOKEN_PLUS_PREDEFINED_REPLACEMENT_RULES,
  // Most Wanted deck, group 2: "If you would create a Clue, Food, or Treasure token, instead create one of each."
  ...TOKEN_EACH_OF_REPLACEMENT_RULES,
  ...TOKEN_COPY_CHOSEN_REPLACEMENT_RULES,
  // Peace Offering deck, group F (Fisher's Talent): "If you would create a Fish token, create a 3/3 blue Shark creature token instead."
  ...TOKEN_SWAP_REPLACEMENT_RULES,
  ...DRAW_REDIRECT_REPLACEMENT_RULES,
  // Raining Cats and Dogs deck, group 3 (issue 147): Alms Collector and Jinnie Fay.
  ...CATS_DOGS_G3_REPLACEMENT_RULES,
  // Enduring Enchantments deck (Abundance): "If you would draw a card, you may instead choose land or nonland and reveal cards ..."
  ...DRAW_REVEAL_REPLACEMENT_RULES,
  // Danitha deck, group 4 (D-417): "Umbra armor".
  ...DANITHA_G4_REPLACEMENT_RULES,
  // Gisa deck, group 5 (D-482): "~ escapes with two +1/+1 counters on it."
  ...GISA_G5_REPLACEMENT_RULES,
  // Deification: "As long as you control a creature, if damage dealt to a planeswalker you control ... instead all but one of those counters are removed."
  ...KEEP_ONE_LOYALTY_REPLACEMENT_RULES,
  // Phyrexian Processor: "As ~ enters, pay any amount of life."
  ...PAY_LIFE_REPLACEMENT_RULES,
  // Counter Blitz deck, group G (Sin, Unending Cataclysm): "As ~ enters, remove all counters from any number of artifacts, creatures, and enchantments. ..."
  ...COUNTER_BLITZ_G_REPLACEMENT_RULES,
  // Tibalt, Cosmic Impostor: "As ~ enters, you get an emblem with ..."
  ...ENTERS_EMBLEM_REPLACEMENT_RULES,
  // Living Lore: "As ~ enters, exile an instant or sorcery card from your graveyard."
  ...ENTERS_EXILE_REPLACEMENT_RULES,
  // Ixidron: "As ~ enters, turn all other nontoken creatures face down."
  ...ENTERS_TURN_FACE_DOWN_REPLACEMENT_RULES,
  // Ruthless Regiment deck (Sanctuary Blade): "As ~ becomes attached to a creature, choose a color."
  ...ATTACHED_CHOOSE_REPLACEMENT_RULES,
  ...AS_ENTERS_BECOMES_CHOICE_REPLACEMENT_RULES,
  // Mox Diamond: "If ~ would enter, you may discard a land card instead. ..."
  ...ENTERS_DISCARD_REPLACEMENT_RULES,
];
