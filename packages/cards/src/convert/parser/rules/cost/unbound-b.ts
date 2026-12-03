/**
 * Cost rule of group B of the Eldrazi Unbound deck: "Discard a card with mana value X" (Kozilek, the Great Distortion).
 */
import { pattern } from '../../combinators';
import type { IrCost } from '../../ir/types';
import { defineRule } from '../registry';

const ID = 'cost.discard-mana-value-x';

/**
 * `cost.discard-mana-value-x`: "Discard a card with mana value X" (CR 701.9, 118.3, 202.3, 602.2b: the cost is paid after the targets are chosen, and "X" is the mana value of the spell the
 * effect of the ability targets, which the words after the colon say: "Counter target spell with mana value X"). One card of the hand with that mana value. The engine's `discard` with
 * `manaValueOfTarget`; the lowering of the ability reads it only with that effect. Not read: another number of cards, "a card with mana value 3", "X or less", "a creature card with mana
 * value X", "a card with the same mana value", the card named "this card".
 */
export const COST_DISCARD_MANA_VALUE_X = defineRule<IrCost>({
  id: ID,
  family: 'cost',
  leading: ['discard'],
  cites: [
    'CR 701.9 (Discard)',
    'CR 118.3 (Costs)',
    'CR 202.3 (Mana Value)',
    'CR 602.2b (Activating Activated Abilities)',
  ],
  examples: ['Discard a card with mana value X', 'discard a card with mana value X'],
  rejects: [
    'Discard a card',
    'Discard two cards with mana value X',
    'Discard a card with mana value 3',
    'Discard a card with mana value X or less',
    'Discard a creature card with mana value X',
    'Discard a card with mana value Y',
    'Discard cards with mana value X',
    'Discard this card with mana value X',
    'Discard a card with mana value X.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/discard a card with mana value X(?![\p{L}\p{N}])(?! or )/iu)(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const cost: IrCost = {
      kind: 'discard',
      amount: { kind: 'number', value: 1, span },
      manaValueOfTarget: true,
      span,
      rule: ID,
    };
    return { ok: true, value: cost, pos: r.pos };
  },
});

export const UNBOUND_B_COST_RULES = [COST_DISCARD_MANA_VALUE_X];
