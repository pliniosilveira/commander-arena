/**
 * Static rules of the Sliver Swarm deck (issue 133), group B: "The "legend rule" doesn't apply to Slivers you control.", "Slivers you control and nontoken creatures you control are the
 * chosen type in addition to their other creature types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield." and "Each Sliver
 * creature card in your graveyard has encore {X}, where X is its mana value."
 */
import { fail, literal, pattern, quiet, sequence } from '../../combinators';
import type { IrFilter, IrNoun, IrStatic } from '../../ir/types';
import { BOUNDARY, SUBTYPE_WORD } from '../noun/phrases';
import { defineRule, family } from '../registry';

const PLAIN: { only: string[] } = { only: ['noun.plain-permanents'] };
// Cadric, Soul Kindler (issue 165, CR 111.1): "The "legend rule" doesn't apply to tokens you control."
const LEGEND_GROUP: { only: string[] } = {
  only: ['noun.plain-permanents', 'noun.token-permanents'],
};

/** The filter keys the rules below keep: what the permanents are, whose they are and whether they are tokens. A quality the engine's filter does not read here is never dropped. */
const OWN_KEYS: ReadonlySet<string> = new Set([
  'raw',
  'types',
  'subtypes',
  'controller',
  'token',
  'zone',
]);

const isOwnGroup = (noun: IrNoun): boolean =>
  !noun.other &&
  noun.filter.controller === 'you' &&
  (noun.filter.zone === undefined || noun.filter.zone === 'battlefield') &&
  Object.keys(noun.filter).every((k) => OWN_KEYS.has(k));

/** The group as the engine names it: the permanents of the battlefield by what they are, with no zone of their own. */
const unzoned = (noun: IrNoun): IrNoun => {
  const { zone, ...filter } = noun.filter;
  void zone;
  return { ...noun, filter };
};

const staticOf = (
  rule: string,
  subject: IrNoun,
  effect: IrStatic['effects'][number],
  start: number,
  end: number,
): IrStatic => ({
  kind: 'static',
  subject,
  effects: [effect],
  span: { start, end },
  rule,
});

const LEGEND_RULE = 'static.legend-rule-doesnt-apply';

/**
 * `static.legend-rule-doesnt-apply`: "The "legend rule" doesn't apply to Slivers you control." (CR 704.5j: the legend rule; CR 604.1: a static ability of a permanent). The permanents the
 * group names, which the controller of the permanent controls, are not subject to the legend rule while it is on the battlefield. The group is the plural permanents of the controller's
 * own (`noun.plain-permanents`). The engine's `legendRuleDoesntApply`. Not read: a group that is not the controller's own ("Slivers", "Slivers your opponents control"), "other", a
 * second sentence, no period, another rule ("The "commander tax" doesn't apply ...").
 */
export const STATIC_LEGEND_RULE_DOESNT_APPLY = defineRule<IrStatic>({
  id: LEGEND_RULE,
  family: 'static',
  leading: ['the'],
  cites: ['CR 704.5j (State-Based Actions)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    'The "legend rule" doesn\'t apply to Slivers you control.',
    'The “legend rule” doesn’t apply to Slivers you control.',
    'The "legend rule" doesn\'t apply to creatures you control.',
    'The "legend rule" doesn\'t apply to tokens you control.',
    'The "legend rule" doesn\'t apply to creature tokens you control.',
  ],
  rejects: [
    'The "legend rule" doesn\'t apply to Slivers you control',
    'The "legend rule" doesn\'t apply to Slivers.',
    'The "legend rule" doesn\'t apply to tokens.',
    'The "legend rule" doesn\'t apply to tokens your opponents control.',
    'The "legend rule" doesn\'t apply to Slivers your opponents control.',
    'The "legend rule" doesn\'t apply to other Slivers you control.',
    'The "legend rule" doesn\'t apply to Slivers you control and gain 1 life.',
    'The "legend rule" applies to Slivers you control.',
    'The "commander tax" doesn\'t apply to Slivers you control.',
    'The "legend rule" doesn\'t apply to Sliver you control.',
    'The "legend rule" doesn\'t apply to Slivers you control unless you control a Forest.',
  ],
  parse: (ctx, pos) => {
    // The words up to the group decide whether this is the statement at all: their failure is no trace in the diagnostics.
    const head = quiet(pattern(/the ["“]legend rule["”] doesn['’]t apply to /iu))(ctx, pos);
    if (!head.ok) return head;
    const subject = quiet(family<IrNoun>('noun', LEGEND_GROUP))(ctx, head.pos);
    if (!subject.ok) return subject;
    if (!isOwnGroup(subject.value)) return fail(ctx, pos);
    const end = literal('.')(ctx, subject.pos);
    if (!end.ok) return end;
    return {
      ok: true,
      value: staticOf(
        LEGEND_RULE,
        unzoned(subject.value),
        { kind: 'legendRuleDoesntApply' },
        pos,
        end.pos,
      ),
      pos: end.pos,
    };
  },
});

const CHOSEN_TYPE = 'static.groups-are-the-chosen-type';

/**
 * `static.groups-are-the-chosen-type`: "Slivers you control and nontoken creatures you control are the chosen type in addition to their other creature types. The same is true for
 * creature spells you control and creature cards you own that aren't on the battlefield." (CR 205.3m, 613.1d, 607.2d, 604.3). The two groups of the controller's own permanents have the
 * creature type the permanent chose as it entered, in layer 4, and so do the creature spells it controls and the creature cards it owns outside the battlefield (as Changeling works in
 * every zone, CR 702.73a). The two sentences are one statement: the second is read only after the first, in the words the card prints. The engine's `giveChosenCreatureType`. Not read: the
 * first sentence alone (the engine has no effect for the battlefield only), another second sentence, another group in the first sentence (one group, three groups), another ending of the
 * first sentence ("every creature type", no "in addition to"), a group of another controller.
 */
export const STATIC_GROUPS_ARE_THE_CHOSEN_TYPE = defineRule<IrStatic>({
  id: CHOSEN_TYPE,
  family: 'static',
  leading: [],
  cites: [
    'CR 205.3m (Subtypes)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 607.2d (Linked Abilities)',
    'CR 604.3 (Handling Static Abilities)',
    'CR 702.73a (Changeling)',
  ],
  examples: [
    "Slivers you control and nontoken creatures you control are the chosen type in addition to their other creature types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Elves you control and nontoken creatures you control are the chosen type in addition to their other creature types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
  ],
  rejects: [
    'Slivers you control and nontoken creatures you control are the chosen type in addition to their other creature types.',
    "Slivers you control and nontoken creatures you control are the chosen type in addition to their other creature types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield",
    'Slivers you control and nontoken creatures you control are the chosen type in addition to their other creature types. The same is true for creature spells you control.',
    "Slivers you control and nontoken creatures you control are the chosen type in addition to their other creature types. The same is true for creature spells you cast and creature cards you own that aren't on the battlefield.",
    "Slivers you control and nontoken creatures you control are the chosen type. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Slivers you control and nontoken creatures you control are every creature type in addition to their other creature types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Slivers and nontoken creatures you control are the chosen type in addition to their other creature types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Slivers you control and nontoken creatures your opponents control are the chosen type in addition to their other creature types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Slivers you control are the chosen type in addition to their other creature types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Slivers you control, nontoken creatures you control and Goblins you control are the chosen type in addition to their other creature types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    'Slivers you control and nontoken creatures you control are the chosen type in addition to their other creature types. The same is true for creature spells you control and creature cards you own that are on the battlefield.',
  ],
  parse: (ctx, pos) => {
    const first = quiet(family<IrNoun>('noun', PLAIN))(ctx, pos);
    if (!first.ok) return first;
    const and = literal(' and ')(ctx, first.pos);
    if (!and.ok) return and;
    const second = quiet(family<IrNoun>('noun', PLAIN))(ctx, and.pos);
    if (!second.ok) return second;
    // A creature type of the controller's own, and the nontoken creatures of the controller's own: no other group or quality.
    const tribe = unzoned(first.value).filter;
    const nontoken = unzoned(second.value).filter;
    if (
      !isOwnGroup(first.value) ||
      !isOwnGroup(second.value) ||
      tribe.subtypes?.length !== 1 ||
      tribe.types !== undefined ||
      tribe.token !== undefined ||
      nontoken.subtypes !== undefined ||
      nontoken.types?.length !== 1 ||
      nontoken.types[0] !== 'creature' ||
      nontoken.token !== false
    ) {
      return fail(ctx, pos);
    }
    const tail = pattern(
      / are the chosen type in addition to their other creature types\. the same is true for creature spells you control and creature cards you own that aren['’]t on the battlefield\./iu,
    )(ctx, second.pos);
    if (!tail.ok) return tail;
    const raw = ctx.text.slice(pos, second.pos);
    const group: IrFilter = { anyOf: [tribe, nontoken], raw };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: group,
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: second.pos },
      rule: CHOSEN_TYPE,
    };
    return {
      ok: true,
      value: staticOf(CHOSEN_TYPE, subject, { kind: 'chosenTypeGroups' }, pos, tail.pos),
      pos: tail.pos,
    };
  },
});

const EVERYWHERE_TYPES = 'static.creatures-are-types-everywhere';

/**
 * `static.creatures-are-types-everywhere`: "Creatures you control are artifacts in addition to their other types. The same is true for creature spells you control and creature cards you own
 * that aren't on the battlefield." (Biotransference; CR 613.1d, 205.1b, 604.3, 110.4a). The creatures of the controller on the battlefield, the creature spells it controls on the stack and the
 * creature cards it owns outside the battlefield gain a card type in layer 4. The two sentences are one statement (the segmenter joins them). The engine's `setTypes`,
 * `giveTypesToPermanentSpells` and `giveTypesToCardsOffBattlefield`. Not read: the first sentence alone, another group, another second sentence, a type other than artifact or
 * enchantment, a group of another controller, no "in addition to".
 */
export const STATIC_CREATURES_ARE_TYPES_EVERYWHERE = defineRule<IrStatic>({
  id: EVERYWHERE_TYPES,
  family: 'static',
  leading: ['creatures'],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 205.1b (Card Types)',
    'CR 604.3 (Handling Static Abilities)',
    'CR 110.4a (Permanents)',
  ],
  examples: [
    "Creatures you control are artifacts in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Creatures you control are enchantments in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
  ],
  rejects: [
    'Creatures you control are artifacts in addition to their other types.',
    "Creatures you control are artifacts in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield",
    'Creatures you control are artifacts in addition to their other types. The same is true for creature spells you control.',
    "Creatures you control are artifacts. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Creatures your opponents control are artifacts in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Creatures you control are lands in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Creatures you control are artifacts in addition to their other types. The same is true for creature spells your opponents control and creature cards you own that aren't on the battlefield.",
    'Creatures you control are artifacts in addition to their other types. The same is true for creature spells you control and creature cards you own that are on the battlefield.',
  ],
  parse: (ctx, pos) => {
    const first = quiet(family<IrNoun>('noun', PLAIN))(ctx, pos);
    if (!first.ok) return first;
    const group = unzoned(first.value).filter;
    if (
      !isOwnGroup(first.value) ||
      group.types?.length !== 1 ||
      group.types[0] !== 'creature' ||
      group.subtypes !== undefined ||
      group.token !== undefined
    ) {
      return fail(ctx, pos);
    }
    const tail = pattern(
      / are (artifacts|enchantments) in addition to their other types\. the same is true for creature spells you control and creature cards you own that aren['’]t on the battlefield\./iu,
    )(ctx, first.pos);
    if (!tail.ok) return tail;
    const type = (tail.value[1] ?? '').toLowerCase() === 'artifacts' ? 'artifact' : 'enchantment';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: unzoned(first.value).filter,
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: first.pos },
      rule: EVERYWHERE_TYPES,
    };
    return {
      ok: true,
      value: staticOf(
        EVERYWHERE_TYPES,
        subject,
        { kind: 'creaturesAreTypesEverywhere', types: [type] },
        pos,
        tail.pos,
      ),
      pos: tail.pos,
    };
  },
});

const GRAVEYARD_ENCORE = 'static.graveyard-cards-have-encore';

/**
 * `static.graveyard-cards-have-encore`: "Each Sliver creature card in your graveyard has encore {X}, where X is its mana value." (CR 702.141a: Encore; CR 202.3: mana value; CR 613.1f,
 * 604.3). The creature cards of one creature type in the graveyard of the controller of the permanent have an Encore ability whose cost is the generic mana of the card's own mana
 * value, for as long as the permanent is on the battlefield. The engine's `grantEncoreToGraveyardCards`. Not read: another graveyard ("a graveyard", "your opponents' graveyards"), another
 * zone, another cost ("equal to its power"), another keyword, a card with no creature type, a quality of the cards ("with mana value 3 or less"), no period.
 */
export const STATIC_GRAVEYARD_CARDS_HAVE_ENCORE = defineRule<IrStatic>({
  id: GRAVEYARD_ENCORE,
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 702.141a (Encore)',
    'CR 202.3 (Mana Value)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.3 (Handling Static Abilities)',
  ],
  examples: [
    'Each Sliver creature card in your graveyard has encore {X}, where X is its mana value.',
    'Each Goblin creature card in your graveyard has encore {X}, where X is its mana value.',
    'Each outlaw creature card in your graveyard has encore {X}, where X is its mana value.',
  ],
  rejects: [
    'Each Sliver creature card in your graveyard has encore {X}, where X is its mana value',
    'Each Sliver creature card in your graveyard has encore {X}.',
    'Each Sliver creature card in your graveyard has encore {X}, where X is its power.',
    'Each Sliver creature card in your graveyard has encore {2}, where X is its mana value.',
    'Each Sliver creature card in a graveyard has encore {X}, where X is its mana value.',
    "Each Sliver creature card in your opponents' graveyards has encore {X}, where X is its mana value.",
    'Each Sliver creature card in your hand has encore {X}, where X is its mana value.',
    'Each Sliver creature card in your graveyard has unearth {X}, where X is its mana value.',
    'Each creature card in your graveyard has encore {X}, where X is its mana value.',
    'Each Sliver card in your graveyard has encore {X}, where X is its mana value.',
    'Each Sliver creature card in your graveyard has encore {X}, where X is its converted mana cost.',
    'Each Sliver creature card in your graveyard has encore {X} and flying, where X is its mana value.',
    'Each non-outlaw creature card in your graveyard has encore {X}, where X is its mana value.',
    'Each outlaw card in your graveyard has encore {X}, where X is its mana value.',
  ],
  parse: (ctx, pos) => {
    const lead = sequence(
      quiet(literal('each ')),
      quiet(
        // CR 700.12: "outlaw" is no creature type; it names the cards that have at least one of five.
        pattern(
          new RegExp(`(${SUBTYPE_WORD}|outlaw) creature card in your graveyard${BOUNDARY}`, 'u'),
        ),
      ),
    )(ctx, pos);
    if (!lead.ok) return lead;
    const tail = pattern(/ has encore \{x\}, where x is its mana value\./iu)(ctx, lead.pos);
    if (!tail.ok) return tail;
    const subtype = lead.value[1][1] ?? '';
    const filter: IrFilter = {
      types: ['creature'],
      ...(subtype === 'outlaw' ? { outlaw: true } : { subtypes: [subtype] }),
      card: true,
      raw: ctx.text.slice(pos + 5, lead.pos),
    };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'You' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 4 },
      rule: GRAVEYARD_ENCORE,
    };
    return {
      ok: true,
      value: staticOf(
        GRAVEYARD_ENCORE,
        subject,
        {
          kind: 'graveyardEncore',
          cards: {
            kind: 'noun',
            det: 'each',
            filter,
            upTo: false,
            plural: true,
            other: false,
            span: { start: pos + 5, end: lead.pos },
            rule: GRAVEYARD_ENCORE,
          },
        },
        pos,
        tail.pos,
      ),
      pos: tail.pos,
    };
  },
});

const GRAVEYARD_UNEARTH = 'static.graveyard-cards-have-unearth';

/**
 * `static.graveyard-cards-have-unearth`: "Each creature card in your graveyard that's a Cleric, Rogue, Warrior, and/or Wizard has unearth {1}{B}." (Solemn Doomguide, CR 702.84a: Unearth;
 * CR 613.1f, 604.3). The creature cards of the graveyard of the controller of the permanent that have one of the creature types listed (a list of two to five, closed by "and/or" or "or") have an
 * Unearth ability with the plain mana cost the text gives, for as long as the permanent is on the battlefield. The engine's `grantUnearthToGraveyardCards`. Not read: another graveyard, another
 * keyword, a cost that is not mana, X or hybrid mana in the cost, one creature type alone, a list with no "and/or", no period.
 */
export const STATIC_GRAVEYARD_CARDS_HAVE_UNEARTH = defineRule<IrStatic>({
  id: GRAVEYARD_UNEARTH,
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 702.84a (Unearth)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.3 (Handling Static Abilities)',
  ],
  examples: [
    "Each creature card in your graveyard that's a Cleric, Rogue, Warrior, and/or Wizard has unearth {1}{B}.",
    "Each creature card in your graveyard that's a Goblin or Zombie has unearth {2}.",
  ],
  rejects: [
    "Each creature card in your graveyard that's a Cleric, Rogue, Warrior, and/or Wizard has unearth {1}{B}",
    "Each creature card in your graveyard that's a Cleric, Rogue, Warrior, and/or Wizard has unearth {X}.",
    "Each creature card in your graveyard that's a Cleric, Rogue, Warrior, and/or Wizard has unearth {B/R}.",
    "Each creature card in your graveyard that's a Cleric, Rogue, Warrior, and/or Wizard has unearth.",
    "Each creature card in your graveyard that's a Cleric, Rogue, Warrior, and/or Wizard has encore {1}{B}.",
    "Each creature card in a graveyard that's a Cleric, Rogue, Warrior, and/or Wizard has unearth {1}{B}.",
    "Each creature card in your graveyard that's a Cleric has unearth {1}{B}.",
    "Each creature card in your graveyard that's a Cleric, Rogue, Warrior, Wizard has unearth {1}{B}.",
    "Each creature card in your graveyard that's a Cleric, Rogue, Warrior, and/or Wizard has unearth {1}{B} and flying.",
    "Each creature card in your hand that's a Cleric or Rogue has unearth {1}{B}.",
  ],
  parse: (ctx, pos) => {
    const lead = sequence(
      quiet(literal('each creature card in your graveyard that')),
      quiet(pattern(/['’]s an? /iu)),
    )(ctx, pos);
    if (!lead.ok) return lead;
    const list = pattern(
      new RegExp(
        `((?:${SUBTYPE_WORD}, )+(?:and/or |or )${SUBTYPE_WORD}|${SUBTYPE_WORD} or ${SUBTYPE_WORD})(?= has unearth )`,
        'u',
      ),
    )(ctx, lead.pos);
    if (!list.ok) return list;
    const types = (list.value[1] ?? '')
      .split(/, (?:and\/or |or )?|(?:,? )?(?:and\/or|or) /u)
      .filter((t) => t !== '');
    if (types.length < 2 || new Set(types).size !== types.length) return fail(ctx, pos);
    const tail = pattern(/ has unearth ((?:\{[1-9WUBRGC]\d*\}|\{[WUBRGC]\})+)\./u)(ctx, list.pos);
    if (!tail.ok) return tail;
    const symbols = [...(tail.value[1] ?? '').matchAll(/\{([^}]+)\}/gu)].map((m) => m[1] ?? '');
    if (symbols.length === 0) return fail(ctx, pos);
    const filter: IrFilter = {
      types: ['creature'],
      card: true,
      anyOf: types.map((t) => ({ subtypes: [t], raw: t })),
      raw: ctx.text.slice(pos + 5, list.pos),
    };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'You' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 4 },
      rule: GRAVEYARD_UNEARTH,
    };
    return {
      ok: true,
      value: staticOf(
        GRAVEYARD_UNEARTH,
        subject,
        {
          kind: 'graveyardUnearth',
          cards: {
            kind: 'noun',
            det: 'each',
            filter,
            upTo: false,
            plural: true,
            other: false,
            span: { start: pos + 5, end: list.pos },
            rule: GRAVEYARD_UNEARTH,
          },
          cost: {
            kind: 'mana',
            symbols,
            span: { start: list.pos, end: tail.pos },
            rule: GRAVEYARD_UNEARTH,
          },
        },
        pos,
        tail.pos,
      ),
      pos: tail.pos,
    };
  },
});

export const SLIVER_LORDS_STATIC_RULES = [
  STATIC_LEGEND_RULE_DOESNT_APPLY,
  STATIC_GROUPS_ARE_THE_CHOSEN_TYPE,
  STATIC_GRAVEYARD_CARDS_HAVE_ENCORE,
  STATIC_GRAVEYARD_CARDS_HAVE_UNEARTH,
];

/** Registered before `static.permanents`, which reads the first sentence alone. */
export const CREATURES_ARE_TYPES_EVERYWHERE_RULES = [STATIC_CREATURES_ARE_TYPES_EVERYWHERE];
