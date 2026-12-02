/**
 * The plan's JSON schema (sent to the model as a structured-output format, so the model's answer is shaped by
 * it) and the check of what comes back (`parsePlan`). The check never trusts the model: it rereads every
 * field, refuses anything outside the schema, and refuses a plan that names an object the summary did not give
 * (`summaryIds`), since a plan must name objects by id (issue 624). Hand-written because this package may import
 * nothing but the engine.
 */
import { PATCH_OP_SCHEMA } from './plan-patch';
import type {
  Plan,
  PlanAttack,
  PlanBlock,
  PlanResponse,
  PlanStep,
  PlanTarget,
  ResponseWhen,
  StepAction,
} from './plan-types';

const nullable = (type: 'string' | 'integer') => ({ anyOf: [{ type }, { type: 'null' }] });

const TARGET = {
  type: 'object',
  additionalProperties: false,
  required: ['object', 'player'],
  properties: {
    object: {
      ...nullable('string'),
      description: 'An object id from the summary, or "trigger" for the spell a response answers.',
    },
    player: { ...nullable('integer'), description: 'A player seat, when the target is a player.' },
  },
} as const;

const STEP_ACTIONS: readonly StepAction[] = ['playLand', 'cast', 'activate', 'attack', 'holdMana'];
const RESPONSE_WHEN: readonly ResponseWhen[] = [
  'opponentTargetsMyPermanent',
  'opponentTargetsMe',
  'opponentCastsSpell',
];

/** The JSON schema of a plan (structured outputs: every object closed, every property required). */
export const PLAN_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['rationale', 'steps', 'responses', 'blocks'],
  properties: {
    rationale: { type: 'string', description: 'One or two short sentences: the idea of the plan.' },
    steps: {
      type: 'array',
      description: 'The actions to take in order, this turn.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['action', 'object', 'ability', 'targets', 'modes', 'x', 'attacks'],
        properties: {
          action: { type: 'string', enum: STEP_ACTIONS },
          object: nullable('string'),
          ability: nullable('integer'),
          targets: { type: 'array', items: TARGET },
          modes: { type: 'array', items: { type: 'integer' } },
          x: nullable('integer'),
          attacks: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['attacker', 'player', 'permanent'],
              properties: {
                attacker: { type: 'string' },
                player: nullable('integer'),
                permanent: nullable('string'),
              },
            },
          },
        },
      },
    },
    responses: {
      type: 'array',
      description: 'What to do if an opponent puts a matching spell or ability on the stack.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['when', 'about', 'textContains', 'action', 'object', 'ability', 'targets'],
        properties: {
          when: { type: 'string', enum: RESPONSE_WHEN },
          about: nullable('string'),
          textContains: nullable('string'),
          action: { type: 'string', enum: ['cast', 'activate'] },
          object: { type: 'string' },
          ability: nullable('integer'),
          targets: { type: 'array', items: TARGET },
        },
      },
    },
    blocks: {
      type: 'array',
      description: 'Blocks to make if attacked: attacker is an id or "biggest".',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['blocker', 'attacker'],
        properties: { blocker: { type: 'string' }, attacker: { type: 'string' } },
      },
    },
  },
} as const;

/**
 * The JSON schema of the checker's answer: `holds`, `adjust` with a small patch (`plan-patch.ts`), or `update`
 * (ask the planner). The patch is an empty list unless the verdict is `adjust`.
 */
export const CHECK_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'reason', 'drift', 'patch'],
  properties: {
    verdict: {
      type: 'string',
      enum: ['holds', 'adjust', 'update'],
      description: 'holds only if sure; adjust only for a small local fix; else update.',
    },
    reason: { type: 'string', description: 'One line.' },
    drift: {
      type: 'string',
      description:
        'One line: how far the plan has drifted from the planner’s, after the earlier adjusts.',
    },
    patch: { type: 'array', items: PATCH_OP_SCHEMA },
  },
} as const;

export const MAX_RATIONALE = 400;
const MAX_ITEMS = 24;

export type ParsedPlan =
  | { readonly ok: true; readonly plan: Plan }
  | { readonly ok: false; readonly error: string };

class Invalid extends Error {}

function obj(v: unknown, keys: readonly string[], where: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v))
    throw new Invalid(`${where}: not an object`);
  const record = v as Record<string, unknown>;
  for (const k of Object.keys(record)) {
    if (!keys.includes(k)) throw new Invalid(`${where}: unknown field "${k}"`);
  }
  return record;
}

function str(v: unknown, where: string): string {
  if (typeof v !== 'string') throw new Invalid(`${where}: not a string`);
  return v;
}

function optStr(v: unknown, where: string): string | null {
  return v === null || v === undefined ? null : str(v, where);
}

function int(v: unknown, where: string): number {
  if (typeof v !== 'number' || !Number.isInteger(v)) throw new Invalid(`${where}: not an integer`);
  return v;
}

function optInt(v: unknown, where: string): number | null {
  return v === null || v === undefined ? null : int(v, where);
}

function list<T>(v: unknown, where: string, item: (x: unknown, w: string) => T): T[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new Invalid(`${where}: not a list`);
  if (v.length > MAX_ITEMS) throw new Invalid(`${where}: more than ${MAX_ITEMS} entries`);
  return v.map((x, i) => item(x, `${where}[${i}]`));
}

function oneOf<T extends string>(v: unknown, values: readonly T[], where: string): T {
  if (typeof v !== 'string' || !(values as readonly string[]).includes(v)) {
    throw new Invalid(`${where}: not one of ${values.join(', ')}`);
  }
  return v as T;
}

function target(v: unknown, w: string): PlanTarget {
  const r = obj(v, ['object', 'player'], w);
  const t = { object: optStr(r.object, `${w}.object`), player: optInt(r.player, `${w}.player`) };
  if ((t.object === null) === (t.player === null)) {
    throw new Invalid(`${w}: name exactly one of object and player`);
  }
  return t;
}

function attack(v: unknown, w: string): PlanAttack {
  const r = obj(v, ['attacker', 'player', 'permanent'], w);
  return {
    attacker: str(r.attacker, `${w}.attacker`),
    player: optInt(r.player, `${w}.player`),
    permanent: optStr(r.permanent, `${w}.permanent`),
  };
}

function step(v: unknown, w: string): PlanStep {
  const r = obj(v, ['action', 'object', 'ability', 'targets', 'modes', 'x', 'attacks'], w);
  const s: PlanStep = {
    action: oneOf(r.action, STEP_ACTIONS, `${w}.action`),
    object: optStr(r.object, `${w}.object`),
    ability: optInt(r.ability, `${w}.ability`),
    targets: list(r.targets, `${w}.targets`, target),
    modes: list(r.modes, `${w}.modes`, int),
    x: optInt(r.x, `${w}.x`),
    attacks: list(r.attacks, `${w}.attacks`, attack),
  };
  const needsObject = s.action === 'playLand' || s.action === 'cast' || s.action === 'activate';
  if (needsObject && s.object === null) throw new Invalid(`${w}: ${s.action} needs an object`);
  return s;
}

function response(v: unknown, w: string): PlanResponse {
  const r = obj(v, ['when', 'about', 'textContains', 'action', 'object', 'ability', 'targets'], w);
  return {
    when: oneOf(r.when, RESPONSE_WHEN, `${w}.when`),
    about: optStr(r.about, `${w}.about`),
    textContains: optStr(r.textContains, `${w}.textContains`),
    action: oneOf(r.action, ['cast', 'activate'] as const, `${w}.action`),
    object: str(r.object, `${w}.object`),
    ability: optInt(r.ability, `${w}.ability`),
    targets: list(r.targets, `${w}.targets`, target),
  };
}

function block(v: unknown, w: string): PlanBlock {
  const r = obj(v, ['blocker', 'attacker'], w);
  return { blocker: str(r.blocker, `${w}.blocker`), attacker: str(r.attacker, `${w}.attacker`) };
}

/** Every object id a plan names (the words `trigger` and `biggest` are not ids). */
function referencedIds(plan: Plan): string[] {
  const ids: string[] = [];
  const targets = (ts: readonly PlanTarget[]) => {
    for (const t of ts) if (t.object !== null && t.object !== 'trigger') ids.push(t.object);
  };
  for (const s of plan.steps) {
    if (s.object !== null) ids.push(s.object);
    targets(s.targets);
    for (const a of s.attacks) {
      ids.push(a.attacker);
      if (a.permanent !== null) ids.push(a.permanent);
    }
  }
  for (const r of plan.responses) {
    ids.push(r.object);
    if (r.about !== null) ids.push(r.about);
    targets(r.targets);
  }
  for (const b of plan.blocks) {
    ids.push(b.blocker);
    if (b.attacker !== 'biggest') ids.push(b.attacker);
  }
  return ids;
}

/**
 * The plan in `raw`, or why it is refused: a shape the schema does not allow, or an object id that `known` (the
 * ids of the summary the plan was asked with) does not hold.
 */
export function parsePlan(raw: unknown, known: ReadonlySet<string>): ParsedPlan {
  try {
    const r = obj(raw, ['rationale', 'steps', 'responses', 'blocks'], 'plan');
    const rationale = str(r.rationale, 'plan.rationale').trim().slice(0, MAX_RATIONALE);
    const plan: Plan = {
      rationale,
      steps: list(r.steps, 'plan.steps', step),
      responses: list(r.responses, 'plan.responses', response),
      blocks: list(r.blocks, 'plan.blocks', block),
    };
    const unknown = referencedIds(plan).find((id) => !known.has(id));
    if (unknown !== undefined)
      return { ok: false, error: `the plan names ${unknown}, which the summary does not hold` };
    return { ok: true, plan };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, error: error.message };
    throw error;
  }
}

/** The checker's verdict. */
export type CheckVerdict = 'holds' | 'adjust' | 'update';

/**
 * The checker's answer, or null when it is not one: a `verdict` (or the older boolean `holds`), a reason, and for
 * `adjust` the raw patch, which the agent checks itself (`parsePatch`).
 */
export function parseCheck(raw: unknown): {
  holds: boolean;
  verdict: CheckVerdict;
  reason: string;
  patch: unknown;
  drift?: string;
} | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.reason !== 'string') return null;
  const reason = r.reason.trim().slice(0, MAX_RATIONALE);
  if (typeof r.holds === 'boolean' && r.verdict === undefined) {
    return { holds: r.holds, verdict: r.holds ? 'holds' : 'update', reason, patch: null };
  }
  if (r.verdict !== 'holds' && r.verdict !== 'adjust' && r.verdict !== 'update') return null;
  return {
    holds: r.verdict === 'holds',
    verdict: r.verdict,
    reason,
    patch: r.verdict === 'adjust' ? (r.patch ?? null) : null,
    ...(typeof r.drift === 'string' ? { drift: r.drift.trim().slice(0, MAX_RATIONALE) } : {}),
  };
}
