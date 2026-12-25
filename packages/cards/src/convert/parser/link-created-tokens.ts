/**
 * Linked abilities of a permanent that creates tokens (Arcane Artisan; CR 607.1, 607.2a, 400.7): "{2}{U}, {T}: ... that player creates a token that's a copy of that card. When this creature
 * leaves the battlefield, exile all tokens created with it at the beginning of the next end step." The second ability reads the tokens the first created, so each token the first creates is
 * marked `linked` (the engine's `GameObject.createdWith`). Like `linkExile` and `linkPutWith`, it links only when exactly one ability of the face creates tokens; otherwise the readers are
 * refused (their index in `refused`), never guessed. An ability that both makes a token and reads the others it made ("Then exile all other tokens created with ~", Faerie Artisans:
 * `otherThanMoved`) is the maker itself.
 */
import type { Ability, Effect } from '@commander-arena/engine';

/** Whether a tree reads the tokens (`createdWithThis`). */
function reads(node: unknown): boolean {
  if (Array.isArray(node)) return node.some(reads);
  if (node === null || typeof node !== 'object') return false;
  const record = node as Record<string, unknown>;
  return record.kind === 'createdWithThis' || Object.values(record).some(reads);
}

/** Whether every read in a tree is of the other tokens (`otherThanMoved`), which only the ability that makes the tokens can say. */
function readsOnlyOthers(node: unknown): boolean {
  if (Array.isArray(node)) return node.every(readsOnlyOthers);
  if (node === null || typeof node !== 'object') return true;
  const record = node as Record<string, unknown>;
  if (record.kind === 'createdWithThis' && record.otherThanMoved !== true) return false;
  return Object.values(record).every(readsOnlyOthers);
}

/** The `createToken` effects of a tree. */
function creations(node: unknown, out: Record<string, unknown>[]): void {
  if (Array.isArray(node)) {
    for (const item of node) creations(item, out);
    return;
  }
  if (node === null || typeof node !== 'object') return;
  const record = node as Record<string, unknown>;
  if (record.kind === 'createToken') out.push(record);
  for (const value of Object.values(record)) creations(value, out);
}

/** The tree with each of the `createToken` effects in `targets` marked `linked`. */
function marked<T>(node: T, targets: ReadonlySet<unknown>): T {
  if (Array.isArray(node)) return node.map((item) => marked(item, targets)) as T;
  if (node === null || typeof node !== 'object') return node;
  const record = node as Record<string, unknown>;
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) copy[key] = marked(value, targets);
  return (targets.has(record) ? { ...copy, linked: true } : copy) as T;
}

export function linkCreatedTokens(abilities: readonly Ability[]): {
  abilities: Ability[];
  refused: number[];
} {
  const readers = abilities.flatMap((a, i) => (reads(a) ? [i] : []));
  if (readers.length === 0) return { abilities: [...abilities], refused: [] };
  const makers = abilities.flatMap((a, i) => {
    if (a.kind !== 'triggered' && a.kind !== 'activated') return [];
    if (readers.includes(i) && !readsOnlyOthers(a)) return [];
    const tokens: Record<string, unknown>[] = [];
    creations(a.effect, tokens);
    return tokens.length === 0 ? [] : [{ index: i, tokens }];
  });
  const [maker] = makers;
  if (makers.length !== 1 || maker === undefined) {
    return { abilities: abilities.filter((_, i) => !readers.includes(i)), refused: readers };
  }
  const targets = new Set<unknown>(maker.tokens);
  return {
    abilities: abilities.map((a, i) =>
      i === maker.index && (a.kind === 'triggered' || a.kind === 'activated')
        ? { ...a, effect: marked<Effect>(a.effect, targets) }
        : a,
    ),
    refused: [],
  };
}
