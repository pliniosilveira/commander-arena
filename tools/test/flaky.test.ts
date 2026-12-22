import { describe, expect, test } from 'vitest';
import { type BrowserReport, MAX_RETRIES, passedOnRetry, retryPlan } from './browser-tests.ts';
import { flakyMarkdown, flakyVitest } from './flaky.ts';

type Status = 'passed' | 'failed' | 'timedOut';
const spec = (id: string, status: Status, annotations: string[] = []) => ({
  id,
  title: id,
  ok: status === 'passed',
  file: 'a.e2e.ts',
  line: 1,
  tests: [{ annotations: annotations.map((type) => ({ type })), results: [{ status }] }],
});
const report = (specs: ReturnType<typeof spec>[], errors: unknown[] = []): BrowserReport => ({
  config: { rootDir: '/web/e2e' },
  errors,
  // One test at the top of the file and the rest in a describe block.
  suites: [{ specs: specs.slice(0, 1), suites: [{ specs: specs.slice(1) }] }],
});
const ids = (specs: readonly { id: string }[]) => specs.map((s) => s.id);

describe('which browser tests are retried', () => {
  test('a test out of time and a test with a random seed are, and passing them passes the run', () => {
    const plan = retryPlan(
      report([
        spec('slow', 'timedOut'),
        spec('random', 'failed', ['random seed']),
        spec('fine', 'passed'),
      ]),
      false,
    );
    expect(ids(plan.retry)).toEqual(['slow', 'random']);
    expect(plan.canPass).toBe(true);
  });

  test('any other failure is not, and the run fails whatever the retry says', () => {
    const plan = retryPlan(report([spec('wrong', 'failed'), spec('slow', 'timedOut')]), false);
    expect(ids(plan.retry)).toEqual(['slow']);
    expect(plan.canPass).toBe(false);
  });

  test('every failure is, where all games have a random seed', () => {
    expect(retryPlan(report([spec('wrong', 'failed')]), true).canPass).toBe(true);
  });

  test('nothing is after an error outside the tests, or when too many failed', () => {
    const slow = Array.from({ length: MAX_RETRIES + 1 }, (_, i) => spec(`s${i}`, 'timedOut'));
    for (const r of [report([spec('slow', 'timedOut')], ['no server']), report(slow)]) {
      expect(retryPlan(r, false)).toEqual({ retry: [], canPass: false });
    }
  });

  test('a retried test that failed again, or did not run, has not passed', () => {
    const retried = [spec('a', 'timedOut'), spec('b', 'timedOut'), spec('c', 'timedOut')];
    const second = report([spec('a', 'passed'), spec('b', 'timedOut')]);
    expect(ids(passedOnRetry(retried, second))).toEqual(['a']);
  });
});

describe('the report', () => {
  test('a unit test that passed after a failure is flaky; one that failed is not', () => {
    const result = (fullName: string, status: string, failureMessages: string[]) => ({
      fullName,
      status,
      failureMessages,
    });
    const flaky = flakyVitest(
      {
        testResults: [
          {
            name: '/repo/a.test.ts',
            assertionResults: [
              result('fine', 'passed', []),
              result('wrong', 'failed', ['no']),
              result('slow', 'passed', ['Error: Test timed out in 5ms.']),
            ],
          },
        ],
      },
      '/repo',
    );
    expect(flaky).toEqual([{ test: 'a.test.ts > slow', failure: 'Error: Test timed out in 5ms.' }]);
  });

  test('it keeps the seed, drops the stack and cannot leave its code block', () => {
    const text = flakyMarkdown('unit', [
      { test: 't', failure: 'Property failed\n{ seed: 42 }\n~~~\n    at file.ts:1' },
    ]);
    expect(text).toContain('{ seed: 42 }');
    expect(text).not.toContain('at file.ts');
    expect(text.match(/~~~/g)).toHaveLength(2);
    expect(flakyMarkdown('unit', [])).toBe('');
  });
});
