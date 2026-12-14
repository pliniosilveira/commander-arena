/**
 * Static rules of the permanents that give the cards of their controller's hand or graveyard a keyword whose cost is made from the card's mana cost:
 * "Each enchantment card in your hand has miracle. Its miracle cost is equal to its mana cost reduced by {4}." (CR 702.94a) and "Each enchantment card in your graveyard has escape. The
 * escape cost is equal to the card's mana cost plus exile three other cards from your graveyard." (CR 702.138a).
 */
import { fail, literal, type Parser, pattern, sequence } from '../../combinators';
import type { IrFilter, IrNoun, IrStatic } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { BOUNDARY, CARD_TYPES, PERMANENT_CARD_TYPES, typeChoice } from '../noun/phrases';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule } from '../registry';

const RULE = 'static.cards-have-keyword-from-mana-cost';

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

/**
 * "enchantment card(s)": the card types of the cards a keyword is given to, one type or several joined by "or" or "and" (the cards that are any of them), as the noun of the statement. The
 * filter names the cards by what they are: no zone and no controller (the words "in your hand" or "in your graveyard" are read by the caller). `raw` is the text read.
 */
const GRANTED_CARDS: Parser<IrNoun> = (ctx, pos) => {
  // Underworld Breach (CR 205.2a, 702.138a): "nonland card", every card that is not a land card; the filter leaves land out.
  const nonland = pattern(new RegExp(`nonland cards?${BOUNDARY}`, 'iu'))(ctx, pos);
  if (nonland.ok) {
    const raw = ctx.text.slice(pos, nonland.pos);
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'each',
        filter: { notTypes: ['land'], card: true, raw },
        upTo: false,
        plural: true,
        other: false,
        span: { start: pos, end: nonland.pos },
        rule: RULE,
      },
      pos: nonland.pos,
    };
  }
  const one = pattern(new RegExp(`(${CARD_TYPES}) cards?${BOUNDARY}`, 'iu'))(ctx, pos);
  const several = (join: 'or' | 'and') =>
    sequence(typeChoice(CARD_TYPES, false, join), pattern(new RegExp(` cards?${BOUNDARY}`, 'iu')));
  let list: readonly string[];
  let end: number;
  if (one.ok) {
    list = [(one.value[1] ?? '').toLowerCase()];
    end = one.pos;
  } else {
    const r = [several('or')(ctx, pos), several('and')(ctx, pos)].find((x) => x.ok);
    if (r === undefined || !r.ok) return fail(ctx, pos);
    list = r.value[0];
    end = r.pos;
  }
  const raw = ctx.text.slice(pos, end);
  const filter: IrFilter =
    list.length === 1
      ? { types: [...list], card: true, raw }
      : { anyOf: list.map((t): IrFilter => ({ types: [t], raw: t })), card: true, raw };
  return {
    ok: true,
    value: {
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end },
      rule: RULE,
    },
    pos: end,
  };
};

/** "its mana cost" or "the card's mana cost": the cost the keyword's is equal to. */
const OWN_MANA_COST = /(?:its|the card['’]s) mana cost/iu;

const miracleTail = pattern(
  new RegExp(
    ` in your hand has miracle\\. its miracle cost is equal to ${OWN_MANA_COST.source}(?: reduced by \\{(\\d+)\\})?\\.`,
    'iu',
  ),
);

const escapeTail = pattern(
  new RegExp(
    ` in your graveyard has escape\\. the escape cost is equal to ${OWN_MANA_COST.source} plus exile (\\d+|${Object.keys(NUMBER_WORDS).join('|')}) other cards? from your graveyard\\.`,
    'iu',
  ),
);

/**
 * `static.cards-have-keyword-from-mana-cost`: "Each <types> card in your hand has miracle. Its miracle cost is equal to its mana cost [reduced by {N}]." and "Each <types> card in your
 * graveyard has escape. The escape cost is equal to the card's mana cost plus exile N other cards from your graveyard." The cards of that kind in the hand (miracle, CR 702.94a) or the
 * graveyard (escape, CR 702.138a) of the controller of the permanent have the keyword, with the cost made from the card's own mana cost (CR 118.9: an alternative cost; CR 118.7a: a
 * reduction of generic mana takes only generic mana), for as long as the permanent is on the battlefield (CR 604.3, 613.1f). The two sentences are one statement: the second says the cost
 * of what the first gives. The engine's `grantKeywordFromManaCost`. Not read: another zone for the keyword, another cost, a reduction of coloured mana, another keyword, the first sentence
 * alone, cards of another player.
 */
export const STATIC_CARDS_HAVE_KEYWORD_FROM_MANA_COST = defineRule<IrStatic>({
  id: RULE,
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 702.94a (Miracle)',
    'CR 702.138a (Escape)',
    'CR 118.9 (Alternative Costs)',
    'CR 118.7a (Costs)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.3 (Handling Static Abilities)',
  ],
  examples: [
    'Each enchantment card in your hand has miracle. Its miracle cost is equal to its mana cost reduced by {4}.',
    'Each enchantment card in your hand has miracle. Its miracle cost is equal to its mana cost reduced by {2}.',
    'Each creature card in your hand has miracle. Its miracle cost is equal to its mana cost.',
    "Each enchantment card in your graveyard has escape. The escape cost is equal to the card's mana cost plus exile three other cards from your graveyard.",
    'Each enchantment card in your graveyard has escape. The escape cost is equal to the card’s mana cost plus exile three other cards from your graveyard.',
    'Each artifact or creature card in your graveyard has escape. The escape cost is equal to its mana cost plus exile two other cards from your graveyard.',
    // Underworld Breach (CR 702.138a): every card of the graveyard that is not a land card.
    "Each nonland card in your graveyard has escape. The escape cost is equal to the card's mana cost plus exile three other cards from your graveyard.",
  ],
  rejects: [
    'Each noncreature card in your graveyard has escape. The escape cost is equal to its mana cost plus exile three other cards from your graveyard.',
    'Each nonland, nonartifact card in your graveyard has escape. The escape cost is equal to its mana cost plus exile three other cards from your graveyard.',
    'Each enchantment card in your hand has miracle.',
    'Each enchantment card in your hand has miracle. Its miracle cost is equal to its mana cost reduced by {4}',
    'Each enchantment card in your hand has miracle. Its miracle cost is equal to its mana cost reduced by {W}.',
    'Each enchantment card in your hand has miracle. Its miracle cost is equal to {2}.',
    'Each enchantment card in your graveyard has miracle. Its miracle cost is equal to its mana cost reduced by {4}.',
    'Each enchantment card in your hand has escape. The escape cost is equal to its mana cost plus exile three other cards from your graveyard.',
    'Each enchantment card in your graveyard has escape.',
    "Each enchantment card in your graveyard has escape. The escape cost is equal to the card's mana cost.",
    "Each enchantment card in your graveyard has escape. The escape cost is equal to the card's mana cost plus exile three other cards from a graveyard.",
    "Each enchantment card in your graveyard has escape. The escape cost is equal to the card's mana cost plus {2}.",
    "Each enchantment card in an opponent's graveyard has escape. The escape cost is equal to the card's mana cost plus exile three other cards from your graveyard.",
    'Each enchantment card in your graveyard has escape until end of turn. The escape cost is equal to its mana cost plus exile three other cards from your graveyard.',
    'Each enchantment card in your hand has miracle and flying. Its miracle cost is equal to its mana cost reduced by {4}.',
  ],
  parse: (ctx, pos) => {
    // The words up to the keyword decide whether this is the statement at all: their failure leaves no trace in the diagnostics.
    const lead = literal('each ')(ctx, pos);
    if (!lead.ok) return lead;
    const cards = GRANTED_CARDS(ctx, lead.pos);
    if (!cards.ok) return cards;
    const miracle = miracleTail(ctx, cards.pos);
    const escapeRead = miracle.ok ? null : escapeTail(ctx, cards.pos);
    let end: number;
    let grant: Extract<IrStatic['effects'][number], { kind: 'manaCostKeywordGrant' }>;
    if (miracle.ok) {
      end = miracle.pos;
      grant = {
        kind: 'manaCostKeywordGrant',
        cards: cards.value,
        keyword: 'miracle',
        reduce: Number(miracle.value[1] ?? 0),
        exile: 0,
      };
    } else if (escapeRead?.ok) {
      const word = (escapeRead.value[1] ?? '').toLowerCase();
      const count = NUMBER_WORDS[word] ?? Number(word);
      if (!Number.isSafeInteger(count)) return fail(ctx, pos);
      end = escapeRead.pos;
      grant = {
        kind: 'manaCostKeywordGrant',
        cards: cards.value,
        keyword: 'escape',
        reduce: 0,
        exile: count,
      };
    } else {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: {
          kind: 'noun',
          det: 'you',
          filter: { raw: 'You' },
          upTo: false,
          plural: false,
          other: false,
          span: { start: pos, end: pos + 4 },
          rule: RULE,
        },
        effects: [grant],
        span: { start: pos, end },
        rule: RULE,
      },
      pos: end,
    };
  },
});

/**
 * `static.subtype-cards-have-retrace`: "Merfolk and Druid cards in your graveyard have retrace." The cards of the controller's graveyard of one creature type or of two joined by "and"
 * (the cards that are either, CR 205.3m) have retrace (CR 702.81a), for as long as the permanent is on the battlefield (CR 604.3, 613.1f): cast for the card's mana cost and a discarded
 * land card. The engine's `grantKeywordFromManaCost` of `retrace`. Not read: another zone, another keyword, a word that is no creature type, the same type
 * twice, three types, "each", cards of another player, "until end of turn".
 */
export const STATIC_SUBTYPE_CARDS_HAVE_RETRACE = defineRule<IrStatic>({
  id: 'static.subtype-cards-have-retrace',
  family: 'static',
  leading: [],
  cites: [
    'CR 702.81a (Retrace)',
    'CR 205.3m (Subtypes)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.3 (Handling Static Abilities)',
  ],
  examples: [
    'Merfolk and Druid cards in your graveyard have retrace.',
    'Elves and Wolves cards in your graveyard have retrace.',
  ],
  rejects: [
    'Merfolk and Druid cards in your graveyard have flashback.',
    'Merfolk and Druid cards in your graveyard have retrace',
    'Merfolk and Druid cards in your hand have retrace.',
    'Merfolk and Druid cards in a graveyard have retrace.',
    'Merfolk and Merfolk cards in your graveyard have retrace.',
    'Merfolk and Bananas cards in your graveyard have retrace.',
    'Merfolk, Druid, and Elves cards in your graveyard have retrace.',
    'Each Merfolk and Druid card in your graveyard has retrace.',
    'Merfolk and Druid cards in your graveyard have retrace until end of turn.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      SUBTYPE_WORD_NUMBERED,
      literal(' and '),
      SUBTYPE_WORD_NUMBERED,
      pattern(/ cards in your graveyard have retrace\.(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [first, , second] = r.value;
    const kinds = [first, second];
    // The types name the cards as adjectives ("Merfolk and Druid cards"), in either number.
    if (first.subtype === second.subtype || kinds.some((w) => !CREATURE_TYPES.has(w.subtype))) {
      return fail(ctx, pos);
    }
    const raw = ctx.text.slice(pos, r.pos);
    const filter: IrFilter = {
      anyOf: kinds.map((w): IrFilter => ({ subtypes: [w.subtype], raw: w.subtype })),
      card: true,
      raw,
    };
    const cards: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'static.subtype-cards-have-retrace',
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: {
          kind: 'noun',
          det: 'you',
          filter: { raw: 'You' },
          upTo: false,
          plural: false,
          other: false,
          span: { start: pos, end: pos + 4 },
          rule: 'static.subtype-cards-have-retrace',
        },
        effects: [{ kind: 'manaCostKeywordGrant', cards, keyword: 'retrace', reduce: 0, exile: 0 }],
        span: { start: pos, end: r.pos },
        rule: 'static.subtype-cards-have-retrace',
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.nonland-permanent-cards-have-retrace`: "Nonland permanent cards in your graveyard have retrace." (Six, said after "During your turn, "). The permanent cards of the controller's
 * graveyard that are no land card (CR 110.1, 205.2a) have retrace (CR 702.81a), for as long as the permanent is on the battlefield (CR 604.3, 613.1f). The engine's
 * `grantKeywordFromManaCost` of `retrace`. Not read: another zone, another keyword, "permanent cards" without "nonland", cards of another player, "until end of turn".
 */
export const STATIC_NONLAND_PERMANENT_CARDS_HAVE_RETRACE = defineRule<IrStatic>({
  id: 'static.nonland-permanent-cards-have-retrace',
  family: 'static',
  leading: [],
  cites: [
    'CR 702.81a (Retrace)',
    'CR 110.1 (Permanents)',
    'CR 205.2a (Card Types)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.3 (Handling Static Abilities)',
  ],
  examples: ['Nonland permanent cards in your graveyard have retrace.'],
  rejects: [
    'Nonland permanent cards in your graveyard have flashback.',
    'Nonland permanent cards in your graveyard have retrace',
    'Nonland permanent cards in your hand have retrace.',
    'Nonland permanent cards in a graveyard have retrace.',
    'Permanent cards in your graveyard have retrace.',
    'Nonland cards in your graveyard have retrace.',
    'Nonland permanent cards in your graveyard have retrace until end of turn.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/nonland permanent cards in your graveyard have retrace\.(?![\p{L}\p{N}])/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const raw = ctx.text.slice(pos, r.pos);
    // A permanent card is of one of the permanent types (CR 110.1); "nonland" also leaves out an artifact land (CR 205.2a).
    const filter: IrFilter = {
      anyOf: PERMANENT_CARD_TYPES.filter((t) => t !== 'land').map(
        (t): IrFilter => ({ types: [t], raw: t }),
      ),
      notTypes: ['land'],
      card: true,
      raw,
    };
    const rule = 'static.nonland-permanent-cards-have-retrace';
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: {
          kind: 'noun',
          det: 'you',
          filter: { raw: 'You' },
          upTo: false,
          plural: false,
          other: false,
          span: { start: pos, end: pos + 4 },
          rule,
        },
        effects: [
          {
            kind: 'manaCostKeywordGrant',
            cards: {
              kind: 'noun',
              det: 'each',
              filter,
              upTo: false,
              plural: true,
              other: false,
              span: { start: pos, end: r.pos },
              rule,
            },
            keyword: 'retrace',
            reduce: 0,
            exile: 0,
          },
        ],
        span: { start: pos, end: r.pos },
        rule,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.subtype-cards-have-madness`: "Each Vampire creature card you own that isn't on the battlefield has madness. The madness cost is equal to its mana cost." The creature cards of
 * one creature type that the controller owns, anywhere but on the battlefield, have madness (CR 702.35a), for as long as the permanent is on the battlefield (CR 604.3, 613.1f): the engine
 * reads it where madness matters, a card of the hand being discarded and a card in exile after it was. The cost is the card's mana cost (CR 118.9). The engine's
 * `grantKeywordFromManaCost` of `madness`. Not read: another type of card, a word that is no creature type, "an opponent owns", "you control", another zone, the first sentence alone, another
 * cost, "until end of turn".
 */
export const STATIC_SUBTYPE_CARDS_HAVE_MADNESS = defineRule<IrStatic>({
  id: 'static.subtype-cards-have-madness',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 702.35a (Madness)',
    'CR 205.3m (Subtypes)',
    'CR 118.9 (Alternative Costs)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.3 (Handling Static Abilities)',
  ],
  examples: [
    "Each Vampire creature card you own that isn't on the battlefield has madness. The madness cost is equal to its mana cost.",
    'Each Vampire creature card you own that isn’t on the battlefield has madness. The madness cost is equal to its mana cost.',
    "Each Zombie creature card you own that isn't on the battlefield has madness. The madness cost is equal to its mana cost.",
  ],
  rejects: [
    "Each Vampire creature card you own that isn't on the battlefield has madness.",
    "Each Vampire creature card you own that isn't on the battlefield has madness. The madness cost is equal to its mana cost",
    "Each Vampire creature card you own that isn't on the battlefield has madness. The madness cost is equal to {2}.",
    "Each Bananas creature card you own that isn't on the battlefield has madness. The madness cost is equal to its mana cost.",
    "Each Vampire creature card an opponent owns that isn't on the battlefield has madness. The madness cost is equal to its mana cost.",
    'Each Vampire creature card you own has madness. The madness cost is equal to its mana cost.',
    "Each Vampire card you own that isn't on the battlefield has madness. The madness cost is equal to its mana cost.",
    "Each Vampire creature card you own that isn't on the battlefield has madness until end of turn. The madness cost is equal to its mana cost.",
  ],
  parse: (ctx, pos) => {
    const lead = literal('each ')(ctx, pos);
    if (!lead.ok) return lead;
    const kind = SUBTYPE_WORD_NUMBERED(ctx, lead.pos);
    if (!kind.ok) return kind;
    if (kind.value.plural !== false || !CREATURE_TYPES.has(kind.value.subtype)) {
      return fail(ctx, pos);
    }
    const tail = pattern(
      new RegExp(
        ` creature card you own that isn['’]t on the battlefield has madness. the madness cost is equal to ${OWN_MANA_COST.source}.`,
        'iu',
      ),
    )(ctx, kind.pos);
    if (!tail.ok) return fail(ctx, pos);
    const raw = ctx.text.slice(pos, tail.pos);
    const cards: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { subtypes: [kind.value.subtype], types: ['creature'], card: true, raw },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: tail.pos },
      rule: 'static.subtype-cards-have-madness',
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: {
          kind: 'noun',
          det: 'you',
          filter: { raw: 'You' },
          upTo: false,
          plural: false,
          other: false,
          span: { start: pos, end: pos + 4 },
          rule: 'static.subtype-cards-have-madness',
        },
        effects: [{ kind: 'manaCostKeywordGrant', cards, keyword: 'madness', reduce: 0, exile: 0 }],
        span: { start: pos, end: tail.pos },
        rule: 'static.subtype-cards-have-madness',
      },
      pos: tail.pos,
    };
  },
});

const ENCORE_FROM_MANA_COST = 'static.graveyard-cards-have-encore-mana-cost';

/** The card types a graveyard group is named by, said one after the other as an adjective ("artifact creature"): the cards that are all of them. */
const TYPE_ADJECTIVES = new RegExp(
  `((?:(?:${PERMANENT_CARD_TYPES.join('|')}) )*(?:${PERMANENT_CARD_TYPES.join('|')})) cards? in your graveyard${BOUNDARY}`,
  'iu',
);

/**
 * `static.graveyard-cards-have-encore-mana-cost`: "Each artifact creature card in your graveyard has encore. Its encore cost is equal to its mana cost." (Wire Surgeons; CR 702.141a: Encore;
 * CR 118.9, 613.1f, 604.3). The cards of the graveyard of the controller of the permanent that are every type named have an Encore ability whose cost is the card's own mana cost, for as long as
 * the permanent is on the battlefield. The two sentences are one statement: the second says the cost of what the first gives. The engine's `grantEncoreToGraveyardCards` with the cost
 * `manaCost`. Not read: another zone, another keyword, another cost, a quality of the cards beyond their card types, the first sentence alone, cards of another player.
 */
export const STATIC_GRAVEYARD_CARDS_HAVE_ENCORE_MANA_COST = defineRule<IrStatic>({
  id: ENCORE_FROM_MANA_COST,
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 702.141a (Encore)',
    'CR 118.9 (Alternative Costs)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.3 (Handling Static Abilities)',
  ],
  examples: [
    'Each artifact creature card in your graveyard has encore. Its encore cost is equal to its mana cost.',
    "Each creature card in your graveyard has encore. The encore cost is equal to the card's mana cost.",
  ],
  rejects: [
    'Each artifact creature card in your graveyard has encore.',
    'Each artifact creature card in your graveyard has encore. Its encore cost is equal to its mana cost',
    'Each artifact creature card in your graveyard has encore. Its encore cost is equal to its mana value.',
    'Each artifact creature card in your graveyard has encore. Its encore cost is equal to {2}.',
    'Each artifact creature card in your hand has encore. Its encore cost is equal to its mana cost.',
    'Each artifact creature card in your graveyard has unearth. Its unearth cost is equal to its mana cost.',
    "Each artifact creature card in an opponent's graveyard has encore. Its encore cost is equal to its mana cost.",
    'Each artifact creature card in your graveyard has encore until end of turn. Its encore cost is equal to its mana cost.',
    'Each artifact creature card in your graveyard has encore and flying. Its encore cost is equal to its mana cost.',
  ],
  parse: (ctx, pos) => {
    const lead = literal('each ')(ctx, pos);
    if (!lead.ok) return lead;
    const cards = pattern(TYPE_ADJECTIVES)(ctx, lead.pos);
    if (!cards.ok) return cards;
    const tail = pattern(
      new RegExp(
        ` has encore\\. (?:its|the) encore cost is equal to ${OWN_MANA_COST.source}\\.`,
        'iu',
      ),
    )(ctx, cards.pos);
    if (!tail.ok) return tail;
    const types = (cards.value[1] ?? '').toLowerCase().split(' ');
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { types, card: true, raw: ctx.text.slice(lead.pos, cards.pos) },
      upTo: false,
      plural: true,
      other: false,
      span: { start: lead.pos, end: cards.pos },
      rule: ENCORE_FROM_MANA_COST,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: {
          kind: 'noun',
          det: 'you',
          filter: { raw: 'You' },
          upTo: false,
          plural: false,
          other: false,
          span: { start: pos, end: pos + 4 },
          rule: ENCORE_FROM_MANA_COST,
        },
        effects: [{ kind: 'graveyardEncore', cards: noun, cost: 'manaCost' }],
        span: { start: pos, end: tail.pos },
        rule: ENCORE_FROM_MANA_COST,
      },
      pos: tail.pos,
    };
  },
});

const SCAVENGE_FROM_MANA_COST = 'static.graveyard-cards-have-scavenge-mana-cost';

/**
 * `static.graveyard-cards-have-scavenge-mana-cost`: "Each creature card in your graveyard has scavenge. The scavenge cost is equal to its mana cost." (Young Deathclaws; CR 702.97a: Scavenge,
 * CR 702.1a: the example of this very wording, CR 118.9, 613.1f, 604.3). The cards of the graveyard of the controller of the permanent that are every type named have a Scavenge ability whose
 * cost is the card's own mana cost, for as long as the permanent is on the battlefield. The two sentences are one statement: the second says the cost of what the first gives. The engine's
 * `grantScavengeToGraveyardCards`. Not read: another zone, another keyword, another cost, a quality of the cards beyond their card types, the first sentence alone, cards of another player.
 */
export const STATIC_GRAVEYARD_CARDS_HAVE_SCAVENGE_MANA_COST = defineRule<IrStatic>({
  id: SCAVENGE_FROM_MANA_COST,
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 702.97a (Scavenge)',
    'CR 702.1a (General)',
    'CR 118.9 (Alternative Costs)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.3 (Handling Static Abilities)',
  ],
  examples: [
    'Each creature card in your graveyard has scavenge. The scavenge cost is equal to its mana cost.',
    "Each artifact creature card in your graveyard has scavenge. The scavenge cost is equal to the card's mana cost.",
    'Each creature card in your graveyard has scavenge. Its scavenge cost is equal to its mana cost.',
  ],
  rejects: [
    'Each creature card in your graveyard has scavenge.',
    'Each creature card in your graveyard has scavenge. The scavenge cost is equal to its mana cost',
    'Each creature card in your graveyard has scavenge. The scavenge cost is equal to its mana value.',
    'Each creature card in your graveyard has scavenge. The scavenge cost is equal to {2}.',
    'Each creature card in your hand has scavenge. The scavenge cost is equal to its mana cost.',
    "Each creature card in an opponent's graveyard has scavenge. The scavenge cost is equal to its mana cost.",
    'Each creature card in your graveyard has encore. The scavenge cost is equal to its mana cost.',
    'Each creature card in your graveyard has scavenge. The encore cost is equal to its mana cost.',
    'Each creature card in your graveyard has scavenge until end of turn. The scavenge cost is equal to its mana cost.',
    'Each creature card in your graveyard has scavenge and flying. The scavenge cost is equal to its mana cost.',
  ],
  parse: (ctx, pos) => {
    const lead = literal('each ')(ctx, pos);
    if (!lead.ok) return lead;
    const cards = pattern(TYPE_ADJECTIVES)(ctx, lead.pos);
    if (!cards.ok) return cards;
    const tail = pattern(
      new RegExp(
        ` has scavenge\\. (?:its|the) scavenge cost is equal to ${OWN_MANA_COST.source}\\.`,
        'iu',
      ),
    )(ctx, cards.pos);
    if (!tail.ok) return tail;
    const types = (cards.value[1] ?? '').toLowerCase().split(' ');
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { types, card: true, raw: ctx.text.slice(lead.pos, cards.pos) },
      upTo: false,
      plural: true,
      other: false,
      span: { start: lead.pos, end: cards.pos },
      rule: SCAVENGE_FROM_MANA_COST,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: {
          kind: 'noun',
          det: 'you',
          filter: { raw: 'You' },
          upTo: false,
          plural: false,
          other: false,
          span: { start: pos, end: pos + 4 },
          rule: SCAVENGE_FROM_MANA_COST,
        },
        effects: [{ kind: 'graveyardScavenge', cards: noun }],
        span: { start: pos, end: tail.pos },
        rule: SCAVENGE_FROM_MANA_COST,
      },
      pos: tail.pos,
    };
  },
});

const MIRACLE_OWN_COST = 'static.nonland-cards-in-hand-have-miracle-cost';

/**
 * `static.nonland-cards-in-hand-have-miracle-cost`: "Nonland cards in your hand have miracle {0}." (Molecule Man; CR 702.94a: Miracle, 118.9, 613.1f, 604.3). The cards of the hand of the
 * controller of the permanent that are not lands (or are of the card types named) have a miracle cost of their own, plain mana, for as long as the permanent is on the battlefield:
 * the first card drawn in a turn may be revealed and cast for it as the reveal's trigger resolves. The engine's `grantKeywordFromManaCost` of `miracle` with a `cost`. Not read: another
 * zone, another keyword, a cost with {X}, a hybrid or Phyrexian symbol or text instead of mana, "each", cards of another player, "until end of turn".
 */
export const STATIC_NONLAND_CARDS_HAVE_MIRACLE_COST = defineRule<IrStatic>({
  id: MIRACLE_OWN_COST,
  family: 'static',
  leading: ['nonland'],
  cites: [
    'CR 702.94a (Miracle)',
    'CR 118.9 (Alternative Costs)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.3 (Handling Static Abilities)',
  ],
  examples: [
    'Nonland cards in your hand have miracle {0}.',
    'Nonland cards in your hand have miracle {1}{W}.',
    'Nonland cards in your hand have miracle {2}.',
  ],
  rejects: [
    'Nonland cards in your hand have miracle {0}',
    'Nonland cards in your hand have miracle.',
    'Nonland cards in your hand have miracle {X}.',
    'Nonland cards in your hand have miracle {W/U}.',
    'Nonland cards in your hand have miracle {B/P}.',
    'Nonland cards in your graveyard have miracle {0}.',
    "Nonland cards in an opponent's hand have miracle {0}.",
    'Each nonland card in your hand has miracle {0}.',
    'Nonland cards in your hand have madness {0}.',
    'Nonland cards in your hand have miracle {0} until end of turn.',
    'Nonland cards in your hand have miracle {0} and flying.',
  ],
  parse: (ctx, pos) => {
    const lead = pattern(/nonland cards in your hand have miracle /iu)(ctx, pos);
    if (!lead.ok) return lead;
    const symbols = pattern(/((?:\{(?:\d+|[WUBRGC])\})+)\.(?![\p{L}\p{N}])/iu)(ctx, lead.pos);
    if (!symbols.ok) return symbols;
    const cost = [...(symbols.value[1] ?? '').matchAll(/\{([^}]+)\}/gu)].map((m) =>
      (m[1] ?? '').toUpperCase(),
    );
    // CR 118.9: several generic symbols would be one amount; the cost is read as the mana symbols the card prints.
    const wordsEnd = lead.pos - ' have miracle '.length;
    const cards: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { notTypes: ['land'], card: true, raw: ctx.text.slice(pos, wordsEnd) },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: wordsEnd },
      rule: MIRACLE_OWN_COST,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: {
          kind: 'noun',
          det: 'you',
          filter: { raw: 'You' },
          upTo: false,
          plural: false,
          other: false,
          span: { start: pos, end: pos + 4 },
          rule: MIRACLE_OWN_COST,
        },
        effects: [
          {
            kind: 'manaCostKeywordGrant',
            cards,
            keyword: 'miracle',
            reduce: 0,
            exile: 0,
            cost,
          },
        ],
        span: { start: pos, end: symbols.pos },
        rule: MIRACLE_OWN_COST,
      },
      pos: symbols.pos,
    };
  },
});

export const MANA_COST_KEYWORD_GRANT_STATIC_RULES = [
  STATIC_CARDS_HAVE_KEYWORD_FROM_MANA_COST,
  STATIC_SUBTYPE_CARDS_HAVE_RETRACE,
  STATIC_NONLAND_PERMANENT_CARDS_HAVE_RETRACE,
  STATIC_SUBTYPE_CARDS_HAVE_MADNESS,
  STATIC_GRAVEYARD_CARDS_HAVE_ENCORE_MANA_COST,
  STATIC_GRAVEYARD_CARDS_HAVE_SCAVENGE_MANA_COST,
  STATIC_NONLAND_CARDS_HAVE_MIRACLE_COST,
];
