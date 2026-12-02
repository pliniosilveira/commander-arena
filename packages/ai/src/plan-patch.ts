/**
 * The checker's "adjust" (issue 747): a small, local fix to the plan in force that the checker makes itself instead
 * of a call to the planner. The patch is a list of operations, each tightly limited:
 *
 * - `dropStep`: remove a step not taken yet;
 * - `retarget`: change one target of a step to another object or player;
 * - `reblock`: change the attacker of one planned block (one at most in a patch);
 * - `reorder`: put the steps not taken yet in another order (a permutation of them);
 * - `swapLand`: replace the land of a land drop with another land card of the hand;
 * - `dropAttacker`: remove from an attack step an attacker that is gone.
 *
 * Nothing else: no new spell, ability or step, no change to an attack but removing a gone attacker, no change to the
 * conditional responses. `applyPatch` applies it to a copy of the plan and refuses anything outside these rules; the
 * agent then checks the result like any plan (`parsePlan` with the summary's ids, and its first step against the
 * legal actions). A refused patch counts as "update": the planner is asked.
 */
import type { GameView } from '@commander-arena/engine';
import type { Plan, PlanStep, PlanTarget } from './plan-types';

export type PatchOp =
  | { readonly op: 'dropStep'; readonly step: number }
  | {
      readonly op: 'retarget';
      readonly step: number;
      readonly targetIndex: number;
      readonly target: PlanTarget;
    }
  | { readonly op: 'reblock'; readonly blocker: string; readonly attacker: string }
  | { readonly op: 'reorder'; readonly order: readonly number[] }
  | { readonly op: 'swapLand'; readonly step: number; readonly object: string }
  | { readonly op: 'dropAttacker'; readonly step: number; readonly attacker: string };

const OPS = ['dropStep', 'retarget', 'reblock', 'reorder', 'swapLand', 'dropAttacker'] as const;
const MAX_OPS = 6;

const nullable = (type: 'string' | 'integer') => ({ anyOf: [{ type }, { type: 'null' }] });

/** The JSON schema of one operation (structured outputs: closed, every field required; unused fields are null). */
export const PATCH_OP_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['op', 'step', 'targetIndex', 'object', 'player', 'blocker', 'attacker', 'order'],
  properties: {
    op: { type: 'string', enum: OPS },
    step: { ...nullable('integer'), description: 'Index among the steps not taken yet, from 0.' },
    targetIndex: nullable('integer'),
    object: {
      ...nullable('string'),
      description: 'retarget: the new target object; swapLand: the new land.',
    },
    player: { ...nullable('integer'), description: 'retarget: the new target player.' },
    blocker: nullable('string'),
    attacker: nullable('string'),
    order: { type: 'array', items: { type: 'integer' } },
  },
} as const;

export type ParsedPatch =
  | { readonly ok: true; readonly ops: readonly PatchOp[] }
  | { readonly ok: false; readonly error: string };

const int = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const str = (v: unknown): v is string => typeof v === 'string';

/** The operations of a raw patch, or why it is refused (an unknown or malformed operation). */
export function parsePatch(raw: unknown): ParsedPatch {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: 'the patch is empty' };
  if (raw.length > MAX_OPS)
    return { ok: false, error: `a patch has at most ${MAX_OPS} operations` };
  const ops: PatchOp[] = [];
  for (const [i, item] of raw.entries()) {
    const r = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    const bad = (why: string): ParsedPatch => ({ ok: false, error: `operation ${i}: ${why}` });
    switch (r.op) {
      case 'dropStep':
        if (!int(r.step)) return bad('dropStep needs a step');
        ops.push({ op: 'dropStep', step: r.step });
        break;
      case 'retarget': {
        if (!int(r.step) || !int(r.targetIndex))
          return bad('retarget needs a step and a target index');
        const object = str(r.object) ? r.object : null;
        const player = int(r.player) ? r.player : null;
        if ((object === null) === (player === null))
          return bad('retarget needs an object or a player');
        ops.push({
          op: 'retarget',
          step: r.step,
          targetIndex: r.targetIndex,
          target: { object, player },
        });
        break;
      }
      case 'reblock':
        if (!str(r.blocker) || !str(r.attacker))
          return bad('reblock needs a blocker and an attacker');
        ops.push({ op: 'reblock', blocker: r.blocker, attacker: r.attacker });
        break;
      case 'reorder':
        if (!Array.isArray(r.order) || !r.order.every(int)) return bad('reorder needs an order');
        ops.push({ op: 'reorder', order: r.order as number[] });
        break;
      case 'swapLand':
        if (!int(r.step) || !str(r.object)) return bad('swapLand needs a step and a land');
        ops.push({ op: 'swapLand', step: r.step, object: r.object });
        break;
      case 'dropAttacker':
        if (!int(r.step) || !str(r.attacker))
          return bad('dropAttacker needs a step and an attacker');
        ops.push({ op: 'dropAttacker', step: r.step, attacker: r.attacker });
        break;
      default:
        return bad(`"${String(r.op)}" is not an operation an adjust may make`);
    }
  }
  if (ops.filter((o) => o.op === 'reblock').length > 1) {
    return { ok: false, error: 'an adjust changes one block at most' };
  }
  return { ok: true, ops };
}

function idsInView(view: GameView): Set<string> {
  return new Set(
    [
      ...view.battlefield,
      ...view.stack,
      ...view.exile,
      ...view.seats.flatMap((s) => [...(s.hand ?? []), ...s.graveyard, ...s.command]),
    ].map((o) => o.id),
  );
}

/**
 * The plan after `ops`, applied to the steps from `next` on (the ones not taken yet); the steps already taken stay
 * as they are. Null, with the reason, when an operation breaks the rules of the module comment.
 */
export function applyPatch(
  plan: Plan,
  next: number,
  ops: readonly PatchOp[],
  view: GameView,
): { readonly ok: true; readonly plan: Plan } | { readonly ok: false; readonly error: string } {
  const done = plan.steps.slice(0, next);
  let rest: (PlanStep | null)[] = plan.steps.slice(next);
  let blocks = [...plan.blocks];
  const present = idsInView(view);
  const hand = view.seats.find((s) => s.id === view.viewer)?.hand ?? [];
  const fail = (error: string) => ({ ok: false as const, error });
  const at = (i: number) => (i >= 0 && i < rest.length ? rest[i] : undefined);
  for (const o of ops) {
    if (o.op === 'reorder') {
      const live = rest.length;
      const sorted = [...o.order].sort((a, b) => a - b);
      if (sorted.length !== live || sorted.some((v, i) => v !== i)) {
        return fail('reorder must be a permutation of the steps not taken');
      }
      rest = o.order.map((i) => rest[i] ?? null);
      continue;
    }
    if (o.op === 'reblock') {
      const i = blocks.findIndex((b) => b.blocker === o.blocker);
      if (i === -1) return fail(`${o.blocker} has no planned block to change`);
      blocks = blocks.map((b, j) => (j === i ? { blocker: o.blocker, attacker: o.attacker } : b));
      continue;
    }
    const s = at(o.step);
    if (s === undefined || s === null) return fail(`there is no step ${o.step} to change`);
    switch (o.op) {
      case 'dropStep':
        rest[o.step] = null;
        break;
      case 'retarget': {
        if (o.targetIndex < 0 || o.targetIndex >= s.targets.length) {
          return fail(`step ${o.step} has no target ${o.targetIndex}`);
        }
        const targets = s.targets.map((t, j) => (j === o.targetIndex ? o.target : t));
        rest[o.step] = { ...s, targets };
        break;
      }
      case 'swapLand': {
        if (s.action !== 'playLand') return fail(`step ${o.step} is not a land drop`);
        const land = hand.find((c) => c.id === o.object);
        if (land === undefined || !land.types.includes('land')) {
          return fail(`${o.object} is not a land card in the hand`);
        }
        rest[o.step] = { ...s, object: o.object };
        break;
      }
      case 'dropAttacker': {
        if (s.action !== 'attack') return fail(`step ${o.step} is not an attack`);
        if (present.has(o.attacker))
          return fail(`${o.attacker} is not gone: the attack is not changed`);
        rest[o.step] = { ...s, attacks: s.attacks.filter((a) => a.attacker !== o.attacker) };
        break;
      }
    }
  }
  const steps = [...done, ...rest.filter((x): x is PlanStep => x !== null)];
  return { ok: true, plan: { ...plan, steps, blocks } };
}
