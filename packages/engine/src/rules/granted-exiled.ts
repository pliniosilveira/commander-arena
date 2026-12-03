/**
 * The card an effect's ability names as "the exiled card" (CR 400.7, 603.7c, 608.2c; `ObjectRef` `exiledThisResolution`): Timothar, Baron of Bats creates a Bat token that gains "When this
 * token deals combat damage to a player, sacrifice it and return the exiled card to the battlefield tapped." The card is the one the resolution that gave the ability exiled, so it is
 * written into the ability as it is given, and a second resolution that gives the same ability to another token writes its own card. It is not a link of the token (a copy of the token
 * has no ability to return anything) and not a link of the permanent with the ability (CR 607.2a): the ability on the stack keeps naming the card after the token has left.
 */
import type { Ability } from '../ast/types';
import type { ObjectId } from '../ids';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

/** `node` with every unbound `exiledThisResolution` naming `ids`; the same object when it holds none. */
function bound(node: unknown, ids: readonly ObjectId[]): unknown {
  if (Array.isArray(node)) {
    let changed = false;
    const out = node.map((child) => {
      const next = bound(child, ids);
      if (next !== child) changed = true;
      return next;
    });
    return changed ? out : node;
  }
  if (!isRecord(node)) return node;
  if (node.kind === 'exiledThisResolution') {
    return node.ids === undefined ? { kind: 'exiledThisResolution', ids: [...ids] } : node;
  }
  let out: Record<string, unknown> | null = null;
  for (const [key, child] of Object.entries(node)) {
    const next = bound(child, ids);
    if (next !== child) {
      out ??= { ...node };
      out[key] = next;
    }
  }
  return out ?? node;
}

/** The ability an effect gives, with its `exiledThisResolution` references naming the cards that were exiled as it is given. */
export function boundToExiled<A extends Ability>(ability: A, ids: readonly ObjectId[]): A {
  return bound(ability, ids) as A;
}
