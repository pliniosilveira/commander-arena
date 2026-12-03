/**
 * Effect rules of group G of the Eldrazi Incursion deck (issue 115): "Exile the top card of your library face down and look at it." and "When that token leaves the battlefield, put the
 * exiled card into your hand." (Ugin, the Ineffable). The second says something about the token the sentence before it created: `ir/fold-token.ts` folds it into that `createToken`
 * clause, after an exile of the top card; anywhere else it is read and not run.
 */
import { pattern } from '../../combinators';
import type { IrFlag, Span } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { BOUNDARY } from './dragons';
import { type Clauses, makeClause } from './operands';

function flag(rule: string, span: Span): IrFlag {
  return { kind: 'flag', value: true, span, rule };
}

/**
 * `effect.exile-top-face-down-look`: "exile the top card of your library face down and look at it" (CR 701.13, 406.3: the controller exiles the top card of their own library face down,
 * so that no player may examine it but the one the instruction allows, and looks at it). The engine's `exileTop` with `faceDown` and `lookAt`; the card is what `moved` names afterwards.
 * Not read: another library, more than one card, "look at it" without "face down", the card face up, another instruction after it in the same sentence.
 */
export const EFFECT_EXILE_TOP_FACE_DOWN_LOOK = defineRule<Clauses>({
  id: 'effect.exile-top-face-down-look',
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.13 (Exile)', 'CR 406.3 (Exile)', 'CR 401.1 (Library)'],
  examples: [
    'exile the top card of your library face down and look at it',
    'Exile the top card of your library face down and look at it',
  ],
  rejects: [
    'exile the top card of your library face down',
    'exile the top card of your library and look at it',
    'exile the top two cards of your library face down and look at them',
    "exile the top card of target opponent's library face down and look at it",
    'exile the top card of your library face down and look at it and draw a card',
    'exile the top card of your library face down and reveal it',
    'exile the top card of your graveyard face down and look at it',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.exile-top-face-down-look';
    const r = spanned(
      pattern(
        new RegExp(
          `exile the top card of your library face down and look at it${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'exileTop',
          {
            count: { kind: 'number', value: 1, span },
            faceDown: flag(id, span),
            lookAt: flag(id, span),
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.token-leaves-return-exiled`: "when that token leaves the battlefield, put the exiled card into your hand" (CR 603.7, 603.7c: a delayed triggered ability about the token the
 * sentence before it created, which triggers the first time that token leaves the battlefield; CR 603.6c: to any zone; the card is the one an exile of the top card exiled before the
 * token). The sentence is folded into the `createToken` clause before it (`ir/fold-token.ts`), the engine's `createToken.exiledToHandWhenLeaves`. Not read: "those tokens", "it",
 * "dies", "you may put", another zone, another card, another instruction after it.
 */
export const EFFECT_TOKEN_LEAVES_RETURN_EXILED = defineRule<Clauses>({
  id: 'effect.token-leaves-return-exiled',
  family: 'effect',
  leading: ['when'],
  cites: [
    'CR 603.7 (Handling Triggered Abilities)',
    'CR 603.7c (Handling Triggered Abilities)',
    'CR 603.6c (Handling Triggered Abilities)',
    'CR 400.7 (General)',
  ],
  examples: [
    'when that token leaves the battlefield, put the exiled card into your hand',
    'When that token leaves the battlefield, put the exiled card into your hand',
  ],
  rejects: [
    'when that token dies, put the exiled card into your hand',
    'when those tokens leave the battlefield, put the exiled card into your hand',
    'when it leaves the battlefield, put the exiled card into your hand',
    'when that token leaves the battlefield, you may put the exiled card into your hand',
    'when that token leaves the battlefield, put the exiled card onto the battlefield',
    "when that token leaves the battlefield, put the exiled card into its owner's graveyard",
    'when that token leaves the battlefield, put the exiled card into your hand and draw a card',
    'whenever that token leaves the battlefield, put the exiled card into your hand',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `when that token leaves the battlefield, put the exiled card into your hand${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.token-leaves-return-exiled',
          'tokenLeavesReturnExiled',
          {},
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const ELDRAZI_INCURSION_G_EFFECT_RULES = [
  EFFECT_EXILE_TOP_FACE_DOWN_LOOK,
  EFFECT_TOKEN_LEAVES_RETURN_EXILED,
];
