import { choice, literal, map, optional, pattern, separatedBy1, sequence } from '../../combinators';
import type { IrCost, IrKeyword } from '../../ir/types';
import { defineRule, family, node } from '../registry';
import { affinityKeyword } from './affinity';
import { AHOY_G10_KEYWORD_RULES } from './ahoy-g10';
import { ALT_COST_KEYWORD_RULES } from './alt-costs';
import { ATTACHMENT_KEYWORD_RULES } from './attachments';
import { BUSHIDO_X_KEYWORD_RULES } from './bushido-x';
import { CASTING_KEYWORD_RULES } from './casting';
import { CHAMPION_KEYWORD_RULES } from './champion';
import { COMMANDER_KEYWORD_RULES } from './commander';
import { COMPANION_KEYWORD_RULES } from './companion';
import { COPY_KEYWORD_RULES } from './copies';
import { COUNTER_BLITZ_C_KEYWORD_RULES } from './counter-blitz-c';
import { COUNTER_INTELLIGENCE_G2_KEYWORD_RULES } from './counter-intelligence-g2';
import { CREATIVE_ENERGY_F_KEYWORD_RULES } from './creative-energy-f';
import { DECK_LIMIT_KEYWORD_RULES } from './deck-limit';
import { EMERGE_RULES } from './emerge';
import { ENCHANT_CREATURE_OR_VEHICLE_KEYWORD_RULES } from './enchant-creature-or-vehicle';
import { ESCALATE_KEYWORD_RULES } from './escalate';
import { FORTIFY_KEYWORD_RULES } from './fortify';
import { GALADRIEL_G3_KEYWORD_RULES } from './galadriel-g3';
import { GIFT_KEYWORD_RULES } from './gift';
import { hexproofFromAbilitiesKeyword, hexproofFromQualityKeyword } from './hexproof-abilities';
import { LATER_KEYWORD_RULES } from './later';
import { LEVEL_UP_KEYWORD_RULES } from './level-up';
import { LIVING_WEAPON_KEYWORD_RULES } from './living-weapon';
import { MIND_FLAYARRRS_G8_KEYWORD_RULES } from './mind-flayarrrs-g8';
import { MIND_SEIZE_B_KEYWORD_RULES } from './mind-seize-b';
import { NINJUTSU_KEYWORD_RULES } from './ninjutsu';
import { numberedKeyword } from './numbered';
import { OBSCURA_G2_KEYWORD_RULES } from './obscura-g2';
import { OFFERING_RULES } from './offering';
import { OFFSPRING_KEYWORD_RULES } from './offspring';
import { OUTLAST_KEYWORD_RULES } from './outlast';
import { PARTNER_CHARACTER_SELECT_KEYWORD_RULES } from './partner-character-select';
import { PARTNER_VARIANT_KEYWORD_RULES } from './partner-variants';
import { PARTNER_WITH_KEYWORD_RULES } from './partner-with';
import { PLOT_KEYWORD_RULES } from './plot';
import { protectionKeyword } from './protection';
import { REINFORCE_KEYWORD_RULES } from './reinforce';
import { simpleKeyword } from './simple';
import { SPEED_KEYWORD_RULES } from './speed';
import { SPLICE_KEYWORD_RULES } from './splice';
import { SQUAD_KEYWORD_RULES } from './squad';
import { STATION_KEYWORD_RULES } from './station';
import { TRANSMUTE_KEYWORD_RULES } from './transmute';
import { TYPECYCLING_RULES } from './typecycling';
import { UPKEEP_KEYWORD_RULES } from './upkeep';
import { VANISHING_KEYWORD_RULES } from './vanishing';
import { plainWard, WARD_CREW_RULES } from './ward-crew';

const KEYWORD = choice(
  protectionKeyword('keyword.line'),
  hexproofFromAbilitiesKeyword('keyword.line'),
  hexproofFromQualityKeyword('keyword.line'),
  simpleKeyword('keyword.line'),
  numberedKeyword('keyword.line'),
  affinityKeyword('keyword.line'),
);
const SEPARATOR = pattern(/[,;]\s*/);

/**
 * `keyword.line`: a line made only of keywords without parameters, separated by commas or
 * semicolons ("Flying, first strike"); one IR keyword each (CR 702: keyword abilities). Every
 * keyword the grammar knows is recognised; whether the engine runs it is the lowering's
 * business (`keyword:<kind>` in `needs`). Stage P17 added the keywords of the engine's keyword batch 1
 * (Changeling, Devoid, Partner, Exalted, Persist, Undying, Infect, Wither, Split second) and the two
 * that take a whole number ("Toxic 1", "Annihilator 2"). Stage P21 added the keywords of the engine's
 * keyword batch 2 (D-116, D-120): Skulk, Battle cry, Mentor, Evolve, Extort, Convoke, Improvise, Delve and
 * Cascade, "Bushido N" and "Affinity for [permanents]" (card types and subtypes of what the caster
 * controls: "artifacts", "artifact creatures", "Plains", "Equipment"). Ninjutsu
 * is a keyword the engine does not run, so no rule reads it; Storm and Replicate are read by rules of their own (stage P27, `keyword.storm`, `keyword.replicate`); Echo and Cumulative upkeep are
 * read by rules of their own (stage P25, `keyword.echo`, `keyword.cumulative-upkeep`), and so are Suspend,
 * Madness and Foretell (stage P26, `keyword.suspend`, `keyword.madness`, `keyword.foretell`). Overload, Evoke and Dash
 * are alternative costs of the face, read by rules of their own (stage P22, `keyword.overload`, `keyword.evoke`,
 * `keyword.dash`), and so are Spectacle, Escape and Unearth (stage P23, `keyword.spectacle`, `keyword.escape`,
 * `keyword.unearth`), and Encore (stage P40, D-186, `keyword.encore`: a rule of its own like Unearth). Riot and "Devour N" are read here (stage P40). "Choose a Background" is read since stage P35 (D-176, CR 702.124k): a deck-construction ability, as Partner, with no
 * effect in the game. The other forms of Partner ("Partner with
 * [name]", "Partner—Friends forever", "Doctor's companion", CR 702.124) are
 * other abilities the engine does not build, so they are not read. A keyword with another parameter
 * (a "Protection from" a quality that is not a color) is not part of the rule, so the whole line stays unparsed; Cycling,
 * typecycling, Equip, Enchant, Kicker, Multikicker, Flashback, Overload, Evoke, Dash, Spectacle, Escape, Unearth, Ward and Crew have
 * rules of their own. The one parameterised keyword a list may end with is a ward
 * with a plain mana cost ("Flying, ward {2}", CR 702.21a; 22 cards in the backlog have the shape
 * "Flying, ward {M}"); ward first or in the middle, other costs and other keywords with a parameter
 * are not read, and "Ward {2}" alone is `keyword.ward`.
 */
export const KEYWORD_LINE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.line',
  family: 'keyword',
  leading: [],
  cites: [
    'CR 702.1 (Keyword Abilities)',
    'CR 702.108a (Prowess)',
    'CR 702.73a (Changeling)',
    'CR 702.114a (Devoid)',
    'CR 702.124h (Partner)',
    'CR 702.83a (Exalted)',
    'CR 702.86a (Annihilator)',
    'CR 702.79a (Persist)',
    'CR 702.93a (Undying)',
    'CR 702.90a (Infect)',
    'CR 702.80a (Wither)',
    'CR 702.164a (Toxic)',
    'CR 702.61a (Split Second)',
    'CR 702.127a (Aftermath)',
    'CR 702.102a (Fuse)',
    'CR 702.118a (Skulk)',
    'CR 702.91a (Battle Cry)',
    'CR 702.134a (Mentor)',
    'CR 702.100a (Evolve)',
    'CR 702.45a (Bushido)',
    'CR 702.101a (Extort)',
    'CR 702.41a (Affinity)',
    'CR 702.51a (Convoke)',
    'CR 702.126a (Improvise)',
    'CR 702.66a (Delve)',
    'CR 702.125a (Undaunted)',
    'CR 702.85a (Cascade)',
    'CR 702.82a (Devour)',
    'CR 702.136a (Riot)',
    'CR 702.131b (Ascend)',
    'CR 702.95a (Soulbond)',
    'CR 702.145 (Daybound and Nightbound)',
  ],
  examples: [
    'Flying',
    'first strike',
    'Flying, first strike, lifelink',
    'Flying; trample',
    'Trample,haste',
    'Prowess',
    'Flying, prowess',
    'Flying, ward {2}',
    'Flying, first strike, ward {1}{W}',
    'Haste; ward {3}',
    'Changeling',
    'Devoid',
    'Partner',
    'Exalted',
    'Persist',
    'Undying',
    'Infect',
    'Wither',
    'Split second',
    'split second',
    'Toxic 1',
    'Annihilator 2',
    // CR 702.189a: Firebending N.
    'Firebending 2',
    'Haste, firebending 4',
    // D-472 (CR 702.130a): Afflict N.
    'Afflict 3',
    // Issue 102 (CR 702.52a): Dredge N.
    'Dredge 3',
    'Flying, afflict 2',
    'Mobilize 1',
    'Fabricate 2',
    'Afterlife 1',
    'Afterlife 2',
    // CR 702.58a: Graft N.
    'Graft 3',
    'Graft 1',
    'Flying, infect',
    'Infect, wither',
    'Trample, toxic 1',
    'Flying; exalted',
    'Haste, annihilator 3, ward {2}',
    'Flying, changeling, undying',
    'Skulk',
    // Stage P35 (D-176, CR 702.124k): a deck-construction ability with no effect in the game.
    'Choose a Background',
    'choose a background',
    'Battle cry',
    'battle cry',
    'Mentor',
    'Evolve',
    'Extort',
    'Convoke',
    'Improvise',
    'Delve',
    'Cascade',
    // Prismari deck, group 3 (issue 87, D-665, D-666): Demonstrate and Retrace, alone and in a list (the reminder text is stripped before the line is read).
    'Demonstrate',
    'Retrace',
    'Cascade, retrace',
    'Retrace, flying',
    // CR 702.133a: Jump-start (the reminder text is stripped before the line is read).
    'Jump-start',
    // CR 702.125a: Undaunted (the reminder text is stripped before the line is read).
    'Undaunted',
    'Undaunted, flying',
    // CR 702.127a: Aftermath on the second half of a split card (the reminder text is stripped before the line is read).
    'Aftermath',
    'aftermath',
    // CR 702.102a: Fuse on a split card (the reminder text is stripped before the line is read).
    'Fuse',
    'Bushido 1',
    'Bushido 2',
    // Stage P40 (D-186, CR 702.82a, 702.136a): Devour N and Riot.
    'Riot',
    'riot',
    'Devour 1',
    'Devour 2',
    'Flying, devour 2',
    // CR 702.82c: "Devour Food 3", the variant with a quality.
    'Devour Food 3',
    'Trample, riot',
    // CR 702.149a: Training, alone and in a list (the reminder text is stripped before the line is read).
    'Training',
    'training',
    'Flying, training',
    // CR 702.154a: Enlist, alone and in a list (the reminder text is stripped before the line is read).
    'Enlist',
    'enlist',
    'Flying, enlist',
    // CR 702.98a: Unleash (the reminder text is stripped before the line is read).
    'Unleash',
    'unleash',
    'Flying, unleash',
    // CR 702.44a: Sunburst, alone and in a list (its reminder text is stripped before the line is read).
    'Sunburst',
    'sunburst',
    'Flying, sunburst',
    // D-264 (CR 702.131b): Ascend on a permanent.
    'Ascend',
    'ascend',
    // Storied: the enduring story (the reminder text is stripped before the line is read).
    'Storied',
    'storied',
    // D-286 (CR 702.95a): Soulbond, alone and in a list (its reminder text is stripped before the line is read).
    'Soulbond',
    'soulbond',
    // CR 702.145 (Daybound and Nightbound), alone and in a list.
    'Daybound',
    'Nightbound',
    'daybound',
    'Trample, daybound',
    'Nightbound, flying',
    'Flying, soulbond',
    'Soulbond, flying',
    'Affinity for artifacts',
    'Affinity for tokens',
    'Affinity for artifact creatures',
    'Affinity for historic permanents',
    'Affinity for Plains',
    'Affinity for Islands',
    'Affinity for Equipment',
    // Junk Winder (issue 111, CR 111.1): the tokens the caster controls.
    'Affinity for tokens',
    'Affinity for nontoken creatures',
    'Ravenous',
    'Flying, ravenous',
    'Flying, skulk',
    'Haste; battle cry',
    'Flying, bushido 1',
    'Cascade, cascade',
    'Convoke; improvise',
    'Delve, flying',
    'Flying, affinity for artifacts',
    'Affinity for artifacts, flying',
    'Vigilance, mentor, ward {2}',
    // Stage P68 (D-229, CR 702.16): protection from a color.
    'Protection from red',
    'Flying, protection from black',
    'Protection from white and from blue',
    'Flying, protection from red and from green, haste',
    // CR 702.16a, 105.2: protection from multicolored sources.
    'Protection from multicolored',
    'Reach, trample, protection from multicolored',
    // CR 702.16a, 202.3: protection from sources with a stated mana value.
    'Lifelink, protection from mana value 3 or greater',
    'Protection from mana value 2 or less',
    'Protection from mana value 0',
    // CR 702.16a, 205.2a (Teysa, Envoy of Ghosts): protection from a card type.
    'Protection from creatures',
    'Vigilance, protection from creatures',
    'Protection from artifacts and from enchantments',
    // CR 702.16a, 205.3m (Cybernetica Datasmith): protection from a creature type, in the plural.
    'Protection from Robots',
    'Protection from Dogs and from Wolves',
    // CR 702.16j: protection from each object.
    'Protection from everything',
    'Vigilance, protection from everything',
  ],
  rejects: [
    'Protection from Robot',
    'Protection from Robots.',
    'Protection from everythingx',
    'Ward {2}',
    'Protection from monocolored',
    'Protection from mana value',
    'Protection from mana value 3 or more',
    'Protection from multicolored and from red',
    'Protection from multicoloredx',
    'Protection from artifact',
    'Protection from nonblack creatures',
    'Protection from red and blue',
    'Protection from red and from red',
    'Protection from',
    'Protection from red.',
    'Flashback {2}{R}',
    'Flyingx',
    'Flying.',
    'Flying,',
    'Prowessx',
    'Ascendx',
    'Storied 1',
    'Storiedx',
    'Ascend 1',
    'Daybound.',
    'Daybound 1',
    'Nightbound {1}',
    'Daybounds',
    'Soulbond.',
    'Soulbonds',
    'Soulbond 1',
    'Soulbond {1}',
    'Flying soulbond',
    'Soulbonded',
    'Flying, ward {2}, haste',
    'Flying, ward {X}',
    'Flying, ward',
    'Flying, ward—Pay 2 life.',
    'Flying, ward—Discard a card.',
    'Flying ward {2}',
    'Ward {2}, flying',
    'Flying, ward {2}.',
    'Partner with a friend',
    'Partner—Friends forever',
    'Friends forever',
    'Doctor’s companion',
    'Toxic',
    'Toxic 0',
    'Toxic X',
    'Toxic two',
    'Toxic 1.',
    'Toxic 1 2',
    'Annihilator',
    'Annihilator 0',
    'Annihilator 02',
    'Annihilator X',
    'Dredge',
    'Dredge 0',
    'Dredge X',
    'Firebending',
    'Firebending 0',
    'Firebending X',
    'Firebending {R}',
    'Afflict',
    'Afflict 0',
    'Afterlife 0',
    'Afterlife',
    'Afflict X',
    'Afflict three',
    'Afflict 3 4',
    'Afflict {1}',
    'Graft',
    'Graft X',
    'Graft 0',
    'Aftermath {2}{B}',
    'Infectious',
    'Split',
    'Split second.',
    'Persist {1}',
    'Flying, toxic',
    'Skulkx',
    'Skulk.',
    'Evolved',
    'Mentor {1}',
    'Cascade {2}',
    'Convoke {C}',
    'Delve {1}',
    'Improvise.',
    'Battlecry',
    'Battle cries',
    'Bushido',
    'Bushido 0',
    'Bushido X',
    'Bushido 1.',
    'Bushido one',
    'Affinity',
    'Affinity for',
    'Affinity for artifact',
    'Affinity for artifacts you control',
    'Affinity for each artifact',
    'Affinity for artifacts.',
    'Affinity for nonland permanents',
    'Affinity for red permanents',
    'Affinity for creatures with power 4 or greater',
    'Affinity for tapped artifacts',
    'Affinity for artifacts and Equipment',
    'Affinity for tokens you control',
    'Affinity for token',
    'Affinity for creature tokens and artifacts',
    'Ravenous 2',
    'Ravenous {1}',
    'Ravenous.',
    'Ravenouss',
    'Storm',
    'Cumulative upkeep {1}',
    'Madness {1}{R}',
    'Unearth {2}{B}',
    'Encore {3}{R}',
    'Eternalize {5}{U}{U}',
    'Embalm {5}{W}',
    'Riot.',
    'Riot {1}',
    'Riots',
    'Devour',
    'Devour 0',
    'Devour X',
    'Devour two',
    'Devour 2.',
    'Devour creature 1',
    'Devour artifact 2',
    'Devour Food',
    'Devour Food 0',
    'Devour Food X',
    'Devour Food Food 3',
    'Ninjutsu {1}{U}',
    'Overload {2}{R}',
    'Flying, storm',
  ],
  parse: map(
    sequence(
      separatedBy1(KEYWORD, SEPARATOR),
      optional(
        map(sequence(SEPARATOR, plainWard('keyword.line')), ([, ward]) => ward),
        null,
      ),
    ),
    ([keywords, ward]): readonly IrKeyword[] => (ward === null ? keywords : [...keywords, ward]),
  ),
});

/**
 * `keyword.cycling`: "Cycling {2}", "Cycling—Pay 2 life" and "Cycling—Sacrifice a land" with an optional final period (the dash
 * form is an action, so it probably ends like a sentence in real text, as Kicker's and Flashback's
 * do; UNVERIFIED for Cycling, no card in the backlog has it) (CR 702.29a: "[Cost], Discard this card:
 * Draw a card", an activated ability that works only from the hand). The cost is a plain mana cost,
 * a payment of life or a sacrifice of a permanent, the three the engine pays for it; "Plainscycling {2}", "Basic landcycling" and
 * a cost of anything else are other keywords and stay unread.
 */
export const KEYWORD_CYCLING = defineRule<readonly IrKeyword[]>({
  id: 'keyword.cycling',
  family: 'keyword',
  leading: ['cycling', 'cycling—pay', 'cycling—sacrifice'],
  cites: ['CR 702.29a (Cycling)', 'CR 702.29 (Cycling)', 'CR 118.1 (Costs)'],
  examples: [
    'Cycling {2}',
    'Cycling {G}',
    'Cycling {1}{U}',
    // Issue 81 (Shark Typhoon): the X of a cycling cost is announced as the ability is activated.
    'Cycling {X}{1}{U}',
    'Cycling—Pay 2 life',
    'Cycling—Pay 2 life.',
    // Edge of Autumn (CR 702.29a): a cost that is a sacrifice.
    'Cycling—Sacrifice a land.',
    'cycling {3}',
  ],
  rejects: [
    'Cycling',
    'Cycling {X/U}',
    'Cycling {W/U}',
    'Cycling {2}.',
    'Cycling—Discard a card',
    'Cycling—Pay 0 life',
    'Cycling—Pay 2 life..',
    'Cycling—Sacrifice',
    'Plainscycling {2}',
    'Cycling {2}, cycling {3}',
    'Cycling {2} and flying',
  ],
  parse: map(
    node<readonly IrCost[], IrKeyword>(
      'keyword.cycling',
      map(
        choice<IrCost>(
          map(
            sequence(
              literal('cycling '),
              family<IrCost>('cost', { only: ['cost.mana', 'cost.mana-x'] }),
            ),
            ([, cost]) => cost,
          ),
          // A cost that is an action ends like a sentence, as Kicker and Flashback do (the
          // corpus's real text for those has the period); the plain `{M}` form has none.
          map(
            sequence(
              literal('cycling—'),
              family<IrCost>('cost', { only: ['cost.pay-life', 'cost.sacrifice'] }),
              optional(literal('.'), null),
            ),
            ([, cost]) => cost,
          ),
        ),
        (cost): readonly IrCost[] => [cost],
      ),
      (cost) => ({ kind: 'keyword', name: 'cycling', params: [], cost }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const KEYWORD_RULES = [
  // D-490 (Gisa deck, group 3): "Partner with Regna, the Redeemer" starts like the plain keyword Partner, which `keyword.line` reads a prefix of: tried first.
  ...PARTNER_WITH_KEYWORD_RULES,
  ...DECK_LIMIT_KEYWORD_RULES,
  ...PARTNER_CHARACTER_SELECT_KEYWORD_RULES,
  ...PARTNER_VARIANT_KEYWORD_RULES,
  ...COMPANION_KEYWORD_RULES,
  KEYWORD_LINE,
  KEYWORD_CYCLING,
  ...TYPECYCLING_RULES,
  // Ahoy Mateys deck, group 10 (Arm-Mounted Anchor): "Equip {2}. This ability costs {2} less to activate if ..." starts like the plain equip, which reads a prefix of it: tried first.
  ...AHOY_G10_KEYWORD_RULES,
  // Obscura Operation deck, group 2 (In Too Deep): before `keyword.enchant`, whose shorter reading of "Enchant creature" would stop at the comma.
  ...OBSCURA_G2_KEYWORD_RULES,
  // Buckle Up deck (issue 176): "Enchant creature or Vehicle".
  ...ENCHANT_CREATURE_OR_VEHICLE_KEYWORD_RULES,
  ...ATTACHMENT_KEYWORD_RULES,
  // Counter Intelligence deck, group 2: "Equip—Pay {3} or remove a counter from ~."
  ...COUNTER_INTELLIGENCE_G2_KEYWORD_RULES,
  // Creative Energy deck, group F (issue 114): "Unearth—Pay eight {E}.", "Reconfigure—Pay {2} or {E}{E}{E}."
  ...CREATIVE_ENERGY_F_KEYWORD_RULES,
  ...CASTING_KEYWORD_RULES,
  ...CHAMPION_KEYWORD_RULES,
  ...VANISHING_KEYWORD_RULES,
  ...ALT_COST_KEYWORD_RULES,
  // Eldrazi Incursion deck, group F (issue 115): "Emerge {5}{U}{U}".
  ...EMERGE_RULES,
  ...OFFERING_RULES,
  ...UPKEEP_KEYWORD_RULES,
  ...LATER_KEYWORD_RULES,
  ...COPY_KEYWORD_RULES,
  ...GIFT_KEYWORD_RULES,
  ...LIVING_WEAPON_KEYWORD_RULES,
  ...COMMANDER_KEYWORD_RULES,
  ...ESCALATE_KEYWORD_RULES,
  ...COUNTER_BLITZ_C_KEYWORD_RULES,
  ...WARD_CREW_RULES,
  // CR 702.184a (Station).
  ...STATION_KEYWORD_RULES,
  // CR 702.45a (Bushido): "~ has bushido X, where X is the number of attacking creatures."
  ...BUSHIDO_X_KEYWORD_RULES,
  // CR 702.87a (Level up): "Level up {1}{G}".
  ...LEVEL_UP_KEYWORD_RULES,
  // Galadriel deck, group 3 (D-548): "Buyback {2}".
  ...GALADRIEL_G3_KEYWORD_RULES,
  // Animated Army deck (issue 110): "Offspring {1}".
  ...OFFSPRING_KEYWORD_RULES,
  // CR 702.157a (Squad): "Squad {1}{W}".
  ...SQUAD_KEYWORD_RULES,
  // CR 702.47a (Splice): "Splice onto Arcane {1}{R}".
  ...SPLICE_KEYWORD_RULES,
  // Mind Flayarrrs deck, group 8: "Replicate—Tap an untapped Horror you control."
  ...MIND_FLAYARRRS_G8_KEYWORD_RULES,
  // CR 702.170a (Plot): "Plot {3}{U}".
  ...PLOT_KEYWORD_RULES,
  // CR 702.49a (Ninjutsu, unverified): "Ninjutsu {1}{R}".
  ...NINJUTSU_KEYWORD_RULES,
  ...TRANSMUTE_KEYWORD_RULES,
  // CR 702.107a (Outlast): "Outlast {W}".
  ...OUTLAST_KEYWORD_RULES,
  ...FORTIFY_KEYWORD_RULES,
  ...REINFORCE_KEYWORD_RULES,
  // CR 702.179a (Start your engines!), issue 144.
  ...SPEED_KEYWORD_RULES,
  // CR 702.61a, 702.33d (Molten Disaster).
  ...MIND_SEIZE_B_KEYWORD_RULES,
];
