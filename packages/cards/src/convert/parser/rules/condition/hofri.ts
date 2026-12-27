/**
 * Conditions of the Hofri Ghostforge deck (stage P68, D-229): "there are fewer than eight cards in your graveyard" (CR 404.1: the cards in a player's
 * graveyard). The engine's `cardsInGraveyard`, which reads the graveyard of the controller and no characteristic, so a static ability of layer 4 may have it.
 * Stage P73 (D-236): "your opponents control eight or more lands" (CR 109.4, 102.2), the engine's `amountIs` of a count of the lands all the opponents control.
 */
import { fail, literal, map, type Parser, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrComparison, IrCondition, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { NO_PARTS, permanentPhrase, toFilter, withoutZone } from '../noun/phrases';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule, spanned } from '../registry';

const COUNT: Parser<number> = satisfy(quantity, (n) => n >= 1);

/** "fewer than eight" is at most seven. ("N or more" is `condition.amount-count`'s, an amount comparison that a static ability of layer 4 may not read.) */
const COMPARE: Parser<IrComparison> = (ctx, pos) => {
  const r = pattern(/fewer than /iu)(ctx, pos);
  if (!r.ok) return r;
  const n = COUNT(ctx, r.pos);
  if (!n.ok) return n;
  return n.value < 2
    ? fail(ctx, pos)
    : { ok: true, value: { cmp: 'atMost', value: n.value - 1 }, pos: n.pos };
};

/**
 * `condition.cards-in-graveyard`: "there are fewer than eight cards in your graveyard" (CR 404.1). Not read:
 * a kind of card ("creature cards"), another player's graveyard, "at least", a number of one with "fewer than", a missing "there are".
 */
export const CONDITION_CARDS_IN_GRAVEYARD = defineRule<IrCondition>({
  id: 'condition.cards-in-graveyard',
  family: 'condition',
  leading: ['there'],
  cites: ['CR 404.1 (Graveyard)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    'there are fewer than eight cards in your graveyard',
    'there are fewer than 8 cards in your graveyard',
  ],
  rejects: [
    'there are fewer than eight creature cards in your graveyard',
    "there are fewer than eight cards in an opponent's graveyard",
    'there are fewer than eight cards in a graveyard',
    'there are at least eight cards in your graveyard',
    'there are eight or more cards in your graveyard',
    'there are fewer than one cards in your graveyard',
    'fewer than eight cards are in your graveyard',
    'there are eight cards in your graveyard',
    'there are fewer than eight cards in your graveyard.',
    'there are fewer than eight cards in your library',
  ],
  parse: (ctx, pos) => {
    const r = spanned((c, p) => {
      const head = pattern(/there are /iu)(c, p);
      if (!head.ok) return head;
      const compare = COMPARE(c, head.pos);
      if (!compare.ok) return compare;
      const tail = pattern(/ cards in your graveyard(?![\p{L}\p{N}])/iu)(c, compare.pos);
      return tail.ok ? { ok: true as const, value: compare.value, pos: tail.pos } : tail;
    })(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'cardsInGraveyard', compare: r.value.value },
        span: r.value.span,
        rule: 'condition.cards-in-graveyard',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.that-player-more-lands`: "that player controls more lands than you" (CR 603.4, 109.4: the intervening "if" of a trigger about a land that entered; "that
 * player" is the one who controls it) and, the Bruna deck, "that player controls more creatures than you". The engine's `subjectControllerHasMore` of `lands` or
 * `creatures`; in a trigger about a player ("at the beginning of each opponent's end step", CR 603.2b, 102.1) "that player" is the player of the event and the lowering
 * writes `triggerPlayerHasMore` (see `lowerCondition`). Not read: another count ("more cards in hand"), "at least as many", another
 * player than "that player", "you control fewer lands than that player".
 */
export const CONDITION_THAT_PLAYER_MORE_LANDS = defineRule<IrCondition>({
  id: 'condition.that-player-more-lands',
  family: 'condition',
  leading: ['that'],
  cites: ['CR 603.4 (Triggered Abilities)', 'CR 109.4 (Objects)', 'CR 305.1 (Lands)'],
  examples: [
    'that player controls more lands than you',
    'that player controls more creatures than you',
  ],
  rejects: [
    'that player controls more cards than you',
    'that player controls at least as many lands as you',
    'that player controls more lands than each opponent',
    'that player controls more lands than you.',
    'that player has more lands than you',
    'an opponent controls more lands than you',
    'you control fewer lands than that player',
    'that player controls more lands',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/that player controls more (lands|creatures) than you(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const stat = /^creatures$/i.test(r.value.value[1] ?? '')
      ? ('creatures' as const)
      : ('lands' as const);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'subjectControllerHasMore', stat },
        span: r.value.span,
        rule: 'condition.that-player-more-lands',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.opponents-control-at-least`: "your opponents control eight or more lands" (CR 109.4: the objects a player controls; CR 102.2: in a
 * game of more players every opponent is one, and the text says "your opponents", so their permanents are counted together, which is not "an
 * opponent controls", one opponent's, `condition.opponent-controls-at-least`). The engine's `amountIs` of a `countOf` of the matching permanents
 * with the opponents as their controllers, read through `controllerOf`. A count of one or more of a plural phrase that names no controller and no
 * "other" of its own. Not read: "at most", "fewer", "an opponent controls", "each opponent controls", "you control", a missing count or "or more".
 */
export const CONDITION_OPPONENTS_CONTROL_AT_LEAST = defineRule<IrCondition>({
  id: 'condition.opponents-control-at-least',
  family: 'condition',
  leading: ['your'],
  cites: ['CR 109.4 (Objects)', 'CR 102.2 (Players)', 'CR 614.12 (Replacement Effects)'],
  examples: [
    'your opponents control eight or more lands',
    'your opponents control four or more creatures',
    'your opponents control 8 or more lands',
    'your opponents control three or more nonbasic lands',
  ],
  rejects: [
    'your opponents control eight or more lands.',
    'your opponents control eight lands',
    'your opponents control eight or fewer lands',
    'your opponents control eight or more',
    'your opponents control eight or more land',
    'your opponents control eight or more other lands',
    'your opponents control eight or more lands you control',
    'your opponents control a land',
    'your opponents control zero or more lands',
    'your opponent controls eight or more lands',
    'an opponent controls eight or more lands',
    'each opponent controls eight or more lands',
    'you control eight or more lands',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('your opponents control '),
      spanned(COUNT),
      literal(' or more '),
      satisfy(
        map(permanentPhrase(true, 'all'), withoutZone),
        (filter) => filter.controller === undefined,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count, , filter] = r.value;
    const span = { start: pos, end: r.pos };
    const of: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...filter, controller: 'opponent' },
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: 'condition.opponents-control-at-least',
    };
    const amount: IrAmount = { kind: 'countOf', of, span };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'amountIs', amount, compare: { cmp: 'atLeast', value: count.value } },
        span,
        rule: 'condition.opponents-control-at-least',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.subtype-cards-in-graveyard`: "there are at least three Zombie creature cards in your graveyard" (Tomb Tyrant; CR 404.1, 205.3m, 602.5b): the creature cards of your
 * graveyard with the creature type number at least that many, as the condition is read (for an activation, before the costs are paid, so a creature sacrificed to pay does not
 * count). The engine's `cardsInGraveyard` with a filter. Not read: another graveyard, a kind with no creature type, a plural or lowercase type word, a count of one or none,
 * "or more", a singular "card", a trailing period.
 */
export const CONDITION_SUBTYPE_CARDS_IN_GRAVEYARD = defineRule<IrCondition>({
  id: 'condition.subtype-cards-in-graveyard',
  family: 'condition',
  leading: ['there'],
  cites: [
    'CR 404.1 (Graveyard)',
    'CR 205.3m (Subtypes)',
    'CR 602.5b (Activating Activated Abilities)',
  ],
  examples: [
    'there are at least three Zombie creature cards in your graveyard',
    'there are at least 2 Elf creature cards in your graveyard',
  ],
  rejects: [
    'there are at least three Zombie creature cards in a graveyard',
    "there are at least three Zombie creature cards in an opponent's graveyard",
    'there are at least three Zombie cards in your graveyard',
    'there are at least three Zombies creature cards in your graveyard',
    'there are at least three zombie creature cards in your graveyard',
    'there are at least one Zombie creature cards in your graveyard',
    'there are at least three Zombie creature card in your graveyard',
    'there are three or more Zombie creature cards in your graveyard',
    'there are at least three Zombie creature cards in your graveyard.',
    'there are at least three Zombie creature cards in your library',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        pattern(/there are at least /iu),
        satisfy(quantity, (n) => n >= 2),
        literal(' '),
        satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
        pattern(/ creature cards in your graveyard(?![\p{L}\p{N}])/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count, , subtype] = r.value.value;
    const { span } = r.value;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        ...toFilter(
          'graveyard',
          { ...NO_PARTS, types: ['creature'] },
          `${subtype.subtype} creature cards`,
        ),
        card: true,
        subtypes: [subtype.subtype],
      },
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: 'condition.subtype-cards-in-graveyard',
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'cardsInGraveyard', compare: { cmp: 'atLeast', value: count }, noun },
        span,
        rule: 'condition.subtype-cards-in-graveyard',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.that-player-has-most`: "that player has more cards in hand than each other player", "that player controls more lands than each other player", "that player has
 * more life than each other player" (Battle Angels of Tyr; CR 608.2c, 402.1, 119.1, 109.4). The engine's `triggerPlayerHasMost`: a tie is not more. Not read: "than you",
 * "than each opponent", another stat, another player.
 */
export const CONDITION_THAT_PLAYER_HAS_MOST = defineRule<IrCondition>({
  id: 'condition.that-player-has-most',
  family: 'condition',
  leading: ['that'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 402.1 (Hand)', 'CR 119.1 (Life)'],
  examples: [
    'that player has more cards in hand than each other player',
    'that player controls more lands than each other player',
    'that player has more life than each other player',
  ],
  rejects: [
    'that player has more cards in hand than each opponent',
    'that player controls more creatures than each other player',
    'that player has more cards than each other player',
    'that player controls more life than each other player',
    'that player has more lands than each other player',
    'that player has less life than each other player',
    'you have more life than each other player',
    'that player has more life than each other player you know',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /that player (has more (cards in hand|life)|controls more (lands)) than each other player(?![\p{L}\p{N}])(?!\s+you\b)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const words = (r.value.value[2] ?? r.value.value[3] ?? '').toLowerCase();
    const stat =
      words === 'lands'
        ? ('lands' as const)
        : words === 'life'
          ? ('life' as const)
          : ('cardsInHand' as const);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'thatPlayerHasMost', stat },
        span: r.value.span,
        rule: 'condition.that-player-has-most',
      },
      pos: r.pos,
    };
  },
});

export const HOFRI_CONDITION_RULES = [
  CONDITION_CARDS_IN_GRAVEYARD,
  CONDITION_SUBTYPE_CARDS_IN_GRAVEYARD,
  CONDITION_THAT_PLAYER_MORE_LANDS,
  CONDITION_THAT_PLAYER_HAS_MOST,
  CONDITION_OPPONENTS_CONTROL_AT_LEAST,
];
