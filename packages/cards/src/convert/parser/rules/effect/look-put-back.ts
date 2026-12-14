/**
 * Effect rule of Dimir Charm (issue 1014, deck Lazav): "Look at the top three cards of target player's library. Put one back and the rest into that player's graveyard." The lowering is
 * in `lower/look-put-back.ts`.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrArg, IrNoun } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.look-target-library-put-one-back';

/** "the top three cards of target player's library": the count of cards (two or more) and the player whose library it is (a target, never "each"). */
const TOP_OF_TARGET_LIBRARY = sequence(
  literal('look at the top '),
  satisfy(
    family<IrArg>('amount', { only: ['amount.number'] }),
    (a) => a.kind === 'number' && a.value >= 2,
  ),
  literal(' cards of '),
  satisfy(
    family<IrNoun>('noun', { only: ['noun.player'] }),
    (n) => n.det === 'target' && n.anyNumber !== true,
  ),
);

/**
 * `effect.look-target-library-put-one-back`: "look at the top three cards of target player's library. Put one back and the rest into that player's graveyard" (Dimir Charm; CR 401.2
 * Library: the order of a library is hidden, 701.20e Look, 404.1 Graveyard: a card goes to its owner's graveyard, here the owner of the library). Two sentences that `splitSentences`
 * keeps together. The engine's `lookAtTop` of the library of the target player: exactly one card of any kind stays on top, unrevealed (`take.to` `top`), the rest go into the graveyard.
 * Not read: your own library, "each opponent", one card, another number put back, another place for the rest ("your graveyard", exile, the bottom), a trailing instruction.
 */
export const EFFECT_LOOK_TARGET_LIBRARY_PUT_ONE_BACK = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 401.2 (Library)',
    'CR 701.20e (Reveal)',
    'CR 404.1 (Graveyard)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    "look at the top three cards of target player's library. put one back and the rest into that player's graveyard",
    'look at the top two cards of target opponent’s library. put one back and the rest into that player’s graveyard',
  ],
  rejects: [
    "look at the top three cards of your library. put one back and the rest into that player's graveyard",
    "look at the top three cards of each opponent's library. put one back and the rest into that player's graveyard",
    "look at the top card of target player's library. put one back and the rest into that player's graveyard",
    "look at the top three cards of target player's library. put two back and the rest into that player's graveyard",
    "look at the top three cards of target player's library. put one back and the rest into your graveyard",
    "look at the top three cards of target player's library. put one back and the rest into exile",
    "look at the top three cards of target player's library. put one back and the rest on the bottom of that library",
    "look at the top three cards of target player's library. put one back",
    "look at the top three cards of target player's library. put one back and the rest into that player's graveyard and draw a card",
  ],
  parse: (ctx, pos) => {
    const head = TOP_OF_TARGET_LIBRARY(ctx, pos);
    if (!head.ok) return head;
    const [, count, , from] = head.value;
    const tail = spanned(
      pattern(
        /['’]s library\. put one back and the rest into that player['’]s graveyard(?![\p{L}\p{N}])(?!,| and\b| then\b)(?!\.\s)/iu,
      ),
    )(ctx, head.pos);
    if (!tail.ok) return tail;
    const span = { start: pos, end: tail.pos };
    return {
      ok: true,
      value: [makeClause(RULE, 'lookPutOneBack', { count, from }, span)],
      pos: tail.pos,
    };
  },
});

export const LOOK_PUT_BACK_EFFECT_RULES = [EFFECT_LOOK_TARGET_LIBRARY_PUT_ONE_BACK].map(quietly);
