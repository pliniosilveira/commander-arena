/**
 * Effect rule of the hand-discard spells (Duress, Thoughtseize, Inquisition of Kozilek, Kitesail Freebooter, Agonizing Syphon family; CR 701.9, 701.20a, 402.3, 608.2d): "Target opponent
 * reveals their hand. You choose a nonland card from it. That player discards that card."
 */
import { fail, pattern, satisfy } from '../../combinators';
import type { IrNameArg, IrNoun } from '../../ir/types';
import { REVEAL_HAND_CHOOSE_SOURCE, revealHandLimit } from '../../reveal-hand-filters';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.reveal-hand-choose-discard';

/**
 * `effect.reveal-hand-choose-discard`: "Target opponent reveals their hand. You choose a nonland card from it. That player discards that card." (CR 701.9, 701.20a, 402.3, 608.2d): the
 * three sentences are one instruction that `splitSentences` keeps together. The hand is revealed to every player, the controller (not the player whose hand it is) chooses a card of the
 * kind the sentence names (`reveal-hand-filters.ts`; nothing is chosen when the hand holds none), and that player discards it. The engine's `moveToZone` of a `choose` selector from the
 * hand of the target player (`fromHandOf`, `revealHand`) with `discard`. Not read: "each opponent", your own hand, "they choose", a mana value or a name, another kind of card, exile,
 * a second card, a trailing instruction in the same sentence.
 */
export const EFFECT_REVEAL_HAND_CHOOSE_DISCARD = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 701.9 (Discard)',
    'CR 701.20 (Reveal)',
    'CR 402.3 (Hand)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'target opponent reveals their hand. You choose a nonland card from it. That player discards that card',
    'target player reveals their hand. You choose a card from it. That player discards that card',
    'target opponent reveals their hand. You choose a noncreature, nonland card from it. That player discards that card',
    'target opponent reveals their hand. You choose a creature or planeswalker card from it. That player discards that card',
    'target player reveals their hand. You choose an instant or sorcery card from it. That player discards that card',
    'target player reveals their hand. You choose a nonland card from it with mana value 3 or less. That player discards that card',
    'target player reveals their hand. You choose a card with mana value X or less from it. That player discards that card',
  ],
  rejects: [
    'target opponent reveals their hand',
    'target opponent reveals their hand. You choose a nonland card from it',
    'target opponent reveals their hand. You choose a nonland card from it. Exile that card',
    'each opponent reveals their hand. You choose a nonland card from it. That player discards that card',
    'target opponent reveals their hand. They choose a nonland card from it. That player discards that card',
    'target opponent reveals their hand. You choose a nonland card with mana value 3 or less from it with mana value 2 or greater. That player discards that card',
    'target opponent reveals their hand. You choose a nonland card from it with mana value less than 3. That player discards that card',
    'target opponent reveals their hand. You choose a nonland card from it. That player discards that card and draws a card',
    'target opponent reveals their hand. You choose two nonland cards from it. That player discards those cards',
    'you reveal your hand. You choose a nonland card from it. That player discards that card',
  ],
  parse: (ctx, pos) => {
    const who = satisfy(
      family<IrNoun>('noun', { only: ['noun.player'] }),
      (n) => n.det === 'target' && n.anyNumber !== true,
    )(ctx, pos);
    if (!who.ok) return who;
    const tail = pattern(
      new RegExp(
        `\\s+reveals their hand\\.\\s+${REVEAL_HAND_CHOOSE_SOURCE}\\.\\s+that player discards that card(?![\\p{L}\\p{N}])(?!,| and\\b| then\\b)`,
        'iu',
      ),
    )(ctx, who.pos);
    if (!tail.ok) return tail;
    const limit = revealHandLimit(tail.value);
    if (limit === null) return fail(ctx, pos);
    const span = { start: who.pos, end: tail.pos };
    const kind: IrNameArg = {
      kind: 'name',
      name: (tail.value[1] ?? '').toLowerCase().replace(/\s+/g, ' '),
      span,
      rule: ID,
    };
    const limitArg: IrNameArg | undefined =
      limit === undefined ? undefined : { kind: 'name', name: limit, span, rule: ID };
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'revealHandChooseDiscard',
          { player: who.value, kind, ...(limitArg === undefined ? {} : { limit: limitArg }) },
          { start: pos, end: tail.pos },
        ),
      ],
      pos: tail.pos,
    };
  },
});
