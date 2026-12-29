/**
 * Damage dealt by a creature other than the source of the ability (stage P28, D-131), the engine's `dealDamage.from`:
 * "Target creature you control deals damage equal to its power to target creature you don't control." (a bite) and
 * "Whenever a creature you control enters, it deals damage equal to its power to any target." The creature is the
 * source of the damage (CR 120.1, 120.3: its lifelink, deathtouch, infect and wither apply, and prevention for that
 * source applies; it is never combat damage); it takes none back, unlike a fight (CR 701.14).
 */
import { choice, fail, literal, map, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { NUMBER_OR_X } from '../amount/index';
import { EQUAL_AMOUNTS } from '../amount/scaled';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, DAMAGE_RECIPIENTS, operands, single } from './operands';

/**
 * The amount of a damage clause, said before the recipient: "3 damage", "X damage", "damage equal to its power",
 * "damage equal to the number of creatures you control" (CR 120.3: the amount is worked out as the damage is dealt).
 */
export const DAMAGE_AMOUNT = choice<IrAmount>(
  // Crackle with Power (CR 107.3a): "five times X damage", before the number alone would read "five".
  map(
    sequence(family<IrAmount>('amount', { only: ['amount.times-x'] }), literal(' damage')),
    ([amount]) => amount,
  ),
  // Let the Galaxy Burn (CR 107.3a): "X plus 2 damage", before X alone would read "X".
  map(
    sequence(family<IrAmount>('amount', { only: ['amount.x-plus'] }), literal(' damage')),
    ([amount]) => amount,
  ),
  map(
    sequence(family<IrAmount>('amount', { only: NUMBER_OR_X }), literal(' damage')),
    ([amount]) => amount,
  ),
  map(
    sequence(literal('damage '), family<IrAmount>('amount', { only: EQUAL_AMOUNTS })),
    ([, amount]) => amount,
  ),
  // Stage P34 (D-152, CR 120.3, 603.12): "it deals that much damage to any target", the amount paid or the damage of the event.
  map(
    sequence(family<IrAmount>('amount', { only: ['amount.that-much'] }), literal(' damage')),
    ([amount]) => amount,
  ),
  // Fear of Burning Alive (CR 120.3, 603.2): "~ deals that amount of damage to target creature that player controls", the same damage of the event as "that much damage".
  map(
    sequence(family<IrAmount>('amount', { only: ['amount.that-much'] }), literal(' of damage')),
    ([amount]) => amount,
  ),
);

/**
 * `effect.bite`: "Target creature you control deals damage equal to its power to target creature or planeswalker you
 * don't control.", "Target creature you control deals 3 damage to any target.": one target creature deals the damage
 * (CR 120.3). The two targets are chosen as the spell is cast (CR 601.2c); if the creature is no longer a legal target as
 * the spell resolves it deals no damage (CR 608.2b). "Each other creature" as the recipient is read, and not run: it
 * would leave out the source of the ability, not the creature that deals the damage.
 */
export const EFFECT_BITE = defineRule<Clauses>({
  id: 'effect.bite',
  family: 'effect',
  leading: ['target', 'another'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 120.1 (Damage)',
    'CR 701.14 (Fight)',
    'CR 608.2b (Resolving Spells and Abilities)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    'target creature you control deals damage equal to its power to target creature you don’t control',
    "target creature you control deals damage equal to its power to target creature or planeswalker you don't control",
    'target creature you control deals damage equal to its power to any target',
    'target creature you control deals damage equal to its toughness to target creature',
    'target creature you control deals 3 damage to target creature',
    'target creature you control deals X damage to each opponent',
    'another target creature you control deals damage equal to its power to target creature',
    // Compel Brutality (CR 306.5c): a planeswalker deals damage equal to its loyalty.
    'target planeswalker you control deals damage equal to its loyalty to target creature or planeswalker an opponent controls',
  ],
  rejects: [
    'target creature you control deals damage to target creature',
    '~ deals damage equal to its power to target creature',
    'target creatures you control deal damage equal to their power to target creature',
    'two target creatures you control deal damage equal to their power to target creature',
    'target creature you control deals damage equal to its power',
    'target creature you control deals damage equal to its power to',
    'target creature you control deals damage equal to its power to it',
    'target creature you control deals damage equal to its power to target creature and draw a card',
    'target creature you control deal damage equal to its power to target creature',
    'target creature you control fights target creature you don’t control',
    'target player deals damage equal to its power to target creature',
    'up to one target creature you control deals damage equal to its power to target creature',
  ],
  parse: single(
    'effect.bite',
    sequence(
      // One target creature, never "up to" or plural: it names the source of the damage.
      (ctx, pos) => {
        const r = family<IrNoun>('noun', { only: ['noun.target-permanent'] })(ctx, pos);
        if (!r.ok) return r;
        const one = !r.value.plural && !r.value.upTo && r.value.count === undefined;
        return one ? r : fail(ctx, pos);
      },
      literal(' deals '),
      DAMAGE_AMOUNT,
      literal(' to '),
      operands(DAMAGE_RECIPIENTS, 'effect.bite'),
    ),
    ([source, , amount, , to]) => ({ verb: 'dealDamage', args: { source, amount, to } }),
  ),
});

/**
 * `effect.damage-to-itself-target`: "Target creature deals damage to itself equal to its power." (Repentance, Justice Strike, Kiku's Shadow; CR 120.3, 120.1): one target creature is the
 * source and the recipient of the damage, its own power as the damage is dealt. The engine's `dealDamage` from the target to the same target. Not read: "up to", several creatures,
 * "himself", another amount than its power, "if that creature has flying".
 */
export const EFFECT_DAMAGE_TO_ITSELF_TARGET = defineRule<Clauses>({
  id: 'effect.damage-to-itself-target',
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 120.1 (Damage)',
    'CR 115.1 (Targets)',
    'CR 608.2b (Resolving Spells and Abilities)',
  ],
  examples: [
    'target creature deals damage to itself equal to its power',
    'target creature deals damage to itself equal to its toughness',
  ],
  rejects: [
    'target creature deals damage to itself',
    'target creature deals damage to itself equal to its power and you gain 1 life',
    'target creature deals damage to himself equal to its power',
    'up to one target creature deals damage to itself equal to its power',
    'target creatures deal damage to themselves equal to their power',
    'target creature deals damage to itself equal to its',
    '~ deals damage to itself equal to its power',
  ],
  parse: single(
    'effect.damage-to-itself-target',
    sequence(
      (ctx, pos) => {
        const r = family<IrNoun>('noun', { only: ['noun.target-permanent'] })(ctx, pos);
        if (!r.ok) return r;
        const one = !r.value.plural && !r.value.upTo && r.value.count === undefined;
        return one && r.value.filter.types?.length === 1 && r.value.filter.types[0] === 'creature'
          ? r
          : fail(ctx, pos);
      },
      spanned(
        sequence(
          literal(' deals damage to itself '),
          family<IrAmount>('amount', { only: EQUAL_AMOUNTS }),
        ),
      ),
    ),
    ([source, tail]) => ({
      verb: 'dealDamage',
      args: {
        source,
        amount: tail.value[1],
        to: {
          kind: 'noun',
          det: 'anaphor',
          filter: { raw: 'it' },
          upTo: false,
          plural: false,
          other: false,
          span: tail.span,
          rule: 'effect.damage-to-itself-target',
        },
      },
    }),
  ),
});

export const BITE_RULES = [EFFECT_BITE, EFFECT_DAMAGE_TO_ITSELF_TARGET];
