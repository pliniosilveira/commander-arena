// "This spell can't be copied." (Display of Power, Choreographed Sparks; CR 707.10, the exact subrule for
// "can't be copied" is unverified: the CR text is absent from this checkout). Cards are SYNTHETIC
// (src/cards/fixtures/synthetic-copies.ts).
import { describe, expect, test } from 'vitest';
import type { GameObject } from '../src/index';
import { scenario } from '../src/testing/index';

const TWIN = 'SYNTHETIC Twin Spell';
const UNCOPYABLE = 'SYNTHETIC Uncopyable Bolt';
const BOLT = 'SYNTHETIC Copy Bolt';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

function setup(spell: string) {
  const g = scenario()
    .seat(0)
    .life(20)
    .hand(spell, TWIN)
    .battlefield('Mountain')
    .battlefield('Island', { count: 2 })
    .library(...FILLER)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .build();
  g.act(0).cast(spell, { targets: [{ player: 1 }], pay: true });
  g.act(0).cast(TWIN, { targets: [{ name: spell, zone: 'stack' }], pay: true });
  return g;
}
const copies = (g: ReturnType<typeof setup>): GameObject[] =>
  g.state.stack
    .map((id) => g.state.objects[id])
    .filter((o): o is GameObject => o?.copyOf !== undefined);

describe("a spell that can't be copied", () => {
  test('a normal spell is copied (control)', () => {
    const g = setup(BOLT);
    g.pass();
    g.pass();
    // The question of new targets may be pending; either way a copy is on the stack.
    expect(copies(g).length).toBe(1);
  });

  test('no copy is put on the stack and the original still resolves', () => {
    const g = setup(UNCOPYABLE);
    g.pass();
    g.pass();
    expect(copies(g)).toEqual([]);
    g.pass();
    g.pass();
    g.expect.life(1, 18);
    g.expect.noEvent({ kind: 'spellCopied' });
  });
});
