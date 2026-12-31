/**
 * Effect rules: one instruction of a spell or ability, as IR clauses (CR 608.2 resolving
 * spells and abilities). Each rule reads one verb phrase; sentences and joins are structure and
 * live in ../../sentence.ts. A rule may yield several clauses when one phrase is several
 * instructions ("Target player draws two cards and loses 2 life" is two clauses, one subject).
 *
 * Ids lose the S1 `spell.` prefix (D-062) because the same verbs serve spells and the bodies of
 * abilities (proposal 3.2).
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
import type { IrArg, IrCost, IrNoun, IrNounList, IrZoneSpec, Span } from '../../ir/types';
import { FOR_EACH_TAIL, scaled } from '../amount/scaled';
import { EXCEPT_FOR_SUBTYPES } from '../noun/subtype-clause';
import { defineRule, family, spanned } from '../registry';
import { makeNoun } from '../trigger/subjects';
import { ABOLETH_EFFECT_RULES } from './aboleth';
import { ABZAN_SPELLS_EFFECT_RULES } from './abzan-spells';
import { ADAPT_EFFECT_RULES } from './adapt';
import { ADD_MANA_COMBINATION_EFFECT_RULES } from './add-mana-combination';
import { ADD_MANA_GREATEST_POWER_EFFECT_RULES } from './add-mana-greatest-power';
import { ADD_MANA_POWER_EFFECT_RULES } from './add-mana-power';
import { ADD_MANA_SACRIFICED_VALUE_EFFECT_RULES } from './add-mana-sacrificed-value';
import { ADDITIONAL_LAND_EFFECT_RULES } from './additional-land';
import { ADVOKIST_EFFECT_RULES } from './advokist';
import { AHOY_G1B_EFFECT_RULES } from './ahoy-g1b';
import { AHOY_G2_EFFECT_RULES } from './ahoy-g2';
import { AHOY_G3_EFFECT_RULES } from './ahoy-g3';
import { AHOY_G7_EFFECT_RULES } from './ahoy-g7';
import { AHOY_G8_EFFECT_RULES } from './ahoy-g8';
import { AHOY_G10_EFFECT_RULES } from './ahoy-g10';
import { AIRBEND_EFFECT_RULES } from './airbend';
import { ALEXANDER_EFFECT_RULES } from './alexander';
import { ALL_CREATURE_TYPES_RULES } from './all-creature-types';
import { ANGEL_EFFECT_RULES, UNTIL_SOURCE_LEAVES } from './angels';
import { ANIMATE_FOR_GOOD_EFFECT_RULES } from './animate-for-good';
import { ANIMATE_LAND_EFFECT_RULES } from './animate-land';
import { ANIMATE_LANDS_EFFECT_RULES } from './animate-lands';
import { ANOTHER_TOKEN_PER_PLAYER_EFFECT_RULES } from './another-token-per-player';
import { ARCANUM_EFFECT_RULES } from './arcanum';
import { ARDEN_EFFECT_RULES, EFFECT_RETURN_OR_TOP_IF_WON } from './arden';
import { ARTIFACT_EFFECT_RULES } from './artifacts';
import { ARVINOX_EFFECT_RULES } from './arvinox';
import { ASSIMILATE_EFFECT_RULES } from './assimilate';
import { ATTACH_RULES } from './attach';
import { ATTACH_ANY_NUMBER_RULES } from './attach-any-number';
import { ATTACHED_CARDS_RULES } from './attached-cards';
import { AURA_GRAVEYARD_EFFECT_RULES } from './aura-graveyard';
import { AURA_PER_TOKEN_EFFECT_RULES } from './aura-per-token';
import { AVENGERS_STATICS_EFFECT_RULES } from './avengers-statics';
import { AVENGERS_TRIGGERS_EFFECT_RULES } from './avengers-triggers';
import { BARD_MISC_EFFECT_RULES } from './bard-misc';
import { BECOME_COPY_WITH_THIS_ABILITY_EFFECT_RULES } from './become-copy-with-this-ability';
import { BECOMES_RULES } from './becomes';
import { BECOMES_COPY_EXCEPT_TYPES_EFFECT_RULES } from './becomes-copy-except-types';
import { BECOMES_COPY_EXILED_EFFECT_RULES } from './becomes-copy-exiled';
import { BECOMES_COPY_GRAVEYARD_EFFECT_RULES } from './becomes-copy-graveyard';
import { BECOMES_LEGENDARY_CREATURE_EFFECT_RULES } from './becomes-legendary-creature';
import { BECOMES_NAMED_CREATURE_EFFECT_RULES } from './becomes-named-creature';
import { BECOMES_PERMANENTLY_EFFECT_RULES } from './becomes-permanently';
import { BERSERKER_EFFECT_RULES } from './berserker';
import { BITE_RULES, DAMAGE_AMOUNT } from './bite';
import { BLACK_GATE_EFFECT_RULES } from './black-gate';
import { BLIGHT_EFFECT_RULES } from './blight';
import { BLOCK_LIMIT_EFFECT_RULES } from './block-limits';
import { BOLSTER_EFFECT_RULES } from './bolster';
import { BOTTOM_GRAVEYARD_EFFECT_RULES } from './bottom-graveyard';
import { BRAINSTEALER_G9_EFFECT_RULES } from './brainstealer-g9';
import { BRUNA_EFFECT_RULES } from './bruna';
import { CANT_GAIN_LIFE_EFFECT_RULES } from './cant-gain-life';
import { CARD_NAMES_EFFECT_RULES } from './card-names';
import { CASE_EFFECT_RULES } from './case-solved';
import { CAST_AMONG_EXILED_EFFECT_RULES } from './cast-among-exiled';
import { CAST_COMMANDER_FREE_EFFECT_RULES } from './cast-commander-free';
import { CAST_DISCARDED_RULES } from './cast-discarded';
import { CAST_ELSEWHERE_EFFECT_RULES } from './cast-elsewhere';
import { CAST_FREE_BOUNDED_EFFECT_RULES } from './cast-free-bounded';
import { CAST_FREE_HAND_VALUE_EFFECT_RULES } from './cast-free-hand-value';
import { EFFECT_CAST_HAND_OR_GRAVEYARD_FOR_LIFE } from './cast-hand-graveyard-life';
import { CAST_MASKED_EFFECT_RULES } from './cast-masked';
import { CAST_MILLED_EFFECT_RULES } from './cast-milled';
import { EFFECT_CAST_A_SPELL_FROM_YOUR_GRAVEYARD } from './cast-spell-from-your-graveyard';
import { EFFECT_CAST_SPELL_FROM_THAT_PLAYERS_GRAVEYARD_ANY_COLOR } from './cast-spell-that-players-graveyard';
import { CATS_DOGS_G5_EFFECT_RULES } from './cats-dogs-g5';
import { EFFECT_CHANGE_TARGET } from './change-target';
import { CHANGE_TEXT_EFFECT_RULES } from './change-text';
import { CHOOSE_A_PLAYER_EFFECT_RULES } from './choose-a-player';
import { CHOOSE_COPY_PAY_EFFECT_RULES } from './choose-copy-pay';
import { CHOOSE_CREATURE_AND_OPPONENT_EFFECT_RULES } from './choose-creature-and-opponent';
import { CHOOSE_LAND_SEARCH_SAME_NAME_EFFECT_RULES } from './choose-land-search-same-name';
import { CHOOSE_NEW_TARGETS_EFFECT_RULES } from './choose-new-targets';
import { CHOOSE_ONE_OF_THEM_EFFECT_RULES } from './choose-one-of-them';
import { CHOOSE_OPPONENT_EFFECT_RULES } from './choose-opponent';
import { CHOOSE_OPPONENT_LIBRARY_CARD_EFFECT_RULES } from './choose-opponent-library-card';
import { CHOOSE_PER_OPPONENT_EFFECT_RULES } from './choose-per-opponent';
import { CHOOSE_PER_OPPONENT_COPY_EFFECT_RULES } from './choose-per-opponent-copy';
import { CHOOSE_PER_OPPONENT_DAMAGE_EFFECT_RULES } from './choose-per-opponent-damage';
import { CHOSEN_COLOR_MANA_EFFECT_RULES } from './chosen-color-mana';
import { CHOSEN_COLOR_SHIELD_EFFECT_RULES } from './chosen-color-shield';
import { CLASH_DEFENDING_EFFECT_RULES } from './clash-defending';
import { CLOAK_EFFECT_RULES } from './cloak';
import { COIN_COUNT_EFFECT_RULES } from './coin-counts';
import { COLOR_COUNTERS_EFFECT_RULES } from './color-counters';
import { COLORS_AMONG_MANA_EFFECT_RULES } from './colors-among-mana';
import { COMBAT_PARTNERS_RULES } from './combat-partners';
import { COMBAT_RULE_EFFECT_RULES } from './combat-rules';
import { COMMAND_ZONE_EFFECT_RULES } from './command-zone';
import { CHOOSE_ATTACKED_EFFECT_RULES, CONTROL_EFFECT_RULES } from './control';
import { CONTROLLER_DAMAGE_EFFECT_RULES } from './controller-damage';
import { CONTROLLER_LOOK_EXILE_EFFECT_RULES } from './controller-look-exile';
import { CONTROLLERS_MAY_EXILE_EFFECT_RULES } from './controllers-may-exile';
import {
  EFFECT_CONVOKERS_COUNTER,
  EFFECT_DAMAGE_OPPONENTS_AND_BATTLES,
  EFFECT_EXILE_ALL_BUT_CONVOKER_TYPES,
} from './convoke';
import { COPIES_BLOCKING_ATTACKERS_EFFECT_RULES } from './copies-blocking-attackers';
import { COPY_ABILITY_ARTIFACT_EFFECT_RULES } from './copy-ability-artifact';
import { COPY_ABILITY_COLORLESS_EFFECT_RULES } from './copy-ability-colorless';
import { COPY_ABILITY_LEGENDARY_EFFECT_RULES } from './copy-ability-legendary';
import { COPY_CAST_PAYING_EFFECT_RULES } from './copy-cast-paying';
import { COPY_CHOSEN_TOKEN_EFFECT_RULES } from './copy-chosen-token';
import { COPY_EACH_CHOSEN_EFFECT_RULES } from './copy-each-chosen';
import { COPY_EACH_OTHER_TARGET_EFFECT_RULES } from './copy-each-other-target';
import { COPY_ONE_OF_THEM_EFFECT_RULES } from './copy-one-of-them';
import { EFFECT_COPY_SPELL } from './copy-spell';
import { COPY_SPELL_TWICE_EFFECT_RULES } from './copy-spell-twice';
import { COSIMA_F2_EFFECT_RULES } from './cosima-f2';
import { COUNCIL_EFFECT_RULES } from './council';
import { COUNCIL_VOTES_EFFECT_RULES } from './council-votes';
import { COUNTER_BLITZ_C_EFFECT_RULES } from './counter-blitz-c';
import { COUNTER_BLITZ_E_EFFECT_RULES } from './counter-blitz-e';
import { COUNTER_BLITZ_G_EFFECT_RULES } from './counter-blitz-g';
import { COUNTER_CHOICE_RULES } from './counter-choice';
import { COUNTER_EXILE_CAST_WHILE_EXILED_EFFECT_RULES } from './counter-exile-cast-while-exiled';
import { COUNTER_GROUP_A_EFFECT_RULES } from './counter-group-a';
import { COUNTER_INTELLIGENCE_G2_EFFECT_RULES } from './counter-intelligence-g2';
import { COUNTER_INTELLIGENCE_G3_EFFECT_RULES } from './counter-intelligence-g3';
import { COUNTER_KIND_CHOICE_EFFECT_RULES } from './counter-kind-choice';
import { COUNTER_KINDS_EFFECT_RULES } from './counter-kinds';
import { COUNTER_TRIGGER_EFFECT_RULES } from './counter-trigger';
import { COUNTER_YOUR_CHOICE_EFFECT_RULES } from './counter-your-choice';
import { EFFECT_COUNTERED_SOURCE_LOSES_ABILITIES } from './countered-source';
import { COUNTER_RULES } from './counters';
import { COUNTERS_END_STEP_EFFECT_RULES } from './counters-end-step';
import { EFFECT_ADD_COUNTERS_GROUPS_OTHER_AND_SELF } from './counters-two-groups';
import { CREATURES_SHARE_KEYWORDS_EFFECT_RULES } from './creatures-share-keywords';
import { CROSS_ZONE_EFFECT_RULES } from './cross-zone';
import { CYBERMAN_EFFECT_RULES } from './cyberman';
import { DACK_EFFECT_RULES } from './dack';
import { DAMAGE_BACK_TO_SELF_EFFECT_RULES } from './damage-back-to-self';
import { DAMAGE_BATCH_EFFECT_RULES } from './damage-batch';
import { DAMAGE_BY_COLOR_EFFECT_RULES } from './damage-by-color';
import { DAMAGE_COUNT_OF_PLAYER_EFFECT_RULES } from './damage-count-of-player';
import { DAMAGE_DISCARDED_VALUE_EFFECT_RULES } from './damage-discarded-value';
import { DAMAGE_HAND_EFFECT_RULES } from './damage-hand';
import { DAMAGE_IT_COUNT_EFFECT_RULES } from './damage-it-count';
import { DAMAGE_MULTIPLIER_EFFECT_RULES } from './damage-multiplier';
import { DAMAGE_RANDOM_OPPONENT_EFFECT_RULES } from './damage-random-opponent';
import { DAMAGE_SELF_INSTEAD_EFFECT_RULES } from './damage-self-instead';
import { DAMAGE_THEIR_CREATURES_EFFECT_RULES } from './damage-their-creatures';
import { DAMAGE_UNPREVENTABLE_EFFECT_RULES } from './damage-unpreventable';
import { DANITHA_G1B_EFFECT_RULES } from './danitha-g1b';
import { DANITHA_G2_EFFECT_RULES } from './danitha-g2';
import { DANITHA_G4_EFFECT_RULES } from './danitha-g4';
import { DAWNBREAK_EFFECT_RULES } from './dawnbreak';
import { DEATH_TOLL_B_EFFECT_RULES } from './death-toll-b';
import { DEATH_TOLL_C_EFFECT_RULES } from './death-toll-c';
import { DEATH_TOLL_WINTER_EFFECT_RULES } from './death-toll-winter';
import { DEFENDER_RAD_ON_CAST_EFFECT_RULES } from './defender-rad-on-cast';
import { DEFENDING_EXILES_EFFECT_RULES } from './defending-exiles';
import { DELAYED_RULES } from './delayed';
import { DELAYED_INTO_HAND_EFFECT_RULES } from './delayed-into-hand';
import { EFFECT_ROLL_FOR_COPY_TOKEN } from './delina';
import { DESTROY_AT_END_OF_COMBAT_EFFECT_RULES } from './destroy-at-end-of-combat';
import { DESTROY_COUNTERED_SOURCE_EFFECT_RULES } from './destroy-countered-source';
import { DICE_TABLE_EFFECT_RULES } from './dice-table';
import { DIFFERENT_POWERS_EFFECT_RULES } from './different-powers';
import { DINOSAUR_EFFECT_RULES } from './dinosaurs';
import { DISCARD_UNLESS_SACRIFICE_EFFECT_RULES } from './discard-unless-sacrifice';
import { DISTRIBUTE_AMONG_EFFECT_RULES } from './distribute-among';
import { DISTRIBUTE_AMONG_COMMANDERS_EFFECT_RULES } from './distribute-among-commanders';
import { DIVIDED_INSTEAD_EFFECT_RULES } from './divided-instead';
import { DO_ALL_ABOVE_EFFECT_RULES } from './do-all-above';
import { EFFECT_DO_THE_SAME_FOR } from './do-the-same-for';
import { DOD_STATICS_EFFECT_RULES } from './dod-statics';
import { DRACONIC_D_EFFECT_RULES } from './draconic-d';
import { DRAGON_EFFECT_RULES } from './dragons';
import { DRAGON_LIBRARY_EFFECT_RULES } from './dragons-more';
import { DRAW_COMMANDER_CASTS_EFFECT_RULES } from './draw-commander-casts';
import { DRAW_GAP_TO_MOST_EFFECT_RULES } from './draw-gap-to-most';
import { DURNAN_EFFECT_RULES } from './durnan';
import { EACH_LIBRARY_EFFECT_RULES } from './each-library';
import { EACH_OF_THOSE_DEALS_BACK_EFFECT_RULES } from './each-of-those-deals-back';
import { EACH_OPPONENT_CHOOSES_GAIN_CONTROL_RULES } from './each-opponent-chooses-gain-control';
import { EACH_PLAYER_CHOOSES_RULES } from './each-player-chooses';
import { EACH_PLAYER_CHOOSES_EXILE_RULES } from './each-player-chooses-exile';
import { EACH_RETURNS_EFFECT_RULES } from './each-returns';
import { EACH_SIDE_TARGET_EFFECT_RULES } from './each-side-targets';
import { EARTHBEND_RULES } from './earthbend';
import { EERIE_ULTIMATUM_EFFECT_RULES } from './eerie-ultimatum';
import { ELDRAZI_INCURSION_A_EFFECT_RULES } from './eldrazi-incursion-a';
import { ELDRAZI_INCURSION_D_EFFECT_RULES } from './eldrazi-incursion-d';
import { ELDRAZI_INCURSION_G_EFFECT_RULES } from './eldrazi-incursion-g';
import { ELVEN_COUNCIL_EFFECT_RULES } from './elven-council';
import { ELVEN_COUNCIL_REVEAL_EFFECT_RULES } from './elven-council-reveal';
import { EMET_SELCH_EFFECT_RULES } from './emet-selch';
import { ENCHANT_ONLY_RIDER_EFFECT_RULES } from './enchant-only-rider';
import { ENCHANTED_PLAYER_EFFECT_RULES } from './enchanted-player';
import { END_COMBAT_PHASE_EFFECT_RULES } from './end-combat-phase';
import { ENDURE_EFFECT_RULES } from './endure';
import { ENDURING_EFFECT_RULES } from './enduring';
import { ENDURING_SAGAS_EFFECT_RULES } from './enduring-sagas';
import { ENTERS_WITH_ADDITIONAL_EFFECT_RULES } from './enters-with-additional';
import { ENTROPIC_EFFECT_RULES } from './entropic';
import { ESPERS_EFFECT_RULES } from './espers';
import { ETERNAL_BARGAIN_B_EFFECT_RULES } from './eternal-bargain-b';
import { EVASIVE_C_EFFECT_RULES } from './evasive-c';
import { EXCESS_TREASURE_EFFECT_RULES } from './excess-treasure';
import { EXCHANGE_HAND_LIBRARY_EFFECT_RULES } from './exchange-hand-library';
import { EXCHANGE_SPELL_EFFECT_RULES } from './exchange-spell';
import { EFFECT_EXILE_ALL_AND_GRAVEYARDS } from './exile-all-graveyards';
import { EXILE_CARD_WITH_COUNTER_EFFECT_RULES } from './exile-card-with-counter';
import { EXILE_COUNTERS_EFFECT_RULES } from './exile-counters';
import { EXILE_FACE_DOWN_PLAY_WHILE_REMAINS_RULES } from './exile-face-down-play-while-remains';
import { EXILE_GROUP_SEARCH_THAT_MANY_EFFECT_RULES } from './exile-group-search-that-many';
import { EXILE_INSTEAD_THIS_TURN_RULES } from './exile-instead-this-turn';
import { EXILE_MANIFEST_PILE_EFFECT_RULES } from './exile-manifest-pile';
import { EXILE_ONE_PER_CARD_TYPE_EFFECT_RULES } from './exile-one-per-card-type';
import { EXILE_OWN_CREATURE_EFFECT_RULES } from './exile-own-creature';
import { EXILE_OWNER_CAST_EFFECT_RULES } from './exile-owner-cast';
import { EXILE_PILE_SHUFFLE_EFFECT_RULES } from './exile-pile-shuffle';
import { EXILE_SPELL_RULES } from './exile-spell';
import { EXILE_TOP_INSTEAD_EFFECT_RULES } from './exile-top-instead';
import { EXILE_TOP_UNTIL_ANOTHER_EFFECT_RULES } from './exile-top-until-another';
import { EXILE_TOP_X_CAST_EFFECT_RULES, EXILE_UNTIL_CAST_EFFECT_RULES } from './exile-until-cast';
import { EXILE_UNTIL_PUT_REST_BOTTOM_EFFECT_RULES } from './exile-until-put-rest-bottom';
import { EXILE_UNTIL_TARGET_RULES } from './exile-until-target';
import { EXILECAST1_EFFECT_RULES } from './exilecast1';
import { EXILED_WITH_EFFECT_RULES } from './exiled-with';
import { EXILEPLAY_EFFECT_RULES } from './exileplay';
import { EXPAND_SPHERE_EFFECT_RULES } from './expand-sphere';
import { EXTRA_END_STEP_EFFECT_RULES } from './extra-end-step';
import { EXTRA_TURN_EFFECT_RULES } from './extra-turns';
import { F144_EFFECT_RULES, F144_FIRST_EFFECT_RULES } from './f144';
import { FAE_DOMINION_EFFECT_RULES } from './fae-dominion';
import { FAMILY_MATTERS_C_EFFECT_RULES } from './family-matters-c';
import { FEATHER_G1_EFFECT_RULES } from './feather-g1';
import { FEATHER_G2_EFFECT_RULES } from './feather-g2';
import { FEATHER_G3_EFFECT_RULES } from './feather-g3';
import { FEDERATION_D_EFFECT_RULES } from './federation-d';
import { FEDERATION_F_EFFECT_RULES } from './federation-f';
import { FINALE_EFFECT_RULES } from './finale';
import { FLAMESHAPE_EFFECT_RULES } from './flameshape';
import { FLASH_PERMISSION_EFFECT_RULES } from './flash-permission';
import { FLEET_E_EFFECT_RULES } from './fleet-e';
import { FLICKER_RULES } from './flicker';
import { EFFECT_FLICKER_END_STEP_CREATURE_COUNTER } from './flicker-counter';
import { FLICKERFORM_EFFECT_RULES } from './flickerform';
import { FLINT_RIDER_EFFECT_RULES } from './flint-riders';
import { FLORIAN_EFFECT_RULES } from './florian';
import { FOOD_D_EFFECT_RULES } from './food-d';
import { FOR_EACH_CANT_EFFECT_RULES } from './for-each-cant';
import { FORETELL_EXILE_EFFECT_RULES } from './foretell-exile';
import { FRIEND_OR_FOE_EFFECT_RULES } from './friend-or-foe';
import { EFFECT_CHOOSE_COLOR_GAIN_PROTECTION, GAIN_RULES } from './gain';
import { GAIN_ABILITY_TRAILING_EFFECT_RULES } from './gain-ability-trailing';
import { GAIN_CANT_BE_BLOCKED_HASTE_EFFECT_RULES } from './gain-cant-be-blocked-haste';
import { GAIN_KEYWORD_ABILITY_EFFECT_RULES } from './gain-keyword-ability';
import { GAIN_KEYWORD_CHOICE_EFFECT_RULES } from './gain-keyword-choice';
import { GAIN_LIFE_AND_DRAW_EFFECT_RULES } from './gain-life-and-draw';
import { GAIN_NEXT_TURN_EFFECT_RULES } from './gain-next-turn';
import { GALADRIEL_G1_EFFECT_RULES } from './galadriel-g1';
import { GALADRIEL_G2_EFFECT_RULES } from './galadriel-g2';
import { GALADRIEL_G3_EFFECT_RULES } from './galadriel-g3';
import { GIDEON_EFFECT_RULES } from './gideon';
import { GISA_G3_EFFECT_RULES } from './gisa-g3';
import { GISA_G4_EFFECT_RULES } from './gisa-g4';
import { GISA_G5_EFFECT_RULES } from './gisa-g5';
import { GOAD_EFFECT_RULES } from './goad';
import { GOAD_DRACONIC_EFFECT_RULES, GOAD_FIRST_EFFECT_RULES } from './goad-draconic';
import { GRAND_LARCENY_B_EFFECT_RULES } from './grand-larceny-b';
import { GRAND_LARCENY_C_EFFECT_RULES } from './grand-larceny-c';
import { GRANT_PERMANENTLY_EFFECT_RULES } from './grant-permanently';
import { GRANTED_STATIC_EFFECT_RULES } from './granted-static';
import { GRAVECAST_EFFECT_RULES } from './gravecast';
import { GRAVEYARD_CAST_EFFECT_RULES } from './graveyard-cast';
import { GRAVEYARD_CHOICE_RULES } from './graveyard-choice';
import { GRAVEYARD_COPY_EFFECT_RULES } from './graveyard-copy';
import { EFFECT_RETURN_GREATEST_POWER_CARD_TO_HAND } from './graveyard-greatest';
import { GRAVEYARD_TOP_EFFECT_RULES } from './graveyard-top';
import { GRAVEYARDS_EXILE_COPY_RANDOM_EFFECT_RULES } from './graveyards-exile-copy-random';
import { EFFECT_EXILE_SELF_THEN_RETURN } from './great-work';
import { GRELL_EFFECT_RULES } from './grell';
import { GRILKA_EFFECT_RULES } from './grilka';
import { GROUP_BASE_PT_RULES } from './group-base-pt';
import { GROUP_BASE_PT_SOURCE_RULES } from './group-base-pt-source';
import { GROUP_BECOMES_COPY_EFFECT_RULES } from './group-becomes-copy';
import { GROUP_LOSES_ABILITIES_EFFECT_RULES } from './group-loses-abilities';
import { GUESS_HAND_CARD_EFFECT_RULES } from './guess-hand-card';
import { GYCAST_EFFECT_RULES } from './gycast';
import { HALDIR_EFFECT_RULES } from './haldir';
import { HAND_BOTTOM_ANY_EFFECT_RULES } from './hand-bottom-any';
import { HARNESS_EFFECT_RULES } from './harness';
import { HASHATON_G5_EFFECT_RULES } from './hashaton-g5';
import { HASHATON_G7_EFFECT_RULES } from './hashaton-g7';
import { HASHATON_G8_EFFECT_RULES } from './hashaton-g8';
import { HASHATON_G9_EFFECT_RULES } from './hashaton-g9';
import { HASHATON_GROUP_4_EFFECT_RULES } from './hashaton-group-4';
import { HATE_MIRAGE_EFFECT_RULES } from './hate-mirage';
import { HAVE_DAMAGE_EFFECT_RULES } from './have-damage';
import { HAVE_GROUP_BECOMES_RULES } from './have-group-becomes';
import { HAVE_PUMP_OTHERS_EFFECT_RULES } from './have-pump-others';
import { HEAVENLY_B_EFFECT_RULES } from './heavenly-b';
import { HELD_BY_COUNTER_EFFECT_RULES } from './held-by-counter';
import { HEXPROOF_LOSS_EFFECT_RULES } from './hexproof-loss';
import { EFFECT_EXILE_CARD_THEN_COUNTER, HOFRI_EFFECT_RULES } from './hofri';
import { HYLDA_G1_EFFECT_RULES } from './hylda-g1';
import { HYLDA_G2_EFFECT_RULES } from './hylda-g2';
import { HYLDA_G3_EFFECT_RULES } from './hylda-g3';
import { IMPULSE_EXILE_EFFECT_RULES } from './impulse-exile';
import { INCUBATE_EFFECT_RULES } from './incubate';
import { EFFECT_EACH_OTHER_NONTOKEN_BECOMES_COPY } from './infinite-reflection';
import { IRMA_EFFECT_RULES } from './irma';
import { IT_HAS_EQUIPMENT_RULES } from './it-has-equipment';
import { IXHEL_EFFECT_RULES } from './ixhel';
import { JESKAI_CASTFREE_EFFECT_RULES } from './jeskai-castfree';
import { JESKAI_FLASHBACK_EFFECT_RULES } from './jeskai-flashback';
import { JOIN_FORCES_EFFECT_RULES } from './join-forces';
import { JUDITH_MANA_EFFECT_RULES } from './judith-mana';
import { JUDITH_REANIMATE_EFFECT_RULES } from './judith-reanimate';
import { KAMIZ_EFFECT_RULES } from './kamiz';
import { KEEP_DESTROY_REST_EFFECT_RULES } from './keep-destroy-rest';
import { KEEPS_UP_TO_EFFECT_RULES } from './keeps-up-to';
import { KEFKA_EFFECT_RULES } from './kefka';
import { KENRITH_EFFECT_RULES } from './kenrith';
import { KEYWORD_COUNTERS_GRAVEYARD_EFFECT_RULES } from './keyword-counters-graveyard';
import { KICK_TARGETS_DAMAGE_EFFECT_RULES } from './kick-targets-damage';
import { KIMAHRI_EFFECT_RULES } from './kimahri';
import { KORVOLD_EFFECT_RULES } from './korvold';
import { LAND_CREATURE_ABILITY_EFFECT_RULES } from './land-creature-ability';
import { LAND_CREATURE_COLORED_KEYWORDS_EFFECT_RULES } from './land-creature-colored-keywords';
import { LAND_CREATURE_COLORLESS_EFFECT_RULES } from './land-creature-colorless';
import { LAND_CREATURE_KEYWORDS_EFFECT_RULES } from './land-creature-keywords';
import { LAND_CREATURE_UNBLOCKABLE_EFFECT_RULES } from './land-creature-unblockable';
import { LANDING_PARTY_EFFECT_RULES } from './landing-party';
import { LANDING_PARTY_D_EFFECT_RULES } from './landing-party-d';
import { LAZAV_EFFECT_RULES } from './lazav';
import { LEAD_BASE_PT_EFFECT_RULES } from './lead-base-pt';
import { LEAD_BASE_PT_GAINS_EFFECT_RULES } from './lead-base-pt-gains';
import { LEAD_GAIN_NEXT_TURN_EFFECT_RULES } from './lead-gain-next-turn';
import { LEAD_PUMP_GRANT_ABILITY_RULES } from './lead-pump-grant-ability-all';
import { LEAD_SELF_BASE_PT_RULES } from './lead-self-base-pt';
import { LEARN_EFFECT_RULES } from './learn';
import { LEAVES_RETURN_THIS_CARD_EFFECT_RULES } from './leaves-return-this-card';
import { LEGENDS_LEGACY_EFFECT_RULES } from './legends-legacy';
import { LIBRARY_RULES } from './library';
import { LIBRARY_ALL_BUT_BOTTOM_EFFECT_RULES } from './library-all-but-bottom';
import { LIBRARY_TOP_EFFECT_RULES } from './library-top';
import { LIFE_TOTAL_LOCK_RULES } from './life-total-lock';
import { LIMIT_BREAK_G1_EFFECT_RULES } from './limit-break-g1';
import { LOCKE_EFFECT_RULES } from './locke';
import { LOOK_ELSE_EFFECT_RULES } from './look-else';
import { LOOK_PUT_BACK_EFFECT_RULES } from './look-put-back';
import { LOOK_TOP_X_CAST_FREE_EFFECT_RULES } from './look-top-x-cast-free';
import { LOREHOLD_G1_EFFECT_RULES } from './lorehold-g1';
import { LOREHOLD_G2_EFFECT_RULES } from './lorehold-g2';
import { LOSE_KEYWORDS_EFFECT_RULES } from './lose-keywords';
import { MAESTROS_G3_EFFECT_RULES } from './maestros-g3';
import {
  EFFECT_ADD_ADDITIONAL_MANA,
  EFFECT_ADD_MANA,
  EFFECT_CHOOSE_COLOR,
  EFFECT_CHOOSE_CREATURE_TYPE,
  EFFECT_CONTROLLER_ADDS_ADDITIONAL_MANA,
} from './mana';
import { MANA_CHOSEN_PLAYER_EFFECT_RULES } from './mana-chosen-player';
import { MANA_NOT_GENERIC_EFFECT_RULES } from './mana-not-generic';
import { MANA_THAT_PLAYER_EFFECT_RULES } from './mana-that-player';
import { MANIFEST_COUNTERS_EFFECT_RULES } from './manifest-counters';
import { MANIFEST_DREAD_EFFECT_RULES } from './manifest-dread';
import { MARDU_SURGE_EFFECT_RULES } from './mardu-surge';
import { MAY_BECOME_CREATURE_EFFECT_RULES } from './may-become-creature';
import { MAY_PAY_ELSE_EFFECT_RULES } from './may-pay-else';
import { MAY_PLAY_ANY_TYPE_EFFECT_RULES } from './may-play-any-type';
import { MAY_PLAY_THIS_WAY_FREE_EFFECT_RULES } from './may-play-this-way-free';
import { MELD_EFFECT_RULES } from './meld';
import { MEREN_2_EFFECT_RULES } from './meren-2';
import { MIND_SEIZE_B_EFFECT_RULES } from './mind-seize-b';
import { MINDLEECHER_EFFECT_RULES } from './mindleecher';
import { MISC1_EFFECT_RULES } from './misc1';
import { MISHRA_E2_EFFECT_RULES } from './mishra-e2';
import { MNEMONIC_DELUGE_EFFECT_RULES } from './mnemonic-deluge';
import { MOVE_COUNTERS_EFFECT_RULES } from './move-counters';
import { MOVE_COUNTERS_ONTO_THAT_EFFECT_RULES } from './move-counters-onto-that';
import { NEXT_COMBAT_DAMAGE_EFFECT_RULES } from './next-combat-damage';
import { NEXT_SPELL_EFFECT_RULES } from './next-spell';
import { NILS_EFFECT_RULES } from './nils';
import { NIV_EFFECT_RULES } from './niv';
import { NIV_GROUP_2B_B_EFFECT_RULES } from './niv-group-2b-b';
import { NIV_GROUP_3_A_EFFECT_RULES } from './niv-group-3-a';
import { NIV_GROUP_3_C_EFFECT_RULES } from './niv-group-3-c';
import { OATH_REVEAL_EFFECT_RULES } from './oath-reveal';
import { OBSCURA_G2_EFFECT_RULES, OBSCURA_G2_LATE_EFFECT_RULES } from './obscura-g2';
import { OBSCURA_G3_EFFECT_RULES } from './obscura-g3';
import { OMENKEEL_EFFECT_RULES } from './omenkeel';
import { OPEN_HOSTILITY_A_EFFECT_RULES } from './open-hostility-a';
import { OPEN_HOSTILITY_B_EFFECT_RULES } from './open-hostility-b';
import {
  type Clauses,
  DAMAGE_RECIPIENTS,
  GRAVEYARD_OPERANDS,
  operands,
  type Restriction,
  SELF_OR_PERMANENT_OPERANDS,
  single,
  UNDER_CONTROL,
} from './operands';
import { OPPONENT_GRAVEYARD_CAST_EFFECT_RULES } from './opponent-graveyard-cast';
import { OPPONENT_REVEALS_PUT_EFFECT_RULES } from './opponent-reveals-put';
import { OPPONENTS_MAY_DRAW_EFFECT_RULES } from './opponents-may-draw';
import { OWN_GRAVEYARD_CAST_EFFECT_RULES } from './own-graveyard-cast';
import { OWNER_LIBRARY_EFFECT_RULES } from './owner-library';
import { OWNER_SHUFFLE_EXILE_EFFECT_RULES } from './owner-shuffle-exile';
import { PARLEY_EFFECT_RULES } from './parley';
import { PARTY_EFFECT_RULES } from './party';
import { PARTY_TIME_LIBRARY_EFFECT_RULES } from './party-time-library';
import { EFFECT_PAY } from './pay';
import { PAY_COUNT_OR_CANT_ATTACK_EFFECT_RULES } from './pay-count-or-cant-attack';
import { EFFECT_PAY_ENERGY_ANY } from './pay-energy-any';
import { PAY_HAND_OR_CANT_ATTACK_EFFECT_RULES } from './pay-hand-or-cant-attack';
import { PAY_IF_ATTACHED_EFFECT_RULES } from './pay-if-attached';
import { PAY_OR_CANT_ATTACK_EFFECT_RULES } from './pay-or-cant-attack';
import { PAY_OR_TOP_EFFECT_RULES } from './pay-or-top';
import { PAY_X_PLUS_EFFECT_RULES } from './pay-x-plus';
import { PAY_X_REFLEXIVE_EFFECT_RULES } from './pay-x-reflexive';
import { PEACE_OFFERING_EFFECT_RULES } from './peace-offering';
import { PEACE_OFFERING_FISHER_EFFECT_RULES } from './peace-offering-fisher';
import { PHASE_OUT_SOME_EFFECT_RULES } from './phase-out-some';
import { PILES_EFFECT_RULES } from './piles';
import { PLANECHASE_EFFECT_RULES } from './planechase';
import { PLANESWALKER_EFFECT_RULES } from './planeswalker';
import { PLANESWALKER_PARTY_EFFECT_RULES } from './planeswalker-party';
import {
  EFFECT_DISCARD,
  EFFECT_DISCARD_HAND,
  EFFECT_DRAW,
  EFFECT_ENERGY,
  EFFECT_LIFE,
  EFFECT_MANIFEST,
  EFFECT_MILL,
  EFFECT_PLAYER,
  EFFECT_PLAYER_LOCK,
  EFFECT_PLAYER_PROTECTION,
  EFFECT_RAD,
  EFFECT_SHUFFLE,
} from './player';
import { PLAYER_CHOICES_EFFECT_RULES } from './player-choices';
import { PLAYER_CHOOSES_ATTACKER_EFFECT_RULES } from './player-chooses-attacker';
import { PLAYER_HALF_EFFECT_RULES } from './player-half';
import { PLAYER_MANA_ABILITY_EFFECT_RULES } from './player-mana-ability';
import { PLAYER_PROTECTION_COLOR_EFFECT_RULES } from './player-protection-color';
import { PLAYER_PUTS_GRAVEYARD_CARD_EFFECT_RULES } from './player-puts-graveyard-card';
import { PLAYER_THREE_TOKENS_EFFECT_RULES } from './player-three-tokens';
import { PLAYERS_PUT_FROM_HAND_EFFECT_RULES } from './players-put-from-hand';
import { PLOTTED_EFFECT_RULES } from './plotted';
import { POPULATE_EFFECT_RULES } from './populate';
import { POWER_HUNGRY_EFFECT_RULES } from './power-hungry';
import { PREPARE_EFFECT_RULES } from './prepare';
import { PREVENT_RULES } from './prevent';
import { PREVENT_CHOSEN_COLOR_EFFECT_RULES } from './prevent-chosen-color';
import { PRIMORDIAL_EFFECT_RULES } from './primordial';
import { PRISMARI_G1_EFFECT_RULES } from './prismari-g1';
import { PRISMARI_G2_EFFECT_RULES } from './prismari-g2';
import { PRISMARI_G3_EFFECT_RULES } from './prismari-g3';
import { PRODUCED_TYPE_MANA_EFFECT_RULES } from './produced-type-mana';
import { PROTECTION_FROM_PLAYER_EFFECT_RULES } from './protection-from-player';
import { PROTOTYPE_PORTAL_EFFECT_RULES } from './prototype-portal';
import { PUMP_RULES } from './pump';
import { PUMP_TARGETS_EFFECT_RULES } from './pump-targets';
import { PUMP_THOSE_EFFECT_RULES } from './pump-those';
import { PUMP_UNBLOCKABLE_EFFECT_RULES } from './pump-unblockable';
import { PUT_RULES } from './put';
import { PUT_ALL_LINKED_EXILED_EFFECT_RULES } from './put-all-linked-exiled';
import { PUT_ANY_GRAVEYARD_RULES } from './put-any-graveyard';
import { PUT_END_STEP_EFFECT_RULES } from './put-end-step';
import { PUT_FROM_AMONG_EXILED_EFFECT_RULES } from './put-from-among-exiled';
import { PUT_MILLED_EFFECT_RULES } from './put-milled';
import { PUT_THAT_CARD_EFFECT_RULES } from './put-that-card';
import { QUANDRIX_EFFECT_RULES } from './quandrix';
import { QUANDRIX_D1_EFFECT_RULES } from './quandrix-d1';
import { QUANDRIX_E_EFFECT_RULES } from './quandrix-e';
import { QUANDRIX_G_EFFECT_RULES } from './quandrix-g';
import { QUICK_DRAW_EFFECT_RULES, QUICK_DRAW_FIRST_EFFECT_RULES } from './quick-draw';
import { RAMP_LANDS_EFFECT_RULES } from './ramp-lands';
import { RANDOM_NUMBER_MILL_CAST_EFFECT_RULES } from './random-number-mill-cast';
import { RANDOM_OPPONENT_DAMAGE_RULE, RANDOM_OPPONENT_EFFECT_RULES } from './random-opponent';
import { RANDOM_OPPONENT_GRAVEYARD_EFFECT_RULES } from './random-opponent-graveyard';
import { RANDOM_PILES_EFFECT_RULES } from './random-piles';
import { RANDOM_TAKEOVER_EFFECT_RULES } from './random-takeover';
import { RECRUIT_EFFECT_RULES } from './recruit';
import { RECURSION_EFFECT_RULES } from './recursion';
import { REDISTRIBUTE_LIFE_EFFECT_RULES } from './redistribute-life';
import { REGENERATE_RULES } from './regenerate';
import { REMOVE_ALL_OF_THEM_EFFECT_RULES } from './remove-all-of-them';
import { EFFECT_DRAWS_REPEATED_BY_OPPONENT } from './repeat-by-opponent';
import { REPEAT_UNLESS_EFFECT_RULES } from './repeat-unless';
import { RESTRICT_RULES } from './restrict';
import { RETARGET_ROLL_EFFECT_RULES } from './retarget-roll';
import { RETARGET_SPELL_OR_ABILITY_EFFECT_RULES } from './retarget-spell-or-ability';
import { RETURN_AS_AURA_EARLY_EFFECT_RULES } from './return-as-aura';
import { RETURN_AS_CREATURES_EFFECT_RULES } from './return-as-creatures-if-x';
import { RETURN_CONTROL_EFFECT_RULES } from './return-control';
import { RETURN_DIFFERENT_MANA_VALUES_EFFECT_RULES } from './return-different-mana-values';
import { RETURN_FEWER_COUNTERS_EFFECT_RULES } from './return-fewer-counters';
import { RETURN_IT_SELF_ATTACKING_EFFECT_RULES } from './return-it-self-attacking';
import { RETURN_IT_SELF_GRAVEYARD_EFFECT_RULES } from './return-it-self-graveyard';
import { RETURN_ONE_OF_THEM_EFFECT_RULES } from './return-one-of-them';
import { EFFECT_RETURN_SHARING_PERMANENT_TYPE } from './return-sharing-type';
import { EFFECT_RETURN_THAT_MANY_SACRIFICED } from './return-that-many';
import { RETURN_THEN_CHOSEN_PUT_EFFECT_RULES } from './return-then-chosen-put';
import { RETURN_TOTAL_MANA_VALUE_EFFECT_RULES } from './return-total-mana-value';
import { EFFECT_CHOOSE_TARGETS_RETURN_WITH_COUNTER_ARTIFACTS } from './return-total-mana-value-artifacts';
import { RETURN_TYPED_EXILED_WITH_SELF_EFFECT_RULES } from './return-typed-exiled-with-self';
import { RETURNED_LAND_EFFECT_RULES } from './returned-land';
import { REVEAL_CHOOSE_KEYWORD_CARDS_EFFECT_RULES } from './reveal-choose-keyword-cards';
import { REVEAL_CHOSEN_TYPE_EFFECT_RULES } from './reveal-chosen-type';
import { REVEAL_COMPARE_EFFECT_RULES } from './reveal-compare';
import { REVEAL_FROM_HAND_EFFECT_RULES } from './reveal-from-hand';
import { EFFECT_REVEAL_HAND_CHOOSE_DISCARD } from './reveal-hand-discard';
import { REVEAL_LIBRARY_TOP_EFFECT_RULES } from './reveal-library-top';
import { REVEAL_NUMBER_SACRIFICED_EFFECT_RULES } from './reveal-number-sacrificed';
import { REVEAL_PAY_LIFE_EFFECT_RULES } from './reveal-pay-life';
import { REVEAL_PUT_FROM_AMONG_EFFECT_RULES } from './reveal-put-from-among';
import { REVEAL_TAKE_EFFECT_RULES } from './reveal-take';
import { REVEAL_THAT_MANY_EFFECT_RULES } from './reveal-that-many';
import { REVEAL_TOP_DUEL_EFFECT_RULES } from './reveal-top-duel';
import { REVEAL_TOP_MAY_PUT_EFFECT_RULES } from './reveal-top-may-put';
import { REVEAL_UNTIL_ATTACH_EFFECT_RULES } from './reveal-until-attach';
import { REVEAL_UNTIL_CAST_EFFECT_RULES } from './reveal-until-cast';
import { REVEAL_UNTIL_OTHER_EFFECT_RULES } from './reveal-until-other';
import { REVEAL_UNTIL_SHUFFLE_EFFECT_RULES } from './reveal-until-shuffle';
import { REVEAL_X_CARDS_EFFECT_RULES } from './reveal-x-cards';
import { REVERSE_TURN_ORDER_EFFECT_RULES } from './reverse-turn-order';
import { REVIVAL_TRANCE_EFFECT_RULES } from './revival-trance';
import { RIDERS_B_EFFECT_RULES } from './riders-b';
import { RING_EFFECT_RULES } from './ring';
import { ROLL_DICE_COUNT_EFFECT_RULES } from './roll-dice-count';
import { ROLL_DIE_PER_TREASURE_MANA_EFFECT_RULES } from './roll-die-per-treasure-mana';
import { SACRIFICE_RULES } from './sacrifice';
import { SAHEELI_GIFTED_EFFECT_RULES } from './saheeli-gifted';
import { SAME_COUNTERS_EFFECT_RULES } from './same-counters';
import { SCYTHE_SPECTER_EFFECT_RULES } from './scythe-specter';
import { SEARCH_RULES } from './search';
import { SEARCH_BARGAIN_CAST_EFFECT_RULES } from './search-bargain-cast';
import { SEARCH_CONTROLLED_RULES } from './search-controlled';
import { SEARCH_INSTEAD_EFFECT_RULES } from './search-instead';
import { SEARCH_INSTEAD_EVIDENCE_EFFECT_RULES } from './search-instead-evidence';
import { SEARCH_KICKED_EFFECT_RULES } from './search-kicked';
import { SEARCH_OPPONENT_LIBRARY_EFFECT_RULES } from './search-opponent-library';
import { SEARCH_PAIR_RULES } from './search-pair';
import { SEARCH_PUT_BOTH_EFFECT_RULES } from './search-put-both';
import { SEARCH_REPEAT_EFFECT_RULES } from './search-repeat';
import { EFFECT_SEARCH_EXILE_SET_PT } from './search-set-pt';
import { SEARCH_TOP_RULES } from './search-top';
import { EFFECT_DESTROY_ALL_OF_CHOSEN_KIND } from './season';
import { SECRET_CHOICES_EFFECT_RULES } from './secret-choices';
import { EFFECT_SECRET_NUMBER_GUESS } from './secret-number-guess';
import { SECRET_NUMBERS_EFFECT_RULES } from './secret-numbers';
import { SECRET_PLAYER_EFFECT_RULES } from './secret-player';
import { SECRET_VOTES_EFFECT_RULES } from './secret-votes';
import { SEEK_OUT_EFFECT_RULES } from './seek-out';
import { SEIZE_CONTROL_EFFECT_RULES } from './seize-control';
import { SELF_BASE_PT_EFFECT_RULES } from './self-base-pt';
import { SELF_GAINS_KEYWORDS_EFFECT_RULES } from './self-gains-keywords-if-control';
import { SHARE_KEYWORDS_EFFECT_RULES } from './share-keywords';
import { SHELL_GAME_EFFECT_RULES } from './shell-game';
import { SHREDDER_EFFECT_RULES } from './shredder';
import { SHUFFLE_THEN_EXILE_TOP_EFFECT_RULES } from './shuffle-then-exile-top';
import { SLIVER_D_EFFECT_RULES } from './sliver-d';
import { SONG_FREYALISE_EFFECT_RULES } from './song-freyalise';
import { SPELL_GAINS_EFFECT_RULES } from './spell-gains';
import { SPELLS_CANT_BE_COUNTERED_THIS_TURN_EFFECT_RULES } from './spells-cant-be-countered-this-turn';
import { SPELLTWINE_EFFECT_RULES } from './spelltwine';
import { SPEND_QUALITIES_EFFECT_RULES } from './spend-qualities';
import { SQUIRRELED_G4_EFFECT_RULES } from './squirreled-g4';
import { STACK_SPELLS_D_EFFECT_RULES } from './stack-spells-d';
import { STARRIX_EFFECT_RULES } from './starrix';
import { SUSPECT_EFFECT_RULES } from './suspect';
import { SUSPEND_GRANT_EFFECT_RULES } from './suspend-grant';
import { TAP_FOR_EACH_OPPONENT_EFFECT_RULES } from './tap-for-each-opponent';
import { TEN_MASTERS_EFFECT_RULES } from './ten-masters';
import { TEN_MOM_EFFECT_RULES } from './ten-mom';
import { EFFECT_THAT_LAND_GAINS_BASIC_TYPE } from './that-land-gains-type';
import { THAT_MUCH_MANA_EFFECT_RULES } from './that-much-mana';
import { THAT_SPELL_EFFECT_RULES } from './that-spell';
import { THE_TOKEN_EFFECT_RULES } from './the-token';
import { THEIR_NEXT_SPELL_EFFECT_RULES } from './their-next-spell';
import { THEN_MAY_RETURN_EFFECT_RULES } from './then-may-return';
import { THRONE_EFFECT_RULES } from './throne';
import { TIME_EFFECT_RULES } from './time';
import { TIMED_FLASH_COUNTERS_EFFECT_RULES } from './timed-flash-counters';
import { TIMEY_EFFECT_RULES } from './timey';
import { TOKEN_EFFECT_RULES } from './token';
import { TOKEN_CONTROL_EFFECT_RULES } from './token-control';
import { TOKEN_INSTEAD_WITH_TREASURE_EFFECT_RULES } from './token-instead-with-treasure';
import { TOKEN_YOUR_CHOICE_EFFECT_RULES } from './token-your-choice';
import { TOP1500_G6_EFFECT_RULES } from './top1500-g6';
import { TRANSFORM_RULES } from './transform';
import { TRICKY_TERRAIN_MISC_EFFECT_RULES } from './tricky-terrain-misc';
import { TROYAN_G4_EFFECT_RULES } from './troyan-g4';
import { TURF_WAR_EFFECT_RULES } from './turf-war';
import { TURN_CONTROL_EFFECT_RULES } from './turn-control';
import { TURN_MANA_TRIGGER_EFFECT_RULES } from './turn-mana-trigger';
import { TYPE_SHARERS_EFFECT_RULES } from './type-sharers';
import { UNBOUND_B_EFFECT_RULES } from './unbound-b';
import { UNBOUND_I_EFFECT_RULES } from './unbound-i';
import { UNDEAD_UNLEASHED_D_EFFECT_RULES } from './undead-unleashed-d';
import { UNDEAD_UNLEASHED_E_EFFECT_RULES } from './undead-unleashed-e';
import { UNDEAD_UNLEASHED_F_EFFECT_RULES } from './undead-unleashed-f';
import { UNTIL_EOT_COMBAT_TRIGGER_EFFECT_RULES } from './until-eot-combat-trigger';
import { UNTIL_NEXT_TURN_TRIGGER_EFFECT_RULES } from './until-next-turn-trigger';
import { UP_TO_THAT_MANY_EFFECT_RULES } from './up-to-that-many';
import { UPGRADES_SORCERIES_EFFECT_RULES } from './upgrades-sorceries';
import { VALIGARMANDA_EFFECT_RULES } from './valigarmanda';
import { VALKI_EFFECT_RULES } from './valki';
import { VAMPIRIC_BLOODLINE_F_EFFECT_RULES } from './vampiric-bloodline-f';
import { VATS_EFFECT_RULES } from './vats';
import { VAULT_112_EFFECT_RULES } from './vault-112';
import { VEHICLE_ANIMATE_EFFECT_RULES } from './vehicle-animate';
import { VELOCI_B_EFFECT_RULES } from './veloci-b';
import { EFFECT_VENTURE } from './venture';
import { EFFECT_VILLAINOUS_CHOICE } from './villainous';
import { VOTE_EFFECT_RULES } from './vote';
import { VOTE_CREATURE_OR_DRAW_EFFECT_RULES } from './vote-creature-or-draw';
import { VOTE_PERMANENTS_EFFECT_RULES } from './vote-permanents';
import { VRASKA_EFFECT_RULES } from './vraska';
import { WHILE_COUNTER_PT_RULES } from './while-counter-pt';
import { WILD_RICOCHET_EFFECT_RULES } from './wild-ricochet';
import { WILDFIRE_DEVILS_EFFECT_RULES } from './wildfire-devils';
import { WIN_GAME_EFFECT_RULES } from './win-game';
import { WITHERBLOOM_A_EFFECT_RULES } from './witherbloom-a';
import { WITHERBLOOM_C_EARLY_EFFECT_RULES, WITHERBLOOM_C_EFFECT_RULES } from './witherbloom-c';
import { X_AT_MOST_EFFECT_RULES } from './x-at-most';
import { XANDERS_PACT_EFFECT_RULES } from './xanders-pact';
import { YAWGMOTH_TURN_RULES } from './yawgmoth-turn';
import { YOU_MAY_HAVE_EFFECT_RULES } from './you-may-have';

/** What "tap" and "untap" act on: a permanent, `~`, or "it" (stage P15). */
const TAP_OPERANDS = [
  // Issue 77 (Own the Day, CR 508.1): "untap all creatures that attacked this turn", before the plain "all creatures".
  'noun.all-attacked-this-turn',
  ...SELF_OR_PERMANENT_OPERANDS,
  'noun.it',
  // Stage P31 (D-140): "tap enchanted creature" (the permanent the Aura is attached to).
  'noun.attached-permanent',
  // Stage P36 (D-178): "Then if you control four or more lands, untap that land." (the permanent an earlier instruction named).
  'noun.that-object',
  // D-521 (Hylda deck, group 2): "tap target creature that player controls".
  'noun.target-permanent-of-that-player',
  // D-517 (Hylda deck, group 2): "tap all creatures target player controls".
  'noun.all-permanents-of-target-player',
  // Intellectual Offering (CR 608.2d): "untap all nonland permanents that player controls", the player chosen before it.
  'noun.all-permanents-of-that-player',
] as const;

/** `effect.damage`: "~ deals 3 damage to any target" (CR 120.2: damage to an object or a player). */
export const EFFECT_DAMAGE = defineRule<Clauses>({
  id: 'effect.damage',
  family: 'effect',
  leading: ['~'],
  cites: ['CR 120.2 (Damage)', 'CR 115.4 (Targets)'],
  examples: [
    '~ deals 3 damage to any target',
    '~ deals three damage to target creature',
    '~ deals 2 damage to each opponent',
    '~ deals X damage to each creature you don’t control',
    '~ deals 2 damage to each creature and each player',
    '~ deals 2 damage to target creature or planeswalker',
    '~ deals 1 damage to any target for each time ~ was kicked',
    '~ deals 1 damage to each opponent for each time it was kicked',
    '~ deals 1 damage to each opponent for each creature you control',
    '~ deals 2 damage to any target for each time ~ was kicked',
    '~ deals damage equal to the greatest power among creatures you control to any target',
    '~ deals damage equal to the number of creatures you control to each opponent',
    // Stage P35 (D-176, CR 109.4): the controller of an object an earlier instruction named.
    '~ deals 2 damage to that permanent’s controller',
    '~ deals 2 damage to its controller',
    // Embrose, Dean of Shadow (CR 608.2c): the creature an earlier clause named.
    '~ deals 2 damage to that creature',
    // Rowan Kenrith: the creatures of a player the ability targets.
    '~ deals 3 damage to each tapped creature target player controls',
    // Fear of Burning Alive: the creatures of the player of the event of the trigger.
    '~ deals 2 damage to target creature that player controls',
  ],
  rejects: [
    '~ deals 2 damage to target creature and planeswalker',
    '~ deals 2 damage to that permanent’s controllers',
    '~ deals 2 damage to that player’s controller',
    '~ deals 2 damage to target creature’s controller',
    '~ deals X damage to any target for each time ~ was kicked',
    '~ deals 1 damage to any target for each time',
    '~ deals damage to target creature equal to its power',
    '~ deals a damage to any target',
  ],
  parse: single(
    'effect.damage',
    // "for each time it was kicked" (stage P17, CR 702.33c) and, since stage P28, every count of "for each" replaces
    // the "1", and a number above one multiplies it (an X, which would multiply two unknowns, is not read).
    satisfy(
      sequence(
        literal('~ deals '),
        DAMAGE_AMOUNT,
        literal(' to '),
        operands(DAMAGE_RECIPIENTS, 'effect.damage'),
        optional(FOR_EACH_TAIL, null),
      ),
      ([, amount, , , each]) => each === null || scaled(amount, each) !== null,
    ),
    ([, amount, , to, each]) => ({
      verb: 'dealDamage',
      args: { amount: each === null ? amount : (scaled(amount, each) ?? amount), to },
    }),
  ),
});

/**
 * `effect.damage-itself`: "~ deals 1 damage to itself" (CR 120.2, 120.3; Stuffy Doll): the permanent with the ability is the source and the recipient of the damage, the engine's
 * `dealDamage` to `this`. Not read: an amount that is not a number or X ("equal to its power" is `dealDamageToSelf`'s), another recipient with it ("to itself and you"), "it deals".
 */
export const EFFECT_DAMAGE_ITSELF = defineRule<Clauses>({
  id: 'effect.damage-itself',
  family: 'effect',
  leading: ['~'],
  cites: ['CR 120.2 (Damage)', 'CR 120.3 (Damage)'],
  examples: [
    '~ deals 1 damage to itself',
    '~ deals 2 damage to itself',
    '~ deals X damage to itself',
  ],
  rejects: [
    '~ deals 1 damage to itself and you',
    '~ deals damage to itself',
    '~ deals a damage to itself',
    '~ deals 1 damage to himself',
    '~ deals 1 damage to itselfs',
  ],
  parse: single(
    'effect.damage-itself',
    sequence(
      literal('~ deals '),
      DAMAGE_AMOUNT,
      literal(' to '),
      spanned(pattern(/itself(?![\p{L}\p{N}])/iu)),
    ),
    ([, amount, , itself]): { verb: string; args: Record<string, IrArg> } => ({
      verb: 'dealDamage',
      args: {
        amount,
        to: {
          kind: 'noun',
          det: 'self',
          filter: { raw: 'itself' },
          upTo: false,
          plural: false,
          other: false,
          span: itself.span,
          rule: 'effect.damage-itself',
        },
      },
    }),
  ),
});

/**
 * `effect.damage-them`: "~ deals 2 damage to them" (Davriel, Rogue Shadowmage: "if that player has one or fewer cards in hand, ~ deals 2 damage to them"; CR 120.2, CR 102.1: the singular
 * "they" of the Oracle text, for the player the text has just named). "Them" is left to the binding pass as "they" is: the last player the text names, unless a plural group of objects
 * was named after it (then it is no player and the lowering refuses it). The engine's `dealDamage` to that player. Not read: an amount that is not a number or X, "them" with another
 * recipient, "it deals".
 */
export const EFFECT_DAMAGE_THEM = defineRule<Clauses>({
  id: 'effect.damage-them',
  family: 'effect',
  leading: ['~'],
  cites: ['CR 120.2 (Damage)', 'CR 102.1 (Players)'],
  examples: ['~ deals 2 damage to them', '~ deals X damage to them'],
  rejects: [
    '~ deals 2 damage to them and you',
    '~ deals damage to them',
    '~ deals 2 damage to themselves',
    '~ deals a damage to them',
    '~ deals 2 damage to each of them',
  ],
  parse: single(
    'effect.damage-them',
    sequence(
      literal('~ deals '),
      DAMAGE_AMOUNT,
      literal(' to '),
      spanned(pattern(/them(?![\p{L}\p{N}'’])/iu)),
    ),
    ([, amount, , them]): { verb: string; args: Record<string, IrArg> } => ({
      verb: 'dealDamage',
      args: {
        amount,
        to: {
          kind: 'noun',
          det: 'anaphor',
          filter: { raw: 'them' },
          upTo: false,
          plural: false,
          other: false,
          span: them.span,
          rule: 'effect.damage-them',
        },
      },
    }),
  ),
});

/**
 * `effect.damage-count`: "~ deals damage to target player equal to the number of creatures on the
 * battlefield" (CR 120.2: damage to an object or a player; CR 608.2c: the instruction counts as it
 * runs, D-095). One recipient that is a target or "you": a mass recipient ("each creature") or
 * several targets would count again for each, and the engine's amount is counted once per damage
 * instruction. The amount is a count of objects; "equal to its power" and the other references are
 * `effect.damage`'s neighbours and stay unread here.
 */
export const EFFECT_DAMAGE_COUNT = defineRule<Clauses>({
  id: 'effect.damage-count',
  family: 'effect',
  leading: ['~'],
  cites: ['CR 120.2 (Damage)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    '~ deals damage to target player equal to the number of creatures on the battlefield',
    '~ deals damage to any target equal to the number of cards in your hand',
    '~ deals damage to target creature equal to the number of lands you control',
    '~ deals damage to you equal to the number of creatures you control',
    // Stage P52 (D-210): the total mana value of the cards a mill before it milled.
    '~ deals damage to target opponent equal to the total mana value of those cards',
    '~ deals damage to that player equal to the total mana value of those cards',
    // Price of Knowledge (CR 402.1): each recipient's own hand.
    '~ deals damage to that player equal to the number of cards in that player’s hand',
    // Runeflare Trap: the hand of the one player a target names.
    "~ deals damage to target player equal to the number of cards in that player's hand",
    // Lorehold Spirit deck, group 2 (issue 86, Fateful Tempest): every opponent, for the total mana value of the cards a mill before it milled (one number, counted once).
    '~ deals damage to each opponent equal to the total mana value of cards milled this way',
    '~ deals damage to each opponent equal to the total mana value of those cards',
    // Audacious Reshapers (CR 701.20a): the cards a reveal-until before it revealed.
    '~ deals damage to you equal to the number of cards revealed this way',
    // Refuse (CR 115.1, 109.4, 202.3): the controller of a target spell, for that spell's mana value.
    "~ deals damage to target spell's controller equal to that spell's mana value",
    // River Song: its own power, to "that player".
    '~ deals damage to that player equal to its power',
    // Call Forth the Tempest.
    "~ deals damage to each creature your opponents control equal to the total mana value of other spells you've cast this turn",
  ],
  rejects: [
    '~ deals damage to that creature equal to the total mana value of those cards',
    '~ deals damage to each player equal to the number of cards in that player’s hand',
    '~ deals damage to target creature equal to the number of cards in that player’s hand',
    '~ deals damage to target player equal to the number of cards in your hand plus 1',
    '~ deals damage to target player equal to the total mana value of the cards',
    '~ deals damage to target player equal to the number of creatures',
    '~ deals damage to each creature equal to the number of lands you control',
    '~ deals damage to each opponent equal to the number of lands you control',
    '~ deals damage to each player equal to the total mana value of those cards',
    '~ deals damage to each opponent equal to the number of cards revealed this way',
    '~ deals damage to each creature equal to the total mana value of those cards',
    '~ deals damage to two target creatures equal to the number of lands you control',
    '~ deals damage to target creature equal to its power',
    '~ deals damage to target player',
    '~ deals 2 damage to target player equal to the number of creatures you control',
    '~ deals X damage to target player equal to the number of creatures you control',
    'it deals damage to target player equal to the number of creatures you control',
    "~ deals damage to target spell's controller equal to the number of creatures you control",
    "~ deals damage to target spell's controller equal to that creature's mana value",
    "~ deals damage to target creature equal to that spell's mana value",
  ],
  parse: single(
    'effect.damage-count',
    satisfy(
      sequence(
        literal('~ deals damage to '),
        satisfy(
          family<IrNoun>('noun', { only: DAMAGE_RECIPIENTS }),
          (noun) =>
            // Stage P52 (D-210): "that player", the one a sentence before it asked (the binding pass makes it that target).
            (noun.det === 'target' ||
              noun.det === 'you' ||
              // Refuse (CR 115.1, 109.4, 202.3): "target spell's controller", read only with that spell's mana value (below).
              noun.rule === 'noun.target-spells-controller' ||
              // Lorehold group 2: "each opponent" is one number for every opponent, read only with the milled value (a count would be counted again for each, below).
              noun.det === 'eachOpponent' ||
              // Call Forth the Tempest: "each creature your opponents control", for one number that does not depend on the recipient (below).
              noun.det === 'each' ||
              (noun.det === 'anaphor' && noun.rule === 'noun.that-player')) &&
            noun.count === undefined,
        ),
        literal(' '),
        choice(
          map(spanned(literal('equal to its power')), ({ span }) => ({
            kind: 'powerOf' as const,
            of: makeNoun('effect.damage-count', span, 'self', { raw: '~' }),
            span,
          })),
          // Falkenrath Exterminator (CR 122.1, 608.2h): "equal to the number of +1/+1 counters on ~": the counters of that kind on this permanent, and nothing else `equal to` reads.
          satisfy(
            family<IrArg>('amount', { only: ['amount.equal-to'] }),
            (a) => a.kind === 'countersOn' && a.of.det === 'self' && a.counter !== undefined,
          ),
          // Call Forth the Tempest (CR 202.3, 601.2i): the total mana value of the spells cast this turn is one number whoever is dealt the damage.
          satisfy(
            family<IrArg>('amount', { only: ['amount.equal-to'] }),
            (a) => a.kind === 'totalManaValueCast',
          ),
          family<IrArg>('amount', {
            only: [
              'amount.number-of',
              'amount.milled-value-this-way',
              // Audacious Reshapers (CR 701.20a): the cards a reveal-until before it revealed.
              'amount.cards-revealed-this-way',
              // Refuse (CR 202.3, 608.2h): "equal to that spell's mana value", the target spell whose controller is dealt the damage.
              'amount.mana-value-of',
              // Price of Knowledge (CR 402.1): the hand of "that player" the damage is dealt to.
              'amount.cards-in-hand-of-that-player',
            ],
          }),
        ),
      ),
      ([, to, , amount]) =>
        // Runeflare Trap (CR 402.1, 115.1): "target player equal to the number of cards in that player's hand": the one player the damage is dealt to is the player of the hand.
        (amount.kind !== 'cardsInHandOfAffected' ||
          to.rule === 'noun.that-player' ||
          (to.rule === 'noun.player' && to.det === 'target')) &&
        (amount.kind !== 'powerOf' || to.rule === 'noun.that-player') &&
        (to.det !== 'each' || amount.kind === 'totalManaValueCast') &&
        (to.det !== 'eachOpponent' ||
          amount.kind === 'totalManaValueCast' ||
          (amount.kind === 'thisWay' && amount.what === 'milledValue')) &&
        // The mana value is that of the target spell of "target spell's controller", and only that recipient reads it.
        (to.rule === 'noun.target-spells-controller') ===
          (amount.kind === 'manaValueOf' &&
            amount.of.det === 'anaphor' &&
            amount.of.filter.raw === 'that spell'),
    ),
    ([, to, , amount]) => ({ verb: 'dealDamage', args: { amount, to } }),
  ),
});

/**
 * `effect.damage-it`: "it deals 4 damage", the ellipsis of "If ~ was kicked, it deals 4 damage
 * instead.": the spell deals a different amount to what the sentence before it dealt damage to.
 * It names no recipient, so it means something only as the "instead" of a damage sentence, and
 * the lowering of such a sentence is the only one that reads it (CR 614.1a: "instead" replaces an
 * event). Anywhere else "it" has nothing to mean and the clause is reported as not runnable.
 */
export const EFFECT_DAMAGE_IT = defineRule<Clauses>({
  id: 'effect.damage-it',
  family: 'effect',
  leading: ['it'],
  cites: ['CR 120.2 (Damage)', 'CR 614.1a (Replacement Effects)'],
  examples: ['it deals 4 damage', 'it deals three damage', 'It deals 2 damage'],
  rejects: [
    'it deals damage',
    'it deals X damage',
    'it deals 4 damage to target creature',
    '~ deals 4 damage',
    'it deals 4',
  ],
  parse: single(
    'effect.damage-it',
    sequence(
      literal('it deals '),
      family<IrArg>('amount', { only: ['amount.number'] }),
      literal(' damage'),
    ),
    ([, amount]) => ({ verb: 'dealDamage', args: { amount } }),
  ),
});

/**
 * `effect.damage-by-it`: "it deals 1 damage to you", "it deals 2 damage to any target": the
 * permanent the ability is on deals the damage (CR 120.2, 113.7a: "it" is the source, and the
 * source is what deals it). Only where the binding pass reads "it" as `~` itself (a trigger about
 * `~` that happens while it is on the battlefield) does it lower: damage from a target or from a
 * permanent that is gone needs a source the engine's damage does not name. Tried before
 * `effect.damage-it`, which reads the bare "it deals 4 damage" of an "instead" sentence.
 */
export const EFFECT_DAMAGE_BY_IT = defineRule<Clauses>({
  id: 'effect.damage-by-it',
  family: 'effect',
  leading: ['it', 'he', 'she', 'that', 'this', 'the', 'enchanted', 'equipped'],
  cites: ['CR 120.2 (Damage)', 'CR 113.7a (Abilities)', 'CR 115.4 (Targets)'],
  examples: [
    'it deals 1 damage to you',
    'it deals 2 damage to any target',
    'It deals 1 damage to target opponent',
    'it deals 3 damage to each opponent',
    'it deals 2 damage to target creature or planeswalker',
    'it deals damage equal to its power to any target',
    // Batroc the Leaper (CR 109.1): a creature the text names by a person's pronoun deals the damage.
    'he deals damage equal to his power to any target',
    'it deals X damage to any target',
    'it deals damage equal to the number of Dragons you control to any target',
    // Grave Danger (issue 159, Lotleth Giant): the count after "for each" multiplies the quantity (CR 608.2c).
    'it deals 1 damage to target opponent for each creature card in your graveyard',
    'it deals 2 damage to each opponent for each creature you control',
    // The creature the trigger is about, said by name (Flayer of the Hatebound).
    'that creature deals damage equal to its power to any target',
    'that permanent deals 2 damage to each opponent',
    // Kozilek's Return (CR 113.6b, 113.7a): the card of an ability that works from the graveyard, after the ability exiled it.
    'this card deals 5 damage to each creature',
    // Widespread Brutality (CR 701.47a, 120.3): the Army the amass before it chose deals the damage.
    'the Army you amassed deals damage equal to its power to each non-Army creature',
  ],
  rejects: [
    'that creatures deals 1 damage to you',
    'that player deals 1 damage to you',
    'it deals X damage to target opponent for each creature you control',
    'it deals 1 damage to target opponent for each',
    'it deals damage equal to its power',
    'it deals 1 damage',
    'it deals damage to you',
    'it deals a damage to you',
    'it deals 1 damage to',
    'its deals 1 damage to you',
    '~ deals 1 damage to you',
  ],
  parse: single(
    'effect.damage-by-it',
    satisfy(
      sequence(
        family<IrNoun>('noun', {
          only: [
            'noun.it',
            'noun.he',
            'noun.that-object',
            'noun.this-card',
            'noun.amassed-army',
            // Pain for All (CR 303.4b): the creature an Aura or Equipment is attached to deals the damage.
            'noun.attached-permanent',
          ],
        }),
        literal(' deals '),
        DAMAGE_AMOUNT,
        literal(' to '),
        operands(DAMAGE_RECIPIENTS, 'effect.damage-by-it'),
        optional(FOR_EACH_TAIL, null),
      ),
      ([, , amount, , , each]) => each === null || scaled(amount, each) !== null,
    ),
    ([source, , amount, , to, each]) => ({
      verb: 'dealDamage',
      args: { source, amount: each === null ? amount : (scaled(amount, each) ?? amount), to },
    }),
  ),
});

/** `effect.destroy`: "Destroy target creature" (CR 701.8). */
export const EFFECT_DESTROY = defineRule<Clauses>({
  id: 'effect.destroy',
  family: 'effect',
  leading: ['destroy'],
  cites: ['CR 701.8 (Destroy)'],
  examples: [
    'destroy target creature',
    'destroy any number of target artifacts and/or enchantments with total mana value X or less',
    'destroy any number of target artifacts and/or enchantments',
    'destroy any number of target creatures',
    'destroy all nonland permanents',
    'destroy each creature',
    'destroy each creature you don’t control that was dealt damage this turn',
    'destroy target artifact, target creature, target enchantment, and target land',
    'destroy two target creatures',
    'destroy ~',
    'destroy up to two target creatures',
    'destroy up to one target artifact or enchantment',
    'destroy target artifact or enchantment that player controls',
    'destroy target permanent you own',
    // Maelstrom Pulse (CR 201.2, 608.2c): the target and the other permanents with the same name.
    'destroy target nonland permanent and all other permanents with the same name as that permanent',
    "destroy target creature with power less than ~'s power",
    'destroy target creature that was dealt damage this turn',
    // Otherworldly Escort (CR 120.3): a creature that dealt damage to you.
    'destroy target creature that dealt damage to you this turn',
    // Teysa, Envoy of Ghosts (CR 608.2c): the creature of the trigger, or the object an earlier instruction named.
    'destroy that creature',
    'destroy it',
  ],
  rejects: [
    'destroy them',
    'destroy that card',
    'destroy up to two target creature',
    'destroy target card from a graveyard',
    'destroy target creature that was dealt damage',
  ],
  parse: single(
    'effect.destroy',
    satisfy(
      sequence(
        literal('destroy '),
        // "destroy target artifact or enchantment that player controls" (Trygon Predator, CR 701.8, 109.4): the permanents of the player of the trigger.
        operands(
          [
            // Maelstrom Pulse (CR 201.2, 608.2c): the target and every other permanent with its name.
            'noun.target-permanent-and-same-name-permanents',
            ...SELF_OR_PERMANENT_OPERANDS,
            // Rampaging Yao Guai (CR 115.1, 202.3): "destroy any number of target artifacts and/or enchantments with total mana value X or less".
            'noun.any-number-targets-total-mana-value',
            // Consign to Dust (CR 115.1, 601.2d, 701.8): "destroy any number of target artifacts and/or enchantments", none to every legal target.
            'noun.any-number-targets',
            'noun.target-permanent-of-that-player',
            // "destroy target nonland permanent of that player's choice that one of your opponents controls" (Bladegriff Prototype, CR 603.3d).
            'noun.target-permanent-of-that-players-choice',
            // Otherworldly Escort (CR 120.3): "destroy target creature that dealt damage to you this turn".
            'noun.target-creature-dealt-damage-to-you',
            // Teysa, Envoy of Ghosts (CR 608.2c): "destroy that creature" / "destroy it", the object the binding pass names (the creature that dealt the damage, a target of the text).
            'noun.it',
            'noun.that-object',
          ],
          'effect.destroy',
        ),
        // Swift Demise (CR 120.3, 701.8): "destroy each creature you don't control that was dealt damage this turn", read from the turn log; only for "each" and "all".
        optional(pattern(/ that was dealt damage this turn(?![\p{L}\p{N}])/iu), null),
      ),
      (r) => r[2] === null || (r[1].kind === 'noun' && r[1].det === 'each'),
    ),
    ([, objects, dealt]) => ({
      verb: 'destroy',
      args: {
        objects:
          dealt !== null && objects.kind === 'noun'
            ? { ...objects, filter: { ...objects.filter, dealtDamageThisTurn: true as const } }
            : objects,
      },
    }),
  ),
});

/**
 * `effect.exile`: "Exile target creature", "Exile target card from a graveyard", "Exile target
 * player's graveyard" (CR 406, 701.13).
 */
export const EFFECT_EXILE = defineRule<Clauses>({
  id: 'effect.exile',
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 406.1 (Exile)', 'CR 701.13 (Exile)'],
  examples: [
    'exile target creature',
    'exile target card from a graveyard',
    "exile target creature card from an opponent's graveyard",
    'exile all creatures you control',
    'exile two target creatures',
    'exile target artifact or enchantment',
    'exile ~',
    "exile target player's graveyard",
    'exile target opponent’s graveyard',
    'exile all graveyards',
    "exile any number of target players' graveyards",
    'exile all cards from all graveyards',
    'exile it',
    'exile that card',
    'exile that card from your graveyard',
    'exile this card from your graveyard',
    'exile that creature',
    // D-407: the permanent an Aura or Equipment is attached to.
    'exile enchanted creature',
    'exile equipped creature',
    "exile each opponent's graveyard",
    // Stage P33 (D-150, CR 610.3): until the permanent with the ability leaves the battlefield.
    'exile target nonland permanent an opponent controls until ~ leaves the battlefield',
    'exile up to two target artifacts and/or enchantments',
    // Protector of the Wastes (CR 115.1, 601.2c): at most two targets, no two controlled by the same player.
    'exile up to two target artifacts and/or enchantments controlled by different players',
    // D-270 (CR 115.1, 404.1): one slot of targets in two zones.
    'exile up to three other target creatures from the battlefield and/or creature cards from graveyards',
    // Stage P70 (D-231, CR 610.3): until an opponent becomes the monarch (Palace Jailer).
    'exile target creature an opponent controls until an opponent becomes the monarch',
    // Lorehold group 2 (issue 86): a card of your graveyard that is none of the types the words leave out.
    'exile target noncreature, nonland card from your graveyard',
    // Hour of Eternity (CR 107.3a, 601.2b-c): as many targets as the X announced for the spell.
    'exile X target creature cards from your graveyard',
    'exile up to X target cards from graveyards',
    // Soul Snare (CR 508.1b, 506.3): an attacker of the controller or of a planeswalker the controller controls.
    "exile target creature that's attacking you or a planeswalker you control",
    // Legions to Ashes (CR 201.2, 608.2c): the target and the tokens with its name that its controller controls.
    'exile target nonland permanent an opponent controls and all tokens that player controls with the same name as that permanent',
    // Sever the Bloodline (CR 201.2, 608.2c): the target and every other creature with its name.
    'exile target creature and all other creatures with the same name as that creature',
    // Summary Dismissal (CR 406.1, 405.1): every other spell on the stack.
    'exile all other spells',
    // O-Kagachi (CR 115.1, 109.4): the permanents of the player of the trigger.
    'exile target nonland permanent that player controls',
    // Eerie Interlude (CR 115.1, 601.2c): none to every legal target.
    'exile any number of target creatures you control',
    'exile any number of target nonland permanents you control',
  ],
  rejects: [
    'exile target creature until an opponent becomes the monarch or ~ leaves the battlefield',
    'exile target creature until you become the monarch',
    'exile all creatures until an opponent becomes the monarch',
    'exile target creature until ~ leaves',
    'exile target creature until end of turn',
    'exile target creature card from a graveyard until ~ leaves the battlefield',
    'exile all creatures until ~ leaves the battlefield',
    'exile target tapped artifact or enchantment',
    "exile target player's hand",
    "exile any number of target players' hands",
    'exile them',
    'exile this card from your hand',
    'exile that card from your hand',
    'exile that card from a graveyard',
    'exile target noncreature, nonland card from a graveyard',
    'exile target noncreature, nonland card from your graveyard until ~ leaves the battlefield',
    // D-270: the second half is another kind of target, which the slot of two zones does not say.
    'exile up to three other target creatures from the battlefield and/or creature cards from a graveyard',
    'exile up to three other target creatures from the battlefield and/or creature cards from graveyards until ~ leaves the battlefield',
  ],
  parse: single(
    'effect.exile',
    // Graveyard cards first: "target creature card from a graveyard" starts like a permanent phrase.
    satisfy(
      sequence(
        literal('exile '),
        operands(
          [
            ...GRAVEYARD_OPERANDS,
            // Hour of Eternity (CR 107.3a, 601.2b-c): "exile X target creature cards from your graveyard", as many targets as the X announced.
            'noun.x-target-graveyard-cards',
            // Kozilek's Command (CR 107.3a, 601.2b-c): "exile up to X target cards from graveyards".
            'noun.up-to-x-target-graveyard-cards',
            // Lorehold group 2 (issue 86): "exile target noncreature, nonland card from your graveyard".
            'noun.target-nonmatching-graveyard-card',
            'noun.player-graveyard',
            // Federation Fleet deck, group F (Stonespeaker Crystal): "exile any number of target players' graveyards".
            'noun.any-number-target-players-graveyards',
            // Eerie Interlude (CR 115.1, 601.2c): "exile any number of target creatures you control", none to every legal target.
            'noun.any-number-targets',
            'noun.all-graveyards',
            // D-270: "up to three other target creatures from the battlefield and/or creature cards from graveyards" (the one verb that moves a card out of any zone).
            'noun.target-creatures-battlefield-or-graveyard',
            // Legions to Ashes (CR 201.2, 608.2c): "exile target nonland permanent an opponent controls and all tokens that player controls with the same name as that permanent".
            'noun.target-permanent-and-same-name-tokens',
            // Sever the Bloodline (CR 201.2, 608.2c): "exile target creature and all other creatures with the same name as that creature".
            'noun.target-permanent-and-same-name-others',
            // Declaration in Stone (CR 201.2, 608.2c): "exile target creature and all other creatures its controller controls with the same name as that creature".
            'noun.target-permanent-and-same-name-others-of-controller',
            ...SELF_OR_PERMANENT_OPERANDS,
            // O-Kagachi (CR 115.1, 109.4): "exile target nonland permanent that player controls", the permanents of the player of the trigger.
            'noun.target-permanent-of-that-player',
            // Stage P30 (D-135): "you may exile it" (the card a permanent became when it died, or a target of the text).
            'noun.it',
            // Stage P49 (D-206): "you may exile that card from your graveyard" (the card a trigger is about, CR 701.9a).
            'noun.that-card',
            // Skyfisher Spider (CR 400.7, 603.10a): "exile this card from your graveyard" (the card the source became).
            'noun.this-card',
            // Stage P63 (D-216): "If you control three or more artifacts, exile that creature." (the target of the sentence before, CR 608.2c).
            'noun.that-object',
            // D-407 (Danitha deck): "Exile enchanted creature." (the permanent the Aura is attached to, which the engine's `attached` names).
            'noun.attached-permanent',
            // Soul Snare (CR 508.1b, 506.3): "Exile target creature that's attacking you or a planeswalker you control."
            'noun.target-creature-attacking-you',
            // Summary Dismissal (CR 406.1, 405.1): "exile all other spells", every spell on the stack but this one.
            'noun.all-other-spells',
            // Plasma Caster (CR 608.2c): "exile the chosen creature", the target an earlier "choose target creature" named.
            'noun.the-chosen-creature',
          ],
          'effect.exile',
        ),
        // The graveyard the card is in is the one it went to: "from your graveyard" after "that card" (CR 400.7).
        optional(spanned(literal(' from your graveyard')), null),
        // Stage P33 (D-150, CR 610.3): "... until ~ leaves the battlefield", of permanents that are targets only.
        optional(spanned(UNTIL_SOURCE_LEAVES), null),
        // Stage P70 (D-231, CR 610.3): "... until an opponent becomes the monarch".
        optional(spanned(literal(' until an opponent becomes the monarch')), null),
      ),
      ([, objects, , until, monarch]) =>
        (until === null && monarch === null) ||
        (objects.kind === 'noun' &&
          objects.det === 'target' &&
          objects.filter.zone === 'battlefield' &&
          // D-270: cards of graveyards are not put back by "until": the slot of two zones is exiled for good.
          objects.orCard === undefined &&
          objects.filter.player === undefined),
    ),
    ([, objects, graveyard, until, monarch]) => ({
      verb: 'exile',
      args: {
        objects,
        // Kozilek's Return (CR 113.6b): "exile this card from your graveyard" says where the card is, which an ability that works from the graveyard needs (`lower.exile`).
        ...(graveyard !== null && objects.kind === 'noun' && objects.det === 'thisCard'
          ? {
              fromYourGraveyard: {
                kind: 'flag' as const,
                value: true,
                span: graveyard.span,
                rule: 'effect.exile',
              },
            }
          : {}),
        ...(until === null
          ? {}
          : { until: { kind: 'flag', value: true, span: until.span, rule: 'effect.exile' } }),
        ...(monarch === null
          ? {}
          : {
              untilMonarch: { kind: 'flag', value: true, span: monarch.span, rule: 'effect.exile' },
            }),
      },
    }),
  ),
});

const OWNERS_HAND = choice(
  pattern(/ to its owner['’]s hand/i),
  pattern(/ to their owner['’]s hand/i),
  pattern(/ to their owners['’] hands/i),
);

/** A card returned "to your hand" must come from your own graveyard; see `effect.return`. */
const YOUR_GRAVEYARD_ONLY: Restriction = {
  accept: (noun) => noun.filter.controller === 'you',
  // Where the refused words began: the " from ..." that names a graveyard that is not yours.
  locate: (noun, text) => text.indexOf(' from ', noun.span.start),
};

function zone(
  rule: string,
  span: Span,
  zoneName: IrZoneSpec['zone'],
  extra: Partial<IrZoneSpec> = {},
): IrZoneSpec {
  return { kind: 'zoneSpec', zone: zoneName, ...extra, span, rule };
}

/**
 * "return a land you control to its owner's hand": the controller chooses among the permanents that
 * match (CR 608.2d), so the noun is `noun.a-permanent`, as in "sacrifice a land". It must say "you
 * control": without it the choice would be among every player's permanents, and one object, not
 * "another" and not a count (the engine's `choose` selector of a return, CR 400.3).
 */
const RETURN_CHOSEN = map(
  sequence(
    literal('return '),
    satisfy(
      family<IrNoun>('noun', { only: ['noun.a-permanent'] }),
      (noun) => noun.filter.controller === 'you' && !noun.plural,
    ),
    spanned(pattern(/ to its owner['’]s hand/i)),
  ),
  ([, objects, to]): { objects: IrNoun | IrNounList; to: IrZoneSpec } => ({
    objects,
    to: zone('effect.return', to.span, 'hand', { whose: 'owner' }),
  }),
);

/**
 * "return a nonland permanent you own to your hand" (Phenomenon Investigators; CR 108.3, 400.3, 608.2d): the controller chooses, as the instruction resolves, among the permanents they
 * own, whoever controls them (a permanent of theirs under another player's control too), and it goes to their hand, which is its owner's. One object, not "another", no controller
 * said: "you own" is the whole of who. Quiet: a line without the words stops where it always did.
 */
const RETURN_CHOSEN_OWNED: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> = quiet(
  (ctx, pos) => {
    const r = sequence(
      literal('return '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.a-permanent'] }),
        (noun) =>
          noun.filter.controller === undefined &&
          noun.filter.player === undefined &&
          !noun.plural &&
          !noun.other &&
          noun.count === undefined,
      ),
      spanned(pattern(/ you own(?![\p{L}\p{N}'’])/iu)),
      spanned(pattern(/ to your hand(?![\p{L}\p{N}])/iu)),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, noun, own, to] = r.value;
    const objects: IrNoun = {
      ...noun,
      filter: {
        ...noun.filter,
        ownedByYou: true,
        raw: ctx.text.slice(noun.span.start, own.span.end),
      },
      span: { start: noun.span.start, end: own.span.end },
    };
    return {
      ok: true,
      value: { objects, to: zone('effect.return', to.span, 'hand', { whose: 'owner' }) },
      pos: r.pos,
    };
  },
);

/**
 * "return target creature you own to your hand" and "return any number of target creatures you own to your hand" (The Eagles Are Coming!; CR 108.3, 115.1, 400.3, 601.2d): the targets are
 * permanents the controller owns, whoever controls them, and they go to the controller's hand, which is their owner's. Quiet: a line without the words stops where it always did.
 */
const RETURN_TARGET_OWNED: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> = quiet(
  map(
    sequence(
      literal('return '),
      operands(
        [
          'noun.target-permanent-you-own',
          'noun.any-number-targets-you-own',
          // Runic Repetition (CR 406.1, 108.3): a card in exile the caster owns, to its owner's hand.
          'noun.target-exiled-card',
        ],
        'effect.return',
      ),
      spanned(pattern(/ to your hand(?![\p{L}\p{N}])/iu)),
    ),
    ([, objects, to]): { objects: IrNoun | IrNounList; to: IrZoneSpec } => ({
      objects,
      to: zone('effect.return', to.span, 'hand', { whose: 'owner' }),
    }),
  ),
);

/**
 * "return target commander you own from the battlefield to your hand" (Sanctum of Eternity; CR 108.3, 903.3, 400.3, 115.1): the commander is a card its owner designated, the
 * controller of the ability is that owner, and the card goes to its owner's hand, which is the controller's. Only the commander of the controller's own ("you own"); "from the
 * battlefield" is what a target of a permanent already means (CR 115.1), so it is read and adds nothing. Quiet: a line without the words stops where it always did.
 */
const RETURN_TARGET_COMMANDER_OWNED: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> =
  quiet(
    map(
      sequence(
        literal('return '),
        satisfy(
          operands(['noun.target-commander'], 'effect.return'),
          (objects) => objects.kind === 'noun' && objects.filter.commander === 'yours',
        ),
        optional(literal(' from the battlefield'), null),
        spanned(pattern(/ to your hand(?![\p{L}\p{N}])/iu)),
      ),
      ([, objects, , to]): { objects: IrNoun | IrNounList; to: IrZoneSpec } => ({
        objects,
        to: zone('effect.return', to.span, 'hand', { whose: 'owner' }),
      }),
    ),
  );

/** "return target spell or creature to its owner's hand" (issue 81, Fatehold Charm): the slot of a spell on the stack or a creature on the battlefield. */
const RETURN_SPELL_OR_CREATURE_TO_HAND = map(
  sequence(
    literal('return '),
    operands(
      [
        'noun.target-spell-or-creature',
        // Venser, Shaper Savant (CR 115.1, 405.1, 400.3).
        'noun.target-spell-or-permanent',
        'noun.target-spell-or-nonland-permanent-opponent-controls',
      ],
      'effect.return',
    ),
    spanned(OWNERS_HAND),
  ),
  ([, objects, to]): { objects: IrNoun | IrNounList; to: IrZoneSpec } => ({
    objects,
    to: zone('effect.return', to.span, 'hand', { whose: 'owner' }),
  }),
);

const RETURN_TO_HAND = map(
  satisfy(
    sequence(
      literal('return '),
      // "return target creature that player controls to its owner's hand" (Sigil of Sleep, CR 115.1, 109.4, 400.3): the permanents of the player of the trigger.
      operands(
        [
          // Echoing Truth (CR 201.2, 608.2c): the target and every other permanent with its name, each to its owner's hand.
          'noun.target-permanent-and-same-name-permanents',
          ...SELF_OR_PERMANENT_OPERANDS,
          'noun.target-permanent-of-that-player',
          // Run Away Together (issue 138): "choose two target creatures ... return those creatures to their owners' hands".
          'noun.those-creatures',
          // River's Rebuke (CR 608.2c): "return all nonland permanents target player controls to their owner's hand".
          'noun.all-permanents-of-target-player',
          // "return target spell you don't control to its owner's hand" (Hullbreaker Horror, CR 405.1, 108.3): a spell on the stack goes to its owner's hand.
          'noun.target-spell',
        ],
        'effect.return',
      ),
      spanned(OWNERS_HAND),
      // Whelming Wave (CR 205.3m): "return all creatures to their owners' hands except for Krakens, ...": the creatures that have none of those types, said after the destination.
      optional(EXCEPT_FOR_SUBTYPES, null),
    ),
    // The exception names creature types: only a bare plural noun that has none of its own takes it.
    ([, objects, , exceptTypes]) =>
      exceptTypes === null ||
      (objects.kind === 'noun' &&
        objects.plural &&
        objects.filter.anyOf === undefined &&
        (objects.filter.subtypes?.length ?? 0) === 0 &&
        (objects.filter.notSubtypes?.length ?? 0) === 0),
  ),
  ([, objects, to, exceptTypes]): { objects: IrNoun | IrNounList; to: IrZoneSpec } => ({
    objects:
      exceptTypes === null || objects.kind !== 'noun'
        ? objects
        : { ...objects, filter: { ...objects.filter, notSubtypes: [...exceptTypes] } },
    to: zone('effect.return', to.span, 'hand', { whose: 'owner' }),
  }),
);

/**
 * "return it to its owner's hand" (stage P35, D-176, CR 700.4, 400.7): "it" is the card a permanent became when it went to its owner's
 * graveyard, "When ~ is put into a graveyard from the battlefield, return it to its owner's hand". The lowering reads it so in a trigger of ~
 * dying or leaving the battlefield, and refuses it anywhere else. Quiet: a line that returns "it" elsewhere ("return it to the battlefield")
 * stops where it always did.
 */
const RETURN_IT_TO_HAND: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> = quiet(
  map(
    sequence(
      literal('return '),
      operands(['noun.it'], 'effect.return'),
      choice(
        map(spanned(OWNERS_HAND), ({ span }) => ({
          to: { span },
          whose: 'owner' as 'owner' | 'you',
        })),
        // Unquenchable Fury (CR 700.4, 108.3): "When ~ is put into your graveyard from the battlefield, return it to your hand": the lowering reads it only there, where the owner is you.
        // Not at the start of the text, where `effect.return-it-self-graveyard` reads the same words of a card that works from the graveyard.
        map(
          spanned((ctx, pos) =>
            ctx.text.slice(0, pos).length > 'return it'.length
              ? literal(' to your hand')(ctx, pos)
              : fail(ctx, pos),
          ),
          ({ span }) => ({ to: { span }, whose: 'you' as 'owner' | 'you' }),
        ),
      ),
    ),
    ([, objects, { to, whose }]): { objects: IrNoun | IrNounList; to: IrZoneSpec } => ({
      objects,
      to: zone('effect.return', to.span, 'hand', { whose }),
    }),
  ),
);

const TO_YOUR_HAND: Parser<IrZoneSpec> = map(spanned(literal(' to your hand')), ({ span }) =>
  zone('effect.return', span, 'hand', { whose: 'you' }),
);

/**
 * "return to your hand target artifact card in your graveyard with lesser mana value" (Scrap Trawler, CR 400.3, 404.1, 115.1): the destination said first, then one target card of your
 * own graveyard said with "in". One card only: the plural and "up to" are other statements.
 */
const RETURN_TO_YOUR_HAND_TARGET: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> = quiet(
  map(
    sequence(
      literal('return'),
      TO_YOUR_HAND,
      literal(' '),
      operands(['noun.target-cards-in-your-graveyard'], 'effect.return', {
        accept: (noun) => !noun.plural && noun.count === undefined && noun.upTo !== true,
        locate: (noun) => noun.span.start,
      }),
    ),
    ([, to, , objects]) => ({ objects, to }),
  ),
);

/**
 * " with a +1/+1 counter on it", " with a finality counter on it" after the control (stage P68, D-230, CR 122.6, 122.1h): the card enters the battlefield with
 * the counter on it (a replacement effect, CR 614.1c), so it is there when anything triggers from the entering.
 */
const WITH_A_COUNTER = map(
  sequence(
    literal(' with a '),
    pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i),
    // Gilraen (CR 122.6): "with a vigilance counter and a lifelink counter on it": a second kind, said in the same breath.
    optional(sequence(pattern(/ counter and a /iu), pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i)), null),
    pattern(/ counter on it(?![\p{L}\p{N}])/iu),
  ),
  ([, name, second]) => ({
    count: 1,
    counter: name[0].toLowerCase(),
    ...(second === null ? {} : { also: [{ count: 1, counter: second[1][0].toLowerCase() }] }),
  }),
);

/** " with four charge counters on it" (Otherworldly Escort, CR 122.6, 122.1h): several counters of one kind, the count said in a word. */
const WITH_N_COUNTERS = map(
  sequence(
    pattern(/ with (two|three|four|five|six|seven|eight|nine|ten) /iu),
    pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i),
    pattern(/ counters on it(?![\p{L}\p{N}])/iu),
  ),
  ([count, name]) => ({
    count:
      ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'].indexOf(
        (count[1] ?? '').toLowerCase(),
      ) + 2,
    counter: name[0].toLowerCase(),
  }),
);

/**
 * " under their control" after a card of an opponent's graveyard (Immortal Obligation, CR 110.2a, 108.3): "their" is the player whose graveyard it lies in, who owns the card, so it
 * is the owner's control. `RETURN_FROM_GRAVEYARD` refuses it for any other card.
 */
const UNDER_THEIR_CONTROL: Parser<'owner'> = map(
  literal(' under their control'),
  () => 'owner' as const,
);

/**
 * " under their owners' control" after cards of every graveyard (Open the Vaults, CR 110.2a, 108.3, 404.1): each card comes back under the control of its own owner, whose graveyard it lay
 * in. The plural "their owners'" is what a group of cards reads.
 */
const UNDER_THEIR_OWNERS_CONTROL: Parser<'owner'> = map(
  pattern(/ under their owners['’] control/iu),
  () => 'owner' as const,
);

/** " to the battlefield", then "tapped" and the control when the text says them, in that order, then the counter it enters with. */
const TO_THE_BATTLEFIELD: Parser<IrZoneSpec> = map(
  spanned(
    sequence(
      literal(' to the battlefield'),
      // Alesha, Who Smiles at Death (CR 508.4): "tapped and attacking", the card joins the combat of the attack the trigger is about (the lowering reads it in no other place).
      optional(
        choice(
          map(literal(' tapped and attacking'), () => 'attacking' as const),
          map(literal(' tapped'), () => 'tapped' as const),
        ),
        null,
      ),
      optional(choice(UNDER_CONTROL, UNDER_THEIR_CONTROL, UNDER_THEIR_OWNERS_CONTROL), null),
      optional(choice(WITH_A_COUNTER, WITH_N_COUNTERS), null),
    ),
  ),
  ({ value: [, tapped, whose, counters], span }) =>
    zone('effect.return', span, 'battlefield', {
      ...(tapped === null ? {} : { tapped: true }),
      ...(tapped === 'attacking' ? { attacking: true as const } : {}),
      ...(whose === null ? {} : { whose }),
      ...(counters === null ? {} : { counters }),
    }),
);

/** " to the battlefield face down", then the control when the text says it (CR 708.2a, 708.3): the card enters as a face-down 2/2 creature. */
const TO_THE_BATTLEFIELD_FACE_DOWN: Parser<IrZoneSpec> = map(
  spanned(sequence(literal(' to the battlefield face down'), optional(UNDER_CONTROL, null))),
  ({ value: [, whose], span }) =>
    zone('effect.return', span, 'battlefield', {
      faceDown: true,
      ...(whose === null ? {} : { whose }),
    }),
);

/**
 * " to the battlefield transformed", then the control when the text says it (CR 712.14a; rules text unchecked, Journey to Eternity): the card enters with its back face up.
 * Only the card of the ability itself reads it (`RETURN_THIS_CARD`).
 */
const TO_THE_BATTLEFIELD_TRANSFORMED: Parser<IrZoneSpec> = map(
  spanned(sequence(literal(' to the battlefield transformed'), optional(UNDER_CONTROL, null))),
  ({ value: [, whose], span }) =>
    zone('effect.return', span, 'battlefield', {
      transformed: true,
      ...(whose === null ? {} : { whose }),
    }),
);

/**
 * " to the battlefield tapped and transformed", then the control when the text says it (Ojer Taq, Deepest Foundation; CR 712.14a, 110.2a): the card of the dying permanent enters
 * tapped with its back face up. Only "it" of a dies trigger reads it (`RETURN_IT_TO_BATTLEFIELD`); the lowering refuses it anywhere else.
 */
const TO_THE_BATTLEFIELD_TAPPED_TRANSFORMED: Parser<IrZoneSpec> = map(
  spanned(
    sequence(literal(' to the battlefield tapped and transformed'), optional(UNDER_CONTROL, null)),
  ),
  ({ value: [, whose], span }) =>
    zone('effect.return', span, 'battlefield', {
      tapped: true,
      transformed: true,
      ...(whose === null ? {} : { whose }),
    }),
);

/** "Return it to the battlefield face down under your control" (Ashcloud Phoenix): the card a creature became, entering face down. */
const RETURN_IT_FACE_DOWN: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> = quiet(
  map(
    sequence(
      literal('return '),
      operands(['noun.it'], 'effect.return'),
      TO_THE_BATTLEFIELD_FACE_DOWN,
    ),
    ([, objects, to]): { objects: IrNoun | IrNounList; to: IrZoneSpec } => ({ objects, to }),
  ),
);

/**
 * A creature's dies trigger may return the card that creature became to the battlefield. Not "tapped and attacking": "it" there is the card of an ability that works from the
 * graveyard (Jocasta, `effect.return-it-self-attacking`), which only that rule reads.
 */
const RETURN_IT_TO_BATTLEFIELD: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> = quiet(
  satisfy(
    map(
      sequence(
        literal('return '),
        operands(['noun.it'], 'effect.return'),
        // Jolted Awake (issue 114): "return it from your graveyard to the battlefield", the zone said of the target card an earlier sentence chose.
        optional(literal(' from your graveyard'), null),
        choice(TO_THE_BATTLEFIELD_TAPPED_TRANSFORMED, TO_THE_BATTLEFIELD),
      ),
      ([, objects, , to]): { objects: IrNoun | IrNounList; to: IrZoneSpec } => ({ objects, to }),
    ),
    ({ to }) => to.attacking !== true,
  ),
);

/**
 * "return target creature card and all other cards with the same name as that card from your graveyard to your hand" (Echoing Return, CR 201.2, 400.3, 608.2c): the cards of your
 * graveyard with the name of the target card, which the noun says in full (the "from your graveyard" is part of it).
 */
const RETURN_SAME_NAME: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> = quiet(
  map(
    sequence(
      literal('return '),
      operands(['noun.target-card-and-same-name'], 'effect.return'),
      TO_YOUR_HAND,
    ),
    ([, objects, to]) => ({ objects, to }),
  ),
);

/**
 * "return that nonland permanent card to the battlefield", "return that card to your hand" (stage P33, D-150, CR 608.2c): the card an earlier
 * instruction of the text chose from a graveyard, which the lowering checks it is.
 */
const RETURN_THAT_CARD: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> = quiet(
  map(
    sequence(
      literal('return '),
      operands(['noun.that-card'], 'effect.return'),
      // Stitch Together (CR 608.2c): "Return that card from your graveyard to the battlefield instead if ...": the card the first sentence returned, said with where it is.
      optional(literal(' from your graveyard'), null),
      // Demonic Vigor, the Zendikons (CR 700.4, 400.7, 108.3): "When enchanted creature dies, return that card to its owner's hand", the card the permanent became in its owner's graveyard.
      choice(
        TO_THE_BATTLEFIELD,
        TO_YOUR_HAND,
        map(spanned(OWNERS_HAND), ({ span }) =>
          zone('effect.return', span, 'hand', { whose: 'owner' }),
        ),
      ),
    ),
    ([, objects, , to]) => ({ objects, to }),
  ),
);

/**
 * "return the chosen cards to the battlefield tapped" (D-362, Victimize, CR 608.2c, 110.2a): the cards an earlier sentence chose as targets from a graveyard, which the
 * lowering checks they are. Only to the battlefield: "the chosen cards" to a hand is another sentence.
 */
const RETURN_THE_CHOSEN_CARDS: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> = quiet(
  map(
    sequence(
      literal('return '),
      operands(['noun.the-chosen-cards', 'noun.them'], 'effect.return'),
      // Spirit-Sister's Call: "return the chosen card from your graveyard to the battlefield", the zone said (a target of your graveyard, which the lowering checks).
      optional(literal(' from your graveyard'), null),
      TO_THE_BATTLEFIELD,
      // "return them to the battlefield under their owners' control" (the flicker wording) is another rule's: never stop in front of a control clause this one does not read.
      (ctx, pos) =>
        ctx.text.startsWith(' under ', pos) ? fail(ctx, pos) : { ok: true, value: null, pos },
    ),
    ([, objects, , to]) => ({ objects, to }),
  ),
);

/**
 * "return them to the battlefield tapped under their owners' control" (Sudden Salvation; CR 608.2c, 110.2a, 400.3): the cards an earlier sentence chose as targets, each entering under
 * its owner's control. Quiet: the plain form is `RETURN_THE_CHOSEN_CARDS`'s, and the flicker wording stays another rule's.
 */
const RETURN_THEM_UNDER_OWNERS_CONTROL: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> =
  quiet(
    map(
      sequence(
        literal('return '),
        operands(['noun.them'], 'effect.return'),
        spanned(
          sequence(
            literal(' to the battlefield tapped'),
            pattern(/ under their owners['’] control(?![\p{L}\p{N}])/iu),
          ),
        ),
      ),
      ([, objects, to]) => ({
        objects,
        to: zone('effect.return', to.span, 'battlefield', { tapped: true, whose: 'owner' }),
      }),
    ),
  );

/**
 * "return those cards to your hand" (Song of Inspiration, CR 608.2c, 400.3): the cards an earlier sentence chose as targets from a graveyard, which the lowering checks they are.
 */
const RETURN_THOSE_CARDS_TO_HAND: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> = quiet(
  map(
    sequence(literal('return '), operands(['noun.those-cards'], 'effect.return'), TO_YOUR_HAND),
    ([, objects, to]) => ({ objects, to }),
  ),
);

/**
 * "return this card to its owner's hand" (stage P33, D-150, CR 400.7): the card of the source of the ability, wherever it is now (an Aura in
 * its owner's graveyard when "When enchanted creature dies" resolves).
 */
const RETURN_THIS_CARD: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> = quiet(
  choice(
    map(
      sequence(
        literal('return '),
        operands(['noun.this-card'], 'effect.return'),
        spanned(OWNERS_HAND),
      ),
      ([, objects, to]) => ({
        objects,
        to: zone('effect.return', to.span, 'hand', { whose: 'owner' }),
      }),
    ),
    // Princess Yue (CR 400.7, 603.10a): "When ~ dies, return this card to the battlefield tapped under your control": the card the permanent became in the graveyard.
    map(
      sequence(
        literal('return '),
        operands(['noun.this-card'], 'effect.return'),
        satisfy(TO_THE_BATTLEFIELD, (z) => z.whose !== undefined),
      ),
      ([, objects, to]) => ({ objects, to }),
    ),
    // Journey to Eternity (CR 712.14a): "then return this card to the battlefield transformed under your control".
    map(
      sequence(
        literal('return '),
        operands(['noun.this-card'], 'effect.return'),
        TO_THE_BATTLEFIELD_TRANSFORMED,
      ),
      ([, objects, to]) => ({ objects, to }),
    ),
  ),
);

/**
 * Whether the clause ahead returns to the battlefield. The graveyard a card comes from matters only
 * for a return to a hand, so the operand is read with or without that restriction by what follows
 * it; either way a refusal fails where it always did.
 */
const TO_BATTLEFIELD_AHEAD = /^return [^.]*? to the battlefield/i;

/**
 * " attached to that token" after the battlefield (issue 89, Forum Filibuster, CR 303.4f, 400.7j): an Aura or an Equipment card put onto the battlefield attached to the token the
 * sentences before it made, which names it, so nothing is asked. Only the token: another host is another statement.
 */
// Limit Break deck, group 1 (Unfinished Business, CR 303.4f, 400.7j): "... attached to that creature", the creature an instruction before it in the sentence returned (a target the binding
// pass names, which the lowering reads as the engine's `moved`).
const ATTACHED_TO_THAT_TOKEN: Parser<IrNoun> = map(
  sequence(
    literal(' attached to '),
    family<IrNoun>('noun', {
      only: ['noun.that-token', 'noun.that-object', 'noun.attached-permanent'],
    }),
  ),
  ([, host]) => host,
);

const RETURN_FROM_GRAVEYARD: Parser<{
  objects: IrNoun | IrNounList;
  to: IrZoneSpec;
  attachTo?: IrNoun;
}> = (ctx, pos) => {
  const toBattlefield = TO_BATTLEFIELD_AHEAD.test(ctx.text.slice(pos));
  const r = sequence(
    literal('return '),
    // D-386: "return X target creature cards from your graveyard to your hand" (as many targets as the X announced) is read here and by no other verb.
    operands(
      [
        ...GRAVEYARD_OPERANDS,
        'noun.x-target-graveyard-cards',
        'noun.up-to-x-target-graveyard-cards',
        // Mantle of the Ancients (CR 115.1, 303.4f): "any number of target Aura and/or Equipment cards from your graveyard to the battlefield attached to enchanted creature".
        'noun.any-number-target-graveyard-cards',
      ],
      'effect.return',
      toBattlefield ? undefined : YOUR_GRAVEYARD_ONLY,
    ),
    toBattlefield ? TO_THE_BATTLEFIELD : TO_YOUR_HAND,
    optional(ATTACHED_TO_THAT_TOKEN, null),
  )(ctx, pos);
  // Only a card put onto the battlefield is attached as it enters.
  if (r.ok && !toBattlefield && r.value[3] !== null) return fail(ctx, pos);
  // Immortal Obligation (CR 108.3, 110.2a): "under their control" is the owner's, said of a card of "an opponent's graveyard" (one player's, whose card it is) and of no other.
  if (
    r.ok &&
    / under their control/u.test(ctx.text.slice(r.value[2].span.start, r.value[2].span.end)) &&
    !/ from an opponent['’]s graveyard$/iu.test(ctx.text.slice(pos, r.value[2].span.start))
  ) {
    return fail(ctx, pos);
  }
  return r.ok
    ? {
        ok: true,
        value: {
          objects: r.value[1],
          to: r.value[2],
          ...(r.value[3] === null ? {} : { attachTo: r.value[3] }),
        },
        pos: r.pos,
      }
    : r;
};

/**
 * "return to the battlefield target creature card in your graveyard that was put there from the battlefield this turn" (Moira, Urborg Haunt), "return to the battlefield tapped all
 * artifact, creature, enchantment, and land cards in your graveyard that ..." (Gerrard's Hourglass Pendant) and "return to your hand all creature cards in your graveyard that ..."
 * (Garna, the Bloodflame; CR 400.3, 404.1, 110.2a, 115.1): the destination said first, then one target card or every card of your own graveyard, said with "in". Your own graveyard only
 * (a card of another graveyard has another owner); the plural target and "up to" are other statements.
 */
const RETURN_DESTINATION_FIRST: Parser<{ objects: IrNoun | IrNounList; to: IrZoneSpec }> = quiet(
  map(
    sequence(
      literal('return'),
      choice(TO_YOUR_HAND, TO_THE_BATTLEFIELD),
      literal(' '),
      choice(
        operands(['noun.target-cards-in-your-graveyard'], 'effect.return', {
          accept: (noun) => !noun.plural && noun.count === undefined && noun.upTo !== true,
          locate: (noun) => noun.span.start,
        }),
        operands(['noun.all-graveyard-cards'], 'effect.return', {
          accept: (noun) => noun.filter.controller === 'you',
          locate: (noun) => noun.span.start,
        }),
      ),
    ),
    ([, to, , objects]) => ({ objects, to }),
  ),
);

/**
 * "return target creature card and up to one target Cleric creature card from your graveyard to the battlefield" (Thwart the Grave, CR 404.1, 115.1, 110.2a) and "return up to one
 * target artifact card, up to one target enchantment card, ... and up to one target planeswalker card from your graveyard to your hand" (Reconstruct History, CR 601.2c): targets of
 * your own graveyard, all but the last said without the zone the last one names. Each is its own target and its own return, as a list of operands is. Your own graveyard only (a card
 * of another graveyard has another owner, which "under your control" would say, and "your hand" could not).
 */
const RETURN_LIST_FROM_YOUR_GRAVEYARD: Parser<{
  objects: IrNoun | IrNounList;
  to: IrZoneSpec;
}> = (ctx, pos) => {
  const lead = literal('return ')(ctx, pos);
  if (!lead.ok) return lead;
  const shared = family<IrNoun>('noun', { only: ['noun.target-graveyard-card-shared-zone'] });
  const full = family<IrNoun>('noun', { only: ['noun.target-graveyard-card'] });
  const separator = choice(literal(', and '), literal(' and '), literal(', '));
  const firsts: IrNoun[] = [];
  let at = lead.pos;
  let last: IrNoun | undefined;
  for (;;) {
    // The last card says the zone for all of them; the ones before it say none.
    const end = full(ctx, at);
    if (end.ok) {
      last = end.value;
      at = end.pos;
      break;
    }
    const item = shared(ctx, at);
    if (!item.ok) return fail(ctx, pos);
    firsts.push(item.value);
    const sep = separator(ctx, item.pos);
    if (!sep.ok) return fail(ctx, pos);
    at = sep.pos;
  }
  const dest = choice(TO_THE_BATTLEFIELD, TO_YOUR_HAND)(ctx, at);
  if (!dest.ok) return fail(ctx, pos);
  const to = dest.value;
  if (
    firsts.length === 0 ||
    last.filter.controller !== 'you' ||
    last.plural ||
    firsts.some((n) => n.plural)
  ) {
    return fail(ctx, pos);
  }
  const joined = firsts.map(
    (first): IrNoun => ({ ...first, filter: { ...first.filter, controller: 'you' } }),
  );
  const [head] = joined;
  if (head === undefined) return fail(ctx, pos);
  return {
    ok: true,
    value: {
      objects: {
        kind: 'nounList',
        items: [...joined, last],
        span: { start: head.span.start, end: last.span.end },
        rule: 'effect.return',
      },
      to,
    },
    pos: dest.pos,
  };
};

/**
 * "return target creature or land card from a graveyard to its owner's hand" (Pulse of Murasa, CR 400.3, 404.1): one target card of any graveyard goes to its owner's
 * hand, wherever it lies. One card only: the plural is "to their owners' hands", read by no rule.
 */
const RETURN_FROM_ANY_GRAVEYARD_TO_OWNERS_HAND: Parser<{
  objects: IrNoun | IrNounList;
  to: IrZoneSpec;
}> = map(
  sequence(
    literal('return '),
    operands(['noun.target-graveyard-card'], 'effect.return', {
      accept: (noun) => !noun.plural && noun.count === undefined && noun.upTo !== true,
      locate: (noun) => noun.span.start,
    }),
    spanned(pattern(/ to its owner['’]s hand/i)),
  ),
  ([, objects, to]) => ({
    objects,
    to: zone('effect.return', to.span, 'hand', { whose: 'owner' }),
  }),
);

/**
 * "return two target cards from an opponent's graveyard to their hand" (Spurnmage Advocate, CR 115.1, 400.3, 404.1): two or more cards of one opponent's graveyard (their hand is the
 * owner's). One graveyard for all of them (`TargetSpec.singleGraveyard`). Not read: "up to", one card, your own or any graveyard.
 */
const RETURN_FROM_AN_OPPONENTS_GRAVEYARD_TO_THEIR_HAND: Parser<{
  objects: IrNoun | IrNounList;
  to: IrZoneSpec;
}> = map(
  sequence(
    literal('return '),
    operands(['noun.target-graveyard-card'], 'effect.return', {
      accept: (noun) => noun.plural && noun.upTo !== true && noun.filter.controller === 'opponent',
      locate: (noun) => noun.span.start,
    }),
    spanned(pattern(/ to their hand(?![\p{L}\p{N}])/iu)),
  ),
  ([, objects, to]) => ({
    objects: objects.kind === 'noun' ? { ...objects, singleGraveyard: true as const } : objects,
    to: zone('effect.return', to.span, 'hand', { whose: 'owner' }),
  }),
);

/**
 * `effect.return`: "Return target creature to its owner's hand" and "Return target creature card
 * from a graveyard to the battlefield [tapped] [under your control | under its owner's control]".
 * A card put onto the battlefield enters under the control of the player performing the effect
 * unless the text says otherwise (CR 110.2a), so the bare form and "under your control" are the
 * same reading, and the owner's control is the stated exception. A card returned "to your hand"
 * must come from your own graveyard: from someone else's it would go to its owner's hand (CR 400.3),
 * which the AST cannot say, and the refusal points at "from ...".
 */
export const EFFECT_RETURN = defineRule<Clauses>({
  id: 'effect.return',
  family: 'effect',
  leading: ['return'],
  cites: ['CR 400.3 (General)', 'CR 406 (Exile)', 'CR 701.8 (Destroy)', 'CR 110.2a (Permanents)'],
  examples: [
    "return target creature to its owner's hand",
    'return target creature to its owner’s hand',
    // Echoing Truth (CR 201.2, 400.3, 608.2c).
    'return target nonland permanent and all other permanents with the same name as that permanent to their owners’ hands',
    "return all creatures to their owners' hands",
    // Whelming Wave (CR 205.3m): every creature that is none of the types listed.
    "return all creatures to their owners' hands except for Krakens, Leviathans, Octopuses, and Serpents",
    "return all creatures to their owners' hands except for Merfolk, Krakens, Leviathans, Octopuses, and Serpents",
    'return target creature card from your graveyard to your hand',
    'return target creature card from your graveyard to the battlefield',
    // D-386 (Hashaton, group 10): as many targets as the X announced for the spell.
    'return X target creature cards from your graveyard to your hand',
    'return all land cards from your graveyard to the battlefield tapped',
    'return target creature card from a graveyard to the battlefield',
    // Sudden Salvation (CR 110.2a, 400.3): the chosen cards, tapped, each under its owner's control.
    "return them to the battlefield tapped under their owners' control",
    // Pulse of Murasa (CR 400.3): one card of any graveyard, to its owner's hand.
    "return target creature or land card from a graveyard to its owner's hand",
    "return target creature card from an opponent's graveyard to its owner's hand",
    // Spurnmage Advocate (CR 115.1, 404.1): two cards of one opponent's graveyard.
    "return two target cards from an opponent's graveyard to their hand",
    'return target creature card from a graveyard to the battlefield under your control',
    // Open the Vaults (CR 110.2a, 404.1): every card of the kind from every graveyard, each under its owner's control.
    "return all artifact and enchantment cards from all graveyards to the battlefield under their owners' control",
    "return target creature card from a graveyard to the battlefield under its owner's control",
    'return target creature card from your graveyard to the battlefield tapped under your control',
    // Alesha, Who Smiles at Death (CR 508.4): the card joins the combat of the attack the trigger is about.
    'return target creature card with power 2 or less from your graveyard to the battlefield tapped and attacking',
    "return target creature card from an opponent's graveyard to the battlefield tapped",
    // Immortal Obligation (CR 110.2a, 122.6): the owner's control, with a counter.
    "return target creature card from an opponent's graveyard to the battlefield under their control with a duty counter on it",
    "return target creature card from an opponent's graveyard to the battlefield under their control",
    "return ~ to its owner's hand",
    "return target creature that player controls to its owner's hand",
    "return those creatures to their owners' hands",
    "return all nonland permanents target player controls to their owner's hand",
    "return target spell you don't control to its owner's hand",
    "return target spell or permanent to its owner's hand",
    // Stage P35 (D-176): "it", the card a permanent became when it went to its owner's graveyard.
    "return it to its owner's hand",
    // Ashcloud Phoenix (CR 708.2a, 708.3): the card a creature became, back on the battlefield face down.
    'return it to the battlefield face down under your control',
    // Jolted Awake (issue 114): the target card an earlier sentence chose, said with where it is.
    'return it from your graveyard to the battlefield',
    "return it to the battlefield tapped under its owner's control",
    "return it to the battlefield tapped under its owner's control with a +1/+1 counter on it",
    // Otherworldly Escort (CR 122.6): several counters of one kind.
    "return it to the battlefield under its owner's control with four charge counters on it",
    // Gilraen, Dúnedain Protector (CR 122.6): two kinds of counter it enters with.
    "return it to the battlefield under its owner's control with a vigilance counter and a lifelink counter on it",
    // Echoing Return (CR 201.2, 608.2c): the target card and every card of your graveyard with its name.
    'return target creature card and all other cards with the same name as that card from your graveyard to your hand',
    // Persist (CR 205.4, 122.6, 614.1c): a nonlegendary card of your graveyard, entering with a -1/-1 counter.
    'return target nonlegendary creature card from your graveyard to the battlefield with a -1/-1 counter on it',
    "return a land you control to its owner's hand",
    'return an artifact you control to its owner’s hand',
    "return a nonland permanent you control to its owner's hand",
    "return a Forest you control to its owner's hand",
    "return another creature you control to its owner's hand",
    // Phenomenon Investigators (CR 108.3): a permanent you own, whoever controls it, to your hand.
    'return a nonland permanent you own to your hand',
    'return a creature you own to your hand',
    // The Eagles Are Coming! (CR 108.3, 115.1, 601.2d): targets you own, one or any number, to your hand.
    'return target creature you own to your hand',
    'return any number of target creatures you own to your hand',
    // Sanctum of Eternity (CR 108.3, 903.3): a commander you own, whoever controls it, to your hand.
    'return target commander you own from the battlefield to your hand',
    'return target commander you own to your hand',
    // Stage P33 (D-150): the card an earlier instruction chose, and the card of the source.
    'return that card to the battlefield',
    'return that nonland permanent card to the battlefield',
    'return that card to your hand',
    "return this card to its owner's hand",
    // Princess Yue: the card a dying creature became, back onto the battlefield.
    'return this card to the battlefield tapped under your control',
    // Ojer Taq, Deepest Foundation (CR 712.14a): the card of the dying permanent, back tapped with its back face up.
    "return it to the battlefield tapped and transformed under its owner's control",
    // Journey to Eternity (CR 712.14a): the card of the Aura, back with its back face up.
    'return this card to the battlefield transformed under your control',
    'return this card to the battlefield transformed',
    // D-362 (Victimize): the cards an earlier sentence chose as targets.
    'return the chosen cards to the battlefield',
    'return the chosen cards to the battlefield tapped',
    // Continue? (CR 608.2c): the cards an earlier sentence chose as targets from a graveyard, said "them" (the lowering checks they are).
    'return them to the battlefield',
    // Spirit-Sister's Call: the one card chosen, with its zone said.
    'return the chosen card from your graveyard to the battlefield',
    'return the chosen card to the battlefield',
    // Issue 89 (Forum Filibuster): put onto the battlefield attached to the token the sentence before made.
    'return up to one target Aura or Equipment card from your graveyard to the battlefield attached to that token',
    // Thwart the Grave (CR 404.1, 115.1): two targets of your graveyard, the zone said once.
    'return target creature card and up to one target Cleric, Rogue, Warrior, or Wizard creature card from your graveyard to the battlefield',
    'return target creature card and target land card from your graveyard to the battlefield',
    // Scrap Trawler (CR 115.1, 400.3): the destination first, one target card of your graveyard said with "in".
    'return to your hand target artifact card in your graveyard with lesser mana value',
    'return to your hand target creature card in your graveyard',
    // Moira, Urborg Haunt, Gerrard's Hourglass Pendant, Garna, the Bloodflame (CR 700.4, 404.1): the destination first, then the cards that went to the graveyard this turn.
    'return to the battlefield target creature card in your graveyard that was put there from the battlefield this turn',
    'return to the battlefield tapped all artifact, creature, enchantment, and land cards in your graveyard that were put there from the battlefield this turn',
    'return to your hand all creature cards in your graveyard that were put there from anywhere this turn',
    // Reconstruct History (CR 601.2c): five independent "up to one" targets of your graveyard, to your hand.
    'return up to one target artifact card, up to one target enchantment card, up to one target instant card, up to one target sorcery card, and up to one target planeswalker card from your graveyard to your hand',
    'return target creature card and up to one target land card from your graveyard to your hand',
    'return target Aura card from your graveyard to the battlefield attached to that token',
    // Limit Break deck, group 1 (Unfinished Business): the creature the instruction before returned.
    'return target Aura card from your graveyard to the battlefield attached to that creature',
    'return up to two target Aura and/or Equipment cards from your graveyard to the battlefield attached to that creature',
    // Runic Repetition (CR 406.1, 108.3, 702.34a): a card in exile, which its owner, the caster, puts into their hand.
    'return target exiled card with flashback you own to your hand',
    // Mantle of the Ancients (CR 303.4b, 303.4f): the permanent the Aura with the ability is attached to.
    'return any number of target Aura and/or Equipment cards from your graveyard to the battlefield attached to enchanted creature',
  ],
  rejects: [
    "return all creatures to their owners' hands except for Elf",
    "return all Elves to their owners' hands except for Goblins",
    "return target creature to its owner's hand except for Elves",
    'return to your hand target creature card from your graveyard',
    'return to your hand two target creature cards in your graveyard',
    'return to the battlefield two target creature cards in your graveyard',
    "return to the battlefield all creature cards in an opponent's graveyard",
    'return to your hand all creature cards in your graveyard that was put there from anywhere this turn',
    'return to your hand up to one target creature card in your graveyard',
    'return to your hand target creature card in a graveyard',
    "return that card to its owner's library",
    'return that card to the battlefield tapped under your command',
    'return it to the battlefield tapped and transformed under their control',
    'return it to the battlefield tapped and transformed face down',
    "return this card to its owner's library",
    "return this card from your graveyard to its owner's hand",
    'return this card to your hand',
    "return a land to its owner's hand",
    "return a creature an opponent controls to its owner's hand",
    "return another creature to its owner's hand",
    "return two lands you control to their owners' hands",
    'return a land you control to your hand',
    'return a land you control you own to your hand',
    'return target creature you control to your hand',
    'return any number of target creatures you own to its owner’s hand',
    'return any number of target creatures to your hand',
    'return up to one target creature you own to your hand',
    'return target commander to your hand',
    'return target commander from the battlefield to your hand',
    'return target commander you own from the battlefield to its owner’s library',
    'return target commander you own from your graveyard to your hand',
    'return target creature you own to your hand tapped',
    'return another creature you own to your hand',
    'return two lands you own to your hand',
    "return a land you own to an opponent's hand",
    'return a land you owned to your hand',
    'return a land you control to the battlefield',
    "return ~ to its owner's hand tapped",
    'return ~ to the battlefield',
    "return it to its owner's hand tapped",
    "return them to their owners' hands",
    "return its to its owner's hand",
    "return target creature card from an opponent's graveyard to your hand",
    'return target creature card from a graveyard to your hand',
    'return target creature card from your graveyard to your hand under your control',
    "return up to two target cards from an opponent's graveyard to their hand",
    "return target card from an opponent's graveyard to their hand",
    'return two target cards from your graveyard to their hand',
    'return X target creature cards from a graveyard to your hand',
    "return two target creature cards from a graveyard to its owner's hand",
    "return up to one target creature card from a graveyard to its owner's hand",
    "return all creature cards from a graveyard to its owner's hand",
    "return target creature card from a graveyard to its owner's hand tapped",
    'return X target creature cards from your graveyard to your library',
    'return X target creature cards to your hand',
    'return target creature to the battlefield',
    'return target creature card from a graveyard to the battlefield under his control',
    'return target creature card from a graveyard to the battlefield under your control tapped',
    'return target creature card from your graveyard to the battlefield attacking',
    'return target creature card from a graveyard to the battlefield under your command',
    'return target creature card from a graveyard to the battlefield under their control',
    'return target creature card from your graveyard to the battlefield under their control',
    'return target creature card from a graveyard to the battlefield at the beginning of the next end step',
    "return it to the battlefield under its owner's control with four charge counter on it",
    "return it to the battlefield under its owner's control with one charge counters on it",
    'return the chosen cards to your hand',
    "return the chosen cards to their owners' hands",
    'return the chosen cards to the battlefield under their owners control',
    'return target creature card from your graveyard to your hand attached to that token',
    'return target creature card from your graveyard to the battlefield attached to target creature',
    'return target creature card from your graveyard to the battlefield attached to it',
    'return target creature card from your graveyard to the battlefield attached to those tokens',
    'return target creature card from your graveyard to the battlefield attached to',
    "return target creature card and target land card from an opponent's graveyard to the battlefield",
    'return target creature card and target land card to the battlefield',
    'return it to the battlefield face down tapped',
    "return it from your graveyard to its owner's hand",
    "return it from an opponent's graveyard to the battlefield",
    'return it to the battlefield face up under your control',
    'return target creature card from your graveyard to the battlefield face down',
    'return it to the battlefield transformed under your control',
    'return this card to the battlefield transformed tapped',
    'return this card to the battlefield transformed under their control',
    "return target exiled card with flashback you own to its owner's hand",
    'return target exiled card with flashback you own to the battlefield',
  ],
  parse: single(
    'effect.return',
    choice<{ objects: IrNoun | IrNounList; to: IrZoneSpec; attachTo?: IrNoun }>(
      RETURN_TO_HAND,
      RETURN_SPELL_OR_CREATURE_TO_HAND,
      RETURN_IT_TO_HAND,
      RETURN_IT_FACE_DOWN,
      RETURN_IT_TO_BATTLEFIELD,
      RETURN_CHOSEN,
      RETURN_CHOSEN_OWNED,
      RETURN_TARGET_OWNED,
      RETURN_TARGET_COMMANDER_OWNED,
      RETURN_SAME_NAME,
      RETURN_LIST_FROM_YOUR_GRAVEYARD,
      RETURN_FROM_GRAVEYARD,
      RETURN_TO_YOUR_HAND_TARGET,
      RETURN_DESTINATION_FIRST,
      RETURN_FROM_ANY_GRAVEYARD_TO_OWNERS_HAND,
      RETURN_FROM_AN_OPPONENTS_GRAVEYARD_TO_THEIR_HAND,
      RETURN_THAT_CARD,
      RETURN_THE_CHOSEN_CARDS,
      RETURN_THEM_UNDER_OWNERS_CONTROL,
      RETURN_THOSE_CARDS_TO_HAND,
      RETURN_THIS_CARD,
    ),
    ({ objects, to, attachTo }) => ({
      verb: 'return',
      args: { objects, to, ...(attachTo === undefined ? {} : { attachTo }) },
    }),
  ),
});

/**
 * `effect.counter`: "Counter target spell", "Counter target noncreature spell", "Counter target
 * instant or sorcery spell" (CR 701.6): the spell is a target of the kind its words describe (CR
 * 115.1). "unless its controller pays" and the clauses after it are other rules' business.
 */
export const EFFECT_COUNTER = defineRule<Clauses>({
  id: 'effect.counter',
  family: 'effect',
  leading: ['counter'],
  cites: ['CR 701.6 (Counter)'],
  examples: [
    'counter target spell',
    'counter target noncreature spell',
    'counter target creature spell',
    'counter target instant or sorcery spell',
    'counter target enchantment, instant, or sorcery spell',
    'counter target blue spell',
    'counter target spell with mana value 1',
    // Stage P50 (D-207): a triggered ability or a spell.
    'counter target triggered ability or colorless spell',
    // Issue 100 (Sublime Epiphany): an activated or a triggered ability.
    'counter target activated or triggered ability',
    // Voidmage Husher (CR 602.1, 605.3b): an activated ability, never a mana ability.
    'counter target activated ability',
    // Verdant Command (CR 606.2): a loyalty ability of a planeswalker.
    'counter target loyalty ability of a planeswalker',
    // Ahoy Mateys deck, group 10 (Siren Stormtamer): a spell or an ability that targets you or a creature you control.
    'counter target spell or ability that targets you or a creature you control',
    'counter target spell, activated ability, or triggered ability',
    'counter target instant spell, sorcery spell, activated ability, or triggered ability',
    'counter target instant spell, sorcery spell, or triggered ability',
    // Summary Dismissal (CR 701.6a): every activated and triggered ability on the stack.
    'counter all abilities',
    // Reverse the Polarity (CR 701.6a): every other spell.
    'counter all other spells',
  ],
  rejects: [
    'counter all other abilities',
    'counter target spell unless its controller pays {1}',
    'counter target spell with mana value X or less',
    'counter target creature',
    'counter all spells',
    'counter target spell or ability',
  ],
  parse: single(
    'effect.counter',
    sequence(
      literal('counter '),
      family<IrNoun>('noun', {
        only: [
          'noun.target-spell',
          'noun.target-triggered-ability-or-spell',
          'noun.target-ability-from-source',
          'noun.target-activated-or-triggered-ability',
          // Voidmage Husher: an activated ability alone.
          'noun.target-activated-ability',
          // Verdant Command (CR 606.2): a loyalty ability of a planeswalker.
          'noun.target-loyalty-ability',
          // Summary Dismissal (CR 701.6a): "counter all abilities".
          'noun.all-abilities',
          // Reverse the Polarity: "counter all other spells".
          'noun.all-other-spells',
          // Issue 105 (Disallow).
          'noun.target-spell-activated-or-triggered-ability',
          // Sister of Silence.
          'noun.target-instant-sorcery-spell-or-ability',
          // Ahoy Mateys deck, group 10 (Siren Stormtamer).
          'noun.target-spell-or-ability-targeting-you',
          // Eldrazi Unbound deck, group B (Not of This World).
          'noun.target-spell-or-ability-targeting-your-permanent',
          // Kozilek, the Great Distortion: "Counter target spell with mana value X", read only in an ability whose cost discards a card with mana value X.
          'noun.target-spell-mana-value-of-discarded',
        ],
      }),
    ),
    ([, objects]) => ({ verb: 'counter', args: { objects } }),
  ),
});

/** Succeeds, reading nothing, when the text from here on matches `re`; fails here otherwise. */
function lookahead(re: RegExp): Parser<null> {
  return (ctx, pos) =>
    re.test(ctx.text.slice(pos)) ? { ok: true, value: null, pos } : fail(ctx, pos);
}

/**
 * `effect.counter-unless`: "Counter target spell unless its controller pays {3}", "Counter target
 * noncreature spell unless its controller pays {2}" (CR 701.6 counter; CR 118.12a: "unless" a player
 * pays a cost, that player may pay it as the effect resolves, and CR 608.2d: the choice is the
 * controller of the spell's, not of the counterspell). The cost is plain mana: the engine has no
 * {X} here, and "pays N life" has no line of the corpus yet. Tried before `effect.counter`, whose
 * phrase is a prefix of this one.
 */
export const EFFECT_COUNTER_UNLESS = defineRule<Clauses>({
  id: 'effect.counter-unless',
  family: 'effect',
  leading: ['counter'],
  cites: ['CR 701.6 (Counter)', 'CR 118.12a (Costs)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'counter target spell unless its controller pays {3}',
    'counter target spell unless its controller pays {1}',
    'counter target noncreature spell unless its controller pays {2}',
    'counter target instant or sorcery spell unless its controller pays {1}',
    'counter target creature spell unless its controller pays {2}{U}',
  ],
  rejects: [
    'counter target spell unless its controller pays {X}',
    'counter target spell unless its controller pays 2 life',
    'counter target spell unless its controller pays',
    'counter target spell unless that player pays {3}',
    'counter target spell unless you pay {3}',
    'counter target spell unless its controller pays {R/W}',
    'counter target spell',
    'counter target creature unless its controller pays {3}',
    'counter target spell unless its controller discards a card',
  ],
  parse: single(
    'effect.counter-unless',
    // A line with no "unless" is `effect.counter`'s: failing here at its first word keeps the
    // diagnostic of "Counter target spell with mana value X or less" where the noun rule stopped.
    sequence(
      lookahead(/^counter [^.]*? unless /i),
      literal('counter '),
      family<IrNoun>('noun', { only: ['noun.target-spell'] }),
      literal(' unless its controller pays '),
      spanned(family<IrCost>('cost', { only: ['cost.mana'] })),
    ),
    ([, , objects, , cost]) => ({
      verb: 'counterUnlessPays',
      args: {
        objects,
        cost: {
          kind: 'costList',
          costs: [cost.value],
          span: cost.span,
          rule: 'effect.counter-unless',
        },
      },
    }),
  ),
});

function tapRule(verb: 'tap' | 'untap'): ReturnType<typeof defineRule<Clauses>> {
  const id = `effect.${verb}`;
  return defineRule<Clauses>({
    id,
    family: 'effect',
    leading: [verb],
    cites: ['CR 701.26 (Tap and Untap)'],
    // "Untap it" (stage P15): the pronoun is a target an earlier sentence chose, or `~` in a trigger
    // about itself; the binding pass decides, and an "it" with nothing to mean is not lowered.
    examples:
      verb === 'tap'
        ? [
            'tap target creature',
            'tap all creatures your opponents control',
            'tap ~',
            'tap it',
            'tap another target creature',
            'tap enchanted creature',
            'tap that creature',
          ]
        : [
            'untap target land',
            'untap all lands you control',
            'untap ~',
            'untap it',
            'untap another target artifact',
            'untap target Forest',
            'untap that land',
            'untap all creatures that attacked this turn',
          ],
    rejects:
      verb === 'tap'
        ? ['tap target spell', 'untap target land', 'tap them', 'tap that creatures']
        : ['untap target spell', 'untap them', 'untap that lands', 'untap itself'],
    parse: single(id, sequence(literal(`${verb} `), operands(TAP_OPERANDS, id)), ([, objects]) => ({
      verb,
      args: { objects },
    })),
  });
}

export const EFFECT_TAP = tapRule('tap');
export const EFFECT_UNTAP = tapRule('untap');

export const EFFECT_RULES = [
  // Before the rules that read the first sentence of a choice on their own ("choose an opponent ... That player faces a villainous choice").
  EFFECT_VILLAINOUS_CHOICE,
  // Delina, Wild Mage: the whole table starts like a plain "choose target creature", and is tried first.
  EFFECT_ROLL_FOR_COPY_TOKEN,
  // The Great Work: "exile ~, then return it to the battlefield" starts like the plain exile, and is tried first.
  EFFECT_EXILE_SELF_THEN_RETURN,
  // Season of Gathering: "choose artifact or enchantment. Destroy ..." is one choice with its effect.
  EFFECT_DESTROY_ALL_OF_CHOSEN_KIND,
  // The Cyberman wordings start like the plain turn, put and mill rules, and are tried first.
  ...CYBERMAN_EFFECT_RULES,
  // Necropotence: "exile the top card of your library face down. Put that card into your hand ..." starts like the plain face-down exile, and is tried first.
  ...DELAYED_INTO_HAND_EFFECT_RULES,
  // Urza, Lord High Artificer: "shuffle your library, then exile the top card" starts like the plain shuffle, and is tried first.
  ...SHUFFLE_THEN_EXILE_TOP_EFFECT_RULES,
  // Eldrazi Incursion deck, group G (Ugin, the Ineffable): "exile the top card of your library face down and look at it" starts like the plain exile of the top card, and is tried first.
  ...ELDRAZI_INCURSION_G_EFFECT_RULES,
  // Judith deck (Flameshape): "look at the top two cards of your library and exile them face down" and "for as long as they remain exiled, you may play them if you control a Wizard" start like the plain look and may-play rules, and are tried first.
  ...FLAMESHAPE_EFFECT_RULES,
  // Stalking Leonin: "secretly choose an opponent" and "exile target creature that's attacking you if it's controlled by the chosen player" start like the plain choose and exile rules, and are tried first.
  ...SECRET_PLAYER_EFFECT_RULES,
  ...PROTECTION_FROM_PLAYER_EFFECT_RULES,
  // Finale of Promise (issue 121): the four sentences of its one instruction start like a plain "you may cast", and are tried first.
  ...QUICK_DRAW_FIRST_EFFECT_RULES,
  // Take the Bait: "untap all attacking creatures and goad them" starts like the plain untap rule, and is tried first.
  ...GOAD_FIRST_EFFECT_RULES,
  // Grand Larceny deck, group A: "look at the top card of that player's library, then exile it face down" and "you may play that card for as long as it remains exiled, and ..." start like the plain look, exile and may-play rules, and are tried first.
  ...IMPULSE_EXILE_EFFECT_RULES,
  // Grand Larceny deck, group B: "that player exiles the top card of their library", "target opponent chooses X cards from their hand", "look at that player's hand" and the rest start like the plain player, look and may rules, and are tried first.
  // Lieutenant Nyota Uhura: before `effect.player-exiles-top-of-their-library`, whose phrase is a prefix of the three sentences.
  ...CAST_FREE_BOUNDED_EFFECT_RULES,
  ...EXILE_TOP_X_CAST_EFFECT_RULES,
  ...GRAND_LARCENY_B_EFFECT_RULES,
  ...RETARGET_ROLL_EFFECT_RULES,
  // Vault 21: House Gambit: "reveal up to five nonland cards from your hand".
  ...REVEAL_FROM_HAND_EFFECT_RULES,
  ...PAY_OR_TOP_EFFECT_RULES,
  // The Omenkeel: "that player exiles that many cards from the top of their library" and "you may play lands from among those cards for as long as they remain exiled".
  ...OMENKEEL_EFFECT_RULES,
  // Issue 144 (Grenzo): "until end of turn, you may cast that card and you may spend mana as though it were mana of any color ...", before the plain `effect.may-play`.
  ...F144_FIRST_EFFECT_RULES,
  // Ahoy Mateys deck, group 2 (Hostage Taker, Dire Fleet Daredevil, King Narfi's Betrayal): "you may cast that card ..., and mana of any type can be spent" and "you may exile a card from each graveyard" start like the plain may-play and exile rules, and are tried first.
  ...AHOY_G2_EFFECT_RULES,
  ...MAY_PLAY_ANY_TYPE_EFFECT_RULES,
  // Summon: Esper Valigarmanda (issue 97): "exile an instant or sorcery card from each graveyard" and "you may cast an instant or sorcery card exiled with ~, and mana of any type ...".
  ...VALIGARMANDA_EFFECT_RULES,
  // Ahoy Mateys deck, group 1b (Breeches, Ramirez DePietro): "exile the top card of each of those opponents' libraries", "you may play those cards this turn, and you may spend mana ..." and "you may cast that card for as long as it remains exiled" start like the plain exile, may-play and may-cast rules, and are tried first.
  ...AHOY_G1B_EFFECT_RULES,
  // Brainstealer Dragon: "exile the top card of each opponent's library" and the any-color rider sentence start like the plain exile and "if" rules, and are tried first.
  ...BRAINSTEALER_G9_EFFECT_RULES,
  // Arvinox, the Mind Flail: "exile the bottom card of each opponent's library face down" and the permission sentence for those cards start like the plain exile and "for as long as" rules, and are tried first.
  ...ARVINOX_EFFECT_RULES,
  // Mindleecher: "exile the top card of each opponent's library face down" starts like the plain exile rules, and is tried first.
  ...MINDLEECHER_EFFECT_RULES,
  // Ixhel, Scion of Atraxa: "you may look at and play those cards for as long as they remain exiled, and you may spend mana as though ..." starts like the plain look-and-play rule, and is tried first.
  ...IXHEL_EFFECT_RULES,
  // Wurmquake: "for each opponent with three or more poison counters, you create another one of those tokens" starts like the plain "for each" rules, and is tried first.
  ...ANOTHER_TOKEN_PER_PLAYER_EFFECT_RULES,
  ...FLINT_RIDER_EFFECT_RULES,
  ...LOOK_PUT_BACK_EFFECT_RULES,
  EFFECT_REVEAL_HAND_CHOOSE_DISCARD,
  ...VALKI_EFFECT_RULES,
  // Draconic Domination group D: the discard of the chosen color, the spared permanents and the search that copies; they start like other rules and are tried first.
  ...DRACONIC_D_EFFECT_RULES,
  // Ahoy Mateys deck, group 10: "each creature that convoked ~ connives" and the reveal of each player's top card with a token for each nonland card; they start like other rules on "each" and are tried first.
  ...AHOY_G10_EFFECT_RULES,
  // The keyword action recruit (The Queen of Dale): "you recruit" starts like the plain "you ..." rules and is tried first.
  ...RECRUIT_EFFECT_RULES,
  // Peace Offering deck (issue 112): the offers to each player or each opponent and what follows for those who took them, and Selvala's reveal; they start like other rules on "each" and are tried first.
  ...PEACE_OFFERING_EFFECT_RULES,
  // Eternal Bargain group B: longer than the plain "return a creature card ..." and "choose left or right" their first sentences are.
  ...ETERNAL_BARGAIN_B_EFFECT_RULES,
  ...COPY_EACH_OTHER_TARGET_EFFECT_RULES,
  // Kynaios and Tiro of Meletis (issue 140): "each player may put a land card from their hand onto the battlefield, then each opponent who didn't draws a card"; it starts like other rules on "each".
  ...PLAYERS_PUT_FROM_HAND_EFFECT_RULES,
  // Peace Offering deck, group F (Fisher's Talent): a look at the top card whose land may be revealed, and a token if it was; it starts like other rules on "look" and is tried first.
  ...PEACE_OFFERING_FISHER_EFFECT_RULES,
  // Issue 89 (Animate Dead): the sentences of the Aura that returns the card it enchants start like a plain return, a plain "it ..." and "that creature ...", and are tried first.
  ...AURA_GRAVEYARD_EFFECT_RULES,
  ...PREPARE_EFFECT_RULES,
  ...GRAVEYARD_CHOICE_RULES,
  // D-438, D-439 (Feather, group 3): the copies for each other creature and the exile as a spell resolves start like a plain copy, a plain exile and "that player ...", and are tried first.
  ...FEATHER_G3_EFFECT_RULES,
  // Quandrix Unlimited deck, group I (Unbound Flourishing): "double the value of X" and "copy that spell or ability" start like a plain double and a plain copy, and are tried first.
  ...UNBOUND_I_EFFECT_RULES,
  // Abstruse Archaic (issue 130): "copy target activated or triggered ability you control from a colorless source" starts like a plain copy, and is tried first.
  ...COPY_ABILITY_COLORLESS_EFFECT_RULES,
  // The Peregrine Dynamo (issue 165): the same copy of an ability from "another legendary source that's not a commander" starts like a plain copy, and is tried first.
  ...COPY_ABILITY_LEGENDARY_EFFECT_RULES,
  // Tawnos, Urza's Apprentice: the same copy of an ability from "an artifact source" starts like a plain copy, and is tried first.
  ...COPY_ABILITY_ARTIFACT_EFFECT_RULES,
  // Eldrazi Incursion deck, group D (Ulalek, Fused Atrocity): "copy all spells you control, then copy all other activated and triggered abilities you control" starts like a plain copy, and is tried first.
  ...ELDRAZI_INCURSION_D_EFFECT_RULES,
  // Issue 133 (Diffusion Sliver): "counter that spell or ability unless its controller pays {2}" starts like the plain counter rules, and is tried first.
  ...COUNTER_TRIGGER_EFFECT_RULES,
  // Gisa deck, group 4 (issue 41, D-459, D-460): "Exile it at the beginning of the next end step." and "Put each creature card exiled with ~ onto the battlefield ..." start like a plain
  // exile and a plain put, and "It gains haste." like a gain: tried first.
  ...GISA_G4_EFFECT_RULES,
  ...COMMAND_ZONE_EFFECT_RULES,
  // Landing Party deck, group D (U.S.S. Farragut): "put it on the bottom of your library" starts like the plain put rules and is tried first.
  ...LANDING_PARTY_D_EFFECT_RULES,
  // Veloci-Ramp-Tor deck, group B (issue 137): "Put target card ... exiled with ~ into its owner's graveyard." starts like the plain put rules and is tried first.
  ...VELOCI_B_EFFECT_RULES,
  // Ahoy Mateys deck, group 3: "Exile that token at end of combat.", "Look at defending player's hand. You may put ... tapped and attacking ..." and "Return that creature to its owner's hand at the beginning of the next end step." start like the plain exile, look and return rules, and are tried first.
  ...AHOY_G3_EFFECT_RULES,
  // Nine-Lives Familiar: starts like the plain return rule, and is tried first.
  ...RETURN_FEWER_COUNTERS_EFFECT_RULES,
  // Grime Gorger: "exile up to one card of each card type from defending player's graveyard" starts like the plain exile rules and is tried first.
  ...EXILE_ONE_PER_CARD_TYPE_EFFECT_RULES,
  // Foe-Razer Regent (issue 157): "put two +1/+1 counters on it at the beginning of the next end step" starts like the plain counters rule, and is tried first.
  ...COUNTERS_END_STEP_EFFECT_RULES,
  // Gorgon Recluse: "destroy that creature at end of combat".
  ...DESTROY_AT_END_OF_COMBAT_EFFECT_RULES,
  ...EACH_SIDE_TARGET_EFFECT_RULES,
  // Turf War: "for each player, put a ... counter on target ..." starts like the plain counters rule's leading words, and "that creature's controller gains control of ..." like a plain gain; tried first.
  ...TURF_WAR_EFFECT_RULES,
  ...CHOOSE_CREATURE_AND_OPPONENT_EFFECT_RULES,
  ...NEXT_COMBAT_DAMAGE_EFFECT_RULES,
  // Ahoy Mateys deck, group 7: "Until end of turn, it gains haste and becomes a Pirate in addition to its other types." and "That creature doesn't untap during its controller's untap step for as long as you control ~." start like the plain lead-gain and doesn't-untap rules, and are tried first.
  ...AHOY_G7_EFFECT_RULES,
  ...AHOY_G8_EFFECT_RULES,
  // Espers to Magicite (issue 97): "Choose up to one target creature card exiled this way." starts like the plain choose rules and is tried first.
  ...ESPERS_EFFECT_RULES,
  ...BLACK_GATE_EFFECT_RULES,
  // Prismari deck, group 1 (issue 87, D-638 to D-645): "populate", the sentences about the tokens an instruction just made ("Sacrifice it at the beginning of the next end step.",
  // "Exile them ...", "They gain haste."), "choose any number of target creatures", "choose a token you control" and "~ becomes a copy of ..." start like the plain sacrifice, exile,
  // choose and gain rules, and are tried first.
  // Shredder, Shadow Master: "sacrifice those tokens at end of combat", of which the plain "sacrifice those tokens" of the Prismari rules is a prefix.
  ...SHREDDER_EFFECT_RULES,
  ...COPIES_BLOCKING_ATTACKERS_EFFECT_RULES,
  // The Nipton Lottery: "Choose a creature at random. You gain control of that creature ..." starts like the plain choose rules, and is tried first.
  ...RANDOM_TAKEOVER_EFFECT_RULES,
  // Vault 11: "Each player secretly votes for up to one creature, ..." starts like `effect.secret-vote`, and is tried first.
  ...VOTE_CREATURE_OR_DRAW_EFFECT_RULES,
  ...ROLL_DICE_COUNT_EFFECT_RULES,
  // Mysterious Stranger: "For each graveyard with an instant or sorcery card in it, exile target ..." starts like the for-each rules.
  ...GRAVEYARDS_EXILE_COPY_RANDOM_EFFECT_RULES,
  // Mr. House: the roll plus a die per Treasure mana, and the token that is joined by a Treasure on a high roll; both start like the plain roll and create rules.
  ...ROLL_DIE_PER_TREASURE_MANA_EFFECT_RULES,
  ...TOKEN_INSTEAD_WITH_TREASURE_EFFECT_RULES,
  // Transmutation Font: "create your choice of a Blood token, a Clue token, or a Food token".
  ...TOKEN_YOUR_CHOICE_EFFECT_RULES,
  // V.A.T.S.: "Choose any number of target creatures with equal toughness. Destroy the chosen creatures." starts like `effect.choose-any-number-target`, and is tried first.
  ...VATS_EFFECT_RULES,
  ...PRISMARI_G1_EFFECT_RULES,
  EFFECT_EACH_OTHER_NONTOKEN_BECOMES_COPY,
  ...PUT_END_STEP_EFFECT_RULES,
  ...HATE_MIRAGE_EFFECT_RULES,
  ...HEAVENLY_B_EFFECT_RULES,
  ...SAHEELI_GIFTED_EFFECT_RULES,
  ...WILD_RICOCHET_EFFECT_RULES,
  // Kimahri, Valiant Guardian (CR 707.9b): "have ~ become a copy of that creature, except its name is ~ and it has vigilance and this ability".
  ...KIMAHRI_EFFECT_RULES,
  // Lazav, Dimir Mastermind (CR 707.9b): "have ~ become a copy of that card, except its name is ~, it's legendary in addition to its other types, and it has hexproof and this ability".
  ...LAZAV_EFFECT_RULES,
  ...IRMA_EFFECT_RULES,
  // Prismari deck, group 2 (issue 87, D-647 and later): "for each opponent, create ... tokens that attack that opponent ...", "add ... Until end of turn, you don't lose this mana ...",
  // "exile ~ with three time counters on it" and "exile up to one target ... card from your graveyard and copy it. You may cast the copy ..." start like the plain "for each", add and exile
  // rules, and are tried first.
  // Blue Mage's Cane: "exile ... from defending player's graveyard. If you do, copy it. You may cast the copy by paying {3} rather than paying its mana cost."
  ...COPY_CAST_PAYING_EFFECT_RULES,
  // Issue 110 (Llanowar Loamspeaker): "target land you control becomes a 3/3 Elemental creature with haste until end of turn. It's still a land", before `effect.becomes`, which stops at "3/3".
  ...ANIMATE_LAND_EFFECT_RULES,
  ...PRISMARI_G2_EFFECT_RULES,
  // Buckle Up (Dance of the Manse): "Return ... to the battlefield. If X is 6 or more, those permanents are 4/4 creatures ..." starts like `effect.return` and is tried first.
  ...RETURN_AS_CREATURES_EFFECT_RULES,
  // Neheb, Dreadhorde Champion: "add that much {R}" (the number an earlier instruction counted).
  ...THAT_MUCH_MANA_EFFECT_RULES,
  // Odric, Lunarch Marshal: "creatures you control gain first strike until end of turn if a creature you control has first strike. The same is true for ...".
  // Concerted Effort reads before Odric's rule: a list with a landwalk is its.
  ...CREATURES_SHARE_KEYWORDS_EFFECT_RULES,
  ...SHARE_KEYWORDS_EFFECT_RULES,
  // Symbiotic Swarm deck (issue 200, Majestic Myriarch): "~ gains flying until end of turn if you control a creature with flying. The same is true for ...".
  ...SELF_GAINS_KEYWORDS_EFFECT_RULES,
  // Kathril, Aspect Warper: "put a flying counter on any creature you control if a creature card in your graveyard has flying. Repeat this process for ...".
  ...KEYWORD_COUNTERS_GRAVEYARD_EFFECT_RULES,
  // Selective Adaptation: "reveal the top seven cards of your library. choose from among them a card with flying, ... put one of the chosen cards onto the battlefield, ...".
  ...REVEAL_CHOOSE_KEYWORD_CARDS_EFFECT_RULES,
  ...CHOOSE_NEW_TARGETS_EFFECT_RULES,
  ...RETARGET_SPELL_OR_ABILITY_EFFECT_RULES,
  ...MNEMONIC_DELUGE_EFFECT_RULES,
  ...SPELLTWINE_EFFECT_RULES,
  ...MARDU_SURGE_EFFECT_RULES,
  // Quantum Quandrix (Crafty Cutpurse): "each token that would be created under an opponent's control this turn ..." starts like a plain "each" rule, and is tried first.
  ...TOKEN_CONTROL_EFFECT_RULES,
  ...REDISTRIBUTE_LIFE_EFFECT_RULES,
  // Prismari deck, group 3 (issue 87, D-660 and later): "Exile the top four cards ... in a face-down pile ...", "you may cast a spell from among them without paying its mana cost", "put the rest into
  // your hand", "shuffle your library, then reveal cards ... exile that card ...", "as many times as you choose, you may exile ...", "each player exiles cards ... until they exile a nonland card",
  // "an opponent chooses a nonland card exiled this way" and "whenever a creature you control deals combat damage ... copy the exiled card" start like the plain exile, cast, put, shuffle,
  // each and whenever rules, and are tried first.
  ...PRISMARI_G3_EFFECT_RULES,
  // Bard deck support issue (937): "each opponent exiles cards ... until that player has exiled cards with total mana value N or greater" starts like the plain each rules, and is tried first.
  ...BARD_MISC_EFFECT_RULES,
  // Hylda deck, group 1 (issue 42, D-512, D-513): "for each opponent, tap up to one target creature that player controls" and "tap up to X target nonland permanents, where X is ...
  // scrying this way" start like a plain tap and like the "for each" rules, and are tried first.
  ...HYLDA_G1_EFFECT_RULES,
  // Silverquill deck (Nils): "for each player, put a +1/+1 counter on up to one target creature that player controls" starts like the plain "for each" rules, and is tried first.
  ...NILS_EFFECT_RULES,
  // D-517, D-519 (Hylda deck, group 2): "Those creatures don't untap during ... next untap step" and "Until your next turn, creatures ... enter tapped".
  ...HYLDA_G2_EFFECT_RULES,
  // Lorehold Spirit deck, group 1 (issue 86): "repeat this process once", "exile one of them from your graveyard", "shuffle any number of target cards from your graveyard into your library" and
  // "each creature deals damage to itself equal to its power" start like a plain exile, a plain shuffle and a plain damage, and are tried first.
  ...JESKAI_FLASHBACK_EFFECT_RULES,
  ...LOREHOLD_G1_EFFECT_RULES,
  // Mari, the Killing Quill: "exile it with a hit counter on it" and "remove a hit counter from a card that player owns in exile" start like a plain exile and a plain removal, and are tried first.
  ...EXILE_COUNTERS_EFFECT_RULES,
  // Doom Prevails deck (Kang Prime, Doom's Time Platform): "exile ... with two time counters on it. If it doesn't have suspend, it gains suspend." start like a plain exile, and are tried first.
  ...SUSPEND_GRANT_EFFECT_RULES,
  ...TIME_EFFECT_RULES,
  ...TIMEY_EFFECT_RULES,
  // Issue 279 (Rakdos Charm): "each creature deals 1 damage to its controller" starts like the plain "each" rules, and is tried first.
  ...CONTROLLER_DAMAGE_EFFECT_RULES,
  // Issue 279 (Etali, Primal Storm): "exile the top card of each player's library" starts like the plain exile, and is tried first.
  ...EACH_LIBRARY_EFFECT_RULES,
  ...LIBRARY_ALL_BUT_BOTTOM_EFFECT_RULES,
  ...DAMAGE_BACK_TO_SELF_EFFECT_RULES,
  ...EACH_OF_THOSE_DEALS_BACK_EFFECT_RULES,
  // "Choose target player and another target player. ..." (Cruel Entertainment) starts like the plain "choose target ...", tried first.
  ...TURN_CONTROL_EFFECT_RULES,
  // Lorehold Spirit deck, group 2 (issue 86): "Choose target card exiled with ~. You may cast that card this turn without paying its mana cost. ..." starts like "choose target ...", tried first.
  ...LOREHOLD_G2_EFFECT_RULES,
  ...FOOD_D_EFFECT_RULES,
  // Urianger Augurelt: "look at the top card of your library. you may exile it face down" and "until end of turn, you may play cards exiled with ~. spells you cast this way cost {2} less to cast".
  ...ARCANUM_EFFECT_RULES,
  // Ethereal Valkyrie: "exile a card from your hand face down. It becomes foretold. ...", before the plain exile rules.
  ...FORETELL_EXILE_EFFECT_RULES,
  ...AVENGERS_TRIGGERS_EFFECT_RULES,
  // Federation Fleet deck, group D: "you may reveal the top card of your library. Draw a card if it's an artifact card. If you don't draw a card this way, put two +1/+1 counters on ~."
  ...FEDERATION_D_EFFECT_RULES,
  // Galadriel deck, group 1 (issue 43): "reveal the top card of your library. If ...", "look at the top card ... you may put that card onto the battlefield" and "They become 5/5 Elemental
  // creatures ... They're still lands." start like the plain reveal, look and pronoun rules, and are tried first.
  ...GALADRIEL_G1_EFFECT_RULES,
  // Issue 692 (Embodiment of Fury, Sylvan Awakening): lands that become creatures for a while.
  ...ANIMATE_LANDS_EFFECT_RULES,
  ...GROUP_BECOMES_COPY_EFFECT_RULES,
  // Galadriel deck, group 3 (issue 43): "Exchange control of ~ and target nonland permanent", "counter ... unless its controller pays mana equal to ...", "Draw a card and reveal it.
  // Remove ..." and "Its activated abilities can't be activated this turn." start like the plain counter, draw and pronoun rules, and are tried first.
  // Faceless Menace (issue 202, Sudden Substitution): "Exchange control of target noncreature spell and target creature. Then the spell's controller may choose new targets for it." starts like
  // the plain exchange rule, and is tried first.
  ...EXCHANGE_SPELL_EFFECT_RULES,
  ...SEIZE_CONTROL_EFFECT_RULES,
  ...GALADRIEL_G3_EFFECT_RULES,
  ...FLICKERFORM_EFFECT_RULES,
  ...FAE_DOMINION_EFFECT_RULES,
  // Emet-Selch deck (issue 1101): "counter the chosen spell unless its controller pays {1} for each card in your graveyard".
  ...EMET_SELCH_EFFECT_RULES,
  // CR 402.1: "it deals damage to each opponent equal to the number of cards in that player's hand", before the plain damage rules it starts like.
  ...DAMAGE_HAND_EFFECT_RULES,
  // Treacherous Terrain: "~ deals damage to each opponent equal to the number of lands that player controls", before the plain damage rules it starts like.
  ...DAMAGE_COUNT_OF_PLAYER_EFFECT_RULES,
  ...DRAW_GAP_TO_MOST_EFFECT_RULES,
  ...REMOVE_ALL_OF_THEM_EFFECT_RULES,
  ...DISCARD_UNLESS_SACRIFICE_EFFECT_RULES,
  ...FOR_EACH_CANT_EFFECT_RULES,
  ...DAMAGE_IT_COUNT_EFFECT_RULES,
  // Mercurial Chemister (CR 602.2b): "~ deals damage to target creature equal to the discarded card's mana value", before the plain damage rules it starts like.
  ...DAMAGE_DISCARDED_VALUE_EFFECT_RULES,
  // Ethereal Forager (CR 607.2a, 702.66a): "return an instant or sorcery card exiled with ~ to its owner's hand".
  ...RETURN_TYPED_EXILED_WITH_SELF_EFFECT_RULES,
  // Mob Verdict, Prisoner's Dilemma: damage for the votes received and to the opponents who chose a word, before the plain damage rules they start like.
  ...SECRET_CHOICES_EFFECT_RULES,
  ...DAMAGE_THEIR_CREATURES_EFFECT_RULES,
  ...DAMAGE_RANDOM_OPPONENT_EFFECT_RULES,
  ...DAMAGE_UNPREVENTABLE_EFFECT_RULES,
  ...DAMAGE_MULTIPLIER_EFFECT_RULES,
  ...SPELLS_CANT_BE_COUNTERED_THIS_TURN_EFFECT_RULES,
  ...DESTROY_COUNTERED_SOURCE_EFFECT_RULES,
  // River Song's Diary (issue 1148): "choose one of them at random. You may cast it ..." starts like "choose one of them", and is tried first.
  ...CAST_ELSEWHERE_EFFECT_RULES,
  ...CHOOSE_ONE_OF_THEM_EFFECT_RULES,
  ...PUT_FROM_AMONG_EXILED_EFFECT_RULES,
  ...PUT_ALL_LINKED_EXILED_EFFECT_RULES,
  ...EXILE_INSTEAD_THIS_TURN_RULES,
  ...YAWGMOTH_TURN_RULES,
  ...COMBAT_PARTNERS_RULES,
  ...ADD_MANA_COMBINATION_EFFECT_RULES,
  ...MAY_PLAY_THIS_WAY_FREE_EFFECT_RULES,
  ...EXILE_UNTIL_PUT_REST_BOTTOM_EFFECT_RULES,
  ...STARRIX_EFFECT_RULES,
  ...CAST_AMONG_EXILED_EFFECT_RULES,
  ...LEAD_GAIN_NEXT_TURN_EFFECT_RULES,
  ...CHOOSE_OPPONENT_EFFECT_RULES,
  ...GRAND_LARCENY_C_EFFECT_RULES,
  // Abzan Armor deck, group C (Expel the Interlopers): "Choose a number between 0 and 10."
  ...ABZAN_SPELLS_EFFECT_RULES,
  ...KEEPS_UP_TO_EFFECT_RULES,
  // Celestial Judgment, Sigarda's Vanguard (CR 208.1, 608.2d): the choice of creatures with different powers and "destroy each creature not chosen this way", before `effect.destroy`.
  ...DIFFERENT_POWERS_EFFECT_RULES,
  ...KEEP_DESTROY_REST_EFFECT_RULES,
  ...GAIN_KEYWORD_CHOICE_EFFECT_RULES,
  // Stick Together (CR 700.8d): "each player chooses a party from among creatures they control, then sacrifices the rest" (read quietly: it starts like the other "each player" rules).
  ...PARTY_EFFECT_RULES,
  ...GAIN_KEYWORD_ABILITY_EFFECT_RULES,
  // Undying Malice: a triggered ability given for the turn, the duration at the end of the sentence.
  ...GAIN_ABILITY_TRAILING_EFFECT_RULES,
  // Quandrix Unlimited deck, group D2: "you gain life and draw cards equal to its power".
  ...GAIN_LIFE_AND_DRAW_EFFECT_RULES,
  ...SCYTHE_SPECTER_EFFECT_RULES,
  // Explosion of Riches: "each other player may draw a card".
  ...OPPONENTS_MAY_DRAW_EFFECT_RULES,
  // Quandrix Unlimited deck, group D2: "target player draws X cards plus an additional card for each time they've cast a commander from the command zone this game".
  ...DRAW_COMMANDER_CASTS_EFFECT_RULES,
  // Quandrix Unlimited deck, group D2: "reveal the top X cards ... put all land cards from among them onto the battlefield tapped", "reveal cards until you reveal X land cards".
  ...REVEAL_X_CARDS_EFFECT_RULES,
  ...REVEAL_PUT_FROM_AMONG_EFFECT_RULES,
  // Subjective Reality deck (issue 209): Treasure Hunt, Djinn of Wishes, Aethermage's Touch.
  ...REVEAL_LIBRARY_TOP_EFFECT_RULES,
  ...REVEAL_THAT_MANY_EFFECT_RULES,
  ...REVEAL_NUMBER_SACRIFICED_EFFECT_RULES,
  ...COPY_SPELL_TWICE_EFFECT_RULES,
  // CR 702.44a (Sunburst): "it gains sunburst" of the spell of a cast trigger.
  ...SPELL_GAINS_EFFECT_RULES,
  ...DAMAGE_BATCH_EFFECT_RULES,
  // CR 701.46a (Adapt): "Adapt 4".
  ...ADAPT_EFFECT_RULES,
  // Final Fantasy X counter group A: "support 2", "put those counters on target permanent you control", Rikku's evasion, Together Forever.
  ...COUNTER_GROUP_A_EFFECT_RULES,
  ...AVENGERS_STATICS_EFFECT_RULES,
  // Issue 121 (CR 601.2f, 702.40a, 702.85a): "the next instant or sorcery spell you cast this turn costs {X} less / has storm".
  ...NEXT_SPELL_EFFECT_RULES,
  ...DEFENDER_RAD_ON_CAST_EFFECT_RULES,
  // Will Kenrith (issue 167): "Until your next turn, up to two target creatures each have base power and toughness 0/3 and lose all abilities" and "... spells that player casts cost {2} less to cast".
  ...KENRITH_EFFECT_RULES,
  // Rowan, Scion of War (issue 948): "Spells you cast this turn that are black and/or red cost {X} less to cast, where X is the amount of life you lost this turn."
  ...JUDITH_MANA_EFFECT_RULES,
  // Leyline Dowser (issue 121): "You may put an instant or sorcery card milled this way into your hand."
  ...PUT_MILLED_EFFECT_RULES,
  // Arcane Bombardment (issue 121): exile at random, copy what the permanent exiled.
  ...QUICK_DRAW_EFFECT_RULES,
  // Wondrous Crucible: the nonland card exiled at random and its free copy.
  ...MISHRA_E2_EFFECT_RULES,
  ...KEFKA_EFFECT_RULES,
  ...OWNER_LIBRARY_EFFECT_RULES,
  ...TEN_MASTERS_EFFECT_RULES,
  ...INCUBATE_EFFECT_RULES,
  ...TEN_MOM_EFFECT_RULES,
  ...CAST_MILLED_EFFECT_RULES,
  ...DACK_EFFECT_RULES,
  ...EXILE_TOP_UNTIL_ANOTHER_EFFECT_RULES,
  ...EXILEPLAY_EFFECT_RULES,
  ...MISC1_EFFECT_RULES,
  ...CHOOSE_PER_OPPONENT_EFFECT_RULES,
  ...CONTROLLERS_MAY_EXILE_EFFECT_RULES,
  ...EXILE_GROUP_SEARCH_THAT_MANY_EFFECT_RULES,
  ...OATH_REVEAL_EFFECT_RULES,
  // Shellshock: "For each opponent, choose up to one target creature that player controls. ~ deals X damage to each of those creatures."
  ...CHOOSE_PER_OPPONENT_DAMAGE_EFFECT_RULES,
  // Comet Storm: "Choose any target, then choose another target for each time ~ was kicked. ~ deals X damage to each of them."
  ...KICK_TARGETS_DAMAGE_EFFECT_RULES,
  ...COUNTER_BLITZ_C_EFFECT_RULES,
  ...COUNTER_BLITZ_E_EFFECT_RULES,
  ...SEARCH_PUT_BOTH_EFFECT_RULES,
  ...SEARCH_BARGAIN_CAST_EFFECT_RULES,
  ...REPEAT_UNLESS_EFFECT_RULES,
  ...PAY_IF_ATTACHED_EFFECT_RULES,
  ...SEARCH_INSTEAD_EVIDENCE_EFFECT_RULES,
  ...SEARCH_KICKED_EFFECT_RULES,
  ...REVEAL_CHOSEN_TYPE_EFFECT_RULES,
  ...PAY_OR_CANT_ATTACK_EFFECT_RULES,
  // Champions of Minas Tirith: "that opponent may pay {X}, where X is the number of cards in their hand. If they don't, they can't attack you this combat."
  ...PAY_HAND_OR_CANT_ATTACK_EFFECT_RULES,
  ...REVEAL_UNTIL_OTHER_EFFECT_RULES,
  // Strago and Relm (issue 97): "Target opponent exiles cards from the top of their library until they exile ... You may cast that card without paying its mana cost."
  ...EXILE_UNTIL_CAST_EFFECT_RULES,
  EFFECT_CAST_HAND_OR_GRAVEYARD_FOR_LIFE,
  // Whispersteel Dagger: the permission to cast a spell from the graveyard of the player an event is about, with mana of any color.
  EFFECT_CAST_SPELL_FROM_THAT_PLAYERS_GRAVEYARD_ANY_COLOR,
  // Chainer, Nightmare Adept: "You may cast a creature spell from your graveyard this turn.", one spell from the controller's own graveyard.
  EFFECT_CAST_A_SPELL_FROM_YOUR_GRAVEYARD,
  EFFECT_CHOOSE_TARGETS_RETURN_WITH_COUNTER_ARTIFACTS,
  ...LAND_CREATURE_KEYWORDS_EFFECT_RULES,
  ...BECOMES_LEGENDARY_CREATURE_EFFECT_RULES,
  ...LAND_CREATURE_COLORED_KEYWORDS_EFFECT_RULES,
  ...LAND_CREATURE_COLORLESS_EFFECT_RULES,
  ...TRICKY_TERRAIN_MISC_EFFECT_RULES,
  ...BECOMES_COPY_GRAVEYARD_EFFECT_RULES,
  // Crystalline Resonance (CR 707.9b): "have ~ become a copy of another target permanent until your next turn, except it has this ability".
  ...BECOME_COPY_WITH_THIS_ABILITY_EFFECT_RULES,
  ...BECOMES_COPY_EXCEPT_TYPES_EFFECT_RULES,
  ...EXILE_CARD_WITH_COUNTER_EFFECT_RULES,
  // Curie, Emergent Intelligence: "~ becomes a copy of the exiled creature, except it has ..." starts like the plain `~` rules.
  ...BECOMES_COPY_EXILED_EFFECT_RULES,
  ...OBSCURA_G2_EFFECT_RULES,
  ...RETURN_IT_SELF_GRAVEYARD_EFFECT_RULES,
  ...RETURN_IT_SELF_ATTACKING_EFFECT_RULES,
  ...LAND_CREATURE_ABILITY_EFFECT_RULES,
  ...LAND_CREATURE_UNBLOCKABLE_EFFECT_RULES,
  ...MAY_BECOME_CREATURE_EFFECT_RULES,
  ...YOU_MAY_HAVE_EFFECT_RULES,
  ...SONG_FREYALISE_EFFECT_RULES,
  ...UNTIL_NEXT_TURN_TRIGGER_EFFECT_RULES,
  ...UNTIL_EOT_COMBAT_TRIGGER_EFFECT_RULES,
  ...EXILE_OWN_CREATURE_EFFECT_RULES,
  ...BECOMES_NAMED_CREATURE_EFFECT_RULES,
  // Most Wanted deck, group 1 (Dead Before Sunrise): "Until end of turn, outlaw creatures you control get +1/+0 and gain \"{T}: ...\"".
  ...LEAD_PUMP_GRANT_ABILITY_RULES,
  // Elminster deck (issue 576): "Non-Angel creatures you control gain indestructible until your next turn".
  ...GAIN_NEXT_TURN_EFFECT_RULES,
  // Draconic Dissent deck (issue 167): "Until your next turn, target creature can't be blocked".
  ...GOAD_DRACONIC_EFFECT_RULES,
  // Blame Game deck (Orzhov Advokist): the rider of the counters each player may put on a creature they control.
  ...ADVOKIST_EFFECT_RULES,
  ...GUESS_HAND_CARD_EFFECT_RULES,
  // Blame Game deck (Immortal Obligation): what a creature is held to for as long as it has a counter.
  ...HELD_BY_COUNTER_EFFECT_RULES,
  ...RETURNED_LAND_EFFECT_RULES,
  // Death Toll deck, group C: "reveal the top four cards ... put all land cards revealed this way into your hand", "look at the top three cards ... the rest into your graveyard".
  ...DEATH_TOLL_C_EFFECT_RULES,
  ...DEATH_TOLL_WINTER_EFFECT_RULES,
  // Legends' Legacy deck (issue 165, Heroes' Podium): "look at the top X cards of your library. You may reveal a legendary creature card ...".
  ...LEGENDS_LEGACY_EFFECT_RULES,
  // Eerie Ultimatum (issue 140): "return any number of permanent cards with different names from your graveyard to the battlefield".
  ...EERIE_ULTIMATUM_EFFECT_RULES,
  ...RETURN_TOTAL_MANA_VALUE_EFFECT_RULES,
  ...CHOOSE_LAND_SEARCH_SAME_NAME_EFFECT_RULES,
  // Planeswalker Party deck (Chandra, Awakened Inferno): the damage and the exile of what dies, before the plain damage, which would read the first sentence and leave the rest.
  ...PLANESWALKER_PARTY_EFFECT_RULES,
  EFFECT_FLICKER_END_STEP_CREATURE_COUNTER,
  EFFECT_RETURN_THAT_MANY_SACRIFICED,
  EFFECT_COUNTERED_SOURCE_LOSES_ABILITIES,
  EFFECT_THAT_LAND_GAINS_BASIC_TYPE,
  ...THEN_MAY_RETURN_EFFECT_RULES,
  ...PARTY_TIME_LIBRARY_EFFECT_RULES,
  ...DURNAN_EFFECT_RULES,
  ...MANIFEST_DREAD_EFFECT_RULES,
  ...MANIFEST_COUNTERS_EFFECT_RULES,
  EFFECT_ADD_COUNTERS_GROUPS_OTHER_AND_SELF,
  // Vial Smasher the Fierce: damage to that player or a planeswalker that player controls, before the plain damage rule that would stop at "that player".
  RANDOM_OPPONENT_DAMAGE_RULE,
  // Joyful Stormsculptor, before `effect.damage`, which would stop at "each opponent".
  EFFECT_DAMAGE_OPPONENTS_AND_BATTLES,
  // Firespout: two damage halves with their own tests of the mana spent, before `effect.damage`, which reads the first half only.
  ...DAMAGE_BY_COLOR_EFFECT_RULES,
  EFFECT_DAMAGE,
  EFFECT_DAMAGE_ITSELF,
  EFFECT_DAMAGE_THEM,
  EFFECT_DAMAGE_COUNT,
  ...BITE_RULES,
  // Stage P32 (D-147): fights, doubling, the excess damage of trample, revealing until, casting for free, a token for each, divided damage.
  ...COUNCIL_EFFECT_RULES,
  // Maestros Massacre deck, group 3 (issue 173): copies, piles, friend or foe; before `effect.for-each-create`, whose token phrase would stop at "that creature".
  ...MAESTROS_G3_EFFECT_RULES,
  // Kindred Charge, March of Progress: before `effect.for-each-create`, which would read the first words.
  ...COPY_EACH_CHOSEN_EFFECT_RULES,
  ...DINOSAUR_EFFECT_RULES,
  // Troyan deck, group 4 (issue 337): "Exile the top eight cards of your library. You may put a land card ..." starts like the plain exile of the top cards, and is tried first.
  ...TROYAN_G4_EFFECT_RULES,
  // Quandrix Unlimited deck, group G: "Distribute X +1/+1 counters among any number of target creatures you control".
  ...QUANDRIX_G_EFFECT_RULES,
  ...DISTRIBUTE_AMONG_EFFECT_RULES,
  ...DISTRIBUTE_AMONG_COMMANDERS_EFFECT_RULES,
  // Lathiel: "distribute up to that many +1/+1 counters among any number of other target creatures" (a division of a triggered ability).
  ...UP_TO_THAT_MANY_EFFECT_RULES,
  // Jeskai free-cast cards (issue 100): "look at the top seven cards ... you may cast ... from among them without paying its mana cost".
  ...JESKAI_CASTFREE_EFFECT_RULES,
  // "Counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. You may cast that card ... for as long as it remains exiled": starts like the plain counter.
  ...COUNTER_EXILE_CAST_WHILE_EXILED_EFFECT_RULES,
  ...CAST_MASKED_EFFECT_RULES,
  // Stage P34 (D-152): the top cards exiled and played, an extra combat, Discover, revealing the top card, Behold and the rider of mana.
  // Expert-Level Safe: 'exile the top two cards of your library face down' starts like `effect.exile-top`, and 'you and target opponent each secretly choose 1, 2, or 3' like the plain player rules.
  // Before `effect.exile-top-own-face-down`, which reads the first of its three sentences.
  ...EXILE_FACE_DOWN_PLAY_WHILE_REMAINS_RULES,
  ...SECRET_NUMBERS_EFFECT_RULES,
  ...DRAGON_EFFECT_RULES,
  ...DRAGON_LIBRARY_EFFECT_RULES,
  // Before the plain group gain (`effect.gain-keyword-targets`), which would read the start of the same sentence.
  ...GAIN_CANT_BE_BLOCKED_HASTE_EFFECT_RULES,
  ...KORVOLD_EFFECT_RULES,
  ...IT_HAS_EQUIPMENT_RULES,
  // Tahngarth, First Mate: "choose a player or planeswalker that opponent is attacking. ~ is attacking ..." starts like `effect.choose-a-player`.
  ...CHOOSE_ATTACKED_EFFECT_RULES,
  // Victory Chimes, Spectral Searchlight: the mana a player of the controller's choice gets.
  ...MANA_CHOSEN_PLAYER_EFFECT_RULES,
  // Blinkmoth Urn: "that player adds {C} for each artifact they control".
  ...MANA_THAT_PLAYER_EFFECT_RULES,
  ...MEREN_2_EFFECT_RULES,
  // Baldin, Century Herdmaster: "up to one hundred target creatures each get +0/+X until end of turn".
  ...PUMP_TARGETS_EFFECT_RULES,
  // Valakut Exploration: "you may play that card for as long as it remains exiled", "put them into their owner's graveyard", "~ deals that much damage to each opponent".
  ...EXILED_WITH_EFFECT_RULES,
  // Issue 337 (Finale of Revelation): "you have no maximum hand size for the rest of the game".
  ...FINALE_EFFECT_RULES,
  ...GIDEON_EFFECT_RULES,
  // CR 701.20a, 119.3: 'you and target opponent each reveal the top card of your library. You each lose life ...' starts like the plain player rules, so it is tried first.
  ...REVEAL_TOP_DUEL_EFFECT_RULES,
  ...REVEAL_PAY_LIFE_EFFECT_RULES,
  ...PLAYER_PUTS_GRAVEYARD_CARD_EFFECT_RULES,
  ...SEARCH_OPPONENT_LIBRARY_EFFECT_RULES,
  // Elven Council deck: 'each opponent reveals the top card of their library. If any of those cards shares a card type ...' starts like the plain player rules, so it is tried first.
  ...ELVEN_COUNCIL_REVEAL_EFFECT_RULES,
  ...HEXPROOF_LOSS_EFFECT_RULES,
  ...LOSE_KEYWORDS_EFFECT_RULES,
  ...THAT_SPELL_EFFECT_RULES,
  // Urza's Iron Alliance deck (Vedalken Humiliator): a group of creatures loses all abilities and has base power and toughness.
  ...GROUP_LOSES_ABILITIES_EFFECT_RULES,
  ...CHANGE_TEXT_EFFECT_RULES,
  ...GOAD_EFFECT_RULES,
  // Blame Game deck: suspect, goad for as long as the permanent remains, goad for each opponent, the draw of Nelly Borca.
  ...SUSPECT_EFFECT_RULES,
  // Riders of Rohan deck, group B (Taunt from the Rampart, Call for Aid): the sentences about the group the sentence before named.
  ...RIDERS_B_EFFECT_RULES,
  // Issue 25 (the Niv-Mizzet deck): "shuffle ~ and your graveyard into their owner's library".
  ...NIV_EFFECT_RULES,
  // Quandrix deck: "Target player shuffles up to three target cards from their graveyard into their library".
  // Limit Break deck, group 1 (Zack Fair): "Put ~'s counters on that creature", "attach an Equipment that was attached to ~ to that creature".
  ...LIMIT_BREAK_G1_EFFECT_RULES,
  // Counter Blitz deck, group G (Sin, Unending Cataclysm): "put its counters on target creature you control", "shuffle this card into its owner's library".
  ...COUNTER_BLITZ_G_EFFECT_RULES,
  // Necron Dynasties deck, issue 163 (Lucius the Eternal): "When that creature leaves the battlefield, return this card from exile to the battlefield under its owner's control."
  ...LEAVES_RETURN_THIS_CARD_EFFECT_RULES,
  // Counter Intelligence deck, group 2: "Put those counters on target permanent you control".
  ...COUNTER_INTELLIGENCE_G2_EFFECT_RULES,
  // Counter Intelligence deck, group 3: "~ becomes a copy of target artifact you control", "any number of target ... become 3/3 artifact creatures", "choose any number of permanents you control that had a counter put on them this way" and "those permanents phase out" start like the plain becomes, any-number, choose and those rules.
  ...COUNTER_INTELLIGENCE_G3_EFFECT_RULES,
  ...QUANDRIX_EFFECT_RULES,
  // Endurance (Elemental Incarnation cycle): "up to one target player puts all the cards from their graveyard on the bottom of their library in a random order".
  ...BOTTOM_GRAVEYARD_EFFECT_RULES,
  // Elven Council deck: "target player shuffles their graveyard into their library", "each player searches their library for a basic land card, puts it onto the battlefield, then shuffles".
  ...ELVEN_COUNCIL_EFFECT_RULES,
  ...TOP1500_G6_EFFECT_RULES,
  // Hylda deck, group 3 (issue 42): "shuffle ~ and target creature ... into their owners' libraries".
  ...HYLDA_G3_EFFECT_RULES,
  ...PLAYER_PROTECTION_COLOR_EFFECT_RULES,
  // Hatsune Miku deck (issue 145): "You win the game."
  ...WIN_GAME_EFFECT_RULES,
  // Merciless Rage deck (issue 203), Aeon Engine: "Reverse the game's turn order."
  ...REVERSE_TURN_ORDER_EFFECT_RULES,
  ...FLASH_PERMISSION_EFFECT_RULES,
  // "Until your next turn, you may cast creature spells as though they had flash, and each creature you control enters with an additional +1/+1 counter on it."
  ...TIMED_FLASH_COUNTERS_EFFECT_RULES,
  // Quandrix Unlimited deck: "Until end of turn, any time you could activate a mana ability, you may pay 1 life. If you do, add {C}." (Channel).
  ...PLAYER_MANA_ABILITY_EFFECT_RULES,
  ...SPEND_QUALITIES_EFFECT_RULES,
  // Issue 115 (Eldrazi Temple, Corrupted Crossroads): "Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.", "... a spell with devoid."
  ...ELDRAZI_INCURSION_A_EFFECT_RULES,
  ...NIV_GROUP_2B_B_EFFECT_RULES,
  // D-337: "copy it for each time you've cast your commander from the command zone this game".
  ...NIV_GROUP_3_A_EFFECT_RULES,
  ...NIV_GROUP_3_C_EFFECT_RULES,
  // Dance of the Elements deck: "You may play target Elemental card from your graveyard without paying its mana cost".
  ...GRAVECAST_EFFECT_RULES,
  ...GRAVEYARD_CAST_EFFECT_RULES,
  ...AIRBEND_EFFECT_RULES,
  ...ENDURE_EFFECT_RULES,
  ...CONTROLLER_LOOK_EXILE_EFFECT_RULES,
  ...EXTRA_END_STEP_EFFECT_RULES,
  ...CANT_GAIN_LIFE_EFFECT_RULES,
  ...PLOTTED_EFFECT_RULES,
  ...ANIMATE_FOR_GOOD_EFFECT_RULES,
  ...SEARCH_INSTEAD_EFFECT_RULES,
  // First Flight deck: "for each opponent, you may cast up to one target instant or sorcery card from that player's graveyard without paying its mana cost".
  ...PRIMORDIAL_EFFECT_RULES,
  // Revival Trance deck (issue 97): "starting with the next opponent in turn order, each opponent chooses a creature card in your graveyard that hasn't been chosen".
  ...REVIVAL_TRANCE_EFFECT_RULES,
  // Issue 144 (Goblin Dark-Dwellers, Grenzo): "cast target ... card from your graveyard without paying its mana cost" and "exile the top card of that player's library".
  ...F144_EFFECT_RULES,
  // Revenant Recon deck (Counterpoint): "cast a creature, instant, sorcery, or planeswalker spell from your graveyard with mana value less than or equal to that spell's mana value without paying its mana cost".
  ...GYCAST_EFFECT_RULES,
  // Scions & Spellcraft deck, group G: "cast target instant or sorcery card from your graveyard", paying its mana cost.
  ...OWN_GRAVEYARD_CAST_EFFECT_RULES,
  ...CHOOSE_OPPONENT_LIBRARY_CARD_EFFECT_RULES,
  ...OPPONENT_GRAVEYARD_CAST_EFFECT_RULES,
  // Neyam Shai Murad: "You may have that player return target permanent card from their graveyard to their hand. If you do, that player chooses a permanent card in your graveyard, then you put it onto the battlefield under your control."
  ...RETURN_THEN_CHOSEN_PUT_EFFECT_RULES,
  // Obscura Operation deck, group 3 (Jailbreak).
  ...OBSCURA_G3_EFFECT_RULES,
  ...HASHATON_G7_EFFECT_RULES,
  // D-367: "amass Zombies 1".
  ...HASHATON_GROUP_4_EFFECT_RULES,
  ...BOLSTER_EFFECT_RULES,
  ...ASSIMILATE_EFFECT_RULES,
  // Issue 171 (Bedecked Brokers, group 1): "for each kind of counter ...".
  ...COUNTER_KINDS_EFFECT_RULES,
  ...COUNTER_YOUR_CHOICE_EFFECT_RULES,
  ...VAULT_112_EFFECT_RULES,
  // Issue 171 (Bedecked Brokers, group 2): "choose a kind of counter ...", "put a counter of that kind on ...".
  ...COUNTER_KIND_CHOICE_EFFECT_RULES,
  ...MOVE_COUNTERS_ONTO_THAT_EFFECT_RULES,
  ...SAME_COUNTERS_EFFECT_RULES,
  // Issue 160 (D-627): "Populate".
  ...POPULATE_EFFECT_RULES,
  ...LEARN_EFFECT_RULES,
  ...CLOAK_EFFECT_RULES,
  ...EACH_RETURNS_EFFECT_RULES,
  ...CHOOSE_A_PLAYER_EFFECT_RULES,
  ...DO_ALL_ABOVE_EFFECT_RULES,
  ...EACH_PLAYER_CHOOSES_EXILE_RULES,
  ...EACH_OPPONENT_CHOOSES_GAIN_CONTROL_RULES,
  ...CAST_FREE_HAND_VALUE_EFFECT_RULES,
  // Geode Golem (CR 903.8): "you may cast your commander from the command zone without paying its mana cost".
  ...CAST_COMMANDER_FREE_EFFECT_RULES,
  // Calamity of the Titans, Titan's Presence: "the revealed card's mana value / power".
  ...REVEAL_COMPARE_EFFECT_RULES,
  // Lorwyn Eclipsed (CR 701.68a): "blight 1" as an instruction.
  ...BLIGHT_EFFECT_RULES,
  // Aberrant Return: "Each of them enters with an additional -1/-1 counter on it." after a put onto the battlefield.
  ...ENTERS_WITH_ADDITIONAL_EFFECT_RULES,
  // The Reaper, King No More: "put that card onto the battlefield under your control", before the plain put of counters.
  ...PUT_THAT_CARD_EFFECT_RULES,
  // Command the Dreadhorde: "put them onto the battlefield under your control", the cards an earlier sentence chose from graveyards.
  ...JUDITH_REANIMATE_EFFECT_RULES,
  // Burning Curiosity: "exile the top three cards instead".
  ...EXILE_TOP_INSTEAD_EFFECT_RULES,
  // Avacyn's Judgment: "it deals X damage divided as you choose among those permanents and/or players instead".
  ...DIVIDED_INSTEAD_EFFECT_RULES,
  // Twilight Diviner (Meren deck): "create a token that's a copy of one of them".
  ...COPY_ONE_OF_THEM_EFFECT_RULES,
  // Sliver Swarm deck, group D (issue 133): "Each player chooses a creature type."
  ...SLIVER_D_EFFECT_RULES,
  // Kaito, Dancing Shadow: "return one of them to its owner's hand" and the loyalty permission.
  ...RETURN_ONE_OF_THEM_EFFECT_RULES,
  ...TURN_MANA_TRIGGER_EFFECT_RULES,
  ...RETURN_DIFFERENT_MANA_VALUES_EFFECT_RULES,
  ...RANDOM_NUMBER_MILL_CAST_EFFECT_RULES,
  // Issue 209: "choose a card name" (Predict), "each player chooses a card name. Then ..." (Conundrum Sphinx), Duskmantle Seer's reveal.
  ...CARD_NAMES_EFFECT_RULES,
  ...ADDITIONAL_LAND_EFFECT_RULES,
  ...RAMP_LANDS_EFFECT_RULES,
  // Enduring Enchantments deck, group A (issue 131): "for each creature card exiled this way, you gain 1 life".
  ...ENDURING_SAGAS_EFFECT_RULES,
  // March of Progress: "For each creature chosen this way, create a token that's a copy of it."
  // Painbow deck, group 1 (Jared Carthalion): "For each of them, put a number of +1/+1 counters on it equal to the number of colors it is."
  ...COLOR_COUNTERS_EFFECT_RULES,
  ...MOVE_COUNTERS_EFFECT_RULES,
  ...COUNTER_CHOICE_RULES,
  EFFECT_SEARCH_EXILE_SET_PT,
  ...SEARCH_PAIR_RULES,
  ...ENCHANTED_PLAYER_EFFECT_RULES,
  ...BLOCK_LIMIT_EFFECT_RULES,
  // Issue 160 (D-628): "Each player gains control of all creatures they own."
  ...RETURN_CONTROL_EFFECT_RULES,
  ...POWER_HUNGRY_EFFECT_RULES,
  ...CONTROL_EFFECT_RULES,
  // Nihiloor: "For each opponent, tap up to one untapped creature you control. When you do, gain control of ...".
  ...TAP_FOR_EACH_OPPONENT_EFFECT_RULES,
  // Triumph of Saint Katherine: "Exile it and the top six cards of your library in a face-down pile. If you do, shuffle that pile and put it back on top of your library."
  ...EXILE_PILE_SHUFFLE_EFFECT_RULES,
  // Ghastly Conscription: "Exile all creature cards from target player's graveyard in a face-down pile, shuffle that pile, then manifest those cards."
  ...EXILE_MANIFEST_PILE_EFFECT_RULES,
  // Stage P44 (D-195): "starting with you, each player votes for profit or security".
  ...VOTE_EFFECT_RULES,
  // Issue 17 (Elven Council): "for each Redhorn Pass vote, ...", "each player returns up to two cards ...".
  ...COUNCIL_VOTES_EFFECT_RULES,
  // Secret council (Círdan the Shipwright, Elrond of the White Council, Trap the Trespassers, Erestor of the Council, Model of Unity): secret votes and what the votes came to.
  ...SECRET_VOTES_EFFECT_RULES,
  ...PLANECHASE_EFFECT_RULES,
  EFFECT_CONVOKERS_COUNTER,
  EFFECT_EXILE_ALL_BUT_CONVOKER_TYPES,
  ...THEIR_NEXT_SPELL_EFFECT_RULES,
  EFFECT_SECRET_NUMBER_GUESS,
  // Council's Judgment: a vote for permanents and the exile of those with the most votes.
  ...VOTE_PERMANENTS_EFFECT_RULES,
  // Seize the Spotlight: each opponent chooses a word, then a reward for each player who chose it.
  ...PLAYER_CHOICES_EFFECT_RULES,
  // Zndrsplt's Judgment: you choose friend or foe for each player; friends copy a creature, foes return one.
  ...FRIEND_OR_FOE_EFFECT_RULES,
  // Issue 115 (Benthic Anomaly): "for each opponent, choose a creature that player controls. Create a token that's a copy of one of those creatures, except ...".
  ...CHOOSE_PER_OPPONENT_COPY_EFFECT_RULES,
  // Stage P45 (D-197): "The Ring tempts you."
  ...RING_EFFECT_RULES,
  // CR 726 (From the Catacombs): "You take the initiative."
  ...PLANESWALKER_EFFECT_RULES,
  // Mordenkainen (CR 701.12d): "Exchange your hand and library".
  ...EXCHANGE_HAND_LIBRARY_EFFECT_RULES,
  EFFECT_DAMAGE_BY_IT,
  EFFECT_DAMAGE_IT,
  // Unholy Heat: "~ deals 6 damage instead if ..." (Delirium).
  ...DAMAGE_SELF_INSTEAD_EFFECT_RULES,
  // Aetherdrift energy deck (issue 105): "destroy each permanent chosen this way", whose first words are those of `effect.destroy`.
  ...EACH_PLAYER_CHOOSES_RULES,
  // Mind Seize deck, group B (Eye of Doom, Jeleva).
  ...MIND_SEIZE_B_EFFECT_RULES,
  EFFECT_DESTROY,
  // Stage P70 (D-278): "exile them, then meld them into X" starts like a plain exile and is tried before it.
  ...MELD_EFFECT_RULES,
  // The flicker sentence starts like a plain exile and must be tried first: the first rule that
  // reads a prefix of the text wins, and no rule backtracks into another.
  ...FLICKER_RULES,
  // Issue 104: "exile a creature card from your graveyard" (a card the player chooses), before the plain exile of a target.
  ...GRAVEYARD_COPY_EFFECT_RULES,
  // Squirreled Away deck, group 4: "exile three cards from your graveyard".
  ...SQUIRRELED_G4_EFFECT_RULES,
  // Smirking Spelljacker: "exile target creature spell an opponent controls" starts like `effect.exile`, which would read "exile target creature" and stop, so it is tried first.
  ...EXILE_SPELL_RULES,
  ...EXILE_UNTIL_TARGET_RULES,
  // Divergent Transformations: "exile two target creatures. For each of those creatures, ..." starts like the plain exile, and is tried first.
  ...OPEN_HOSTILITY_B_EFFECT_RULES,
  // Aerial Extortionist (issue 128): before `effect.exile`, which would read only its first sentence.
  ...EXILE_OWNER_CAST_EFFECT_RULES,
  // Change of Plans: "you may have any number of them phase out", before `effect.player` reads "you".
  ...PHASE_OUT_SOME_EFFECT_RULES,
  // Before `effect.exile`, which would read "exile all creatures" and leave " and graveyards".
  EFFECT_EXILE_ALL_AND_GRAVEYARDS,
  // Agatha's Soul Cauldron: two sentences, the first of which `effect.exile` would read alone, so it comes before it.
  EFFECT_EXILE_CARD_THEN_COUNTER,
  EFFECT_EXILE,
  // Witherbloom Witchcraft, group C (issue 190): "return it to the battlefield face down under its owner's control. It's a Forest land".
  ...WITHERBLOOM_C_EARLY_EFFECT_RULES,
  // Harold and Bob, First Numens (Mutant Menace deck): "return it to the battlefield. It's an Aura enchantment with enchant Forest you control and \"...\" ~ loses all other abilities".
  ...RETURN_AS_AURA_EARLY_EFFECT_RULES,
  // Desecrate Reality (Eldrazi Unbound deck, group B): "return a permanent card with an odd mana value from your graveyard to the battlefield", a rule of its own that `effect.return` reads no part of.
  ...UNBOUND_B_EFFECT_RULES,
  // Before the plain draws, whose words are a prefix of these.
  EFFECT_DRAWS_REPEATED_BY_OPPONENT,
  // Before the plain return, whose words are a prefix of these.
  EFFECT_RETURN_OR_TOP_IF_WON,
  EFFECT_RETURN,
  EFFECT_RETURN_SHARING_PERMANENT_TYPE,
  // Before the plain counter: its phrase is a prefix of this one.
  EFFECT_COUNTER_UNLESS,
  EFFECT_COUNTER,
  EFFECT_COPY_SPELL,
  // Stage P38 (D-182): changing the target of a spell or ability with a single target.
  EFFECT_CHANGE_TARGET,
  // Stage P33 (D-150): proliferate, an exile for each opponent, and the sentences about the ability before them.
  ...QUANDRIX_D1_EFFECT_RULES,
  ...ANGEL_EFFECT_RULES,
  ...QUANDRIX_E_EFFECT_RULES,
  ...WITHERBLOOM_A_EFFECT_RULES,
  // Federation Fleet deck, group B: "each player reveals the top card of their library, then draws a card. For each nonland card revealed this way, put a +1/+1 counter on ~."
  ...PARLEY_EFFECT_RULES,
  ...ALEXANDER_EFFECT_RULES,
  ...END_COMBAT_PHASE_EFFECT_RULES,
  ...GRILKA_EFFECT_RULES,
  // Raining Cats and Dogs deck, group 5: Warp World.
  ...CATS_DOGS_G5_EFFECT_RULES,
  // Upgrades Unleashed Neon Dynasty Commander deck, sorceries: Collision of Realms.
  ...UPGRADES_SORCERIES_EFFECT_RULES,
  ...BECOMES_PERMANENTLY_EFFECT_RULES,
  ...REVEAL_TOP_MAY_PUT_EFFECT_RULES,
  ...DEFENDING_EXILES_EFFECT_RULES,
  ...LEAD_BASE_PT_GAINS_EFFECT_RULES,
  // Turtle Power deck (Double Jump): "Until end of turn, it has base power and toughness 5/5."
  ...LEAD_BASE_PT_EFFECT_RULES,
  ...GRANT_PERMANENTLY_EFFECT_RULES,
  // From Cute to Brute deck, group F2 (Cosima): "return ~ to the battlefield with X +1/+1 counters on it".
  ...COSIMA_F2_EFFECT_RULES,
  ...OPPONENT_REVEALS_PUT_EFFECT_RULES,
  // Landing Party deck: Chief Montgomery Scott, before `effect.put-from-hand`, whose phrase is a prefix of the two sentences.
  ...LANDING_PARTY_EFFECT_RULES,
  // Issue 144 (Throne of Eldraine): the two sentences that restrict mana to the chosen color.
  ...THRONE_EFFECT_RULES,
  // Prototype Portal: "exile an artifact card from your hand", "X is the mana value of that card".
  ...PROTOTYPE_PORTAL_EFFECT_RULES,
  // CR 106.6 (Jegantha, the Wellspring): "This mana can't be spent to pay generic mana costs."
  ...MANA_NOT_GENERIC_EFFECT_RULES,
  // D-362 (Hashaton, group 8): "Choose target creature card in your graveyard.", before `effect.choose-target` of the Vraska rules, which reads "choose target creature".
  ...HASHATON_G8_EFFECT_RULES,
  // Vampiric Bloodline, group F: "return two of them at random to the battlefield and put the other on the bottom of your library".
  ...VAMPIRIC_BLOODLINE_F_EFFECT_RULES,
  // D-385 (Hashaton, group 5): "for each token you control of the chosen type that entered this turn, create a token that's a copy of it", before the "for each" rules of the Vraska rules.
  ...HASHATON_G5_EFFECT_RULES,
  // Stage P50 (D-207): "remove all counters from it".
  ...VRASKA_EFFECT_RULES,
  // Kamiz, Obscura Oculus (CR 608.2d): "choose another attacking creature with lesser power".
  ...KAMIZ_EFFECT_RULES,
  // Haunted One: "it and other creatures you control that share a creature type with it each get +2/+0 and gain undying until end of turn".
  ...TYPE_SHARERS_EFFECT_RULES,
  ...DOD_STATICS_EFFECT_RULES,
  // Stage P69 (D-256, D-257): the Bruna deck, "Do this only once each turn" and "pay {X}, where X is less than or equal to the amount of life you gained".
  ...BRUNA_EFFECT_RULES,
  // Mortarion, Daemon Primarch: "X can't be greater than the amount of life you lost this turn.", the limit of the offer below.
  ...X_AT_MOST_EFFECT_RULES,
  // Rose Room Treasurer: "pay {X}", the offer whose "When you do, ..." reads X.
  ...PAY_X_REFLEXIVE_EFFECT_RULES,
  ...JOIN_FORCES_EFFECT_RULES,
  // Flameblast Dragon: "pay {X}{R}", the offer whose "If you do, ..." reads X.
  ...PAY_X_PLUS_EFFECT_RULES,
  // D-270: "return the exiled cards to their owners' hands" (Angel of Serenity).
  ...CROSS_ZONE_EFFECT_RULES,
  // Stage P69 (D-271): rolling a die, "roll a four-sided die".
  ...ARDEN_EFFECT_RULES,
  ...COIN_COUNT_EFFECT_RULES,
  // Revivify (CR 706.3): "return those cards ..." in a row of a results table.
  ...DICE_TABLE_EFFECT_RULES,
  // Berserker's Frenzy (CR 509.1): the rows of its table.
  ...BERSERKER_EFFECT_RULES,
  // Open Hostility deck: Brutal Hordechief and Breath of Fury.
  ...OPEN_HOSTILITY_A_EFFECT_RULES,
  ...VEHICLE_ANIMATE_EFFECT_RULES,
  ...CLASH_DEFENDING_EFFECT_RULES,
  // Locke, Treasure Hunter (issue 97): "you may cast a spell from among those cards".
  ...LOCKE_EFFECT_RULES,
  // Stage P69 (D-276): "It gains \"You can't lose the game and your opponents can't win the game.\"" with no duration.
  ...GRANTED_STATIC_EFFECT_RULES,
  // Stage P69 (D-272): Dawnbreak Reclaimer, "choose a creature card in an opponent's graveyard, then that player chooses ...".
  ...DAWNBREAK_EFFECT_RULES,
  // Stage P68 (D-229): the Hofri Ghostforge deck.
  ...HOFRI_EFFECT_RULES,
  // Corrupting Influence deck, group 4 (issue 152): Expand the Sphere.
  ...EXPAND_SPHERE_EFFECT_RULES,
  // CR 719.3a (Case cards): "~ becomes solved", the effect of "To solve".
  ...CASE_EFFECT_RULES,
  // Deck support issue 578 (Enduring Tenacity): "It's an enchantment." after the return of a card.
  ...ENDURING_EFFECT_RULES,
  ...CHOOSE_COPY_PAY_EFFECT_RULES,
  // Issue 258 (D-585): "Target player adds three mana of the chosen color for each artifact sacrificed this way", the sentence after "Choose a color.".
  ...CHOSEN_COLOR_MANA_EFFECT_RULES,
  // CR 105.2, 605.3b (Faeburrow Elder): "for each color among permanents you control, add one mana of that color".
  ...COLORS_AMONG_MANA_EFFECT_RULES,
  // Gisa deck, group 3 (issue 41, D-484): "each opponent chooses a permanent they control of each permanent type and sacrifices the rest".
  ...GISA_G3_EFFECT_RULES,
  // Witherbloom Witchcraft, group C (issue 190): "for each permanent type, return up to one card of that type from your graveyard to the battlefield".
  ...WITHERBLOOM_C_EFFECT_RULES,
  // D-393, D-394 (Hashaton, group 9): the body of Rona, Tolarian Obliterator.
  ...HASHATON_G9_EFFECT_RULES,
  // Planar Portal deck, exile-and-cast group 1: "that player exiles a card from their hand", "exile cards equal to its power from the top of its owner's library", "you may cast spells from among them".
  ...EXILECAST1_EFFECT_RULES,
  ...DANITHA_G1B_EFFECT_RULES,
  // Death Toll deck, group B: "choose a card at random in your graveyard", "return two creature cards at random from your graveyard to the battlefield".
  ...DEATH_TOLL_B_EFFECT_RULES,
  ...RANDOM_OPPONENT_GRAVEYARD_EFFECT_RULES,
  EFFECT_RETURN_GREATEST_POWER_CARD_TO_HAND,
  // Issue 26 (D-411): "you may put a land card from among them into your hand" after a mill.
  ...DANITHA_G2_EFFECT_RULES,
  // Undead Unleashed deck, groups 7 and 8: "exile up to two creature cards put into graveyards this way" after a mill by each player.
  ...UNDEAD_UNLEASHED_D_EFFECT_RULES,
  // Undead Unleashed deck, group 10: "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control."
  ...UNDEAD_UNLEASHED_F_EFFECT_RULES,
  // Undead Unleashed deck, group 9: "~ becomes a copy of that card, except it has this ability" after the exile of a card from among the cards milled.
  ...UNDEAD_UNLEASHED_E_EFFECT_RULES,
  // Galadriel deck, group 2 (D-542): "put up to two land cards from among them into your hand".
  ...GALADRIEL_G2_EFFECT_RULES,
  ...DANITHA_G4_EFFECT_RULES,
  ...HAVE_PUMP_OTHERS_EFFECT_RULES,
  // Elven Council deck (issue 98): "Until end of turn, other Elves you control gain vigilance and get +1/+1 for each +1/+1 counter on ~."
  ...HALDIR_EFFECT_RULES,
  // Ashling, the Limitless: "The token gains haste until end of turn."
  ...THE_TOKEN_EFFECT_RULES,
  // Food and Fellowship deck, group B (Motivated Pony): "..., untap those creatures and they get an additional +2/+2 until end of turn."
  ...PUMP_THOSE_EFFECT_RULES,
  ...PUMP_UNBLOCKABLE_EFFECT_RULES,
  ...COPY_CHOSEN_TOKEN_EFFECT_RULES,
  // Mirkwood Trapper: "that player chooses an attacking creature".
  ...PLAYER_CHOOSES_ATTACKER_EFFECT_RULES,
  // Issue 27 (D-445, D-446): "Monstrosity 5" and the second damage of "~ deals 4 damage to X and 2 damage to Y".
  ...FEATHER_G2_EFFECT_RULES,
  ...HARNESS_EFFECT_RULES,
  // Issue 41 (D-481): "you may have target player lose life equal to the number of Zombies on the battlefield".
  ...GISA_G5_EFFECT_RULES,
  // Issue 223: Chain of Vapor's copy for a land, Yidris's cascade for the spells from the hand.
  ...ENTROPIC_EFFECT_RULES,
  // Issue 144: "you may have ~ deal 1 damage to target player or planeswalker".
  ...HAVE_DAMAGE_EFFECT_RULES,
  // Feather deck, group 1 (issue 27, D-451, D-457): protection for the turn (before `effect.gain-keyword`, which refuses it) and "Until end of turn, double target creature's power and it gains first strike.".
  ...FEATHER_G1_EFFECT_RULES,
  ...CHOSEN_COLOR_SHIELD_EFFECT_RULES,
  // D-303: "Reveal the top five cards of your library. An opponent separates those cards into two piles. ..." (three sentences kept together).
  ...PILES_EFFECT_RULES,
  ...SEARCH_REPEAT_EFFECT_RULES,
  ...SELF_BASE_PT_EFFECT_RULES,
  ...RANDOM_PILES_EFFECT_RULES,
  // D-396 (CR 701.20a): "Reveal the top five cards of your library. You may put a creature or enchantment card from among them into your hand. Put the rest into your graveyard."
  ...REVEAL_TAKE_EFFECT_RULES,
  ...LOOK_ELSE_EFFECT_RULES,
  ...REVEAL_UNTIL_CAST_EFFECT_RULES,
  ...HAND_BOTTOM_ANY_EFFECT_RULES,
  // Gisa and Geralf deck (Stillness in Motion): "put five cards from your graveyard on top of your library in any order".
  ...GRAVEYARD_TOP_EFFECT_RULES,
  ...FAMILY_MATTERS_C_EFFECT_RULES,
  ...LIBRARY_TOP_EFFECT_RULES,
  ...LOOK_TOP_X_CAST_FREE_EFFECT_RULES,
  // Stage P31 (D-140): before `effect.tap`, which reads "tap" and stops at the count.
  ...ARTIFACT_EFFECT_RULES,
  EFFECT_TAP,
  EFFECT_UNTAP,
  EFFECT_ADD_ADDITIONAL_MANA,
  EFFECT_CONTROLLER_ADDS_ADDITIONAL_MANA,
  // Mirari's Wake, Vorinclex: "add one mana of any type that land produced", before `effect.add-mana`.
  ...PRODUCED_TYPE_MANA_EFFECT_RULES,
  ...ADD_MANA_POWER_EFFECT_RULES,
  ...REVEAL_UNTIL_ATTACH_EFFECT_RULES,
  ...ADD_MANA_GREATEST_POWER_EFFECT_RULES,
  ...ADD_MANA_SACRIFICED_VALUE_EFFECT_RULES,
  EFFECT_ADD_MANA,
  // The sentence before "Add an amount of mana of that color equal to your devotion to that color" (Nykthos, Shrine to Nyx).
  // Bathe in Light: the two sentences, before `effect.choose-color`, which reads the first alone.
  EFFECT_CHOOSE_COLOR_GAIN_PROTECTION,
  EFFECT_CHOOSE_COLOR,
  EFFECT_CHOOSE_CREATURE_TYPE,
  // Before `effect.player` and `effect.draw`: "you draw a card" is a prefix of the delayed draw (stage P26).
  ...DELAYED_RULES,
  // Overencumbered: "enchanted opponent creates a Clue token, a Food token, and a Junk token" starts like `effect.player`, and is tried first.
  ...PLAYER_THREE_TOKENS_EFFECT_RULES,
  // Overencumbered: "that player may pay {1} for each artifact they control. If they don't, creatures can't attack this combat." starts like `effect.player`, and is tried first.
  ...PAY_COUNT_OR_CANT_ATTACK_EFFECT_RULES,
  ...MAY_PAY_ELSE_EFFECT_RULES,
  ...PLAYER_HALF_EFFECT_RULES,
  EFFECT_PLAYER,
  EFFECT_DRAW,
  // CR 701.49: "Venture into the dungeon."
  EFFECT_VENTURE,
  // Before `effect.discard`: "discard their hand" has no number of cards.
  EFFECT_DISCARD_HAND,
  EFFECT_DISCARD,
  EFFECT_LIFE,
  EFFECT_PLAYER_LOCK,
  EFFECT_PLAYER_PROTECTION,
  // Synth Eradicator (CR 107.14): "you may get {E}{E}".
  EFFECT_ENERGY,
  // CR 122.1i: "you may get two rad counters".
  EFFECT_RAD,
  EFFECT_MANIFEST,
  EFFECT_MILL,
  EFFECT_SHUFFLE,
  ...SACRIFICE_RULES,
  // Federation Fleet deck, group A (Seek out): "one or two target creatures each get ... and gain ...", counters on two optional targets (read quietly: they share words with the
  // older counter and pump rules and must not move where a line they do not read stops).
  ...SEEK_OUT_EFFECT_RULES,
  // Federation Fleet deck, group E (Unification, U.S.S. Stargazer): the owner draws then shuffles the creature in; the delayed exile of a token at end of combat.
  ...FLEET_E_EFFECT_RULES,
  // Extra turns (CR 500.7): "Take an extra turn after this one."
  ...EXTRA_TURN_EFFECT_RULES,
  // Federation Fleet deck, group F: "Until your next turn, creatures can't attack you.", the delayed return of two exiled cards, a commander into the hand, Tuvok's choice of attackers,
  // Troi's free cast (read quietly, as the rules around them).
  ...FEDERATION_F_EFFECT_RULES,
  // Abzan Armor deck, group A: "can attack this turn as though it didn't have defender", "assigns combat damage equal to its toughness rather than its power".
  ...COMBAT_RULE_EFFECT_RULES,
  ...COUNTER_RULES,
  ...EARTHBEND_RULES,
  ...TOKEN_EFFECT_RULES,
  ...PUMP_RULES,
  ...GAIN_RULES,
  // Flare of Fortitude: "Until end of turn, your life total can't change, and permanents you control gain hexproof and indestructible."
  ...LIFE_TOTAL_LOCK_RULES,
  // Everyone's Invited deck (issue 142), group 1: "target creature gains all creature types until end of turn".
  ...ALL_CREATURE_TYPES_RULES,
  ...RESTRICT_RULES,
  ...BECOMES_RULES,
  ...WHILE_COUNTER_PT_RULES,
  // Moon Girl and Devil Dinosaur: "Until end of turn, ~'s base power and toughness become 6/6 and they gain trample."
  ...LEAD_SELF_BASE_PT_RULES,
  // Most Wanted deck, group 2 (Vihaan, Goldwaker): "have Treasures you control become 3/3 Construct Assassin artifact creatures in addition to their other types until end of turn".
  ...HAVE_GROUP_BECOMES_RULES,
  ...GROUP_BASE_PT_RULES,
  ...GROUP_BASE_PT_SOURCE_RULES,
  // Yavimaya Dryad: a search whose card enters under the control of a target player (before `effect.search`, which would stop at "under").
  ...SEARCH_CONTROLLED_RULES,
  ...SEARCH_RULES,
  ...SEARCH_TOP_RULES,
  ...PREVENT_RULES,
  // Prismatic Strands (CR 608.2d): the sources of the color chosen as it resolves.
  ...PREVENT_CHOSEN_COLOR_EFFECT_RULES,
  ...EVASIVE_C_EFFECT_RULES,
  ...TRANSFORM_RULES,
  ...ATTACH_RULES,
  // Heavenly Blademaster, Bruna, Light of Alabaster: "any number of" Auras and Equipment attached to the permanent with the ability (before effect.attach reads less of the line).
  ...ATTACH_ANY_NUMBER_RULES,
  ...CAST_DISCARDED_RULES,
  // Estrid, the Masked: "then do the same for Aura cards".
  EFFECT_DO_THE_SAME_FOR,
  // Cass, Hand of Vengeance: the Auras and Equipment that were attached to a permanent that died.
  ...ATTACHED_CARDS_RULES,
  ...LIBRARY_RULES,
  // Before the general put-from-hand rule, which would read only the start of "... onto the battlefield attached to it" (Holy Avenger).
  ...AURA_PER_TOKEN_EFFECT_RULES,
  ...PUT_RULES,
  ...PUT_ANY_GRAVEYARD_RULES,
  ...RECURSION_EFFECT_RULES,
  ...GRELL_EFFECT_RULES,
  ...ABOLETH_EFFECT_RULES,
  ...REGENERATE_RULES,
  EFFECT_PAY,
  // Aetherdrift energy deck (issue 105): "pay one or more {E}".
  EFFECT_PAY_ENERGY_ANY,
  // Vial Smasher the Fierce: "choose an opponent at random" and damage to that player or a planeswalker they control; after the rules that read longer sentences starting the same way
  // ("Choose an opponent at random that ~ didn't attack ...").
  ...RANDOM_OPPONENT_EFFECT_RULES,
  // Wildfire Devils: a player chosen at random exiles an instant or sorcery card from their graveyard; a copy of it may be cast.
  ...WILDFIRE_DEVILS_EFFECT_RULES,
  ...OWNER_SHUFFLE_EXILE_EFFECT_RULES,
  ...XANDERS_PACT_EFFECT_RULES,
  // Florian, Voldaren Scion: the look at the top cards by the life the opponents lost, one exiled and played this turn.
  ...FLORIAN_EFFECT_RULES,
  // Sadistic Shell Game: each player chooses a creature the controller doesn't control, then those creatures are destroyed.
  ...SHELL_GAME_EFFECT_RULES,
  // Aspiring Champion: "reveal cards ... until you reveal a creature card. Put that card onto the battlefield, then shuffle the rest into your library".
  ...REVEAL_UNTIL_SHUFFLE_EFFECT_RULES,
  // Explorers of the Deep deck, group D (Bygone Marvels, Memory): "copy ~ twice" of the spell's own cast trigger, "each player shuffles their hand and graveyard into their library, then draws".
  ...STACK_SPELLS_D_EFFECT_RULES,
  // Virtue and Valor deck, group B (Retether): "Only creatures can be enchanted this way.", the rider of a return of Aura cards.
  ...ENCHANT_ONLY_RIDER_EFFECT_RULES,
  // Virtue and Valor deck, group B (Liberated Livestock): "For each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it."
  ...OBSCURA_G2_LATE_EFFECT_RULES,
  // Science! (Fallout) deck (Bottle-Cap Blast): "If excess damage was dealt to a permanent this way, create that many tapped Treasure tokens."
  ...EXCESS_TREASURE_EFFECT_RULES,
];
