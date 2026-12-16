// Melek, Izzet Paragon (Arcane Maelstrom deck support, group 3), read by the grammar and run by the engine. The card is SYNTHETIC: its only text is the real lines of the card
// (the name replaced by ~), run through `applyAction` with the scenario DSL. CR 601.3 and 401.5 (cast from the top of the library), CR 601.2a (cast from where the card is), CR 707.10
// (a copy of a spell is not cast), CR 603.2 (a trigger of a spell cast), CR 102.1-2 (opponents), with 2 and 3 seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const MELEK = parsed(
  'SYNTHETIC Melek',
  'Legendary Creature — Weird Wizard',
  'Play with the top card of your library revealed.\nYou may cast instant and sorcery spells from the top of your library.\nWhenever you cast an instant or sorcery spell from your library, copy it. You may choose new targets for the copy.',
  { manaCost: '{4}{U}{R}', power: '2', toughness: '4', colors: ['U', 'R'] },
);
const FILLER = Array.from({ length: 30 }, () => 'Plains');
const BOLT = 'Lightning Bolt';
const DIVINATION = 'Divination';
const BEARS = 'Grizzly Bears';

/** The trigger resolved and the copy is on the stack: its controller chooses its targets again (CR 707.10c), keeping the same one. */
const keepTarget = (g: ReturnType<typeof build>, target: number) => {
  if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets({ player: target });
};

const build = (top: readonly string[], seats: 2 | 3 = 2) => {
  const b = scenario({ seats })
    .define(MELEK)
    .seat(0)
    .life(20)
    .hand(BOLT)
    .battlefield(MELEK.name, 'Mountain', 'Mountain', 'Island', 'Island', 'Island')
    .library(...top, ...FILLER)
    .seat(1)
    .life(20)
    .library(...FILLER);
  if (seats === 3)
    b.seat(2)
      .life(20)
      .library(...FILLER);
  return b.at('precombatMain', { active: 0 }).build();
};

describe('"You may cast instant and sorcery spells from the top of your library."', () => {
  test('an instant on top may be cast, and a sorcery on top in the main phase', () => {
    const a = build([BOLT]);
    a.expect.legal(0, { cast: { name: BOLT, zone: 'library', seat: 0 } });
    const b = build([DIVINATION]);
    b.expect.legal(0, { cast: { name: DIVINATION, zone: 'library', seat: 0 } });
  });

  test('a creature or a land on top is not offered', () => {
    for (const top of [BEARS, 'Forest']) {
      const g = build([top]);
      g.expect.illegal(0, { cast: { name: top, zone: 'library', seat: 0 } });
    }
  });

  test('a sorcery keeps its timing: not while a spell is on the stack (CR 307.1)', () => {
    const g = build([DIVINATION]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.expect.illegal(0, { cast: { name: DIVINATION, zone: 'library', seat: 0 } });
  });

  test('only the top card: the second card cannot be cast', () => {
    const g = build([BEARS, BOLT]);
    g.expect.illegal(0, { cast: { name: BOLT, zone: 'library', seat: 0 } });
  });
});

describe('"Whenever you cast an instant or sorcery spell from your library, copy it."', () => {
  test('an instant cast from the library is copied: the damage is dealt twice', () => {
    const g = build([BOLT]);
    g.act(0).cast(
      { name: BOLT, zone: 'library', seat: 0 },
      { targets: [{ player: 1 }], pay: true },
    );
    g.passAll();
    // The trigger resolves first and puts the copy on the stack; its controller may choose new targets (CR 707.10c).
    keepTarget(g, 1);
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(14);
  });

  test('a sorcery cast from the library is copied too (not only a spell with targets)', () => {
    const g = build([DIVINATION]);
    g.act(0).cast({ name: DIVINATION, zone: 'library', seat: 0 }, { pay: true });
    g.passAll();
    g.passAll();
    // Two Divinations drew four cards, and the Lightning Bolt is still in hand.
    g.expect.handSize(0, 5);
  });

  test('an instant cast from the hand is not copied (CR 601.2a: the zone it was cast from)', () => {
    const g = build([BEARS]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(17);
  });

  test('the copy has the same target and nobody else is hurt (CR 707.10c), with three seats', () => {
    const g = build([BOLT], 3);
    g.act(0).cast(
      { name: BOLT, zone: 'library', seat: 0 },
      { targets: [{ player: 2 }], pay: true },
    );
    g.passAll();
    keepTarget(g, 2);
    g.passAll();
    expect(g.state.seats[2]?.life).toBe(14);
    expect(g.state.seats[1]?.life).toBe(20);
  });
});

describe('with three seats', () => {
  test('the copy may take a new target: the original and the copy hit different opponents', () => {
    const g = build([BOLT], 3);
    g.act(0).cast(
      { name: BOLT, zone: 'library', seat: 0 },
      { targets: [{ player: 1 }], pay: true },
    );
    g.passAll();
    keepTarget(g, 2);
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(17);
    expect(g.state.seats[2]?.life).toBe(17);
  });

  test('only the controller of the Melek that sees the cast copies it: another player Melek does not', () => {
    const g = scenario({ seats: 3 })
      .define(MELEK)
      .seat(0)
      .life(20)
      .battlefield(MELEK.name, 'Mountain', 'Mountain', 'Island', 'Island', 'Island')
      .library(BOLT, ...FILLER)
      .seat(1)
      .life(20)
      .battlefield(MELEK.name)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(
      { name: BOLT, zone: 'library', seat: 0 },
      { targets: [{ player: 2 }], pay: true },
    );
    g.passAll();
    keepTarget(g, 2);
    g.passAll();
    // One copy only: 3 + 3 damage, not three Bolts.
    expect(g.state.seats[2]?.life).toBe(14);
  });

  test('the top card of another library is not offered', () => {
    const g = build([BOLT], 3);
    g.expect.illegal(1, { cast: { name: BOLT, zone: 'library', seat: 0 } });
  });
});
