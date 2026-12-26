/**
 * SYNTHETIC CARDS. NOT REAL MAGIC CARDS.
 *
 * Every card here is invented for engine tests that need a behavior no simple real card has.
 * Names start with "SYNTHETIC " so they can never be mistaken for, or collide with,
 * real data, and they are kept out of FIXTURE_CARDS. oracleId is null. Their text describes
 * what the AST does; it is not Oracle text. Never show these to a player as real cards.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';
import { SYNTHETIC_ABILITY_LIST } from './synthetic-abilities';
import { SYNTHETIC_ABILITY_COSTS_LIST } from './synthetic-ability-costs';
import { SYNTHETIC_ACTIVATES_ABILITY_LIST } from './synthetic-activates-ability';
import { SYNTHETIC_ADAMANTOISE_LIST } from './synthetic-adamantoise';
import { SYNTHETIC_ALL_TYPES_XX_LIST } from './synthetic-all-types-xx';
import { SYNTHETIC_ALT_COST_LIST } from './synthetic-alt-costs';
import { SYNTHETIC_AMOUNT_LIST } from './synthetic-amounts';
import { SYNTHETIC_ANGELS_SHAPES_LIST } from './synthetic-angels-shapes';
import { SYNTHETIC_ANGELS_STATICS_LIST } from './synthetic-angels-statics';
import { SYNTHETIC_ARCANE_ARTISAN_LIST } from './synthetic-arcane-artisan';
import { SYNTHETIC_ARCANE_WIZARDRY_D_LIST } from './synthetic-arcane-wizardry-d';
import { SYNTHETIC_ASCEND_LIST } from './synthetic-ascend';
import { SYNTHETIC_ASSIMILATE_LIST } from './synthetic-assimilate';
import { SYNTHETIC_ATTACHMENT_LIST } from './synthetic-attachments';
import { SYNTHETIC_ATTACK_BATCH_LIST } from './synthetic-attack-batch';
import { SYNTHETIC_ATTACK_LIMIT_LIST } from './synthetic-attack-limits';
import { SYNTHETIC_ATTACK_MAGNET_LIST } from './synthetic-attack-magnet';
import { SYNTHETIC_AVENGERS_TRIGGERS_LIST } from './synthetic-avengers-triggers';
import { SYNTHETIC_BARD_MISC_LIST } from './synthetic-bard-misc';
import { SYNTHETIC_BATCH_LIST } from './synthetic-batch';
import { SYNTHETIC_BETRAYER_LIST } from './synthetic-betrayer';
import { SYNTHETIC_BIG_DISCOUNT_LIST } from './synthetic-big-discount';
import { SYNTHETIC_BITE_EXCESS_LIST } from './synthetic-bite-excess';
import { SYNTHETIC_BLIGHT_CURSE_LIST } from './synthetic-blight-curse';
import { SYNTHETIC_BLITZ_GRANT_LIST } from './synthetic-blitz-grant';
import { SYNTHETIC_BLOCK_POWER_LIST } from './synthetic-block-power';
import { SYNTHETIC_BOOK_EXALTED_LIST } from './synthetic-book-exalted';
import { SYNTHETIC_BRAIDS_LIST } from './synthetic-braids';
import { SYNTHETIC_BRAIN_COUNTERS_LIST } from './synthetic-brain-counters';
import { SYNTHETIC_BRUNA_SEARCH_LIST } from './synthetic-bruna-search';
import { SYNTHETIC_BUCKLE_UP_LIST } from './synthetic-buckle-up';
import { SYNTHETIC_CANT_SACRIFICE_LIST } from './synthetic-cant-sacrifice';
import { SYNTHETIC_CAST_CHOSEN_TYPE_LIST } from './synthetic-cast-chosen-type';
import { SYNTHETIC_CAST_ELSEWHERE_LIST } from './synthetic-cast-elsewhere';
import { SYNTHETIC_CAST_LIMIT_LIST } from './synthetic-cast-limit';
import { SYNTHETIC_CAST_ONCE_LIST } from './synthetic-cast-once';
import { SYNTHETIC_CASTING_TARGETS_LIST } from './synthetic-casting-targets';
import { SYNTHETIC_CATS_DOGS_G3_LIST } from './synthetic-cats-dogs-g3';
import { SYNTHETIC_CATS_DOGS_G5_LIST } from './synthetic-cats-dogs-g5';
import { SYNTHETIC_CHOOSE_ONE_LIST } from './synthetic-choose-one';
import { SYNTHETIC_CHOSEN_LIST } from './synthetic-chosen';
import { SYNTHETIC_CHOSEN_REVEAL_LIST } from './synthetic-chosen-reveal';
import { SYNTHETIC_CHOSEN_SUBJECT_LIST } from './synthetic-chosen-subject';
import { SYNTHETIC_CHOSEN_WALKER_LIST } from './synthetic-chosen-walker';
import { SYNTHETIC_COIN_LIST } from './synthetic-coin';
import { SYNTHETIC_COLOR_AMONG_MANA_LIST } from './synthetic-color-among-mana';
import { SYNTHETIC_COMBAT_LIST } from './synthetic-combat';
import { SYNTHETIC_COMMANDER_TRIGGER_LIST } from './synthetic-commander-triggers';
import { SYNTHETIC_COMMANDER_LIST } from './synthetic-commanders';
import { SYNTHETIC_CONTROL_LIST } from './synthetic-control';
import { SYNTHETIC_COPY_LIST } from './synthetic-copies';
import { SYNTHETIC_COPY_ABILITY_LIST } from './synthetic-copy-ability';
import { SYNTHETIC_COST_LIST } from './synthetic-costs';
import { SYNTHETIC_COUNCIL_LIST } from './synthetic-council';
import { SYNTHETIC_COUNTER_DOUBLING_LIST } from './synthetic-counter-doubling';
import { SYNTHETIC_COUNTERS_PLUS_LIST } from './synthetic-counters-plus';
import { SYNTHETIC_CROSS_ZONE_LIST } from './synthetic-cross-zone';
import { SYNTHETIC_CRUCIBLE_G4_LIST } from './synthetic-crucible-g4';
import { SYNTHETIC_CURSE_LIST } from './synthetic-curse';
import { SYNTHETIC_CYBERMAN_LIST } from './synthetic-cyberman';
import { SYNTHETIC_CYCLES_CARD_LIST } from './synthetic-cycles-card';
import { SYNTHETIC_D1_LIST } from './synthetic-d1';
import { SYNTHETIC_DAMAGE_BONUS_LIST } from './synthetic-damage-bonus';
import { SYNTHETIC_DAMAGE_ORDER_LIST } from './synthetic-damage-order';
import { SYNTHETIC_DANITHA_G1A_LIST } from './synthetic-danitha-g1a';
import { SYNTHETIC_DANITHA_G1B_LIST } from './synthetic-danitha-g1b';
import { SYNTHETIC_DANITHA_G2_LIST } from './synthetic-danitha-g2';
import { SYNTHETIC_DANITHA_G3_LIST } from './synthetic-danitha-g3';
import { SYNTHETIC_DANITHA_G4_LIST } from './synthetic-danitha-g4';
import { SYNTHETIC_DANITHA_G5_LIST } from './synthetic-danitha-g5';
import { SYNTHETIC_DANITHA_G6_LIST } from './synthetic-danitha-g6';
import { SYNTHETIC_DANITHA_G7_LIST } from './synthetic-danitha-g7';
import { SYNTHETIC_DAWNBREAK_LIST } from './synthetic-dawnbreak';
import { SYNTHETIC_DAYNIGHT_LIST } from './synthetic-daynight';
import { SYNTHETIC_DELAYED_RETURN_LIST } from './synthetic-delayed-return';
import { SYNTHETIC_DESTROY_PER_OPPONENT_LIST } from './synthetic-destroy-per-opponent';
import { SYNTHETIC_DEVOTION_BONUS_LIST } from './synthetic-devotion-bonus';
import { SYNTHETIC_DEVOTION_MANA_LIST } from './synthetic-devotion-mana';
import { SYNTHETIC_DICE_LIST } from './synthetic-dice';
import { SYNTHETIC_DIES_RETURN_LIST } from './synthetic-dies-return';
import { SYNTHETIC_DISCARDED_THIS_TURN_LIST } from './synthetic-discarded-this-turn';
import { SYNTHETIC_DISGUISE_LIST } from './synthetic-disguise';
import { SYNTHETIC_DIVIDE_LIST } from './synthetic-divide';
import { SYNTHETIC_DIVIDE_ABILITIES_LIST } from './synthetic-divide-abilities';
import { SYNTHETIC_DOD_STATICS_LIST } from './synthetic-dod-statics';
import { SYNTHETIC_DOUBLING_LIST } from './synthetic-doubling';
import { SYNTHETIC_DRAGONS_LIST } from './synthetic-dragons';
import { SYNTHETIC_DRAW_REVEAL_LIST } from './synthetic-draw-reveal';
import { SYNTHETIC_EACH_TYPE_LIST } from './synthetic-each-type';
import { SYNTHETIC_EDHREC_LIST } from './synthetic-edhrec';
import { SYNTHETIC_ELDRAZI_COUNTERS_LIST } from './synthetic-eldrazi-counters';
import { SYNTHETIC_EMBALM_LIST } from './synthetic-embalm';
import { SYNTHETIC_ENCHANTED_LAND_MANA_LIST } from './synthetic-enchanted-land-mana';
import { SYNTHETIC_ENERGY_LIST } from './synthetic-energy';
import { SYNTHETIC_ENTERS_BECOME_LIST } from './synthetic-enters-become';
import { SYNTHETIC_ENTERS_GROUP_LIST } from './synthetic-enters-group';
import { SYNTHETIC_ENTWINE_LIST } from './synthetic-entwine';
import { SYNTHETIC_ESCALATE_LIST } from './synthetic-escalate';
import { SYNTHETIC_ETERNAL_MIGHT_LIST } from './synthetic-eternal-might';
import { SYNTHETIC_EVASION_LIMITS_LIST } from './synthetic-evasion-limits';
import { SYNTHETIC_EVOKE_GRANT_LIST } from './synthetic-evoke-grant';
import { SYNTHETIC_EXERT_LIST } from './synthetic-exert';
import { SYNTHETIC_EXILE_MANA_LIST } from './synthetic-exile-mana';
import { SYNTHETIC_EXPEND_LIST } from './synthetic-expend';
import { SYNTHETIC_EXPERIENCE_LIST } from './synthetic-experience';
import { SYNTHETIC_EXTRA_TURNS_LIST } from './synthetic-extra-turns';
import { SYNTHETIC_FAE_DOMINION_LIST } from './synthetic-fae-dominion';
import { SYNTHETIC_FEATHER_G1_LIST } from './synthetic-feather-g1';
import { SYNTHETIC_FEATHER_G2_LIST } from './synthetic-feather-g2';
import { SYNTHETIC_FEATHER_G3_LIST } from './synthetic-feather-g3';
import { SYNTHETIC_FELIX_LIST } from './synthetic-felix';
import { SYNTHETIC_FETCH_GRANTS_LIST } from './synthetic-fetch-grants';
import { SYNTHETIC_FIGHT_LIST } from './synthetic-fight';
import { SYNTHETIC_FOLLOWUP_LIST } from './synthetic-followups';
import { SYNTHETIC_FORETELL_EFFECTS_LIST } from './synthetic-foretell-effects';
import { SYNTHETIC_FORGED_IN_STONE_LIST } from './synthetic-forged-in-stone';
import { SYNTHETIC_FORTIFICATION_LIST } from './synthetic-fortification';
import { SYNTHETIC_FREE_CAST_LIST } from './synthetic-free-cast';
import { SYNTHETIC_FROG_ZONES_LIST } from './synthetic-frog-zones';
import { SYNTHETIC_G8_LIST } from './synthetic-g8';
import { SYNTHETIC_GALADRIEL_G1_LIST } from './synthetic-galadriel-g1';
import { SYNTHETIC_GALADRIEL_G2_LIST } from './synthetic-galadriel-g2';
import { SYNTHETIC_GALADRIEL_G3_LIST } from './synthetic-galadriel-g3';
import { SYNTHETIC_GIFT_LIST } from './synthetic-gift';
import { SYNTHETIC_GISA_G1_LIST } from './synthetic-gisa-g1';
import { SYNTHETIC_GISA_G2_LIST } from './synthetic-gisa-g2';
import { SYNTHETIC_GISA_G3_LIST } from './synthetic-gisa-g3';
import { SYNTHETIC_GISA_G4_LIST } from './synthetic-gisa-g4';
import { SYNTHETIC_GISA_G5_LIST } from './synthetic-gisa-g5';
import { SYNTHETIC_GRAFT_LIST } from './synthetic-graft';
import { SYNTHETIC_GRANTED_STATICS_LIST } from './synthetic-granted-statics';
import { SYNTHETIC_GRAVEYARD_LIST } from './synthetic-graveyard';
import { SYNTHETIC_GRAVEYARD_COPY_LIST } from './synthetic-graveyard-copy';
import { SYNTHETIC_GRAVEYARD_X_COPY_LIST } from './synthetic-graveyard-x-copy';
import { SYNTHETIC_GREATEST_LIST } from './synthetic-greatest';
import { SYNTHETIC_HALDAN_LIST } from './synthetic-haldan';
import { SYNTHETIC_HAPPILY_EVER_AFTER_LIST } from './synthetic-happily-ever-after';
import { SYNTHETIC_HASHATON_G1_LIST } from './synthetic-hashaton-g1';
import { SYNTHETIC_HASHATON_G2_LIST } from './synthetic-hashaton-g2';
import { SYNTHETIC_HASHATON_G3_LIST } from './synthetic-hashaton-g3';
import { SYNTHETIC_HASHATON_G5_LIST } from './synthetic-hashaton-g5';
import { SYNTHETIC_HASHATON_G6_LIST } from './synthetic-hashaton-g6';
import { SYNTHETIC_HASHATON_G7_LIST } from './synthetic-hashaton-g7';
import { SYNTHETIC_HASHATON_G8_LIST } from './synthetic-hashaton-g8';
import { SYNTHETIC_HASHATON_G9_LIST } from './synthetic-hashaton-g9';
import { SYNTHETIC_HASHATON_G10_LIST } from './synthetic-hashaton-g10';
import { SYNTHETIC_HASHATON_GROUP_4_LIST } from './synthetic-hashaton-group-4';
import { SYNTHETIC_HATE_MIRAGE_LIST } from './synthetic-hate-mirage';
import { SYNTHETIC_HEAVENLY_B_LIST } from './synthetic-heavenly-b';
import { SYNTHETIC_HOFRI_LIST } from './synthetic-hofri';
import { SYNTHETIC_HOSTS_MISC_LIST } from './synthetic-hosts-misc';
import { SYNTHETIC_HULK_SEARCH_LIST } from './synthetic-hulk-search';
import { SYNTHETIC_HYLDA_G1_LIST } from './synthetic-hylda-g1';
import { SYNTHETIC_HYLDA_G2_LIST } from './synthetic-hylda-g2';
import { SYNTHETIC_HYLDA_G3_LIST } from './synthetic-hylda-g3';
import { SYNTHETIC_INITIATIVE_LIST } from './synthetic-initiative';
import { SYNTHETIC_JESKAI_FLASHBACK_LIST } from './synthetic-jeskai-flashback';
import { SYNTHETIC_JOIN_FORCES_LIST } from './synthetic-join-forces';
import { SYNTHETIC_JUMP_START_LIST } from './synthetic-jump-start';
import { SYNTHETIC_KEYWORD_BATCH_LIST } from './synthetic-keyword-batch';
import { SYNTHETIC_KEYWORD_LIST } from './synthetic-keywords';
import { SYNTHETIC_KEYWORD2_LIST } from './synthetic-keywords-2';
import { SYNTHETIC_KICK_TARGETS_LIST } from './synthetic-kick-targets';
import { SYNTHETIC_KICKER_LIST } from './synthetic-kicker';
import { SYNTHETIC_KORVOLD_KEYWORDS_LIST } from './synthetic-korvold-keywords';
import { SYNTHETIC_KORVOLD_SINGLES_LIST } from './synthetic-korvold-singles';
import { SYNTHETIC_KORVOLD_TRIGGERS_LIST } from './synthetic-korvold-triggers';
import { SYNTHETIC_LATER_LIST } from './synthetic-later';
import { SYNTHETIC_LAYER_LIST } from './synthetic-layers';
import { SYNTHETIC_LAYOUT_LIST } from './synthetic-layouts';
import { SYNTHETIC_LEVELER_LIST } from './synthetic-leveler';
import { SYNTHETIC_LIBRARY_LIST } from './synthetic-library';
import { SYNTHETIC_LIBRARY_ARTIFACTS_LIST } from './synthetic-library-artifacts';
import { SYNTHETIC_LIBRARY_DRAW_LIST } from './synthetic-library-draw';
import { SYNTHETIC_LIBRARY_SCRAMBLE_LIST } from './synthetic-library-scramble';
import { SYNTHETIC_LIFE_COST_LIST } from './synthetic-life-cost';
import { SYNTHETIC_LIFE_FOR_MANA_LIST } from './synthetic-life-for-mana';
import { SYNTHETIC_LIFE_GAIN_LIST } from './synthetic-life-gain';
import { SYNTHETIC_LIFE_LOST_GROUP_LIST } from './synthetic-life-lost-group';
import { SYNTHETIC_LIVING_LIST } from './synthetic-living';
import { SYNTHETIC_LIVING_DEATH_LIST } from './synthetic-living-death';
import { SYNTHETIC_LOOK_PAY_LIFE_LIST } from './synthetic-look-pay-life';
import { SYNTHETIC_LORE_EXILE_LIST } from './synthetic-lore-exile';
import { SYNTHETIC_LOREHOLD_G1_LIST } from './synthetic-lorehold-g1';
import { SYNTHETIC_LOREHOLD_G2_LIST } from './synthetic-lorehold-g2';
import { SYNTHETIC_LOREHOLD_G3_LIST } from './synthetic-lorehold-g3';
import { SYNTHETIC_LOSE_GAME_LIST } from './synthetic-lose-game';
import { SYNTHETIC_LOSE_REPLACEMENT_LIST, SYNTHETIC_PILE_LIST } from './synthetic-lose-replacement';
import { SYNTHETIC_MANA_LIST } from './synthetic-mana';
import { SYNTHETIC_MANA_COST_KEYWORD_GRANT_LIST } from './synthetic-mana-cost-keyword-grant';
import { SYNTHETIC_MANA_GROUP_F_LIST } from './synthetic-mana-group-f';
import { SYNTHETIC_MANA_INSTEAD_LIST } from './synthetic-mana-instead';
import { SYNTHETIC_MANA_LEGENDARY_LIST } from './synthetic-mana-legendary';
import { SYNTHETIC_MANA_LIFE_IF_LIST } from './synthetic-mana-life-if';
import { SYNTHETIC_MANA_NOT_GENERIC_LIST } from './synthetic-mana-not-generic';
import { SYNTHETIC_MANA_PLUS_LIST } from './synthetic-mana-plus';
import { SYNTHETIC_MANA_RESTRICTED_LIST } from './synthetic-mana-restricted';
import { SYNTHETIC_MANA_SPENT_LIST } from './synthetic-mana-spent';
import { SYNTHETIC_MANA_TRIGGERS_LIST } from './synthetic-mana-triggers';
import { SYNTHETIC_MANA_TURN_UP_LIST } from './synthetic-mana-turn-up';
import { SYNTHETIC_MANIFEST_LIST } from './synthetic-manifest';
import { SYNTHETIC_MANIFEST_B_LIST } from './synthetic-manifest-b';
import { SYNTHETIC_MANIFEST_PILE_LIST } from './synthetic-manifest-pile';
import { SYNTHETIC_MASS_LIST } from './synthetic-mass';
import { SYNTHETIC_MEGAMORPH_LIST } from './synthetic-megamorph';
import { SYNTHETIC_MELD_LIST } from './synthetic-meld';
import { SYNTHETIC_MIRACLE_LIST } from './synthetic-miracle';
import { SYNTHETIC_MODAL_LIST } from './synthetic-modal';
import { SYNTHETIC_MORPH_LIST } from './synthetic-morph';
import { SYNTHETIC_MORPH_SACRIFICE_LIST } from './synthetic-morph-sacrifice';
import { SYNTHETIC_MORPH_X_LIST } from './synthetic-morph-x';
import { SYNTHETIC_MUTATE_LIST } from './synthetic-mutate';
import { SYNTHETIC_NIV_DRAW_LIST } from './synthetic-niv-draw';
import { SYNTHETIC_NIV_GROUP_2B_B_LIST } from './synthetic-niv-group-2b-b';
import { SYNTHETIC_NIV_GROUP_3_A_LIST } from './synthetic-niv-group-3-a';
import { SYNTHETIC_NIV_GROUP_3_B_LIST } from './synthetic-niv-group-3-b';
import { SYNTHETIC_NIV_GROUP_3_C_LIST } from './synthetic-niv-group-3-c';
import { SYNTHETIC_NIV_PRIMITIVES_LIST } from './synthetic-niv-primitives';
import { SYNTHETIC_PARSER_SHAPES_LIST } from './synthetic-parser-shapes';
import { SYNTHETIC_PARTY_LIST } from './synthetic-party';
import { SYNTHETIC_PEACE_OFFERING_FISHER_LIST } from './synthetic-peace-offering-fisher';
import { SYNTHETIC_PERFORMER_LIST } from './synthetic-performer';
import { SYNTHETIC_PILES_LIST } from './synthetic-piles';
import { SYNTHETIC_PLANESWALKER_LIST } from './synthetic-planeswalkers';
import { SYNTHETIC_PLATE_LIST } from './synthetic-plate';
import { SYNTHETIC_PLAY_RULE_LIST } from './synthetic-play-rules';
import { SYNTHETIC_PLAYER_EFFECT_LIST } from './synthetic-player-effects';
import { SYNTHETIC_PLAYER_MORE_LIST } from './synthetic-player-more';
import { SYNTHETIC_POLYMORPH_LIST } from './synthetic-polymorph';
import { SYNTHETIC_POPULATE_LIST } from './synthetic-populate';
import { SYNTHETIC_POWER_ABOVE_TARGET_LIST } from './synthetic-power-above-target';
import { SYNTHETIC_PREVENTION_LIST } from './synthetic-prevention';
import { SYNTHETIC_PREVENTION_BY_LIST } from './synthetic-prevention-by';
import { SYNTHETIC_PRIDE_WALKER_LIST } from './synthetic-pride-walker';
import { SYNTHETIC_PRIMORDIAL_LIST } from './synthetic-primordial';
import { SYNTHETIC_PRISMARI_G1_LIST } from './synthetic-prismari-g1';
import { SYNTHETIC_PRISMARI_G2_LIST } from './synthetic-prismari-g2';
import { SYNTHETIC_PRISMARI_G3_LIST } from './synthetic-prismari-g3';
import { SYNTHETIC_PT_LIST } from './synthetic-pt';
import { SYNTHETIC_QUEST_RECALLER_LIST } from './synthetic-quest-recaller';
import { SYNTHETIC_QUICK_DRAW_LIST } from './synthetic-quick-draw';
import { SYNTHETIC_RAD_LIST } from './synthetic-rad';
import { SYNTHETIC_RANDOM_MODE_LIST } from './synthetic-random-mode';
import { SYNTHETIC_RANDOM_SPLIT_LIST } from './synthetic-random-split';
import { SYNTHETIC_RECURSION_LIST } from './synthetic-recursion';
import { SYNTHETIC_REFERENCE_LIST } from './synthetic-references';
import { SYNTHETIC_REMOVE_COUNTERS_MANA_LIST } from './synthetic-remove-counters-mana';
import { SYNTHETIC_REPEATABLE_LIST } from './synthetic-repeatable';
import { SYNTHETIC_RESELECT_LIST } from './synthetic-reselect';
import { SYNTHETIC_RESTRICTION_LIST } from './synthetic-restrictions';
import { SYNTHETIC_RETURN_CONTROL_LIST } from './synthetic-return-control';
import { SYNTHETIC_RETURN_UNLESS_DRAW_LIST } from './synthetic-return-unless-draw';
import { SYNTHETIC_REVEAL_LIST } from './synthetic-reveal';
import { SYNTHETIC_REVEAL_ANY_LIST } from './synthetic-reveal-any';
import { SYNTHETIC_REVEAL_DUEL_LIST } from './synthetic-reveal-duel';
import { SYNTHETIC_REVEAL_PAY_LIFE_LIST } from './synthetic-reveal-pay-life';
import { SYNTHETIC_REVERSE_TURN_ORDER_LIST } from './synthetic-reverse-turn-order';
import { SYNTHETIC_RING_LIST } from './synthetic-ring';
import { SYNTHETIC_ROOM_LIST } from './synthetic-rooms';
import { SYNTHETIC_ROUT_LIST } from './synthetic-rout';
import { SYNTHETIC_SACRIFICE_COST_COUNT_LIST } from './synthetic-sacrifice-cost-count';
import { SYNTHETIC_SACRIFICE_MANA_LIST } from './synthetic-sacrifice-mana';
import { SYNTHETIC_SACRIFICE_PLAYS_LIST } from './synthetic-sacrifice-plays';
import { SYNTHETIC_SAGA_LIST } from './synthetic-sagas';
import { SYNTHETIC_SAME_CONTROLLER_LIST } from './synthetic-same-controller';
import { SYNTHETIC_SEARCH_LIST } from './synthetic-search';
import { SYNTHETIC_SEARCH_CAST_LIST } from './synthetic-search-cast';
import { SYNTHETIC_SEARCH_ZONES_LIST } from './synthetic-search-zones';
import { SYNTHETIC_SECOND_SUN_LIST } from './synthetic-second-sun';
import { SYNTHETIC_SECRET_PLAYER_LIST } from './synthetic-secret-player';
import { SYNTHETIC_SHARE_SPOILS_LIST } from './synthetic-share-spoils';
import { SYNTHETIC_SHARES_COLOR_LIST } from './synthetic-shares-color';
import { SYNTHETIC_SKIP_TURNS_LIST } from './synthetic-skip-turns';
import { SYNTHETIC_SLIVER_B_LIST } from './synthetic-sliver-b';
import { SYNTHETIC_SLIVER_C_LIST } from './synthetic-sliver-c';
import { SYNTHETIC_SNOW_LIST } from './synthetic-snow';
import { SYNTHETIC_SOULBOND_LIST } from './synthetic-soulbond';
import { SYNTHETIC_SOURCE_DAMAGE_LIST } from './synthetic-source-damage';
import { SYNTHETIC_SPELL_GAINS_LIST } from './synthetic-spell-gains';
import { SYNTHETIC_SPLICE_LIST } from './synthetic-splice';
import { SYNTHETIC_SQUIRREL_G1_LIST } from './synthetic-squirrel-g1';
import { SYNTHETIC_STALWART_B_LIST } from './synthetic-stalwart-b';
import { SYNTHETIC_STASH_LIST } from './synthetic-stash';
import { SYNTHETIC_STATICS_ARTIFACTS_LIST } from './synthetic-statics-artifacts';
import { SYNTHETIC_STATION_LIST } from './synthetic-station';
import { SYNTHETIC_STUN_LIST } from './synthetic-stun';
import { SYNTHETIC_SUBJECT_LIST } from './synthetic-subjects';
import { SYNTHETIC_TAP_ALT_LIST } from './synthetic-tap-alt';
import { SYNTHETIC_TAP_CHOICE_LIST } from './synthetic-tap-choice';
import { SYNTHETIC_TAP_COST_LIST } from './synthetic-tap-cost';
import { SYNTHETIC_TAP_X_LIST } from './synthetic-tap-x';
import { SYNTHETIC_TARGETING_LIST } from './synthetic-targeting';
import { SYNTHETIC_TIME_TRAVEL_LIST } from './synthetic-time-travel';
import { SYNTHETIC_TOKEN_FIRST_LIST } from './synthetic-token-first';
import { SYNTHETIC_TRIGGER_TARGET_LIST } from './synthetic-trigger-targets';
import { SYNTHETIC_TRIGGER_LIST } from './synthetic-triggers';
import { SYNTHETIC_TRIGGER_MORE_LIST } from './synthetic-triggers-more';
import { SYNTHETIC_TROYAN_G4_LIST } from './synthetic-troyan-g4';
import { SYNTHETIC_TURN_COUNT_PLAYERS_LIST } from './synthetic-turn-count-players';
import { SYNTHETIC_TURN_UP_LIST } from './synthetic-turn-up';
import { SYNTHETIC_TURN_UP_MORE_LIST } from './synthetic-turn-up-more';
import { SYNTHETIC_TURN_UP_TIDE_LIST } from './synthetic-turn-up-tide';
import { SYNTHETIC_TURNLOG_LIST } from './synthetic-turnlog';
import { SYNTHETIC_UNATTACH_COST_LIST } from './synthetic-unattach-cost';
import { SYNTHETIC_UNBLOCKED_LIST } from './synthetic-unblocked';
import { SYNTHETIC_UNBOUND_I_LIST } from './synthetic-unbound-i';
import { SYNTHETIC_UNDEAD_UNLEASHED_D_LIST } from './synthetic-undead-unleashed-d';
import { SYNTHETIC_UNDEAD_UNLEASHED_E_LIST } from './synthetic-undead-unleashed-e';
import { SYNTHETIC_UNDEAD_UNLEASHED_F_LIST } from './synthetic-undead-unleashed-f';
import { SYNTHETIC_UNLEASH_LIST } from './synthetic-unleash';
import { SYNTHETIC_UNLESS_EACH_LIST } from './synthetic-unless-each';
import { SYNTHETIC_UNTIL_LEAVES_LIST } from './synthetic-until-leaves';
import { SYNTHETIC_UPGRADES_SORCERIES_LIST } from './synthetic-upgrades-sorceries';
import { SYNTHETIC_UPKEEP_LIST } from './synthetic-upkeep';
import { SYNTHETIC_URZA_LANDS_LIST } from './synthetic-urza-lands';
import { SYNTHETIC_VEHICLE_LIST } from './synthetic-vehicles';
import { SYNTHETIC_VILLAINOUS_LIST } from './synthetic-villainous';
import { SYNTHETIC_VOTE_LIST } from './synthetic-vote';
import { SYNTHETIC_VRASKA_LIST } from './synthetic-vraska';
import { SYNTHETIC_WARD_LIST } from './synthetic-ward';
import { SYNTHETIC_WILDFIRE_DEVILS_LIST } from './synthetic-wildfire-devils';
import { SYNTHETIC_X_LIST } from './synthetic-x';
import { SYNTHETIC_YAROK_LIST } from './synthetic-yarok';

export const SYNTHETIC_PREFIX = 'SYNTHETIC ';

const CREATURE_TARGET = {
  what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
} as const;

const SYNTHETIC_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Draw Three Gain Five',
    manaCost: ['2', 'U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Draw three cards, then you gain 5 life.',
    spell: {
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'draw', player: { kind: 'you' }, count: 3 },
          { kind: 'gainLife', player: { kind: 'you' }, amount: 5 },
        ],
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Bolt Two',
    manaCost: ['R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'Deals 2 damage to each opponent, then you gain 2 life.',
    spell: {
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'dealDamage', amount: 2, to: { kind: 'eachOpponent' } },
          { kind: 'gainLife', player: { kind: 'you' }, amount: 2 },
        ],
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Opponent Discards Two',
    manaCost: ['1', 'B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'Target opponent discards two cards.',
    spell: {
      targets: [{ id: 't1', what: { kind: 'player', filter: 'opponent' } }],
      effect: { kind: 'discard', player: { kind: 'target', id: 't1' }, count: 2 },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Wrath',
    manaCost: ['2', 'W', 'W'],
    types: ['sorcery'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'Destroy all creatures.',
    spell: {
      effect: {
        kind: 'destroy',
        objects: { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } },
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC X Draw',
    manaCost: ['X', 'U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Draw X cards.',
    spell: { x: true, effect: { kind: 'draw', player: { kind: 'you' }, count: { kind: 'x' } } },
  }),
  singleFace({
    name: 'SYNTHETIC Modal Choice',
    manaCost: ['1', 'R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'Choose one: deals 3 damage to any target; or you gain 3 life.',
    spell: {
      chooseModes: { min: 1, max: 1 },
      modes: [
        {
          text: 'Deals 3 damage to any target.',
          targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
          effect: { kind: 'dealDamage', amount: 3, to: { kind: 'target', id: 't1' } },
        },
        {
          text: 'You gain 3 life.',
          effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
        },
      ],
    },
  }),
  singleFace({
    name: 'SYNTHETIC Pinger',
    manaCost: ['1', 'R'],
    types: ['creature'],
    subtypes: ['Construct'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 1,
    toughness: 1,
    oracleText: '{T}: Deals 1 damage to any target.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
        effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Flying Lifelinker',
    manaCost: ['1', 'W'],
    types: ['creature'],
    subtypes: ['Construct'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 1,
    toughness: 2,
    oracleText: 'Flying, lifelink',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'flying' } },
      { kind: 'keyword', keyword: { kind: 'lifelink' } },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Welcome Gain Three',
    manaCost: ['1', 'G'],
    types: ['creature'],
    subtypes: ['Construct'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 2,
    toughness: 2,
    oracleText: 'When this creature enters, you gain 3 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Tapped Land',
    manaCost: null,
    types: ['land'],
    colors: [],
    colorIdentity: ['G'],
    oracleText: 'This land enters tapped. {T}: Add {G}.',
    abilities: [
      { kind: 'replacement', replacement: { kind: 'entersTapped' } },
      { kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['G'] } },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Shrink',
    manaCost: ['B'],
    types: ['instant'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'Target creature gets -2/-2 until end of turn.',
    spell: {
      targets: [{ id: 't1', ...CREATURE_TARGET }],
      effect: {
        kind: 'modifyPt',
        objects: { kind: 'target', id: 't1' },
        power: -2,
        toughness: -2,
        duration: 'untilEndOfTurn',
      },
    },
  }),
];

/** Every SYNTHETIC card of every fixture list, in registration order (a list may appear twice; a name may not belong to two different cards). */
export const SYNTHETIC_ALL_LIST: readonly CardDefinition[] = [
  ...SYNTHETIC_LIST,
  ...SYNTHETIC_RECURSION_LIST,
  ...SYNTHETIC_GIFT_LIST,
  ...SYNTHETIC_GRAVEYARD_LIST,
  ...SYNTHETIC_COMBAT_LIST,
  ...SYNTHETIC_MANA_LIST,
  ...SYNTHETIC_TRIGGER_LIST,
  ...SYNTHETIC_TRIGGER_TARGET_LIST,
  ...SYNTHETIC_ABILITY_LIST,
  ...SYNTHETIC_TARGETING_LIST,
  ...SYNTHETIC_SEARCH_LIST,
  ...SYNTHETIC_ATTACHMENT_LIST,
  ...SYNTHETIC_KICKER_LIST,
  ...SYNTHETIC_LAYER_LIST,
  ...SYNTHETIC_WARD_LIST,
  ...SYNTHETIC_FOLLOWUP_LIST,
  ...SYNTHETIC_VEHICLE_LIST,
  ...SYNTHETIC_PREVENTION_LIST,
  ...SYNTHETIC_DAMAGE_ORDER_LIST,
  ...SYNTHETIC_EACH_TYPE_LIST,
  ...SYNTHETIC_DAMAGE_BONUS_LIST,
  ...SYNTHETIC_LAYOUT_LIST,
  ...SYNTHETIC_ROOM_LIST,
  ...SYNTHETIC_MANIFEST_LIST,
  ...SYNTHETIC_MEGAMORPH_LIST,
  ...SYNTHETIC_MORPH_X_LIST,
  ...SYNTHETIC_MORPH_SACRIFICE_LIST,
  ...SYNTHETIC_TURN_UP_LIST,
  ...SYNTHETIC_TURN_UP_TIDE_LIST,
  ...SYNTHETIC_TURN_UP_MORE_LIST,
  ...SYNTHETIC_MANIFEST_B_LIST,
  ...SYNTHETIC_MANIFEST_PILE_LIST,
  ...SYNTHETIC_MORPH_LIST,
  ...SYNTHETIC_DISGUISE_LIST,
  ...SYNTHETIC_UNLEASH_LIST,
  ...SYNTHETIC_MELD_LIST,
  ...SYNTHETIC_CAST_LIMIT_LIST,
  ...SYNTHETIC_CAST_CHOSEN_TYPE_LIST,
  ...SYNTHETIC_SAGA_LIST,
  ...SYNTHETIC_LIBRARY_LIST,
  ...SYNTHETIC_REFERENCE_LIST,
  ...SYNTHETIC_RESTRICTION_LIST,
  ...SYNTHETIC_REVEAL_DUEL_LIST,
  ...SYNTHETIC_REVEAL_PAY_LIFE_LIST,
  ...SYNTHETIC_LIBRARY_DRAW_LIST,
  ...SYNTHETIC_REVEAL_ANY_LIST,
  ...SYNTHETIC_COST_LIST,
  ...SYNTHETIC_CROSS_ZONE_LIST,
  ...SYNTHETIC_MANA_PLUS_LIST,
  ...SYNTHETIC_CHOSEN_LIST,
  ...SYNTHETIC_X_LIST,
  ...SYNTHETIC_KEYWORD_LIST,
  ...SYNTHETIC_KEYWORD2_LIST,
  ...SYNTHETIC_GRAFT_LIST,
  ...SYNTHETIC_KEYWORD_BATCH_LIST,
  ...SYNTHETIC_TRIGGER_MORE_LIST,
  ...SYNTHETIC_MODAL_LIST,
  ...SYNTHETIC_REPEATABLE_LIST,
  ...SYNTHETIC_PT_LIST,
  ...SYNTHETIC_ALT_COST_LIST,
  ...SYNTHETIC_MUTATE_LIST,
  ...SYNTHETIC_EXERT_LIST,
  ...SYNTHETIC_EXTRA_TURNS_LIST,
  ...SYNTHETIC_SKIP_TURNS_LIST,
  ...SYNTHETIC_GRANTED_STATICS_LIST,
  ...SYNTHETIC_AMOUNT_LIST,
  ...SYNTHETIC_ANGELS_SHAPES_LIST,
  ...SYNTHETIC_ANGELS_STATICS_LIST,
  ...SYNTHETIC_LIFE_GAIN_LIST,
  ...SYNTHETIC_LIFE_LOST_GROUP_LIST,
  ...SYNTHETIC_DISCARDED_THIS_TURN_LIST,
  ...SYNTHETIC_UNLESS_EACH_LIST,
  ...SYNTHETIC_TURN_COUNT_PLAYERS_LIST,
  ...SYNTHETIC_LOREHOLD_G1_LIST,
  ...SYNTHETIC_LOREHOLD_G2_LIST,
  ...SYNTHETIC_LOREHOLD_G3_LIST,
  ...SYNTHETIC_LOSE_GAME_LIST,
  ...SYNTHETIC_LOSE_REPLACEMENT_LIST,
  ...SYNTHETIC_PILE_LIST,
  ...SYNTHETIC_DICE_LIST,
  ...SYNTHETIC_G8_LIST,
  ...SYNTHETIC_RANDOM_MODE_LIST,
  ...SYNTHETIC_COIN_LIST,
  ...SYNTHETIC_PLAYER_MORE_LIST,
  ...SYNTHETIC_DEVOTION_MANA_LIST,
  ...SYNTHETIC_COLOR_AMONG_MANA_LIST,
  ...SYNTHETIC_STATION_LIST,
  ...SYNTHETIC_LEVELER_LIST,
  ...SYNTHETIC_DAWNBREAK_LIST,
  ...SYNTHETIC_ATTACK_BATCH_LIST,
  ...SYNTHETIC_ENTERS_GROUP_LIST,
  ...SYNTHETIC_COMMANDER_TRIGGER_LIST,
  ...SYNTHETIC_BUCKLE_UP_LIST,
  ...SYNTHETIC_COUNTER_DOUBLING_LIST,
  ...SYNTHETIC_TIME_TRAVEL_LIST,
  ...SYNTHETIC_REMOVE_COUNTERS_MANA_LIST,
  ...SYNTHETIC_CRUCIBLE_G4_LIST,
  ...SYNTHETIC_MANA_RESTRICTED_LIST,
  ...SYNTHETIC_MANA_NOT_GENERIC_LIST,
  ...SYNTHETIC_MANA_LEGENDARY_LIST,
  ...SYNTHETIC_DEVOTION_BONUS_LIST,
  ...SYNTHETIC_MANA_LIFE_IF_LIST,
  ...SYNTHETIC_FORETELL_EFFECTS_LIST,
  ...SYNTHETIC_MANA_TURN_UP_LIST,
  ...SYNTHETIC_NIV_GROUP_2B_B_LIST,
  ...SYNTHETIC_EXILE_MANA_LIST,
  ...SYNTHETIC_HASHATON_G1_LIST,
  ...SYNTHETIC_CYCLES_CARD_LIST,
  ...SYNTHETIC_TOKEN_FIRST_LIST,
  ...SYNTHETIC_NIV_GROUP_3_A_LIST,
  ...SYNTHETIC_NIV_GROUP_3_B_LIST,
  ...SYNTHETIC_YAROK_LIST,
  ...SYNTHETIC_FELIX_LIST,
  ...SYNTHETIC_D1_LIST,
  ...SYNTHETIC_NIV_GROUP_3_C_LIST,
  ...SYNTHETIC_PRIMORDIAL_LIST,
  ...SYNTHETIC_HASHATON_G6_LIST,
  ...SYNTHETIC_CHOSEN_WALKER_LIST,
  ...SYNTHETIC_CHOSEN_SUBJECT_LIST,
  ...SYNTHETIC_ENTERS_BECOME_LIST,
  ...SYNTHETIC_FORGED_IN_STONE_LIST,
  ...SYNTHETIC_HASHATON_G5_LIST,
  ...SYNTHETIC_EMBALM_LIST,
  ...SYNTHETIC_GRAVEYARD_COPY_LIST,
  ...SYNTHETIC_LORE_EXILE_LIST,
  ...SYNTHETIC_GRAVEYARD_X_COPY_LIST,
  ...SYNTHETIC_HASHATON_G7_LIST,
  ...SYNTHETIC_HASHATON_G3_LIST,
  ...SYNTHETIC_DRAW_REVEAL_LIST,
  ...SYNTHETIC_PEACE_OFFERING_FISHER_LIST,
  ...SYNTHETIC_SQUIRREL_G1_LIST,
  ...SYNTHETIC_CATS_DOGS_G3_LIST,
  ...SYNTHETIC_CATS_DOGS_G5_LIST,
  ...SYNTHETIC_UPGRADES_SORCERIES_LIST,
  ...SYNTHETIC_CANT_SACRIFICE_LIST,
  ...SYNTHETIC_REVERSE_TURN_ORDER_LIST,
  ...SYNTHETIC_CAST_ONCE_LIST,
  ...SYNTHETIC_COUNTERS_PLUS_LIST,
  ...SYNTHETIC_MANA_GROUP_F_LIST,
  ...SYNTHETIC_HASHATON_G8_LIST,
  ...SYNTHETIC_RANDOM_SPLIT_LIST,
  ...SYNTHETIC_HASHATON_GROUP_4_LIST,
  ...SYNTHETIC_DANITHA_G4_LIST,
  ...SYNTHETIC_DANITHA_G5_LIST,
  ...SYNTHETIC_SLIVER_B_LIST,
  ...SYNTHETIC_DANITHA_G6_LIST,
  ...SYNTHETIC_DANITHA_G7_LIST,
  ...SYNTHETIC_ENERGY_LIST,
  ...SYNTHETIC_HEAVENLY_B_LIST,
  ...SYNTHETIC_JOIN_FORCES_LIST,
  ...SYNTHETIC_STALWART_B_LIST,
  ...SYNTHETIC_FEATHER_G2_LIST,
  ...SYNTHETIC_PARTY_LIST,
  ...SYNTHETIC_GISA_G5_LIST,
  ...SYNTHETIC_HYLDA_G2_LIST,
  ...SYNTHETIC_HAPPILY_EVER_AFTER_LIST,
  ...SYNTHETIC_GALADRIEL_G2_LIST,
  ...SYNTHETIC_GALADRIEL_G3_LIST,
  ...SYNTHETIC_FAE_DOMINION_LIST,
  ...SYNTHETIC_ROUT_LIST,
  ...SYNTHETIC_HASHATON_G10_LIST,
  ...SYNTHETIC_KICK_TARGETS_LIST,
  ...SYNTHETIC_HASHATON_G9_LIST,
  ...SYNTHETIC_HYLDA_G1_LIST,
  ...SYNTHETIC_AVENGERS_TRIGGERS_LIST,
  ...SYNTHETIC_GALADRIEL_G1_LIST,
  ...SYNTHETIC_DANITHA_G1A_LIST,
  ...SYNTHETIC_DANITHA_G1B_LIST,
  ...SYNTHETIC_QUEST_RECALLER_LIST,
  ...SYNTHETIC_DANITHA_G2_LIST,
  ...SYNTHETIC_UNDEAD_UNLEASHED_D_LIST,
  ...SYNTHETIC_UNDEAD_UNLEASHED_F_LIST,
  ...SYNTHETIC_UNDEAD_UNLEASHED_E_LIST,
  ...SYNTHETIC_DANITHA_G3_LIST,
  ...SYNTHETIC_FEATHER_G3_LIST,
  ...SYNTHETIC_PERFORMER_LIST,
  ...SYNTHETIC_GISA_G1_LIST,
  ...SYNTHETIC_GISA_G3_LIST,
  ...SYNTHETIC_DOD_STATICS_LIST,
  ...SYNTHETIC_SACRIFICE_MANA_LIST,
  ...SYNTHETIC_SACRIFICE_COST_COUNT_LIST,
  ...SYNTHETIC_FEATHER_G1_LIST,
  ...SYNTHETIC_GISA_G4_LIST,
  ...SYNTHETIC_GISA_G2_LIST,
  ...SYNTHETIC_ACTIVATES_ABILITY_LIST,
  ...SYNTHETIC_UNBOUND_I_LIST,
  ...SYNTHETIC_SEARCH_ZONES_LIST,
  ...SYNTHETIC_SEARCH_CAST_LIST,
  ...SYNTHETIC_HYLDA_G3_LIST,
  ...SYNTHETIC_UNTIL_LEAVES_LIST,
  ...SYNTHETIC_DESTROY_PER_OPPONENT_LIST,
  ...SYNTHETIC_RETURN_UNLESS_DRAW_LIST,
  ...SYNTHETIC_ASSIMILATE_LIST,
  ...SYNTHETIC_HOFRI_LIST,
  ...SYNTHETIC_ETERNAL_MIGHT_LIST,
  ...SYNTHETIC_JESKAI_FLASHBACK_LIST,
  ...SYNTHETIC_EVOKE_GRANT_LIST,
  ...SYNTHETIC_BLITZ_GRANT_LIST,
  ...SYNTHETIC_TAP_ALT_LIST,
  ...SYNTHETIC_TAP_COST_LIST,
  ...SYNTHETIC_TAP_X_LIST,
  ...SYNTHETIC_POPULATE_LIST,
  ...SYNTHETIC_ALL_TYPES_XX_LIST,
  ...SYNTHETIC_BLOCK_POWER_LIST,
  ...SYNTHETIC_EVASION_LIMITS_LIST,
  ...SYNTHETIC_ENCHANTED_LAND_MANA_LIST,
  ...SYNTHETIC_FORTIFICATION_LIST,
  ...SYNTHETIC_BRAIN_COUNTERS_LIST,
  ...SYNTHETIC_POWER_ABOVE_TARGET_LIST,
  ...SYNTHETIC_UNBLOCKED_LIST,
  ...SYNTHETIC_RETURN_CONTROL_LIST,
  ...SYNTHETIC_CURSE_LIST,
  ...SYNTHETIC_PLAYER_EFFECT_LIST,
  ...SYNTHETIC_PLAY_RULE_LIST,
  ...SYNTHETIC_UPKEEP_LIST,
  ...SYNTHETIC_INITIATIVE_LIST,
  ...SYNTHETIC_ASCEND_LIST,
  ...SYNTHETIC_BOOK_EXALTED_LIST,
  ...SYNTHETIC_LATER_LIST,
  ...SYNTHETIC_MIRACLE_LIST,
  ...SYNTHETIC_MANA_COST_KEYWORD_GRANT_LIST,
  ...SYNTHETIC_DELAYED_RETURN_LIST,
  ...SYNTHETIC_DIES_RETURN_LIST,
  ...SYNTHETIC_SOULBOND_LIST,
  ...SYNTHETIC_COPY_LIST,
  ...SYNTHETIC_SPLICE_LIST,
  ...SYNTHETIC_NIV_PRIMITIVES_LIST,
  ...SYNTHETIC_HOSTS_MISC_LIST,
  ...SYNTHETIC_NIV_DRAW_LIST,
  ...SYNTHETIC_SOURCE_DAMAGE_LIST,
  ...SYNTHETIC_SUBJECT_LIST,
  ...SYNTHETIC_MASS_LIST,
  ...SYNTHETIC_GREATEST_LIST,
  ...SYNTHETIC_LIVING_LIST,
  ...SYNTHETIC_VRASKA_LIST,
  ...SYNTHETIC_EDHREC_LIST,
  ...SYNTHETIC_PLATE_LIST,
  ...SYNTHETIC_ABILITY_COSTS_LIST,
  ...SYNTHETIC_BATCH_LIST,
  ...SYNTHETIC_BRAIDS_LIST,
  ...SYNTHETIC_LIBRARY_SCRAMBLE_LIST,
  ...SYNTHETIC_LOOK_PAY_LIFE_LIST,
  ...SYNTHETIC_RESELECT_LIST,
  ...SYNTHETIC_CHOOSE_ONE_LIST,
  ...SYNTHETIC_VILLAINOUS_LIST,
  ...SYNTHETIC_CYBERMAN_LIST,
  ...SYNTHETIC_TAP_CHOICE_LIST,
  ...SYNTHETIC_TURNLOG_LIST,
  ...SYNTHETIC_FETCH_GRANTS_LIST,
  ...SYNTHETIC_CASTING_TARGETS_LIST,
  ...SYNTHETIC_MANA_SPENT_LIST,
  ...SYNTHETIC_KORVOLD_TRIGGERS_LIST,
  ...SYNTHETIC_KORVOLD_KEYWORDS_LIST,
  ...SYNTHETIC_KORVOLD_SINGLES_LIST,
  ...SYNTHETIC_ATTACK_MAGNET_LIST,
  ...SYNTHETIC_SECRET_PLAYER_LIST,
  ...SYNTHETIC_SECOND_SUN_LIST,
  ...SYNTHETIC_CONTROL_LIST,
  ...SYNTHETIC_BETRAYER_LIST,
  ...SYNTHETIC_ADAMANTOISE_LIST,
  ...SYNTHETIC_VOTE_LIST,
  ...SYNTHETIC_COUNCIL_LIST,
  ...SYNTHETIC_RING_LIST,
  ...SYNTHETIC_SAME_CONTROLLER_LIST,
  ...SYNTHETIC_SHARES_COLOR_LIST,
  ...SYNTHETIC_SNOW_LIST,
  ...SYNTHETIC_BRUNA_SEARCH_LIST,
  ...SYNTHETIC_HULK_SEARCH_LIST,
  ...SYNTHETIC_LIVING_DEATH_LIST,
  ...SYNTHETIC_EXPERIENCE_LIST,
  ...SYNTHETIC_RAD_LIST,
  ...SYNTHETIC_EXPEND_LIST,
  ...SYNTHETIC_PLANESWALKER_LIST,
  ...SYNTHETIC_PRIDE_WALKER_LIST,
  ...SYNTHETIC_MANA_TRIGGERS_LIST,
  ...SYNTHETIC_LIBRARY_ARTIFACTS_LIST,
  ...SYNTHETIC_STATICS_ARTIFACTS_LIST,
  ...SYNTHETIC_COMMANDER_LIST,
  ...SYNTHETIC_STUN_LIST,
  ...SYNTHETIC_FREE_CAST_LIST,
  ...SYNTHETIC_DIVIDE_LIST,
  ...SYNTHETIC_DIVIDE_ABILITIES_LIST,
  ...SYNTHETIC_FIGHT_LIST,
  ...SYNTHETIC_PARSER_SHAPES_LIST,
  ...SYNTHETIC_REVEAL_LIST,
  ...SYNTHETIC_BIG_DISCOUNT_LIST,
  ...SYNTHETIC_ESCALATE_LIST,
  ...SYNTHETIC_ENTWINE_LIST,
  ...SYNTHETIC_SPELL_GAINS_LIST,
  ...SYNTHETIC_BITE_EXCESS_LIST,
  ...SYNTHETIC_PREVENTION_BY_LIST,
  ...SYNTHETIC_DOUBLING_LIST,
  ...SYNTHETIC_POLYMORPH_LIST,
  ...SYNTHETIC_MANA_INSTEAD_LIST,
  ...SYNTHETIC_ELDRAZI_COUNTERS_LIST,
  ...SYNTHETIC_URZA_LANDS_LIST,
  ...SYNTHETIC_ATTACK_LIMIT_LIST,
  ...SYNTHETIC_DRAGONS_LIST,
  ...SYNTHETIC_SLIVER_C_LIST,
  ...SYNTHETIC_SACRIFICE_PLAYS_LIST,
  ...SYNTHETIC_SHARE_SPOILS_LIST,
  ...SYNTHETIC_HALDAN_LIST,
  ...SYNTHETIC_STASH_LIST,
  ...SYNTHETIC_FROG_ZONES_LIST,
  ...SYNTHETIC_CHOSEN_REVEAL_LIST,
  ...SYNTHETIC_PILES_LIST,
  ...SYNTHETIC_HASHATON_G2_LIST,
  ...SYNTHETIC_BLIGHT_CURSE_LIST,
  ...SYNTHETIC_TROYAN_G4_LIST,
  ...SYNTHETIC_HATE_MIRAGE_LIST,
  ...SYNTHETIC_WILDFIRE_DEVILS_LIST,
  ...SYNTHETIC_ARCANE_ARTISAN_LIST,
  ...SYNTHETIC_ARCANE_WIZARDRY_D_LIST,
  ...SYNTHETIC_PRISMARI_G1_LIST,
  ...SYNTHETIC_PRISMARI_G2_LIST,
  ...SYNTHETIC_PRISMARI_G3_LIST,
  ...SYNTHETIC_JUMP_START_LIST,
  ...SYNTHETIC_QUICK_DRAW_LIST,
  ...SYNTHETIC_DAYNIGHT_LIST,
  ...SYNTHETIC_LIFE_COST_LIST,
  ...SYNTHETIC_COPY_ABILITY_LIST,
  ...SYNTHETIC_BARD_MISC_LIST,
  ...SYNTHETIC_UNATTACH_COST_LIST,
  ...SYNTHETIC_LIFE_FOR_MANA_LIST,
  ...SYNTHETIC_CAST_ELSEWHERE_LIST,
];

export const SYNTHETIC_CARDS: Readonly<Record<string, CardDefinition>> = Object.fromEntries(
  SYNTHETIC_ALL_LIST.map((card) => [card.name, card]),
);

/** Looks up a SYNTHETIC card by exact name; throws on an unknown name. */
export function syntheticCard(name: string): CardDefinition {
  const card = Object.hasOwn(SYNTHETIC_CARDS, name) ? SYNTHETIC_CARDS[name] : undefined;
  if (card === undefined) throw new Error(`Unknown synthetic card: ${name}`);
  return card;
}
