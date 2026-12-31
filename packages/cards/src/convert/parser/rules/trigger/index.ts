/**
 * Trigger rules (CR 603): the condition of a triggered ability, read from the words between
 * "When", "Whenever" or "At" and the first comma. One rule per event (enters, dies, attacks,
 * becomes tapped, landfall, sacrifice, the beginning of a step; the events of stage P18, D-111, are
 * in `events.ts`: the other steps and phases, a card drawn, combat damage dealt, leaving the
 * battlefield) and `trigger.or` for one subject
 * with several events ("~ enters or attacks"), which lowers to one engine ability per event
 * (CR 603.2c: it triggers once each time one of the events occurs).
 *
 * The segmenter hands over only the condition: the trigger word is read by the segmenter, and
 * `parseAbility` checks that "At" goes with a step trigger and nothing else does.
 */

import {
  choice,
  fail,
  literal,
  many,
  map,
  optional,
  type Parser,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrFilter, IrNoun, IrTrigger, Span } from '../../ir/types';
import { romanValue } from '../../roman';
import { spellPhrase, withoutZone } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { ABOLETH_TRIGGER_RULES } from './aboleth';
import { ACTIVATES_ABILITY_TRIGGER_RULES } from './activates-ability';
import { ANGEL_TRIGGER_RULES } from './angels';
import { ARTIFACT_TRIGGER_RULES } from './artifacts';
import { ATTACHED_OR_ANOTHER_TRIGGER_RULES } from './attached-or-another';
import { ATTACK_A_PLAYER_TRIGGER_RULES } from './attack-a-player';
import { ATTACKS_YOU_OR_WALKERS_TRIGGER_RULES } from './attacks-you-or-walkers';
import { AVENGERS_TRIGGERS_TRIGGER_RULES } from './avengers-triggers';
import { BLOCKED_BY_TRIGGER_RULES, BLOCKS_OR_BLOCKED_BY_TRIGGER_RULES } from './blocked-by';
import { BRAINSTEALER_G9_TRIGGER_RULES } from './brainstealer-g9';
import { CAST_ABOVE_EXPERIENCE_TRIGGER_RULES } from './cast-above-experience';
import { CAST_AND_DRAW_TRIGGER_RULES } from './cast-and-draw';
import { CAST_CHOSEN_NUMBER_TRIGGER_RULES } from './cast-chosen-number';
import { CAST_DURING_TURN_TRIGGER_RULES } from './cast-during-turn';
import { CAST_NOT_FROM_EXILE_TRIGGER_RULES } from './cast-not-from-exile';
import { CAST_OR_ACTIVATE_SELF_TRIGGER_RULES } from './cast-or-activate-self';
import { CAST_WHILE_TRIGGER_RULES } from './cast-while';
import { CLASH_TRIGGER_RULES } from './clash';
import { CLASS_TRIGGER_RULES } from './class';
import { COIN_FLIP_TRIGGER_RULES } from './coin-flip';
import { COMMANDER_ZONE_TRIGGER_RULES } from './commander-zone';
import { CONNIVES_TRIGGER_RULES } from './connives';
import { CONTROL_TRIGGER_RULES } from './control';
import { CONTROL_GAIN_TRIGGER_RULES } from './control-gain';
import { COUNTERS_REMOVED_TRIGGER_RULES } from './counters-removed';
import { CREATURE_DEALS_DAMAGE_TO_SELF_TRIGGER_RULES } from './creature-deals-damage-self';
import { DAMAGE_BATCH_TRIGGER_RULES } from './damage-batch';
import { DAMAGE_BATCH_SUBTYPES_TRIGGER_RULES } from './damage-batch-subtypes';
import { DAMAGE_PREVENTED_TRIGGER_RULES } from './damage-prevented';
import { DEALS_DAMAGE_TRIGGER_RULES } from './deals-damage';
import { DEALT_DAMAGE_BY_DIES_TRIGGER_RULES } from './dealt-damage-by-dies';
import { DEATH_TOLL_B_TRIGGER_RULES } from './death-toll-b';
import { DEATH_TOLL_D_TRIGGER_RULES } from './death-toll-d';
import { DESTROYED_BY_TRIGGER_RULES } from './destroyed-by';
import { DINOSAUR_TRIGGER_RULES } from './dinosaurs';
import { DRAGON_TRIGGER_RULES } from './dragons';
import { EDHREC_TRIGGER_RULES } from './edhrec';
import { ENCHANTED_MANA_TRIGGER_RULES } from './enchanted-mana';
import { ENCHANTED_OR_ENCHANTMENT_TRIGGER_RULES } from './enchanted-or-enchantment';
import { ENCHANTED_PLAYER_TRIGGER_RULES } from './enchanted-player';
import { ENERGY_GAINED_TRIGGER_RULES } from './energy-gained';
import { ENTERS_AND_ATTACKS_TRIGGER_RULES } from './enters-and-attacks';
import { EVENT_TRIGGER_RULES } from './events';
import { EVOLVES_TRIGGER_RULES } from './evolves';
import { EXERT_TRIGGER_RULES } from './exert';
import { EXILE_BATCH_TRIGGER_RULES } from './exile-batch';
import { EXILE_CAST_TRIGGER_RULES } from './exile-cast';
import { EXILE_COUNTER_TRIGGER_RULES } from './exile-counter';
import { EXPEND_TRIGGER_RULES } from './expend';
import { EXPLORES_TRIGGER_RULES } from './explores';
import { FIGHTS_TRIGGER_RULES } from './fights';
import { FINAL_CHAPTER_TRIGGER_RULES } from './final-chapter';
import { FLINT_TRIGGER_RULES } from './flint';
import { FORTIFIED_MANA_TRIGGER_RULES } from './fortified-mana';
import { GALADRIEL_G1_TRIGGER_RULES } from './galadriel-g1';
import { GALADRIEL_G3_TRIGGER_RULES } from './galadriel-g3';
import { GIFT_TRIGGER_RULES } from './gift';
import { GISA_G2_TRIGGER_RULES } from './gisa-g2';
import { GOADED_BATCH_TRIGGER_RULES } from './goaded-batch';
import { GRAVEYARD_EVENTS_TRIGGER_RULES } from './graveyard-events';
import { HASHATON_G1_TRIGGER_RULES } from './hashaton';
import { HASHATON_G9_TRIGGER_RULES } from './hashaton-g9';
import { HOFRI_TRIGGER_RULES } from './hofri';
import { HYLDA_G1_TRIGGER_RULES } from './hylda-g1';
import { JESKAI_CASTFREE_TRIGGER_RULES } from './jeskai-castfree';
import { KORVOLD_TRIGGER_RULES } from './korvold';
import { LEAVES_BATCH_TRIGGER_RULES } from './leaves-batch';
import { LIMIT_BREAK_G4_TRIGGER_RULES } from './limit-break-g4';
import { LOOT_DISPUTE_TRIGGER_RULES } from './loot-dispute';
import { LOSE_GAME_TRIGGER_RULES } from './lose-game';
import { MARDU_SURGE_TRIGGER_RULES } from './mardu-surge';
import { MILL_TRIGGER_RULES } from './mill';
import { MIND_FLAYARRRS_G8_TRIGGER_RULES } from './mind-flayarrrs-g8';
import { MONARCH_TRIGGER_RULES } from './monarch';
import { MUTATES_TRIGGER_RULES } from './mutates';
import { NECRON_TRIGGER_RULES } from './necron';
import { NONCOMBAT_DAMAGE_TRIGGER_RULES } from './noncombat-damage';
import { NOT_OWNED_DIES_TRIGGER_RULES } from './not-owned-dies';
import { OPPONENT_ATTACKS_TRIGGER_RULES } from './opponent-attacks';
import { OPPONENT_ATTACKS_DRAWS_CASTS_TRIGGER_RULES } from './opponent-attacks-draws-casts';
import { OPPONENT_ATTACKS_YOU_TRIGGER_RULES } from './opponent-attacks-you';
import { OR_SUBJECTS_DAMAGE_TRIGGER_RULES } from './or-subjects-damage';
import { PARTY_TIME_LIBRARY_TRIGGER_RULES } from './party-time-library';
import { PLAYER_ATTACKS_TRIGGER_RULES } from './player-attacks';
import { PLAYER_DEALT_DAMAGE_TRIGGER_RULES } from './player-dealt-damage';
import { PLURAL_SELF_TAP_TRIGGER_RULES } from './plural-self-tap';
import { POWER_HUNGRY_TRIGGER_RULES } from './power-hungry';
import { PRISMARI_G1_TRIGGER_RULES } from './prismari-g1';
import { PROLIFERATE_TRIGGER_RULES } from './proliferate';
import { PUT_WITH_TRIGGER_RULES } from './put-with';
import { QUANDRIX_E_TRIGGER_RULES } from './quandrix-e';
import { RECURSION_TRIGGER_RULES, TRIGGER_SELF_OR_OTHER_LEAVES_TO } from './recursion';
import { REVEAL_DRAWN_TRIGGER_RULES } from './reveal-drawn';
import { RIDERS_C_TRIGGER_RULES } from './riders-c';
import { ROLL_AT_LEAST_TRIGGER_RULES } from './roll-at-least';
import { ROOM_TRIGGER_RULES } from './room';
import { SACRIFICE_AND_GRAVEYARD_TRIGGER_RULES } from './sacrifice-and-graveyard';
import { SACRIFICES_OR_DISCARDS_TRIGGER_RULES } from './sacrifice-or-discards';
import { SACRIFICE_SELF_TRIGGER_RULES, TRIGGER_ENTERS_AND_SACRIFICE_SELF } from './sacrifice-self';
import { SEARCHES_TRIGGER_RULES } from './searches';
import { SELF_OR_COMMANDER_ALONE_TRIGGER_RULES } from './self-or-commander-alone';
import { SOURCE_DAMAGE_TRIGGER_RULES } from './source-damage';
import { TRIGGER_STATE_CONTROL } from './state-control';
import {
  attachedSubject,
  isPlainLandYouControl,
  makeNoun,
  objectSubject,
  permanentOrAttachedSubject,
  stepOwner,
  triggerSubject,
  youNoun,
} from './subjects';
import { SUSPECT_TRIGGER_RULES } from './suspect';
import { TEN_MOM_TRIGGER_RULES } from './ten-mom';
import { TIMEY_TRIGGER_RULES, TRIGGER_SELF_UNTAPPED_IN_UNTAP_STEP } from './timey';
import { TOP1500_G6_TRIGGER_RULES } from './top1500-g6';
import { TOTAL_POWER_TRIGGER_RULES } from './total-power';
import { TRANSFORMS_TRIGGER_RULES } from './transforms';
import { TROYAN2_TRIGGER_RULES } from './troyan2';
import { TURN_FACE_UP_TRIGGER_RULES } from './turn-face-up';
import { UNBLOCKED_TRIGGER_RULES } from './unblocked';
import { UNBOUND_I_TRIGGER_RULES } from './unbound-i';
import { VIRTUE_AURA_TRIGGER_RULES } from './virtue-auras';
import { VOTING_TRIGGER_RULES } from './voting';
import { VRASKA_TRIGGER_RULES } from './vraska';
import { WHILE_IN_GRAVEYARD_TRIGGER_RULES } from './while-in-graveyard';
import { YOU_OR_PERMANENT_TARGETED_TRIGGER_RULES } from './you-or-permanent-targeted';

type EventName =
  | 'enters'
  | 'dies'
  | 'attacks'
  | 'becomesTapped'
  | 'becomesUntapped'
  // CR 701.37 (Monstrosity): "becomes monstrous".
  | 'becomesMonstrous'
  // CR 702.112 (Renown): "becomes renowned".
  | 'becomesRenowned'
  // CR 702.122e: "becomes crewed" (a crew ability of the Vehicle resolves).
  | 'becomesCrewed'
  // CR 701.40b, 708.8: "is turned face up".
  | 'turnedFaceUp'
  | 'blocks'
  | 'becomesBlocked'
  // CR 509.1h: "attacks and isn't blocked", for `trigger.attacks-unblocked` only.
  | 'becomesUnblocked'
  // Grave Danger (issue 159, Vela the Night-Clad): "leaves the battlefield", for `trigger.or-subjects` only.
  | 'leavesBattlefield'
  // CR 700.4 (Three Tree Scribe): "leaves the battlefield without dying", for `trigger.or-subjects` only.
  | 'leavesWithoutDying'
  // Misfortune Teller (CR 510.2, 603.2c): "deals combat damage to a player", for the alternatives of `trigger.or` only.
  | 'dealsCombatDamageToPlayer'
  // Stage P36 (D-178): "becomes the target of a spell", for the alternatives of `trigger.or` only.
  | 'becomesTargetSpell'
  // Exit from Exile deck (Tectonic Giant): "becomes the target of a spell an opponent controls", for the alternatives of `trigger.or` only.
  | 'becomesTargetSpellOpponent';

/** The words of each event after its subject (the 2024 wording drops "the battlefield"). */
const EVENT_WORDS: Readonly<Record<EventName, Parser<EventName>>> = {
  enters: map(
    choice(literal(' enters the battlefield'), literal(' enters')),
    (): EventName => 'enters',
  ),
  // CR 700.4: "dies" means "is put into a graveyard from the battlefield", in either wording.
  dies: map(
    pattern(/ (?:dies|is put into a graveyard from the battlefield)(?![\p{L}\p{N}])/iu),
    (): EventName => 'dies',
  ),
  attacks: map(pattern(/ attacks(?![\p{L}\p{N}])/iu), (): EventName => 'attacks'),
  becomesTapped: map(
    pattern(/ becomes tapped(?![\p{L}\p{N}])/iu),
    (): EventName => 'becomesTapped',
  ),
  // Stage P49 (D-206, CR 701.26a): "becomes untapped".
  becomesUntapped: map(
    pattern(/ becomes untapped(?![\p{L}\p{N}])/iu),
    (): EventName => 'becomesUntapped',
  ),
  // CR 701.37a, 701.37b: "becomes monstrous" (once when the monstrosity action makes the permanent monstrous).
  becomesMonstrous: map(
    pattern(/ becomes monstrous(?![\p{L}\p{N}])/iu),
    (): EventName => 'becomesMonstrous',
  ),
  // CR 702.112a, 702.112b: "becomes renowned" (once when renown makes the creature renowned).
  becomesRenowned: map(
    pattern(/ becomes renowned(?![\p{L}\p{N}])/iu),
    (): EventName => 'becomesRenowned',
  ),
  // CR 702.122e: "becomes crewed" means a crew ability of the Vehicle resolves.
  becomesCrewed: map(
    pattern(/ becomes crewed(?![\p{L}\p{N}])/iu),
    (): EventName => 'becomesCrewed',
  ),
  // CR 701.40b, 708.8: "is turned face up" (a face-down permanent turned face up, the special action).
  turnedFaceUp: map(
    pattern(/ is turned face up(?![\p{L}\p{N}])/iu),
    (): EventName => 'turnedFaceUp',
  ),
  // Stage P21 (CR 509.3a, 509.3c): "blocks" once for each creature declared as a blocker, "becomes
  // blocked" once for each attacking creature a blocker is declared for. "Blocks a creature" and "becomes
  // blocked by a creature" (CR 509.3b, 509.3d) trigger once for each creature blocked or blocking, which
  // is another event: the words after "blocks" or "becomes blocked" are left unread, so they do not match.
  blocks: map(pattern(/ blocks(?![\p{L}\p{N}])/iu), (): EventName => 'blocks'),
  becomesBlocked: map(
    pattern(/ becomes blocked(?![\p{L}\p{N}])/iu),
    (): EventName => 'becomesBlocked',
  ),
  // CR 509.1h, 603.2: "attacks and isn't blocked": an attacking creature that no creature was declared to block (not "attacks and is blocked", "attacks and isn't blocked by ...").
  becomesUnblocked: map(
    pattern(/ attacks and isn['’]t blocked(?![\p{L}\p{N}])(?! by)/iu),
    (): EventName => 'becomesUnblocked',
  ),
  // CR 603.6c: "leaves the battlefield" (a permanent that goes to another zone, wherever it went).
  leavesBattlefield: map(
    pattern(/ leaves the battlefield(?![\p{L}\p{N}])/iu),
    (): EventName => 'leavesBattlefield',
  ),
  // CR 700.4: "leaves the battlefield without dying": any zone but a graveyard.
  leavesWithoutDying: map(
    pattern(/ leaves the battlefield without dying(?![\p{L}\p{N}])/iu),
    (): EventName => 'leavesWithoutDying',
  ),
  // CR 120.2a, 510.2: "deals combat damage to a player" (the engine's `dealsCombatDamage` to a player), one event of an "or" list.
  dealsCombatDamageToPlayer: map(
    pattern(/ deals combat damage to a player(?![\p{L}\p{N}])(?! or(?! dies(?![\p{L}\p{N}])))/iu),
    (): EventName => 'dealsCombatDamageToPlayer',
  ),
  // CR 603.2, 601.2c: "becomes the target of a spell" (a spell, not an ability: the engine's `becomesTarget` with `spellOnly`).
  becomesTargetSpell: map(
    pattern(/ becomes the target of a spell(?![\p{L}\p{N}])(?! or ability)/iu),
    (): EventName => 'becomesTargetSpell',
  ),
  becomesTargetSpellOpponent: map(
    pattern(/ becomes the target of a spell an opponent controls(?![\p{L}\p{N}])/iu),
    (): EventName => 'becomesTargetSpellOpponent',
  ),
};

const ANY_EVENT = choice(
  EVENT_WORDS.enters,
  EVENT_WORDS.dies,
  EVENT_WORDS.attacks,
  EVENT_WORDS.becomesTapped,
  EVENT_WORDS.becomesUntapped,
  EVENT_WORDS.blocks,
  EVENT_WORDS.becomesBlocked,
);

/** The events of `trigger.or-subjects`: those of `ANY_EVENT` and "leaves the battlefield" (CR 603.6c). */
// CR 701.40b (Experiment Twelve, True Identity): "~ or another creature you control is turned face up".
const OR_SUBJECTS_EVENT = choice(
  ANY_EVENT,
  EVENT_WORDS.leavesWithoutDying,
  EVENT_WORDS.leavesBattlefield,
  EVENT_WORDS.turnedFaceUp,
  // Komainu Battle Armor (issue 147, CR 510.2, 603.2c): "~ or equipped creature deals combat damage to a player".
  EVENT_WORDS.dealsCombatDamageToPlayer,
);

/** The events of `trigger.or`: those of any trigger of one subject, and (stage P36, D-178) "becomes the target of a spell". */
// CR 701.37a (Protector of the Wastes): "enters or becomes monstrous".
const OR_EVENT = choice(
  ANY_EVENT,
  EVENT_WORDS.becomesTargetSpellOpponent,
  EVENT_WORDS.becomesTargetSpell,
  EVENT_WORDS.becomesMonstrous,
  EVENT_WORDS.becomesRenowned,
  EVENT_WORDS.dealsCombatDamageToPlayer,
  // Deadwood Treefolk (CR 603.6c, 603.10a): "enters or leaves the battlefield", the second a leaves-the-battlefield ability that looks back in time.
  EVENT_WORDS.leavesBattlefield,
);

function trigger(
  rule: string,
  span: { start: number; end: number },
  event: string,
  parts: {
    subject?: IrNoun;
    actor?: IrNoun;
    recipient?: IrNoun;
    alternatives?: readonly IrTrigger[];
    firstEachTurn?: true;
  } = {},
): IrTrigger {
  // Tectonic Giant: "becomes the target of a spell an opponent controls": the spell's controller is an opponent of the controller of the ability.
  if (event === 'becomesTargetSpellOpponent') {
    return {
      kind: 'trigger',
      event: 'becomesTarget',
      spellOnly: true,
      args: {},
      ...parts,
      actor: makeNoun(rule, span, 'eachOpponent', { raw: 'an opponent' }),
      span,
      rule,
    };
  }
  // CR 700.4: "leaves the battlefield without dying" is the event `leavesBattlefield` to any zone but a graveyard.
  if (event === 'leavesWithoutDying') {
    return {
      kind: 'trigger',
      event: 'leavesBattlefield',
      withoutDying: true,
      args: {},
      ...parts,
      span,
      rule,
    };
  }
  // CR 120.2a, 510.2: "deals combat damage to a player" is the event `dealsCombatDamage` to a player.
  if (event === 'dealsCombatDamageToPlayer') {
    return {
      kind: 'trigger',
      event: 'dealsCombatDamage',
      damaged: 'player',
      args: {},
      ...parts,
      span,
      rule,
    };
  }
  // "becomes the target of a spell" is the event `becomesTarget` for spells only.
  if (event === 'becomesTargetSpell') {
    return {
      kind: 'trigger',
      event: 'becomesTarget',
      spellOnly: true,
      args: {},
      ...parts,
      span,
      rule,
    };
  }
  return { kind: 'trigger', event, args: {}, ...parts, span, rule };
}

/** The first words of a subject that may also be the permanent an Aura or Equipment is attached to. */
const ATTACHABLE_LEADING = ['~', 'another', 'a', 'an', 'your', 'equipped', 'enchanted'];

/** A rule for one event of one subject: "<subject> enters", "<subject> dies", ... */
function singleEvent(
  id: string,
  event: EventName,
  more: {
    readonly examples: readonly string[];
    readonly rejects: readonly string[];
    readonly cites: readonly string[];
  },
) {
  return defineRule<IrTrigger>({
    id,
    family: 'trigger',
    leading: event === 'enters' ? ['~', 'another', 'a', 'an', 'your'] : ATTACHABLE_LEADING,
    ...more,
    parse: (ctx, pos) => {
      const r = sequence(
        // Landfall is its own event: "a land you control enters" is read by `trigger.landfall`.
        event === 'enters'
          ? satisfy(triggerSubject(id), (s) => !isPlainLandYouControl(s))
          : // "equipped creature dies", "enchanted creature attacks" (stage P18, D-111).
            permanentOrAttachedSubject(id),
        EVENT_WORDS[event],
      )(ctx, pos);
      if (!r.ok) return r;
      return {
        ok: true,
        value: trigger(id, { start: pos, end: r.pos }, event, { subject: r.value[0] }),
        pos: r.pos,
      };
    },
  });
}

/** `trigger.enters`: "~ enters", "another creature you control enters" (CR 603.6a). */
export const TRIGGER_ENTERS = singleEvent('trigger.enters', 'enters', {
  cites: ['CR 603.6a (Handling Triggered Abilities)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    '~ enters',
    '~ enters the battlefield',
    'another creature you control enters',
    'a creature enters',
    // CR 205.3m (Sword of the Squeak): a list of creature types with commas, one subject.
    'a Hamster, Mouse, Rat, or Squirrel you control enters',
  ],
  rejects: [
    'a land you control enters',
    '~ enters tapped',
    '~ enters or attacks',
    '~ dies',
    'you enter',
    'the beginning of your upkeep',
  ],
});

/**
 * `trigger.permanent-put-into-graveyard`: "a permanent you control is put into a graveyard" (issue 105, Aetherworks Marvel; CR 700.4, 603.6c: a permanent can only be put into a graveyard from the
 * battlefield, so this is the event "dies" names). Only "a permanent you control": a card put into a graveyard from another zone is another event. Not read: "from anywhere", another noun, "~".
 */
export const TRIGGER_PERMANENT_PUT_INTO_GRAVEYARD = defineRule<IrTrigger>({
  id: 'trigger.permanent-put-into-graveyard',
  family: 'trigger',
  leading: ['a'],
  cites: ['CR 700.4 (General)', 'CR 603.6c (Handling Triggered Abilities)'],
  examples: ['a permanent you control is put into a graveyard'],
  rejects: [
    'a permanent you control is put into a graveyard from anywhere',
    'a creature you control is put into a graveyard',
    '~ is put into a graveyard',
    'a permanent you control is put into a graveyard from the battlefield',
    'permanents you control are put into a graveyard',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/a permanent you control is put into a graveyard(?![\p{L}\p{N}]| from)/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { controller: 'you', raw: 'permanent' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: 'trigger.permanent-put-into-graveyard',
    };
    return {
      ok: true,
      value: trigger('trigger.permanent-put-into-graveyard', span, 'dies', { subject }),
      pos: r.pos,
    };
  },
});

/**
 * `trigger.permanent-put-into-opponents-graveyard`: "a permanent is put into an opponent's graveyard" (Patron of the Nezumi; CR 700.4, 404.1, 603.10a): any permanent, a token
 * included, that dies and is owned by another player than the controller of the ability. A card put there from another zone is not a permanent and does not count.
 */
export const TRIGGER_PERMANENT_PUT_INTO_OPPONENTS_GRAVEYARD = defineRule<IrTrigger>({
  id: 'trigger.permanent-put-into-opponents-graveyard',
  family: 'trigger',
  leading: ['a'],
  cites: [
    'CR 700.4 (General)',
    'CR 404.1 (Graveyard)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: ["a permanent is put into an opponent's graveyard"],
  rejects: [
    "a card is put into an opponent's graveyard",
    "a permanent is put into an opponent's graveyard from anywhere",
    'a permanent is put into a graveyard',
    'a permanent is put into your graveyard',
    "a creature is put into an opponent's graveyard",
    "permanents are put into an opponent's graveyard",
  ],
  parse: (ctx, pos) => {
    const r = pattern(/a permanent is put into an opponent['’]s graveyard(?![\p{L}\p{N}]| from)/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const rule = 'trigger.permanent-put-into-opponents-graveyard';
    const subject = makeNoun(rule, span, 'a', { raw: 'permanent' });
    return {
      ok: true,
      value: { ...trigger(rule, span, 'dies', { subject }), by: 'opponent' },
      pos: r.pos,
    };
  },
});

/** `trigger.dies`: "~ dies", "a creature you control dies" (CR 700.4, 603.6c, 603.10a). */
export const TRIGGER_DIES = singleEvent('trigger.dies', 'dies', {
  cites: [
    'CR 700.4 (General)',
    'CR 603.6c (Handling Triggered Abilities)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: [
    '~ dies',
    'another creature you control dies',
    'a creature dies',
    '~ is put into a graveyard from the battlefield',
    'another creature or artifact you control is put into a graveyard from the battlefield',
    'equipped creature dies',
    'enchanted creature dies',
  ],
  rejects: [
    '~ dies or attacks',
    '~ die',
    'you dies',
    '~ is put into a graveyard from anywhere',
    '~ is put into a graveyard',
    '~ is put into your graveyard from the battlefield',
    '~ is put into a graveyard from the battlefield or attacks',
    'equipped creature die',
    'equipped creatures die',
    'equipped creature dies or attacks',
  ],
});

/** `trigger.attacks`: "~ attacks", "a creature you control attacks" (CR 508.1, 508.2a). */
export const TRIGGER_ATTACKS = singleEvent('trigger.attacks', 'attacks', {
  cites: ['CR 508.1 (Declare Attackers Step)', 'CR 508.2a (Declare Attackers Step)'],
  examples: [
    '~ attacks',
    'another creature you control attacks',
    'a creature you control attacks',
    'equipped creature attacks',
    'enchanted creature attacks',
  ],
  rejects: [
    '~ attacks or dies',
    '~ attack',
    '~ attacks you',
    'you attack',
    'equipped creature attack',
  ],
});

/**
 * `trigger.attacks-you`: "a creature attacks you or a planeswalker you control", "a creature attacks you", "another
 * creature attacks you" (stage P29, D-133, CR 508.1b: a creature is declared as attacking a player or a planeswalker
 * or a battle; "you" is the player who controls the ability, and a planeswalker they control is not "you"). The
 * subject is the attacker, an object of a kind: "that creature's controller" in the body is the attacking player.
 */
export const TRIGGER_ATTACKS_YOU = defineRule<IrTrigger>({
  id: 'trigger.attacks-you',
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an'],
  cites: [
    'CR 508.1b (Declare Attackers Step)',
    'CR 506.3 (Combat Phase)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: [
    'a creature attacks you or a planeswalker you control',
    'a creature attacks you',
    'another creature attacks you',
    'a creature with flying attacks you or a planeswalker you control',
    'a nontoken creature attacks you',
    'a creature attacks one of your opponents',
    'a creature attacks one of your opponents or a planeswalker an opponent controls',
    // Kaalia of the Vast (CR 508.1b): the same as "one of your opponents", a player and not a planeswalker.
    '~ attacks an opponent',
    '~ attacks a player',
    'a creature you control attacks a player',
    // Namor: the player attacked has more life than you.
    '~ attacks a player who has more life than you',
    // Curse of Predation, Curse of the Forsaken (CR 303.4m).
    'a creature attacks enchanted player',
  ],
  rejects: [
    '~ attacks a player and',
    '~ attacks an opponent with the most life',
    '~ attacks an opponent or a planeswalker they control',
    '~ attacks a players',
    '~ attacks a player or',
    'a creature attacks one of your opponent',
    'a creature attacks one of your opponents or a planeswalker an opponent controls and',
    'a creature attacks one of your opponents or a planeswalker an opponent control',
    'a creature attacks one of your opponents and',
    'a creature attacks',
    'a creature attacks you or',
    'a creature attacks you or a planeswalker',
    'a creature attacks you or a planeswalker you control or dies',
    'a creature attack you',
    'a creature attacks you alone',
    'a creature attacks you and',
    'a creature attacks target player',
    'a creature attacks enchanted player or a planeswalker they control',
    'a creature attacks enchanted players',
    'you attack you',
    '~ attacks a player who has more life than you and',
    '~ attacks a player who has more life than another player',
    '~ attacks a player who has less life than you',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      triggerSubject('trigger.attacks-you'),
      choice(
        map(
          pattern(/ attacks you or a planeswalker you control(?![\p{L}\p{N}])/iu),
          () => 'youOrPlaneswalkers' as const,
        ),
        map(pattern(/ attacks you(?![\p{L}\p{N}]| or )/iu), () => 'you' as const),
        // Curse of Predation (CR 303.4m, 508.1b): the player the Aura enchants, as a player.
        map(
          pattern(/ attacks enchanted player(?![\p{L}\p{N}'’]| (?:and|or)(?![\p{L}\p{N}]))/iu),
          () => 'enchantedPlayer' as const,
        ),
        // CR 508.1b, 508.6, 603.2 (Shredder, Shadow Master): a creature declared as attacking a player, not a planeswalker or a battle.
        // Namor (CR 603.2, 119.1): "attacks a player who has more life than you", a condition of the event itself.
        map(
          pattern(/ attacks a player who has more life than you(?![\p{L}\p{N}'’])/iu),
          () => 'playerMoreLife' as const,
        ),
        map(
          pattern(/ attacks a player(?![\p{L}\p{N}'’]| (?:and|or)(?![\p{L}\p{N}]))/iu),
          () => 'player' as const,
        ),
        // CR 508.1b, 508.6, 603.2 (Gahiji, Honored One): an opponent as a player, or a planeswalker an opponent controls.
        map(
          pattern(
            / attacks one of your opponents or a planeswalker an opponent controls(?![\p{L}\p{N}'’]| (?:and|or)(?![\p{L}\p{N}]))/iu,
          ),
          () => 'opponentOrPlaneswalkers' as const,
        ),
        // CR 508.1b, 508.6, 603.2 (Calculating Lich): a creature declared as attacking one of the controller's opponents as a player.
        map(
          pattern(/ attacks one of your opponents(?![\p{L}\p{N}'’]| (?:and|or)(?![\p{L}\p{N}]))/iu),
          () => 'opponent' as const,
        ),
        // Kaalia of the Vast (CR 508.1b): "attacks an opponent"; a rider ("with the most life") is not read.
        map(
          pattern(/ attacks an opponent(?![\p{L}\p{N}'’]| (?:and|or|who|with)(?![\p{L}\p{N}]))/iu),
          () => 'opponent' as const,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        ...trigger('trigger.attacks-you', { start: pos, end: r.pos }, 'attacks', {
          subject: r.value[0],
        }),
        at: r.value[1] === 'playerMoreLife' ? 'player' : r.value[1],
        ...(r.value[1] === 'playerMoreLife'
          ? {
              whileCondition: {
                kind: 'condition' as const,
                test: { kind: 'attackedHasMoreLifeThanYou' as const },
                span: { start: pos, end: r.pos },
                rule: 'trigger.attacks-you',
              },
            }
          : {}),
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.attacks-alone`: "~ attacks alone", "a creature you control attacks alone", "equipped creature
 * attacks alone" (CR 506.5: a creature attacks alone if it is the only creature declared as an attacker;
 * stage P21, the engine's `attacks` with `alone`, D-110). It is the event of Exalted, so it is the same
 * event as `trigger.attacks` with the condition said.
 */
export const TRIGGER_ATTACKS_ALONE = defineRule<IrTrigger>({
  id: 'trigger.attacks-alone',
  family: 'trigger',
  leading: ATTACHABLE_LEADING,
  cites: ['CR 506.5 (Combat Phase)', 'CR 508.1 (Declare Attackers Step)'],
  examples: [
    '~ attacks alone',
    'a creature you control attacks alone',
    'another creature you control attacks alone',
    'equipped creature attacks alone',
    'enchanted creature attacks alone',
  ],
  rejects: [
    '~ attacks',
    '~ attack alone',
    '~ attacks alone or dies',
    '~ attacks alone,',
    '~ attacks with another creature',
    '~ is attacking alone',
    '~ and another creature attack alone',
    'you attack alone',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      permanentOrAttachedSubject('trigger.attacks-alone'),
      pattern(/ attacks alone(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        ...trigger('trigger.attacks-alone', { start: pos, end: r.pos }, 'attacks', {
          subject: r.value[0],
        }),
        alone: true,
      },
      pos: r.pos,
    };
  },
});

/** `trigger.becomes-tapped`: "~ becomes tapped" (CR 603.2e: not when it enters tapped). */
export const TRIGGER_BECOMES_TAPPED = singleEvent('trigger.becomes-tapped', 'becomesTapped', {
  cites: ['CR 603.2e (Handling Triggered Abilities)', 'CR 701.26a (Tap and Untap)'],
  examples: [
    '~ becomes tapped',
    'another creature you control becomes tapped',
    'equipped creature becomes tapped',
  ],
  rejects: ['~ becomes untapped', '~ becomes tapped or attacks', '~ becomes the target of a spell'],
});

/** `trigger.becomes-untapped`: "~ becomes untapped" (CR 701.26a, 603.2e: a permanent that untaps; one that enters untapped does not "become" untapped; stage P49, D-206). */
export const TRIGGER_BECOMES_UNTAPPED = singleEvent('trigger.becomes-untapped', 'becomesUntapped', {
  cites: ['CR 701.26a (Tap and Untap)', 'CR 603.2e (Handling Triggered Abilities)'],
  examples: [
    '~ becomes untapped',
    'another creature you control becomes untapped',
    'equipped creature becomes untapped',
  ],
  rejects: ['~ becomes tapped', '~ untaps', '~ becomes untapped or attacks', '~ becomes untap'],
});

/** `trigger.becomes-monstrous`: "~ becomes monstrous" (CR 701.37a, 701.37b, 603.2: the monstrosity action makes the permanent monstrous; the engine's `becomesMonstrous`). */
export const TRIGGER_BECOMES_MONSTROUS = singleEvent(
  'trigger.becomes-monstrous',
  'becomesMonstrous',
  {
    cites: [
      'CR 701.37a (Monstrosity)',
      'CR 701.37b (Monstrosity)',
      'CR 603.2 (Handling Triggered Abilities)',
    ],
    examples: ['~ becomes monstrous', 'another creature you control becomes monstrous'],
    rejects: [
      '~ becomes monster',
      '~ becomes monstrous or attacks',
      '~ becomes tapped',
      '~ becomes monstrous again',
    ],
  },
);

/** `trigger.becomes-renowned`: "~ becomes renowned" (CR 702.112a, 702.112b, 603.2: renown makes the creature renowned; the engine's `becomesRenowned`). */
export const TRIGGER_BECOMES_RENOWNED = singleEvent('trigger.becomes-renowned', 'becomesRenowned', {
  cites: [
    'CR 702.112a (Renown)',
    'CR 702.112b (Renown)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: ['~ becomes renowned', 'a creature you control becomes renowned'],
  rejects: ['~ becomes renown', '~ becomes renowned or attacks', '~ becomes tapped'],
});

/** `trigger.becomes-crewed`: "~ becomes crewed" (Ghost Ark; CR 702.122e: a crew ability of the Vehicle resolves; CR 603.2; the engine's `becomesCrewed`). */
export const TRIGGER_BECOMES_CREWED = singleEvent('trigger.becomes-crewed', 'becomesCrewed', {
  cites: ['CR 702.122e (Crew)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['~ becomes crewed', 'a Vehicle you control becomes crewed'],
  rejects: ['~ becomes crewed or attacks', '~ becomes crew', '~ becomes tapped', '~ crews'],
});

/** `trigger.turned-face-up`: "~ is turned face up", "a permanent you control is turned face up" (CR 701.40b, 708.8, 603.2: the permanent is the same object, now face up; the engine's `turnedFaceUp`). */
export const TRIGGER_TURNED_FACE_UP = singleEvent('trigger.turned-face-up', 'turnedFaceUp', {
  cites: [
    'CR 701.40b (Manifest)',
    'CR 708.8 (Face-Down Spells and Permanents)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: [
    '~ is turned face up',
    'a permanent you control is turned face up',
    'another creature you control is turned face up',
    'a creature is turned face up',
  ],
  rejects: [
    '~ is turned face down',
    '~ is turned face up or attacks',
    '~ turned face up',
    '~ becomes face up',
    'you turn ~ face up',
  ],
});

/**
 * `trigger.blocks`: "~ blocks", "a creature you control blocks", "equipped creature blocks" (CR 509.3a: it
 * triggers once for each creature declared as a blocker, however many creatures it blocks; stage P21, the
 * engine's `blocks`, D-120). "Blocks a creature" and the like are CR 509.3b, a different event, and are not
 * read.
 */
export const TRIGGER_BLOCKS = singleEvent('trigger.blocks', 'blocks', {
  cites: ['CR 509.3a (Declare Blockers Step)', 'CR 509.1g (Declare Blockers Step)'],
  examples: [
    '~ blocks',
    'another creature you control blocks',
    'a creature you control blocks',
    'a creature blocks',
    'equipped creature blocks',
    'enchanted creature blocks',
  ],
  rejects: [
    '~ block',
    '~ blocks a creature',
    '~ blocks target creature',
    '~ blocks or attacks',
    '~ blocks or becomes blocked',
    '~ blocked',
    '~ is blocked',
    'equipped creatures block',
    '~ becomes blocked',
    'you block',
  ],
});

/**
 * `trigger.blocks-a-creature`: "~ blocks a creature", "equipped creature blocks a creature" (CR 509.3b: it triggers once for each attacking creature the creature blocks, and "that
 * creature" of the effect is the one blocked; Brimaz, King of Oreskos; the engine's `blocks` with `blocksCreature`). "Blocks a creature with flying" and "without flying" (CR 702.9a)
 * add the engine's `blockedFilter`. Not read: other keywords, a plural subject, "blocks target creature", "blocks or attacks".
 */
export const TRIGGER_BLOCKS_A_CREATURE = defineRule<IrTrigger>({
  id: 'trigger.blocks-a-creature',
  family: 'trigger',
  leading: ATTACHABLE_LEADING,
  cites: ['CR 509.3b (Declare Blockers Step)', 'CR 509.1g (Declare Blockers Step)'],
  examples: [
    '~ blocks a creature',
    'another creature you control blocks a creature',
    'equipped creature blocks a creature',
    '~ blocks a creature with flying',
    '~ blocks a creature without flying',
  ],
  rejects: [
    '~ blocks',
    '~ blocks a creature with first strike',
    '~ blocks a creature with flying or reach',
    '~ blocks target creature',
    '~ blocks a creature or attacks',
    '~ block a creature',
    '~ blocked a creature',
    '~ blocks a creature and',
    'you block a creature',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      permanentOrAttachedSubject('trigger.blocks-a-creature'),
      pattern(
        /(?: blocks a creature(?![\p{L}\p{N}])(?! (?:with|without|or|and)))| blocks a creature (?:with|without) flying(?![\p{L}\p{N}])(?! or)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const flying = /(with|without) flying$/iu.exec(r.value[1][0]);
    return {
      ok: true,
      value: {
        ...trigger('trigger.blocks-a-creature', { start: pos, end: r.pos }, 'blocks', {
          subject: r.value[0],
        }),
        blocksCreature: true,
        ...(flying === null
          ? {}
          : {
              blockedKeyword: {
                keyword: 'flying' as const,
                without: flying[1]?.toLowerCase() === 'without',
              },
            }),
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.becomes-blocked`: "~ becomes blocked", "a creature you control becomes blocked" (CR 509.3c: it
 * triggers once for each attacking creature that has at least one creature declared as a blocker, however
 * many there are; stage P21, the engine's `becomesBlocked`, D-120). "Becomes blocked by a creature" is CR
 * 509.3d, a different event, and is not read.
 */
export const TRIGGER_BECOMES_BLOCKED = singleEvent('trigger.becomes-blocked', 'becomesBlocked', {
  cites: ['CR 509.3c (Declare Blockers Step)', 'CR 509.1h (Declare Blockers Step)'],
  examples: [
    '~ becomes blocked',
    'another creature you control becomes blocked',
    'a creature you control becomes blocked',
    'equipped creature becomes blocked',
    'enchanted creature becomes blocked',
  ],
  rejects: [
    '~ becomes blocked by a creature',
    '~ becomes blocked by a creature with flying',
    '~ become blocked',
    '~ becomes unblocked',
    '~ becomes blocked or attacks',
    '~ blocks or becomes blocked',
    '~ becomes tapped',
    '~ is blocked',
  ],
});

/**
 * `trigger.attacks-unblocked`: "~ attacks and isn't blocked", "a creature you control attacks and isn't blocked" (CR 509.1h: an attacking creature no creature was declared to block is
 * unblocked; CR 603.2: it triggers as the blockers are declared, once for each such creature). The engine's `becomesUnblocked`; "defending player" of the effect is the player it attacks.
 * Not read: "attacks and is blocked", "attacks and isn't blocked by a creature", "attack and aren't blocked", "attacks or isn't blocked", "becomes unblocked".
 */
export const TRIGGER_ATTACKS_UNBLOCKED = singleEvent(
  'trigger.attacks-unblocked',
  'becomesUnblocked',
  {
    cites: ['CR 509.1h (Declare Blockers Step)', 'CR 603.2 (Handling Triggered Abilities)'],
    examples: [
      "~ attacks and isn't blocked",
      'a creature you control attacks and isn’t blocked',
      "another creature you control attacks and isn't blocked",
    ],
    rejects: [
      '~ attacks and is blocked',
      "~ attacks and isn't blocked by a creature",
      "~ attack and aren't blocked",
      "~ attacks or isn't blocked",
      '~ becomes unblocked',
      "~ attacks and isn't",
      "you attack and isn't blocked",
    ],
  },
);

/**
 * `trigger.or`: one subject with two or more events joined by "or": "~ enters or attacks",
 * "~ attacks or dies". Each event is an ability of its own once lowered (CR 603.2c); a repeated
 * event is not read. A comma list ("enters, attacks, or dies", D-448) is read too: the segmenter keeps the commas between two events in the trigger (`insideEventList`), and the
 * list is "A, B, or C" with the Oxford comma.
 */
export const TRIGGER_OR = defineRule<IrTrigger>({
  id: 'trigger.or',
  family: 'trigger',
  leading: ATTACHABLE_LEADING,
  cites: ['CR 603.2 (Handling Triggered Abilities)', 'CR 603.2c (Handling Triggered Abilities)'],
  examples: [
    '~ enters or attacks',
    '~ enters the battlefield or attacks',
    '~ attacks or dies',
    'another creature you control enters or dies',
    '~ blocks or becomes blocked',
    '~ becomes blocked or blocks',
    '~ attacks or blocks',
    'a creature you control blocks or becomes blocked',
    // Stage P33 (D-150, CR 903.3): a commander is the subject like any object of a kind.
    'a commander you control enters or attacks',
    'your commander enters or attacks',
    // Stage P36 (D-178, CR 603.2): an event that is for spells only.
    '~ attacks or becomes the target of a spell',
    '~ becomes the target of a spell or attacks',
    // D-448 (CR 603.2c): a list of events with commas.
    '~ attacks, blocks, or becomes the target of a spell',
    '~ enters, attacks, or dies',
    'another creature you control attacks, blocks, or dies',
    // Deadwood Treefolk (CR 603.6c): a leaves-the-battlefield event.
    '~ enters or leaves the battlefield',
    // CR 701.37a (Monstrosity), 603.2: the monstrosity action is an event like any other of the subject.
    '~ enters or becomes monstrous',
    // CR 510.2, 603.2c: Misfortune Teller.
    '~ enters or deals combat damage to a player',
    '~ attacks or deals combat damage to a player',
    // Park Heights Maverick: the damage event first, "dies" after it.
    '~ deals combat damage to a player or dies',
    // Wand of Orcus (CR 301.5a, 508.1, 509.1, 603.2c): the creature an Equipment is attached to, as in a trigger of one event.
    'equipped creature attacks or blocks',
    'enchanted creature attacks or blocks',
  ],
  rejects: [
    // The permanent attached to never "enters" while attached (CR 301.5c, 303.4): only the one-event rules read it.
    'equipped creature enters or attacks',
    'equipped creatures attacks or blocks',
    '~ deals combat damage to a player or enters',
    '~ deals combat damage to a player or planeswalker or dies',
    '~ enters or deals combat damage to a player or planeswalker',
    '~ enters or deals combat damage to a creature',
    '~ becomes monstrous or becomes monstrous',
    '~ attacks or becomes the target of a spell or ability',
    '~ becomes the target of a spell or becomes the target of a spell',
    '~ enters',
    '~ enters or enters',
    '~ enters and attacks',
    '~ enters or attacks or',
    '~ enters, attacks',
    '~ enters, attacks or dies',
    '~ enters, or attacks',
    '~ enters, attacks, or',
    '~ enters, attacks, or attacks',
    '~ enters or attacks, or dies',
    '~ attacks, blocks, or becomes the target of a spell or ability',
    '~ blocks or blocks',
    '~ blocks or becomes blocked by a creature',
  ],
  parse: (ctx, pos) => {
    // "A or B [or C]", and (D-448, CR 603.2c) the list of a comma: "A, B, or C", the last joined by ", or".
    const events = satisfy(
      sequence(
        OR_EVENT,
        many(sequence(choice(literal(', or'), literal(' or'), literal(',')), OR_EVENT)),
      ),
      ([first, more]) => {
        const rest = more.map(([, e]) => e);
        if (rest.length === 0 || new Set([first, ...rest]).size !== rest.length + 1) return false;
        const joins = more.map(([join]) => join);
        const allOr = joins.every((j) => j === ' or');
        const commaList =
          rest.length >= 2 &&
          joins.slice(0, -1).every((j) => j === ',') &&
          joins[joins.length - 1] === ', or';
        return allOr || commaList;
      },
    );
    const r = sequence(permanentOrAttachedSubject('trigger.or'), events)(ctx, pos);
    if (!r.ok) return r;
    const [subject, [first, more]] = r.value;
    const rest = more.map(([, e]) => e);
    // "Equipped creature attacks or blocks" (Wand of Orcus): an attached permanent with an event it can have while attached; "enters" is not one.
    if (
      (subject.det === 'enchanted' || subject.det === 'equipped') &&
      [first, ...rest].includes('enters')
    ) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    const alternatives = rest.map((event) => trigger('trigger.or', span, event, { subject }));
    return {
      ok: true,
      value: trigger('trigger.or', span, first, { subject, alternatives }),
      pos: r.pos,
    };
  },
});

/**
 * `trigger.cast-or-enters`: "you cast a blue spell or an Island you control enters" (Staff of the Mind Magus; CR 603.2, 601.2i, 603.6a): two events with one ability, a spell cast
 * by a player and a permanent that enters, each with a subject of its own (CR 603.2c). The ability triggers once for each. Not read: a third event, "or" after the permanent
 * with another event, a permanent that is not described by "you control", a spell cast by another player.
 */
export const TRIGGER_CAST_OR_ENTERS = defineRule<IrTrigger>({
  id: 'trigger.cast-or-enters',
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 601.2i (Casting Spells)',
    'CR 603.6a (Handling Triggered Abilities)',
  ],
  examples: [
    'you cast a blue spell or an Island you control enters',
    'you cast a green spell or a Forest you control enters',
  ],
  rejects: [
    'you cast a blue spell or an Island you control',
    'you cast a blue spell or an Island you control enters or dies',
    'you cast a blue spell or an Island you control enters or',
    'an opponent casts a blue spell or an Island you control enters',
    'you cast a blue spell or you cast a green spell',
    'you cast a blue spell, an Island you control enters',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrTrigger>('trigger', { only: ['trigger.cast'] }),
      literal(' or '),
      triggerSubject('trigger.cast-or-enters'),
      EVENT_WORDS.enters,
    )(ctx, pos);
    if (!r.ok) return r;
    const [cast, , subject] = r.value;
    if (cast.actor?.det !== 'you' || isPlainLandYouControl(subject) || subject.det !== 'a') {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    const enters = trigger('trigger.cast-or-enters', span, 'enters', { subject });
    return {
      ok: true,
      value: { ...cast, rule: 'trigger.cast-or-enters', span, alternatives: [enters] },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.or-subjects`: "~ or another creature dies", "~ or another creature you control
 * enters": two subjects with one event. It is one ability that triggers for either (CR 603.2c),
 * so each subject is an engine ability of its own with the same body, as for `trigger.or`: the
 * event cannot happen to both at once, because "another" excludes this permanent. The second
 * subject must say "another" (without it, "~ or a creature" would be the same creature twice), or be
 * "equipped creature" (Razorfield Ripper, an Equipment creature with reconfigure): an Equipment is never
 * attached to itself (CR 301.5c), so the equipped creature is always another permanent; or "enchanted
 * creature" (Heliod's Emissary, a bestow card): an Aura can't enchant itself (CR 303.4d).
 */
export const TRIGGER_OR_SUBJECTS = defineRule<IrTrigger>({
  id: 'trigger.or-subjects',
  family: 'trigger',
  leading: ['~'],
  cites: ['CR 603.2 (Handling Triggered Abilities)', 'CR 603.2c (Handling Triggered Abilities)'],
  examples: [
    '~ or another creature dies',
    '~ or another creature you control dies',
    '~ or another creature enters',
    '~ or another artifact you control enters',
    '~ or another creature you control attacks',
    '~ or another creature you control leaves the battlefield',
    // Three Tree Scribe (CR 700.4): to any zone but a graveyard.
    '~ or another creature you control leaves the battlefield without dying',
    '~ or another creature you control is turned face up',
    '~ or another permanent you control is turned face up',
    // Razorfield Ripper (issue 114, CR 301.5a, 301.5c, 508.1): this creature, or the creature it is attached to.
    '~ or equipped creature attacks',
    // Komainu Battle Armor (issue 147, CR 510.2, 603.2c): combat damage to a player, one ability for either source.
    '~ or equipped creature deals combat damage to a player',
    // Heliod's Emissary (CR 702.103b, 303.4d): a bestow card, this creature or the creature it enchants as an Aura; an Aura never enchants itself.
    '~ or enchanted creature attacks',
  ],
  rejects: [
    '~ or equipped creature deals combat damage to a player or',
    '~ or equipped creature deals combat damage to an opponent',
    '~ or equipped creatures attacks',
    '~ or enchanted creatures attacks',
    '~ or a creature leaves the battlefield',
    '~ or another creature leaves',
    '~ or another creature you control leaves the battlefield without dyings',
    '~ or a creature dies',
    '~ or another creature',
    '~ or another creature dies or attacks',
    '~ dies',
    'another creature or ~ dies',
    '~ or another creature you control die',
    '~ or another creature becomes the target of a spell',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('~')),
      literal(' or '),
      choice(
        satisfy(objectSubject('trigger.or-subjects'), (n) => n.other),
        // CR 303.4d (Heliod's Emissary, a bestow card): an Aura can't enchant itself, so the enchanted creature is always another permanent too.
        satisfy(attachedSubject(), (n) => n.det === 'equipped' || n.det === 'enchanted'),
      ),
      OR_SUBJECTS_EVENT,
    )(ctx, pos);
    if (!r.ok) return r;
    const [self, , other, event] = r.value;
    const span = { start: pos, end: r.pos };
    const subject = makeNoun('trigger.or-subjects', self.span, 'self', { raw: '~' });
    // CR 603.2 (Komainu Battle Armor): the player hit is the antecedent of "that player" in the body.
    const recipient =
      event === 'dealsCombatDamageToPlayer'
        ? {
            recipient: makeNoun(
              'trigger.or-subjects',
              { start: r.pos - 'a player'.length, end: r.pos },
              'eachPlayer',
              { raw: 'a player' },
            ),
          }
        : {};
    const alternative = trigger('trigger.or-subjects', span, event, {
      subject: other,
      ...recipient,
    });
    return {
      ok: true,
      value: trigger('trigger.or-subjects', span, event, {
        subject,
        ...recipient,
        alternatives: [alternative],
      }),
      pos: r.pos,
    };
  },
});

/**
 * `trigger.self-dies-or-another`: "~ dies or another artifact you control is put into a graveyard from the battlefield" (Scrap Trawler; CR 700.4: "dies" means "is put into a graveyard from the
 * battlefield", CR 603.2c). One ability that triggers for the permanent itself dying and for any other permanent of a kind dying (either wording of the death), so each is an engine ability of
 * its own with the same body, as for `trigger.or-subjects`: "another" excludes this permanent, so one death never triggers both. The first subject is "~"; the second says "another". Not read:
 * a second subject without "another" (it could be this permanent), another first subject, another event, a third clause, "or" after the event.
 */
export const TRIGGER_SELF_DIES_OR_ANOTHER = defineRule<IrTrigger>({
  id: 'trigger.self-dies-or-another',
  family: 'trigger',
  leading: ['~'],
  cites: [
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 700.4 (General)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: [
    '~ dies or another artifact you control is put into a graveyard from the battlefield',
    '~ is put into a graveyard from the battlefield or another artifact is put into a graveyard from the battlefield',
    '~ dies or another creature you control is put into a graveyard from the battlefield',
  ],
  rejects: [
    '~ dies or an artifact you control is put into a graveyard from the battlefield',
    '~ dies or another artifact you control is put into a graveyard',
    '~ dies or another artifact you control attacks',
    '~ dies or another artifact you control is put into a graveyard from the battlefield or attacks',
    '~ dies or another artifact you control is put into a graveyard from the battlefield or another creature is put into a graveyard from the battlefield',
    '~ dies or ~ is put into a graveyard from the battlefield',
    'another artifact you control dies or ~ is put into a graveyard from the battlefield',
    'a creature you control dies or another artifact you control is put into a graveyard from the battlefield',
    '~ dies or another artifact you control are put into a graveyard from the battlefield',
    '~ dies or another artifact you control is put into a graveyard from the battlefield and',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('~')),
      EVENT_WORDS.dies,
      literal(' or '),
      satisfy(objectSubject('trigger.self-dies-or-another'), (n) => n.other),
      // The second death is said as "is put into a graveyard from the battlefield": "another creature dies" in a list is read by `trigger.graveyard-events`.
      map(
        pattern(/ is put into a graveyard from the battlefield(?![\p{L}\p{N}])/iu),
        (): EventName => 'dies',
      ),
      pattern(/(?!\s*(?:or|and)\b)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [self, , , other] = r.value;
    const span = { start: pos, end: r.pos };
    const subject = makeNoun('trigger.self-dies-or-another', self.span, 'self', { raw: '~' });
    const alternative = trigger('trigger.self-dies-or-another', span, 'dies', { subject: other });
    return {
      ok: true,
      value: trigger('trigger.self-dies-or-another', span, 'dies', {
        subject,
        alternatives: [alternative],
      }),
      pos: r.pos,
    };
  },
});

/**
 * `trigger.dies-or-subjects`: two kinds of creature joined by "or" with one death event: "an attacking creature you control or a blocking creature an opponent controls dies"
 * (Death Tyrant; CR 603.2c, 700.4, 603.10a). One ability that triggers for either, so each subject is an engine ability of its own with the same body, as for `trigger.or-subjects`.
 * The two subjects are different objects of a kind (neither is "~" or "another"), and the event is "dies" alone: a creature may match both kinds, and the batch of a simultaneous
 * death triggers once for each creature (CR 603.2c). Not read: the same subject twice, "~", "another", a third subject, another event, "or" after the event.
 */
export const TRIGGER_DIES_OR_SUBJECTS = defineRule<IrTrigger>({
  id: 'trigger.dies-or-subjects',
  family: 'trigger',
  leading: ['a', 'an'],
  cites: [
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 700.4 (Dies)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: [
    'an attacking creature you control or a blocking creature an opponent controls dies',
    'a creature you control or a creature an opponent controls dies',
    'an artifact you control or a creature you control dies',
  ],
  rejects: [
    'a creature you control or a creature you control dies',
    'an attacking creature you control dies',
    '~ or a creature you control dies',
    'a creature you control or another creature you control dies',
    'a creature you control or a creature an opponent controls attacks',
    'a creature you control or a creature an opponent controls dies or attacks',
    'a creature you control, a creature an opponent controls or an artifact dies',
    'a creature you control or a creature an opponent controls or an artifact dies',
    'a creature you control or a creature an opponent controls die',
    'a creature you control or a creature an opponent controls dies and',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      satisfy(objectSubject('trigger.dies-or-subjects'), (n) => !n.other),
      literal(' or '),
      satisfy(objectSubject('trigger.dies-or-subjects'), (n) => !n.other),
      EVENT_WORDS.dies,
    )(ctx, pos);
    if (!r.ok) return r;
    const [first, , second] = r.value;
    if (
      JSON.stringify({ ...first, span: 0, rule: 0 }) ===
      JSON.stringify({ ...second, span: 0, rule: 0 })
    ) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    const alternative = trigger('trigger.dies-or-subjects', span, 'dies', { subject: second });
    return {
      ok: true,
      value: trigger('trigger.dies-or-subjects', span, 'dies', {
        subject: first,
        alternatives: [alternative],
      }),
      pos: r.pos,
    };
  },
});

/**
 * `trigger.enters-from-your-hand`: "~ enters from your hand" (Thousand-Faced Shadow; CR 603.6a, 400.7, 400.3): the permanent itself, which came onto the battlefield from the hand of the
 * controller of the ability (the engine's `fromYourHand`; a token or a card from another zone is not). Not read: another permanent, "a hand", "their hand", another zone after it.
 */
export const TRIGGER_ENTERS_FROM_YOUR_HAND = defineRule<IrTrigger>({
  id: 'trigger.enters-from-your-hand',
  family: 'trigger',
  leading: ['~'],
  cites: ['CR 603.6a (Handling Triggered Abilities)', 'CR 400.7 (General)', 'CR 400.3 (General)'],
  examples: ['~ enters from your hand', '~ enters the battlefield from your hand'],
  rejects: [
    '~ enters from a hand',
    '~ enters from your hand or graveyard',
    '~ enters from your hand or exile',
    'another creature enters from your hand',
    '~ enters from their hand',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/~ enters(?: the battlefield)? from your hand(?![\p{L}\p{N}])(?! or\b)/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const id = 'trigger.enters-from-your-hand';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        ...trigger(id, span, 'enters', {
          subject: makeNoun(id, { start: pos, end: pos + 1 }, 'self', { raw: '~' }),
        }),
        fromYourHand: true,
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.enters-attached`: "~ enters attached to a creature" (Infinite Reflection; CR 303.4, 603.6a): the permanent itself, and only as it enters attached to a creature, which
 * "that creature" then names (the engine's `attachedToCreature`). Not read: another permanent, "attached to a permanent" or to a player.
 */
export const TRIGGER_ENTERS_ATTACHED = defineRule<IrTrigger>({
  id: 'trigger.enters-attached',
  family: 'trigger',
  leading: ['~'],
  cites: ['CR 603.6a (Handling Triggered Abilities)', 'CR 303.4 (Auras)'],
  examples: ['~ enters attached to a creature'],
  rejects: [
    '~ enters attached to a permanent',
    '~ enters attached to a player',
    '~ enters attached to a creature you control',
    'another Aura enters attached to a creature',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /~ enters(?: the battlefield)? attached to a creature(?![\p{L}\p{N}])(?! \p{L})/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'trigger.enters-attached';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        ...trigger(id, span, 'enters', {
          subject: makeNoun(id, { start: pos, end: pos + 1 }, 'self', { raw: '~' }),
        }),
        attachedToCreature: true,
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.enters-from-graveyard`: "~ or another permanent enters from a graveyard" (issue 102, River Kelpie; CR 603.6a, 603.2c, 400.7), "~ or another creature enters from your graveyard"
 * (Flayer of the Hatebound; CR 404.1: a graveyard is its owner's): one ability that triggers for the permanent itself and for any other permanent (or creature) that came onto the
 * battlefield from a graveyard (the zone it moved from; a token or a spell cast from a graveyard is not that). As for `trigger.or-subjects`, each subject is an engine ability of its
 * own. Not read: another kind than "permanent" or "creature", "cast from", a battlefield-only entry ("enters"), "or exile".
 */
export const TRIGGER_ENTERS_FROM_GRAVEYARD = defineRule<IrTrigger>({
  id: 'trigger.enters-from-graveyard',
  family: 'trigger',
  leading: ['~'],
  cites: [
    'CR 603.6a (Handling Triggered Abilities)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 400.7 (General)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    '~ or another permanent enters from a graveyard',
    '~ or another permanent enters from your graveyard',
    '~ or another creature enters from a graveyard',
    '~ or another creature enters from your graveyard',
    '~ enters from a graveyard',
    '~ enters from your graveyard',
  ],
  rejects: [
    '~ or another permanent enters',
    '~ or another land enters from a graveyard',
    '~ or a permanent enters from a graveyard',
    '~ or another permanent is cast from a graveyard',
    '~ enters from a graveyard or exile',
    '~ or another permanent enters from a graveyard or exile',
    '~ or another creature enters from an opponent’s graveyard',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('~')),
      optional(pattern(/ or another (permanent|creature)/iu), null),
      pattern(/ enters(?: the battlefield)? from (a|your) graveyard(?![\p{L}\p{N}])(?! or\b)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [self, kind, from] = r.value;
    const id = 'trigger.enters-from-graveyard';
    const span = { start: pos, end: r.pos };
    const yours = from[1]?.toLowerCase() === 'your';
    const whole = (subject: IrNoun): IrTrigger => ({
      ...trigger(id, span, 'enters', { subject }),
      fromGraveyard: true,
      ...(yours ? { yourGraveyard: true as const } : {}),
    });
    // Canoptek Tomb Sentinel, Triarch Praetorian: "~ enters from a graveyard" is the permanent alone (CR 603.6a).
    if (kind === null) {
      return {
        ok: true,
        value: whole(makeNoun(id, self.span, 'self', { raw: '~' })),
        pos: r.pos,
      };
    }
    const creature = kind[1]?.toLowerCase() === 'creature';
    const other = makeNoun(
      id,
      span,
      'a',
      creature ? { types: ['creature'], raw: 'another creature' } : { raw: 'another permanent' },
    );
    return {
      ok: true,
      value: {
        ...whole(makeNoun(id, self.span, 'self', { raw: '~' })),
        alternatives: [{ ...whole({ ...other, other: true }) }],
      },
      pos: r.pos,
    };
  },
});

/** What a cast trigger's spell targets: "that targets a creature [you control]" (the object's kind and, for "you control", its controller) or the source itself. */
type Aimed =
  | {
      readonly kind: 'object';
      readonly what: string;
      readonly yours: boolean;
      readonly modified?: true;
      /** Exterminator Magmarch: "that targets only a single nonland permanent an opponent controls": the kind is every permanent but a land. */
      readonly nonland?: true;
      /** Exterminator Magmarch: "an opponent controls", the permanent is controlled by an opponent of the controller of the ability. */
      readonly theirs?: true;
      /** Issue 144 (CR 115.9c): "that targets only a single creature you control", the spell's targets are one object of this kind. */
      readonly only?: true;
    }
  | { readonly kind: 'self'; readonly only: boolean }
  | { readonly kind: 'any' }
  // Spinerock Tyrant (CR 115.9a): "with a single target", a spell put on the stack with exactly one target.
  | { readonly kind: 'single' };

const AIMED: Parser<Aimed> = satisfy(
  map(
    pattern(
      /\s?that targets (an? |only a single )(modified |nonland )?(creature|artifact|enchantment|land|planeswalker|permanent)( you control| an opponent controls)?(?![\p{L}\p{N}])/iu,
    ),
    (m): Aimed => ({
      kind: 'object',
      what: (m[3] ?? '').toLowerCase(),
      yours: m[4]?.trim() === 'you control',
      ...(m[4]?.trim() === 'an opponent controls' ? { theirs: true as const } : {}),
      ...(m[1]?.startsWith('only') === true ? { only: true as const } : {}),
      ...(m[2]?.trim() === 'modified' ? { modified: true as const } : {}),
      ...(m[2]?.trim() === 'nonland' ? { nonland: true as const } : {}),
    }),
  ),
  // "an opponent controls" (Exterminator Magmarch) is read after "only a single" alone, and "nonland" only for a permanent of any kind.
  (a) =>
    a.kind === 'object' &&
    (a.theirs !== true || a.only === true) &&
    (a.nonland !== true || a.what === 'permanent'),
);

/** D-437: "that targets ~", "that targets only ~" (the `~` is the permanent with the ability). */
const AIMED_SELF: Parser<Aimed> = map(
  pattern(/\s?that targets (only )?~(?![\p{L}\p{N}])/iu),
  (m): Aimed => ({ kind: 'self', only: m[1] !== undefined }),
);

/** "With one or more targets": any target type counts. */
const AIMED_ANY: Parser<Aimed> = map(
  pattern(/\swith one or more targets(?![\p{L}\p{N}])/iu),
  (): Aimed => ({ kind: 'any' }),
);

/** "With a single target" (Spinerock Tyrant, CR 115.9a): the spell has exactly one chosen target. */
const AIMED_SINGLE: Parser<Aimed> = map(
  pattern(/\swith a single target(?![\p{L}\p{N}])/iu),
  (): Aimed => ({ kind: 'single' }),
);

/** D-400 (CR 109.4, 115.1): the filter of the object the spell targets; "you control" says whose it is. */
function aimedFilter(aimed: Aimed): IrFilter {
  if (aimed.kind === 'any') return { targetCountAtLeast: 1, raw: 'with one or more targets' };
  if (aimed.kind === 'single') return { singleTarget: true, raw: 'with a single target' };
  if (aimed.kind !== 'object') throw new Error('aimedFilter: an object');
  // D-646 (CR 700.9): "a modified permanent you control" (Pearl-Ear, Imperial Advisor): a permanent with a counter, an Equipment or an Aura its controller controls.
  const yours = {
    ...(aimed.yours ? { controller: 'you' as const } : {}),
    ...(aimed.modified === true ? { modified: true as const } : {}),
    ...(aimed.theirs === true ? { controller: 'opponent' as const } : {}),
    ...(aimed.nonland === true ? { notTypes: ['land'] } : {}),
  };
  return aimed.what === 'permanent'
    ? { ...yours, raw: aimed.what }
    : { types: [aimed.what], ...yours, raw: aimed.what };
}

/**
 * "your commander" and "a commander spell" in a cast trigger (Skyfire Phoenix; CR 903.3, 108.3, 601.2i): the spell is a card a player designated as a commander. "Your commander" is a
 * commander its owner designated and that owner is the controller of the ability (the engine's `commander: 'yours'`: another player's commander does not trigger it); "a commander
 * spell" is any commander (`commander: true`). The same tuple as the article and the phrase of a spell, so the caller reads it alike.
 */
const COMMANDER_SPELL: Parser<{ value: [RegExpExecArray, IrFilter]; span: Span }> = choice(
  map(spanned(pattern(/your commander(?![\p{L}\p{N}])/iu)), ({ value, span }) => ({
    value: [value, { stackKind: 'spell', commander: 'yours', raw: 'your commander' }] as [
      RegExpExecArray,
      IrFilter,
    ],
    span,
  })),
  map(spanned(pattern(/an? commander spell(?![\p{L}\p{N}])/iu)), ({ value, span }) => ({
    value: [value, { stackKind: 'spell', commander: true, raw: 'commander spell' }] as [
      RegExpExecArray,
      IrFilter,
    ],
    span,
  })),
);

/**
 * "a modal spell" (Riku of Many Paths, CR 700.2): a spell whose face has two or more bulleted modes and an instruction to choose a number of them (spree spells too, CR 700.2h). A
 * whole phrase, as the commander spells are: the same tuple as the article and the phrase of a spell.
 */
const MODAL_SPELL: Parser<{ value: [RegExpExecArray, IrFilter]; span: Span }> = map(
  spanned(pattern(/a modal spell(?![\p{L}\p{N}])/iu)),
  ({ value, span }) => ({
    value: [value, { stackKind: 'spell', modal: true, raw: 'modal spell' }] as [
      RegExpExecArray,
      IrFilter,
    ],
    span,
  }),
);

/**
 * `trigger.cast`: "you cast a creature spell", "you cast a noncreature spell", "a player casts a
 * spell", "you cast an Aura, Equipment, or Vehicle spell" (CR 601.2i: abilities that trigger when
 * a spell is cast trigger as it becomes cast). The spell is the subject of the trigger, described
 * by a filter of the spells on the stack. "An opponent casts" is `by: 'opponent'` (D-111, stage P18);
 * "cast or copy" and "your first spell each turn" are other events. What the spell targets: "that targets a creature
 * [you control]" (D-206, D-400), "that targets ~" and "that targets only ~" (D-437, CR 115.9c), and a second kind
 * of spell joined with "or": "an Equipment spell or a spell that targets a creature you control" (D-438).
 */
export const TRIGGER_CAST = defineRule<IrTrigger>({
  id: 'trigger.cast',
  family: 'trigger',
  leading: ['you', 'a', 'an', 'the', 'another', 'enchanted'],
  cites: [
    'CR 601.2i (Casting Spells)',
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 112.1 (Spells)',
  ],
  examples: [
    'you cast a spell',
    // Sewer Nemesis (CR 603.2, 607.2d): the player this permanent chose as it entered.
    'the chosen player casts a spell',
    'the chosen player casts a creature spell',
    // Maddening Hex (CR 303.4m, 603.2): the player the Aura is attached to.
    'enchanted player casts a noncreature spell',
    'enchanted player casts a spell',
    'you cast a creature spell',
    // Edgar Markov (CR 601.2i, 603.2): "another" leaves out the object of the ability.
    'you cast another Vampire spell',
    'you cast another creature spell',
    'you cast a noncreature spell',
    'you cast an instant or sorcery spell',
    'you cast an artifact spell',
    'you cast an Aura or Equipment spell',
    // D-644 (Sram, Senior Edificer): a list of three kinds of spell.
    'you cast an Aura, Equipment, or Vehicle spell',
    // Lucky Clover (CR 715.3b): a spell cast as an Adventure has the subtype Adventure.
    'you cast an Adventure instant or sorcery spell',
    'you cast a creature spell of the chosen type',
    'a player casts a spell',
    'a player casts a creature spell',
    'an opponent casts a spell',
    'another player casts a spell',
    'another player casts a noncreature spell',
    'an opponent casts a noncreature spell',
    'an opponent casts an instant or sorcery spell',
    'an opponent casts a spell with mana value 3 or less',
    // Pollywog Prodigy (CR 202.3, 208.1): the mana value is below the power of this permanent.
    "an opponent casts a noncreature spell with mana value less than ~'s power",
    'an opponent casts a spell with mana value less than this creature’s power',
    'you cast a spell with one or more targets',
    // Stage P49 (D-206): what the spell targets.
    'you cast an instant or sorcery spell that targets a creature',
    'you cast a spell that targets a permanent',
    'an opponent casts a creature spell that targets an artifact',
    // D-400 (Danitha, group 1b): "you control" of the object the spell targets.
    'you cast a spell that targets a creature you control',
    'an opponent casts a spell that targets a permanent you control',
    // D-437 (Feather, group 3): the spell targets the source of the ability, or only it (CR 115.9c).
    'you cast a spell that targets ~',
    'you cast an instant or sorcery spell that targets only ~',
    // Issue 144 (Frontline Heroism, CR 115.9c): the spell's targets are one creature you control.
    'you cast a spell that targets only a single creature you control',
    'you cast an instant or sorcery spell that targets only a single creature',
    // Exterminator Magmarch.
    'you cast an instant or sorcery spell that targets only a single nonland permanent an opponent controls',
    'a player casts an instant or sorcery spell that targets only ~',
    // D-437: a second kind of spell joined with "or".
    'you cast an Equipment spell or a spell that targets a creature you control',
    'you cast an artifact spell or a spell that targets a permanent',
    // Don Andres, the Renegade (CR 108.3): a spell whose owner is another player.
    "you cast a noncreature spell you don't own",
    'you cast a spell you don’t own',
    // Folk Hero (CR 205.3m): a spell that has a creature type the source has.
    'you cast a spell that shares a creature type with ~',
    'you cast a creature spell that shares a creature type with this creature',
    // Skyfire Phoenix (CR 903.3, 601.2i): the spell is a commander of the caster's own, or any commander.
    'you cast your commander',
    'you cast a commander spell',
    'an opponent casts a commander spell',
    // Riku of Many Paths (CR 700.2): a spell with modes.
    'you cast a modal spell',
    // Runescale Stormbrood (CR 601.2i): two plain kinds of spell joined with "or".
    'you cast a noncreature spell or a Dragon spell',
    // The Defiler cycle (CR 110.4b): a spell that will be a permanent, of a color.
    'you cast a blue permanent spell',
    'you cast a permanent spell',
    // Tecutlan, the Searing Rift (CR 601.2h): paid with mana the source of the ability made.
    'you cast a permanent spell using mana produced by ~',
  ],
  rejects: [
    // CR 110.4b: "permanent" comes after a color, never after a card type.
    'you cast a creature permanent spell',
    'an opponent casts a spell using mana produced by ~',
    'you cast a spell using mana produced by a Treasure',
    'you cast a spell that targets a creature using mana produced by ~',
    'the chosen player cast a spell',
    'the chosen players casts a spell',
    'the chosen opponent casts a spell',
    'the chosen player casts spells',
    'enchanted player cast a spell',
    'enchanted players casts a spell',
    'enchanted opponent casts a spell',
    'enchanted player casts spells',
    "an opponent casts a spell with mana value less than ~'s",
    "an opponent casts a spell with mana value less than or equal to ~'s power",
    "an opponent casts a spell with mana value 3 or less with mana value less than ~'s power",
    "an opponent casts a spell with mana value less than ~'s power you don't own",
    "an opponent casts a spell with mana value less than ~'s power that targets a creature",
    "an opponent casts a spell with mana value less than ~'s toughness",
    'you cast a spell that shares a creature type with',
    'you cast a spell that shares a creature type with it',
    'you cast a spell that shares a creature type with ~ that targets a creature',
    'an opponent casts a spell that shares a creature types with ~',
    "you cast a noncreature spell you don't own that targets a creature",
    "you cast a spell you don't own or",
    "you cast a spell you don't owns",
    'you cast your commander spell',
    'an opponent casts another Vampire spell',
    'a player casts another spell',
    'you cast another spell that targets a creature',
    'you cast another creature spell or a Dragon spell',
    'you cast another commander spell',
    'you cast your commanders',
    'you cast commander',
    'an opponent casts your commander',
    'you cast your commander that targets a creature',
    'you cast a commander spell that targets a creature',
    'you cast a commander spell you don’t own',
    'you cast a modal spell that targets a creature',
    'you cast a modal spells',
    'you cast modal spell',
    'you cast ~',
    'you cast spells',
    'you cast a spell or',
    'you cast or copy an instant or sorcery spell',
    'you cast your first spell each turn',
    'an opponent casts their first spell each turn',
    'an opponent cast a spell',
    'a player cast a spell',
    'you cast a creature spell of the chosen player',
    'you cast a spell from your hand',
    'you cast it',
    'you cast a spell that targets',
    'you cast a spell that targets a Dragon',
    'you cast a spell that targets you',
    'you cast a spell that targets creatures',
    'you cast a spell that targets a creature you do not control',
    "you cast a spell that targets a creature you don't control",
    'you cast a spell that targets a creature an opponent controls',
    'you cast a spell that targets a creature you controlled',
    'you cast a spell that targets ~ and a creature',
    'you cast a spell that targets only a creature',
    'you cast a spell that targets only a single',
    'you cast a spell that targets only a single creature you controlled',
    'you cast a spell that targets only a single Dragon',
    'you cast a spell that targets only a single nonland creature an opponent controls',
    'you cast a spell that targets a nonland permanent an opponent controls',
    'you cast a spell that targets only',
    'you cast a spell that targets it',
    'you cast an instant or sorcery spell or a spell that targets ~',
    'you cast an Equipment spell or a spell that targets a creature you control or',
    'you cast an Equipment spell or a spell',
    'you cast an Equipment spell or a creature spell that targets a creature you control',
    'you cast an Aura or Equipment spell or a spell that targets a creature you control',
    'you cast an Equipment spell that targets a creature or a spell that targets a land',
    'you cast a noncreature spell or a Dragon spell that targets a creature',
    'you cast your commander or a Dragon spell',
    'you cast a noncreature spell or a Dragon',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      choice(
        map(spanned(sequence(youNoun('trigger.cast'), literal(' cast '))), ({ value }) => value[0]),
        map(spanned(literal('a player casts ')), ({ span }) =>
          makeNoun(
            'trigger.cast',
            { start: span.start, end: span.start + 'a player'.length },
            'eachPlayer',
            {
              raw: 'a player',
            },
          ),
        ),
        // Sewer Nemesis (CR 603.2, 607.2d): the engine's `by: 'chosenPlayer'`, the player the permanent chose as it entered.
        map(spanned(literal('the chosen player casts ')), ({ span }) =>
          makeNoun(
            'trigger.cast',
            { start: span.start, end: span.start + 'the chosen player'.length },
            'eachPlayer',
            { raw: 'the chosen player', chosenPlayer: true },
          ),
        ),
        // Maddening Hex (CR 303.4m, 603.2): the engine's `by: 'enchantedPlayer'`, the player the Aura is attached to.
        map(spanned(literal('enchanted player casts ')), ({ span }) =>
          makeNoun(
            'trigger.cast',
            { start: span.start, end: span.start + 'enchanted player'.length },
            'eachPlayer',
            { raw: 'enchanted player', enchantedPlayer: true },
          ),
        ),
        // D-111: the engine's `by: 'opponent'`, a player the controller of the ability does not control.
        map(spanned(literal('an opponent casts ')), ({ span }) =>
          makeNoun(
            'trigger.cast',
            { start: span.start, end: span.start + 'an opponent'.length },
            'eachOpponent',
            { raw: 'an opponent' },
          ),
        ),
        // Issue 128 (Aerial Extortionist, CR 102.2): "another player" is a player other than the controller of the ability: an opponent.
        map(spanned(literal('another player casts ')), ({ span }) =>
          makeNoun(
            'trigger.cast',
            { start: span.start, end: span.start + 'another player'.length },
            'eachOpponent',
            { raw: 'another player' },
          ),
        ),
      ),
      choice(
        // The Defiler cycle (CR 110.4b): "a blue permanent spell".
        // Edgar Markov (CR 601.2i): "another Vampire spell", a spell other than the object of this ability; the leading word says so below.
        spanned(
          sequence(
            pattern(/(?:another|an?) /i),
            map(spellPhrase(false, { permanentWord: true }), withoutZone),
          ),
        ),
        COMMANDER_SPELL,
        MODAL_SPELL,
      ),
      // Pollywog Prodigy (CR 202.3, 208.1): "a noncreature spell with mana value less than ~'s power", the mana value below the power of this permanent.
      optional(
        pattern(/ with mana value less than (?:this creature|~)['’]s power(?![\p{L}\p{N}'’])/iu),
        null,
      ),
      // Don Andres (CR 108.3): "a noncreature spell you don't own", a spell whose owner is not the controller of the ability.
      // "they don't own" (Gonti, Night Minister; CR 108.3): the spell's owner is not the player who casts it (`ownedByAnother`).
      optional(pattern(/ (?:you|they) don['’]t own(?![\p{L}\p{N}'’])/iu), null),
      // Issue 145 (Ancient Cornucopia, CR 105.2): "a spell that's one or more colors", a spell with at least one color.
      optional(pattern(/ that['’]s one or more colors(?![\p{L}\p{N}])/iu), null),
      optional(pattern(/ using mana produced by (?:~|this land)(?![\p{L}\p{N}'’])/iu), null),
      // Folk Hero (CR 205.3m, 702.73a): "a spell that shares a creature type with ~", a spell that has a creature type the source of the ability has.
      optional(
        pattern(/ that shares a creature type with (?:~|this creature)(?![\p{L}\p{N}'’])/iu),
        null,
      ),
      // Stage P49 (D-206, CR 115.1, 601.2c): "an instant or sorcery spell that targets a creature".
      // D-437 (CR 115.1, 115.9c): "that targets ~" and "that targets only ~", the source of the ability.
      optional(choice(AIMED, AIMED_SELF, AIMED_ANY, AIMED_SINGLE), null),
      // D-437: "an Equipment spell or a spell that targets a creature you control": a second kind of spell, which is the one that targets.
      optional(sequence(literal(' or '), pattern(/a spell\s/iu), AIMED), null),
      // Runescale Stormbrood (CR 601.2i): "a noncreature spell or a Dragon spell": a second plain kind of spell joined with "or".
      optional(
        map(
          sequence(literal(' or '), pattern(/an? /iu), map(spellPhrase(), withoutZone)),
          ([, , other]) => other,
        ),
        null,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [actor, spell, below, unowned, colored, produced, shares, aimed, alternative, otherKind] =
      r.value;
    // "Using mana produced by ~" (CR 601.2h): only the controller's own spell, with no other words after it.
    if (
      produced !== null &&
      (actor.det !== 'you' ||
        [below, unowned, colored, shares, aimed, alternative, otherKind].some((w) => w !== null) ||
        spell.value[1].commander !== undefined ||
        spell.value[1].modal === true)
    ) {
      return fail(ctx, pos);
    }
    // "another <kind> spell" is read for the controller's own spells, with one plain kind of spell.
    const another = spell.value[0][0].trim().toLowerCase() === 'another';
    if (another && (actor.det !== 'you' || aimed !== null || alternative !== null)) {
      return fail(ctx, pos);
    }
    if (otherKind !== null) {
      // Two plain descriptions only: no other words after either, no choice of its own in either (the engine's disjunction is one level).
      const first = spell.value[1];
      if (
        another ||
        below !== null ||
        unowned !== null ||
        colored !== null ||
        shares !== null ||
        aimed !== null ||
        alternative !== null ||
        first.commander !== undefined ||
        first.modal === true ||
        first.anyOf !== undefined ||
        otherKind.anyOf !== undefined ||
        otherKind.stackKind !== 'spell' ||
        // "a noncreature spell or a spell": the second kind says something of the spell.
        Object.keys(otherKind).every((k) => k === 'stackKind' || k === 'raw')
      ) {
        return fail(ctx, pos);
      }
      const { stackKind: _first, ...one } = first;
      const { stackKind: _other, ...two } = otherKind;
      const subject = makeNoun('trigger.cast', spell.span, 'a', {
        stackKind: 'spell',
        raw: first.raw,
        anyOf: [one, two],
      });
      return {
        ok: true,
        value: trigger('trigger.cast', { start: pos, end: r.pos }, 'cast', { subject, actor }),
        pos: r.pos,
      };
    }
    // "your commander" and "a commander spell" are whole phrases (Skyfire Phoenix): no words after them, and only the controller casts "your commander".
    if (spell.value[1].commander !== undefined || spell.value[1].modal === true) {
      if (
        below !== null ||
        unowned !== null ||
        colored !== null ||
        shares !== null ||
        aimed !== null ||
        alternative !== null ||
        (spell.value[1].commander === 'yours' && actor.det !== 'you')
      ) {
        return fail(ctx, pos);
      }
    }
    // The limit is the filter's one mana value test: not with a number of its own, nor with the other words after the spell.
    if (
      below !== null &&
      (spell.value[1].manaValue !== undefined ||
        unowned !== null ||
        colored !== null ||
        shares !== null ||
        aimed !== null ||
        alternative !== null)
    ) {
      return fail(ctx, pos);
    }
    if (colored !== null && (aimed !== null || alternative !== null)) return fail(ctx, pos);
    if (
      shares !== null &&
      (unowned !== null || colored !== null || aimed !== null || alternative !== null)
    ) {
      return fail(ctx, pos);
    }
    if (unowned !== null && (colored !== null || aimed !== null || alternative !== null)) {
      return fail(ctx, pos);
    }
    // "they don't own" is said of a player who casts, not of you; "you don't own" of your own spells.
    const theirs = unowned !== null && /they/iu.test(unowned[0]);
    if (theirs && actor.det === 'you') return fail(ctx, pos);
    const spellBase: IrFilter =
      below !== null
        ? { ...spell.value[1], manaValueBelowSourcePower: true }
        : unowned === null
          ? spell.value[1]
          : theirs
            ? { ...spell.value[1], notOwnedByController: true }
            : { ...spell.value[1], notOwnedByYou: true };
    if (colored !== null && (spellBase.colors !== undefined || spellBase.colorless === true)) {
      return fail(ctx, pos);
    }
    const base: IrFilter =
      produced !== null
        ? { ...spellBase, manaSpentFromSource: true }
        : shares !== null
          ? { ...spellBase, sharesCreatureTypeWithSource: true }
          : colored === null
            ? spellBase
            : { ...spellBase, colorCount: { cmp: 'atLeast', value: 1 } };
    let filter: IrFilter;
    if (alternative !== null) {
      // The first kind of spell must be a plain description: no aim of its own, no choice of its own (the engine's disjunction is one level).
      if (aimed !== null || base.anyOf !== undefined) return fail(ctx, pos);
      // "only a single" is a filter of its own (`targetsOnly`), not one a member of the disjunction reads.
      if (alternative[2].kind === 'object' && alternative[2].only === true) return fail(ctx, pos);
      const { stackKind: _kind, ...first } = base;
      filter = {
        stackKind: 'spell',
        raw: base.raw,
        anyOf: [first, { targets: aimedFilter(alternative[2]), raw: 'a spell that targets' }],
      };
    } else if (aimed === null) {
      filter = base;
    } else if (aimed.kind === 'self') {
      filter = aimed.only ? { ...base, targetsOnlySelf: true } : { ...base, targetsSelf: true };
    } else if (aimed.kind === 'any') {
      filter = { ...base, targetCountAtLeast: 1 };
    } else if (aimed.kind === 'single') {
      filter = { ...base, singleTarget: true };
    } else if (aimed.only === true) {
      filter = { ...base, targetsOnly: aimedFilter(aimed) };
    } else {
      filter = { ...base, targets: aimedFilter(aimed) };
    }
    const subject = makeNoun('trigger.cast', spell.span, 'a', filter, another);
    return {
      ok: true,
      value: trigger('trigger.cast', { start: pos, end: r.pos }, 'cast', { subject, actor }),
      pos: r.pos,
    };
  },
});

/**
 * `trigger.becomes-target`: "~ becomes the target of a spell or ability", "a creature you control
 * becomes the target of a spell or ability an opponent controls" (CR 603.2: it triggers once for each
 * spell or ability that targets it, as the targets are chosen, CR 601.2c, 603.3d; the Ward trigger of
 * CR 702.21a is the same event). The engine's trigger covers spells and abilities together, so the
 * words say "a spell or ability" and the controller is the one the engine knows: "an opponent
 * controls", "you control", or nobody in particular. "Becomes the target of a spell" alone (stage P36,
 * D-178) is the engine's `spellOnly`: only a spell triggers it; "of an ability" alone is not read. The
 * spell or ability that targeted is "it" in the engine (`triggerSubject`), which the lowering leaves unread.
 */
export const TRIGGER_BECOMES_TARGET = defineRule<IrTrigger>({
  id: 'trigger.becomes-target',
  family: 'trigger',
  leading: ATTACHABLE_LEADING,
  cites: [
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 601.2c (Casting Spells)',
    'CR 702.21a (Ward)',
  ],
  examples: [
    '~ becomes the target of a spell or ability',
    '~ becomes the target of a spell or ability an opponent controls',
    '~ becomes the target of a spell or ability you control',
    // CR 603.2: the first time each turn is the engine's once-per-turn limit of the ability.
    '~ becomes the target of a spell or ability you control for the first time each turn',
    '~ becomes the target of a spell or ability for the first time each turn',
    // Stage P36 (D-178): a spell only.
    '~ becomes the target of a spell',
    '~ becomes the target of a spell an opponent controls',
    'a creature you control becomes the target of a spell',
    'another creature you control becomes the target of a spell or ability',
    'a creature you control becomes the target of a spell or ability an opponent controls',
    'equipped creature becomes the target of a spell or ability',
  ],
  rejects: [
    '~ becomes the target of an ability',
    '~ becomes the target of a spell or',
    '~ becomes the target of a spell or ability an opponent controls or attacks',
    '~ becomes the target of a spell or ability you control for the first time',
    '~ becomes the target of a spell or ability you control for the first time each game',
    '~ becomes the target of a spell or ability your opponents control',
    '~ becomes the target',
    '~ become the target of a spell or ability',
    '~ becomes the target of spells or abilities',
    '~ or another creature becomes the target of a spell or ability',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      permanentOrAttachedSubject('trigger.becomes-target'),
      choice(
        map(pattern(/ becomes the target of a spell or ability(?![\p{L}\p{N}])/iu), () => 'both'),
        // Stage P36 (D-178, CR 603.2): "of a spell" alone is a spell, not an ability.
        map(
          pattern(/ becomes the target of a spell(?![\p{L}\p{N}])(?! or ability)/iu),
          () => 'spell',
        ),
      ),
      optional(
        choice(
          map(spanned(pattern(/ an opponent controls(?![\p{L}\p{N}])/iu)), ({ span }) =>
            makeNoun('trigger.becomes-target', span, 'eachOpponent', { raw: 'an opponent' }),
          ),
          map(spanned(pattern(/ you control(?![\p{L}\p{N}])/iu)), ({ span }) =>
            makeNoun('trigger.becomes-target', span, 'you', { raw: 'you' }),
          ),
        ),
        undefined,
      ),
      optional(
        map(pattern(/ for the first time each turn(?![\p{L}\p{N}])/iu), () => true as const),
        false as const,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, kind, actor, firstTime] = r.value;
    return {
      ok: true,
      value: trigger(
        'trigger.becomes-target',
        { start: pos, end: r.pos },
        kind === 'spell' ? 'becomesTargetSpell' : 'becomesTarget',
        {
          subject,
          ...(actor === undefined ? {} : { actor }),
          ...(firstTime ? { firstEachTurn: true as const } : {}),
        },
      ),
      pos: r.pos,
    };
  },
});

/**
 * `trigger.landfall`: "a land you control enters" and the older "a land enters under your
 * control" (landfall: a land entering under your control, CR 603.6a).
 */
export const TRIGGER_LANDFALL = defineRule<IrTrigger>({
  id: 'trigger.landfall',
  family: 'trigger',
  leading: ['a'],
  cites: ['CR 603.6a (Handling Triggered Abilities)', 'CR 207.2c (Text Box)'],
  examples: [
    'a land you control enters',
    'a land enters under your control',
    'a land enters the battlefield under your control',
  ],
  rejects: [
    'a land enters',
    'a land an opponent controls enters',
    'another land you control enters',
    'a creature you control enters',
    'a land you control enters or attacks',
    'a land you control enters tapped',
    'a land you control enters the battlefield untapped',
  ],
  parse: (ctx, pos) => {
    const r = choice(
      map(literal('a land you control enters'), () => 'you control'),
      map(
        choice(
          literal('a land enters the battlefield under your control'),
          literal('a land enters under your control'),
        ),
        () => 'under your control',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    // Tiller Engine: "a land you control enters tapped" says how it entered, which `trigger.enters-state` reads.
    if (/^ (?:the battlefield )?(?:un)?tapped(?![\p{L}\p{N}])/iu.test(ctx.text.slice(r.pos))) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    const subject = makeNoun('trigger.landfall', span, 'a', {
      types: ['land'],
      controller: 'you',
      raw: ctx.text.slice(pos, r.pos),
    });
    return {
      ok: true,
      value: trigger('trigger.landfall', span, 'landfall', { subject }),
      pos: r.pos,
    };
  },
});

/**
 * `trigger.sacrifice`: "you sacrifice a permanent", "you sacrifice a creature", "a player
 * sacrifices a permanent" (CR 701.21: the event is a permanent being sacrificed, by you or by any
 * player; it is judged as it was on the battlefield, CR 603.10a), and "an opponent sacrifices" (Nazgûl Battle-Mace: a player who is not the controller).
 */
export const TRIGGER_SACRIFICE = defineRule<IrTrigger>({
  id: 'trigger.sacrifice',
  family: 'trigger',
  leading: ['you', 'a', 'an'],
  cites: ['CR 701.21 (Sacrifice)', 'CR 603.10a (Handling Triggered Abilities)'],
  examples: [
    'you sacrifice a permanent',
    'you sacrifice a creature',
    'you sacrifice an artifact',
    'a player sacrifices a permanent',
    'a player sacrifices a creature',
    'an opponent sacrifices a permanent',
    'an opponent sacrifices a nontoken permanent',
    'you sacrifice another nontoken permanent during your turn',
    'you sacrifice a creature during your turn',
  ],
  rejects: [
    'you sacrifice ~',
    'you sacrificed a permanent',
    'a player sacrificed a permanent',
    'you sacrifice',
    'you sacrifice a creature an opponent controls',
    'a player sacrifices',
    'a player sacrifices ~',
    'a player sacrifices a creature you control',
    'an opponent sacrifices a creature you control',
    'you sacrifice a permanent during your turns',
    'you sacrifice a permanent during their turn',
    'you sacrifice a permanent during your turn or',
    'an opponent sacrifice a permanent',
    'a player sacrifice a permanent',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      choice(
        map(sequence(youNoun('trigger.sacrifice'), literal(' sacrifice ')), ([you]) => you),
        map(spanned(literal('a player sacrifices ')), ({ span }) =>
          makeNoun(
            'trigger.sacrifice',
            { start: span.start, end: span.start + 'a player'.length },
            'eachPlayer',
            { raw: 'a player' },
          ),
        ),
        map(spanned(literal('an opponent sacrifices ')), ({ span }) =>
          makeNoun(
            'trigger.sacrifice',
            { start: span.start, end: span.start + 'an opponent'.length },
            'eachOpponent',
            { raw: 'an opponent' },
          ),
        ),
      ),
      satisfy(objectSubject('trigger.sacrifice'), (n) => n.filter.controller !== 'opponent'),
      // Szarel (CR 603.2): "during your turn", the active player is the controller of this ability.
      optional(pattern(/ during your turn(?![\p{L}\p{N}])(?!\s+or(?![\p{L}\p{N}]))/iu), null),
    )(ctx, pos);
    if (!r.ok) return r;
    const [actor, subject, during] = r.value;
    // Whoever sacrifices, the permanent is theirs, so "a player sacrifices a creature you control"
    // says something else.
    if (actor.det !== 'you' && subject.filter.controller !== undefined) return fail(ctx, pos);
    return {
      ok: true,
      value: trigger('trigger.sacrifice', { start: pos, end: r.pos }, 'sacrifice', {
        subject,
        actor,
        ...(during === null ? {} : { duringTurn: 'you' as const }),
      }),
      pos: r.pos,
    };
  },
});

/** "the beginning of your upkeep" / "... each upkeep": whose turn, as an actor noun. */
function stepRule(
  id: string,
  event: 'upkeep' | 'endStep',
  word: string,
  more: { readonly examples: readonly string[]; readonly rejects: readonly string[] },
  bare = false,
  monarch = false,
  enchanted = monarch,
) {
  return defineRule<IrTrigger>({
    id,
    family: 'trigger',
    leading: ['the'],
    cites: [
      'CR 603.2b (Handling Triggered Abilities)',
      event === 'upkeep' ? 'CR 503.1a (Upkeep Step)' : 'CR 513.1a (End Step)',
    ],
    ...more,
    parse: (ctx, pos) => {
      const r = sequence(
        literal('the beginning of '),
        monarch || enchanted
          ? choice(
              // CR 725.2: "the monarch's end step" is the turn of whoever is the monarch as it begins (before "the ", the bare reading of `stepOwner`).
              ...(monarch ? [map(pattern(/the monarch['’]s /i), () => 'monarch' as const)] : []),
              // CR 303.4m, 603.2b (Tenuous Truce, Curse of Unbinding): "enchanted opponent's end step", "enchanted player's upkeep" is the turn of the player the Aura is attached to.
              map(pattern(/enchanted (?:opponent|player)['’]s /i), () => 'enchanted' as const),
              stepOwner(bare),
            )
          : stepOwner(bare),
        pattern(new RegExp(`${word}(?![\\p{L}\\p{N}])`, 'iu')),
      )(ctx, pos);
      if (!r.ok) return r;
      const span = { start: pos, end: r.pos };
      const who = r.value[1];
      const owner = who === 'monarch' || who === 'enchanted' ? 'eachPlayer' : who;
      const actor = makeNoun(id, span, owner, { raw: owner });
      return {
        ok: true,
        value: {
          ...trigger(id, span, event, { actor }),
          ...(r.value[1] === 'monarch' ? { monarchTurn: true as const } : {}),
          ...(r.value[1] === 'enchanted' ? { enchantedPlayerTurn: true as const } : {}),
        },
        pos: r.pos,
      };
    },
  });
}

/** `trigger.upkeep`: "the beginning of your upkeep", "the beginning of each upkeep" (CR 503.1a). */
export const TRIGGER_UPKEEP = stepRule(
  'trigger.upkeep',
  'upkeep',
  'upkeep',
  {
    examples: [
      'the beginning of your upkeep',
      'the beginning of each upkeep',
      "the beginning of each opponent's upkeep",
      "the beginning of each player's upkeep",
      // Curse of Unbinding (CR 303.4m, 603.2b): the upkeep of the player the Aura enchants.
      "the beginning of enchanted player's upkeep",
      'the beginning of enchanted player’s upkeep',
      "the beginning of enchanted opponent's upkeep",
    ],
    rejects: [
      'the beginning of the upkeep',
      "the beginning of your opponent's upkeep",
      "the beginning of each opponent's",
      'the beginning of combat',
      'your upkeep',
      'the beginning of your end step',
      "the beginning of enchanted players' upkeep",
      "the beginning of each enchanted player's upkeep",
      "the beginning of enchanted player's end step",
      "the beginning of enchanted player's",
      "the beginning of the monarch's upkeep",
    ],
  },
  false,
  false,
  true,
);

/**
 * `trigger.enchanted-first-upkeep`: "the beginning of enchanted player's first upkeep each turn" (Paradox Haze; CR 303.4m, 503.1a, 603.2b): the first upkeep step of a turn of the player
 * the Aura is attached to; an added upkeep step is a later one.
 */
export const TRIGGER_ENCHANTED_FIRST_UPKEEP = defineRule<IrTrigger>({
  id: 'trigger.enchanted-first-upkeep',
  family: 'trigger',
  leading: ['the'],
  cites: ['CR 603.2b (Handling Triggered Abilities)', 'CR 503.1a (Upkeep Step)'],
  examples: ["the beginning of enchanted player's first upkeep each turn"],
  rejects: [
    "the beginning of enchanted player's first upkeep",
    'the beginning of your first upkeep each turn',
    "the beginning of enchanted player's first end step each turn",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /the beginning of enchanted player['’]s first upkeep each turn(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const actor = makeNoun('trigger.enchanted-first-upkeep', span, 'eachPlayer', {
      raw: 'eachPlayer',
    });
    return {
      ok: true,
      value: {
        ...trigger('trigger.enchanted-first-upkeep', span, 'upkeep', {
          actor,
          firstEachTurn: true,
        }),
        enchantedPlayerTurn: true as const,
      },
      pos: r.pos,
    };
  },
});

/** `trigger.end-step`: "the beginning of your end step", "... each end step" (CR 513.1a). */
export const TRIGGER_END_STEP = stepRule(
  'trigger.end-step',
  'endStep',
  'end step',
  {
    examples: [
      'the beginning of your end step',
      'the beginning of each end step',
      'the beginning of the end step',
      "the beginning of each opponent's end step",
      // Archivist of Gondor (CR 725.2, 603.2b): the end step of the turn of the monarch.
      "the beginning of the monarch's end step",
      'the beginning of the monarch’s end step',
      // Tenuous Truce (CR 303.4m, 603.2b): the end step of the player the Aura enchants.
      "the beginning of enchanted opponent's end step",
      "the beginning of enchanted player's end step",
    ],
    rejects: [
      "the beginning of enchanted opponents' end step",
      "the beginning of enchanted opponent's upkeep",
      "the beginning of each enchanted opponent's end step",
      "the beginning of the monarch's upkeep",
      "the beginning of the monarch's",
      'the beginning of the monarch end step',
      "the beginning of each monarch's end step",
      'the beginning of the next end step',
      "the beginning of your opponent's end step",
      'the beginning of your upkeep',
      'the beginning of your end step and',
      'the beginning of the upkeep',
    ],
  },
  true,
  true,
);

/**
 * `trigger.step-of-enchanted-controller`: "the beginning of the upkeep of enchanted creature's controller", "... the end step of enchanted land's controller" (Stab Wound, Lingering
 * Death, Cursed Land; CR 503.1a, 513.1a, 603.2b, 303.4, 108.4): the step of the turn of the controller of the permanent the Aura is attached to, as the engine's `step` with
 * `whose: 'enchantedController'`. Only a permanent type of the Aura's own enchant noun. Not read: "enchanted creature's owner", "enchanted creatures' controller", another step,
 * "the upkeep of the enchanted creature's controller" (a different article) and a missing "the".
 */
export const TRIGGER_STEP_OF_ENCHANTED_CONTROLLER = defineRule<IrTrigger>({
  id: 'trigger.step-of-enchanted-controller',
  family: 'trigger',
  leading: ['the'],
  cites: [
    'CR 503.1a (Upkeep Step)',
    'CR 513.1a (End Step)',
    'CR 603.2b (Handling Triggered Abilities)',
    'CR 303.4 (Auras)',
  ],
  examples: [
    "the beginning of the upkeep of enchanted creature's controller",
    'the beginning of the upkeep of enchanted creature’s controller',
    "the beginning of the end step of enchanted creature's controller",
    "the beginning of the upkeep of enchanted land's controller",
    "the beginning of the upkeep of enchanted permanent's controller",
  ],
  rejects: [
    "the beginning of the upkeep of enchanted creature's owner",
    "the beginning of the upkeep of enchanted creatures' controller",
    "the beginning of the upkeep of the enchanted creature's controller",
    "the beginning of the combat of enchanted creature's controller",
    "the beginning of upkeep of enchanted creature's controller",
    "the beginning of the upkeep of enchanted creature's",
    "the beginning of the upkeep of enchanted player's controller",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /the beginning of the (upkeep|end step) of enchanted (?:creature|land|artifact|enchantment|permanent)['’]s controller(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const event =
      r.value[1]?.toLowerCase() === 'upkeep' ? ('upkeep' as const) : ('endStep' as const);
    const span = { start: pos, end: r.pos };
    const actor = makeNoun('trigger.step-of-enchanted-controller', span, 'eachPlayer', {
      raw: 'eachPlayer',
    });
    return {
      ok: true,
      value: {
        ...trigger('trigger.step-of-enchanted-controller', span, event, { actor }),
        enchantedControllerTurn: true as const,
      },
      pos: r.pos,
    };
  },
});

/** The numerals of a chapter symbol with their separators: "I", "I, II", "I and II". */
const NUMERAL_LIST = pattern(/[IVX]+(?:(?:, | and )[IVX]+)*(?![\p{L}\p{N}])/u);

/**
 * `trigger.chapter`: a Saga's chapter symbol, "I", "II", "I, II", "I and II" (CR 714.2). A chapter
 * symbol is a keyword ability that represents a triggered ability (CR 714.2); "{rN1}, {rN2}" means
 * the same as one ability for each numeral (CR 714.2c). The numerals are read as they are written
 * and the node keeps them in order; lowering decides what the engine can run (a range, not a list
 * that skips a number). The segmenter hands over only the numerals, before the em dash.
 */
export const TRIGGER_CHAPTER = defineRule<IrTrigger>({
  id: 'trigger.chapter',
  family: 'trigger',
  leading: ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'],
  cites: [
    'CR 714.2 (Saga Cards)',
    'CR 714.2a (Saga Cards)',
    'CR 714.2b (Saga Cards)',
    'CR 714.2c (Saga Cards)',
  ],
  examples: ['I', 'II', 'III', 'IV', 'I, II', 'I and II', 'II, III'],
  rejects: ['i', 'IIII', 'VV', 'IC', 'I,', 'I, ', 'I II', 'I or II', 'when ~ enters', 'II,III'],
  parse: (ctx, pos) => {
    const r = NUMERAL_LIST(ctx, pos);
    if (!r.ok) return r;
    const chapters: number[] = [];
    for (const numeral of r.value[0].split(/, | and /)) {
      const n = romanValue(numeral);
      if (n === null) return fail(ctx, pos);
      chapters.push(n);
    }
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: { ...trigger('trigger.chapter', span, 'chapter'), chapters },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.enters-and-cast`: "~ enters and whenever you cast a spell with mana value 4 or greater" (stage P48, D-205, CR 603.2c, 603.6a, 601.2i): one
 * ability that two events cause, each by its own words ("When ~ enters and whenever you cast ..."). Like `trigger.or` it lowers to one engine ability
 * for each event, sharing the effect. The second event is `trigger.cast` (or a card played or drawn) as the card writes it; two entering events or any other pair are not read.
 */
export const TRIGGER_ENTERS_AND_CAST = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.enters-and-cast',
    family: 'trigger',
    leading: ['~'],
    cites: [
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 603.6a (Handling Triggered Abilities)',
      'CR 601.2i (Casting Spells)',
    ],
    examples: [
      '~ enters and whenever you cast a spell with mana value 4 or greater',
      '~ enters and whenever you cast a creature spell',
      '~ enters and whenever you cast a noncreature spell',
      '~ enters and whenever you cast your first spell with {X} in its mana cost each turn',
      // Death Toll deck, group D: the second event may be a card played (a land played or a spell cast).
      '~ enters and whenever you play a card with two or more card types',
      // Orcish Bowmasters: the second event may be a card drawn.
      '~ enters and whenever an opponent draws a card except the first one they draw in each of their draw steps',
      // Share the Spoils (CR 104.3): the second event may be a player losing the game.
      '~ enters and whenever an opponent loses the game',
    ],
    rejects: [
      '~ enters and whenever you play a card',
      '~ enters and whenever an opponent loses',
      '~ enters and whenever you cast',
      '~ enters and whenever ~ attacks',
      '~ enters and you cast a creature spell',
      '~ enters, and whenever you cast a creature spell',
      '~ enters or whenever you cast a creature spell',
      '~ enters and when you cast a creature spell',
      '~ dies and whenever you cast a creature spell',
      '~ enters tapped and whenever you cast a creature spell',
      '~ enters and whenever you cast a creature spell and whenever you cast an instant spell',
      'another creature enters and whenever you cast a creature spell',
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        satisfy(
          family<IrTrigger>('trigger', { only: ['trigger.enters'] }),
          (t) => t.subject?.det === 'self',
        ),
        literal(' and whenever '),
        family<IrTrigger>('trigger', {
          only: [
            'trigger.cast',
            'trigger.cast-x',
            'trigger.play-card',
            'trigger.drawn',
            'trigger.lose-game',
          ],
        }),
      )(ctx, pos);
      if (!r.ok) return r;
      const [enters, , cast] = r.value;
      const span = { start: pos, end: r.pos };
      return {
        ok: true,
        value: { ...enters, span, rule: 'trigger.enters-and-cast', alternatives: [cast] },
        pos: r.pos,
      };
    },
  }),
);

/**
 * `trigger.permanent-enters-and-room`: "an enchantment you control enters and whenever you fully unlock a Room" (Entity Tracker, Ghostly Dancers, Balemurk Leech; CR 603.2c, 603.6a, 709.5i):
 * one ability that two events cause, each by its own words. It lowers to one engine ability for each event, sharing the effect, as `trigger.enters-and-cast` does. The first event is an
 * entering permanent of a kind ("an enchantment you control"), not this permanent; the second is the Room event as a card writes it. Not read: two entering events, another second event,
 * "or", a missing "whenever", the Room event first.
 */
export const TRIGGER_PERMANENT_ENTERS_AND_ROOM = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.permanent-enters-and-room',
    family: 'trigger',
    leading: ['a', 'an'],
    cites: [
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 603.6a (Handling Triggered Abilities)',
      'CR 709.5i (Split Cards)',
    ],
    examples: [
      'an enchantment you control enters and whenever you fully unlock a Room',
      'a creature you control enters and whenever you fully unlock a Room',
    ],
    rejects: [
      'an enchantment you control enters or you fully unlock a Room',
      'an enchantment you control enters and you fully unlock a Room',
      'an enchantment you control enters, and whenever you fully unlock a Room',
      'an enchantment you control enters and whenever you unlock a Room',
      'an enchantment you control enters and whenever an opponent fully unlocks a Room',
      'an enchantment you control enters and whenever you fully unlock a Room or',
      'you fully unlock a Room and whenever an enchantment you control enters',
      '~ enters and whenever you fully unlock a Room',
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        satisfy(
          family<IrTrigger>('trigger', { only: ['trigger.enters'] }),
          (t) => t.subject !== undefined && t.subject.det !== 'self',
        ),
        literal(' and whenever '),
        family<IrTrigger>('trigger', { only: ['trigger.fully-unlock-room'] }),
      )(ctx, pos);
      if (!r.ok) return r;
      const [enters, , room] = r.value;
      const span = { start: pos, end: r.pos };
      return {
        ok: true,
        value: {
          ...enters,
          span,
          rule: 'trigger.permanent-enters-and-room',
          alternatives: [room],
        },
        pos: r.pos,
      };
    },
  }),
);

/**
 * `trigger.enters-and-upkeep`: "~ enters and at the beginning of your upkeep" (Grell Philosopher, CR 603.2c, 603.6a, 503.1a): one ability that two events cause, each by its own
 * words ("When ~ enters and at the beginning of your upkeep, ..."). It lowers to one engine ability for each event, sharing the effect, as `trigger.enters-and-cast` does. The
 * second event is the upkeep trigger as a card writes it; two entering events or any other pair are not read.
 */
export const TRIGGER_ENTERS_AND_UPKEEP = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.enters-and-upkeep',
    family: 'trigger',
    leading: ['~'],
    cites: [
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 603.6a (Handling Triggered Abilities)',
      'CR 503.1a (Upkeep Step)',
    ],
    examples: [
      '~ enters and at the beginning of your upkeep',
      '~ enters and at the beginning of each upkeep',
    ],
    rejects: [
      '~ enters and at the beginning of your upkeep and at the beginning of your end step',
      '~ enters and at your upkeep',
      '~ enters and whenever you cast a creature spell',
      '~ enters or at the beginning of your upkeep',
      '~ enters, and at the beginning of your upkeep',
      '~ dies and at the beginning of your upkeep',
      '~ enters tapped and at the beginning of your upkeep',
      'another creature enters and at the beginning of your upkeep',
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        satisfy(
          family<IrTrigger>('trigger', { only: ['trigger.enters'] }),
          (t) => t.subject?.det === 'self',
        ),
        literal(' and at '),
        family<IrTrigger>('trigger', { only: ['trigger.upkeep'] }),
      )(ctx, pos);
      if (!r.ok) return r;
      const [enters, , upkeep] = r.value;
      const span = { start: pos, end: r.pos };
      return {
        ok: true,
        value: { ...enters, span, rule: 'trigger.enters-and-upkeep', alternatives: [upkeep] },
        pos: r.pos,
      };
    },
  }),
);

/**
 * `trigger.upkeep-and-cast`: "the beginning of your upkeep and whenever you cast a white spell" (the Shrines, CR 603.2c, 503.1a, 601.2i): one ability that two events cause, each by
 * its own words ("At the beginning of your upkeep and whenever you cast a white spell, put a charge counter on ~."). It lowers to one engine ability for each event, sharing the effect,
 * as `trigger.enters-and-upkeep` does. The first event is the upkeep trigger and the second a cast trigger as a card writes it; two upkeeps or any other pair are not read.
 */
export const TRIGGER_UPKEEP_AND_CAST = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.upkeep-and-cast',
    family: 'trigger',
    leading: ['the'],
    cites: [
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 503.1a (Upkeep Step)',
      'CR 601.2i (Casting Spells)',
    ],
    examples: [
      'the beginning of your upkeep and whenever you cast a white spell',
      'the beginning of your upkeep and whenever you cast a creature spell',
    ],
    rejects: [
      'the beginning of your upkeep and you cast a white spell',
      'the beginning of your upkeep and at the beginning of your end step',
      'the beginning of your upkeep and whenever you cast a white spell and whenever you cast a blue spell',
      'the beginning of your upkeep or whenever you cast a white spell',
      'the beginning of your upkeep, and whenever you cast a white spell',
      'the beginning of your end step and whenever you cast a white spell',
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        family<IrTrigger>('trigger', { only: ['trigger.upkeep'] }),
        literal(' and whenever '),
        family<IrTrigger>('trigger', { only: ['trigger.cast'] }),
      )(ctx, pos);
      if (!r.ok) return r;
      const [upkeep, , cast] = r.value;
      // A second "and" would make a third event, which this rule does not read.
      if (cast.alternatives !== undefined || upkeep.alternatives !== undefined)
        return fail(ctx, pos);
      const span = { start: pos, end: r.pos };
      return {
        ok: true,
        value: { ...upkeep, span, rule: 'trigger.upkeep-and-cast', alternatives: [cast] },
        pos: r.pos,
      };
    },
  }),
);

/**
 * Registration order is the order tried, and the first rule that reads a prefix wins: the longer
 * phrases come first ("~ enters or attacks" before "~ enters", "a land enters under your control"
 * before "a land enters").
 */
export const TRIGGER_RULES = [
  // Bill Potts: a cast and an activation that target only this permanent; before `trigger.cast`, which reads the first of the two alone.
  ...CAST_OR_ACTIVATE_SELF_TRIGGER_RULES,
  // Brainstealer Dragon: "a nonland permanent an opponent owns enters under your control" starts like `trigger.enters`, which cannot read the subject, so it comes first.
  ...BRAINSTEALER_G9_TRIGGER_RULES,
  // Thieving Amalgam: "a creature you control but don't own dies".
  ...NOT_OWNED_DIES_TRIGGER_RULES,
  ...DEALT_DAMAGE_BY_DIES_TRIGGER_RULES,
  TRIGGER_ENTERS_AND_CAST,
  TRIGGER_PERMANENT_ENTERS_AND_ROOM,
  TRIGGER_ENTERS_AND_UPKEEP,
  // The Shrines: two events in one ability, before `trigger.upkeep`, which reads the first alone.
  TRIGGER_UPKEEP_AND_CAST,
  TRIGGER_ENTERS_AND_SACRIFICE_SELF,
  // CR 709.5h, 709.5i: "you unlock this door", "you fully unlock a Room" (a Room), and "~ or another enchantment enters and whenever you fully unlock a Room", which comes before the
  // `trigger.or-subjects` it extends.
  ...ROOM_TRIGGER_RULES,
  // Watcher of Hours: "you remove a time counter from this card while it's exiled" starts like no other trigger rule reads.
  ...EXILE_COUNTER_TRIGGER_RULES,
  // Regenerations Restored: "one or more time counters are removed from ~".
  ...COUNTERS_REMOVED_TRIGGER_RULES,
  // "an opponent casts a spell during your turn [and when ~ dies]" starts like `trigger.cast`, which stops before the rest, so it comes before it.
  ...CAST_DURING_TURN_TRIGGER_RULES,
  ...CAST_CHOSEN_NUMBER_TRIGGER_RULES,
  // Tergrid: before `trigger.sacrifice`, which stops at "or".
  ...SACRIFICES_OR_DISCARDS_TRIGGER_RULES,
  // Millicent, Restless Revenant: "~ or another nontoken Spirit you control dies or deals combat damage to a player" starts like `trigger.or-subjects`, which stops after the first event.
  ...OR_SUBJECTS_DAMAGE_TRIGGER_RULES,
  // Avengers Assemble deck, triggers group: "a creature you control becomes tapped during your turn" starts like `trigger.becomes-tapped`, which stops before the rest.
  ...AVENGERS_TRIGGERS_TRIGGER_RULES,
  // Astrologian's Planisphere: "you cast a noncreature spell and whenever you draw your third card each turn" starts like `trigger.cast`, which stops before the rest.
  ...CAST_AND_DRAW_TRIGGER_RULES,
  // Prismari deck, group 1 (D-638, D-644): "~ enters and whenever one or more creature tokens you control deal combat damage to a player" and "you cast ... from your hand" start like
  // `trigger.enters` and `trigger.cast`, which stop before the rest, so they come before them.
  ...PRISMARI_G1_TRIGGER_RULES,
  ...EXILE_CAST_TRIGGER_RULES,
  // Sauron deck (March from the Black Gate): "~ enters and whenever an Army you control attacks" starts like `trigger.enters`, which stops before the rest.
  ...ENTERS_AND_ATTACKS_TRIGGER_RULES,
  // Desert Warfare: "you sacrifice a Desert and whenever a Desert card is put into your graveyard from your hand or library" starts like `trigger.sacrifice`, which stops before the rest.
  ...SACRIFICE_AND_GRAVEYARD_TRIGGER_RULES,
  ...SACRIFICE_SELF_TRIGGER_RULES,
  // Quandrix Unlimited deck, group E: "you cast a spell with {X} in its mana cost" and its first-each-turn form start like `trigger.cast`, which stops before the rest.
  ...QUANDRIX_E_TRIGGER_RULES,
  // Quandrix Unlimited deck, group I: "you cast an instant or sorcery spell or activate an ability, if ... contains {X}" starts like `trigger.cast`, which stops before the rest.
  ...UNBOUND_I_TRIGGER_RULES,
  // Aboleth Spawn: "a creature entering under an opponent's control causes a triggered ability of that creature to trigger".
  ...ABOLETH_TRIGGER_RULES,
  ...CLASS_TRIGGER_RULES,
  TRIGGER_ENTERS_FROM_GRAVEYARD,
  TRIGGER_ENTERS_FROM_YOUR_HAND,
  TRIGGER_ENTERS_ATTACHED,
  // Gorgon Recluse: "~ blocks or becomes blocked by a nonblack creature" starts like `trigger.or`, which stops before the rest.
  ...BLOCKS_OR_BLOCKED_BY_TRIGGER_RULES,
  TRIGGER_OR,
  TRIGGER_CAST_OR_ENTERS,
  // Psychomancer: "~ or another nontoken artifact you control is put into a graveyard from the battlefield or is put into exile from the battlefield", of which `trigger.or-subjects` reads a prefix.
  TRIGGER_SELF_OR_OTHER_LEAVES_TO,
  TRIGGER_OR_SUBJECTS,
  TRIGGER_DIES_OR_SUBJECTS,
  // One with the Kami: "enchanted creature or another modified creature you control dies", which `trigger.or` reads a prefix of.
  ...ATTACHED_OR_ANOTHER_TRIGGER_RULES,
  TRIGGER_SELF_DIES_OR_ANOTHER,
  TRIGGER_BECOMES_TARGET,
  // Boneyard Scourge: "a Dragon you control dies while this card is in your graveyard", of which `trigger.dies` is a prefix.
  ...WHILE_IN_GRAVEYARD_TRIGGER_RULES,
  // Azula deck (issue 597): "you cast a spell while ~ is attacking", of which "you cast a spell" is a prefix.
  ...CAST_ABOVE_EXPERIENCE_TRIGGER_RULES,
  ...CAST_WHILE_TRIGGER_RULES,
  ...CAST_NOT_FROM_EXILE_TRIGGER_RULES,
  TRIGGER_CAST,
  TRIGGER_LANDFALL,
  // Stage P37 (D-180): "you cycle this card".
  ...KORVOLD_TRIGGER_RULES,
  // CR 701.43d: "you may exert ~ as it attacks" (Exert).
  ...EXERT_TRIGGER_RULES,
  // A name with a plural verb: "Whenever Tui and La become tapped" (CR 603.2, 701.26a).
  ...PLURAL_SELF_TAP_TRIGGER_RULES,
  ...CONTROL_TRIGGER_RULES,
  // Stage P33 (D-150): gaining life, counters put on a permanent, attacking with several creatures.
  ...ANGEL_TRIGGER_RULES,
  ...ENERGY_GAINED_TRIGGER_RULES,
  ...TOTAL_POWER_TRIGGER_RULES,
  ...MARDU_SURGE_TRIGGER_RULES,
  ...SUSPECT_TRIGGER_RULES,
  ...UNBLOCKED_TRIGGER_RULES,
  ...TOP1500_G6_TRIGGER_RULES,
  // Extraction Integrant (CR 509.3d): "a creature blocks ~".
  ...BLOCKED_BY_TRIGGER_RULES,
  ...CREATURE_DEALS_DAMAGE_TO_SELF_TRIGGER_RULES,
  ...TURN_FACE_UP_TRIGGER_RULES,
  ...TRANSFORMS_TRIGGER_RULES,
  ...MUTATES_TRIGGER_RULES,
  // Enduring Enchantments deck, group A (Narci, Fable Singer): "the final chapter ability of a Saga you control resolves".
  ...FINAL_CHAPTER_TRIGGER_RULES,
  // CR 701.44a: "a creature you control explores", with the card revealed.
  ...EXPLORES_TRIGGER_RULES,
  ...PROLIFERATE_TRIGGER_RULES,
  ...FIGHTS_TRIGGER_RULES,
  ...CONNIVES_TRIGGER_RULES,
  ...EVOLVES_TRIGGER_RULES,
  ...ENCHANTED_MANA_TRIGGER_RULES,
  ...ENCHANTED_OR_ENCHANTMENT_TRIGGER_RULES,
  ...FORTIFIED_MANA_TRIGGER_RULES,
  // Ever-Watching Threshold: "an opponent attacks" with no creatures named.
  ...OPPONENT_ATTACKS_TRIGGER_RULES,
  // Riders of Rohan group C: "~ and at least two other creatures attack", "one or more creatures attack one of your opponents or a planeswalker they control" (before the plainer "one or more creatures attack").
  ...RIDERS_C_TRIGGER_RULES,
  // Stage P65 (D-218): "one or more creatures attack", "one or more tokens you control enter", "you cast or copy an instant or sorcery spell".
  ...EDHREC_TRIGGER_RULES,
  // Landroval: "two or more creatures you control attack a player".
  ...ATTACK_A_PLAYER_TRIGGER_RULES,
  // Issue 160 (D-629): "Whenever enchanted player is attacked".
  ...ENCHANTED_PLAYER_TRIGGER_RULES,
  // Mirkwood Trapper: "a player attacks you" and "a player attacks".
  ...PLAYER_ATTACKS_TRIGGER_RULES,
  // Trouble in Pairs: "an opponent attacks you with two or more creatures, draws their second card each turn, or casts their second spell each turn".
  ...OPPONENT_ATTACKS_DRAWS_CASTS_TRIGGER_RULES,
  ...OPPONENT_ATTACKS_YOU_TRIGGER_RULES,
  ...ATTACKS_YOU_OR_WALKERS_TRIGGER_RULES,
  ...MONARCH_TRIGGER_RULES,
  ...LOOT_DISPUTE_TRIGGER_RULES,
  // CR 700.14: "you expend N".
  ...EXPEND_TRIGGER_RULES,
  // Stage P68 (D-229): cards leaving a graveyard, exiled from a library or graveyard, "casts their second spell each turn", creatures with a mana value
  // entering together, "you create one or more creature tokens".
  ...COMMANDER_ZONE_TRIGGER_RULES,
  ...TEN_MOM_TRIGGER_RULES,
  ...HOFRI_TRIGGER_RULES,
  // Hero of Bretagard, Ranar the Ever-Watchful: "one or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from the battlefield".
  ...EXILE_BATCH_TRIGGER_RULES,
  ...PARTY_TIME_LIBRARY_TRIGGER_RULES,
  // Syr Konrad: "another creature dies, or a creature card is put into a graveyard from anywhere other than the battlefield, or a creature card leaves your graveyard" (a prefix
  // of which `trigger.dies` would read, so it comes first).
  ...GRAVEYARD_EVENTS_TRIGGER_RULES,
  // Jeskai free-cast cards (issue 100): "you cast your first instant or sorcery spell each turn".
  ...JESKAI_CASTFREE_TRIGGER_RULES,
  // Stage P30 (D-135): "enters untapped" and "dies or is put into exile from the battlefield" read the words after the event
  // that `trigger.enters` and `trigger.dies` stop at, so they come before those.
  ...RECURSION_TRIGGER_RULES,
  // Canoptek Spyder: "another nontoken artifact creature or Vehicle you control enters", before the plain "enters".
  ...NECRON_TRIGGER_RULES,
  // Issue 139 (Siona): "an Aura you control becomes attached to a creature you control".
  ...VIRTUE_AURA_TRIGGER_RULES,
  // Stage P31 (D-140): a group dealing combat damage, tapping for mana, a state, and "enters during the declare attackers step", which
  // `trigger.enters` would stop at.
  ...ARTIFACT_TRIGGER_RULES,
  TRIGGER_STATE_CONTROL,
  ...GOADED_BATCH_TRIGGER_RULES,
  // Teenage Mutant Ninja Turtles Commander deck (Heroes in a Half Shell): "one or more Mutants, Ninjas, and/or Turtles you control deal combat damage to a player".
  ...DAMAGE_BATCH_SUBTYPES_TRIGGER_RULES,
  TRIGGER_ENTERS,
  TRIGGER_PERMANENT_PUT_INTO_GRAVEYARD,
  TRIGGER_PERMANENT_PUT_INTO_OPPONENTS_GRAVEYARD,
  TRIGGER_DIES,
  // Karmic Justice (CR 701.8a): destruction by a spell or ability.
  ...DESTROYED_BY_TRIGGER_RULES,
  // Before the plain event: "attacks" is a prefix of "attacks alone" and of "attacks you or a planeswalker you control"
  // (stage P29), and the first rule that reads a prefix wins.
  TRIGGER_ATTACKS_YOU,
  TRIGGER_ATTACKS_ALONE,
  // Ironsoul Enforcer: "~ or a commander you control attacks alone".
  ...SELF_OR_COMMANDER_ALONE_TRIGGER_RULES,
  // Stage P32 (D-147): "attacks while you don't control another Dinosaur", of which "attacks" is a prefix.
  ...DINOSAUR_TRIGGER_RULES,
  // Stage P34 (D-152): "attacks for the first time each turn", of which "attacks" is a prefix.
  ...DRAGON_TRIGGER_RULES,
  TRIGGER_ATTACKS_UNBLOCKED,
  TRIGGER_ATTACKS,
  TRIGGER_BECOMES_TAPPED,
  // The Ninth Doctor: before the plain "becomes untapped", which would stop short of "during your untap step".
  TRIGGER_SELF_UNTAPPED_IN_UNTAP_STEP,
  TRIGGER_BECOMES_UNTAPPED,
  TRIGGER_BECOMES_MONSTROUS,
  TRIGGER_BECOMES_RENOWNED,
  TRIGGER_BECOMES_CREWED,
  TRIGGER_TURNED_FACE_UP,
  TRIGGER_BLOCKS_A_CREATURE,
  TRIGGER_BLOCKS,
  TRIGGER_BECOMES_BLOCKED,
  TRIGGER_SACRIFICE,
  TRIGGER_STEP_OF_ENCHANTED_CONTROLLER,
  TRIGGER_UPKEEP,
  TRIGGER_ENCHANTED_FIRST_UPKEEP,
  TRIGGER_END_STEP,
  ...EVENT_TRIGGER_RULES,
  ...TIMEY_TRIGGER_RULES,
  // Issue 347: "enchanted creature deals damage to an opponent".
  ...DEALS_DAMAGE_TRIGGER_RULES,
  // Issue 25 (D-333): "a source you control deals noncombat damage to an opponent".
  ...NONCOMBAT_DAMAGE_TRIGGER_RULES,
  // Ghyrson Starn, The Red Terror: "another source you control deals exactly 1 damage to a permanent or player".
  ...SOURCE_DAMAGE_TRIGGER_RULES,
  // Issue 190 (Sun Droplet): "you're dealt damage".
  ...PLAYER_DEALT_DAMAGE_TRIGGER_RULES,
  // Riders of Rohan deck, group D (Selfless Squire): "damage that would be dealt to you is prevented".
  ...DAMAGE_PREVENTED_TRIGGER_RULES,
  // D-391 (Hashaton, group 9): "a source deals damage to ~".
  ...HASHATON_G9_TRIGGER_RULES,
  // Stage P49 (D-206): "one or more other creatures and/or artifacts you control die", "you discard a card".
  ...VRASKA_TRIGGER_RULES,
  ...LEAVES_BATCH_TRIGGER_RULES,
  // Hashaton deck, group 1 (D-374): "you cycle or discard another card".
  ...HASHATON_G1_TRIGGER_RULES,
  // Mind Flayarrrs deck, group 4: "a player mills one or more creature cards".
  ...MILL_TRIGGER_RULES,
  // Gisa deck, group 2 (D-464, D-465): "you commit a crime", "you create or sacrifice a token".
  ...GISA_G2_TRIGGER_RULES,
  // Peace Offering deck (issue 112, Jolly Gerbils): "you give a gift".
  ...GIFT_TRIGGER_RULES,
  // Death Toll deck, group D: "you play a card with two or more card types".
  ...DEATH_TOLL_D_TRIGGER_RULES,
  ...FLINT_TRIGGER_RULES,
  // Wizened Mentor (issue 104): "an opponent activates an ability of a permanent that isn't a mana ability".
  ...ACTIVATES_ABILITY_TRIGGER_RULES,
  // Limit Break deck, group 4 (Professor Hojo): "one or more creatures you control become the target of an activated ability".
  ...LIMIT_BREAK_G4_TRIGGER_RULES,
  // Everyone's Invited deck, group 4 (Unsettled Mariner): "you or a permanent you control becomes the target of a spell or ability an opponent controls".
  ...YOU_OR_PERMANENT_TARGETED_TRIGGER_RULES,
  // Hylda deck, group 1 (issue 42, D-510, D-513): "you tap an untapped creature an opponent controls", "you scry".
  ...HYLDA_G1_TRIGGER_RULES,
  // Galadriel deck, group 1 (issue 43): "you scry or surveil", "you surveil".
  ...GALADRIEL_G1_TRIGGER_RULES,
  ...POWER_HUNGRY_TRIGGER_RULES,
  // Galadriel deck, group 3 (issue 43): "you roll a die's highest natural result".
  ...GALADRIEL_G3_TRIGGER_RULES,
  // Mr. House: "you roll a 4 or higher".
  ...ROLL_AT_LEAST_TRIGGER_RULES,
  ...COIN_FLIP_TRIGGER_RULES,
  ...SEARCHES_TRIGGER_RULES,
  ...CLASH_TRIGGER_RULES,
  // Inquisitor Eisenhorn (CR 701.20a): "you reveal an instant or sorcery card this way".
  ...REVEAL_DRAWN_TRIGGER_RULES,
  // Share the Spoils (CR 104.3): "an opponent loses the game".
  ...LOSE_GAME_TRIGGER_RULES,
  ...VOTING_TRIGGER_RULES,
  // Death Toll deck, group B: "a land card is put into your graveyard from anywhere".
  ...DEATH_TOLL_B_TRIGGER_RULES,
  // Troyan 2 deck (issue 400): "~ is put into a graveyard from anywhere".
  ...TROYAN2_TRIGGER_RULES,
  ...PUT_WITH_TRIGGER_RULES,
  // Mind Flayarrrs deck, group 8: "a card is put into an opponent's graveyard from anywhere".
  ...MIND_FLAYARRRS_G8_TRIGGER_RULES,
  // Risky Move: "you gain control of ~ from another player".
  ...CONTROL_GAIN_TRIGGER_RULES,
  // Centaur Vinecrasher: "a land card is put into a graveyard from anywhere".
  // Ahoy Mateys deck, group 1: "one or more Pirates you control deal damage to a player".
  ...DAMAGE_BATCH_TRIGGER_RULES,
  TRIGGER_CHAPTER,
];
