/**
 * Effect rule of the sorceries of the Upgrades Unleashed Neon Dynasty Commander deck, Collision of Realms: "Each player shuffles all creatures they own into their library. Each player who
 * shuffled a nontoken creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the
 * rest on the bottom of their library in a random order." The engine runs `shuffleOwnedRevealUntil` (rules/shuffle-owned-until.ts); only the words are new. The two sentences are kept
 * together by the segmenter (`segment-reveal-until.ts`).
 */
import { fail, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.each-player-shuffles-owned-reveals-until';
const TYPE = '(artifact|creature|enchantment|land|planeswalker)';

/** The kind of permanent or card a sentence names ("creatures", "a creature card"), as the noun that picks it out (CR 205.2a); `token` says "nontoken". */
function typeNoun(
  type: string,
  raw: string,
  span: { start: number; end: number },
  token?: false,
): IrNoun {
  return {
    kind: 'noun',
    det: 'a',
    filter: { raw, types: [type.toLowerCase()], ...(token === undefined ? {} : { token }) },
    upTo: false,
    plural: true,
    other: false,
    span,
    rule: ID,
  };
}

/**
 * `effect.each-player-shuffles-owned-reveals-until`: Collision of Realms (CR 701.24: shuffling; CR 701.20a: revealing shows the cards to every player; CR 110.2a: the card put onto the
 * battlefield enters under its owner's control, here the player who revealed it; CR 401.4, 401.5: the other cards go on the bottom in a random order; CR 111.7: a token ceases to exist in
 * a library; CR 101.4: the players act in turn order). Every player puts all the permanents of a card type they own into their library and shuffles; each who shuffled a nontoken one
 * of that type reveals until a card of a type (the same one or another) and puts it onto the battlefield. The engine's `shuffleOwnedRevealUntil`. Not read: "you" or another group of
 * players, other permanents than "all <type>s they own", a different type of permanent in the second sentence than the first, tokens or another condition in it, a different place or order
 * for the cards, "any order", more after it.
 */
export const EFFECT_EACH_PLAYER_SHUFFLES_OWNED_REVEALS_UNTIL = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 701.24 (Shuffle)',
    'CR 701.20a (Reveal)',
    'CR 110.2a (Permanents)',
    'CR 401.4 (Library)',
    'CR 401.5 (Library)',
    'CR 111.7 (Tokens)',
    'CR 101.4 (Starting the Game)',
  ],
  examples: [
    'each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order',
    'each player shuffles all artifacts they own into their library. each player who shuffled a nontoken artifact into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order',
  ],
  rejects: [
    'each player shuffles all creatures they own into their library',
    'each player shuffles all creatures they own into their library. Each player reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order',
    'each player shuffles all creatures they own into their library. Each player who shuffled a creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order',
    'each player shuffles all creatures they own into their library. Each player who shuffled a nontoken land into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order',
    'each opponent shuffles all creatures they own into their library. Each player who shuffled a nontoken creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order',
    'each player shuffles all creatures they own into their library. Each opponent who shuffled a nontoken creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order',
    'each player shuffles all permanents they own into their library. Each player who shuffled a nontoken permanent into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order',
    'each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield tapped and the rest on the bottom of their library in a random order',
    'each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card into their hand and the rest on the bottom of their library in a random order',
    'each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in any order',
    'each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order, then draws a card',
  ],
  parse: (ctx, pos) => {
    const first = pattern(
      new RegExp(
        `each player shuffles all ${TYPE}s they own into their library\\. each player who shuffled an? nontoken ${TYPE} into their library this way reveals cards from the top of their library until they reveal an? ${TYPE} card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order(?![\\p{L}\\p{N}])`,
        'iu',
      ),
    )(ctx, pos);
    if (!first.ok) return first;
    const [, owned, shuffled, found] = first.value;
    // "Who shuffled a nontoken artifact" after "all creatures": the second sentence is about what the first shuffled.
    if (owned === undefined || shuffled === undefined || found === undefined) return fail(ctx, pos);
    if (owned.toLowerCase() !== shuffled.toLowerCase()) return fail(ctx, pos);
    if (/^(?:,| and\b| then\b)/iu.test(ctx.text.slice(first.pos))) return fail(ctx, pos);
    const span = { start: pos, end: first.pos };
    // The binding pass takes nouns of one span for one mention: each noun has the span of the words that say it.
    const text = ctx.text.slice(pos, first.pos).toLowerCase();
    const second = pos + text.indexOf('. each player who');
    const third = pos + text.indexOf(' until they reveal');
    if (second < pos || third < pos) return fail(ctx, pos);
    const spans = [
      { start: pos, end: second },
      { start: second, end: third },
      { start: third, end: first.pos },
    ] as const;
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'eachPlayerShufflesOwnedRevealsUntil',
          {
            owned: typeNoun(owned, `${owned}s`, spans[0]),
            shuffled: typeNoun(shuffled, `nontoken ${shuffled}`, spans[1], false),
            found: typeNoun(found, `${found} card`, spans[2]),
          },
          span,
        ),
      ],
      pos: first.pos,
    };
  },
});

export const UPGRADES_SORCERIES_EFFECT_RULES = [
  EFFECT_EACH_PLAYER_SHUFFLES_OWNED_REVEALS_UNTIL,
].map(quietly);
