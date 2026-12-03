import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { DEFAULT_RULES, DEFAULT_SPELL_RULES, parseFaceText } from '../src/index';

test('try', () => {
  const lines = readFileSync('/tmp/claude-0/ds/lines.txt', 'utf8').split('\n').filter(Boolean);
  const out: string[] = [];
  for (const line of lines) {
    let res = '';
    for (const [types, spell] of [
      [['creature'], false],
      [['instant'], true],
    ] as const) {
      const p = parseFaceText(
        line,
        { name: 'SYNTHETIC X', legendary: false },
        0,
        DEFAULT_RULES,
        spell ? DEFAULT_SPELL_RULES : [],
        types as string[],
        [],
      );
      const f = p.unparsed[0];
      res = f
        ? `FAIL ${f.reason} rule=${f.closestRule} stopped="${f.stoppedAt.slice(0, 60)}" needs=${(f.needs ?? []).join(',')}`
        : 'OK';
      if (!f) break;
    }
    out.push(`${res} :: ${line}`);
  }
  writeFileSync('/tmp/claude-0/ds/try.out', out.join('\n'));
});
