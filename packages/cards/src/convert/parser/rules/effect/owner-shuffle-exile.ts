/**
 * Effect rule of Audacious Swap (issue 173): "The owner of target nonenchantment permanent shuffles it into their library, then exiles the top card of their library. If it's a land card,
 * they put it onto the battlefield. Otherwise, they may cast it without paying its mana cost." The three sentences are one instruction, kept together by the segmenter
 * (`segment-peace-offering.ts`); the lowering (`lower/owner-shuffle-exile.ts`) runs it as the owner.
 */
import { fail, literal, pattern, satisfy } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.owner-shuffles-exiles-top-land-else-cast';

/** Only the end of the sentence may follow: nothing that adds an instruction the rule would not run. */
const MORE_AFTER = /^(?:,| and\b| then\b)/iu;

/**
 * `effect.owner-shuffles-exiles-top-land-else-cast`: the owner of the target shuffles it into their library, exiles the top card of that library, puts it onto the battlefield if it is a land
 * card and otherwise may cast it without paying its mana cost (CR 701.24, 701.13, 400.7, 108.3, 608.2g, 118.9). The owner is "they" throughout: the choices and the cast are theirs. Not read:
 * "reveals" (`effect.shuffle-reveal-top`), another kind of card than a land, a cost to pay, "you", more than one permanent, more after the third sentence.
 */
export const EFFECT_OWNER_SHUFFLES_EXILES_TOP_LAND_ELSE_CAST = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['the'],
  cites: [
    'CR 701.24 (Shuffle)',
    'CR 701.13 (Exile)',
    'CR 400.7 (General)',
    'CR 108.3 (Owner and Controller)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
  ],
  examples: [
    "The owner of target nonenchantment permanent shuffles it into their library, then exiles the top card of their library. If it's a land card, they put it onto the battlefield. Otherwise, they may cast it without paying its mana cost",
    'the owner of target permanent shuffles it into their library, then exiles the top card of their library. if it’s a land card, they put it onto the battlefield. otherwise, they may cast it without paying its mana cost',
  ],
  rejects: [
    "the owner of target permanent shuffles it into their library, then exiles the top card of their library. if it's a land card, they put it onto the battlefield",
    "the owner of target permanent shuffles it into their library, then reveals the top card of their library. if it's a land card, they put it onto the battlefield. otherwise, they may cast it without paying its mana cost",
    "the owner of target permanent shuffles it into their library, then exiles the top card of their library. if it's a creature card, they put it onto the battlefield. otherwise, they may cast it without paying its mana cost",
    "the owner of target permanent shuffles it into their library, then exiles the top card of their library. if it's a land card, they put it onto the battlefield. otherwise, they may cast it",
    "the owner of target permanent shuffles it into their library, then exiles the top card of their library. if it's a land card, they put it onto the battlefield tapped. otherwise, they may cast it without paying its mana cost",
    "the owner of up to two target permanents shuffles it into their library, then exiles the top card of their library. if it's a land card, they put it onto the battlefield. otherwise, they may cast it without paying its mana cost",
    "the owner of target permanent shuffles it into their library, then exiles the top card of their library. if it's a land card, they put it onto the battlefield. otherwise, they may cast it without paying its mana cost, then draw a card",
  ],
  parse: (ctx, pos) => {
    const head = literal('the owner of ')(ctx, pos);
    if (!head.ok) return head;
    const objects = satisfy(
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      (noun) => noun.det === 'target' && !noun.plural && !noun.upTo && noun.count === undefined,
    )(ctx, head.pos);
    if (!objects.ok) return objects;
    const rest = pattern(
      new RegExp(
        ` shuffles it into their library, then exiles the top card of their library\\. if it['’]s a land card, they put it onto the battlefield\\. otherwise, they may cast it without paying its mana cost${BOUNDARY}`,
        'iu',
      ),
    )(ctx, objects.pos);
    if (!rest.ok) return rest;
    if (MORE_AFTER.test(ctx.text.slice(rest.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'ownerShufflesExilesTop',
          { objects: objects.value },
          { start: pos, end: rest.pos },
        ),
      ],
      pos: rest.pos,
    };
  },
});

/** Quiet: it starts like the rules of the other "the owner of" sentences and must leave those where they were. */
export const OWNER_SHUFFLE_EXILE_EFFECT_RULES = [
  quietly(EFFECT_OWNER_SHUFFLES_EXILES_TOP_LAND_ELSE_CAST),
];
