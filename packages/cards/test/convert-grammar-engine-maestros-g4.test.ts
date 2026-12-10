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
    g.act(0)
      .cast(waste.name)
      .kicker(true)
      .targets([{ player: 1 }])
      .pay();
    g.passAll();
    g.expect.zone('Lightning Bolt', 'exile', { seat: 1 });
    g.expect.zone('Giant Spider', 'exile', { seat: 1 });
    g.expect.zone('Rogue', 'battlefield', { seat: 0, count: 2 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

const cormela = real('Cormela, Glamour Thief');

describe('Cormela, Glamour Thief', () => {
  const build = () =>
    scenario()
      .define(cormela)
      .seat(0)
      .library(...LIB)
      .hand('Lightning Bolt', 'Grizzly Bears')
      .battlefield(cormela.name, { label: 'cormela' })
      .battlefield('Island', { label: 'island' })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();

  test('{1}, {T}: adds {U}{B}{R}, spendable on an instant (CR 106.6)', () => {
    const g = build();
    g.act(0).tapForMana('island').tapForMana('cormela');
    g.expect.pool(0, { U: 1, B: 1, R: 1 });
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.invariants();
  });

  test('the mana cannot be spent on a creature spell', () => {
    const g = build();
    g.act(0).tapForMana('island').tapForMana('cormela');
    // Grizzly Bears needs {1}{G}: the restricted U, B and R cannot pay for a creature spell.
    expect(() => g.act(0).cast('Grizzly Bears', { pay: true })).toThrow();
  });
});

const soprano = real('Spellbinding Soprano');

describe('Spellbinding Soprano', () => {
  const build = () =>
    scenario()
      .define(soprano)
      .seat(0)
      .library(...LIB)
      .hand('Divination', 'Grizzly Bears')
      .battlefield(soprano.name)
      .battlefield('Island', { count: 2 })
      .battlefield('Forest', { count: 1 })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();

  test('after it attacks, instant and sorcery spells cost {1} less this turn, not creature spells (CR 601.2f)', () => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(soprano.name);
    g.passAll();
    g.advanceTo('postcombatMain');
    // Divination costs {2}{U}: {1}{U} with the reduction, which two Islands pay.
    g.act(0).cast('Divination', { pay: true });
    g.passAll();
    g.expect.zone('Divination', 'graveyard', { seat: 0 });
    // The creature spell Grizzly Bears ({1}{G}) is not reduced, and the Forest alone cannot pay it.
    expect(() => g.act(0).cast('Grizzly Bears', { pay: true })).toThrow();
    g.expect.invariants();
  });

  test('without the attack the sorcery costs its full {2}{U}', () => {
    const g = build();
    expect(() => g.act(0).cast('Divination', { pay: true })).not.toThrow();
    g.expect.invariants();
  });

  test('the reduction ends with the turn', () => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(soprano.name);
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('precombatMain');
    expect(g.state.continuousEffects.some((e) => e.change.kind === 'spellsCostLess')).toBe(false);
  });
});

const concierge = real('Sinister Concierge');

describe('Sinister Concierge', () => {
  const build = () =>
    scenario()
      .define(concierge)
      .seat(0)
      .library(...LIB)
      .hand('Lightning Bolt')
      .battlefield(concierge.name)
      .battlefield('Mountain')
      .seat(1)
      .library(...LIB)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0 })
      .build();

  test('dies: exiles itself and the target creature with three time counters and suspend (CR 702.62a)', () => {
    const g = build();
    g.act(0).cast('Lightning Bolt', { targets: [{ name: concierge.name, seat: 0 }], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ name: BEARS, seat: 1 });
    g.passAll();
    g.act(0).accept();
    g.expect.zone(concierge.name, 'exile', { seat: 0 });
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.counters({ name: concierge.name, seat: 0 }, { time: 3 });
    g.expect.counters({ name: BEARS, seat: 1 }, { time: 3 });
    g.expect.invariants();
  });

  test('declining the offer exiles nothing', () => {
    const g = build();
    g.act(0).cast('Lightning Bolt', { targets: [{ name: concierge.name, seat: 0 }], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ name: BEARS, seat: 1 });
    g.passAll();
    g.act(0).decline();
    g.expect.zone(concierge.name, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });
});
