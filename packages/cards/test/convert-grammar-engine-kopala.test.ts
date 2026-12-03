// Kopala, Warden of Waves: the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar with no override and is played through applyAction. Pins: CR 601.2f (increases
// come first and the total cost is determined after the targets are chosen, CR 601.2c, 602.2b), CR 118.8 (an additional cost: it is paid, not optional), CR 604.2 (a static ability of a
// permanent), CR 109.1 and 109.4 (the Merfolk "you control" are the ones of the controller of Kopala, "your opponents" every other player), CR 113.3b.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const KOPALA = real('Kopala, Warden of Waves');
const MERFOLK = parsed('SYNTHETIC Plain Merfolk', 'Creature — Merfolk Wizard', '', {
  manaCost: '{1}{U}',
  power: '2',
  toughness: '2',
  colors: ['U'],
});
const PINGER = parsed(
  'SYNTHETIC Test Pinger',
  'Creature — Human Wizard',
  '{T}: ~ deals 1 damage to any target.',
  { manaCost: '{2}', power: '1', toughness: '1' },
);
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 6 }, () => 'Swamp');

/** Seat 0 has Kopala and a Merfolk; seat 1 (and seat 2 with `seats` 3) has a Pinger and a Bolt, `lands` Mountains for each opponent, and a Merfolk of its own. */
function board(options: { seats?: 2 | 3; lands: number; withKopala?: boolean }): ScenarioGame {
  let b = scenario({ seats: options.seats ?? 2 })
    .define(KOPALA)
    .define(MERFOLK)
    .define(PINGER)
    .seat(0)
    .library(...LIBRARY);
  if (options.withKopala !== false) b = b.battlefield(KOPALA.name);
  b = b.battlefield(MERFOLK.name);
  for (let seat = 1; seat < (options.seats ?? 2); seat++) {
    b = b
      .seat(seat)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield(PINGER.name);
    if (options.lands > 0) b = b.battlefield('Mountain', { count: options.lands });
  }
  return b.at('precombatMain', { active: 1 }).build();
}

describe('Spells your opponents cast that target a Merfolk you control cost {2} more to cast', () => {
  test('Bolt at a Merfolk of the controller costs {2} more: {R} is not enough', () => {
    const g = board({ lands: 1 });
    expect(() => g.act(1).cast(BOLT, { targets: [MERFOLK.name], pay: true })).toThrow();
  });

  test('with {2} more mana the spell is cast and the whole cost is paid', () => {
    const g = board({ lands: 3 });
    g.act(1).cast(BOLT, { targets: [MERFOLK.name], pay: true });
    g.passAll();
    g.expect.zone(MERFOLK.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
    expect(g.find({ name: 'Mountain', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(
      3,
    );
  });

  test('a target of another kind costs no more: {R} is enough for the player', () => {
    const g = board({ lands: 1 });
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
  });

  test('without Kopala the Merfolk is an ordinary target', () => {
    const g = board({ lands: 1, withKopala: false });
    g.act(1).cast(BOLT, { targets: [MERFOLK.name], pay: true });
    g.passAll();
    g.expect.zone(MERFOLK.name, 'graveyard', { seat: 0 });
  });

  test('a Merfolk of the opponent is not taxed by Kopala of another player', () => {
    const g = scenario()
      .define(KOPALA)
      .define(MERFOLK)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(KOPALA.name)
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield(MERFOLK.name)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BOLT, { targets: [MERFOLK.name], pay: true });
    g.passAll();
    g.expect.zone(MERFOLK.name, 'graveyard', { seat: 1 });
  });

  test('every opponent is taxed, with three players', () => {
    const g = board({ seats: 3, lands: 1 });
    expect(() => g.act(1).cast(BOLT, { targets: [MERFOLK.name], pay: true })).toThrow();
    g.expect.invariants();
  });
});

describe('Abilities your opponents activate that target a Merfolk you control cost {2} more to activate', () => {
  const pings = (g: ScenarioGame, target: string | { player: number }) =>
    g.act(1).activate(PINGER.name, { targets: [target], pay: true });

  test('the ability that targets the Merfolk costs {2} more: with no mana it cannot be activated', () => {
    const g = board({ lands: 0 });
    expect(() => pings(g, MERFOLK.name)).toThrow();
  });

  test('with {2} the ability is activated and the {2} is paid', () => {
    const g = board({ lands: 2 });
    pings(g, MERFOLK.name);
    g.passAll();
    expect(g.object({ name: MERFOLK.name, zone: 'battlefield' }).damage).toBe(1);
    expect(g.find({ name: 'Mountain', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(
      2,
    );
    g.expect.invariants();
  });

  test('a target that is not the Merfolk costs nothing more', () => {
    const g = board({ lands: 0 });
    pings(g, { player: 0 });
    g.passAll();
    g.expect.life(0, 39);
  });

  test('the controller of Kopala is not taxed for the ability of its own', () => {
    const g = scenario()
      .define(KOPALA)
      .define(MERFOLK)
      .define(PINGER)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(KOPALA.name)
      .battlefield(MERFOLK.name)
      .battlefield(PINGER.name)
      .at('precombatMain', { active: 0 })
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.act(0).activate(PINGER.name, { targets: [MERFOLK.name], pay: true });
  });

  test('every opponent is taxed, with three players', () => {
    const g = board({ seats: 3, lands: 1 });
    expect(() => pings(g, MERFOLK.name)).toThrow();
  });
});
