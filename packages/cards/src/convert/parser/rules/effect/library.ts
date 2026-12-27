/**
 * The effects that look at or rearrange your own library: scry, surveil, "look at the top N cards of
 * your library, then put them back in any order" and "put N cards from your hand on top of your
 * library" (stage P10; the engine runs them, D-091 and D-093). They are always about the
 * controller: another player's scry has no engine node, so "target player scries 2" and "each
 * player scries 1" are not read. "You may scry 1" is read only where a triggered ability's
 * "you may" is (`TRIGGER_SENTENCE`), as for every other verb.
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
import type { IrAmount, IrArg, IrFilter, IrNoun } from '../../ir/types';
import { countAmount } from '../amount/count';
import { readCreatureType } from '../noun/creature-types';
import {
  CARD_TYPES,
  CHOSEN_SUFFIX,
  comparisonSuffix,
  PERMANENT_CARD_TYPES,
  SUBTYPE_WORD,
  typeChoice,
  typeWords,
  withComparison,
} from '../noun/phrases';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

/** A number of cards: digits or a word from one to ten ("look at the top N cards" and "put N cards from your hand" read numbers only). */
const NUMBER = family<IrArg>('amount', { only: ['amount.number'] });

/** The count of a scry or a surveil: a number, or X (stage P16, D-103: the X of the spell or ability). */
const NUMBER_OR_X = family<IrArg>('amount', { only: ['amount.number', 'amount.x'] });

/** The value of an amount node that is a number (NaN for any other amount). */
function numberOf(amount: IrArg): number {
  return amount.kind === 'number' ? amount.value : Number.NaN;
}

/** X alone, the X of the spell or ability (CR 107.3): "look at the top X cards of your library". */
const X_ONLY: Parser<IrArg> = satisfy(NUMBER_OR_X, (a) => a.kind === 'x');

const AT_LEAST = (n: number): Parser<IrArg> => satisfy(NUMBER, (a) => numberOf(a) >= n);

/** A count of two or more: "look at the top seven cards". */
export const AT_LEAST_TWO: Parser<IrArg> = AT_LEAST(2);

function keywordAction(verb: 'scry' | 'surveil', cite: string) {
  const id = `effect.${verb}`;
  return defineRule<Clauses>({
    id,
    family: 'effect',
    leading: [verb, 'you'],
    cites: [cite],
    examples:
      verb === 'scry'
        ? ['scry 1', 'scry 2', 'scry two', 'scry 0', 'you scry 3', 'scry X']
        : ['surveil 1', 'surveil 2', 'surveil two', 'you surveil 1', 'surveil X'],
    rejects: [
      `${verb} Y`,
      `${verb} x cards`,
      verb,
      `${verb} a`,
      `${verb} 1 card`,
      `${verb}s 1`,
      `target player ${verb}s 1`,
      `each player ${verb}s 1`,
      `target opponent ${verb}s 2`,
      `you may ${verb} 1`,
      `${verb} 1 then`,
    ],
    parse: single(
      id,
      sequence((ctx, pos) => {
        // "you scry 2" and "scry 2" are the same instruction (CR 701.22a, 701.25a).
        const you = literal('you ')(ctx, pos);
        return literal(`${verb} `)(ctx, you.ok ? you.pos : pos);
      }, NUMBER_OR_X),
      ([, count]) => ({ verb, args: { count } }),
    ),
  });
}

/** `effect.scry`: "Scry 2." (CR 701.22a: look at the top N cards, bottom some, reorder the rest). */
export const EFFECT_SCRY = keywordAction('scry', 'CR 701.22a (Scry)');

/** `effect.surveil`: "Surveil 1." (CR 701.25a: look at the top N cards, graveyard some, reorder the rest). */
export const EFFECT_SURVEIL = keywordAction('surveil', 'CR 701.25a (Surveil)');

/**
 * `effect.look-reorder`: "Look at the top three cards of your library, then put them back in any
 * order." It is not a scry (the keyword action is not named), so nothing that triggers on a scry
 * does. The cards are always the top of your own library; one card ("the top card") is not this
 * sentence. What follows in the same line ("You may shuffle.") is another sentence.
 */
export const EFFECT_LOOK_REORDER = defineRule<Clauses>({
  id: 'effect.look-reorder',
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 701.22a (Scry)'],
  examples: [
    'look at the top three cards of your library, then put them back in any order',
    'look at the top two cards of your library, then put them back in any order',
    'look at the top 4 cards of your library, then put them back in any order',
    'look at the top X cards of your library, then put them back in any order',
  ],
  rejects: [
    'look at the top card of your library, then put it back',
    'look at the top three cards of your library',
    'look at the top three cards of your library, then put them back',
    'look at the top three cards of target player’s library, then put them back in any order',
    'look at the top three cards of your library, then put one of them into your hand',
    'look at the top one cards of your library, then put them back in any order',
    'look at the top three cards of your library, then put them back in a random order',
  ],
  parse: single(
    'effect.look-reorder',
    sequence(
      literal('look at the top '),
      choice(AT_LEAST(2), X_ONLY),
      literal(' cards of your library, then put them back in any order'),
    ),
    ([, count]) => ({ verb: 'lookAndReorder', args: { count } }),
  ),
});

/** "target player", "target opponent": the one player whose library is looked at (a target, never "each"). */
const TARGET_PLAYER: Parser<IrNoun> = satisfy(
  family<IrNoun>('noun', { only: ['noun.player'] }),
  (n) => n.det === 'target' && n.anyNumber !== true && n.count === undefined,
);

/**
 * `effect.look-reorder-player`: "Look at the top three cards of target player's library, then put them back in any order. You may have that player shuffle." (Portent, CR 401.2,
 * 115.1, 701.24): the controller looks at the cards of the target player's library (their own when they target themselves) and puts them back in the order they choose, then may
 * have that player shuffle. Two sentences that `splitSentences` keeps together: the offer names the player of the first sentence. The offer may be left out. Not read: your own
 * library (`effect.look-reorder`), "each opponent", one card, X, "a random order", "you may shuffle" (the controller's own library) after another player's.
 */
export const EFFECT_LOOK_REORDER_PLAYER = defineRule<Clauses>({
  id: 'effect.look-reorder-player',
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 115.1 (Targets)', 'CR 701.24 (Shuffle)'],
  examples: [
    "look at the top three cards of target player's library, then put them back in any order. you may have that player shuffle",
    'look at the top two cards of target opponent’s library, then put them back in any order. You may have that player shuffle',
    "look at the top three cards of target player's library, then put them back in any order",
  ],
  rejects: [
    'look at the top three cards of your library, then put them back in any order',
    "look at the top three cards of each opponent's library, then put them back in any order",
    "look at the top card of target player's library, then put it back",
    "look at the top X cards of target player's library, then put them back in any order",
    "look at the top three cards of target player's library, then put them back in a random order",
    "look at the top three cards of target player's library, then put them back in any order. you may shuffle",
    "look at the top three cards of target player's library, then put them back in any order. that player shuffles",
    "look at the top three cards of target player's library, then put them back in any order and draw a card",
    "look at the top three cards of target player's graveyard, then put them back in any order",
  ],
  parse: single(
    'effect.look-reorder-player',
    sequence(
      literal('look at the top '),
      AT_LEAST(2),
      literal(' cards of '),
      TARGET_PLAYER,
      pattern(
        /['’]s library, then put them back in any order(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
      ),
      optional(spanned(literal('. you may have that player shuffle')), null),
    ),
    ([, count, , from, , shuffle]) => ({
      verb: 'lookAndReorderPlayer',
      args: {
        count,
        from,
        ...(shuffle === null
          ? {}
          : {
              mayShuffle: {
                kind: 'flag' as const,
                value: true,
                span: shuffle.span,
                rule: 'effect.look-reorder-player',
              },
            }),
      },
    }),
  ),
});

/**
 * `effect.put-hand-top`: "put two cards from your hand on top of your library in any order",
 * "put a card from your hand on top of your library" (CR 401.4: several cards put on top at once are
 * arranged by their owner; CR 401.2). The count is the number of cards, "a card" for one, and
 * "in any order" is said for two or more only.
 */
export const EFFECT_PUT_HAND_TOP = defineRule<Clauses>({
  id: 'effect.put-hand-top',
  family: 'effect',
  leading: ['put'],
  cites: ['CR 401.2 (Library)', 'CR 401.4 (Library)'],
  examples: [
    'put two cards from your hand on top of your library in any order',
    'put three cards from your hand on top of your library in any order',
    'put a card from your hand on top of your library',
  ],
  rejects: [
    'put two cards from your hand on top of your library',
    'put a card from your hand on top of your library in any order',
    'put two cards from your hand on the bottom of your library in any order',
    'put two cards from your graveyard on top of your library in any order',
    'put any number of cards from your hand on top of your library',
    'put a card from your hand on top of target player’s library',
    'put a land card from your hand on top of your library',
    'put one cards from your hand on top of your library',
    'put two card from your hand on top of your library in any order',
  ],
  parse: single(
    'effect.put-hand-top',
    choice(
      map(
        sequence(
          literal('put '),
          family<IrArg>('amount', { only: ['amount.article'] }),
          pattern(/ card from your hand on top of your library(?![\p{L}\p{N}])/iu),
        ),
        ([, count]) => count,
      ),
      map(
        sequence(
          literal('put '),
          AT_LEAST(2),
          pattern(/ cards from your hand on top of your library in any order(?![\p{L}\p{N}])/iu),
        ),
        ([, count]) => count,
      ),
    ),
    (count) => ({ verb: 'putFromHandOnTop', args: { count } }),
  ),
});

/**
 * `effect.put-hand-bottom` (issue 81, Jace, Multiverse Architect): "put a card from your hand on the bottom of your library" (CR 401.4): the controller chooses one card of their hand and
 * puts it on the bottom of their library. The engine's `putFromHandOnBottom`. Not read: more than one card, another place, a card from another zone.
 */
export const EFFECT_PUT_HAND_BOTTOM = defineRule<Clauses>({
  id: 'effect.put-hand-bottom',
  family: 'effect',
  leading: ['put'],
  cites: ['CR 401.4 (Library)'],
  examples: ['put a card from your hand on the bottom of your library'],
  rejects: [
    'put two cards from your hand on the bottom of your library',
    'put a card from your hand on top of your library',
    'put a card from your graveyard on the bottom of your library',
    'put a card from your hand on the bottom of target player’s library',
    'put a card from your hand on the bottom of your library in any order',
    'put that card on the bottom of your library',
  ],
  parse: single(
    'effect.put-hand-bottom',
    pattern(/put a card from your hand on the bottom of your library(?![\p{L}\p{N}])/iu),
    () => ({ verb: 'putFromHandOnBottom', args: {} }),
  ),
});

function takenNoun(
  ctx: { readonly text: string },
  pos: number,
  end: number,
  filter: Omit<IrFilter, 'raw'>,
) {
  const noun: IrNoun = {
    kind: 'noun',
    det: 'a',
    filter: { ...filter, card: true, raw: ctx.text.slice(pos, end) },
    upTo: false,
    plural: false,
    other: false,
    span: { start: pos, end },
    rule: 'effect.look-take',
  };
  return { ok: true, value: noun, pos: end } as const;
}

/** One kind of a list of kinds: a card type (lowercase in Oracle text, CR 205.2a) or a capitalised subtype (CR 205.3). */
export type KindItem = { readonly kind: 'type' | 'subtype'; readonly value: string };

export const KIND_ITEM: Parser<KindItem> = choice(
  map(
    pattern(new RegExp(`(?:${CARD_TYPES})(?![\\p{L}\\p{N}])`, 'iu')),
    (m): KindItem => ({ kind: 'type', value: (m[0] ?? '').toLowerCase() }),
  ),
  map(
    satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
    (w): KindItem => ({ kind: 'subtype', value: w.subtype }),
  ),
);

/**
 * "an instant, sorcery, or Dragon card", "an artifact or Wizard card" (issue 25, CR 205.2a, 205.3, 701.20a): two or more kinds, some card types and some
 * subtypes, joined as English joins a list ("A or B", "A, B, or C"); the card is any one of them (the engine's `anyOf`). A list of card types only is the
 * list of `typeChoice`, and one subtype with its card types ("a Goblin creature card") has no separator, so neither is read here.
 */
/** A kind of a mixed list, which may be "legendary <card type>" (Acclaimed Contender: "... or legendary artifact card", CR 205.4a). */
const QUALIFIED_KIND_ITEM: Parser<KindItem & { readonly legendary?: true }> = choice(
  map(
    sequence(
      literal('legendary '),
      satisfy(KIND_ITEM, (i) => i.kind === 'type'),
    ),
    ([, item]) => ({ ...item, legendary: true as const }),
  ),
  KIND_ITEM,
);

const MIXED_TAKEN_CARD: Parser<IrNoun> = (ctx, pos) => {
  const head = pattern(/an? /i)(ctx, pos);
  if (!head.ok) return head;
  const first = QUALIFIED_KIND_ITEM(ctx, head.pos);
  if (!first.ok) return first;
  const more = many(
    map(sequence(pattern(/, or | or |, /u), QUALIFIED_KIND_ITEM), ([separator, item]) => ({
      separator: separator[0] ?? '',
      item,
    })),
  )(ctx, first.pos);
  if (!more.ok) return more;
  const rest = more.value;
  const last = rest[rest.length - 1];
  if (last === undefined) return fail(ctx, pos);
  const items = [first.value, ...rest.map((r) => r.item)];
  const shaped =
    rest.slice(0, -1).every((r) => r.separator === ', ') &&
    (rest.length > 1 ? last.separator === ', or ' : last.separator === ' or ');
  const distinct = new Set(items.map((i) => i.value)).size === items.length;
  if (!shaped || !distinct || !items.some((i) => i.kind === 'subtype')) return fail(ctx, pos);
  const tail = pattern(/ card(?![\p{L}\p{N}])/iu)(ctx, more.pos);
  if (!tail.ok) return tail;
  return takenNoun(ctx, pos, tail.pos, {
    anyOf: items.map(
      (i): IrFilter =>
        i.kind === 'type'
          ? {
              ...(i.legendary ? { supertypes: ['legendary'] } : {}),
              types: [i.value],
              raw: i.value,
            }
          : { subtypes: [i.value], raw: i.value },
    ),
  });
};

/**
 * "a permanent card" (D-397, CR 110.4a (Permanents): a card that could be put onto the battlefield, so an instant or a sorcery card is not): the choice of the six permanent card
 * types, as `noun.permanent-card` reads it for a phrase of cards in a zone.
 */
export const PERMANENT_TAKEN_CARD: Parser<IrNoun> = (ctx, pos) => {
  const r = pattern(/a permanent card(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (!r.ok) return r;
  return takenNoun(ctx, pos, r.pos, {
    anyOf: PERMANENT_CARD_TYPES.map((t): IrFilter => ({ types: [t], raw: t })),
  });
};

/**
 * "a nonland permanent card" (Genesis Storm, CR 110.4a (Permanents), 205.2a): a card that could be put onto the battlefield and is not a land, so the choice of the permanent card types but
 * land. Only the bare words with "card".
 */
export const NONLAND_PERMANENT_TAKEN_CARD: Parser<IrNoun> = (ctx, pos) => {
  const r = pattern(/a nonland permanent card(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (!r.ok) return r;
  return takenNoun(ctx, pos, r.pos, {
    anyOf: PERMANENT_CARD_TYPES.filter((t) => t !== 'land').map(
      (t): IrFilter => ({ types: [t], raw: t }),
    ),
  });
};

/** The supertype or the subtype a taken card has or does not have, before its types: "legendary ", "basic ", "nonlegendary ", "non-Human ". */
const TAKEN_QUALIFIER: Parser<Partial<IrFilter>> = choice(
  map(pattern(/legendary /iu), (): Partial<IrFilter> => ({ supertypes: ['legendary'] })),
  // Isolated Watchtower (CR 205.4c): "a basic land card": the card has the supertype basic.
  map(pattern(/basic /iu), (): Partial<IrFilter> => ({ supertypes: ['basic'] })),
  map(pattern(/nonlegendary /iu), (): Partial<IrFilter> => ({ notSupertypes: ['legendary'] })),
  map(
    sequence(
      pattern(/non-/iu),
      satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
      literal(' '),
    ),
    ([, w]): Partial<IrFilter> => ({ notSubtypes: [w.subtype] }),
  ),
);

/** One list of card types or subtypes: "an artifact card", "a creature or land card", "a Dragon card", "a Goblin creature card", after the words `head` reads. */
export function plainTakenCard(head: Parser<unknown>): Parser<IrNoun> {
  return (ctx, pos) => {
    const r = sequence(
      head,
      // "a legendary creature card", "a nonlegendary creature card", "a non-Human creature card" (CR 205.4, 205.3d): one supertype, or one subtype, the card does not have.
      optional(TAKEN_QUALIFIER, null),
      many(
        map(
          sequence(
            satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
            literal(' '),
          ),
          ([w]) => w.subtype,
        ),
      ),
      optional(
        map(sequence(typeChoice(CARD_TYPES), literal(' ')), ([types]) => types),
        null,
      ),
      optional(
        map(sequence(typeWords(CARD_TYPES, false), literal(' ')), ([types]) => types),
        [] as string[],
      ),
      pattern(/card(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, qualifier, subtypes, either, types] = r.value;
    if (either !== null && types.length > 0) return fail(ctx, pos);
    const filter: IrFilter = {
      ...(qualifier === null ? {} : qualifier),
      ...(types.length > 0 ? { types } : {}),
      ...(subtypes.length > 0 ? { subtypes } : {}),
      ...(either === null ? {} : { anyOf: either.map((t): IrFilter => ({ types: [t], raw: t })) }),
      card: true,
      raw: ctx.text.slice(pos, r.pos),
    };
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter,
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'effect.look-take',
    };
    return { ok: true, value: noun, pos: r.pos };
  };
}

/** One list of card types or subtypes, with "a" or "an" before it. */
export const PLAIN_TAKEN_CARD: Parser<IrNoun> = plainTakenCard(pattern(/an? /i));

/** "up to one land card", "up to one Elf card" (Bounty of Skemfar, CR 701.20): the same phrase after "up to one". */
export const UP_TO_ONE_TAKEN_CARD: Parser<IrNoun> = plainTakenCard(pattern(/up to one /i));

/**
 * The card a look at the top cards lets the player take: one list of card types or subtypes ("an artifact card", "a creature or land card", "a Dragon
 * card"), or a list of both kinds, "an instant, sorcery, or Dragon card" (issue 25).
 */
/**
 * "a colorless card" (Ancient Stirrings; CR 105.2c: a card with no color, as it is in the library, so a card with devoid is one, CR 702.114a): the card has no color, whatever its
 * types. Only the bare word; "a colorless creature card" and the like are not read here.
 */
const COLORLESS_TAKEN_CARD: Parser<IrNoun> = (ctx, pos) => {
  const r = pattern(/a colorless card(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (!r.ok) return r;
  return takenNoun(ctx, pos, r.pos, { colorless: true });
};

/**
 * "a noncreature, nonland card" (Narset, Parter of Veils; CR 205.2a): a card that has none of the card types the "non" words name. Two or more "non" words, joined by a comma, or one.
 */
const NON_TYPE_TAKEN_CARD: Parser<IrNoun> = (ctx, pos) => {
  const r = pattern(
    /an? ((?:non(?:creature|land|artifact|enchantment|instant|sorcery|planeswalker|legendary)(?:, | ))+)card(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (!r.ok) return r;
  const words = (r.value[1] ?? '')
    .split(/,\s*|\s+/)
    .filter((w) => w.length > 0)
    .map((w) => w.toLowerCase().slice('non'.length));
  if (new Set(words).size !== words.length) return fail(ctx, pos);
  // "nonlegendary" is the supertype of CR 205.4 the card does not have; the others are card types (CR 205.2a).
  const types = words.filter((w) => w !== 'legendary');
  return takenNoun(ctx, pos, pos + r.value[0].length, {
    ...(types.length > 0 ? { notTypes: types } : {}),
    ...(words.includes('legendary') ? { notSupertypes: ['legendary'] } : {}),
  });
};

/**
 * "a historic card" (Weatherlight, CR 700.6 (Historic): an artifact, a legendary or a Saga card): the engine's `historic` filter, which lowers to those three kinds
 * (`lower/nouns.ts`). Only the bare word with "card"; "a historic creature card" is not read here.
 */
const HISTORIC_TAKEN_CARD: Parser<IrNoun> = (ctx, pos) => {
  const r = pattern(/a historic card(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (!r.ok) return r;
  return takenNoun(ctx, pos, r.pos, { historic: true });
};

/**
 * "a Klingon or Warrior creature card" (issue 77, The Sword of Kahless; CR 205.3m): a creature card that has any one of two or more creature types, the list sharing the word
 * "creature" as `noun.graveyard` reads it ("Angel or Human creature card").
 */
const SUBTYPE_CHOICE_TAKEN_CARD: Parser<IrNoun> = (ctx, pos) => {
  const r = sequence(
    pattern(/an? /i),
    satisfy(typeChoice(SUBTYPE_WORD, true), (list) =>
      list.every((w) => {
        const found = readCreatureType(w);
        return found !== undefined && found.plural !== true;
      }),
    ),
    pattern(/ creature card(?![\p{L}\p{N}])/iu),
  )(ctx, pos);
  if (!r.ok) return r;
  const [, list] = r.value;
  return takenNoun(ctx, pos, r.pos, {
    types: ['creature'],
    anyOf: list.map((w): IrFilter => ({ subtypes: [w], raw: w })),
  });
};

/**
 * "a card that shares a creature type with that creature" (Conjurer's Mantle; CR 205.3m, 603.10a): any card that has a creature type the creature of the trigger has, as it is or as it
 * last was (a card with changeling has every one). The engine's `sharesCreatureTypeWith` the trigger's subject; the lowering refuses it in an ability with targets.
 */
const SHARING_TAKEN_CARD: Parser<IrNoun> = (ctx, pos) => {
  const r = pattern(/a card that shares a creature type with that creature(?![\p{L}\p{N}])/iu)(
    ctx,
    pos,
  );
  if (!r.ok) return r;
  return takenNoun(ctx, pos, r.pos, { sharesCreatureTypeWithIt: true });
};

export const TAKEN_CARD: Parser<IrNoun> = choice(
  SHARING_TAKEN_CARD,
  COLORLESS_TAKEN_CARD,
  HISTORIC_TAKEN_CARD,
  NON_TYPE_TAKEN_CARD,
  PERMANENT_TAKEN_CARD,
  NONLAND_PERMANENT_TAKEN_CARD,
  PLAIN_TAKEN_CARD,
  MIXED_TAKEN_CARD,
  SUBTYPE_CHOICE_TAKEN_CARD,
);

/** "a creature card of the chosen type": the card of a kind, then the creature type the permanent chose as it entered (CR 607.2d) or the effect chose as it resolves. */
const TAKEN_CARD_OF_TYPE: Parser<IrNoun> = (ctx, pos) => {
  const card = TAKEN_CARD(ctx, pos);
  if (!card.ok) return card;
  const chosen = CHOSEN_SUFFIX(ctx, card.pos);
  if (!chosen.ok) return card;
  if (chosen.value !== 'type') return fail(ctx, pos);
  const noun: IrNoun = {
    ...card.value,
    filter: { ...card.value.filter, chosen: 'type', raw: ctx.text.slice(pos, chosen.pos) },
    span: { start: pos, end: chosen.pos },
  };
  return { ok: true, value: noun, pos: chosen.pos };
};

type TakeClause = {
  readonly take: IrNoun;
  readonly atMost: IrArg | null;
  readonly where: { readonly value: string; readonly span: { start: number; end: number } };
  readonly anyNumber: boolean;
};

/**
 * What the player takes from among the cards looked at: one card of a kind (optionally of the chosen type, optionally with a mana value limit read as the effect
 * resolves) into the hand or onto the battlefield, or "any number of cards of the chosen type" into the hand ("put the revealed cards into your hand").
 */
const TAKE_CLAUSE: Parser<TakeClause> = choice(
  (ctx, pos) => {
    const r = sequence(
      pattern(
        /any number of cards of the chosen type from among them and put the revealed cards /iu,
      ),
      spanned(literal('into your hand')),
    )(ctx, pos);
    if (!r.ok) return r;
    const end = pos + 'any number of cards of the chosen type'.length;
    const take: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { chosen: 'type', card: true, raw: ctx.text.slice(pos, end) },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end },
      rule: 'effect.look-take',
    };
    return {
      ok: true,
      value: { take, atMost: null, where: r.value[1], anyNumber: true },
      pos: r.pos,
    };
  },
  map(
    sequence(
      TAKEN_CARD_OF_TYPE,
      // Stage P32 (D-147): "with mana value less than or equal to the number of lands you control", read as the effect resolves.
      optional(
        map(
          sequence(
            literal(' with mana value less than or equal to '),
            countAmount('effect.look-take', literal('the number of '), true),
          ),
          ([, amount]) => amount,
        ),
        null,
      ),
      // "put that card" is the wording of the newer cards (Quandrix Apprentice).
      pattern(/ from among them and put (?:it|that card) /iu),
      spanned(choice(literal('into your hand'), literal('onto the battlefield'))),
    ),
    ([take, atMost, , where]): TakeClause => ({ take, atMost, where, anyNumber: false }),
  ),
);

/** The count of cards looked at by `effect.look-take`: a number of two or more, or "X ... where X is ..." (Seismic Sense). */
const COUNTED_OR_WHERE_X: Parser<IrArg> = choice(
  map(sequence(AT_LEAST(2), literal(' cards of your library. you may reveal ')), ([n]): IrArg => n),
  map(
    sequence(
      literal('x cards of your library, '),
      family<IrAmount>('amount', { only: ['amount.where-x'] }),
      literal('. you may reveal '),
    ),
    ([, n]): IrArg => n,
  ),
);

/** The three sentences of a `lookTake` ("look at the top N cards of your library. You may reveal a <kind> card from among them and put it into your hand. Put the rest ...", CR 401.2, 701.20a), with the way the count is read. */
export function lookTakeParse(id: string, count: Parser<IrArg>) {
  return single(
    id,
    sequence(
      literal('look at the top '),
      count,
      TAKE_CLAUSE,
      // "Then put the rest on the bottom of your library in any order." (Ancient Stirrings): the same third sentence, with a leading "Then" (CR 608.2c: in the order written).
      choice(literal('. put the rest '), literal('. then put the rest ')),
      spanned(
        choice(
          // "on the bottom in a random order" is the wording of the newer cards (stage P32).
          map(
            pattern(/on the bottom (?:of your library )?in a random order(?![\p{L}\p{N}])/iu),
            () => 'bottomRandom' as const,
          ),
          // "in any order" (CR 401.4: the player who owns the cards chooses the order, which stays hidden): the engine's `bottomChosen`.
          map(
            pattern(/on the bottom of your library in any order(?![\p{L}\p{N}])/iu),
            () => 'bottomChosen' as const,
          ),
          map(literal('into your graveyard'), () => 'graveyard' as const),
        ),
      ),
    ),
    ([, count, { take, atMost, where, anyNumber }, , rest]) => ({
      verb: 'lookTake',
      args: {
        count,
        take,
        // Set when the rest go to the graveyard; the bottom in a random order otherwise.
        toGraveyard: {
          kind: 'flag',
          value: rest.value === 'graveyard',
          span: rest.span,
          rule: id,
        },
        // Set when the rest go on the bottom in an order the player chooses (CR 401.4).
        ...(rest.value === 'bottomChosen'
          ? {
              chosenOrder: {
                kind: 'flag' as const,
                value: true,
                span: rest.span,
                rule: id,
              },
            }
          : {}),
        // Set when the card taken goes onto the battlefield; into the hand otherwise.
        ontoBattlefield: {
          kind: 'flag',
          value: where.value.toLowerCase() === 'onto the battlefield',
          span: where.span,
          rule: id,
        },
        ...(atMost === null ? {} : { manaValueAtMost: atMost }),
        // "any number of cards of the chosen type ... the revealed cards" (For the Ancestors): every card that matches may be taken.
        ...(anyNumber
          ? {
              anyNumber: {
                kind: 'flag' as const,
                value: true,
                span: take.span,
                rule: id,
              },
            }
          : {}),
      },
    }),
  );
}

/**
 * `effect.look-take`: "look at the top six cards of your library. You may reveal an artifact card from among them and put it into your
 * hand. Put the rest on the bottom of your library in a random order" (stage P31, D-140, CR 401.2, 701.20a: revealing shows the card,
 * CR 401.4). Three sentences that `splitSentences` keeps together: the cards looked at, the one of a kind the player may take into their
 * hand, and where the others go (the bottom in a random order, or the graveyard). The count is two or more.
 */
export const EFFECT_LOOK_TAKE = defineRule<Clauses>({
  id: 'effect.look-take',
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 701.20a (Reveal)', 'CR 401.4 (Library)'],
  examples: [
    // Narset, Parter of Veils (CR 205.2a): a card that is none of the types the "non" words name.
    'look at the top four cards of your library. You may reveal a noncreature, nonland card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal an artifact card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top four cards of your library. You may reveal a creature card from among them and put it into your hand. Put the rest into your graveyard',
    'look at the top five cards of your library. You may reveal a creature or land card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    // Stage P32 (D-147): onto the battlefield, with a mana value limit read as the effect resolves.
    'look at the top six cards of your library. You may reveal a creature card with mana value less than or equal to the number of lands you control from among them and put it onto the battlefield. Put the rest on the bottom of your library in a random order',
    'look at the top four cards of your library. You may reveal a land card from among them and put it onto the battlefield. Put the rest into your graveyard',
    'look at the top six cards of your library. You may reveal a creature card from among them and put it onto the battlefield. Put the rest on the bottom in a random order',
    // Issue 25: a list of card types and subtypes, any one of which the card may be.
    'look at the top six cards of your library. You may reveal an instant, sorcery, or Dragon card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top four cards of your library. You may reveal an artifact or Wizard card from among them and put it into your hand. Put the rest into your graveyard',
    // Quandrix Unlimited deck, group G (CR 401.4: the order is the player's): "put that card", and the rest on the bottom in any order.
    'look at the top three cards of your library. You may reveal a land card from among them and put that card into your hand. Put the rest on the bottom of your library in any order',
    'look at the top six cards of your library. You may reveal an artifact card from among them and put it into your hand. Put the rest on the bottom of your library in any order',
    // Sliver Swarm deck, group C: the creature type the permanent chose as it entered, or the effect chose as it resolved.
    'look at the top three cards of your library. You may reveal a creature card of the chosen type from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal any number of cards of the chosen type from among them and put the revealed cards into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top four cards of your library. You may reveal any number of cards of the chosen type from among them and put the revealed cards into your hand. Put the rest on the bottom of your library in any order',
    // CR 205.4: a legendary card.
    'look at the top six cards of your library. You may reveal a legendary creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    // Weatherlight (CR 700.6): a historic card.
    'look at the top five cards of your library. You may reveal a historic card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    // Ancient Stirrings (CR 105.2c): a colorless card, and "Then put the rest".
    'look at the top five cards of your library. You may reveal a colorless card from among them and put it into your hand. Then put the rest on the bottom of your library in any order', // Seismic Sense: X is the number of lands you control.
    'look at the top X cards of your library, where X is the number of lands you control. You may reveal a creature or land card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    // A creature card of either creature type (issue 77, CR 205.3m).
    'look at the top six cards of your library. You may reveal a Dragon or Elf creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'look at the top five cards of your library. You may reveal a historic creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal a legendary legendary creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal a Dragons or Elf creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal a non-Humans creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top five cards of your library. You may reveal a colorless creature card from among them and put it into your hand. Then put the rest on the bottom of your library in any order',
    'look at the top five cards of your library. You may reveal a colorless card from among them and put it into your hand. Then shuffle the rest into your library',
    'look at the top six cards of your library. You may reveal any number of cards of the chosen type from among them and put the revealed cards onto the battlefield. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal any number of cards of the chosen color from among them and put the revealed cards into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal a creature card of the chosen color from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal an artifact card from among them and put it into your hand',
    'look at the top six cards of your library. You may reveal an artifact card from among them and put it into your library. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal an artifact card with mana value less than or equal to 3 from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal an artifact card from among them and put it into your hand. Put the rest on the bottom of your library in any order or at random',
    'look at the top six cards of your library. You may reveal an artifact card from among them and put it into your hand. Put the rest into your graveyard in any order',
    'look at the top six cards of your library. You may reveal an artifact card from among them and put those cards into your hand. Put the rest on the bottom of your library in any order',
    'look at the top card of your library. You may reveal an artifact card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top X cards of your library. You may reveal an artifact card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top X cards of your library, where X is the number of lands you control. You may reveal an artifact card from among them and put it into your hand',
    'look at the top six cards of your library. You may reveal an instant, sorcery or Dragon card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal an instant, or Dragon card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal an instant, sorcery, or dragon card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal an instant, sorcery, or Dragons card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may reveal an instant, sorcery, or sorcery card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
  ],
  parse: lookTakeParse('effect.look-take', COUNTED_OR_WHERE_X),
});

/**
 * `effect.look-put-onto`: "look at the top eight cards of your library. You may put a Dragon creature card from among them onto the battlefield. Put the rest on the bottom of your
 * library in a random order" (CR 401.2, 401.4, 701.20a: Ureni of the Unwritten). Three sentences that `splitSentences` keeps together; the card is put without being revealed
 * ("put", not "reveal and put"). The engine's `lookAtTop` taking one card of the kind onto the battlefield. Not read: "into your hand" (the player must reveal it, `effect.look-take`),
 * a rest that goes anywhere but the bottom in a random order or in any order (Mayael the Anima, CR 401.4), one card looked at.
 */
export const EFFECT_LOOK_PUT_ONTO = defineRule<Clauses>({
  id: 'effect.look-put-onto',
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 401.4 (Library)', 'CR 701.20a (Reveal)'],
  examples: [
    'look at the top eight cards of your library. You may put a Dragon creature card from among them onto the battlefield. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may put a creature card from among them onto the battlefield. Put the rest on the bottom of your library in a random order',
    // Turntimber Symbiosis (CR 202.3, 614.1c).
    'look at the top seven cards of your library. You may put a creature card from among them onto the battlefield. If that card has mana value 3 or less, it enters with three additional +1/+1 counters on it. Put the rest on the bottom of your library in a random order',
    // CR 205.3d: a creature card that does not have the subtype.
    'look at the top five cards of your library. You may put a non-Human creature card from among them onto the battlefield. Put the rest on the bottom of your library in a random order',
    'look at the top five cards of your library. You may put a Klingon or Warrior creature card from among them onto the battlefield. Put the rest on the bottom of your library in a random order',
    // CR 110.2a, 614.1c (Elvish Rejuvenator): the card put onto the battlefield enters tapped.
    'look at the top five cards of your library. You may put a land card from among them onto the battlefield tapped. Put the rest on the bottom of your library in a random order',
    // Mayael the Anima (CR 401.4, 208.1): the order the player chooses, and a creature card of some power.
    'look at the top five cards of your library. You may put a creature card with power 5 or greater from among them onto the battlefield. Put the rest on the bottom of your library in any order',
  ],
  rejects: [
    'look at the top five cards of your library. You may put a land card from among them onto the battlefield untapped. Put the rest on the bottom of your library in a random order',
    'look at the top eight cards of your library. You may put a Dragon creature card from among them into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top eight cards of your library. You may put a Dragon creature card from among them onto the battlefield. Put the rest on the bottom of your library in any order or at random',
    'look at the top eight cards of your library. You may put a Dragon creature card from among them onto the battlefield. Put the rest into your graveyard',
    'look at the top card of your library. You may put a Dragon creature card from among them onto the battlefield. Put the rest on the bottom of your library in a random order',
  ],
  parse: single(
    'effect.look-put-onto',
    sequence(
      literal('look at the top '),
      AT_LEAST(2),
      literal(' cards of your library. you may put '),
      // Mayael the Anima (CR 208.1): "a creature card with power 5 or greater".
      (ctx, pos) => {
        const card = TAKEN_CARD(ctx, pos);
        if (!card.ok) return card;
        const power = comparisonSuffix(['power'])(ctx, card.pos);
        if (!power.ok) return card;
        const noun: IrNoun = {
          ...card.value,
          filter: {
            ...withComparison(card.value.filter, power.value),
            raw: ctx.text.slice(pos, power.pos),
          },
          span: { start: pos, end: power.pos },
        };
        return { ok: true, value: noun, pos: power.pos };
      },
      literal(' from among them onto the battlefield'),
      optional(
        map(literal(' tapped'), () => true as const),
        false as boolean,
      ),
      // Turntimber Symbiosis (CR 202.3, 614.1c): the card enters with counters only when its mana value is small enough.
      optional(
        map(
          pattern(
            /\. if that card has mana value (\d+) or less, it enters with (two|three|four) additional \+1\/\+1 counters on it/iu,
          ),
          (m) => ({
            atMost: Number(m[1]),
            count:
              ({ two: 2, three: 3, four: 4 } as Record<string, number>)[
                (m[2] ?? '').toLowerCase()
              ] ?? 0,
          }),
        ),
        null as { atMost: number; count: number } | null,
      ),
      literal('. put the rest on the bottom of your library in '),
      // Mayael the Anima (CR 401.4): "in any order", the order the player chooses (the engine's `bottomChosen`).
      choice(
        map(literal('a random order'), () => false as boolean),
        map(literal('any order'), () => true as boolean),
      ),
    ),
    ([, count, , take, , tapped, counters, , chosenOrder]) => ({
      verb: 'lookTake',
      args: {
        count,
        take,
        ...(counters === null
          ? {}
          : {
              countersAtMost: {
                kind: 'number' as const,
                value: counters.atMost,
                span: take.span,
              },
              counterCount: { kind: 'number' as const, value: counters.count, span: take.span },
            }),
        ...(chosenOrder
          ? {
              chosenOrder: {
                kind: 'flag' as const,
                value: true,
                span: take.span,
                rule: 'effect.look-put-onto',
              },
            }
          : {}),
        ...(tapped
          ? {
              tapped: {
                kind: 'flag' as const,
                value: true,
                span: take.span,
                rule: 'effect.look-put-onto',
              },
            }
          : {}),
        toGraveyard: { kind: 'flag', value: false, span: take.span, rule: 'effect.look-put-onto' },
        ontoBattlefield: {
          kind: 'flag',
          value: true,
          span: take.span,
          rule: 'effect.look-put-onto',
        },
      },
    }),
  ),
});

/**
 * `effect.look-put-attach`: "look at the top six cards of your library. You may put an Aura or Equipment card from among them onto the battlefield. If an Equipment is put onto the
 * battlefield this way, you may attach it to a creature you control. Put the rest of those cards on the bottom of your library in a random order." (D-658, CR 401.2, 303.4f, 301.5,
 * 701.3, 401.4: Armored Skyhunter). Four sentences that `splitSentences` keeps together; the card is taken without being revealed ("put", not "reveal and put"), an Aura chooses what it
 * enchants as it enters, an Equipment may be attached to a creature the controller controls. The count is two or more.
 */
export const EFFECT_LOOK_PUT_ATTACH = defineRule<Clauses>({
  id: 'effect.look-put-attach',
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 401.2 (Library)',
    'CR 303.4f (Auras)',
    'CR 301.5 (Equipment)',
    'CR 701.3 (Attach)',
    'CR 401.4 (Library)',
  ],
  examples: [
    'look at the top six cards of your library. You may put an Aura or Equipment card from among them onto the battlefield. If an Equipment is put onto the battlefield this way, you may attach it to a creature you control. Put the rest of those cards on the bottom of your library in a random order',
  ],
  rejects: [
    'look at the top six cards of your library. You may put an Aura or Equipment card from among them onto the battlefield. Put the rest of those cards on the bottom of your library in a random order',
    'look at the top six cards of your library. You may put an Aura or Equipment card from among them onto the battlefield. If an Equipment is put onto the battlefield this way, you may attach it to a creature you control. Put the rest of those cards on the bottom of your library in any order',
    'look at the top six cards of your library. You may put an Aura or Equipment card from among them into your hand. If an Equipment is put onto the battlefield this way, you may attach it to a creature you control. Put the rest of those cards on the bottom of your library in a random order',
    'look at the top six cards of your library. You may put an Aura or Equipment card from among them onto the battlefield. If an Equipment is put onto the battlefield this way, you may attach it to a creature. Put the rest of those cards on the bottom of your library in a random order',
    'look at the top card of your library. You may put an Aura or Equipment card from among them onto the battlefield. If an Equipment is put onto the battlefield this way, you may attach it to a creature you control. Put the rest of those cards on the bottom of your library in a random order',
    'look at the top six cards of your library. You may put an Aura or Equipment card from among them onto the battlefield. If an Equipment is put onto the battlefield this way, you may attach it to a creature you control. Put the rest of those cards into your graveyard',
  ],
  parse: single(
    'effect.look-put-attach',
    sequence(
      literal('look at the top '),
      AT_LEAST(2),
      literal(' cards of your library. you may put '),
      TAKEN_CARD,
      literal(
        ' from among them onto the battlefield. if an equipment is put onto the battlefield this way, you may attach it to a creature you control. put the rest of those cards on the bottom of your library in a random order',
      ),
    ),
    ([, count, , take]) => ({
      verb: 'lookTake',
      args: {
        count,
        take,
        toGraveyard: {
          kind: 'flag',
          value: false,
          span: take.span,
          rule: 'effect.look-put-attach',
        },
        ontoBattlefield: {
          kind: 'flag',
          value: true,
          span: take.span,
          rule: 'effect.look-put-attach',
        },
        attachEquipment: {
          kind: 'flag',
          value: true,
          span: take.span,
          rule: 'effect.look-put-attach',
        },
      },
    }),
  ),
});

/**
 * `effect.look-split`: "look at the top three cards of your library. Put one of them into your hand, put one of them on the bottom of your library, and
 * exile one of them" (stage P63, D-216, CR 401.2, 608.2c): the cards looked at are sorted into three piles, the player choosing the first two. Two
 * sentences that `splitSentences` keeps together. The numbers are words or digits and must add up to the cards looked at (all are placed).
 */
export const EFFECT_LOOK_SPLIT = defineRule<Clauses>({
  id: 'effect.look-split',
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 608.2c (Resolving Spells and Abilities)', 'CR 701.13 (Exile)'],
  examples: [
    'look at the top three cards of your library. put one of them into your hand, put one of them on the bottom of your library, and exile one of them',
  ],
  rejects: [
    'look at the top three cards of your library. put one of them into your hand, put one of them on the bottom of your library',
    'look at the top three cards of your library. put one of them into your hand, put one of them on the bottom of your library, and exile two of them',
    'look at the top four cards of your library. put one of them into your hand, put one of them on the bottom of your library, and exile one of them',
    'look at the top three cards of your library. put one of them into your hand, put one of them into your graveyard, and exile one of them',
    'look at the top three cards of target player’s library. put one of them into your hand, put one of them on the bottom of your library, and exile one of them',
  ],
  parse: single(
    'effect.look-split',
    satisfy(
      sequence(
        literal('look at the top '),
        AT_LEAST(2),
        literal(' cards of your library. put '),
        NUMBER,
        literal(' of them into your hand, put '),
        NUMBER,
        literal(' of them on the bottom of your library, and exile '),
        NUMBER,
        literal(' of them'),
      ),
      ([, count, , hand, , bottom, , exile]) =>
        numberOf(count) === numberOf(hand) + numberOf(bottom) + numberOf(exile),
    ),
    ([, count, , hand, , bottom, , exile]) => ({
      verb: 'lookAndSplit',
      args: { count, hand, bottom, exile },
    }),
  ),
});

/**
 * `effect.look-split-top`: "look at the top three cards of your library. Put one of those cards into your hand, one on top of your library, and one on the bottom of your
 * library" (Telling Time, CR 401.2, 608.2c): each of the three cards goes to one place, the player choosing. Two sentences that `splitSentences` keeps together. With fewer
 * cards the instructions are followed in the order given (the hand, then the top). Not read: another number of cards (the three places take one card each), another library,
 * another place or order of the places.
 */
export const EFFECT_LOOK_SPLIT_TOP = defineRule<Clauses>({
  id: 'effect.look-split-top',
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'look at the top three cards of your library. put one of those cards into your hand, one on top of your library, and one on the bottom of your library',
    'look at the top 3 cards of your library. Put one of those cards into your hand, one on top of your library, and one on the bottom of your library',
  ],
  rejects: [
    'look at the top four cards of your library. put one of those cards into your hand, one on top of your library, and one on the bottom of your library',
    'look at the top three cards of your library. put one of those cards into your hand, one on top of your library',
    'look at the top three cards of your library. put one of those cards into your hand, one on the bottom of your library, and one on top of your library',
    'look at the top three cards of your library. put two of those cards into your hand, one on top of your library, and one on the bottom of your library',
    'look at the top three cards of your library. put one of those cards into your hand, one on top of your library, and one into your graveyard',
    'look at the top three cards of target player’s library. put one of those cards into your hand, one on top of your library, and one on the bottom of your library',
    'look at the top three cards of your library. put one of those cards into your hand, one on top of your library, and one on the bottom of your library in any order',
  ],
  parse: single(
    'effect.look-split-top',
    satisfy(
      sequence(
        literal('look at the top '),
        AT_LEAST(2),
        pattern(
          / cards of your library\. put one of those cards into your hand, one on top of your library, and one on the bottom of your library(?![\p{L}\p{N}])(?! in\b)/iu,
        ),
      ),
      ([, count]) => numberOf(count) === 3,
    ),
    ([, count]) => ({ verb: 'lookAndSplitTop', args: { count } }),
  ),
});

/** "... of them into your hand and the rest on the bottom of your library in any order", after the number taken. */
const TAKE_BOTTOM_TAIL = pattern(
  /\s+of\s+(?:them|those cards)\s+into your hand and the rest on the bottom of your library in any order(?![\p{L}\p{N}])/iu,
);

/** "... of them/those cards into your hand and the rest on the bottom of your library in a random order", after the number taken. */
const TAKE_BOTTOM_RANDOM_TAIL = pattern(
  /\s+of\s+(?:them|those cards)\s+into your hand and the rest on the bottom of your library in a random order(?![\p{L}\p{N}])/iu,
);

/**
 * `effect.look-take-bottom`: "look at the top five cards of your library. Put two of them into your hand and the rest on the bottom of your library in any order" (Stock Up,
 * D-324, CR 401.2, 401.4): two sentences that `splitSentences` keeps together. The cards put into the hand are not revealed (no "reveal" is said, CR 701.20a), the player who looks
 * chooses which, and chooses the order of the rest on the bottom (CR 401.4: the owner arranges cards put into a library at the same time). Not read: a number of cards
 * taken that is not smaller than the number looked at (nothing would be left), "a random order" (that is `effect.look-take`), another library, an X with no definition, another place for either group.
 */
export const EFFECT_LOOK_TAKE_BOTTOM = defineRule<Clauses>({
  id: 'effect.look-take-bottom',
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 401.4 (Library)', 'CR 701.20a (Reveal)'],
  examples: [
    'look at the top five cards of your library. put two of them into your hand and the rest on the bottom of your library in any order',
    'look at the top four cards of your library. put one of them into your hand and the rest on the bottom of your library in any order',
    'look at the top 3 cards of your library. put 1 of them into your hand and the rest on the bottom of your library in any order',
    // Accumulate Wisdom, See the Truth, Prophetic Bolt: "those cards".
    'look at the top three cards of your library. put one of those cards into your hand and the rest on the bottom of your library in any order',
    // Jar of Eyeballs: X defined by the counters its cost removed.
    'look at the top x cards of your library, where X is the number of eyeball counters removed this way. put one of them into your hand and the rest on the bottom of your library in any order',
    // Court Hussar: one sentence.
    'look at the top three cards of your library, then put one of them into your hand and the rest on the bottom of your library in any order',
  ],
  rejects: [
    'look at the top three cards of your library, then put one of them into your hand and the rest into your graveyard',
    'look at the top five cards of your library. put two of them into your hand and the rest on the bottom of your library',
    'look at the top five cards of your library. put two of them into your hand and the rest on the bottom of your library in a random order',
    'look at the top five cards of your library. put two of them into your hand and the rest into your graveyard',
    'look at the top five cards of your library. put two of them onto the battlefield and the rest on the bottom of your library in any order',
    'look at the top five cards of your library. put five of them into your hand and the rest on the bottom of your library in any order',
    'look at the top two cards of your library. put three of them into your hand and the rest on the bottom of your library in any order',
    'look at the top five cards of your library. put zero of them into your hand and the rest on the bottom of your library in any order',
    'look at the top x cards of your library. put two of them into your hand and the rest on the bottom of your library in any order',
    'look at the top x cards of your library, where X is the number of creatures you control. put two of them into your hand and the rest on the bottom of your library in a random order',
    'look at the top five cards of target player’s library. put two of them into your hand and the rest on the bottom of your library in any order',
    'look at the top five cards of your library. put two of them into your hand and the rest on top of your library in any order',
    'look at the top five cards of your library. put two of them into your hand',
  ],
  parse: single(
    'effect.look-take-bottom',
    choice(
      satisfy(
        sequence(
          literal('look at the top '),
          AT_LEAST(2),
          literal(' cards of your library'),
          // Court Hussar: the two instructions in one sentence, joined by ", then".
          choice(literal('. put '), literal(', then put ')),
          AT_LEAST(1),
          TAKE_BOTTOM_TAIL,
        ),
        ([, count, , , taken]) => numberOf(taken) < numberOf(count),
      ),
      // "the top X cards of your library, where X is ..." (Jar of Eyeballs, CR 107.3c): X is read as the effect resolves; fewer cards than are taken are all taken.
      map(
        sequence(
          literal('look at the top x cards of your library, '),
          family<IrAmount>('amount', { only: ['amount.where-x'] }),
          literal('. put '),
          AT_LEAST(1),
          TAKE_BOTTOM_TAIL,
        ),
        ([head, count, put, taken, tail]): [
          string,
          IrArg,
          string,
          string,
          IrArg,
          RegExpExecArray,
        ] => [head, count, put, put, taken, tail],
      ),
    ),
    ([, count, , , taken]) => ({ verb: 'lookTakeBottom', args: { count, taken } }),
  ),
});

/**
 * `effect.look-take-bottom-random`: "Look at the top seven cards of your library. Put two of them into your hand and the rest on the bottom of your library in a random order"
 * (Drawn from Dreams; CR 401.2, 401.4, 701.20a, 701.24): the sibling of `effect.look-take-bottom` whose rest goes to the bottom in a random order, so nobody chooses it. The cards put
 * into the hand are not revealed. Not read: a number taken that is not smaller than the number looked at, "any order" (`effect.look-take-bottom`), another library, an X with no definition, another place.
 */
export const EFFECT_LOOK_TAKE_BOTTOM_RANDOM = defineRule<Clauses>({
  id: 'effect.look-take-bottom-random',
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 401.4 (Library)', 'CR 701.24 (Shuffle)'],
  examples: [
    'look at the top seven cards of your library. put two of them into your hand and the rest on the bottom of your library in a random order',
    'look at the top four cards of your library. put one of them into your hand and the rest on the bottom of your library in a random order',
    // Fomori Vault: X defined by a count, and "those cards".
    'look at the top x cards of your library, where X is the number of artifacts you control. put one of those cards into your hand and the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'look at the top seven cards of your library. put two of them into your hand and the rest on the bottom of your library',
    'look at the top seven cards of your library. put two of them into your hand and the rest on the bottom of your library in any order',
    'look at the top seven cards of your library. put two of them into your hand and the rest into your graveyard',
    'look at the top seven cards of your library. put seven of them into your hand and the rest on the bottom of your library in a random order',
    'look at the top x cards of your library. put two of them into your hand and the rest on the bottom of your library in a random order',
    'look at the top seven cards of target player’s library. put two of them into your hand and the rest on the bottom of your library in a random order',
    'look at the top seven cards of your library. put two of them into your hand and the rest on top of your library in a random order',
  ],
  parse: single(
    'effect.look-take-bottom-random',
    choice(
      satisfy(
        sequence(
          literal('look at the top '),
          AT_LEAST(2),
          literal(' cards of your library. put '),
          AT_LEAST(1),
          TAKE_BOTTOM_RANDOM_TAIL,
        ),
        ([, count, , taken]) => numberOf(taken) < numberOf(count),
      ),
      // Fomori Vault (CR 107.3c): "the top X cards of your library, where X is ..."; X is read as the effect resolves.
      map(
        sequence(
          literal('look at the top x cards of your library, '),
          family<IrAmount>('amount', { only: ['amount.where-x'] }),
          literal('. put '),
          AT_LEAST(1),
          TAKE_BOTTOM_RANDOM_TAIL,
        ),
        ([head, count, put, taken, tail]): [string, IrArg, string, IrArg, RegExpExecArray] => [
          head,
          count,
          put,
          taken,
          tail,
        ],
      ),
    ),
    ([, count, , taken]) => ({ verb: 'lookTakeBottomRandom', args: { count, taken } }),
  ),
});

/**
 * `effect.look-take-one-top`: "Look at the top five cards of your library. Put one of them into
 * your hand and the rest on top of your library in any order" (CR 401.2, 401.4). The cards put
 * into the hand are not revealed; the remaining cards are reordered on top.
 */
export const EFFECT_LOOK_TAKE_ONE_TOP = defineRule<Clauses>({
  id: 'effect.look-take-one-top',
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 401.4 (Library)', 'CR 701.20a (Reveal)'],
  examples: [
    'look at the top five cards of your library. put one of them into your hand and the rest on top of your library in any order',
    'look at the top three cards of your library. put one of them into your hand and the rest on top of your library in any order',
    'look at the top 4 cards of your library. put one of them into your hand and the rest on top of your library in any order',
  ],
  rejects: [
    'look at the top one card of your library. put one of them into your hand and the rest on top of your library in any order',
    'look at the top five cards of your library. put two of them into your hand and the rest on top of your library in any order',
    'look at the top five cards of your library. put one of them into your hand and the rest on top of your library',
    'look at the top five cards of target player’s library. put one of them into your hand and the rest on top of your library in any order',
    'look at the top five cards of your library. put one of them into your hand and the rest on the bottom of your library in any order',
    'look at the top x cards of your library. put one of them into your hand and the rest on top of your library in any order',
  ],
  parse: single(
    'effect.look-take-one-top',
    satisfy(
      sequence(
        literal('look at the top '),
        AT_LEAST(2),
        literal(
          ' cards of your library. put one of them into your hand and the rest on top of your library in any order',
        ),
      ),
      ([, count]) => numberOf(count) > 1,
    ),
    ([, count]) => ({ verb: 'lookTakeOneTop', args: { count } }),
  ),
});

/**
 * `effect.look-take-one-bottom`: "Look at the top two cards of your library. Put one of them into your hand and the other on the bottom of your library" (Sleight of Hand, CR 401.2,
 * 401.4): "the other" says one card is left, so the number taken is one fewer than the number looked at ("Put two of those cards into your hand and the other on the bottom" with three).
 * Not read: another number left, another library, another place, "the rest".
 */
export const EFFECT_LOOK_TAKE_ONE_BOTTOM = defineRule<Clauses>({
  id: 'effect.look-take-one-bottom',
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 401.4 (Library)', 'CR 701.20a (Reveal)'],
  examples: [
    'look at the top two cards of your library. put one of them into your hand and the other on the bottom of your library',
    'look at the top 2 cards of your library. put one of them into your hand and the other on the bottom of your library',
    // Stress Dream, A Little Chat: "those cards", and more cards looked at.
    'look at the top two cards of your library. put one of those cards into your hand and the other on the bottom of your library',
    'look at the top three cards of your library. put two of those cards into your hand and the other on the bottom of your library',
  ],
  rejects: [
    'look at the top three cards of your library. put one of them into your hand and the other on the bottom of your library',
    'look at the top two cards of your library. put one of them into your hand and the rest on the bottom of your library in a random order',
    'look at the top two cards of your library. put one of them into your hand and the other on top of your library',
    'look at the top two cards of target player’s library. put one of them into your hand and the other on the bottom of your library',
    'look at the top two cards of your library. put two of them into your hand and the other on the bottom of your library',
    'look at the top two cards of your library. put one of them into your hand and the other on the bottom of your library in any order',
  ],
  parse: single(
    'effect.look-take-one-bottom',
    satisfy(
      sequence(
        literal('look at the top '),
        NUMBER,
        literal(' cards of your library. put '),
        AT_LEAST(1),
        pattern(
          /\s+of\s+(?:them|those cards)\s+into your hand and the other on the bottom of your library(?![\p{L}\p{N}])(?! in\b)/iu,
        ),
      ),
      ([, count, , taken]) => numberOf(count) - numberOf(taken) === 1 && numberOf(taken) >= 1,
    ),
    ([, count, , taken]) => ({ verb: 'lookTakeOneBottom', args: { count, taken } }),
  ),
});

export const LIBRARY_RULES = [
  EFFECT_SCRY,
  EFFECT_SURVEIL,
  EFFECT_LOOK_REORDER,
  EFFECT_LOOK_REORDER_PLAYER,
  EFFECT_LOOK_TAKE,
  EFFECT_LOOK_PUT_ATTACH,
  EFFECT_LOOK_PUT_ONTO,
  EFFECT_LOOK_TAKE_BOTTOM,
  EFFECT_LOOK_TAKE_BOTTOM_RANDOM,
  EFFECT_LOOK_TAKE_ONE_TOP,
  EFFECT_LOOK_TAKE_ONE_BOTTOM,
  EFFECT_LOOK_SPLIT,
  EFFECT_LOOK_SPLIT_TOP,
  EFFECT_PUT_HAND_TOP,
  EFFECT_PUT_HAND_BOTTOM,
];
