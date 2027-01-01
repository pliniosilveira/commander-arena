/**
 * The words of the restrictions a static ability can state about its subject (stage P12, D-094):
 * "can't block", "can't be blocked", "attacks each combat if able", "doesn't untap during ...",
 * "can't be countered". Shared by the statements of `grants.ts` (an attached permanent, a group)
 * and `restrictions.ts` (`~` itself), so each wording is read in one place. Which of them a subject
 * may say follows the engine's `restriction` effect (CR 509.1b, 508.1d, 502.3, 101.2): the words
 * are the ones Oracle text uses for that kind of subject, and a near miss ("can't be blocked except
 * by creatures with flying", "can't block unless ...") is none of them, so the statement stops there.
 */
import {
  choice,
  map,
  type Parser,
  pattern,
  quiet as quietly,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrFilter, IrRestrictionKind, IrStaticEffect } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';

/**
 * Whose restriction it is: `~`, the permanent an Aura or Equipment is attached to, or a group. Since stage P29 also `~` in a
 * statement that says what it gets or has as well (`selfGrant`: "~ gets +3/+3 as long as ..."), and each permanent of a
 * kind (`each`: "Each creature you control can't be blocked by more than one creature"): singular verbs, as `attached`.
 */
export type RestrictionSubject = 'self' | 'selfGrant' | 'attached' | 'plural' | 'each';

/** The end of a word: no letter, digit or apostrophe follows ("can't blockade" is not "can't block"). */
const END = "(?![\\p{L}\\p{N}'’])";

function phrase(re: string, restriction: IrRestrictionKind): Parser<IrStaticEffect> {
  return map(
    pattern(new RegExp(`${re}${END}`, 'iu')),
    (): IrStaticEffect => ({ kind: 'restriction', restriction }),
  );
}

/**
 * One restriction as a subject of this kind says it. A singular subject "attacks" and "doesn't
 * untap", a plural one "attack" and (not read) "don't untap". `~` says "during your untap step"
 * (it is the controller's own permanent); the permanent an Aura is attached to says "during its
 * controller's untap step" (CR 502.3: it is the untap step of the player who controls it). "Can't
 * be countered" is a spell's own ability (CR 113.6g), so only `~` says it.
 */
/**
 * "can't be blocked by Walls", "can't be blocked by creatures with power 2 or less" (stage P31, D-140, CR 509.1b): no creature of the
 * kind named can block the subject. The kind is a plural group with no controller of its own.
 */
const BLOCKED_BY: Parser<IrStaticEffect> = map(
  // Quiet: "can't be blocked by more than two creatures" stops where it always did.
  quietly(
    sequence(
      pattern(/can['’]t be blocked by /iu),
      satisfy(
        map(permanentPhrase(true, 'all'), withoutZone),
        (filter) => filter.controller === undefined,
      ),
    ),
  ),
  ([, blockers]): IrStaticEffect => ({ kind: 'cantBeBlockedBy', blockers }),
);

/**
 * "must be blocked by a Dalek if able" (Ace's Baseball Bat, CR 509.1c): a creature of the creature type named must block the subject when one can. Only one creature type, said of the
 * permanent an Aura or Equipment is attached to or of `~`.
 */
const MUST_BE_BLOCKED_BY: Parser<IrStaticEffect> = map(
  pattern(new RegExp(`must be blocked by an? (\\p{Lu}[\\p{L}'’-]+) if able${END}`, 'u')),
  (match): IrStaticEffect => ({
    kind: 'mustBeBlockedBy',
    blockers: { types: ['creature'], subtypes: [match[1] ?? ''], raw: match[1] ?? '' },
  }),
);

/**
 * "can't be blocked except by Slivers" (Shifting Sliver, CR 509.1b): no creature but those of the kind named can block the subject, which is the engine's `cantBeBlockedBy` of the
 * creatures that are not of that creature type (`notSubtypes`). Only a plural creature type, with no other quality and no controller: the complement of any other group (colors,
 * keywords, a controller) is not read.
 */
/** The "Spirits" of "except by Spirits": a plural creature type, as the creatures that can't block (the complement of the kind, `notSubtypes`). */
export const EXCEPT_BY_KIND: Parser<IrFilter> = map(
  quietly(
    satisfy(map(permanentPhrase(true, 'all'), withoutZone), (filter) => {
      const { raw: _raw, types, subtypes, ...rest } = filter;
      return (
        subtypes?.length === 1 &&
        (types === undefined || (types.length === 1 && types[0] === 'creature')) &&
        Object.values(rest).every((value) => value === undefined)
      );
    }),
  ),
  (kind): IrFilter => ({ notSubtypes: kind.subtypes ?? [], raw: kind.raw }),
);

const BLOCKED_EXCEPT_BY: Parser<IrStaticEffect> = map(
  quietly(sequence(pattern(/can['’]t be blocked except by /iu), EXCEPT_BY_KIND)),
  ([, blockers]): IrStaticEffect => ({ kind: 'cantBeBlockedBy', blockers }),
);

/**
 * "can't be blocked except by black creatures" (Zulaport Enforcer, Manta Ray; CR 509.1b, 105.1): no creature that is not of the color named can block the subject, the engine's
 * `cantBeBlockedBy` of the creatures with `notColors` (a colorless creature is of none of them, so it can't block). "Except by artifact creatures and/or white creatures" (Amrou Seekers,
 * Skirk Shaman, Seeker) is the same with `notTypes: ['artifact']` as well: a creature that is neither can't block. Only one color, with the word "creatures" after each.
 */
const COLOR_WORD = '(white|blue|black|red|green)';
const BLOCKED_EXCEPT_BY_COLOR: Parser<IrStaticEffect> = map(
  pattern(
    new RegExp(
      `can['’]t be blocked except by (artifact creatures and/or )?${COLOR_WORD} creatures${END}`,
      'iu',
    ),
  ),
  (match): IrStaticEffect => ({
    kind: 'cantBeBlockedBy',
    blockers: {
      types: ['creature'],
      ...(match[1] === undefined ? {} : { notTypes: ['artifact'] }),
      notColors: [(match[2] ?? '').toLowerCase()],
      raw: match[0].replace(/^can['’]t be blocked except by /iu, ''),
    },
  }),
);

/**
 * "can't be blocked except by creatures with flying" (Silhana Ledgewalker, CR 509.1b, 702.9b): no creature without flying can block the subject, the engine's `cantBeBlockedBy` of the
 * creatures that do not have flying (`notKeywords`, read as the blockers are declared), or neither flying nor reach for "flying or reach". Reach alone is not flying. Only those words.
 */
const BLOCKED_EXCEPT_BY_FLYING: Parser<IrStaticEffect> = map(
  pattern(
    new RegExp(`can['’]t be blocked except by creatures with flying( or reach)?${END}`, 'iu'),
  ),
  (match): IrStaticEffect => ({
    kind: 'cantBeBlockedBy',
    blockers: {
      types: ['creature'],
      // "Flying or reach" (Signal Pest, CR 702.17): a creature with neither can't block, so both keywords are excluded.
      notKeywords: match[1] === undefined ? ['flying'] : ['flying', 'reach'],
      raw: match[0].replace(/^can['’]t be blocked except by /iu, ''),
    },
  }),
);

/**
 * "can't be blocked except by legendary creatures" (Midnight Pathlighter, CR 509.1b, 205.4d): no nonlegendary creature can block the subject, the engine's `cantBeBlockedBy` of the
 * creatures that are not legendary (`notSupertypes`, read as the blockers are declared). Only those words.
 */
const BLOCKED_EXCEPT_BY_LEGENDARY: Parser<IrStaticEffect> = map(
  pattern(new RegExp(`can['’]t be blocked except by legendary creatures${END}`, 'iu')),
  (match): IrStaticEffect => ({
    kind: 'cantBeBlockedBy',
    blockers: {
      types: ['creature'],
      notSupertypes: ['legendary'],
      raw: match[0].replace(/^can['’]t be blocked except by /iu, ''),
    },
  }),
);

/**
 * "can't be blocked except by artifact creatures" (Nick Valentine, Private Eye, CR 509.1b, 205.2): no creature that is not of the card type named can block the subject, the engine's
 * `cantBeBlockedBy` of the creatures that are not of that type (`notTypes`, read as the blockers are declared). Only artifact and enchantment, with the word "creatures" after it.
 */
const BLOCKED_EXCEPT_BY_CARD_TYPE: Parser<IrStaticEffect> = map(
  pattern(new RegExp(`can['’]t be blocked except by (artifact|enchantment) creatures${END}`, 'iu')),
  (match): IrStaticEffect => ({
    kind: 'cantBeBlockedBy',
    blockers: {
      types: ['creature'],
      notTypes: [(match[1] ?? '').toLowerCase()],
      raw: match[0].replace(/^can['’]t be blocked except by /iu, ''),
    },
  }),
);

/**
 * "can't be blocked by creatures the monarch controls" (Azure Fleet Admiral, CR 509.1b, 725.1): no creature the monarch controls (as it is when the blockers are declared) can block
 * the subject, the engine's `cantBeBlockedBy` of the creatures with `controller: 'monarch'`. Only those words.
 */
const BLOCKED_BY_MONARCH: Parser<IrStaticEffect> = map(
  pattern(new RegExp(`can['’]t be blocked by creatures the monarch controls${END}`, 'iu')),
  (match): IrStaticEffect => ({
    kind: 'cantBeBlockedBy',
    blockers: {
      types: ['creature'],
      controller: 'monarch',
      raw: match[0].replace(/^can['’]t be blocked by /iu, ''),
    },
  }),
);

/**
 * "can't be blocked by creatures with greater power" (Locke, Treasure Hunter, CR 509.1b, 208.1): no creature whose power is greater than the power of the permanent with the
 * ability, as it is when blockers are declared, can block the subject (the engine's `cantBeBlockedBy` with `powerGreaterThanSource`). Only those words.
 */
const BLOCKED_BY_GREATER_POWER: Parser<IrStaticEffect> = map(
  pattern(new RegExp(`can['’]t be blocked by creatures with greater power${END}`, 'iu')),
  (match): IrStaticEffect => ({
    kind: 'cantBeBlockedBy',
    blockers: {
      types: ['creature'],
      powerGreaterThanSource: true,
      raw: match[0].replace(/^can['’]t be blocked by /iu, ''),
    },
  }),
);

/**
 * "can attack as though it didn't have defender" and "assigns combat damage equal to its toughness rather than its power" (CR 609.4, 702.3b, 510.1a): the two rule changes of a creature the engine
 * reads where attackers are declared and where combat damage is assigned. The pronoun agrees with the subject, singular ("it", "its", "assigns") or plural ("they", "their", "assign").
 */
function combatRuleWords(plural: boolean): Parser<IrStaticEffect>[] {
  const it = plural ? 'they' : 'it';
  const its = plural ? 'their' : 'its';
  return [
    phrase(`can attack as though ${it} didn['’]t have defender`, 'canAttackAsThoughNoDefender'),
    phrase(
      `${plural ? 'assign' : 'assigns'} combat damage equal to ${its} toughness rather than ${its} power`,
      'assignsDamageByToughness',
    ),
  ];
}

/** The count words of "can block two additional creatures each combat": two to nine, as Oracle text spells them. */
const COUNT_WORDS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

export function restrictionPhrase(subject: RestrictionSubject): Parser<IrStaticEffect> {
  const common = [
    // CR 509.1a (Brave the Sands): "Each creature you control can block an additional creature each combat." and "~ can block any number of creatures."
    phrase('can block an additional creature each combat', 'canBlockAdditionalCreature'),
    phrase('can block any number of creatures', 'canBlockAnyNumberOfCreatures'),
    // CR 609.4, 702.3b, 510.1a (Felothar, Assault Formation): what a group, "each creature" or `~` can do or assigns, in the words of its number. Not read of the permanent an Aura or Equipment is attached to.
    ...(subject === 'attached' ? [] : combatRuleWords(subject === 'plural')),
    // D-647 (CR 508.1a): "Inklings can't attack you or planeswalkers you control.", said of a group.
    ...(subject === 'plural' || subject === 'each'
      ? [
          map(
            pattern(new RegExp(`can['’]t attack you or planeswalkers you control${END}`, 'iu')),
            (): IrStaticEffect => ({ kind: 'cantAttackYou' }),
          ),
        ]
      : []),
    // CR 508.1a (Queen Mother Ramonda): "Creatures with power 2 or less can't attack you.", said of a group: the player only, not their planeswalkers.
    ...(subject === 'plural' || subject === 'each'
      ? [
          map(
            pattern(new RegExp(`can['’]t attack you(?! or planeswalkers)${END}`, 'iu')),
            (): IrStaticEffect => ({ kind: 'cantAttackYou', playersOnly: true }),
          ),
        ]
      : []),
    // CR 508.1a (Fealty to the Realm): "can't attack you", said of the permanent an Aura or Equipment is attached to: the player only, not their planeswalkers.
    ...(subject === 'attached'
      ? [
          map(
            pattern(new RegExp(`can['’]t attack you(?! or planeswalkers)${END}`, 'iu')),
            (): IrStaticEffect => ({ kind: 'cantAttackYou', playersOnly: true }),
          ),
        ]
      : []),
    // CR 508.1a, 506.3 (Vow of Duty): "can't attack you or planeswalkers you control", said of the permanent an Aura or Equipment is attached to; before the plain "can't attack".
    ...(subject === 'attached'
      ? [
          map(
            pattern(new RegExp(`can['’]t attack you or planeswalkers you control${END}`, 'iu')),
            (): IrStaticEffect => ({ kind: 'cantAttackYou' }),
          ),
        ]
      : []),
    // D-407 (CR 508.1a): "can't attack", said of the permanent an Aura or Equipment is attached to ("can't attack or block" is `restrictionEffects`).
    // Lorwyn Eclipsed (Kulrath Knight, CR 508.1a): the same of a group, "Creatures your opponents control with counters on them can't attack or block."
    ...(subject === 'attached' || subject === 'plural'
      ? [phrase("can['’]t attack", 'cantAttack')]
      : []),
    // CR 502.3 (Intruder Alarm, Meekstone, Back to Basics): "Creatures don't untap during their controllers' untap steps.", said of a group of permanents whoever controls them.
    ...(subject === 'plural'
      ? [phrase("don['’]t untap during their controllers['’] untap steps", 'doesntUntap')]
      : []),
    // Issue 201 (Shiny Impetus, CR 701.15): "is goaded", said of the permanent an Aura is attached to.
    ...(subject === 'attached' ? [phrase('is goaded', 'goaded')] : []),
    // CR 509.1c (Predatory Impetus): "must be blocked if able", said of the permanent an Aura is attached to; a requirement on each defending player, as for `~`.
    ...(subject === 'attached' ? [phrase('must be blocked if able', 'mustBeBlocked')] : []),
    ...(subject === 'attached' ? [MUST_BE_BLOCKED_BY] : []),
    // Before the plain "can't be blocked", whose words are a prefix of these (stage P29, D-133, CR 509.1b).
    phrase("can['’]t be blocked by more than one creature", 'cantBeBlockedByMoreThanOne'),
    phrase(
      "can['’]t be blocked except by three or more creatures",
      'cantBeBlockedExceptByThreeOrMore',
    ),
    phrase("can['’]t be blocked except by six or more creatures", 'cantBeBlockedExceptBySixOrMore'),
    // Become the Pilot (CR 509.1b).
    phrase(
      "can['’]t be blocked unless it['’]s attacking its owner or a permanent its owner controls",
      'cantBeBlockedUnlessAttackingOwner',
    ),
    phrase(
      "can['’]t be blocked unless all creatures defending player controls block it",
      'cantBeBlockedUnlessAllDefenderCreaturesBlock',
    ),
    BLOCKED_EXCEPT_BY_COLOR,
    BLOCKED_EXCEPT_BY_FLYING,
    BLOCKED_EXCEPT_BY_LEGENDARY,
    BLOCKED_EXCEPT_BY_CARD_TYPE,
    BLOCKED_EXCEPT_BY,
    BLOCKED_BY_MONARCH,
    BLOCKED_BY_GREATER_POWER,
    BLOCKED_BY,
    phrase("can['’]t block", 'cantBlock'),
    phrase("can['’]t be blocked", 'cantBeBlocked'),
    phrase(
      subject === 'plural' ? 'attack each combat if able' : 'attacks each combat if able',
      'attacksEachCombat',
    ),
  ];
  if (subject === 'self' || subject === 'selfGrant') {
    return choice(
      // Before `common`: its plain "can't block" would stop short of "creatures with power ...".
      // CR 509.1a (Zurgo Bellstriker, Sunweb): "~ can't block creatures with power 2 or greater", the attackers a creature may not block, said of `~` itself.
      map(
        pattern(
          new RegExp(`can['’]t block creatures with power (\\d+) or (greater|less)${END}`, 'iu'),
        ),
        (match): IrStaticEffect => ({
          kind: 'cantBlockCreatures',
          attackers: {
            types: ['creature'],
            power: {
              cmp: (match[2] ?? '').toLowerCase() === 'greater' ? 'atLeast' : 'atMost',
              value: Number(match[1]),
            },
            raw: match[0].replace(/^can['’]t block /iu, ''),
          },
        }),
      ),
      ...common,
      // CR 609.4, 702.3b (Weathered Sentinels): the players the creature may attack as though it didn't have defender are those who attacked its controller during their last turn.
      phrase(
        "can attack players who attacked you during their last turn as though it didn['’]t have defender",
        'canAttackAsThoughNoDefenderVsLastTurnAttackers',
      ),
      // D-648 (Prismari deck group 2, CR 509.1b): "~ can block only creatures with flying", said of `~` itself.
      phrase('can block only creatures with flying', 'canBlockOnlyFlying'),
      // Xantcha, Sleeper Agent (CR 508.1a, 506.3): "~ can't attack its owner or planeswalkers its owner controls", said of `~` itself.
      phrase("can['’]t attack its owner or planeswalkers its owner controls", 'cantAttackOwner'),
      // Alexios, Deimos of Kosmos (CR 508.1a): "can't attack its owner", the player alone (planeswalkers that player controls may be attacked), said of `~` itself.
      map(
        pattern(new RegExp(`can['’]t attack its owner${END}`, 'iu')),
        (): IrStaticEffect => ({ kind: 'cantAttackItsOwner' }),
      ),
      // Alexios, Deimos of Kosmos (CR 701.21a, 101.2): "can't be sacrificed", said of `~` itself after another of its restrictions (alone, it is `static.cant-be-sacrificed`'s).
      map(
        pattern(new RegExp(`(?<!~ )can['’]t be sacrificed${END}`, 'iu')),
        (): IrStaticEffect => ({ kind: 'cantBeSacrificed' }),
      ),
      // Ahoy Mateys deck, group 6 (Port Razer, CR 508.1a, 508.6): said of `~` itself.
      phrase(
        "can['’]t attack a player it has already attacked this turn",
        'cantAttackPlayersAlreadyAttacked',
      ),
      phrase("doesn['’]t untap during your untap step", 'doesntUntap'),
      phrase("can['’]t be countered", 'cantBeCountered'),
      // Display of Power, Choreographed Sparks: "This spell can't be copied."
      phrase("can['’]t be copied", 'cantBeCopied'),
      // CR 509.1c (Nacatl War-Pride): "~ must be blocked by exactly one creature if able", said of `~` itself.
      phrase('must be blocked by exactly one creature if able', 'mustBeBlockedByExactlyOne'),
      // The Aetherspark (CR 506.3): "~ can't be attacked".
      phrase("can['’]t be attacked", 'cantBeAttacked'),
      // CR 509.1c (Canopy Stalker): "~ must be blocked if able", said of `~` itself; the defending player must block it when any creature can.
      phrase('must be blocked if able', 'mustBeBlocked'),
    );
  }
  if (subject === 'attached') {
    return choice(
      ...common,
      phrase("doesn['’]t untap during its controller['’]s untap step", 'doesntUntap'),
      // CR 602.5, 605.1a (Arrest, Petrify): "its activated abilities can't be activated", said of the permanent an Aura is attached to; mana abilities are activated abilities too.
      // Faith's Fetters (CR 605.1a): mana abilities still work.
      phrase(
        "its activated abilities can['’]t be activated unless they['’]re mana abilities",
        'cantActivateNonManaAbilities',
      ),
      phrase("its activated abilities can['’]t be activated", 'cantActivateAbilities'),
      // CR 701.21a, 101.2 (Assault Suit): "can't be sacrificed", said of the permanent an Aura or Equipment is attached to.
      map(
        pattern(new RegExp(`can['’]t be sacrificed${END}`, 'iu')),
        (): IrStaticEffect => ({ kind: 'cantBeSacrificed' }),
      ),
    );
  }
  // "Each creature you control can't be blocked ...": singular verbs, no untap step of its own.
  if (subject === 'each') return choice(...common);
  return choice(...common);
}

/**
 * The restrictions one phrase states: the one of `restrictionPhrase`, or both of "can't attack or block" (D-407, CR 508.1a, 509.1a: two restrictions, each its
 * own static ability of the engine). Said of the permanent an Aura or Equipment is attached to and of a group.
 */
export function restrictionEffects(subject: RestrictionSubject): Parser<readonly IrStaticEffect[]> {
  const single = map(restrictionPhrase(subject), (effect): readonly IrStaticEffect[] => [effect]);
  // CR 509.1a: "can block two additional creatures each combat" is two of "an additional creature", each its own static ability (each adds one).
  const additional = map(
    pattern(
      new RegExp(
        `can block (${COUNT_WORDS.join('|')}) additional creatures each combat${END}`,
        'iu',
      ),
    ),
    (match): readonly IrStaticEffect[] => {
      const n = COUNT_WORDS.indexOf((match[1] ?? '').toLowerCase()) + 2;
      return Array.from(
        { length: n },
        (): IrStaticEffect => ({ kind: 'restriction', restriction: 'canBlockAdditionalCreature' }),
      );
    },
  );
  // CR 508.1d, 509.1c (Khârn the Betrayer): "~ attacks or blocks each combat if able" is two requirements, each its own static ability: it attacks each combat if able, and it blocks if able.
  const attacksOrBlocks = map(
    pattern(
      new RegExp(
        `${subject === 'plural' ? 'attack or block' : 'attacks or blocks'} each combat if able${END}`,
        'iu',
      ),
    ),
    (): readonly IrStaticEffect[] => [
      { kind: 'restriction', restriction: 'attacksEachCombat' },
      { kind: 'restriction', restriction: 'mustBlock' },
    ],
  );
  if (subject === 'self') return choice(additional, attacksOrBlocks, single);
  if (subject !== 'attached' && subject !== 'plural') return choice(additional, single);
  const both = map(
    pattern(new RegExp(`can['’]t attack or block${END}`, 'iu')),
    (): readonly IrStaticEffect[] => [
      { kind: 'restriction', restriction: 'cantAttack' },
      { kind: 'restriction', restriction: 'cantBlock' },
    ],
  );
  return choice(additional, both, single);
}

/**
 * Varchild, Betrayer of Kjeldor (CR 508.1a, 509.1a): a group restricted twice, "Survivors your opponents control can't block, and they can't attack you or planeswalkers you control.":
 * ", and they " before the second restriction, said of a group only.
 */
export const AND_THEY_RESTRICTION = /,\sand they (?=can['’]t )/i;

/**
 * What can follow " and " to start another restriction: a lookahead, so a failure stays at " and". Iona's Blessing (CR 509.1a): "gets +2/+2, has vigilance, and can block an
 * additional creature each combat" ends the list with what the creature can block.
 */
export const AND_RESTRICTION =
  /\sand (?=can['’]t |can attack as though |can block |attacks? |doesn['’]t |is goaded|must be blocked if able|must be blocked by an? |its activated abilities )|,\sand (?=can['’]t |can block |attacks? |its activated abilities )|,\s(?=can['’]t |must be blocked if able)/i;
