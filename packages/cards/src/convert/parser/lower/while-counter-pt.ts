/**
 * Lowerings of "that creature has base power and toughness 3/1 and has flying for as long as it has a feather counter on it" (issue 171, Aven Mimeomancer; CR 611.2b, 122.1, 613.4b,
 * 613.1f): the engine's `setPt` and `grantKeyword` of the creature an earlier instruction named (a target), each with `whileHasCounter`.
 */
import type { IrClause, IrQuotedAbility } from '../ir/types';
import { grantedKeyword } from '../rules/keyword/vocabulary';
import { arg, type Effects, failure, operand } from './clauses';
import { objectSelectorOf } from './nouns';
import { lowerQuotedGrantedAbility, lowerQuotedGrantedManaAbility } from './quoted-ability';
import type { Lowering } from './types';

const NEEDS = ['duration:whileHasCounter'] as const;

export const SET_PT_WHILE_COUNTER: Lowering<IrClause, Effects> = {
  head: 'setPtWhileCounter',
  id: 'lower.set-pt-while-counter',
  needs: ['effect:setPt', ...NEEDS],
  lower(clause, ctx) {
    const subject = operand(clause, 'objects');
    const base = arg(clause, 'basePt');
    const counter = arg(clause, 'counter');
    if (subject?.kind !== 'noun' || base?.kind !== 'basePt' || counter?.kind !== 'name') {
      return failure(clause);
    }
    const objects = objectSelectorOf(subject, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'setPt',
          objects: objects.value,
          power: base.power,
          toughness: base.toughness,
          whileHasCounter: counter.name,
          duration: 'permanent',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const GRANT_KEYWORD_WHILE_COUNTER: Lowering<IrClause, Effects> = {
  head: 'grantKeywordWhileCounter',
  id: 'lower.grant-keyword-while-counter',
  needs: ['effect:grantKeyword', ...NEEDS],
  lower(clause, ctx) {
    const subject = operand(clause, 'objects');
    const word = arg(clause, 'keyword');
    const counter = arg(clause, 'counter');
    if (subject?.kind !== 'noun' || word?.kind !== 'keywordName' || counter?.kind !== 'name') {
      return failure(clause);
    }
    // A keyword without parameters; a protection or a keyword with a number is not given this way.
    if (word.protection !== undefined) return failure(clause);
    const keyword = grantedKeyword(word.name);
    if (keyword === undefined || Object.keys(keyword).length !== 1) return failure(clause);
    const objects = objectSelectorOf(subject, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'grantKeyword',
          objects: objects.value,
          keyword,
          whileHasCounter: counter.name,
          duration: 'permanent',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "For as long as that creature has a bounty counter on it, it has \"...\"" (Mathas, Fiend Seeker, CR 611.2b, 613.1f): the engine's `grantAbility` with `whileHasCounter`. */
export const GRANT_ABILITY_WHILE_COUNTER: Lowering<IrClause, Effects> = {
  head: 'grantAbilityWhileCounter',
  id: 'lower.grant-ability-while-counter',
  needs: ['effect:grantAbility', ...NEEDS],
  lower(clause, ctx) {
    const subject = operand(clause, 'objects');
    const quoted = arg(clause, 'ability');
    const counter = arg(clause, 'counter');
    if (subject?.kind !== 'noun' || quoted?.kind !== 'quoted' || counter?.kind !== 'name') {
      return failure(clause);
    }
    const objects = objectSelectorOf(subject, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'target') return failure(clause);
    const ability = lowerQuotedGrantedAbility(quoted as IrQuotedAbility, clause, ctx, ['creature']);
    if (!ability.ok) return ability;
    return {
      ok: true,
      value: [
        {
          kind: 'grantAbility',
          objects: objects.value,
          abilities: [ability.value],
          whileHasCounter: counter.name,
          duration: 'permanent',
        },
      ],
      rule: clause.rule,
    };
  },
};

// Ultima (CR 611.2b, 205.3i): the land loses its land types and abilities and has the quoted mana ability, while it has the counter.
const LOSE_LAND_TYPES_WHILE_COUNTER: Lowering<IrClause, Effects> = {
  head: 'loseLandTypesWhileCounter',
  id: 'lower.lose-land-types-while-counter',
  needs: ['effect:setTypes', 'effect:loseAllAbilities', 'effect:grantAbility', ...NEEDS],
  lower(clause, ctx) {
    const subject = operand(clause, 'objects');
    const quoted = arg(clause, 'ability');
    const counter = arg(clause, 'counter');
    if (subject?.kind !== 'noun' || quoted?.kind !== 'quoted' || counter?.kind !== 'name') {
      return failure(clause);
    }
    const objects = objectSelectorOf(subject, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'target') return failure(clause);
    const ability = lowerQuotedGrantedManaAbility(quoted as IrQuotedAbility, clause, ['land'], ctx);
    if (!ability.ok) return ability;
    const held = {
      objects: objects.value,
      whileHasCounter: counter.name,
      duration: 'permanent' as const,
    };
    return {
      ok: true,
      value: [
        { kind: 'setTypes', loseLandTypes: true, ...held },
        { kind: 'loseAllAbilities', ...held },
        { kind: 'grantAbility', abilities: [ability.value], ...held },
      ],
      rule: clause.rule,
    };
  },
};

export const WHILE_COUNTER_PT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SET_PT_WHILE_COUNTER,
  GRANT_KEYWORD_WHILE_COUNTER,
  GRANT_ABILITY_WHILE_COUNTER,
  LOSE_LAND_TYPES_WHILE_COUNTER,
];
