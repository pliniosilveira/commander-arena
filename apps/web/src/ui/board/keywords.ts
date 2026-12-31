/**
 * Short glyph chips for keyword abilities (CR 702) and for restrictions and requirements (D-094);
 * the full name rides in the tooltip.
 */
import type { ObjectView, Restriction } from '@commander-arena/engine';
import {
  FOR_MIRRODIN_REMINDER,
  JOB_SELECT_REMINDER,
  LIVING_WEAPON_REMINDER,
} from '../../game/artifacts-text';
import { ESCALATE_REMINDER, hideawayReminder } from '../../game/dinosaurs-text';
import { DETHRONE_REMINDER, MYRIAD_REMINDER, READ_AHEAD_REMINDER } from '../../game/dragons-text';
import { EMBALM_REMINDER } from '../../game/embalm-text';
import { DECAYED_REMINDER } from '../../game/gisa-g5-text';
import { ETERNALIZE_REMINDER } from '../../game/hashaton-g5-text';
import {
  devourReminder,
  ENCORE_REMINDER,
  NINJUTSU_REMINDER,
  RIOT_REMINDER,
  SUNBURST_REMINDER,
  UNLEASH_REMINDER,
} from '../../game/keywords-text';

const LABELS: Readonly<Record<string, readonly [short: string, full: string]>> = {
  flying: ['Fly', 'Flying'],
  firstStrike: ['FS', 'First strike'],
  doubleStrike: ['DS', 'Double strike'],
  deathtouch: ['DT', 'Deathtouch'],
  defender: ['Def', 'Defender'],
  haste: ['Hst', 'Haste'],
  hexproof: ['Hex', 'Hexproof'],
  // Veil of Summer (CR 702.11d): hexproof from colors.
  hexproofFrom: ['HexF', 'Hexproof from colors or abilities'],
  shroud: ['Shr', 'Shroud'],
  indestructible: ['Ind', 'Indestructible'],
  lifelink: ['LL', 'Lifelink'],
  menace: ['Men', 'Menace'],
  reach: ['Rch', 'Reach'],
  trample: ['Trm', 'Trample'],
  vigilance: ['Vig', 'Vigilance'],
  flash: ['Fls', 'Flash'],
  ward: ['Wrd', 'Ward'],
  protection: ['Pro', 'Protection'],
  crew: ['Crew', 'Crew'],
  saddle: ['Saddle', 'Saddle'],
  station: ['Stn', 'Station'],
  fear: ['Fear', 'Fear'],
  intimidate: ['Int', 'Intimidate'],
  shadow: ['Shd', 'Shadow'],
  horsemanship: ['Hrs', 'Horsemanship'],
  landwalk: ['Lw', 'Landwalk'],
  // Keyword batch 1 (D-104, D-110).
  changeling: ['Chg', 'Changeling'],
  devoid: ['Dvd', 'Devoid'],
  exalted: ['Exl', 'Exalted'],
  annihilator: ['Ann', 'Annihilator'],
  // Maestros Massacre deck (CR 702.153a): Casualty N, on a spell.
  casualty: ['Cas', 'Casualty'],
  // Arcane Maelstrom deck (CR 702.78a): Conspire, given to a spell as it is cast.
  conspire: ['Csp', 'Conspire'],
  // Azula deck (CR 702.189a): Firebending N.
  firebending: ['Fbd', 'Firebending'],
  // Gisa deck group 1 (D-472): Afflict N (CR 702.130a).
  afflict: ['Afl', 'Afflict'],
  // Issue 102: Dredge N (CR 702.52a).
  dredge: ['Dre', 'Dredge'],
  mobilize: ['Mob', 'Mobilize'],
  fabricate: ['Fab', 'Fabricate'],
  afterlife: ['Aft', 'Afterlife'],
  soulshift: ['Sft', 'Soulshift'],
  recover: ['Rcv', 'Recover'],
  modular: ['Mod', 'Modular'],
  fading: ['Fad', 'Fading'],
  rampage: ['Rmp', 'Rampage'],
  ingest: ['Ing', 'Ingest'],
  renown: ['Rnw', 'Renown'],
  graft: ['Grf', 'Graft'],
  bloodthirst: ['Bth', 'Bloodthirst'],
  backup: ['Bkp', 'Backup'],
  persist: ['Per', 'Persist'],
  undying: ['Und', 'Undying'],
  infect: ['Inf', 'Infect'],
  wither: ['Wth', 'Wither'],
  toxic: ['Tox', 'Toxic'],
  splitSecond: ['Spl', 'Split second'],
  partner: ['Ptn', 'Partner'],
  // D-490 (CR 702.124j): the name rides in the tooltip (`PARAMETERIZED`).
  partnerWith: ['Ptn', 'Partner with'],
  typecycling: ['Tcy', 'Typecycling'],
  multikicker: ['MK', 'Multikicker'],
  // Keyword batch 2 (D-116, D-120). Regenerate is an activated ability, not a keyword: it has no chip.
  skulk: ['Skl', 'Skulk'],
  battleCry: ['BC', 'Battle cry'],
  mentor: ['Mnt', 'Mentor'],
  evolve: ['Evo', 'Evolve'],
  bushido: ['Bus', 'Bushido'],
  // CR 702.25a (Flanking).
  flanking: ['Flk', 'Flanking'],
  extort: ['Ext', 'Extort'],
  // Exploit (CR 702.110a).
  exploit: ['Exp', 'Exploit (When this creature enters, you may sacrifice a creature.)'],
  // Champion (CR 702.72a).
  champion: [
    'Chm',
    'Champion (When this creature enters, sacrifice it unless you exile another of the kind it names; it returns when this creature leaves.)',
  ],
  // Ravenous (CR 702.156a).
  ravenous: [
    'Rav',
    'Ravenous (This creature enters with X +1/+1 counters on it. If X is 5 or more, draw a card when it enters.)',
  ],
  affinity: ['Aff', 'Affinity'],
  undaunted: ['Und', 'Undaunted'],
  convoke: ['Cvk', 'Convoke'],
  improvise: ['Imp', 'Improvise'],
  delve: ['Dlv', 'Delve'],
  cascade: ['Csc', 'Cascade'],
  // Prismari group 3 (D-666, D-667): Demonstrate and Retrace.
  demonstrate: ['Dem', 'Demonstrate'],
  retrace: ['Rtr', 'Retrace'],
  jumpStart: ['JmS', 'Jump-start'],
  aftermath: ['Aft', 'Aftermath'],
  // CR 702.102a: Fuse, both halves of a split card cast from the hand.
  fuse: ['Fus', 'Fuse'],
  // Ascend on a permanent (D-264, CR 702.131b).
  ascend: ['Asc', 'Ascend'],
  storied: ['Sty', 'Storied'],
  soulbond: ['Sbd', 'Soulbond'],
  // Start your engines! (issue 144, CR 702.179a).
  startYourEngines: ['Eng', 'Start your engines!'],
  // The upkeep slice (D-127).
  echo: ['Ech', 'Echo'],
  cumulativeUpkeep: ['CU', 'Cumulative upkeep'],
  // Copies of spells (D-129).
  storm: ['Stm', 'Storm'],
  gravestorm: [
    'GSt',
    'Gravestorm (When you cast this spell, copy it for each permanent put into a graveyard from the battlefield this turn.)',
  ],
  replicate: ['Rep', 'Replicate'],
  // Rebound (CR 702.88a): on an instant or a sorcery.
  rebound: ['Rbd', 'Rebound'],
  cipher: ['Cph', 'Cipher'],
  paradigm: ['Prd', 'Paradigm'],
  // Buyback (Galadriel group 3, CR 702.27a): the cost rides in the chip (`PARAMETERIZED`).
  buyback: ['Bb', 'Buyback'],
  // Offspring (CR 702.175a): the cost rides in the chip (`PARAMETERIZED`).
  offspring: ['Off', 'Offspring'],
  // Squad (CR 702.157a): the cost rides in the chip (`PARAMETERIZED`).
  squad: ['Sqd', 'Squad'],
  // Level up (CR 702.87a): the cost rides in the chip (`PARAMETERIZED`).
  levelUp: ['Lvl', 'Level up'],
  // Gift (D-135, CR 702.174): what is given rides in the tooltip (`PARAMETERIZED`).
  gift: ['Gft', 'Gift'],
  // The Artifacts slice (D-139): the reminder text rides in the tooltip (CR 702.92a).
  livingWeapon: ['LW', LIVING_WEAPON_REMINDER],
  // Job select (D-206).
  jobSelect: ['JS', JOB_SELECT_REMINDER],
  // For Mirrodin! (CR 702.163).
  forMirrodin: ['FM', FOR_MIRRODIN_REMINDER],
  // The Dinosaurs slice (D-145): the cost or number rides in the chip (`PARAMETERIZED`), the reminder in the tooltip.
  escalate: ['Esc', 'Escalate'],
  hideaway: ['Hid', 'Hideaway'],
  // Vanishing (CR 702.63a): the number rides in the chip (`PARAMETERIZED`).
  vanishing: ['Van', 'Vanishing'],
  // The Dragons slice (D-151): the reminder text (CR 702.155a, 702.105a, 702.116a) rides in the tooltip.
  readAhead: ['RA', `Read ahead (${READ_AHEAD_REMINDER})`],
  dethrone: ['Dth', `Dethrone (${DETHRONE_REMINDER})`],
  melee: [
    'Mel',
    'Melee (Whenever this creature attacks, it gets +1/+1 until end of turn for each opponent you attacked this combat.)',
  ],
  training: [
    'Trn',
    'Training (Whenever this creature and at least one other creature with greater power attack, put a +1/+1 counter on this creature.)',
  ],
  enlist: [
    'Enl',
    "Enlist (As this creature attacks, you may tap up to one untapped creature you control that you didn't choose to attack with and that either has haste or has been under your control continuously since this turn began. When you do, this creature gets +X/+0 until end of turn, where X is the tapped creature's power.)",
  ],
  myriad: ['Myr', `Myriad (${MYRIAD_REMINDER})`],
  // Gisa deck group 5 (D-478): the reminder text (CR 702.147a) rides in the tooltip.
  decayed: ['Dec', `Decayed (${DECAYED_REMINDER})`],
  // The Korvold slice 6 (D-185): the reminder text (CR 702.141a, 702.82a, 702.136a) rides in the tooltip; Devour's number is in `PARAMETERIZED`.
  encore: ['Enc', `Encore (${ENCORE_REMINDER})`],
  // Hashaton deck group 5 (D-384): Eternalize (CR 702.129a).
  eternalize: ['Et', `Eternalize (${ETERNALIZE_REMINDER})`],
  // Issue 104: Embalm (CR 702.128a).
  embalm: ['Emb', `Embalm (${EMBALM_REMINDER})`],
  // CR 702.49a (Ninjutsu, unverified): the cost rides in the chip (`PARAMETERIZED`), the reminder in the tooltip.
  ninjutsu: ['Nin', `Ninjutsu (${NINJUTSU_REMINDER})`],
  devour: ['Dev', 'Devour'],
  riot: ['Riot', `Riot (${RIOT_REMINDER})`],
  // CR 702.98a: Unleash.
  unleash: ['Unl', `Unleash (${UNLEASH_REMINDER})`],
  // CR 702.44a: Sunburst.
  sunburst: ['Sun', `Sunburst (${SUNBURST_REMINDER})`],
};

/**
 * The keywords whose rules text carries a number or a cost the view does not (`ObjectView.keywords`
 * lists kinds only): read from the Oracle text the object shows, one chip per instance (CR 702.86b,
 * 702.164b: each counts), as `[short, full]`. A keyword granted by an effect has no such text, and
 * its chip is the bare name, never a guessed number.
 */
const PARAMETERIZED: Readonly<
  Record<string, (text: string) => readonly (readonly [short: string, full: string])[]>
> = {
  annihilator: (text) => numbered(text, 'Annihilator', 'Ann'),
  // "Casualty 2": one chip per instance (CR 702.153b: each is asked and triggers separately).
  casualty: (text) => numbered(text, 'Casualty', 'Cas'),
  // "Gift an Octopus" (CR 702.174a): the chip names the gift.
  gift: (text) =>
    [...text.matchAll(/\bgift (an? [^.(\n,]+)/gi)].map(
      (m) => ['Gft', `Gift ${(m[1] ?? '').trim()}`] as const,
    ),
  // "Firebending 2": one chip per instance (CR 702.189a: each triggers separately).
  firebending: (text) => numbered(text, 'Firebending', 'Fbd'),
  // "Afflict 3": one chip per instance (CR 702.130b: each triggers separately).
  afflict: (text) => numbered(text, 'Afflict', 'Afl'),
  dredge: (text) => numbered(text, 'Dredge', 'Dre'),
  // "Mobilize 1": one chip per instance (CR 702.181a).
  mobilize: (text) => numbered(text, 'Mobilize', 'Mob'),
  // "Fabricate 2": one chip per instance (CR 702.123b).
  fabricate: (text) => numbered(text, 'Fabricate', 'Fab'),
  afterlife: (text) => numbered(text, 'Afterlife', 'Aft'),
  // "Soulshift 3" and "Modular 2": one chip per instance (CR 702.46b, 702.43b).
  soulshift: (text) => numbered(text, 'Soulshift', 'Sft'),
  modular: (text) => numbered(text, 'Modular', 'Mod'),
  // "Fading 4" and "Rampage 2": one chip per instance (CR 702.32b, 702.23c).
  fading: (text) => numbered(text, 'Fading', 'Fad'),
  rampage: (text) => numbered(text, 'Rampage', 'Rmp'),
  // "Renown 1": one chip per instance (CR 702.112a: each triggers separately).
  renown: (text) => numbered(text, 'Renown', 'Rnw'),
  // "Graft 3": one chip per instance (CR 702.58b).
  graft: (text) => numbered(text, 'Graft', 'Grf'),
  // "Bloodthirst 2": one chip per instance (CR 702.54c).
  bloodthirst: (text) => numbered(text, 'Bloodthirst', 'Bth'),
  backup: (text) => numbered(text, 'Backup', 'Bkp'),
  // "Vanishing 3": one chip per instance (CR 702.63c: each works separately).
  vanishing: (text) => numbered(text, 'Vanishing', 'Van'),
  toxic: (text) => numbered(text, 'Toxic', 'Tox'),
  // "Bushido 1": one chip per instance (CR 702.45b: each triggers).
  bushido: (text) => numbered(text, 'Bushido', 'Bus'),
  // "Affinity for artifacts": the chip names what is counted (CR 702.41a), one per instance.
  affinity: (text) =>
    [...text.matchAll(/\baffinity for ([^.(\n,]+)/gi)].map(
      (m) => ['Aff', `Affinity for ${(m[1] ?? '').trim()}`] as const,
    ),
  // "Echo {1}{R}": one chip per instance (CR 702.30a: each triggers separately).
  echo: (text) =>
    [...text.matchAll(/\becho\s*((?:\{[^}]+\})+)/gi)].map(
      (m) => ['Ech', withCost('Echo', m[1] ?? '')] as const,
    ),
  // "Cumulative upkeep {1}" or "Cumulative upkeep—Pay 1 life.": one chip per instance (CR 702.24a).
  cumulativeUpkeep: (text) =>
    [...text.matchAll(/cumulative upkeep\s*((?:\{[^}]+\})+|—[^.(\n]*)/gi)].map(
      (m) => ['CU', withCost('Cumulative upkeep', m[1] ?? '')] as const,
    ),
  // "Replicate {2}": one chip per instance (CR 702.56a).
  replicate: (text) =>
    [...text.matchAll(/replicate\s*((?:\{[^}]+\})+)/gi)].map(
      (m) => ['Rep', withCost('Replicate', m[1] ?? '')] as const,
    ),
  // "Buyback {2}": one chip per instance (CR 702.27a).
  buyback: (text) =>
    [...text.matchAll(/buyback\s*((?:\{[^}]+\})+|—[^.(\n]*)/gi)].map(
      (m) => ['Bb', withCost('Buyback', m[1] ?? '')] as const,
    ),
  // "Recover {2}{B}": one chip per instance (CR 702.59a).
  recover: (text) =>
    [...text.matchAll(/recover\s*((?:\{[^}]+\})+)/gi)].map(
      (m) => ['Rcv', withCost('Recover', m[1] ?? '')] as const,
    ),
  // "Offspring {1}": one chip per instance (CR 702.175a).
  offspring: (text) =>
    [...text.matchAll(/offspring\s*((?:\{[^}]+\})+)/gi)].map(
      (m) => ['Off', withCost('Offspring', m[1] ?? '')] as const,
    ),
  // "Squad {1}{W}": one chip per instance (CR 702.157a).
  squad: (text) =>
    [...text.matchAll(/squad\s*((?:\{[^}]+\})+)/gi)].map(
      (m) => ['Sqd', withCost('Squad', m[1] ?? '')] as const,
    ),
  // "Level up {1}{G}": one chip per instance (CR 702.87a).
  levelUp: (text) =>
    [...text.matchAll(/level up\s*((?:\{[^}]+\})+)/gi)].map(
      (m) => ['Lvl', withCost('Level up', m[1] ?? '')] as const,
    ),
  // "Escalate {G}": the cost of each mode beyond the first (CR 702.120a), one chip per instance.
  escalate: (text) =>
    [...text.matchAll(/\bescalate\s*((?:\{[^}]+\})+|—[^.(\n]*)/gi)].map(
      (m) => ['Esc', `${withCost('Escalate', m[1] ?? '')} (${ESCALATE_REMINDER})`] as const,
    ),
  // "Devour 2": the number of counters for each creature sacrificed (CR 702.82a).
  devour: (text) =>
    [...text.matchAll(/\b[Dd]evour\s+(?:([A-Z][a-z]+)\s+)?(\d+)/g)].map(
      (m) =>
        [
          `Dev ${m[2]}`,
          `Devour ${m[1] === undefined ? '' : `${m[1]} `}${m[2]} (${devourReminder(Number(m[2]), m[1])})`,
        ] as const,
    ),
  // "Partner with Regna, the Redeemer" (D-490, CR 702.124j): the name of the card, from the line of the Oracle text the object shows.
  partnerWith: (text) =>
    [...text.matchAll(/\bpartner with ([^(\n]+)/gi)].map(
      (m) => ['Ptn', `Partner with ${(m[1] ?? '').trim()}`] as const,
    ),
  // "Encore {3}{R}": one chip per instance (CR 702.141a). Only a line that starts with the keyword is the
  // object's own: "Each Sliver creature card in your graveyard has encore {X}" gives it to other cards.
  encore: (text) =>
    [...text.matchAll(/^encore\s*((?:\{[^}]+\})+)/gim)].map(
      (m) => ['Enc', `${withCost('Encore', m[1] ?? '')} (${ENCORE_REMINDER})`] as const,
    ),
  // "Eternalize {5}{U}{U}": one chip per instance (CR 702.129a).
  eternalize: (text) =>
    [...text.matchAll(/\beternalize\s*((?:\{[^}]+\})+)/gi)].map(
      (m) => ['Et', `${withCost('Eternalize', m[1] ?? '')} (${ETERNALIZE_REMINDER})`] as const,
    ),
  // "Embalm {5}{W}": one chip per instance (CR 702.128a).
  embalm: (text) =>
    [...text.matchAll(/\bembalm\s*((?:\{[^}]+\})+)/gi)].map(
      (m) => ['Emb', `${withCost('Embalm', m[1] ?? '')} (${EMBALM_REMINDER})`] as const,
    ),
  // "Hideaway 4": the number of cards looked at (CR 702.75a).
  hideaway: (text) =>
    [...text.matchAll(/\bhideaway\s+(\d+)/gi)].map(
      (m) => [`Hid ${m[1]}`, `Hideaway ${m[1]} (${hideawayReminder(Number(m[1]))})`] as const,
    ),
  // "Ninjutsu {1}{R}": one chip per instance (CR 702.49a).
  ninjutsu: (text) =>
    [...text.matchAll(/\bninjutsu\s*((?:\{[^}]+\})+)/gi)].map(
      (m) => ['Nin', `${withCost('Ninjutsu', m[1] ?? '')} (${NINJUTSU_REMINDER})`] as const,
    ),
  multikicker: (text) =>
    [...text.matchAll(/multikicker\s*((?:\{[^}]+\})+|—[^.(\n]*)/gi)].map(
      (m) => ['MK', withCost('Multikicker', m[1] ?? '')] as const,
    ),
  typecycling: (text) =>
    [...text.matchAll(/\b((?:basic )?\w+cycling)\s*((?:\{[^}]+\})+|—[^.(\n]*)/gi)].map(
      (m) => ['Tcy', withCost(capitalized(m[1] ?? ''), m[2] ?? '')] as const,
    ),
};

/** "Multikicker {1}" or "Multikicker—Pay 2 life": a dash cost joins without a space, as printed. */
function withCost(word: string, cost: string): string {
  const c = cost.trim();
  return c.startsWith('—') ? `${word}${c}` : `${word} ${c}`;
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Annihilator 2" in the text gives `['Ann 2', 'Annihilator 2']`, once per instance. */
function numbered(
  text: string,
  word: string,
  short: string,
): readonly (readonly [short: string, full: string])[] {
  return [...text.matchAll(new RegExp(`\\b${word}\\s+(\\d+)`, 'gi'))].map(
    (m) => [`${short} ${m[1]}`, `${word} ${m[1]}`] as const,
  );
}

const RESTRICTIONS: Readonly<Record<Restriction, readonly [short: string, full: string]>> = {
  cantAttack: ['NoAtk', "Can't attack"],
  cantBlock: ['NoBlk', "Can't block"],
  cantBeBlocked: ['Unbl', "Can't be blocked"],
  // Issue 81 (CR 509.1b): the Gingerbrute token.
  cantBeBlockedExceptByHaste: ['UnblH', "Can't be blocked except by creatures with haste"],
  // CR 508.1a, 506.3 (Xantcha, Sleeper Agent): "can't attack its owner or planeswalkers its owner controls".
  cantAttackOwner: ['NoAtk', "Can't attack its owner or planeswalkers its owner controls"],
  // CR 508.1a, 508.6: "can't attack a player it has already attacked this turn".
  cantAttackPlayersAlreadyAttacked: [
    'NoAtk',
    "Can't attack a player it has already attacked this turn",
  ],
  // CR 506.5, 508.1a, 509.1a: "can't attack alone", "can't block alone".
  cantAttackAlone: ['NoAtkAlone', "Can't attack alone"],
  cantBlockAlone: ['NoBlkAlone', "Can't block alone"],
  cantBeBlockedExceptByThreeOrMore: ['Unbl3', "Can't be blocked except by three or more creatures"],
  canBlockAdditionalCreature: ['+Blk', 'Can block an additional creature each combat'],
  canBlockAnyNumberOfCreatures: ['AnyBlk', 'Can block any number of creatures'],
  cantBeBlockedExceptBySixOrMore: ['Unbl6', "Can't be blocked except by six or more creatures"],
  cantBeBlockedUnlessAllDefenderCreaturesBlock: [
    'UnblAll',
    "Can't be blocked unless all creatures defending player controls block it",
  ],
  cantBeBlockedUnlessAttackingOwner: [
    'UnblOwn',
    "Can't be blocked unless it's attacking its owner or a permanent its owner controls",
  ],
  cantBeAttacked: ['No Atk', "Can't be attacked"],
  cantBeBlockedByMoreThanOne: ['Blk≤1', "Can't be blocked by more than one creature"],
  attacksEachCombat: ['Atk!', 'Attacks each combat'],
  attacksOpponentWithMostLife: ['Atk!', 'Attacks the opponent with the most life'],
  mustBeBlocked: ['Blk!', 'Must be blocked if able'],
  mustBeBlockedByExactlyOne: ['Blk=1', 'Must be blocked by exactly one creature if able'],
  mustBeBlockedByAll: ['BlkAll', 'All creatures able to block it do so'],
  mustBlock: ['Blk!', 'Must block this turn if able'],
  doesntUntap: ['NoUnt', "Doesn't untap"],
  cantBeCountered: ['NoCtr', "Can't be countered"],
  cantBeCopied: ['NoCpy', "Can't be copied"],
  // Prismari group 2: "This creature can block only creatures with flying" (CR 509.1b).
  canBlockOnlyFlying: ['BlkFly', 'Can block only creatures with flying'],
  // Abzan Armor group A (CR 609.4, 702.3b, 510.1a).
  canAttackAsThoughNoDefender: ['AtkDef', "Can attack as though it didn't have defender"],
  canAttackAsThoughNoDefenderVsLastTurnAttackers: [
    'AtkDef',
    "Can attack players who attacked you during their last turn as though it didn't have defender",
  ],
  assignsDamageByToughness: ['DmgTgh', 'Assigns combat damage equal to its toughness'],
  // Ophidian (CR 510.1a): "~ assigns no combat damage this turn".
  assignsNoCombatDamage: ['NoDmg', 'Assigns no combat damage'],
  // Ruxa, Patient Professor (CR 510.1b, 510.1c): may assign its combat damage as though it weren't blocked.
  mayAssignDamageAsUnblocked: [
    'DmgUnbl',
    "May assign its combat damage as though it weren't blocked",
  ],
  // Galadriel group 3: "Its activated abilities can't be activated this turn" (CR 602.5).
  cantActivateAbilities: ['NoAct', "Its activated abilities can't be activated"],
  cantActivateNonManaAbilities: [
    'NoAct',
    "Its activated abilities can't be activated unless they're mana abilities",
  ],
};

/** "Islandwalk" for a landwalk of Island, "Nonbasic landwalk" for the nonbasic one (CR 702.14). */
export function landwalkName(landType: string): string {
  return landType === 'nonbasic' ? 'Nonbasic landwalk' : `${landType}walk`;
}

export function restrictionShort(r: Restriction): string {
  return RESTRICTIONS[r][0];
}

export function restrictionName(r: Restriction): string {
  return RESTRICTIONS[r][1];
}

export interface Chip {
  readonly key: string;
  readonly short: string;
  readonly full: string;
  readonly restriction: boolean;
}

/**
 * The chips of an object: its keywords (a landwalk is one chip per land type, named for it), then
 * its restrictions and requirements. Both come from the engine's view, so a "can't be blocked"
 * given by an effect shows like one printed on the card.
 */
export function chipsOf(
  o: Pick<ObjectView, 'keywords' | 'restrictions' | 'landwalks' | 'unblockableBy'> & {
    readonly oracleText?: string;
    readonly regenerationShields?: number;
  },
): Chip[] {
  const chips: Chip[] = [];
  for (const k of o.keywords) {
    const walks = k === 'landwalk' ? (o.landwalks ?? []) : [];
    const found = PARAMETERIZED[k]?.(o.oracleText ?? '') ?? [];
    if (found.length > 0) {
      found.forEach(([short, full], i) => {
        chips.push({ key: `${k}:${i}`, short, full, restriction: false });
      });
      continue;
    }
    if (walks.length === 0) {
      chips.push({ key: k, short: keywordShort(k), full: keywordName(k), restriction: false });
    }
    for (const type of walks) {
      chips.push({
        key: `landwalk:${type}`,
        short: keywordShort(k),
        full: landwalkName(type),
        restriction: false,
      });
    }
  }
  const shields = o.regenerationShields ?? 0;
  if (shields > 0) chips.push(shieldChip(shields));
  for (const r of o.restrictions ?? []) {
    chips.push({
      key: `restriction:${r}`,
      short: restrictionShort(r),
      full: restrictionName(r),
      restriction: true,
    });
  }
  const banned = o.unblockableBy?.length ?? 0;
  if (banned > 0) chips.push(unblockableByChip(banned));
  return chips;
}

/**
 * The chip of an effect that bars some players' creatures from blocking this one until end of turn
 * (`ObjectView.unblockableBy`, CR 509.1b): the other creatures can still block it, so it is not
 * worded "Can't be blocked".
 */
export function unblockableByChip(players: number): Chip {
  const whose = players === 1 ? "an opponent's" : `${players} opponents'`;
  return {
    key: 'unblockable-by',
    short: 'Unbl',
    full: `Can't be blocked by ${whose} creatures this turn`,
    restriction: true,
  };
}

/**
 * The chip of a regeneration shield (CR 701.19a, D-120): "Regeneration shield" for one, "Regeneration
 * shield ×2" for two, which are used up one at a time and end with the turn.
 */
export function shieldChip(count: number): Chip {
  return {
    key: 'regeneration-shield',
    short: count > 1 ? `Reg ×${count}` : 'Reg',
    full: count > 1 ? `Regeneration shield ×${count}` : 'Regeneration shield',
    restriction: false,
  };
}

function spaced(kind: string): string {
  const words = kind.replace(/([A-Z])/g, ' $1').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function keywordShort(kind: string): string {
  return LABELS[kind]?.[0] ?? spaced(kind).slice(0, 3);
}

export function keywordName(kind: string): string {
  return LABELS[kind]?.[1] ?? spaced(kind);
}
