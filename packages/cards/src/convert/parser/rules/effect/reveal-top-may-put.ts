/**
 * Effect rule of the Eldrazi Unbound deck (issue 130, Matter Reshaper): "Reveal the top card of your library. You may put that card onto the battlefield if it's a permanent card with
 * mana value 3 or less. Otherwise, put that card into your hand." The engine runs `revealTop` with `optional` (rules/reveal-top.ts); only the words are new. The three sentences of the
 * instruction are kept together by the segmenter (`segment.ts`).
 */
import { fail, pattern } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { PERMANENT_TAKEN_CARD } from './library';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.reveal-top-may-put';

/**
 * `effect.reveal-top-may-put`: "reveal the top card of your library. You may put that card onto the battlefield if it's a permanent card with mana value 3 or less. Otherwise, put that
 * card into your hand." (CR 701.20a: revealing shows the card to every player; CR 608.2c, 608.2d: the player says whether to put the card onto the battlefield when it is of the kind, and
 * a card they do not put there goes into their hand, as one that is not of the kind does; CR 202.3: the mana value of a card in a library, an {X} counting as 0; CR 110.4a: a permanent
 * card). The engine's `revealTop` of your own library, `optional`, with the kind of card (a filter with a mana value limit). Not read: more than the top card, another library, no "you
 * may", a card put onto the battlefield tapped, no "otherwise" sentence, another place for the other cards, a mana value other than "N or less", a trailing instruction.
 */
export const EFFECT_REVEAL_TOP_MAY_PUT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 202.3 (Mana Value)',
    'CR 110.4a (Permanents)',
  ],
  examples: [
    "reveal the top card of your library. You may put that card onto the battlefield if it's a permanent card with mana value 3 or less. Otherwise, put that card into your hand",
    'reveal the top card of your library. You may put that card onto the battlefield if it’s a permanent card with mana value 0 or less. Otherwise, put that card into your hand',
  ],
  rejects: [
    "reveal the top card of your library. You may put that card onto the battlefield if it's a permanent card with mana value 3 or less",
    "reveal the top card of your library. You may put that card onto the battlefield if it's a permanent card. Otherwise, put that card into your hand",
    "reveal the top card of your library. You may put that card onto the battlefield if it's a permanent card with mana value 3 or more. Otherwise, put that card into your hand",
    "reveal the top card of your library. Put that card onto the battlefield if it's a permanent card with mana value 3 or less. Otherwise, put that card into your hand",
    "reveal the top card of their library. You may put that card onto the battlefield if it's a permanent card with mana value 3 or less. Otherwise, put that card into your hand",
    "reveal the top two cards of your library. You may put that card onto the battlefield if it's a permanent card with mana value 3 or less. Otherwise, put that card into your hand",
    "reveal the top card of your library. You may put that card onto the battlefield tapped if it's a permanent card with mana value 3 or less. Otherwise, put that card into your hand",
    "reveal the top card of your library. You may put that card onto the battlefield if it's a permanent card with mana value 3 or less. Otherwise, put that card into your graveyard",
    "reveal the top card of your library. You may put that card onto the battlefield if it's a permanent card with mana value 3 or less. Otherwise, put that card into your hand and draw a card",
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /reveal the top card of your library\. you may put that card onto the battlefield if it['’]s /iu,
    )(ctx, pos);
    if (!head.ok) return head;
    const card = PERMANENT_TAKEN_CARD(ctx, head.pos);
    if (!card.ok) return card;
    const limit = pattern(new RegExp(` with mana value (\\d+) or less${BOUNDARY}`, 'iu'))(
      ctx,
      card.pos,
    );
    if (!limit.ok) return limit;
    const tail = pattern(
      new RegExp(`\\.\\s+otherwise, put that card into your hand${BOUNDARY}`, 'iu'),
    )(ctx, limit.pos);
    if (!tail.ok) return tail;
    // The sentence ends here: nothing joins another instruction to it.
    if (/^(?:,| and\b| then\b)/iu.test(ctx.text.slice(tail.pos))) return fail(ctx, pos);
    const span = { start: pos, end: tail.pos };
    const filter: IrFilter = {
      ...card.value.filter,
      manaValue: { cmp: 'atMost', value: Number(limit.value[1]) },
      raw: ctx.text.slice(head.pos, limit.pos),
    };
    const what: IrNoun = { ...card.value, filter, span: { start: head.pos, end: limit.pos } };
    return {
      ok: true,
      value: [makeClause(ID, 'revealTopMayPut', { what }, span)],
      pos: tail.pos,
    };
  },
});

/**
 * `effect.reveal-top-may-put-else-bottom`: "reveal the top card of your library. If it's a permanent card, you may put it onto the battlefield. Otherwise, you may put it on the
 * bottom of your library" (Aid from the Cowl; CR 701.20a, 608.2c, 608.2d, 110.4a): a permanent card may enter; any card not put there, a declined one included, may go to the
 * bottom or stay on top. Not read: another kind of card, "that card", another place, no "you may" in either sentence, a trailing instruction.
 */
export const EFFECT_REVEAL_TOP_MAY_PUT_ELSE_BOTTOM = defineRule<Clauses>({
  id: 'effect.reveal-top-may-put-else-bottom',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 110.4a (Permanents)',
  ],
  examples: [
    "reveal the top card of your library. If it's a permanent card, you may put it onto the battlefield. Otherwise, you may put it on the bottom of your library",
  ],
  rejects: [
    "reveal the top card of your library. If it's a creature card, you may put it onto the battlefield. Otherwise, you may put it on the bottom of your library",
    "reveal the top card of your library. If it's a permanent card, put it onto the battlefield. Otherwise, you may put it on the bottom of your library",
    "reveal the top card of your library. If it's a permanent card, you may put it onto the battlefield. Otherwise, put it on the bottom of your library",
    "reveal the top card of your library. If it's a permanent card, you may put it onto the battlefield",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `reveal the top card of your library\\. if it['’]s a permanent card, you may put it onto the battlefield\\. otherwise, you may put it on the bottom of your library${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (/^(?:,| and\b| then\b)/iu.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          'effect.reveal-top-may-put-else-bottom',
          'revealTopPermanentElseBottom',
          {},
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

export const REVEAL_TOP_MAY_PUT_EFFECT_RULES = [
  EFFECT_REVEAL_TOP_MAY_PUT,
  EFFECT_REVEAL_TOP_MAY_PUT_ELSE_BOTTOM,
].map(quietly);
