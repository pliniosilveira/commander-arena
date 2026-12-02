/**
 * Two small helpers of the Claude analysis (issue 624, issue 747):
 *
 * - `namesIn`: the card names of the objects an action or a plan step names, read from the seat's view, so a
 *   disagreement can be read without replaying the game. Only objects the view shows are named (the battlefield,
 *   the stack, exile, the graveyards, the command zones, the seat's own hand and the cards a decision shows it):
 *   a hidden card is never in the view, so its name never is.
 * - `sameAction`: two actions compared as canonical JSON (keys sorted), with the attacks of `declareAttackers` and
 *   the blocks of `declareBlockers` compared as sets: the order of a declaration is no part of it.
 */
import type { Action, GameView } from '@commander-arena/engine';

const OBJECT_ID = /^o\d+$/;

function idsIn(value: unknown, out: Set<string>): void {
  if (typeof value === 'string') {
    if (OBJECT_ID.test(value)) out.add(value);
  } else if (Array.isArray(value)) {
    for (const v of value) idsIn(v, out);
  } else if (typeof value === 'object' && value !== null) {
    for (const v of Object.values(value)) idsIn(v, out);
  }
}

/** The names of the visible objects that `values` name, by id. */
export function namesIn(view: GameView, values: readonly unknown[]): Record<string, string> {
  const ids = new Set<string>();
  for (const v of values) idsIn(v, ids);
  const objects = [
    ...view.battlefield,
    ...view.stack,
    ...view.exile,
    ...(view.pendingCards ?? []),
    ...view.seats.flatMap((s) => [...(s.hand ?? []), ...s.graveyard, ...s.command]),
  ];
  const out: Record<string, string> = {};
  for (const id of [...ids].sort()) {
    const o = objects.find((x) => x.id === id);
    if (o !== undefined && o.name !== '') out[id] = o.name;
  }
  return out;
}

function canon(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canon);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, canon((value as Record<string, unknown>)[k])]),
    );
  }
  return value;
}

/** The action with the lists whose order means nothing sorted. */
function normal(a: Action): unknown {
  const sorted = (list: readonly unknown[]) => list.map((x) => JSON.stringify(canon(x))).sort();
  if (a.kind === 'declareAttackers') return { kind: a.kind, attacks: sorted(a.attacks) };
  if (a.kind === 'declareBlockers') return { kind: a.kind, blocks: sorted(a.blocks) };
  return canon(a);
}

/** True when the two actions are the same play (see the module comment). */
export function sameAction(a: Action, b: Action): boolean {
  return JSON.stringify(normal(a)) === JSON.stringify(normal(b));
}
