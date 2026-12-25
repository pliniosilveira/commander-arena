/**
 * Effect rules of the dice (D-271, CR 706): the instruction "roll a four-sided die". One die, rolled by the controller; the result is read by the
 * sentences after it ("If the result is 1, ..."), which the lowering joins to the roll.
 */
import { fail, literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { thoseCardsNoun } from '../amount/those-cards-value';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';

/** The sizes the number word of "a six-sided die" can name; any other size is written "a d7" or with digits. */
const SIDE_WORDS: Readonly<Record<string, number>> = {
  two: 2,
  four: 4,
  six: 6,
  eight: 8,
  ten: 10,
  twelve: 12,
  twenty: 20,
};

/** The most sides the engine rolls: a die is one draw of its seeded generator, which takes a bound up to 2^32. */
const MOST_SIDES = 4294967296;

/**
 * `effect.roll-die`: "roll a four-sided die", "roll a six-sided die", "roll an eight-sided die", "roll a d20" (CR 706.1, 706.1a: a die of N sides has N
 * equally likely outcomes numbered 1 to N). One die, rolled by the controller of the ability. "Roll two dice", "roll a die" (no size), "each player rolls",
 * a roll with a modifier or a reroll, "roll a d20 twice" and a die of fewer than two sides are other instructions and are not read.
 */
export const EFFECT_ROLL_DIE = defineRule<Clauses>({
  id: 'effect.roll-die',
  family: 'effect',
  leading: ['roll'],
  cites: [
    'CR 706.1 (Rolling a Die)',
    'CR 706.1a (Rolling a Die)',
    'CR 706.2 (Rolling a Die)',
    'CR 706.3b (Rolling a Die)',
  ],
  examples: [
    'roll a four-sided die',
    'Roll a six-sided die',
    'roll an eight-sided die',
    'roll a twenty-sided die',
    'roll a d20',
    'roll a d6',
    'roll a d100',
    'roll a 12-sided die',
  ],
  rejects: [
    'roll a die',
    'roll two dice',
    'roll two four-sided dice',
    'roll a four-sided die twice',
    'roll a d20 twice',
    'roll a d1',
    'roll a d0',
    'roll a one-sided die',
    'roll a 1-sided die',
    'roll an four-sided die',
    'roll a eight-sided die',
    'roll a four sided die',
    'roll a four-sided die and add 2',
    'roll a d',
    'roll a d20x',
    'roll a four-sided',
    'roll a d99999999999',
    'rolls a four-sided die',
    'you roll a four-sided die',
    'reroll a four-sided die',
    'roll the die',
    'roll another die',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `roll (?:a d(\\d+)|a (\\d+|two|four|six|ten|twelve|twenty)-sided die|an (eight)-sided die)${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value: match, span } = r.value;
    const written = (match[1] ?? match[2] ?? match[3] ?? '').toLowerCase();
    const sides = /^\d+$/u.test(written) ? Number(written) : SIDE_WORDS[written];
    if (sides === undefined || sides < 2 || sides > MOST_SIDES) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: [
        makeClause(
          'effect.roll-die',
          'roll',
          { sides: { kind: 'number', value: sides, span } },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.clash`: "clash with an opponent" (CR 701.30, 701.30b: choose an opponent; you and that opponent each reveal the top card of their library and may put it on the bottom, and
 * whoever revealed the card with the higher mana value wins). The controller clashes; "each player clashes", "clash with target opponent" and "clashes" are other instructions and are
 * not read. Who won is read by the sentence after it ("If you win, ...", `condition.you-win-clash`).
 */
export const EFFECT_CLASH = defineRule<Clauses>({
  id: 'effect.clash',
  family: 'effect',
  leading: ['clash'],
  cites: ['CR 701.30 (Clash)', 'CR 701.30b (Clash)'],
  examples: ['clash with an opponent', 'Clash with an opponent'],
  rejects: [
    'clash with target opponent',
    'clash with each opponent',
    'clash with a player',
    'clash',
    'clashes with an opponent',
    'each player clashes',
    'clash with an opponent and draw a card',
    'clash with an opponents',
    'clash with an opponent twice',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`clash with an opponent${BOUNDARY}`, 'iu')))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.clash', 'clash', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.flip-coin`: "flip a coin" (CR 705.2: for an effect that does not only care about heads or tails, the player who flips calls heads or tails and wins the flip when the
 * call matches the result; "whenever you win a coin flip" reads it). The controller flips one coin. Not read: another number of coins ("flip two coins"), another player ("target
 * opponent flips a coin", "each player flips a coin"), "flip a coin until", a stated result or caller, and the rest of a sentence.
 */
export const EFFECT_FLIP_COIN = defineRule<Clauses>({
  id: 'effect.flip-coin',
  family: 'effect',
  leading: ['flip'],
  cites: ['CR 705.1 (Flipping a Coin)', 'CR 705.2 (Flipping a Coin)'],
  examples: ['flip a coin', 'Flip a coin'],
  rejects: [
    'flip two coins',
    'flip a coin until you lose a flip',
    'flip a coin and draw a card',
    'flip a coin that many times',
    'flip coins',
    'flips a coin',
    'each player flips a coin',
    'flip',
    'flip a',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`flip a coin${BOUNDARY}(?! and\\b| until\\b| that many\\b)`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.flip-coin', 'flipCoin', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.flip-coin-until-lose`: "flip a coin until you lose a flip" (CR 705.2: each flip is called and won or lost; the controller flips again after every flip they win). The engine's
 * `repeatWhile` of one flip while it is won. Not read: a number of coins, another player, "or choose to stop flipping" and the rest of a sentence.
 */
export const EFFECT_FLIP_COIN_UNTIL_LOSE = defineRule<Clauses>({
  id: 'effect.flip-coin-until-lose',
  family: 'effect',
  leading: ['flip'],
  cites: ['CR 705.2 (Flipping a Coin)'],
  examples: ['flip a coin until you lose a flip'],
  rejects: [
    'flip a coin',
    'flip a coin until you win a flip',
    'flip a coin until you lose a flip or choose to stop flipping',
    'flips a coin until they lose a flip',
    'flip two coins until you lose a flip',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`flip a coin until you lose a flip${BOUNDARY}(?! or\\b)`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.flip-coin-until-lose', 'flipCoinUntilLose', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.player-flips-coin`: "that player flips a coin" (Planar Chaos; CR 705.2): the player the trigger is about flips the coin, calls it and wins or loses the flip; "If they lose
 * the flip" reads their flip. The lowering reads it only where "that player" is a player of the trigger. Not read: "each player flips a coin", "target opponent flips a coin",
 * "that player flips two coins", "that player flips a coin until they lose a flip".
 */
export const EFFECT_PLAYER_FLIPS_COIN = defineRule<Clauses>({
  id: 'effect.player-flips-coin',
  family: 'effect',
  leading: ['that'],
  cites: ['CR 705.2 (Flipping a Coin)'],
  examples: ['that player flips a coin'],
  rejects: [
    'each player flips a coin',
    'target opponent flips a coin',
    'that player flips two coins',
    'that player flips a coin until they lose a flip',
    'that player flip a coin',
    'flip a coin',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`that player flips a coin${BOUNDARY}(?! until\\b)`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.player-flips-coin', 'thatPlayerFlipsCoin', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.each-player-rolls-bar-highest`: "each player rolls a d20. If one or more opponents had the highest result, ~ can't attack those players or planeswalkers they control this
 * combat." (CR 706.1, 706.2, 508.1a, 511.3: Chaos Dragon). Two sentences that `segment.ts` keeps together; the creature is the card itself. The engine's `eachPlayerRollsBarHighest`.
 * Not read: another creature, another duration than this combat, "each opponent rolls", a roll without a size, "a die".
 */
export const EFFECT_EACH_PLAYER_ROLLS_BAR_HIGHEST = defineRule<Clauses>({
  id: 'effect.each-player-rolls-bar-highest',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 706.1 (Rolling a Die)',
    'CR 706.2 (Rolling a Die)',
    'CR 508.1a (Declare Attackers Step)',
    'CR 511.3 (End of Combat Step)',
  ],
  examples: [
    "each player rolls a d20. If one or more opponents had the highest result, ~ can't attack those players or planeswalkers they control this combat",
    'Each player rolls a d6. If one or more opponents had the highest result, ~ can’t attack those players or planeswalkers they control this combat',
  ],
  rejects: [
    'each player rolls a d20',
    "each player rolls a d20. If one or more opponents had the highest result, ~ can't attack those players or planeswalkers they control this turn",
    "each player rolls a d20. If one or more opponents had the highest result, target creature can't attack those players or planeswalkers they control this combat",
    "each opponent rolls a d20. If one or more opponents had the highest result, ~ can't attack those players or planeswalkers they control this combat",
    "each player rolls a die. If one or more opponents had the highest result, ~ can't attack those players or planeswalkers they control this combat",
    "each player rolls a d1. If one or more opponents had the highest result, ~ can't attack those players or planeswalkers they control this combat",
    "each player rolls a d20. If one or more opponents had the highest result, ~ can't attack those players this combat",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `each player rolls a d(\\d+)\\. if one or more opponents had the highest result, ~ can['’]t attack those players or planeswalkers they control this combat${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value: match, span } = r.value;
    const sides = Number(match[1]);
    if (!(sides >= 2 && sides <= MOST_SIDES)) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          'effect.each-player-rolls-bar-highest',
          'eachPlayerRollsBarHighest',
          { sides: { kind: 'number', value: sides, span } },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/** The size of a die as the text writes it: "d12", "12-sided", "twelve-sided". */
const sidesOf = (written: string): number | undefined =>
  /^\d+$/u.test(written) ? Number(written) : SIDE_WORDS[written];

/**
 * `effect.roll-two-dice-choose`: "roll two d12 and choose one result" (Reckless Endeavor; CR 706.1, 706.3): the controller rolls two dice of the size and chooses one of the results; the
 * sentences after it say what the result chosen ("that result") and the other one ("the other result") do. Not read: another number of dice, no choice, "roll a d12 and choose", a die
 * of fewer than two sides.
 */
export const EFFECT_ROLL_TWO_DICE_CHOOSE = defineRule<Clauses>({
  id: 'effect.roll-two-dice-choose',
  family: 'effect',
  leading: ['roll'],
  cites: ['CR 706.1 (Rolling a Die)', 'CR 706.3 (Rolling a Die)'],
  examples: ['roll two d12 and choose one result', 'Roll two d20 and choose one result'],
  rejects: [
    'roll two d12',
    'roll three d12 and choose one result',
    'roll two d12 and choose two results',
    'roll a d12 and choose one result',
    'roll two d1 and choose one result',
    'roll two d12 and choose one result and draw a card',
    'roll two dice and choose one result',
    'roll two d12 and choose one resultx',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`roll two d(\\d+) and choose one result${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value: match, span } = r.value;
    const sides = sidesOf(match[1] ?? '');
    if (sides === undefined || sides < 2 || sides > MOST_SIDES) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          'effect.roll-two-dice-choose',
          'roll',
          {
            sides: { kind: 'number', value: sides, span },
            dice: { kind: 'number', value: 2, span },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.roll-two-dice-ignore-lower`: "roll two d20 and ignore the lower roll" (Berserker's Frenzy; CR 706.1, 706.6): the controller rolls two dice of the size and the lower roll is
 * considered never to have happened, so the one roll kept is the result the rows of the table read. Not read: another number of dice, "ignore the higher roll", other words after it.
 */
export const EFFECT_ROLL_TWO_DICE_IGNORE_LOWER = defineRule<Clauses>({
  id: 'effect.roll-two-dice-ignore-lower',
  family: 'effect',
  leading: ['roll'],
  cites: ['CR 706.1 (Rolling a Die)', 'CR 706.6 (Rolling a Die)'],
  examples: ['roll two d20 and ignore the lower roll', 'Roll two d12 and ignore the lower roll'],
  rejects: [
    'roll two d20',
    'roll three d20 and ignore the lower roll',
    'roll two d20 and ignore the higher roll',
    'roll a d20 and ignore the lower roll',
    'roll two d1 and ignore the lower roll',
    'roll two d20 and ignore the lower rolls',
    'roll two d20 and ignore the lower roll and draw a card',
    'roll two dice and ignore the lower roll',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`roll two d(\\d+) and ignore the lower roll${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value: match, span } = r.value;
    const sides = sidesOf(match[1] ?? '');
    if (sides === undefined || sides < 2 || sides > MOST_SIDES) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          'effect.roll-two-dice-ignore-lower',
          'roll',
          {
            sides: { kind: 'number', value: sides, span },
            dice: { kind: 'number', value: 2, span },
            ignoreLower: {
              kind: 'flag',
              value: true,
              span,
              rule: 'effect.roll-two-dice-ignore-lower',
            },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.roll-die-add-sacrificed-toughness`: "roll a d20 and add the toughness of the creature you sacrificed this way" (Danse Macabre; CR 706.2, 701.21a, 113.7a): one die, and the
 * result is its natural result plus the toughness the creature the controller sacrificed had (nothing is added when they sacrificed none). The sentences after it, the rows of the
 * results table, read the sum. Not read: another number added, another creature, "a creature an opponent sacrificed", no "this way".
 */
export const EFFECT_ROLL_DIE_ADD_SACRIFICED_TOUGHNESS = defineRule<Clauses>({
  id: 'effect.roll-die-add-sacrificed-toughness',
  family: 'effect',
  leading: ['roll'],
  cites: [
    'CR 706.1 (Rolling a Die)',
    'CR 706.2 (Rolling a Die)',
    'CR 701.21a (Sacrifice)',
    'CR 113.7a (Abilities)',
  ],
  examples: [
    'roll a d20 and add the toughness of the creature you sacrificed this way',
    'Roll a d6 and add the toughness of the creature you sacrificed this way',
  ],
  rejects: [
    'roll a d20 and add 2',
    'roll a d20 and add the power of the creature you sacrificed this way',
    'roll a d20 and add the toughness of the creature you sacrificed',
    'roll a d20 and add the toughness of a creature an opponent sacrificed this way',
    'roll a d20',
    'roll two d20 and add the toughness of the creature you sacrificed this way',
    'roll a d1 and add the toughness of the creature you sacrificed this way',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `roll a d(\\d+) and add the toughness of the creature you sacrificed this way${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value: match, span } = r.value;
    const sides = sidesOf(match[1] ?? '');
    if (sides === undefined || sides < 2 || sides > MOST_SIDES) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          'effect.roll-die-add-sacrificed-toughness',
          'roll',
          {
            sides: { kind: 'number', value: sides, span },
            plus: { kind: 'sacrificedToughness', span },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.roll-die-add-number`: "roll a d20 and add the number of creature cards in your graveyard that were put there from the battlefield this turn" (Revivify; CR 706.1, 706.2,
 * 608.2h): one die, and the result is its natural result plus the count, read as the die is rolled. The sentences after it, the rows of the results table, read the sum. Not read:
 * another amount than "the number of ...", two dice, a die of fewer than two sides.
 */
export const EFFECT_ROLL_DIE_ADD_NUMBER = defineRule<Clauses>({
  id: 'effect.roll-die-add-number',
  family: 'effect',
  leading: ['roll'],
  cites: ['CR 706.1 (Rolling a Die)', 'CR 706.2 (Rolling a Die)'],
  examples: [
    'roll a d20 and add the number of creature cards in your graveyard that were put there from the battlefield this turn',
    'Roll a d20 and add the number of cards in your hand',
  ],
  rejects: [
    'roll a d20 and add 2',
    'roll a d20 and add the number of',
    'roll two d20 and add the number of cards in your hand',
    'roll a d1 and add the number of cards in your hand',
    'roll a d20 and add the toughness of the creature you sacrificed this way',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        pattern(/roll a d(\d+) and add /iu),
        family<IrAmount>('amount', { only: ['amount.number-of'] }),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [match, plus] = r.value.value;
    const span = r.value.span;
    const sides = sidesOf(match[1] ?? '');
    if (sides === undefined || sides < 2 || sides > MOST_SIDES) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          'effect.roll-die-add-number',
          'roll',
          { sides: { kind: 'number', value: sides, span }, plus },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.roll-die-add-total-mana-value`: "roll a d20 and add the total mana value of those cards" (Song of Inspiration; CR 706.2, 202.3, 608.2c): one die, and the result is its
 * natural result plus the mana values of the spell's targets added up. The rows of the results table read the sum. Not read: "their" (another wording), "the mana value" without
 * "total", "those creatures", two dice, a die of fewer than two sides.
 */
export const EFFECT_ROLL_DIE_ADD_TOTAL_MANA_VALUE = defineRule<Clauses>({
  id: 'effect.roll-die-add-total-mana-value',
  family: 'effect',
  leading: ['roll'],
  cites: [
    'CR 706.2 (Rolling a Die)',
    'CR 202.3 (Mana Value)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'roll a d20 and add the total mana value of those cards',
    'Roll a d6 and add the total mana value of those cards',
  ],
  rejects: [
    'roll a d20 and add the mana value of those cards',
    'roll a d20 and add the total mana value of those creatures',
    'roll a d20 and add their total mana value',
    'roll two d20 and add the total mana value of those cards',
    'roll a d1 and add the total mana value of those cards',
    'roll a d20',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(`roll a d(\\d+) and add the total mana value of those cards${BOUNDARY}`, 'iu'),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value: match, span } = r.value;
    const sides = sidesOf(match[1] ?? '');
    if (sides === undefined || sides < 2 || sides > MOST_SIDES) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          'effect.roll-die-add-total-mana-value',
          'roll',
          {
            sides: { kind: 'number', value: sides, span },
            plus: {
              kind: 'manaValueOf',
              of: thoseCardsNoun(span.start, span.end),
              span,
              total: true,
            },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.flip-coin-each-opponent`: "flip a coin for each opponent you have. For each flip you win, draw a card. For each flip you lose, ~ deals 3 damage to that player." (Mutalith Vortex
 * Beast; CR 705.2, 101.4, 608.2c): the controller flips a coin for each opponent; a won flip draws cards, a lost one deals damage to the opponent it was for. Three sentences that
 * `segment.ts` keeps together; the creature is the card itself. The engine's `coinFlipPerOpponent`. Not read: another number of coins, "each player", another reward or penalty
 * than drawing cards and damage, damage to another recipient, a different order of the two flips.
 */
export const EFFECT_FLIP_COIN_EACH_OPPONENT = defineRule<Clauses>({
  id: 'effect.flip-coin-each-opponent',
  family: 'effect',
  leading: ['flip'],
  cites: [
    'CR 705.2 (Flipping a Coin)',
    'CR 101.4 (The Golden Rules)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'flip a coin for each opponent you have. For each flip you win, draw a card. For each flip you lose, ~ deals 3 damage to that player',
    'Flip a coin for each opponent you have. For each flip you win, draw two cards. For each flip you lose, ~ deals 2 damage to that player',
  ],
  rejects: [
    'flip a coin for each opponent you have',
    'flip a coin for each opponent you have. For each flip you win, draw a card',
    'flip a coin for each opponent you have. For each flip you lose, ~ deals 3 damage to that player. For each flip you win, draw a card',
    'flip a coin for each player. For each flip you win, draw a card. For each flip you lose, ~ deals 3 damage to that player',
    'flip a coin for each opponent you have. For each flip you win, draw a card. For each flip you lose, ~ deals 3 damage to each opponent',
    'flip a coin for each opponent you have. For each flip you win, draw a card. For each flip you lose, ~ deals 3 damage to you',
    'flip a coin for each opponent you have. For each flip you win, you gain 3 life. For each flip you lose, ~ deals 3 damage to that player',
    'flip a coin for each opponent you have. For each flip you win, draw a card. For each flip you lose, ~ deals X damage to that player',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `flip a coin for each opponent you have\\. for each flip you win, draw (a|one|two|three|\\d+) cards?\\. for each flip you lose, ~ deals (\\d+) damage to that player${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value: match, span } = r.value;
    const written = (match[1] ?? '').toLowerCase();
    const cards =
      written === 'a' || written === 'one'
        ? 1
        : written === 'two'
          ? 2
          : written === 'three'
            ? 3
            : Number(written);
    const damage = Number(match[2]);
    if (!(cards >= 1 && damage >= 1)) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          'effect.flip-coin-each-opponent',
          'flipCoinEachOpponent',
          {
            cards: { kind: 'number', value: cards, span },
            damage: { kind: 'number', value: damage, span },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.return-or-top-if-won`: "return target creature to its owner's hand. if you win, you may put that creature on top of its owner's library instead" (Whirlpool Whelm, after its
 * clash; CR 701.30d, 608.2c, 614.1a). One rule for the two sentences: the second changes what the first does. Not read: another object, another place, without "you may".
 */
export const EFFECT_RETURN_OR_TOP_IF_WON = defineRule<Clauses>({
  id: 'effect.return-or-top-if-won',
  family: 'effect',
  leading: ['return'],
  cites: ['CR 701.30d (Clash)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    "return target creature to its owner's hand. if you win, you may put that creature on top of its owner's library instead",
    'Return target creature to its owner’s hand. If you win, you may put that creature on top of its owner’s library instead',
  ],
  rejects: [
    "return target creature to its owner's hand. if you win, put that creature on top of its owner's library instead",
    "return target creature to its owner's hand. if you win, you may put that creature on the bottom of its owner's library instead",
    "return target creature to its owner's hand. if you do, you may put that creature on top of its owner's library instead",
    "return target creature card to its owner's hand. if you win, you may put that creature on top of its owner's library instead",
    "return ~ to its owner's hand. if you win, you may put that creature on top of its owner's library instead",
  ],
  parse: single(
    'effect.return-or-top-if-won',
    sequence(
      literal('return '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
        (n) => n.det === 'target',
      ),
      pattern(
        / to its owner['’]s hand\. if you win, you may put that creature on top of its owner['’]s library instead/iu,
      ),
    ),
    ([, objects]) => ({ verb: 'returnOrTopIfWon', args: { objects } }),
  ),
});

/**
 * `effect.clash-opponent-creatures-held`: "creatures that player controls don't untap during the player's next untap step" (Pollen Lullaby, after its clash; CR 502.3, 701.30b). "That
 * player" is the opponent of the clash. Not read: another permanent type, "its controller's next untap steps", another player word.
 */
export const EFFECT_CLASH_OPPONENT_CREATURES_HELD = defineRule<Clauses>({
  id: 'effect.clash-opponent-creatures-held',
  family: 'effect',
  leading: ['creatures'],
  cites: ['CR 502.3 (Untap Step)', 'CR 701.30b (Clash)'],
  examples: [
    "creatures that player controls don't untap during the player's next untap step",
    'Creatures that player controls don’t untap during the player’s next untap step',
  ],
  rejects: [
    "creatures that player controls don't untap during their next untap step for as long as you control ~",
    "lands that player controls don't untap during the player's next untap step",
    "creatures target player controls don't untap during the player's next untap step",
    "creatures that player controls don't untap during the player's next two untap steps",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `creatures that player controls don['’]t untap during the player['’]s next untap step${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause('effect.clash-opponent-creatures-held', 'clashCreaturesHeld', {}, r.value.span),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.next-main-colorless-by-spell-value`: "at the beginning of your next main phase, you may add an amount of {C} equal to that spell's mana value" (Scattering Stroke; CR 603.7,
 * 106.1b, 202.3): a delayed ability of the controller that may add the mana, all or none of it. "That spell" is read by the lowering. Not read: another mana, without "you may".
 */
export const EFFECT_NEXT_MAIN_COLORLESS_BY_SPELL_VALUE = defineRule<Clauses>({
  id: 'effect.next-main-colorless-by-spell-value',
  family: 'effect',
  leading: ['at'],
  cites: ['CR 603.7 (Handling Triggered Abilities)', 'CR 202.3 (Mana Value)'],
  examples: [
    "at the beginning of your next main phase, you may add an amount of {C} equal to that spell's mana value",
    'At the beginning of your next main phase, you may add an amount of {C} equal to that spell’s mana value',
  ],
  rejects: [
    "at the beginning of your next main phase, add an amount of {C} equal to that spell's mana value",
    "at the beginning of your next main phase, you may add an amount of {R} equal to that spell's mana value",
    "at the beginning of your next upkeep, you may add an amount of {C} equal to that spell's mana value",
    "at the beginning of your next main phase, you may add an amount of {C} equal to that creature's power",
  ],
  parse: single(
    'effect.next-main-colorless-by-spell-value',
    sequence(
      pattern(/at the beginning of your next main phase, you may add an amount of \{c\} /iu),
      family<IrAmount>('amount', { only: ['amount.mana-value-of'] }),
    ),
    ([, amount]) => ({ verb: 'nextMainColorlessByValue', args: { amount } }),
  ),
});

export const ARDEN_EFFECT_RULES = [
  // Before `effect.roll-die`, whose words are a prefix of these.
  EFFECT_ROLL_TWO_DICE_CHOOSE,
  EFFECT_ROLL_TWO_DICE_IGNORE_LOWER,
  EFFECT_ROLL_DIE_ADD_SACRIFICED_TOUGHNESS,
  EFFECT_ROLL_DIE_ADD_NUMBER,
  EFFECT_ROLL_DIE_ADD_TOTAL_MANA_VALUE,
  EFFECT_ROLL_DIE,
  EFFECT_CLASH,
  EFFECT_NEXT_MAIN_COLORLESS_BY_SPELL_VALUE,
  EFFECT_CLASH_OPPONENT_CREATURES_HELD,
  // Before `effect.flip-coin`, whose words are a prefix of these.
  EFFECT_FLIP_COIN_EACH_OPPONENT,
  EFFECT_FLIP_COIN_UNTIL_LOSE,
  EFFECT_FLIP_COIN,
  EFFECT_PLAYER_FLIPS_COIN,
  EFFECT_EACH_PLAYER_ROLLS_BAR_HIGHEST,
].map(quietly);
