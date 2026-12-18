/**
 * The flipped status (CR 110.5, 710) is read through `isFlipped` (`rules/flip.ts`), the way face-down is read through `isFaceDown` and pairing through `rules/pairing.ts`: the field
 * `GameObject.flipped` is true on a permanent that was flipped and nothing else says whether it is still a permanent (CR 110.5d, 400.7). This test reads the sources of the engine and
 * fails when a file other than the ones that own the status reads the field of an object. The scenario DSL (`testing/`) writes it; the coin flip of CR 705 has a field of its own name
 * (`scope.flipped` of the AST validator, `ctx.flipped` of the parser) that lives in `ast/`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, test } from 'vitest';

const SRC = join(__dirname, '..', 'src');
const SKIP = new Set([join(SRC, 'ast'), join(SRC, 'cards'), join(SRC, 'testing')]);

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

/** The files that own the status: the module that reads it, and the state types and the invariants that describe it. */
const OWNERS = new Set(['rules/flip.ts', 'invariants.ts', 'state/types.ts']);

/** A read of the field: `obj.flipped`, `old.flipped === true`, `target?.flipped` (a comment line is not looked at). */
const FLIPPED_READ = /[\w\])]\??\.flipped\b/;

const isComment = (line: string): boolean => /^\s*(\*|\/\/|\/\*)/.test(line);

describe('flipped reads', () => {
  test('only the module of the status reads the field of an object', () => {
    const offenders: string[] = [];
    for (const file of sources(SRC)) {
      const name = relative(SRC, file);
      if (OWNERS.has(name)) continue;
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (!isComment(line) && FLIPPED_READ.test(line)) {
            offenders.push(`${name}:${i + 1}: ${line.trim()}`);
          }
        });
    }
    expect(offenders).toEqual([]);
  });

  test('the check does catch what it is about', () => {
    expect(FLIPPED_READ.test('if (obj.flipped === true) return;')).toBe(true);
    expect(FLIPPED_READ.test('const f = state.objects[id]?.flipped;')).toBe(true);
    expect(FLIPPED_READ.test('const flipped = isFlipped(obj);')).toBe(false);
  });
});
