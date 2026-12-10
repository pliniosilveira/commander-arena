// Fallout deck keywords (group "keywords"): the REAL Oracle text of Elder Arthur Maxson, Colonel Autumn, Aradesh, the Founder, Ruthless Radrat and Thrill-Kill Disciple goes
// through the grammar as a card with no override, is defined in an engine scenario and played through applyAction. Pins: CR 702.149a-b (Training), CR 702.110a-b (Exploit),
// CR 702.154 (Enlist), CR 702.157a (Squad), CR 613.1f (granting abilities).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears'; // 2/2
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const ARTHUR = parsed(
  'Elder Arthur Maxson',
  'Legendary Creature — Human Knight',
  'Creature tokens you control have training. (Whenever a creature token you control attacks with another creature with greater power, put a +1/+1 counter on that token.)\nBlind Betrayal — Sacrifice another creature: ~ gains indestructible until end of turn.',
  { manaCost: '{1}{W}{B}', colors: ['W', 'B'], power: '4', toughness: '2' },
);
const MAKER = parsed(
  'SYNTHETIC Fallout Token Maker',
  'Creature — Human',
  'When ~ enters, create a 1/1 white Soldier creature token with haste.',
  { manaCost: '{W}', colors: ['W'], power: '1', toughness: '1' },
);

describe('Elder Arthur Maxson: "Creature tokens you control have training."', () => {
  test('is valid', () => {
    expect(validateCard(ARTHUR)).toEqual([]);
  });

  const play = (attackers: readonly string[]) => {
    const g = scenario()
      .define(ARTHUR)
      .define(MAKER)
      .seat(0)
      .hand(MAKER.name)
      .battlefield(ARTHUR.name, BEARS, 'Llanowar Elves', 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(MAKER.name, { pay: true });
    g.passAll();
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(attackers.map((name) => ({ name, zone: 'battlefield' as const })));
    return g;
  };
  const tokenCounters = (g: ReturnType<typeof play>) =>
    g.find({ name: 'Soldier', zone: 'battlefield', seat: 0 })[0]?.counters['+1/+1'] ?? 0;

  test('a token attacking with a creature of greater power gets a +1/+1 counter (CR 702.149a)', () => {
    const g = play(['Soldier', BEARS]);
    g.passAll();
    expect(tokenCounters(g)).toBe(1);
  });

  test('a token attacking alone, or with a creature of no greater power, gets none', () => {
    const alone = play(['Soldier']);
    alone.passAll();
    expect(tokenCounters(alone)).toBe(0);
    const g = play(['Soldier', 'Llanowar Elves']);
    g.passAll();
    expect(tokenCounters(g)).toBe(0);
  });

  test('a nontoken creature gets no training from it', () => {
    const g = play([BEARS, ARTHUR.name]);
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })[0]?.counters['+1/+1'] ?? 0).toBe(
      0,
    );
  });
});
