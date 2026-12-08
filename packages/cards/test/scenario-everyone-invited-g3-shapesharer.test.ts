// Everyone's Invited deck (issue 142), group G3: Shapesharer, read from the golden corpus through the grammar with no override and played with the scenario DSL (3 seats).
// Pins: CR 707.2 and 707.3 (the target Shapeshifter gets the copiable values of the creature as they are when the ability resolves; counters stay), CR 613.2a and 611.2a (a layer 1
// effect), CR 500.1 (it ends as the next turn of the controller of the ability begins, the turn it resolves in not counted), CR 702.73a (changeling: every creature type, so any
// creature is a Shapeshifter to target).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SHAPESHARER = real('Shapesharer');
const ANGEL = 'Serra Angel';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

describe('Shapesharer', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(SHAPESHARER)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SHAPESHARER.name, { counters: { '+1/+1': 1 } })
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ANGEL, SHAPESHARER.name)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('it becomes a copy of the creature, counters stay, until your next turn', () => {
    const g = build();
    const mine = `${SHAPESHARER.name}[0]`;
    g.expect.pt(mine, 2, 2);
    g.act(0).activate(mine, { targets: [mine, ANGEL], pay: true });
    g.passAll();
    g.expect.pt(mine, 5, 5);
    g.expect.derived(mine, { subtypes: ['Angel'], keywords: ['flying', 'vigilance'] });
    g.expect.counters(mine, { '+1/+1': 1 });
    // Still the Angel through the turns of the other players.
    g.advanceTo('precombatMain', { turn: 4 });
    g.expect.derived(mine, { subtypes: ['Angel'], keywords: ['flying', 'vigilance'] });
    g.advanceTo('precombatMain', { turn: 5 });
    g.expect.derived(mine, { subtypes: ['Angel'] });
    // Its controller's next turn begins: it is Shapesharer again.
    g.advanceTo('upkeep', { turn: 6 });
    g.expect.pt(mine, 2, 2);
    g.expect.derived(mine, { keywords: ['changeling'] });
  });

  test('a Shapeshifter of another player may be the target, and any creature is one (changeling)', () => {
    const g = build();
    const theirs = `${SHAPESHARER.name}[1]`;
    g.act(0).activate(`${SHAPESHARER.name}[0]`, { targets: [theirs, BEARS], pay: true });
    g.passAll();
    g.expect.pt(theirs, 2, 2);
    g.expect.derived(theirs, { subtypes: ['Bear'], keywords: [] });
    g.expect.pt(`${SHAPESHARER.name}[0]`, 2, 2);
    g.expect.derived(`${SHAPESHARER.name}[0]`, { keywords: ['changeling'] });
  });

  test('a creature that is no Shapeshifter is not a legal first target', () => {
    const g = build();
    expect(() =>
      g.act(0).activate(`${SHAPESHARER.name}[0]`, { targets: [BEARS, ANGEL], pay: true }),
    ).toThrow();
  });
});
