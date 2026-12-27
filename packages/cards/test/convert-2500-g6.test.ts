// The last cards of the top 2,500, group 6: mana, transform and miscellaneous. Each card is the real text of the golden corpus, played through applyAction.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

// Urza's Workshop: "Metalcraft — {T}: Add {C} for each Urza's land you control. Activate only if you control three or more artifacts."
// Pins: CR 205.3i (the Urza's land type), CR 602.5b (the restriction).
describe("Urza's Workshop", () => {
  const WORKSHOP = real("Urza's Workshop");
  const mine = real("Urza's Mine");
  const trinket = parsed('SYNTHETIC Trinket', 'Artifact', '');
  test("counts the Urza's lands of its controller, only with three artifacts", () => {
    const build = (artifacts: number) =>
      scenario()
        .define(WORKSHOP)
        .define(mine)
        .define(trinket)
        .seat(0)
        .library('Swamp', { count: 4 })
        .battlefield(WORKSHOP.name, mine.name, mine.name, 'Swamp')
        .battlefield(...Array.from({ length: artifacts }, () => trinket.name))
        .seat(1)
        .battlefield(mine.name)
        .library('Swamp', { count: 4 })
        .at('precombatMain', { active: 0 })
        .build();
    const short = build(2);
    short.act(0).try.tapForMana(WORKSHOP.name, { ability: 1 });
    short.expect.tapped(WORKSHOP.name, false);
    const g = build(3);
    g.act(0).tapForMana(WORKSHOP.name, { ability: 1 });
    g.expect.pool(0, { C: 3 });
    g.expect.invariants();
  });
});
