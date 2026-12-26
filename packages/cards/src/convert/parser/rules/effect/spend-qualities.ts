/**
 * Effect rules of the Quandrix Unlimited deck, group F (mana abilities): the restriction on mana by the mana value or the {X} of the spell it pays for, and a player's
 * permission to cast spells as though they had flash for the turn.
 */
import { fail, pattern } from '../../combinators';
import type { IrFlag, IrNoun, Span } from '../../ir/types';
import { spellPhrase } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const MANA_VALUE = '(?:mana value ([1-9][0-9]*) or greater)';
const HAS_X = '(?:\\{X\\} in their mana costs)';
const QUALITY = `(?:${MANA_VALUE}|${HAS_X})`;

function flag(rule: string, span: Span): IrFlag {
  return { kind: 'flag', value: true, span, rule };
}

/**
 * `effect.spend-only-qualities`: "Spend this mana only to cast spells with mana value 5 or greater or spells with {X} in their mana costs." (CR 106.6, 202.3, 107.3: a
 * mana ability may restrict what its mana can be spent on; here the mana value of the spell and an {X} in its mana cost). One quality, or two of different kinds joined by
 * "or spells with"; the spell needs one of them. It says something about the mana ability before it: the lowering of that ability gives the engine its `spendOnly` with
 * `qualities`; anywhere else it is read and not run. "creature spells" in both places (Helga, Skittish Seer, issue 1125: "creature spells with mana value 4 or greater or creature
 * spells with {X} in their mana costs") narrows it to creature spells as well (`creature`). Not read: another type, a type said once only, a color or another quality ("with
 * flying"), "or less", a quality said twice, "abilities".
 */
export const EFFECT_SPEND_ONLY_QUALITIES = defineRule<Clauses>({
  id: 'effect.spend-only-qualities',
  family: 'effect',
  leading: ['spend'],
  cites: [
    'CR 106.6 (Mana)',
    'CR 202.3 (Mana Value)',
    'CR 107.3 (Numbers and Symbols)',
    'CR 605.1a (Mana Abilities)',
  ],
  examples: [
    'spend this mana only to cast spells with mana value 5 or greater or spells with {X} in their mana costs',
    'spend this mana only to cast spells with mana value 4 or greater',
    'spend this mana only to cast spells with {X} in their mana costs',
    'spend this mana only to cast spells with {X} in their mana costs or spells with mana value 6 or greater',
    'spend this mana only to cast creature spells with mana value 4 or greater or creature spells with {X} in their mana costs',
  ],
  rejects: [
    'spend this mana only to cast spells with mana value 5 or less',
    'spend this mana only to cast spells with mana value 5 or greater or spells with mana value 7 or greater',
    'spend this mana only to cast spells with {X} in their mana costs or spells with {X} in their mana costs',
    'spend this mana only to cast spells with mana value 0 or greater',
    'spend this mana only to cast spells with mana value 5 or greater or creature spells',
    'spend this mana only to cast spells with mana value 5 or greater or activate abilities',
    'spend this mana only to cast creature spells with mana value 5 or greater',
    'spend this mana only to cast creature spells with mana value 4 or greater or spells with {X} in their mana costs',
    'spend this mana only to cast spells with mana value 4 or greater or creature spells with {X} in their mana costs',
    'spend this mana only to cast artifact spells with mana value 4 or greater or artifact spells with {X} in their mana costs',
    'spend this mana only to cast spells with flying',
    'spend this mana only to cast spells with mana value 5 or greater and spells with {X} in their mana costs',
    'spend this mana only to cast spells with mana value 5 or greater or spells with {X} in their mana costs and draw a card',
    'spend this mana only to cast spells with mana value five or greater',
    'spend this mana only to cast spells with mana value 5 or greater or spells with {X} in their mana cost',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `spend this mana only to cast (creature )?spells with ${QUALITY}(?: or (creature )?spells with ${QUALITY})?(?![\\p{L}\\p{N}])`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'effect.spend-only-qualities';
    const m = r.value;
    // Groups: 1 = the first value, 2 = the second value (the second quality's), the {X} qualities have none.
    const text = m[0];
    const values = [...text.matchAll(/mana value ([1-9][0-9]*) or greater/giu)].map((v) =>
      Number(v[1]),
    );
    const xs = [...text.matchAll(/\{X\} in their mana costs/giu)].length;
    // Two qualities must differ in kind: "mana value 5 or greater or ... mana value 7 or greater" says one twice.
    if (values.length > 1 || xs > 1) return fail(ctx, pos);
    // "creature spells" names the type in both places or in none: "creature spells ... or spells ..." would be two different restrictions joined.
    const creature = /^spend this mana only to cast creature /iu.test(text);
    const second = /\bor (creature )?spells with /iu.exec(text);
    if (creature !== (second === null ? creature : second[1] !== undefined)) return fail(ctx, pos);
    // A single quality said of "creature spells" alone is still read the old way: refused (the noun rules read "creature spells with ...").
    if (creature && second === null) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const atLeast = values[0];
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'spendOnly',
          {
            ...(atLeast === undefined
              ? {}
              : { manaValueAtLeast: { kind: 'number' as const, value: atLeast, span } }),
            ...(xs === 0 ? {} : { hasX: flag(id, span) }),
            ...(creature ? { creature: flag(id, span) } : {}),
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.spend-only-from-graveyard`: "Spend this mana only to cast a spell from your graveyard." (issue 102, Lord of the Forsaken; CR 106.6, 601.2a): the mana can pay for a
 * spell cast from its controller's graveyard. It says something about the mana ability before it; the lowering gives the engine its `spendOnly.fromGraveyard`. Not read: a
 * spell type or quality ("a creature spell from your graveyard"), another zone, another player's graveyard, "spells" in the plural, an ability.
 */
export const EFFECT_SPEND_ONLY_FROM_GRAVEYARD = defineRule<Clauses>({
  id: 'effect.spend-only-from-graveyard',
  family: 'effect',
  leading: ['spend'],
  cites: ['CR 106.6 (Mana)', 'CR 601.2a (Casting Spells)', 'CR 605.1a (Mana Abilities)'],
  examples: [
    'spend this mana only to cast a spell from your graveyard',
    'spend this mana only to cast spells from your graveyard',
  ],
  rejects: [
    'spend this mana only to cast a creature spell from your graveyard',
    'spend this mana only to cast a spell from your hand',
    "spend this mana only to cast a spell from an opponent's graveyard",
    'spend this mana only to cast spells from your hand',
    'spend this mana only to cast spells from your graveyard and draw a card',
    'spend this mana only to cast a spell from your graveyard and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /spend this mana only to cast (?:a spell|spells) from your graveyard(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'effect.spend-only-from-graveyard';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(id, 'spendOnly', { fromGraveyard: flag(id, span) }, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.spend-only-chosen-or-legendary`: "Spend this mana only to cast a creature spell of the chosen type or a legendary creature spell." (The Ringhart Crest; CR 106.6, 205.4,
 * 607.2d): the creature spells of the type the permanent chose as it entered, and the legendary ones. It says something about the mana ability before it; the lowering gives the
 * engine its `spendOnly` with `chosenType` and `orLegendary`. Not read: another card type, "spells" in the plural, a legendary spell that is not a creature spell, an ability, a
 * trailing word.
 */
export const EFFECT_SPEND_ONLY_CHOSEN_OR_LEGENDARY = defineRule<Clauses>({
  id: 'effect.spend-only-chosen-or-legendary',
  family: 'effect',
  leading: ['spend'],
  cites: [
    'CR 106.6 (Mana)',
    'CR 205.4 (Supertypes)',
    'CR 607.2d (Linked Abilities)',
    'CR 605.1a (Mana Abilities)',
  ],
  examples: [
    'spend this mana only to cast a creature spell of the chosen type or a legendary creature spell',
  ],
  rejects: [
    'spend this mana only to cast a creature spell of the chosen type or a legendary spell',
    'spend this mana only to cast a creature spell of the chosen type or legendary creature spells',
    'spend this mana only to cast creature spells of the chosen type or a legendary creature spell',
    'spend this mana only to cast an artifact spell of the chosen type or a legendary creature spell',
    'spend this mana only to cast a creature spell of the chosen type or a legendary artifact spell',
    'spend this mana only to cast a creature spell of the chosen type or activate an ability',
    'spend this mana only to cast a creature spell of the chosen type or a legendary creature spell and draw a card',
    'spend this mana only to cast a creature spell of the chosen type',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /spend this mana only to cast a creature spell of the chosen type or a legendary creature spell(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'effect.spend-only-chosen-or-legendary';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(id, 'spendOnly', { chosenOrLegendary: flag(id, span) }, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.spend-only-not-owned`: "Spend this mana only to cast spells you don't own." (Thieving Varmint; CR 106.6, 108.3): the mana can pay for a spell whose owner is another
 * player than the one casting it. It says something about the mana ability before it; the lowering gives the engine its `spendOnly.notOwned`. Not read: a spell type or quality, "a
 * spell" in the singular, "you own", another player's name, an ability, a trailing word.
 */
export const EFFECT_SPEND_ONLY_NOT_OWNED = defineRule<Clauses>({
  id: 'effect.spend-only-not-owned',
  family: 'effect',
  leading: ['spend'],
  cites: ['CR 106.6 (Mana)', 'CR 108.3 (Owner)', 'CR 605.1a (Mana Abilities)'],
  examples: [
    "spend this mana only to cast spells you don't own",
    'spend this mana only to cast spells you don’t own',
  ],
  rejects: [
    "spend this mana only to cast a spell you don't own",
    "spend this mana only to cast creature spells you don't own",
    'spend this mana only to cast spells you own',
    "spend this mana only to cast spells your opponents don't own",
    "spend this mana only to cast spells you don't own and draw a card",
    "spend this mana only to activate abilities you don't own",
  ],
  parse: (ctx, pos) => {
    const r = pattern(/spend this mana only to cast spells you don['’]t own(?![\p{L}\p{N}'’])/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const id = 'effect.spend-only-not-owned';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(id, 'spendOnly', { notOwned: flag(id, span) }, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.spend-only-colorless`: "Spend this mana only to cast colorless spells." (Shrine of the Forsaken Gods; CR 106.6, 105.2c): the mana can pay for a spell that has no color. It says
 * something about the mana ability before it; the lowering gives the engine its `spendOnly.colorless`. Not read: a spell type or quality ("colorless creature spells"), "a colorless
 * spell" (one spell), another way of naming the spells, an ability.
 */
export const EFFECT_SPEND_ONLY_COLORLESS = defineRule<Clauses>({
  id: 'effect.spend-only-colorless',
  family: 'effect',
  leading: ['spend'],
  cites: ['CR 106.6 (Mana)', 'CR 105.2c (Colors)', 'CR 605.1a (Mana Abilities)'],
  examples: ['spend this mana only to cast colorless spells'],
  rejects: [
    'spend this mana only to cast colorless creature spells',
    'spend this mana only to cast a colorless spell',
    'spend this mana only to cast colored spells',
    'spend this mana only to cast colorless spells and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/spend this mana only to cast colorless spells(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    const id = 'effect.spend-only-colorless';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(id, 'spendOnly', { colorless: flag(id, span) }, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.spend-only-commander`: "Spend this mana only to cast your commander." (Queen's Diamond; CR 106.6, 903.3, 903.8): the mana can pay for a spell that is a commander of the
 * player casting it, from the command zone or from another zone. It says something about the mana ability before it; the lowering gives the engine its `spendOnly.commander`. Not
 * read: another player's commander, "commanders", "a commander spell", an ability, a trailing word.
 */
export const EFFECT_SPEND_ONLY_COMMANDER = defineRule<Clauses>({
  id: 'effect.spend-only-commander',
  family: 'effect',
  leading: ['spend'],
  cites: [
    'CR 106.6 (Mana)',
    'CR 903.3 (Commander)',
    'CR 903.8 (Casting Commanders)',
    'CR 605.1a (Mana Abilities)',
  ],
  examples: ['spend this mana only to cast your commander'],
  rejects: [
    'spend this mana only to cast a commander',
    'spend this mana only to cast your commanders',
    "spend this mana only to cast an opponent's commander",
    'spend this mana only to cast your commander spell',
    'spend this mana only to activate abilities of your commander',
    'spend this mana only to cast your commander and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/spend this mana only to cast your commander(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    const id = 'effect.spend-only-commander';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(id, 'spendOnly', { commander: flag(id, span) }, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.spend-only-legendary`: "Spend this mana only to cast a legendary spell." (Plaza of Heroes; CR 106.6, 205.4a): the mana can pay for a spell that is legendary as it is cast, of
 * any card type. It says something about the mana ability before it; the lowering gives the engine its `spendOnly.legendary`. Not read: a card type or quality besides "legendary"
 * ("a legendary creature spell"), an ability, a trailing word.
 */
export const EFFECT_SPEND_ONLY_LEGENDARY = defineRule<Clauses>({
  id: 'effect.spend-only-legendary',
  family: 'effect',
  leading: ['spend'],
  cites: ['CR 106.6 (Mana)', 'CR 205.4a (Supertypes)', 'CR 605.1a (Mana Abilities)'],
  examples: [
    'spend this mana only to cast a legendary spell',
    'spend this mana only to cast legendary spells',
  ],
  rejects: [
    'spend this mana only to cast a legendary creature spell',
    'spend this mana only to cast legendary creature spells',
    'spend this mana only to cast a legendary spell or activate an ability',
    'spend this mana only to cast a legendary spell and draw a card',
    'spend this mana only to cast a nonlegendary spell',
    'spend this mana only to cast an legendary spell',
    'spend this mana only to cast a spell',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /spend this mana only to cast (?:a legendary spell|legendary spells)(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'effect.spend-only-legendary';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(id, 'spendOnly', { legendary: flag(id, span) }, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.spend-only-uncounterable`: "Spend this mana only to cast a legendary spell, and that spell can't be countered." (Delighted Halfling) and "Spend this mana only to cast a
 * creature spell of the chosen type, and that spell can't be countered." (Cavern of Souls; CR 106.6, 205.4a, 607.2d, 101.2, 701.6a): the restriction of the mana and a rider, which says
 * that the spell the mana is spent on can't be countered. Two clauses about the mana ability before them: the lowering gives the engine its `spendOnly` and its `spentRider` of
 * `uncounterable`. Not read: another kind of spell, "spells" in the plural, an ability, "that spell" left out or changed, the rider alone, a trailing word.
 */
export const EFFECT_SPEND_ONLY_UNCOUNTERABLE = defineRule<Clauses>({
  id: 'effect.spend-only-uncounterable',
  family: 'effect',
  leading: ['spend'],
  cites: [
    'CR 106.6 (Mana)',
    'CR 205.4a (Supertypes)',
    'CR 607.2d (Linked Abilities)',
    'CR 101.2 (Golden Rules)',
    'CR 701.6a (Counter)',
    'CR 605.1a (Mana Abilities)',
  ],
  examples: [
    "spend this mana only to cast a legendary spell, and that spell can't be countered",
    "spend this mana only to cast a creature spell of the chosen type, and that spell can't be countered",
  ],
  rejects: [
    "spend this mana only to cast a legendary creature spell, and that spell can't be countered",
    "spend this mana only to cast legendary spells, and that spell can't be countered",
    "spend this mana only to cast a creature spell, and that spell can't be countered",
    "spend this mana only to cast a creature spell of the chosen type, and that creature can't be countered",
    "spend this mana only to cast a legendary spell and that spell can't be countered",
    "spend this mana only to cast a legendary spell, and that spell can't be countered and draw a card",
    "spend this mana only to cast a creature spell of the chosen type or activate an ability, and that spell can't be countered",
    'spend this mana only to cast a legendary spell, and that spell can be countered',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.spend-only-uncounterable';
    const head = pattern(/spend this mana only to cast a /iu)(ctx, pos);
    if (!head.ok) return head;
    const legendary = pattern(/legendary spell(?![\p{L}\p{N}])/iu)(ctx, head.pos);
    let end = head.pos;
    let restriction: ReturnType<typeof makeClause>;
    if (legendary.ok) {
      end = legendary.pos;
      const span = { start: pos, end };
      restriction = makeClause(id, 'spendOnly', { legendary: flag(id, span) }, span);
    } else {
      const phrase = spanned(spellPhrase(false))(ctx, head.pos);
      if (!phrase.ok) return fail(ctx, pos);
      const filter = phrase.value.value;
      // Only "a creature spell of the chosen type" (the creature type the permanent chose as it entered).
      if (
        filter.chosen !== 'type' ||
        filter.types?.length !== 1 ||
        filter.types[0] !== 'creature'
      ) {
        return fail(ctx, pos);
      }
      end = phrase.pos;
      const noun: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter,
        upTo: false,
        plural: true,
        other: false,
        span: phrase.value.span,
        rule: id,
      };
      restriction = makeClause(id, 'spendOnly', { spells: noun }, { start: pos, end });
    }
    const tail = pattern(/, and that spell can['\u2019]t be countered(?![\p{L}\p{N}])/iu)(ctx, end);
    if (!tail.ok) return fail(ctx, pos);
    const span = { start: pos, end: tail.pos };
    return {
      ok: true,
      value: [restriction, makeClause(id, 'spentRider', { uncounterable: flag(id, span) }, span)],
      pos: tail.pos,
    };
  },
});

/**
 * `effect.spend-only-foretell`: "Spend this mana only to foretell cards or cast spells that have foretell." (Niko Defies Destiny; CR 106.6, 116.2h, 702.143a): the mana pays the foretell
 * special action or a spell with foretell. It says something about the mana before it; the lowering gives the engine its `spendOnly.foretell`. Not read: foretelling alone, casting
 * alone, "foretold" spells, another order of the two halves, more words after it.
 */
export const EFFECT_SPEND_ONLY_FORETELL = defineRule<Clauses>({
  id: 'effect.spend-only-foretell',
  family: 'effect',
  leading: ['spend'],
  cites: [
    'CR 106.6 (Mana)',
    'CR 116.2h (Special Actions)',
    'CR 702.143a (Foretell)',
    'CR 605.1a (Mana Abilities)',
  ],
  examples: ['spend this mana only to foretell cards or cast spells that have foretell'],
  rejects: [
    'spend this mana only to foretell cards',
    'spend this mana only to cast spells that have foretell',
    'spend this mana only to cast spells that have foretell or foretell cards',
    'spend this mana only to foretell cards or cast foretold spells',
    'spend this mana only to foretell cards or cast spells that have foretell and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /spend this mana only to foretell cards or cast spells that have foretell(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'effect.spend-only-foretell';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(id, 'spendOnly', { foretell: flag(id, span) }, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.spend-only-noncreature`: "Spend this mana only to cast a noncreature spell." (Chandra, Chill of Compliance; CR 106.6, 205.2a): the mana can pay for a spell that has no
 * creature card type as it is cast, never for an ability. It says something about the mana added before it; the lowering gives the engine its `spendOnly.notTypes` of creature.
 * Not read: another card type ("a nonland spell"), "spells" in the plural, an ability, a trailing word.
 */
export const EFFECT_SPEND_ONLY_NONCREATURE = defineRule<Clauses>({
  id: 'effect.spend-only-noncreature',
  family: 'effect',
  leading: ['spend'],
  cites: ['CR 106.6 (Mana)', 'CR 205.2a (Card Types)', 'CR 605.1a (Mana Abilities)'],
  examples: [
    'spend this mana only to cast a noncreature spell',
    'spend this mana only to cast noncreature spells',
  ],
  rejects: [
    'spend this mana only to cast a nonland spell',
    'spend this mana only to cast a noncreature spell or activate an ability',
    'spend this mana only to cast a noncreature spell and draw a card',
    'spend this mana only to cast a noncreature artifact spell',
    'spend this mana only to cast a creature spell',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/spend this mana only to cast (?:a noncreature spell|noncreature spells)(?![\p{L}\p{N}])/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const id = 'effect.spend-only-noncreature';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(id, 'spendOnly', { noncreature: flag(id, span) }, span)],
      pos: r.pos,
    };
  },
});

export const SPEND_QUALITIES_EFFECT_RULES = [
  EFFECT_SPEND_ONLY_QUALITIES,
  EFFECT_SPEND_ONLY_UNCOUNTERABLE,
  EFFECT_SPEND_ONLY_FROM_GRAVEYARD,
  EFFECT_SPEND_ONLY_CHOSEN_OR_LEGENDARY,
  EFFECT_SPEND_ONLY_NOT_OWNED,
  EFFECT_SPEND_ONLY_COLORLESS,
  EFFECT_SPEND_ONLY_COMMANDER,
  EFFECT_SPEND_ONLY_LEGENDARY,
  EFFECT_SPEND_ONLY_FORETELL,
  EFFECT_SPEND_ONLY_NONCREATURE,
].map(quietly);
