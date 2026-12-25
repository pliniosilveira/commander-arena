/**
 * Costs of the Hofri Ghostforge deck (stage P68, D-229): "Discard this card" (CR 118.3, 701.9: an ability that works from the hand, CR 113.6b, as Cycling does) and
 * "Exile ~" (CR 118.1, 406.1: the permanent exiles itself as a cost).
 */
import { fail, pattern } from '../../combinators';
import type { IrAmount, IrCost, IrFilter, IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';

/**
 * `cost.discard-this`: "Discard this card" (CR 701.9, 113.6b, 602.2): the card itself leaves the hand as a cost, so the ability works only from the hand. Not read:
 * "Discard ~" (a permanent's own name is "this card" only in a hand), a number of cards, "Discard a card" (another cost, `cost.discard`).
 */
export const COST_DISCARD_THIS = defineRule<IrCost>({
  id: 'cost.discard-this',
  family: 'cost',
  leading: ['discard'],
  cites: ['CR 701.9 (Discard)', 'CR 113.6b (Abilities)', 'CR 118.3 (Costs)'],
  examples: ['Discard this card', 'discard this card'],
  rejects: [
    'Discard',
    'Discard ~',
    'Discard a card',
    'Discard this card and',
    'Discard this',
    'Discard two cards',
    'Discard this permanent',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/discard this card(?![\p{L}\p{N}])(?!\s+and)/iu))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'discardThis', span: r.value.span, rule: 'cost.discard-this' },
      pos: r.pos,
    };
  },
});

/**
 * `cost.exile-this`: "Exile ~" (CR 118.1, 406.1): the permanent with the ability is exiled as a cost, so it is not there for the effect. Not read: another
 * permanent, a card of the graveyard (`cost.exile`), "Exile ~ from your graveyard".
 */
export const COST_EXILE_THIS = defineRule<IrCost>({
  id: 'cost.exile-this',
  family: 'cost',
  leading: ['exile'],
  cites: ['CR 118.1 (Costs)', 'CR 406.1 (Exile)', 'CR 701.13a (Exile)'],
  examples: [
    'Exile ~',
    'exile ~',
    // Issue 114 (Hourglass of the Lost): the second cost of "Remove X time counters from ~ and exile it": the permanent itself.
    'exile it',
  ],
  rejects: [
    'Exile',
    'Exile this',
    'exile it and',
    'Exile ~ from your graveyard',
    'Exile another creature',
    'Exile ~ and',
    'Exile two creature cards from your graveyard',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/exile (?:~|it)(?![\p{L}\p{N}~])(?!\s+(?:and|from))/iu))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'exileThis', span: r.value.span, rule: 'cost.exile-this' },
      pos: r.pos,
    };
  },
});

/** `cost.exile-this-from-graveyard`: the source card exiles itself as an activation cost from its graveyard. */
export const COST_EXILE_THIS_FROM_GRAVEYARD = defineRule<IrCost>({
  id: 'cost.exile-this-from-graveyard',
  family: 'cost',
  leading: ['exile'],
  cites: ['CR 113.6b (Abilities)', 'CR 118.1 (Costs)', 'CR 400.7 (Zones)'],
  examples: ['Exile this card from your graveyard'],
  rejects: [
    'Exile ~ from your graveyard and',
    'Exile a card from your graveyard',
    'Exile this card from an opponent’s graveyard',
    'Exile this card from your hand',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/exile this card from your graveyard(?![\p{L}\p{N}'’])/iu))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'exileThisFromGraveyard',
        span: r.value.span,
        rule: 'cost.exile-this-from-graveyard',
      },
      pos: r.pos,
    };
  },
});

/**
 * `cost.exile-this-from-hand`: "Exile this card from your hand" (CR 113.6b, 118.3, 406.1): the card exiles itself as the cost of an ability that works from the hand (Simian Spirit
 * Guide). Only a mana ability reads it (`lowerManaAbility`). Not read: another card or zone, "~" (a permanent), more words after it.
 */
export const COST_EXILE_THIS_FROM_HAND = defineRule<IrCost>({
  id: 'cost.exile-this-from-hand',
  family: 'cost',
  leading: ['exile'],
  cites: ['CR 113.6b (Abilities)', 'CR 118.3 (Costs)', 'CR 406.1 (Exile)'],
  examples: ['Exile this card from your hand', 'exile ~ from your hand'],
  rejects: [
    'Exile this card from your graveyard',
    'Exile a card from your hand',
    'Exile this card from an opponent’s hand',
    'Exile this card from your hand and',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/exile (?:this card|~) from your hand(?![\p{L}\p{N}'’])(?!\s+and)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'exileThisFromHand', span: r.value.span, rule: 'cost.exile-this-from-hand' },
      pos: r.pos,
    };
  },
});

/**
 * `cost.exile-graveyard-cards`: "Exile two creature cards from your graveyard" (CR 118.1, 406.1, 701.13a: the player exiles that many cards of the kind from their own
 * graveyard as a cost; the cards are chosen as the ability is activated). The engine's `exileFromGraveyard` cost, of an ordinary activated ability; "from a single graveyard"
 * (Night Soil, CR 404.1) its `singleGraveyard`. Not read: another zone
 * or player, "this card" (`cost.exile-this`), no count, a count of zero, a card that is not of a type ("Exile a card from your graveyard" is read: any card).
 */
export const COST_EXILE_GRAVEYARD_CARDS = defineRule<IrCost>({
  id: 'cost.exile-graveyard-cards',
  family: 'cost',
  leading: ['exile'],
  cites: ['CR 118.1 (Costs)', 'CR 406.1 (Exile)', 'CR 701.13a (Exile)'],
  examples: [
    'Exile two creature cards from your graveyard',
    'exile a creature card from your graveyard',
    'Exile three cards from your graveyard',
    // Issue 102 (Necropolis Fiend): as many cards as the X announced for the ability.
    'Exile X cards from your graveyard',
    'exile x creature cards from your graveyard',
    // CR 107.3a, 202.3 (Osgir, the Reconstructor): the card's mana value is the X announced for the ability.
    'Exile an artifact card with mana value X from your graveyard',
    'exile a creature card with mana value x from your graveyard',
    // Tawnos, Solemn Survivor (CR 205.2a): a card of either of two types.
    'Exile an artifact or creature card from your graveyard',
    // Night Soil (CR 404.1): two or more cards of any one player's graveyard.
    'Exile two creature cards from a single graveyard',
  ],
  rejects: [
    'Exile two creature cards from an opponent’s graveyard',
    'Exile two creature cards from your hand',
    'Exile cards from your graveyard',
    'Exile Y cards from your graveyard',
    'Exile zero cards from your graveyard',
    'Exile ~ from your graveyard',
    'Exile two creature cards from your graveyard and',
    'Exile two creature cards',
    'Exile an artifact card with mana value Y from your graveyard',
    'Exile an artifact card with mana value 3 from your graveyard',
    'Exile an artifact or creature or land card from your graveyard',
    'Exile an artifact or card from your graveyard',
    'Exile a creature card from a single graveyard',
    'Exile X cards from a single graveyard',
    'Exile two creature cards from a single graveyard and',
    'Exile two creature cards from graveyards',
  ],
  parse: (ctx, pos) => {
    // One pattern, so that a line that is not this cost ("Exile a card from your hand") records nothing of it.
    const r = spanned(
      pattern(
        /exile (an?|one|two|three|four|five|six|seven|eight|nine|x|[1-9]\d*) ((?:artifact |creature |land |enchantment |planeswalker |instant |sorcery |battle )(?:or (?:artifact |creature |land |enchantment |planeswalker |instant |sorcery |battle ))?)?cards?( with mana value x)? from (your|a single) graveyard(?![\p{L}\p{N}'’])(?!\s+and)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const words: Readonly<Record<string, number>> = {
      a: 1,
      an: 1,
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
      eight: 8,
      nine: 9,
    };
    const said = (r.value.value[1] ?? '').toLowerCase();
    const isX = said === 'x';
    const value = isX ? 1 : (words[said] ?? Number(said));
    if (!(value >= 1)) return fail(ctx, pos);
    // "Exile an artifact or creature card from your graveyard" (Tawnos, Solemn Survivor; CR 205.2a): a card of either type, the filter's `anyOf`.
    const types = (r.value.value[2] ?? '')
      .trim()
      .toLowerCase()
      .split(/ or /)
      .filter((t) => t !== '');
    const type = types.length === 1 ? (types[0] ?? '') : '';
    const either = types.length === 2;
    // "with mana value X" reads the X announced for the ability: one card, so not with "X cards" (CR 107.3a, 202.3).
    const valueIsX = r.value.value[3] !== undefined;
    if (valueIsX && (isX || value !== 1)) return fail(ctx, pos);
    // "from a single graveyard" (Night Soil, CR 404.1): a fixed number of two or more cards, of any one player's graveyard.
    const single = (r.value.value[4] ?? '').toLowerCase() === 'a single';
    if (single && (isX || valueIsX || value < 2)) return fail(ctx, pos);
    const count: IrAmount = isX
      ? { kind: 'x', span: r.value.span }
      : { kind: 'number', value, span: r.value.span };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        ...(type === '' ? {} : { types: [type] }),
        ...(either ? { anyOf: types.map((t): IrFilter => ({ types: [t], raw: t })) } : {}),
        ...(valueIsX ? { manaValueX: true as const } : {}),
        raw: ctx.text.slice(pos, r.pos),
      },
      count,
      upTo: false,
      plural: isX || value > 1,
      other: false,
      span: r.value.span,
      rule: 'cost.exile-graveyard-cards',
    };
    return {
      ok: true,
      value: {
        kind: 'exile',
        what,
        ...(single ? { singleGraveyard: true as const } : {}),
        span: r.value.span,
        rule: 'cost.exile-graveyard-cards',
      },
      pos: r.pos,
    };
  },
});

/** `cost.exile-any-hand`: "exile any number of blue cards from your hand" as an optional spell additional cost. */
export const COST_EXILE_ANY_HAND = defineRule<IrCost>({
  id: 'cost.exile-any-hand',
  family: 'cost',
  leading: ['exile'],
  cites: ['CR 118.8 (Costs)', 'CR 406.1 (Exile)', 'CR 701.13a (Exile)'],
  examples: ['exile any number of blue cards from your hand'],
  rejects: [
    'exile any number of blue cards from your graveyard',
    'exile any number of creatures from your hand',
    'exile any number of blue cards from your hand and',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /exile any number of (?:(white|blue|black|red|green) )?cards from your hand(?![\p{L}\p{N}'’])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const color = r.value.value[1]?.toLowerCase();
    const span = r.value.span;
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        ...(color === undefined ? {} : { colors: [color] }),
        zone: 'hand',
        card: true,
        raw: ctx.text.slice(pos, r.pos),
      },
      anyNumber: true,
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: 'cost.exile-any-hand',
    };
    return {
      ok: true,
      value: { kind: 'exileFromHand', what, span, rule: 'cost.exile-any-hand' },
      pos: r.pos,
    };
  },
});

/**
 * `cost.exile-hand-card`: "Exile a nonland card from your hand" (Jhoira of the Ghitu; CR 118.3, 602.2b, 406.1): the player exiles one card of their hand of the kind named as the cost of an
 * ordinary activated ability, chosen as it is activated; "the exiled card" of the effect is that card in exile (CR 400.7). The engine's `exileHandCards`. Not read: more than one card,
 * "any number" (`cost.exile-any-hand`), "this card" (`cost.exile-this-from-hand`), another zone, a color, another cost joined by "and".
 */
export const COST_EXILE_HAND_CARD = defineRule<IrCost>({
  id: 'cost.exile-hand-card',
  family: 'cost',
  leading: ['exile'],
  cites: ['CR 118.3 (Costs)', 'CR 602.2b (Activating Activated Abilities)', 'CR 406.1 (Exile)'],
  examples: [
    'Exile a nonland card from your hand',
    'exile a creature card from your hand',
    'Exile a card from your hand',
  ],
  rejects: [
    'Exile two cards from your hand',
    'Exile a nonland card from your graveyard',
    'Exile a nonland card from your hand and',
    'Exile a blue card from your hand',
    'Exile this card from your hand',
    'Exile a nonland card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /exile an? (?:(nonland|artifact|creature|land|enchantment|planeswalker|instant|sorcery|battle) )?card from your hand(?![\p{L}\p{N}'’])(?!\s+and)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const word = r.value.value[1]?.toLowerCase();
    const span = r.value.span;
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        ...(word === undefined
          ? {}
          : word === 'nonland'
            ? { notTypes: ['land'] }
            : { types: [word] }),
        raw: ctx.text.slice(pos, r.pos),
      },
      count: { kind: 'number', value: 1, span },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: 'cost.exile-hand-card',
    };
    return {
      ok: true,
      value: { kind: 'exileFromHand', what, span, rule: 'cost.exile-hand-card' },
      pos: r.pos,
    };
  },
});

/**
 * `cost.exile-any-graveyard`: "exile any number of creature cards from your graveyard" as a spell additional cost (Gorex, the Tombshell; CR 118.8, 601.2b): any
 * number of cards of one kind, none too, the engine's `exileAnyFromGraveyard`.
 */
export const COST_EXILE_ANY_GRAVEYARD = defineRule<IrCost>({
  id: 'cost.exile-any-graveyard',
  family: 'cost',
  leading: ['exile'],
  cites: ['CR 118.8 (Costs)', 'CR 406.1 (Exile)', 'CR 701.13a (Exile)'],
  examples: [
    'exile any number of creature cards from your graveyard',
    'exile any number of cards from your graveyard',
  ],
  rejects: [
    'exile any number of creature cards from your hand',
    'exile any number of creatures from your graveyard',
    'exile any number of creature cards from your graveyard and',
    'exile any number of artifact or creature cards from your graveyard',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /exile any number of (?:(artifact|creature|land|enchantment|planeswalker|instant|sorcery|battle) )?cards from your graveyard(?![\p{L}\p{N}'’])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const type = r.value.value[1]?.toLowerCase();
    const span = r.value.span;
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        ...(type === undefined ? {} : { types: [type] }),
        raw: ctx.text.slice(pos, r.pos),
      },
      anyNumber: true,
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: 'cost.exile-any-graveyard',
    };
    return {
      ok: true,
      value: { kind: 'exileAnyFromGraveyard', what, span, rule: 'cost.exile-any-graveyard' },
      pos: r.pos,
    };
  },
});

export const HOFRI_COST_RULES = [
  COST_DISCARD_THIS,
  COST_EXILE_THIS_FROM_GRAVEYARD,
  COST_EXILE_THIS_FROM_HAND,
  COST_EXILE_THIS,
  COST_EXILE_GRAVEYARD_CARDS,
  COST_EXILE_ANY_HAND,
  COST_EXILE_HAND_CARD,
  COST_EXILE_ANY_GRAVEYARD,
];
