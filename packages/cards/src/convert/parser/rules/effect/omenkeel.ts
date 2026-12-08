/**
 * Effect rules of The Omenkeel: "that player exiles that many cards from the top of their library. You may play lands from among those cards for as long as they remain exiled."
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrFlag, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';

const EXILES_ID = 'effect.that-player-exiles-that-many-top';

/**
 * `effect.that-player-exiles-that-many-top`: "that player exiles that many cards from the top of their library" (The Omenkeel; CR 701.13, 401.1, 608.2c): the player the trigger is about
 * exiles as many cards as the event says (combat damage dealt) from the top of their own library, one after the other, face up; they are what "those cards" names afterwards. The engine's
 * `exileTop` with `from`. Not read: another player, your own library, another number, "face down", a trailing instruction in the same clause.
 */
export const EFFECT_THAT_PLAYER_EXILES_THAT_MANY_TOP = defineRule<Clauses>({
  id: EXILES_ID,
  family: 'effect',
  leading: ['that'],
  cites: ['CR 701.13 (Exile)', 'CR 401.1 (Library)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['that player exiles that many cards from the top of their library'],
  rejects: [
    'each opponent exiles that many cards from the top of their library',
    'that player exiles that many cards from the top of your library',
    'that player exiles those cards from the top of their library',
    'that player exiles that many cards from their library',
    'that player exiles that many cards from the top of their library face down',
    'that player exiles that many cards from the top of their graveyard',
    'that player exiles that many cards from the top of their library and draws a card',
  ],
  parse: single(
    EXILES_ID,
    sequence(
      family<IrNoun>('noun', { only: ['noun.that-player'] }),
      literal(' exiles '),
      family<IrAmount>('amount', { only: ['amount.that-many'] }),
      pattern(
        new RegExp(
          ` cards from the top of their library${BOUNDARY}(?!\\s+face down)(?! and\\b(?! you\\b))`,
          'iu',
        ),
      ),
    ),
    ([from, , count]) => ({ verb: 'exileTop', args: { count, from } }),
  ),
});

const LANDS_ID = 'effect.may-play-lands-from-among-while-exiled';

/**
 * `effect.may-play-lands-from-among-while-exiled`: "you may play lands from among those cards for as long as they remain exiled" (The Omenkeel; CR 406.3, 305.1, 611.2b): the controller may
 * play the land cards among the cards the instruction before it exiled, for as long as they stay in exile (a card that leaves exile is a new object, CR 400.7); the other cards get no
 * permission. The engine's `mayPlay` of those cards filtered to lands, with `whileExiled`. Not read: another card kind, "cast", another length, "this turn", a trailing word.
 */
export const EFFECT_MAY_PLAY_LANDS_FROM_AMONG_WHILE_EXILED = defineRule<Clauses>({
  id: LANDS_ID,
  family: 'effect',
  leading: ['you', 'play'],
  cites: [
    'CR 406.3 (Exile)',
    'CR 305.1 (Lands)',
    'CR 611.2b (Continuous Effects)',
    'CR 400.7 (General)',
  ],
  examples: [
    'you may play lands from among those cards for as long as they remain exiled',
    'play lands from among those cards for as long as they remain exiled',
  ],
  rejects: [
    'you may play lands from among those cards',
    'you may play lands from among those cards this turn',
    'you may play lands from among those cards for as long as they remain exiled.',
    'you may play creatures from among those cards for as long as they remain exiled',
    'you may cast lands from among those cards for as long as they remain exiled',
    'you may play lands from among those cards for as long as they remains exiled',
    'you may play lands from among those cards for as long as they remain exiled and draw a card',
    'you may play lands from among those cards for as long as they remain exiled, then',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `(?:you may )?play lands from among those cards for as long as they remain exiled${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const flag: IrFlag = { kind: 'flag', value: true, span: r.value.span, rule: LANDS_ID };
    return {
      ok: true,
      value: [
        {
          ...makeClause(LANDS_ID, 'mayPlay', { landsOnly: flag }, r.value.span),
          duration: { kind: 'duration', scope: 'whileExiled', span: r.value.span, rule: LANDS_ID },
        },
      ],
      pos: r.pos,
    };
  },
});

export const OMENKEEL_EFFECT_RULES = [
  EFFECT_THAT_PLAYER_EXILES_THAT_MANY_TOP,
  EFFECT_MAY_PLAY_LANDS_FROM_AMONG_WHILE_EXILED,
];
