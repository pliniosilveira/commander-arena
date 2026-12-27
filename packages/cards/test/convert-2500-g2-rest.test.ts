// Rest in Peace: its REAL Oracle text through the grammar with no override, played through applyAction. Every card and token that would go to any graveyard is exiled (CR 614.1a).
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const PEACE = real('Rest in Peace');
const BEAR = creature('Bear', '');
const DIES = creature('Diesy', 'When ~ dies, you gain 5 life.');
const BOLT = spell('Bolt', 'This spell deals 3 damage to any target.');
const BREAK = spell('Break', 'Destroy target enchantment.');
const CARDS = [PEACE, BEAR, DIES, BOLT, BREAK];

describe('Rest in Peace', () => {
  test('entering exiles every graveyard', () => {
    const g = table(CARDS, (b) =>
      b
        .seat(0)
        .hand(PEACE.name)
        .battlefield('Plains', 'Plains')
        .graveyard(BEAR.name)
        .seat(1)
        .graveyard(BOLT.name)
        .seat(2)
        .graveyard(BEAR.name),
    );
    g.act(0).cast(PEACE.name, { pay: true });
    settle(g);
    for (const s of g.state.seats) expect(s.graveyard).toEqual([]);
    expect(zoneNames(g, g.state.exile).sort()).toEqual([BEAR.name, BEAR.name, BOLT.name].sort());
  });

  test('an opponent creature and the spell itself are exiled, and nothing dies', () => {
    const g = table(CARDS, (b) =>
      b.seat(0).battlefield(PEACE.name).hand(BOLT.name).seat(2).battlefield(DIES.name),
    );
    g.act(0).cast(BOLT.name, { targets: [DIES.name], pay: true });
    settle(g);
    for (const s of g.state.seats) expect(s.graveyard).toEqual([]);
    expect(zoneNames(g, g.state.exile).sort()).toEqual([BOLT.name, DIES.name].sort());
    expect(g.state.seats[2]?.life).toBe(40);
  });

  test('the spell that destroys it goes to a graveyard again', () => {
    const g = table(CARDS, (b) => b.seat(0).battlefield(PEACE.name).hand(BREAK.name));
    g.act(0).cast(BREAK.name, { targets: [PEACE.name], pay: true });
    settle(g);
    expect(zoneNames(g, g.state.exile)).toEqual([PEACE.name]);
    expect(zoneNames(g, g.state.seats[0]?.graveyard ?? [])).toEqual([BREAK.name]);
  });
});
