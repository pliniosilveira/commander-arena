/**
 * Noun rules for the subject of a static ability (CR 604.1, 611.3): the permanent an Aura or
 * Equipment is attached to ("enchanted creature", "equipped creature"), and groups of permanents
 * that are not the source ("other creatures you control", "other Elves you control"). A group
 * without "other" ("creatures you control") is `noun.plain-permanents`. None of these says where
 * to look: the static ability applies to whatever matches at any moment (CR 611.3a).
 */
import { BASIC_LAND_TYPES } from '@commander-arena/engine';
import { choice, fail, literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { BOUNDARY, permanentPhrase } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

function bare(det: IrNoun['det'], filter: IrFilter, extra: Partial<Bare> = {}): Bare {
  return { kind: 'noun', det, filter, upTo: false, plural: false, other: false, ...extra };
}

/** What the attached-permanent rule reads: the determiner, the host's types and supertypes. */
interface AttachedWords {
  readonly det: 'enchanted' | 'equipped';
  readonly types: string[];
  readonly supertypes: string[];
  /** A basic land type the host must have ("enchanted Forest", CR 205.3i). */
  readonly subtypes?: string[];
  readonly raw: string;
}

/** An optional supertype word before the type ("enchanted legendary creature", CR 205.4). */
const SUPERTYPE = '(?:(legendary|basic|snow) )?';

function supertypeOf(word: string | undefined): string[] {
  return word === undefined ? [] : [word.toLowerCase()];
}

/**
 * `noun.attached-permanent`: "enchanted creature", "enchanted land", "enchanted permanent" and
 * "equipped creature": the permanent the Aura or Equipment is attached to (CR 303.4b, 301.5a). An
 * Equipment is attached only to a creature (CR 301.5), so only "equipped creature" is read; an
 * Aura says what it enchants. The word is the type the host must have (the engine's `attached`
 * subject checks it), so "enchanted creature" on an `Enchant permanent` Aura gives a land
 * nothing; a supertype before it ("enchanted legendary creature") is one more thing the host must
 * have. Other modifiers are not read.
 */
export const NOUN_ATTACHED_PERMANENT = defineRule<IrNoun>({
  id: 'noun.attached-permanent',
  family: 'noun',
  leading: ['enchanted', 'equipped'],
  cites: [
    'CR 303.4b (Enchantments)',
    'CR 301.5a (Artifacts)',
    'CR 604.4 (Handling Static Abilities)',
    'CR 205.4 (Supertypes)',
  ],
  examples: [
    'enchanted creature',
    'enchanted land',
    // Issue 128 (Mechanized Production): an Aura with "Enchant artifact".
    'enchanted artifact',
    // Rowan's Talent (CR 303.4b): an Aura with "Enchant planeswalker".
    'enchanted planeswalker',
    'enchanted permanent',
    // Harold and Bob, First Numens (CR 303.4m, 205.3i): the host is described by a basic land type.
    'enchanted Forest',
    'enchanted Island',
    'equipped creature',
    'enchanted legendary creature',
    'enchanted basic land',
    'equipped legendary creature',
  ],
  rejects: [
    'enchanted',
    'equipped',
    'equipped land',
    'equipped permanent',
    'enchanted creatures',
    'enchanted forest',
    'enchanted Forests',
    'equipped Forest',
    'enchanted Wastes',
    'enchanted creature you control',
    'target enchanted creature',
    'enchanted legendary',
    'enchanted legendary creatures',
    'equipped legendary land',
    'enchanted nonbasic land',
  ],
  parse: node<AttachedWords, IrNoun>(
    'noun.attached-permanent',
    choice<AttachedWords>(
      map(
        pattern(
          new RegExp(
            `enchanted ${SUPERTYPE}(creature|land|artifact|planeswalker)${BOUNDARY}`,
            'iu',
          ),
        ),
        (m) => ({
          det: 'enchanted' as const,
          types: [(m[2] ?? '').toLowerCase()],
          supertypes: supertypeOf(m[1]),
          raw: m[0],
        }),
      ),
      // Harold and Bob, First Numens (CR 303.4m, 205.3i): "enchanted Forest" is a land with that basic land type.
      map(
        pattern(
          new RegExp(`[Ee]nchanted (${Object.keys(BASIC_LAND_TYPES).join('|')})${BOUNDARY}`, 'u'),
        ),
        (m) => ({
          det: 'enchanted' as const,
          types: ['land'],
          supertypes: [],
          subtypes: [m[1] ?? ''],
          raw: m[0],
        }),
      ),
      map(pattern(new RegExp(`enchanted ${SUPERTYPE}permanent${BOUNDARY}`, 'iu')), (m) => ({
        det: 'enchanted' as const,
        types: [],
        supertypes: supertypeOf(m[1]),
        raw: m[0],
      })),
      map(pattern(new RegExp(`equipped ${SUPERTYPE}creature${BOUNDARY}`, 'iu')), (m) => ({
        det: 'equipped' as const,
        types: ['creature'],
        supertypes: supertypeOf(m[1]),
        raw: m[0],
      })),
    ),
    ({ det, types, supertypes, subtypes, raw }) =>
      bare(det, {
        ...(types.length > 0 ? { types } : {}),
        ...(supertypes.length > 0 ? { supertypes } : {}),
        ...(subtypes !== undefined && subtypes.length > 0 ? { subtypes } : {}),
        raw,
      }),
  ),
});

/**
 * `noun.other-permanents`: "other creatures you control", "other artifact creatures you control",
 * "other permanents you control": every permanent that matches but the source itself (CR 611.3a).
 * The plural is what makes a group; "other creature" and "all other creatures" are not read.
 */
export const NOUN_OTHER_PERMANENTS = defineRule<IrNoun>({
  id: 'noun.other-permanents',
  family: 'noun',
  leading: ['other'],
  cites: ['CR 110.1 (Permanents)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    'other creatures you control',
    'other artifact creatures you control',
    'other permanents you control',
    'other nonland permanents you control',
    'other creatures your opponents control',
  ],
  rejects: [
    'other',
    'other creature you control',
    'other Elves you control',
    'all other creatures you control',
    'creatures you control',
    'another creature you control',
  ],
  parse: node<IrFilter, IrNoun>(
    'noun.other-permanents',
    map(sequence(literal('other '), permanentPhrase(true)), ([, filter]) => filter),
    (filter) => bare('each', filter, { plural: true, other: true }),
  ),
});

/**
 * `noun.other-subtype-permanents`: "other Elves you control", "other Elf creatures you control", "other Zombie
 * creatures", "other Merfolk you control", "other Wolves": the permanents of a creature type that are not the source
 * (CR 205.3m, 611.3a). After "other" a capitalized word can only be a subtype (types are lowercase in Oracle text),
 * and the table of CR 205.3m says which, in the singular, the plural of its ending or an irregular plural, a type
 * that is its own plural, or a type of two words ("Time Lords"): one rule for every type, none for a type
 * (stage P29, D-134). At the start of a line a capitalized word is not known to be a subtype, so "Elves you control"
 * with no "other" is `noun.plain-permanents`' business. "Elf creatures" are creatures; "Elves" are any permanent with
 * the type. With no controller the group is every player's ("Other Zombie creatures get +1/+1" reads the
 * opponents' too, as the words say).
 */
export const NOUN_OTHER_SUBTYPE_PERMANENTS = defineRule<IrNoun>({
  id: 'noun.other-subtype-permanents',
  family: 'noun',
  leading: ['other'],
  cites: ['CR 205.3m (Subtypes)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    'other Elves you control',
    'other Elf creatures you control',
    'other Zombies you control',
    'other Wolves your opponents control',
    'other Zombie creatures',
    'other Merfolk you control',
    'other Time Lords you control',
    'other nontoken Zombies you control',
    'other non-Zombie Wizards you control',
    'other Mice you control',
    // CR 700.12: outlaw is the group of the five creature types Assassin, Mercenary, Pirate, Rogue and Warlock.
    'other outlaws you control',
  ],
  rejects: [
    'other elves you control',
    'other Elf you control creatures',
    'other Creatures you control',
    'other Tokens you control',
    'other Elvs you control',
    'Elves you control',
    'other creatures you control',
    'other Zombie',
    'other Zombie creature you control',
  ],
  parse: node<IrFilter, IrNoun>(
    'noun.other-subtype-permanents',
    satisfy(
      map(sequence(literal('other '), permanentPhrase(true, 'all')), ([, filter]) => filter),
      // CR 700.12 (Vihaan, Goldwaker): "other outlaws you control" names a group by its creature types too, though outlaw is no subtype.
      (filter) => (filter.subtypes?.length ?? 0) > 0 || filter.outlaw === true,
    ),
    (filter) => bare('each', filter, { plural: true, other: true }),
  ),
});

/**
 * `noun.subtype-union`: "Skeletons you control and other Zombies you control", "Zombies you control and Skeletons you
 * control": two groups of permanents of a creature type, one set (the permanents of either group, CR 611.3a), where the
 * second may leave the source out ("and other"). The engine's `anyOf` of two filters, each with its own controller and
 * `other` (stage P29, D-133). Each group is a plural subtype phrase of the table of CR 205.3m, so no type is named
 * here; a group that is not about a subtype ("creatures you control and other Zombies you control") is not read.
 */
export const NOUN_SUBTYPE_UNION = defineRule<IrNoun>({
  id: 'noun.subtype-union',
  family: 'noun',
  leading: [],
  cites: ['CR 205.3m (Subtypes)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    'Skeletons you control and other Zombies you control',
    'Zombies you control and Skeletons you control',
    'Elves you control and other Wolves you control',
    'Time Lords you control and other Mice you control',
  ],
  rejects: [
    'Skeletons you control',
    'Skeletons you control and other Zombies',
    'Skeletons you control and other creatures you control',
    'creatures you control and other Zombies you control',
    'Skeletons you control and Zombies',
    'Skeletons you control or other Zombies you control',
    'Skeletons you control and other Zombies you control and other Elves you control',
  ],
  parse: (ctx, pos) => {
    const group = satisfy(
      permanentPhrase(true, 'all'),
      (filter) => (filter.subtypes?.length ?? 0) > 0 && filter.controller !== undefined,
    );
    const r = sequence(group, choice(literal(' and other '), literal(' and ')), group)(ctx, pos);
    if (!r.ok) return r;
    const [first, joint, second] = r.value;
    const raw = ctx.text.slice(pos, r.pos);
    const members: IrFilter[] = [
      first,
      joint === ' and other ' ? { ...second, other: true } : second,
    ];
    return {
      ok: true,
      value: {
        ...bare('each', { zone: 'battlefield', anyOf: members, raw }, { plural: true }),
        span: { start: pos, end: r.pos },
        rule: 'noun.subtype-union',
      },
      pos: r.pos,
    };
  },
});

/**
 * `noun.self-and-group`: "~ and land creatures you control", "~ and other Elves you control" is not read: the permanent itself and the plural group a phrase of permanents names, with a
 * controller (CR 611.3a, 613.4c; Sylvan Advocate). The IR noun is `selfAndGroup`: the lowering gives the group's filter and marks the subject as including the source, whether or not
 * the group's filter matches it. The group must say who controls it ("you control"), so "~ and creatures" (all creatures) is not read.
 */
export const NOUN_SELF_AND_GROUP = defineRule<IrNoun>({
  id: 'noun.self-and-group',
  family: 'noun',
  leading: ['~'],
  cites: ['CR 611.3a (Continuous Effects)', 'CR 613.4c (Interaction of Continuous Effects)'],
  examples: [
    '~ and land creatures you control',
    '~ and creatures you control',
    '~ and Elves you control',
    '~ and artifact creatures you control',
  ],
  rejects: [
    '~',
    '~ and ',
    '~ and creatures',
    '~ and other creatures you control',
    '~ and target creature you control',
    '~ and creature you control',
    '~ or creatures you control',
    '~ and enchanted creature',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('~ and '),
      satisfy(permanentPhrase(true, 'all'), (filter) => filter.controller !== undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const filter = r.value[1];
    return {
      ok: true,
      value: {
        ...bare('selfAndGroup', { ...filter, raw: ctx.text.slice(pos, r.pos) }, { plural: true }),
        span: { start: pos, end: r.pos },
        rule: 'noun.self-and-group',
      },
      pos: r.pos,
    };
  },
});

/**
 * `noun.bare-permanent`: "creature", "creature you control", "land", "permanent", "artifact or
 * creature": a singular permanent phrase with no determiner, what `Enchant` names (CR 702.5a). It
 * is a description of what may be enchanted, not a choice made now, so it is `a`; it never reads
 * a target. Modifiers and a controller suffix are those of every permanent phrase.
 */
export const NOUN_BARE_PERMANENT = defineRule<IrNoun>({
  id: 'noun.bare-permanent',
  family: 'noun',
  leading: [],
  cites: ['CR 110.1 (Permanents)', 'CR 702.5a (Enchant)'],
  examples: [
    'creature',
    'creature you control',
    'land',
    'permanent',
    'artifact or creature',
    'creature or planeswalker you control',
    'artifact, creature, or land',
    'nonland permanent',
    'creature an opponent controls',
  ],
  rejects: [
    'creatures',
    'creature or',
    'creature, land',
    'player',
    'Forest',
    'creature card in a graveyard',
    'target creature',
    'a creature',
    'creature or creature',
  ],
  // Limit Break deck, group 1: the bare "equipped creature" is the permanent an Equipment is attached to (`noun.attached-permanent`), not a description of what may be enchanted.
  parse: node<IrFilter, IrNoun>(
    'noun.bare-permanent',
    satisfy(
      permanentPhrase(false),
      (filter) => !(filter.equipped === true && filter.controller === undefined),
    ),
    (filter) => bare('a', filter),
  ),
});

/**
 * `noun.bare-two-colors-creature`: "red or green creature", what "Enchant red or green creature" names (Mind Harness, Coral Net, Encase in Ice, Controlled Instincts; CR 702.5a, 105.1):
 * a creature that is at least one of two different colors. Not read: one color (`noun.bare-permanent`), three colors, a repeated color, a plural, another type or a controller.
 */
export const NOUN_BARE_TWO_COLORS_CREATURE = defineRule<IrNoun>({
  id: 'noun.bare-two-colors-creature',
  family: 'noun',
  leading: ['white', 'blue', 'black', 'red', 'green'],
  cites: ['CR 702.5a (Enchant)', 'CR 105.1 (Colors)'],
  examples: ['red or green creature', 'white or blue creature', 'black or red creature'],
  rejects: [
    'red creature',
    'red or red creature',
    'red or green creatures',
    'red, green, or blue creature',
    'red or green land',
    'red or green creature you control',
    'red or green',
  ],
  parse: node<readonly string[], IrNoun>(
    'noun.bare-two-colors-creature',
    (ctx, pos) => {
      const r = pattern(
        /(white|blue|black|red|green) or (white|blue|black|red|green) creature(?![\p{L}\p{N}'’ ]*(?:s\b| you control))/iu,
      )(ctx, pos);
      if (!r.ok) return r;
      const [first, second] = [(r.value[1] ?? '').toLowerCase(), (r.value[2] ?? '').toLowerCase()];
      if (first === second) return fail(ctx, pos);
      return { ok: true, value: [first, second], pos: r.pos };
    },
    (colors) =>
      bare('a', {
        types: ['creature'],
        anyOf: colors.map((c): IrFilter => ({ colors: [c], raw: c })),
        raw: `${colors[0]} or ${colors[1]} creature`,
      }),
  ),
});

/**
 * `noun.bare-land-type`: "Forest", "Island": a basic land type with no determiner, what "Enchant
 * Forest" names (CR 702.5a). A basic land type is a subtype (CR 205.3i), so the permanent need only
 * have it, as a Breeding Pool is an Island (CR 305.6). Capitalized, as subtypes are written; a
 * plural, a list ("Forest or Plains") and a creature type are not read.
 */
export const NOUN_BARE_LAND_TYPE = defineRule<IrNoun>({
  id: 'noun.bare-land-type',
  family: 'noun',
  leading: ['plains', 'island', 'swamp', 'mountain', 'forest'],
  cites: ['CR 205.3i (Subtypes)', 'CR 305.6 (Lands)', 'CR 702.5a (Enchant)'],
  examples: ['Forest', 'Island', 'Plains', 'Swamp', 'Mountain'],
  rejects: [
    'forest',
    'Forests',
    'Forest or Plains',
    'Dragon',
    'land',
    'Forest you control',
    'Wastes',
  ],
  parse: node<string, IrNoun>(
    'noun.bare-land-type',
    map(
      pattern(new RegExp(`(${Object.keys(BASIC_LAND_TYPES).join('|')})${BOUNDARY}`, 'u')),
      (m) => m[1] ?? '',
    ),
    (type) => bare('a', { subtypes: [type], raw: type }),
  ),
});

/**
 * `noun.bare-land-type-you-control`: "Forest you control", what "Enchant Forest you control" names (Harold and Bob, First Numens; CR 702.5a, 205.3i, 303.4f): a permanent with a basic
 * land type that its Aura's controller controls. Capitalized as the type is written; "Forest" alone is `noun.bare-land-type`, and a plural, a list and a creature type are not read.
 */
export const NOUN_BARE_LAND_TYPE_YOU_CONTROL = defineRule<IrNoun>({
  id: 'noun.bare-land-type-you-control',
  family: 'noun',
  leading: ['plains', 'island', 'swamp', 'mountain', 'forest'],
  cites: ['CR 205.3i (Subtypes)', 'CR 702.5a (Enchant)', 'CR 303.4f (Enchantments)'],
  examples: ['Forest you control', 'Island you control', 'Plains you control'],
  rejects: [
    'Forest',
    'forest you control',
    'Forests you control',
    'Forest or Plains you control',
    'Dragon you control',
    'land you control',
    'Wastes you control',
    'Forest you control.',
    'Forest an opponent controls',
  ],
  parse: node<string, IrNoun>(
    'noun.bare-land-type-you-control',
    map(
      pattern(
        new RegExp(
          `(${Object.keys(BASIC_LAND_TYPES).join('|')}) you control(?![\\p{L}\\p{N}.])`,
          'u',
        ),
      ),
      (m) => m[1] ?? '',
    ),
    (type) => bare('a', { subtypes: [type], controller: 'you', raw: `${type} you control` }),
  ),
});

export const SUBJECT_NOUN_RULES = [
  NOUN_ATTACHED_PERMANENT,
  NOUN_OTHER_PERMANENTS,
  NOUN_OTHER_SUBTYPE_PERMANENTS,
  NOUN_BARE_TWO_COLORS_CREATURE,
  NOUN_BARE_PERMANENT,
  // Before `noun.bare-land-type`, whose phrase ("Forest") is a prefix of this one.
  NOUN_BARE_LAND_TYPE_YOU_CONTROL,
  NOUN_BARE_LAND_TYPE,
];
