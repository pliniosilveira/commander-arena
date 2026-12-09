/**
 * Effect rule of group 5 of the Raining Cats and Dogs deck (issue 147), Warp World: "Each player shuffles all permanents they own into their library, then reveals that many cards from the
 * top of their library. Each player puts all artifact, creature, and land cards revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards
 * revealed this way that weren't put onto the battlefield on the bottom of their library." The engine runs `shuffleOwnedRevealPut` (rules/shuffle-owned.ts); only the words are new. The two
 * sentences are kept together by the segmenter (`segment.ts`).
 */
import { fail, pattern } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.shuffle-owned-reveal-put';
const TYPE = '(?:artifact|creature|enchantment|land|planeswalker)';

/** "artifact, creature, and land" or "enchantment": the card types of one stage, as the filter of the cards in a library that it picks out (CR 205.2a). */
function stageNoun(words: string, span: { start: number; end: number }): IrNoun | null {
  const types = words.toLowerCase().match(new RegExp(TYPE, 'gu')) ?? [];
  if (types.length === 0 || new Set(types).size !== types.length) return null;
  const members: IrFilter[] = types.map((t) => ({ types: [t], raw: t }));
  return {
    kind: 'noun',
    det: 'a',
    filter: {
      raw: words,
      ...(types.length === 1 ? { types } : { anyOf: members }),
    },
    upTo: false,
    plural: true,
    other: false,
    span,
    rule: ID,
  };
}

/**
 * `effect.shuffle-owned-reveal-put`: Warp World (CR 701.24: shuffling; CR 701.20a: revealing shows the cards to every player; CR 110.2a, 303.4f: the cards put onto the battlefield enter under
 * their owners' control, an Aura chooses what it enchants; CR 401.4: the other cards go on the bottom in an order their owner chooses; CR 608.2c: counted as the instruction resolves). Every
 * player puts all the permanents they own into their library, shuffles, reveals that many cards and puts the cards of the kinds the first list names onto the battlefield, then those of the
 * kind the second names, then the rest on the bottom. The engine's `shuffleOwnedRevealPut` with a stage for each list. Not read: "you" or another group of players, other permanents than
 * "all permanents they own", another number of cards than "that many", a list that names a type twice or the same type in both, a different place for the cards that stay, more after it.
 */
export const EFFECT_SHUFFLE_OWNED_REVEAL_PUT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 701.24 (Shuffle)',
    'CR 701.20a (Reveal)',
    'CR 110.2a (Permanents)',
    'CR 303.4f (Auras)',
    'CR 401.4 (Library)',
  ],
  examples: [
    "each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library. Each player puts all artifact, creature, and land cards revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards revealed this way that weren't put onto the battlefield on the bottom of their library",
    'each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library. Each player puts all artifact, creature, and land cards revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards revealed this way that weren’t put onto the battlefield on the bottom of their library',
  ],
  rejects: [
    'each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library',
    'each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library. Each player puts all artifact, creature, and land cards revealed this way onto the battlefield, then does the same for enchantment cards',
    "each opponent shuffles all permanents they own into their library, then reveals that many cards from the top of their library. Each player puts all artifact, creature, and land cards revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards revealed this way that weren't put onto the battlefield on the bottom of their library",
    "each player shuffles all creatures they own into their library, then reveals that many cards from the top of their library. Each player puts all artifact, creature, and land cards revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards revealed this way that weren't put onto the battlefield on the bottom of their library",
    "each player shuffles all permanents they own into their library, then reveals two cards from the top of their library. Each player puts all artifact, creature, and land cards revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards revealed this way that weren't put onto the battlefield on the bottom of their library",
    "each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library. Each player puts all artifact, creature, and land cards revealed this way onto the battlefield, then does the same for land cards, then puts all cards revealed this way that weren't put onto the battlefield on the bottom of their library",
    "each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library. Each player puts all artifact, creature, and land cards revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards revealed this way that weren't put onto the battlefield into their graveyard",
    "each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library. Each player puts all artifact, creature, and land cards revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards revealed this way that weren't put onto the battlefield on the bottom of their library and draws a card",
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library\. each player puts all /iu,
    )(ctx, pos);
    if (!head.ok) return head;
    const first = pattern(
      new RegExp(
        `((?:${TYPE}, )+(?:and )?${TYPE}|${TYPE} and ${TYPE}|${TYPE}) cards revealed this way onto the battlefield, then does the same for `,
        'iu',
      ),
    )(ctx, head.pos);
    if (!first.ok) return first;
    const second = pattern(new RegExp(`(${TYPE}) cards`, 'iu'))(ctx, first.pos);
    if (!second.ok) return second;
    const tail = pattern(
      /, then puts all cards revealed this way that weren['’]t put onto the battlefield on the bottom of their library(?![\p{L}\p{N}])/iu,
    )(ctx, second.pos);
    if (!tail.ok) return tail;
    if (/^(?:,| and\b| then\b)/iu.test(ctx.text.slice(tail.pos))) return fail(ctx, pos);
    const one = stageNoun(first.value[1] ?? '', { start: head.pos, end: first.pos });
    const two = stageNoun(second.value[1] ?? '', { start: first.pos, end: second.pos });
    if (one === null || two === null) return fail(ctx, pos);
    // A card type in both lists would be put onto the battlefield in the first stage and never reach the second.
    const typesOne = one.filter.types ?? one.filter.anyOf?.flatMap((m) => m.types ?? []) ?? [];
    if ((two.filter.types ?? []).some((t) => typesOne.includes(t))) return fail(ctx, pos);
    const span = { start: pos, end: tail.pos };
    return {
      ok: true,
      value: [makeClause(ID, 'shuffleOwnedRevealPut', { first: one, second: two }, span)],
      pos: tail.pos,
    };
  },
});

export const CATS_DOGS_G5_EFFECT_RULES = [EFFECT_SHUFFLE_OWNED_REVEAL_PUT].map(quietly);
