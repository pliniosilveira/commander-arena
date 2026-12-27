/**
 * Lowerings of the prevention that also does something (the Blame Game deck; CR 615.5, 615.8, 609.7, 614.9): the engine's `preventDamage` with `reflect` and `once`, a `chooseObjects`
 * of a source of damage, and `redirectDamageTo`. Same contract as effects.ts: each declares the engine features it needs and is checked before it runs.
 */
import type { Color, Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { colorLetter } from './nouns';
import { PREVENT_DAMAGE } from './prevent';
import type { Lowering } from './types';

/**
 * "Prevent all damage that would be dealt to you and planeswalkers you control this turn by sources you don't control. If damage from a creature source is prevented this way, ~ deals that
 * much damage to that creature. If damage from a noncreature source is prevented this way, ~ deals that much damage to the source's controller." (Comeuppance, CR 615.5): the shields of the
 * prevention (one for each recipient), each with `reflect: 'creatureOrController'`.
 */
const PREVENT_DAMAGE_REFLECT_CREATURE: Lowering<IrClause, Effects> = {
  head: 'preventDamageReflectCreature',
  id: 'lower.prevent-damage-reflect-creature',
  needs: ['effect:preventDamage', 'duration:untilEndOfTurn', 'selector:damageReflected'],
  takesDuration: true,
  lower(clause, ctx) {
    const shields = PREVENT_DAMAGE.lower({ ...clause, verb: 'preventDamage' }, ctx);
    if (!shields.ok) return shields;
    const reflected: Effect[] = [];
    for (const shield of shields.value) {
      if (shield.kind !== 'preventDamage' || shield.amount !== 'all') return failure(clause);
      reflected.push({ ...shield, reflect: 'creatureOrController' });
    }
    return { ok: true, value: reflected, rule: clause.rule };
  },
};

/**
 * "The next time a source of your choice would deal damage to you this turn, prevent that damage. If damage is prevented this way, ~ deals that much damage to that source's controller."
 * (Deflecting Palm, CR 609.7a, 615.8, 615.5): the controller chooses a source as the spell resolves, then a shield for the next damage that source would deal to them, which makes the
 * spell deal that much damage to the controller of the source.
 */
const PREVENT_DAMAGE_SOURCE_CHOICE: Lowering<IrClause, Effects> = {
  head: 'preventDamageSourceChoice',
  id: 'lower.prevent-damage-source-choice',
  needs: [
    'effect:chooseObjects',
    'effect:preventDamage',
    'duration:untilEndOfTurn',
    'selector:damageReflected',
    'selector:damageSourceChoice',
  ],
  takesDuration: true,
  lower(clause) {
    if (clause.duration?.scope !== 'thisTurn') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'chooseObjects',
          id: 'source',
          filter: {},
          count: 1,
          exactly: true,
          damageSource: true,
        },
        {
          kind: 'preventDamage',
          scope: 'all',
          amount: 'all',
          to: { kind: 'you' },
          by: { kind: 'chosen', id: 'source' },
          once: true,
          reflect: 'sourceController',
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "The next time a [white] source of your choice would deal damage to you this turn, prevent that damage. [You gain life equal to the damage prevented this way.]" (Invulnerability, Circle
 * of Protection: White, Reverse Damage; CR 609.7a, 615.8, 615.5, 119.9, 105.1): the choice of a source (of the color, when one is said) and a shield for the next damage it would deal to the
 * controller, with the life gained as the damage is prevented.
 */
const PREVENT_NEXT_FROM_SOURCE_OF_CHOICE: Lowering<IrClause, Effects> = {
  head: 'preventNextFromSourceOfChoice',
  id: 'lower.prevent-next-from-source-of-choice',
  needs: [
    'effect:chooseObjects',
    'effect:preventDamage',
    'duration:untilEndOfTurn',
    'selector:damageSourceChoice',
  ],
  takesDuration: true,
  lower(clause) {
    if (clause.duration?.scope !== 'thisTurn') return failure(clause);
    const colors = arg(clause, 'colors');
    const letters: Color[] = [];
    if (colors !== undefined) {
      if (colors.kind !== 'colorSpec') return failure(clause);
      for (const word of colors.colors) {
        const letter = colorLetter(word);
        if (letter === undefined) return failure(clause);
        letters.push(letter);
      }
    }
    return {
      ok: true,
      value: [
        {
          kind: 'chooseObjects',
          id: 'source',
          filter: letters.length === 0 ? {} : { colors: letters },
          count: 1,
          exactly: true,
          damageSource: true,
        },
        {
          kind: 'preventDamage',
          scope: 'all',
          amount: 'all',
          to: { kind: 'you' },
          by: { kind: 'chosen', id: 'source' },
          once: true,
          ...(arg(clause, 'gainLife') === undefined ? {} : { gainPrevented: true as const }),
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "The next time a source of your choice would deal damage to you this turn, prevent that damage. When damage is prevented this way, ~ deals that much damage to that source's controller and
 * you draw that many cards." (New Way Forward, CR 609.7a, 615.8, 603.12, 603.7): the same choice and shield as Deflecting Palm, whose additional effect is a triggered ability. It reads the
 * damage prevented ("that much", "that many") and the controller of the source of that damage ("that source's controller").
 */
const PREVENT_DAMAGE_SOURCE_CHOICE_TRIGGER: Lowering<IrClause, Effects> = {
  head: 'preventDamageSourceChoiceTrigger',
  id: 'lower.prevent-damage-source-choice-trigger',
  needs: [
    'effect:chooseObjects',
    'effect:preventDamage',
    'effect:dealDamage',
    'effect:draw',
    'duration:untilEndOfTurn',
    'amount:triggerDamage',
    'selector:triggerPlayer',
    'selector:damagePreventedTrigger',
    'selector:damageSourceChoice',
  ],
  takesDuration: true,
  lower(clause) {
    if (clause.duration?.scope !== 'thisTurn') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'chooseObjects',
          id: 'source',
          filter: {},
          count: 1,
          exactly: true,
          damageSource: true,
        },
        {
          kind: 'preventDamage',
          scope: 'all',
          amount: 'all',
          to: { kind: 'you' },
          by: { kind: 'chosen', id: 'source' },
          once: true,
          whenPrevented: {
            effect: {
              kind: 'sequence',
              effects: [
                {
                  kind: 'dealDamage',
                  amount: { kind: 'triggerDamage' },
                  to: { kind: 'triggerPlayer' },
                },
                { kind: 'draw', player: { kind: 'you' }, count: { kind: 'triggerDamage' } },
              ],
            },
          },
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose a creature or planeswalker you control. All damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead." (Gideon's Sacrifice,
 * CR 608.2d, 614.9): the choice, made as the spell resolves, and the redirection effect until end of turn.
 */
const CHOOSE_REDIRECT_DAMAGE: Lowering<IrClause, Effects> = {
  head: 'chooseRedirectDamage',
  id: 'lower.choose-redirect-damage',
  needs: ['effect:chooseObjects', 'effect:redirectDamageTo', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause) {
    if (clause.duration?.scope !== 'thisTurn') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'chooseObjects',
          id: 'chosen',
          // "A creature or planeswalker": the permanent is one of the two (the types of a filter must all be had).
          filter: {
            controller: 'you',
            anyOf: [{ types: ['creature'] }, { types: ['planeswalker'] }],
          },
          count: 1,
          exactly: true,
        },
        {
          kind: 'redirectDamageTo',
          to: { kind: 'chosen', id: 'chosen' },
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "All damage that would be dealt this turn to you and permanents you control is dealt to enchanted creature instead." (Saving Grace, CR 614.9, 303.4): in an ability of an Aura, the
 * redirection effect until end of turn to the permanent the Aura is attached to as the ability resolves.
 */
const REDIRECT_DAMAGE_TO_ENCHANTED: Lowering<IrClause, Effects> = {
  head: 'redirectDamageToEnchanted',
  id: 'lower.redirect-damage-to-enchanted',
  needs: ['effect:redirectDamageTo', 'duration:untilEndOfTurn', 'selector:attached'],
  takesDuration: true,
  lower(clause, ctx) {
    if (clause.duration?.scope !== 'thisTurn') return failure(clause);
    if (ctx.owner !== 'ability' || !ctx.faceSubtypes.includes('Aura')) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'redirectDamageTo', to: { kind: 'attached' }, duration: 'untilEndOfTurn' }],
      rule: clause.rule,
    };
  },
};

export const PREVENT_REFLECT_LOWERINGS = [
  REDIRECT_DAMAGE_TO_ENCHANTED,
  PREVENT_DAMAGE_REFLECT_CREATURE,
  PREVENT_DAMAGE_SOURCE_CHOICE,
  PREVENT_DAMAGE_SOURCE_CHOICE_TRIGGER,
  PREVENT_NEXT_FROM_SOURCE_OF_CHOICE,
  CHOOSE_REDIRECT_DAMAGE,
];
