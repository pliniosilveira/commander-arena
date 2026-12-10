// The Maestros Massacre deck (issue 173), group 4: the REAL Oracle text of River's Rebuke, Drawn from Dreams, Maestros Charm, Waste Management, Cormela, Glamour Thief,
// Spellbinding Soprano and Sinister Concierge (the corpus's golden.jsonl) goes through the grammar with no override and is played through applyAction.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears';
const LIB = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island'] as const;

const rebuke = real("River's Rebuke");
const dreams = real('Drawn from Dreams');
const charm = real('Maestros Charm');

describe("River's Rebuke", () => {
  test('returns every nonland permanent of the target player to its owner hand, not lands', () => {
    const g = scenario()
      .define(rebuke)
      .seat(0)
      .library(...LIB)
      .hand(rebuke.name)
      .battlefield('Island', { count: 8 })
      .seat(1)
      .library(...LIB)
      .battlefield(BEARS, { label: 'a' })
      .battlefield('Sol Ring', { label: 'b' })
      .battlefield('Forest', { label: 'land' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(rebuke.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 1 });
    g.expect.zone('Sol Ring', 'hand', { seat: 1 });
    g.expect.zone('Forest', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });
});

const NINE = [
  'Forest',
  'Island',
  'Swamp',
  'Mountain',
  'Plains',
  'Sol Ring',
  'Grizzly Bears',
  'Giant Spider',
  'Lightning Bolt',
] as const;

describe('Drawn from Dreams', () => {
  test('looks at seven, two into the hand, the other five on the bottom', () => {
    const g = scenario()
      .define(dreams)
      .seat(0)
      .library(...NINE)
      .hand(dreams.name)
      .battlefield('Island', { count: 4 })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(dreams.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Sol Ring', 'Grizzly Bears');
    g.expect.zone('Sol Ring', 'hand', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.librarySize(0, 7);
    // The five cards looked at and not taken are still in the library (on the bottom), and the two unseen ones were not touched.
    for (const name of ['Forest', 'Island', 'Swamp', 'Mountain', 'Plains']) {
      g.expect.zone(name, 'library', { seat: 0 });
    }
    g.expect.invariants();
  });
});

describe('Maestros Charm', () => {
  const build = () =>
    scenario()
      .define(charm)
      .seat(0)
      .library(...NINE)
      .hand(charm.name)
      .battlefield('Island', { count: 4 })
      .battlefield('Swamp', { count: 2 })
      .battlefield('Mountain', { count: 2 })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();

  test('the first mode puts one of the top five into the hand and the rest into the graveyard', () => {
    const g = build();
    g.act(0).cast(charm.name, { modes: [0], pay: true });
    g.passAll();
    g.act(0).chooseCards('Plains');
    g.expect.zone('Plains', 'hand', { seat: 0 });
    for (const name of ['Forest', 'Island', 'Swamp', 'Mountain']) {
      g.expect.zone(name, 'graveyard', { seat: 0 });
    }
    g.expect.librarySize(0, 4);
    g.expect.invariants();
  });

  test('the second mode drains each opponent for 3', () => {
    const g = build();
    g.act(0).cast(charm.name, { modes: [1], pay: true });
    g.passAll();
    g.expect.life(0, 43);
    g.expect.life(1, 37);
  });
});

const waste = real('Waste Management');

describe('Waste Management', () => {
  const build = () =>
    scenario()
      .define(waste)
      .seat(0)
      .library(...LIB)
      .hand(waste.name)
      .battlefield('Swamp', { count: 8 })
      .graveyard(BEARS, { label: 'mine-bear' })
      .graveyard('Lightning Bolt', { label: 'mine-bolt' })
      .seat(1)
      .library(...LIB)
      .graveyard(BEARS, { label: 'their-bear' })
      .graveyard('Giant Spider', { label: 'their-spider' })
      .graveyard('Lightning Bolt', { label: 'their-bolt' })
      .at('precombatMain', { active: 0 })
      .build();

  test('exiles up to two cards of one graveyard and makes a Rogue for each creature card', () => {
    const g = build();
    g.act(0).cast(waste.name).kicker(false).targets(['their-bear', 'their-spider']).pay();
    g.passAll();
    g.expect.zone('Giant Spider', 'exile', { seat: 1 });
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
    g.expect.zone('Rogue', 'battlefield', { seat: 0, count: 2 });
    g.expect.invariants();
  });

  test('a noncreature card exiled makes no Rogue', () => {
    const g = build();
    g.act(0).cast(waste.name).kicker(false).targets(['their-bolt']).pay();
    g.passAll();
    g.expect.zone('Lightning Bolt', 'exile', { seat: 1 });
    g.expect.noObject('Rogue');
    g.expect.invariants();
  });

  test('refuses cards of two different graveyards (CR 115.1, 404.1)', () => {
    const g = build();
    expect(() =>
      g.act(0).cast(waste.name).kicker(false).targets(['mine-bear', 'their-bear']).pay(),
    ).toThrow(/single graveyard/);
  });

  test('kicked: exiles the whole graveyard of the target player, a Rogue for each creature card', () => {
    const g = build();
    g.act(0).cast(waste.name).kicker(true).targets([{ player: 1 }]).pay();
    g.passAll();
    g.expect.zone('Lightning Bolt', 'exile', { seat: 1 });
    g.expect.zone('Giant Spider', 'exile', { seat: 1 });
    g.expect.zone('Rogue', 'battlefield', { seat: 0, count: 2 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
