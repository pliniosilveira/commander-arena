// Loading a plan-compare --out file for the blind review (plan-review.ts) and the Claude judge (plan-judge.ts): the same file gives
// the same review, the same pairs in the same order, and the same id, so the judge's verdicts and a person's checks line up. A file
// written before plan-compare saved each position's summary gets its positions rebuilt from the arguments of its run.

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { PlanSummary } from '@commander-arena/ai';
import { spread, summaryOf } from './plan-compare-core.ts';
import { fileCandidates, selfPlayCandidates } from './plan-compare-positions.ts';
import { parseEvalFile, type ReviewData, reviewData } from './plan-review-data.ts';

/** The arguments of the plan-compare run, for a file that does not hold the positions' summaries. */
export interface RebuildArgs {
  readonly selfplay?: string | undefined;
  readonly file?: string | undefined;
  readonly positions?: string | undefined;
  readonly seed?: string | undefined;
}

const whole = (name: string, value: string | undefined, min: number): number => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) {
    throw new Error(`--${name} must be a whole number of at least ${min}`);
  }
  return n;
};

/** The review of the plan-compare --out file at `evalPath`; throws, saying what to do, when it cannot be built. */
export async function loadReview(
  evalPath: string,
  args: RebuildArgs,
  progress: (message: string) => void,
): Promise<ReviewData> {
  const text = await readFile(path.resolve(evalPath), 'utf8');
  const file = parseEvalFile(JSON.parse(text));
  let summaries: (PlanSummary | undefined)[] = [];
  if (file.positions.some((p) => p.summary === undefined)) {
    if (args.selfplay === undefined && args.file === undefined) {
      throw new Error(
        `${evalPath} does not hold the positions' boards (it is older than the review): give the arguments of its run, --selfplay <games> [--seed <n>] or --file <games.json.gz>, and --positions <n>`,
      );
    }
    const wanted = whole('positions', args.positions, 1);
    const candidates = await (args.file === undefined
      ? selfPlayCandidates(
          whole('selfplay', args.selfplay, 1),
          whole('seed', args.seed ?? '1', 0),
          progress,
        )
      : fileCandidates(args.file, progress));
    const positions = spread(candidates, wanted);
    if (positions.length !== file.positions.length) {
      throw new Error(
        `those arguments give ${positions.length} positions, the file has ${file.positions.length}: use the arguments of its run`,
      );
    }
    for (const [i, p] of positions.entries()) {
      const label = file.positions[i]?.label;
      if (p.label !== label) {
        throw new Error(
          `position ${i + 1} is "${p.label}", the file has "${label}": use the arguments of its run`,
        );
      }
    }
    summaries = positions.map(summaryOf);
  }
  const id = createHash('sha256').update(text).digest('hex').slice(0, 12);
  return reviewData(file, id, summaries);
}
