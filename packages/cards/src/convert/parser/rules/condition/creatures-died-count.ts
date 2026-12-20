/**
 * Condition of Tallyman of Nurgle: "seven or more creatures died this turn" (CR 700.4, 603.4), the test of an "instead" sentence. The engine's `diedThisTurn` amount of creatures
 * under any player's control (the turn's history of every seat), at least that many.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrCondition } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, spanned } from '../registry';

const ID = 'condition.creatures-died-at-least';

/**
 * `condition.creatures-died-at-least`: "two or more creatures died this turn" (CR 700.4: a creature dies when it is put into a graveyard from the battlefield; CR 603.4: an intervening
 * "if" is checked as the trigger event happens and as the ability resolves). A count of two or more, of the creatures of every player. Not read: "one or more" (that is
 * `condition.creature-died-this-turn`'s "a creature"), "creature cards", another controller, "last turn".
 */
export const CONDITION_CREATURES_DIED_AT_LEAST = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'],
  cites: ['CR 700.4 (Dies)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: ['seven or more creatures died this turn', 'three or more creatures died this turn'],
  rejects: [
    'seven or more creatures died last turn',
    'seven or more creatures die this turn',
    'seven or more creature cards died this turn',
    'seven or more creatures died under your control this turn',
    'seven or more creatures died this turn.',
    'one or more creatures died this turn',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(satisfy(quantity, (n) => n >= 2)),
      literal(' or more creatures died this turn'),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const amount: IrAmount = {
      kind: 'diedThisTurn',
      controller: 'any',
      types: ['creature'],
      span,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'amountIs', amount, compare: { cmp: 'atLeast', value: r.value[0].value } },
        span,
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

const PUT_ID = 'condition.put-into-your-graveyard-this-turn';

/**
 * `condition.put-into-your-graveyard-this-turn`: "an enchantment was put into your graveyard from the battlefield this turn" (Kami of Transience; CR 400.3, 108.3: a card goes to its
 * owner's graveyard, so these are the permanents the controller owned, whoever controlled them; CR 111.7: a token is put into a graveyard too; CR 603.4: an intervening "if" is checked
 * as the trigger event happens and as the ability resolves). One card type; the engine's `diedThisTurn` amount with `intoYourGraveyard`, at least one. Not read: "a graveyard",
 * "an opponent's graveyard", a subtype, several types, "last turn".
 */
export const CONDITION_PUT_INTO_YOUR_GRAVEYARD_THIS_TURN = defineRule<IrCondition>({
  id: PUT_ID,
  family: 'condition',
  leading: ['a', 'an'],
  cites: ['CR 400.3 (General)', 'CR 108.3 (Cards)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'an enchantment was put into your graveyard from the battlefield this turn',
    'an artifact was put into your graveyard from the battlefield this turn',
  ],
  rejects: [
    'an enchantment was put into a graveyard from the battlefield this turn',
    "an enchantment was put into an opponent's graveyard from the battlefield this turn",
    'an enchantment was put into your graveyard from the battlefield last turn',
    'an enchantment was put into your graveyard this turn',
    'an Aura was put into your graveyard from the battlefield this turn',
    'an enchantment card was put into your graveyard from the battlefield this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /an? (artifact|battle|creature|enchantment|land|planeswalker) was put into your graveyard from the battlefield this turn(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const amount: IrAmount = {
      kind: 'diedThisTurn',
      controller: 'any',
      types: [(r.value[1] ?? '').toLowerCase()],
      intoYourGraveyard: true,
      span,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'amountIs', amount, compare: { cmp: 'atLeast', value: 1 } },
        span,
        rule: PUT_ID,
      },
      pos: r.pos,
    };
  },
});

export const CREATURES_DIED_COUNT_CONDITION_RULES = [
  CONDITION_CREATURES_DIED_AT_LEAST,
  CONDITION_PUT_INTO_YOUR_GRAVEYARD_THIS_TURN,
];
