/**
 * Effect rule of the Science! (Fallout) deck, Overencumbered: "that player may pay {1} for each artifact they control. If they don't, creatures can't attack this combat."
 */
import { choice, literal, map, pattern, sequence } from '../../combinators';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.pay-count-or-cant-attack';

/** The permanents "they control" the payment counts: each is a card type. */
const COUNTED = ['artifact', 'creature', 'enchantment', 'land'] as const;

/**
 * `effect.pay-count-or-cant-attack`: "that player may pay {1} for each artifact they control. If they don't, creatures can't attack this combat" (CR 118.12a, 107.3, 508.1a, 511.3): the player
 * the trigger is about (the player whose turn it is) is asked to pay as much generic mana as they control permanents of the type, counted as they are asked; one who does not pay (or has
 * none to count, and so owes nothing) leaves every creature unable to attack until the end of combat. The engine's `unlessPays` of the trigger's player with `xIsCount`, and `restrictGroup`
 * of `cantAttack` for the creatures of every player this combat. Only this wording: another amount, "you" or "each opponent" as the payer, another duration, a group of creatures.
 */
export const EFFECT_PAY_COUNT_OR_CANT_ATTACK = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 118.12a (Costs)',
    'CR 107.3 (Mana Symbols)',
    'CR 508.1a (Declare Attackers Step)',
    'CR 511.3 (End of Combat Step)',
  ],
  examples: [
    "that player may pay {1} for each artifact they control. If they don't, creatures can't attack this combat",
    'That player may pay {1} for each artifact they control. If they don’t, creatures can’t attack this combat',
    "that player may pay {1} for each creature they control. If they don't, creatures can't attack this combat",
  ],
  rejects: [
    "that player may pay {1} for each artifact they control. If they don't, creatures can't attack this turn",
    "that player may pay {1} for each artifact they control. If they don't, creatures can't attack",
    "that player may pay {2} for each artifact they control. If they don't, creatures can't attack this combat",
    "that player may pay {1} for each artifact you control. If they don't, creatures can't attack this combat",
    "that player may pay {1} for each artifact they control. If you don't, creatures can't attack this combat",
    "that player may pay {1} for each artifact they control. If they don't, creatures you control can't attack this combat",
    "that player may pay {1} for each artifact they control. If they don't, they can't attack this combat",
    "that player may pay {1} for each card in their hand. If they don't, creatures can't attack this combat",
    "that opponent may pay {1} for each artifact they control. If they don't, creatures can't attack this combat",
    "each player may pay {1} for each artifact they control. If they don't, creatures can't attack this combat",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('that player may pay {1} for each '),
        choice(...COUNTED.map((word) => map(literal(word), () => word))),
        literal(' they control. '),
        pattern(/if they don['’]t, creatures can['’]t attack this combat(?![\p{L}\p{N}])/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'payCountOrCantAttack',
          { counted: { kind: 'name', name: r.value.value[1], span, rule: ID } },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const PAY_COUNT_OR_CANT_ATTACK_EFFECT_RULES = [EFFECT_PAY_COUNT_OR_CANT_ATTACK].map(quietly);
