/**
 * A merged permanent is one object that more than one card or token represents (CR 730, `GameObject.merged`, `rules/mutate.ts`): `GameObject.card`, `token` and `face` name the top
 * component and everything else is derived (`rules/copiable.ts`). A rule that asks about "the cards of an object" goes through `cardsOf`, `commanderCardOf` or `isCommanderObject`
 * (`rules/melded.ts`), the way `test/meld-reads.test.ts` demands for melded permanents. This test reads the sources of the engine and fails when
 * - a file outside the ones that own the model reads `.merged` of an object, which would see the components in its own way; or
 * - a rule asks whether the card of an object is a commander (`isCommanderCardId(state, obj.card)`) in a file that is not known to ask it only of an object that is never a permanent
 *   (a card in a hand, a library or the command zone), which would forget a commander card under another one.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, test } from 'vitest';

const SRC = join(__dirname, '..', 'src');
const SKIP = new Set([join(SRC, 'cards'), join(SRC, 'testing')]);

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

/** The files that own the model of a merged permanent and may read its components. */
const OWNERS = new Set([
  'rules/melded.ts',
  'rules/copiable.ts',
  'rules/mutate.ts',
  'rules/times-mutated.ts',
  'rules/stack.ts',
  'rules/zones.ts',
  'rules/turn-face-down.ts',
  'invariants.ts',
  'view.ts',
  'state/types.ts',
  'ast/types.ts',
]);

/** A read of the components of an object: `obj.merged`, `old.merged`, `target.merged ?? ...` (a comment line is not looked at). */
const MERGED_READ = /\b[A-Za-z_]+\??\.merged\b/;

/** The commander flag asked of the card of an object: `isCommanderCardId(state, obj.card)`. */
const OBJECT_COMMANDER_READ = /isCommanderCardId\(\s*state\s*,\s*[A-Za-z_]+\.card\s*\)/;

/** Files that ask it of objects that are never permanents (a card in the command zone, a hand or a library, or a spell), and say so here. */
const NEVER_A_PERMANENT = new Set([
  'determinize.ts', // an object in a hidden zone
  'rules/derive-statics.ts', // an object in the command zone
  'rules/cast-once.ts', // a card being cast
  'rules/legality.ts', // a card in the command zone or about to be cast
  'rules/mutate.ts', // the spell
]);

const isComment = (line: string): boolean => /^\s*(\*|\/\/|\/\*)/.test(line);

describe('merged reads', () => {
  test('only the files that own the model read the components of an object', () => {
    const offenders: string[] = [];
    for (const file of sources(SRC)) {
      const name = relative(SRC, file);
      if (OWNERS.has(name)) continue;
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (!isComment(line) && MERGED_READ.test(line)) {
            offenders.push(`${name}:${i + 1}: ${line.trim()}`);
          }
        });
    }
    expect(offenders).toEqual([]);
  });

  test('the commander flag of the card of an object is asked only where the object is never a permanent', () => {
    const offenders: string[] = [];
    for (const file of sources(SRC)) {
      const name = relative(SRC, file);
      if (NEVER_A_PERMANENT.has(name) || OWNERS.has(name)) continue;
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (!isComment(line) && OBJECT_COMMANDER_READ.test(line)) {
            offenders.push(`${name}:${i + 1}: ${line.trim()}`);
          }
        });
    }
    expect(offenders).toEqual([]);
  });

  test('the checks do catch what they are about', () => {
    expect(MERGED_READ.test('const parts = obj.merged ?? [];')).toBe(true);
    expect(
      OBJECT_COMMANDER_READ.test('return obj !== undefined && isCommanderCardId(state, obj.card);'),
    ).toBe(true);
    expect(OBJECT_COMMANDER_READ.test('isCommanderCardId(state, part.card)')).toBe(true);
    expect(OBJECT_COMMANDER_READ.test('isCommanderCardId(state, card)')).toBe(false);
  });
});
