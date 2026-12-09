/**
 * Noun rule: the players of a group who have a number of poison counters ("each opponent who has three or more poison counters", the corrupted ability word: Feed the Infection,
 * Phyrexian Atlas, Ixhel, Scion of Atraxa). The phrase is parsed by `playersWithPoison`, which the amount and clause rules of the same words share.
 */
import { choice, fail, map, type Parser, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { NUMBER_WORDS } from '../amount/number-words';
import { defineRule } from '../registry';
import { BOUNDARY } from './phrases';

/** A way of naming the group: the words before "who has" or "with", and the group they stand for. */
export interface PoisonHead {
  readonly words: string;
  readonly group: 'eachPlayer' | 'eachOpponent';
  /** The head is plural ("the number of opponents who have"): the verb is "have", not "has". */
  readonly plural?: boolean;
}

const HEADS: readonly PoisonHead[] = [
  { words: 'each opponent', group: 'eachOpponent' },
  { words: 'each player', group: 'eachPlayer' },
];

/** A count written as digits or as a number word (the amount rules' own reading, without importing their index). */
const WORD_RE = new RegExp(`(${NUMBER_WORDS.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
const quantity: Parser<number> = choice(
  map(pattern(/(\d+)(?![\p{L}\p{N}])/u), (m) => Number(m[1])),
  map(
    pattern(WORD_RE),
    (m) => (NUMBER_WORDS as readonly string[]).indexOf((m[1] ?? '').toLowerCase()) + 1,
  ),
);

/**
 * "<head> who has N or more poison counters" or "<head> with N or more poison counters" (CR 122.1, 102.1, 102.2): the head, then the verb or the preposition, then a whole number of one or
 * more, "or more" and "poison counters". A head is singular ("has") unless it says it is plural ("have").
 */
export function playersWithPoison(
  rule: string,
  heads: readonly PoisonHead[] = HEADS,
): Parser<IrNoun> {
  return (ctx, pos) => {
    for (const head of heads) {
      const r = sequence(
        pattern(
          new RegExp(`${head.words}(?: who ${head.plural === true ? 'have' : 'has'}| with) `, 'iu'),
        ),
        satisfy(quantity, (n) => n >= 1),
        pattern(new RegExp(` or more poison counters${BOUNDARY}`, 'iu')),
      )(ctx, pos);
      if (!r.ok) continue;
      return {
        ok: true,
        value: {
          kind: 'noun',
          det: 'playersWithPoison',
          filter: { raw: ctx.text.slice(pos, r.pos) },
          upTo: false,
          plural: true,
          other: false,
          whoGroup: head.group,
          poisonAtLeast: r.value[1],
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
 * `noun.each-player-with-poison`: "each opponent who has three or more poison counters", "each opponent with three or more poison counters", "each player who has ..." (CR 122.1, 102.1,
 * 102.2, 101.4): the players of the group still in the game with at least that many poison counters as the effect applies, in the order of CR 101.4. The engine's `PlayerSelector`
 * `playersWithPoison`. Not read: "or fewer", no "or more" (an exact count), a number of zero, counters of another kind, another group ("target opponent who has", "you"), a plural head.
 */
export const NOUN_EACH_PLAYER_WITH_POISON = defineRule<IrNoun>({
  id: 'noun.each-player-with-poison',
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 102.1 (Players)',
    'CR 102.2 (Players)',
    'CR 101.4 (Handling Simultaneous Decisions)',
  ],
  examples: [
    'each opponent who has three or more poison counters',
    'Each opponent who has three or more poison counters',
    'each opponent with three or more poison counters',
    'each player who has 5 or more poison counters',
  ],
  rejects: [
    'each opponent who has three or fewer poison counters',
    'each opponent who has three poison counters',
    'each opponent who has zero or more poison counters',
    'each opponent who has three or more energy counters',
    'each opponent who has three or more poison counter',
    'each opponents who have three or more poison counters',
    'target opponent who has three or more poison counters',
    'each opponent who has three or more poison counters and',
  ],
  parse: playersWithPoison('noun.each-player-with-poison'),
});

export const PLAYERS_WITH_POISON_NOUN_RULES = [NOUN_EACH_PLAYER_WITH_POISON];
