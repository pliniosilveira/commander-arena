// Bloodletter of Aclazotz (top-1000 group 5): "If an opponent would lose life during your turn, they lose twice that much life instead.", read through the grammar only (never a
// fixture) and played in an engine scenario through applyAction. The names start with "SYNTHETIC"; the line is the Oracle text of the golden corpus.
// Pins: CR 614.1a (a replacement effect of a permanent), CR 614.5 (each applies once to an event: two of them make four times as much), CR 120.3a (damage to a player causes that player to
// lose that much life: the life loss is what is doubled, not the damage), CR 119.3 (an effect that causes life loss), CR 119.5 (a life total set to a number is a gain or a loss of life),
// CR 101.4 order is irrelevant here: the doubling applies to each opponent of the controller of the permanent alone, on the turn of that controller.
// Not covered, and written in docs/ROADMAP.md: the life a player pays (CR 119.4) is not doubled.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const LINE =
  'If an opponent would lose life during your turn, they lose twice that much life instead.';
const TEXT = `Flying\n${LINE}`;

const LETTER = parsed('SYNTHETIC Parsed Bloodletter', 'Creature — Vampire Demon', TEXT, {
  manaCost: '{1}{B}{B}{B}',
  colors: ['B'],
  power: '2',
  toughness: '4',
});
const BOLT = parsed(
  'SYNTHETIC Parsed Bolt',
  'Instant',
  '~ deals 3 damage to target player or planeswalker.',
  { manaCost: '{R}', colors: ['R'] },
);
const DRAIN = parsed('SYNTHETIC Parsed Drain', 'Sorcery', 'Each opponent loses 2 life.', {
  manaCost: '{B}',
  colors: ['B'],
});
const LOSE_ONE = parsed('SYNTHETIC Parsed Lose One', 'Instant', 'Target player loses 2 life.', {
  manaCost: '{B}',
  colors: ['B'],
});
const LOSE_SELF = parsed('SYNTHETIC Parsed Lose Self', 'Sorcery', 'You lose 2 life.', {
  manaCost: '{B}',
  colors: ['B'],
});
const SET_LIFE = parsed(
  'SYNTHETIC Parsed Set Life',
  'Sorcery',
  "Target player's life total becomes 10.",
  { manaCost: '{B}', colors: ['B'] },
);
const GAIN = parsed('SYNTHETIC Parsed Gain', 'Sorcery', 'Target player gains 2 life.', {
  manaCost: '{W}',
  colors: ['W'],
});

const LIB = Array.from({ length: 12 }, () => 'Island');

type Builder = ReturnType<typeof scenario>;

/** Three seats at 20 life: seat 0 has `cards` in hand and `letters` Bloodletters, seat 1 has `theirs` on the battlefield; `active` has the turn. */
const board = (
  cards: readonly string[],
  letters: readonly (0 | 1 | 2)[] = [0],
  active: 0 | 1 | 2 = 0,
) => {
  const b: Builder = scenario({ seats: 3 })
    .define(LETTER)
    .define(BOLT)
    .define(DRAIN)
    .define(LOSE_ONE)
    .define(LOSE_SELF)
    .define(SET_LIFE)
    .define(GAIN);
  const seats = [0, 1, 2] as const;
  let current = b;
  for (const seat of seats) {
    current = current
      .seat(seat)
      .life(20)
      .library(...LIB)
      .battlefield('Swamp', 'Mountain', 'Plains');
    for (const l of letters) if (l === seat) current = current.battlefield(LETTER.name);
    if (seat === active) current = current.hand(...cards);
  }
  return current.at('precombatMain', { active }).build();
};

describe('the face is valid and reads as the Oracle text says', () => {
  test('a replacement that doubles the life opponents lose during your turn', () => {
    expect(validateCard(LETTER)).toEqual([]);
    expect(LETTER.faces[0]?.abilities).toContainEqual({
      kind: 'replacement',
      replacement: { kind: 'lifeLossDouble', players: 'opponents', during: 'yourTurn' },
    });
  });

  test.each([
    LINE.replace('an opponent', 'a player'),
    LINE.replace('an opponent', 'you'),
    LINE.replace('during your turn', "during an opponent's turn"),
    LINE.replace('during your turn', 'during combat'),
    LINE.replace(' during your turn', ''),
    LINE.replace('twice', 'three times'),
    LINE.replace('twice that much life', 'that much life plus 1'),
    LINE.replace('lose life', 'gain life'),
    LINE.replace(' instead.', '.'),
  ])('a near miss is not read: %s', (line) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Near Letter',
        manaCost: '{1}{B}{B}{B}',
        typeLine: 'Creature — Vampire Demon',
        oracleText: line,
        power: '2',
        toughness: '4',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('Bloodletter in a game (3 seats)', () => {
  test('damage to an opponent during your turn: the life lost is twice the damage', () => {
    const g = board([BOLT.name]);
    g.act(0).cast(BOLT.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 14);
    g.expect.life(2, 20);
    g.expect.life(0, 20);
    g.expect.invariants();
  });

  test('a life-loss effect on each opponent: both lose twice as much (3 seats)', () => {
    const g = board([DRAIN.name]);
    g.act(0).cast(DRAIN.name, { pay: true });
    g.passAll();
    g.expect.life(1, 16);
    g.expect.life(2, 16);
    g.expect.life(0, 20);
  });

  test('you lose life as usual: you are not an opponent', () => {
    const g = board([LOSE_SELF.name]);
    g.act(0).cast(LOSE_SELF.name, { pay: true });
    g.passAll();
    g.expect.life(0, 18);
  });

  test('life that is gained is not changed', () => {
    const g = board([GAIN.name]);
    g.act(0).cast(GAIN.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 22);
  });

  test('not on an opponent’s turn: the life lost is what the effect says', () => {
    const g = board([LOSE_ONE.name], [0], 1);
    g.act(1).cast(LOSE_ONE.name, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 18);
    g.expect.life(0, 20);
  });

  test('two Bloodletters of the same player make it four times as much (CR 614.5)', () => {
    const g = board([DRAIN.name], [0, 0]);
    g.act(0).cast(DRAIN.name, { pay: true });
    g.passAll();
    g.expect.life(1, 12);
    g.expect.life(2, 12);
  });

  test('the Bloodletter of another player counts on that player’s turn only', () => {
    // Seat 1 controls the Bloodletter and it is seat 0's turn: seat 2, an opponent of seat 1, loses 2 as the effect says; seat 0 is an opponent of seat 1 too and loses 2.
    const g = board([DRAIN.name], [1]);
    g.act(0).cast(DRAIN.name, { pay: true });
    g.passAll();
    g.expect.life(1, 18);
    g.expect.life(2, 18);
  });

  test('a life total set to a lower number is a loss of life, which is doubled (CR 119.5)', () => {
    const g = board([SET_LIFE.name]);
    g.act(0).cast(SET_LIFE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    // 20 to 10 is a loss of 10, which becomes a loss of 20.
    g.expect.life(1, 0);
  });
});
