// The Ruinous Powers deck (issue 163), group 1: Tzaangor Shaman, Dark Apostle, Sloppity Bilepiper, Magnus the Red, Blood for the Blood God! and Abaddon the Despoiler, read from the golden
// corpus through the grammar with no override and played with the scenario DSL, at tables of three seats. Pins: CR 603.7 (a delayed ability of the turn), CR 707.10 and 707.10c (a copy of a spell
// may choose new targets and is not cast), CR 702.85a (cascade given to the next spell), CR 601.2f and 118.7a (a reduction takes generic mana only), CR 111.1 (tokens), CR 700.4 (died).
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const SHAMAN = real('Tzaangor Shaman');
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

describe('Tzaangor Shaman', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(SHAMAN)
      .seat(0)
      .library(...LIBRARY)
      .hand('Lightning Bolt', 'Lightning Bolt')
      .battlefield(SHAMAN.name)
      .battlefield('Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('combat damage to a player copies the next instant spell cast this turn: a Bolt and its copy', () => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SHAMAN.name, { player: 1 });
    g.advanceTo('postcombatMain');
    // 40 - 3 combat damage.
    g.expect.life(1, 37);
    g.act(0).cast({ name: 'Lightning Bolt', nth: 0 }, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    // The copy was made as the Bolt was cast: its controller may choose new targets (CR 707.10c).
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 34);
    g.expect.life(2, 37);
  });

  test('the second Bolt is not copied: the delayed ability was used up by the first', () => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SHAMAN.name, { player: 1 });
    g.advanceTo('postcombatMain');
    g.act(0).cast({ name: 'Lightning Bolt', nth: 0 }, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.act(0).cast({ name: 'Lightning Bolt', nth: 0 }, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 31); // 40 - 3 (the Bolt) - 3 (its copy) - 3 (the second Bolt, not copied)
  });

  test('without combat damage nothing is copied', () => {
    const g = build();
    g.act(0).cast({ name: 'Lightning Bolt', nth: 0 }, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 37);
  });
});
