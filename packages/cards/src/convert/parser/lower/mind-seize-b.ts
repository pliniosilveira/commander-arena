/** Lowerings of the Mind Seize deck, group B (issue 239): Eye of Doom and Jeleva, Nephalia's Scourge. */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/** "Each player chooses a nonland permanent and puts a doom counter on it." (CR 101.4, 608.2d, 122.1): the engine's `eachPlayerChoosesCounter`. */
const EACH_PLAYER_CHOOSES_COUNTER: Lowering<IrClause, Effects> = {
  head: 'eachPlayerChoosesCounter',
  id: 'lower.each-player-chooses-counter',
  needs: ['effect:eachPlayerChoosesCounter'],
  lower(clause) {
    const what = arg(clause, 'what');
    const counter = arg(clause, 'counter');
    if (what?.kind !== 'noun' || counter?.kind !== 'counterSpec') return failure(clause);
    const filter = lowerFilter(what);
    if (!filter.ok) return filter;
    const effect: Effect = {
      kind: 'eachPlayerChoosesCounter',
      filter: { ...filter.value, zone: 'battlefield' },
      counter: counter.name,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "You may cast an instant or sorcery spell from among cards exiled with ~ without paying its mana cost." (Jeleva; CR 608.2g, 118.9, 607.2a): the engine's `castFree` of the
 * `linkedExile` cards of the permanent, of which only an instant or a sorcery is offered. The controller may decline.
 */
const CAST_LINKED_INSTANT_OR_SORCERY: Lowering<IrClause, Effects> = {
  head: 'castLinkedInstantOrSorcery',
  id: 'lower.cast-linked-instant-or-sorcery',
  needs: ['effect:castFree'],
  acceptsOptional: true,
  lower(clause) {
    // The engine asks the controller whether to cast, which is a "may": a cast with no "you may" is a duty, and is not lowered.
    const may = arg(clause, 'may');
    if (may?.kind !== 'flag' || (!may.value && !clause.optional)) return failure(clause);
    const effect: Effect = {
      kind: 'castFree',
      objects: { kind: 'linkedExile' },
      filter: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const MIND_SEIZE_B_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EACH_PLAYER_CHOOSES_COUNTER,
  CAST_LINKED_INSTANT_OR_SORCERY,
];
