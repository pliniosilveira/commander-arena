// Ghired's Belligerence: "~ deals X damage divided as you choose among any number of target creatures. Whenever a creature dealt damage this way dies this turn, populate." The real
// Oracle line through the grammar only. Pins CR 120.3 (damage dealt by the spell), CR 615.6 (prevented damage is not dealt), CR 603.7c and 700.4 (a delayed ability about each creature
// damaged, for any way it dies), CR 701.36 (populate: no creature token, nothing happens), CR 601.2d (the division is announced as the spell is cast), CR 514.2 (it ends with the turn).
// Written for 3 seats: the targets are creatures of two opponents, and the abilities are the caster's.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BELLIGERENCE = parsed(
  "Ghired's Belligerence",
  'Sorcery',
  '~ deals X damage divided as you choose among any number of target creatures. Whenever a creature dealt damage this way dies this turn, populate.',
  { manaCost: '{X}{R}{R}' },
);
const MUSTER = parsed(
  'Synthetic Soldier Muster',
  'Sorcery',
  'Create a 1/1 white Soldier creature token.',
  { manaCost: '{W}' },
);
const WALL = parsed(
  'Synthetic Fogged Wall',
  'Creature — Wall',
  'Prevent all damage that would be dealt to ~.',
  { manaCost: '{1}', power: '0', toughness: '4' },
);

function board() {
  return scenario({ seats: 3 })
    .define(BELLIGERENCE)
    .define(MUSTER)
    .define(WALL)
    .seat(0)
    .hand(MUSTER.name, BELLIGERENCE.name, 'Murder')
    .battlefield(
      'Plains',
      'Mountain',
      'Mountain',
      'Mountain',
      'Mountain',
      'Swamp',
      'Swamp',
      'Swamp',
      'Swamp',
      'Swamp',
      'Swamp',
    )
    .seat(1)
    .battlefield('Grizzly Bears', { label: 'bears' })
    .seat(2)
    .battlefield('Serra Angel', { label: 'angel' })
    .battlefield(WALL.name, { label: 'wall' })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

const soldiers = (g: ReturnType<typeof board>) =>
  g.state.battlefield.filter(
    (id) => g.state.objects[id]?.token?.characteristics.name === 'Soldier',
  );

describe("Ghired's Belligerence", () => {
  test('two creatures dealt damage, both die: populate twice, copying the creature token', () => {
    const g = board();
    g.act(0).cast(MUSTER.name, { pay: true });
    g.passAll();
    expect(soldiers(g)).toHaveLength(1);
    // X = 5: 2 to the Bears (dies), 3 to the Angel (survives, 4 toughness).
    g.act(0).cast(BELLIGERENCE.name, {
      x: 5,
      targets: ['bears', 'angel'],
      divide: [2, 3],
      pay: true,
    });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    expect(soldiers(g)).toHaveLength(2); // the Bears died of the damage
    g.act(0).cast('Murder', { targets: ['angel'], pay: true });
    g.passAll();
    g.expect.zone('Serra Angel', 'graveyard', { seat: 2 });
    // It died of another cause, later in the turn: populate again, now with two creature tokens to choose from.
    g.expect.pending('choosePermanent', 0);
    const [first] = soldiers(g);
    if (first === undefined) throw new Error('no Soldier');
    g.act(0).choosePermanents(first);
    expect(soldiers(g)).toHaveLength(3);
    g.expect.invariants();
  });

  test('a prevented share is not damage dealt this way: that creature dying does not populate (CR 615.6)', () => {
    const g = board();
    g.act(0).cast(MUSTER.name, { pay: true });
    g.passAll();
    g.act(0).cast(BELLIGERENCE.name, {
      x: 2,
      targets: ['wall', 'bears'],
      divide: [1, 1],
      pay: true,
    });
    g.passAll();
    g.expect.damage('wall', 0);
    g.expect.damage('bears', 1);
    g.act(0).cast('Murder', { targets: ['wall'], pay: true });
    g.passAll();
    g.expect.zone(WALL.name, 'graveyard', { seat: 2 });
    expect(soldiers(g)).toHaveLength(1);
    g.expect.invariants();
  });

  test('a creature that was not dealt damage does not populate when it dies', () => {
    const g = board();
    g.act(0).cast(MUSTER.name, { pay: true });
    g.passAll();
    g.act(0).cast(BELLIGERENCE.name, { x: 1, targets: ['bears'], divide: [1], pay: true });
    g.passAll();
    g.act(0).cast('Murder', { targets: ['angel'], pay: true });
    g.passAll();
    g.expect.zone('Serra Angel', 'graveyard', { seat: 2 });
    expect(soldiers(g)).toHaveLength(1);
    g.expect.invariants();
  });

  test('with no creature token to copy, populate does nothing (CR 701.36b)', () => {
    const g = board();
    g.act(0).cast(BELLIGERENCE.name, { x: 2, targets: ['bears'], divide: [2], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    expect(soldiers(g)).toHaveLength(0);
    g.expect.invariants();
  });

  test('the abilities end with the turn (CR 514.2)', () => {
    const g = board();
    g.act(0).cast(MUSTER.name, { pay: true });
    g.passAll();
    g.act(0).cast(BELLIGERENCE.name, { x: 2, targets: ['angel'], divide: [2], pay: true });
    g.passAll();
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.delayedTriggers).toHaveLength(0);
  });
});
