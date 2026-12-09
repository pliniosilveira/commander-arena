/**
 * The printed face of an object is read through `printedFaceOf` (`rules/layouts.ts`): a split spell cast fused (CR 702.102a) has the one combined face, not `faces[obj.face]`. This
 * test reads the sources of the engine and fails when a rule indexes the faces of a definition by the face of an object directly. A read that is meant says `not fused` on the same line.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const SRC = join(__dirname, '..', 'src');
const SKIP = new Set([join(SRC, 'rules', 'layouts.ts'), join(SRC, 'cards'), join(SRC, 'testing')]);

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (SKIP.has(path)) continue;
    if (statSync(path).isDirectory()) out.push(...sources(path));
    else if (name.endsWith('.ts')) out.push(path);
  }
  return out;
}

const DIRECT = /\bfaces\[\s*[A-Za-z_.]+\.face\s*\]/;

describe('fused reads', () => {
  test('no rule reads definition.faces[object.face] directly', () => {
    const offenders: string[] = [];
    for (const file of sources(SRC)) {
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (DIRECT.test(line) && !line.includes('not fused')) {
            offenders.push(`${file.slice(SRC.length + 1)}:${i + 1}: ${line.trim()}`);
          }
        });
    }
    expect(offenders).toEqual([]);
  });
});
