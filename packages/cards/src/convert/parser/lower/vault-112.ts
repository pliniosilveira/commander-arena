/**
 * The lowering of `rules/effect/vault-112.ts` (Vault 112: Sadistic Simulation): "You may play one of those cards without paying its mana cost" after an exile of the top cards of the
 * library (CR 608.2g, 118.9, 305.1): the engine's `castFree` of the cards the exile before it moved, with `play` so that a land card may be chosen too. Declining (choosing no card) does
 * nothing, which the engine's effect already says, so it is not a `may` of its own.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

const PLAY_ONE_FREE: Lowering<IrClause, Effects> = {
  head: 'playOneFree',
  id: 'lower.play-one-free',
  acceptsOptional: true,
  needs: ['effect:castFree'],
  lower(clause, ctx) {
    // "Those cards" are the ones an exile of the top of the library just moved; after any other instruction they name nothing.
    if (
      ctx.exiled !== 'top' ||
      ctx.lastEffectKind !== 'exileTop' ||
      clause.condition !== undefined
    ) {
      return failure(clause);
    }
    // The play is the controller's to decline: "you may" said by the sentence, or the "you may" of a triggered ability that made the clause optional.
    const written = clause.args.mayWritten;
    if (written?.kind === 'flag' && !written.value && !clause.optional) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'castFree', objects: { kind: 'moved' }, play: true }],
      rule: clause.rule,
    };
  },
};

export const VAULT_112_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [PLAY_ONE_FREE];
