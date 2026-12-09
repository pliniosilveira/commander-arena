// Legends' Legacy deck (issue 165), group G3: the real cards of the golden corpus read through the grammar with no override and played with the scenario DSL.
// Kothophed, Soul Hoarder (CR 700.4, 603.10a, 108.3, 121.1, 119.3), Neheb, Dreadhorde Champion, Ashling the Pilgrim and Odric, Lunarch Marshal are added below, one describe each.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 14 }, () => 'Island');
const body = (name: string, power: string, toughness: string, text = '') =>
  parsed(name, 'Creature — Bear', text, { manaCost: '{1}', power, toughness });

describe('Kothophed, Soul Hoarder', () => {
  const KOTHOPHED = real('Kothophed, Soul Hoarder');
  const BEAR = body('SYNTHETIC Koth Bear', '2', '2');
  const SWEEP = parsed(
    'SYNTHETIC Koth Sweep',
    'Sorcery',
    'Destroy all creatures.',
    { manaCost: '{2}{B}', colors: ['B'] },
  );
  const KILL = parsed('SYNTHETIC Koth Kill', 'Instant', 'Destroy target creature.', {
    manaCost: '{1}{B}',
    colors: ['B'],
  });

  const build = (seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(KOTHOPHED)
      .define(BEAR)
      .define(SWEEP)
      .define(KILL)
      .seat(0)
      .library(...FILLER)
      .hand(SWEEP.name, KILL.name)
      .battlefield(KOTHOPHED.name, BEAR.name, 'Swamp', 'Swamp', 'Swamp');
    b.seat(1).library(...FILLER).battlefield(BEAR.name, BEAR.name);
    if (seats === 3) b.seat(2).library(...FILLER).battlefield(BEAR.name);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('an opponent’s permanent put into a graveyard from the battlefield: draw a card and lose 1 life', () => {
    const g = build();
    g.act(0).cast(KILL.name, { targets: [`${BEAR.name}[1]`], pay: true });
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.life(0, 39);
    g.expect.invariants();
  });

  test('the controller’s own permanent does not trigger it (CR 108.3: it is owned by the controller)', () => {
    const g = build();
    g.act(0).cast(KILL.name, { targets: [`${BEAR.name}[0]`], pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.life(0, 40);
  });

  test('every such permanent triggers once, Kothophed itself dying at the same time (CR 603.10a), at three seats', () => {
    const g = build(3);
    g.act(0).cast(SWEEP.name, { pay: true });
    g.passAll();
    // Three creatures of the opponents died with it: three cards, three life.
    g.expect.zone(KOTHOPHED.name, 'graveyard');
    g.expect.handSize(0, 4);
    g.expect.life(0, 37);
    g.expect.invariants();
  });
});
