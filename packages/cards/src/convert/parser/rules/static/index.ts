/**
 * Static ability rules (CR 604): statements that are simply true while the permanent is on the
 * battlefield, as opposed to triggered and activated abilities. Only statements the engine
 * applies are read: "You have no maximum hand size.", what a permanent gives (grants.ts), the
 * restrictions of `~` (restrictions.ts), what a spell costs (cost.ts) and the play rules (play-rules.ts, stage P24:
 * additional land plays, the top card of the library, the cost of attacking, the optional untap).
 */

import { pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule } from '../registry';
import { ABZAN_ARMOR_STATIC_RULES } from './abzan-armor';
import { ADAMANTOISE_STATIC_RULES } from './adamantoise';
import { ALL_COLORS_STATIC_RULES } from './all-colors';
import { ALONE_STATIC_RULES } from './alone';
import { ALSO_TYPES_STATIC_RULES } from './also-types';
import { ANGEL_PLANESWALKER_GRANT_RULES, ANGEL_PROTECTION_RULES } from './angels';
import { ANGEL_PLAY_RULES } from './angels-play';
import { ANIMATE_STATIC_RULES } from './animate';
import { ARCANE_ADAPTATION_STATIC_RULES } from './arcane-adaptation';
import { ARTIFACT_STATIC_RULES } from './artifacts';
import { ARWEN_STATIC_RULES } from './arwen';
import { ATTACHED_ASSIGN_AS_UNBLOCKED_STATIC_RULES } from './attached-assign-as-unblocked';
import { STATIC_ATTACHED_BASIC_LAND_TYPE } from './attached-basic-land-type';
import { STATIC_ATTACHED_BECOMES_WITH_ABILITY } from './attached-becomes-ability';
import { STATIC_ATTACHED_BECOMES_LAND } from './attached-becomes-land';
import { STATIC_ATTACHED_BECOMES_VEHICLE } from './attached-becomes-vehicle';
import { ATTACHED_CONDITION_STATIC_RULES } from './attached-conditions';
import { STATIC_ATTACHED_LAND_CREATURE } from './attached-land-creature';
import { ATTACHED_TAXES_STATIC_RULES } from './attached-taxes';
import { BASE_PT_EQUAL_STATIC_RULES } from './base-pt-equal';
import { BESTOW_PT_STATIC_RULES } from './bestow-pt';
import { BLITZ_GRANT_STATIC_RULES } from './blitz-grant';
import { BLOCK_POWER_STATIC_RULES } from './block-power';
import { BOAST_COST_REDUCTION_STATIC_RULES } from './boast-cost-reduction';
import { CANT_BE_SACRIFICED_STATIC_RULES } from './cant-be-sacrificed';
import {
  STATIC_CAST_FROM_HAND_FREE,
  STATIC_CAST_ONCE_EACH_TURN,
  STATIC_CAST_SUBTYPE_FREE,
} from './cast-once';
import { CAST_ONLY_DURING_STATIC_RULES } from './cast-only-during';
import { CASUALTY_SPELL_GRANT_STATIC_RULES } from './casualty-spell-grant';
import { CHOSEN_COLOR_COST_STATIC_RULES } from './chosen-color-cost';
import { CHOSEN_NAME_AND_TYPE_STATIC_RULES } from './chosen-name-and-type';
import { COMMANDER_COLOR_STATIC_RULES } from './commander-color';
import { COMMANDER_COST_STATIC_RULES } from './commander-cost';
import { CONDITIONAL_STATIC_RULES } from './conditional';
import { CONSPIRE_SPELL_GRANT_STATIC_RULES } from './conspire-spell-grant';
import { COST_STATIC_RULES } from './cost';
import { COST_REMOVE_COUNTERS_STATIC_RULES } from './cost-remove-counters';
import { CREW_BONUS_STATIC_RULES } from './crew-bonus';
import { CYCLING_COST_STATIC_RULES } from './cycling-cost';
import { DANITHA_G3_STATIC_RULES } from './danitha-g3';
import { DEATH_TOLL_C_STATIC_RULES } from './death-toll-c';
import { DEVOTION_BONUS_STATIC_RULES } from './devotion-bonus';
import { DINOSAUR_STATIC_RULES } from './dinosaurs';
import { DISCARD_TO_LIBRARY_TOP_STATIC_RULES } from './discard-to-library-top';
import { DRAGON_STATIC_RULES } from './dragons';
import { EACH_SPELL_COST_STATIC_RULES } from './each-spell-cost';
import { EDHREC_STATIC_RULES } from './edhrec';
import { EMINENCE_STATIC_RULES } from './eminence';
import {
  STATIC_GRANT_MANA_ALT_COST,
  STATIC_PAY_ENERGY_ALT_COST,
  STATIC_PAY_ZERO_ALT_COST_COLORLESS_FROM_HAND,
  STATIC_PAY_ZERO_ALT_COST_FROM_EXILE,
  STATIC_PAY_ZERO_ALT_COST_MANA_VALUE_COUNTERS,
  STATIC_PAY_ZERO_ALT_COST_TYPED_CREATURES,
} from './energy-alt';
import { EQUIPMENT_KIT_STATIC_RULES } from './equipment-kit';
import { ETERNAL_MIGHT_STATIC_RULES } from './eternal-might';
import { EXILE_SPELL_GRANT_STATIC_RULES } from './exile-spell-grant';
import { EXILED_CARD_PT_STATIC_RULES } from './exiled-card-pt';
import { F144_STATIC_RULES } from './f144';
import { FACE_DOWN_COUNTER_STATIC_RULES } from './face-down-counters';
import { FOR_EACH_UNBLOCKED_STATIC_RULES } from './for-each-unblocked';
import { FORETELL_FIRST_FREE_STATIC_RULES } from './foretell-first-free';
import { GALADRIEL_G3_STATIC_RULES } from './galadriel-g3';
import { GISA_G4_STATIC_RULES } from './gisa-g4';
import { GRAND_LARCENY_C_STATIC_RULES } from './grand-larceny-c';
import { GRANT_STATIC_RULES } from './grants';
import { GRAVEYARD_UNTARGETABLE_STATIC_RULES } from './graveyard-untargetable';
import { GROUP_CONDITIONAL_ALSO_STATIC_RULES } from './group-conditional-also';
import { GROUP_LOSES_EARLY_STATIC_RULES, GROUP_LOSES_STATIC_RULES } from './group-loses';
import { HAND_SIZE_STATIC_RULES } from './hand-size';
import { HASHATON_G2_STATIC_RULES } from './hashaton-group-2';
import { HASHATON_G3_STATIC_RULES } from './hashaton-group-3';
import { HASHATON_G6_STATIC_RULES } from './hashaton-group-6';
import { HOFRI_STATIC_RULES } from './hofri';
import { INSTANT_LOYALTY_STATIC_RULES } from './instant-loyalty';
import { JESKAI_FLASHBACK_STATIC_RULES } from './jeskai-flashback';
import { KEEPS_COUNTERS_STATIC_RULES } from './keeps-counters';
import { KEYWORDS_OF_CARDS_STATIC_RULES } from './keywords-of-cards';
import { KOPALA_STATIC_RULES } from './kopala';
import { KORVOLD_STATIC_RULES } from './korvold';
import { LEGENDS_LEGACY_STATIC_RULES } from './legends-legacy';
import { LIFE_BELOW_STARTING_COST_STATIC_RULES } from './life-below-starting-cost';
import { LIFE_COLOR_REDUCTION_STATIC_RULES } from './life-color-reduction';
import { LIMIT_BREAK_G4_STATIC_RULES } from './limit-break-g4';
import { LINKED_EXILE_PLAY_STATIC_RULES } from './linked-exile-play';
import { LURE_STATIC_RULES } from './lure';
import { MANA_COST_KEYWORD_GRANT_STATIC_RULES } from './mana-cost-keyword-grant';
import { MELD_STATIC_RULES } from './meld';
import { MONARCH_CONTROL_STATIC_RULES } from './monarch-control';
import { NOTES_EXILE_STATIC_RULES } from './notes-exile';
import { OMNATH_STATIC_RULES } from './omnath';
import { STATIC_BEGIN_GAME_ON_BATTLEFIELD } from './opening-hand';
import { OPPONENT_SEARCH_STATIC_RULES } from './opponent-search';
import { OPPONENTS_END_STEP_STATIC_RULES } from './opponents-end-step';
import { OPPONENTS_MUST_ATTACK_STATIC_RULES } from './opponents-must-attack';
import { OPPONENTS_PARITY_CANT_BLOCK_STATIC_RULES } from './opponents-parity-cant-block';
import { PAY_LIFE_FOR_MANA_STATIC_RULES } from './pay-life-for-mana';
import { PERMANENT_ABILITY_COST_STATIC_RULES } from './permanent-ability-cost';
import { PLAY_RULE_STATIC_RULES } from './play-rules';
import { PLOT_LIBRARY_STATIC_RULES } from './plot-library';
import { POWER_LESS_GOADED_STATIC_RULES } from './power-less-goaded';
import { PREVENT_BY_SOURCE_STATIC_RULES } from './prevent-by-source';
import { PREVENT_COUNTERS_STATIC_RULES } from './prevent-counters';
import { PREVENT_GIVE_CONTROL_STATIC_RULES } from './prevent-give-control';
import { PREVENT_N_STATIC_RULES } from './prevent-n';
import { PREVENT_TOKENS_STATIC_RULES } from './prevent-tokens';
import { PRISMARI_G1_STATIC_RULES } from './prismari-g1';
import { PT_COUNT_STATIC_RULES } from './pt-count';
import {
  PT_COUNTERS_ON_AFFECTED_STATIC_RULES,
  STATIC_PT_ATTACHED_TO_AFFECTED,
} from './pt-counters-on-affected';
import { PT_COUNTERS_ON_IT_STATIC_RULES } from './pt-counters-on-it';
import { PT_COUNTERS_ON_SOURCE_STATIC_RULES } from './pt-counters-on-source';
import { RADIATION_STATIC_RULES } from './radiation';
import { RESTRICTION_STATIC_RULES } from './restrictions';
import { ROOM_ABILITIES_STATIC_RULES } from './room-abilities';
import { SAME_NAME_GOADED_STATIC_RULES } from './same-name-goaded';
import { SELF_PLAIN_STATIC_RULES } from './self-plain';
import { SET_LAND_TYPES_STATIC_RULES } from './set-land-types';
import { SHALAI_STATIC_RULES } from './shalai';
import { SKIP_EXTRA_TURNS_STATIC_RULES } from './skip-extra-turns';
import { SKYBONDER_STATIC_RULES } from './skybonder';
import { CREATURES_ARE_TYPES_EVERYWHERE_RULES, SLIVER_LORDS_STATIC_RULES } from './sliver-lords';
import { SPELL_KEYWORD_GRANT_STATIC_RULES } from './spell-keyword-grant';
import { STASH_PLAY_STATIC_RULES } from './stash-play';
import { STUN_LOCK_STATIC_RULES } from './stun-lock';
import { TEN_MASTERS_STATIC_RULES } from './ten-masters';
import { TREASURE_SPELL_GRANT_STATIC_RULES } from './treasure-spell-grant';
import { TURN_HISTORY_LOCK_STATIC_RULES } from './turn-history-locks';
import { TURN_UP_DOUBLING_STATIC_RULES } from './turn-up-doubling';
import { UMBRA_ARMOR_GROUP_STATIC_RULES } from './umbra-armor-group';
import { VELOCI_B_STATIC_RULES } from './veloci-b';
import { VRASKA_STATIC_RULES } from './vraska';
import { WORLD_RULES_STATIC_RULES } from './world-rules';

/**
 * `static.no-maximum-hand-size`: "You have no maximum hand size." and "Players have no maximum hand size." (CR 402.2: a player's maximum
 * hand size is seven unless an effect says otherwise; CR 514.1: it is checked in the cleanup
 * step). Conditions ("as long as ...") and other subjects are not read.
 */
export const STATIC_NO_MAXIMUM_HAND_SIZE = defineRule<IrStatic>({
  id: 'static.no-maximum-hand-size',
  family: 'static',
  leading: ['you', 'players'],
  cites: ['CR 402.2 (Hand)', 'CR 514.1 (Cleanup Step)', 'CR 604.1 (Handling Static Abilities)'],
  examples: ['You have no maximum hand size.', 'Players have no maximum hand size.'],
  rejects: [
    'You have no maximum hand size',
    'You have no maximum hand size as long as you control a Dragon.',
    'Each opponent has no maximum hand size.',
    'You have no maximum hand size and you gain 1 life.',
    'Your maximum hand size is reduced by one.',
    'Players have no maximum hand size',
    'All players have no maximum hand size.',
    'Your opponents have no maximum hand size.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/(you|players) have no maximum hand size\./i)(ctx, pos);
    if (!r.ok) return r;
    const everyPlayer = (r.value[1] ?? '').toLowerCase() === 'players';
    const span = { start: pos, end: r.pos };
    const subject = {
      kind: 'noun' as const,
      det: everyPlayer ? ('eachPlayer' as const) : ('you' as const),
      filter: { raw: everyPlayer ? 'Players' : 'You' },
      upTo: false,
      plural: everyPlayer,
      other: false,
      span: { start: pos, end: pos + (everyPlayer ? 7 : 3) },
      rule: 'static.no-maximum-hand-size',
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'noMaxHandSize' }],
        span,
        rule: 'static.no-maximum-hand-size',
      },
      pos: r.pos,
    };
  },
});

export const STATIC_RULES = [
  STATIC_NO_MAXIMUM_HAND_SIZE,
  // Peace Offering deck (Twenty-Toed Toad): "Your maximum hand size is twenty."
  ...CHOSEN_COLOR_COST_STATIC_RULES,
  ...HAND_SIZE_STATIC_RULES,
  ...DEVOTION_BONUS_STATIC_RULES,
  STATIC_BEGIN_GAME_ON_BATTLEFIELD,
  // Death Toll deck, group C (Grist, the Hunger Tide): "As long as ~ isn't on the battlefield, it's a 1/1 Insect creature ...", before the plain "as long as" statements.
  ...DEATH_TOLL_C_STATIC_RULES,
  // Burakos, Party Leader: "~ is also a Cleric, Rogue, Warrior, and Wizard."
  ...ALSO_TYPES_STATIC_RULES,
  // Issue 104 (Eternal Might deck): "Creatures you control are every creature type. ...", whose first words are those of `static.permanents`.
  ...ETERNAL_MIGHT_STATIC_RULES,
  // Issue 134: a group made Equipment, with a quoted "+N/+N" and equip abilities.
  ...EQUIPMENT_KIT_STATIC_RULES,
  // Issue 110 (Bello, Bard of the Brambles): a statement of its own, whose subject `static.each` reads too.
  ...ANIMATE_STATIC_RULES,
  ...JESKAI_FLASHBACK_STATIC_RULES,
  // Aminatou, Veil Piercer; The Master of Keys: "Each enchantment card in your hand has miracle. ...", "... in your graveyard has escape. ...".
  ...MANA_COST_KEYWORD_GRANT_STATIC_RULES,
  // Blood Rites deck (issue 135, Radiant Destiny): "Creatures you control of the chosen type get +1/+1. As long as you have the city's blessing, they also have vigilance.", before `static.permanents`, which reads its first sentence.
  ...GROUP_CONDITIONAL_ALSO_STATIC_RULES,
  // Legends' Legacy deck (issue 165, Tenza, Godo's Maul): "Equipped creature gets +1/+1. As long as it's legendary, it gets an additional +2/+2. ...", before `static.attached`, which reads its first sentence.
  ...LEGENDS_LEGACY_STATIC_RULES,
  ...CHOSEN_NAME_AND_TYPE_STATIC_RULES,
  ...ANGEL_PLANESWALKER_GRANT_RULES,
  // Treeshaker Chimera: "All creatures able to block ~ do so.", whose first words are those of `static.permanents`.
  ...LURE_STATIC_RULES,
  // Biotransference: "Creatures you control are artifacts in addition to their other types. The same is true for ..."
  ...CREATURES_ARE_TYPES_EVERYWHERE_RULES,
  // Toxicrene: "All lands have \"{T}: Add one mana of any color\" and lose all other abilities.", whose first words are those of `static.permanents`.
  ...GROUP_LOSES_EARLY_STATIC_RULES,
  ...GRANT_STATIC_RULES,
  // Multiclass Baldric: "Equipped creature has lifelink if you control a Cleric, deathtouch if ...", "As long as you have a full party, prevent all damage that would be dealt to equipped creature."
  ...ATTACHED_CONDITION_STATIC_RULES,
  ...BASE_PT_EQUAL_STATIC_RULES,
  // Bruenor Battlehammer: "for each Equipment attached to it" of each creature, which `static.pt-count` reads as the source's own count.
  STATIC_PT_ATTACHED_TO_AFFECTED,
  ...PT_COUNT_STATIC_RULES,
  // Phyrexian Ingester and Infinite Reflection (issue 235).
  ...EXILED_CARD_PT_STATIC_RULES,
  // Call for Unity: "Creatures you control get +1/+1 for each unity counter on ~."
  ...PT_COUNTERS_ON_SOURCE_STATIC_RULES,
  ...PT_COUNTERS_ON_IT_STATIC_RULES,
  ...PT_COUNTERS_ON_AFFECTED_STATIC_RULES,
  // CR 702.103: "~ and enchanted creature each get +1/+1 for each creature you control ..." (a bestow card).
  ...BESTOW_PT_STATIC_RULES,
  ...RESTRICTION_STATIC_RULES,
  ...PLAY_RULE_STATIC_RULES,
  ...COST_REMOVE_COUNTERS_STATIC_RULES,
  // Shadow of Mortality: "If your life total is less than your starting life total, ~ costs {X} less ...", whose "If" a conditional rule would read first.
  ...LIFE_BELOW_STARTING_COST_STATIC_RULES,
  ...LIFE_COLOR_REDUCTION_STATIC_RULES,
  ...COST_STATIC_RULES,
  ...EMINENCE_STATIC_RULES,
  ...EACH_SPELL_COST_STATIC_RULES,
  ...CONDITIONAL_STATIC_RULES,
  // Stage P49 (D-206): "During your turn, equipped creature has flying."
  ...VRASKA_STATIC_RULES,
  ...OPPONENTS_END_STEP_STATIC_RULES,
  // Evendo Brushrazer: "During your turn, as long as you've sacrificed a nontoken permanent this turn, you may play cards exiled with ~."
  ...LINKED_EXILE_PLAY_STATIC_RULES,
  ...STASH_PLAY_STATIC_RULES,
  // Stage P31 (D-140): flash for a kind of spell, what a linked exile gives, and "unless that player is the monarch".
  ...ARTIFACT_STATIC_RULES,
  // Fealty to the Realm: "The monarch controls enchanted creature."
  ...MONARCH_CONTROL_STATIC_RULES,
  // Issue 144 (Conspicuous Snoop): "As long as the top card of your library is a Goblin card, ~ has all activated abilities of that card."
  ...F144_STATIC_RULES,
  // K'rrik, Son of Yawgmoth: "For each {B} in a cost, you may pay 2 life rather than pay that mana."
  ...PAY_LIFE_FOR_MANA_STATIC_RULES,
  // Symbiotic Swarm deck (issue 200, Cairn Wanderer, Soulflayer): "As long as a creature card with flying is in a graveyard, ~ has flying. The same is true for ..."
  ...KEYWORDS_OF_CARDS_STATIC_RULES,
  // Stage P32 (D-147): can't attack or block unless, an Aura that makes the creature something else, +X/+X for the commanders.
  ...DINOSAUR_STATIC_RULES,
  // Mogg Flunkies, Loyal Pegasus: "~ can't attack or block alone."
  ...ALONE_STATIC_RULES,
  // Burnout Bashtronaut (CR 702.178a): "Max speed — ~ has double strike.", the statement the label gives its condition to.
  ...SELF_PLAIN_STATIC_RULES,
  // Imprisoned in the Moon: "Enchanted permanent is a colorless land with \"{T}: Add {C}\" and loses all other card types and abilities."
  STATIC_ATTACHED_BECOMES_WITH_ABILITY,
  // Swift Reconfiguration (Buckle Up deck, issue 176): "Enchanted permanent is a Vehicle artifact with crew 5 and it loses all other card types."
  STATIC_ATTACHED_BECOMES_VEHICLE,
  // Song of the Dryads: "Enchanted permanent is a colorless Forest land."
  STATIC_ATTACHED_BECOMES_LAND,
  // Vastwood Zendikon: "Enchanted land is a 6/4 green Elemental creature. It's still a land."
  STATIC_ATTACHED_LAND_CREATURE,
  // Evil Presence: "Enchanted land is a Swamp."
  STATIC_ATTACHED_BASIC_LAND_TYPE,
  // Issue 160 (D-628): "Creatures with power less than ~'s power can't block creatures you control."
  ...BLOCK_POWER_STATIC_RULES,
  // Abzan Armor deck: "Creatures your opponents control without flying or reach can't block creatures with power 2 or less."
  ...ABZAN_ARMOR_STATIC_RULES,
  // Stage P33 (D-150): protections of a player, damage prevented to ~, a card that can't be cast early, a tax on blocking, permanents that
  // enter with counters, an alternative cost that taps creatures.
  ...ANGEL_PROTECTION_RULES,
  // Illusionist's Gambit (CR 101.2, 601.3): "Cast ~ only during the declare blockers step on an opponent's turn."
  ...CAST_ONLY_DURING_STATIC_RULES,
  ...ANGEL_PLAY_RULES,
  ...ARWEN_STATIC_RULES,
  ...FACE_DOWN_COUNTER_STATIC_RULES,
  ...TURN_UP_DOUBLING_STATIC_RULES,
  // Stage P34 (D-152): mana that stays through steps and phases, casting from the top of the library.
  ...DRAGON_STATIC_RULES,
  // Stage P37 (D-180): lands that enter untapped, opponents that can't cast spells during your turn.
  ...KORVOLD_STATIC_RULES,
  ...OMNATH_STATIC_RULES,
  // Stage P70 (D-282): "Your opponents can't cast spells with mana value 3 or less."
  ...MELD_STATIC_RULES,
  // Stage P43 (D-193): all damage that would be dealt to you and other permanents you control dealt to ~ instead, damage that stays through cleanup steps.
  ...ADAMANTOISE_STATIC_RULES,
  ...KEEPS_COUNTERS_STATIC_RULES,
  ...DISCARD_TO_LIBRARY_TOP_STATIC_RULES,
  // Group E1 (Dennick, Pious Apprentice): "Cards in graveyards can't be the targets of spells or abilities."
  ...GRAVEYARD_UNTARGETABLE_STATIC_RULES,
  ...STUN_LOCK_STATIC_RULES,
  // Stage P67 (D-220): "If a triggered ability of a Shaman or another Wizard you control triggers, that ability triggers an additional time."
  ...EDHREC_STATIC_RULES,
  // Aetherdrift energy deck (issue 105): "You may pay eight {E} rather than pay the mana cost for permanent spells you cast."
  STATIC_GRANT_MANA_ALT_COST,
  STATIC_PAY_ENERGY_ALT_COST,
  STATIC_PAY_ZERO_ALT_COST_FROM_EXILE,
  STATIC_PAY_ZERO_ALT_COST_COLORLESS_FROM_HAND,
  STATIC_PAY_ZERO_ALT_COST_MANA_VALUE_COUNTERS,
  STATIC_PAY_ZERO_ALT_COST_TYPED_CREATURES,
  // Miracle Worker deck (issue 109): "Once during each of your turns, you may cast a spell from your hand by paying life equal to its mana value rather than paying its mana cost."
  STATIC_CAST_ONCE_EACH_TURN,
  STATIC_CAST_FROM_HAND_FREE,
  STATIC_CAST_SUBTYPE_FREE,
  // Stage P70 (D-232): "Once during each of your turns, you may play a land from your graveyard or cast ... from your graveyard."
  ...HOFRI_STATIC_RULES,
  // Hashaton deck, group 2 (D-363): "Your opponents can't gain life."
  ...HASHATON_G2_STATIC_RULES,
  // Seeker of Slaanesh (CR 508.1d): "Each opponent must attack with at least one creature each combat if able."
  ...OPPONENTS_MUST_ATTACK_STATIC_RULES,
  // Blame Game deck, counting group (Trouble in Pairs): "If an opponent would begin an extra turn, that player skips that turn instead."
  ...SKIP_EXTRA_TURNS_STATIC_RULES,
  // Strong, the Brutish Thespian (CR 728.1a): "You gain life rather than lose life from radiation."
  ...RADIATION_STATIC_RULES,
  // Everlasting Torment: "Players can't gain life.", "Damage can't be prevented.", "All damage is dealt as though its source had wither."
  ...WORLD_RULES_STATIC_RULES,
  ...OPPONENT_SEARCH_STATIC_RULES,
  ...TURN_HISTORY_LOCK_STATIC_RULES,
  // Teferi, Temporal Archmage's emblem (CR 606.3): "You may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant."
  ...INSTANT_LOYALTY_STATIC_RULES,
  // CR 603.2d (Hama Pashar, Ruin Seeker): "Room abilities of dungeons you own trigger an additional time."
  ...ROOM_ABILITIES_STATIC_RULES,
  // Sludge Monster: "Non-Horror creatures with slime counters on them lose all abilities and have base power and toughness 2/2."
  ...GROUP_LOSES_STATIC_RULES,
  // Hashaton deck, group 6 (D-377): "You and creatures you control have protection from the chosen card type."
  ...HASHATON_G6_STATIC_RULES,
  ...SHALAI_STATIC_RULES,
  // Hashaton deck, group 3 (D-380): "Creatures you control can't have -1/-1 counters put on them."
  ...HASHATON_G3_STATIC_RULES,
  ...CANT_BE_SACRIFICED_STATIC_RULES,
  // Painbow deck, group 1 (Transguild Courier): "~ is all colors."
  ...ALL_COLORS_STATIC_RULES,
  ...SET_LAND_TYPES_STATIC_RULES,
  ...COMMANDER_COLOR_STATIC_RULES,
  // Bell Borca, Spectral Sergeant: "Note the mana value of each card as it's put into exile."
  ...NOTES_EXILE_STATIC_RULES,
  // Quantum Quandrix deck (Ruxa, Patient Professor): "For each creature you control with no abilities, you may have that creature assign its combat damage as though it weren't blocked."
  ...FOR_EACH_UNBLOCKED_STATIC_RULES,
  // Issue 139 (Indomitable Might): "Enchanted creature's controller may have it assign its combat damage as though it weren't blocked."
  ...ATTACHED_ASSIGN_AS_UNBLOCKED_STATIC_RULES,
  // Psemilla deck, issue 1165 (Oppressive Rays): "Enchanted creature can't attack or block unless its controller pays {3}." and "Activated abilities of enchanted creature cost {3} more to activate."
  ...ATTACHED_TAXES_STATIC_RULES,
  // Issue 139 (Umbra Mystic): "Auras attached to permanents you control have umbra armor."
  ...UMBRA_ARMOR_GROUP_STATIC_RULES,
  // Mocking Doppelganger: "Other creatures with the same name as ~ are goaded."
  ...SAME_NAME_GOADED_STATIC_RULES,
  ...TEN_MASTERS_STATIC_RULES,
  // Baeloth Barrityl: "Creatures your opponents control with power less than ~'s power are goaded."
  ...POWER_LESS_GOADED_STATIC_RULES,
  ...OPPONENTS_PARITY_CANT_BLOCK_STATIC_RULES,
  // Issue 26 (the Danitha deck, D-428): "Equip abilities you activate that target enchanted creature cost {3} less to activate."
  ...DANITHA_G3_STATIC_RULES,
  // Draconic Destruction deck, group 4 (Dragonkin Berserker): "Boast abilities you activate cost {1} less to activate for each Dragon you control."
  ...BOAST_COST_REDUCTION_STATIC_RULES,
  ...CYCLING_COST_STATIC_RULES,
  ...BLITZ_GRANT_STATIC_RULES,
  ...COMMANDER_COST_STATIC_RULES,
  // Limit Break deck, group 4 (Professor Hojo): "The first activated ability you activate during your turn that targets a creature you control costs {2} less to activate."
  ...LIMIT_BREAK_G4_STATIC_RULES,
  ...GRAND_LARCENY_C_STATIC_RULES,
  // Fblthp, Lost on the Range: "The top card of your library has plot. ..." and "You may plot nonland cards from the top of your library."
  ...PLOT_LIBRARY_STATIC_RULES,
  // Ranar the Ever-Watchful: "The first card you foretell each turn costs {0} to foretell."
  ...FORETELL_FIRST_FREE_STATIC_RULES,
  // Issue 41 (the Gisa deck, D-461): "Activated abilities of creature cards in your graveyard cost {1} less to activate."
  ...GISA_G4_STATIC_RULES,
  // Veloci-Ramp-Tor deck, group B (issue 137): "If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage."
  ...VELOCI_B_STATIC_RULES,
  // Teenage Mutant Ninja Turtles Commander deck (Vigor): "If damage would be dealt to another creature you control, prevent that damage. Put a +1/+1 counter on that creature for each 1 damage prevented this way."
  ...PREVENT_COUNTERS_STATIC_RULES,
  // Wade into Battle deck (Hostility): a spell's damage to an opponent prevented, a token for each 1 damage.
  ...PREVENT_TOKENS_STATIC_RULES,
  // Khârn the Betrayer: "If damage would be dealt to ~, prevent that damage and an opponent of your choice gains control of it."
  ...PREVENT_GIVE_CONTROL_STATIC_RULES,
  // Heart-Shaped Herb: "If a source an opponent controls would deal damage to you, prevent 1 of that damage."
  ...PREVENT_N_STATIC_RULES,
  // Champion Lancer, Argothian Pixies: "Prevent all damage that would be dealt to ~ by creatures."
  ...PREVENT_BY_SOURCE_STATIC_RULES,
  // Food and Fellowship deck, group B (Sam): "Activated abilities of Foods you control cost {1} less to activate."
  ...PERMANENT_ABILITY_COST_STATIC_RULES,
  // Prismari deck, group 1 (D-641): "~ costs {2}{R} more to cast for each target beyond the first.".
  ...PRISMARI_G1_STATIC_RULES,
  // First Flight deck (D-149): "Spells your opponents cast that target ~ cost {2} more to cast."
  ...SKYBONDER_STATIC_RULES,
  // Explorers of the Deep deck (Kopala, Warden of Waves): the same tax for a kind of permanent, on spells and on activated abilities.
  ...KOPALA_STATIC_RULES,
  // Galadriel deck, group 3 (issue 43): "~ saddles Mounts and crews Vehicles as though its power were 2 greater."
  ...GALADRIEL_G3_STATIC_RULES,
  // Buckle Up deck (issue 176): "~ crews Vehicles as though its power were 2 greater."
  ...CREW_BONUS_STATIC_RULES,
  // Issue 145 (Hatsune Miku deck): "Creature spells you cast have demonstrate."
  ...SPELL_KEYWORD_GRANT_STATIC_RULES,
  ...EXILE_SPELL_GRANT_STATIC_RULES,
  // Most Wanted deck, group 2 (Rain of Riches): "The first spell you cast each turn that mana from a Treasure was spent to cast has cascade."
  ...TREASURE_SPELL_GRANT_STATIC_RULES,
  // Maestros Massacre deck (Anhelo, the Painter): "The first instant or sorcery spell you cast each turn has casualty 2."
  ...CASUALTY_SPELL_GRANT_STATIC_RULES,
  // Arcane Maelstrom deck (Wort, the Raidmother): "Each red or green instant or sorcery spell you cast has conspire."
  ...CONSPIRE_SPELL_GRANT_STATIC_RULES,
  // Issue 133 (the Sliver Swarm deck, group B): the legend rule that does not apply, a chosen type for groups, Encore for the cards of a graveyard.
  ...SLIVER_LORDS_STATIC_RULES,
  // Everyone's Invited deck (issue 142), group 1: "Creatures you control are the chosen type in addition to their other types."
  ...ARCANE_ADAPTATION_STATIC_RULES,
];
