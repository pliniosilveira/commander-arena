/**
 * The words of the static abilities and replacements that the play-rule words (`play-rule-text.ts`) do not
 * cover (D-133): lords ("Other Zombies you control get +1/+1."), the grants of a keyword to a group, a
 * restriction ("Creatures you control with power 4 or greater can't be blocked by more than one creature."),
 * the permission to cast a card from the graveyard, the condition "as long as ..." of any of them, and the
 * replacement of a death ("If a nontoken creature an opponent controls would die, exile it instead and create a
 * 2/2 black Zombie creature token."). Composed from the AST: the group is worded from its filter, so any creature
 * type reads right (`pluralSubtype`), never from a card name. A shape the words do not cover gives `null`, and
 * the card's Oracle text stays the only description (AGENTS.md "Honesty"). Pure.
 */
import {
  type Ability,
  BASIC_LAND_TYPES,
  type Condition,
  type ObjectFilter,
  type Replacement,
  type Restriction,
  type StaticEffect,
  type StaticSubject,
} from '@commander-arena/engine';
import {
  angelsStaticWording,
  cantCastWording,
  gameEndSentence,
  lifeGainBonusWording,
  othersEnterWithCountersWording,
} from './angels-text';
import {
  FOR_MIRRODIN_REMINDER,
  hasForMirrodin,
  hasJobSelect,
  hasLivingWeapon,
  JOB_SELECT_REMINDER,
  LIVING_WEAPON_REMINDER,
} from './artifacts-text';
import { targetedReductionWording } from './attachment-text';
import { gameConditionWords } from './condition-text';
import { umbraArmorWording } from './danitha-g4-text';
import {
  castFromTopText,
  entersAsCopyText,
  entersOptionText,
  unspentManaText,
} from './dragons-text';
import {
  drawExileWording,
  drawInsteadWording,
  drawRedirectWording,
  drawRevealWording,
  drawSplitWording,
  skipDrawWording,
} from './draw-skip-text';
import { pluralSubtype, thingsPhrase } from './filter-text';
import { ptChangeText } from './pt-text';
import { keepsDamageWording, redirectDamageWording } from './redirect-text';
import { tokenWords } from './token-text';
import { filterPhrase, grantedKeywordWords, withText } from './trigger-text';
import { COLOR_NAMES } from './words';

/** What the words need to know about the permanent or card that has the ability. */
export interface StaticContext {
  /** Its first card type: "creature" for "This creature gets +1/+1". */
  readonly noun: string;
  /** Its subtypes, to tell "Equipped creature" (an Equipment) from "Enchanted creature" (an Aura), D-139. */
  readonly subtypes?: readonly string[];
  /**
   * What an Aura enchants, from its own `enchant` keyword ("creature"), for "Enchanted creature" when the subject names no
   * type (D-145). Absent for a card with no such keyword.
   */
  readonly hostType?: string;
  /**
   * 'graveyard' for the card of a graveyard (D-151, CR 113.6b): only the abilities that work from there are worded, each with "as long as
   * this card is in your graveyard"; on the battlefield they are left out, as they do nothing there.
   */
  readonly zone?: 'graveyard';
}

const capital = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** What each restriction reads after its subject ("can't block", "can't be blocked by more than one creature"). */
const RESTRICTION_WORDS: Readonly<Record<Restriction, { one: string; many: string }>> = {
  cantAttack: { one: "can't attack", many: "can't attack" },
  cantBlock: { one: "can't block", many: "can't block" },
  cantBeBlocked: { one: "can't be blocked", many: "can't be blocked" },
  // Issue 81 (CR 509.1b): the Gingerbrute token.
  cantBeBlockedExceptByHaste: {
    one: "can't be blocked except by creatures with haste",
    many: "can't be blocked except by creatures with haste",
  },
  // CR 508.1a, 506.3: Xantcha, Sleeper Agent.
  cantAttackOwner: {
    one: "can't attack its owner or planeswalkers its owner controls",
    many: "can't attack their owner or planeswalkers their owner controls",
  },
  // CR 508.1a, 508.6: Port Razer.
  cantAttackPlayersAlreadyAttacked: {
    one: "can't attack a player it has already attacked this turn",
    many: "can't attack a player they have already attacked this turn",
  },
  // CR 506.5, 508.1a, 509.1a: Mogg Flunkies, Pet Sehlat, Craven Hulk.
  cantAttackAlone: { one: "can't attack alone", many: "can't attack alone" },
  cantBlockAlone: { one: "can't block alone", many: "can't block alone" },
  cantBeBlockedExceptByThreeOrMore: {
    one: "can't be blocked except by three or more creatures",
    many: "can't be blocked except by three or more creatures",
  },
  canBlockAdditionalCreature: {
    one: 'can block an additional creature each combat',
    many: 'can block an additional creature each combat',
  },
  canBlockAnyNumberOfCreatures: {
    one: 'can block any number of creatures',
    many: 'can block any number of creatures',
  },
  cantBeBlockedExceptBySixOrMore: {
    one: "can't be blocked except by six or more creatures",
    many: "can't be blocked except by six or more creatures",
  },
  cantBeBlockedUnlessAllDefenderCreaturesBlock: {
    one: "can't be blocked unless all creatures defending player controls block it",
    many: "can't be blocked unless all creatures defending player controls block them",
  },
  cantBeBlockedUnlessAttackingOwner: {
    one: "can't be blocked unless it's attacking its owner or a permanent its owner controls",
    many: "can't be blocked unless they're attacking their owner or a permanent their owner controls",
  },
  cantBeAttacked: { one: "can't be attacked", many: "can't be attacked" },
  cantBeBlockedByMoreThanOne: {
    one: "can't be blocked by more than one creature",
    many: "can't be blocked by more than one creature",
  },
  attacksEachCombat: { one: 'attacks each combat if able', many: 'attack each combat if able' },
  attacksOpponentWithMostLife: {
    one: 'attacks an opponent with the most life each combat if able',
    many: 'attack an opponent with the most life each combat if able',
  },
  mustBeBlocked: { one: 'must be blocked if able', many: 'must be blocked if able' },
  mustBeBlockedByExactlyOne: {
    one: 'must be blocked by exactly one creature if able',
    many: 'must be blocked by exactly one creature if able',
  },
  mustBeBlockedByAll: {
    one: 'all creatures able to block it do so',
    many: 'all creatures able to block them do so',
  },
  mustBlock: { one: 'must block this turn if able', many: 'must block this turn if able' },
  doesntUntap: {
    one: "doesn't untap during its controller's untap step",
    many: "don't untap during their controllers' untap steps",
  },
  cantBeCountered: { one: "can't be countered", many: "can't be countered" },
  cantBeCopied: { one: "can't be copied", many: "can't be copied" },
  // Prismari group 2 (CR 509.1b): Brazen Borrower.
  canBlockOnlyFlying: {
    one: 'can block only creatures with flying',
    many: 'can block only creatures with flying',
  },
  // Abzan Armor group A (CR 609.4, 702.3b, 510.1a): Felothar, Weathered Sentinels, Assault Formation.
  canAttackAsThoughNoDefender: {
    one: "can attack as though it didn't have defender",
    many: "can attack as though they didn't have defender",
  },
  canAttackAsThoughNoDefenderVsLastTurnAttackers: {
    one: "can attack players who attacked you during their last turn as though it didn't have defender",
    many: "can attack players who attacked you during their last turn as though they didn't have defender",
  },
  mayAssignDamageAsUnblocked: {
    one: "may assign its combat damage as though it weren't blocked",
    many: "may assign their combat damage as though they weren't blocked",
  },
  assignsDamageByToughness: {
    one: 'assigns combat damage equal to its toughness rather than its power',
    many: 'assign combat damage equal to their toughness rather than their power',
  },
  // Ophidian (CR 510.1a): only an effect gives it ("~ assigns no combat damage this turn"), so no static ability shows it; the words are for the type.
  assignsNoCombatDamage: {
    one: 'assigns no combat damage',
    many: 'assign no combat damage',
  },
  // Galadriel group 3: only an effect gives it ("Its activated abilities can't be activated this turn"), so no static ability shows it; the words are for the type.
  cantActivateAbilities: {
    one: "can't have its activated abilities activated",
    many: "can't have their activated abilities activated",
  },
  cantActivateNonManaAbilities: {
    one: "can't have its activated abilities activated unless they're mana abilities",
    many: "can't have their activated abilities activated unless they're mana abilities",
  },
};

/** "a, b and c": a list of group names, as a lord's subject names several. */
const joinAnd = (parts: readonly string[]): string =>
  parts.length <= 2
    ? parts.join(' and ')
    : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;

/**
 * The group of a lord as a plural noun phrase, lower-case where it begins a plain noun: "other Zombies you
 * control", "Skeletons you control and other Zombies you control", "creatures you control with power 4 or
 * greater". An `anyOf` names each alternative on its own, with the fields around it. Null when a field cannot be said.
 */
export function groupPhrase(filter: ObjectFilter, other?: boolean): string | null {
  const { anyOf, ...base } = filter;
  const merged = other === true ? { ...base, other: true as const } : base;
  // "Other Zombies get +1/+1", not "Other Zombies on the battlefield": a lord of every controller is the group itself.
  const said = (f: ObjectFilter): string | null =>
    thingsPhrase(f, true)?.replace(' on the battlefield', '') ?? null;
  if (anyOf === undefined || anyOf.length === 0) return said(merged);
  // D-468: "Skeletons and Zombies you control": two creature types, each alone in its member, with one controller for both.
  const pair = anyOf.map((m) => (Object.keys(m).join() === 'subtypes' ? (m.subtypes ?? []) : []));
  if (
    anyOf.length === 2 &&
    pair.every((s) => s.length === 1) &&
    base.controller === 'you' &&
    Object.keys(base).every((k) => k === 'controller' || k === 'zone')
  ) {
    const [a, b] = pair.map((s) => pluralSubtype(s[0] ?? ''));
    return `${other === true ? 'other ' : ''}${a} and ${b} you control`;
  }
  const parts = anyOf.map((member) => said({ ...merged, ...member }));
  return parts.some((part) => part === null) ? null : joinAnd(parts as string[]);
}

/** The subject of a static ability and whether its verb is plural: "This creature", "Other Zombies you control". */
function subjectWords(
  subject: StaticSubject,
  ctx: StaticContext,
): { text: string; many: boolean } | null {
  if (subject.kind === 'this') return { text: `This ${ctx.noun}`, many: false };
  if (subject.kind === 'attached') return attachedSubject(subject, ctx);
  if (subject.kind !== 'filter') return null;
  const group = groupPhrase(subject.filter, subject.other);
  return group === null ? null : { text: capital(group), many: true };
}

/**
 * "Equipped creature", "Enchanted creature" (D-139, CR 301.5a, 303.4b): what an Equipment or an Aura is attached to,
 * named by the subject's own type. Null when the permanent is neither, or the subject names more than a card type.
 */
function attachedSubject(
  subject: Extract<StaticSubject, { kind: 'attached' }>,
  ctx: StaticContext,
): { text: string; many: boolean } | null {
  const { kind: _kind, types, ...rest } = subject;
  if (Object.keys(rest).length > 0 || (types !== undefined && types.length > 1)) return null;
  const subtypes = ctx.subtypes ?? [];
  const equipment =
    subtypes.includes('Equipment') || (subtypes.length === 0 && ctx.noun === 'artifact');
  const aura = subtypes.includes('Aura') || (subtypes.length === 0 && ctx.noun === 'enchantment');
  if (!equipment && !aura) return null;
  // D-145 (CR 301.5): an Equipment is attached to a creature only; an Aura enchants what its `enchant` keyword says.
  const host = types?.[0] ?? (equipment ? 'creature' : (ctx.hostType ?? 'permanent'));
  return { text: `${equipment ? 'Equipped' : 'Enchanted'} ${host}`, many: false };
}

/**
 * The blockers of "can't be blocked by Walls", "... by creatures with power 2 or less", "... by creatures with flying"
 * (D-139, CR 509.1b): a blocker is a creature, so a filter that names no card type is read as one.
 */
function blockersPhrase(blockers: ObjectFilter): string | null {
  const filter =
    blockers.types === undefined ? { ...blockers, types: ['creature'] as const } : blockers;
  return groupPhrase(filter);
}

/** "artifact spells", "creature spells", "spells with mana value 2 or less" (D-139): the spells a flash permission names. */
function spellsPhrase(spells: ObjectFilter): string | null {
  const { types, controller, ...rest } = spells;
  const allowed = new Set(['colors', 'manaValue', 'subtypes']);
  if (controller !== undefined && controller !== 'you') return null;
  if (Object.keys(rest).some((k) => !allowed.has(k))) return null;
  const colors = (rest.colors ?? []).map((c) => COLOR_NAMES[c] ?? c);
  const words = [...colors, ...(rest.subtypes ?? []), ...(types ?? [])].join(' ');
  return `${words === '' ? '' : `${words} `}spells${withText(rest)}`;
}

/** "Juggernauts", "Elves and Goblins", "artifacts": what a type-adding effect adds, as a plural (D-139). */
function addedTypes(
  effect: Extract<StaticEffect, { kind: 'setTypes'; chosenType?: undefined }>,
): string | null {
  // D-541: "Forest lands": the land card type with a basic land type is said as a card says it, the type after the land type.
  if (
    effect.types?.length === 1 &&
    effect.types[0] === 'land' &&
    (effect.subtypes ?? []).length > 0 &&
    (effect.subtypes ?? []).every((s) => Object.hasOwn(BASIC_LAND_TYPES, s))
  ) {
    return `${joinAnd(effect.subtypes ?? [])} lands`;
  }
  const subtypes = (effect.subtypes ?? []).map(pluralSubtype);
  const types = (effect.types ?? []).map((t) => `${t}s`);
  const all = [...types, ...subtypes];
  return all.length === 0 ? null : joinAnd(all);
}

/** "green", "green and white", "colorless": the colors a `setColors` gives (CR 105.3). */
function colorsWords(colors: readonly string[]): string {
  return colors.length === 0 ? 'colorless' : colors.map((c) => COLOR_NAMES[c] ?? c).join(' and ');
}

/** "an Elk creature", "a green Elk creature": the noun a non-additive `setTypes` makes, with the colors that come before it. */
function replacedKind(
  effect: Extract<StaticEffect, { kind: 'setTypes'; chosenType?: undefined }>,
  colors: readonly string[] | null = null,
): string | null {
  const nouns = [...(effect.subtypes ?? []), ...(effect.types ?? [])];
  if (nouns.length === 0) return null;
  const words = [
    ...(colors === null || colors.length === 0 ? [] : [colorsWords(colors)]),
    ...nouns,
  ];
  const phrase = words.join(' ');
  return `${/^[aeiou]/i.test(phrase) ? 'an' : 'a'} ${phrase}`;
}

/** The card types in the plural, as a card says them: "creatures", "sorceries". */
function pluralCardType(type: string): string {
  return type === 'sorcery' ? 'sorceries' : `${type}s`;
}

/** The sentence of one static effect (no condition, no final period); null for the kinds these words do not cover. */
export function lordWording(effect: StaticEffect, ctx: StaticContext): string | null {
  switch (effect.kind) {
    case 'modifyPt': {
      const subject = subjectWords(effect.subject, ctx);
      if (subject === null) return null;
      const words = ptWords(effect);
      // D-187 (CR 508.1): a group's "for each time it has attacked this turn" is each creature's own count: "they" for the group.
      return `${subject.text} ${subject.many ? 'get' : 'gets'} ${subject.many ? words.replace(' time it has attacked', ' time they have attacked') : words}`;
    }
    case 'grantKeyword': {
      const subject = subjectWords(effect.subject, ctx);
      if (subject === null) return null;
      // D-376 (CR 702.16): "Creatures you control have protection from the chosen card type".
      // D-402 (CR 702.16a): "Enchanted creature has protection from creatures".
      const has =
        effect.keyword.kind === 'protection' && effect.keyword.from === 'chosenCardType'
          ? 'protection from the chosen card type'
          : // CR 702.16a, 607.2d (Riders of Gavony): "protection from creatures of the chosen type".
            effect.keyword.kind === 'protection' && effect.keyword.from === 'chosenCreatureType'
            ? 'protection from creatures of the chosen type'
            : // CR 702.16j (Vexilus Praetor): "protection from everything".
              effect.keyword.kind === 'protection' && effect.keyword.from === 'everything'
              ? 'protection from everything'
              : effect.keyword.kind === 'protection' && effect.keyword.from === 'cardType'
                ? `protection from ${effect.keyword.types.map(pluralCardType).join(' and from ')}`
                : // CR 702.16a, 205.3m (Feline Sovereign): "protection from Dogs".
                  effect.keyword.kind === 'protection' && effect.keyword.from === 'subtype'
                  ? `protection from ${effect.keyword.subtypes.map(pluralSubtype).join(' and from ')}`
                  : grantedKeywordWords(effect.keyword);
      return `${subject.text} ${subject.many ? 'have' : 'has'} ${has}`;
    }
    case 'restriction': {
      const subject = subjectWords(effect.subject, ctx);
      if (subject === null) return null;
      const words = RESTRICTION_WORDS[effect.restriction];
      return `${subject.text} ${subject.many ? words.many : words.one}`;
    }
    case 'cantBeSacrificed':
      // CR 701.21a (Hithlain Rope): "This artifact can't be sacrificed".
      return `This ${ctx.noun} can't be sacrificed`;
    case 'allColors':
      // CR 105.1, 604.3 (Transguild Courier): "This creature is all colors".
      return `This ${ctx.noun} is all colors`;
    case 'chosenCommanderColor':
      // CR 607.2p, 903.4b (Clara Oswald): the color of the commander, chosen before the game began.
      return `If this ${ctx.noun} is your commander, it is the color chosen before the game began`;
    case 'roomAbilitiesTriggerAgain':
      // CR 603.2d (Hama Pashar, Ruin Seeker).
      return 'Room abilities of dungeons you own trigger an additional time';
    case 'cantHaveCounters': {
      // D-380 (CR 122.6, 101.2): "Creatures you control can't have -1/-1 counters put on them".
      const subject = subjectWords(effect.subject, ctx);
      if (subject === null) return null;
      return `${subject.text} can't have ${effect.counter} counters put on ${subject.many ? 'them' : 'it'}`;
    }
    case 'castFromGraveyard':
      return effect.onlyFromGraveyard === true
        ? 'You may cast this card from your graveyard, but not from anywhere else'
        : 'You may cast this card from your graveyard';
    case 'setPt': {
      // D-139 (CR 613.4b): "Other creatures you control have base power and toughness 5/3".
      const subject = subjectWords(effect.subject, ctx);
      if (subject === null) return null;
      return `${subject.text} ${subject.many ? 'have' : 'has'} base power and toughness ${effect.power}/${effect.toughness}`;
    }
    case 'setTypes': {
      // D-139 (CR 205.1b): "Other creatures you control are Juggernauts in addition to their other creature types".
      if (effect.chosenType === true) return null;
      const subject = subjectWords(effect.subject, ctx);
      // CR 205.3m (Curse of Conformity): "Nonlegendary creatures enchanted player controls lose all creature types".
      if (effect.loseCreatureTypes === true) {
        return subject === null
          ? null
          : `${subject.text} ${subject.many ? 'lose' : 'loses'} all creature types`;
      }
      // D-145 (CR 205.1a): without `additive` the types replace the old ones: "Enchanted creature is an Elk creature".
      if (effect.additive !== true) {
        const kind = replacedKind(effect);
        return subject === null || subject.many || kind === null
          ? null
          : `${subject.text} is ${kind}`;
      }
      const added = addedTypes(effect);
      if (subject === null || added === null) return null;
      const kind = (effect.types ?? []).length === 0 ? 'creature types' : 'types';
      if (subject.many) return `${subject.text} are ${added} in addition to their other ${kind}`;
      // One permanent (an Aura or Equipment's host): the singular, "is a Wizard in addition to its other types".
      const one = [...(effect.subtypes ?? []), ...(effect.types ?? [])].join(' ');
      return `${subject.text} is ${/^[aeiou]/i.test(one) ? 'an' : 'a'} ${one} in addition to its other ${kind}`;
    }
    case 'cantBeBlockedBy': {
      // D-139 (CR 509.1b): "Juggernauts you control can't be blocked by Walls".
      const subject = subjectWords(effect.subject, ctx);
      const blockers = blockersPhrase(effect.blockers);
      if (subject === null || blockers === null) return null;
      return `${subject.text} can't be blocked by ${blockers}`;
    }
    case 'cantBlockCreatures': {
      // CR 509.1a (Zurgo Bellstriker): "~ can't block creatures with power 2 or greater".
      const subject = subjectWords(effect.subject, ctx);
      const power = effect.attackers.power;
      if (subject === null || power === undefined || power.cmp === 'equal') return null;
      const bound = `${power.value} or ${power.cmp === 'atLeast' ? 'greater' : 'less'}`;
      return `${subject.text} can't block creatures with power ${bound}`;
    }
    case 'mustBeBlockedBy': {
      // CR 509.1c (Ace's Baseball Bat): "must be blocked by a Dalek if able".
      const subject = subjectWords(effect.subject, ctx);
      const blocker = effect.blockers.subtypes?.join(' or ');
      if (subject === null || blocker === undefined) return null;
      return `${subject.text} must be blocked by a ${blocker} if able`;
    }
    case 'spellsCantBeCountered': {
      // D-185 (CR 101.2): "Creature spells you control can't be countered".
      const spells = spellsPhrase(effect.spells);
      return spells === null
        ? null
        : `${spells.charAt(0).toUpperCase()}${spells.slice(1)} you control can't be countered`;
    }
    case 'opponentsCantCastSpells': {
      // D-282 (CR 101.2, 601.2): "Your opponents can't cast spells with mana value 3 or less".
      const spells = spellsPhrase(effect.spells);
      // Marisi, Breaker of the Coil (CR 500.1): "Your opponents can't cast spells during combat". Drannith Magistrate (CR 601.2a): "from anywhere other than their hands".
      const from =
        effect.fromOutsideOwnHand === true ? ' from anywhere other than their hands' : '';
      return spells === null
        ? null
        : `Your opponents can't cast ${spells}${from}${effect.during === 'combat' ? ' during combat' : ''}`;
    }
    case 'playersCantCastSpells': {
      // CR 101.2, 607.2d (Archon of Valor's Reach): "Players can't cast spells of the chosen type".
      const { chosenCardType, ...rest } = effect.spells;
      return chosenCardType === true && Object.keys(rest).length === 0
        ? "Players can't cast spells of the chosen type"
        : null;
    }
    case 'castLimitPerTurn': {
      // CR 101.2 (Deafening Silence): "Each player can't cast more than one noncreature spell each turn".
      const kinds = [
        ...(effect.ofTypes ?? []),
        ...(effect.notOfTypes ?? []).map((t) => `non${t}`),
      ].join(' or ');
      return `Each player can't cast more than ${effect.max === 1 ? 'one' : effect.max} ${kinds} spell${effect.max === 1 ? '' : 's'} each turn`;
    }
    case 'castAsThoughFlash': {
      // D-408 (CR 601.3b, 113.6d): the spell's own permission, "You may cast this spell as though it had flash" (its condition is worded by `conditionalWording`).
      // CR 307.1, 603.7, 514.3a (Necromancy): with its rider, which is part of the same ability.
      if ('kind' in effect.spells) {
        return effect.sacrificeIfCastAtInstantSpeed === true
          ? "You may cast this spell as though it had flash. If you cast it any time a sorcery couldn't have been cast, the controller of the permanent it becomes sacrifices it at the beginning of the next cleanup step"
          : 'You may cast this spell as though it had flash';
      }
      // D-139 (CR 601.3b, 702.8a): "You may cast artifact spells as though they had flash".
      const spells = spellsPhrase(effect.spells);
      return spells === null ? null : `You may cast ${spells} as though they had flash`;
    }
    case 'loseAllAbilities': {
      // D-145 (CR 613.1f): "Enchanted creature loses all abilities".
      const subject = subjectWords(effect.subject, ctx);
      return subject === null ? null : `${subject.text} loses all abilities`;
    }
    case 'setColors': {
      // D-145 (CR 613.1e): "Enchanted creature is green".
      const subject = subjectWords(effect.subject, ctx);
      return subject === null || subject.many
        ? null
        : `${subject.text} is ${colorsWords(effect.colors)}`;
    }
    case 'restrictionUnless': {
      // D-145 (CR 508.1a, 509.1a): "This creature can't attack or block unless you control another creature with power 4 or greater".
      const unless = gameConditionWords(effect.unless, { self: ctx.noun });
      const subject = subjectWords(effect.subject, ctx);
      if (unless === null || subject === null) return null;
      const words = effect.restrictions.map((r) => RESTRICTION_WORDS[r].one);
      // "can't attack or block": the shared "can't" is said once.
      const said = words.length === 2 ? "can't attack or block" : (words[0] ?? '');
      return said === '' ? null : `${subject.text} ${said} unless ${unless}`;
    }
    case 'takeFromLinkedExile': {
      // D-139 (CR 607.2a, 613.4b): Duplicant's "As long as a card exiled with this creature is a creature card, ...".
      const card = filterPhrase(effect.from, 'card');
      if (card === null || effect.subject.kind !== 'this') return null;
      const kind = card.endsWith(' card') ? card : `${card} card`;
      const bare = kind.replace(/^an? /, '');
      const still = (effect.alsoSubtypes ?? []).join(' ');
      const self = `this ${ctx.noun}`;
      return `As long as a card exiled with ${self} is ${kind}, ${self} has the power, toughness and creature types of the last ${bare} exiled with it${still === '' ? '' : `. It's still ${/^[aeiou]/i.test(still) ? 'an' : 'a'} ${still}`}`;
    }
    case 'grantActivatedAbilitiesOfTopCard': {
      // Issue 144 (CR 613.1f, 401.5): Conspicuous Snoop's "As long as the top card of your library is a Goblin card, ...".
      const card = filterPhrase(effect.card, 'card');
      if (card === null || effect.subject.kind !== 'this') return null;
      const kind = card.endsWith(' card') ? card : `${card} card`;
      return `As long as the top card of your library is ${kind}, this ${ctx.noun} has all activated abilities of that card`;
    }
    case 'castFromTopOfLibrary':
      // D-151 (CR 601.3): "You may cast creature spells with power 4 or greater from the top of your library".
      return castFromTopText(effect);
    case 'unspentManaStays':
      // D-151 (CR 500.5): "You don't lose unspent red mana as steps and phases end".
      return unspentManaText(effect);
    case 'keepsDamage':
      // D-192 (CR 514.2): "Damage isn't removed from this creature during cleanup steps".
      return keepsDamageWording(ctx.noun);
    case 'costPerExtraTarget': {
      // D-641 (CR 601.2f, 207.2c): "Strive — This spell costs {2}{R} more to cast for each target beyond the first", mana only.
      const symbols = effect.cost.flatMap((c) => (c.kind === 'mana' ? c.symbols : []));
      return symbols.length === 0
        ? null
        : `Strive — This spell costs ${symbols.map((s) => `{${s}}`).join('')} more to cast for each target beyond the first`;
    }
    case 'abilityCostReduction':
    case 'costReduction': {
      // D-424, D-425 (CR 601.2f, 602.2b): "Equip abilities you activate that target enchanted creature cost {3} less to activate", "Aura spells you cast that target ... cost {3} less to cast".
      const host = attachedSubject({ kind: 'attached' }, ctx)?.text;
      return targetedReductionWording(effect, host === undefined ? null : host.toLowerCase());
    }
    default:
      // D-149: "You have hexproof", "You can't lose the game", prevention to this creature, a tax on blocking.
      return angelsStaticWording(effect, ctx.noun);
  }
}

function ptWords(effect: Extract<StaticEffect, { kind: 'modifyPt' }>): string {
  return ptChangeText(effect.power, effect.toughness);
}

/**
 * The sentence of a static ability with its condition: "Other Zombies you control get +1/+1 as long as you control
 * your commander." Null when the effect or the condition cannot be said (a condition left out would claim more).
 */
export function conditionalWording(
  ability: Extract<Ability, { kind: 'static' }>,
  ctx: StaticContext,
): string | null {
  const text = lordWording(ability.static, ctx);
  if (text === null) return null;
  if (ability.condition === undefined) return text;
  // D-408: "You may cast this spell as though it had flash if it targets a commander": an "if" of the spell, not an "as long as".
  if (ability.static.kind === 'castAsThoughFlash' && 'kind' in ability.static.spells) {
    const when = flashCondition(ability.condition);
    return when === null ? null : `${text} if ${when}`;
  }
  const when = gameConditionWords(ability.condition);
  if (when === null) return null;
  // "You may cast this card from your graveyard as long as you control a Zombie."
  return `${text} as long as ${when}`;
}

/**
 * The condition of a spell's own permission to be cast as though it had flash, in words (D-408): "it targets a commander", "it targets a creature", or any condition
 * the game words know ("you control two or more creatures"). Null when it cannot be said.
 */
function flashCondition(condition: Condition): string | null {
  if (condition.kind !== 'spellTargets') return gameConditionWords(condition);
  const { types, commander, ...rest } = condition.filter;
  if (Object.keys(rest).length > 0 || (types ?? []).length > 1) return null;
  const noun = [...(types ?? []), ...(commander === true ? ['commander'] : [])].join(' ');
  if (noun === '') return null;
  return `it targets ${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`;
}

/**
 * "Creatures you control have haste as long as this card is in your graveyard and you control a Mountain" (D-151, CR 113.6b, 604.2): a
 * static ability that works from the graveyard. Null when the effect or the condition cannot be said.
 */
export function graveyardStaticWording(
  ability: Extract<Ability, { kind: 'static' }>,
  ctx: StaticContext,
): string | null {
  const text = lordWording(ability.static, ctx);
  if (text === null) return null;
  if (ability.condition === undefined) return `${text} as long as this card is in your graveyard`;
  const when = gameConditionWords(ability.condition);
  return when === null ? null : `${text} as long as this card is in your graveyard and ${when}`;
}

/**
 * "If a nontoken creature an opponent controls would die, exile it instead and create a 2/2 black Zombie creature
 * token." (CR 614.1a, 700.4); null for any other replacement or a creature group the words cannot say.
 */
export function replacementWording(replacement: Replacement, noun = 'permanent'): string | null {
  // D-151 (CR 614.12): a permanent that enters as a copy, or with a choice among names the card gives.
  if (replacement.kind === 'entersAsCopy') return entersAsCopyText(replacement, noun);
  // Primeval Spawn (CR 614.1a, 601.2h): the permanent that would enter without mana spent on it.
  if (replacement.kind === 'exileUnlessCastWithMana') {
    return `If this ${noun} would enter and it wasn't cast or no mana was spent to cast it, exile it instead`;
  }
  // Containment Priest (CR 614.1a, 614.12): the permanent that would enter without being cast.
  if (replacement.kind === 'exileUncastEnteringInstead') {
    const what = filterPhrase(replacement.what, 'creature');
    return what === null ? null : `If ${what} would enter and it wasn't cast, exile it instead`;
  }
  if (replacement.kind === 'asEntersChoose') {
    if (replacement.what === 'basicLandType')
      return `As this ${noun} enters, choose a basic land type`;
    // CR 119.4, 614.12: "As this artifact enters, pay any amount of life".
    if (replacement.what === 'lifePaid') return `As this ${noun} enters, pay any amount of life`;
    // Corrupted Shapeshifter (CR 614.12a, 613.2a): each option is a form the permanent becomes.
    if (replacement.what === 'option' && replacement.becomes !== undefined) {
      const forms = (replacement.options ?? []).map((o) => `a ${o}`);
      const list =
        forms.length <= 2
          ? forms.join(' or ')
          : `${forms.slice(0, -1).join(', ')}, or ${forms[forms.length - 1]}`;
      return `As this ${noun} enters, it becomes your choice of ${list}`;
    }
    return replacement.what === 'option' && replacement.options !== undefined
      ? entersOptionText(replacement.options, noun)
      : null;
  }
  // D-149 (CR 119.10, 614.1c): "you gain that much life plus 1 instead", "Each other Angel you control enters with an additional counter".
  if (replacement.kind === 'lifeGainBonus') return lifeGainBonusWording(replacement.amount);
  // CR 701.44a, 614.1a (Topography Tracker): each explore of a creature its controller controls is two.
  if (replacement.kind === 'exploreAgain') {
    return 'If a creature you control would explore, instead it explores, then it explores again';
  }
  // CR 104.3, 614.1a, 119.5 (The Golden Throne): the loss of the game its controller would have.
  if (replacement.kind === 'loseGameInstead') {
    return `If you would lose the game, instead exile this permanent and your life total becomes ${replacement.lifeTotal}`;
  }
  // CR 614.1a, 120.3a (Bloodletter of Aclazotz): the life the opponents of its controller lose during that player's turn.
  if (replacement.kind === 'lifeLossDouble') {
    return 'If an opponent would lose life during your turn, they lose twice that much life instead';
  }
  // CR 614.1a (Hades, Rest in Peace): the cards and tokens going to a graveyard.
  if (replacement.kind === 'exileInsteadOfYourGraveyard') {
    const whose = replacement.everyGraveyard === true ? 'a' : 'your';
    return `If a card or token would be put into ${whose} graveyard from anywhere, exile it instead`;
  }
  // CR 614.1a, 614.6, 701.24 (Blightsteel Colossus): the object itself, going to a graveyard from anywhere.
  if (replacement.kind === 'shuffleIntoLibraryInsteadOfGraveyard') {
    return `If this ${noun} would be put into a graveyard from anywhere, reveal it and shuffle it into its owner's library instead`;
  }
  // CR 614.1a, 122.1 (Aether Refinery, Izzet Generatorium): the energy its controller gets.
  if (replacement.kind === 'energyGainDouble') {
    return 'If you would get one or more {E}, you get twice that many {E} instead';
  }
  // CR 614.1a, 706.6 (Barbarian Class): every roll of dice of its controller.
  if (replacement.kind === 'rollDiceExtraIgnoreLowest') {
    return 'If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll';
  }
  // CR 614.1a, 707.10 (Twinning Staff): every copying of a spell by its controller.
  if (replacement.kind === 'copySpellExtra') {
    return 'If you would copy a spell one or more times, instead copy it that many times plus an additional time. You may choose new targets for the additional copy';
  }
  // CR 106.12, 614.1a (Mana Reflection): the mana its controller's permanents make when tapped for mana.
  if (replacement.kind === 'manaDouble') {
    return 'If you tap a permanent for mana, it produces twice as much of that mana instead';
  }
  if (replacement.kind === 'energyGainBonus') {
    return `If you would get one or more {E}, you get that many plus ${replacement.amount} {E} instead`;
  }
  // CR 701.17a, 614.1a (The Water Crystal): every mill of an opponent of its controller.
  if (replacement.kind === 'millPlus') {
    const how =
      replacement.twice === true
        ? 'twice that many cards'
        : `that many cards plus ${replacement.extra}`;
    return `If an opponent would mill one or more cards, they mill ${how} instead`;
  }
  if (replacement.kind === 'othersEnterWithCounters') {
    return othersEnterWithCountersWording(replacement);
  }
  // D-179 (CR 614.12): "Lands you control enter untapped".
  if (replacement.kind === 'groupEntersUntapped') {
    const group = groupPhrase(replacement.what);
    return group === null ? null : `${capital(group)} enter untapped`;
  }
  // D-332 (CR 614.11): "If you would draw a card while your library has no cards in it, skip that draw instead".
  if (replacement.kind === 'skipDraw') return skipDrawWording(replacement);
  // D-379 (CR 614.11, 504.1): "If you would draw a card except the first one you draw in each of your draw steps, draw two cards instead".
  if (replacement.kind === 'drawInstead') return drawInsteadWording(replacement);
  if (replacement.kind === 'drawRedirect') return drawRedirectWording();
  if (replacement.kind === 'drawSplit') return drawSplitWording();
  if (replacement.kind === 'drawExileFromOpponent') return drawExileWording();
  // CR 614.1a, 616.1 (Abundance): "If you would draw a card, you may instead choose land or nonland and reveal cards ...".
  if (replacement.kind === 'drawRevealUntil')
    return drawRevealWording(replacement.bottom === 'random');
  // D-378 (CR 614.1a, 614.5): "If one or more tokens would be created under your control, twice that many of those tokens are created instead".
  if (replacement.kind === 'tokensInstead' && replacement.mode === 'double') {
    return 'If one or more tokens would be created under your control, twice that many of those tokens are created instead';
  }
  // Ojer Taq, Deepest Foundation (CR 614.1a, 614.5): "If one or more creature tokens would be created under your control, three times that many of those tokens are created instead".
  if (replacement.kind === 'tokensInstead' && replacement.mode === 'triple') {
    return 'If one or more creature tokens would be created under your control, three times that many of those tokens are created instead';
  }
  // Most Wanted deck (CR 614.1a): "If you would create a Clue, Food, or Treasure token, instead create one of each".
  if (replacement.kind === 'tokensInstead' && replacement.mode === 'eachOf') {
    const [last, ...rest] = [...replacement.tokens].reverse();
    const names = [...rest.reverse(), `or ${last}`].join(', ');
    return `If you would create a ${names} token, instead create one of each`;
  }
  // Jinnie Fay (CR 614.1a): "If you would create one or more tokens, you may instead create that many X tokens or that many Y tokens".
  if (replacement.kind === 'tokensInstead' && replacement.mode === 'either') {
    const made = replacement.tokens.map(
      (t) => `that many ${tokenWords(t, false, () => 'it').many}`,
    );
    return `If you would create one or more tokens, you may instead create ${made.join(' or ')}`;
  }
  // D-417 (CR 702.89a): Umbra armor.
  if (replacement.kind === 'umbraArmor') return umbraArmorWording();
  // D-192 (CR 614.9): "All damage that would be dealt to you and other permanents you control is dealt to this creature instead".
  if (replacement.kind === 'redirectDamage') return redirectDamageWording(replacement, noun);
  if (replacement.kind !== 'wouldDie') return null;
  const what = filterPhrase(replacement.what, 'creature');
  if (what === null) return null;
  const head = `If ${what} would die, exile it instead`;
  if (replacement.alsoCreate === undefined) return head;
  const { token, count } = replacement.alsoCreate;
  const words = tokenWords(token, false, () => 'it');
  const made =
    count === 1
      ? `${/^(?:[aeiou]|8|11|18)/i.test(words.one) ? 'an' : 'a'} ${words.one}`
      : `${count} ${words.many}`;
  return `${head} and create ${made}`;
}

/** What an Aura enchants, from its `enchant` keyword when that names one card type ("creature"); undefined otherwise (D-145). */
function hostTypeOf(abilities: readonly Ability[]): string | undefined {
  for (const a of abilities) {
    if (a.kind === 'keyword' && a.keyword.kind === 'enchant') {
      const types = a.keyword.filter.types;
      return types?.length === 1 ? types[0] : undefined;
    }
  }
  return undefined;
}

type StaticAbility = Extract<Ability, { kind: 'static' }>;

/**
 * "Enchanted creature loses all abilities and is a green Elk creature with base power and toughness 3/3." (D-145, CR 613.1d-f,
 * 613.4b): the statics of an Aura or Equipment that change what it is attached to, said as the one sentence the card prints. Only
 * when two or more of them are there, none has a condition and the base power and toughness are numbers; the abilities it says
 * come back as `used`, so they are not worded again one by one. Null otherwise (each is then worded alone).
 */
function polymorphSentence(
  abilities: readonly Ability[],
  ctx: StaticContext,
): { readonly text: string; readonly used: ReadonlySet<Ability> } | null {
  const statics = abilities.filter(
    (a): a is StaticAbility => a.kind === 'static' && a.condition === undefined,
  );
  const only = <K extends StaticEffect['kind']>(kind: K) =>
    statics.find(
      (a) =>
        a.static.kind === kind && 'subject' in a.static && a.static.subject.kind === 'attached',
    );
  const lose = only('loseAllAbilities');
  const colors = only('setColors');
  const pt = only('setPt');
  const types = statics.find(
    (a) =>
      a.static.kind === 'setTypes' &&
      a.static.chosenType !== true &&
      a.static.additive !== true &&
      a.static.subject.kind === 'attached',
  );
  const colorEffect = colors?.static.kind === 'setColors' ? colors.static : undefined;
  const typeEffect =
    types?.static.kind === 'setTypes' && types.static.chosenType !== true
      ? types.static
      : undefined;
  const ptEffect = pt?.static.kind === 'setPt' ? pt.static : undefined;
  const base =
    ptEffect !== undefined &&
    ptEffect.equalTo === undefined &&
    typeof ptEffect.power === 'number' &&
    typeof ptEffect.toughness === 'number'
      ? `base power and toughness ${ptEffect.power}/${ptEffect.toughness}`
      : null;
  // Base power and toughness that are not plain numbers are not part of the sentence (and are not consumed).
  const withBase = base !== null && pt !== undefined;
  const pieces = [lose, colors, types, withBase ? pt : undefined].filter((p) => p !== undefined);
  if (pieces.length < 2 || (lose === undefined && colors === undefined && types === undefined)) {
    return null;
  }
  const subject = attachedSubject({ kind: 'attached' }, ctx);
  if (subject === null) return null;
  let kind: string | null = null;
  if (typeEffect !== undefined) {
    kind = replacedKind(typeEffect, colorEffect?.colors ?? null);
    if (kind === null) return null;
  } else if (colorEffect !== undefined) {
    kind = colorsWords(colorEffect.colors);
  }
  const parts: string[] = [];
  if (lose !== undefined) parts.push('loses all abilities');
  if (kind !== null) {
    parts.push(`is ${kind}${base !== null && typeEffect !== undefined ? ` with ${base}` : ''}`);
    if (base !== null && typeEffect === undefined) parts.push(`has ${base}`);
  } else if (base !== null) {
    parts.push(`has ${base}`);
  }
  const used = new Set<Ability>(pieces);
  return { text: `${subject.text} ${parts.join(' and ')}`, used };
}

/** The sentences of the abilities among `abilities` that this file words, in order, each with its period. */
export function lordWordings(abilities: readonly Ability[], ctx: StaticContext): readonly string[] {
  // CR 702.92a (D-139): Living weapon's reminder text, first, as the keyword is printed first.
  const living = [
    ...(hasLivingWeapon(abilities) ? [LIVING_WEAPON_REMINDER] : []),
    ...(hasJobSelect(abilities) ? [JOB_SELECT_REMINDER] : []),
    ...(hasForMirrodin(abilities) ? [FOR_MIRRODIN_REMINDER] : []),
  ];
  const hostType = hostTypeOf(abilities);
  const here: StaticContext = hostType === undefined ? ctx : { ...ctx, hostType };
  // One sentence for several abilities: the polymorph of an Aura, and "You can't lose the game and your opponents can't win".
  const combined = [polymorphSentence(abilities, here), gameEndSentence(abilities)].filter(
    (c) => c !== null,
  );
  return [
    ...living,
    ...abilities.flatMap((a, at) => {
      const joint = combined.find((c) => c.used.has(a));
      if (joint !== undefined) {
        // The one sentence goes where the first of the abilities it says stands.
        const first = abilities.findIndex((b) => joint.used.has(b));
        return at === first ? [`${joint.text}.`] : [];
      }
      if (a.kind === 'static' && a.functionsIn === 'graveyard') {
        const said = here.zone === 'graveyard' ? graveyardStaticWording(a, here) : null;
        return said === null ? [] : [`${said}.`];
      }
      const text =
        a.kind === 'static'
          ? (cantCastWording(a) ?? conditionalWording(a, here))
          : a.kind === 'replacement'
            ? // Archelos, Lagoon Mystic: a replacement with an "as long as" has no words here, so a condition is never dropped from what the player reads.
              a.condition === undefined
              ? replacementWording(a.replacement, here.noun)
              : null
            : null;
      return text === null ? [] : [`${text}.`];
    }),
  ];
}
