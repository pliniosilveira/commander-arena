import { test } from 'vitest';
import { read, type FaceType } from './parser-p5-helpers';
const cases: [string, FaceType][] = JSON.parse(process.env.CASES ?? '[]');
const out: string[] = [];
test('scratch', () => {
  for (const [t, ty] of cases) {
    const p = read(t, ty);
    out.push(JSON.stringify(t.slice(0, 70)), p.unparsed.length ? JSON.stringify(p.unparsed.map((u) => ({ r: u.reason, s: u.stoppedAt, c: u.closestRule, n: u.needs }))) : 'READ');
  }
  require('node:fs').writeFileSync('/tmp/claude-0/s/762481900781/scratchpad/out.txt', out.join('\n'));
});
