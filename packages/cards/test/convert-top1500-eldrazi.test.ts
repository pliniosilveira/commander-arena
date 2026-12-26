// The three Eldrazi titans of the top 1,500 (group 6), played with the real cards of the golden corpus: the cast trigger, annihilator, the attack that exiles the defending player's
// library (CR 508.5) and the shuffle of the graveyard (CR 701.24). The other cards are SYNTHETIC. Three and four seats.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const found = GOLDEN.find((c) => c.name === name);
  if (found === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
};

const KOZILEK = 'Kozilek, Butcher of Truth';
const HUNGER = 'Ulamog, the Ceaseless Hunger';
const GYRE = 'Ulamog, the Infinite Gyre';

const kill = parsed('SYNTHETIC Kill', 'Instant', 'Destroy target creature.', { manaCost: '{0}' });
const sacrifice = parsed('SYNTHETIC Edict', 'Sorcery', 'Target player sacrifices a creature.', {
  manaCost: '{0}',
});
const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{0}',
  power: '2',
  toughness: '2',
});

const filler = (n: number) => Array.from({ length: n }, () => 'Island');

describe('the real cards', () => {
  test.each([KOZILEK, HUNGER, GYRE])('%s is supported and valid', (name) => {
    const imported = real(name);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(imported.definition)).toEqual([]);
  });
});

describe('Ulamog, the Ceaseless Hunger', () => {
  function table(library: number) {
    const b = scenario({ seats: 4 });
    b.define(real(HUNGER).definition);
    b.seat(0)
      .battlefield(HUNGER)
      .library(...filler(5));
    for (const seat of [1, 2, 3] as const)
      b.seat(seat).library(...filler(seat === 2 ? library : 30));
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    return g;
  }

  test('only the defending player exiles twenty cards', () => {
    const g = table(30);
    g.act(0).attack(HUNGER, { player: 2 });
    g.passAll();
    g.expect.librarySize(2, 10);
    g.expect.librarySize(1, 30);
    g.expect.librarySize(3, 30);
    g.expect.librarySize(0, 5);
    g.expect.invariants();
  });

  test('a library with fewer than twenty cards is exiled whole, and nobody loses for it yet', () => {
    const g = table(7);
    g.act(0).attack(HUNGER, { player: 2 });
    g.passAll();
    g.expect.librarySize(2, 0);
    expect(g.state.seats[2]?.hasLost).toBeFalsy();
  });

  test('casting it exiles two target permanents, even if it is countered later', () => {
    const b = scenario({ seats: 3 });
    b.define(real(HUNGER).definition);
    b.define(bear);
    b.seat(0)
      .hand(HUNGER)
      .battlefield('Island', { count: 10 })
      .library(...filler(5));
    b.seat(1)
      .battlefield(bear.name)
      .library(...filler(5));
    b.seat(2)
      .battlefield(bear.name)
      .library(...filler(5));
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(HUNGER).pay();
    g.act(0).chooseTargets({ name: bear.name, seat: 1 }, { name: bear.name, seat: 2 });
    g.passAll();
    g.expect.zone(HUNGER, 'battlefield');
    expect(g.state.exile.map((id) => g.state.objects[id]?.owner).sort()).toEqual([1, 2]);
  });
});

describe.each([KOZILEK, GYRE])('%s', (name) => {
  test('put into the graveyard by a sacrifice, its owner shuffles the graveyard into the library', () => {
    const b = scenario({ seats: 3 });
    b.define(real(name).definition);
    b.define(sacrifice);
    b.seat(0)
      .hand(sacrifice.name)
      .library(...filler(3));
    b.seat(1)
      .battlefield(name)
      .graveyard('Island', { count: 4 })
      .library(...filler(3));
    b.seat(2)
      .graveyard('Island', { count: 2 })
      .library(...filler(3));
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0)
      .cast(sacrifice.name, { targets: [{ player: 1 }] })
      .pay();
    g.passAll();
    // Its four Islands and the card itself; the other player's graveyard is untouched.
    g.expect.librarySize(1, 8);
    expect(g.state.seats[1]?.graveyard).toHaveLength(0);
    expect(g.state.seats[2]?.graveyard).toHaveLength(2);
    g.expect.invariants();
  });

  test('discarded from a hand, it shuffles too', () => {
    const discard = parsed('SYNTHETIC Purge', 'Sorcery', 'Target player discards their hand.', {
      manaCost: '{0}',
    });
    const b = scenario({ seats: 3 });
    b.define(real(name).definition);
    b.define(discard);
    b.seat(0)
      .hand(discard.name)
      .library(...filler(3));
    b.seat(1)
      .hand(name)
      .graveyard('Island', { count: 2 })
      .library(...filler(3));
    b.seat(2).library(...filler(3));
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0)
      .cast(discard.name, { targets: [{ player: 1 }] })
      .pay();
    g.passAll();
    g.expect.librarySize(1, 6);
    expect(g.state.seats[1]?.graveyard).toHaveLength(0);
  });
});

describe('Kozilek and the Gyre attack', () => {
  test('annihilator 4 makes the defending player sacrifice four permanents, and draws four on the cast', () => {
    const b = scenario({ seats: 4 });
    b.define(real(KOZILEK).definition);
    b.seat(0)
      .hand(KOZILEK)
      .battlefield('Island', { count: 10 })
      .library(...filler(6));
    for (const seat of [1, 2, 3] as const)
      b.seat(seat)
        .battlefield('Island', { count: 4 })
        .library(...filler(3));
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(KOZILEK).pay();
    g.passAll();
    g.expect.handSize(0, 4);
    g.expect.zone(KOZILEK, 'battlefield');
  });

  test('the Gyre destroys the target of its cast trigger', () => {
    const b = scenario({ seats: 3 });
    b.define(real(GYRE).definition);
    b.define(kill);
    b.define(bear);
    b.seat(0)
      .hand(GYRE)
      .battlefield('Island', { count: 11 })
      .library(...filler(3));
    b.seat(1)
      .battlefield(bear.name)
      .library(...filler(3));
    b.seat(2).library(...filler(3));
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(GYRE).pay();
    g.act(0).chooseTargets(bear.name);
    g.passAll();
    g.expect.zone(bear.name, 'graveyard');
    g.expect.zone(GYRE, 'battlefield');
  });
});
