// What a card costs to cast now, in the planner's summary (issue 773: a commander shown at its printed cost was
// planned twice although commander tax made it cost more). Offline, the scenario DSL.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { summarize } from '../src/plan-summary';

const ISAMARU = 'Isamaru, Hound of Konda';

describe('the cost to cast now', () => {
  test('a commander cast twice before shows its printed cost and its cost with the tax', () => {
    const g = scenario()
      .seat(0)
      .commander(ISAMARU, { casts: 2 })
      .battlefield('Plains')
      .library('Plains', { count: 5 })
      .seat(1)
      .library('Plains', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
    const view = g.view(0);
    const s = summarize(view, view.pending);
    const isamaru = s.commandZone.find((o) => o.name === ISAMARU);
    expect(isamaru?.cost).toBe('W');
    // CR 903.8 (commander tax): {2} more for each earlier cast from the command zone.
    expect(isamaru?.castNow).toBe('4W');
  });

  test('a card that costs what it says has no second cost', () => {
    const g = scenario()
      .seat(0)
      .hand('Grizzly Bears')
      .library('Forest', { count: 5 })
      .seat(1)
      .library('Forest', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
    const view = g.view(0);
    const bears = summarize(view, view.pending).yourHand.find((o) => o.name === 'Grizzly Bears');
    expect(bears?.cost).toBe('1G');
    expect(bears).not.toHaveProperty('castNow');
  });
});

describe('the mana the seat can make now', () => {
  test('one entry for each untapped source, none for a tapped one', () => {
    const g = scenario()
      .seat(0)
      .battlefield('Plains', 'Forest')
      .battlefield('Forest', { tapped: true })
      .library('Plains', { count: 5 })
      .seat(1)
      .library('Plains', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
    const view = g.view(0);
    expect([...summarize(view, view.pending).manaNow].sort()).toEqual(['G', 'W']);
  });
});

describe("a spell that can't be countered", () => {
  test('is marked on the stack, so a planner does not aim a counter at it (CR 101.2)', () => {
    const g = scenario()
      .seat(0)
      .hand('Grizzly Bears')
      .battlefield('Forest', 'Forest', 'SYNTHETIC Rhythm of the Wild')
      .library('Forest', { count: 5 })
      .seat(1)
      .library('Forest', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('Grizzly Bears', { pay: true });
    const view = g.view(1);
    expect(summarize(view, view.pending).stack[0]?.cantBeCountered).toBe(true);
  });
});
