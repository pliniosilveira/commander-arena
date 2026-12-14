// Krav & Regna deck (issue 1021): parsed text is only worth something if the engine runs it as written. SYNTHETIC cards are imported
// through the grammar (no fixture), defined in a scenario and played through applyAction. The wording is that of the real cards of the
// golden corpus (names replaced by ~) with SYNTHETIC names. A state trigger on what the controller controls (CR 603.8) and "your team"
// as "you" (CR 102.4: no team games exist, so it reads the controller). The tests hold with more opponents: the 3-seat one says so.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const breeder = parsed(
  'SYNTHETIC Thrull Breeder',
  'Legendary Creature — Human Wizard',
  'When you control three or more Thrulls, sacrifice ~.',
  { manaCost: '{2}{B}', power: '2', toughness: '2', colors: ['B'] },
);
const thrull = parsed('SYNTHETIC Plain Thrull', 'Creature — Thrull', 'Flying', {
  manaCost: '{B}',
  power: '1',
  toughness: '1',
  colors: ['B'],
});
const angel = parsed(
  'SYNTHETIC Team Angel',
  'Creature — Angel',
  'At the beginning of each end step, if your team gained life this turn, create two 1/1 white Warrior creature tokens.',
  { manaCost: '{3}{W}', power: '2', toughness: '2', colors: ['W'] },
);
const idol = parsed('SYNTHETIC Life Idol', 'Artifact', '{1}: You gain 3 life.', {
  manaCost: '{1}',
  colors: [],
});

const warriors = (g: ReturnType<typeof build>) =>
  Object.values(g.state.objects).filter(
    (o) => o?.token?.characteristics.name === 'Warrior' && g.state.battlefield.includes(o.id),
  ).length;

function build(seats = 2, mine: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>) {
  const b = mine(
    scenario({ seats })
      .define(breeder)
      .define(thrull)
      .define(angel)
      .define(idol)
      .seat(0)
      .life(20)
      .library(...FILLER),
  );
  for (let s = 1; s < seats; s += 1) {
    b.seat(s as 1 | 2)
      .life(20)
      .library(...FILLER);
  }
  return b.at('precombatMain').build();
}

describe('"When you control three or more Thrulls, sacrifice ~." (CR 603.8 state trigger)', () => {
  // Nothing has happened since the scenario was built; the first event (a Thrull entering) makes the state trigger notice.
  test('two Thrulls: nothing happens', () => {
    const g = build(2, (b) => b.battlefield(breeder.name, thrull.name, 'Swamp').hand(thrull.name));
    g.act(0).cast(thrull.name, { pay: true });
    g.passAll();
    g.expect.zone(breeder.name, 'battlefield', { seat: 0 });
  });

  test('three Thrulls: the source is sacrificed when the trigger resolves', () => {
    const g = build(2, (b) =>
      b.battlefield(breeder.name, thrull.name, thrull.name, 'Swamp').hand(thrull.name),
    );
    g.act(0).cast(thrull.name, { pay: true });
    g.passAll();
    g.expect.zone(breeder.name, 'graveyard', { seat: 0 });
    g.expect.zone(thrull.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('Thrulls an opponent controls do not count (3 seats)', () => {
    const g = build(3, (b) =>
      b
        .battlefield(breeder.name, thrull.name, 'Swamp')
        .hand(thrull.name)
        .seat(1)
        .battlefield(thrull.name, thrull.name, thrull.name),
    );
    g.act(0).cast(thrull.name, { pay: true });
    g.passAll();
    g.expect.zone(breeder.name, 'battlefield', { seat: 0 });
  });
});

describe('"At the beginning of each end step, if your team gained life this turn, create two 1/1 white Warrior creature tokens." (CR 102.4, 603.4)', () => {
  test('no life gained: no Warriors', () => {
    const g = build(2, (b) => b.battlefield(angel.name));
    g.advanceTo('end');
    g.passAll();
    expect(warriors(g)).toBe(0);
  });

  test('life gained this turn: two Warriors at the end step', () => {
    const g = build(2, (b) => b.battlefield(angel.name, idol.name, 'Plains'));
    g.act(0).activate(idol.name, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(23);
    g.advanceTo('end');
    g.passAll();
    expect(warriors(g)).toBe(2);
    g.expect.invariants();
  });
});
