/**
 * Static lowering of "Creature spells you cast have demonstrate." (issue 145; CR 702.144a, 702.51a, 613.1f): the engine's `grantKeywordToSpells`, a static ability of a permanent that
 * gives a keyword to the spells its controller casts that a filter names.
 */
import type { Ability, Effect } from '@commander-arena/engine';
import type { IrAbility, IrClause, IrStaticEffect } from '../ir/types';
import { BLOODTHIRST_WORD, grantedKeyword } from '../rules/keyword/vocabulary';
import { arg, type Effects, failure } from './clauses';
import { lowerCost } from './costs';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { Lowering, LowerResult } from './types';

type Static = Extract<IrAbility, { kind: 'static' }>;
type SpellKeyword = Extract<IrStaticEffect, { kind: 'spellKeyword' }>;
type SpellEvoke = Extract<IrStaticEffect, { kind: 'spellEvoke' }>;

export function isSpellEvokeStatic(effect: IrStaticEffect): effect is SpellEvoke {
  return effect.kind === 'spellEvoke';
}

/**
 * "Elemental permanent spells you cast from your hand gain evoke {4} as you cast them." (CR 702.74a, 118.9, 601.2b): the engine's `grantAlternativeCostToSpells`, a static ability of a
 * permanent that gives the spells of its controller a filter names an evoke cost as they are cast from the hand. The statement has one effect and no condition of its own.
 */
export function lowerSpellEvokeStatic(ability: Static): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  const fail = (needs: ReturnType<typeof missingFeatures> = []) => ({
    ok: false as const,
    needs,
    at: ability.span,
    rule: ability.rule,
  });
  if (
    effect === undefined ||
    !isSpellEvokeStatic(effect) ||
    more.length > 0 ||
    statement.subject.det !== 'each' ||
    statement.subject.filter.controller !== 'you' ||
    statement.condition !== undefined ||
    statement.also !== undefined ||
    statement.functionsIn !== undefined
  ) {
    return fail();
  }
  const blocked = missingFeatures([
    'ability:static',
    'static:grantAlternativeCostToSpells',
    'castAlternative:evoke',
    'cost:mana',
  ]);
  if (blocked.length > 0) return fail(blocked);
  const what = lowerFilter(statement.subject);
  if (!what.ok) return what;
  const cost = lowerCost(effect.cost);
  if (!cost.ok) return cost;
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'grantAlternativeCostToSpells',
          what: what.value,
          from: 'hand',
          alt: { kind: 'evoke', cost: [cost.value] },
        },
      },
    ],
    rule: ability.rule,
  };
}

type SpellOffspring = Extract<IrStaticEffect, { kind: 'spellOffspring' }>;

export function isSpellOffspringStatic(effect: IrStaticEffect): effect is SpellOffspring {
  return effect.kind === 'spellOffspring';
}

type SpellReplicate = Extract<IrStaticEffect, { kind: 'spellReplicate' }>;

export function isSpellReplicateStatic(effect: IrStaticEffect): effect is SpellReplicate {
  return effect.kind === 'spellReplicate';
}

/**
 * "Creature spells you cast gain offspring {2} as you cast them." (CR 702.175a, 601.2b, 613.1f) and "Artifact spells you cast have replicate {2}{U}." (CR 702.56a): the engine's `grantKeywordToSpells` of an `offspring` or `replicate` keyword with the cost, a static
 * ability of a permanent that gives the spells of its controller a filter names an offspring cost as they are cast. The statement has one effect and no condition of its own.
 */
export function lowerSpellOffspringStatic(ability: Static): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  const fail = (needs: ReturnType<typeof missingFeatures> = []) => ({
    ok: false as const,
    needs,
    at: ability.span,
    rule: ability.rule,
  });
  if (
    effect === undefined ||
    !(isSpellOffspringStatic(effect) || isSpellReplicateStatic(effect)) ||
    more.length > 0 ||
    statement.subject.det !== 'each' ||
    statement.subject.filter.controller !== 'you' ||
    statement.condition !== undefined ||
    statement.also !== undefined ||
    statement.functionsIn !== undefined
  ) {
    return fail();
  }
  const blocked = missingFeatures([
    'ability:static',
    'static:grantKeywordToSpells',
    `keyword:${effect.kind === 'spellOffspring' ? 'offspring' : 'replicate'}`,
    'cost:mana',
  ]);
  if (blocked.length > 0) return fail(blocked);
  const what = lowerFilter(statement.subject);
  if (!what.ok) return what;
  const cost = lowerCost(effect.cost);
  if (!cost.ok) return cost;
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'grantKeywordToSpells',
          what: what.value,
          keyword: {
            kind: effect.kind === 'spellOffspring' ? 'offspring' : 'replicate',
            cost: [cost.value],
          },
        },
      },
    ],
    rule: ability.rule,
  };
}

export function isSpellKeywordStatic(effect: IrStaticEffect): effect is SpellKeyword {
  return effect.kind === 'spellKeyword';
}

/** The statement has one effect, the spells of the controller as its subject, and no condition of its own. */
export function lowerSpellKeywordStatic(ability: Static): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  const fail = (needs: ReturnType<typeof missingFeatures> = []) => ({
    ok: false as const,
    needs,
    at: ability.span,
    rule: ability.rule,
  });
  if (
    effect === undefined ||
    !isSpellKeywordStatic(effect) ||
    more.length > 0 ||
    statement.subject.det !== 'each' ||
    statement.subject.filter.controller !== 'you' ||
    statement.also !== undefined ||
    statement.functionsIn !== undefined
  ) {
    return fail();
  }
  // CR 611.3a, 613.8 (Abaddon the Despoiler): "During your turn, ...": the one condition read, the turn of the controller; the grant is looked at only while it holds.
  if (statement.condition !== undefined && statement.condition.test.kind !== 'yourTurn') {
    return fail();
  }
  const blocked = missingFeatures([
    'ability:static',
    'static:grantKeywordToSpells',
    ...(statement.condition === undefined ? [] : ['condition:yourTurn' as const]),
    ...(effect.manaValueAtMost === undefined
      ? []
      : ['selector:manaValueAtMost' as const, 'amount:opponentsLifeLostThisTurn' as const]),
    // "has replicate. The replicate cost is equal to its mana cost" is the engine's Replicate with a cost taken from the spell.
    effect.keyword === 'replicateAtManaCost' ? 'keyword:replicate' : `keyword:${effect.keyword}`,
  ]);
  if (blocked.length > 0) return fail(blocked);
  const lowered = lowerFilter(statement.subject);
  if (!lowered.ok) return lowered;
  const what =
    effect.manaValueAtMost === undefined
      ? lowered.value
      : { ...lowered.value, manaValueAtMost: { kind: effect.manaValueAtMost } };
  // "Cascade, cascade." (CR 702.85a, 702.85c): each instance of the keyword is a grant of its own, and each triggers separately.
  const grant: Ability = {
    kind: 'static',
    ...(statement.condition === undefined ? {} : { condition: { kind: 'yourTurn' as const } }),
    static: {
      kind: 'grantKeywordToSpells',
      what,
      keyword:
        effect.keyword === 'casualty'
          ? { kind: 'casualty', count: effect.count ?? 0 }
          : { kind: effect.keyword },
      ...(effect.controlled === true ? { controlled: true as const } : {}),
    },
  };
  return {
    ok: true,
    value: Array.from({ length: effect.times ?? 1 }, () => grant),
    rule: ability.rule,
  };
}

/**
 * "it gains sunburst", "that spell gains sunburst" (CR 702.44a, 702.44d), "that spell gains rebound" (CR 702.88a): the engine's `spellGainsKeyword` of the spell whose casting caused the trigger (`triggerSubject`, which the
 * binding pass makes of the pronoun in a cast trigger or a "when you next cast" sentence); bound to anything else the pronoun is no spell and nothing is read.
 */
export const SPELL_GAINS_KEYWORD: Lowering<IrClause, Effects> = {
  head: 'spellGainsKeyword',
  id: 'lower.spellGainsKeyword',
  needs: ['effect:spellGainsKeyword'],
  lower(clause) {
    const noun = arg(clause, 'spell');
    if (noun?.kind !== 'noun' || noun.det !== 'triggerSubject') return failure(clause);
    // CR 702.44a, 702.54a, 702.88a: the keyword the spell gains, only one the engine reads from the stack data.
    const word = arg(clause, 'keyword');
    if (word?.kind !== 'keywordName') return failure(clause);
    const bloodthirst = BLOODTHIRST_WORD.exec(word.name);
    const keyword: Extract<Effect, { kind: 'spellGainsKeyword' }>['keyword'] | undefined =
      word.name === 'sunburst' || word.name === 'rebound'
        ? { kind: word.name }
        : bloodthirst?.[1] === undefined
          ? undefined
          : { kind: 'bloodthirst', count: Number(bloodthirst[1]) };
    if (keyword === undefined) return failure(clause);
    const missing = missingFeatures(['selector:triggerSubject', `keyword:${keyword.kind}`]);
    if (missing.length > 0) return failure(clause, missing);
    return {
      ok: true,
      value: [
        {
          kind: 'spellGainsKeyword',
          spell: { kind: 'triggerSubject' },
          keyword,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "that spell gains deathtouch and lifelink" (CR 613.1f, 702.2, 702.15, 400.7): the engine's `grantKeyword` of the spell whose casting caused the trigger (`triggerSubject`), once for each
 * keyword, with the duration `permanent` (the spell is the same object only while it is on the stack). A keyword without parameters; the validation refuses any other place of the pronoun.
 */
export const SPELL_GAINS_KEYWORDS: Lowering<IrClause, Effects> = {
  head: 'spellGainsKeywords',
  id: 'lower.spellGainsKeywords',
  needs: ['effect:grantKeyword', 'selector:triggerSubject'],
  lower(clause) {
    const noun = arg(clause, 'spell');
    if (noun?.kind !== 'noun' || noun.det !== 'triggerSubject') return failure(clause);
    const words = arg(clause, 'keywords');
    if (words?.kind !== 'keywordList' || words.names.length === 0) return failure(clause);
    const effects: Effect[] = [];
    for (const name of words.names) {
      const keyword = grantedKeyword(name);
      if (keyword === undefined || Object.keys(keyword).length !== 1) return failure(clause);
      effects.push({
        kind: 'grantKeyword',
        objects: { kind: 'triggerSubject' },
        keyword,
        duration: 'permanent',
      });
    }
    return { ok: true, value: effects, rule: clause.rule };
  },
};
