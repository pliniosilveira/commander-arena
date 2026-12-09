// Primeval Spawn through the grammar as a real card with no override, played through applyAction. Pins: CR 614.1a and 614.12 (the replacement effect of the object itself, applied as it
// would enter), CR 601.2h (the mana spent to cast it; a copy or a card put onto the battlefield was not cast), CR 603.6c (the leaves-the-battlefield trigger), CR 608.2g and 118.9 (any number
// of spells cast during the resolution without paying their mana costs), CR 202.3 (their mana values add up to no more than 10).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const CARDS = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = CARDS.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the fixture`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const SPAWN = real('Primeval Spawn');
const BEARS = 'Grizzly Bears'; // {1}{G}, mana value 2
const BOLT = 'Lightning Bolt'; // {R}, mana value 1
const SIX = parsed('SYNTHETIC Six Drop', 'Creature — Golem', '', {
  manaCost: '{6}',
  power: '3',
  toughness: '3',
});
const FIVE = parsed('SYNTHETIC Five Drop', 'Creature — Golem', '', {
  manaCost: '{5}',
  power: '2',
  toughness: '2',
});
const DOOM = parsed('SYNTHETIC Doom', 'Instant', 'Destroy target creature.', {
  manaCost: '{B}',
});
const REANIMATE = parsed(
  'SYNTHETIC Reanimate',
  'Sorcery',
  'Return target creature card from your graveyard to the battlefield.',
  { manaCost: '{B}' },
);
const FILLER = Array.from({ length: 20 }, () => 'Plains');
const TEN_LANDS = [
  'Plains',
  'Plains',
  'Plains',
  'Plains',
  'Plains',
  'Plains',
  'Island',
  'Swamp',
  'Mountain',
  'Forest',
] as const;

describe('Primeval Spawn is valid', () => {
  test('validateCard finds nothing, and the card reads as one replacement and two more abilities', () => {
    expect(validateCard(SPAWN)).toEqual([]);
    const kinds = SPAWN.faces[0]?.abilities.map((a) => a.kind);
    expect(kinds).toContain('replacement');
    expect(kinds).toContain('triggered');
  });
});

describe('the replacement effect (CR 614.1a, 614.12, 601.2h)', () => {
  test('cast with all of its ten mana: it enters the battlefield', () => {
    const g = scenario()
      .define(SPAWN)
      .seat(0)
      .library(...FILLER)
      .hand(SPAWN.name)
      .battlefield(...TEN_LANDS)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(SPAWN.name, { pay: true });
    g.passAll();
    g.expect.zone(SPAWN.name, 'battlefield', { seat: 0 });
    g.expect.noObject(SPAWN.name, { zone: 'exile' });
    g.expect.invariants();
  });

  test('put onto the battlefield by an effect, it was not cast: it is exiled instead and never enters', () => {
    const g = scenario()
      .define(SPAWN)
      .define(REANIMATE)
      .seat(0)
      .library(...FILLER)
      .hand(REANIMATE.name)
      .graveyard(SPAWN.name)
      .battlefield('Swamp')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(REANIMATE.name, {
      targets: [{ name: SPAWN.name, zone: 'graveyard', seat: 0 }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(SPAWN.name, 'exile', { seat: 0 });
    g.expect.noObject(SPAWN.name, { zone: 'battlefield' });
    // It never entered, so it never left: the leaves-the-battlefield ability did not trigger and nothing was exiled from the library.
    g.expect.librarySize(0, FILLER.length);
    g.expect.stack([]);
  });
});

describe('the leaves-the-battlefield ability (CR 603.6c, 608.2g, 118.9, 202.3)', () => {
  /** Seat 0 has the Spawn on the battlefield and Doom in hand; its library (top first) is the ten cards given, then filler. */
  const table = (top: readonly string[]) =>
    scenario()
      .define(SPAWN)
      .define(DOOM)
      .define(SIX)
      .define(FIVE)
      .seat(0)
      .library(...top, ...FILLER)
      .hand(DOOM.name)
      .battlefield(SPAWN.name, 'Swamp')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();

  const TOP = [
    SIX.name,
    FIVE.name,
    BEARS,
    BOLT,
    'Plains',
    'Plains',
    'Plains',
    'Plains',
    'Plains',
    'Plains',
  ];

  const kill = (g: ReturnType<typeof table>) => {
    g.act(0).cast(DOOM.name, {
      targets: [{ name: SPAWN.name, zone: 'battlefield', seat: 0 }],
      pay: true,
    });
    g.passAll();
  };

  test('the top ten cards are exiled; spells may be cast from among them while their total mana value is 10 or less', () => {
    const g = table(TOP);
    kill(g);
    g.expect.zone(SPAWN.name, 'graveyard', { seat: 0 });
    g.expect.librarySize(0, FILLER.length);
    g.expect.zone(SIX.name, 'exile', { seat: 0 });
    const first = g.state.pending;
    if (first?.kind !== 'chooseCards') throw new Error(`expected a choice, got ${first?.kind}`);
    // The lands are not spells; the four nonland cards are offered, with room for 10.
    expect(first.legal.slice().sort()).toEqual(
      [g.id(SIX.name), g.id(FIVE.name), g.id(BEARS), g.id(BOLT)].sort(),
    );
    g.act(0).chooseCards({ name: SIX.name, zone: 'exile', seat: 0 });
    // 4 is left: the five-drop no longer fits, the Bears and the Bolt do.
    const second = g.state.pending;
    if (second?.kind !== 'chooseCards') throw new Error(`expected a choice, got ${second?.kind}`);
    expect(second.legal.slice().sort()).toEqual([g.id(BEARS), g.id(BOLT)].sort());
    g.act(0).chooseCards({ name: BEARS, zone: 'exile', seat: 0 });
    // 2 is left: only the Bolt.
    const third = g.state.pending;
    if (third?.kind !== 'chooseCards') throw new Error(`expected a choice, got ${third?.kind}`);
    expect(third.legal).toEqual([g.id(BOLT)]);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(SIX.name, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(FIVE.name, 'exile', { seat: 0 });
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('the spells cost nothing to cast: the Swamp stays untapped', () => {
    const g = table(TOP);
    kill(g);
    g.act(0).chooseCards({ name: BEARS, zone: 'exile', seat: 0 });
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    // Doom cost the Swamp; nothing else was paid.
    g.expect.tapped('Swamp', true);
  });

  test('another Primeval Spawn cast this way has no mana spent on it: it is exiled instead of entering', () => {
    const g = table([
      SPAWN.name,
      BEARS,
      'Plains',
      'Plains',
      'Plains',
      'Plains',
      'Plains',
      'Plains',
      'Plains',
      'Plains',
    ]);
    kill(g);
    const first = g.state.pending;
    if (first?.kind !== 'chooseCards') throw new Error(`expected a choice, got ${first?.kind}`);
    // Its mana value is 10, the whole total: it can be cast, and then nothing else fits.
    g.act(0).chooseCards({ name: SPAWN.name, zone: 'exile', seat: 0 });
    g.passAll();
    g.expect.noObject(SPAWN.name, { zone: 'battlefield' });
    g.expect.zone(SPAWN.name, 'exile', { seat: 0, count: 1 });
    g.expect.zone(SPAWN.name, 'graveyard', { seat: 0, count: 1 });
    g.expect.stack([]);
  });

  test('declining everything casts nothing: the cards stay in exile', () => {
    const g = table(TOP);
    kill(g);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(SIX.name, 'exile', { seat: 0 });
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone('Plains', 'exile', { seat: 0, count: 6 });
  });
});
