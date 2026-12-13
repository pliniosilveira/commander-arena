/**
 * Lowerings of the "triggers" group of the Avengers Assemble deck (Scarlet Witch, Chaotic Avenger): cards exiled face down with a permanent, and cast from among them.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * "Look at the top two cards of your library, then exile them face down." (CR 701.20, 406.3, 607.2a): the engine's `exileTop` of two cards face down, remembered by the permanent
 * (`linked`), which the controller may go on looking at (`lookAt`). Only in an ability of a permanent, which the engine's validation asks for.
 */
const LOOK_TOP_EXILE_FACE_DOWN_LINKED: Lowering<IrClause, Effects> = {
  head: 'lookTopExileFaceDownLinked',
  id: 'lower.look-top-exile-face-down-linked',
  needs: ['effect:exileTop'],
  lower(clause) {
    const effect: Effect = {
      kind: 'exileTop',
      count: 2,
      faceDown: true,
      linked: true,
      lookAt: true,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "Exile a card from the top of your library face down for each opponent you have." (Wall of Mourning; CR 406.3, 607.2a, 102.2): the engine's `exileTop` of as many cards as the controller has
 * opponents, face down, remembered by the permanent (`linked`) with no look (the controller may not look at them). Only in an ability of a permanent.
 */
const EXILE_TOP_FACE_DOWN_PER_OPPONENT: Lowering<IrClause, Effects> = {
  head: 'exileTopFaceDownPerOpponent',
  id: 'lower.exile-top-face-down-per-opponent',
  needs: ['effect:exileTop'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const effect: Effect = {
      kind: 'exileTop',
      count: count.value,
      faceDown: true,
      linked: true,
      unseen: true,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "You may cast a Hero or noncreature spell from among cards exiled with ~ without paying its mana cost." (CR 608.2g, 118.9, 607.2a): the engine's `castFree` of the `linkedExile` cards
 * of the permanent, of which only a card with the subtype Hero or one that is not a creature is offered. The controller may decline.
 */
const CAST_LINKED_HERO_OR_NONCREATURE: Lowering<IrClause, Effects> = {
  head: 'castLinkedHeroOrNoncreature',
  id: 'lower.cast-linked-hero-or-noncreature',
  needs: ['effect:castFree'],
  acceptsOptional: true,
  lower(clause) {
    // The engine asks the controller whether to cast, which is a "may": a cast with no "you may" is a duty, and is not lowered.
    const may = arg(clause, 'may');
    if (may?.kind !== 'flag' || (!may.value && !clause.optional)) return failure(clause);
    const effect: Effect = {
      kind: 'castFree',
      objects: { kind: 'linkedExile' },
      filter: { anyOf: [{ subtypes: ['Hero'] }, { notTypes: ['creature'] }] },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "You may cast an artifact, instant, or sorcery spell from among cards exiled with ~ without paying its mana cost." (Skyway Robber; CR 608.2g, 118.9, 607.2a): the engine's `castFree` of
 * the `linkedExile` cards of the permanent (for an escaped permanent, the cards its escape cost exiled), of which only an artifact, an instant or a sorcery is offered. The controller may
 * decline.
 */
const CAST_LINKED_ARTIFACT_INSTANT_OR_SORCERY: Lowering<IrClause, Effects> = {
  head: 'castLinkedArtifactInstantOrSorcery',
  id: 'lower.cast-linked-artifact-instant-or-sorcery',
  needs: ['effect:castFree'],
  acceptsOptional: true,
  lower(clause) {
    // The engine asks the controller whether to cast, which is a "may": a cast with no "you may" is a duty, and is not lowered.
    const may = arg(clause, 'may');
    if (may?.kind !== 'flag' || (!may.value && !clause.optional)) return failure(clause);
    const effect: Effect = {
      kind: 'castFree',
      objects: { kind: 'linkedExile' },
      filter: { anyOf: [{ types: ['artifact'] }, { types: ['instant'] }, { types: ['sorcery'] }] },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const AVENGERS_TRIGGERS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CAST_LINKED_ARTIFACT_INSTANT_OR_SORCERY,
  LOOK_TOP_EXILE_FACE_DOWN_LINKED,
  EXILE_TOP_FACE_DOWN_PER_OPPONENT,
  CAST_LINKED_HERO_OR_NONCREATURE,
];
