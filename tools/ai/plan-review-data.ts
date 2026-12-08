// The data of the blind plan review (tools/ai/plan-review.ts): from a plan-compare --out file, each position's board as the planner
// read it and the different plans the Claude arms wrote for it, written as moves with card names, then the pairs of different plans
// to show side by side. The owner's request (issue 846): the play-out judge of plan-compare cannot tell a smart plan from a plain one,
// so a person judges, without knowing which setup wrote which plan.
//
// Arms that wrote the same plan (same steps, responses and blocks) form one group, so a judgment between two groups counts for every
// arm of each. The offline arm writes no plan, so it is not reviewed; nor is a failed call.

import type { PlanSummary } from '@commander-arena/ai';
import { boardText } from '../../apps/web/src/game/claude/board-text.ts';
import { planKey } from './plan-compare-core.ts';

export interface EvalArm {
  readonly answer: { readonly plan: unknown; readonly failure: string | null };
}

export interface EvalPosition {
  readonly label: string;
  readonly arms: readonly EvalArm[];
  /** Saved by plan-compare since the review exists; an older file needs the positions rebuilt. */
  readonly summary?: PlanSummary;
}

export interface EvalFile {
  readonly arms: readonly string[];
  readonly positions: readonly EvalPosition[];
}

export interface ReviewGroup {
  /** Indices into `ReviewData.arms`. */
  readonly arms: readonly number[];
  readonly moves: readonly string[];
  readonly rationale: string;
}

export interface ReviewPosition {
  readonly label: string;
  readonly board: string;
  readonly groups: readonly ReviewGroup[];
}

export interface ReviewPair {
  readonly position: number;
  /** The groups shown as A and B (already in the random order of the page). */
  readonly a: number;
  readonly b: number;
}

export interface ReviewData {
  /** Names the review in the browser's storage, so two files keep their judgments apart. */
  readonly id: string;
  readonly arms: readonly string[];
  readonly positions: readonly ReviewPosition[];
  readonly pairs: readonly ReviewPair[];
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

/** The plan-compare --out file in `json`; throws, saying what is wrong, when it is not one. */
export function parseEvalFile(json: unknown): EvalFile {
  const bad = (why: string): never => {
    throw new Error(`not a plan-compare --out file: ${why}`);
  };
  if (!isRecord(json)) return bad('not an object');
  const { arms, positions } = json;
  if (!Array.isArray(arms) || !arms.every((a) => typeof a === 'string')) return bad('no arms');
  if (!Array.isArray(positions)) return bad('no positions');
  for (const [i, p] of positions.entries()) {
    if (!isRecord(p) || typeof p.label !== 'string' || !Array.isArray(p.arms)) {
      bad(`position ${i + 1} has no label or arms`);
    }
    const entries = (p as { arms: unknown[] }).arms;
    if (entries.length !== arms.length) bad(`position ${i + 1} has not one answer for each arm`);
    if (!entries.every((a) => isRecord(a) && isRecord(a.answer))) {
      bad(`position ${i + 1} has an answer without a plan`);
    }
  }
  return json as unknown as EvalFile;
}

const WHEN: Record<string, string> = {
  opponentTargetsMyPermanent: 'an opponent targets my permanent',
  opponentTargetsMe: 'an opponent targets me',
  opponentCastsSpell: 'an opponent casts a spell',
};

/** The plan as moves a person reads: card names, not ids. Pure. */
export function movesOf(plan: unknown, summary: PlanSummary): string[] {
  const names = new Map<string, string>();
  const add = (o: unknown) => {
    if (isRecord(o) && typeof o.id === 'string' && typeof o.name === 'string') {
      names.set(o.id, o.name);
    }
  };
  for (const o of [...summary.battlefield, ...summary.yourHand, ...summary.commandZone]) add(o);
  for (const g of summary.graveyards) for (const c of g.cards) add(c);
  for (const o of summary.exile) add(o);
  for (const o of summary.stack) add(o);
  const name = (id: unknown): string => {
    if (id === 'trigger') return 'the spell it answers';
    if (id === 'biggest') return 'the biggest attacker it can block';
    if (typeof id !== 'string') return 'nothing';
    return names.get(id) ?? `an unknown object (${id})`;
  };
  const seat = (n: unknown) => (n === summary.you ? 'yourself' : `seat ${String(n)}`);
  const target = (t: unknown): string => {
    if (!isRecord(t)) return '?';
    return t.object !== null && t.object !== undefined ? name(t.object) : seat(t.player);
  };
  const targets = (ts: unknown) =>
    Array.isArray(ts) && ts.length > 0 ? ` targeting ${ts.map(target).join(', ')}` : '';
  const p = isRecord(plan) ? plan : {};
  const moves: string[] = [];
  for (const s of Array.isArray(p.steps) ? p.steps : []) {
    if (!isRecord(s)) continue;
    const extra = [
      s.x === null || s.x === undefined ? '' : ` with X = ${String(s.x)}`,
      Array.isArray(s.modes) && s.modes.length > 0 ? `, modes ${s.modes.join(', ')}` : '',
      targets(s.targets),
    ].join('');
    if (s.action === 'playLand') moves.push(`Play land: ${name(s.object)}`);
    else if (s.action === 'cast') moves.push(`Cast ${name(s.object)}${extra}`);
    else if (s.action === 'activate') {
      moves.push(`Activate ${name(s.object)} (ability ${String(s.ability)})${extra}`);
    } else if (s.action === 'holdMana') moves.push('Hold mana up');
    else if (s.action === 'attack') {
      const attacks = Array.isArray(s.attacks) ? s.attacks.filter(isRecord) : [];
      moves.push(
        attacks.length === 0
          ? 'Do not attack'
          : `Attack: ${attacks
              .map(
                (a) =>
                  `${name(a.attacker)} at ${a.permanent === null || a.permanent === undefined ? seat(a.player) : name(a.permanent)}`,
              )
              .join('; ')}`,
      );
    } else moves.push(`Unknown step: ${JSON.stringify(s)}`);
  }
  for (const r of Array.isArray(p.responses) ? p.responses.filter(isRecord) : []) {
    const about = r.about === null || r.about === undefined ? '' : ` (${name(r.about)})`;
    const text =
      typeof r.textContains === 'string' && r.textContains !== ''
        ? `, with "${r.textContains}" in it`
        : '';
    const verb = r.action === 'activate' ? 'activate' : 'cast';
    moves.push(
      `If ${WHEN[String(r.when)] ?? String(r.when)}${about}${text}: ${verb} ${name(r.object)}${targets(r.targets)}`,
    );
  }
  for (const b of Array.isArray(p.blocks) ? p.blocks.filter(isRecord) : []) {
    moves.push(`Block: ${name(b.blocker)} blocks ${name(b.attacker)}`);
  }
  return moves.length === 0 ? ['Nothing: pass the turn'] : moves;
}

/** A small deterministic hash of a string (FNV-1a), for the random order of A and B. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * Every pair of different plans of every position, in the order to show them: each next pair is the one that adds most to the
 * comparisons of arms seen least so far, and to positions seen least, so the first judgments already cover every pair of setups.
 */
function pairOrder(positions: readonly ReviewPosition[], arms: number): ReviewPair[] {
  const candidates: { position: number; a: number; b: number }[] = [];
  for (const [p, pos] of positions.entries()) {
    for (let a = 0; a < pos.groups.length; a += 1) {
      for (let b = a + 1; b < pos.groups.length; b += 1) candidates.push({ position: p, a, b });
    }
  }
  const seen = Array.from({ length: arms * arms }, () => 0);
  const shown = positions.map(() => 0);
  // Two plans that differ only in the land they play are a small question: they come after every other pair.
  const withoutLand = (g: ReviewGroup | undefined) =>
    JSON.stringify((g?.moves ?? []).filter((m) => !m.startsWith('Play land: ')));
  const landOnly = (c: { position: number; a: number; b: number }) => {
    const groups = positions[c.position]?.groups ?? [];
    return withoutLand(groups[c.a]) === withoutLand(groups[c.b]);
  };
  const out: ReviewPair[] = [
    ...order(candidates.filter((c) => !landOnly(c))),
    ...order(candidates.filter(landOnly)),
  ];
  return out;

  function order(list: readonly { position: number; a: number; b: number }[]): ReviewPair[] {
    const out: ReviewPair[] = [];
    const left = [...list];
    while (left.length > 0) {
      let best = 0;
      let bestValue = Number.NEGATIVE_INFINITY;
      for (const [i, c] of left.entries()) {
        const groups = positions[c.position]?.groups ?? [];
        let value = 1 / (1 + (shown[c.position] ?? 0));
        for (const x of groups[c.a]?.arms ?? []) {
          for (const y of groups[c.b]?.arms ?? []) value += 1 / (1 + (seen[x * arms + y] ?? 0));
        }
        if (value > bestValue) {
          bestValue = value;
          best = i;
        }
      }
      const [c] = left.splice(best, 1);
      if (c === undefined) break;
      const groups = positions[c.position]?.groups ?? [];
      for (const x of groups[c.a]?.arms ?? []) {
        for (const y of groups[c.b]?.arms ?? []) {
          seen[x * arms + y] = (seen[x * arms + y] ?? 0) + 1;
          seen[y * arms + x] = (seen[y * arms + x] ?? 0) + 1;
        }
      }
      shown[c.position] = (shown[c.position] ?? 0) + 1;
      const flip = hash(`${c.position}:${c.a}:${c.b}`) % 2 === 1;
      out.push(flip ? { position: c.position, a: c.b, b: c.a } : c);
    }
    return out;
  }
}

/**
 * The review of `file`: `summaries[i]` is position i's summary when the file has none (rebuilt from the same games). Throws when a
 * position has no summary.
 */
export function reviewData(
  file: EvalFile,
  id: string,
  summaries: readonly (PlanSummary | undefined)[] = [],
): ReviewData {
  const positions = file.positions.map((p, i): ReviewPosition => {
    const summary = p.summary ?? summaries[i];
    if (summary === undefined) throw new Error(`position ${i + 1} (${p.label}) has no summary`);
    const groups: { key: string; arms: number[]; plan: unknown }[] = [];
    for (const [a, arm] of p.arms.entries()) {
      const { plan, failure } = arm.answer;
      if (plan === null || plan === undefined || failure !== null) continue;
      const key = planKey(plan) ?? `arm ${a}`;
      const group = groups.find((g) => g.key === key);
      if (group === undefined) groups.push({ key, arms: [a], plan });
      else group.arms.push(a);
    }
    return {
      label: p.label,
      board: boardText(summary),
      groups: groups.map((g) => ({
        arms: g.arms,
        moves: movesOf(g.plan, summary),
        rationale: isRecord(g.plan) && typeof g.plan.rationale === 'string' ? g.plan.rationale : '',
      })),
    };
  });
  return { id, arms: file.arms, positions, pairs: pairOrder(positions, file.arms.length) };
}
