/**
 * Conditions about the state of the game (stage P28, D-131): a designation a player has ("if you're the monarch",
 * CR 725.1) and an amount of the game compared with a number ("if you have seven or more creature cards in your
 * graveyard", "if creatures you control have total power 8 or greater", "if an opponent controls more creatures than
 * you"). They are read after the "if" of an intervening "if" (CR 603.4: checked as the ability triggers and again as
 * it resolves) and of a sentence of a body ("If you're the monarch, create a 4/4 Dragon token instead.", CR 608.2c:
 * checked as that instruction runs). The amounts are those of the amount family (`amount/count.ts`): one phrase for
 * what is counted, whatever the condition.
 */
import {
  choice,
  fail,
  literal,
  map,
  type Parser,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrAmount, IrComparison, IrCondition, IrNoun } from '../../ir/types';
import { counted, countedAre } from '../amount/count';
import { quantity } from '../amount/index';
import { defineRule, spanned } from '../registry';

function condition(
  rule: string,
  start: number,
  end: number,
  test: IrCondition['test'],
): IrCondition {
  return { kind: 'condition', test, span: { start, end }, rule };
}

/** "thirty": the one number word above twenty that a count of counters uses (Lux Artillery); `quantity` reads one to twenty and one hundred. */
const THIRTY: Parser<number> = map(pattern(/thirty(?![\p{L}\p{N}])/iu), () => 30);

/** "N or more", "N or greater", "N or less", "N or fewer": the comparison of a whole number (CR 107.1). With `wide`, "thirty" too. */
function numberCompare(wide = false): Parser<IrComparison> {
  return map(
    sequence(
      satisfy(wide ? choice(THIRTY, quantity) : quantity, (n) => n >= 1),
      pattern(/ or (more|greater|less|fewer)(?![\p{L}\p{N}])/iu),
    ),
    ([value, word]): IrComparison => ({
      cmp: ['more', 'greater'].includes((word[1] ?? '').toLowerCase()) ? 'atLeast' : 'atMost',
      value,
    }),
  );
}

const AS_TURN_BEGAN = /you were the monarch as the turn began(?![\p{L}\p{N}])/iu;

const DESIGNATION =
  /(?:(you(?:['’]re| are)(?: not)?|you aren['’]t|an opponent is|a player is) the monarch|(you have|you don['’]t have|an opponent has|a player has) the city['’]s blessing|(you have|you don['’]t have|an opponent has|a player has) the initiative|(there is no) monarch|(you have|you don['’]t have|an opponent has|a player has) an enduring story)(?![\p{L}\p{N}])/iu;

/**
 * `condition.designation`: "you're the monarch", "you are the monarch", "an opponent is the monarch", "a player is
 * the monarch", and the negatives "you're not the monarch", "you aren't the monarch" (CR 725.1: the monarch is a
 * designation a player has, not an object; only one player has it, CR 725.3). Also the city's blessing (CR 702.131c,
 * D-264: a designation any number of players may have): "you have the city's blessing", "you don't have the city's
 * blessing", "an opponent has the city's blessing", "a player has the city's blessing". "You" is the controller of the
 * ability, "an opponent" any opponent, "a player" any player: the engine's `playerHasDesignation` holds when the holder
 * is one of the players the selector names. Nobody has it until an effect gives it (CR 725.1).
 */
export const CONDITION_DESIGNATION = defineRule<IrCondition>({
  id: 'condition.designation',
  family: 'condition',
  leading: ['you', 'you’re', "you're", 'an', 'a', 'there'],
  cites: [
    'CR 725.1 (The Monarch)',
    'CR 725.3 (The Monarch)',
    'CR 702.131c (Ascend)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: [
    "you're the monarch",
    'you’re the monarch',
    'you are the monarch',
    'an opponent is the monarch',
    'a player is the monarch',
    "you're not the monarch",
    "you aren't the monarch",
    'you are not the monarch',
    // D-264 (CR 702.131c): the city's blessing.
    "you have the city's blessing",
    'you have the city’s blessing',
    "you don't have the city's blessing",
    'you don’t have the city’s blessing',
    "an opponent has the city's blessing",
    "a player has the city's blessing",
    // Storied (Dain): the enduring story.
    'you have an enduring story',
    "you don't have an enduring story",
    // Sarevok's Tome (CR 726.1): the initiative.
    'you have the initiative',
    'an opponent has the initiative',
    'you were the monarch as the turn began',
    "you don't have the initiative",
    // Archivist of Gondor, Crown of Gondor (CR 725.1, 603.4): nobody is the monarch, the negation of "a player is the monarch".
    'there is no monarch',
  ],
  rejects: [
    'there is no monarch of the realm',
    "there's no monarch",
    'there is no city’s blessing',
    'you become the monarch',
    "you're the monarch.",
    "you're monarch",
    'you are the initiative',
    'an opponent is not the monarch',
    'each opponent is the monarch',
    'target player is the monarch',
    "you're the monarch of the realm",
    'the monarch',
    "you have the city's blessing for the rest of the game",
    "you has the city's blessing",
    "you have city's blessing",
    "you have the city's blessings",
    "an opponent doesn't have the city's blessing",
    "each opponent has the city's blessing",
    'you have the blessing',
    'you have enduring story',
    'you have an enduring story for the rest of the game',
    'you have an enduring stories',
    'you have initiative',
    'the initiative',
  ],
  parse: (ctx, pos) => {
    // "you were the monarch as the turn began" (Knights of the Black Rose): the holder when the turn started.
    const began = spanned(pattern(AS_TURN_BEGAN))(ctx, pos);
    if (began.ok) {
      const who: IrNoun = {
        kind: 'noun',
        det: 'you',
        filter: { raw: 'you' },
        upTo: false,
        plural: false,
        other: false,
        span: began.value.span,
        rule: 'condition.designation',
      };
      const value = condition('condition.designation', pos, began.pos, {
        kind: 'designation',
        who,
        designation: 'monarch',
        asTurnBegan: true,
      });
      return { ok: true, value, pos: began.pos };
    }
    const r = spanned(pattern(DESIGNATION))(ctx, pos);
    if (!r.ok) return r;
    const blessing = r.value.value[2] !== undefined;
    // Sarevok's Tome (CR 726.1): "you have the initiative", the designation of at most one player.
    const initiative = r.value.value[3] !== undefined;
    // Storied (Dain): "you have an enduring story", the designation of any number of players.
    const story = r.value.value[5] !== undefined;
    const words = (
      r.value.value[1] ??
      r.value.value[2] ??
      r.value.value[3] ??
      r.value.value[4] ??
      r.value.value[5] ??
      ''
    ).toLowerCase();
    const det = words.startsWith('you')
      ? 'you'
      : words.startsWith('an opponent')
        ? 'eachOpponent'
        : 'eachPlayer';
    const span = r.value.span;
    const who: IrNoun = {
      kind: 'noun',
      det,
      filter: { raw: det === 'you' ? 'you' : det === 'eachOpponent' ? 'an opponent' : 'a player' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: 'condition.designation',
    };
    const has = condition('condition.designation', pos, r.pos, {
      kind: 'designation',
      who,
      designation: blessing
        ? 'citysBlessing'
        : initiative
          ? 'initiative'
          : story
            ? 'enduringStory'
            : 'monarch',
    });
    const negative = /(?: not|aren['’]t|don['’]t have|there is no)$/.test(words);
    return {
      ok: true,
      value: negative
        ? condition('condition.designation', pos, r.pos, { kind: 'not', term: has })
        : has,
      pos: r.pos,
    };
  },
});

/**
 * `condition.amount-count`: "you have seven or more creature cards in your graveyard", "you have three or more
 * cards in your hand" (CR 603.4): a count of the cards you have in a zone compared with a number. The count is the
 * one of "the number of ...", `countOf`, worked out when the condition is read. The engine's `amountIs`.
 */
export const CONDITION_AMOUNT_COUNT = defineRule<IrCondition>({
  id: 'condition.amount-count',
  family: 'condition',
  leading: ['you', 'there'],
  cites: ['CR 603.4 (Handling Triggered Abilities)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'you have seven or more creature cards in your graveyard',
    'you have 3 or more cards in your hand',
    'you have two or fewer cards in your hand',
    'you have four or more Zombie cards in your graveyard',
    // Stage P36 (D-178): the same count said of the game ("Threshold").
    'there are seven or more cards in your graveyard',
    'there are four or more creature cards in your graveyard',
    // Negative Zone Portal: a kind of card exiled with ~ (the plain "cards" is `condition.n-cards-exiled-with-self`'s).
    'there are four or more creature cards exiled with ~',
  ],
  rejects: [
    'you have seven or more',
    'you have seven creature cards in your graveyard',
    'you have zero or more cards in your hand',
    'you have seven or more creature cards',
    'you have two or more opponents',
    'you have seven or more life',
    'you control seven or more creatures',
    'you have seven or more creature cards in your graveyard.',
    'you have more cards in your hand than each opponent',
    'there are seven or more',
    'there are seven cards in your graveyard',
    'there is one or more card in your graveyard',
    'there are seven or more creature cards',
    'there are seven or more cards in a graveyard',
    'there are four or more cards exiled with ~',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      choice(literal('you have '), literal('there are ')),
      numberCompare(),
      literal(' '),
      counted('condition.amount-count', true),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, compare, , of] = r.value;
    // Only cards in a zone: "you have seven or more creatures" is not English; a controlled group is "you control".
    if (of.filter.card !== true) return fail(ctx, pos);
    // "there are four or more cards exiled with ~" is `condition.n-cards-exiled-with-self`'s (River Song's Diary): the cards a linked ability exiled, which "them" names after it.
    // A kind of card ("four or more creature cards exiled with ~", Negative Zone Portal) stays this rule's.
    if (
      of.filter.exiledWithSelf === true &&
      /^there are [^ ]+ or more cards exiled with ~/iu.test(ctx.text.slice(pos))
    ) {
      return fail(ctx, pos);
    }
    const amount: IrAmount = { kind: 'countOf', of, span: of.span };
    return {
      ok: true,
      value: condition('condition.amount-count', pos, r.pos, { kind: 'amountIs', amount, compare }),
      pos: r.pos,
    };
  },
});

/**
 * `condition.amount-count-are`: "seven or more land cards are in your graveyard" (Scouring Swarm, CR 603.4, 608.2c): the count of `condition.amount-count`, said with the cards first and
 * "are in" a zone. The engine's `amountIs` of the `countOf` those cards. Not read: "there are" or "you have" (the other rule), one card ("is in"), a number with no "or more".
 */
export const CONDITION_AMOUNT_COUNT_ARE = defineRule<IrCondition>({
  id: 'condition.amount-count-are',
  family: 'condition',
  leading: [],
  cites: ['CR 603.4 (Handling Triggered Abilities)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'seven or more land cards are in your graveyard',
    'four or more creature cards are in your graveyard',
    '3 or more cards are in your graveyard',
    'two or fewer cards are in your hand',
  ],
  rejects: [
    'seven or more land cards are in your graveyard.',
    'seven land cards are in your graveyard',
    'zero or more land cards are in your graveyard',
    'seven or more land cards are in a graveyard',
    'seven or more land cards in your graveyard',
    'seven or more land cards are on the battlefield',
    'seven or more creatures are in your graveyard',
    'there are seven or more land cards in your graveyard',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      numberCompare(),
      literal(' '),
      countedAre('condition.amount-count-are'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [compare, , of] = r.value;
    if (of.filter.card !== true) return fail(ctx, pos);
    const amount: IrAmount = { kind: 'countOf', of, span: of.span };
    return {
      ok: true,
      value: condition('condition.amount-count-are', pos, r.pos, {
        kind: 'amountIs',
        amount,
        compare,
      }),
      pos: r.pos,
    };
  },
});

/**
 * `condition.total-stat`: "creatures you control have total power 8 or greater", "creatures you control have total
 * toughness 10 or greater" (CR 208.1: the sum of the stat over the group, now; a creature with no such stat counts
 * nothing). The engine's `amountIs` of an `aggregate`.
 */
export const CONDITION_TOTAL_STAT = defineRule<IrCondition>({
  id: 'condition.total-stat',
  family: 'condition',
  leading: [],
  cites: ['CR 208.1 (Power/Toughness)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'creatures you control have total power 8 or greater',
    'creatures you control have total toughness 10 or greater',
    'Dragons you control have total power 12 or greater',
    'creatures you control have total power 3 or less',
  ],
  rejects: [
    'creatures you control have total power',
    'creatures you control have total power 8',
    'creatures you control have total mana value 8 or greater',
    'creatures you control has total power 8 or greater',
    'creatures have total power 8 or greater',
    'you have total power 8 or greater',
    'creatures you control have total power 8 or greater.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      counted('condition.total-stat', true),
      pattern(/ have total (power|toughness) /iu),
      numberCompare(),
    )(ctx, pos);
    if (!r.ok) return r;
    const [of, stat, compare] = r.value;
    const span = { start: pos, end: r.pos };
    const amount: IrAmount = {
      kind: 'aggregate',
      how: 'total',
      stat: (stat[1] ?? '').toLowerCase() as 'power' | 'toughness',
      of,
      span,
    };
    return {
      ok: true,
      value: condition('condition.total-stat', pos, r.pos, { kind: 'amountIs', amount, compare }),
      pos: r.pos,
    };
  },
});

/**
 * `condition.counters-among`: "there are thirty or more counters among artifacts and creatures you control" (Lux Artillery, CR 122.1, 603.4): the counters of every kind on the objects a
 * group names, added together, compared with a number. The engine's `amountIs` of an `aggregate` of the stat `counters`, read as the ability triggers and again as it resolves
 * (CR 603.4). Not read: "a" counter, a kind of counter ("+1/+1 counters"), a number alone, a group that is not plural, more words after the group.
 */
export const CONDITION_COUNTERS_AMONG = defineRule<IrCondition>({
  id: 'condition.counters-among',
  family: 'condition',
  leading: ['there'],
  cites: ['CR 122.1 (Counters)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'there are thirty or more counters among artifacts and creatures you control',
    'there are 30 or more counters among creatures you control',
    'there are five or fewer counters among permanents you control',
  ],
  rejects: [
    'there are thirty or more counters',
    'there are thirty counters among artifacts and creatures you control',
    'there are thirty or more +1/+1 counters among creatures you control',
    'there is one or more counter among creatures you control',
    'there are thirty or more counters among artifacts and creatures you control.',
    'there are zero or more counters among creatures you control',
    'you have thirty or more counters among creatures you control',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('there are '),
      numberCompare(true),
      literal(' counters among '),
      counted('condition.counters-among', true),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, compare, , of] = r.value;
    const span = { start: pos, end: r.pos };
    const amount: IrAmount = { kind: 'aggregate', how: 'total', stat: 'counters', of, span };
    return {
      ok: true,
      value: condition('condition.counters-among', pos, r.pos, {
        kind: 'amountIs',
        amount,
        compare,
      }),
      pos: r.pos,
    };
  },
});

const OPPONENT_HAS_MORE =
  /an opponent (?:has more (life|cards in hand)|controls (?:at least (two|three|four|five|[2-9]) )?more (creatures|lands)) than you(?![\p{L}\p{N}])/iu;

/** The margin of "at least two more lands than you" (Isolated Watchtower): a number word or a digit from 2. */
const MARGIN: Readonly<Record<string, number>> = { two: 2, three: 3, four: 4, five: 5 };

/**
 * `condition.opponent-has-more`: "an opponent controls more creatures than you", "an opponent controls more lands than you" (Hylda group 3, Loyal Warhound), "an opponent has more life than
 * you", "an opponent has more cards in hand than you" (CR 102.2, 603.4): at least one opponent has more than the
 * controller of the ability, now. The engine's `amountIs` of `opponentsWithMore` that is at least 1. "An opponent controls at least two more lands than you" (Isolated Watchtower, CR 602.5b):
 * more by at least that margin (`by`), for creatures and lands.
 */
export const CONDITION_OPPONENT_HAS_MORE = defineRule<IrCondition>({
  id: 'condition.opponent-has-more',
  family: 'condition',
  leading: ['an'],
  cites: ['CR 102.2 (Players)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'an opponent controls more creatures than you',
    'an opponent controls more lands than you',
    'an opponent has more life than you',
    'an opponent has more cards in hand than you',
    // Isolated Watchtower (CR 602.5b): the opponent's lands exceed the controller's by at least two.
    'an opponent controls at least two more lands than you',
    'an opponent controls at least 3 more creatures than you',
  ],
  rejects: [
    'an opponent controls at least one more land than you',
    'an opponent controls at least two more lands',
    'an opponent has at least two more life than you',
    'each opponent controls at least two more lands than you',
    'an opponent controls more creatures',
    'an opponent has more life',
    'an opponent has more lands than you',
    'an opponent controls more lands than each other player',
    'each opponent has more life than you',
    'an opponent has fewer cards in hand than you',
    'an opponent controls more creatures than each other player',
    'an opponent controls more creatures than you.',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(OPPONENT_HAS_MORE))(ctx, pos);
    if (!r.ok) return r;
    const word = (r.value.value[1] ?? r.value.value[3] ?? '').toLowerCase();
    const margin = r.value.value[2]?.toLowerCase();
    const by = margin === undefined ? undefined : (MARGIN[margin] ?? Number(margin));
    const stat =
      word === 'life'
        ? 'life'
        : word === 'creatures'
          ? 'creatures'
          : word === 'lands'
            ? 'lands'
            : 'cardsInHand';
    const amount: IrAmount = {
      kind: 'opponentsWithMore',
      stat,
      ...(by === undefined ? {} : { by }),
      span: r.value.span,
    };
    return {
      ok: true,
      value: condition('condition.opponent-has-more', pos, r.pos, {
        kind: 'amountIs',
        amount,
        compare: { cmp: 'atLeast', value: 1 },
      }),
      pos: r.pos,
    };
  },
});

/**
 * `condition.you-have-more-life`: "you have more life than an opponent" (Survival Cache; CR 102.2, 119.1): at least one opponent still in the game has less life than the controller of
 * the ability, now. The engine's `amountIs` of `opponentsWithMore` life with `fewer`, at least 1.
 */
export const CONDITION_YOU_HAVE_MORE_LIFE = defineRule<IrCondition>({
  id: 'condition.you-have-more-life',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 102.2 (Players)', 'CR 119.1 (Life)'],
  examples: ['you have more life than an opponent'],
  rejects: [
    'you have more life than each opponent',
    'you have more life than an opponent does',
    'you have more life than a player',
    'you have more cards in hand than an opponent',
    'you have less life than an opponent',
    'you have more life',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/you have more life than an opponent(?![\p{L}\p{N}])(?!\s+does)/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: condition('condition.you-have-more-life', pos, r.pos, {
        kind: 'amountIs',
        amount: { kind: 'opponentsWithMore', stat: 'life', fewer: true, span: r.value.span },
        compare: { cmp: 'atLeast', value: 1 },
      }),
      pos: r.pos,
    };
  },
});

/**
 * `condition.opponent-cards-in-graveyard`: "an opponent has seven or more cards in their graveyard" (Into the Story; CR 404.1, 102.2, 603.4): some opponent's graveyard holds that
 * many cards, each opponent's own graveyard counted on its own, now. The engine's `cardsInGraveyard` of `player: 'anOpponent'`. Not read: a kind of card ("creature cards"), "each
 * opponent", "your opponents have", the sum of the graveyards, "a player", a count of one or none, a trailing period.
 */
export const CONDITION_OPPONENT_CARDS_IN_GRAVEYARD = defineRule<IrCondition>({
  id: 'condition.opponent-cards-in-graveyard',
  family: 'condition',
  leading: ['an'],
  cites: [
    'CR 404.1 (Graveyard)',
    'CR 102.2 (Players)',
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 601.2f (Casting Spells)',
  ],
  examples: [
    'an opponent has seven or more cards in their graveyard',
    'an opponent has 7 or more cards in their graveyard',
    'an opponent has three or fewer cards in their graveyard',
  ],
  rejects: [
    'an opponent has seven or more creature cards in their graveyard',
    'an opponent has seven or more cards in your graveyard',
    'an opponent has seven or more cards in a graveyard',
    'an opponent has seven cards in their graveyard',
    'an opponent has seven or more cards in their library',
    'each opponent has seven or more cards in their graveyard',
    'a player has seven or more cards in their graveyard',
    'an opponent has seven or more cards in their graveyard.',
    'an opponent has zero or more cards in their graveyard',
    'an opponent has more cards in their graveyard than you',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('an opponent has '),
      numberCompare(),
      pattern(/ cards in their graveyard(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: condition('condition.opponent-cards-in-graveyard', pos, r.pos, {
        kind: 'cardsInGraveyard',
        compare: r.value[1],
        player: 'anOpponent',
      }),
      pos: r.pos,
    };
  },
});

/**
 * `condition.no-cards-in-that-graveyard`: "no cards are in that graveyard" (Nezumi Graverobber; CR 404.1, 608.2c): the graveyard of the owner of the card an earlier sentence exiled
 * from it. Lowered only after the exile of the one targeted graveyard card. Not read: a kind of card, a count, another graveyard, "there are".
 */
export const CONDITION_NO_CARDS_IN_THAT_GRAVEYARD = defineRule<IrCondition>({
  id: 'condition.no-cards-in-that-graveyard',
  family: 'condition',
  leading: ['no'],
  cites: ['CR 404.1 (Graveyard)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['no cards are in that graveyard'],
  rejects: [
    'no creature cards are in that graveyard',
    'no cards are in your graveyard',
    'no cards are in that library',
    'there are no cards in that graveyard',
    'no cards are in that graveyard.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/no cards are in that graveyard(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: condition('condition.no-cards-in-that-graveyard', pos, r.pos, {
        kind: 'noCardsInThatGraveyard',
      }),
      pos: r.pos,
    };
  },
});

/**
 * `condition.completed-dungeon`: "you've completed a dungeon", "you have completed a dungeon" (CR 309.7, 701.49c): the player has completed a dungeon at some time in the game. The
 * engine's `completedDungeon`. Not read: another player, "a dungeon" counted ("two dungeons"), a named dungeon, "this turn".
 */
export const CONDITION_COMPLETED_DUNGEON = defineRule<IrCondition>({
  id: 'condition.completed-dungeon',
  family: 'condition',
  leading: ['you', 'you’ve', "you've"],
  cites: ['CR 309.7 (Dungeons)', 'CR 701.49c (Venture)'],
  examples: [
    "you've completed a dungeon",
    'you’ve completed a dungeon',
    'you have completed a dungeon',
  ],
  rejects: [
    "you've completed two dungeons",
    "you've completed a dungeon this turn",
    "an opponent's completed a dungeon",
    "you've completed Undercity",
    "you've not completed a dungeon",
    'you completed a dungeon',
    'completed a dungeon',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/you(?:['’]ve| have) completed a dungeon(?![\p{L}\p{N}])(?! this turn)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const who: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: 'condition.completed-dungeon',
    };
    return {
      ok: true,
      value: condition('condition.completed-dungeon', pos, r.pos, {
        kind: 'completedDungeon',
        who,
      }),
      pos: r.pos,
    };
  },
});

/**
 * `condition.amount-count-battlefield`: "there are five or more other creatures on the battlefield" (Deathbringer Regent, CR 603.4, 608.2c, 109.4): the permanents of every player that match
 * the phrase, compared with a number, "other" leaving out the permanent with the ability. The count of `condition.amount-count` said of the battlefield. The engine's `amountIs` of a
 * `countOf`. Not read: a phrase naming a controller ("you control"), cards in a zone (the other rule), one permanent ("is"), a number with no "or more", no "on the battlefield".
 */
export const CONDITION_AMOUNT_COUNT_BATTLEFIELD = defineRule<IrCondition>({
  id: 'condition.amount-count-battlefield',
  family: 'condition',
  leading: ['there'],
  cites: [
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 109.4 (Controllers and Owners)',
  ],
  examples: [
    'there are five or more other creatures on the battlefield',
    'there are 3 or more creatures on the battlefield',
    'there are two or fewer artifacts on the battlefield',
  ],
  rejects: [
    'there are five or more other creatures',
    'there are five other creatures on the battlefield',
    'there are five or more creatures you control',
    'there are five or more creature cards in your graveyard',
    'there are five or more other creatures on the battlefield.',
    'there is one or more creature on the battlefield',
    'you have five or more creatures on the battlefield',
    'there are zero or more creatures on the battlefield',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('there are '),
      numberCompare(),
      literal(' '),
      counted('condition.amount-count-battlefield', true),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, compare, , of] = r.value;
    if (of.filter.card === true || of.filter.controller !== undefined) return fail(ctx, pos);
    if (!/ on the battlefield$/iu.test(of.filter.raw)) return fail(ctx, pos);
    const amount: IrAmount = { kind: 'countOf', of, span: of.span };
    return {
      ok: true,
      value: condition('condition.amount-count-battlefield', pos, r.pos, {
        kind: 'amountIs',
        amount,
        compare,
      }),
      pos: r.pos,
    };
  },
});

export const GAME_STATE_CONDITION_RULES = [
  CONDITION_COMPLETED_DUNGEON,
  CONDITION_DESIGNATION,
  CONDITION_AMOUNT_COUNT,
  CONDITION_AMOUNT_COUNT_ARE,
  CONDITION_AMOUNT_COUNT_BATTLEFIELD,
  CONDITION_OPPONENT_CARDS_IN_GRAVEYARD,
  CONDITION_NO_CARDS_IN_THAT_GRAVEYARD,
  CONDITION_TOTAL_STAT,
  CONDITION_COUNTERS_AMONG,
  CONDITION_OPPONENT_HAS_MORE,
  CONDITION_YOU_HAVE_MORE_LIFE,
];

/** The conditions a sentence of a body may start with: "If you're the monarch, ..." (CR 608.2c). */
export const LEAD_GAME_STATE_CONDITIONS = GAME_STATE_CONDITION_RULES.map((r) => r.id);
