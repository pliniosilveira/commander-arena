// Võx, Child of the Collective (issue 80, We Are The Borg): "When Võx enters and at the beginning of your first main phase, the next artifact creature spell and the next Spacecraft spell
// you cast this turn have undaunted." The text of the card read through the grammar only (the name written as `~`), played in 3 and 4 seat games: undaunted takes {1} off for each
// opponent still in the game (CR 702.125a, 702.125b) as the cost is determined (CR 601.2f); each grant is used up by the first spell of its own kind (CR 611.2a); the two kinds are
// independent. Stand-ins for the spells are SYNTHETIC.
import { getLegalActions } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const VOX = parsed(
  'SYNTHETIC Vox',
  'Legendary Artifact Creature — Borg',
  'When ~ enters and at the beginning of your first main phase, the next artifact creature spell and the next Spacecraft spell you cast this turn have undaunted. (They cost {1} less to cast for each opponent.)',
  { manaCost: '{4}{U}', power: '3', toughness: '3' },
);
const VOX_TWIN = parsed(
  'SYNTHETIC Vox Twin',
  'Legendary Artifact Creature — Borg',
  'When ~ enters and at the beginning of your first main phase, the next artifact creature spell and the next Spacecraft spell you cast this turn have undaunted.',
  { manaCost: '{4}{U}', power: '3', toughness: '3' },
);
const GOLEM = parsed('SYNTHETIC Golem', 'Artifact Creature — Golem', '', {
  manaCost: '{4}',
  power: '2',
  toughness: '2',
});
const SHIP = parsed('SYNTHETIC Ship', 'Artifact — Spacecraft', '', { manaCost: '{5}' });
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{4}',
  power: '2',
  toughness: '2',
});
const FILLER = Array.from({ length: 30 }, () => 'Island');

type Game = ReturnType<ReturnType<typeof scenario>['build']>;

function build(
  seats: 2 | 3 | 4,
  configure: (b: ReturnType<typeof scenario>) => void,
  mana: string,
) {
  const b = scenario({ seats })
    .define(VOX)
    .define(GOLEM)
    .define(SHIP)
    .define(BEAR)
    .seat(0)
    .library(...FILLER);
  configure(b);
  b.pool(mana);
  for (let s = 1; s < seats; s += 1) b.seat(s as 1 | 2 | 3).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

const castable = (g: Game, name: string): boolean => {
  const card = g.find({ name, zone: 'hand', seat: 0 })[0];
  return getLegalActions(g.state, 0).some(
    (a) => a.kind === 'castSpell' && a.object === card?.id && a.alternative === undefined,
  );
};

describe('Võx, Child of the Collective (the next artifact creature spell and the next Spacecraft spell have undaunted)', () => {
  test('is read by the grammar: one triggered ability for each of its two events', () => {
    expect(VOX.faces[0]?.abilities.filter((a) => a.kind === 'triggered')).toHaveLength(2);
  });

  test('3 seats, cast it: the enters trigger takes {2} off the next artifact creature spell, not off a spell of another kind', () => {
    // Vox {4}{U} paid with five of seven mana; two are left: Golem {4} less {2} costs {2}, Ship {5} less {2} still needs {3}... and Bear has no grant.
    const g = build(3, (b) => b.hand(VOX.name, GOLEM.name, SHIP.name, BEAR.name), 'UUUUURR');
    g.act(0).cast(VOX.name, { pay: true });
    g.passAll();
    expect(castable(g, GOLEM.name)).toBe(true);
    expect(castable(g, BEAR.name)).toBe(false);
    g.expect.invariants();
  });

  test('3 seats: the Spacecraft grant is not used up by the artifact creature spell cast first', () => {
    // 11 mana: Vox 5, Golem 4 less 2 = 2, leaves 4: the Ship {5} needs its own grant ({3}).
    const g = build(3, (b) => b.hand(VOX.name, GOLEM.name, SHIP.name), 'UUUUUUUUUUU');
    g.act(0).cast(VOX.name, { pay: true });
    g.passAll();
    g.act(0).cast(GOLEM.name, { pay: true });
    g.passAll();
    expect(castable(g, SHIP.name)).toBe(true);
  });

  test('3 seats: the artifact creature grant is not used up by the Spacecraft spell cast first, and each grant is used once', () => {
    // 13 mana: Vox 5, Ship 5 less 2 = 3, leaves 5: the Golem needs {2}; a second Golem finds no grant left ({4}).
    const g = build(3, (b) => b.hand(VOX.name, SHIP.name, GOLEM.name, GOLEM.name), 'UUUUUUUUUUUUU');
    g.act(0).cast(VOX.name, { pay: true });
    g.passAll();
    g.act(0).cast(SHIP.name, { pay: true });
    g.passAll();
    g.act(0).cast({ name: GOLEM.name, nth: 0 }, { pay: true });
    g.passAll();
    // 13 - 5 - 3 - 2 = 3 left: the second Golem costs the full {4}.
    expect(castable(g, GOLEM.name)).toBe(false);
    g.expect.invariants();
  });

  test('3 seats: a creature spell that is not an artifact leaves the artifact creature grant for a later spell', () => {
    // 11 mana: Vox 5, Bear {4} at full price, leaves 2: the Golem costs {2} with the grant.
    const g = build(3, (b) => b.hand(VOX.name, BEAR.name, GOLEM.name), 'UUUUUUUUUUU');
    g.act(0).cast(VOX.name, { pay: true });
    g.passAll();
    g.act(0).cast(BEAR.name, { pay: true });
    g.passAll();
    expect(castable(g, GOLEM.name)).toBe(true);
  });

  test('4 seats: undaunted takes {3} off, one for each of the three opponents', () => {
    // One mana left after Vox: Golem {4} less {3} is {1}.
    const g = build(4, (b) => b.hand(VOX.name, GOLEM.name), 'UUUUUU');
    g.act(0).cast(VOX.name, { pay: true });
    g.passAll();
    expect(castable(g, GOLEM.name)).toBe(true);
  });

  test('2 seats: one opponent, {1} off: the Golem costs {3}', () => {
    const g = build(2, (b) => b.hand(VOX.name, GOLEM.name), 'UUUUUUU');
    g.act(0).cast(VOX.name, { pay: true });
    g.passAll();
    // Two mana left: {4} less {1} is {3}.
    expect(castable(g, GOLEM.name)).toBe(false);
  });

  test('3 seats: it also triggers at the beginning of the first main phase of the turn and gives the grants then', () => {
    const g = scenario({ seats: 3 })
      .define(VOX)
      .define(GOLEM)
      .seat(0)
      .library(...FILLER)
      .battlefield(VOX.name)
      .battlefield('Island', { count: 2 })
      .hand(GOLEM.name)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.advanceTo('precombatMain');
    g.passAll();
    expect(castable(g, GOLEM.name)).toBe(true);
  });

  test('3 seats: two grants of the same kind (two triggers) both apply to the next spell of that kind: {4} off', () => {
    const g = scenario({ seats: 3 })
      .define(VOX)
      .define(VOX_TWIN)
      .define(GOLEM)
      .define(SHIP)
      .seat(0)
      .library(...FILLER)
      .battlefield(VOX.name)
      .battlefield(VOX_TWIN.name)
      .battlefield('Island')
      .hand(GOLEM.name, SHIP.name)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.advanceTo('precombatMain');
    // Two triggers of its controller at once: they are ordered (CR 603.3b).
    g.act(0).orderTriggers(VOX.name, VOX_TWIN.name);
    g.passAll();
    // One Island: Ship {5} less {4} is {1} (one grant alone would leave {3}); Golem {4} less {4} is free.
    expect(castable(g, SHIP.name)).toBe(true);
    expect(castable(g, GOLEM.name)).toBe(true);
  });
});
