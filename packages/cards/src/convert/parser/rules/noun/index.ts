/**
 * Noun rules: who or what a clause acts on (CR 109, 115). Registered in the order they are tried:
 * graveyard cards before permanents ("target creature card from a graveyard" starts like a
 * permanent phrase), the player nouns and "any target" first because they cannot be permanents.
 */

import {
  choice,
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrAmount, IrFilter, IrNoun } from '../../ir/types';
import { HISTORY_VALUE } from '../amount/history';
import { quantity } from '../amount/index';
import { NUMBER_OF_ANY_COUNTERS, NUMBER_OF_COUNTERS } from '../amount/value';
import { defineRule, family, node, spanned } from '../registry';
import { ABZAN_ARMOR_NOUN_RULES } from './abzan-armor';
import { ABZAN_SPELLS_NOUN_RULES } from './abzan-spells';
import { NOUN_ACTIVATED_PLANESWALKER_OR_TAPPED_CREATURE } from './activated-planeswalker';
import { AHOY_G4_NOUN_RULES } from './ahoy-g4';
import { AHOY_G7_NOUN_RULES } from './ahoy-g7';
import { AHOY_G10_NOUN_RULES } from './ahoy-g10';
import { AJANI_NOUN_RULES } from './ajani';
import { ANGEL_NOUN_RULES } from './angels';
import { ANY_OTHER_TARGET_NOUN_RULES } from './any-other-target';
import { NOUN_ATTACKED_BY_IT } from './attacked';
import { ATTACKING_YOU_NOUN_RULES } from './attacking-you';
import { AURA_GRAVEYARD_NOUN_RULES } from './aura-graveyard';
import { CHOOSE_NOUN_RULES, NOUN_UP_TO_GRAVEYARD_CARDS, NOUN_UP_TO_ONE_PERMANENT } from './choose';
import { CHOSEN_BY_PLAYER_NOUN_RULES } from './chosen-by-player';
import { COLOR_CHOICE_NOUN_RULES } from './color-choice';
import {
  NOUN_EACH_DESTROYED_CREATURE_CONTROLLER,
  NOUN_EACH_EXILED_CONTROLLER,
  NOUN_EACH_GRAVEYARDED_CONTROLLER,
  NOUN_ITS_CONTROLLER,
  NOUN_ITS_CONTROLLER_OR_THAT_PLAYER,
  NOUN_ITS_OWNER,
  NOUN_SELF_CONTROLLER,
  NOUN_SELF_OWNER,
  NOUN_TARGET_SPELLS_CONTROLLER,
} from './controller';
import { COUNTER_BLITZ_C_NOUN_RULES } from './counter-blitz-c';
import { CREATIVE_ENERGY_B_NOUN_RULES } from './creative-energy-b';
import { CREATURE_LAND_PAIR_NOUN_RULES } from './creature-land-pair';
import { CREATURES_NAMED_NOUN_RULES } from './creatures-named';
import { CREATURES_THAT_ARE_EQUIPPED_NOUN_RULES } from './creatures-that-are-equipped';
import { CROSS_ZONE_NOUN_RULES } from './cross-zone';
import { NOUN_THAT_PERMANENT_OR_PLAYER } from './damaged-recipient';
import { DANITHA_G3_NOUN_RULES } from './danitha-g3';
import { DEALT_DAMAGE_TO_YOU_NOUN_RULES } from './dealt-damage-to-you';
import { DESERT_BLOOM_NOUN_RULES } from './desert-bloom';
import { DESTINY_EARLY_NOUN_RULES } from './destiny';
import { DINOSAUR_NOUN_RULES } from './dinosaurs';
import { DRAGON_NOUN_RULES } from './dragons';
import { EACH_PAIR_NOUN_RULES } from './each-pair';
import { EDHREC_EARLY_NOUN_RULES, EDHREC_NOUN_RULES } from './edhrec';
import { ENCHANTED_BY_YOU_NOUN_RULES } from './enchanted-by-you';
import { ENTERED_GROUP_NOUN_RULES } from './entered-group';
import { ESPERS_NOUN_RULES } from './espers';
import { ETERNAL_MIGHT_NOUN_RULES } from './eternal-might';
import { EXILED_CARD_NOUN_RULES } from './exiled-card';
import { FAE_DOMINION_NOUN_RULES } from './fae-dominion';
import { FEDERATION_F_NOUN_RULES } from './federation-f';
import { FRACTION_OF_OWN_NOUN_RULES } from './fraction-of-own';
import { GALADRIEL_G3_NOUN_RULES } from './galadriel-g3';
import { GISA_G2_NOUN_RULES } from './gisa-g2';
import { GISA_G3_NOUN_RULES } from './gisa-g3';
import { HASHATON_G8_NOUN_RULES } from './hashaton-g8';
import { HASHATON_G9_NOUN_RULES } from './hashaton-g9';
import { HASHATON_GROUP_4_NOUN_RULES } from './hashaton-group-4';
import { HASHATON_G10_NOUN_RULES } from './hashaton-group-10';
import { HEAVENLY_B_NOUN_RULES } from './heavenly-b';
import { HOFRI_NOUN_RULES } from './hofri';
import { HOSTS_CONTROL_NOUN_RULES } from './hosts-control';
import {
  HYLDA_G2_EARLY_NOUN_RULES,
  HYLDA_G2_NOUN_RULES,
  HYLDA_G2_TARGET_NOUN_RULES,
} from './hylda-g2';
import { HYLDA_G3_NOUN_RULES } from './hylda-g3';
import { JUDITH_REANIMATE_NOUN_RULES } from './judith-reanimate';
import { KLINGON_FURY_NOUN_RULES } from './klingon-fury';
import { KORVOLD_EARLY_NOUN_RULES, KORVOLD_NOUN_RULES } from './korvold';
import { LIBRARY_NOUN_RULES } from './library';
import { NOUN_LIBRARY_CARD_LIST } from './library-list';
import { NOUN_LIBRARY_CARD_MANA_COST } from './library-mana-cost';
import { NOUN_LIBRARY_CARD_MANA_VALUE_BELOW_POWER } from './library-mv-below-power';
import { NOUN_LIBRARY_CARD_MANA_VALUE_BOUND } from './library-mv-bound';
import { NOUN_LIBRARY_CARD_MANA_VALUE_N } from './library-mv-n';
import { NOUN_LIBRARY_CARD_MANA_VALUE_RESULT } from './library-mv-result';
import { NOUN_LIBRARY_CARD_MANA_VALUE_X } from './library-mv-x';
import { NOUN_LIBRARY_CARD_PT_BOUND } from './library-pt-bound';
import { NOUN_LIBRARY_CARD_SHARES_TYPE_WITH_THAT_PERMANENT } from './library-shares-type';
import { LIMIT_BREAK_G4_EARLY_NOUN_RULES } from './limit-break-g4';
import { LOREHOLD_G1_NOUN_RULES } from './lorehold-g1';
import { LOREHOLD_G2_NOUN_RULES } from './lorehold-g2';
import { LOYALTY_ABILITY_NOUN_RULES } from './loyalty-ability';
import { MAESTROS_G3_NOUN_RULES } from './maestros-g3';
import { ONE_OR_TWO_NOUN_RULES } from './one-or-two';
import { NOUN_OTHER_SUBTYPE_PAIR } from './other-subtype-pair';
import { PAIR_NOUN_RULES } from './pair';
import { PERMANENT_SPELLS_NOUN_RULES } from './permanent-spells';
import {
  BOUNDARY,
  graveyardPhrase,
  PLURAL_SUBTYPES_AND_OR,
  PLURAL_TYPE_UNION,
  permanentPhrase,
  spellPhrase,
  withAllColorsClause,
  withColoredClause,
  withColorList,
} from './phrases';
import { PLANESWALKER_PARTY_NOUN_RULES } from './planeswalker-party';
import { PLAYER_NOUN_RULES } from './players';
import { PLAYERS_WHO_NOUN_RULES } from './players-who';
import { PLAYERS_WHO_CONTROL_NOUN_RULES } from './players-who-control';
import { PLAYERS_WITH_CARDS_IN_HAND_NOUN_RULES } from './players-with-cards-in-hand';
import { PLAYERS_WITH_POISON_NOUN_RULES } from './players-with-poison';
import { POWER_ABOVE_TARGET_NOUN_RULES } from './power-above-target';
import { PRISMARI_G2_NOUN_RULES } from './prismari-g2';
import {
  NOUN_EACH_OF_THEM,
  NOUN_HE,
  NOUN_IT,
  NOUN_THAT_TOKEN,
  NOUN_THE_CREATURE_THAT_ATTACKED,
  NOUN_THE_TOKEN,
} from './pronoun';
import { QUANDRIX_NOUN_RULES } from './quandrix';
import { QUANDRIX_D1_NOUN_RULES } from './quandrix-d1';
import { QUANDRIX_G_NOUN_RULES, QUANDRIX_G_TARGET_NOUN_RULES } from './quandrix-g';
import { RADIANCE_NOUN_RULES } from './radiance';
import { RANDOM_OPPONENT_NOUN_RULES } from './random-opponent';
import { SACRIFICE_COUNTED_NOUN_RULES } from './sacrifice-counted';
import { SAME_CONTROLLER_TARGET_NOUN_RULES } from './same-controller-target';
import { SAME_NAME_NOUN_RULES, SAME_NAME_TOKENS_NOUN_RULES } from './same-name';
import { SPELL_OR_CREATURE_NOUN_RULES } from './spell-or-creature';
import { SQUIRRELED_G4_NOUN_RULES } from './squirreled-g4';
import { STACK_ABILITY_EARLY_NOUN_RULES, STACK_ABILITY_NOUN_RULES } from './stack-ability';
import { NOUN_SELF_AND_GROUP, NOUN_SUBTYPE_UNION, SUBJECT_NOUN_RULES } from './subjects';
import { EXCEPT_FOR_SUBTYPES, withSubtypeClause } from './subtype-clause';
import { TARGET_ATTACHED_TO_CREATURE_NOUN_RULES } from './target-attached-to-creature';
import { TARGET_ISNT_SUBTYPE_NOUN_RULES } from './target-isnt-subtype';
import { NOUN_TARGET_NAMED } from './target-named';
import { TEN_MASTERS_NOUN_RULES } from './ten-masters';
import { THAT_MANY_GRAVEYARD_NOUN_RULES } from './that-many-graveyard';
import { fromThatPlayersGraveyard } from './that-players-graveyard';
import { THOSE_CARDS_NOUN_RULES } from './those-cards';
import { TOTAL_MANA_VALUE_NOUN_RULES } from './total-mana-value';
import { withTypeClause } from './type-clause';
import { TYPE_UNION_PLURAL_NOUN_RULES } from './type-union-plural';
import { UNBOUND_B_NOUN_RULES } from './unbound-b';
import { VAMPIRIC_BLOODLINE_F_NOUN_RULES } from './vampiric-bloodline-f';
import { VATS_NOUN_RULES } from './vats';
import { VIRTUE_AURA_NOUN_RULES } from './virtue-auras';
import { VRASKA_EARLY_NOUN_RULES, VRASKA_NOUN_RULES } from './vraska';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

function bare(det: IrNoun['det'], filter: IrFilter, extra: Partial<Bare> = {}): Bare {
  return { kind: 'noun', det, filter, upTo: false, plural: false, other: false, ...extra };
}

/**
 * "target <phrase>", "two target <plural phrase>" and "up to one target <phrase>" (CR 115.1: a
 * target is chosen as the spell or ability is put on the stack; CR 115.2: "up to" lets the player
 * choose none). A count is two or more; "one target creatures" is not English. "Up to one" takes the
 * singular phrase and "up to two" or more the plural, and they set `upTo`, the engine's minimum of
 * zero targets.
 */
function targetOf(
  id: string,
  phrase: (plural: boolean) => Parser<IrFilter>,
  allowX = false,
): Parser<IrNoun> {
  const limitedPhrase =
    (plural: boolean): Parser<IrFilter> =>
    (ctx, pos) => {
      const found = phrase(plural)(ctx, pos);
      if (!found.ok) return found;
      const suffix = sequence(
        literal(' with mana value less than or equal to '),
        family<IrAmount>('amount'),
      )(ctx, found.pos);
      if (!suffix.ok) return { ...found, pos: found.pos };
      return {
        ok: true,
        value: { ...found.value, manaValueAtMostAmount: suffix.value[1] },
        pos: suffix.pos,
      };
    };
  // Graveyard targets have their own card-object semantics and are not the battlefield target filter Drown uses.
  const targetPhrase = id === ID.targetGraveyard ? phrase : limitedPhrase;
  const xTargets: Parser<Bare> = map(
    sequence(
      optional(literal('up to '), null),
      spanned(literal('X')),
      literal(' target '),
      targetPhrase(true),
    ),
    ([upTo, count, , filter]) =>
      bare('target', filter, {
        count: { kind: 'x', span: count.span },
        plural: true,
        upTo: upTo !== null,
      }),
  );
  const counted: Parser<Bare> = map(
    sequence(spanned(satisfy(quantity, (n) => n >= 2)), literal(' target '), targetPhrase(true)),
    ([count, , filter]) =>
      bare('target', filter, {
        count: { kind: 'number', value: count.value, span: count.span },
        plural: true,
      }),
  );
  // "one or two target creatures" (D-295, CR 115.1, 601.2c): at least one target and at most two. No other pair of numbers is a phrase of the text.
  const oneOrTwo: Parser<Bare> = map(
    sequence(
      spanned(literal('one or two')),
      literal(' target '),
      // Issue 77 (K't'inga-Class Battle Cruiser): "one or two target Klingons and/or Warriors you control".
      id === ID.targetGraveyard
        ? targetPhrase(true)
        : choice(PLURAL_SUBTYPES_AND_OR, targetPhrase(true)),
    ),
    ([count, , filter]) =>
      bare('target', filter, {
        count: { kind: 'number', value: 2, span: count.span },
        minTargets: 1,
        plural: true,
      }),
  );
  // "one, two, or three target creature cards" (Aberrant Return, CR 115.1, 601.2c): at least one target and at most three.
  const oneToThree: Parser<Bare> = map(
    sequence(spanned(literal('one, two, or three')), literal(' target '), targetPhrase(true)),
    ([count, , filter]) =>
      bare('target', filter, {
        count: { kind: 'number', value: 3, span: count.span },
        minTargets: 1,
        plural: true,
      }),
  );
  const upTo: Parser<Bare> = (ctx, pos) => {
    const head = sequence(
      literal('up to '),
      spanned(satisfy(quantity, (n) => n >= 1)),
      literal(' target '),
    )(ctx, pos);
    if (!head.ok) return head;
    const count = head.value[1];
    const plural = count.value >= 2;
    const filter = targetPhrase(plural)(ctx, head.pos);
    if (!filter.ok) return filter;
    const value = bare('target', filter.value, {
      count: { kind: 'number', value: count.value, span: count.span },
      plural,
      upTo: true,
    });
    return { ok: true, value, pos: filter.pos };
  };
  // "up to one other target artifact or enchantment" (issue 244, CR 115.3, 601.2c): none or one target, which is not a target of the slot before it in the same text.
  const upToOneOther: Parser<Bare> = map(
    sequence(spanned(literal('up to one')), literal(' other target '), targetPhrase(false)),
    ([count, , filter]) =>
      bare('target', filter, {
        count: { kind: 'number', value: 1, span: count.span },
        upTo: true,
        otherTarget: true,
      }),
  );
  // "up to two other target planeswalkers you control" (Vronos, Masked Inquisitor, CR 115.1, 109.1): none to that many targets, none of them the source of the ability.
  const upToOther: Parser<Bare> = map(
    sequence(
      literal('up to '),
      spanned(satisfy(quantity, (n) => n >= 2)),
      literal(' other target '),
      targetPhrase(true),
    ),
    ([, count, , filter]) =>
      bare('target', filter, {
        count: { kind: 'number', value: count.value, span: count.span },
        plural: true,
        upTo: true,
        other: true,
      }),
  );
  // "two other target creatures" (Fleet Captain Christopher Pike, CR 115.1, 115.3, 109.1): exactly that many distinct targets, none of them the source of the ability.
  const exactlyOther: Parser<Bare> = map(
    sequence(
      spanned(satisfy(quantity, (n) => n >= 2)),
      literal(' other target '),
      targetPhrase(true),
    ),
    ([count, , filter]) =>
      bare('target', filter, {
        count: { kind: 'number', value: count.value, span: count.span },
        plural: true,
        other: true,
      }),
  );
  // "up to that many target creatures" (stage P41, D-188, CR 603.12): the number is what a sacrifice before a reflexive ability made; always plural,
  // with no count of its own.
  const upToThatMany: Parser<Bare> = map(
    sequence(literal('up to that many target '), targetPhrase(true)),
    ([, filter]) => bare('target', filter, { plural: true, upTo: true, upToThatMany: true }),
  );
  // "another target creature": one target that is not the source of the ability (CR 115.1, 109.1).
  const another = map(sequence(literal('another target '), targetPhrase(false)), ([, filter]) =>
    bare('target', filter, { other: true }),
  );
  // "target creature you control other than ~" (Rosie Cotton, CR 115.1, 109.1): one target that is not the source of the ability, said after the phrase.
  const single = map(
    sequence(literal('target '), targetPhrase(false), optional(literal(' other than ~'), null)),
    ([, filter, otherThanSelf]) =>
      bare('target', filter, otherThanSelf === null ? {} : { other: true }),
  );
  // "each of up to two target creatures": the counters of a spell that puts one on each (the engine's
  // target slot already stands for every object chosen for it).
  const eachOf: Parser<Bare> = map(
    // "each of up to X target creatures you control" (Silkguard, CR 107.3a, 601.2c): the X of the spell is the number of targets.
    sequence(literal('each of '), choice(...(allowX ? [xTargets] : []), upTo, upToOther, counted)),
    ([, noun]) => noun,
  );
  return node<Bare, IrNoun>(
    id,
    choice(
      ...(allowX ? [xTargets] : []),
      eachOf,
      oneOrTwo,
      oneToThree,
      upToOneOther,
      upToOther,
      exactlyOther,
      upTo,
      upToThatMany,
      counted,
      another,
      single,
    ),
    (b) => b,
  );
}

const ID = {
  anyTarget: 'noun.any-target',
  player: 'noun.player',
  targetSpell: 'noun.target-spell',
  targetGraveyard: 'noun.target-graveyard-card',
  playerGraveyard: 'noun.player-graveyard',
  allGraveyard: 'noun.all-graveyard-cards',
  targetPermanent: 'noun.target-permanent',
  allPermanents: 'noun.all-permanents',
  eachPermanent: 'noun.each-permanent',
} as const;

/** `noun.any-target`: "any target" (CR 115.4: a creature, player, planeswalker or battle). */
export const NOUN_ANY_TARGET = defineRule<IrNoun>({
  id: ID.anyTarget,
  family: 'noun',
  leading: ['any'],
  cites: ['CR 115.4 (Targets)'],
  examples: [
    'any target',
    // Wrathful Raptors (CR 115.1, 205.3): a creature, planeswalker or battle of that subtype is not a legal target.
    "any target that isn't a Dinosaur",
    'any target that isn’t an Elf',
    // Karplusan Minotaur (CR 115.1, 603.3d): the opponent chooses the target as the trigger is put on the stack.
    "any target of an opponent's choice",
  ],
  rejects: [
    "any target of an opponent's choice that",
    'any target of an opponent’s',
    'any creature',
    'target',
    "any target that isn't a",
    "any target that isn't a dinosaur",
    "any target that isn't a Dinosaur or an Elf",
    "any target that isn't Dinosaur",
    'any target that is a Dinosaur',
  ],
  parse: node<[string, string | undefined, boolean], IrNoun>(
    ID.anyTarget,
    map(
      sequence(
        literal('any target'),
        optional(
          map(pattern(/ that isn['’]t an? ([A-Z][a-z]+)(?![\p{L}\p{N}])/u), (m) => m[1]),
          undefined,
        ),
        optional(
          map(pattern(/ of an opponent['’]s choice(?![\p{L}\p{N}])/u), () => true),
          false,
        ),
      ),
      ([raw, subtype, byOpponent]): [string, string | undefined, boolean] => [
        raw,
        subtype,
        byOpponent,
      ],
    ),
    ([raw, subtype, byOpponent]) => ({
      ...bare('target', {
        anyTarget: true,
        ...(subtype === undefined ? {} : { notSubtypes: [subtype] }),
        raw: subtype === undefined ? raw : `${raw} that isn't a ${subtype}`,
      }),
      ...(byOpponent ? { chosenByOpponent: true as const } : {}),
    }),
  ),
});

const END = '(?![\\p{L}\\p{N}])';

function player(text: string): Parser<string> {
  return map(pattern(new RegExp(`${text}${END}`, 'iu')), (m) => m[0]);
}

/**
 * `noun.player`: "you", "target player", "target opponent", "each player", "each opponent"
 * (CR 102, 115). A subject can do several things in one sentence, all to the same chosen player.
 */
export const NOUN_PLAYER = defineRule<IrNoun>({
  id: ID.player,
  family: 'noun',
  leading: ['you', 'target', 'each', 'another'],
  cites: ['CR 102.1 (Players)', 'CR 115.1 (Targets)'],
  examples: [
    'you',
    'target player',
    'target opponent',
    'each player',
    'each opponent',
    // The Lord of Pain: any player but the one the trigger is about.
    'another target player',
    // Crown of Doom: any player but the owner of the permanent.
    "target player other than ~'s owner",
  ],
  rejects: [
    'your',
    'target creature',
    'each creature',
    'target players',
    'another target players',
    'another player',
    'another target opponent',
  ],
  parse: node<
    {
      det: IrNoun['det'];
      raw: string;
      player?: 'any' | 'opponent' | 'otherThanTriggerPlayer' | 'otherThanSourceOwner';
    },
    IrNoun
  >(
    ID.player,
    choice<{
      det: IrNoun['det'];
      raw: string;
      player?: 'any' | 'opponent' | 'otherThanTriggerPlayer' | 'otherThanSourceOwner';
    }>(
      map(player('you'), (raw) => ({ det: 'you' as const, raw })),
      // Before "target player", which is its start.
      map(player("target player other than ~['’]s owner"), (raw) => ({
        det: 'target' as const,
        raw,
        player: 'otherThanSourceOwner' as const,
      })),
      map(player('target player'), (raw) => ({
        det: 'target' as const,
        raw,
        player: 'any' as const,
      })),
      map(player('target opponent'), (raw) => ({
        det: 'target' as const,
        raw,
        player: 'opponent' as const,
      })),
      map(player('another target player'), (raw) => ({
        det: 'target' as const,
        raw,
        player: 'otherThanTriggerPlayer' as const,
      })),
      map(player('each player'), (raw) => ({ det: 'eachPlayer' as const, raw })),
      map(player('each opponent'), (raw) => ({ det: 'eachOpponent' as const, raw })),
    ),
    ({ det, raw, player: kind }) =>
      bare(det, { ...(kind === undefined ? {} : { player: kind }), raw }),
  ),
});

/**
 * `noun.target-spell`: "target spell", "target noncreature spell", "target instant or sorcery
 * spell", "target blue spell" (CR 405.1 (Stack), 701.6 (Counter), 115.1 (Targets)). The spell is
 * chosen as the counterspell is cast (CR 601.2c) among the spells on the stack that the words
 * describe: the filter is a stack filter of the card types, colors and subtypes the words name.
 */
export const NOUN_TARGET_SPELL = defineRule<IrNoun>({
  id: ID.targetSpell,
  family: 'noun',
  leading: ['target'],
  cites: ['CR 405.1 (Stack)', 'CR 701.6 (Counter)', 'CR 115.1 (Targets)', 'CR 205.2a (Card Types)'],
  examples: [
    'target spell',
    'target noncreature spell',
    'target creature spell',
    'target instant or sorcery spell',
    'target enchantment, instant, or sorcery spell',
    'target blue spell',
    'target legendary spell',
    'target Aura spell',
    'target spell with mana value 1',
    "target spell you don't control",
    "target creature spell you don't control",
    // Smirking Spelljacker (CR 109.4, 405.1): "an opponent controls" says the same of a spell as "you don't control".
    'target spell an opponent controls',
    'target creature spell an opponent controls',
    'target creature spell with mana value 3 or less',
    // Dawn Charm (CR 115.1, 601.2c): a spell with a chosen target that is the player the counterspell belongs to.
    'target spell that targets you',
    'target spell that targets a permanent you control',
    'target creature spell that targets you',
    // Frontline Medic (CR 107.3, 202.1): a spell whose mana cost has an {X}.
    'target spell with {X} in its mana cost',
    'target creature spell with {X} in its mana cost',
    // Wash Away (CR 601.2a, 707.10).
    "target spell that wasn't cast from its owner's hand",
  ],
  rejects: [
    'target spell that targets you and',
    'target spell that targets youth',
    'target spell that targets an opponent',
    'target spell that target you',
    'target spells that target you',
    'target spell with {X} in its mana cost and',
    'target spell with {X} in its',
    'target spells',
    'target spell or ability',
    'target tapped spell',
    "target spell that wasn't cast from your hand",
    'target spell with mana value X or less',
    'target spell with power 4 or greater',
    'target spell with mana value greater than 3',
    'target creature or spell',
    'target creature, instant spell',
    'target instant or sorcery',
    'two target spells',
    'target nonland spell you control',
    "target spell you don't control with mana value 1",
    'target spell an opponent control',
    'target spell an opponents controls',
    'target spell an opponent controls with mana value 1',
    'target',
  ],
  parse: node<IrFilter, IrNoun>(
    ID.targetSpell,
    (ctx, pos) => {
      const head0 = sequence(literal('target '), spellPhrase())(ctx, pos);
      if (!head0.ok) return head0;
      // "target spell you don't control" (CR 109.4, 405.1: the controller of a spell is the player who cast it).
      const notMine = choice(literal(" you don't control"), literal(' an opponent controls'))(
        ctx,
        head0.pos,
      );
      const head = notMine.ok
        ? {
            ...head0,
            value: [
              head0.value[0],
              { ...head0.value[1], controller: 'opponent' as const },
            ] as const,
            pos: notMine.pos,
          }
        : head0;
      // Dawn Charm (CR 115.1, 601.2c): "that targets you", a chosen target of the spell is the player the counterspell belongs to; the engine's `targetsPlayer` of 'you', which a spell
      // with several targets, one of them that player, also meets.
      const aimedAtYou = pattern(/ that targets you(?![\p{L}\p{N}'’])/iu)(ctx, head.pos);
      if (aimedAtYou.ok) {
        return {
          ok: true,
          value: { ...head.value[1], targetsYou: true as const },
          pos: aimedAtYou.pos,
        };
      }
      // Rebuff the Wicked (CR 115.1, 601.2c): "that targets a permanent you control", at least one chosen target of the spell is one; the engine's `targetsObject`.
      const aimedAtMine = pattern(/ that targets a permanent you control(?![\p{L}\p{N}'’])/iu)(
        ctx,
        head.pos,
      );
      if (aimedAtMine.ok) {
        return {
          ok: true,
          value: {
            ...head.value[1],
            targets: { zone: 'battlefield' as const, controller: 'you' as const, raw: 'permanent' },
          },
          pos: aimedAtMine.pos,
        };
      }
      // Wash Away (CR 601.2a, 707.10): "that wasn't cast from its owner's hand".
      const notFromHand = pattern(
        / that wasn['\u2019]t cast from its owner['\u2019]s hand(?![\p{L}\p{N}'\u2019])/iu,
      )(ctx, head.pos);
      if (notFromHand.ok) {
        return {
          ok: true,
          value: { ...head.value[1], notCastFromOwnersHand: true as const },
          pos: notFromHand.pos,
        };
      }
      // Frontline Medic (CR 107.3): "with {X} in its mana cost", the engine's `xInManaCost` of the spell on the stack.
      const xCost = pattern(/ with \{X\} in its mana cost(?![\p{L}\p{N}])/iu)(ctx, head.pos);
      if (xCost.ok) {
        return {
          ok: true,
          value: { ...head.value[1], xInManaCost: true as const },
          pos: xCost.pos,
        };
      }
      const suffix = sequence(
        literal(' with mana value less than or equal to '),
        family<IrAmount>('amount'),
      )(ctx, head.pos);
      if (!suffix.ok) return { ...head, value: head.value[1] };
      return {
        ok: true,
        value: {
          ...head.value[1],
          manaValueAtMostAmount: suffix.value[1],
        },
        pos: suffix.pos,
      };
    },
    (filter) => bare('target', filter),
  ),
});

/**
 * The limit a graveyard target's "with mana value less than or equal to ..." reads: the counters on the permanent the trigger is about (Puca's Covenant, CR 202.3, 122.1), or the amount of
 * life the controller lost this turn (Betor, Ancestor's Voice, CR 119.3, 202.3).
 */
const graveyardLimit: Parser<IrAmount> = choice(
  NUMBER_OF_ANY_COUNTERS(ID.targetGraveyard),
  // Carmen, Cruel Skymarcher (CR 202.3, 208.1): "with mana value less than or equal to ~'s power", the power of the permanent with the ability.
  (ctx, pos) => {
    // Helmut Zemo, Mastermind: a named character's own pronoun says the same ("with mana value less than or equal to his power").
    const r = pattern(/(?:~['’]s|his|her) power(?![\p{L}\p{N}'’])/iu)(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const of: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 1 },
      rule: ID.targetGraveyard,
    };
    return { ok: true, value: { kind: 'powerOf', of, span }, pos: r.pos };
  },
  (ctx, pos) => {
    const r = HISTORY_VALUE(ctx, pos);
    return r.ok && r.value.kind === 'controllerLifeLostThisTurn' ? r : fail(ctx, pos);
  },
);

/** `noun.target-graveyard-card`: "target creature card from a graveyard" (CR 404.1). */
export const NOUN_TARGET_GRAVEYARD_CARD = defineRule<IrNoun>({
  id: ID.targetGraveyard,
  family: 'noun',
  leading: [],
  cites: ['CR 404.1 (Graveyard)', 'CR 115.1 (Targets)'],
  examples: [
    'target card from a graveyard',
    // Bladewing the Risen (CR 205.3m): a permanent card that has the creature type.
    'target Dragon permanent card from your graveyard',
    'target creature card from your graveyard',
    // Ruxa, Patient Professor (CR 113.12): a card with no rules text at all.
    'target creature card with no abilities from your graveyard',
    'one or two target creature and/or planeswalker cards from your graveyard',
    "target creature card from an opponent's graveyard",
    'two target land cards from your graveyard',
    // Groundskeeper (CR 205.4, 205.4a): the supertype basic with the land type.
    'target basic land card from your graveyard',
    'up to two target basic land cards from your graveyard',
    'up to three target land cards from your graveyard',
    'up to one target card from a graveyard',
    // Issue 89 (Forum Filibuster): one card that is an Aura or an Equipment.
    'up to one target Aura or Equipment card from your graveyard',
    'target Aura or Equipment card from your graveyard',
    // Limit Break deck, group 1 (Unfinished Business): the plural, also with "and/or".
    'two target Aura or Equipment cards from your graveyard',
    'up to two target Aura and/or Equipment cards from your graveyard',
    // Junji, the Midnight Sky (CR 205.3d): a creature card that has no Dragon type.
    'target non-Dragon creature card from a graveyard',
    "target non-Zombie creature card from an opponent's graveyard",
    // Persist (CR 205.4): a creature card that is not legendary.
    'target nonlegendary creature card from your graveyard',
    // Loyal Retainers (CR 205.4): a creature card that is legendary.
    'target legendary creature card from your graveyard',
    'two target legendary creature cards from your graveyard',
    // Aberrant Return (CR 115.1, 601.2c): at least one and at most three, from any graveyards.
    'one, two, or three target creature cards from graveyards',
    'one, two, or three target creature cards from your graveyard',
    // Puca's Covenant (CR 202.3, 122.1): a limit of the counters on the permanent the trigger is about.
    'target permanent card with mana value less than or equal to the number of counters on that creature from your graveyard',
    // Krile Baldesion (CR 202.3, 603.3d): exactly the mana value of the spell that caused the trigger.
    "target creature card with mana value equal to that spell's mana value from your graveyard",
    // Blue Mage's Cane (CR 508.5): the graveyard of the player an attacking creature attacks.
    "target instant or sorcery card from defending player's graveyard",
    "up to one target instant or sorcery card from defending player's graveyard",
    // Skullsnatcher (CR 404.1, 603.2): the graveyard of the player the trigger is about.
    "up to two target cards from that player's graveyard",
    "target creature card from that player's graveyard",
    // Kirri, Talented Sprout (CR 205.2a, 205.3m): creature types and a card type in one list.
    'target Plant or land card from your graveyard',
    'target Plant, Treefolk, or land card from your graveyard',
    // Profane Command (CR 107.3a, 202.3): the X announced for the spell is the limit.
    'target creature card with mana value X or less from your graveyard',
    // Betor, Ancestor's Voice (CR 119.3, 202.3): a limit of the life the controller lost this turn.
    'target creature card with mana value less than or equal to the amount of life you lost this turn from your graveyard',
    // Mirko, Obsessive Theorist (CR 208.1): less than the power of the permanent with the ability.
    "target creature card with power less than ~'s from your graveyard",
    // Gyrus, Waker of Corpses (CR 208.1): the same comparison, said as "lesser power".
    'target creature card with lesser power from your graveyard',
    // Carmen, Cruel Skymarcher (CR 202.3, 208.1): a limit of the power of the permanent with the ability.
    "target permanent card with mana value less than or equal to ~'s power from your graveyard",
    "up to one target permanent card with mana value less than or equal to ~'s power from your graveyard",
    // Helmut Zemo, Mastermind (CR 202.3, 208.1): the same limit, said with the pronoun of a named character.
    'target instant or sorcery card with mana value less than or equal to his power from your graveyard',
  ],
  rejects: [
    'target Dragon permanent from your graveyard',
    'target Saga permanent card from your graveyard',
    "target creature card with power less than ~'s",
    'target creature card with lesser power',
    'target creature card with greater power from your graveyard',
    'target creature card with lesser toughness from your graveyard',
    "target creature card with power less than ~'s power from your graveyard",
    "target permanent card with mana value less than or equal to ~'s power",
    'target permanent card with mana value less than or equal to its power from your graveyard',
    "target permanent card with mana value less than or equal to ~'s toughness from your graveyard",
    "target permanent card with mana value less than or equal to ~'s from your graveyard",
    "target creature card with mana value equal to that card's mana value from your graveyard",
    "target creature card with mana value equal to that spell's mana value",
    "target instant or sorcery card from the defending player's graveyard",
    "target instant or sorcery card from defending players' graveyard",
    "target card from that players' graveyard",
    "target card from that player's library",
    'target creature card with mana value less than or equal to the amount of life you gained this turn from your graveyard',
    'one, two, or three target creature card from graveyards',
    'one, two, three target creature cards from graveyards',
    'one, two, or four target creature cards from graveyards',
    'target nonlegendary nonlegendary creature card from your graveyard',
    'target legendary legendary creature card from your graveyard',
    'target nonlegendary creature or planeswalker card from your graveyard',
    'target nonlegendary Dragon creature card or Ugin planeswalker card from your graveyard',
    'target Plant or Treefolk card from your graveyard',
    'target Plant, land card from your graveyard',
    'target Plant or land from your graveyard',
    'target creature',
    'target card',
    'target creature card with no abilities',
    'target creature card with no ability from your graveyard',
    'target creature card with no abilities and no counters from your graveyard',
    'target non-Dragon creature card or Ugin planeswalker card from your graveyard',
    'all creature cards from your graveyard',
    'up to two target land card from your graveyard',
    'target basic creature card from your graveyard',
    'target basic card from your graveyard',
    'one or two target creature and planeswalker cards from your graveyard',
    'target Aura or Equipment from your graveyard',
    'target Aura or Equipment or Saga card from your graveyard',
    'two target Aura and Equipment cards from your graveyard',
    'target permanent card with mana value less than or equal to the number of counters on that creature',
    'target permanent card with mana value less than or equal to the number of +1/+1 counters on that creature from your graveyard',
    'target permanent card with mana value less than or equal to the number of counters on target creature from your graveyard',
  ],
  parse: choice(
    targetOf(ID.targetGraveyard, (plural) =>
      // Puca's Covenant: "with mana value less than or equal to the number of counters on that creature" (CR 202.3, 122.1).
      graveyardPhrase(plural, 'from', graveyardLimit, false, false, false, true),
    ),
    // Skullsnatcher (CR 404.1, 603.2): the graveyard of "that player", the anaphor the binding pass resolves. "Up to that many target cards from that player's graveyard" is
    // `noun.up-to-that-many-target-graveyard-cards`, whose count is the damage of the trigger's event.
    (ctx, pos) =>
      /^up to that many /iu.test(ctx.text.slice(pos))
        ? fail(ctx, pos)
        : targetOf(ID.targetGraveyard, (plural) =>
            fromThatPlayersGraveyard(plural, ID.targetGraveyard),
          )(ctx, pos),
  ),
});

/**
 * `noun.target-graveyard-card-at-random` (Power Pack, CR 115.1, 603.3d, 404.1): one `noun.target-graveyard-card` of your own graveyard that nobody chooses: "target instant or sorcery card
 * from your graveyard chosen at random". The engine draws it from the seeded generator as the ability goes on the stack (`TargetSpec.random`). Registered before the plain rule, whose
 * phrase would stop before "chosen". Not read: a plural, "up to", another player's graveyard, "at random" without "chosen".
 */
export const NOUN_TARGET_GRAVEYARD_CARD_AT_RANDOM = defineRule<IrNoun>({
  id: 'noun.target-graveyard-card-at-random',
  family: 'noun',
  leading: ['target'],
  cites: ['CR 115.1 (Targets)', 'CR 603.3d (Triggered Abilities)', 'CR 404.1 (Graveyard)'],
  examples: [
    'target instant or sorcery card from your graveyard chosen at random',
    'target creature card from your graveyard chosen at random',
  ],
  rejects: [
    'target instant or sorcery card from your graveyard',
    'target instant or sorcery card from your graveyard at random',
    'two target creature cards from your graveyard chosen at random',
    'up to one target creature card from your graveyard chosen at random',
    "target creature card from an opponent's graveyard chosen at random",
    'target creature card from a graveyard chosen at random',
  ],
  parse: (ctx, pos) => {
    const base = NOUN_TARGET_GRAVEYARD_CARD.parse(ctx, pos);
    if (!base.ok) return base;
    const noun = base.value;
    if (
      noun.plural ||
      noun.upTo ||
      noun.count !== undefined ||
      noun.filter.zone !== 'graveyard' ||
      noun.filter.controller !== 'you'
    ) {
      return fail(ctx, pos);
    }
    const tail = literal(' chosen at random')(ctx, base.pos);
    if (!tail.ok) return fail(ctx, pos);
    return {
      ok: true,
      value: { ...noun, randomTarget: true, rule: 'noun.target-graveyard-card-at-random' },
      pos: tail.pos,
    };
  },
});

/**
 * `noun.target-cards-single-graveyard`: "up to two target cards from a single graveyard" (Waste Management, CR 115.1, 601.2c, 404.1): at least two cards are named, all of them in the
 * graveyard of one player (the engine's `TargetSpec.singleGraveyard`). Not read: "your", "a", "an opponent's" or "all" graveyards, "single" without "from a".
 */
export const NOUN_TARGET_CARDS_SINGLE_GRAVEYARD = defineRule<IrNoun>({
  id: 'noun.target-cards-single-graveyard',
  family: 'noun',
  leading: [],
  cites: ['CR 404.1 (Graveyard)', 'CR 115.1 (Targets)', 'CR 601.2c (Casting Spells)'],
  examples: [
    'up to two target cards from a single graveyard',
    'two target creature cards from a single graveyard',
  ],
  rejects: [
    'up to two target cards from a graveyard',
    'up to two target cards from your graveyard',
    'up to two target cards from a single',
    'up to two target cards from single graveyard',
    'up to two target cards from a single graveyards',
    'up to two cards from a single graveyard',
  ],
  parse: map(
    targetOf('noun.target-cards-single-graveyard', (plural) => graveyardPhrase(plural, 'single')),
    (noun): IrNoun => ({ ...noun, singleGraveyard: true }),
  ),
});

/**
 * `noun.target-graveyard-card-shared-zone` (Thwart the Grave, CR 404.1, 115.1): "target creature card" with no zone words, said before "and target ..." (or "and up to one target ...") whose "from your
 * graveyard" says where both cards lie. The effect rule that reads the pair gives this card the graveyard owner of the last one; nothing else asks for this noun by its id.
 */
export const NOUN_TARGET_GRAVEYARD_CARD_SHARED_ZONE = defineRule<IrNoun>({
  id: 'noun.target-graveyard-card-shared-zone',
  family: 'noun',
  leading: [],
  cites: ['CR 404.1 (Graveyard)', 'CR 115.1 (Targets)'],
  examples: ['target creature card', 'target Cleric creature card', 'two target creature cards'],
  rejects: ['target creature', 'creature card', 'target land', 'two target creature'],
  parse: targetOf('noun.target-graveyard-card-shared-zone', (plural) =>
    graveyardPhrase(plural, 'sharedZone'),
  ),
});

/**
 * `noun.target-cards-in-your-graveyard` (D-362, Victimize): "target creature card in your graveyard", "two target creature cards in your graveyard": the cards of
 * `noun.target-graveyard-card`, said with "in", and of your own graveyard only (CR 404.1, 115.1). Another noun rule so that the "in" is read only where a rule asks
 * for this noun by its id.
 */
export const NOUN_TARGET_CARDS_IN_YOUR_GRAVEYARD = defineRule<IrNoun>({
  id: 'noun.target-cards-in-your-graveyard',
  family: 'noun',
  leading: [],
  cites: ['CR 404.1 (Graveyard)', 'CR 115.1 (Targets)'],
  examples: [
    'target creature card in your graveyard',
    'two target creature cards in your graveyard',
    'three target land cards in your graveyard',
    'target card in your graveyard',
    // Lazav, the Multifarious (CR 107.3a): the mana value of the card is the X of the ability.
    'target creature card in your graveyard with mana value X',
    // Scrap Trawler (CR 202.3, 603.10a): less than the mana value of the permanent the trigger is about.
    'target artifact card in your graveyard with lesser mana value',
  ],
  rejects: [
    'target artifact card in your graveyard with lesser mana values',
    'target artifact card in your graveyard with greater mana value',
    'target artifact card in your graveyard with lesser mana value than that',
    'target artifact card with lesser mana value in your graveyard',
    'target creature card in a graveyard',
    'target creature card in your graveyard with mana value Y',
    "target creature card in an opponent's graveyard",
    'target creature card from your graveyard',
    'target creature in your graveyard',
    'two target creature card in your graveyard',
    'target card',
    'all creature cards in your graveyard',
  ],
  parse: targetOf('noun.target-cards-in-your-graveyard', (plural) => graveyardPhrase(plural, 'in')),
});

/**
 * `noun.up-to-n-target-cards-in-your-graveyard-total-mana-value` (The War in Heaven, CR 115.1, 601.2c, 202.3, 404.1): "up to three target creature cards with total mana value 8 or less in
 * your graveyard": none to that many targets, cards of the graveyard of the controller, whose mana values add up to at most the number (the engine's `TargetSpec` with `max` and
 * `totalManaValueAtMost`). Not read: a number of targets without "up to", "any number of", a limit on power, "or more", another graveyard, a phrase with no total.
 */
export const NOUN_UP_TO_N_TARGET_CARDS_IN_YOUR_GRAVEYARD_TOTAL_MANA_VALUE = defineRule<IrNoun>({
  id: 'noun.up-to-n-target-cards-in-your-graveyard-total-mana-value',
  family: 'noun',
  leading: ['up'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 202.3 (Mana Value)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'up to three target creature cards with total mana value 8 or less in your graveyard',
    'up to two target artifact cards with total mana value 5 or less in your graveyard',
  ],
  rejects: [
    'up to three target creature cards in your graveyard',
    'three target creature cards with total mana value 8 or less in your graveyard',
    'any number of target creature cards with total mana value 8 or less in your graveyard',
    'up to three target creature cards with total power 8 or less in your graveyard',
    'up to three target creature cards with total mana value 8 or more in your graveyard',
    'up to three target creature cards with total mana value 8 or less from your graveyard',
    "up to three target creature cards with total mana value 8 or less in an opponent's graveyard",
    'up to three target creature cards with total mana value X or less in your graveyard',
  ],
  parse: (ctx, pos) => {
    const r = targetOf('noun.up-to-n-target-cards-in-your-graveyard-total-mana-value', (plural) =>
      graveyardPhrase(plural, 'in', undefined, false, false, false, false, false, true),
    )(ctx, pos);
    if (!r.ok) return r;
    // Only the phrase with a total is this one, and only the "up to" form.
    if (
      r.value.filter.totalManaValueAtMost === undefined ||
      !r.value.upTo ||
      r.value.filter.controller !== 'you'
    ) {
      return fail(ctx, pos);
    }
    return r;
  },
});

/**
 * `noun.target-cards-in-graveyards-put-from-battlefield` (Sudden Salvation; CR 404.1, 115.1, 700.4): "up to three target permanent cards in graveyards that were put there from the
 * battlefield this turn": cards of any graveyards that went there from the battlefield this turn. Read only where a rule asks for this noun by its id, and only with the words about
 * this turn.
 */
export const NOUN_TARGET_CARDS_IN_GRAVEYARDS_PUT_FROM_BATTLEFIELD = defineRule<IrNoun>({
  id: 'noun.target-cards-in-graveyards-put-from-battlefield',
  family: 'noun',
  leading: [],
  cites: ['CR 404.1 (Graveyard)', 'CR 115.1 (Targets)', 'CR 700.4 (Dies)'],
  examples: [
    'up to three target permanent cards in graveyards that were put there from the battlefield this turn',
    'up to two target creature cards in graveyards that were put there from the battlefield this turn',
  ],
  rejects: [
    'up to three target permanent cards in graveyards',
    'target permanent card in graveyards that was put there from the battlefield this turn',
    'up to three target permanent cards in your graveyard that were put there from the battlefield this turn',
    'up to three target permanent cards from graveyards that were put there from the battlefield this turn',
  ],
  parse: (ctx, pos) => {
    const r = targetOf('noun.target-cards-in-graveyards-put-from-battlefield', (plural) =>
      graveyardPhrase(plural, 'inGraveyards'),
    )(ctx, pos);
    if (!r.ok) return r;
    return r.value.filter.putFromBattlefieldThisTurn === true && r.value.plural
      ? r
      : fail(ctx, pos);
  },
});

/**
 * `noun.target-card-in-a-graveyard` (issue 159, Havengul Lich): "target creature card in a graveyard": the cards of `noun.target-graveyard-card`, said with "in" and of any player's
 * graveyard (CR 404.1, 115.1). One card only. Another noun rule so that the "in a graveyard" is read only where a rule asks for this noun by its id.
 */
export const NOUN_TARGET_CARD_IN_A_GRAVEYARD = defineRule<IrNoun>({
  id: 'noun.target-card-in-a-graveyard',
  family: 'noun',
  leading: [],
  cites: ['CR 404.1 (Graveyard)', 'CR 115.1 (Targets)'],
  examples: [
    'target creature card in a graveyard',
    'target card in a graveyard',
    'target Zombie creature card in a graveyard',
  ],
  rejects: [
    'target creature card in your graveyard',
    "target creature card in an opponent's graveyard",
    'target creature card from a graveyard',
    'two target creature cards in a graveyard',
    'target creature in a graveyard',
    'target card',
    'all creature cards in a graveyard',
  ],
  parse: (ctx, pos) => {
    const r = targetOf('noun.target-card-in-a-graveyard', (plural) =>
      graveyardPhrase(plural, 'inAny'),
    )(ctx, pos);
    if (!r.ok) return r;
    // One card only: "two target creature cards in a graveyard", "up to one ..." are other statements. The words about this turn are
    // `noun.target-card-in-a-graveyard-this-turn`.
    return r.value.filter.discardedOrFromLibraryThisTurn === true ||
      r.value.filter.milledThisTurn === true ||
      r.value.plural ||
      r.value.upTo ||
      r.value.count !== undefined
      ? fail(ctx, pos)
      : r;
  },
});

/**
 * `noun.target-card-in-a-graveyard-this-turn` (Ahoy Mateys deck, Ghost of Ramirez DePietro; CR 404.1, 115.1, 701.9, 701.17): "up to one target card in a graveyard that was discarded or put
 * there from a library this turn": a card of any graveyard that went there this turn by a discard or from a library (the engine's `discardedOrFromLibraryThisTurn`). One card at most; the
 * phrase is read only where a rule asks for this noun by its id, and only with the words about this turn.
 */
export const NOUN_TARGET_CARD_IN_A_GRAVEYARD_THIS_TURN = defineRule<IrNoun>({
  id: 'noun.target-card-in-a-graveyard-this-turn',
  family: 'noun',
  leading: [],
  cites: ['CR 404.1 (Graveyard)', 'CR 115.1 (Targets)', 'CR 701.9 (Discard)', 'CR 701.17 (Mill)'],
  examples: [
    'up to one target card in a graveyard that was discarded or put there from a library this turn',
    'target card in a graveyard that was discarded or put there from a library this turn',
    'target creature card in a graveyard that was discarded or put there from a library this turn',
  ],
  rejects: [
    'target card in a graveyard',
    'up to one target card in a graveyard',
    'up to two target cards in a graveyard that was discarded or put there from a library this turn',
    'two target cards in a graveyard that was discarded or put there from a library this turn',
    'target card in a graveyard that was discarded this turn',
    'target card in a graveyard that was put there from a library this turn',
    'target card in your graveyard that was discarded or put there from a library this turn',
    'target card from a graveyard that was discarded or put there from a library this turn',
    'card in a graveyard that was discarded or put there from a library this turn',
  ],
  parse: (ctx, pos) => {
    const r = targetOf('noun.target-card-in-a-graveyard-this-turn', (plural) =>
      graveyardPhrase(plural, 'inAny'),
    )(ctx, pos);
    if (!r.ok) return r;
    // One card at most, and only the words about this turn.
    return r.value.plural ||
      (r.value.count !== undefined && !r.value.upTo) ||
      r.value.filter.discardedOrFromLibraryThisTurn !== true
      ? fail(ctx, pos)
      : r;
  },
});

/**
 * `noun.target-card-in-a-graveyard-milled` (Tato Farmer, The Master, Transcendent; CR 404.1, 115.1, 701.17a): "target land card in a graveyard that was milled this turn": a card of any
 * graveyard that was put there this turn by milling (the engine's `milledThisTurn`). One card; the phrase is read only where a rule asks for this noun by its id, and only with the words
 * about this turn.
 */
export const NOUN_TARGET_CARD_IN_A_GRAVEYARD_MILLED = defineRule<IrNoun>({
  id: 'noun.target-card-in-a-graveyard-milled',
  family: 'noun',
  leading: [],
  cites: ['CR 404.1 (Graveyard)', 'CR 115.1 (Targets)', 'CR 701.17a (Mill)'],
  examples: [
    'target land card in a graveyard that was milled this turn',
    'target creature card in a graveyard that was milled this turn',
    'target card in a graveyard that was milled this turn',
  ],
  rejects: [
    'target land card in a graveyard',
    'target land card in a graveyard that was milled',
    'target land card in a graveyard that was put there from a library this turn',
    'target land card in your graveyard that was milled this turn',
    'target land card from a graveyard that was milled this turn',
    'two target land cards in a graveyard that was milled this turn',
    'up to one target land card in a graveyard that was milled this turn',
    'land card in a graveyard that was milled this turn',
  ],
  parse: (ctx, pos) => {
    const r = targetOf('noun.target-card-in-a-graveyard-milled', (plural) =>
      graveyardPhrase(plural, 'inAny'),
    )(ctx, pos);
    if (!r.ok) return r;
    return r.value.plural ||
      r.value.upTo ||
      r.value.count !== undefined ||
      r.value.filter.milledThisTurn !== true
      ? fail(ctx, pos)
      : r;
  },
});

/**
 * `noun.target-card-in-opponent-graveyard-from-library` (Captain N'ghathrod; CR 404.1, 115.1, 701.17): "target artifact or creature card in an opponent's graveyard that was put there from
 * their library this turn": a card of the graveyard of any opponent that went there this turn from a library (the engine's `putFromLibraryThisTurn`, with the owner an opponent). One card;
 * the phrase is read only where a rule asks for this noun by its id, and only with the words about this turn.
 */
export const NOUN_TARGET_CARD_IN_OPPONENT_GRAVEYARD_FROM_LIBRARY = defineRule<IrNoun>({
  id: 'noun.target-card-in-opponent-graveyard-from-library',
  family: 'noun',
  leading: [],
  cites: ['CR 404.1 (Graveyard)', 'CR 115.1 (Targets)', 'CR 701.17 (Mill)'],
  examples: [
    "target artifact or creature card in an opponent's graveyard that was put there from their library this turn",
    "target creature card in an opponent's graveyard that was put there from their library this turn",
    "target card in an opponent's graveyard that was put there from their library this turn",
  ],
  rejects: [
    "target creature card in an opponent's graveyard",
    "target creature card in an opponent's graveyard that was discarded or put there from a library this turn",
    'target creature card in your graveyard that was put there from their library this turn',
    'target creature card in a graveyard that was put there from their library this turn',
    "target creature card from an opponent's graveyard that was put there from their library this turn",
    "two target creature cards in an opponent's graveyard that was put there from their library this turn",
    "up to one target creature card in an opponent's graveyard that was put there from their library this turn",
    "creature card in an opponent's graveyard that was put there from their library this turn",
  ],
  parse: (ctx, pos) => {
    const r = targetOf('noun.target-card-in-opponent-graveyard-from-library', (plural) =>
      graveyardPhrase(plural, 'inOpponents'),
    )(ctx, pos);
    if (!r.ok) return r;
    // One card, and only the words about this turn.
    return r.value.plural ||
      r.value.upTo ||
      r.value.count !== undefined ||
      r.value.filter.putFromLibraryThisTurn !== true
      ? fail(ctx, pos)
      : r;
  },
});

/**
 * `noun.player-graveyard`: "target player's graveyard", "target opponent's graveyard" (CR 404.1: a
 * graveyard is its owner's discard pile; CR 108.3: a card belongs to its owner). Every card in it,
 * selected by its owner: the player is a target (CR 115.1) the noun carries as `of`, and the
 * engine's `each` selector reads cards whose owner is that player. Since stage P31 (D-140) the player may be "each opponent" or
 * "each player": the cards owned by each of them (`eachOpponent`, `eachPlayer`). A card of the graveyard, or "your" graveyard, is
 * another phrase.
 */
export const NOUN_PLAYER_GRAVEYARD = defineRule<IrNoun>({
  id: ID.playerGraveyard,
  family: 'noun',
  leading: ['target', 'each', 'all', 'that'],
  cites: ['CR 404.1 (Graveyard)', 'CR 108.3 (Cards)', 'CR 115.1 (Targets)'],
  examples: [
    // Nurgle's Conscription (CR 404.1, 108.3): the graveyard of the player an earlier instruction named, said "that player" (the binding pass finds the player).
    "that player's graveyard",
    'that player’s graveyard',
    // Author of Shadows (CR 404.1): "all opponents' graveyards" is every opponent's graveyard, the same cards as "each opponent's graveyard".
    "all opponents' graveyards",
    'all opponents’ graveyards',
    "target player's graveyard",
    'target player’s graveyard',
    "target opponent's graveyard",
    "each opponent's graveyard",
    "each player's graveyard",
  ],
  rejects: [
    'target player',
    "target player's graveyards",
    "target players' graveyard",
    "each opponent's graveyards",
    "all opponents' graveyard",
    "all players' graveyards",
    "all opponents'",
    "that player's graveyards",
    "that opponent's graveyard",
    "that player's",
    "target creature's graveyard",
    "target player's library",
    'target player’s graveyard card',
    'a graveyard',
    'target card from a graveyard',
  ],
  parse: (ctx, pos) => {
    // Nurgle's Conscription: "that player's graveyard", the graveyard of the player the text has named (the binding pass finds who).
    const that = pattern(new RegExp(`that player['’]s graveyard${END}`, 'iu'))(ctx, pos);
    if (that.ok) {
      const raw = ctx.text.slice(pos, that.pos);
      const span = { start: pos, end: that.pos };
      return {
        ok: true,
        value: {
          kind: 'noun',
          det: 'each',
          filter: { zone: 'graveyard', card: true, raw },
          upTo: false,
          plural: true,
          other: false,
          of: {
            kind: 'noun',
            det: 'anaphor',
            filter: { raw: 'that player' },
            upTo: false,
            plural: false,
            other: false,
            span,
            rule: ID.playerGraveyard,
          },
          span,
          rule: ID.playerGraveyard,
        },
        pos: that.pos,
      };
    }
    // Author of Shadows: "all opponents' graveyards", the graveyards of each opponent.
    const all = pattern(new RegExp(`all opponents['’] graveyards${END}`, 'iu'))(ctx, pos);
    if (all.ok) {
      const raw = ctx.text.slice(pos, all.pos);
      const span = { start: pos, end: all.pos };
      return {
        ok: true,
        value: {
          kind: 'noun',
          det: 'each',
          filter: { zone: 'graveyard', card: true, raw },
          upTo: false,
          plural: true,
          other: false,
          of: {
            kind: 'noun',
            det: 'eachOpponent',
            filter: { raw },
            upTo: false,
            plural: false,
            other: false,
            span,
            rule: ID.playerGraveyard,
          },
          span,
          rule: ID.playerGraveyard,
        },
        pos: all.pos,
      };
    }
    const r = sequence(
      // Stage P31 (D-140): "each opponent's graveyard", "each player's graveyard": the cards each of those players owns there.
      satisfy(
        family<IrNoun>('noun', { only: [ID.player] }),
        (n) => n.det === 'target' || n.det === 'eachOpponent' || n.det === 'eachPlayer',
      ),
      pattern(new RegExp(`['’]s graveyard${END}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const [of] = r.value;
    const raw = ctx.text.slice(pos, r.pos);
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'each',
        filter: { zone: 'graveyard', card: true, raw },
        upTo: false,
        plural: true,
        other: false,
        of,
        span: { start: pos, end: r.pos },
        rule: ID.playerGraveyard,
      },
      pos: r.pos,
    };
  },
});

/**
 * `noun.all-graveyards`: "all graveyards" (CR 404.1: each player's graveyard; stage P15): every card
 * in every graveyard, whoever owns it. A verb that takes it says so (`exile`).
 */
export const NOUN_ALL_GRAVEYARDS = defineRule<IrNoun>({
  id: 'noun.all-graveyards',
  family: 'noun',
  leading: ['all'],
  cites: ['CR 404.1 (Graveyard)'],
  examples: ['all graveyards'],
  rejects: ['all graveyard', 'each graveyard', 'all graveyards you control', 'graveyards', 'all'],
  parse: node<string, IrNoun>(
    'noun.all-graveyards',
    map(pattern(new RegExp(`all graveyards${END}`, 'iu')), (m) => m[0]),
    (raw) => bare('each', { zone: 'graveyard', card: true, raw }, { plural: true }),
  ),
});

/**
 * `noun.all-graveyard-cards`: "all land cards from your graveyard", and, with the graveyard of a player the text names, "all creature cards from target player's graveyard" (Crypt Incursion,
 * CR 404.1, 108.3, 115.1: the cards of that kind its owner has there; the player is a target, or each opponent, or each player, carried as `of` as `noun.player-graveyard` does).
 * Issue 114 (Hourglass of the Lost): "each nonland permanent card with mana value X from your graveyard", the same cards said one by one, of the graveyard of the player whose ability it is.
 */
export const NOUN_ALL_GRAVEYARD_CARDS = defineRule<IrNoun>({
  id: ID.allGraveyard,
  family: 'noun',
  leading: ['all', 'each'],
  cites: ['CR 404.1 (Graveyard)'],
  examples: [
    'all land cards from your graveyard',
    'all cards from a graveyard',
    'all instant and sorcery cards from your graveyard',
    'all creature cards from all graveyards',
    "all creature cards from target player's graveyard",
    'all cards from target opponent’s graveyard',
    "all land cards from each opponent's graveyard",
    // Issue 114 (Hourglass of the Lost, CR 404.1): "each", one card at a time, from your own graveyard.
    'each land card from your graveyard',
    'each nonland permanent card with mana value X from your graveyard',
    // Revivify (CR 404.1, 700.4): "in your graveyard", and the cards that went there from the battlefield this turn.
    'all creature cards in your graveyard',
    'all creature cards in your graveyard that were put there from the battlefield this turn',
    // Fell Shepherd (CR 700.4): the same cards, said as "put into your graveyard".
    'all creature cards that were put into your graveyard from the battlefield this turn',
    // Issue 77 (The Promise of Kahless): two creature types, and "other" after a sacrifice.
    'all Klingon and Warrior creature cards from your graveyard',
    'all other Klingon and Warrior creature cards from your graveyard',
  ],
  rejects: [
    'all lands',
    'all instant and instant cards from your graveyard',
    'each land cards from your graveyard',
    "each creature card from target player's graveyard",
    'each creature card from a graveyard',
    "all creature cards from target player's graveyards",
    "all creature cards from target creature's graveyard",
    "all creature cards from target player's library",
    "all creature cards from target player's",
    'all creature card in your graveyard',
    'all creature cards in your graveyard that was put there from the battlefield',
    'all creature cards that were put into your graveyard this turn',
  ],
  parse: (ctx, pos) => {
    const own = node<IrFilter, IrNoun>(
      ID.allGraveyard,
      map(
        sequence(literal('all '), graveyardPhrase(true, 'from', undefined, false, false, true)),
        ([, filter]) => filter,
      ),
      (filter) => bare('each', filter, { plural: true }),
    )(ctx, pos);
    if (own.ok) return own;
    // Issue 77 (The Promise of Kahless, CR 701.21a): "all other Klingon and Warrior creature cards from your graveyard" after a sacrifice: the lowering reads "other" as the card
    // the sacrificed permanent became, and refuses it anywhere else.
    const others = node<IrFilter, IrNoun>(
      ID.allGraveyard,
      map(
        sequence(
          literal('all other '),
          graveyardPhrase(true, 'from', undefined, false, false, true),
        ),
        ([, filter]) => filter,
      ),
      (filter) => bare('each', filter, { plural: true, other: true }),
    )(ctx, pos);
    if (others.ok) return others;
    // Revivify (CR 404.1): "all creature cards in your graveyard that were put there from the battlefield this turn": the same cards, said with "in".
    const inOwn = node<IrFilter, IrNoun>(
      ID.allGraveyard,
      map(
        sequence(literal('all '), graveyardPhrase(true, 'in', undefined, false, false, true)),
        ([, filter]) => filter,
      ),
      (filter) => bare('each', filter, { plural: true }),
    )(ctx, pos);
    if (inOwn.ok) return inOwn;
    // Fell Shepherd (CR 700.4, 404.1): the cards of your graveyard that went there from the battlefield this turn.
    const putThere = node<IrFilter, IrNoun>(
      ID.allGraveyard,
      map(sequence(literal('all '), graveyardPhrase(true, 'putIntoYours')), ([, filter]) => filter),
      (filter) => bare('each', { ...filter, putFromBattlefieldThisTurn: true }, { plural: true }),
    )(ctx, pos);
    if (putThere.ok) return putThere;
    // Issue 114 (Hourglass of the Lost): "each nonland permanent card with mana value X from your graveyard": the singular phrase, the controller's own graveyard only.
    const each = node<IrFilter, IrNoun>(
      ID.allGraveyard,
      map(
        satisfy(
          sequence(literal('each '), graveyardPhrase(false, 'from')),
          ([, filter]) => filter.controller === 'you',
        ),
        ([, filter]) => filter,
      ),
      (filter) => bare('each', filter, { plural: true }),
    )(ctx, pos);
    if (each.ok) return each;
    const r = sequence(
      literal('all '),
      graveyardPhrase(true, 'fromPlayers'),
      satisfy(
        family<IrNoun>('noun', { only: [ID.player] }),
        (n) => n.det === 'target' || n.det === 'eachOpponent' || n.det === 'eachPlayer',
      ),
      pattern(new RegExp(`['’]s graveyard${END}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const [, filter, of] = r.value;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'each',
        filter: { ...filter, raw: ctx.text.slice(pos, r.pos) },
        upTo: false,
        plural: true,
        other: false,
        of,
        span: { start: pos, end: r.pos },
        rule: ID.allGraveyard,
      },
      pos: r.pos,
    };
  },
});

/** `noun.target-permanent`: "target nonland permanent an opponent controls" (CR 110.1, 115.1). */
export const NOUN_TARGET_PERMANENT = defineRule<IrNoun>({
  id: ID.targetPermanent,
  family: 'noun',
  leading: [],
  cites: ['CR 110.1 (Permanents)', 'CR 115.1 (Targets)'],
  examples: [
    'target creature',
    'target nonland permanent',
    'target tapped creature',
    'target legendary creature you control',
    "target creature you don't control",
    'target artifact creature',
    'two target creatures',
    'three target nonland permanents',
    'target creature or planeswalker',
    'target artifact or enchantment',
    // Planeswalker Party deck (Nahiri): a member with no modifier before members that have one.
    'target enchantment, tapped artifact, or tapped creature',
    'target artifact, creature, enchantment, or land',
    'target artifact or enchantment you control',
    'up to one target creature',
    'up to two target creatures',
    // Vronos, Masked Inquisitor: none to that many targets, none of them the source.
    'up to two other target planeswalkers you control',
    // Fleet Captain Christopher Pike (CR 115.3): exactly two distinct targets, neither the source.
    'two other target creatures',
    // D-295 (CR 115.1, 601.2c): at least one target and at most two.
    'one or two target creatures',
    'one or two target nonland permanents you control',
    'up to one target artifact or enchantment',
    // Stage P41 (D-188, CR 603.12): as many targets as a sacrifice before a reflexive ability made.
    'up to that many target creatures',
    'up to that many target nonland permanents you control',
    'another target creature',
    'another target nonland permanent you control',
    'target creature you control other than ~',
    'target creature other than ~',
    'each of up to two target creatures',
    // Alharu, Solemn Ritualist (CR 115.3): none to two targets, none of them the source.
    'each of up to two other target creatures',
    'each of two target creatures',
    'target Dragon',
    // Hosts of Mordor deck (Corsairs of Umbar): one permanent of one of three creature types.
    'target Goblin, Orc, or Pirate',
    // Seasoned Dungeoneer: an attacking creature of one of four creature types.
    'target attacking Cleric, Rogue, Warrior, or Wizard',
    'target attacking Goblin or Orc',
    'target Forest',
    'target Equipment you control',
    'target Elf creature',
    'target legendary Elf creature',
    'two target Elves',
    'target creature with power 3 or less',
    "target creature or planeswalker that's green or blue",
    "target creature that's white, blue, or black",
    "target creature that's red or green",
    'target creature with flying',
    'target nontoken creature',
    // Issue 101 (CR 111.1): a token named by the word after the noun.
    'target creature token you control',
    'up to one target creature token you control',
    'target creature without flying',
    // Midnight Arsonist (CR 605.1): an artifact with no mana ability.
    'up to two target artifacts without mana abilities',
    'up to three target nonattacking creatures',
    'target creature an opponent controls with mana value 3 or greater',
    'target nonland permanent with mana value 2 or less',
    'target creature you control with toughness 5 or greater',
    'target nonattacking creature',
    // CR 105.2, 205.4: a color the object must not have, alone or after another "non" word.
    'target nonblack creature',
    'target nonartifact, nonblack creature',
    // Issue 115 (Ruins of Oran-Rief, CR 400.7): a permanent that entered the battlefield this turn.
    'target colorless creature that entered this turn',
    'target creature you control that entered this turn',
    // Ugin, the Ineffable (CR 105.2, 105.2c): a permanent with at least one color.
    "target permanent that's one or more colors",
    "target creature that's one or more colors",
    // Callidus Assassin (CR 201.2): the name the source of the ability has.
    'target creature with the same name as ~',
    'up to one other target creature with the same name as ~',
    // You Are Already Dead (CR 120.3): a creature that has been dealt damage this turn.
    'target creature that was dealt damage this turn',
    'target creature an opponent controls that was dealt damage this turn',
    // Bounty Agent (CR 205.2a): a bare "permanent" with the card types it has said after it.
    "target legendary permanent that's an artifact, creature, or enchantment",
    "target permanent that's an artifact or creature",
    "target nonland permanent you don't control that's an enchantment",
  ],
  rejects: [
    "target creature that's an artifact",
    "target permanent that's a artifact or creature",
    "target permanent that's an artifact, or creature",
    "target permanent that's an artifact and creature",
    "target permanent that's an artifact or artifact",
    "target permanent that's an Elf",
    "target permanents that's an artifact or creature",
    'target creature that was dealt damage',
    'target creature that was dealt damage this game',
    'target creatures that was dealt damage this turn',
    'up to one target creatures',
    'up to one other target creatures',
    'up to two other target creature',
    'another target creatures',
    'target creature you control other than',
    'each of target creature',
    'each of up to one target creatures',
    'another creature',
    'another target card from a graveyard',
    'another two target creatures',
    'up to two target creature',
    'up to zero target creatures',
    'up to target creature',
    'up to one creature',
    'up to that many target creature',
    'up to that many creatures',
    'up to that many target',
    'that many target creatures',
    'target tapped creature or planeswalker',
    'target artifact, creature',
    'target artifact or',
    'target creature or creature',
    'target artifact and enchantment',
    'target artifact, or enchantment',
    'target creatures',
    'one target creature',
    'two target creature',
    'one or two target creature',
    'one or three target creatures',
    'one or two creatures',
    'each of one or two target creatures',
    'target creature with power greater than 3',
    'target creature with power 3 or less and flying',
    'target creature with power 3 or less or greater',
    'target Banana',
    'target attacking Cleric, Rogue, Warrior, and Wizard',
    'target attacking Cleric, Rogue Warrior, or Wizard',
    'target attacking Cleric, or Wizard',
    'target card from a graveyard',
    "target creature that's green",
    "target creature that's green or green",
    "target creature that's green, or blue",
    "target green creature that's blue or red",
    "target creature that's green and blue",
    "target creature that's green or blue or red",
    "target creatures that's green or blue",
    "target creature that's colorless or blue",
    "target creature that's green or",
    'target colorless creature that entered',
    'target colorless creature that entered last turn',
    "target green permanent that's one or more colors",
    "target colorless permanent that's one or more colors",
    "target permanent that's one or more color",
    'target creature with the same name as that creature',
    'target creature with the same name as',
  ],
  // Stage P48 (D-205): one target may say which colors it has, "target creature or planeswalker that's green or blue".
  parse: targetOf(
    ID.targetPermanent,
    (plural) => {
      // Issue 101 (Kaya, Geist Hunter): "target creature token you control", the word "token" after the noun (CR 111.1).
      // The bare "target creature token" is `noun.target-creature-token`'s: here a token is named with a controller ("you control").
      const withToken = (p: Parser<IrFilter>): Parser<IrFilter> =>
        satisfy(p, (f) => f.token !== true || f.controller !== undefined);
      const base = plural
        ? withToken(permanentPhrase(true, 'all', true))
        : withTypeClause(withColorList(withToken(permanentPhrase(false, 'all', true))));
      // Issue 115 (Ruins of Oran-Rief, CR 400.7): "target colorless creature that entered this turn", the permanents that entered the battlefield during this turn and are still the
      // same objects (the engine's `enteredThisTurn`, read from the turn log as the target is chosen and checked).
      return map(
        sequence(
          choice(
            map(sequence(literal('nonattacking '), base), ([, filter]) => ({
              ...filter,
              notAttacking: true as const,
            })),
            base,
          ),
          optional(
            map(pattern(new RegExp(` that entered this turn${BOUNDARY}`, 'iu')), () => true),
            false,
          ),
          // Callidus Assassin (CR 201.2): "up to one other target creature with the same name as ~", the name the source of the ability has (the engine's `sameNameAsSource`).
          optional(
            map(pattern(new RegExp(` with the same name as ~${BOUNDARY}`, 'iu')), () => true),
            false,
          ),
          // You Are Already Dead (CR 120.3, 115.1): "target creature that was dealt damage this turn", read from the damage the permanent has been dealt as the target is chosen and checked
          // (the engine's `dealtDamageThisTurn`). One target only: the plural wording is "that were".
          optional(
            map(
              pattern(new RegExp(` that was dealt damage this turn${BOUNDARY}`, 'iu')),
              () => true,
            ),
            false,
          ),
        ),
        ([filter, entered, sameName, dealt]): IrFilter => ({
          ...filter,
          ...(entered ? { enteredThisTurn: true as const } : {}),
          ...(sameName ? { sameNameAsSource: true as const } : {}),
          ...(dealt ? { dealtDamageThisTurn: true as const } : {}),
        }),
      );
    },
    true,
  ),
});

/**
 * `noun.all-permanents`: "all creatures", "all nonland permanents you control", "all other creatures"
 * (the permanents that match but the source itself, CR 109.1; stage P15).
 */
export const NOUN_ALL_PERMANENTS = defineRule<IrNoun>({
  id: ID.allPermanents,
  family: 'noun',
  leading: ['all'],
  cites: ['CR 110.1 (Permanents)'],
  examples: [
    'all creatures',
    'all nonland permanents',
    'all creatures your opponents control',
    'all other creatures',
    'all other Elves you control',
    'all artifacts, creatures, and enchantments',
    'all artifacts and enchantments',
    'all creatures and planeswalkers you control',
    'all creatures other than ~',
    'all other permanents except for lands and tokens',
    'all permanents except for lands and tokens',
    // Scourglass (CR 110.1, 205.2a): the permanents that are neither artifacts nor lands.
    'all permanents except for artifacts and lands',
    // Whelming Wave (CR 205.3m): the creatures that are none of the types listed.
    'all creatures except for Krakens, Leviathans, Octopuses, and Serpents',
    'all creatures except for Merfolk, Krakens, Leviathans, Octopuses, and Serpents',
    'all creatures except for Elves',
    // Force of Despair (CR 400.7): the ones that entered the battlefield during this turn.
    'all creatures that entered this turn',
  ],
  rejects: [
    'all creatures except for Elf',
    'all creatures except for Elves and Elves',
    'all Elves except for Goblins',
    'all creatures except for lands and Elves',
    'all permanents except for artifacts',
    'all creatures except for artifacts and lands',
    'all other permanents except for artifacts and lands and tokens',
    'all other creatures other than ~',
    'all creatures except for lands and tokens',
    'all nonland permanents except for lands and tokens',
    'all other permanents except for lands',
    'all creatures other than',
    'all artifacts, creatures and enchantments',
    'all artifacts and artifacts',
    'all artifact and enchantments',
    'all creature',
    'all creature cards from your graveyard',
    'each creature',
    'all other creature',
    'all other',
    'other creatures',
    'all creatures that entered last turn',
    'all creatures that entered this turn or last turn',
  ],
  parse: node<{ filter: IrFilter; other: boolean }, IrNoun>(
    ID.allPermanents,
    map(
      satisfy(
        sequence(
          literal('all '),
          optional(
            map(literal('other '), () => true),
            false,
          ),
          // Stage P31 (D-140): "all artifacts, creatures, and enchantments", a union of plural card types.
          choice(PLURAL_TYPE_UNION, permanentPhrase(true, 'all')),
          // Magister of Worth (CR 109.1): "all creatures other than ~", every one but the source of the ability.
          optional(
            map(literal(' other than ~'), () => true),
            false,
          ),
          // Elspeth Tirel (CR 110.1, 111.1): "all other permanents except for lands and tokens", the nonland nontoken permanents; said of bare permanents only.
          optional(
            choice(
              map(literal(' except for lands and tokens'), () => 'tokens' as const),
              // Scourglass: "all permanents except for artifacts and lands", the nonartifact nonland permanents.
              map(literal(' except for artifacts and lands'), () => 'artifacts' as const),
            ),
            false,
          ),
          // Whelming Wave (CR 205.3m): "all creatures except for Krakens, Leviathans, Octopuses, and Serpents", the creatures with none of those types.
          optional(EXCEPT_FOR_SUBTYPES, null),
          optional(
            map(pattern(new RegExp(` that entered this turn${BOUNDARY}`, 'iu')), () => true),
            false,
          ),
        ),
        ([, other, filter, otherThanSelf, except, exceptTypes]) =>
          !(other && otherThanSelf) &&
          !(
            exceptTypes !== null &&
            (except ||
              filter.anyOf !== undefined ||
              (filter.subtypes?.length ?? 0) > 0 ||
              (filter.notSubtypes?.length ?? 0) > 0)
          ) &&
          !(
            except &&
            (otherThanSelf ||
              (filter.types?.length ?? 0) > 0 ||
              filter.notTypes !== undefined ||
              filter.token !== undefined)
          ),
      ),
      ([, other, filter, otherThanSelf, except, exceptTypes, entered]) => {
        const narrowed =
          exceptTypes !== null
            ? { ...filter, notSubtypes: [...exceptTypes] }
            : except === 'artifacts'
              ? { ...filter, notTypes: ['artifact' as const, 'land' as const] }
              : except
                ? { ...filter, notTypes: ['land' as const], token: false }
                : filter;
        return {
          filter: entered ? { ...narrowed, enteredThisTurn: true as const } : narrowed,
          other: other || otherThanSelf,
        };
      },
    ),
    ({ filter, other }) => bare('each', filter, { plural: true, other }),
  ),
});

/** `noun.each-permanent`: "each creature", "each other creature you control" (stage P15). */
export const NOUN_EACH_PERMANENT = defineRule<IrNoun>({
  id: ID.eachPermanent,
  family: 'noun',
  leading: ['each'],
  cites: ['CR 110.1 (Permanents)', 'CR 109.1 (Objects)'],
  examples: [
    'each creature',
    'each artifact you control',
    'each Plant creature you control',
    'each other creature you control',
    // Ruxa, Patient Professor (CR 113.12): the creatures with no rules text at all.
    'each creature you control with no abilities',
    // Oran-Rief, the Vastwood: the permanents that entered the battlefield this turn (CR 400.7, 110.1).
    'each green creature that entered this turn',
    'each creature you control that entered this turn',
    // Let the Galaxy Burn (CR 400.7): the permanents that did not enter the battlefield this turn.
    "each creature that didn't enter this turn",
    // Shaile, Dean of Radiance (CR 400.7, 110.2): came in under your control, whoever controls it now.
    'each creature that entered the battlefield under your control this turn',
    // Swarmyard Massacre (CR 205.3d): the creatures with none of the creature types named.
    "each creature that isn't an Insect, Rat, Spider, or Squirrel",
    "each creature that isn't a Rat",
    // Iridian Maelstrom (CR 105.1): the creatures that have all five colors, or not.
    "each creature that isn't all colors",
    "each creature you control that's all colors",
    // Massacre Girl (CR 109.1): every one but the source of the ability, said after the phrase.
    'each creature other than ~',
    'each creature you control other than ~',
    // Blast Zone (CR 202.3, 122.1): the exact mana value is the number of counters of one kind on this permanent.
    'each nonland permanent with mana value equal to the number of charge counters on ~',
    'each nonland permanent with mana value less than or equal to the number of time counters on ~',
    // Oblivion Stone (CR 122.1): the permanents with no counter of the kind named.
    'each nonland permanent without a fate counter on it',
    // Wave Goodbye (CR 122.1): no counter of any kind.
    'each nonland permanent without a counter on it',
    // Scourge of Fleets (CR 208.1, 107.3c): the toughness limit is the X the sentence defines.
    'each creature your opponents control with toughness X or less',
    'each creature with toughness X or less',
    // Ajani Unrelenting (CR 111.1, 109.1): the nontoken creatures and the creatures an opponent controls.
    'each creature except for tokens you control',
    // Ugin, the Spirit Dragon (CR 105.2c): the permanents that have a color.
    "each permanent that's one or more colors",
    "each permanent with mana value 3 or less that's one or more colors",
  ],
  rejects: [
    'each nonland permanent with mana value equal to the number of counters on target creature',
    'each nonland permanent with mana value equal to',
    'each nonland permanent without a fate counter on them',
    'each creature with toughness X',
    'each creature with toughness X or more',
    "each creature that isn't an Insect, Rat, Spider, or Rat",
    "each creature that's a Rat or Squirrel",
    "each creature that isn't an Insects",
    "each creature that isn't all color",
    "each creature that isn't all colors or blue",
    "each blue creature that isn't all colors",
    'each creatures',
    'all creatures',
    'each opponent',
    'each player',
    'each other',
    'each creature that entered',
    'each creature that entered this turn or last turn',
    'each creature that entered the battlefield this turn',
    "each creature that didn't enter",
    "each creature that didn't enter this turn or last turn",
    'each creature other than',
    'each creature other than target creature',
    'each other creature other than ~',
    'each creature with toughness Y or less',
    'each creature with toughness X or more',
    'each creature with toughness X',
    'each creature except for tokens',
    'each creature except for tokens you control or',
    'each creature you control except for tokens you control',
    'each token except for tokens you control',
    'each creature except for creatures you control',
    "each creature you control that didn't attack this turn",
  ],
  parse: node<{ filter: IrFilter; other: boolean }, IrNoun>(
    ID.eachPermanent,
    map(
      satisfy(
        sequence(
          literal('each '),
          optional(
            map(literal('other '), () => true),
            false,
          ),
          withColoredClause(
            withAllColorsClause(withSubtypeClause(permanentPhrase(false, 'all'), 'hasNot')),
          ),
          // "that entered this turn" (CR 400.7): the permanents that entered the battlefield during this turn.
          optional(
            choice(
              map(literal(' that entered this turn'), () => 'any' as const),
              // Let the Galaxy Burn (CR 400.7): "each creature that didn't enter this turn", every permanent but those that entered the battlefield during this turn.
              map(
                pattern(/ that didn['’]t enter this turn(?![\p{L}\p{N}])/iu),
                () => 'not' as const,
              ),
              // The Fifth Doctor (CR 400.7, 508.1): neither declared as an attacker nor entered this turn.
              map(
                pattern(/ that didn['’]t attack or enter this turn(?![\p{L}\p{N}])/iu),
                () => 'neither' as const,
              ),
              // Shaile, Dean of Radiance (CR 400.7, 110.2): came in under the control of the ability's controller.
              map(
                literal(' that entered the battlefield under your control this turn'),
                () => 'yours' as const,
              ),
            ),
            false as const,
          ),
          // "each creature other than ~" (Massacre Girl, CR 109.1): not the source of the ability.
          optional(
            map(literal(' other than ~'), () => true),
            false,
          ),
          // "each nonland permanent with mana value equal to the number of charge counters on ~" (Blast Zone, CR 202.3, 122.1): the exact mana value is the counters of this permanent.
          optional(
            map(
              sequence(
                // The Moment (CR 202.3, 122.1): "less than or equal to" is at most the counters, "equal to" is exactly that many.
                choice(
                  map(literal(' with mana value equal to '), () => true),
                  map(literal(' with mana value less than or equal to '), () => false),
                ),
                NUMBER_OF_COUNTERS(ID.eachPermanent),
              ),
              ([exact, amount]) => ({ exact, amount }),
            ),
            null,
          ),
          // "each nonland permanent without a fate counter on it" (Oblivion Stone, CR 122.1): no counter of the kind named.
          optional(
            map(
              pattern(/ without an? ([+-]\d+\/[+-]\d+|[a-z]+) counter on it(?![\p{L}\p{N}'’])/iu),
              (m) => (m[1] ?? '').toLowerCase(),
            ),
            null,
          ),
          // "each creature your opponents control with toughness X or less" (Scourge of Fleets, CR 208.1, 107.3c): at most the X the sentence defines, which the lowering reads.
          optional(
            map(pattern(/ with toughness X or less(?![\p{L}\p{N}'’])/u), () => true),
            false,
          ),
          // Ajani Unrelenting (CR 109.1, 111.1): "each creature except for tokens you control", every creature that is not a token you control: a nontoken or one an opponent controls.
          optional(
            map(pattern(/ except for tokens you control(?![\p{L}\p{N}'’])/iu), () => true),
            false,
          ),
        ),
        ([, other, filter, , otherThanSelf, , , , exceptYourTokens]) =>
          !(other && otherThanSelf) &&
          !(
            exceptYourTokens &&
            (filter.controller !== undefined ||
              filter.token !== undefined ||
              filter.anyOf !== undefined)
          ),
      ),
      ([, other, filter, entered, otherThanSelf, limit, lacks, toughnessX, exceptYourTokens]) => ({
        filter: {
          ...(exceptYourTokens
            ? {
                anyOf: [
                  { token: false, raw: 'nontoken' },
                  { controller: 'opponent' as const, raw: 'opponent' },
                ],
              }
            : {}),
          ...(entered === 'not' || entered === 'neither'
            ? {
                ...filter,
                notEnteredThisTurn: true as const,
                ...(entered === 'neither' ? { notAttackedThisTurn: true as const } : {}),
              }
            : entered
              ? {
                  ...filter,
                  enteredThisTurn: true as const,
                  ...(entered === 'yours' ? { enteredUnderYourControl: true as const } : {}),
                }
              : filter),
          ...(lacks === null ? {} : { noCounter: lacks }),
          ...(toughnessX ? { toughnessAtMostX: true as const } : {}),
          ...(limit === null
            ? {}
            : {
                manaValueAtMostAmount: limit.amount,
                ...(limit.exact ? { manaValueExact: true as const } : {}),
              }),
        },
        other: other || otherThanSelf,
      }),
    ),
    ({ filter, other }) => bare('each', filter, { other }),
  ),
});

/**
 * `noun.plain-permanents`: "creatures you control", "nonland permanents you control": a plural
 * with no determiner, the subject of "get +1/+1 until end of turn". Which permanents it means is
 * fixed as the effect resolves (CR 611.2c), like "each". The singular and "other ..." are not read.
 */
export const NOUN_PLAIN_PERMANENTS = defineRule<IrNoun>({
  id: 'noun.plain-permanents',
  family: 'noun',
  leading: [],
  cites: ['CR 110.1 (Permanents)', 'CR 611.2c (Continuous Effects)'],
  examples: [
    'creatures you control',
    'nonland permanents you control',
    'creatures your opponents control',
    'artifact creatures you control',
  ],
  rejects: [
    'creature you control',
    'all creatures',
    'each creature',
    'other creatures you control',
    'target creatures',
  ],
  parse: node<IrFilter, IrNoun>('noun.plain-permanents', permanentPhrase(true, 'all'), (filter) =>
    bare('each', filter, { plural: true }),
  ),
});

/**
 * `noun.commander-creatures-you-own`: "commander creatures you own" (issue 345, Tavern Brawler; CR 903.3, 108.3): the creatures that are cards their owner designated as a commander and
 * that you own, whoever controls them (the engine's `commander: 'yours'`). A plural group. Not read: "you control" (`noun.plain-permanents`), the singular, "your commanders",
 * "commander creatures" with no owner, another card type.
 */
export const NOUN_COMMANDER_CREATURES_YOU_OWN = defineRule<IrNoun>({
  id: 'noun.commander-creatures-you-own',
  family: 'noun',
  leading: ['commander'],
  cites: ['CR 903.3 (Commander)', 'CR 108.3 (Owner)'],
  examples: ['commander creatures you own', 'Commander creatures you own'],
  rejects: [
    'commander creature you own',
    'commander creatures you control',
    'commander creatures',
    'commander permanents you own',
    'commander creatures your opponents own',
    'creatures you own',
  ],
  parse: node<string, IrNoun>(
    'noun.commander-creatures-you-own',
    map(pattern(/commander creatures you own(?![\p{L}\p{N}])/iu), (m) => m[0]),
    (raw) => bare('each', { types: ['creature'], commander: 'yours', raw }, { plural: true }),
  ),
});

export const NOUN_RULES = [
  // Issue 77 (Own the Day): "all creatures that attacked this turn", before `noun.all-permanents` stops at "all creatures".
  ...KLINGON_FURY_NOUN_RULES,
  // Cut Short, before `noun.target-permanent` stops at "target planeswalker".
  NOUN_ACTIVATED_PLANESWALKER_OR_TAPPED_CREATURE,
  NOUN_COMMANDER_CREATURES_YOU_OWN,
  NOUN_ANY_TARGET,
  // Stage P37 (D-180): "target player or planeswalker" and "each creature that player controls", whose first words are those of `noun.player`
  // and of `noun.each-permanent`.
  // Ghyrson Starn: "that permanent or player", before `noun.that-object` stops at "that permanent".
  NOUN_THAT_PERMANENT_OR_PLAYER,
  ...KORVOLD_EARLY_NOUN_RULES,
  // Before `noun.player`: "you and target opponent each" starts with "you", "each other player" with "each".
  ...PLAYER_NOUN_RULES,
  // D-486 (Gisa deck, group 3): "any number of target players each".
  ...GISA_G3_NOUN_RULES,
  // Stage P52 (D-210): "each player who discarded a card this way".
  ...VRASKA_EARLY_NOUN_RULES,
  // D-269: "each player ~ attacked this turn", whose first words are those of `noun.player` ("each player").
  ...DESTINY_EARLY_NOUN_RULES,
  ...PLAYERS_WHO_CONTROL_NOUN_RULES,
  // "each opponent who lost life this turn", "each opponent who was dealt combat damage by ~ this turn": first words of `noun.player` ("each opponent").
  ...PLAYERS_WHO_NOUN_RULES,
  ...PLAYERS_WITH_POISON_NOUN_RULES,
  ...PLAYERS_WITH_CARDS_IN_HAND_NOUN_RULES,
  // D-286: "each of those creatures", whose first words are those of `noun.each-permanent`.
  ...PAIR_NOUN_RULES,
  // Issue 110: "each Fungus and Saproling you control", "each non-Equipment artifact and non-Aura enchantment you control": before `noun.each-permanent`, which would stop at "and".
  ...EACH_PAIR_NOUN_RULES,
  // Explosion of Riches: "target opponent chosen at random from among your opponents", whose first words are those of `noun.player`.
  ...RANDOM_OPPONENT_NOUN_RULES,
  NOUN_PLAYER,
  // Ahoy Mateys deck, group 10 (Siren Stormtamer): "target spell or ability that targets you or a creature you control" starts like "target spell", which reads a prefix of it: tried first.
  ...AHOY_G10_NOUN_RULES,
  // Eldrazi Unbound deck, group B (Not of This World): "target spell or ability that targets a permanent you control", also starting like "target spell".
  ...UNBOUND_B_NOUN_RULES,
  // Issue 105 (Disallow): "target spell, activated ability, or triggered ability", whose first words are those of `noun.target-spell`.
  ...STACK_ABILITY_EARLY_NOUN_RULES,
  NOUN_TARGET_SPELL,
  ...SPELL_OR_CREATURE_NOUN_RULES,
  // Counter Blitz deck, group C (Endless Detour): "target spell, nonland permanent, or card in a graveyard".
  ...COUNTER_BLITZ_C_NOUN_RULES,
  // Galadriel deck, group 3 (issue 43): "up to one target spell".
  ...GALADRIEL_G3_NOUN_RULES,
  // Issue 100 (Sublime Epiphany): "target activated or triggered ability".
  ...STACK_ABILITY_NOUN_RULES,
  // Verdant Command (issue 1158): "target loyalty ability of a planeswalker".
  ...LOYALTY_ABILITY_NOUN_RULES,
  // Hylda deck, group 3 (issue 42): "any number of target tapped creatures with different controllers", before `noun.any-number-targets`, which would stop at "creatures".
  ...HYLDA_G3_NOUN_RULES,
  // Rampaging Yao Guai: "any number of target artifacts and/or enchantments with total mana value X or less", also before `noun.any-number-targets`.
  ...TOTAL_MANA_VALUE_NOUN_RULES,
  // V.A.T.S.: "any number of target creatures with equal toughness", before `noun.any-number-targets`, which would stop at "creatures".
  ...VATS_NOUN_RULES,
  // Stage P32 (D-147): "target commander" before `noun.target-permanent`, whose phrase would stop at "commander".
  ...DINOSAUR_NOUN_RULES,
  // Prismari deck, group 2 (D-656, D-657): "creatures named ~" before `noun.plain-permanents`, and "any number of targets" after `noun.any-number-targets`.
  ...PRISMARI_G2_NOUN_RULES,
  // Blame Game deck (Rite of the Raging Storm): "creatures named Lightning Rager", before `noun.plain-permanents`.
  ...CREATURES_NAMED_NOUN_RULES,
  ...HEAVENLY_B_NOUN_RULES,
  // Legate Lanius: "a tenth of the creatures they control of their choice, rounded up".
  ...FRACTION_OF_OWN_NOUN_RULES,
  // Ravenous Rotbelly: "up to three Zombies" and "that many creatures" as what a player sacrifices.
  ...SACRIFICE_COUNTED_NOUN_RULES,
  // Stage P34 (D-152): "each other opponent" and "each of up to two other targets".
  ...DRAGON_NOUN_RULES,
  // Special Move: "any other target", the second target of a bite.
  ...ANY_OTHER_TARGET_NOUN_RULES,
  // D-295: "each of one or two targets".
  ...ONE_OR_TWO_NOUN_RULES,
  // Quandrix deck: "all creature tokens", before `noun.all-permanents`, whose phrase would stop at "creature".
  ...QUANDRIX_NOUN_RULES,
  ...KORVOLD_NOUN_RULES,
  // D-270: "up to three other target creatures from the battlefield and/or creature cards from graveyards".
  ...CROSS_ZONE_NOUN_RULES,
  NOUN_TARGET_GRAVEYARD_CARD_AT_RANDOM,
  // Maestros Massacre deck, group 3 (issue 173): "target card named ~ from your graveyard".
  ...MAESTROS_G3_NOUN_RULES,
  // Froghemoth: "up to that many target cards from their graveyard", whose first words are those of the "up to that many target" of `noun.target-permanent`.
  ...THAT_MANY_GRAVEYARD_NOUN_RULES,
  NOUN_TARGET_GRAVEYARD_CARD,
  NOUN_UP_TO_GRAVEYARD_CARDS,
  NOUN_UP_TO_ONE_PERMANENT,
  NOUN_TARGET_CARDS_SINGLE_GRAVEYARD,
  NOUN_TARGET_GRAVEYARD_CARD_SHARED_ZONE,
  NOUN_TARGET_CARDS_IN_YOUR_GRAVEYARD,
  NOUN_UP_TO_N_TARGET_CARDS_IN_YOUR_GRAVEYARD_TOTAL_MANA_VALUE,
  NOUN_TARGET_CARDS_IN_GRAVEYARDS_PUT_FROM_BATTLEFIELD,
  NOUN_TARGET_CARD_IN_A_GRAVEYARD,
  NOUN_TARGET_CARD_IN_A_GRAVEYARD_THIS_TURN,
  NOUN_TARGET_CARD_IN_A_GRAVEYARD_MILLED,
  NOUN_TARGET_CARD_IN_OPPONENT_GRAVEYARD_FROM_LIBRARY,
  // Issue 89 (Animate Dead): "creature card in a graveyard" and "creature put onto the battlefield with ~", read by the enchant ability of an Aura only.
  ...AURA_GRAVEYARD_NOUN_RULES,
  // D-386 (Hashaton, group 10): "X target creature cards from your graveyard", read by `effect.return` only.
  ...HASHATON_G10_NOUN_RULES,
  // Lorehold Spirit deck, group 1 (issue 86): "any number of target cards from your graveyard", read by `effect.shuffle-cards-into-library` only.
  ...LOREHOLD_G1_NOUN_RULES,
  ...JUDITH_REANIMATE_NOUN_RULES,
  // Lorehold Spirit deck, group 2 (issue 86): "target noncreature, nonland card from your graveyard" (read by `effect.exile` only) and "target card exiled with ~" (read by
  // `effect.cast-exiled-with-self` only).
  ...LOREHOLD_G2_NOUN_RULES,
  // Mystic Intellect deck (issue 204, Runic Repetition): "target exiled card with flashback you own".
  ...EXILED_CARD_NOUN_RULES,
  ...TEN_MASTERS_NOUN_RULES,
  // Espers to Magicite (issue 97): "up to one target creature card exiled this way", read by `effect.choose-card-exiled-this-way` only.
  ...ESPERS_NOUN_RULES,
  // D-517 (Hylda deck, group 2): "those creatures" and "X target creatures".
  ...HYLDA_G2_NOUN_RULES,
  NOUN_PLAYER_GRAVEYARD,
  NOUN_ALL_GRAVEYARD_CARDS,
  NOUN_ALL_GRAVEYARDS,
  // D-521 (Hylda deck, group 2): "target creature that player controls", whose first words are those of `noun.target-permanent`.
  ...HYLDA_G2_TARGET_NOUN_RULES,
  // Bladegriff Prototype: "target nonland permanent of that player's choice that one of your opponents controls", whose first words are those of `noun.target-permanent`.
  ...CHOSEN_BY_PLAYER_NOUN_RULES,
  // Breaking of the Fellowship: "another target creature that player controls", whose first words are those of `noun.target-permanent`.
  ...SAME_CONTROLLER_TARGET_NOUN_RULES,
  // Soul Snare: "target creature that's attacking you or a planeswalker you control", whose first words are those of `noun.target-permanent`.
  ...ATTACKING_YOU_NOUN_RULES,
  // Otherworldly Escort: "target creature that dealt damage to you this turn", whose first words are those of `noun.target-permanent`.
  ...DEALT_DAMAGE_TO_YOU_NOUN_RULES,
  // Quandrix Unlimited deck, group G: "target creature token", before `noun.target-permanent`.
  ...QUANDRIX_G_TARGET_NOUN_RULES,
  // Hazel of the Rootbloom: "target token you control", before `noun.target-permanent`.
  // Ahoy Mateys deck, group 7: "target nonland permanent controlled by a player who was dealt combat damage by three or more Pirates this turn", which `noun.target-permanent` would stop in the middle of.
  ...AHOY_G7_NOUN_RULES,
  // Abzan Armor deck: "target permanent you own", which `noun.target-permanent` would stop in the middle of.
  ...ABZAN_ARMOR_NOUN_RULES,
  // Clavileño, First of the Blessed: "target attacking Vampire that isn't a Demon", which `noun.target-permanent` would stop in the middle of.
  ...TARGET_ISNT_SUBTYPE_NOUN_RULES,
  // Legions to Ashes: "target nonland permanent an opponent controls and all tokens that player controls with the same name as that permanent", which `noun.target-permanent` would stop in the middle of.
  ...SAME_NAME_TOKENS_NOUN_RULES,
  // Hosts of Mordor deck, control group (Grishnákh): "target creature ... with power less than or equal to the amassed Army's power", which `noun.target-permanent` would stop in the middle of.
  ...HOSTS_CONTROL_NOUN_RULES,
  // Radiance: "target creature and each other creature that shares a color with it", which `noun.target-permanent` would stop in the middle of.
  ...RADIANCE_NOUN_RULES,
  NOUN_TARGET_PERMANENT,
  // D-426 (Danitha group 3): "all creatures that aren't enchanted", whose first words are those of `noun.all-permanents`.
  ...DANITHA_G3_NOUN_RULES,
  ...PLANESWALKER_PARTY_NOUN_RULES,
  ...ENCHANTED_BY_YOU_NOUN_RULES,
  // Long-Lost Lances: "creatures you control that are equipped", whose first words are those of `noun.plain-permanents`.
  ...CREATURES_THAT_ARE_EQUIPPED_NOUN_RULES,
  ...TARGET_ATTACHED_TO_CREATURE_NOUN_RULES,
  // Issue 139 (Daybreak Coronet): "creature with another Aura attached to it", whose first word is that of `noun.bare-permanent`.
  ...VIRTUE_AURA_NOUN_RULES,
  // D-517 (Hylda deck, group 2): "all creatures target player controls", whose first words are those of `noun.all-permanents`.
  ...HYLDA_G2_EARLY_NOUN_RULES,
  // Limit Break deck, group 4: "all artifacts that player controls", whose first words are those of `noun.all-permanents`.
  ...LIMIT_BREAK_G4_EARLY_NOUN_RULES,
  // CR 208.1: "all creatures with power greater than target creature's power", whose first words are those of `noun.all-permanents`.
  ...POWER_ABOVE_TARGET_NOUN_RULES,
  ...ABZAN_SPELLS_NOUN_RULES,
  ...THOSE_CARDS_NOUN_RULES,
  // Selective Obliteration: "each permanent unless it's colorless or it's only the color its controller chose", whose first words are those of `noun.each-permanent`.
  ...COLOR_CHOICE_NOUN_RULES,
  ...FAE_DOMINION_NOUN_RULES,
  ...CREATIVE_ENERGY_B_NOUN_RULES,
  ...SAME_NAME_NOUN_RULES,
  ...QUANDRIX_D1_NOUN_RULES,
  NOUN_ALL_PERMANENTS,
  // Stage P68 (D-230): "each permanent you control that's a creature or Vehicle", which `noun.each-permanent` would stop at.
  ...HOFRI_NOUN_RULES,
  // Ahoy Mateys deck, group 4: "each other creature you control that's a Skeleton or Pirate" and "each creature you control but don't own", which `noun.each-permanent` would stop in the middle of.
  ...AHOY_G4_NOUN_RULES,
  // D-268: "each artifact and creature your opponents control", which `noun.each-permanent` would stop in the middle of.
  ...AJANI_NOUN_RULES,
  ...TYPE_UNION_PLURAL_NOUN_RULES,
  // Squirreled Away deck, group 4: "each Garruk you control".
  ...SQUIRRELED_G4_NOUN_RULES,
  // D-650: "each other creature that's attacking one of your opponents", which `noun.each-permanent` would stop in the middle of.
  ...EDHREC_EARLY_NOUN_RULES,
  NOUN_EACH_PERMANENT,
  // Quandrix Unlimited deck, group G: "commanders you control".
  ...QUANDRIX_G_NOUN_RULES,
  // Stage P64 and P65 (D-217, D-218): "creature tokens you control" and "creatures attacking your opponents and/or planeswalkers they control", whose first words are
  // those of `noun.plain-permanents`.
  ...EDHREC_NOUN_RULES,
  // D-369: "Zombie tokens you control", which `noun.plain-permanents` would stop in the middle of.
  ...HASHATON_GROUP_4_NOUN_RULES,
  // Before `noun.plain-permanents`, which reads the first group of "A you control and other B you control" alone.
  NOUN_SUBTYPE_UNION,
  NOUN_SELF_AND_GROUP,
  // Desert Bloom deck, group G5 (Dune Chanter): "lands you control and land cards you own that aren't on the battlefield", which `noun.plain-permanents` would stop in the middle of.
  ...DESERT_BLOOM_NOUN_RULES,
  // Miracle Worker deck (Secret Arcade): "nonland permanents you control and permanent spells you control", before `noun.plain-permanents`.
  ...PERMANENT_SPELLS_NOUN_RULES,
  // Issue 345: "other Wolves and Werewolves you control", which `noun.other-subtype-permanents` would stop in the middle of.
  NOUN_OTHER_SUBTYPE_PAIR,
  // D-468 (Gisa deck, group 2): "Skeletons and Zombies you control", which `noun.plain-permanents` would stop in the middle of.
  ...GISA_G2_NOUN_RULES,
  // Issue 347: "Treefolk and Forests you control".
  ...CREATURE_LAND_PAIR_NOUN_RULES,
  // Issue 104 (Eternal Might deck): "creatures you control that are Zombies and/or tokens", which `noun.plain-permanents` would stop in the middle of.
  ...ETERNAL_MIGHT_NOUN_RULES,
  // Deathleaper, Terror Weapon: "creatures you control that entered this turn", which `noun.plain-permanents` would stop in the middle of.
  ...ENTERED_GROUP_NOUN_RULES,
  NOUN_PLAIN_PERMANENTS,
  NOUN_IT,
  NOUN_HE,
  NOUN_EACH_OF_THEM,
  NOUN_THAT_TOKEN,
  NOUN_THE_TOKEN,
  NOUN_THE_CREATURE_THAT_ATTACKED,
  // Stage P50 (D-207): "target triggered ability or colorless spell".
  ...VRASKA_NOUN_RULES,
  // Stage P33 (D-150): "that nonland permanent card", "this card".
  ...ANGEL_NOUN_RULES,
  // D-362 (Hashaton, group 8): "the chosen cards".
  ...HASHATON_G8_NOUN_RULES,
  ...VAMPIRIC_BLOODLINE_F_NOUN_RULES,
  // Federation Fleet deck, group F: "any number of target players' graveyards".
  ...FEDERATION_F_NOUN_RULES,
  // D-392 (Hashaton, group 9): "that source's controller".
  ...HASHATON_G9_NOUN_RULES,
  NOUN_ITS_CONTROLLER_OR_THAT_PLAYER,
  NOUN_ITS_CONTROLLER,
  NOUN_TARGET_SPELLS_CONTROLLER,
  // Oft-Nabbed Goat: "its owner draws that many cards".
  NOUN_ITS_OWNER,
  NOUN_SELF_OWNER,
  // Xantcha, Sleeper Agent: "~'s controller loses 2 life".
  NOUN_SELF_CONTROLLER,
  // Issue 279 (Curse of the Swine): "for each creature exiled this way, its controller".
  NOUN_EACH_EXILED_CONTROLLER,
  // Terastodon: "for each permanent put into a graveyard this way, its controller".
  NOUN_EACH_GRAVEYARDED_CONTROLLER,
  NOUN_EACH_DESTROYED_CREATURE_CONTROLLER,
  NOUN_TARGET_NAMED,
  NOUN_ATTACKED_BY_IT,
  ...SUBJECT_NOUN_RULES,
  ...CHOOSE_NOUN_RULES,
  NOUN_LIBRARY_CARD_LIST,
  ...LIBRARY_NOUN_RULES,
  // Finale of Devastation: "a creature card with mana value X or less" in a search.
  NOUN_LIBRARY_CARD_MANA_VALUE_X,
  NOUN_LIBRARY_CARD_MANA_VALUE_N,
  // Trinket Mage, Ranger-Captain of Eos: "a creature card with mana value 2 or less" in a search.
  NOUN_LIBRARY_CARD_MANA_VALUE_BOUND,
  NOUN_LIBRARY_CARD_PT_BOUND,
  // Urza's Saga: "an artifact card with mana cost {0} or {1}" in a search.
  NOUN_LIBRARY_CARD_MANA_COST,
  // Bag of Tricks: "a creature card with mana value equal to the result" in a reveal.
  NOUN_LIBRARY_CARD_MANA_VALUE_RESULT,
  // Reality Scramble: "a card that shares a card type with that permanent" in a reveal.
  NOUN_LIBRARY_CARD_SHARES_TYPE_WITH_THAT_PERMANENT,
  NOUN_LIBRARY_CARD_MANA_VALUE_BELOW_POWER,
];

export const NOUN_IDS = ID;
