/**
 * "Exchange control of target noncreature spell and target creature. Then the spell's controller may choose new targets for it." (Sudden Substitution; CR 701.12a, 701.12b, 110.2b,
 * 115.7d): the engine's `exchangeControl` of the two target slots (a spell on the stack and a permanent on the battlefield), then `chooseNewTargets` of the spell, asked of the player who
 * controls it once the exchange has run. Whether the exchange is complete, and whether each target is still legal, is read as the spell resolves.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

const EXCHANGE_CONTROL_SPELL_RETARGET: Lowering<IrClause, Effects> = {
  head: 'exchangeControlSpellRetarget',
  id: 'lower.exchange-control-spell-retarget',
  needs: [
    'effect:exchangeControl',
    'effect:chooseNewTargets',
    'selector:target',
    'ability:exchangeControlOfSpell',
  ],
  lower(clause, ctx) {
    const spellNoun = arg(clause, 'spell');
    const permanentNoun = arg(clause, 'permanent');
    if (spellNoun?.kind !== 'noun' || permanentNoun?.kind !== 'noun') return failure(clause);
    // One slot for the spell, used by both instructions: the exchange and the new targets are of the same spell.
    const spell = objectSelectorOf(spellNoun, ctx);
    if (!spell.ok) return spell;
    const permanent = objectSelectorOf(permanentNoun, ctx);
    if (!permanent.ok) return permanent;
    if (spell.value.kind !== 'target' || permanent.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'exchangeControl', first: spell.value, second: permanent.value },
        { kind: 'chooseNewTargets', spell: spell.value, chooser: 'spellController' },
      ],
      rule: clause.rule,
    };
  },
};

/** Volatile Stormdrake: the exchange, then on "if you do" the energy and the payment of the creature's mana value or its sacrifice (CR 118.12a). */
const EXCHANGE_CONTROL_ENERGY_OR_SACRIFICE: Lowering<IrClause, Effects> = {
  head: 'exchangeControlEnergyOrSacrifice',
  id: 'lower.exchange-control-energy-or-sacrifice',
  needs: [
    'effect:exchangeControl',
    'effect:conditional',
    'condition:didPrevious',
    'effect:gainEnergy',
    'effect:unlessPays',
    'effect:sacrifice',
    'selector:target',
  ],
  lower(clause, ctx) {
    const energy = arg(clause, 'energy');
    if (energy?.kind !== 'number') return failure(clause);
    const noun = arg(clause, 'creature');
    if (noun?.kind !== 'noun') return failure(clause);
    const creature = objectSelectorOf(noun, ctx);
    if (!creature.ok) return creature;
    if (creature.value.kind !== 'target') return failure(clause);
    const target = creature.value;
    return {
      ok: true,
      value: [
        { kind: 'exchangeControl', first: { kind: 'this' }, second: target },
        {
          kind: 'conditional',
          condition: { kind: 'didPrevious' },
          effect: {
            kind: 'sequence',
            effects: [
              { kind: 'gainEnergy', player: { kind: 'you' }, amount: energy.value },
              {
                kind: 'unlessPays',
                player: { kind: 'you' },
                cost: [{ kind: 'energyAmount', amount: { kind: 'manaValueOf', of: target } }],
                effect: { kind: 'sacrifice', objects: target },
              },
            ],
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** Gilded Drake: the exchange, then the sacrifice of the permanent when no exchange was made; the ability resolves even with its target illegal (CR 608.2b, 701.12a). */
const EXCHANGE_CONTROL_OR_SACRIFICE: Lowering<IrClause, Effects> = {
  head: 'exchangeControlOrSacrifice',
  id: 'lower.exchange-control-or-sacrifice',
  needs: [
    'effect:exchangeControl',
    'effect:conditional',
    'condition:didPrevious',
    'condition:not',
    'effect:sacrifice',
    'selector:target',
    'ability:resolvesWithIllegalTarget',
  ],
  lower(clause, ctx) {
    const noun = arg(clause, 'creature');
    if (noun?.kind !== 'noun') return failure(clause);
    const creature = objectSelectorOf(noun, ctx);
    if (!creature.ok) return creature;
    if (creature.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'exchangeControl',
          first: { kind: 'this' },
          second: creature.value,
          resolvesWithIllegalTarget: true,
        },
        {
          kind: 'conditional',
          condition: { kind: 'not', term: { kind: 'didPrevious' } },
          effect: { kind: 'sacrifice', objects: { kind: 'this' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const EXCHANGE_SPELL_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXCHANGE_CONTROL_SPELL_RETARGET,
  EXCHANGE_CONTROL_ENERGY_OR_SACRIFICE,
  EXCHANGE_CONTROL_OR_SACRIFICE,
];
