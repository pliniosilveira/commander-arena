// Morph (CR 702.37): "Morph {B}" lowers to the `morph` entry of the face's `alternativeCosts`, whose cost is the MORPH cost (what turns the permanent face up); the {3}
// of the face-down cast and everything else is the engine's. The real lines are those of Grim Haruspex ("Morph {B}"), Aphetto Alchemist ("Morph {U}") and Akroma,
// Angel of Fury ("Morph {3}{R}{R}{R}"), each followed by the reminder text of the card; the rest is SYNTHETIC. That the engine runs it is in
// packages/engine/test/scenario-xx-morph.test.ts.
import type { AlternativeCost } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { fixture, read, readAll } from './parser-p5-helpers';

const morph = (...symbols: string[]): AlternativeCost => ({
  kind: 'morph',
  cost: [{ kind: 'mana', symbols }],
});

describe('keyword.morph (CR 702.37a)', () => {
  test.each([
    ['Morph {B}', ['B']],
    ['Morph {U}', ['U']],
    ['Morph {3}{R}{R}{R}', ['3', 'R', 'R', 'R']],
  ])('the real line "%s" is the morph cost of the face', (text, symbols) => {
    expect(readAll(text, 'creature').alternativeCosts).toEqual([morph(...symbols)]);
  });

  test('the reminder text of the card is dropped by the normalizer', () => {
    const parsed = readAll(
      'Morph {B} (You may cast this card face down as a 2/2 creature for {3}. Turn it face up any time for its morph cost.)',
      'creature',
    );
    expect(parsed.alternativeCosts).toEqual([morph('B')]);
    expect(parsed.abilities).toEqual([]);
  });

  test('it is read next to the other abilities of the card (Aphetto Alchemist, Akroma)', () => {
    const parsed = readAll(
      '{T}: Untap target artifact or creature.\nMorph {U} (You may cast this card face down as a 2/2 creature for {3}. Turn it face up any time for its morph cost.)',
      'creature',
    );
    expect(parsed.alternativeCosts).toEqual([morph('U')]);
    expect(parsed.abilities).toHaveLength(1);
  });

  test('a morph cost that is not plain mana is not read', () => {
    for (const text of [
      'Morph—Reveal a blue card in your hand.',
      'Morph {X}{R/G}',
      'Megamorph—Pay 3 life.',
    ]) {
      expect(read(text, 'creature').alternativeCosts).toEqual([]);
    }
  });
});

describe('keyword.megamorph (CR 702.37b)', () => {
  test('"Megamorph {4}{G}" is a morph cost with the megamorph flag, reminder text dropped (Deathmist Raptor)', () => {
    const parsed = readAll(
      'Megamorph {4}{G} (You may cast this card face down as a 2/2 creature for {3}. Turn it face up any time for its megamorph cost and put a +1/+1 counter on it.)',
      'creature',
    );
    expect(parsed.alternativeCosts).toEqual([{ ...morph('4', 'G'), megamorph: true }]);
    expect(parsed.abilities).toEqual([]);
  });
});

// Bane of the Living (CR 702.37e, 107.3): "Morph {X}{B}{B}" is a morph cost with an {X}, asked as the permanent is turned face up, and the X of "When this creature is turned face up, all
// creatures get -X/-X until end of turn." is the X paid for it (`turnedUpX`). The engine runs the same ASTs in packages/engine/test/scenario-xx-morph-x.test.ts (SYNTHETIC cards).
describe('a morph cost with an {X} (CR 702.37e)', () => {
  const SWEEPER = fixture('SYNTHETIC Morph X Sweeper');
  const HEALER = fixture('SYNTHETIC Megamorph X Healer');
  const reminder =
    '(You may cast this card face down as a 2/2 creature for {3}. Turn it face up any time for its morph cost.)';

  test('"Morph {X}{B}{B}" is the morph cost with the X in it, and the turned face up trigger reads the X paid', () => {
    const parsed = readAll(
      `Morph {X}{B}{B} ${reminder}\nWhen this creature is turned face up, all creatures get -X/-X until end of turn.`,
      'creature',
    );
    expect(parsed.alternativeCosts).toEqual(SWEEPER.alternativeCosts);
    expect(parsed.abilities).toEqual(SWEEPER.abilities);
    expect(parsed.alternativeCosts).toEqual([morph('X', 'B', 'B')]);
  });

  test('"Megamorph {X}{G}" is a megamorph cost with the X in it', () => {
    const parsed = readAll(
      'Megamorph {X}{G}\nWhen this creature is turned face up, you gain X life.',
      'creature',
    );
    expect(parsed.alternativeCosts).toEqual(HEALER.alternativeCosts);
    expect(parsed.abilities).toEqual(HEALER.abilities);
    expect(parsed.alternativeCosts).toEqual([{ ...morph('X', 'G'), megamorph: true }]);
  });

  test('the X of another trigger is not the X of the morph cost', () => {
    for (const text of [
      'Whenever a permanent you control is turned face up, you gain X life.',
      'When this creature dies, you gain X life.',
    ]) {
      expect(read(`Morph {X}{G}\n${text}`, 'creature').abilities, text).toEqual([]);
    }
  });

  test('a morph cost with an {X} next to a hybrid symbol, or in a second morph line, is not read', () => {
    for (const text of ['Morph {X}{G/W}', 'Morph {X}{B}{B}, morph {2}', 'Morph {X}{B}{B}.']) {
      expect(read(text, 'creature').alternativeCosts, text).toEqual([]);
    }
  });
});
