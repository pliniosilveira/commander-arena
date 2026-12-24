/**
 * "Exile the top card of your library face down. You may look at that card for as long as it remains exiled. You may play that card without paying its mana cost for as long as ~ remains on
 * the battlefield." (Intet, the Dreamer; CR 406.3, 601.2, 305.1, 118.9, 611.2b). Three sentences that `splitSentences` keeps together: the engine's `exileTop` face down, then `mayPlay` of
 * the card, free and looked at, which lasts `whileSourceRemains`.
 */
import { pattern } from '../../combinators';
import type { IrDuration, IrFlag } from '../../ir/types';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.exile-face-down-play-while-remains';

export const EFFECT_EXILE_FACE_DOWN_PLAY_WHILE_REMAINS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 406.3 (Exile)',
    'CR 601.2 (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 118.9 (Costs)',
    'CR 611.2b (Continuous Effects)',
  ],
  examples: [
    'exile the top card of your library face down. You may look at that card for as long as it remains exiled. You may play that card without paying its mana cost for as long as ~ remains on the battlefield',
  ],
  rejects: [
    'exile the top card of your library face down',
    'exile the top card of your library face down. You may look at that card for as long as it remains exiled',
    'exile the top card of your library. You may look at that card for as long as it remains exiled. You may play that card without paying its mana cost for as long as ~ remains on the battlefield',
    'exile the top card of your library face down. You may play that card without paying its mana cost for as long as ~ remains on the battlefield',
    'exile the top card of your library face down. You may look at that card for as long as it remains exiled. You may play that card for as long as ~ remains on the battlefield',
    'exile the top card of your library face down. You may look at that card for as long as it remains exiled. You may play that card without paying its mana cost for as long as you control ~',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /exile the top card of your library face down\. you may look at that card for as long as it remains exiled\. you may play that card without paying its mana cost for as long as ~ remains on the battlefield(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const flag: IrFlag = { kind: 'flag', value: true, span, rule: ID };
    const duration: IrDuration = { kind: 'duration', scope: 'whileSelfRemains', span, rule: ID };
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'exileTop',
          { count: { kind: 'number', value: 1, span }, faceDown: flag },
          span,
        ),
        { ...makeClause(ID, 'mayPlay', { lookAt: flag, free: flag }, span), duration },
      ],
      pos: r.pos,
    };
  },
});

export const EXILE_FACE_DOWN_PLAY_WHILE_REMAINS_RULES = [EFFECT_EXILE_FACE_DOWN_PLAY_WHILE_REMAINS];
