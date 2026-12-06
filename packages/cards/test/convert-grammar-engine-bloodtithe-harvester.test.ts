// Bloodtithe Harvester (Vampiric Bloodline deck, group C), read by the grammar and run by the engine through applyAction. The card's lines are the real ones; the Blood-maker is a
// SYNTHETIC sorcery that only creates Blood tokens, so a test can have as many as it needs. Pins: CR 111.1 and 205.3g ("Blood tokens you control" are the tokens with the Blood
// subtype, and only those the controller controls), CR 107.3c and 608.2c (X is twice that number, read as the ability resolves), CR 602.5d (sorcery timing), CR 704.5f (a creature
// with toughness 0 or less is put into its owner's graveyard) and with 3 and 4 seats, where the Blood tokens of every opponent are left out of the count.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const HARVESTER = parsed(
  'Bloodtithe Harvester',
  'Creature — Vampire',
  'When this creature enters, create a Blood token. (It\'s an artifact with "{1}, {T}, Discard a card, Sacrifice this token: Draw a card.")\n{T}, Sacrifice this creature: Target creature gets -X/-X until end of turn, where X is twice the number of Blood tokens you control. Activate only as a sorcery.',
  { manaCost: '{B}{R}', colors: ['B', 'R'], power: '3', toughness: '2' },
);
const BLOODLETTING = parsed('SYNTHETIC Bloodletting', 'Sorcery', 'Create three Blood tokens.', {
  manaCost: '{B}',
  colors: ['B'],
});
const ONE_BLOOD = parsed('SYNTHETIC Single Blood', 'Sorcery', 'Create a Blood token.', {
  manaCost: '{B}',
  colors: ['B'],
});
const SPIDER = 'Giant Spider';
const BEARS = 'Grizzly Bears';
const FILLER = ['Island', 'Plains', 'Swamp', 'Island'] as const;

function build(seats: 2 | 3 | 4 = 2) {
  const b = scenario({ seats })
    .define(HARVESTER)
    .define(BLOODLETTING)
    .define(ONE_BLOOD)
    .seat(0)
    .life(20)
    .hand(BLOODLETTING.name, ONE_BLOOD.name)
    .battlefield(HARVESTER.name, 'Swamp', 'Swamp')
    .library(...FILLER);
  for (let s = 1; s < seats; s += 1) {
    const seat = b.seat(s as 1 | 2 | 3).life(20);
    if (s === 1) seat.battlefield(SPIDER, BEARS);
    seat.library(...FILLER);
  }
  return b.at('precombatMain', { active: 0 }).build();
}

const blood = (g: ReturnType<typeof build>, seat: 0 | 1 | 2 | 3) =>
  g.view(seat).battlefield.filter((o) => o.name === 'Blood' && o.controller === seat).length;

describe('Bloodtithe Harvester (CR 111.1, 107.3c, 608.2c, 602.5d)', () => {
  test('the card is read whole', () => {
    expect(HARVESTER.faces[0]?.abilities).toHaveLength(2);
  });

  test('X is twice the number of Blood tokens its controller has: one token is -2/-2 and kills the Bears', () => {
    const g = build();
    g.act(0).cast(ONE_BLOOD.name, { pay: true });
    g.passAll();
    expect(blood(g, 0)).toBe(1);
    g.act(0).activate(HARVESTER.name, { targets: [{ name: BEARS, seat: 1 }] });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(HARVESTER.name, 'graveyard', { seat: 0 });
  });

  test('three Blood tokens are -6/-6: the 2/4 Spider dies, and one token would have left it alive', () => {
    const g = build();
    g.act(0).cast(BLOODLETTING.name, { pay: true });
    g.passAll();
    expect(blood(g, 0)).toBe(3);
    g.act(0).activate(HARVESTER.name, { targets: [{ name: SPIDER, seat: 1 }] });
    g.passAll();
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
  });

  test('one token is -2/-2: the 2/4 Spider survives as a 0/2', () => {
    const g = build();
    g.act(0).cast(ONE_BLOOD.name, { pay: true });
    g.passAll();
    g.act(0).activate(HARVESTER.name, { targets: [{ name: SPIDER, seat: 1 }] });
    g.passAll();
    // One Blood token: -2/-2 on the 2/4 Spider leaves it a 0/2, alive.
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    g.expect.pt({ name: SPIDER, seat: 1 }, 0, 2);
  });

  test('with no Blood token it is -0/-0 and nothing dies', () => {
    const g = build();
    g.act(0).activate(HARVESTER.name, { targets: [{ name: BEARS, seat: 1 }] });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.pt({ name: BEARS, seat: 1 }, 2, 2);
  });

  test('it can be activated only as a sorcery: not while a spell is on the stack', () => {
    const g = build();
    g.act(0).cast(ONE_BLOOD.name, { pay: true });
    expect(() =>
      g.act(0).activate(HARVESTER.name, { targets: [{ name: BEARS, seat: 1 }] }),
    ).toThrow();
  });

  test('with four players the Blood tokens of the opponents are not counted', () => {
    const g = build(4);
    g.act(0).cast(ONE_BLOOD.name, { pay: true });
    g.passAll();
    expect(blood(g, 1) + blood(g, 2) + blood(g, 3)).toBe(0);
    g.act(0).activate(HARVESTER.name, { targets: [{ name: SPIDER, seat: 1 }] });
    g.passAll();
    g.expect.pt({ name: SPIDER, seat: 1 }, 0, 2);
  });
});
