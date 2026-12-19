// Kasmina, Enigmatic Mentor's static line (issue 1144): "Spells your opponents cast that target a creature or planeswalker you control cost {2} more to cast." The grammar reads it as the
// Kopala tax (`static.spells-cost-increase-targeting-kind`) with a target that is a creature or a planeswalker of the controller. Pins: CR 601.2f and 601.2c (the targets are chosen before
// the total cost is determined), CR 604.2, CR 109.4 (every opponent). The permanent with the line is SYNTHETIC; the rest of Kasmina is built elsewhere.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const MENTOR = parsed(
  'SYNTHETIC Tax Mentor',
  'Creature — Human Wizard',
  'Spells your opponents cast that target a creature or planeswalker you control cost {2} more to cast.',
  { manaCost: '{2}{U}', power: '2', toughness: '2', colors: ['U'] },
);
const WALKER = parsed(
  'SYNTHETIC Tax Walker',
  'Legendary Planeswalker — Jace',
  '+1: You gain 1 life.',
  {
    manaCost: '{2}{U}',
    loyalty: '5',
    colors: ['U'],
  },
);
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 6 }, () => 'Swamp');

function board(seats: 2 | 3, lands: number) {
  let b = scenario({ seats })
    .define(MENTOR)
    .define(WALKER)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(MENTOR.name)
    .battlefield(WALKER.name);
  for (let seat = 1; seat < seats; seat++) {
    b = b
      .seat(seat)
      .library(...LIBRARY)
      .hand(BOLT);
    if (lands > 0) b = b.battlefield('Mountain', { count: lands });
  }
  return b.at('precombatMain', { active: 1 }).build();
}

describe('Spells your opponents cast that target a creature or planeswalker you control cost {2} more', () => {
  test('Bolt at the planeswalker costs {2} more: {R} is not enough', () => {
    const g = board(2, 1);
    expect(() => g.act(1).cast(BOLT, { targets: [WALKER.name], pay: true })).toThrow();
  });

  test('Bolt at the creature costs {2} more too', () => {
    const g = board(2, 1);
    expect(() => g.act(1).cast(BOLT, { targets: [MENTOR.name], pay: true })).toThrow();
  });

  test('with {2} more the spell at the planeswalker is cast and paid in full', () => {
    const g = board(2, 3);
    g.act(1).cast(BOLT, { targets: [WALKER.name], pay: true });
    g.passAll();
    expect(g.object({ name: WALKER.name, zone: 'battlefield' }).counters.loyalty).toBe(2);
    expect(g.find({ name: 'Mountain', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(
      3,
    );
    g.expect.invariants();
  });

  test('a target of another kind (the player) costs no more: {R} is enough', () => {
    const g = board(2, 1);
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
  });

  test('every opponent is taxed, with three players', () => {
    const g = board(3, 1);
    expect(() => g.act(2).cast(BOLT, { targets: [WALKER.name], pay: true })).toThrow();
  });
});
