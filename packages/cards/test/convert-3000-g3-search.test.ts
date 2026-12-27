// Top 3,000 group 3: library searches. Each card is the real text of the golden corpus, played through applyAction.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { creature, made, real, spell, table, zoneNames } from './convert-2500-g2-helpers';

const relic = spell('Relic', '', '{1}', 'Artifact');

/** Passes and answers the searches and discards until the stack is empty. */
function run(g: ReturnType<typeof table>, find: string): void {
  for (let i = 0; i < 100; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'chooseCards') g.act(d.seat).chooseCards(find);
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.act(d.seat).pass();
    else return;
  }
}

describe('Reckless Handling', () => {
  const HANDLING = real('Reckless Handling');

  test('the artifact found is discarded at random when it is the only card, and 2 damage hits each opponent (CR 701.23, 701.9, 701.24)', () => {
    const g = table(
      [HANDLING, relic],
      (s) =>
        s
          .seat(0)
          .battlefield('Mountain', 'Mountain')
          .hand(HANDLING.name)
          .library(relic.name, 'Forest'),
      4,
    );
    g.act(0).cast(HANDLING.name, { pay: true });
    run(g, relic.name);
    g.expect.zone(relic.name, 'graveyard');
    for (const seat of [1, 2, 3]) g.expect.life(seat, 38);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('a nonartifact card discarded deals no damage', () => {
    const g = table([HANDLING], (s) =>
      s.seat(0).battlefield('Mountain', 'Mountain').hand(HANDLING.name).library('Forest'),
    );
    g.act(0).cast(HANDLING.name, { pay: true });
    run(g, 'Forest');
    for (const seat of [1, 2]) g.expect.life(seat, 40);
  });
});

describe('Beseech the Queen', () => {
  const BESEECH = real('Beseech the Queen');
  const cheap = creature('Cheap', '', 1, 1, '{2}');
  const dear = creature('Dear', '', 1, 1, '{3}');
  const huge = creature('Huge', '', 1, 1, '{4}');

  test('finds only a card with mana value at most the number of lands you control (CR 202.3, 107.4e)', () => {
    const g = table(
      [BESEECH, cheap, dear],
      (s) =>
        s
          .seat(0)
          .battlefield('Swamp', 'Swamp')
          .hand(BESEECH.name)
          .library(cheap.name, dear.name, 'Forest'),
      4,
    );
    // {2/B}{2/B}{2/B}: two Swamps pay two of the hybrid symbols with black; the third needs two generic.
    expect(() => g.act(0).cast(BESEECH.name, { pay: true })).toThrow();
  });

  test('offers the cards within the limit and puts the one found into the hand', () => {
    const g = table(
      [BESEECH, cheap, dear, huge],
      (s) =>
        s
          .seat(0)
          .battlefield('Swamp', 'Swamp', 'Swamp')
          .hand(BESEECH.name)
          .library(cheap.name, dear.name, huge.name, 'Forest'),
      3,
    );
    g.act(0).cast(BESEECH.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    if (d?.kind !== 'chooseCards') return;
    expect([...new Set(zoneNames(g, d.legal ?? []))].sort()).toEqual([
      'Forest',
      'Plains',
      'SYNTHETIC Cheap',
      'SYNTHETIC Dear',
    ]);
    g.act(0).chooseCards(dear.name);
    g.expect.zone(dear.name, 'hand');
    g.expect.invariants();
  });
});

describe('Heaped Harvest', () => {
  const HARVEST = real('Heaped Harvest');

  test('searches as it enters and again as it is sacrificed for life (CR 603.6a, 701.21a)', () => {
    const g = table(
      [HARVEST],
      (s) =>
        s
          .seat(0)
          .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest')
          .hand(HARVEST.name)
          .library('Mountain', 'Island'),
      4,
    );
    const find = ['Mountain', 'Island'];
    const run = () => {
      for (let i = 0; i < 100; i += 1) {
        const d = g.state.pending;
        if (d?.kind === 'confirmOptional') g.act(d.seat).accept();
        else if (d?.kind === 'chooseCards') g.act(d.seat).chooseCards(find.shift() as string);
        else if (d?.kind === 'priority' && g.state.stack.length > 0) g.act(d.seat).pass();
        else return;
      }
    };
    g.act(0).cast(HARVEST.name, { pay: true });
    run();
    g.expect.zone('Mountain', 'battlefield');
    g.act(0).activate(HARVEST.name).pay();
    run();
    g.expect.life(0, 43);
    g.expect.zone('Island', 'battlefield');
    g.expect.invariants();
  });
});

describe('Gathering Stone', () => {
  const STONE = real('Gathering Stone');
  const elf = made({
    name: 'SYNTHETIC Elf',
    manaCost: '{3}',
    typeLine: 'Creature — Elf',
    oracleText: '',
    power: '1',
    toughness: '1',
  });
  const board = (...library: string[]) => {
    let builder = scenario({ seats: 4 }).define(STONE).define(elf);
    for (let i = 1; i < 4; i += 1) builder = builder.seat(i).library('Plains', 'Plains');
    const g = builder
      .seat(0)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest')
      .hand(STONE.name)
      .library(...library)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(STONE.name, { pay: true });
    for (let i = 0; i < 20; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'chooseOption') g.act(d.seat).chooseOption('Elf');
      else if (d?.kind === 'priority' && g.state.stack.length > 0) g.act(d.seat).pass();
      else return g;
    }
    return g;
  };

  test('a card of the chosen type may be revealed and put into the hand (CR 607.2d)', () => {
    const g = board(elf.name, 'Forest');
    g.act(0).chooseCards(elf.name);
    g.expect.zone(elf.name, 'hand');
    g.expect.invariants();
  });

  test('the card not taken may be put into the graveyard (CR 608.2d)', () => {
    const g = board(elf.name, 'Forest');
    g.act(0).chooseCards();
    const d = g.state.pending;
    expect(d?.kind === 'chooseCards' && d.toGraveyard).toBe(true);
    g.act(0).chooseCards(elf.name);
    g.expect.zone(elf.name, 'graveyard');
    g.expect.invariants();
  });

  test('a card of another type is only offered to the graveyard, and may stay on top', () => {
    const g = board('Forest', elf.name);
    const d = g.state.pending;
    expect(d?.kind === 'chooseCards' && d.toGraveyard).toBe(true);
    g.act(0).chooseCards();
    g.expect.zone('Forest', 'library');
    g.expect.invariants();
  });
});
