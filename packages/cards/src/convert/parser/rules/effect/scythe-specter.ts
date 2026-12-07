/**
 * `effect.greatest-discarders-lose-life`: "Each player who discarded a card with the greatest mana value among cards discarded this way loses life equal to that mana value." (Scythe
 * Specter, CR 701.9, 202.3, 608.2c, 119.3, 101.4): after the instruction that made players discard, the engine's `loseLife` of the `PlayerSelector` `discardedThisWay` with `greatest` for
 * the amount `thisWay` `discardedGreatest`. Read only where the lowering finds a `discard` of the same text before it. Not read: the least mana value, "that card's mana value", another
 * verb, a single player, "this way" missing, an amount other than "that mana value", words after it.
 */
import { pattern } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

export const EFFECT_GREATEST_DISCARDERS_LOSE_LIFE = defineRule<Clauses>({
  id: 'effect.greatest-discarders-lose-life',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 701.9 (Discard)',
    'CR 202.3 (Mana Value)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 119.3 (Life)',
  ],
  examples: [
    'each player who discarded a card with the greatest mana value among cards discarded this way loses life equal to that mana value',
  ],
  rejects: [
    'each player who discarded a card with the least mana value among cards discarded this way loses life equal to that mana value',
    "each player who discarded a card with the greatest mana value among cards discarded this way loses life equal to that card's mana value",
    'each player who discarded a card with the greatest mana value among cards discarded loses life equal to that mana value',
    'each opponent who discarded a card with the greatest mana value among cards discarded this way loses life equal to that mana value',
    'each player who discarded a card with the greatest mana value among cards discarded this way loses 1 life',
    'a player who discarded a card with the greatest mana value among cards discarded this way loses life equal to that mana value',
    'each player who discarded a card with the greatest mana value among cards discarded this way gains life equal to that mana value',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.greatest-discarders-lose-life';
    const r = pattern(
      /each player who discarded a card with the greatest mana value among cards discarded this way loses life equal to that mana value(?![\p{L}\p{N}'’])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const players: IrNoun = {
      kind: 'noun',
      det: 'discardedThisWay',
      filter: { raw: ctx.text.slice(pos, r.pos) },
      upTo: false,
      plural: true,
      other: false,
      discardedGreatest: true,
      span,
      rule: id,
    };
    const amount: IrAmount = {
      kind: 'thisWay',
      what: 'discardedGreatest',
      words: [],
      span,
    };
    return {
      ok: true,
      value: [makeClause(id, 'loseLife', { player: players, amount }, span)],
      pos: r.pos,
    };
  },
});

export const SCYTHE_SPECTER_EFFECT_RULES = [EFFECT_GREATEST_DISCARDERS_LOSE_LIFE];
