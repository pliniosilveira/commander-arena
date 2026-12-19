// Yuriko deck (issue 1120): Gingerbrute, "Haste / {1}: This creature can't be blocked this turn except by creatures with haste. / {2}, {T}, Sacrifice this creature: You gain 3
// life.", the real card read through the grammar with no override. Pins: CR 509.1b (restrictions on blocking are checked as blockers are declared), 702.10 (Haste), 611.2a (the
// effect of a resolved ability lasts as long as it says). Ruling (2019-10-04): activating the ability after it has become blocked by a creature without haste does not unblock it.
// Three seats: the attacked player is seat 2.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const FILLER = Array.from({ length: 14 }, () => 'Island');

describe('Gingerbrute', () => {
  const GINGERBRUTE = real('Gingerbrute');

  const game = () =>
    scenario({ seats: 3 })
      .define(GINGERBRUTE)
      .seat(0)
      .battlefield(GINGERBRUTE.name, 'Plains', 'Plains', 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .battlefield('Grizzly Bears', 'Raging Goblin')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const attack = (g: ReturnType<typeof game>) => {
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: GINGERBRUTE.name, target: { player: 2 } }]);
    g.passAll();
  };

  test('after {1}, only a creature with haste can block it this turn', () => {
    const g = game();
    g.act(0).activate(GINGERBRUTE.name, { ability: 1, pay: true });
    g.passAll();
    attack(g);
    const bears = g
      .act(2)
      .try.declareBlockers([{ blocker: 'Grizzly Bears', attacker: GINGERBRUTE.name }]);
    expect(bears.ok).toBe(false);
    const goblin = g
      .act(2)
      .try.declareBlockers([{ blocker: 'Raging Goblin', attacker: GINGERBRUTE.name }]);
    expect(goblin.ok).toBe(true);
    g.expect.invariants();
  });

  test('without the activation any creature can block it', () => {
    const g = game();
    attack(g);
    const bears = g
      .act(2)
      .try.declareBlockers([{ blocker: 'Grizzly Bears', attacker: GINGERBRUTE.name }]);
    expect(bears.ok).toBe(true);
  });

  test('the restriction ends with the turn: on its controller’s next turn a creature without haste can block it again', () => {
    const g = game();
    g.act(0).activate(GINGERBRUTE.name, { ability: 1, pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 6 });
    expect(g.state.turn.activeSeat).toBe(0);
    attack(g);
    const bears = g
      .act(2)
      .try.declareBlockers([{ blocker: 'Grizzly Bears', attacker: GINGERBRUTE.name }]);
    expect(bears.ok).toBe(true);
  });

  test('activated after it was blocked by a creature without haste, it stays blocked (ruling 2019-10-04)', () => {
    const g = game();
    attack(g);
    g.act(2).declareBlockers([{ blocker: 'Grizzly Bears', attacker: GINGERBRUTE.name }]);
    g.act(0).activate(GINGERBRUTE.name, { ability: 1, pay: true });
    g.passAll();
    expect(
      g.state.combat?.attackers.find((a) => a.object === g.id(GINGERBRUTE.name))?.blocked,
    ).toBe(true);
    g.advanceTo('endOfCombat');
    g.expect.life(2, 40);
  });
});
