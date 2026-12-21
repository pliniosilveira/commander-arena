// CR 502.3 (Untap Step), 611.2a: "~ doesn't untap during your next untap step" (Cloudcrest Lake, Rootwater Depths and the other Horizon lands).
// SYNTHETIC card carrying a real Oracle line. Played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LAKE = parsed(
  'SYNTHETIC Sleepy Lake',
  'Land',
  "{T}: Add {W} or {U}. ~ doesn't untap during your next untap step.",
);
const FILLER = Array.from({ length: 12 }, () => 'Plains');

function game() {
  return scenario({ seats: 2 })
    .define(LAKE)
    .seat(0)
    .library(...FILLER)
    .battlefield(LAKE.name)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
}

describe('"~ doesn\'t untap during your next untap step" (CR 502.3)', () => {
  test('the land stays tapped through its controller’s next untap step, then untaps in the one after', () => {
    const g = game();
    g.act(0).tapForMana(LAKE.name, { color: 'W' });
    g.expect.tapped(LAKE.name, true);
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped(LAKE.name, true);
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped(LAKE.name, false);
    g.expect.invariants();
  });

  test('the engine refuses the same restriction on another object in a mana ability', () => {
    expect(validateCard(LAKE)).toEqual([]);
    const text = JSON.stringify(LAKE);
    expect(text).toContain('"objects":{"kind":"this"}');
    const other = JSON.parse(
      text.replace('"objects":{"kind":"this"}', '"objects":{"kind":"target","id":0}'),
    );
    expect(
      validateCard(other)
        .map((i) => i.message)
        .join('|'),
    ).toContain('may only restrict its own permanent');
  });
});
