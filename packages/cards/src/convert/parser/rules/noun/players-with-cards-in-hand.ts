/**
 * Noun rule: the players of a group whose hand holds a number of cards ("each opponent with no cards in hand", Tinybones, Trinket Thief; "each opponent who has one or fewer cards in
 * hand", Bandit's Talent). The phrase is parsed by `playersWithCardsInHand`, which the amount rule of the same words shares; `HAND_COMPARE` is the size of a hand against a number,
 * which the condition rules of a hand read too.
 */
import { choice, fail, map, type Parser, pattern, sequence } from '../../combinators';
import type { IrComparison, IrNoun } from '../../ir/types';
import { NUMBER_WORDS } from '../amount/number-words';
import { defineRule } from '../registry';
import { BOUNDARY } from './phrases';

/** A count written as digits or as a number word (the amount rules' own reading, without importing their index, which imports this module through the amount rule). */
const WORD_RE = new RegExp(`(${NUMBER_WORDS.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
const quantity: Parser<number> = choice(
  map(pattern(/(\d+)(?![\p{L}\p{N}])/u), (m) => Number(m[1])),
  map(
    pattern(WORD_RE),
    (m) => (NUMBER_WORDS as readonly string[]).indexOf((m[1] ?? '').toLowerCase()) + 1,
  ),
);

/**
 * "no cards in hand", "three or more cards in hand", "one or fewer cards in hand": the size of a hand compared with a number (CR 402.1). "One or more cards" is "a card" and "zero or
 * fewer" is "no cards": no card says them that way, and they are not read.
 */
export const HAND_COMPARE: Parser<IrComparison> = (ctx, pos) => {
  const none = pattern(new RegExp(`no cards in hand${BOUNDARY}`, 'iu'))(ctx, pos);
  if (none.ok) return { ok: true, value: { cmp: 'atMost', value: 0 }, pos: none.pos };
  const n = quantity(ctx, pos);
  if (!n.ok) return n;
  const tail = pattern(new RegExp(` or (more|fewer) cards in hand${BOUNDARY}`, 'iu'))(ctx, n.pos);
  if (!tail.ok) return tail;
  const more = (tail.value[1] ?? '').toLowerCase() === 'more';
  if (n.value < (more ? 2 : 1)) return fail(ctx, pos);
  return { ok: true, value: { cmp: more ? 'atLeast' : 'atMost', value: n.value }, pos: tail.pos };
};

/** A way of naming the group: the words before "who has" or "with", and the group they stand for. */
export interface HandHead {
  readonly words: string;
  readonly group: 'eachPlayer' | 'eachOpponent';
  /** "the number of your opponents who have": the verb is "have". */
  readonly plural?: boolean;
}

const HEADS: readonly HandHead[] = [
  { words: 'each opponent', group: 'eachOpponent' },
  { words: 'each player', group: 'eachPlayer' },
];

/**
 * "<head> who has <hand>" or "<head> with <hand>" (CR 402.1, 102.1, 102.2): the head, then the verb or the preposition, then the size of the hand against a number (`HAND_COMPARE`).
 */
export function playersWithCardsInHand(
  rule: string,
  heads: readonly HandHead[] = HEADS,
): Parser<IrNoun> {
  return (ctx, pos) => {
    for (const head of heads) {
      const r = sequence(
        pattern(new RegExp(`${head.words}(?: who ${head.plural ? 'have' : 'has'}| with) `, 'iu')),
        HAND_COMPARE,
      )(ctx, pos);
      if (!r.ok) continue;
      return {
        ok: true,
        value: {
          kind: 'noun',
          det: 'playersWithCardsInHand',
          filter: { raw: ctx.text.slice(pos, r.pos) },
          upTo: false,
          plural: true,
          other: false,
          whoGroup: head.group,
          handSize: r.value[1],
          span: { start: pos, end: r.pos },
          rule,
        },
        pos: r.pos,
      };
    }
    return fail(ctx, pos);
  };
}

/**
 * `noun.each-player-with-cards-in-hand`: "each opponent with no cards in hand", "each opponent who has one or fewer cards in hand", "each player who has ..." (Tinybones, Trinket Thief;
 * CR 402.1, 102.1, 102.2, 101.4): the players of the group still in the game whose hand meets the comparison as the effect applies, in the order of CR 101.4. The engine's
 * `PlayerSelector` `playersWithCardsInHand`. Not read: "one or more cards" (a card), an exact count, "in their hand", another group ("target opponent who has", "you").
 */
export const NOUN_EACH_PLAYER_WITH_CARDS_IN_HAND = defineRule<IrNoun>({
  id: 'noun.each-player-with-cards-in-hand',
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 402.1 (Hand)',
    'CR 102.1 (Players)',
    'CR 102.2 (Players)',
    'CR 101.4 (Handling Simultaneous Decisions)',
  ],
  examples: [
    'each opponent with no cards in hand',
    'Each opponent with no cards in hand',
    'each opponent who has one or fewer cards in hand',
    'each player who has three or more cards in hand',
  ],
  rejects: [
    'each opponent with no cards in their hand',
    'each opponent who has one or more cards in hand',
    'each opponent who has zero or fewer cards in hand',
    'each opponent who has three cards in hand',
    'each opponents with no cards in hand',
    'target opponent with no cards in hand',
    'each opponent with no cards in hand and',
    'each opponent with no cards',
  ],
  parse: playersWithCardsInHand('noun.each-player-with-cards-in-hand'),
});

export const PLAYERS_WITH_CARDS_IN_HAND_NOUN_RULES = [NOUN_EACH_PLAYER_WITH_CARDS_IN_HAND];
