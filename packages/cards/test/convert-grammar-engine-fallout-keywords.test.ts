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

const AUTUMN = parsed(
  'Colonel Autumn',
  'Legendary Creature — Human Soldier',
  'Lifelink\nExploit (When this creature enters, you may sacrifice a creature.)\nOther legendary creatures you control have exploit.\nWhenever a creature you control exploits a creature, put a +1/+1 counter on each creature you control.',
  { manaCost: '{1}{W}{B}', colors: ['W', 'B'], power: '2', toughness: '3' },
);
const LEGEND = parsed('SYNTHETIC Fallout Legend', 'Legendary Creature — Human', 'Vigilance', {
  manaCost: '{W}',
  colors: ['W'],
  power: '1',
  toughness: '1',
});

const PLAIN = parsed('SYNTHETIC Fallout Plain', 'Creature — Human', 'Vigilance', {
  manaCost: '{W}',
  colors: ['W'],
  power: '1',
  toughness: '1',
});

describe('Colonel Autumn: exploit given to other legendary creatures, and a counter on each creature when one of yours exploits', () => {
  test('is valid', () => {
    expect(validateCard(AUTUMN)).toEqual([]);
  });

  const play = (hand: string, ...battlefield: string[]) =>
    scenario({ seats: 3 })
      .define(AUTUMN)
      .define(LEGEND)
      .define(PLAIN)
      .seat(0)
      .hand(hand)
      .battlefield(...battlefield, 'Plains', 'Swamp', 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
  const counters = (g: ReturnType<typeof play>, name: string) =>
    g.find({ name, zone: 'battlefield', seat: 0 })[0]?.counters['+1/+1'] ?? 0;

  test('another legendary creature has exploit: it may sacrifice a creature as it enters, and each creature of the controller gets a counter', () => {
    const g = play(LEGEND.name, AUTUMN.name, BEARS);
    g.act(0).cast(LEGEND.name, { pay: true });
    g.passAll(); // the spell resolves; the granted exploit triggers
    g.passAll();
    g.act(0).accept();
    g.act(0).choosePermanents(BEARS);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.passAll(); // Colonel Autumn's trigger
    expect(counters(g, AUTUMN.name)).toBe(1);
    expect(counters(g, LEGEND.name)).toBe(1);
    g.expect.invariants();
  });

  test('declining the sacrifice exploits nothing: no counters', () => {
    const g = play(LEGEND.name, AUTUMN.name, BEARS);
    g.act(0).cast(LEGEND.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(counters(g, AUTUMN.name)).toBe(0);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('a nonlegendary creature is given no exploit', () => {
    const g = play(PLAIN.name, AUTUMN.name, BEARS);
    g.act(0).cast(PLAIN.name, { pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.pending('priority', 0);
  });

  test("Colonel Autumn's own exploit counts: the counter goes on her too", () => {
    const g = play(AUTUMN.name, BEARS);
    g.act(0).cast(AUTUMN.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).accept();
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    expect(counters(g, AUTUMN.name)).toBe(1);
  });
});
