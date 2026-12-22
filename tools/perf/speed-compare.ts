// The rules of the speed check (`speed-check.ts`): when a version is slower than another, and how that is told.

import type { Times } from './speed-probe.ts';

/** How much slower an operation may be: 1.3 is 30%. */
export const LIMIT = 1.3;
/** Differences below this many milliseconds over all the games are noise, whatever their ratio. */
export const FLOOR_MS = 20;

export interface Comparison {
  readonly operation: string;
  readonly before: number;
  readonly after: number;
  readonly slower: boolean;
}

const median = (xs: readonly number[]): number =>
  [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

/**
 * Compares the rounds of two versions, operation by operation. The versions take turns on one machine; a version is slower only when its
 * median is over the limit and each of its rounds is slower than every round of the other, so one bad moment of the machine is not enough.
 */
export function compare(before: readonly Times[], after: readonly Times[]): Comparison[] {
  return Object.keys(after[0] ?? {}).map((operation) => {
    const old = before.map((t) => t[operation] ?? 0);
    const now = after.map((t) => t[operation] ?? 0);
    const [a, b] = [median(old), median(now)];
    return {
      operation,
      before: a,
      after: b,
      slower: b > a * LIMIT && b - a > FLOOR_MS && Math.min(...now) > Math.max(...old),
    };
  });
}

export const changeOf = ({ before, after }: Comparison): string => {
  const percent = Math.round((after / before - 1) * 100);
  return percent >= 0 ? `${percent}% slower` : `${-percent}% faster`;
};

/** One table: the times of the two versions over the same moves. */
export function table(title: string, rows: readonly Comparison[]): string {
  return [
    `### ${title}`,
    '',
    '| Operation | Before | Now | Change |',
    '| --- | --- | --- | --- |',
    ...rows.map((r) => {
      const change = r.slower ? `**${changeOf(r)}: over the limit**` : changeOf(r);
      return `| ${r.operation} | ${r.before.toFixed(0)} ms | ${r.after.toFixed(0)} ms | ${change} |`;
    }),
    '',
  ].join('\n');
}
