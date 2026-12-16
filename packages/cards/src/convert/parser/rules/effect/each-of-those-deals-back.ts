/**
 * Effect rule of Ravenous Gigantotherium: "Each of those creatures deals damage equal to its power to this creature." (CR 120.3, 608.2b, 608.2h): every creature the instruction before
 * it named as a target is a source of damage of its own, as much as its power was as the effect began, to the permanent with the ability. The engine's `dealDamageFromEach` with
 * `amount: 'power'`, whose `sources` is the slot of targets.
 */
import { literal, sequence } from '../../combinators';
import type { IrFlag, IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.each-of-those-deals-damage-equal-to-power-to-self';

/**
 * `effect.each-of-those-deals-damage-equal-to-power-to-self`: "each of those creatures deals damage equal to its power to ~". The group is the targets of the sentence before (the binding
 * pass makes "those creatures" the most recent plural noun), the recipient the card itself. Not read: a number of damage, another recipient ("that creature", "target creature",
 * "you"), "its toughness", the singular ("that creature deals", `effect.damage-back-to-self`), "each of them", a second instruction in the same sentence.
 */
export const EFFECT_EACH_OF_THOSE_DEALS_DAMAGE_EQUAL_TO_POWER_TO_SELF = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 608.2b (Resolving Spells and Abilities)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: [
    'each of those creatures deals damage equal to its power to ~',
    'each of those permanents deals damage equal to its power to ~',
  ],
  rejects: [
    'each of those creatures deals damage to ~',
    'each of those creatures deals 2 damage to ~',
    'each of those creatures deals damage equal to its toughness to ~',
    'each of those creatures deals damage equal to its power to that creature',
    'each of those creatures deals damage equal to its power to target creature',
    'each of those creatures deals damage equal to its power to you',
    'each of those creatures deals damage equal to its power to ~ and draws a card',
    'each of those creatures deal damage equal to its power to ~',
    'each of them deals damage equal to its power to ~',
    'each of these creatures deals damage equal to its power to ~',
    'those creatures deal damage equal to their power to ~',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('each of '),
      family<IrNoun>('noun', { only: ['noun.those-creatures'] }),
      literal(' deals damage equal to its power to '),
      family<IrNoun>('noun', { only: ['noun.self'] }),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, sources, , to] = r.value;
    const power: IrFlag = {
      kind: 'flag',
      value: true,
      span: { start: pos, end: r.pos },
      rule: ID,
    };
    return {
      ok: true,
      value: [
        makeClause(ID, 'dealDamageFromEach', { sources, to, power }, { start: pos, end: r.pos }),
      ],
      pos: r.pos,
    };
  },
});

export const EACH_OF_THOSE_DEALS_BACK_EFFECT_RULES = [
  quietly(EFFECT_EACH_OF_THOSE_DEALS_DAMAGE_EQUAL_TO_POWER_TO_SELF),
];
