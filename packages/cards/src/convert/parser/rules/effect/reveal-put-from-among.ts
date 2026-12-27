/**
 * `effect.reveal-put-from-among-bottom`: "reveal the top seven cards of your library. Put all enchantment cards from among them into your hand and the rest on the bottom of your library
 * in a random order" (Marina Vendrell; Muxus, Goblin Grandee: "all Goblin creature cards with mana value 5 or less ... onto the battlefield"; Torsten, Founder of Benalia: "any number of
 * creature and/or land cards ... into your hand"; CR 701.20a Reveal: every card is shown, 608.2c: the cards of the kind all go with no choice, 608.2d: "any number" is the player's choice,
 * 401.4: the rest go to the bottom in a random order). Two sentences that `splitSentences` keeps together. The engine's `lookAtTop` of a reveal with `take.all` or `take.any`. Not read: a count of
 * fewer than two cards or X, another library, "up to" or one card in place of "all" and "any number of", "tapped", another place for either group, a kind that mixes card types and subtypes.
 */
import {
  choice,
  fail,
  literal,
  map,
  type ParseContext,
  type Parser,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrArg, IrFilter, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { KIND_ITEM, type KindItem } from './library';
import { type Clauses, single } from './operands';

const ID = 'effect.reveal-put-from-among-bottom';

/** A number of cards: digits or a word from one to ten (X is not read). */
const NUMBER = family<IrArg>('amount', { only: ['amount.number'] });

/** "creature and/or land", "Goblin creature", "enchantment": card types joined by "and/or", "or" or a comma, or subtypes with at most one card type after them (CR 205.2a, 205.3). */
function kindsOfCards(ctx: ParseContext, pos: number): ReturnType<Parser<IrNoun>> {
  const first = KIND_ITEM(ctx, pos);
  if (!first.ok) return first;
  const items: KindItem[] = [first.value];
  let at = first.pos;
  for (;;) {
    const next = pattern(/(?:, and\/or |, or | and\/or | or |, )/u)(ctx, at);
    if (!next.ok) break;
    const item = KIND_ITEM(ctx, next.pos);
    if (!item.ok) break;
    items.push(item.value);
    at = item.pos;
  }
  const types = items.filter((i) => i.kind === 'type').map((i) => i.value);
  const subtypes = items.filter((i) => i.kind === 'subtype').map((i) => i.value);
  const distinct = new Set(items.map((i) => i.value)).size === items.length;
  if (!distinct) return fail(ctx, pos);
  let filter: Omit<IrFilter, 'raw'>;
  if (subtypes.length === 0) {
    filter =
      types.length === 1
        ? { types }
        : { anyOf: types.map((t): IrFilter => ({ types: [t], raw: t })) };
  } else if (types.length === 0) {
    // "Goblin creature cards": one subtype and the card type that follows it.
    const tail = pattern(/ (creature|artifact|enchantment|land)(?= cards )/u)(ctx, at);
    if (!tail.ok || subtypes.length !== 1) return fail(ctx, pos);
    at = tail.pos;
    filter = { subtypes, types: [tail.value[1] ?? ''] };
  } else {
    return fail(ctx, pos);
  }
  // "with mana value 5 or less" (CR 202.3): at most that mana value.
  const bound = pattern(/ cards with mana value (\d+) or less(?![\p{L}\p{N}])/u)(ctx, at);
  if (bound.ok) {
    filter = { ...filter, manaValue: { cmp: 'atMost', value: Number(bound.value[1]) } };
    at = bound.pos;
  } else {
    const plain = pattern(/ cards(?![\p{L}\p{N}])/u)(ctx, at);
    if (!plain.ok) return fail(ctx, pos);
    at = plain.pos;
  }
  const noun: IrNoun = {
    kind: 'noun',
    det: 'a',
    filter: { ...filter, card: true, raw: ctx.text.slice(pos, at) },
    upTo: false,
    plural: true,
    other: false,
    span: { start: pos, end: at },
    rule: ID,
  };
  return { ok: true, value: noun, pos: at };
}

const KINDS: Parser<IrNoun> = (ctx, pos) => kindsOfCards(ctx, pos);

export const EFFECT_REVEAL_PUT_FROM_AMONG_BOTTOM = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 401.4 (Library)',
  ],
  examples: [
    'Reveal the top seven cards of your library. Put all enchantment cards from among them into your hand and the rest on the bottom of your library in a random order',
    'reveal the top six cards of your library. put all Goblin creature cards with mana value 5 or less from among them onto the battlefield and the rest on the bottom of your library in a random order',
    'reveal the top seven cards of your library. put any number of creature and/or land cards from among them into your hand and the rest on the bottom of your library in a random order',
    // Gishath, Sun's Avatar.
    'reveal that many cards from the top of your library. put any number of Dinosaur creature cards from among them onto the battlefield and the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'reveal the top seven cards of your library',
    'reveal the top seven cards of your library. put all enchantment cards from among them into your hand',
    'reveal the top seven cards of your library. put all enchantment cards from among them into your hand and the rest into your graveyard',
    'reveal the top seven cards of your library. put all enchantment cards from among them into your hand and the rest on the bottom of your library in any order',
    'reveal the top seven cards of your library. put all enchantment cards from among them onto the battlefield tapped and the rest on the bottom of your library in a random order',
    'reveal the top seven cards of your library. put all enchantment cards from among them into your graveyard and the rest on the bottom of your library in a random order',
    'reveal the top seven cards of your library. put up to two enchantment cards from among them into your hand and the rest on the bottom of your library in a random order',
    'reveal the top seven cards of your library. put an enchantment card from among them into your hand and the rest on the bottom of your library in a random order',
    'reveal the top seven cards of your library. put all enchantment cards revealed this way into your hand and the rest on the bottom of your library in a random order',
    'reveal the top seven cards of your library. put all Goblin cards with mana value 5 or more from among them into your hand and the rest on the bottom of your library in a random order',
    'reveal the top one card of your library. put all enchantment cards from among them into your hand and the rest on the bottom of your library in a random order',
    'reveal the top x cards of your library. put all enchantment cards from among them into your hand and the rest on the bottom of your library in a random order',
    'reveal the top seven cards of target player’s library. put all enchantment cards from among them into your hand and the rest on the bottom of your library in a random order',
  ],
  parse: single(
    ID,
    sequence(
      choice<IrArg | null>(
        map(
          sequence(
            literal('reveal the top '),
            satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 2),
            literal(' cards of your library. put '),
          ),
          ([, count]) => count,
        ),
        // Gishath (CR 603.2, 120.3): "that many" is the combat damage the trigger is about (the lowering reads it only there).
        map(literal('reveal that many cards from the top of your library. put '), () => null),
      ),
      choice(
        map(literal('all '), () => 'all' as const),
        map(literal('any number of '), () => 'any' as const),
      ),
      KINDS,
      literal(' from among them '),
      choice(
        map(literal('into your hand'), () => 'hand' as const),
        map(literal('onto the battlefield'), () => 'battlefield' as const),
      ),
      literal(' and the rest on the bottom of your library in a random order'),
    ),
    ([count, quantity, card, , place]) => ({
      verb: 'revealPutFromAmongBottom',
      args: {
        ...(count === null ? { thatMany: flag(card, true) } : { count }),
        card,
        ...(quantity === 'any' ? { any: flag(card, true) } : {}),
        ...(place === 'battlefield' ? { battlefield: flag(card, true) } : {}),
      },
    }),
  ),
});

function flag(at: IrNoun, value: boolean): IrArg {
  return { kind: 'flag', value, span: at.span, rule: ID };
}

const EACH_ID = 'effect.reveal-that-many-put-one-of-each';

/**
 * `effect.reveal-that-many-put-one-of-each`: "reveal that many cards from the top of your library. You may put a creature card and/or a land card from among them onto the battlefield. Put
 * the rest on the bottom in a random order" (Ojer Kaslem, Deepest Growth; CR 701.20a, 608.2d, 401.4): at most one card of each of the two kinds, the controller's choice for each, "that
 * many" being the combat damage of the trigger. Not read: a number of cards, two cards of one kind, another pair of places.
 */
export const EFFECT_REVEAL_THAT_MANY_PUT_ONE_OF_EACH = defineRule<Clauses>({
  id: EACH_ID,
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 401.4 (Library)',
  ],
  examples: [
    'reveal that many cards from the top of your library. You may put a creature card and/or a land card from among them onto the battlefield. Put the rest on the bottom in a random order',
    'reveal that many cards from the top of your library. You may put an artifact card and/or a land card from among them onto the battlefield. Put the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'reveal that many cards from the top of your library. You may put a creature card or a land card from among them onto the battlefield. Put the rest on the bottom in a random order',
    'reveal that many cards from the top of your library. Put a creature card and/or a land card from among them onto the battlefield. Put the rest on the bottom in a random order',
    'reveal that many cards from the top of your library. You may put a creature card and/or a creature card from among them onto the battlefield. Put the rest on the bottom in a random order',
    'reveal that many cards from the top of your library. You may put a creature card and/or a land card from among them into your hand. Put the rest on the bottom in a random order',
    'reveal that many cards from the top of your library. You may put a creature card and/or a land card from among them onto the battlefield. Put the rest into your graveyard',
    'reveal the top five cards of your library. You may put a creature card and/or a land card from among them onto the battlefield. Put the rest on the bottom in a random order',
  ],
  parse: single(
    EACH_ID,
    satisfy(
      sequence(
        literal('reveal that many cards from the top of your library. you may put '),
        pattern(
          /an? (artifact|creature|enchantment|land) card and\/or an? (artifact|creature|enchantment|land) card from among them onto the battlefield\. put the rest on the bottom (?:of your library )?in a random order/iu,
        ),
      ),
      ([, kinds]) => (kinds[1] ?? '').toLowerCase() !== (kinds[2] ?? '').toLowerCase(),
    ),
    ([, kinds]) => {
      const names = [(kinds[1] ?? '').toLowerCase(), (kinds[2] ?? '').toLowerCase()];
      const span = { start: 0, end: 0 };
      return {
        verb: 'revealThatManyPutOneOfEach',
        args: {
          first: { kind: 'name', name: names[0] ?? '', span, rule: EACH_ID },
          second: { kind: 'name', name: names[1] ?? '', span, rule: EACH_ID },
        },
      };
    },
  ),
});

export const REVEAL_PUT_FROM_AMONG_EFFECT_RULES = [
  EFFECT_REVEAL_PUT_FROM_AMONG_BOTTOM,
  EFFECT_REVEAL_THAT_MANY_PUT_ONE_OF_EACH,
];
