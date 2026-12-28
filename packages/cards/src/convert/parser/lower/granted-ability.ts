/** A resolving spell gives a target creature an activated or triggered ability until end of turn. */
import type { Ability } from '@commander-arena/engine';
import type { IrClause, IrQuotedAbility } from '../ir/types';
import { arg, type Effects, eachObject, failure, operand } from './clauses';
import { missingFeatures } from './features';
import { objectSelectorOf } from './nouns';
import { lowerQuotedGrantedAbility, lowerQuotedGrantedManaAbility } from './quoted-ability';
import type { Lowering, LowerResult } from './types';

export const GRANT_ABILITY: Lowering<IrClause, Effects> = {
  head: 'grantAbility',
  id: 'lower.grant-ability',
  needs: ['effect:grantAbility', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    if (clause.duration?.scope !== 'untilEndOfTurn') return failure(clause);
    const quoted = arg(clause, 'ability');
    if (quoted?.kind !== 'quoted') return failure(clause);
    const objects = arg(clause, 'objects');
    const itself = objects?.kind === 'noun' && objects.det === 'self';
    const ability = lowerQuotedGrantedAbility(
      quoted as IrQuotedAbility,
      clause,
      ctx,
      // The permanent that gains it keeps its own types (Vorpal Sword is an Equipment).
      itself ? ctx.faceTypes : ['creature'],
      true,
    );
    if (!ability.ok) return ability;
    return eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'grantAbility',
        objects,
        abilities: [ability.value],
        duration: 'untilEndOfTurn',
      }),
      'objects',
      { token: true },
    );
  },
};

/**
 * "It gains \"When ~ dies, draw a card.\"" with no duration (Clavileño, First of the Blessed; CR 611.2a, 613.1f): the engine's `grantAbility` of a triggered ability for good (`permanent`).
 * The permanent is the one the sentence before named (a target of the ability, or the permanent that caused its trigger).
 */
export const GRANT_ABILITY_PERMANENTLY: Lowering<IrClause, Effects> = {
  head: 'grantAbilityPermanently',
  id: 'lower.grant-ability-permanently',
  needs: ['effect:grantAbility'],
  lower(clause, ctx) {
    const quoted = arg(clause, 'ability');
    if (quoted?.kind !== 'quoted') return failure(clause);
    // "~ gains \"{T}: Add {C}.\"" (Urza's Saga, CR 611.2a, 613.1f): "~" is the permanent with the ability, so its types are the face's; "it" is a permanent an earlier sentence named.
    const what = operand(clause, 'objects');
    const itself = what?.kind === 'noun' && (what.det === 'self' || what.ref === 'self');
    const types = itself ? ctx.faceTypes : ['creature'];
    const inner = (quoted as IrQuotedAbility).ability;
    // A mana ability (CR 605.1a) is lowered as such; any other activated ability, or a triggered one, as the ability of a permanent.
    const mana =
      inner.kind === 'activated'
        ? lowerQuotedGrantedManaAbility(quoted as IrQuotedAbility, clause, types, ctx)
        : null;
    const ability: LowerResult<Ability> =
      mana?.ok === true
        ? mana
        : lowerQuotedGrantedAbility(quoted as IrQuotedAbility, clause, ctx, types);
    if (!ability.ok) return ability;
    // "You may exile ~. If you do, it gains \"Whenever ..., if ~ is exiled, ...\"" (Cosima, CR 400.7, 613.1f): "it" is the card the exile of ~ moved, a new object in exile (the engine's
    // `moved`), which the ability that works from exile is given to. Read only for an ability of that kind (the engine gives one that works from exile to a card in exile only).
    if (ctx.selfMoved && itself) {
      if (ability.value.kind !== 'triggered' || ability.value.functionsIn !== 'exile') {
        return failure(clause);
      }
      const blocked = missingFeatures(['selector:moved', 'ability:functionsInExile']);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ok: true,
        value: [
          {
            kind: 'grantAbility',
            objects: { kind: 'moved' },
            abilities: [ability.value],
            duration: 'permanent',
          },
        ],
        rule: clause.rule,
      };
    }
    // "Create a token that's a copy of target creature you control. It gains haste and \"When this token dies, draw a card.\"" (Jaxis, CR 608.2c, 111.1): after an instruction that
    // made tokens, "it" is the token made (the engine's `moved`), never the permanent copied.
    if (
      ctx.tokensMade &&
      !itself &&
      what?.kind === 'noun' &&
      what.det === 'anaphor' &&
      /^it$/iu.test(what.filter.raw)
    ) {
      const blocked = missingFeatures(['selector:moved']);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ok: true,
        value: [
          {
            kind: 'grantAbility',
            objects: { kind: 'moved' },
            abilities: [ability.value],
            duration: 'permanent',
          },
        ],
        rule: clause.rule,
      };
    }
    const made = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'grantAbility',
        objects,
        abilities: [ability.value],
        duration: 'permanent',
      }),
      'objects',
      { token: true },
    );
    return made.ok && made.value.length === 1 ? made : failure(clause);
  },
};

/**
 * "It gains \"~ can't be sacrificed\" until the end of your next turn" (Stilt-Man, Towering Terror; CR 611.2a, 613.1f, 701.21a, 101.2, 500.1): the engine's `grantAbility` of the static
 * ability `cantBeSacrificed` to the permanent the sentence before named, through the end of the next turn of the controller.
 */
export const GRANT_CANT_BE_SACRIFICED: Lowering<IrClause, Effects> = {
  head: 'grantCantBeSacrificed',
  id: 'lower.grant-cant-be-sacrificed',
  needs: ['effect:grantAbility', 'duration:untilEndOfNextTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    if (clause.duration?.scope !== 'untilEndOfNextTurn') return failure(clause);
    const quoted = arg(clause, 'ability');
    if (quoted?.kind !== 'quoted') return failure(clause);
    const inner = (quoted as IrQuotedAbility).ability;
    if (
      inner.kind !== 'static' ||
      inner.statement.effects.length !== 1 ||
      inner.statement.effects[0]?.kind !== 'cantBeSacrificed' ||
      inner.statement.also !== undefined ||
      inner.statement.condition !== undefined
    ) {
      return failure(clause);
    }
    const made = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'grantAbility',
        objects,
        abilities: [{ kind: 'static', static: { kind: 'cantBeSacrificed' } }],
        duration: 'untilEndOfYourNextTurn',
      }),
      'objects',
      { token: true },
    );
    return made.ok && made.value.length === 1 ? made : failure(clause);
  },
};

/**
 * "Until your next turn, creatures you control gain \"{T}: Add one mana of any color.\"" (issue 145, Song of Freyalise; CR 613.1f, 605.1a, 611.2a, 611.2c, 500.1): the engine's
 * `grantAbility` of a mana ability to the permanents the noun names as the effect resolves, until the next turn of the controller begins.
 */
export const GRANT_MANA_ABILITY: Lowering<IrClause, Effects> = {
  head: 'grantManaAbility',
  id: 'lower.grant-mana-ability',
  needs: ['effect:grantAbility', 'duration:untilYourNextTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    if (clause.duration?.scope !== 'untilYourNextTurn') return failure(clause);
    const quoted = arg(clause, 'ability');
    if (quoted?.kind !== 'quoted') return failure(clause);
    const mana = lowerQuotedGrantedManaAbility(
      quoted as IrQuotedAbility,
      clause,
      ['creature'],
      ctx,
    );
    if (!mana.ok) return mana;
    return eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'grantAbility',
        objects,
        abilities: [mana.value],
        duration: 'untilYourNextTurn',
      }),
      'objects',
      { token: true },
    );
  },
};

/**
 * "Until your next turn, whenever a creature deals combat damage to ~, destroy that creature." (Vraska the Unseen; CR 613.1f, 611.2a, 603.2, 500.1): the engine's `grantAbility` of a
 * triggered ability to the permanent with the ability (`~`, a permanent of the face's types), until the next turn of the controller begins.
 */
export const GRANT_TRIGGERED_UNTIL_NEXT_TURN: Lowering<IrClause, Effects> = {
  head: 'grantTriggeredUntilNextTurn',
  id: 'lower.grant-triggered-until-next-turn',
  needs: ['effect:grantAbility', 'duration:untilYourNextTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    if (clause.duration?.scope !== 'untilYourNextTurn') return failure(clause);
    const quoted = arg(clause, 'ability');
    if (quoted?.kind !== 'quoted') return failure(clause);
    const ability = lowerQuotedGrantedAbility(
      quoted as IrQuotedAbility,
      clause,
      ctx,
      ctx.faceTypes,
    );
    if (!ability.ok) return ability;
    if (ability.value.kind !== 'triggered') return failure(clause);
    const made = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'grantAbility',
        objects,
        abilities: [ability.value],
        duration: 'untilYourNextTurn',
      }),
      'objects',
    );
    return made.ok && made.value.length === 1 ? made : failure(clause);
  },
};

/**
 * "Each Horror you control gains all activated abilities of target artifact an opponent controls until end of turn. You may spend blue mana as though it were mana of any color to
 * activate those abilities." (Grell Philosopher, CR 611.2c, 613.1f, 609.4b): the engine's `gainActivatedAbilitiesOf` of the group the noun names, with the abilities of the target.
 */
export const GAIN_ACTIVATED_ABILITIES: Lowering<IrClause, Effects> = {
  head: 'gainActivatedAbilities',
  id: 'lower.gain-activated-abilities',
  needs: [
    'effect:gainActivatedAbilitiesOf',
    'selector:target',
    'selector:each',
    'duration:untilEndOfTurn',
  ],
  takesDuration: true,
  lower(clause, ctx) {
    if (clause.duration?.scope !== 'untilEndOfTurn') return failure(clause);
    const from = operand(clause, 'from');
    if (from?.kind !== 'noun' || from.det !== 'target') return failure(clause);
    const source = objectSelectorOf(from, ctx);
    if (!source.ok) return source;
    if (source.value.kind !== 'target') return failure(clause);
    const blue = arg(clause, 'blueAsAnyColor');
    if (blue !== undefined && blue.kind !== 'flag') return failure(clause);
    const taken = source.value;
    return eachObject(clause, ctx, (objects) => ({
      kind: 'gainActivatedAbilitiesOf',
      to: objects,
      from: taken,
      duration: 'untilEndOfTurn',
      ...(blue?.value === true ? { blueAsAnyColor: true as const } : {}),
    }));
  },
};

/**
 * "Until end of turn, whenever a Salamander deals combat damage to a player, it deals that much damage to target creature that player controls." (The Sea Devils; CR 603.7,
 * 603.7c, 510.3a, 514.2): the engine's `delayedCombatDamageTurn` with `anySource`: the quoted ability is the delayed ability, its targets chosen as it triggers (CR 603.3d).
 */
export const COMBAT_DAMAGE_TRIGGER_THIS_TURN: Lowering<IrClause, Effects> = {
  head: 'combatDamageTriggerThisTurn',
  id: 'lower.combat-damage-trigger-this-turn',
  needs: ['effect:delayedCombatDamageTurn'],
  lower(clause, ctx) {
    const quoted = arg(clause, 'ability');
    if (quoted?.kind !== 'quoted') return failure(clause);
    const ability = lowerQuotedGrantedAbility(quoted as IrQuotedAbility, clause, ctx, ['creature']);
    if (!ability.ok) return ability;
    const made = ability.value;
    if (
      made.kind !== 'triggered' ||
      made.trigger.kind !== 'dealsCombatDamage' ||
      made.trigger.to !== 'player' ||
      made.trigger.what === undefined ||
      'kind' in made.trigger.what ||
      made.targets === undefined ||
      Object.keys(made).some((k) => !['kind', 'trigger', 'targets', 'effect'].includes(k))
    ) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'delayedCombatDamageTurn',
          filter: made.trigger.what,
          anySource: true,
          targets: made.targets,
          effect: made.effect,
        },
      ],
      rule: clause.rule,
    };
  },
};
