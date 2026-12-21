// Twitching Doll (spidersssss deck, issue 1201), read by the grammar and run by the engine. "Create a 2/2 green Spider creature token with reach for each counter on ~": a
// counter of no kind is every counter the object has, each kind added together (CR 122.1 (Counters)). The Doll is sacrificed to pay for the ability, so the count reads it as it
// last existed on the battlefield (CR 608.2h (Resolving Spells and Abilities)). Pins: CR 605.1a and 605.3b (Mana Abilities: the first ability never uses the stack, so its counter is
// there at once), CR 602.5d (Activating Activated Abilities: "Activate only as a sorcery").
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const doll = parsed(
  'Twitching Doll',
  'Artifact Creature — Spider Toy',
  '{T}: Add one mana of any color. Put a nest counter on ~.\n{T}, Sacrifice ~: Create a 2/2 green Spider creature token with reach for each counter on ~. Activate only as a sorcery.',
  { manaCost: '{1}{G}', power: '2', toughness: '2', colors: ['G'] },
);

const build = (counters: Record<string, number>, seats = 2) => {
  const b = scenario({ seats })
    .define(doll)
    .seat(0)
    .battlefield(doll.name, Object.keys(counters).length > 0 ? { counters } : {})
    .battlefield('Forest')
    .library('Forest', 'Forest');
  for (let s = 1; s < seats; s += 1) b.seat(s).library('Island', 'Island');
  return b.at('precombatMain', { active: 0 }).build();
};

describe('Twitching Doll', () => {
  test('the abilities read as a mana ability with a counter and a sorcery-speed token maker', () => {
    expect(doll.faces[0]?.abilities[0]).toMatchObject({
      kind: 'mana',
      putCounter: { counter: 'nest', count: 1 },
    });
    expect(doll.faces[0]?.abilities[1]).toMatchObject({
      kind: 'activated',
      timing: 'sorcery',
      effect: { kind: 'createToken', count: { kind: 'countersOn', of: { kind: 'this' } } },
    });
    const maker = doll.faces[0]?.abilities[1];
    if (maker?.kind !== 'activated' || maker.effect.kind !== 'createToken') {
      throw new Error('expected the token maker');
    }
    // No kind of counter is named: every counter counts.
    expect(maker.effect.count).not.toHaveProperty('counter');
  });

  test('the mana ability adds its counter at once, with nothing on the stack', () => {
    const g = build({});
    g.act(0).tapForMana(doll.name, { color: 'G' });
    g.expect.counters(doll.name, { nest: 1 });
    g.expect.stack([]);
  });

  test('one token for each counter of every kind, read as the sacrificed Doll last was', () => {
    const g = build({ nest: 2, '+1/+1': 1 });
    g.act(0).activate(doll.name, { ability: 1, pay: true });
    g.expect.zone(doll.name, 'graveyard');
    g.passAll();
    g.expect.zone('Spider', 'battlefield', { count: 3, seat: 0 });
    g.expect.pt('Spider[0]', 2, 2);
    g.expect.invariants();
  });

  test('a Doll with no counter makes no token', () => {
    const g = build({});
    g.act(0).activate(doll.name, { ability: 1, pay: true });
    g.passAll();
    g.expect.noObject('Spider');
    g.expect.invariants();
  });

  test('only as a sorcery: not on the turn of another player (4 seats)', () => {
    const g = scenario({ seats: 4 })
      .define(doll)
      .seat(0)
      .battlefield(doll.name, { counters: { nest: 1 } })
      .library('Forest')
      .seat(1)
      .library('Island')
      .seat(2)
      .library('Island')
      .seat(3)
      .library('Island')
      .at('precombatMain', { active: 2 })
      .build();
    g.expect.illegal(0, { activate: doll.name, ability: 1 });
  });
});
