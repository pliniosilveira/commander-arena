// The comparison of tools/ai/plan-compare.ts: every arm (a planner setup, or the offline AI) is asked for its plan at every position,
// each plan is played out (`playPlan`), and every arm is set against the first one, the reference, position by position on the same
// copies. Two arms that return the same plan (same steps, responses and blocks) share one play-out and count as "same plan".

import type { PlanSummary } from '@commander-arena/ai';
import { judge } from './human-compare-playout.ts';
import {
  type Features,
  featuresOf,
  type PlanOutcome,
  type Position,
  planKey,
  playPlan,
  summaryOf,
} from './plan-compare-core.ts';

/** What an arm answered at a position. `plan` null: no plan (the offline arm, or a call that failed). */
export interface PlanAnswer {
  readonly plan: unknown | null;
  readonly model: string | null;
  /** Why there is no plan, for a call that failed. */
  readonly failure: string | null;
  readonly costUsd: number;
  readonly ms: number;
  readonly tokens: {
    readonly input: number;
    readonly output: number;
    readonly cacheRead: number;
    readonly cacheWrite: number;
  } | null;
}

export interface Arm {
  readonly name: string;
  ask(position: Position, summary: PlanSummary): Promise<PlanAnswer>;
}

/** The offline AI: no call, no plan; the HeuristicAgent plays the turn. */
export const OFFLINE: Arm = {
  name: 'offline',
  ask: async () => ({ plan: null, model: null, failure: null, costUsd: 0, ms: 0, tokens: null }),
};

export interface ArmResult {
  readonly answer: PlanAnswer;
  readonly outcome: PlanOutcome;
}

export interface PositionResult {
  readonly label: string;
  readonly features: Features;
  /** One entry for each arm, in the arms' order. */
  readonly arms: readonly ArmResult[];
}

export interface CompareOptions {
  readonly samples: number;
  readonly horizon: number;
  readonly progress?: (message: string) => void;
}

export async function comparePositions(
  positions: readonly Position[],
  arms: readonly Arm[],
  options: CompareOptions,
): Promise<PositionResult[]> {
  const out: PositionResult[] = [];
  for (const [i, position] of positions.entries()) {
    const summary = summaryOf(position);
    const answers: PlanAnswer[] = [];
    for (const arm of arms) {
      options.progress?.(`position ${i + 1}/${positions.length}: asking ${arm.name}`);
      answers.push(await arm.ask(position, summary));
    }
    // One play-out for each different plan; no plan is the offline AI's play-out.
    const played = new Map<string, PlanOutcome>();
    const results: ArmResult[] = [];
    for (const [a, answer] of answers.entries()) {
      const key = answer.plan === null ? 'offline' : (planKey(answer.plan) ?? `arm ${a}`);
      let outcome = played.get(key);
      if (outcome === undefined) {
        options.progress?.(
          `position ${i + 1}/${positions.length}: playing out ${arms[a]?.name ?? a}`,
        );
        outcome = await playPlan(position, answer.plan, options.samples, options.horizon);
        played.set(key, outcome);
      }
      results.push({ answer, outcome });
    }
    out.push({ label: position.label, features: featuresOf(summary), arms: results });
  }
  return out;
}

type Verdict = 'same plan' | 'better' | 'worse' | 'unclear';

function mean(xs: readonly number[]): number {
  return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
}

function standardError(xs: readonly number[]): number {
  if (xs.length < 2) return Number.POSITIVE_INFINITY;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1) / xs.length);
}

/** One arm against the reference at one position: the verdict, and the mean paired gaps (arm minus reference). */
export function against(
  arm: ArmResult,
  reference: ArmResult,
): { verdict: Verdict; resultGap: number; scoreGap: number } {
  const same =
    arm.outcome === reference.outcome ||
    (arm.answer.plan !== null &&
      reference.answer.plan !== null &&
      planKey(arm.answer.plan) === planKey(reference.answer.plan));
  if (same) return { verdict: 'same plan', resultGap: 0, scoreGap: 0 };
  const j = judge(arm.outcome, reference.outcome);
  const verdict =
    j.verdict === 'human better' ? 'better' : j.verdict === 'AI better' ? 'worse' : 'unclear';
  return { verdict, resultGap: j.resultGap, scoreGap: j.scoreGap };
}

const usd = (x: number) => `$${x.toFixed(4)}`;
const signed = (x: number, digits: number) => `${x >= 0 ? '+' : ''}${x.toFixed(digits)}`;

function rationaleOf(plan: unknown): string {
  const r = (plan as { rationale?: unknown } | null)?.rationale;
  return typeof r === 'string' ? r : '';
}

function overall(gaps: readonly number[], name: string, reference: string): string {
  const m = mean(gaps);
  const se = standardError(gaps);
  if (gaps.length < 2 || Math.abs(m) <= 2 * se) return 'no difference found at this sample size';
  return m > 0 ? `${name} better than ${reference}` : `${name} worse than ${reference}`;
}

/** The report: the arms' calls and cost, each arm against the reference (the first arm), then the positions. */
export function compareText(
  results: readonly PositionResult[],
  armNames: readonly string[],
  options: { readonly samples: number; readonly horizon: number },
): string {
  const reference = armNames[0] ?? 'reference';
  const lines: string[] = [
    `${results.length} positions; each plan played on ${options.samples} copies for ${options.horizon} turns. Reference: ${reference}.`,
    '',
    '| Arm | Plans | Failed calls | Plans not accepted | Mean time | Cost | Cost a plan |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const [a, name] of armNames.entries()) {
    const rows = results.map((r) => r.arms[a]).filter((x) => x !== undefined);
    const plans = rows.filter((x) => x.answer.plan !== null);
    const cost = rows.reduce((n, x) => n + x.answer.costUsd, 0);
    lines.push(
      `| ${name} | ${plans.length} | ${rows.filter((x) => x.answer.failure !== null).length} | ${plans.filter((x) => x.outcome.accepted === false).length} | ${(mean(plans.map((x) => x.answer.ms)) / 1000).toFixed(1)} s | ${usd(cost)} | ${plans.length === 0 ? '-' : usd(cost / plans.length)} |`,
    );
  }
  lines.push(
    '',
    `Against ${reference}, position by position (win gap: wins within the horizon, a win 1 and a loss 0; score gap: the evaluator's score at the end; both are the arm minus ${reference}, mean and standard error over the positions):`,
    '',
    '| Arm | Same plan | Better | Worse | Unclear | Win gap | Score gap | Overall |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  );
  for (const [a, name] of armNames.entries()) {
    if (a === 0) continue;
    const rows = results.flatMap((r) => {
      const arm = r.arms[a];
      const ref = r.arms[0];
      return arm === undefined || ref === undefined ? [] : [against(arm, ref)];
    });
    const count = (v: Verdict) => rows.filter((x) => x.verdict === v).length;
    const win = rows.map((x) => x.resultGap);
    const score = rows.map((x) => x.scoreGap);
    const verdict =
      overall(win, name, reference) === 'no difference found at this sample size'
        ? overall(score, name, reference)
        : overall(win, name, reference);
    lines.push(
      `| ${name} | ${count('same plan')} | ${count('better')} | ${count('worse')} | ${count('unclear')} | ${signed(mean(win), 3)} ± ${standardError(win).toFixed(3)} | ${signed(mean(score), 1)} ± ${standardError(score).toFixed(1)} | ${verdict} |`,
    );
  }
  lines.push('', 'Positions:', '');
  for (const [i, r] of results.entries()) {
    const f = r.features;
    lines.push(
      `${i + 1}. ${r.label}: ${f.legal} legal plays (${f.spells} spells), ${f.attackers} possible attackers, ${f.permanents} permanents`,
    );
    for (const [a, name] of armNames.entries()) {
      const arm = r.arms[a];
      const ref = r.arms[0];
      if (arm === undefined || ref === undefined) continue;
      const what =
        arm.answer.failure !== null
          ? `no plan (${arm.answer.failure}); played as offline`
          : arm.answer.plan === null
            ? 'the HeuristicAgent plays the turn'
            : `${arm.outcome.accepted === false ? '[not accepted, played as offline] ' : ''}${rationaleOf(arm.answer.plan)}`;
      const versus =
        a === 0
          ? ''
          : (() => {
              const v = against(arm, ref);
              return v.verdict === 'same plan'
                ? ' [same plan]'
                : ` [${v.verdict}: win ${signed(v.resultGap, 2)}, score ${signed(v.scoreGap, 1)}]`;
            })();
      lines.push(`   - ${name}${versus}: ${what}`);
    }
  }
  return lines.join('\n');
}
