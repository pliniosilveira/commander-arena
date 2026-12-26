/**
 * Effect rules of the last cards of the top 1,500 (group 6). The lowerings are in `lower/top1500-g6.ts`.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrCost } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, family, quietly, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const SHUFFLE_ID = 'effect.its-owner-shuffles-graveyard';

/**
 * `effect.its-owner-shuffles-graveyard`: "its owner shuffles their graveyard into their library" (CR 108.3, 404.1, 701.24): every card in the graveyard of the owner of the card the
 * ability is about goes into that library, which that player shuffles. Read by the lowering only in an ability about the card itself. Not read: another player, only some cards, a
 * following instruction in the same clause.
 */
export const EFFECT_ITS_OWNER_SHUFFLES_GRAVEYARD = defineRule<Clauses>({
  id: SHUFFLE_ID,
  family: 'effect',
  leading: ['its'],
  cites: ['CR 701.24 (Shuffle)', 'CR 404.1 (Graveyard)', 'CR 108.3 (Owner and Controller)'],
  examples: [
    'its owner shuffles their graveyard into their library',
    'Its owner shuffles their graveyard into their library',
  ],
  rejects: [
    'its owner shuffles it into their library',
    'its owner shuffles their hand and graveyard into their library',
    'its controller shuffles their graveyard into their library',
    'its owner shuffles their graveyard',
    'its owner shuffles their graveyard into their library and draws a card',
    'its owner shuffle their graveyard into their library',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/its owner shuffles their graveyard into their library(?=\.|$)/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(SHUFFLE_ID, 'ownerShufflesGraveyard', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

const PAY_ELSE_COPY_ID = 'effect.they-may-pay-else-you-copy';

/**
 * `effect.they-may-pay-else-you-copy`: "they may pay {2}. If they don't, you may copy that spell. You may choose new targets for the copy" (Wandering Archaic; CR 118.12a, 707.10,
 * 707.10c): the player who cast the spell may pay the mana; if they do not, the controller may copy it. The last sentence may be absent. Not read: another payer, a cost that is not
 * mana, another instruction for the player who does not pay.
 */
export const EFFECT_THEY_MAY_PAY_ELSE_COPY = defineRule<Clauses>({
  id: PAY_ELSE_COPY_ID,
  family: 'effect',
  leading: ['they'],
  cites: ['CR 118.12a (Costs)', 'CR 707.10 (Copying Objects)', 'CR 707.10c (Copying Objects)'],
  examples: [
    "they may pay {2}. If they don't, you may copy that spell. You may choose new targets for the copy",
    "they may pay {1}{U}. If they don't, you may copy that spell",
  ],
  rejects: [
    "they may pay {2}. If they don't, copy that spell",
    'they may pay {2}. If they do, you may copy that spell',
    "they may pay {2}. If they don't, you may copy that spell twice",
    "you may pay {2}. If you don't, you may copy that spell",
    "they may pay 2 life. If they don't, you may copy that spell",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('they may pay '),
        family<IrCost>('cost', { only: ['cost.mana'] }),
        pattern(/\. if they don['’]t, you may copy that spell/iu),
        pattern(/(\. you may choose new targets for the copy)?(?=\.|$)/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, cost, , newTargets] = r.value.value;
    const span = r.value.span;
    return {
      ok: true,
      value: [
        makeClause(
          PAY_ELSE_COPY_ID,
          'theyMayPayElseCopy',
          {
            cost: { kind: 'costList', costs: [cost], span, rule: PAY_ELSE_COPY_ID },
            ...(newTargets[1] === undefined
              ? {}
              : { newTargets: flag(PAY_ELSE_COPY_ID, true, span) }),
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const EXPLORE_ID = 'effect.each-player-reveals-land-and-spell';

/**
 * `effect.each-player-reveals-land-and-spell`: "each player looks at the top five cards of their library and may reveal a land card and/or an instant or sorcery card from among
 * them. Each player puts the cards they revealed this way into their hand and the rest on the bottom of their library in a random order" (Explore the Vastlands; CR 101.4,
 * 701.20a, 401.4). Not read: other kinds, another player, other places for the cards.
 */
export const EFFECT_EACH_PLAYER_REVEALS_LAND_AND_SPELL = defineRule<Clauses>({
  id: EXPLORE_ID,
  family: 'effect',
  leading: ['each'],
  cites: ['CR 101.4 (APNAP Order)', 'CR 701.20a (Reveal)', 'CR 401.4 (Library)'],
  examples: [
    'each player looks at the top five cards of their library and may reveal a land card and/or an instant or sorcery card from among them. Each player puts the cards they revealed this way into their hand and the rest on the bottom of their library in a random order',
  ],
  rejects: [
    'each player looks at the top five cards of their library and may reveal a land card from among them',
    'each opponent looks at the top five cards of their library and may reveal a land card and/or an instant or sorcery card from among them. Each player puts the cards they revealed this way into their hand and the rest on the bottom of their library in a random order',
    'each player looks at the top five cards of their library and may reveal a land card and/or an instant or sorcery card from among them. Each player puts the cards they revealed this way into their graveyard and the rest on the bottom of their library in a random order',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        pattern(/each player looks at the top /iu),
        quantity,
        pattern(
          / cards of their library and may reveal a land card and\/or an instant or sorcery card from among them\. each player puts the cards they revealed this way into their hand and the rest on the bottom of their library in a random order(?=\.|$)/iu,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const count = r.value.value[1];
    const span = r.value.span;
    return {
      ok: true,
      value: [
        makeClause(
          EXPLORE_ID,
          'eachPlayerRevealsLandAndSpell',
          { count: { kind: 'number', value: count, span } },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const TOP1500_G6_EFFECT_RULES = [
  EFFECT_EACH_PLAYER_REVEALS_LAND_AND_SPELL,
  EFFECT_ITS_OWNER_SHUFFLES_GRAVEYARD,
  EFFECT_THEY_MAY_PAY_ELSE_COPY,
].map(quietly);
