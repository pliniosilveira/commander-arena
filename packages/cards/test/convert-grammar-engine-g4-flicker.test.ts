// Phelia, Exuberant Shepherd: the real card of the golden corpus, imported through the grammar and played through applyAction (CR 508.1, 603.7, 603.7c, 110.2a, 400.7).
// Rulings (Scryfall): the card returns even if Phelia is gone; a token does not come back; the counter is put only if it entered under your control.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { realCard } from './g4-helpers';

const PHELIA = realCard('Phelia, Exuberant Shepherd');
const FILLER = Array.from({ length: 30 }, () => 'Island');

const attack = (mine: boolean) => {
  const g = scenario({ seats: 3 })
    .define(PHELIA)
    .seat(0)
    .library(...FILLER)
    .battlefield(PHELIA.name, 'Grizzly Bears')
    .seat(1)
    .library(...FILLER)
    .battlefield('Grizzly Bears')
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: PHELIA.name, target: { player: 1 } }]);
  g.act(0).chooseTargets(mine ? 'Grizzly Bears[0]' : 'Grizzly Bears[1]');
  g.passAll();
  return g;
};

describe('Phelia, Exuberant Shepherd', () => {
  test.each([
    ['your creature comes back under your control: a counter on Phelia', true, 3],
    ["an opponent's creature comes back under theirs: no counter", false, 2],
  ])('%s', (_, mine, power) => {
    const g = attack(mine);
    expect(g.state.exile).toHaveLength(1);
    g.advanceTo('end', { attack: false });
    g.passAll();
    expect(g.state.exile).toHaveLength(0);
    g.expect.pt(PHELIA.name, power, power);
    g.expect.invariants();
  });
});
