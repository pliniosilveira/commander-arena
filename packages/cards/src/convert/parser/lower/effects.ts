/**
 * Clause lowerings: one per IR verb, each declaring the engine features it needs. The grammar
 * understands more than the engine runs; `needs` is what turns the difference into a precise
 * "recognised, not runnable" diagnostic (D-063, D-068).
 */

import type {
  Ability,
  Amount,
  CardType,
  ChooseSelector,
  Color,
  Cost,
  Effect,
  ManaColor,
  ManaProduction,
  ObjectFilter,
  ObjectRef,
  PlayerSelector,
  TargetSpec,
  TokenDefinition,
  TokenSpec,
} from '@commander-arena/engine';
import type { IrClause, IrManaSpec, IrNoun, IrToken, IrZoneSpec } from '../ir/types';
import { keywordKind, landwalkOf, plainKeyword } from '../rules/keyword/vocabulary';
import { ABZAN_SPELLS_LOWERINGS } from './abzan-spells';
import { ADAPT_LOWERINGS } from './adapt';
import { ADD_MANA_COMBINATION_LOWERINGS } from './add-mana-combination';
import { ADDITIONAL_LAND_LOWERINGS } from './additional-land';
import { AHOY_G3_LOWERINGS } from './ahoy-g3';
import { AHOY_G7_LOWERINGS } from './ahoy-g7';
import { AHOY_G8_LOWERINGS } from './ahoy-g8';
import {
  AHOY_G10_LOWERINGS,
  revealCopyCreaturesLowering,
  revealEachTokenLowering,
} from './ahoy-g10';
import { AIRBEND_LOWERINGS } from './airbend';
import { ALEXANDER_LOWERINGS } from './alexander';
import { lowerAmount } from './amounts';
import { ANGEL_LOWERINGS } from './angels';
import { ANIMATE_FOR_GOOD_LOWERINGS } from './animate-for-good';
import { ARCANUM_LOWERINGS } from './arcanum';
import { ARDEN_LOWERINGS } from './arden';
import { ASSIMILATE_LOWERINGS } from './assimilate';
import { ATTACH_ANY_NUMBER_LOWERINGS } from './attach-any-number';
import { ATTACHED_CARDS_LOWERINGS } from './attached-cards';
import { AURA_GRAVEYARD_LOWERINGS } from './aura-graveyard';
import { lowerAuraToken } from './aura-token';
import { AVENGERS_STATICS_LOWERINGS } from './avengers-statics';
import { AVENGERS_TRIGGERS_LOWERINGS } from './avengers-triggers';
import { BARD_MISC_LOWERINGS } from './bard-misc';
import { BECOME_COPY_EXCEPT_TYPES_LOWERINGS } from './become-copy-except-types';
import { BECOME_COPY_EXILED_LOWERINGS } from './become-copy-exiled';
import { BECOME_COPY_GRAVEYARD_LOWERINGS } from './become-copy-graveyard';
import { BECOMES_NAMED_CREATURE } from './becomes-named';
import { BECOMES_PERMANENTLY_LOWERINGS } from './becomes-permanently';
import { BERSERKER_LOWERINGS } from './berserker';
import { BLIGHT_LOWERINGS } from './blight';
import { BLOCK_LIMIT_LOWERINGS } from './block-limits';
import { BOLSTER_LOWERINGS } from './bolster';
import { BOTTOM_GRAVEYARD_LOWERINGS } from './bottom-graveyard';
import { CANT_GAIN_LIFE_LOWERINGS } from './cant-gain-life';
import { CARD_NAMES_LOWERINGS } from './card-names';
import { CASE_LOWERINGS } from './case-solved';
import { CAST_DISCARDED_LOWERINGS } from './cast-discarded';
import { CAST_ELSEWHERE_LOWERINGS } from './cast-elsewhere';
import { CAST_FREE_BOUNDED_LOWERINGS } from './cast-free-bounded';
import { CAST_HAND_OR_GRAVEYARD_FOR_LIFE } from './cast-hand-graveyard-life';
import { CAST_MASKED_LOWERINGS } from './cast-masked';
import {
  MAY_CAST_SPELL_FROM_THAT_PLAYERS_GRAVEYARD,
  MAY_CAST_SPELL_FROM_YOUR_GRAVEYARD,
} from './cast-spell-that-players-graveyard';
import { CATS_DOGS_G5_LOWERINGS } from './cats-dogs-g5';
import { CHANGE_TARGET } from './change-target';
import { CHOOSE_A_PLAYER_LOWERINGS } from './choose-a-player';
import { CHOOSE_COPY_PAY_LOWERINGS } from './choose-copy-pay';
import { CHOOSE_CREATURE_AND_OPPONENT_LOWERINGS } from './choose-creature-and-opponent';
import { CHOOSE_LAND_SEARCH_SAME_NAME_LOWERINGS } from './choose-land-search-same-name';
import { CHOOSE_NEW_TARGETS_LOWERINGS } from './choose-new-targets';
import { CHOOSE_NEW_TARGETS_OF_TARGET_LOWERINGS } from './choose-new-targets-of-target';
import { CHOOSE_ONE_OF_THEM_LOWERINGS } from './choose-one-of-them';
import { CHOOSE_PER_OPPONENT_LOWERINGS } from './choose-per-opponent';
import { CHOOSE_PER_OPPONENT_COPY_LOWERINGS } from './choose-per-opponent-copy';
import { CHOSEN_COLOR_MANA_LOWERINGS } from './chosen-color-mana';
import { EVADE_CHOSEN_COLOR, SHIELD_FROM_CHOSEN_COLOR } from './chosen-color-shield';
import { CLASH_DEFENDING_LOWERINGS } from './clash-defending';
import { amountArg, arg, type Effects, eachObject, failure, operand } from './clauses';
import { CLOAK_LOWERINGS } from './cloak';
import { COIN_COUNT_LOWERINGS } from './coin-counts';
import { COLOR_COUNTERS_LOWERINGS } from './color-counters';
import { RETURN_COMBAT_PARTNERS } from './combat-partners';
import { COMMAND_ZONE_LOWERINGS } from './command-zone';
import { lowerCondition } from './conditions';
import {
  BECOMES,
  BECOMES_CHOSEN_BASIC_LAND_TYPE,
  BECOMES_CHOSEN_CREATURE_TYPE,
  BECOMES_CREATURE_GROUP,
  CANT_BE_BLOCKED_BY_CHOSEN_PLAYER,
  CHANGE_TEXT,
  CHOOSE_OPPONENT,
  CHOOSE_PLAYER,
  DELAYED_PUT_THAT_CARD,
  DELAYED_RETURN,
  DELAYED_RETURN_AT_UPKEEP,
  DELAYED_RETURN_THIS_CARD,
  DELAYED_RETURN_THIS_CARD_ATTACHED,
  DELAYED_RETURN_TO_BATTLEFIELD,
  DELAYED_RETURN_TO_HAND,
  FLICKER,
  GAIN_ALL_CREATURE_TYPES,
  GRANT_KEYWORD,
  LOSE_ALL_ABILITIES,
  LOSE_ALL_CREATURE_TYPES,
  LOSE_HEXPROOF_SHROUD,
  LOSE_KEYWORDS,
  MAY_BECOME_CREATURE,
  RESTRICT,
  SET_PT,
} from './continuous';
import {
  DELAYED_TAP_ON_CONTROL_LOST,
  ENTER_ATTACKING_THIS,
  EXCHANGE_CONTROL_OF_ALL,
  GAIN_CONTROL,
  GAIN_CONTROL_WHILE_COUNTER,
} from './control';
import { CONTROLLER_DAMAGE_LOWERINGS } from './controller-damage';
import { CONTROLLERS_MAY_EXILE_LOWERINGS } from './controllers-may-exile';
import { CONVOKE_LOWERINGS } from './convoke';
import { lowerCopyToken } from './copies';
import { COPIES_BLOCKING_ATTACKERS_LOWERINGS } from './copies-blocking-attackers';
import { COPY_CAST_PAYING_LOWERINGS } from './copy-cast-paying';
import { COPY_CHOSEN_TOKEN_LOWERINGS } from './copy-chosen-token';
import { COPY_EACH_CHOSEN_LOWERINGS } from './copy-each-chosen';
import { COPY_EACH_OTHER_TARGET_LOWERINGS } from './copy-each-other-target';
import { COPY_LOYALTY_LOWERINGS } from './copy-loyalty';
import { COPY_ONE_OF_THEM_LOWERINGS } from './copy-one-of-them';
import {
  COPY_SPELL,
  COUNTER_THAT_SPELL,
  EXILE_ON_RESOLVE,
  PAY_TO_COPY,
  RETURN_THAT_SPELL,
  SACRIFICE_LAND_TO_COPY,
} from './copy-spell';
import { lowerCost } from './costs';
import { COUNCIL_VOTES_LOWERINGS } from './council-votes';
import { COUNTER_BLITZ_C_LOWERINGS } from './counter-blitz-c';
import { COUNTER_BLITZ_E_LOWERINGS } from './counter-blitz-e';
import { COUNTER_BLITZ_G_LOWERINGS } from './counter-blitz-g';
import { COUNTER_CHOICE_LOWERINGS } from './counter-choice';
import { COUNTER_EXILE_CAST_WHILE_EXILED_LOWERINGS } from './counter-exile-cast-while-exiled';
import { COUNTER_GROUP_A_LOWERINGS } from './counter-group-a';
import { COUNTER_INTELLIGENCE_G2_LOWERINGS } from './counter-intelligence-g2';
import { COUNTER_INTELLIGENCE_G3_LOWERINGS } from './counter-intelligence-g3';
import { COUNTER_KIND_CHOICE_LOWERINGS } from './counter-kind-choice';
import { COUNTER_KINDS_LOWERINGS } from './counter-kinds';
import { counterYourChoiceLowerings } from './counter-your-choice';
import { COUNTERED_SOURCE_LOWERINGS } from './countered-source';
import { CREATURES_SHARE_KEYWORDS } from './creatures-share-keywords';
import { CYBERMAN_LOWERINGS } from './cyberman';
import { DACK_LOWERINGS } from './dack';
import { DAMAGE_BATCH_LOWERINGS } from './damage-batch';
import { DAMAGE_COUNT_OF_PLAYER_LOWERINGS } from './damage-count-of-player';
import { DAMAGE_MULTIPLIER_LOWERINGS } from './damage-multiplier';
import { DAMAGE_UNPREVENTABLE_LOWERINGS } from './damage-unpreventable';
import { DANITHA_G1B_LOWERINGS } from './danitha-g1b';
import { DANITHA_G2_LOWERINGS } from './danitha-g2';
import { DAWNBREAK_LOWERINGS } from './dawnbreak';
import { DEATH_TOLL_B_LOWERINGS } from './death-toll-b';
import { DEATH_TOLL_C_LOWERINGS } from './death-toll-c';
import { DEATH_TOLL_WINTER_LOWERINGS } from './death-toll-winter';
import { DECOY_GAMBIT_LOWERINGS } from './decoy-gambit';
import { DEFENDING_EXILES_LOWERINGS } from './defending-exiles';
import { DELAYED_INTO_HAND_LOWERINGS } from './delayed-into-hand';
import { DESTINY_LOWERINGS } from './destiny';
import { DESTROY_COUNTERED_SOURCE_LOWERINGS } from './destroy-countered-source';
import { DIFFERENT_POWERS_LOWERINGS } from './different-powers';
import { DINOSAUR_LOWERINGS } from './dinosaurs';
import { DISCARD_UNLESS_SACRIFICE_LOWERINGS } from './discard-unless-sacrifice';
import { DISTRIBUTE_AMONG_LOWERINGS } from './distribute-among';
import { DISTRIBUTE_AMONG_COMMANDERS_LOWERINGS } from './distribute-among-commanders';
import { DO_ALL_ABOVE } from './do-all-above';
import { DO_THE_SAME_FOR } from './do-the-same-for';
import { DRACONIC_D_LOWERINGS } from './draconic-d';
import { DRAGON_LOWERINGS } from './dragons';
import { DRAW_GAP_TO_MOST_LOWERINGS } from './draw-gap-to-most';
import { DURNAN_LOWERINGS } from './durnan';
import { EACH_OPPONENT_CHOOSES_GAIN_CONTROL } from './each-opponent-chooses-gain-control';
import { EACH_PLAYER_CHOOSES_EXILE_LOWERINGS } from './each-player-chooses-exile';
import { EACH_RETURNS_LOWERINGS } from './each-returns';
import { EACH_SIDE_TARGET_LOWERINGS } from './each-side-targets';
import { EARTHBEND_LOWERINGS } from './earthbend';
import { EDHREC_LOWERINGS } from './edhrec';
import { EERIE_ULTIMATUM_LOWERINGS } from './eerie-ultimatum';
import { BECOME_CHOSEN_COLOR, PUMP, PUMP_EITHER, SEARCH } from './effects-more';
import { ELDRAZI_INCURSION_D_LOWERINGS } from './eldrazi-incursion-d';
import { ELVEN_COUNCIL_LOWERINGS } from './elven-council';
import { ELVEN_COUNCIL_REVEAL_LOWERINGS } from './elven-council-reveal';
import { ENCHANTED_PLAYER_LOWERINGS } from './enchanted-player';
import { END_COMBAT_PHASE, END_THE_TURN } from './end-combat-phase';
import { ENDURING_LOWERINGS } from './enduring';
import { ENDURING_SAGAS_LOWERINGS } from './enduring-sagas';
import { ETERNAL_BARGAIN_B_LOWERINGS } from './eternal-bargain-b';
import { EXCHANGE_HAND_LIBRARY_LOWERINGS } from './exchange-hand-library';
import { EXCHANGE_SPELL_LOWERINGS } from './exchange-spell';
import { EXILE_CARD_WITH_COUNTER_LOWERINGS } from './exile-card-with-counter';
import { EXILE_COUNTERS_LOWERINGS } from './exile-counters';
import { EXILE_GROUP_SEARCH_THAT_MANY_LOWERINGS } from './exile-group-search-that-many';
import { EXILE_INSTEAD_THIS_TURN_RETURN } from './exile-instead-this-turn';
import { EXILE_MANIFEST_PILE } from './exile-manifest-pile';
import { EXILE_ONE_PER_CARD_TYPE_LOWERINGS } from './exile-one-per-card-type';
import { EXILE_OWN_GRAVEYARD_LOWERINGS } from './exile-own-graveyards';
import { EXILE_OWNER_CAST_LOWERINGS } from './exile-owner-cast';
import { EXILE_PILE_MANIFEST, EXILE_PILE_SHUFFLE_BACK } from './exile-pile-shuffle';
import { EXILE_UNTIL_CAST_LOWERINGS } from './exile-until-cast';
import { EXILE_UNTIL_COUNT_PUT } from './exile-until-count';
import { EXILE_UNTIL_PUT_REST_BOTTOM_LOWERINGS } from './exile-until-put-rest-bottom';
import { EXILECAST1_LOWERINGS } from './exilecast1';
import { EXILED_WITH_LOWERINGS } from './exiled-with';
import { EXILEPLAY_LOWERINGS } from './exileplay';
import { EXPAND_SPHERE_LOWERINGS } from './expand-sphere';
import { F144_LOWERINGS } from './f144';
import { FAMILY_MATTERS_C_LOWERINGS } from './family-matters-c';
import { FEATHER_G2_LOWERINGS } from './feather-g2';
import { missingFeatures } from './features';
import { FEDERATION_D_LOWERINGS } from './federation-d';
import { FEDERATION_F_LOWERINGS } from './federation-f';
import { FINALE_LOWERINGS } from './finale';
import { FLASH_PERMISSION_LOWERINGS } from './flash-permission';
import { FLEET_E_LOWERINGS } from './fleet-e';
import { FLICKERFORM_LOWERINGS } from './flickerform';
import { FLORIAN_LOWERINGS } from './florian';
import { FOOD_D_LOWERINGS } from './food-d';
import { FORETELL_EFFECT_LOWERINGS } from './foretell-effects';
import { FRIEND_OR_FOE_LOWERINGS } from './friend-or-foe';
import { GAIN_KEYWORD_CHOICE_LOWERINGS } from './gain-keyword-choice';
import { GALADRIEL_G1_LOWERINGS } from './galadriel-g1';
import { GALADRIEL_G3_LOWERINGS } from './galadriel-g3';
import { GIDEON_LOWERINGS } from './gideon';
import { GISA_G4_LOWERINGS } from './gisa-g4';
import { GRAND_LARCENY_B_LOWERINGS } from './grand-larceny-b';
import { GRAND_LARCENY_C_LOWERINGS } from './grand-larceny-c';
import {
  COMBAT_DAMAGE_TRIGGER_THIS_TURN,
  GAIN_ACTIVATED_ABILITIES,
  GRANT_ABILITY,
  GRANT_ABILITY_PERMANENTLY,
  GRANT_CANT_BE_SACRIFICED,
  GRANT_MANA_ABILITY,
  GRANT_TRIGGERED_UNTIL_NEXT_TURN,
} from './granted-ability';
import {
  BECOMES_FOR_GOOD,
  BECOMES_LOSES_ALL,
  BECOMES_WHILE_COUNTER,
  GAIN_STATIC_ABILITY,
  GIVE_POISON,
} from './granted-static';
import { GRAVECAST_LOWERINGS } from './gravecast';
import { GRAVEYARD_CAST_LOWERINGS } from './graveyard-cast';
import { GRAVEYARD_CHOICE_LOWERINGS } from './graveyard-choice';
import { GRAVEYARD_COPY_LOWERINGS } from './graveyard-copy';
import { GRAVEYARD_GREATEST_LOWERINGS } from './graveyard-greatest';
import { GROUP_BECOMES_COPY_LOWERINGS } from './group-becomes-copy';
import { GUESS_ARTIFACTS_CAST } from './guess-hand-card';
import { GUFF_LOWERINGS } from './guff';
import { GUIDED_NATURE_LOWERINGS } from './guided-nature';
import { GYCAST_LOWERINGS } from './gycast';
import { HAND_BOTTOM_ANY_LOWERINGS } from './hand-bottom-any';
import { HARNESS_LOWERINGS } from './harness';
import { HASHATON_G5_LOWERINGS } from './hashaton-g5';
import { HASHATON_G7_LOWERINGS } from './hashaton-g7';
import { HASHATON_G9_LOWERINGS } from './hashaton-g9';
import { HASHATON_GROUP_4_LOWERINGS } from './hashaton-group-4';
import { HATE_MIRAGE_LOWERINGS } from './hate-mirage';
import { HEAVENLY_B_LOWERINGS } from './heavenly-b';
import { HOFRI_LOWERINGS } from './hofri';
import { HYLDA_G2_LOWERINGS } from './hylda-g2';
import { HYLDA_G3_LOWERINGS } from './hylda-g3';
import { IMPULSE_EXILE_LOWERINGS } from './impulse-exile';
import { EACH_OTHER_NONTOKEN_BECOMES_COPY_OF_HOST } from './infinite-reflection';
import { JESKAI_CASTFREE_LOWERINGS } from './jeskai-castfree';
import { JESKAI_FLASHBACK_LOWERINGS } from './jeskai-flashback';
import { JUDITH_MANA_LOWERINGS } from './judith-mana';
import { KAMIZ_LOWERINGS } from './kamiz';
import { KEEP_DESTROY_REST_LOWERINGS } from './keep-destroy-rest';
import { KEEPS_UP_TO_LOWERINGS } from './keeps-up-to';
import { KEFKA_LOWERINGS } from './kefka';
import { KENRITH_LOWERINGS } from './kenrith';
import { KEYWORD_COUNTERS_GRAVEYARD_LOWERINGS } from './keyword-counters-graveyard';
import { KIMAHRI_LOWERINGS } from './kimahri';
import { namesKindOnly } from './kind-only';
import { KORVOLD_LOWERINGS } from './korvold';
import { LANDING_PARTY_LOWERINGS } from './landing-party';
import { LANDING_PARTY_D_LOWERINGS } from './landing-party-d';
import { LEARN } from './learn';
import { LEAVES_RETURN_THIS_CARD_LOWERINGS } from './leaves-return-this-card';
import { LEGENDS_LEGACY_LOWERINGS } from './legends-legacy';
import { LIBRARY_LOOK_LOWERINGS } from './library-look';
import { LIBRARY_TOP_LOWERINGS } from './library-top';
import { LIFE_TOTAL_LOCK_LOWERINGS } from './life-total-lock';
import { LIMIT_BREAK_G1_LOWERINGS } from './limit-break-g1';
import { LOCKE_LOWERINGS } from './locke';
import { LOOK_ELSE_LOWERINGS } from './look-else';
import { LOOK_PUT_BACK_LOWERINGS } from './look-put-back';
import { LOREHOLD_G1_LOWERINGS } from './lorehold-g1';
import { LOREHOLD_G2_LOWERINGS } from './lorehold-g2';
import { MAESTROS_G3_LOWERINGS } from './maestros-g3';
import { MANA_THAT_PLAYER_LOWERINGS } from './mana-that-player';
import { MANIFEST_COUNTERS_LOWERINGS } from './manifest-counters';
import { MANIFEST_DREAD_LOWERINGS } from './manifest-dread';
import { MARDU_SURGE_LOWERINGS } from './mardu-surge';
import { MAY_PLAY_THIS_WAY_FREE_LOWERINGS } from './may-play-this-way-free';
import { MELD_LOWERINGS } from './meld';
import { MIND_SEIZE_B_LOWERINGS } from './mind-seize-b';
import { MISC1_LOWERINGS } from './misc1';
import { MISHRA_E2_LOWERINGS } from './mishra-e2';
import { MONARCH_LOWERINGS } from './monarch';
import { MOVE_COUNTERS_LOWERINGS } from './move-counters';
import { MOVE_COUNTERS_ONTO_THAT_LOWERINGS } from './move-counters-onto-that';
import { NATURE_BEAST_LOWERINGS } from './nature-beast';
import { NEXT_COMBAT_DAMAGE_LOWERINGS } from './next-combat-damage';
import { NEXT_SPELL_LOWERINGS } from './next-spell';
import { NIV_LOWERINGS } from './niv';
import { NIV_GROUP_3_C_LOWERINGS } from './niv-group-3-c';
import {
  attackedByOf,
  colorLetter,
  itemsOf,
  lowerFilter,
  objectRefOf,
  objectSelectorOf,
  playerSelectorOf,
  recipientOf,
  triggerDamagedRecipientOf,
} from './nouns';
import { OATH_REVEAL_LOWERINGS } from './oath-reveal';
import { OBSCURA_G2_LOWERINGS } from './obscura-g2';
import { OPEN_HOSTILITY_A_LOWERINGS } from './open-hostility-a';
import { OPEN_HOSTILITY_B_LOWERINGS } from './open-hostility-b';
import { OPPONENT_REVEALS_PUT_LOWERINGS } from './opponent-reveals-put';
import { OWNER_SHUFFLE_EXILE_LOWERINGS } from './owner-shuffle-exile';
import {
  EACH_PLAYER_REVEALS_INVESTIGATES_DRAWS,
  EACH_PLAYER_REVEALS_THEN_DRAWS,
  revealLandTokenNonlandPumpLowering,
} from './parley';
import { PARTY_LOWERINGS } from './party';
import { PARTY_TIME_LIBRARY_LOWERINGS } from './party-time-library';
import { PAY_COUNT_LOWERINGS } from './pay-count-or-cant-attack';
import { payIfAttachedLowering } from './pay-if-attached';
import { PAY_OR_TOP_LOWERINGS } from './pay-or-top';
import { peaceOfferingLowerings } from './peace-offering';
import { lookTopMayRevealCreateLowering } from './peace-offering-fisher';
import { PHASE_OUT_SOME_LOWERINGS } from './phase-out-some';
import { PILES_LOWERINGS } from './piles';
import { PLANECHASE_LOWERINGS } from './planechase';
import { PLANESWALKER_LOWERINGS } from './planeswalker';
import { PLAYER_CHOICES_LOWERINGS, perChooserYouAndThatPlayerEachLowering } from './player-choices';
import { PLAYER_CHOOSES_ATTACKER_LOWERINGS } from './player-chooses-attacker';
import { PLAYER_MANA_ABILITY_LOWERINGS } from './player-mana-ability';
import { PLAYER_PROTECTION_COLOR_LOWERINGS } from './player-protection-color';
import { PLAYER_PUTS_GRAVEYARD_CARD_LOWERINGS } from './player-puts-graveyard-card';
import { PLAYERS_PUT_FROM_HAND_LOWERINGS } from './players-put-from-hand';
import { PLOTTED_LOWERINGS } from './plotted';
import { POPULATE_LOWERINGS } from './populate';
import { POWER_HUNGRY_LOWERINGS } from './power-hungry';
import { PREPARE_LOWERINGS } from './prepare';
import { PREVENT_DAMAGE } from './prevent';
import { PREVENT_REFLECT_LOWERINGS } from './prevent-reflect';
import { PRIMORDIAL_LOWERINGS } from './primordial';
import { PRISMARI_G1_LOWERINGS } from './prismari-g1';
import { PRISMARI_G2_LOWERINGS } from './prismari-g2';
import { PRISMARI_G3_LOWERINGS } from './prismari-g3';
import { PROTECTION_FROM_PLAYER_LOWERINGS } from './protection-from-player';
import { PUT_ALL_LINKED_EXILED_LOWERINGS } from './put-all-linked-exiled';
import { PUT_END_STEP_LOWERINGS } from './put-end-step';
import { PUT_MILLED_LOWERINGS } from './put-milled';
import { QUANDRIX_LOWERINGS } from './quandrix';
import { QUANDRIX_D1_LOWERINGS } from './quandrix-d1';
import { QUANDRIX_D2_LOWERINGS } from './quandrix-d2';
import { QUANDRIX_G_LOWERINGS } from './quandrix-g';
import { QUICK_DRAW_LOWERINGS } from './quick-draw';
import { RAMP_LANDS_LOWERINGS } from './ramp-lands';
import { RANDOM_NUMBER_MILL_CAST_LOWERINGS } from './random-number-mill-cast';
import { RANDOM_OPPONENT_LOWERINGS } from './random-opponent';
import { RANDOM_TAKEOVER_LOWERINGS } from './random-takeover';
import { RECRUIT_LOWERINGS } from './recruit';
import { REMOVE_ALL_OF_THEM_LOWERINGS } from './remove-all-of-them';
import { REPEAT_UNLESS_LOWERINGS } from './repeat-unless';
import { RETARGET_ROLL_LOWERINGS } from './retarget-roll';
import { RETURN_AS_AURA_LOWERINGS } from './return-as-aura';
import { lowerReturnAsCreature } from './return-as-creature';
import { RETURN_CONTROL_LOWERINGS } from './return-control';
import { RETURN_ONE_OF_THEM_LOWERINGS } from './return-one-of-them';
import { RETURN_SHARING_TYPE_LOWERING } from './return-sharing-type';
import { RETURN_THAT_MANY_LOWERINGS } from './return-that-many';
import { MAY_HAVE_PLAYER_RETURN_THEN_CHOSEN_PUT } from './return-then-chosen-put';
import { RETURN_TOTAL_MANA_VALUE_LOWERINGS } from './return-total-mana-value';
import { RETURN_TARGETS_WITH_COUNTER_ARTIFACTS } from './return-total-mana-value-artifacts';
import { RETURNED_LAND_LOWERINGS } from './returned-land';
import { REVEAL_CHOOSE_KEYWORD_CARDS_LOWERINGS } from './reveal-choose-keyword-cards';
import { REVEAL_CHOSEN_TYPE_LOWERINGS } from './reveal-chosen-type';
import { REVEAL_COMPARE_LOWERINGS } from './reveal-compare';
import { REVEAL_HAND_CHOOSE_DISCARD } from './reveal-hand-discard';
import { REVEAL_LIBRARY_TOP_LOWERINGS } from './reveal-library-top';
import { REVEAL_PAY_LIFE_LOWERINGS } from './reveal-pay-life';
import { REVEAL_PUT_FROM_AMONG_LOWERINGS } from './reveal-put-from-among';
import { REVEAL_TAKE_LOWERINGS } from './reveal-take';
import { REVEAL_TOP_CARD_LOWERINGS } from './reveal-top-card';
import { REVEAL_TOP_DUEL_LOWERINGS } from './reveal-top-duel';
import { REVEAL_TOP_MAY_PUT_LOWERINGS } from './reveal-top-may-put';
import { REVEAL_UNTIL_CAST_LOWERINGS } from './reveal-until-cast';
import { REVEAL_UNTIL_COPY_LOWERINGS } from './reveal-until-copy';
import { REVEAL_UNTIL_SHUFFLE_LOWERINGS } from './reveal-until-shuffle';
import { REVERSE_TURN_ORDER_LOWERINGS } from './reverse-turn-order';
import { REVIVAL_TRANCE_LOWERINGS } from './revival-trance';
import { RIDERS_B_LOWERINGS } from './riders-b';
import { ROLL_DICE_COUNT_LOWERINGS } from './roll-dice-count';
import { SAME_COUNTERS_LOWERINGS } from './same-counters';
import { SEARCH_BARGAIN_CAST_LOWERINGS } from './search-bargain-cast';
import { SEARCH_INSTEAD_EVIDENCE_LOWERINGS } from './search-instead-evidence';
import { SEARCH_KICKED_LOWERINGS } from './search-kicked';
import { SEARCH_OPPONENT_LIBRARY_LOWERINGS } from './search-opponent-library';
import { SEARCH_PAIR_LOWERINGS } from './search-pair';
import { SEARCH_PUT_BOTH_LOWERINGS } from './search-put-both';
import { SEARCH_EXILE_SET_PT } from './search-set-pt';
import { SECRET_CHOICES_LOWERINGS } from './secret-choices';
import { SECRET_NUMBER_GUESS_LOWERINGS } from './secret-number-guess';
import { SECRET_PLAYER_LOWERINGS } from './secret-player';
import { SECRET_VOTES_LOWERINGS } from './secret-votes';
import { SEIZE_CONTROL_LOWERINGS } from './seize-control';
import { SELF_GAINS_KEYWORDS_LOWERINGS } from './self-gains-keywords';
import { SHARE_KEYWORDS_LOWERINGS } from './share-keywords';
import { SHELL_GAME_LOWERINGS } from './shell-game';
import { SHREDDER_LOWERINGS } from './shredder';
import { SLIVER_D_LOWERINGS } from './sliver-d';
import { SPELL_GAINS_KEYWORD, SPELL_GAINS_KEYWORDS } from './spell-keyword-grant';
import { SPELLS_CANT_BE_COUNTERED_THIS_TURN_LOWERINGS } from './spells-cant-be-countered-this-turn';
import { SQUIRRELED_G4_LOWERINGS } from './squirreled-g4';
import { STACK_SPELLS_D_LOWERINGS } from './stack-spells-d';
import { SUSPECT_LOWERINGS } from './suspect';
import { SUSPEND_GRANT_LOWERINGS } from './suspend-grant';
import { TAP_FOR_EACH_OPPONENT } from './tap-for-each-opponent';
import { TEN_MASTERS_LOWERINGS } from './ten-masters';
import { TEN_MOM_LOWERINGS } from './ten-mom';
import { THE_TOKEN_LOWERINGS } from './the-token';
import { THEIR_NEXT_SPELL_LOWERINGS } from './their-next-spell';
import { THEN_MAY_RETURN_LOWERINGS } from './then-may-return';
import { TIME_LOWERINGS } from './time';
import { TIMEY_LOWERINGS } from './timey';
import { TOKEN_CONTROL_LOWERINGS } from './token-control';
import { lowerTokenAbilities, tokenRulesText } from './tokens';
import { TOP1500_G6_LOWERINGS } from './top1500-g6';
import { TRICKY_TERRAIN_MISC_LOWERINGS } from './tricky-terrain-misc';
import { TROYAN_G4_LOWERINGS } from './troyan-g4';
import { TURF_WAR_LOWERINGS } from './turf-war';
import { TURN_CONTROL_LOWERINGS } from './turn-control';
import { TURN_MANA_TRIGGER_LOWERINGS } from './turn-mana-trigger';
import type { LowerContext, LowerFailure, Lowering, LowerResult } from './types';
import { UNBOUND_I_LOWERINGS } from './unbound-i';
import { UNDEAD_UNLEASHED_D_LOWERINGS } from './undead-unleashed-d';
import { UNDEAD_UNLEASHED_E_LOWERINGS } from './undead-unleashed-e';
import { UNDEAD_UNLEASHED_F_LOWERINGS } from './undead-unleashed-f';
import { UNTAP_SEARCHED_ANIMATE_LOWERINGS } from './untap-searched-animate';
import { UPGRADES_SORCERIES_LOWERINGS } from './upgrades-sorceries';
import { VALKI_LOWERINGS } from './valki';
import { VAMPIRIC_BLOODLINE_F_LOWERINGS } from './vampiric-bloodline-f';
import { VAULT_112_LOWERINGS } from './vault-112';
import { VEHICLE_ANIMATE_LOWERINGS } from './vehicle-animate';
import { VELOCI_B_LOWERINGS } from './veloci-b';
import { villainousLowerings } from './villainous';
import { VOTE_CREATURE_OR_DRAW_LOWERINGS } from './vote-creature-or-draw';
import { VOTE_PERMANENTS_LOWERINGS } from './vote-permanents';
import { VRASKA_LOWERINGS } from './vraska';
import { VRONOS_LOWERINGS } from './vronos';
import { WHILE_COUNTER_PT_LOWERINGS } from './while-counter-pt';
import { WILD_RICOCHET_LOWERINGS } from './wild-ricochet';
import { WILDFIRE_DEVILS_LOWERINGS } from './wildfire-devils';
import { WIN_GAME_LOWERINGS } from './win-game';
import { revealTopBranchesLowering, WITHERBLOOM_A_LOWERINGS } from './witherbloom-a';
import { WITHERBLOOM_C_LOWERINGS } from './witherbloom-c';
import {
  CAST_FROM_ANY_GRAVEYARD_AND_EXILE,
  CAST_SPELLS_FROM_GRAVEYARD_THIS_TURN,
  DESTROY_ALL_OF_CHOSEN_KIND,
  EXILE_SELF_THEN_RETURN,
  EXILE_YOUR_CARDS_THIS_TURN,
  PLAY_AND_CAST_FROM_GRAVEYARD,
} from './yawgmoth-turn';

/**
 * "Untap ~", "exile ~", "return ~ to its owner's hand": the effect acts on the permanent the
 * ability is on, so that permanent has to be there when it runs. It is not in a "dies" trigger of
 * itself or after a cost that sacrificed it (`selfGone`: it is a new object in the graveyard, CR
 * 400.7), and a spell's `~` is the spell on the stack, not a permanent (CR 112.1, 110.1): the one
 * thing a resolving spell can do to itself is exile itself ("Exile ~." at the end of Teferi's
 * Protection, a spell that is exiled instead of put into its owner's graveyard, CR 608.2n).
 */
function selfRefusal(clause: IrClause, ctx: LowerContext): LowerFailure | null {
  const objects = operand(clause, 'objects');
  // "It" bound to `~` (the binding pass says so with the reference `self`) is `~` too.
  const aboutSelf = (item: IrNoun) => item.det === 'self' || item.ref === 'self';
  if (objects === undefined || !itemsOf(objects).some(aboutSelf)) return null;
  if (ctx.owner === 'spell') return clause.verb === 'exile' ? null : failure(clause);
  return ctx.selfGone ? failure(clause) : null;
}

/**
 * "Tap it", "untap it" after the target was destroyed, exiled, sacrificed or returned by an earlier
 * instruction: "it" is then a card somewhere else, which has no tapped state to change (CR 400.7,
 * 701.26a). The same for "exile it" (stage P30: "Destroy target creature. Exile it." names an object
 * that is gone, CR 400.7). Read, and refused with no feature to name.
 */
function goneRefusal(clause: IrClause, ctx: LowerContext, verb: string): LowerFailure | null {
  if (verb !== 'tap' && verb !== 'untap' && verb !== 'exile') return null;
  const objects = operand(clause, 'objects');
  if (objects === undefined) return null;
  // "When ~ dies, untap it" (CR 400.7, 701.26a): the permanent the trigger is about has become a card in a graveyard, which has no tapped state.
  if (
    verb !== 'exile' &&
    ctx.diesTrigger &&
    itemsOf(objects).some((item) => item.det === 'triggerSubject')
  ) {
    return failure(clause);
  }
  // CR 400.7: the target an earlier instruction put onto the battlefield is "it" as the new object (`moved`), which "exile it" can name (Puppeteer Clique).
  return itemsOf(objects).some(
    (item) =>
      item.ref !== undefined &&
      ctx.removed.has(item.ref) &&
      !(verb === 'exile' && ctx.movedOnto === item.ref),
  )
    ? failure(clause)
    : null;
}

/**
 * "Choose an opponent at random that ~ didn't attack during your last combat. ~ attacks that player this combat if able. If you can't choose an opponent this way, tap ~." (CR 508.1d,
 * 701.26a): the engine's `attackRandomOpponent` of the creature the ability belongs to.
 */
const ATTACK_RANDOM_OPPONENT: Lowering<IrClause, Effects> = {
  head: 'attackRandomOpponent',
  id: 'lower.attack-random-opponent',
  needs: ['effect:attackRandomOpponent'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'attackRandomOpponent', creature: { kind: 'this' } }],
    rule: clause.rule,
  }),
};

/**
 * "Return it to the battlefield with one fewer revival counter on it at the beginning of the next end step" (Nine-Lives Familiar, CR 603.7, 603.10a, 110.2a): in a dies trigger of the
 * permanent, a delayed return of its card with one counter fewer than it had, under the control of the ability's controller.
 */
const RETURN_ONE_FEWER_COUNTER: Lowering<IrClause, Effects> = {
  head: 'returnOneFewerCounter',
  id: 'lower.return-one-fewer-counter',
  needs: [
    'effect:delayedTrigger',
    'effect:moveToZone',
    'selector:triggerCard',
    'ability:moveWithCountersAmount',
  ],
  lower: (clause, ctx) => {
    const kind = clause.args.counter;
    if (!ctx.diesTrigger || ctx.auraDies || kind?.kind !== 'counterSpec') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: 'each' },
          effect: {
            kind: 'moveToZone',
            objects: { kind: 'triggerCard' },
            to: 'battlefield',
            controller: 'you',
            withCountersAmount: {
              counter: kind.name,
              amount: { kind: 'countersOn', of: { kind: 'this' }, counter: kind.name, minus: 1 },
            },
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Choose an opponent at random. ~ attacks that player this combat if able." (CR 508.1d): the engine's `attackRandomOpponent` with `anyOpponent`. */
const ATTACK_RANDOM_OPPONENT_ANY: Lowering<IrClause, Effects> = {
  head: 'attackRandomOpponentAny',
  id: 'lower.attack-random-opponent-any',
  needs: ['effect:attackRandomOpponent'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'attackRandomOpponent', creature: { kind: 'this' }, anyOpponent: true }],
    rule: clause.rule,
  }),
};

/** "Goad target creature", "goad it", "goad each creature target player controls" (CR 701.15a, D-639, D-651): the engine's `goad` on what the operand names. */
const GOAD: Lowering<IrClause, Effects> = {
  head: 'goad',
  id: 'lower.goad',
  needs: ['effect:goad'],
  lower(clause, ctx) {
    const operandNoun = operand(clause, 'objects');
    if (operandNoun?.kind !== 'noun') return failure(clause);
    const object = objectSelectorOf(operandNoun, ctx, {
      moved: true,
      token: true,
      triggerSubject: true,
    });
    if (!object.ok) return object;
    // "The tokens are goaded for the rest of the game" (CR 701.15a, 611.2b): no end.
    const forever = arg(clause, 'forever');
    // "As long as ~ remains on the battlefield, that creature is also goaded" (Hot Pursuit, CR 611.2b): only in the ability of a permanent (`validateCard` checks it).
    const whileSource = arg(clause, 'whileSourceRemains');
    // "~ and that creature are goaded for as long as you control ~" (Kang, CR 611.2b): the permanent with the ability is goaded too, with the same end.
    const whileControl = arg(clause, 'whileYouControlSource');
    const control = whileControl?.kind === 'flag' && whileControl.value;
    return {
      ok: true,
      value: [
        ...(control
          ? [
              {
                kind: 'goad' as const,
                objects: { kind: 'this' as const },
                whileYouControlSource: true as const,
              },
            ]
          : []),
        {
          kind: 'goad',
          objects: object.value,
          ...(forever?.kind === 'flag' && forever.value ? { forever: true as const } : {}),
          ...(whileSource?.kind === 'flag' && whileSource.value
            ? { whileSourceRemains: true as const }
            : {}),
          ...(control ? { whileYouControlSource: true as const } : {}),
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Each creature you control is no longer goaded" (issue 128, Serene Sleuth, CR 701.15a): the engine's `endGoad` on what the operand names. */
const END_GOAD: Lowering<IrClause, Effects> = {
  head: 'endGoad',
  id: 'lower.end-goad',
  needs: ['effect:endGoad'],
  lower(clause, ctx) {
    const operandNoun = operand(clause, 'objects');
    if (operandNoun?.kind !== 'noun') return failure(clause);
    const object = objectSelectorOf(operandNoun, ctx);
    if (!object.ok) return object;
    return { ok: true, value: [{ kind: 'endGoad', objects: object.value }], rule: clause.rule };
  },
};

/**
 * "Goad each creature that had a double strike counter put on it this way" (Spectacular Showdown, CR 701.15a, 608.2c): the engine's `goad` of `putCountersOn`, the objects the counters of the
 * instruction before it really went on. Only right after an `addCounters`: after any other instruction "this way" names nothing the engine tracks.
 */
const GOAD_COUNTERED: Lowering<IrClause, Effects> = {
  head: 'goadCountered',
  id: 'lower.goad-countered',
  needs: ['effect:goad', 'selector:putCountersOn'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'addCounters') return failure(clause);
    const counter = arg(clause, 'counter');
    if (counter !== undefined && counter.kind !== 'counterSpec') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'goad',
          objects: {
            kind: 'putCountersOn',
            ...(counter === undefined ? {} : { counter: counter.name }),
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "... then double the number of +1/+1 counters on each creature that had a +1/+1 counter put on it this way." (Fangs of Kalonia, CR 701.10, 608.2c): the engine's `doubleCounters` of
 * `putCountersOn`. The kind doubled is the kind put: only a +1/+1 counter is read, and only right after an `addCounters` of that kind.
 */
const DOUBLE_COUNTERS_PUT: Lowering<IrClause, Effects> = {
  head: 'doubleCountersPut',
  id: 'lower.double-counters-put',
  needs: ['effect:doubleCounters', 'selector:putCountersOn'],
  lower(clause, ctx) {
    const counter = arg(clause, 'counter');
    if (ctx.lastEffectKind !== 'addCounters') return failure(clause);
    if (counter?.kind !== 'counterSpec' || counter.name !== '+1/+1') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'doubleCounters',
          objects: { kind: 'putCountersOn', counter: counter.name },
          counter: counter.name,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "If a player does, creatures that player controls can't attack you or planeswalkers you control until your next turn." (Orzhov Advokist, CR 508.1a, 506.3, 608.2c): the engine's
 * `creaturesCantAttackYou` for each player of `putCountersThisWay`, the controllers of the creatures the counters of the instruction before it really went on. Only right after an
 * `addCounters` (inside the offer to each player): after any other instruction "does" names nothing the engine tracks.
 */
const PLAYERS_WHO_DID_CANT_ATTACK_YOU: Lowering<IrClause, Effects> = {
  head: 'playersWhoDidCantAttackYou',
  id: 'lower.players-who-did-cant-attack-you',
  needs: ['effect:creaturesCantAttackYou', 'selector:putCountersThisWay'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'addCounters') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'creaturesCantAttackYou',
          creatures: { types: ['creature'] },
          duration: 'untilYourNextTurn',
          players: { kind: 'putCountersThisWay' },
          planeswalkers: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "If they do, that player can't attack you or permanents you control during their next turn." (Willie Lumpkin, CR 508.1a, 506.3, 608.2c): the engine's `creaturesCantAttackYou` of the
 * creatures of each opponent who drew a card to the offer before it (`actedThisWay` `drew` of `eachOpponent`: the controller is no opponent, and no other opponent drew in this
 * resolution), barring them from the controller and every permanent they control until the end of that opponent's next turn. Only right after an offer to draw.
 */
const THEY_DID_CANT_ATTACK_YOU_OR_PERMANENTS: Lowering<IrClause, Effects> = {
  head: 'theyDidCantAttackYouOrPermanents',
  id: 'lower.they-did-cant-attack-you-or-permanents',
  needs: ['effect:creaturesCantAttackYou', 'selector:actedThisWay'],
  lower(clause, ctx) {
    if (!ctx.lastWasDrawOffer) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'creaturesCantAttackYou',
          creatures: { types: ['creature'] },
          duration: 'duringTheirNextTurn',
          players: { kind: 'actedThisWay', act: 'drew', of: { kind: 'eachOpponent' } },
          permanents: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "For as long as that creature has a duty counter on it, it is goaded, can't attack you or a permanent you control, and can't block creatures you control." (Immortal Obligation, CR
 * 611.2b, 701.15a, 508.1a, 509.1a): the engine's `heldByCounter` of the creature the instruction before it put onto the battlefield (the engine's `moved`). Only right after a
 * `moveToZone` to the battlefield that puts a counter of that kind on it: "that creature" names nothing else the engine tracks.
 */
const HELD_BY_COUNTER: Lowering<IrClause, Effects> = {
  head: 'heldByCounter',
  id: 'lower.held-by-counter',
  needs: ['effect:heldByCounter', 'selector:moved'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'moveToZone') return failure(clause);
    const counter = arg(clause, 'counter');
    if (counter?.kind !== 'name') return failure(clause);
    const flag = (key: string) => {
      const f = arg(clause, key);
      return f?.kind === 'flag' && f.value ? true : undefined;
    };
    const goaded = flag('goaded');
    const cantAttackYou = flag('cantAttackYou');
    const cantBlockYours = flag('cantBlockYours');
    if (goaded === undefined && cantAttackYou === undefined && cantBlockYours === undefined) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'heldByCounter',
          objects: { kind: 'moved' },
          counter: counter.name,
          ...(goaded === undefined ? {} : { goaded: true as const }),
          ...(cantAttackYou === undefined ? {} : { cantAttackYou: true as const }),
          ...(cantBlockYours === undefined ? {} : { cantBlockYours: true as const }),
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Remove enchanted creature from combat", "remove target creature from combat" (CR 506.4, Observed Stasis): the engine's `removeFromCombat` on what the operand names. */
const REMOVE_FROM_COMBAT: Lowering<IrClause, Effects> = {
  head: 'removeFromCombat',
  id: 'lower.remove-from-combat',
  needs: ['effect:removeFromCombat'],
  lower(clause, ctx) {
    const operandNoun = operand(clause, 'objects');
    if (operandNoun?.kind !== 'noun') return failure(clause);
    const object = objectSelectorOf(operandNoun, ctx, { moved: true, token: true });
    if (!object.ok) return object;
    return {
      ok: true,
      value: [{ kind: 'removeFromCombat', objects: object.value }],
      rule: clause.rule,
    };
  },
};

/** "Exile target X until target Y leaves the battlefield" (CR 610.3, 115.1): `exile` with `until` `targetLeaves`, the permanent Y being another target of the ability. */
function untilTargetExile(clause: IrClause, ctx: LowerContext): LowerResult<Effects> {
  const named = operand(clause, 'untilTarget');
  if (named === undefined || itemsOf(named).length !== 1) return failure(clause);
  const [until] = itemsOf(named);
  if (until === undefined || until.det !== 'target') return failure(clause);
  const ref = objectRefOf(until, ctx);
  if (!ref.ok) return ref;
  if (ref.value.kind !== 'target') return failure(clause);
  const untilTarget = { kind: 'target' as const, id: ref.value.id };
  return eachObject(
    clause,
    ctx,
    (objects): Effect => ({ kind: 'exile', objects, until: 'targetLeaves', untilTarget }),
  );
}

/**
 * "Whenever you cast an Eldrazi creature spell with mana value 7 or greater, you may exile this card from your graveyard." (Kozilek's Return, CR 113.6b, 400.7): in a trigger that
 * is not about the card's own permanent leaving the battlefield (there "this card" is the card that permanent became, `thisCard`), the text says the ability works while its card is in
 * the graveyard, as "return this card from your graveyard" does (`lowerReturnSelf`): the card is `this`, and the ability gets `functionsIn: 'graveyard'`. Null when the clause is not that.
 */
function exileSelfFromGraveyard(clause: IrClause, ctx: LowerContext): LowerResult<Effects> | null {
  const what = operand(clause, 'objects');
  if (what?.kind !== 'noun' || what.det !== 'thisCard') return null;
  if (arg(clause, 'fromYourGraveyard') === undefined) return null;
  if (ctx.itIsCard || ctx.auraDies || !ctx.graveyardSource) return null;
  const blocked = missingFeatures(['selector:this']);
  if (blocked.length > 0) return failure(clause, blocked);
  ctx.usedGraveyardSource = true;
  return { ok: true, value: [{ kind: 'exile', objects: { kind: 'this' } }], rule: clause.rule };
}

function transformsSelf(clause: IrClause): boolean {
  const objects = operand(clause, 'objects');
  return (
    objects !== undefined &&
    itemsOf(objects).every((item) => item.det === 'self' || item.ref === 'self')
  );
}

/** "Choose target creature, then exile all other creatures": "other" than the chosen one (CR 608.2c), which the engine's `except` leaves out. */
function otherThanChosen<T extends Extract<Effect, { kind: 'exile' }>['objects']>(
  objects: T,
  verb: string,
  ctx: LowerContext,
): T {
  const id = ctx.chosenObjectSlot;
  if (id === null || (verb !== 'exile' && verb !== 'destroy')) return objects;
  if (objects.kind !== 'each' || objects.filter.other !== true || objects.except !== undefined) {
    return objects;
  }
  const { other: _, ...filter } = objects.filter;
  return { ...objects, filter, except: { kind: 'target', id } };
}

function simple(
  verb: 'destroy' | 'exile' | 'counter' | 'tap' | 'untap' | 'transform' | 'flip' | 'explore',
): Lowering<IrClause, Effects> {
  const lowering: Lowering<IrClause, Effects> = {
    head: verb,
    id: `lower.${verb}`,
    needs: [`effect:${verb}`],
    // Pyroblast (CR 608.2c): "Counter target spell if it's blue", "Destroy target permanent if it's blue": the test of the target is read as the instruction comes up.
    ...(verb === 'counter' || verb === 'destroy' ? { takesObjectTest: true as const } : {}),
    // Search for Azcanta (CR 701.27, 608.2d): "Then if you have seven or more cards in your graveyard, you may transform ~": the controller's choice is the engine's `may` of the transform,
    // so a sentence after others (its own condition beside it) is asked on its own, not for the ability as a whole.
    ...(verb === 'transform' ? { acceptsOptional: true as const } : {}),
    lower: (clause, ctx) =>
      // Tiller Engine: "that land" of an untap names the permanent whose entering caused the trigger; after a death it would be a card in a graveyard.
      // Finest Hour (CR 508.1, 603.2): "untap that creature" of an attack trigger names the attacking creature, which is still on the battlefield as the ability resolves.
      (verb === 'untap' &&
      (operand(clause, 'objects') as IrNoun | undefined)?.det === 'triggerSubject' &&
      !ctx.entersTrigger &&
      !ctx.tapsTrigger &&
      !ctx.attacksTrigger
        ? failure(clause)
        : null) ??
      // CR 701.27a: only the permanent with the ability is transformed; "it" counts only where the binding pass resolved it to `~` (Elbrus: "unattach ~, then transform it").
      // CR 710.4: the same for "flip ~" (Budoka Gardener: "... flip this creature").
      ((verb === 'transform' || verb === 'flip') && !transformsSelf(clause)
        ? failure(clause)
        : null) ??
      selfRefusal(clause, ctx) ??
      goneRefusal(clause, ctx, verb) ??
      // Kozilek, the Great Distortion (CR 202.3, 602.2b): "target spell with mana value X" is the mana value of the card the cost of the same ability discards; with no such cost it names nothing.
      (operand(clause, 'objects')?.kind === 'noun' &&
      (operand(clause, 'objects') as IrNoun).filter.manaValueOfDiscarded === true &&
      !ctx.costDiscardsByTargetManaValue
        ? failure(clause)
        : null) ??
      // "... until ~ leaves the battlefield" lasts as long as a permanent does: an instant or a sorcery has none (stage P33, D-150).
      (verb === 'exile' &&
      (clause.args.until !== undefined || clause.args.untilMonarch !== undefined) &&
      ctx.owner === 'spell'
        ? failure(clause)
        : null) ??
      // "Exile target creature ... until target enchantment you control leaves the battlefield" (Calix, CR 610.3): the permanent the exile lasts for is another target.
      (verb === 'exile' && clause.args.untilTarget !== undefined
        ? untilTargetExile(clause, ctx)
        : null) ??
      (verb === 'exile' ? exileSelfFromGraveyard(clause, ctx) : null) ??
      // "You may exile it" in a trigger of ~ dying: the card the permanent became (stage P30, D-135).
      eachObject(
        clause,
        ctx,
        (found): Effect => {
          const objects = otherThanChosen(found, verb, ctx);
          // "... until ~ leaves the battlefield" (stage P33, D-150, CR 610.3): the cards return when the permanent with the ability leaves.
          return verb === 'exile' && clause.args.until !== undefined
            ? { kind: verb, objects, until: 'sourceLeaves' }
            : // "... until an opponent becomes the monarch" (stage P70, D-231, CR 610.3): the cards return when an opponent of the controller becomes the monarch.
              verb === 'exile' && clause.args.untilMonarch !== undefined
              ? { kind: verb, objects, until: 'opponentBecomesMonarch' }
              : { kind: verb, objects };
        },
        'objects',
        // D-178: "untap that land" and "tap it" after a search name the card it found (the engine's `moved`).
        verb === 'exile'
          ? // D-206: "you may exile that card from your graveyard" names the card a discard trigger is about.
            { thisCard: true, triggerSubject: true, moved: true }
          : verb === 'tap'
            ? // Charismatic Conqueror: "... enters, they may tap that permanent": the permanent whose entering caused the trigger.
              { moved: true, triggerSubject: true }
            : verb === 'untap'
              ? // Captain America, Living Legend (CR 701.26a) and Tiller Engine (CR 603.6a, 608.2c): "untap it" / "untap that land" names the permanent whose becoming tapped or entering caused the trigger.
                { moved: true, triggerSubject: true }
              : verb === 'destroy'
                ? // Teysa, Envoy of Ghosts (CR 603.7c, 608.2c): "destroy that creature" names the creature whose combat damage caused the trigger.
                  { triggerSubject: true }
                : verb === 'explore'
                  ? // "Whenever a creature you control enters, it explores." (Path of Discovery, CR 701.44a): the creature whose entering caused the trigger.
                    { triggerSubject: true }
                  : {},
      ),
  };
  if (verb === 'exile') {
    return {
      ...lowering,
      lower(clause, ctx) {
        const result = lowering.lower(clause, ctx);
        // Spelltwine: "Exile target card from your graveyard and target card from an opponent's graveyard. Copy those cards.": the exiles after the first keep what `moved` names.
        if (!result.ok || clause.args.keepMoved === undefined) return result;
        return {
          ...result,
          value: result.value.map(
            (effect, i): Effect =>
              i > 0 && effect.kind === 'exile' ? { ...effect, alsoMoved: true } : effect,
          ),
        };
      },
    };
  }
  if (verb !== 'transform') return lowering;
  return {
    ...lowering,
    lower(clause, ctx) {
      const result = lowering.lower({ ...clause, optional: false }, ctx);
      if (!clause.optional || !result.ok) return result;
      const blocked = missingFeatures(['effect:may']);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ...result,
        value: result.value.map((effect): Effect => ({ kind: 'may', effect })),
      };
    },
  };
}

/**
 * "{1}{B}: Regenerate ~.", "Regenerate target creature." (CR 701.19a, stage P21): a regeneration shield for each
 * permanent the operand names, until end of turn (CR 514.2; the text says no duration, "this turn" is
 * understood). The permanent has to be there when the effect runs, so a spell cannot regenerate itself (it is
 * the spell on the stack, CR 112.1) and a permanent that is already gone cannot be (`selfRefusal`).
 */
const REGENERATE: Lowering<IrClause, Effects> = {
  head: 'regenerate',
  id: 'lower.regenerate',
  needs: ['effect:regenerate', 'duration:untilEndOfTurn'],
  lower: (clause, ctx) =>
    selfRefusal(clause, ctx) ??
    eachObject(clause, ctx, (objects) => ({
      kind: 'regenerate',
      objects,
      duration: 'untilEndOfTurn',
    })),
};

/** The id of the one target slot of `targets`, when there is exactly one and it is a spell on the stack; null otherwise. */
function onlyTargetSpell(targets: readonly TargetSpec[]): string | null {
  const [only, ...more] = targets;
  if (only === undefined || more.length > 0 || only.what.kind !== 'object') return null;
  const filter = only.what.filter;
  return filter.zone === 'stack' && filter.stackKind === 'spell' ? only.id : null;
}

/**
 * "Counter target spell unless its controller pays {3}" (CR 701.6, 118.12a): the engine's
 * `counterUnlessPays` on a target spell, asked of the spell's controller (CR 608.2d). The cost is
 * the mana the clause names.
 */
const COUNTER_UNLESS: Lowering<IrClause, Effects> = {
  head: 'counterUnlessPays',
  id: 'lower.counter-unless',
  needs: ['effect:counterUnlessPays', 'selector:target', 'cost:mana'],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    const costs = arg(clause, 'cost');
    if (objects?.kind !== 'noun' || costs?.kind !== 'costList') return failure(clause);
    // Issue 133 (Diffusion Sliver, CR 702.21a): "counter that spell or ability unless its controller pays {2}" in a trigger about becoming a target: the spell or ability that
    // targeted, as the engine's Ward counters it. "That spell" is only said of a trigger about spells.
    let spell: ReturnType<typeof objectRefOf>;
    // Dispelling Exhale (CR 608.2c): "Counter target spell unless its controller pays {2}. If a Dragon was beheld, counter that spell unless its controller pays {4} instead.": in the text
    // of a spell, "that spell" is the one target spell the text declared before; with no such target, or more than one, it is not read.
    const thatTargetSpell =
      objects.det === 'triggerSubject' &&
      objects.rule === 'effect.counter-that-unless' &&
      /^that spell$/iu.test(objects.filter.raw.trim()) &&
      ctx.owner === 'spell' &&
      ctx.becomesTargetOf === null
        ? onlyTargetSpell(ctx.targets)
        : undefined;
    if (thatTargetSpell !== undefined) {
      if (thatTargetSpell === null) return failure(clause);
      spell = { ok: true, value: { kind: 'target', id: thatTargetSpell }, rule: clause.rule };
    } else if (objects.det === 'triggerSubject') {
      const wanted = /^that spell or ability$/iu.test(objects.filter.raw.trim()) ? 'both' : 'spell';
      if (
        (objects.rule !== 'effect.counter-that-unless' &&
          objects.rule !== 'effect.counter-that-unless-life') ||
        ctx.becomesTargetOf === null ||
        (wanted === 'spell' && ctx.becomesTargetOf !== 'spell')
      ) {
        return failure(clause);
      }
      const missing = missingFeatures(['selector:triggerSubject']);
      if (missing.length > 0) return failure(clause, missing);
      spell = { ok: true, value: { kind: 'triggerSubject' }, rule: clause.rule };
    } else {
      spell = objectRefOf(objects, ctx);
    }
    if (!spell.ok) return spell;
    if (spell.value.kind !== 'target' && spell.value.kind !== 'triggerSubject') {
      return failure(clause);
    }
    const cost: Cost[] = [];
    for (const item of costs.costs) {
      const lowered = lowerCost(item);
      if (!lowered.ok) return lowered;
      cost.push(lowered.value);
    }
    return {
      ok: true,
      value: [{ kind: 'counterUnlessPays', objects: spell.value, cost }],
      rule: clause.rule,
    };
  },
};

const DAMAGE: Lowering<IrClause, Effects> = {
  head: 'dealDamage',
  id: 'lower.damage',
  needs: ['effect:dealDamage'],
  lower(clause, ctx) {
    // Widespread Brutality (CR 701.47a, 120.3, 608.2h): "the Army you amassed deals damage equal to its power": "its" is that Army, the engine's `moved`, as the source is.
    const source = arg(clause, 'source');
    if (source?.kind !== 'noun' || source.det !== 'amassedArmy' || source.ref === undefined) {
      return lowerDamage(clause, ctx);
    }
    const outer = ctx.searched;
    ctx.searched = source.ref;
    try {
      return lowerDamage(clause, ctx);
    } finally {
      ctx.searched = outer;
    }
  },
};

/** "any other target" of damage that the attached creature deals: an any-target slot that leaves out the permanent the source is attached to (CR 115.4, 303.4b). */
function anyTargetButHost(noun: IrNoun, ctx: LowerContext): ReturnType<typeof recipientOf> {
  const { otherTarget: _apart, ...plain } = noun;
  const declared = recipientOf(plain, ctx);
  if (!declared.ok) return declared;
  const spec = ctx.targets[ctx.targets.length - 1];
  if (spec === undefined || spec.what.kind !== 'anyTarget')
    return { ok: false, needs: [], at: noun.span, rule: noun.rule };
  ctx.targets[ctx.targets.length - 1] = {
    ...spec,
    what: { ...spec.what, excluding: { hostOfSource: true } },
  };
  return declared;
}

function lowerDamage(clause: IrClause, ctx: LowerContext): LowerResult<Effects> {
  // "It deals 1 damage to you": the damage comes from the ability's own source when "it" is `~` (the binding pass
  // says so with the reference `self`). Since stage P28 (D-131) the creature that deals the damage may be another
  // object: "Target creature you control deals damage equal to its power to target creature you don't control" and
  // "Whenever a creature you control enters, it deals damage equal to its power to any target" are the engine's
  // `from` (a bite, CR 120.3: the creature is the source of the damage; it takes none back, unlike a fight).
  const source = arg(clause, 'source');
  // "... and the damage can't be prevented" is read only as the "instead" of a damage sentence (`ellipticalDamage`).
  if (arg(clause, 'unpreventable') !== undefined) return failure(clause);
  let from: ObjectRef | undefined;
  if (source !== undefined) {
    if (source.kind !== 'noun') return failure(clause);
    if (source.det === 'thisCard') {
      // Kozilek's Return (CR 113.6b, 113.7a): "If you do, this card deals 5 damage to each creature" after the ability exiled its own card from the graveyard it works from: the
      // ability's source deals the damage, as it last existed (the exiled card is a new object, CR 400.7). Only once an earlier instruction made the ability one of the graveyard.
      if (!ctx.usedGraveyardSource) return failure(clause);
    } else if (source.ref !== 'self') {
      const blocked = missingFeatures(['selector:damageSource']);
      if (blocked.length > 0) return failure(clause, blocked);
      const ref: ReturnType<typeof objectRefOf> =
        ctx.searched !== null && source.ref === ctx.searched
          ? // Aspiring Champion: "it deals damage equal to its power" after a reveal that put the card: the card put (the engine's `moved`).
            { ok: true, value: { kind: 'moved' }, rule: source.rule }
          : objectRefOf(source, ctx, { triggerSubject: true });
      if (!ref.ok) return ref;
      // Lothlórien Blade (CR 603.2, 113.7a): "Whenever equipped creature attacks, it deals damage equal to its power ...": the creature whose attack it was, the trigger's subject.
      if (ref.value.kind === 'attached' && ctx.attachedTrigger) {
        from = { kind: 'triggerSubject' };
      } else if (
        ref.value.kind !== 'target' &&
        ref.value.kind !== 'triggerSubject' &&
        // Pain for All (CR 303.4b, 120.3): "enchanted creature deals damage equal to its power" of an ability of the Aura itself: the creature it is attached to.
        ref.value.kind !== 'attached' &&
        ref.value.kind !== 'moved'
      ) {
        return failure(clause);
      } else {
        from = ref.value;
      }
    }
  }
  const to = operand(clause, 'to');
  if (to === undefined) return failure(clause);
  // Unquenchable Fury (CR 108.3, 402.1, 508.5): "it deals X damage to defending player, where X is the number of cards in their hand": "their" is the one player the damage goes
  // to (the defending player or a target), so the count is made of that player's hand as the damage is dealt.
  const only = itemsOf(to);
  const single = only.length === 1 ? only[0] : undefined;
  // Viseling (CR 603.2, 108.3): "that player" of an "each opponent's upkeep" trigger is the player of the event, whose hand "their" names.
  const thatPlayer = single?.det === 'triggerActor' && single.rule === 'noun.that-player';
  if (
    thatPlayer ||
    single?.det === 'defendingPlayer' ||
    (single?.det === 'target' && single.filter.types === undefined)
  ) {
    const them = recipientOf(single, ctx);
    if (
      them.ok &&
      them.value.kind !== 'each' &&
      (!thatPlayer || them.value.kind === 'triggerPlayer')
    ) {
      ctx.theirPlayer = them.value as PlayerSelector;
    }
  }
  const amount = amountArg(clause, 'amount', ctx);
  ctx.theirPlayer = null;
  if (!amount.ok) return amount;
  const effects: Effect[] = [];
  for (const item of itemsOf(to)) {
    // "Each other creature" leaves out the source of the ability, not the creature that deals the damage: it cannot
    // be said of another source (stage P28). Stage P34 (D-152): with the creature a target, the engine says which one is left out
    // (`except`): "Target creature you control deals damage equal to its power to each other creature and each opponent."
    // "Each other opponent" is another than the player the event is about, not than the source (Kediss, CR 102.2): read as any recipient.
    if (from !== undefined && item.other && item.det !== 'eachOpponent') {
      // D-446 (CR 115.3, 601.2c): "Target creature you control deals damage equal to its power to another target creature": "another" is a target that is not the target
      // of the slot before it, the creature that deals the damage; the engine's `differentFrom`.
      if (from.kind === 'target' && item.det === 'target' && itemsOf(to).length === 1) {
        const apart = recipientOf({ ...item, other: false, otherTarget: true }, ctx);
        if (!apart.ok) return apart;
        effects.push({ kind: 'dealDamage', amount: amount.value, to: apart.value, from });
        continue;
      }
      if (from.kind !== 'target' || item.det !== 'each') return failure(clause);
      const group = objectSelectorOf({ ...item, other: false }, ctx);
      if (!group.ok) return group;
      if (group.value.kind !== 'each') return failure(clause);
      effects.push({
        kind: 'dealDamage',
        amount: amount.value,
        to: { ...group.value, except: from },
        from,
      });
      continue;
    }
    // "the player or planeswalker it's attacking" (stage P31, D-140): what the creature attacks.
    // Storm, Queen of Wakanda (CR 120.3, 603.2): "~ deals damage equal to her power to that creature" in a trigger about another creature: the object whose event started it.
    // Pain for All (CR 115.4, 109.1): "enchanted creature deals damage ... to any other target": any target but that creature. There is no earlier target slot to differ from.
    const notHost =
      from?.kind === 'attached' && item.otherTarget === true && item.filter.anyTarget === true;
    const recipient = notHost
      ? anyTargetButHost(item, ctx)
      : item.det === 'attackedBy'
        ? attackedByOf(item, ctx)
        : item.det === 'triggerDamagedRecipient'
          ? triggerDamagedRecipientOf(item, ctx)
          : recipientOf(item, ctx, { triggerSubject: item.det === 'triggerSubject' });
    if (!recipient.ok) return recipient;
    effects.push({
      kind: 'dealDamage',
      amount: amount.value,
      to: recipient.value,
      ...(from === undefined ? {} : { from }),
    });
  }
  // "If a permanent dealt damage this way would die this turn, exile it instead" (Chandra, Awakened Inferno; CR 614.1a, 614.6): a rider on the one damage to a target. The permanent is
  // marked only when damage was dealt to it (prevented damage is not "dealt this way", CR 615.6), the engine's `exileIfDiesThisTurn` with `ifDamageDealt`.
  if (arg(clause, 'exileIfDies') !== undefined) {
    const [only] = effects;
    if (
      effects.length !== 1 ||
      only?.kind !== 'dealDamage' ||
      (only.to.kind !== 'target' && only.to.kind !== 'each')
    ) {
      return failure(clause);
    }
    const blocked = missingFeatures(['effect:exileIfDiesThisTurn']);
    if (blocked.length > 0) return failure(clause, blocked);
    effects.push({ kind: 'exileIfDiesThisTurn', objects: only.to, ifDamageDealt: true });
  }
  return { ok: true, value: effects, rule: clause.rule };
}

function zoneOf(clause: IrClause): IrZoneSpec | undefined {
  const a = arg(clause, 'to');
  return a?.kind === 'zoneSpec' ? a : undefined;
}

/**
 * "Return a land you control to its owner's hand": the controller chooses among their permanents
 * as the effect resolves (CR 608.2d), the engine's `choose` selector of a move to a hand. The
 * engine requires `controller: 'you'`, which the noun says; a choice cannot enter the battlefield.
 */
function lowerChosenReturn(clause: IrClause, what: IrNoun, zone: string): LowerResult<Effects> {
  // CR 608.2d, 110.2a (Haunting Voyage, D-139): "Return up to two creature cards of that type from your graveyard to the battlefield": the controller chooses none up to
  // that many cards of their graveyard, which enter under their control. Only the "up to" form of cards of a graveyard is read onto the battlefield.
  const toBattlefield = zone === 'battlefield';
  // Desecrate Reality (CR 608.2d, 110.2a): "Return a permanent card with an odd mana value from your graveyard to the battlefield": the one card is chosen as the effect resolves, not optional.
  const oneFromGraveyard =
    toBattlefield &&
    what.upTo !== true &&
    what.count === undefined &&
    what.filter.zone === 'graveyard';
  if (zone !== 'hand' && !(toBattlefield && what.upTo === true) && !oneFromGraveyard) {
    return failure(clause);
  }
  const blocked = missingFeatures(['selector:choose']);
  if (blocked.length > 0) return failure(clause, blocked);
  const filter = lowerFilter(what);
  if (!filter.ok) return filter;
  if (toBattlefield && filter.value.zone !== 'graveyard') return failure(clause);
  // Phenomenon Investigators (CR 108.3, 400.3): "a nonland permanent you own": chosen among the permanents the controller owns, whoever controls them.
  const owned = filter.value.ownedByYou === true && filter.value.controller === undefined;
  if (filter.value.controller !== 'you' && filter.value.zone !== 'graveyard' && !owned) {
    return failure(clause);
  }
  const count = what.count?.kind === 'number' ? what.count.value : undefined;
  if (what.upTo === true && (count === undefined || filter.value.zone !== 'graveyard')) {
    return failure(clause);
  }
  return {
    ok: true,
    value: [
      {
        kind: 'moveToZone',
        objects: {
          kind: 'choose',
          filter: filter.value,
          ...(count === undefined ? {} : { count }),
          ...(what.upTo === true ? { optional: true } : {}),
        },
        to: zone,
        ...(toBattlefield ? { controller: 'you' as const } : {}),
      },
    ],
    rule: clause.rule,
  };
}

/**
 * "Return ~ to the battlefield with X +1/+1 counters on it" (Cosima, CR 122.6, 614.1c, 400.7): see `RETURN`. The card is `this`, in exile as the ability resolves; X is read as the instruction
 * runs, before the card moves, and the card enters under its owner's control.
 */
function lowerReturnSelfWithCounters(
  clause: IrClause,
  to: IrZoneSpec,
  ctx: LowerContext,
): LowerResult<Effects> {
  const what = operand(clause, 'objects');
  const counted = to.countersAmount;
  if (
    counted === undefined ||
    what?.kind !== 'noun' ||
    what.det !== 'self' ||
    !ctx.exileSource ||
    to.zone !== 'battlefield' ||
    to.tapped === true ||
    to.counters !== undefined ||
    to.whose !== undefined ||
    operand(clause, 'attachTo') !== undefined
  ) {
    return failure(clause);
  }
  const blocked = missingFeatures([
    'selector:this',
    'ability:moveWithCountersAmount',
    'ability:functionsInExile',
  ]);
  if (blocked.length > 0) return failure(clause, blocked);
  const amount = lowerAmount(counted.amount, ctx, clause.rule);
  if (!amount.ok) return amount;
  return {
    ok: true,
    value: [
      {
        kind: 'moveToZone',
        objects: { kind: 'this' },
        to: 'battlefield',
        controller: 'owner',
        withCountersAmount: { counter: counted.counter, amount: amount.value },
      },
    ],
    rule: clause.rule,
  };
}

/**
 * "Return this card from your graveyard to the battlefield with a +1/+1 counter on it" (stage P30, D-135, CR 113.6b, 400.7, 122.6): an
 * ability of the card itself that works from the graveyard. Only the lowering of an ordinary activated ability allows it
 * (`ctx.graveyardSource`), which then gives the ability `functionsIn: 'graveyard'`; the card enters under its owner's control, which
 * is its controller's when it is activated from their own graveyard, with the counters it enters with (CR 614.1c).
 */
function lowerReturnSelf(
  clause: IrClause,
  to: IrZoneSpec,
  ctx: LowerContext,
): LowerResult<Effects> {
  const what = operand(clause, 'objects');
  // D-657 (Screams from Within, CR 603.10a, 303.4f): "When enchanted creature dies, return this card from your graveyard to the battlefield": the Aura has gone to the graveyard
  // with the creature and comes back as the card it is now (`thisCard`); it chooses what it enchants as it enters (`rules/aura-entry.ts`).
  if (
    what?.kind === 'noun' &&
    what.det === 'self' &&
    ctx.auraDies &&
    to.zone === 'battlefield' &&
    operand(clause, 'attachTo') === undefined
  ) {
    const blockedCard = missingFeatures(['selector:thisCard']);
    if (blockedCard.length > 0) return failure(clause, blockedCard);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: { kind: 'thisCard' },
          to: 'battlefield',
          controller: to.whose ?? 'you',
          ...(to.tapped === true ? { tapped: true } : {}),
          ...(to.counters === undefined ? {} : { withCounters: { ...to.counters } }),
        },
      ],
      rule: clause.rule,
    };
  }
  if (what?.kind !== 'noun' || what.det !== 'self' || !ctx.graveyardSource) return failure(clause);
  const blocked = missingFeatures(['selector:this']);
  if (blocked.length > 0) return failure(clause, blocked);
  ctx.usedGraveyardSource = true;
  // "... to the battlefield attached to target creature you control with power 1 or less" (stage P50, D-207, CR 303.4g): the host is a target of the ability.
  const host = operand(clause, 'attachTo');
  let attachTo: { kind: 'target'; id: string } | { kind: 'triggerSubject' } | undefined;
  if (host !== undefined) {
    if (to.zone !== 'battlefield') return failure(clause);
    const ref =
      host.kind === 'noun'
        ? objectRefOf(host, ctx, { triggerSubject: host.rule === 'noun.that-object' })
        : null;
    if (ref === null || !ref.ok) return ref ?? failure(clause);
    // Smoke Shroud (CR 303.4f, 603.2): "attached to that creature": the permanent that caused the trigger.
    if (ref.value.kind === 'triggerSubject') {
      attachTo = { kind: 'triggerSubject' };
    } else if (ref.value.kind === 'target') {
      attachTo = { kind: 'target', id: ref.value.id };
    } else return failure(clause);
  }
  // "... to the battlefield tapped and attacking" (CR 508.4): joins the combat of the attack the trigger is about, never declared (the engine's `enterAttacking` of what moved).
  if (to.attacking === true && (to.zone !== 'battlefield' || !ctx.youAttackBatchTrigger)) {
    return failure(clause);
  }
  const effect: Effect =
    to.zone === 'battlefield'
      ? {
          kind: 'moveToZone',
          objects: { kind: 'this' },
          to: 'battlefield',
          controller: 'owner',
          ...(to.tapped === true ? { tapped: true } : {}),
          ...(to.counters === undefined ? {} : { withCounters: { ...to.counters } }),
          ...(attachTo === undefined ? {} : { attachTo }),
        }
      : { kind: 'moveToZone', objects: { kind: 'this' }, to: 'hand' };
  // CR 708.2a, 708.3 (Deathmist Raptor): "... to the battlefield face up or face down": the controller chooses as the effect resolves (`chooseOne`); face down it is a 2/2 that morph can
  // turn up (`faceDownAs` `morph`). Only the plain return: no tapped, attacking, counters or attachment beside it.
  if (to.faceChoice === true) {
    if (
      effect.kind !== 'moveToZone' ||
      to.zone !== 'battlefield' ||
      to.tapped === true ||
      to.attacking === true ||
      to.counters !== undefined ||
      attachTo !== undefined
    ) {
      return failure(clause);
    }
    const faceBlocked = missingFeatures(['effect:chooseOne', 'ability:moveFaceDownMorph']);
    if (faceBlocked.length > 0) return failure(clause, faceBlocked);
    return {
      ok: true,
      value: [
        {
          kind: 'chooseOne',
          options: [
            { label: 'face up', effect },
            { label: 'face down', effect: { ...effect, faceDownAs: 'morph' } },
          ],
        },
      ],
      rule: clause.rule,
    };
  }
  if (to.attacking === true) {
    const attacking = missingFeatures(['effect:enterAttacking']);
    if (attacking.length > 0) return failure(clause, attacking);
    return {
      ok: true,
      value: [effect, { kind: 'enterAttacking', objects: { kind: 'moved' } }],
      rule: clause.rule,
    };
  }
  return { ok: true, value: [effect], rule: clause.rule };
}

const RETURN: Lowering<IrClause, Effects> = {
  head: 'return',
  id: 'lower.return',
  needs: ['effect:moveToZone'],
  lower(clause, ctx) {
    // Dance of the Manse (CR 205.1b): "If X is 6 or more, those permanents are 4/4 creatures in addition to their other types": the cards enter as creatures.
    if (clause.args.asCreaturePower !== undefined) {
      return lowerReturnAsCreature(clause, ctx, (plain) => RETURN.lower(plain, ctx));
    }
    const to = zoneOf(clause);
    // "Return it to the battlefield face down under your control" (Ashcloud Phoenix, CR 708.2a, 708.3, 603.10a): "it" is the card a dying creature became; it enters as a face-down 2/2
    // that morph can turn up (`faceDownAs` `morph`). Read nowhere else: face down is never dropped from another return.
    if (to?.faceDown === true) {
      const what = operand(clause, 'objects');
      if (
        to.zone !== 'battlefield' ||
        !ctx.diesTrigger ||
        what?.kind !== 'noun' ||
        !/^it$/iu.test(what.filter.raw.trim()) ||
        to.whose === 'owner'
      ) {
        return failure(clause);
      }
      const blocked = missingFeatures([
        'selector:triggerCard',
        'selector:triggerSubject',
        'ability:moveFaceDownMorph',
      ]);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ok: true,
        value: [
          {
            kind: 'moveToZone',
            objects:
              ctx.triggerCardZones === undefined
                ? { kind: 'triggerCard' }
                : { kind: 'triggerCard', zones: [...ctx.triggerCardZones] },
            to: 'battlefield',
            controller: 'you',
            faceDownAs: 'morph',
          },
        ],
        rule: clause.rule,
      };
    }
    // "Return the exiled card to its owner's graveyard" (stage P68, D-230, CR 607.2a, 400.3): the card a linked ability exiled goes to its owner's graveyard.
    const linked = operand(clause, 'objects');
    if (to?.zone === 'graveyard' && linked?.kind === 'noun' && linked.det === 'linkedExile') {
      return eachObject(
        clause,
        ctx,
        (objects) => ({ kind: 'moveToZone', objects, to: 'graveyard' }),
        'objects',
      );
    }
    // "Return the exiled card to the battlefield tapped" in an ability a token gains (Timothar, Baron of Bats, CR 400.7, 110.2a, 608.2c): the card the resolution that gave the ability
    // exiled, if it is still in exile, enters under the control of the player performing the effect.
    if (
      to?.zone === 'battlefield' &&
      linked?.kind === 'noun' &&
      linked.det === 'resolutionExiled'
    ) {
      return eachObject(
        clause,
        ctx,
        (objects) => ({
          kind: 'moveToZone',
          objects,
          to: 'battlefield',
          controller: 'you',
          ...(to.tapped === true ? { tapped: true } : {}),
        }),
        'objects',
      );
    }
    if (to === undefined || (to.zone !== 'hand' && to.zone !== 'battlefield')) {
      return failure(clause);
    }
    // Alesha, Who Smiles at Death (CR 508.4): "... to the battlefield tapped and attacking" of a card a target names; read for no other return, so a flag is never dropped.
    const aimed = operand(clause, 'objects');
    if (to.attacking === true && aimed?.kind === 'noun' && aimed.det === 'target') {
      if (
        to.zone !== 'battlefield' ||
        to.faceDown === true ||
        to.transformed === true ||
        to.from !== undefined ||
        to.countersAmount !== undefined ||
        operand(clause, 'attachTo') !== undefined
      ) {
        return failure(clause);
      }
      const blockedAttack = missingFeatures(['effect:enterAttacking', 'selector:moved']);
      if (blockedAttack.length > 0) return failure(clause, blockedAttack);
      const moved = eachObject(
        clause,
        ctx,
        (objects) => ({
          kind: 'moveToZone',
          objects,
          to: 'battlefield',
          controller: to.whose ?? 'you',
          tapped: true,
          ...(to.counters === undefined ? {} : { withCounters: { ...to.counters } }),
        }),
        'objects',
      );
      return moved.ok
        ? {
            ...moved,
            value: [...moved.value, { kind: 'enterAttacking', objects: { kind: 'moved' } }],
          }
        : moved;
    }
    // "Return ~ to the battlefield with X +1/+1 counters on it" (Cosima, CR 122.6, 614.1c, 400.7): the card of an ability that works from exile, coming back with as many counters as the amount
    // the sentence defines, read before the card moves (the card that returns is a new object). Read nowhere else: the amount of a return is never dropped from another one.
    if (to.countersAmount !== undefined) return lowerReturnSelfWithCounters(clause, to, ctx);
    if (to.from === 'graveyard') return lowerReturnSelf(clause, to, ctx);
    // "... tapped and attacking" is read only of a target card (above) and of the card of the source (`lowerReturnSelf`): any other return would drop the words.
    if (to.attacking === true) return failure(clause);
    const zone = to.zone;
    const refused = selfRefusal(clause, ctx);
    if (refused !== null) return refused;
    const chosen = operand(clause, 'objects');
    // Unquenchable Fury (CR 700.4, 108.3): "return it to your hand" is "its owner's hand" only when the card went to the graveyard of the player of the ability.
    if (
      zone === 'hand' &&
      to.whose === 'you' &&
      chosen?.kind === 'noun' &&
      /^it$/iu.test(chosen.filter.raw.trim()) &&
      !ctx.diesOwnGraveyard
    ) {
      return failure(clause);
    }
    // "When ~ dies, return it to the battlefield tapped and transformed under its owner's control" (Ojer Taq, Deepest Foundation, CR 712.14a, 700.4, 603.10a, 110.2a): "it" of a dies trigger
    // is the card the permanent became in the graveyard (as for "return it to the battlefield" above); it enters with its back face up, a card with no back face as it is.
    if (
      to.transformed === true &&
      zone === 'battlefield' &&
      ctx.diesTrigger &&
      !ctx.auraDies &&
      chosen?.kind === 'noun' &&
      chosen.det === 'triggerSubject' &&
      /^it$/iu.test(chosen.filter.raw.trim()) &&
      to.counters === undefined &&
      operand(clause, 'attachTo') === undefined
    ) {
      const blocked = missingFeatures([
        'selector:triggerCard',
        'selector:triggerSubject',
        'ability:enterTransformed',
      ]);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ok: true,
        value: [
          {
            kind: 'moveToZone',
            objects:
              ctx.triggerCardZones === undefined
                ? { kind: 'triggerCard' }
                : { kind: 'triggerCard', zones: [...ctx.triggerCardZones] },
            to: 'battlefield',
            controller: to.whose ?? 'you',
            ...(to.tapped === true ? { tapped: true } : {}),
            transformed: true,
          },
        ],
        rule: clause.rule,
      };
    }
    // "... then return this card to the battlefield transformed under your control" (Journey to Eternity, CR 712.14a): the Aura card that went to the graveyard with the creature it
    // enchanted, entering with its back face up. Read nowhere else: "transformed" is never dropped from another return.
    if (to.transformed === true) {
      if (
        zone !== 'battlefield' ||
        !ctx.auraDies ||
        chosen?.kind !== 'noun' ||
        chosen.det !== 'thisCard' ||
        to.tapped === true ||
        to.counters !== undefined ||
        operand(clause, 'attachTo') !== undefined
      ) {
        return failure(clause);
      }
      const blockedFace = missingFeatures(['selector:thisCard', 'ability:enterTransformed']);
      if (blockedFace.length > 0) return failure(clause, blockedFace);
      return {
        ok: true,
        value: [
          {
            kind: 'moveToZone',
            objects: { kind: 'thisCard' },
            to: 'battlefield',
            controller: to.whose ?? 'you',
            transformed: true,
          },
        ],
        rule: clause.rule,
      };
    }
    // "Choose up to four target creature cards in your graveyard. Return them to the battlefield." (Continue?, CR 608.2c, 601.2c, 400.7): "them" are the target cards an earlier instruction
    // chose from a graveyard, still there (one an earlier instruction moved is a new object, so is never read).
    if (
      chosen?.kind === 'noun' &&
      chosen.det !== 'target' &&
      /^(?:them|those cards)$/iu.test(chosen.filter.raw.trim())
    ) {
      const spec = ctx.targets.find((t) => t.id === chosen.ref);
      if (
        spec?.what.kind !== 'object' ||
        spec.what.filter.zone !== 'graveyard' ||
        ctx.removed.has(spec.id)
      ) {
        return failure(clause);
      }
    }
    // "Return it to the battlefield" of a dies or leaves trigger (D-568): `it` is the card the
    // permanent became. The same words in a spell or an unrelated trigger do not establish a card to return.
    if (
      zone === 'battlefield' &&
      chosen?.kind === 'noun' &&
      /^it$/iu.test(chosen.filter.raw.trim()) &&
      !ctx.itIsCard &&
      !ctx.diesTrigger
    ) {
      // Meren of Clan Nel Toth: "Choose target creature card in your graveyard. ... return it to the battlefield": "it" is the card the earlier instruction chose from a graveyard (CR 608.2c).
      const spec = ctx.targets.find((t) => t.id === chosen.ref);
      if (spec?.what.kind !== 'object' || spec.what.filter.zone !== 'graveyard') {
        return failure(clause);
      }
    }
    if (chosen?.kind === 'noun' && chosen.det === 'a') {
      return lowerChosenReturn(clause, chosen, zone);
    }
    // "Destroy target creature. Return it to its owner's hand." names an object that is gone, a card somewhere else now (CR 400.7).
    if (
      zone === 'hand' &&
      chosen !== undefined &&
      itemsOf(chosen).some((item) => item.ref !== undefined && ctx.removed.has(item.ref))
    ) {
      return failure(clause);
    }
    // "Whenever a nontoken creature you control dies, return that card to the battlefield under its owner's control" (stage P68, D-230, CR 400.7, 603.10a): the card
    // the permanent that died became in the graveyard, if it is still there.
    if (
      chosen?.kind === 'noun' &&
      zone === 'battlefield' &&
      chosen.det === 'triggerSubject' &&
      // "Whenever a creature you control without flying dies, return it to the battlefield ..." (Luminous Broodmoth): "it" of a dies trigger is the card too (CR 603.10a).
      (/^that card/iu.test(chosen.filter.raw) ||
        (ctx.diesTrigger && /^it$/iu.test(chosen.filter.raw.trim())))
    ) {
      const blocked = missingFeatures(['selector:triggerCard', 'selector:triggerSubject']);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ok: true,
        value: [
          {
            kind: 'moveToZone',
            objects:
              ctx.triggerCardZones === undefined
                ? { kind: 'triggerCard' }
                : { kind: 'triggerCard', zones: [...ctx.triggerCardZones] },
            to: 'battlefield',
            controller: to.whose ?? 'you',
            ...(to.tapped === true ? { tapped: true } : {}),
            ...(to.counters === undefined ? {} : { withCounters: { ...to.counters } }),
          },
        ],
        rule: clause.rule,
      };
    }
    // "When enchanted creature dies, return that card to the battlefield under its owner's control" (issue 89, Gift of Immortality, CR 400.7, 603.10a): "that card" is the card the
    // enchanted creature became in the graveyard, not the creature the Aura was attached to (the binding pass names that one). "Return it" (Journey to Eternity) is the same card.
    // Kaya's Ghostform (CR 603.6c, 603.10a): "dies or is put into exile" looks for the card in each zone the events name.
    if (
      (ctx.auraDies || ctx.attachedLeaves) &&
      zone === 'battlefield' &&
      chosen?.kind === 'noun' &&
      chosen.det === 'enchanted' &&
      (chosen.rule === 'noun.that-card' || chosen.rule === 'noun.it') &&
      operand(clause, 'attachTo') === undefined
    ) {
      const blocked = missingFeatures(['selector:triggerCard', 'selector:triggerSubject']);
      if (blocked.length > 0) return failure(clause, blocked);
      if (ctx.auraDies) ctx.returnedDyingCard = true;
      return {
        ok: true,
        value: [
          {
            kind: 'moveToZone',
            objects:
              ctx.triggerCardZones === undefined
                ? { kind: 'triggerCard' }
                : { kind: 'triggerCard', zones: [...ctx.triggerCardZones] },
            to: 'battlefield',
            controller: to.whose ?? 'you',
            ...(to.tapped === true ? { tapped: true } : {}),
            ...(to.counters === undefined ? {} : { withCounters: { ...to.counters } }),
          },
        ],
        rule: clause.rule,
      };
    }
    // "Whenever equipped creature dies, return it to its owner's hand" (Sword of the Realms, CR 400.7, 603.10a): the card the creature became in the graveyard, not the permanent the
    // Equipment was attached to, which is gone (and the Equipment is attached to nothing by the time the ability resolves). A token is no card, so it is not returned.
    if (
      ctx.diesTrigger &&
      zone === 'hand' &&
      chosen?.kind === 'noun' &&
      (chosen.det === 'enchanted' || chosen.det === 'equipped') &&
      (chosen.rule === 'noun.that-card' || chosen.rule === 'noun.it')
    ) {
      const blocked = missingFeatures(['selector:triggerCard', 'selector:triggerSubject']);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ok: true,
        value: [
          {
            kind: 'moveToZone',
            objects:
              ctx.triggerCardZones === undefined
                ? { kind: 'triggerCard' }
                : { kind: 'triggerCard', zones: [...ctx.triggerCardZones] },
            to: 'hand',
          },
        ],
        rule: clause.rule,
      };
    }
    // "Return that nonland permanent card to the battlefield" (stage P33, D-150, CR 608.2c): the card an earlier instruction chose from a
    // graveyard; a pronoun for anything else (a permanent on the battlefield, a player) is not a card to return. D-362 (Victimize): "the chosen cards" the same.
    // Wall of Tears (CR 509.3b, 400.7): "that creature" of "Whenever ~ blocks a creature, return that creature to its owner's hand at end of combat" is the creature blocked, a permanent on
    // the battlefield, not a card of a graveyard; `objectRefOf` binds it (`triggerSources`) where the caller reads the object of the trigger.
    const blockedCreature =
      zone === 'hand' &&
      ctx.blocksCreatureTrigger &&
      chosen?.kind === 'noun' &&
      chosen.rule === 'noun.that-object' &&
      /^that creature$/iu.test(chosen.filter.raw.trim());
    if (
      !blockedCreature &&
      chosen?.kind === 'noun' &&
      chosen.det === 'anaphor' &&
      /^(?:that|the chosen) /iu.test(chosen.filter.raw)
    ) {
      const spec = ctx.targets.find((t) => t.id === chosen.ref);
      // Gilraen, Dúnedain Protector (CR 400.7j, 608.2c): "Exile another target creature you control. You may return that card to the battlefield": the card the exile before it moved.
      const exiledBefore = chosen.ref !== undefined && ctx.exiledRef === chosen.ref;
      if (exiledBefore && zone === 'battlefield') {
        const blocked = missingFeatures(['selector:moved']);
        if (blocked.length > 0) return failure(clause, blocked);
        return {
          ok: true,
          value: [
            {
              kind: 'moveToZone',
              objects: { kind: 'moved' },
              to: 'battlefield',
              controller: to.whose ?? 'you',
              ...(to.tapped === true ? { tapped: true } : {}),
              ...(to.counters === undefined ? {} : { withCounters: { ...to.counters } }),
            },
          ],
          rule: clause.rule,
        };
      }
      // Heart-Shaped Herb (CR 701.21a, 400.7j, 608.2c): "You may sacrifice a creature. If you do, return that card to the battlefield under its owner's control": the card
      // the one permanent sacrificed before became in a graveyard (a token left none). The engine's choice among the cards the sacrifice put there takes the only one.
      const sacrificedBefore =
        chosen.ref !== undefined && ctx.sacrificedRef !== null && ctx.sacrificedRef === chosen.ref;
      if (
        sacrificedBefore &&
        zone === 'battlefield' &&
        operand(clause, 'attachTo') === undefined &&
        to.tapped !== true
      ) {
        const blocked = missingFeatures(['ability:chooseAmongSacrificed', 'selector:choose']);
        if (blocked.length > 0) return failure(clause, blocked);
        return {
          ok: true,
          value: [
            {
              kind: 'moveToZone',
              objects: {
                kind: 'choose',
                filter: { zone: 'graveyard', controller: 'you' },
                fromSacrificed: true,
                fromAnyGraveyard: true,
              },
              to: 'battlefield',
              controller: to.whose ?? 'you',
              ...(to.counters === undefined ? {} : { withCounters: { ...to.counters } }),
            },
          ],
          rule: clause.rule,
        };
      }
      if (spec?.what.kind !== 'object' || spec.what.filter.zone !== 'graveyard') {
        return failure(clause);
      }
    }
    // "... to the battlefield attached to that token" (issue 89, Forum Filibuster, CR 303.4f, 400.7j): the token the instruction before made, which names it.
    const hostNoun = operand(clause, 'attachTo');
    let attachTo: { readonly kind: 'moved' } | { readonly kind: 'attached' } | undefined;
    if (hostNoun !== undefined) {
      if (zone !== 'battlefield' || hostNoun.kind !== 'noun') return failure(clause);
      const host = objectRefOf(hostNoun, ctx, { token: true, moved: true });
      if (!host.ok) return host;
      // Mantle of the Ancients (CR 303.4b): "attached to enchanted creature", the permanent the Aura with the ability is attached to (the noun is read only on an Aura's own face).
      if (host.value.kind === 'attached') {
        const blockedAttached = missingFeatures(['selector:attached']);
        if (blockedAttached.length > 0) return failure(clause, blockedAttached);
        attachTo = { kind: 'attached' };
      } else {
        if (host.value.kind !== 'moved') return failure(clause);
        const blockedHost = missingFeatures(['ability:attachedToMoved']);
        if (blockedHost.length > 0) return failure(clause, blockedHost);
        attachTo = { kind: 'moved' };
      }
    }
    // CR 110.2a: what an effect puts onto the battlefield is controlled by the player performing it
    // unless the text says otherwise; the node says so rather than lean on the engine's default.
    // "Return it to its owner's hand" in a trigger of ~ dying (stage P35, D-176, CR 700.4, 400.7): "it" is the card the permanent became.
    return eachObject(
      clause,
      ctx,
      (objects) =>
        zone === 'battlefield'
          ? {
              kind: 'moveToZone',
              objects,
              to: zone,
              controller: to.whose ?? 'you',
              ...(to.tapped === true ? { tapped: true } : {}),
              // "... with a finality counter on it" (stage P68, D-230, CR 122.6): the counter it enters with.
              ...(to.counters === undefined ? {} : { withCounters: { ...to.counters } }),
              ...(attachTo === undefined ? {} : { attachTo }),
            }
          : { kind: 'moveToZone', objects, to: zone },
      'objects',
      zone === 'hand' || zone === 'battlefield'
        ? {
            thisCard: true,
            ...(zone === 'hand' && (ctx.itIsDamageSource || ctx.itStaysInCombat || blockedCreature)
              ? { triggerSubject: true }
              : {}),
          }
        : {},
    );
  },
};

/**
 * "Put ~ on top of its owner's library", "put target card from your graveyard on top of your
 * library" (CR 401.3): the engine moves the object to its owner's library, at the top or the bottom.
 */
const PUT_LIBRARY: Lowering<IrClause, Effects> = {
  head: 'putLibrary',
  id: 'lower.put-library',
  needs: ['effect:moveToZone'],
  lower(clause, ctx) {
    const to = zoneOf(clause);
    // CR 401.7, 706.2 (Underdark Rift): "just beneath the top X cards of that library, where X is the result": the engine's `moveToZone` with `beneathTop`, for a permanent on the battlefield.
    if (to?.zone === 'library' && to.beneath !== undefined) {
      const blocked = missingFeatures(['ability:moveBeneathTop']);
      if (blocked.length > 0) return failure(clause, blocked);
      const refusedBeneath = selfRefusal(clause, ctx);
      if (refusedBeneath !== null) return refusedBeneath;
      const above = lowerAmount(to.beneath, ctx, clause.rule);
      if (!above.ok) return above;
      return eachObject(clause, ctx, (objects) => ({
        kind: 'moveToZone',
        objects,
        to: 'library',
        beneathTop: above.value,
      }));
    }
    if (to?.zone !== 'library' || to.position === undefined) return failure(clause);
    const position = to.position;
    // "Put this card from your graveyard on top of your library" (CR 113.6b, 401.3): an ability of the card itself that works from the graveyard, which only an ordinary activated
    // ability can be (`ctx.graveyardSource`, as for "Return this card from your graveyard to your hand"); the card goes to its owner's library, on top or on the bottom.
    if (to.from === 'graveyard') {
      const what = operand(clause, 'objects');
      if (what?.kind !== 'noun' || what.det !== 'self' || !ctx.graveyardSource) {
        return failure(clause);
      }
      const blocked = missingFeatures(['selector:this']);
      if (blocked.length > 0) return failure(clause, blocked);
      ctx.usedGraveyardSource = true;
      return {
        ok: true,
        value: [{ kind: 'moveToZone', objects: { kind: 'this' }, to: 'library', position }],
        rule: clause.rule,
      };
    }
    // CR 401.7, 608.2n (Approach of the Second Sun): "put ~ into its owner's library seventh from the top" in the text of an instant or sorcery: the spell moves itself from the stack as it resolves
    // (it is no longer on the stack to go to the graveyard at the end), a number from the top or the bottom (Ultimate Nullification: "Put ~ on the bottom of its owner's library").
    const spellPutsItself =
      ctx.owner === 'spell' && (typeof position === 'number' || position === 'bottom');
    const refused = spellPutsItself ? null : selfRefusal(clause, ctx);
    if (refused !== null) return refused;
    // "Put all creatures on the bottom of their owners' libraries" (CR 401.4, 108.3): the engine's `moveToZone` with `ownersArrange`: each owner orders the cards that reach
    // the bottom of their library. Only a group of permanents, and only the bottom.
    if (to.owners === true) {
      const group = operand(clause, 'objects');
      if (group?.kind !== 'noun' || group.det !== 'each' || position !== 'bottom') {
        return failure(clause);
      }
      const blocked = missingFeatures(['ability:moveOwnersArrange']);
      if (blocked.length > 0) return failure(clause, blocked);
      return eachObject(clause, ctx, (objects) => ({
        kind: 'moveToZone',
        objects,
        to: 'library',
        position,
        ownersArrange: true,
      }));
    }
    // Bow of Nylea (CR 401.4): "on the bottom of your library in any order": the owner (the controller: the cards are of their own graveyard) arranges the cards that reach the bottom.
    if (to.anyOrder === true) {
      if (position !== 'bottom') return failure(clause);
      const blocked = missingFeatures(['ability:moveOwnersArrange']);
      if (blocked.length > 0) return failure(clause, blocked);
      return eachObject(clause, ctx, (objects) => ({
        kind: 'moveToZone',
        objects,
        to: 'library',
        position,
        ownersArrange: true,
      }));
    }
    // "Put any number of target creature cards from your graveyard on top of your library" (CR 401.4): their owner orders the cards that reach the top, when more than one can.
    const moving = operand(clause, 'objects');
    if (
      position === 'top' &&
      moving?.kind === 'noun' &&
      moving.det === 'target' &&
      (moving.anyNumber === true || (moving.count?.kind === 'number' && moving.count.value > 1))
    ) {
      const blocked = missingFeatures(['ability:moveOwnersArrange']);
      if (blocked.length > 0) return failure(clause, blocked);
      return eachObject(clause, ctx, (objects) => ({
        kind: 'moveToZone',
        objects,
        to: 'library',
        position,
        ownersArrange: true,
      }));
    }
    // "Put it into its owner's library third from the top" (stage P30, D-135, CR 401.7): "it" may be the card the permanent became.
    return eachObject(
      clause,
      ctx,
      (objects) => ({ kind: 'moveToZone', objects, to: 'library', position }),
      'objects',
      { thisCard: true },
    );
  },
};

/**
 * "Tap X untapped Myr you control", "tap two untapped creatures you control" (stage P31, D-140, CR 701.26a, 608.2d): the controller
 * chooses among the untapped permanents of the kind they control as the instruction runs, any number for "X" (`anyNumber`) or that many
 * (`count`); the engine's `tap` of a `choose` selector. "X" names the number chosen, which only "If you do" after it reads.
 */
const TAP_CHOSEN: Lowering<IrClause, Effects> = {
  head: 'tapChosen',
  id: 'lower.tap-chosen',
  needs: ['effect:tap', 'selector:choose'],
  lower(clause, ctx) {
    const objects = arg(clause, 'objects');
    if (objects?.kind !== 'noun' || objects.det !== 'a') return failure(clause);
    const anyNumber = objects.anyNumber === true;
    if (anyNumber) {
      const blocked = missingFeatures(['selector:anyNumber']);
      if (blocked.length > 0) return failure(clause, blocked);
    }
    const count = objects.count?.kind === 'number' ? objects.count.value : 1;
    if (!anyNumber && objects.count !== undefined && objects.count.kind !== 'number') {
      return failure(clause);
    }
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    const chosen: ChooseSelector = {
      kind: 'choose',
      filter: filter.value,
      ...(anyNumber ? { anyNumber: true as const } : count > 1 ? { count } : {}),
    };
    // Urge to Feed (CR 608.2c): "each of those Vampires" after this instruction names what it tapped.
    ctx.tappedRef = objects.ref ?? null;
    return { ok: true, value: [{ kind: 'tap', objects: chosen }], rule: clause.rule };
  },
};

/**
 * "Untap up to three lands" (stage P63, D-216, CR 701.26a, 608.2d): the controller chooses none up to the count among the tapped permanents of the kind
 * as the instruction runs, whoever controls them; the engine's `untap` of a `choose` selector with `upTo`.
 */
const UNTAP_CHOSEN: Lowering<IrClause, Effects> = {
  head: 'untapChosen',
  id: 'lower.untap-chosen',
  needs: ['effect:untap', 'selector:choose', 'selector:upTo'],
  lower(clause, ctx) {
    const objects = arg(clause, 'objects');
    if (
      objects?.kind !== 'noun' ||
      objects.det !== 'a' ||
      (objects.count?.kind !== 'number' && objects.count?.kind !== 'x')
    ) {
      return failure(clause);
    }
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    // "Untap up to X lands, where X is ..." (CR 107.3c): the amount the sentence defines X as, read as the instruction runs.
    const count = lowerAmount(objects.count, ctx, clause.rule);
    if (!count.ok) return count;
    const chosen: ChooseSelector = {
      kind: 'choose',
      filter: filter.value,
      count: count.value,
      upTo: true,
    };
    return { ok: true, value: [{ kind: 'untap', objects: chosen }], rule: clause.rule };
  },
};

/**
 * "You may reselect which player or permanent target attacking creature is attacking" (stage P31, D-140, CR 508.7): the engine's
 * `reselectAttack` of the target creature, which its controller's opponents' players, planeswalkers and battles are offered for.
 */
const RESELECT_ATTACK: Lowering<IrClause, Effects> = {
  head: 'reselectAttack',
  id: 'lower.reselect-attack',
  needs: ['effect:reselectAttack', 'selector:target', 'selector:attacking'],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    if (objects?.kind !== 'noun' || objects.det !== 'target') return failure(clause);
    return eachObject(clause, ctx, (selected) => ({ kind: 'reselectAttack', objects: selected }));
  },
};

/**
 * "You may reselect which player ~ is attacking" (Capricopian, CR 508.7): the engine's `reselectAttack` of the permanent with the ability, offering players only (CR 508.7c).
 */
const RESELECT_ATTACK_PLAYER: Lowering<IrClause, Effects> = {
  head: 'reselectAttackPlayer',
  id: 'lower.reselect-attack-player',
  needs: ['effect:reselectAttack'],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    if (objects?.kind !== 'noun' || objects.det !== 'self') return failure(clause);
    if (ctx.selfGone || ctx.owner === 'spell') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'reselectAttack', objects: { kind: 'this' }, playersOnly: true }],
      rule: clause.rule,
    };
  },
};

/**
 * "You may put an artifact card from your hand onto the battlefield" (stage P31, D-140, CR 400.7, 110.2a, 608.2d): the controller chooses a
 * card of the kind among the cards they own in that zone as the instruction runs (none with "you may"), the engine's `moveToZone` of a
 * `choose` selector (`optional` for "you may"); it enters under their control.
 */
const PUT_FROM_ZONE: Lowering<IrClause, Effects> = {
  head: 'putFromZone',
  id: 'lower.put-from-zone',
  needs: [
    'effect:moveToZone',
    'selector:choose',
    'ability:chooseAlsoGraveyard',
    'ability:chooseHandOrCommand',
    'selector:manaValueBelow',
    'amount:manaValueOf',
    'selector:triggerSubject',
    'amount:votesFor',
    'effect:forEachPlayer',
    'selector:chosenPlayer',
    'selector:triggerPlayer',
    'ability:moveWithCountersAmount',
  ],
  lower(clause, ctx) {
    // Infernal Offering (CR 608.2d, 110.2a): "that player returns a creature card from their graveyard to the battlefield": the player chosen before does it as themselves ("you" in it).
    if (arg(clause, 'thatPlayer') !== undefined) {
      // Pendant of Prosperity: with no player chosen before, "that player" is the one the sentence before it was said of ("its owner draws a card. That player may ...").
      // Braids, Conjurer Adept (CR 603.2b, 102.1): with neither, it is the player the trigger is about ("At the beginning of each player's upkeep, that player may ..."), the active player.
      const who: PlayerSelector | null = ctx.choseAPlayer
        ? { kind: 'chosenPlayer' }
        : ctx.lastPlayer?.kind === 'ownerOf' || ctx.lastPlayer?.kind === 'controllerOf'
          ? ctx.lastPlayer
          : ctx.thatPlayer?.selector.kind === 'triggerPlayer'
            ? ctx.thatPlayer.selector
            : null;
      if (who === null) return failure(clause);
      const { thatPlayer: _that, ...args } = clause.args;
      void _that;
      const inner = putFromZoneLowering({ ...clause, args }, ctx);
      if (!inner.ok) return inner;
      return {
        ok: true,
        value: inner.value.map(
          (effect): Effect => ({
            kind: 'forEachPlayer',
            players: who,
            effect,
            runsAs: 'each',
          }),
        ),
        rule: clause.rule,
      };
    }
    return putFromZoneLowering(clause, ctx);
  },
};

function putFromZoneLowering(clause: IrClause, ctx: LowerContext): LowerResult<Effects> {
  {
    const named = arg(clause, 'objects');
    const to = zoneOf(clause);
    const may = arg(clause, 'may');
    if (named?.kind !== 'noun' || named.det !== 'a') return failure(clause);
    // "... with mana value less than or equal to that damage" (issue 103, CR 202.3): the filter's limit is the damage of the trigger, read as the effect runs.
    let limit: Amount | undefined;
    let objects: IrNoun = named;
    if (named.filter.manaValueAtMostAmount !== undefined) {
      const blocked = missingFeatures(['selector:manaValueAtMost']);
      if (blocked.length > 0) return failure(clause, blocked);
      const amount = lowerAmount(named.filter.manaValueAtMostAmount, ctx, clause.rule);
      if (!amount.ok) return amount;
      // Minn, Wily Illusionist (CR 202.3, 208.1, 608.2h): "less than or equal to that creature's power", the power of the permanent the trigger is about, read from its last-known
      // information when it has left the battlefield ("Whenever an Illusion you control dies").
      const subjectPower =
        typeof amount.value === 'object' &&
        amount.value.kind === 'powerOf' &&
        amount.value.of.kind === 'triggerSubject';
      if (
        typeof amount.value !== 'object' ||
        // Anticausal Vestige (CR 202.3): the number of lands the controller has, read as the effect runs.
        (amount.value.kind !== 'triggerDamage' &&
          amount.value.kind !== 'countOf' &&
          !subjectPower) ||
        to?.zone !== 'battlefield'
      ) {
        return failure(clause);
      }
      limit = amount.value;
      const { manaValueAtMostAmount: _amount, ...rest } = named.filter;
      void _amount;
      objects = { ...named, filter: rest };
    }
    // CR 107.3a, 202.3: "a permanent card with mana value X or less": the X of the spell, read as the cards are chosen (`ObjectFilter.manaValueAtMost`).
    if (arg(clause, 'manaValueAtMost') !== undefined) {
      const blocked = missingFeatures(['selector:manaValueAtMost']);
      if (blocked.length > 0) return failure(clause, blocked);
      if (limit !== undefined || to?.zone !== 'battlefield') return failure(clause);
      const x = amountArg(clause, 'manaValueAtMost', ctx);
      if (!x.ok) return x;
      limit = x.value;
    }
    // Kodama of the East Tree (CR 202.3, 603.2c, 608.2d): "a permanent card with equal or lesser mana value": the mana value of the permanent the trigger is about (an {X} is 0 in the
    // hand and on the battlefield, CR 202.3e), read as the effect starts.
    const subjectLimit = arg(clause, 'manaValueAtMostSubject');
    if (subjectLimit !== undefined) {
      if (
        limit !== undefined ||
        !ctx.entersPermanentTrigger ||
        to?.zone !== 'battlefield' ||
        named.filter.zone !== 'hand'
      ) {
        return failure(clause);
      }
      const blocked = missingFeatures([
        'selector:manaValueAtMost',
        'amount:manaValueOf',
        'selector:triggerSubject',
      ]);
      if (blocked.length > 0) return failure(clause, blocked);
      limit = { kind: 'manaValueOf', of: { kind: 'triggerSubject' } };
    }
    // Next of Kin (CR 202.3, 603.10a, 608.2h): "a creature card you own with lesser mana value": below the mana value of the creature that died, as it last was (the engine's
    // `manaValueBelow` of the `manaValueOf` the `triggerSubject`), in the "dies" trigger of the attached creature.
    let below: Amount | undefined;
    if (arg(clause, 'manaValueBelowSubject') !== undefined) {
      if (
        limit !== undefined ||
        !ctx.diesTrigger ||
        to?.zone !== 'battlefield' ||
        named.filter.zone !== 'hand'
      ) {
        return failure(clause);
      }
      const blocked = missingFeatures([
        'selector:manaValueBelow',
        'amount:manaValueOf',
        'selector:triggerSubject',
      ]);
      if (blocked.length > 0) return failure(clause, blocked);
      below = { kind: 'manaValueOf', of: { kind: 'triggerSubject' } };
    }
    // "You may return a creature card from your graveyard to your hand" (stage P35, D-176, CR 608.2d): a card chosen from the graveyard,
    // none when the player may and does not.
    if (to?.zone === 'hand') {
      const filter = lowerFilter(objects);
      if (!filter.ok) return filter;
      const optionalReturn = may?.kind === 'flag' && may.value;
      // Issue 102 (Tasigur, CR 608.2d): "a nonland card of an opponent's choice": an opponent picks the card, never an offer.
      const byOpponent = objects.filter.chosenByOpponent === true;
      if (byOpponent) {
        const blocked = missingFeatures(['ability:chosenByOpponent']);
        if (blocked.length > 0) return failure(clause, blocked);
        if (optionalReturn) return failure(clause);
      }
      const move: Effect = {
        kind: 'moveToZone',
        objects: {
          kind: 'choose',
          filter: filter.value,
          ...(optionalReturn ? { optional: true as const } : {}),
          ...(byOpponent ? { chosenBy: 'opponent' as const } : {}),
        },
        to: 'hand',
      };
      return { ok: true, value: [move], rule: clause.rule };
    }
    if (to?.zone !== 'battlefield') return failure(clause);
    // Grave Endeavor (CR 122.6, 614.1c, 608.2h): "with a number of +1/+1 counters on it equal to that result": the amount is read as the instruction runs.
    let countersAmount: { counter: string; amount: Amount } | undefined;
    if (to.countersAmount !== undefined) {
      const blocked = missingFeatures(['ability:moveWithCountersAmount']);
      if (blocked.length > 0) return failure(clause, blocked);
      if (to.counters !== undefined) return failure(clause);
      const amount = lowerAmount(to.countersAmount.amount, ctx, clause.rule);
      if (!amount.ok) return amount;
      countersAmount = { counter: to.countersAmount.counter, amount: amount.value };
    }
    const lowered = lowerFilter(objects);
    if (!lowered.ok) return lowered;
    const filter = {
      ok: true as const,
      value: {
        ...lowered.value,
        ...(limit === undefined ? {} : { manaValueAtMost: limit }),
        ...(below === undefined ? {} : { manaValueBelow: below }),
      },
    };
    const optional = may?.kind === 'flag' && may.value;
    if (ctx.putWithThis) {
      const blocked = missingFeatures(['ability:putWithSource']);
      if (blocked.length > 0) return failure(clause, blocked);
    }
    // Extract from Darkness (CR 404.1, 608.2d): "you put a creature card from a graveyard onto the battlefield under your control": the cards of every graveyard are the candidates
    // (`fromAnyGraveyard`; the validator asks for `controller: 'you'`, which the engine does not read for it).
    const everyGraveyard = arg(clause, 'everyGraveyard');
    if (everyGraveyard !== undefined) {
      if (
        countersAmount !== undefined ||
        everyGraveyard.kind !== 'flag' ||
        !everyGraveyard.value ||
        limit !== undefined ||
        arg(clause, 'alsoGraveyard') !== undefined ||
        arg(clause, 'count') !== undefined ||
        to.attacking === true ||
        filter.value.zone !== 'graveyard' ||
        filter.value.controller !== undefined
      ) {
        return failure(clause);
      }
      const move: Effect = {
        kind: 'moveToZone',
        objects: {
          kind: 'choose',
          filter: { ...filter.value, controller: 'you' },
          fromAnyGraveyard: true,
          ...(optional ? { optional: true as const } : {}),
        },
        to: 'battlefield',
        ...(to.tapped === true ? { tapped: true } : {}),
      };
      ctx.searched = named.ref ?? null;
      return { ok: true, value: [move], rule: clause.rule };
    }
    // D-544 (CR 608.2d): "from your hand or graveyard": the cards of both places are the candidates.
    const both = arg(clause, 'alsoGraveyard');
    // Next of Kin (CR 903.8, 408.1, 608.2d): "from your hand or from the command zone": the cards of both places are the candidates.
    const commandToo = arg(clause, 'alsoCommand');
    if (commandToo !== undefined) {
      const blocked = missingFeatures(['ability:chooseHandOrCommand']);
      if (blocked.length > 0) return failure(clause, blocked);
      if (
        commandToo.kind !== 'flag' ||
        !commandToo.value ||
        both !== undefined ||
        arg(clause, 'count') !== undefined ||
        to.attacking === true ||
        filter.value.zone !== 'hand'
      ) {
        return failure(clause);
      }
    }
    // Issue 103 (CR 701.38b, 608.2c): "You may put a permanent card from your hand onto the battlefield for each free vote": up to that many cards, chosen as it resolves.
    const votes = arg(clause, 'count');
    let count: Amount | undefined;
    // CR 107.3a, 608.2d (Worldsoul's Rage): "Put up to X land cards from your hand and/or graveyard onto the battlefield tapped": up to the X of the spell, from the cards of both places.
    if (votes !== undefined && votes.kind === 'x') {
      if (
        !optional ||
        to.attacking === true ||
        filter.value.zone !== 'hand' ||
        both?.kind !== 'flag'
      ) {
        return failure(clause);
      }
      const lowered = lowerAmount(votes, ctx, clause.rule);
      if (!lowered.ok) return lowered;
      count = lowered.value;
    } else if (votes !== undefined) {
      if (
        votes.kind !== 'votesFor' ||
        !optional ||
        to.attacking === true ||
        filter.value.zone !== 'hand' ||
        both?.kind === 'flag'
      ) {
        return failure(clause);
      }
      const lowered = lowerAmount(votes, ctx, clause.rule);
      if (!lowered.ok) return lowered;
      count = lowered.value;
    }
    const move: Effect = {
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: filter.value,
        ...(count === undefined ? {} : { count }),
        ...(optional ? { optional: true as const } : {}),
        ...(both?.kind === 'flag' && both.value ? { alsoGraveyard: true as const } : {}),
        ...(commandToo === undefined ? {} : { alsoCommand: true as const }),
      },
      to: 'battlefield',
      ...(to.tapped === true ? { tapped: true } : {}),
      // CR 400.7 (Kodama of the East Tree): the card put there remembers this ability's source, for "it wasn't put onto the battlefield with this ability".
      ...(ctx.putWithThis ? { putWithSource: true as const } : {}),
      // "... to the battlefield with a finality counter on it" (CR 122.6): the counter it enters with.
      ...(to.counters === undefined ? {} : { withCounters: { ...to.counters } }),
      ...(countersAmount === undefined ? {} : { withCountersAmount: countersAmount }),
    };
    // "... onto the battlefield tapped and attacking" (stage P34, D-152, CR 508.4): the creature joins the combat, never declared as an
    // attacker, so nothing triggers from the declaration; the engine's `enterAttacking` of what was just put.
    if (to.attacking === true) {
      const blocked = missingFeatures(['effect:enterAttacking']);
      if (blocked.length > 0) return failure(clause, blocked);
      // Strefan, Maurer Progenitor (CR 608.2c): "It gains indestructible until end of turn." after the put: "it" is the one card put, the engine's `moved`, as with a put that does not attack.
      if (count === undefined) ctx.searched = named.ref ?? null;
      // Kaalia of the Vast (CR 508.4, 508.4a): "attacking that opponent": only in a trigger whose "that opponent" is the one player attacked.
      let attacked: 'triggerAttackedPlayer' | undefined;
      const whom = arg(clause, 'attackedPlayer');
      if (whom !== undefined) {
        if (whom.kind !== 'noun') return failure(clause);
        const named = playerSelectorOf(whom, ctx);
        if (!named.ok) return named;
        if (named.value.kind !== 'triggerAttackedPlayer') return failure(clause);
        attacked = 'triggerAttackedPlayer';
      }
      return {
        ok: true,
        value: [
          move,
          {
            kind: 'enterAttacking',
            objects: { kind: 'moved' },
            ...(attacked === undefined ? {} : { attacked }),
          },
        ],
        rule: clause.rule,
      };
    }
    // A player named with no attacking is not read.
    if (arg(clause, 'attackedPlayer') !== undefined) return failure(clause);
    // CR 400.7, 608.2c: "That creature gains haste until end of turn. Sacrifice it at the beginning of the next end step." after "You may put a creature card from your hand onto the
    // battlefield": the one card put (the engine's `moved`, nothing when the player puts none) is what the next sentences name, so the pronoun is let through (`ctx.searched`).
    if (count === undefined) ctx.searched = named.ref ?? null;
    // Next of Kin: "that creature" of the next sentence is the creature put onto the battlefield (the engine's `moved`), not the one that died.
    if (below !== undefined && ctx.auraDies) ctx.returnedDyingCard = true;
    // U.S.S. Farragut (CR 400.3): a card put from the controller's own hand is theirs, so "your library" is its owner's.
    if (
      count === undefined &&
      filter.value.zone === 'hand' &&
      filter.value.controller === 'you' &&
      both === undefined
    ) {
      ctx.putFromHandRef = named.ref ?? null;
    }
    return { ok: true, value: [move], rule: clause.rule };
  }
}

/**
 * "You may cast target Zombie creature card from your graveyard this turn" (stage P30, D-135, CR 601.2, 611.2a): the engine's
 * `mayCast` on the target card, for the rest of the turn (CR 514.2). The card is a target of the text, of your own graveyard.
 */
const MAY_CAST: Lowering<IrClause, Effects> = {
  head: 'mayCast',
  id: 'lower.may-cast',
  needs: [
    'effect:mayCast',
    'selector:target',
    'duration:untilEndOfTurn',
    'effect:gainActivatedAbilitiesOf',
  ],
  // A loyalty ability's sentence reads "you may" itself (`clause.optional`), as the words of the rule do (`may`): the permission is the offer, not an offer to give it.
  acceptsOptional: true,
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    if (objects?.kind !== 'noun' || objects.det !== 'target') return failure(clause);
    // Without "you may" the cast would not be a choice, which the engine's permission is not.
    const may = arg(clause, 'may');
    // (`effect.may-cast-any-graveyard` has "you may" in its words and no flag.)
    if (!clause.optional && may !== undefined && !(may.kind === 'flag' && may.value)) {
      return failure(clause);
    }
    // D-359: "If that spell would be put into your graveyard, exile it instead" is the rider of the permission (`exileInstead`).
    const exile = arg(clause, 'exileInstead');
    if (exile !== undefined && exile.kind !== 'flag') return failure(clause);
    // Issue 159 (Havengul Lich): "target creature card in a graveyard" (any player's), and the rider "When you cast it this turn, ~ gains all activated abilities of that card".
    const any = arg(clause, 'anyGraveyard');
    const rider = arg(clause, 'whenCast');
    if (
      (any !== undefined && any.kind !== 'flag') ||
      (rider !== undefined && rider.kind !== 'flag')
    ) {
      return failure(clause);
    }
    return eachObject(clause, ctx, (selected) => ({
      kind: 'mayCast',
      objects: selected,
      duration: 'untilEndOfTurn',
      ...(exile?.value === true ? { exileInstead: true as const } : {}),
      ...(any?.value === true ? { anyGraveyard: true as const } : {}),
      ...(rider?.value === true
        ? {
            whenCast: {
              kind: 'gainActivatedAbilitiesOf' as const,
              to: { kind: 'this' as const },
              from: { kind: 'triggerSubject' as const },
              duration: 'untilEndOfTurn' as const,
            },
          }
        : {}),
    }));
  },
};

/**
 * "You may cast Zombie spells from your graveyard this turn" (issue 159, CR 601.2, 611.2a): the engine's `mayCastSpells`, a permission for the rest of the turn that covers
 * every card of the controller's graveyard the filter describes.
 */
const MAY_CAST_SPELLS: Lowering<IrClause, Effects> = {
  head: 'mayCastSpells',
  id: 'lower.may-cast-spells',
  // "You may" is the sentence's own offer and the permission is optional anyway (nobody has to cast).
  acceptsOptional: true,
  needs: ['effect:mayCastSpells', 'duration:untilEndOfTurn'],
  lower(clause) {
    const objects = operand(clause, 'objects');
    if (objects?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [{ kind: 'mayCastSpells', spells: filter.value, duration: 'untilEndOfTurn' }],
      rule: clause.rule,
    };
  },
};

/**
 * The mana a spec produces; a color choice is only possible while paying for a mana ability. Null for the specs whose count comes from elsewhere in the ability ("one mana of
 * that color for each ...", "X mana of any one color, where X is ..."): `lowerManaAbility` builds those itself.
 */
export function lowerMana(spec: IrManaSpec): ManaProduction | null {
  switch (spec.what.kind) {
    case 'symbols':
      return { kind: 'fixed', mana: spec.what.symbols as ManaColor[] };
    case 'oneOf':
      return { kind: 'oneOf', colors: spec.what.colors as ManaColor[] };
    case 'anyColor':
      return spec.what.count === undefined
        ? { kind: 'anyColor' }
        : { kind: 'anyColor', count: spec.what.count };
    case 'commanderIdentity':
      return { kind: 'commanderIdentity' };
    case 'chosenColor':
      if (spec.what.count !== undefined) return { kind: 'chosenColor', count: spec.what.count };
      return spec.what.or === undefined
        ? { kind: 'chosenColor' }
        : { kind: 'chosenColor', or: spec.what.or };
    case 'colorsAmongCards':
    // Lowered by `lowerManaAbility`, which reads the filter of the cards; an instruction of a spell has no color choice.
    case 'thatColor':
    case 'anyOneColorThatMuch':
    case 'anyOneColorX':
    case 'anyCombinationX':
    case 'anyCombinationRemoved':
    case 'couldProduceThatType':
    case 'producedType':
      // Only the effect of a triggered mana ability, which `lowerTappedForMana` builds itself.
      return null;
    case 'devotionToChosenColor':
      // CR 605.3b, 700.5: only after "Choose a color." in a mana ability (`lowerChosenColorDevotion`); the ordinary lowering of an instruction refuses it.
      return { kind: 'anyColorDevotion' };
    case 'anyCombination':
      return {
        kind: 'anyCombination',
        count: spec.what.count,
        ...(spec.what.distinct === true ? { distinct: true as const } : {}),
        ...(spec.what.colors === undefined ? {} : { colors: spec.what.colors }),
      };
    case 'combination':
      // The engine stores a combination in the order W, U, B, R, G, C (CR 106.4: the pool does not
      // order mana), so {R}{W} is `['W', 'R']`.
      return {
        kind: 'combination',
        options: spec.what.options.map((option) => sortedMana(option)),
      };
    case 'eachColorAmong': {
      // CR 105.2, 605.3b: one mana of each color among the battlefield permanents the noun names, read as the mana ability is activated.
      const { zone, ...rest } = spec.what.of.filter;
      if (zone !== undefined && zone !== 'battlefield') return null;
      const filter = lowerFilter({ ...spec.what.of, filter: rest });
      return filter.ok ? { kind: 'eachColorAmong', filter: filter.value } : null;
    }
    case 'couldProduce':
      // CR 106.7: the permanents are the lands of one player; "any type" keeps colorless.
      return {
        kind: 'couldProduce',
        lands: {
          types: ['land'],
          ...(spec.what.subtype === undefined ? {} : { subtypes: [spec.what.subtype] }),
          controller: spec.what.whose === 'you' ? 'you' : 'opponent',
        },
        ...(spec.what.anyType ? { anyType: true } : {}),
      };
  }
}

const MANA_ORDER = ['W', 'U', 'B', 'R', 'G', 'C'];

/**
 * "Prevent all combat damage that would be dealt to you this turn. For each 1 damage prevented this way, create a 2/1 white and black Inkling creature token with flying." (CR 615.5,
 * 615.6, 111.2): the shield `lower.prevent-damage` makes, and the token the engine makes for each 1 damage it prevents (`preventDamage.perPrevented`), one token of a predefined or a
 * described kind with no entry condition of its own.
 */
const PREVENT_DAMAGE_PER_PREVENTED: Lowering<IrClause, Effects> = {
  head: 'preventDamagePerPrevented',
  id: 'lower.prevent-damage-per-prevented',
  needs: ['effect:preventDamage', 'duration:untilEndOfTurn', 'selector:tokensPerPrevented'],
  takesDuration: true,
  lower(clause, ctx) {
    const { token, ...rest } = clause.args;
    if (token?.kind !== 'token') return failure(clause);
    const shield = PREVENT_DAMAGE.lower({ ...clause, verb: 'preventDamage', args: rest }, ctx);
    if (!shield.ok) return shield;
    const [prevented, ...others] = shield.value;
    if (prevented?.kind !== 'preventDamage' || others.length > 0) return failure(clause);
    const { duration: _duration, ...tokenClause } = clause;
    void _duration;
    const created = lowerPerPreventedToken(
      { ...tokenClause, verb: 'createToken', args: { token } },
      ctx,
    );
    if (!created.ok) return created;
    return {
      ok: true,
      value: [{ ...prevented, perPrevented: { token: created.value } }],
      rule: clause.rule,
    };
  },
};

/** The one token a `createToken` clause makes for each 1 damage prevented (CR 615.5, 111.2): a predefined or described kind with no count, controller or entry condition of its own. */
export function lowerPerPreventedToken(
  clause: IrClause,
  ctx: LowerContext,
): LowerResult<Extract<TokenSpec, { kind: 'preset' | 'custom' }>> {
  const made = lowerCreateToken(clause, ctx);
  if (!made.ok) return made;
  const [created, ...more] = made.value;
  if (
    created?.kind !== 'createToken' ||
    more.length > 0 ||
    created.count !== 1 ||
    created.controller !== undefined ||
    created.tapped !== undefined ||
    created.attacking !== undefined ||
    created.forEachOpponent !== undefined ||
    (created.token.kind !== 'custom' && created.token.kind !== 'preset') ||
    (created.token.kind === 'custom' && created.token.ptAmount !== undefined)
  ) {
    return failure(clause);
  }
  const blocked = missingFeatures(['effect:createToken']);
  if (blocked.length > 0) return failure(clause, blocked);
  return { ok: true, value: created.token, rule: clause.rule };
}

/**
 * "Prevent all damage that would be dealt by creatures this turn. You gain life equal to the damage prevented this way." (issue 1052, Chant of Vitu-Ghazi; CR 615.5, 119.9): the shield
 * `lower.prevent-damage` makes, and the life its controller gains each time it prevents damage (`preventDamage.gainPrevented`).
 */
const PREVENT_DAMAGE_GAIN_LIFE: Lowering<IrClause, Effects> = {
  head: 'preventDamageGainLife',
  id: 'lower.prevent-damage-gain-life',
  needs: ['effect:preventDamage', 'duration:untilEndOfTurn', 'selector:lifePerPrevented'],
  takesDuration: true,
  lower(clause, ctx) {
    const shield = PREVENT_DAMAGE.lower({ ...clause, verb: 'preventDamage' }, ctx);
    if (!shield.ok) return shield;
    const [prevented, ...others] = shield.value;
    if (
      prevented?.kind !== 'preventDamage' ||
      others.length > 0 ||
      prevented.duration !== 'untilEndOfTurn' ||
      prevented.perPrevented !== undefined ||
      prevented.countersPrevented !== undefined ||
      prevented.reflect !== undefined
    ) {
      return failure(clause);
    }
    const blocked = missingFeatures(['effect:gainLife']);
    if (blocked.length > 0) return failure(clause, blocked);
    return { ok: true, value: [{ ...prevented, gainPrevented: true }], rule: clause.rule };
  },
};

/**
 * "If damage would be dealt to that creature this turn, prevent that damage and put that many +1/+1 counters on it." (Gatta and Luzzu, CR 615.5, 122.6): the shield `lower.prevent-damage` makes
 * for the creature, and the counters the engine puts on it for the damage it prevents (`preventDamage.countersPrevented`). Only +1/+1 counters.
 */
const PREVENT_DAMAGE_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'preventDamageCounters',
  id: 'lower.prevent-damage-counters',
  needs: ['effect:preventDamage', 'duration:untilEndOfTurn', 'selector:countersPerPrevented'],
  takesDuration: true,
  lower(clause, ctx) {
    const { counter, ...rest } = clause.args;
    if (counter?.kind !== 'counterSpec' || counter.name !== '+1/+1') return failure(clause);
    const shield = PREVENT_DAMAGE.lower({ ...clause, verb: 'preventDamage', args: rest }, ctx);
    if (!shield.ok) return shield;
    const [prevented, ...others] = shield.value;
    if (
      prevented?.kind !== 'preventDamage' ||
      others.length > 0 ||
      prevented.to.kind !== 'target'
    ) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [{ ...prevented, countersPrevented: counter.name }],
      rule: clause.rule,
    };
  },
};

function sortedMana(symbols: readonly string[]): ManaColor[] {
  return [...symbols].sort((a, b) => MANA_ORDER.indexOf(a) - MANA_ORDER.indexOf(b)) as ManaColor[];
}

const ADD_MANA: Lowering<IrClause, Effects> = {
  head: 'addMana',
  id: 'lower.add-mana',
  needs: ['effect:addMana'],
  // Issue 345 (Soulbright Flamekin, CR 608.2c): "If this is the third time this ability has resolved this turn, you may add {R}{R}...": the offer is the engine's `may` of the mana.
  acceptsOptional: true,
  lower(clause, ctx) {
    // Karn, Legacy Reforged: "This mana can't be spent to cast nonartifact spells." (CR 106.6), the restriction of a Powerstone on the mana the instruction adds.
    if (arg(clause, 'noNonartifact') !== undefined) {
      const { noNonartifact: _flag, ...args } = clause.args;
      void _flag;
      const added = ADD_MANA.lower({ ...clause, args }, ctx);
      if (!added.ok) return added;
      const [only, ...more] = added.value;
      if (more.length > 0 || only?.kind !== 'addMana' || only.mana.kind !== 'fixed') {
        return failure(clause);
      }
      const mana = { ...only.mana, spendOnly: { noSpellsWithout: ['artifact' as const] } };
      return { ...added, value: [{ ...only, mana }] };
    }
    if (clause.optional) {
      const blocked = missingFeatures(['effect:may']);
      if (blocked.length > 0) return failure(clause, blocked);
      const added = ADD_MANA.lower({ ...clause, optional: false }, ctx);
      if (!added.ok) return added;
      return {
        ok: true,
        value: added.value.map((effect) => ({ kind: 'may' as const, effect })),
        rule: clause.rule,
      };
    }
    const spec = arg(clause, 'mana');
    if (spec?.kind !== 'manaSpec') return failure(clause);
    // Victory Chimes, Spectral Searchlight: the mana of a player of the controller's choice is only a mana ability's (`lower/activated.ts`); said anywhere else it would give the mana to the controller.
    if (arg(clause, 'forChosenPlayer') !== undefined) return failure(clause);
    // "Until end of turn, you don't lose this mana as steps and phases end." (Prismari deck group 2, D-650, CR 500.5): the fixed mana the effect adds stays in the pool until the turn
    // ends. A choice of mana would be chosen later than the sentence says, so only fixed mana.
    const staysFlag = arg(clause, 'stays');
    const stays = staysFlag?.kind === 'flag' && staysFlag.value;
    // "Until end of combat, you don't lose this mana as steps end." (Avatar Roku, Firebender, CR 500.5a, 106.4): fixed symbols only, kept through the steps of combat.
    const combatFlag = arg(clause, 'staysCombat');
    if (combatFlag?.kind === 'flag' && combatFlag.value) {
      const blockedCombat = missingFeatures(['selector:manaStaysThroughCombat']);
      if (blockedCombat.length > 0) return failure(clause, blockedCombat);
      if (spec.what.kind !== 'symbols' || arg(clause, 'times') !== undefined)
        return failure(clause);
      const produced = lowerMana(spec);
      if (produced === null || produced.kind !== 'fixed') return failure(clause);
      return {
        ok: true,
        value: [{ kind: 'addMana', mana: { ...produced, staysUntilEndOfCombat: true as const } }],
        rule: clause.rule,
      };
    }
    if (stays) {
      const blockedStays = missingFeatures(['selector:manaStays']);
      if (blockedStays.length > 0) return failure(clause, blockedStays);
      // A choice of color is made as the effect resolves (the engine's `chooseOne`), and each option adds the mana that stays (CR 106.4, 500.5): "two mana of any one color", "{R} or {G}"
      // and "in any combination of colors". "Different colors" is not said by `chooseOne` (below).
      const choice =
        spec.what.kind === 'anyColor' ||
        spec.what.kind === 'anyOneColorThatMuch' ||
        spec.what.kind === 'oneOf' ||
        (spec.what.kind === 'anyCombination' && spec.what.distinct !== true);
      if (spec.what.kind !== 'symbols' && !choice) return failure(clause);
    }
    const keeps = stays ? { staysUntilEndOfTurn: true as const } : {};
    // "Add that much mana of any one color." (Photon, Mighty Marvel, CR 106.1b, 120.3, 603.2): the color is chosen as the effect resolves, and as many mana of it as the damage of the event
    // that caused the trigger (the engine's `triggerDamage`, which `validateCard` allows only in a trigger that has damage): the engine's `chooseOne` of the five colors, each option
    // adding that many mana of its color.
    if (spec.what.kind === 'anyOneColorThatMuch') {
      if (arg(clause, 'times') !== undefined) return failure(clause);
      const blocked = missingFeatures(['effect:chooseOne']);
      if (blocked.length > 0) return failure(clause, blocked);
      const amount = lowerAmount(spec.what.amount, ctx, clause.rule);
      if (!amount.ok) return amount;
      return {
        ok: true,
        value: [
          {
            kind: 'chooseOne',
            options: (['W', 'U', 'B', 'R', 'G'] as const).map((color) => ({
              label: `{${color}}`,
              effect: {
                kind: 'addMana',
                mana: { kind: 'fixed', mana: [color], times: amount.value, ...keeps },
              },
            })),
          },
        ],
        rule: clause.rule,
      };
    }
    // Carpet of Flowers (CR 106.1b, 107.3c, 608.2d): "add X mana of any one color, where X is ..." as the instruction of an ability that is no mana ability: the color is chosen as it
    // resolves (the engine's `chooseOne` of the five colors), each option adding that many mana of it.
    if (spec.what.kind === 'anyOneColorX') {
      if (arg(clause, 'times') !== undefined || ctx.xIs === null) return failure(clause);
      const blocked = missingFeatures(['effect:chooseOne']);
      if (blocked.length > 0) return failure(clause, blocked);
      const amount = lowerAmount({ kind: 'x', span: spec.span }, ctx, clause.rule);
      if (!amount.ok) return amount;
      return {
        ok: true,
        value: [
          {
            kind: 'chooseOne',
            options: (['W', 'U', 'B', 'R', 'G'] as const).map((color) => ({
              label: `{${color}}`,
              effect: {
                kind: 'addMana',
                mana: { kind: 'fixed', mana: [color], times: amount.value, ...keeps },
              },
            })),
          },
        ],
        rule: clause.rule,
      };
    }
    // "Add {R} for each tapped land your opponents control." (stage P34, D-152, CR 106.1): the fixed mana once for each of an amount read
    // as the effect runs; a spell or a triggered ability only (a mana ability fixes its production before it resolves, CR 605.1a).
    if (arg(clause, 'times') !== undefined) {
      // Issue 114 (Coalition Relic, CR 106.1b): "one mana of any color for each ...": a color of the five chosen for each mana, on its own (the card's ruling).
      const anyColor = spec.what.kind === 'anyColor' && spec.what.count === undefined;
      if (spec.what.kind !== 'symbols' && spec.what.kind !== 'oneOf' && !anyColor) {
        return failure(clause);
      }
      const times = amountArg(clause, 'times', ctx);
      if (!times.ok) return times;
      if (spec.what.kind === 'oneOf' || spec.what.kind === 'anyColor') {
        const colors: readonly string[] =
          spec.what.kind === 'oneOf' ? spec.what.colors : ['W', 'U', 'B', 'R', 'G'];
        const blocked = missingFeatures(['effect:chooseOne']);
        if (blocked.length > 0) return failure(clause, blocked);
        return {
          ok: true,
          value: [
            {
              kind: 'chooseOne',
              times: times.value,
              options: colors.map((color) => ({
                label: `{${color}}`,
                effect: {
                  kind: 'addMana',
                  mana: { kind: 'fixed', mana: [color as ManaColor], ...keeps },
                },
              })),
            },
          ],
          rule: clause.rule,
        };
      }
      const mana = spec.what.symbols as ManaColor[];
      return {
        ok: true,
        value: [
          {
            kind: 'addMana',
            mana: {
              kind: 'fixed',
              mana,
              times: times.value,
              ...(stays ? { staysUntilEndOfTurn: true as const } : {}),
            },
          },
        ],
        rule: clause.rule,
      };
    }
    // "Add an additional {C}" (stage P31) is only the effect of a triggered mana ability, which `lowerTriggered` builds itself.
    if (arg(clause, 'additional') !== undefined) return failure(clause);
    // "Add four mana in any combination of colors." (CR 106.1b, 608.2d): each mana is a color chosen on its own as the instruction resolves, which is the engine's
    // `chooseOne` of the five colors repeated `count` times, each option adding one mana of that color. "Different colors" cannot be said this way: the
    // choices would not exclude one another.
    if (spec.what.kind === 'anyCombination' && spec.what.distinct !== true) {
      const blocked = missingFeatures(['effect:chooseOne']);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ok: true,
        value: [
          {
            kind: 'chooseOne',
            times: spec.what.count,
            options: (spec.what.colors ?? (['W', 'U', 'B', 'R', 'G'] as const)).map((color) => ({
              label: `{${color}}`,
              effect: {
                kind: 'addMana',
                mana: { kind: 'fixed', mana: [color], ...keeps },
              } as Effect,
            })),
          },
        ],
        rule: clause.rule,
      };
    }
    // "Whenever a land you control enters, add one mana of any color." (Lotus Cobra, CR 106.1b, 608.2d, 605.1b): an instruction of a spell or of an ability that is not a mana ability
    // (a triggered ability whose event is not a mana ability uses the stack, CR 605.1b), so the color is chosen as it resolves: the engine's `chooseOne` of the five colors, each
    // option adding the mana of that one color ("two mana of any one color" adds both of the same color).
    if (spec.what.kind === 'anyColor') {
      const blocked = missingFeatures(['effect:chooseOne']);
      if (blocked.length > 0) return failure(clause, blocked);
      const count = spec.what.count ?? 1;
      return {
        ok: true,
        value: [
          {
            kind: 'chooseOne',
            options: (['W', 'U', 'B', 'R', 'G'] as const).map((color) => ({
              label: `{${color}}`,
              effect: {
                kind: 'addMana',
                mana: { kind: 'fixed', mana: Array.from({ length: count }, () => color), ...keeps },
              } as Effect,
            })),
          },
        ],
        rule: clause.rule,
      };
    }
    // "+1: Add {R} or {G}." (Domri, Anarch of Bolas, CR 106.1b, 608.2d, 605.1a): a loyalty ability is no mana ability (CR 605.1a), so it uses the stack and the color is chosen as it
    // resolves: the engine's `chooseOne` of the colors named, each option adding the mana of that one color.
    if (spec.what.kind === 'oneOf') {
      const blocked = missingFeatures(['effect:chooseOne']);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ok: true,
        value: [
          {
            kind: 'chooseOne',
            options: spec.what.colors.map((color) => ({
              label: `{${color}}`,
              effect: {
                kind: 'addMana',
                mana: { kind: 'fixed', mana: [color as ManaColor], ...keeps },
              },
            })),
          },
        ],
        rule: clause.rule,
      };
    }
    // The interpreter's addMana effect adds fixed mana only: it has no color decision while a
    // spell or ability resolves (a mana ability chooses while paying instead).
    if (spec.what.kind !== 'symbols') {
      return { ok: false, needs: ['selector:colorChoice'], at: spec.span, rule: spec.rule };
    }
    const produced = lowerMana(spec);
    if (produced === null) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'addMana',
          mana:
            stays && produced.kind === 'fixed'
              ? { ...produced, staysUntilEndOfTurn: true as const }
              : produced,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose a color." (CR 105.1, 608.2d): the engine's `chooseColor`, the controller choosing one of the five colors as the effect resolves; "of the chosen color" in the instructions
 * after it reads that color. In a mana ability the sentence is read together with the one after it (`lowerChosenColorDevotion`, CR 605.3b), before this lowering is reached.
 */
const CHOOSE_COLOR: Lowering<IrClause, Effects> = {
  head: 'chooseColor',
  id: 'lower.choose-color',
  needs: ['effect:chooseColor'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'chooseColor' }],
    rule: clause.rule,
  }),
};

const CHOOSE_CREATURE_TYPE: Lowering<IrClause, Effects> = {
  head: 'chooseCreatureType',
  id: 'lower.choose-creature-type',
  needs: ['effect:chooseCreatureType'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'chooseCreatureType' }],
    rule: clause.rule,
  }),
};

/** "That many" (of the cards discarded, alone or less a number) read as each player's own discard; null for any other amount. */
function ownDiscardCount(amount: Amount): Amount | null {
  if (typeof amount !== 'object') return null;
  if (amount.kind === 'minus') {
    const of = ownDiscardCount(amount.of);
    return of === null ? null : { kind: 'minus', of, by: amount.by };
  }
  return amount.kind === 'thisWay' && amount.what === 'discarded'
    ? { kind: 'thisWay', what: 'discardedByAffected' }
    : null;
}

function readsHandOf(amount: Amount, who: PlayerSelector): boolean {
  if (typeof amount !== 'object' || amount.kind !== 'countOf') return false;
  const { zone, owner, ...rest } = amount.filter;
  return zone === 'hand' && owner === who && Object.keys(rest).length === 0;
}

function playerVerb(
  verb:
    | 'draw'
    | 'discard'
    | 'gainLife'
    | 'loseLife'
    | 'gainEnergy'
    | 'gainExperience'
    | 'gainRad'
    | 'shuffle'
    | 'mill',
): Lowering<IrClause, Effects> {
  return {
    head: verb,
    id: `lower.${verb}`,
    needs: [`effect:${verb}`],
    lower(clause, ctx) {
      const who = arg(clause, 'player');
      if (who?.kind !== 'noun') return failure(clause);
      const player = playerSelectorOf(who, ctx);
      if (!player.ok) return player;
      // CR 609.3 (Entropic Battlecruiser): "each opponent who can't" after it names the players this discard found no card for.
      if (verb === 'discard') ctx.couldntAfter = 'discard';
      // Mr. Foxglove (CR 608.2c): "If you didn't draw cards this way" reads the draws of the text, which must all be the controller's.
      if (verb === 'draw') {
        ctx.drewBefore =
          player.value.kind === 'you' && ctx.drewBefore !== 'other' ? 'you' : 'other';
      }
      if (verb === 'shuffle') {
        return { ok: true, value: [{ kind: 'shuffle', player: player.value }], rule: clause.rule };
      }
      // "Discard their hand" (stage P52, D-210, CR 701.9): as many cards as the hand holds, counted as the instruction comes up.
      if (verb === 'discard' && arg(clause, 'hand') !== undefined) {
        // "Each player discards their hand" (Lorehold group 3, CR 701.9a): each player discards the hand they have as their instruction comes up, so the count is not the controller's.
        // "Discard all the cards in your hand" (CR 701.9a, 608.2c): the same whole-hand discard, whose cards "that many" counts afterwards.
        if (player.value.kind !== 'you' || arg(clause, 'allCards') !== undefined) {
          if (arg(clause, 'allCards') !== undefined) {
            ctx.thisWay = 'discarded';
            // Several players discard: "that many" of a draw by the same players is each one's own number (CR 608.2c).
            ctx.eachDiscarded = ['eachPlayer', 'eachOpponent'].includes(player.value.kind)
              ? JSON.stringify(player.value)
              : null;
          }
          return {
            ok: true,
            value: [{ kind: 'discard', player: player.value, count: 0, hand: true }],
            rule: clause.rule,
          };
        }
        const blocked = missingFeatures(['amount:countOf']);
        if (blocked.length > 0) return failure(clause, blocked);
        return {
          ok: true,
          value: [
            {
              kind: 'discard',
              player: player.value,
              count: { kind: 'countOf', filter: { zone: 'hand', controller: 'you' } },
            },
          ],
          rule: clause.rule,
        };
      }
      // "for each card in their graveyard" of a loss of life: "their" is the one player who loses the life (a target, the defending player or the player of the trigger).
      const oneBy = ['target', 'defendingPlayer', 'triggerPlayer'].includes(player.value.kind);
      // Dreamborn Muse (CR 701.17a, 108.3): "that player mills X cards, where X is the number of cards in their hand": the same for a mill.
      ctx.theirPlayer = (verb === 'loseLife' || verb === 'mill') && oneBy ? player.value : null;
      // Folio of Fancies (CR 402.1, 701.17a): "each opponent mills cards equal to the number of cards in their hand": each player's own hand. "Their" is read as a marker the
      // count below must carry whole.
      const perOwnHand =
        verb === 'mill' && ['eachPlayer', 'eachOpponent'].includes(player.value.kind);
      const each: PlayerSelector = { kind: 'triggerPlayer' };
      if (perOwnHand) ctx.theirPlayer = each;
      const amount = amountArg(clause, 'amount', ctx);
      ctx.theirPlayer = null;
      if (!amount.ok) return amount;
      if (perOwnHand && readsHandOf(amount.value, each)) {
        const blocked = missingFeatures(['amount:cardsInHandOfAffected']);
        if (blocked.length > 0) return failure(clause, blocked);
        return {
          ok: true,
          value: [{ kind: 'mill', player: player.value, count: { kind: 'cardsInHandOfAffected' } }],
          rule: clause.rule,
        };
      }
      if (perOwnHand && JSON.stringify(amount.value).includes('"triggerPlayer"')) {
        return failure(clause);
      }
      // Dark Deal: "Each player discards all the cards in their hand, then draws that many cards minus one": each player's own discard, not the total.
      if (verb === 'draw' && ctx.eachDiscarded === JSON.stringify(player.value)) {
        const own = ownDiscardCount(amount.value);
        if (own !== null) {
          return {
            ok: true,
            value: [{ kind: 'draw', player: player.value, count: own }],
            rule: clause.rule,
          };
        }
      }
      // "Each opponent loses life equal to the life that player lost this turn" (D-365, CR 119.3): the amount of another player than "you" (who is "that
      // player"), of a loss of life; each affected player's own number.
      if (
        typeof amount.value === 'object' &&
        (amount.value.kind === 'lifeLostThisTurn' || amount.value.kind === 'attackersOfAffected')
      ) {
        if (verb !== 'loseLife' || player.value.kind === 'you') return failure(clause);
      }
      // "Discard any number of cards" (stage P34, D-152, CR 701.9): the player chooses none, some or all of the hand; what was discarded
      // is what "that many" counts afterwards.
      if (verb === 'discard' && arg(clause, 'anyNumber') !== undefined) {
        // "Discard one or more land cards" with no "you may" in front: at least one must be discarded, which the engine's choice of none to all does not say.
        if (arg(clause, 'oneOrMore') !== undefined) return failure(clause);
        // CR 701.9 (Nantuko Cultivator): "discard any number of land cards": only the cards of that kind may be chosen.
        const kind = arg(clause, 'cards');
        let cards: ObjectFilter | undefined;
        if (kind !== undefined) {
          if (kind.kind !== 'noun') return failure(clause);
          const narrowed = lowerFilter(kind);
          if (!narrowed.ok) return narrowed;
          cards = narrowed.value;
        }
        ctx.thisWay = 'discarded';
        return {
          ok: true,
          value: [
            {
              kind: 'discard',
              player: player.value,
              count: 0,
              anyNumber: true,
              ...(cards === undefined ? {} : { cards }),
            },
          ],
          rule: clause.rule,
        };
      }
      // Dokuchi Silencer (CR 701.9): "discard a creature card": the cards of that kind only, as many as the count, all of them when the hand holds fewer.
      const kind = arg(clause, 'cards');
      if (verb === 'discard' && kind !== undefined) {
        if (kind.kind !== 'noun' || typeof amount.value !== 'number') return failure(clause);
        const cards = lowerFilter(kind);
        if (!cards.ok) return cards;
        return {
          ok: true,
          value: [
            { kind: 'discard', player: player.value, count: amount.value, cards: cards.value },
          ],
          rule: clause.rule,
        };
      }
      // "Discard up to two cards" (CR 701.9, 107.1c): the player chooses none to N; what was discarded is what "that many" counts afterwards.
      if (verb === 'discard' && arg(clause, 'upTo') !== undefined) {
        const blocked = missingFeatures(['selector:discardUpTo']);
        if (blocked.length > 0) return failure(clause, blocked);
        // Mishra's Command (CR 107.3a): "up to X cards", the X of the spell.
        const xOrNumber =
          typeof amount.value === 'number' ||
          (typeof amount.value === 'object' && amount.value.kind === 'x');
        if (!xOrNumber) return failure(clause);
        ctx.thisWay = 'discarded';
        return {
          ok: true,
          value: [{ kind: 'discard', player: player.value, count: amount.value, upTo: true }],
          rule: clause.rule,
        };
      }
      // "Discard two cards unless you discard an artifact card" (stage P31, D-140, CR 701.9): the one card of a kind instead.
      const unless = arg(clause, 'unless');
      if (unless !== undefined) {
        if (verb !== 'discard' || unless.kind !== 'noun') return failure(clause);
        const filter = lowerFilter(unless);
        if (!filter.ok) return filter;
        return {
          ok: true,
          value: [
            { kind: 'discard', player: player.value, count: amount.value, unless: filter.value },
          ],
          rule: clause.rule,
        };
      }
      // "Discard a card at random" (stage P51, D-209, CR 701.9b): nobody chooses which.
      const random = arg(clause, 'random');
      if (random !== undefined) {
        if (verb !== 'discard' || random.kind !== 'flag' || !random.value) return failure(clause);
        return {
          ok: true,
          value: [{ kind: 'discard', player: player.value, count: amount.value, random: true }],
          rule: clause.rule,
        };
      }
      // CR 701.9, 101.4 (Plaguecrafter): "each player who can't discards a card": the players choose in turn and the cards go together. Scythe Specter: "each opponent discards a card.
      // Each player who discarded a card with the greatest mana value among cards discarded this way ...": nobody sees what the others chose before choosing (ruling 2011-09-22).
      if (
        verb === 'discard' &&
        (player.value.kind === 'couldntSacrificeThisWay' ||
          (ctx.discardTogether &&
            (player.value.kind === 'eachOpponent' || player.value.kind === 'eachPlayer')))
      ) {
        const blocked = missingFeatures(['selector:discardTogether']);
        if (blocked.length > 0) return failure(clause, blocked);
        return {
          ok: true,
          value: [{ kind: 'discard', player: player.value, count: amount.value, together: true }],
          rule: clause.rule,
        };
      }
      // D-327: "Mill a card. You may play that card this turn.": the cards the controller milled are what "that card" of the sentence after it names.
      if (verb === 'mill' && player.value.kind === 'you') ctx.exiled = 'milled';
      // Locke, Treasure Hunter: "a spell from among those cards" after a mill by the controller or by each player.
      if (verb === 'mill' && (player.value.kind === 'you' || player.value.kind === 'eachPlayer'))
        ctx.milledBefore = true;
      // CR 101.4, 608.2h (Grothama, All-Devouring): "each player draws cards equal to the amount of damage dealt to ~ this turn by sources they controlled": each player's own
      // number, so each player in turn draws as themselves ("they" is "you" in it).
      if (typeof amount.value === 'object' && amount.value.kind === 'damageToThisThisTurn') {
        if (verb !== 'draw' || player.value.kind !== 'eachPlayer') return failure(clause);
        return {
          ok: true,
          value: [
            {
              kind: 'forEachPlayer',
              players: player.value,
              runsAs: 'each',
              effect: { kind: 'draw', player: { kind: 'you' }, count: amount.value },
            },
          ],
          rule: clause.rule,
        };
      }
      // One literal for each kind: with the number of `Amount` kinds the engine has, TypeScript does not check a union of kinds with an amount against `Effect`.
      const effect: Effect =
        verb === 'draw'
          ? { kind: 'draw', player: player.value, count: amount.value }
          : verb === 'discard'
            ? {
                kind: 'discard',
                player: player.value,
                count: amount.value,
                ...(arg(clause, 'remember') === undefined ? {} : { remember: true as const }),
              }
            : verb === 'mill'
              ? { kind: 'mill', player: player.value, count: amount.value }
              : verb === 'gainLife'
                ? { kind: 'gainLife', player: player.value, amount: amount.value }
                : verb === 'loseLife'
                  ? { kind: 'loseLife', player: player.value, amount: amount.value }
                  : verb === 'gainEnergy'
                    ? { kind: 'gainEnergy', player: player.value, amount: amount.value }
                    : verb === 'gainExperience'
                      ? { kind: 'gainExperience', player: player.value, amount: amount.value }
                      : { kind: 'gainRad', player: player.value, amount: amount.value };
      return { ok: true, value: [effect], rule: clause.rule };
    },
  };
}

/**
 * "Manifest the top card of your library." and "Its controller manifests the top card of their library." (CR 701.40a, D-314): the player the clause names puts the top card of
 * their library onto the battlefield face down.
 */
const MANIFEST: Lowering<IrClause, Effects> = {
  head: 'manifest',
  id: 'lower.manifest',
  needs: ['effect:manifest'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    // CR 701.40a: "the top card of that player's library" is the library of another player (the player of the trigger).
    const owner = arg(clause, 'from');
    if (owner === undefined) {
      return { ok: true, value: [{ kind: 'manifest', player: player.value }], rule: clause.rule };
    }
    if (owner.kind !== 'noun') return failure(clause);
    const from = playerSelectorOf(owner, ctx);
    if (!from.ok) return from;
    return {
      ok: true,
      value: [{ kind: 'manifest', player: player.value, fromLibraryOf: from.value }],
      rule: clause.rule,
    };
  },
};

/** "Up to two target players each manifest two cards from their hands." (CR 701.40a, 608.2d): each player chooses among their own cards, which enter face down. */
const MANIFEST_FROM_HANDS: Lowering<IrClause, Effects> = {
  head: 'manifestFromHands',
  id: 'lower.manifest-from-hands',
  needs: ['effect:moveToZone'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    ctx.manifestedFromHand = true;
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: { kind: 'choose', filter: { zone: 'hand', controller: 'you' }, count: 2 },
          to: 'battlefield',
          faceDownAs: 'manifest',
          player: player.value,
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "For each card manifested this way, you draw a card." (CR 608.2c): as many cards as the manifest before it put onto the battlefield. */
const DRAW_PER_MANIFESTED: Lowering<IrClause, Effects> = {
  head: 'drawPerManifested',
  id: 'lower.draw-per-manifested',
  needs: ['effect:draw', 'amount:movedCount'],
  lower(clause, ctx) {
    if (ctx.manifestedFromHand !== true) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'draw', player: { kind: 'you' }, count: { kind: 'movedCount' } }],
      rule: clause.rule,
    };
  },
};

/**
 * "You draw a card at the beginning of the next turn's upkeep." (CR 603.7, stage P26, D-128): the engine's
 * `delayedTrigger` at the upkeep of each turn (`whose: 'each'`, the next one to begin, whoever's it is), whose effect
 * is the draw by the controller (the grammar reads "you" only). The amount is a fixed number of at least 1, as
 * `validateCard` requires of a delayed effect.
 */
const DELAYED_DRAW: Lowering<IrClause, Effects> = {
  head: 'delayedDraw',
  id: 'lower.delayedDraw',
  needs: ['effect:delayedTrigger', 'effect:draw'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    if (player.value.kind !== 'you') return failure(clause);
    const amount = amountArg(clause, 'amount', ctx);
    if (!amount.ok) return amount;
    if (
      typeof amount.value !== 'number' ||
      !Number.isSafeInteger(amount.value) ||
      amount.value < 1
    ) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'upkeep', whose: 'each' },
          effect: { kind: 'draw', player: player.value, count: amount.value },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Transform ~ at the beginning of the next upkeep" (CR 603.7, 603.7c, 701.27a; Archangel Avacyn): the engine's `delayedTrigger` at the upkeep of each turn (`whose: 'each'`, the next one
 * to begin) whose effect is the `transform` of the permanent with the ability. Refused where `~` is not a permanent on the battlefield (a spell, a creature that has died), as `transform ~` is.
 */
const DELAYED_TRANSFORM: Lowering<IrClause, Effects> = {
  head: 'delayedTransform',
  id: 'lower.delayedTransform',
  needs: ['effect:delayedTrigger', 'effect:transform'],
  lower(clause, ctx) {
    const refused = selfRefusal(clause, ctx);
    if (refused !== null) return refused;
    const objects = arg(clause, 'objects');
    if (objects?.kind !== 'noun' || objects.det !== 'self') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'upkeep', whose: 'each' },
          effect: { kind: 'transform', objects: { kind: 'this' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Take an extra turn after this one", "target player takes an extra turn after this one" (CR 500.7): the engine's `extraTurn` for the player named. */
const EXTRA_TURN: Lowering<IrClause, Effects> = {
  head: 'extraTurn',
  id: 'lower.extraTurn',
  needs: ['effect:extraTurn'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    const count = arg(clause, 'count');
    if (count !== undefined && count.kind !== 'number' && count.kind !== 'x')
      return failure(clause);
    const turns = count === undefined ? undefined : lowerAmount(count, ctx, clause.rule);
    if (turns !== undefined && !turns.ok) return turns;
    return {
      ok: true,
      value: [
        {
          kind: 'extraTurn',
          player: player.value,
          ...(turns === undefined ? {} : { count: turns.value }),
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Each opponent skips their next untap step" (CR 614.10, 614.10a): the engine's `skipNextUntapStep` for the players named. */
const SKIP_UNTAP_STEP: Lowering<IrClause, Effects> = {
  head: 'skipUntapStep',
  id: 'lower.skipUntapStep',
  needs: ['effect:skipNextUntapStep'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    return {
      ok: true,
      value: [{ kind: 'skipNextUntapStep', player: player.value }],
      rule: clause.rule,
    };
  },
};

/** "You skip your next two turns", "target player skips their next turn" (CR 614.10): the engine's `skipTurns` for the player named, for the one turn or the number the text gives. */
const SKIP_TURNS: Lowering<IrClause, Effects> = {
  head: 'skipTurns',
  id: 'lower.skipTurns',
  needs: ['effect:skipTurns'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    if (arg(clause, 'amount') === undefined) {
      return { ok: true, value: [{ kind: 'skipTurns', player: player.value }], rule: clause.rule };
    }
    const count = amountArg(clause, 'amount', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [{ kind: 'skipTurns', player: player.value, count: count.value }],
      rule: clause.rule,
    };
  },
};

/**
 * "You become the monarch" (CR 725.1, stage P25, D-127): the engine's effect names the one player, here the
 * controller (the grammar reads "you" only).
 */
const BECOME_MONARCH: Lowering<IrClause, Effects> = {
  head: 'becomeMonarch',
  id: 'lower.becomeMonarch',
  needs: ['effect:becomeMonarch'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    return {
      ok: true,
      value: [{ kind: 'becomeMonarch', player: player.value }],
      rule: clause.rule,
    };
  },
};

/**
 * "You take the initiative" (CR 726.1, 726.3): the engine's effect names the one player the grammar read, "you" or a target.
 */
const TAKE_INITIATIVE: Lowering<IrClause, Effects> = {
  head: 'takeInitiative',
  id: 'lower.takeInitiative',
  needs: ['effect:takeInitiative'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    return {
      ok: true,
      value: [{ kind: 'takeInitiative', player: player.value }],
      rule: clause.rule,
    };
  },
};

/**
 * "Venture into the dungeon" (CR 701.49a-c): the engine's `venture` into the dungeon the player chooses (`any`), for the one player the grammar read ("you").
 */
const VENTURE: Lowering<IrClause, Effects> = {
  head: 'venture',
  id: 'lower.venture',
  needs: ['effect:venture'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    return {
      ok: true,
      value: [{ kind: 'venture', player: player.value, dungeon: 'any' }],
      rule: clause.rule,
    };
  },
};

/**
 * "Scry 2", "Surveil 1", "look at the top three cards of your library, then put them back in any
 * order" and "put two cards from your hand on top of your library" (CR 701.22a, 701.25a, 401.2,
 * 401.4): the engine's own nodes, always about the controller's library, so no player is named.
 */
function libraryVerb(
  verb: 'scry' | 'surveil' | 'lookAndReorder' | 'putFromHandOnTop' | 'putFromGraveyardOnTop',
): Lowering<IrClause, Effects> {
  return {
    head: verb,
    id: `lower.${verb}`,
    needs: [`effect:${verb}`],
    lower(clause, ctx) {
      // Kozilek's Command (CR 701.22a, 115.1): "target player scries X": the player the clause names, else the controller. Read before the count, so its target is the first slot.
      const who = arg(clause, 'player');
      let player: PlayerSelector | undefined;
      if (who !== undefined) {
        if (who.kind !== 'noun' || verb !== 'scry') return failure(clause);
        const selector = playerSelectorOf(who, ctx);
        if (!selector.ok) return selector;
        // Only a targeted player: the engine refuses any other player's scry (`validate-parts.ts`).
        if (selector.value.kind !== 'target') return failure(clause);
        player = selector.value;
      }
      const count = amountArg(clause, 'count', ctx);
      if (!count.ok) return count;
      // One literal for each kind (see the player-count lowering): a union of kinds with an amount is too wide for TypeScript to check against `Effect`.
      const effect: Effect =
        verb === 'scry'
          ? { kind: 'scry', ...(player === undefined ? {} : { player }), count: count.value }
          : verb === 'surveil'
            ? { kind: 'surveil', count: count.value }
            : verb === 'lookAndReorder'
              ? { kind: 'lookAndReorder', count: count.value }
              : verb === 'putFromHandOnTop'
                ? { kind: 'putFromHandOnTop', count: count.value }
                : { kind: 'putFromGraveyardOnTop', count: count.value };
      return { ok: true, value: [effect], rule: clause.rule };
    },
  };
}

/**
 * "Look at the top three cards of your library. Put one of them into your hand, put one of them on the bottom of your library, and exile one of them."
 * (stage P63, D-216, CR 401.2, 608.2c): the engine's `lookAndSplit` of the controller's own library. The card it exiles is what "the exiled card" of
 * the sentence after it names (`mayPlay`).
 */
const LOOK_AND_SPLIT: Lowering<IrClause, Effects> = {
  head: 'lookAndSplit',
  id: 'lower.look-and-split',
  needs: ['effect:lookAndSplit'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    const piles = (['hand', 'bottom', 'exile'] as const).map((name) => arg(clause, name));
    if (!count.ok) return count;
    const [hand, bottom, exile] = piles.map((p) => (p?.kind === 'number' ? p.value : Number.NaN));
    if (hand === undefined || bottom === undefined || exile === undefined) return failure(clause);
    if ([hand, bottom, exile].some((n) => !Number.isInteger(n))) return failure(clause);
    // "You may play the exiled card this turn" after it: the one card the instruction exiled.
    ctx.exiled = 'top';
    return {
      ok: true,
      value: [{ kind: 'lookAndSplit', count: count.value, hand, bottom, exile }],
      rule: clause.rule,
    };
  },
};

/**
 * "Each player sacrifices all permanents they control that are one or more colors", "each opponent sacrifices all creatures they
 * control" (stage P31, D-140, CR 701.21a, 101.4): each permanent of the kind is sacrificed by its controller at once, nobody choosing.
 * The engine's `sacrifice` of an `each` selector with no `player`: "each player" leaves the controller open, "each opponent" is the
 * permanents an opponent of the controller controls. Another subject (a target player, "you") is not lowered.
 */
function lowerSacrificeAll(clause: IrClause, what: IrNoun): LowerResult<Effects> {
  const who = arg(clause, 'player');
  if (who?.kind !== 'noun' || (who.det !== 'eachPlayer' && who.det !== 'eachOpponent')) {
    return failure(clause);
  }
  const blocked = missingFeatures(['selector:each', `selector:${who.det}`]);
  if (blocked.length > 0) return failure(clause, blocked);
  const filter = lowerFilter(what);
  if (!filter.ok) return filter;
  const controller = who.det === 'eachOpponent' ? { controller: 'opponent' as const } : {};
  return {
    ok: true,
    value: [
      { kind: 'sacrifice', objects: { kind: 'each', filter: { ...filter.value, ...controller } } },
    ],
    rule: clause.rule,
  };
}

/**
 * "Look at the top six cards of your library. You may reveal an artifact card from among them and put it into your hand. Put the rest on
 * the bottom of your library in a random order." (stage P31, D-140, CR 401.2, 701.20a): the engine's `lookAtTop`, the controller's own
 * library, one card of the kind at most, the rest on the bottom in a random order or into the graveyard. The kind describes a card in a
 * library: no zone or controller.
 */
const LOOK_TAKE: Lowering<IrClause, Effects> = {
  head: 'lookTake',
  id: 'lower.look-take',
  needs: ['effect:lookAtTop'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const take = arg(clause, 'take');
    const toGraveyard = arg(clause, 'toGraveyard');
    if (take?.kind !== 'noun' || toGraveyard?.kind !== 'flag') return failure(clause);
    // Conjurer's Mantle: "that creature" is the trigger's creature only where the ability has no targets for it to name instead.
    if (take.filter.sharesCreatureTypeWithIt === true && ctx.targets.length > 0) {
      return failure(clause);
    }
    const filter = lowerFilter(take);
    if (!filter.ok) return filter;
    // Stage P32 (D-147, CR 401.2, 701.20a): the card taken may go onto the battlefield ("and put it onto the battlefield"), and may
    // have a mana value no greater than an amount read as the effect resolves ("with mana value less than or equal to the number of
    // lands you control").
    const onto = arg(clause, 'ontoBattlefield');
    const toBattlefield = onto?.kind === 'flag' && onto.value;
    const top = arg(clause, 'onTop');
    const onTop = top?.kind === 'flag' && top.value;
    // "Put the rest on the bottom of your library in any order" (CR 401.4): the engine's `bottomChosen`.
    const ordered = arg(clause, 'chosenOrder');
    const chosenOrder = ordered?.kind === 'flag' && ordered.value;
    let atMost: Amount | undefined;
    if (arg(clause, 'manaValueAtMost') !== undefined) {
      const lowered = amountArg(clause, 'manaValueAtMost', ctx);
      if (!lowered.ok) return lowered;
      atMost = lowered.value;
    }
    // CR 608.2g (issue 100, "You may cast an instant or sorcery spell ... from among them without paying its mana cost"): the card taken is cast from the library.
    const cast = arg(clause, 'castFree');
    const castFree = cast?.kind === 'flag' && cast.value;
    if (castFree) {
      const blocked = missingFeatures(['effect:castFree']);
      if (blocked.length > 0) return failure(clause, blocked);
      if (toBattlefield || toGraveyard.value || onTop) return failure(clause);
    }
    // CR 701.20a (Sunbird's Invocation, "Reveal the top X cards ... cast a spell from among cards revealed this way"): the cards are shown to every player first; read only with the free cast.
    const revealing = arg(clause, 'revealAll');
    const revealAll = revealing?.kind === 'flag' && revealing.value;
    if (revealAll) {
      if (!castFree) return failure(clause);
      const blockedReveal = missingFeatures(['ability:lookRevealCastFree']);
      if (blockedReveal.length > 0) return failure(clause, blockedReveal);
    }
    // "You may reveal any number of cards of the chosen type from among them": every card looked at may be taken, so `max` is the number looked at (a number, not an amount read later).
    const any = arg(clause, 'anyNumber');
    const anyNumber = any?.kind === 'flag' && any.value;
    if (anyNumber && (typeof count.value !== 'number' || toBattlefield || castFree)) {
      return failure(clause);
    }
    // Turntimber Symbiosis (CR 202.3, 614.1c): counters only on a card with a small mana value, put onto the battlefield.
    let counters: { atMost: number; count: number } | undefined;
    const atMostCounters = arg(clause, 'countersAtMost');
    if (atMostCounters !== undefined) {
      const counterCount = arg(clause, 'counterCount');
      if (!toBattlefield || atMostCounters.kind !== 'number' || counterCount?.kind !== 'number') {
        return failure(clause);
      }
      counters = { atMost: atMostCounters.value, count: counterCount.value };
    }
    const look: Effect = {
      kind: 'lookAtTop',
      count: count.value,
      ...(revealAll ? { revealAll: true as const } : {}),
      take: {
        filter: filter.value,
        max: anyNumber && typeof count.value === 'number' ? count.value : 1,
        ...(toBattlefield ? { to: 'battlefield' as const } : {}),
        // CR 110.2a ("onto the battlefield tapped", Elvish Rejuvenator): the card taken enters tapped.
        ...(toBattlefield && arg(clause, 'tapped')?.kind === 'flag'
          ? { tapped: true as const }
          : {}),
        ...(castFree ? { to: 'castFree' as const } : {}),
        ...(atMost === undefined ? {} : { manaValueAtMost: atMost }),
        ...(counters === undefined
          ? {}
          : {
              withCounters: { counter: '+1/+1', count: counters.count },
              countersIfManaValueAtMost: counters.atMost,
            }),
      },
      // "Look at the top card of your library. If it's a creature card of the chosen type, you may reveal it and put it into your hand."
      // (stage P34, D-152): the card looked at stays on top of the library unless it is taken.
      rest: toGraveyard.value
        ? 'graveyard'
        : arg(clause, 'mayGraveyard') !== undefined
          ? 'mayGraveyard'
          : onTop
            ? 'top'
            : chosenOrder
              ? 'bottomChosen'
              : 'bottomRandom',
    };
    // D-658 (Armored Skyhunter, CR 301.5, 701.3): "If an Equipment is put onto the battlefield this way, you may attach it to a creature you control": the creature is chosen as
    // the effect resolves (none: the Equipment stays unattached), and only for an Equipment.
    const attach = arg(clause, 'attachEquipment');
    if (attach?.kind === 'flag' && attach.value) {
      if (!toBattlefield) return failure(clause);
      const blocked = missingFeatures([
        'effect:chooseObjects',
        'effect:attach',
        'effect:conditional',
      ]);
      if (blocked.length > 0) return failure(clause, blocked);
      const id = 'attach1';
      return {
        ok: true,
        value: [
          look,
          {
            kind: 'conditional',
            condition: {
              kind: 'objectMatches',
              of: { kind: 'moved' },
              filter: { subtypes: ['Equipment'] },
            },
            effect: {
              kind: 'sequence',
              effects: [
                {
                  kind: 'chooseObjects',
                  id,
                  filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
                  count: 1,
                },
                { kind: 'attach', object: { kind: 'moved' }, to: { kind: 'chosen', id } },
              ],
            },
          },
        ],
        rule: clause.rule,
      };
    }
    return { ok: true, value: [look], rule: clause.rule };
  },
};

/**
 * "Look at the top five cards of your library. Put two of them into your hand and the rest on the bottom of your library in any order." (Stock Up, D-324, CR 401.2, 401.4,
 * 701.20a): the engine's `lookAtTop`, the controller's own library, exactly `taken` cards of any kind put into the hand without being revealed, the rest on the bottom in the order
 * the controller chooses.
 */
const LOOK_TAKE_BOTTOM: Lowering<IrClause, Effects> = {
  head: 'lookTakeBottom',
  id: 'lower.look-take-bottom',
  needs: ['effect:lookAtTop'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    const taken = arg(clause, 'taken');
    if (!count.ok) return count;
    if (taken?.kind !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: { filter: {}, max: taken.value, min: taken.value, hidden: true },
          rest: 'bottomChosen',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Look at the top seven cards. Put two of them into your hand and the rest on the bottom of your library in a random order." (Drawn from Dreams, CR 401.2, 401.4, 701.24): `lookAtTop`, `taken` cards into the hand unrevealed, the rest to the bottom in a random order. */
const LOOK_TAKE_BOTTOM_RANDOM: Lowering<IrClause, Effects> = {
  head: 'lookTakeBottomRandom',
  id: 'lower.look-take-bottom-random',
  needs: ['effect:lookAtTop'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    const taken = arg(clause, 'taken');
    if (!count.ok) return count;
    if (taken?.kind !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: { filter: {}, max: taken.value, min: taken.value, hidden: true },
          rest: 'bottomRandom',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** One chosen card goes to the hand without reveal; the remaining cards are ordered on top (CR 401.4). */
const LOOK_TAKE_ONE_TOP: Lowering<IrClause, Effects> = {
  head: 'lookTakeOneTop',
  id: 'lower.look-take-one-top',
  needs: ['effect:lookAtTop'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: { filter: {}, max: 1, min: 1, hidden: true },
          rest: 'topChosen',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** One of two looked-at cards goes to the hand, the other to the bottom (CR 401.4). */
const LOOK_TAKE_ONE_BOTTOM: Lowering<IrClause, Effects> = {
  head: 'lookTakeOneBottom',
  id: 'lower.look-take-one-bottom',
  needs: ['effect:lookAtTop'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const taken = arg(clause, 'taken');
    if (taken?.kind !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: { filter: {}, max: taken.value, min: taken.value, hidden: true },
          rest: 'bottomRandom',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** The sacrifice of the permanent an instruction before it put onto the battlefield (`moved`); null when "it" is not that permanent. */
function lowerSacrificeReturned(
  clause: IrClause,
  what: IrNoun,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  if (what.det !== 'anaphor' || what.ref === undefined || what.ref !== ctx.movedOnto) return null;
  if (arg(clause, 'player') !== undefined) return null;
  const blocked = missingFeatures(['selector:moved']);
  if (blocked.length > 0) return failure(clause, blocked);
  return {
    ok: true,
    value: [{ kind: 'sacrifice', objects: { kind: 'moved' } }],
    rule: clause.rule,
  };
}

/** "[a player] sacrifices a creature of their choice for each card discarded this way" (Malfegor, CR 701.21a, 608.2c, 101.4): a `choose` sacrifice whose number is the cards discarded. */
function lowerSacrificeForEachDiscarded(
  clause: IrClause,
  what: IrNoun,
  ctx: LowerContext,
): LowerResult<Effects> {
  if (what.det !== 'a' || arg(clause, 'player') === undefined) return failure(clause);
  const count = amountArg(clause, 'forEach', ctx);
  if (!count.ok) return count;
  const amount = count.value;
  if (typeof amount !== 'object' || amount.kind !== 'thisWay' || amount.what !== 'discarded') {
    return failure(clause);
  }
  const { forEach: _forEach, ...args } = clause.args;
  const lowered = SACRIFICE.lower({ ...clause, args }, ctx);
  if (!lowered.ok) return lowered;
  const [only, ...rest] = lowered.value;
  if (
    rest.length > 0 ||
    only?.kind !== 'sacrifice' ||
    only.objects.kind !== 'choose' ||
    only.objects.count !== undefined
  ) {
    return failure(clause);
  }
  return {
    ...lowered,
    value: [{ ...only, objects: { ...only.objects, count: amount } }],
  };
}

/** "Sacrifice ~" or "sacrifice another permanent / a creature" (CR 701.21). */
const SACRIFICE: Lowering<IrClause, Effects> = {
  head: 'sacrifice',
  id: 'lower.sacrifice',
  needs: ['effect:sacrifice'],
  lower(clause, ctx) {
    const what = arg(clause, 'objects');
    if (what?.kind !== 'noun') return failure(clause);
    // "Each opponent sacrifices a creature of their choice for each card discarded this way" (Malfegor, CR 608.2c): only the cards discarded this way are counted, and one
    // permanent for each. Read before `thisWay` names what this sacrifice does.
    if (clause.args.forEach !== undefined) return lowerSacrificeForEachDiscarded(clause, what, ctx);
    const sacrificedBefore = ctx.sacrificedEarlier;
    ctx.thisWay = 'sacrificed';
    ctx.couldntAfter = 'sacrifice';
    // "Each player sacrifices all permanents they control that are one or more colors" (stage P31, D-140, CR 701.21a): every
    // permanent of the kind goes with its own controller, the engine's `each` selector with no `player`.
    if (what.det === 'each' && what.rule === 'noun.all-they-control') {
      return lowerSacrificeAll(clause, what);
    }
    // "Sacrifice all Dragons you control" (Day of the Dragons, CR 701.21a): every permanent of the kind the controller of the effect controls goes at once, nobody choosing, the
    // engine's `each` selector (read for the controller of the effect: "you control" is in the filter).
    if (what.det === 'each' && what.rule === 'noun.all-permanents') {
      if (arg(clause, 'player') !== undefined || what.other || what.filter.controller !== 'you') {
        return failure(clause);
      }
      const blocked = missingFeatures(['selector:each']);
      if (blocked.length > 0) return failure(clause, blocked);
      const filter = lowerFilter(what);
      if (!filter.ok) return filter;
      return {
        ok: true,
        value: [{ kind: 'sacrifice', objects: { kind: 'each', filter: filter.value } }],
        rule: clause.rule,
      };
    }
    // "At the beginning of the next end step, sacrifice it" after an instruction put it onto the battlefield (CR 400.7, 603.7c, 701.21a): "it" is the new permanent, the engine's `moved`.
    const returned = lowerSacrificeReturned(clause, what, ctx);
    if (returned !== null) return returned;
    // The permanent itself is sacrificed by its controller, never by "each player".
    if (arg(clause, 'player') !== undefined && what.det !== 'a') return failure(clause);
    // "Sacrifice it" (stage P23) is the permanent itself only when the binding pass made "it" `~`; "it" as a
    // target or as another object is not something its controller can be said to control (CR 701.21a).
    const itself = what.det === 'self' || (what.det === 'anaphor' && what.ref === 'self');
    if (itself) {
      const ref = objectRefOf({ ...what, det: 'self' }, ctx);
      if (!ref.ok) return ref;
      return { ok: true, value: [{ kind: 'sacrifice', objects: ref.value }], rule: clause.rule };
    }
    // "Choose up to one target nonland permanent. Its controller may sacrifice it." (Star Athlete, CR 701.21a, 608.2c): "it" is a target of the ability, sacrificed by the player who
    // controls it (the engine's `sacrifice` with `byController`), whoever the "may" asked.
    if (
      what.det === 'anaphor' &&
      /^t\d+$/u.test(what.ref ?? '') &&
      arg(clause, 'player') === undefined &&
      ctx.askedActs
    ) {
      const ref = objectRefOf(what, ctx);
      if (!ref.ok) return ref;
      return {
        ok: true,
        value: [{ kind: 'sacrifice', objects: ref.value, byController: true }],
        rule: clause.rule,
      };
    }
    // "Target creature you control deals damage equal to its power to any other target. Then sacrifice it." (Special Move, CR 701.21a, 608.2c): "it" is a target of the spell, which the
    // controller of the spell sacrifices; the engine sacrifices only a permanent the controller of the effect controls (CR 701.21a), so one that changed hands is left alone.
    if (
      what.det === 'anaphor' &&
      /^t\d+$/u.test(what.ref ?? '') &&
      arg(clause, 'player') === undefined &&
      ctx.owner === 'spell' &&
      // Only a target the spell's controller controls as it is chosen ("target creature you control"): "Destroy target creature. Sacrifice it." names a permanent the controller
      // may not control, which stays unread.
      ctx.targets.some(
        (t) => t.id === what.ref && t.what.kind === 'object' && t.what.filter.controller === 'you',
      )
    ) {
      const ref = objectRefOf(what, ctx);
      if (!ref.ok) return ref;
      return { ok: true, value: [{ kind: 'sacrifice', objects: ref.value }], rule: clause.rule };
    }
    // "Untap target creature you don't control and gain control of it. ... At the beginning of the next end step, sacrifice it." (Spinal Embrace, CR 701.21a, 613.1b, 603.7c): the target
    // whose control the instruction before it took for good is the controller's own to sacrifice; the engine's `sacrifice` of the target, which sacrifices only what its controller controls.
    if (
      what.det === 'anaphor' &&
      what.ref !== undefined &&
      what.ref === ctx.gainedControlRef &&
      arg(clause, 'player') === undefined
    ) {
      const ref = objectRefOf(what, ctx);
      if (!ref.ok) return ref;
      return { ok: true, value: [{ kind: 'sacrifice', objects: ref.value }], rule: clause.rule };
    }
    // "Whenever a Goblin or Orc you control deals combat damage to a player, you may sacrifice it." (Gorbag of Minas Morgul, CR 701.21a, 603.2c): "it" is the permanent the trigger is
    // about, which its controller (the controller of the ability) sacrifices; the engine's `sacrifice` of the `triggerSubject`.
    if (what.det === 'triggerSubject' && arg(clause, 'player') === undefined) {
      const blocked = missingFeatures(['selector:triggerSubject']);
      if (blocked.length > 0) return failure(clause, blocked);
      const ref = objectRefOf(what, ctx, { triggerSubject: true });
      if (!ref.ok) return ref;
      return { ok: true, value: [{ kind: 'sacrifice', objects: ref.value }], rule: clause.rule };
    }
    // Foot Chopper (CR 701.21a, 603.2, 113.7a): "Whenever equipped creature deals combat damage to a player, you may sacrifice it.": "it" is the creature whose event it was, which the engine
    // names `triggerSubject` (the host is read from the attachment, which is gone once the creature is), sacrificed by the controller of the ability.
    if (
      (what.det === 'equipped' || what.det === 'enchanted') &&
      ctx.attachedTrigger &&
      arg(clause, 'player') === undefined
    ) {
      const blocked = missingFeatures(['selector:triggerSubject']);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ok: true,
        value: [{ kind: 'sacrifice', objects: { kind: 'triggerSubject' } }],
        rule: clause.rule,
      };
    }
    if (what.det !== 'a') return failure(clause);
    // "Any number of other permanents" and "a creature with the greatest power among creatures they control" (stage P30, D-135).
    const blocked = missingFeatures([
      'selector:choose',
      ...(what.anyNumber === true ? (['selector:anyNumber'] as const) : []),
      ...(what.atLeastOne === true ? (['selector:atLeastOne'] as const) : []),
      // Ravenous Rotbelly (CR 701.21a): "sacrifice up to three Zombies": none up to the count.
      ...(what.upTo === true ? (['selector:upTo'] as const) : []),
      ...(what.greatest !== undefined ? (['selector:greatest'] as const) : []),
      ...(what.least !== undefined ? (['selector:least'] as const) : []),
      ...(what.dealtCombatDamageToYou === true
        ? (['selector:chooseDealtCombatDamageToYou'] as const)
        : []),
      ...(what.fractionOfOwn !== undefined ? (['selector:chooseFractionOfOwn'] as const) : []),
    ]);
    if (blocked.length > 0) return failure(clause, blocked);
    // "Up to" is read only with the number the rules before the lowering gave it (a count of two or more): never "up to one" or an amount, whose choice the engine does not make.
    if (what.upTo === true && what.count?.kind !== 'number') return failure(clause);
    const filter = lowerFilter(what);
    if (!filter.ok) return filter;
    // CR 107.3a, 701.21a (Nahiri's Lithoforming): "Sacrifice X lands": the number of permanents is the X of the spell, read as the effect runs (D-131); with fewer than X to
    // sacrifice, all of them are (the engine's choice takes what there is).
    let xCount: Amount | undefined;
    if (what.count?.kind === 'x') {
      const x = lowerAmount(what.count, ctx, clause.rule);
      if (!x.ok) return x;
      xCount = x.value;
    }
    // Ravenous Rotbelly (CR 608.2c, 701.21a): "each opponent sacrifices that many creatures of their choice": the number the sacrifice before it took, read as the effect runs.
    if (what.count?.kind === 'thisWay') {
      const many = lowerAmount(what.count, ctx, clause.rule);
      if (!many.ok) return many;
      xCount = many.value;
    }
    const count = what.count?.kind === 'number' ? what.count.value : 1;
    // "... When you do, ~ deals damage equal to that creature's power" (stage P36, D-178, CR 603.12, 608.2h): the one permanent chosen is what
    // "that creature" means in an amount that follows, the engine's `sacrificed`.
    ctx.sacrificedRef =
      count === 1 && xCount === undefined && what.anyNumber !== true && !what.plural
        ? (what.ref ?? null)
        : null;
    // Martyr's Bond (CR 603.10a, 205.2a): with no sacrifice before it, "shares a card type with it" in a dies trigger is about the permanent that died.
    const chosen: ChooseSelector = {
      kind: 'choose',
      filter:
        filter.value.sharesCardTypeWith === 'sacrificed' && ctx.diesTrigger && !sacrificedBefore
          ? { ...filter.value, sharesCardTypeWith: 'triggerSubject' }
          : filter.value,
      ...(what.anyNumber === true ? { anyNumber: true as const } : {}),
      ...(what.atLeastOne === true ? { atLeastOne: true as const } : {}),
      ...(what.upTo === true ? { upTo: true as const } : {}),
      ...(what.greatest === undefined ? {} : { greatest: what.greatest }),
      ...(what.least === undefined ? {} : { least: what.least }),
      ...(what.dealtCombatDamageToYou === true ? { dealtCombatDamageToYou: true as const } : {}),
      ...(what.fractionOfOwn === undefined ? {} : { fractionOfOwn: what.fractionOfOwn }),
      ...(xCount !== undefined ? { count: xCount } : {}),
      ...(count > 1 && what.anyNumber !== true ? { count } : {}),
    };
    // "Each player sacrifices a creature of their choice." (stage P28, CR 701.21a, 101.4): each player the noun names
    // chooses among the permanents they control, in the order of CR 101.4.
    const who = arg(clause, 'player');
    let by: { player?: PlayerSelector } = {};
    if (who !== undefined) {
      if (who.kind !== 'noun') return failure(clause);
      const player = playerSelectorOf(who, ctx);
      if (!player.ok) return player;
      by = { player: player.value };
    }
    return {
      ok: true,
      value: [{ kind: 'sacrifice', objects: chosen, ...by }],
      rule: clause.rule,
    };
  },
};

/**
 * "Attach ~ to target creature you control" (CR 701.3): `~` is an Aura or Equipment that is on the
 * battlefield, and the destination one target. A spell cannot attach itself, a permanent that is
 * gone cannot be attached, and the engine's attach moves one object to one other.
 */
const ATTACHABLE_SUBTYPES: readonly string[] = ['Aura', 'Equipment', 'Fortification'];
const ATTACH: Lowering<IrClause, Effects> = {
  head: 'attach',
  id: 'lower.attach',
  needs: ['effect:attach'],
  // D-660 (Ajani's Chosen): "If that enchantment is an Aura, you may attach it to the token": the test of the clause is read when the instruction comes up.
  takesObjectTest: true,
  // D-660 (Ajani's Chosen): "If that enchantment is an Aura, you may attach it to the token": the offer is the engine's `may` of the attach, asked as it comes up.
  acceptsOptional: true,
  lower(clause, ctx) {
    if (clause.optional) {
      const blocked = missingFeatures(['effect:may']);
      if (blocked.length > 0) return failure(clause, blocked);
      const attached = ATTACH.lower({ ...clause, optional: false }, ctx);
      if (!attached.ok) return attached;
      return {
        ok: true,
        value: attached.value.map((effect) => ({ kind: 'may' as const, effect })),
        rule: clause.rule,
      };
    }
    const object = arg(clause, 'object');
    const to = arg(clause, 'to');
    if (object?.kind !== 'noun' || to?.kind !== 'noun') return failure(clause);
    // Limit Break deck, group 1 (CR 701.3, 115.1): "attach up to one target Equipment you control to target Rebel you control", "attach any number of target Equipment to it": the
    // Auras, Equipment or Fortifications are targets of the ability (a spell may name them: it does not attach itself).
    const attachesTargets = object.det === 'target';
    // Grip of Phyresis (CR 701.3, 608.2c): "Gain control of target Equipment, then create a ... token and attach that Equipment to it": "that Equipment" is the target an
    // earlier instruction of the same spell named, so a spell may attach it (the engine's `attach` of `target`).
    const attachesNamedTarget = object.det === 'anaphor' && object.ref !== undefined;
    // Balan, Wandering Knight (CR 701.3a): "attach all Equipment you control to ~", every permanent the filter describes.
    const attachesAll = object.det === 'each';
    if (
      ctx.selfGone ||
      (ctx.owner === 'spell' && !attachesTargets && !attachesNamedTarget && !attachesAll)
    ) {
      return failure(clause);
    }
    // Codsworth, Handy Helper (CR 701.3): "attach target Aura or Equipment you control to target creature you control": the union of subtypes is the filter's `anyOf`; every branch
    // must name an attachable subtype, or an object that is not one could be named.
    const attachable = (filter: typeof object.filter): boolean =>
      filter.anyOf === undefined
        ? (filter.subtypes ?? []).some((t) => ATTACHABLE_SUBTYPES.includes(t))
        : filter.anyOf.every(attachable);
    if ((attachesTargets || attachesAll) && !attachable(object.filter)) {
      return failure(clause);
    }
    if (to.plural || (to.count?.kind === 'number' && to.count.value !== 1)) {
      return failure(clause);
    }
    // D-660 (Ajani's Chosen): "If that enchantment is an Aura, you may attach it to the token": the Aura the trigger is about, read for a trigger of an enchantment entering.
    const what = attachesAll
      ? objectSelectorOf(object, ctx)
      : objectRefOf(object, ctx, { triggerSubject: true });
    if (!what.ok) return what;
    if (
      what.value.kind !== 'each' &&
      what.value.kind !== 'this' &&
      what.value.kind !== 'triggerSubject' &&
      what.value.kind !== 'target'
    ) {
      return failure(clause);
    }
    // CR 400.7, 701.3 (Necromancy): "Put target creature card from a graveyard onto the battlefield under your control and attach ~ to it": "it" is the object that instruction put onto the
    // battlefield, the engine's `moved`.
    const onto = objectRefOf(to, ctx, { token: true, triggerSubject: true, moved: true });
    if (!onto.ok) return onto;
    // A permanent is not attached to itself (CR 701.3b): "attach ~ to it" where "it" is `~` is no instruction the game can follow.
    if (what.value.kind === 'this' && onto.value.kind === 'this') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'attach', object: what.value, to: onto.value }],
      rule: clause.rule,
    };
  },
};

/**
 * "Unattach ~" (CR 701.3d; Elbrus, the Binding Blade): the engine's `unattach` of the permanent with the ability, which must be on the battlefield when it runs (a spell, or a permanent that
 * is gone, has nothing to unattach). Only an Aura, Equipment or Fortification is ever attached, and a permanent attached to nothing does nothing.
 */
const UNATTACH: Lowering<IrClause, Effects> = {
  head: 'unattach',
  id: 'lower.unattach',
  needs: ['effect:unattach'],
  lower(clause, ctx) {
    const object = arg(clause, 'object');
    if (object?.kind !== 'noun' || object.det !== 'self') return failure(clause);
    if (ctx.selfGone || ctx.owner === 'spell') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'unattach', object: { kind: 'this' } }],
      rule: clause.rule,
    };
  },
};

/**
 * "You may unattach an Equipment from a creature you control. If you do, tap that creature and it gains indestructible until end of turn" (Akiri, Fearless Voyager; CR 701.3d, 608.2c, 608.2d): the
 * controller chooses up to one Equipment attached to a creature they control as the ability resolves (none declines), the engine's `unattach` takes it off, and "that creature" is what it
 * was taken off (`unattachedFrom`), which is empty when nothing was.
 */
const UNATTACH_THEN_PROTECT: Lowering<IrClause, Effects> = {
  head: 'unattachThenProtect',
  id: 'lower.unattach-then-protect',
  needs: [
    'effect:chooseObjects',
    'effect:unattach',
    'effect:tap',
    'effect:grantKeyword',
    'selector:unattachedFrom',
  ],
  lower(clause) {
    const id = 'unattached';
    const them = { kind: 'unattachedFrom' } as const;
    return {
      ok: true,
      value: [
        {
          kind: 'chooseObjects',
          id,
          filter: {
            subtypes: ['Equipment'],
            attachedTo: { kind: 'matching', filter: { types: ['creature'], controller: 'you' } },
          },
          count: 1,
        },
        { kind: 'unattach', object: { kind: 'chosen', id } },
        { kind: 'tap', objects: them },
        {
          kind: 'grantKeyword',
          objects: them,
          keyword: { kind: 'indestructible' },
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * Synth Eradicator (CR 107.14, 608.2d): "You may get {E}{E}. If you don't, ...": the controller's choice is the engine's `may` of the instruction, asked as it comes up, so a sentence after
 * others is asked on its own and "if you don't" can read whether the energy was gotten.
 */
function mayOffer(lowering: Lowering<IrClause, Effects>): Lowering<IrClause, Effects> {
  return {
    ...lowering,
    acceptsOptional: true,
    lower(clause, ctx) {
      const result = lowering.lower({ ...clause, optional: false }, ctx);
      if (!clause.optional || !result.ok) return result;
      const blocked = missingFeatures(['effect:may']);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ...result,
        value: result.value.map((effect): Effect => ({ kind: 'may', effect })),
      };
    },
  };
}

/** "Put a +1/+1 counter on ~" (CR 122.6). */
export const ADD_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'addCounters',
  id: 'lower.add-counters',
  needs: ['effect:addCounters'],
  takesObjectTest: true,
  // "You may put a +1/+1 counter on a creature" is read (below) as the choice of up to one creature; any other optional counters instruction is refused.
  acceptsOptional: true,
  lower(clause, ctx) {
    const counter = arg(clause, 'counter');
    if (counter?.kind !== 'counterSpec') return failure(clause);
    const objectsArg = arg(clause, 'objects');
    // "that creature" names the permanent a trigger about another permanent is about (Sphere Grid): in a trigger about ~ itself it has no antecedent.
    if (
      objectsArg?.kind === 'noun' &&
      objectsArg.rule === 'noun.that-object' &&
      (ctx.itIsSelf || ctx.owner === 'spell') &&
      !ctx.manifestedCreature
    ) {
      return failure(clause);
    }
    if (
      clause.optional &&
      !(
        objectsArg?.kind === 'noun' &&
        objectsArg.det === 'a' &&
        // Find // Finality (CR 608.2d): "You may put two +1/+1 counters on a creature you control" is the same choice of none or one, among the controller's creatures.
        (objectsArg.filter.controller === undefined || objectsArg.filter.controller === 'you') &&
        !objectsArg.plural &&
        objectsArg.count === undefined &&
        objectsArg.ref !== undefined &&
        arg(clause, 'player') === undefined
      )
    ) {
      return failure(clause);
    }
    // "Target player puts a +1/+1 counter on each creature they control" (CR 115.1, 122.6): the player is a target of its own (read first, so it is the slot "they" names), and the
    // permanents are the `each` selector of that player's.
    const putter = arg(clause, 'player');
    // CR 122.6: who puts the counters when the words name another player than the controller ("target player puts ...", "that player ... puts a +1/+1 counter on it").
    let putBy: PlayerSelector | undefined;
    if (arg(clause, 'thatPlayer') !== undefined) {
      if (ctx.thatPlayer?.selector.kind !== 'triggerPlayer') return failure(clause);
      putBy = ctx.thatPlayer.selector;
    }
    if (putter !== undefined) {
      if (
        putter.kind !== 'noun' ||
        objectsArg?.kind !== 'noun' ||
        objectsArg.rule !== 'noun.each-permanent-they-control'
      ) {
        return failure(clause);
      }
      const who = playerSelectorOf(putter, ctx);
      if (!who.ok) return who;
      putBy = who.value;
    }
    // Agitator Ant (CR 101.4, 608.2d): "each player may put two +1/+1 counters on a creature they control": "they" is the player asked, who acts as "you" in the effect, so the creature
    // is one of the controller's own as the effect runs for that player. Anywhere else "they" names a player the engine does not run this as: refused.
    const theyControl =
      objectsArg?.kind === 'noun' && objectsArg.rule === 'noun.a-permanent-they-control';
    if (theyControl && (!ctx.askedActs || clause.optional)) return failure(clause);
    if (
      objectsArg?.kind === 'noun' &&
      objectsArg.det === 'a' &&
      objectsArg.ref !== undefined &&
      // D-653 (Breena, the Demagogue): "put two +1/+1 counters on a creature you control" is one the controller must choose, as "up to one" is one they may.
      (objectsArg.upTo === true ||
        theyControl ||
        (objectsArg.filter.controller === 'you' &&
          !objectsArg.plural &&
          objectsArg.count === undefined) ||
        // "You may put a +1/+1 counter on a creature" (Zimone's Hypothesis, Quandrix Unlimited deck, group G): a creature of any player, none chosen is not doing it.
        (clause.optional &&
          (objectsArg.filter.controller === undefined || objectsArg.filter.controller === 'you') &&
          !objectsArg.plural &&
          objectsArg.count === undefined))
    ) {
      const filter = lowerFilter(
        theyControl
          ? { ...objectsArg, filter: { ...objectsArg.filter, controller: 'you' as const } }
          : objectsArg,
      );
      if (!filter.ok) return filter;
      const count = amountArg(clause, 'count', ctx);
      if (!count.ok) return count;
      ctx.chosenObjectRefs.add(objectsArg.ref);
      const anyPlayer = clause.optional && objectsArg.filter.controller === undefined;
      return {
        ok: true,
        value: [
          {
            kind: 'chooseObjects',
            id: objectsArg.ref,
            filter: anyPlayer ? filter.value : { ...filter.value, controller: 'you' },
            // "each of up to two Soldiers you control" (CR 608.2d): the controller chooses none up to that many.
            count:
              objectsArg.upTo === true && objectsArg.count?.kind === 'number'
                ? objectsArg.count.value
                : 1,
            ...(objectsArg.upTo === true || anyPlayer || clause.optional
              ? {}
              : { exactly: true as const }),
          },
          {
            kind: 'addCounters',
            objects: { kind: 'chosen', id: objectsArg.ref },
            counter: counter.name,
            count: count.value,
          },
        ],
        rule: clause.rule,
      };
    }
    // Unbreakable Formation (CR 608.2c, 611.2c): "put a +1/+1 counter on each of those creatures" is the group a sentence before named, taken again as it stands now. A counter
    // changes what a filter that reads power, toughness or counters means, so only a group named by its kind of permanent (never by what it can do or has) is taken again.
    const eachGroup =
      objectsArg?.kind === 'noun' &&
      objectsArg.det === 'anaphor' &&
      objectsArg.plural &&
      objectsArg.ref !== undefined
        ? ctx.eachMentions.get(objectsArg.ref)
        : undefined;
    if (
      eachGroup !== undefined &&
      !(eachGroup.kind === 'each' && namesKindOnly(eachGroup.filter))
    ) {
      return failure(clause);
    }
    // Canopy Gargantuan (CR 608.2c): "that creature" in the count is the creature of the group each placement is for.
    const eachRef =
      objectsArg?.kind === 'noun' && objectsArg.det === 'each' ? (objectsArg.ref ?? null) : null;
    const before = ctx.eachRef;
    ctx.eachRef = eachRef;
    const count = amountArg(clause, 'count', ctx);
    ctx.eachRef = before;
    if (!count.ok) return count;
    const perObject = JSON.stringify(count.value).includes('"eachObject"');
    // Federation Fleet group D (CR 122.6): what a later "if you put ... counters on creatures this way" asks about.
    ctx.putCounters.push({
      counter: counter.name,
      creatures:
        objectsArg?.kind === 'noun' &&
        (objectsArg.filter.types?.length ?? 0) > 0 &&
        objectsArg.filter.types?.every((t) => t === 'creature') === true,
    });
    return eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'addCounters',
        objects,
        counter: counter.name,
        count: count.value,
        ...(perObject ? { perObject: true as const } : {}),
        ...(putBy === undefined ? {} : { by: putBy }),
      }),
      'objects',
      // "each of those creatures" (Unbreakable Formation, CR 608.2c): the group an earlier instruction named, as it was lowered.
      { triggerSubject: true, moved: true, token: true, eachMention: true },
    );
  },
};

/**
 * "Double the number of +1/+1 counters on target creature you control" (CR 701.10, 122.6): the engine's `doubleCounters`, one for each object
 * of the operand; "it" may be the permanent whose event caused the trigger.
 */
const DOUBLE_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'doubleCounters',
  id: 'lower.double-counters',
  needs: ['effect:doubleCounters'],
  lower(clause, ctx) {
    const counter = arg(clause, 'counter');
    // No kind named: "each kind of counter on it" (Ferrafor), every kind the object has.
    if (counter !== undefined && counter.kind !== 'counterSpec') return failure(clause);
    return eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'doubleCounters',
        objects,
        ...(counter === undefined ? {} : { counter: counter.name }),
      }),
      'objects',
      { triggerSubject: true },
    );
  },
};

/**
 * "Remove a counter from target nonland permanent" (Thrull Parasite, CR 122.1, 608.2d): the engine's `chooseCounterKind` of the kinds on the one permanent the operand names, then a
 * `removeCounters` of the kind chosen. The operand is one object; a list of them is refused.
 */
const REMOVE_COUNTER_CHOSEN: Lowering<IrClause, Effects> = {
  head: 'removeCounterChosen',
  id: 'lower.remove-counter-chosen',
  needs: ['effect:chooseCounterKind', 'effect:removeCounters'],
  lower(clause, ctx) {
    const operandNoun = operand(clause, 'objects');
    if (operandNoun === undefined || itemsOf(operandNoun).length !== 1) return failure(clause);
    const [item] = itemsOf(operandNoun);
    if (item === undefined) return failure(clause);
    const selector = objectSelectorOf(item, ctx);
    if (!selector.ok) return selector;
    return {
      ok: true,
      value: [
        { kind: 'chooseCounterKind', from: { kind: 'on', objects: selector.value } },
        {
          kind: 'removeCounters',
          objects: selector.value,
          counter: '',
          count: 1,
          counterKind: { kind: 'chosen' },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Create a Treasure token", "create two 1/1 white Soldier creature tokens" (CR 111.2, 111.10).
 * A predefined token the engine cannot run is reported with `token:<name>`.
 */
const CREATE_TOKEN: Lowering<IrClause, Effects> = {
  head: 'createToken',
  id: 'lower.create-token',
  needs: ['effect:createToken', 'effect:chooseOne'],
  lower(clause, ctx) {
    const other = arg(clause, 'alternative');
    if (other === undefined) return lowerCreateToken(clause, ctx);
    return lowerEitherToken(clause, other, ctx);
  },
};

/**
 * "Create a 3/3 colorless Robot artifact creature token. If you rolled 6 or higher, instead create that token and a Treasure token." (Mr. House, CR 706.2, 608.2c): the token the first
 * sentence creates, or, when the die that triggered the ability showed the number or more, that token and a Treasure (the engine's `conditional` on `rolledAtLeast`).
 */
const CREATE_TOKEN_INSTEAD_WITH_TREASURE: Lowering<IrClause, Effects> = {
  head: 'createTokenInsteadWithTreasure',
  id: 'lower.create-token-instead-with-treasure',
  needs: ['effect:createToken', 'effect:conditional', 'condition:rolledAtLeast'],
  lower(clause, ctx) {
    const min = arg(clause, 'min');
    if (min?.kind !== 'number') return failure(clause);
    const { min: _min, ...args } = clause.args;
    const made = lowerCreateToken({ ...clause, verb: 'createToken', args }, ctx);
    if (!made.ok) return made;
    const [token, ...rest] = made.value;
    if (token === undefined || rest.length > 0) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'conditional',
          condition: { kind: 'rolledAtLeast', value: min.value },
          effect: {
            kind: 'sequence',
            effects: [
              token,
              { kind: 'createToken', token: { kind: 'preset', preset: 'Treasure' }, count: 1 },
            ],
          },
          else: token,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Create a 2/2 white Alien creature token. If ~'s emerge cost was paid, instead create X of those tokens, where X is the sacrificed creature's toughness." (Adipose Offspring, CR
 * 702.119a, 608.2c): the token once, or as many times as the toughness when the emerge cost was paid.
 */
const CREATE_TOKEN_EMERGE_INSTEAD: Lowering<IrClause, Effects> = {
  head: 'createTokenEmergeInstead',
  id: 'lower.create-token-emerge-instead',
  needs: [
    'effect:createToken',
    'effect:conditional',
    'condition:emergeCostPaid',
    'amount:emergeSacrificedToughness',
  ],
  lower(clause, ctx) {
    const made = lowerCreateToken({ ...clause, verb: 'createToken' }, ctx);
    if (!made.ok) return made;
    const [token, ...rest] = made.value;
    if (token?.kind !== 'createToken' || rest.length > 0 || token.count !== 1)
      return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'conditional',
          condition: { kind: 'emergeCostPaid' },
          effect: { ...token, count: { kind: 'emergeSacrificedToughness' } },
          else: token,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Roll a six-sided die plus an additional six-sided die for each mana from Treasures spent to activate this ability." (Mr. House, CR 706.1, 602.2b): the engine's `rollDie` of one die and
 * one more for each mana a Treasure made of the cost of the ability.
 */
const ROLL_DIE_PLUS_PER_TREASURE_MANA: Lowering<IrClause, Effects> = {
  head: 'rollDiePlusPerTreasureMana',
  id: 'lower.roll-die-plus-per-treasure-mana',
  needs: ['effect:rollDie', 'amount:manaSpentOnAbility'],
  lower(clause) {
    const sides = arg(clause, 'sides');
    if (sides?.kind !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'rollDie',
          sides: sides.value,
          dice: { kind: 'sum', of: [1, { kind: 'manaSpentOnAbility', fromType: 'Treasure' }] },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Create a Food token or a Treasure token" (stage P35, D-176, CR 608.2d): the controller chooses which of the two is created as the
 * instruction resolves, the engine's `chooseOne` of two `createToken`. Each is a predefined token of one, worded for the choice as the
 * instruction it is ("create a Food token").
 */
function lowerEitherToken(
  clause: IrClause,
  other: IrClause['args'][string],
  ctx: LowerContext,
): LowerResult<Effects> {
  const first = arg(clause, 'token');
  if (first?.kind !== 'token' || other.kind !== 'token') return failure(clause);
  return lowerTokenChoice(clause, [first, other], ctx);
}

/**
 * "Create your choice of a Blood token, a Clue token, or a Food token" (Transmutation Font, CR 111.10, 608.2d): the engine's `chooseOne`, one option for each predefined token, each
 * lowered as "create a ... token" is, the controller choosing as the effect resolves.
 */
const CREATE_TOKEN_CHOICE: Lowering<IrClause, Effects> = {
  head: 'createTokenChoice',
  id: 'lower.create-token-choice',
  needs: ['effect:createToken', 'effect:chooseOne'],
  lower(clause, ctx) {
    const list = arg(clause, 'kinds');
    if (list?.kind !== 'name') return failure(clause);
    const tokens: IrToken[] = list.name.split(',').map((name) => ({
      kind: 'token',
      predefined: name as NonNullable<IrToken['predefined']>,
      count: { kind: 'number', value: 1, span: list.span },
      span: list.span,
      rule: list.rule,
    }));
    return lowerTokenChoice({ ...clause, verb: 'createToken' }, tokens, ctx);
  },
};

/** One `chooseOne` of the predefined tokens `tokens`, each option the `createToken` of one such token (CR 608.2d: chosen as the instruction resolves). */
function lowerTokenChoice(
  clause: IrClause,
  tokens: readonly IrToken[],
  ctx: LowerContext,
): LowerResult<Effects> {
  const options: { label: string; effect: Effect }[] = [];
  for (const token of tokens) {
    if (token.predefined === undefined) return failure(clause);
    const made = lowerCreateToken({ ...clause, args: { ...clause.args, token } }, ctx);
    if (!made.ok) return made;
    const [effect, ...rest] = made.value;
    if (effect?.kind !== 'createToken' || rest.length > 0 || effect.count !== 1) {
      return failure(clause);
    }
    options.push({ label: `create a ${token.predefined} token`, effect });
  }
  const blocked = missingFeatures(['effect:chooseOne']);
  if (blocked.length > 0) return failure(clause, blocked);
  return { ok: true, value: [{ kind: 'chooseOne', options }], rule: clause.rule };
}

/** The name of a created token, with the card's own short name where the text said the tilde (D-266); null when that name is not known here. */
function ownTokenName(named: string, ctx: LowerContext): string | null {
  if (!named.includes('~')) return named;
  return ctx.selfName === '' ? null : named.split('~').join(ctx.selfName);
}

/**
 * "Investigate" (CR 701.16a, issue 128): the `createToken` of the Clue marks that the keyword action was done, for "whenever you investigate" (the engine's `investigate`).
 */
function lowerCreateToken(clause: IrClause, ctx: LowerContext): LowerResult<Effects> {
  // Ugin, the Ineffable (CR 603.7, 603.7c): "When that token leaves the battlefield, put the exiled card into your hand" (folded in by `ir/fold-token.ts`): only right after an exile of
  // the top card, which the card is; the one `createToken` of the controller's own tokens carries the delayed ability.
  const leaves = arg(clause, 'exiledToHandWhenLeaves');
  if (leaves !== undefined) {
    if (leaves.kind !== 'flag' || ctx.exiled !== 'top') return failure(clause);
    const blocked = missingFeatures(['token:leavesReturnsExiled']);
    if (blocked.length > 0) return failure(clause, blocked);
    const { exiledToHandWhenLeaves: _flag, ...args } = clause.args;
    const inner = lowerCreateToken({ ...clause, args }, ctx);
    if (!inner.ok) return inner;
    const [made, ...rest] = inner.value;
    if (
      made?.kind !== 'createToken' ||
      rest.length > 0 ||
      made.controller !== undefined ||
      made.forEachOpponent !== undefined
    ) {
      return failure(clause);
    }
    return { ...inner, value: [{ ...made, exiledToHandWhenLeaves: true }] };
  }
  const lowered = lowerCreateTokenBase(clause, ctx);
  if (!lowered.ok) return lowered;
  const token = arg(clause, 'token');
  if (token?.kind !== 'token' || token.investigate !== true) return lowered;
  return {
    ...lowered,
    value: lowered.value.map((effect) =>
      effect.kind === 'createToken' &&
      effect.token.kind === 'preset' &&
      effect.token.preset === 'Clue'
        ? { ...effect, investigate: true as const }
        : effect,
    ),
  };
}

function lowerCreateTokenBase(clause: IrClause, ctx: LowerContext): LowerResult<Effects> {
  const token = arg(clause, 'token');
  if (token?.kind !== 'token') return failure(clause);
  // "For each creature destroyed this way, its controller creates a ... token" (The Curse of Fenric, CR 608.2c): each player gets as many as the creatures they controlled that died.
  const creator = arg(clause, 'player');
  if (creator?.kind === 'noun' && creator.of?.det === 'creaturesDestroyedThisWay') {
    const { player: _player, ...args } = clause.args;
    const inner = lowerCreateToken({ ...clause, args }, ctx);
    if (!inner.ok) return inner;
    const [made, ...rest] = inner.value;
    if (made?.kind !== 'createToken' || rest.length > 0 || made.count !== 1) return failure(clause);
    return {
      ok: true,
      value: [
        {
          ...made,
          controller: { kind: 'eachPlayer' },
          count: { kind: 'thisWay', what: 'destroyedCreaturesOfAffected' },
        },
      ],
      rule: clause.rule,
    };
  }
  // "Create a tapped and attacking X/X ... creature token" (CR 508.4, Ghalta and Mavren): the tokens are created tapped, then the engine's `enterAttacking` of what was just made
  // puts them in the combat, never declared as attackers. A custom creature token only; whether the ability is one of an attack is the engine's check (`validateCard`).
  if (token.attacking === true) {
    const { attacking: _attacking, ...plain } = token;
    const inner = lowerCreateToken({ ...clause, args: { ...clause.args, token: plain } }, ctx);
    if (!inner.ok) return inner;
    const [made, ...rest] = inner.value;
    if (
      made?.kind !== 'createToken' ||
      rest.length > 0 ||
      made.token.kind !== 'custom' ||
      made.tapped !== true
    ) {
      return failure(clause);
    }
    const blocked = missingFeatures(['effect:enterAttacking']);
    if (blocked.length > 0) return failure(clause, blocked);
    return {
      ok: true,
      value: [made, { kind: 'enterAttacking', objects: { kind: 'moved' } }],
      rule: clause.rule,
    };
  }
  // "For each opponent, create two 3/3 ... tokens with flying that attack that opponent this turn if able." (Prismari deck group 2, D-652, CR 111.2, 508.1d): the same tokens, made for
  // each opponent and required to attack it. A custom creature token only, with no controller of its own.
  const perOpponent = arg(clause, 'perOpponentAttack');
  if (perOpponent?.kind === 'flag' && perOpponent.value) {
    const blockedEach = missingFeatures(['selector:tokensPerOpponent']);
    if (blockedEach.length > 0) return failure(clause, blockedEach);
    const { perOpponentAttack: _flag, ...args } = clause.args;
    const inner = lowerCreateToken({ ...clause, args }, ctx);
    if (!inner.ok) return inner;
    const [made, ...rest] = inner.value;
    if (
      made?.kind !== 'createToken' ||
      rest.length > 0 ||
      made.token.kind !== 'custom' ||
      made.controller !== undefined
    ) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [{ ...made, forEachOpponent: { mustAttack: true } }],
      rule: clause.rule,
    };
  }
  // "For each opponent, create a 1/1 ... token that's tapped and attacking that player" (Mardu Surge deck, CR 508.4, 111.2): the same token, made tapped for each opponent and put in the
  // combat attacking that opponent. A custom creature token only, with no controller of its own.
  const perOpponentTapped = arg(clause, 'perOpponentTappedAttacking');
  if (perOpponentTapped?.kind === 'flag' && perOpponentTapped.value) {
    const blockedEach = missingFeatures(['selector:tokensPerOpponent', 'token:tapped']);
    if (blockedEach.length > 0) return failure(clause, blockedEach);
    const { perOpponentTappedAttacking: _flag, ...args } = clause.args;
    const { tappedAndAttacking: _attacking, ...plain } = token;
    const inner = lowerCreateToken(
      { ...clause, args: { ...args, token: { ...plain, tapped: true } } },
      ctx,
    );
    if (!inner.ok) return inner;
    const [made, ...rest] = inner.value;
    if (
      made?.kind !== 'createToken' ||
      rest.length > 0 ||
      made.token.kind !== 'custom' ||
      made.controller !== undefined
    ) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [{ ...made, forEachOpponent: { attacking: true } }],
      rule: clause.rule,
    };
  }
  // Brimaz (CR 508.4): "create a 1/1 white Cat Soldier creature token with vigilance that's attacking": the token enters untapped, then `enterAttacking` puts it in the combat against
  // whom the source attacks, never declared as an attacker. Only in the effect of an attack trigger (Inquisitorial Rosette: "Whenever equipped creature attacks"), where the controller
  // then chooses whom the token attacks (CR 508.4; the engine's `reselectAttack`).
  if (token.attackingPlain === true && (ctx.selfAttackTrigger || ctx.attacksTrigger)) {
    const blockedAttack = missingFeatures(['effect:enterAttacking']);
    if (blockedAttack.length > 0) {
      return { ok: false, needs: blockedAttack, at: token.span, rule: token.rule };
    }
    const { attackingPlain: _flag, ...plain } = token;
    const inner = lowerCreateToken({ ...clause, args: { ...clause.args, token: plain } }, ctx);
    if (!inner.ok) return inner;
    return {
      ok: true,
      value: [...inner.value, { kind: 'enterAttacking', objects: { kind: 'moved' } }],
      rule: clause.rule,
    };
  }
  // Brimaz (CR 506.3e, 509.1g): "... token with vigilance that's blocking that creature": the token enters, then `enterBlocking` puts it in the combat blocking the creature the trigger's
  // creature blocked (`triggerSources`), never declared as a blocker. Only in the effect of "whenever ~ blocks a creature".
  if (token.blockingThatCreature === true && ctx.blocksCreatureTrigger) {
    const blockedBlock = missingFeatures(['effect:enterBlocking', 'selector:triggerSources']);
    if (blockedBlock.length > 0) {
      return { ok: false, needs: blockedBlock, at: token.span, rule: token.rule };
    }
    const { blockingThatCreature: _flag, ...plain } = token;
    const inner = lowerCreateToken({ ...clause, args: { ...clause.args, token: plain } }, ctx);
    if (!inner.ok) return inner;
    return {
      ok: true,
      value: [
        ...inner.value,
        { kind: 'enterBlocking', objects: { kind: 'moved' }, blocking: { kind: 'triggerSources' } },
      ],
      rule: clause.rule,
    };
  }
  // The words say where the token joins the combat, which only the two triggers above know: anywhere else the effect is not read (never made without them).
  if (token.attackingPlain === true || token.blockingThatCreature === true) {
    return failure(clause);
  }
  // Issue 144 (CR 508.4, 110.5b): "create a 1/1 red Goblin creature token that's tapped and attacking": the token enters tapped, then the engine's `enterAttacking` puts it in the combat
  // against whom the source attacks, never declared as an attacker. Only where the source is the attacker ("Whenever this creature attacks"): anywhere else the controller chooses whom
  // it attacks (CR 508.4), which the engine does not ask.
  if (
    token.tappedAndAttacking === true &&
    (ctx.selfAttackTrigger || ctx.delayedAttackTrigger || ctx.attackingSourceEntersTrigger)
  ) {
    const blockedAttack = missingFeatures(['effect:enterAttacking', 'token:tapped']);
    if (blockedAttack.length > 0) {
      return { ok: false, needs: blockedAttack, at: token.span, rule: token.rule };
    }
    const { tappedAndAttacking: _flag, ...plain } = token;
    const inner = lowerCreateToken(
      { ...clause, args: { ...clause.args, token: { ...plain, tapped: true } } },
      ctx,
    );
    if (!inner.ok) return inner;
    return {
      ok: true,
      value: [...inner.value, { kind: 'enterAttacking', objects: { kind: 'moved' } }],
      rule: clause.rule,
    };
  }
  const count = lowerAmount(token.count, ctx, clause.rule);
  if (!count.ok) return count;
  const at = { at: token.span, rule: token.rule };
  // "Create two tapped Treasure tokens" (stage P28, CR 110.5b, D-131): the tokens enter tapped.
  if (token.tapped === true) {
    const missing = missingFeatures(['token:tapped']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
  }
  // D-648 (CR 508.4): "that's attacking that opponent": only in a trigger about a player attacking one of your opponents, which names the player attacked.
  let entersAttacking: {
    attacking?: { at: PlayerSelector; controllerChooses?: true };
  } = {};
  if (token.attackingThatOpponent === true) {
    if (ctx.attackedPlayer === null) return { ok: false, needs: [], ...at };
    const missing = missingFeatures([...ctx.attackedPlayer.needs, 'token:attacking']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    entersAttacking = { attacking: { at: ctx.attackedPlayer.selector } };
  }
  // CR 508.4, 110.5b: "that's tapped and attacking": only in the effect of an attack batch trigger of the controller, which names the players the declaration attacked.
  if (token.tappedAndAttacking === true) {
    if (ctx.attackBatchPlayer === null) return { ok: false, needs: [], ...at };
    const missing = missingFeatures([
      ...ctx.attackBatchPlayer.needs,
      'token:attacking',
      'token:tapped',
    ]);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    entersAttacking = {
      attacking: { at: ctx.attackBatchPlayer.selector, controllerChooses: true },
    };
  }
  // CR 508.4, 508.6 (Soaring Lightbringer): "that's tapped and attacking that player": only in a trigger with one occurrence for each player attacked, which names that player; the
  // words say whom the token attacks, so its controller chooses nothing.
  if (token.tappedAttackingThatPlayer === true) {
    if (ctx.eachAttackedPlayer === null) return { ok: false, needs: [], ...at };
    const missing = missingFeatures([
      ...ctx.eachAttackedPlayer.needs,
      'token:attacking',
      'token:tapped',
    ]);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    entersAttacking = { attacking: { at: ctx.eachAttackedPlayer.selector } };
  }
  const entersTapped = {
    ...(token.tapped === true ||
    token.tappedAndAttacking === true ||
    token.tappedAttackingThatPlayer === true
      ? { tapped: true as const }
      : {}),
    ...entersAttacking,
  };
  // "Its controller creates ...": the token is created under that player's control (CR 111.2).
  const who = arg(clause, 'player');
  let by: { controller?: PlayerSelector } = {};
  if (who !== undefined) {
    if (who.kind !== 'noun') return failure(clause);
    const selector = playerSelectorOf(who, ctx);
    if (!selector.ok) return selector;
    // "You create ..." is the controller of the ability, which is who creates a token unless the node says otherwise.
    if (selector.value.kind !== 'you') by = { controller: selector.value };
  }
  if (token.copyOf !== undefined) {
    return lowerCopyToken(token, token.copyOf, clause, ctx, by, entersTapped);
  }
  if (token.predefined !== undefined) {
    const name = token.predefined;
    const blocked = missingFeatures([`token:${name}`]);
    if (blocked.length > 0) return { ok: false, needs: blocked, ...at };
    // CR 111.10, 303.7: a Role token is an Aura token; the engine creates it only attached to the target the text names (`createToken.attachTo`).
    let attachTo:
      | { kind: 'target'; id: string }
      | { kind: 'triggerSubject' }
      | { kind: 'moved' }
      | undefined;
    const host = arg(clause, 'attachTo');
    if (name.endsWith(' Role')) {
      // "attached to that creature" (Gylwain, CR 303.7, 603.6a): the permanent whose entering triggered the ability, the engine's `triggerSubject`.
      const toTrigger = host?.kind === 'noun' && host.rule === 'noun.that-object';
      // "..., then create a Wicked Role token attached to it" (Not Dead After All, CR 400.7j): the object the one return before it put onto the battlefield, the engine's `moved`.
      const toReturned =
        host?.kind === 'noun' && host.rule === 'noun.it' && ctx.returnedToBattlefield;
      if (toReturned && count.value === 1) {
        const gated = missingFeatures(['selector:moved']);
        if (gated.length > 0) return { ok: false, needs: gated, ...at };
        return {
          ok: true,
          value: [
            {
              kind: 'createToken',
              token: { kind: 'preset', preset: name },
              count: 1,
              ...entersTapped,
              ...by,
              attachTo: { kind: 'moved' },
            },
          ],
          rule: clause.rule,
        };
      }
      if (host?.kind !== 'noun' || (host.det !== 'target' && !toTrigger) || count.value !== 1) {
        return { ok: false, needs: [], ...at };
      }
      const ref = objectRefOf(host, ctx, { triggerSubject: true });
      if (!ref.ok) return ref;
      if (ref.value.kind === 'triggerSubject') {
        const gated = missingFeatures(['selector:triggerSubject']);
        if (gated.length > 0) return { ok: false, needs: gated, ...at };
        attachTo = { kind: 'triggerSubject' };
      } else if (ref.value.kind === 'target') {
        attachTo = { kind: 'target', id: ref.value.id };
      } else {
        return failure(clause);
      }
    } else if (host !== undefined) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'createToken',
          token: { kind: 'preset', preset: name },
          count: count.value,
          ...entersTapped,
          ...by,
          ...(attachTo === undefined ? {} : { attachTo }),
        },
      ],
      rule: clause.rule,
    };
  }
  const blocked = missingFeatures(['token:custom']);
  if (blocked.length > 0) return { ok: false, needs: blocked, ...at };
  const colors: Color[] = [];
  for (const word of token.colors ?? []) {
    const letter = colorLetter(word);
    if (letter === undefined) return { ok: false, needs: [], ...at };
    colors.push(letter);
  }
  const types = (token.types ?? []) as CardType[];
  // CR 303.4f, 111.4 (issue 89): "a white Aura enchantment token named Contract attached to target creature ... The token has enchant creature": an Aura token, created attached to the
  // target the text names; it is not a creature and has no power or toughness.
  if (
    token.subtypes?.includes('Aura') === true ||
    token.enchantsCreature === true ||
    token.enchantsLand === true ||
    token.enchantsPermanent === true
  ) {
    return lowerAuraToken(
      clause,
      token,
      count.value,
      entersTapped,
      by,
      colors,
      types,
      ctx,
      arg(clause, 'eachTarget')?.kind === 'flag',
    );
  }
  const creature = types.includes('creature');
  // D-543 (CR 208.2a, 604.3): a token with no numbers has a characteristic-defining ability in its quotes that defines both ("Beau's power and toughness are each equal
  // to ..."); a token with numbers never has one (the star and the ability go together, `validateCard`).
  const definesPt =
    token.ptAmount === true || token.ptFrom !== undefined
      ? false
      : (token.power === undefined) !== (token.toughness === undefined)
        ? null
        : token.power === undefined;
  // Issue 345 (Svella, Ice Shaper, CR 111.4, 205.4): "a colorless snow artifact token named Icy Manalith with \"{T}: Add one mana of any color.\"": a token that is no creature, has no
  // power or toughness and no keywords, only the abilities in its quotes.
  const noncreature =
    !creature &&
    token.power === undefined &&
    token.toughness === undefined &&
    token.ptAmount !== true &&
    token.ptFrom === undefined &&
    // Moira Brown (CR 702.6a): the equip ability of an Equipment token is the one keyword of a token that is no creature.
    // Nahiri, the Lithomancer (CR 702.12): an Equipment token may also be indestructible.
    (token.keywords ?? []).every(
      (word) =>
        EQUIP_WORD.test(word) ||
        (word === 'indestructible' && token.subtypes?.includes('Equipment') === true),
    ) &&
    types.length > 0;
  // Issue 105 (Pia Nalaar, Chief Mechanic, CR 301.7, 302.1): a Vehicle token is an artifact with power and toughness that is no creature until it is crewed.
  const vehicle =
    !creature &&
    types.length === 1 &&
    types[0] === 'artifact' &&
    token.subtypes?.includes('Vehicle') === true &&
    (token.ptAmount === true ||
      token.ptFrom !== undefined ||
      (token.power !== undefined && token.toughness !== undefined));
  if (!vehicle && !noncreature && (!creature || definesPt === null)) {
    return { ok: false, needs: [], ...at };
  }
  const subtypes = [...(token.subtypes ?? [])];
  // "with flying": a keyword ability of the token itself (CR 702), one for each word.
  const abilities: Ability[] = [];
  for (const word of token.keywords ?? []) {
    // "... and equip {1}" (Moira Brown, CR 702.6a): the equip ability of an Equipment token, with a cost of plain mana.
    const equip = EQUIP_WORD.exec(word);
    if (equip?.[1] !== undefined) {
      const unsupportedEquip = missingFeatures(['ability:keyword', 'keyword:equip']);
      if (unsupportedEquip.length > 0) return { ok: false, needs: unsupportedEquip, ...at };
      if (!subtypes.includes('Equipment')) return { ok: false, needs: [], ...at };
      const symbols = [...equip[1].matchAll(/\{([^}]+)\}/gu)].map((m) => m[1] ?? '');
      abilities.push({
        kind: 'keyword',
        keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols }] },
      });
      continue;
    }
    // "with ward {2}" (Fugitive of the Judoon, CR 702.21a): a ward of plain mana.
    const ward = /^ward ((?:\{[^}]+\})+)$/.exec(word);
    if (ward?.[1] !== undefined) {
      const unsupportedWard = missingFeatures(['ability:keyword', 'keyword:ward']);
      if (unsupportedWard.length > 0) return { ok: false, needs: unsupportedWard, ...at };
      const symbols = [...ward[1].matchAll(/\{([^}]+)\}/gu)].map((m) => m[1] ?? '');
      abilities.push({
        kind: 'keyword',
        keyword: { kind: 'ward', cost: [{ kind: 'mana', symbols }] },
      });
      continue;
    }
    // "with flying and devour 2" (stage P40, D-186, CR 702.82a): the one keyword of a token that takes a number.
    const devour = /^devour ([1-9]\d*)$/.exec(word);
    if (devour !== null) {
      const unsupportedDevour = missingFeatures(['ability:keyword', 'keyword:devour']);
      if (unsupportedDevour.length > 0) return { ok: false, needs: unsupportedDevour, ...at };
      abilities.push({ kind: 'keyword', keyword: { kind: 'devour', count: Number(devour[1]) } });
      continue;
    }
    // "with flying and crew 2" (issue 105, CR 702.122a): the keyword of a Vehicle token.
    const crew = /^crew ([1-9]\d*)$/.exec(word);
    if (crew !== null) {
      const unsupportedCrew = missingFeatures(['ability:keyword', 'keyword:crew']);
      if (unsupportedCrew.length > 0) return { ok: false, needs: unsupportedCrew, ...at };
      abilities.push({ kind: 'keyword', keyword: { kind: 'crew', power: Number(crew[1]) } });
      continue;
    }
    // "with vanishing 3" (CR 702.63a): the token has the number of time counters and loses one each of its controller's upkeeps.
    const vanishing = /^vanishing ([1-9]\d*)$/.exec(word);
    if (vanishing !== null) {
      const unsupportedVanishing = missingFeatures(['ability:keyword', 'keyword:vanishing']);
      if (unsupportedVanishing.length > 0) return { ok: false, needs: unsupportedVanishing, ...at };
      abilities.push({
        kind: 'keyword',
        keyword: { kind: 'vanishing', count: Number(vanishing[1]) },
      });
      continue;
    }
    const firebending = /^firebending ([1-9]\d*)$/.exec(word);
    if (firebending !== null) {
      const unsupported = missingFeatures(['ability:keyword', 'keyword:firebending']);
      if (unsupported.length > 0) return { ok: false, needs: unsupported, ...at };
      // CR 702.189a (Firebender Ascension): an instance of its own, the trigger the engine derives.
      abilities.push({
        kind: 'keyword',
        keyword: { kind: 'firebending', count: Number(firebending[1]) },
      });
      continue;
    }
    const toxic = /^toxic ([1-9]\d*)$/.exec(word);
    if (toxic !== null) {
      const unsupportedToxic = missingFeatures(['ability:keyword', 'keyword:toxic']);
      if (unsupportedToxic.length > 0) return { ok: false, needs: unsupportedToxic, ...at };
      abilities.push({ kind: 'keyword', keyword: { kind: 'toxic', count: Number(toxic[1]) } });
      continue;
    }
    // "with islandwalk" (Chasm Skulker, CR 702.14a): a landwalk of the token itself, with the land type (or "nonbasic", CR 702.14c).
    const landType = landwalkOf(word);
    if (landType !== undefined) {
      const unsupportedWalk = missingFeatures(['ability:keyword', 'keyword:landwalk']);
      if (unsupportedWalk.length > 0) return { ok: false, needs: unsupportedWalk, ...at };
      abilities.push({ kind: 'keyword', keyword: { kind: 'landwalk', landType } });
      continue;
    }
    // "with protection from black" (CR 702.16a): the colors the token's own keyword names.
    const protection = /^protection from (.+)$/.exec(word);
    if (protection?.[1] !== undefined) {
      const colors = protection[1].split(' and from ').map((w) => colorLetter(w));
      const unsupportedProtection = missingFeatures(['ability:keyword', 'keyword:protection']);
      if (unsupportedProtection.length > 0) {
        return { ok: false, needs: unsupportedProtection, ...at };
      }
      if (colors.some((c) => c === undefined)) return { ok: false, needs: [], ...at };
      abilities.push({
        kind: 'keyword',
        keyword: { kind: 'protection', from: 'color', colors: colors as Color[] },
      });
      continue;
    }
    const kind = keywordKind(word);
    if (kind === undefined) return { ok: false, needs: [], ...at };
    const unsupported = missingFeatures(['ability:keyword', `keyword:${kind}`]);
    if (unsupported.length > 0) return { ok: false, needs: unsupported, ...at };
    abilities.push({ kind: 'keyword', keyword: plainKeyword(kind) });
  }
  // "with \"When ~ dies, you gain 1 life.\"" (stage P35, D-176, CR 111.4, 113.1): the abilities in quotes, the token's own.
  for (const quoted of token.abilities ?? []) {
    const own = lowerTokenAbilities(quoted, types, subtypes, ctx, subtypes.includes('Equipment'));
    if (!own.ok) return own;
    abilities.push(...own.value);
  }
  // CR 305.6 (Verdant Kraken): a land token that has a basic land type has its intrinsic "{T}: Add [mana symbol]", as a land card that prints the type has it as an ability of its
  // definition (the engine adds the ability only for a type a land gains, `landTypeAbilities`). Listed after the abilities of the token's own text, in the order of the subtypes.
  if (types.includes('land')) {
    for (const subtype of subtypes) {
      const mana = Object.hasOwn(BASIC_LAND_MANA, subtype) ? BASIC_LAND_MANA[subtype] : undefined;
      if (mana !== undefined) {
        abilities.push({
          kind: 'mana',
          cost: [{ kind: 'tap' }],
          production: { kind: 'fixed', mana: [mana] },
        });
      }
    }
  }
  const defines = abilities.filter(
    (a) => a.kind === 'static' && a.static.kind === 'characteristicPt',
  );
  if (noncreature ? defines.length > 0 : definesPt ? defines.length !== 1 : defines.length > 0) {
    return { ok: false, needs: [], ...at };
  }
  // CR 111.4: the name the effect gives the token. "named ~'s Pridemate" (D-266): the card's own short name, which normalization wrote as the tilde;
  // a context that does not know it (a quoted ability, where the tilde is the token) refuses the name instead of guessing.
  const named = token.named === undefined ? undefined : ownTokenName(token.named, ctx);
  if (named === null) return { ok: false, needs: [], ...at };
  const definition: TokenDefinition = {
    // CR 111.4: the name the effect gives the token, or else its creature types.
    name: named ?? subtypes.join(' '),
    manaCost: null,
    supertypes: [
      ...(token.legendary === true ? (['legendary'] as const) : []),
      ...(token.snow === true ? (['snow'] as const) : []),
    ],
    types,
    subtypes,
    colors,
    power: noncreature
      ? null
      : (token.power ?? (token.ptAmount === true || token.ptFrom !== undefined ? 0 : '*')),
    toughness: noncreature
      ? null
      : (token.toughness ?? (token.ptAmount === true || token.ptFrom !== undefined ? 0 : '*')),
    loyalty: null,
    defense: null,
    // The words of the token's abilities, which the card face prints (CR 111.4): its keywords on one line, then each ability in
    // quotes as the card writes it. A token with no abilities has no text.
    oracleText: tokenRulesText(token.keywords ?? [], token.abilities ?? [], named),
    abilities,
  };
  let ptAmount: Amount | undefined;
  if (token.ptFrom !== undefined) {
    const amount = lowerAmount(token.ptFrom, ctx, clause.rule);
    if (!amount.ok) return amount;
    ptAmount = amount.value;
  } else if (token.ptAmount === true) {
    // Inscription of Insight (CR 111.2, 402.1, 608.2c): "Target player creates an X/X ... token, where X is the number of cards in their hand": "their" is the one player who creates
    // the token, so the count is made of that player's hand as the token is created.
    const creator = by.controller;
    const one =
      creator !== undefined &&
      (creator.kind === 'target' ||
        creator.kind === 'defendingPlayer' ||
        creator.kind === 'triggerPlayer');
    ctx.theirPlayer = one ? creator : null;
    const amount = lowerAmount({ kind: 'x', span: token.span }, ctx, clause.rule);
    ctx.theirPlayer = null;
    if (!amount.ok) return amount;
    ptAmount = amount.value;
  }
  return {
    ok: true,
    value: [
      {
        kind: 'createToken',
        token: {
          kind: 'custom',
          definition,
          ...(ptAmount === undefined ? {} : { ptAmount }),
          // "X/1": the toughness is printed.
          ...(token.ptAmount === true && token.toughness !== undefined
            ? { ptAmountIsPower: true as const }
            : {}),
        },
        count: count.value,
        ...entersTapped,
        ...by,
      },
    ],
    rule: clause.rule,
  };
}

/** "equip {1}": the keyword word of an Equipment token (CR 702.6a), with the symbols of its plain mana cost. */
const EQUIP_WORD = /^equip ((?:\{[^}]+\})+)$/u;

/** The mana of the intrinsic ability of each basic land type (CR 305.6). */
const BASIC_LAND_MANA: Readonly<Record<string, ManaColor | undefined>> = {
  Plains: 'W',
  Island: 'U',
  Swamp: 'B',
  Mountain: 'R',
  Forest: 'G',
};

/** "Double the number of each kind of counter you have" (issue 105, CR 701.10, 122.1): the engine's `doublePlayerCounters` of the controller. */
const DOUBLE_PLAYER_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'doublePlayerCounters',
  id: 'lower.double-player-counters',
  needs: ['effect:doublePlayerCounters'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    if (player.value.kind !== 'you') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'doublePlayerCounters', player: player.value }],
      rule: clause.rule,
    };
  },
};

const PLAYER_LOCK: Lowering<IrClause, Effects> = {
  head: 'playerLock',
  id: 'lower.player-lock',
  needs: ['effect:grantPlayerProtectionEverything', 'effect:preventPlayerLifeTotalChange'],
  lower(clause, ctx) {
    const named = arg(clause, 'player');
    if (named?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(named, ctx);
    if (!player.ok) return player;
    return {
      ok: true,
      value: [
        {
          kind: 'grantPlayerProtectionEverything',
          player: player.value,
          duration: 'untilNextTurn',
        },
        {
          kind: 'preventPlayerLifeTotalChange',
          player: player.value,
          duration: 'untilNextTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

const PLAYER_PROTECTION: Lowering<IrClause, Effects> = {
  head: 'playerProtection',
  id: 'lower.player-protection',
  needs: ['effect:grantPlayerProtectionEverything'],
  lower(clause, ctx) {
    const named = arg(clause, 'player');
    if (named?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(named, ctx);
    if (!player.ok) return player;
    return {
      ok: true,
      value: [
        {
          kind: 'grantPlayerProtectionEverything',
          player: player.value,
          duration: 'untilNextTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const EFFECT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SACRIFICE,
  ADD_COUNTERS,
  DOUBLE_COUNTERS,
  REMOVE_COUNTER_CHOSEN,
  CREATE_TOKEN,
  CREATE_TOKEN_CHOICE,
  CREATE_TOKEN_INSTEAD_WITH_TREASURE,
  CREATE_TOKEN_EMERGE_INSTEAD,
  ROLL_DIE_PLUS_PER_TREASURE_MANA,
  {
    // "Each opponent may create X 1/1 ... tokens. For each opponent who does, create X 1/1 ... tokens." (Tempt with Vengeance, issue 101, CR 101.4, 111.2, 608.2d): each opponent is
    // asked once; one who accepts creates the first tokens, and the controller of the spell creates the second for them, which is what "for each opponent who does" comes to.
    head: 'opponentsMayCreateTokens',
    id: 'lower.opponents-may-create-tokens',
    needs: ['effect:playersMay', 'effect:createToken'],
    lower: (clause, ctx) => {
      const theirs = arg(clause, 'token');
      const ours = arg(clause, 'bonus');
      if (theirs?.kind !== 'token' || ours?.kind !== 'token') return failure(clause);
      const lowered = [theirs, ours].map((token) =>
        lowerCreateToken({ ...clause, verb: 'createToken', args: { token } }, ctx),
      );
      const [a, b] = lowered;
      if (a === undefined || b === undefined) return failure(clause);
      if (!a.ok) return a;
      if (!b.ok) return b;
      const [offered, ...restA] = a.value;
      const [given, ...restB] = b.value;
      if (
        offered?.kind !== 'createToken' ||
        given?.kind !== 'createToken' ||
        restA.length > 0 ||
        restB.length > 0 ||
        offered.controller !== undefined ||
        given.controller !== undefined
      ) {
        return failure(clause);
      }
      return {
        ok: true,
        value: [
          {
            kind: 'playersMay',
            players: { kind: 'eachOpponent' },
            runsAs: 'chooser',
            effect: {
              kind: 'sequence',
              effects: [
                offered,
                {
                  ...given,
                  controller: {
                    kind: 'controllerOf',
                    of: { kind: ctx.owner === 'spell' ? 'thisSpell' : 'this' },
                  },
                },
              ],
            },
          },
        ],
        rule: clause.rule,
      };
    },
  },
  {
    // "Its controller may pay 1 life. If they do, they draw a card." (Gix, Yawgmoth Praetor, issue 101, CR 118.3, 608.2c): the controller of the creature the trigger is about is
    // asked, pays and draws: the engine's `mayPay` with `by`.
    head: 'controllerMayPayDraw',
    id: 'lower.controller-may-pay-draw',
    needs: ['effect:mayPay', 'cost:payLife', 'effect:draw'],
    lower: (clause) => {
      const life = arg(clause, 'life');
      const cards = arg(clause, 'cards');
      if (life?.kind !== 'number' || cards?.kind !== 'number') return failure(clause);
      const who = { kind: 'controllerOf', of: { kind: 'triggerSubject' } } as const;
      return {
        ok: true,
        value: [
          {
            kind: 'mayPay',
            by: who,
            cost: [{ kind: 'payLife', amount: life.value }],
            effect: { kind: 'draw', player: who, count: cards.value },
          },
        ],
        rule: clause.rule,
      };
    },
  },
  {
    head: 'createPerOpponent',
    id: 'lower.create-per-opponent',
    needs: ['effect:forEachPlayer', 'effect:createToken'],
    lower: (clause, ctx) => {
      const lowered = lowerCreateToken(clause, ctx);
      if (!lowered.ok) return lowered;
      return {
        ok: true,
        value: [
          {
            kind: 'forEachPlayer',
            players: { kind: 'eachOpponent' },
            effect: { kind: 'sequence', effects: lowered.value },
          },
        ],
        rule: clause.rule,
      };
    },
  },
  {
    // "Each other player may draw a card." (Explosion of Riches, CR 608.2d, 101.4, 121.1): each opponent, in turn order, is asked; the answers come first and the draws after the last
    // one. The engine's `playersMay` of a `draw` the player asked does as "you".
    head: 'opponentsMayDraw',
    id: 'lower.opponents-may-draw',
    needs: ['effect:playersMay', 'effect:draw'],
    lower: (clause) => ({
      ok: true,
      value: [
        {
          kind: 'playersMay',
          players: { kind: 'eachOpponent' },
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
          runsAs: 'chooser',
        },
      ],
      rule: clause.rule,
    }),
  },
  DAMAGE,
  simple('destroy'),
  simple('exile'),
  RETURN,
  PUT_LIBRARY,
  PUT_FROM_ZONE,
  TAP_CHOSEN,
  UNTAP_CHOSEN,
  RESELECT_ATTACK,
  mayOffer(RESELECT_ATTACK_PLAYER),
  MAY_CAST,
  MAY_CAST_SPELLS,
  simple('counter'),
  COUNTER_UNLESS,
  simple('tap'),
  simple('untap'),
  GOAD,
  END_GOAD,
  GOAD_COUNTERED,
  DOUBLE_COUNTERS_PUT,
  PLAYERS_WHO_DID_CANT_ATTACK_YOU,
  THEY_DID_CANT_ATTACK_YOU_OR_PERMANENTS,
  GUESS_ARTIFACTS_CAST,
  HELD_BY_COUNTER,
  REMOVE_FROM_COMBAT,
  ATTACK_RANDOM_OPPONENT,
  ATTACK_RANDOM_OPPONENT_ANY,
  RETURN_ONE_FEWER_COUNTER,
  simple('transform'),
  simple('flip'),
  // CR 701.44a (Francisco): "~ explores", "it explores".
  simple('explore'),
  REGENERATE,
  ADD_MANA,
  CHOOSE_COLOR,
  CHOOSE_CREATURE_TYPE,
  playerVerb('draw'),
  playerVerb('discard'),
  playerVerb('gainLife'),
  mayOffer(playerVerb('gainEnergy')),
  playerVerb('gainExperience'),
  playerVerb('gainRad'),
  DOUBLE_PLAYER_COUNTERS,
  playerVerb('loseLife'),
  PLAYER_LOCK,
  PLAYER_PROTECTION,
  playerVerb('mill'),
  MANIFEST,
  playerVerb('shuffle'),
  BECOME_MONARCH,
  TAKE_INITIATIVE,
  VENTURE,
  EXTRA_TURN,
  SKIP_TURNS,
  SKIP_UNTAP_STEP,
  MANIFEST_FROM_HANDS,
  DRAW_PER_MANIFESTED,
  DELAYED_DRAW,
  DELAYED_TRANSFORM,
  UNATTACH,
  UNATTACH_THEN_PROTECT,
  COPY_SPELL,
  COUNTER_THAT_SPELL,
  SACRIFICE_LAND_TO_COPY,
  PAY_TO_COPY,
  RETURN_THAT_SPELL,
  SPELL_GAINS_KEYWORD,
  SPELL_GAINS_KEYWORDS,
  EXILE_ON_RESOLVE,
  TAP_FOR_EACH_OPPONENT,
  EXILE_PILE_MANIFEST,
  EXILE_PILE_SHUFFLE_BACK,
  EXILE_MANIFEST_PILE,
  MAY_HAVE_PLAYER_RETURN_THEN_CHOSEN_PUT,
  CHANGE_TARGET,
  libraryVerb('scry'),
  libraryVerb('surveil'),
  libraryVerb('lookAndReorder'),
  LOOK_AND_SPLIT,
  libraryVerb('putFromHandOnTop'),
  libraryVerb('putFromGraveyardOnTop'),
  {
    head: 'putFromHandOnBottom',
    id: 'lower.put-from-hand-on-bottom',
    needs: ['effect:putFromHandOnBottom'],
    lower: (clause) => ({
      ok: true,
      value: [{ kind: 'putFromHandOnBottom' }],
      rule: clause.rule,
    }),
  },
  LOOK_TAKE,
  LOOK_TAKE_BOTTOM,
  LOOK_TAKE_BOTTOM_RANDOM,
  LOOK_TAKE_ONE_TOP,
  LOOK_TAKE_ONE_BOTTOM,
  PUMP,
  BECOME_CHOSEN_COLOR,
  SHIELD_FROM_CHOSEN_COLOR,
  EVADE_CHOSEN_COLOR,
  PUMP_EITHER,
  GRANT_KEYWORD,
  GRANT_ABILITY,
  GRANT_MANA_ABILITY,
  GRANT_TRIGGERED_UNTIL_NEXT_TURN,
  COMBAT_DAMAGE_TRIGGER_THIS_TURN,
  BECOMES_NAMED_CREATURE,
  GRANT_ABILITY_PERMANENTLY,
  GRANT_CANT_BE_SACRIFICED,
  GAIN_ACTIVATED_ABILITIES,
  RESTRICT,
  CHOOSE_PLAYER,
  CHOOSE_OPPONENT,
  CANT_BE_BLOCKED_BY_CHOSEN_PLAYER,
  LOSE_ALL_ABILITIES,
  LOSE_HEXPROOF_SHROUD,
  LOSE_KEYWORDS,
  CHANGE_TEXT,
  BECOMES,
  MAY_BECOME_CREATURE,
  BECOMES_CREATURE_GROUP,
  BECOMES_CHOSEN_BASIC_LAND_TYPE,
  BECOMES_CHOSEN_CREATURE_TYPE,
  GAIN_ALL_CREATURE_TYPES,
  LOSE_ALL_CREATURE_TYPES,
  SET_PT,
  FLICKER,
  DELAYED_RETURN,
  DELAYED_PUT_THAT_CARD,
  DELAYED_RETURN_TO_BATTLEFIELD,
  DELAYED_RETURN_TO_HAND,
  DELAYED_RETURN_AT_UPKEEP,
  DELAYED_RETURN_THIS_CARD,
  DELAYED_RETURN_THIS_CARD_ATTACHED,
  SEARCH,
  SEARCH_EXILE_SET_PT,
  PREVENT_DAMAGE,
  PREVENT_DAMAGE_PER_PREVENTED,
  PREVENT_DAMAGE_GAIN_LIFE,
  PREVENT_DAMAGE_COUNTERS,
  ATTACH,
  ...DINOSAUR_LOWERINGS,
  ...villainousLowerings((clause, ctx) => lowerClause(clause, ctx)),
  ...CYBERMAN_LOWERINGS,
  // Quandrix Unlimited deck, group G: "Distribute X +1/+1 counters among any number of target creatures you control".
  ...QUANDRIX_G_LOWERINGS,
  ...DISTRIBUTE_AMONG_LOWERINGS,
  ...DISTRIBUTE_AMONG_COMMANDERS_LOWERINGS,
  ...WITHERBLOOM_A_LOWERINGS,
  // Federation Fleet deck, group B (Ambassador K'Ehleyr): every player reveals the top card of their library and draws a card, a counter for each nonland card revealed.
  EACH_PLAYER_REVEALS_THEN_DRAWS,
  EACH_PLAYER_REVEALS_INVESTIGATES_DRAWS,
  ...ALEXANDER_LOWERINGS,
  END_COMBAT_PHASE,
  END_THE_TURN,
  CREATURES_SHARE_KEYWORDS,
  // Witherbloom Witchcraft (issue 190): one reveal and a branch for each kind of card, a token among them.
  revealTopBranchesLowering(lowerCreateToken),
  ...JESKAI_CASTFREE_LOWERINGS,
  ...COUNTER_EXILE_CAST_WHILE_EXILED_LOWERINGS,
  ...CAST_MASKED_LOWERINGS,
  ...ANGEL_LOWERINGS,
  ...PREVENT_REFLECT_LOWERINGS,
  ...QUANDRIX_D1_LOWERINGS,
  ...ARDEN_LOWERINGS,
  ...COIN_COUNT_LOWERINGS,
  ...CLASH_DEFENDING_LOWERINGS,
  // Locke, Treasure Hunter (issue 97): "you may cast a spell from among those cards" after a mill.
  ...LOCKE_LOWERINGS,
  // Issue 89 (Animate Dead): the Aura that returns the card it enchants.
  ...AURA_GRAVEYARD_LOWERINGS,
  ...VRASKA_LOWERINGS,
  // Kamiz, Obscura Oculus (CR 608.2d): "choose another attacking creature with lesser power".
  ...KAMIZ_LOWERINGS,
  ...BECOME_COPY_GRAVEYARD_LOWERINGS,
  ...HASHATON_G5_LOWERINGS,
  ...HOFRI_LOWERINGS,
  ...MANA_THAT_PLAYER_LOWERINGS,
  ...EXPAND_SPHERE_LOWERINGS,
  ...CASE_LOWERINGS,
  ...HARNESS_LOWERINGS,
  ...ENDURING_LOWERINGS,
  ...CHOOSE_COPY_PAY_LOWERINGS,
  // Witherbloom Witchcraft, group C (issue 190): "for each permanent type, return up to one card of that type from your graveyard to the battlefield".
  ...WITHERBLOOM_C_LOWERINGS,
  ...RETURN_AS_AURA_LOWERINGS,
  // Issue 258 (D-585): the sentence after "Choose a color.", reported alone (the pair is lowered by `lowerStep`).
  ...CHOSEN_COLOR_MANA_LOWERINGS,
  // D-393, D-394 (Hashaton, group 9): the exile of a random card from a hand, then "put it onto the battlefield" and "cast it without paying its mana cost".
  ...HASHATON_G9_LOWERINGS,
  ...EXILECAST1_LOWERINGS,
  ...DANITHA_G1B_LOWERINGS,
  ...DEATH_TOLL_B_LOWERINGS,
  ...GRAVEYARD_GREATEST_LOWERINGS,
  ...RANDOM_TAKEOVER_LOWERINGS,
  ...VOTE_CREATURE_OR_DRAW_LOWERINGS,
  ...ROLL_DICE_COUNT_LOWERINGS,
  ...VAMPIRIC_BLOODLINE_F_LOWERINGS,
  // D-411: "you may put a land card from among them into your hand" after a mill.
  ...DANITHA_G2_LOWERINGS,
  ...UNDEAD_UNLEASHED_D_LOWERINGS,
  // Undead Unleashed deck, group 10: "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control."
  ...UNDEAD_UNLEASHED_F_LOWERINGS,
  // Undead Unleashed deck, group 9: "~ becomes a copy of that card, except it has this ability".
  ...UNDEAD_UNLEASHED_E_LOWERINGS,
  // Death Toll deck (Winter): "you may exile any number of cards from your graveyard with four or more card types among them. If you do, put a permanent card from among them onto the battlefield".
  ...DEATH_TOLL_WINTER_LOWERINGS,
  // Eerie Ultimatum (issue 140): "return any number of permanent cards with different names from your graveyard to the battlefield".
  ...EERIE_ULTIMATUM_LOWERINGS,
  ...RETURN_TOTAL_MANA_VALUE_LOWERINGS,
  ...CHOOSE_LAND_SEARCH_SAME_NAME_LOWERINGS,
  // Kynaios and Tiro of Meletis (issue 140): each player may put a land card from their hand onto the battlefield, then each opponent who didn't draws a card.
  ...PLAYERS_PUT_FROM_HAND_LOWERINGS,
  ...PARTY_TIME_LIBRARY_LOWERINGS,
  ...IMPULSE_EXILE_LOWERINGS,
  ...LOOK_PUT_BACK_LOWERINGS,
  REVEAL_HAND_CHOOSE_DISCARD,
  ...EXILEPLAY_LOWERINGS,
  ...VALKI_LOWERINGS,
  ...DRACONIC_D_LOWERINGS,
  ...LIBRARY_LOOK_LOWERINGS,
  ...GRAND_LARCENY_B_LOWERINGS,
  ...PAY_OR_TOP_LOWERINGS,
  ...DURNAN_LOWERINGS,
  // The Key to the Vault (issue 1148).
  ...CAST_ELSEWHERE_LOWERINGS,
  ...MANIFEST_DREAD_LOWERINGS,
  ...MANIFEST_COUNTERS_LOWERINGS,
  // Issue 104: "you may exile a creature card from your graveyard. If you do, create a token that's a copy of that card, ...".
  ...GRAVEYARD_COPY_LOWERINGS,
  // Squirreled Away deck, group 4: "you may exile three cards from your graveyard".
  ...SQUIRRELED_G4_LOWERINGS,
  // D-445: "Monstrosity 5".
  ...FEATHER_G2_LOWERINGS,
  // Quandrix Unlimited deck, group I: "double the value of X".
  ...UNBOUND_I_LOWERINGS,
  ...ELDRAZI_INCURSION_D_LOWERINGS,
  // D-459, D-460: "It gains haste.", "Exile it at the beginning of the next end step.", "If it would leave the battlefield, exile it instead ...", "Put each creature card exiled with ~ onto the battlefield ...".
  ...GISA_G4_LOWERINGS,
  ...COMMAND_ZONE_LOWERINGS,
  // Landing Party deck, group D: "Put it on the bottom of your library."
  ...LANDING_PARTY_D_LOWERINGS,
  ...VELOCI_B_LOWERINGS,
  // Ahoy Mateys deck, group 3: "Exile that token at end of combat.", "Look at defending player's hand. You may put a creature card from it onto the battlefield ... tapped and attacking ...", "Return that creature to its owner's hand at the beginning of the next end step.".
  ...AHOY_G3_LOWERINGS,
  ...DELAYED_INTO_HAND_LOWERINGS,
  // Grime Gorger: "Exile up to one card of each card type from defending player's graveyard."
  ...EXILE_ONE_PER_CARD_TYPE_LOWERINGS,
  ...EACH_SIDE_TARGET_LOWERINGS,
  // Turf War: "That creature's controller gains control of one of those lands of their choice and untaps it."
  ...TURF_WAR_LOWERINGS,
  ...CHOOSE_CREATURE_AND_OPPONENT_LOWERINGS,
  ...NEXT_COMBAT_DAMAGE_LOWERINGS,
  // Ahoy Mateys deck, group 7: "That creature doesn't untap during its controller's untap step for as long as you control ~."
  ...AHOY_G7_LOWERINGS,
  // Ahoy Mateys deck, group 10: "Each creature that convoked this spell connives.", "Each player reveals the top card of their library. For each nonland card revealed this way, you create a Map token."
  ...AHOY_G10_LOWERINGS,
  // The keyword action recruit: draw, discard, and a Human Soldier token for a nonland discard.
  ...RECRUIT_LOWERINGS,
  ...CATS_DOGS_G5_LOWERINGS,
  ...UPGRADES_SORCERIES_LOWERINGS,
  ...OPEN_HOSTILITY_B_LOWERINGS,
  revealEachTokenLowering(lowerCreateToken),
  payIfAttachedLowering(lowerCreateToken),
  revealCopyCreaturesLowering(lowerCreateToken),
  // Raining Cats and Dogs deck, group 5 (Phabine): the parley with a Citizen for each land and a pump for each nonland.
  revealLandTokenNonlandPumpLowering(lowerCreateToken),
  // Cabaretti Cacophony deck, group 2 (Master of Ceremonies): "For each player who chose money, you and that player each create a Treasure token."
  perChooserYouAndThatPlayerEachLowering(lowerCreateToken),
  ...peaceOfferingLowerings(lowerCreateToken),
  ...COPY_EACH_OTHER_TARGET_LOWERINGS,
  // Peace Offering deck, group F (Fisher's Talent): "Look at the top card of your library. You may reveal it if it's a land card. Create ... if you revealed it this way."
  lookTopMayRevealCreateLowering(lowerCreateToken),
  // Ahoy Mateys deck, group 8: "Until end of turn, each creature card in your graveyard gains "Escape-{3}{B}, Exile four other cards from your graveyard."".
  ...AHOY_G8_LOWERINGS,
  ...THE_TOKEN_LOWERINGS,
  ...PRISMARI_G1_LOWERINGS,
  EACH_OTHER_NONTOKEN_BECOMES_COPY_OF_HOST,
  ...HATE_MIRAGE_LOWERINGS,
  ...HEAVENLY_B_LOWERINGS,
  ...WILD_RICOCHET_LOWERINGS,
  ...KIMAHRI_LOWERINGS,
  ...SHREDDER_LOWERINGS,
  ...COPIES_BLOCKING_ATTACKERS_LOWERINGS,
  ...RIDERS_B_LOWERINGS,
  ...COPY_CHOSEN_TOKEN_LOWERINGS,
  ...ENDURING_SAGAS_LOWERINGS,
  ...COPY_EACH_CHOSEN_LOWERINGS,
  ...MAESTROS_G3_LOWERINGS,
  // Painbow deck, group 1 (Jared Carthalion): "For each of them, put a number of +1/+1 counters on it equal to the number of colors it is."
  ...COLOR_COUNTERS_LOWERINGS,
  ...FLEET_E_LOWERINGS,
  ...FAMILY_MATTERS_C_LOWERINGS,
  // Federation Fleet deck, group F: creatures can't attack you until your next turn, a commander into the hand, Tuvok's reselection, Troi's free cast.
  ...FEDERATION_F_LOWERINGS,
  ...PRISMARI_G2_LOWERINGS,
  ...CHOOSE_NEW_TARGETS_LOWERINGS,
  ...CHOOSE_NEW_TARGETS_OF_TARGET_LOWERINGS,
  ...COPY_CAST_PAYING_LOWERINGS,
  // Prismari deck, group 3 (issue 87): spells cast from among exiled cards, piles of exiled cards, and the instructions that exile them.
  ...PRISMARI_G3_LOWERINGS,
  ...PUT_END_STEP_LOWERINGS,
  ...BARD_MISC_LOWERINGS,
  ...GUFF_LOWERINGS,
  ...COPY_LOYALTY_LOWERINGS,
  ...GROUP_BECOMES_COPY_LOWERINGS,
  ...BECOME_COPY_EXCEPT_TYPES_LOWERINGS,
  ...EXILE_CARD_WITH_COUNTER_LOWERINGS,
  ...BECOME_COPY_EXILED_LOWERINGS,
  ...OBSCURA_G2_LOWERINGS,
  ...VRONOS_LOWERINGS,
  ...CAST_DISCARDED_LOWERINGS,
  ...DECOY_GAMBIT_LOWERINGS,
  // D-517, D-519: "Those creatures don't untap during ... next untap step", "Until your next turn, creatures ... enter tapped".
  ...HYLDA_G2_LOWERINGS,
  // Galadriel deck, group 1 (issue 43): "reveal the top card of your library. If it's a creature or land card, draw a card."
  ...FEDERATION_D_LOWERINGS,
  ...GALADRIEL_G1_LOWERINGS,
  // Galadriel deck, group 3 (issue 43): an exchange of control, a counter unless the controller pays an amount, "draw a card and reveal it" with counters removed, "its activated
  // abilities can't be activated this turn".
  ...GALADRIEL_G3_LOWERINGS,
  ...FLICKERFORM_LOWERINGS,
  // Faceless Menace (issue 202, Sudden Substitution): exchange control of a spell and a creature, then its controller may choose new targets.
  ...EXCHANGE_SPELL_LOWERINGS,
  ...SEIZE_CONTROL_LOWERINGS,
  ...GRAVEYARD_CHOICE_LOWERINGS,
  ...PILES_LOWERINGS,
  ...TURN_CONTROL_LOWERINGS,
  ...REVEAL_TAKE_LOWERINGS,
  ...LOOK_ELSE_LOWERINGS,
  ...REVEAL_UNTIL_CAST_LOWERINGS,
  ...REVEAL_UNTIL_COPY_LOWERINGS,
  ...HAND_BOTTOM_ANY_LOWERINGS,
  ...LIBRARY_TOP_LOWERINGS,
  ...DAWNBREAK_LOWERINGS,
  ...PREPARE_LOWERINGS,
  ...EDHREC_LOWERINGS,
  ...GRAND_LARCENY_C_LOWERINGS,
  ...DRAGON_LOWERINGS,
  ...EXILE_OWN_GRAVEYARD_LOWERINGS,
  ...PHASE_OUT_SOME_LOWERINGS,
  ...KORVOLD_LOWERINGS,
  ...COUNCIL_VOTES_LOWERINGS,
  ...SECRET_VOTES_LOWERINGS,
  ...SECRET_CHOICES_LOWERINGS,
  ...SECRET_PLAYER_LOWERINGS,
  ...PROTECTION_FROM_PLAYER_LOWERINGS,
  ...VOTE_PERMANENTS_LOWERINGS,
  ...PLAYER_CHOICES_LOWERINGS,
  ...FRIEND_OR_FOE_LOWERINGS,
  ...CHOOSE_PER_OPPONENT_COPY_LOWERINGS,
  // Valakut Exploration: "put them into their owner's graveyard, then ~ deals that much damage to each opponent" after "if there are cards exiled with ~".
  ...EXILED_WITH_LOWERINGS,
  ...FINALE_LOWERINGS,
  ...GIDEON_LOWERINGS,
  ...REVEAL_TOP_DUEL_LOWERINGS,
  ...REVEAL_PAY_LIFE_LOWERINGS,
  ...PLAYER_PUTS_GRAVEYARD_CARD_LOWERINGS,
  ...SEARCH_OPPONENT_LIBRARY_LOWERINGS,
  ...ELVEN_COUNCIL_REVEAL_LOWERINGS,
  ...REVEAL_TOP_CARD_LOWERINGS,
  ...REVEAL_LIBRARY_TOP_LOWERINGS,
  ...NIV_LOWERINGS,
  ...LIMIT_BREAK_G1_LOWERINGS,
  ...COUNTER_BLITZ_G_LOWERINGS,
  ...LEAVES_RETURN_THIS_CARD_LOWERINGS,
  ...COUNTER_GROUP_A_LOWERINGS,
  ...AVENGERS_STATICS_LOWERINGS,
  ...COUNTER_INTELLIGENCE_G2_LOWERINGS,
  ...COUNTER_INTELLIGENCE_G3_LOWERINGS,
  ...BERSERKER_LOWERINGS,
  ...OPEN_HOSTILITY_A_LOWERINGS,
  ...DIFFERENT_POWERS_LOWERINGS,
  ...VEHICLE_ANIMATE_LOWERINGS,
  ...QUANDRIX_LOWERINGS,
  ...BOTTOM_GRAVEYARD_LOWERINGS,
  ...TEN_MASTERS_LOWERINGS,
  ...ELVEN_COUNCIL_LOWERINGS,
  ...TOP1500_G6_LOWERINGS,
  // Quandrix Unlimited deck, group D2: reveal X cards or until X cards of a kind, the cards of the kind onto the battlefield tapped.
  ...QUANDRIX_D2_LOWERINGS,
  ...EXILE_UNTIL_CAST_LOWERINGS,
  RETURN_SHARING_TYPE_LOWERING,
  ...RETARGET_ROLL_LOWERINGS,
  ...RANDOM_NUMBER_MILL_CAST_LOWERINGS,
  CAST_HAND_OR_GRAVEYARD_FOR_LIFE,
  // Whispersteel Dagger: "you may cast a creature spell from that player's graveyard this turn, and you may spend mana as though it were mana of any color".
  MAY_CAST_SPELL_FROM_THAT_PLAYERS_GRAVEYARD,
  // Chainer, Nightmare Adept: "You may cast a creature spell from your graveyard this turn.".
  MAY_CAST_SPELL_FROM_YOUR_GRAVEYARD,
  RETURN_TARGETS_WITH_COUNTER_ARTIFACTS,
  ...MISC1_LOWERINGS,
  ...DAMAGE_BATCH_LOWERINGS,
  ...SUSPECT_LOWERINGS,
  ...MONARCH_LOWERINGS,
  ...PAY_COUNT_LOWERINGS,
  ...ADAPT_LOWERINGS,
  ...ABZAN_SPELLS_LOWERINGS,
  ...KEEPS_UP_TO_LOWERINGS,
  ...ATTACHED_CARDS_LOWERINGS,
  // Heavenly Blademaster, Bruna, Light of Alabaster: "any number of" Auras and Equipment attached to the permanent with the ability.
  ...ATTACH_ANY_NUMBER_LOWERINGS,
  // Estrid, the Masked: "then do the same for Aura cards".
  DO_THE_SAME_FOR,
  ...KEEP_DESTROY_REST_LOWERINGS,
  ...GAIN_KEYWORD_CHOICE_LOWERINGS,
  ...PARTY_LOWERINGS,
  ...NEXT_SPELL_LOWERINGS,
  ...PLANECHASE_LOWERINGS,
  ...CONVOKE_LOWERINGS,
  ...THEIR_NEXT_SPELL_LOWERINGS,
  ...SECRET_NUMBER_GUESS_LOWERINGS,
  ...KENRITH_LOWERINGS,
  ...JUDITH_MANA_LOWERINGS,
  ...PUT_MILLED_LOWERINGS,
  ...QUICK_DRAW_LOWERINGS,
  ...MISHRA_E2_LOWERINGS,
  ...EARTHBEND_LOWERINGS,
  ...REVEAL_COMPARE_LOWERINGS,
  ...KEFKA_LOWERINGS,
  ...F144_LOWERINGS,
  ...CAST_FREE_BOUNDED_LOWERINGS,
  ...GYCAST_LOWERINGS,
  ...DACK_LOWERINGS,
  ...CHOOSE_PER_OPPONENT_LOWERINGS,
  ...CONTROLLERS_MAY_EXILE_LOWERINGS,
  ...EXILE_GROUP_SEARCH_THAT_MANY_LOWERINGS,
  ...OATH_REVEAL_LOWERINGS,
  ...COUNTER_BLITZ_C_LOWERINGS,
  ...COUNTER_BLITZ_E_LOWERINGS,
  ...SEARCH_PUT_BOTH_LOWERINGS,
  ...SEARCH_BARGAIN_CAST_LOWERINGS,
  ...REPEAT_UNLESS_LOWERINGS,
  ...SEARCH_INSTEAD_EVIDENCE_LOWERINGS,
  ...SEARCH_KICKED_LOWERINGS,
  ...REVEAL_CHOSEN_TYPE_LOWERINGS,
  ...RETURNED_LAND_LOWERINGS,
  ...DEATH_TOLL_C_LOWERINGS,
  ...LEGENDS_LEGACY_LOWERINGS,
  // Hylda deck, group 3 (issue 42): "shuffle ~ and target creature ... into their owners' libraries".
  ...HYLDA_G3_LOWERINGS,
  ...PLAYER_PROTECTION_COLOR_LOWERINGS,
  ...FLASH_PERMISSION_LOWERINGS,
  ...PLAYER_MANA_ABILITY_LOWERINGS,
  // Lorehold Spirit deck, group 1 (issue 86): "exile one of them from your graveyard", "shuffle any number of target cards from your graveyard into your library" and "each creature deals damage to itself".
  ...JESKAI_FLASHBACK_LOWERINGS,
  ...LOREHOLD_G1_LOWERINGS,
  ...EXILE_COUNTERS_LOWERINGS,
  ...SUSPEND_GRANT_LOWERINGS,
  ...TIME_LOWERINGS,
  ...TIMEY_LOWERINGS,
  // Issue 279 (Rakdos Charm): "each creature deals 1 damage to its controller".
  ...CONTROLLER_DAMAGE_LOWERINGS,
  ...RANDOM_OPPONENT_LOWERINGS,
  ...WILDFIRE_DEVILS_LOWERINGS,
  ...OWNER_SHUFFLE_EXILE_LOWERINGS,
  ...FLORIAN_LOWERINGS,
  ...BECOMES_PERMANENTLY_LOWERINGS,
  ...REVEAL_TOP_MAY_PUT_LOWERINGS,
  ...DEFENDING_EXILES_LOWERINGS,
  ...OPPONENT_REVEALS_PUT_LOWERINGS,
  ...LANDING_PARTY_LOWERINGS,
  ...RETURN_THAT_MANY_LOWERINGS,
  ...COUNTERED_SOURCE_LOWERINGS,
  ...EXILE_OWNER_CAST_LOWERINGS,
  ...SHELL_GAME_LOWERINGS,
  ...REVEAL_UNTIL_SHUFFLE_LOWERINGS,
  ...STACK_SPELLS_D_LOWERINGS,
  ...EXCHANGE_HAND_LIBRARY_LOWERINGS,
  ...DAMAGE_COUNT_OF_PLAYER_LOWERINGS,
  ...DRAW_GAP_TO_MOST_LOWERINGS,
  ...REMOVE_ALL_OF_THEM_LOWERINGS,
  ...DISCARD_UNLESS_SACRIFICE_LOWERINGS,
  // Lorehold Spirit deck, group 2 (issue 86): "Choose target card exiled with ~. You may cast that card this turn without paying its mana cost. ..."
  ...LOREHOLD_G2_LOWERINGS,
  ...FOOD_D_LOWERINGS,
  ...AVENGERS_TRIGGERS_LOWERINGS,
  ...MIND_SEIZE_B_LOWERINGS,
  // Urianger Augurelt: "Look at the top card of your library. You may exile it face down." and "... you may play cards exiled with ~. Spells you cast this way cost {2} less to cast."
  ...ARCANUM_LOWERINGS,
  // Ethereal Valkyrie: "exile a card from your hand face down. It becomes foretold. Its foretell cost is its mana cost reduced by {2}."
  ...FORETELL_EFFECT_LOWERINGS,
  ...NIV_GROUP_3_C_LOWERINGS,
  ...PRIMORDIAL_LOWERINGS,
  ...REVIVAL_TRANCE_LOWERINGS,
  ...GRAVECAST_LOWERINGS,
  ...GRAVEYARD_CAST_LOWERINGS,
  ...AIRBEND_LOWERINGS,
  ...CANT_GAIN_LIFE_LOWERINGS,
  // Flare of Fortitude: "Until end of turn, your life total can't change".
  ...LIFE_TOTAL_LOCK_LOWERINGS,
  ...PLOTTED_LOWERINGS,
  ...ANIMATE_FOR_GOOD_LOWERINGS,
  // Hunting Wilds: "untap all Forests put onto the battlefield this way. They become 3/3 green creatures with haste that are still lands."
  ...UNTAP_SEARCHED_ANIMATE_LOWERINGS,
  ...HASHATON_G7_LOWERINGS,
  ...HASHATON_GROUP_4_LOWERINGS,
  ...BOLSTER_LOWERINGS,
  ...TEN_MOM_LOWERINGS,
  ...SHARE_KEYWORDS_LOWERINGS,
  // Symbiotic Swarm deck (issue 200, Majestic Myriarch): "~ gains flying until end of turn if you control a creature with flying. The same is true for ...".
  ...SELF_GAINS_KEYWORDS_LOWERINGS,
  ...KEYWORD_COUNTERS_GRAVEYARD_LOWERINGS,
  ...REVEAL_CHOOSE_KEYWORD_CARDS_LOWERINGS,
  ...REVEAL_PUT_FROM_AMONG_LOWERINGS,
  ...ASSIMILATE_LOWERINGS,
  ...COUNTER_KINDS_LOWERINGS,
  ...COUNTER_KIND_CHOICE_LOWERINGS,
  ...counterYourChoiceLowerings(ADD_COUNTERS),
  ...VAULT_112_LOWERINGS,
  ...MOVE_COUNTERS_ONTO_THAT_LOWERINGS,
  ...SAME_COUNTERS_LOWERINGS,
  ...TROYAN_G4_LOWERINGS,
  ...TRICKY_TERRAIN_MISC_LOWERINGS,
  ...POPULATE_LOWERINGS,
  LEARN,
  ...CLOAK_LOWERINGS,
  ...EACH_RETURNS_LOWERINGS,
  ...CHOOSE_A_PLAYER_LOWERINGS,
  DO_ALL_ABOVE,
  ...EACH_PLAYER_CHOOSES_EXILE_LOWERINGS,
  EACH_OPPONENT_CHOOSES_GAIN_CONTROL,
  ...BLIGHT_LOWERINGS,
  ...COPY_ONE_OF_THEM_LOWERINGS,
  // Sliver Swarm deck, group D (issue 133): Harsh Mercy.
  ...SLIVER_D_LOWERINGS,
  ...RETURN_ONE_OF_THEM_LOWERINGS,
  ...TURN_MANA_TRIGGER_LOWERINGS,
  // Issue 209: "choose a card name", "each player chooses a card name. Then each player reveals ...", "each player reveals ..., loses life equal to that card's mana value, ...".
  ...CARD_NAMES_LOWERINGS,
  // Mirkwood Trapper: "that player chooses an attacking creature".
  ...PLAYER_CHOOSES_ATTACKER_LOWERINGS,
  ...ADDITIONAL_LAND_LOWERINGS,
  ...DAMAGE_UNPREVENTABLE_LOWERINGS,
  ...DAMAGE_MULTIPLIER_LOWERINGS,
  ...SPELLS_CANT_BE_COUNTERED_THIS_TURN_LOWERINGS,
  ...DESTROY_COUNTERED_SOURCE_LOWERINGS,
  ...CHOOSE_ONE_OF_THEM_LOWERINGS,
  ...PUT_ALL_LINKED_EXILED_LOWERINGS,
  EXILE_INSTEAD_THIS_TURN_RETURN,
  PLAY_AND_CAST_FROM_GRAVEYARD,
  EXILE_YOUR_CARDS_THIS_TURN,
  CAST_FROM_ANY_GRAVEYARD_AND_EXILE,
  CAST_SPELLS_FROM_GRAVEYARD_THIS_TURN,
  EXILE_SELF_THEN_RETURN,
  DESTROY_ALL_OF_CHOSEN_KIND,
  RETURN_COMBAT_PARTNERS,
  ...ETERNAL_BARGAIN_B_LOWERINGS,
  ...ADD_MANA_COMBINATION_LOWERINGS,
  ...MAY_PLAY_THIS_WAY_FREE_LOWERINGS,
  ...EXILE_UNTIL_PUT_REST_BOTTOM_LOWERINGS,
  EXILE_UNTIL_COUNT_PUT,
  ...RAMP_LANDS_LOWERINGS,
  ...MARDU_SURGE_LOWERINGS,
  ...TOKEN_CONTROL_LOWERINGS,
  ...MOVE_COUNTERS_LOWERINGS,
  ...WHILE_COUNTER_PT_LOWERINGS,
  ...COUNTER_CHOICE_LOWERINGS,
  ...SEARCH_PAIR_LOWERINGS,
  ...ENCHANTED_PLAYER_LOWERINGS,
  ...BLOCK_LIMIT_LOWERINGS,
  ...RETURN_CONTROL_LOWERINGS,
  ...POWER_HUNGRY_LOWERINGS,
  ...PLANESWALKER_LOWERINGS,
  ...NATURE_BEAST_LOWERINGS,
  ...GUIDED_NATURE_LOWERINGS,
  ...THEN_MAY_RETURN_LOWERINGS,
  ...DESTINY_LOWERINGS,
  ...WIN_GAME_LOWERINGS,
  ...REVERSE_TURN_ORDER_LOWERINGS,
  ...MELD_LOWERINGS,
  GAIN_STATIC_ABILITY,
  BECOMES_FOR_GOOD,
  BECOMES_WHILE_COUNTER,
  BECOMES_LOSES_ALL,
  GIVE_POISON,
  DELAYED_TAP_ON_CONTROL_LOST,
  GAIN_CONTROL,
  GAIN_CONTROL_WHILE_COUNTER,
  ENTER_ATTACKING_THIS,
  EXCHANGE_CONTROL_OF_ALL,
];

const BY_VERB = new Map(EFFECT_LOWERINGS.map((l) => [l.head, l]));

/** Lowers one clause: the engine features first, then the node. */
export function lowerClause(clause: IrClause, ctx: LowerContext): LowerResult<Effects> {
  const lowering = BY_VERB.get(clause.verb);
  if (lowering === undefined) return failure(clause);
  const missing = missingFeatures(lowering.needs);
  if (missing.length > 0) return failure(clause, missing);
  // The engine has no "you may" or conditions on spell effects yet; a clause that carries one is
  // not lowered rather than half-run.
  if (clause.condition?.test.kind === 'objectMatches' && lowering.takesObjectTest === true) {
    // "Put a +1/+1 counter on it if it's a creature" (group 4 of the Vraska deck, CR 608.2c): the test is read when the instruction comes up.
    const blocked = missingFeatures(['effect:conditional']);
    if (blocked.length > 0) return failure(clause, blocked);
    const test = lowerCondition(clause.condition, false, ctx);
    if (!test.ok) return test;
    const { condition: _test, ...plain } = clause;
    const inner = lowering.lower(plain, ctx);
    if (!inner.ok) return inner;
    return {
      ok: true,
      value: inner.value.map(
        (effect): Effect => ({ kind: 'conditional', condition: test.value, effect }),
      ),
      rule: clause.rule,
    };
  }
  // Moon-Circuit Hacker (CR 400.7, 608.2c): "discard a card unless ~ entered this turn": the one instruction runs when the permanent did not enter this turn, checked as it comes up.
  // Phelia (CR 603.7, 608.2c): the counter folded after a delayed return is put only if the returned card entered under your control, read as the instruction comes up.
  if (
    clause.condition?.rule === 'condition.unless-this-entered-this-turn' ||
    clause.condition?.test.kind === 'movedEnteredUnderYourControl'
  ) {
    const blocked = missingFeatures(['effect:conditional']);
    if (blocked.length > 0) return failure(clause, blocked);
    const test = lowerCondition(clause.condition, false, ctx);
    if (!test.ok) return test;
    const { condition: _test, ...plain } = clause;
    const inner = lowering.lower(plain, ctx);
    if (!inner.ok) return inner;
    return {
      ok: true,
      value: inner.value.map(
        (effect): Effect => ({ kind: 'conditional', condition: test.value, effect }),
      ),
      rule: clause.rule,
    };
  }
  // Firespout (CR 601.2h): "3 damage to each creature without flying if {R} was spent to cast ~": the instruction runs when mana of the color was spent, read as it comes up.
  if (clause.condition?.test.kind === 'manaColorSpent') {
    const blocked = missingFeatures(['effect:conditional']);
    if (blocked.length > 0) return failure(clause, blocked);
    const test = lowerCondition(clause.condition, true, ctx);
    if (!test.ok) return test;
    const { condition: _test, ...plain } = clause;
    const inner = lowering.lower(plain, ctx);
    if (!inner.ok) return inner;
    return {
      ok: true,
      value: inner.value.map(
        (effect): Effect => ({ kind: 'conditional', condition: test.value, effect }),
      ),
      rule: clause.rule,
    };
  }
  if (clause.condition !== undefined) {
    const test = clause.condition.test.kind;
    // The IR's "if you control N or more ..." is the engine's `controlsAtLeast`.
    const kind =
      test === 'control'
        ? 'controlsAtLeast'
        : test === 'thatPlayerHasMost'
          ? 'triggerPlayerHasMost'
          : test === 'itHadNoCounters'
            ? 'sourceHasAnyCounter'
            : test === 'itEnteredUnderYourControl'
              ? 'objectMatches'
              : test === 'designation'
                ? 'playerHasDesignation'
                : test === 'opponentControls'
                  ? 'opponentControlsAtLeast'
                  : test === 'sameName'
                    ? 'sameNameAtLeast'
                    : test === 'attachedTo' ||
                        test === 'putThisWay' ||
                        test === 'exiledThisWay' ||
                        test === 'dealtDamageThisWay' ||
                        test === 'triggerSpellManaValue' ||
                        test === 'milledThisWay'
                      ? 'objectMatches'
                      : test === 'subjectGreaterPower'
                        ? 'subjectGreaterPt'
                        : test === 'counterPutOnSelf'
                          ? 'counterPutOnThisThisTurn'
                          : test === 'subjectPowerLessThanSelf'
                            ? 'subjectPowerLessThanThis'
                            : test === 'subjectSharesName'
                              ? 'subjectSharesNameWith'
                              : test === 'discardedThisWay' ||
                                  test === 'putCountersThisWay' ||
                                  test === 'returnedOwnNontokenThisWay' ||
                                  test === 'discardedSpellThisWay' ||
                                  test === 'destroyedThisWay' ||
                                  test === 'searchedThisWay' ||
                                  test === 'excessDamageThisWay' ||
                                  test === 'notDrewThisWay' ||
                                  test === 'noCountersRemovedThisWay'
                                ? 'thisWayAtLeast'
                                : test === 'discardedGreatestThisWay'
                                  ? 'youDiscardedGreatestThisWay'
                                  : test === 'otherAttachedToHost' ||
                                      test === 'attachedCount' ||
                                      test === 'xAtLeast' ||
                                      test === 'xExactly'
                                    ? 'amountIs'
                                    : test === 'attackersAtYou'
                                      ? 'attackersAtYouAtLeast'
                                      : test === 'attackedHasMoreLife'
                                        ? 'attackedHasMoreLifeThanOtherOpponent'
                                        : test === 'spellCouldTargetOtherOpponent'
                                          ? 'spellCouldTarget'
                                          : test === 'controlsThat'
                                            ? 'subjectControlledByYou'
                                            : test === 'thatPlayersTurn'
                                              ? 'triggerPlayerTurn'
                                              : test === 'thatPlayerAttackedYouLastTurn'
                                                ? 'triggerPlayerAttackedYouLastTurn'
                                                : test === 'thatPlayerControlsAtLeast'
                                                  ? 'triggerPlayerControlsAtLeast'
                                                  : test === 'altCostPaid' ||
                                                      test === 'madnessCostPaid' ||
                                                      test === 'prowlCostPaid'
                                                    ? 'castForAlternative'
                                                    : test;
    return failure(
      clause,
      kind === 'raw' ||
        kind === 'hadCounters' ||
        kind === 'declined' ||
        kind === 'notPutOntoBattlefield' ||
        kind === 'youDont' ||
        kind === 'youCant' ||
        kind === 'notDeclaredAttacker' ||
        kind === 'firstTimeBecameTapped' ||
        kind === 'sourceDealtDamageToIt' ||
        kind === 'youAreDefendingPlayer' ||
        kind === 'attackedIsMonarch' ||
        kind === 'damageDealtByType' ||
        kind === 'enteredFromGraveyard' ||
        kind === 'notPutWithThisAbility' ||
        kind === 'notCast' ||
        kind === 'wasAloneInCombat' ||
        kind === 'wasAttached' ||
        kind === 'discardedCardHasKeyword' ||
        kind === 'costContainsX' ||
        kind === 'sacrificedToActivate' ||
        kind === 'lifePaidToActivate' ||
        kind === 'loyaltyRemovedToActivate' ||
        kind === 'unlessReturn' ||
        kind === 'unlessDealsDamage' ||
        kind === 'diesThisWay' ||
        kind === 'noCardsInThatGraveyard' ||
        kind === 'thePlayerIs' ||
        kind === 'hasRadCounter' ||
        kind === 'cardsExiledWithSelf' ||
        kind === 'differentManaValuesExiledWithSelf' ||
        kind === 'loyaltyActivatedThisTurn' ||
        kind === 'coinFlipLost' ||
        kind === 'selfOnBattlefield' ||
        kind === 'controlsNamed' ||
        kind === 'castThisWay' ||
        kind === 'hostAttacking'
        ? []
        : kind === 'ownEarlyTurn'
          ? missingFeatures(['condition:ownTurnNumber'])
          : missingFeatures([`condition:${kind}`]),
    );
  }
  // Only the verbs that read `duration` take one ("until end of turn" on a tap or a destroy is
  // not something the engine would apply), and the engine runs only some durations.
  if (clause.duration !== undefined && lowering.takesDuration !== true) {
    // "until your next end step" is only the length of a permission to play exiled cards (stage P34), and so is "for as long as they remain exiled"
    // (stage P41): no other duration of the engine says them.
    const scope = clause.duration.scope;
    return failure(
      clause,
      scope === 'untilYourNextEndStep' ||
        scope === 'whileExiled' ||
        scope === 'untilYouExileAnotherWithSelf' ||
        scope === 'whileYouControlSelf' ||
        scope === 'whileSelfRemains' ||
        scope === 'whileSelfTapped' ||
        scope === 'whileYouControlSelfAndTapped'
        ? []
        : missingFeatures([`duration:${scope}`]),
    );
  }
  // A permission ("you may play that card") is no choice the engine asks about: the clause is read with or without the words.
  if (clause.optional && lowering.acceptsOptional !== true) return failure(clause);
  const times = clause.args.repeatFor;
  if (times === undefined) return lowering.lower(clause, ctx);
  // "For each Redhorn Pass vote, search ..." (issue 17, CR 608.2c, 701.38b): the instruction is done as many times as there are votes for the option, one after the other.
  const blocked = missingFeatures(['effect:repeat']);
  if (blocked.length > 0) return failure(clause, blocked);
  if (times.kind !== 'votesFor') return failure(clause);
  const count = lowerAmount(times, ctx, clause.rule);
  if (!count.ok) return count;
  const { repeatFor: _repeated, ...args } = clause.args;
  const once = lowering.lower({ ...clause, args }, ctx);
  if (!once.ok) return once;
  if (once.value.length !== 1) return failure(clause);
  const [effect] = once.value;
  if (effect === undefined) return failure(clause);
  return { ok: true, value: [{ kind: 'repeat', times: count.value, effect }], rule: clause.rule };
}
