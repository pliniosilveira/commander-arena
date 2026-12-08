// Lae'zel's Acrobatics (issue 839): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction.
// Pins: CR 706.2 (the natural result of a d20 picks the row), CR 400.7 (a card that left exile is a new object, so "exile them again" is about the objects that came back),
// CR 603.7 and 603.7c (a delayed triggered ability brings the exiled cards back at the beginning of the next end step), CR 110.2 (each returns under its owner's control).
import { nextInt, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

describe("Lae'zel's Acrobatics", () => {
  const spell = real("Lae'zel's Acrobatics");
  const SEEDS = Array.from({ length: 80 }, (_, i) => i + 1);

  const game = (seed: number): ScenarioGame =>
    scenario({ seats: 2 })
      .seed(seed)
      .define(spell)
      .seat(0)
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .hand(spell.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Grizzly Bears', 'Serra Angel')
      .seat(1)
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .battlefield('Llanowar Elves')
      .at('precombatMain', { active: 0 })
      .build();

  /** The d20 result the generator gives as the spell resolves: one draw, 1-based (CR 706.1a). */
  const rollOf = (g: ScenarioGame): number => (nextInt(g.state.rng, 20)[0] ?? -1) + 1;
  const seedWhere = (want: (roll: number) => boolean): number => {
    const seed = SEEDS.find((s) => want(rollOf(game(s))));
    if (seed === undefined) throw new Error('no seed gives the roll');
    return seed;
  };
  const entersOf = (g: ScenarioGame, mark: number, name: string): number =>
    g
      .eventsSince(mark)
      .filter(
        (e) =>
          e.kind === 'zoneChanged' &&
          e.toZone === 'battlefield' &&
          e.card !== null &&
          e.card === g.object(name).card,
      ).length;

  test('it is valid', () => {
    expect(validateCard(spell)).toEqual([]);
  });

  test('a roll of 1 to 9 exiles your nontoken creatures and returns them at the next end step; the opponent keeps theirs', () => {
    const g = game(seedWhere((r) => r <= 9));
    g.act(0).cast(spell.name, { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'exile');
    g.expect.zone('Serra Angel', 'exile');
    g.expect.zone('Llanowar Elves', 'battlefield');
    g.advanceTo('end');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield');
    g.expect.zone('Serra Angel', 'battlefield');
    g.expect.invariants();
  });

  test('a roll of 10 to 20 returns them at once, exiles them again and returns them at the next end step', () => {
    const g = game(seedWhere((r) => r >= 10));
    const mark = g.mark();
    g.act(0).cast(spell.name, { pay: true });
    g.passAll();
    // They came back (a new object each, CR 400.7) and were exiled again: they are in exile now.
    expect(entersOf(g, mark, 'Grizzly Bears')).toBe(1);
    expect(entersOf(g, mark, 'Serra Angel')).toBe(1);
    g.expect.zone('Grizzly Bears', 'exile');
    g.expect.zone('Serra Angel', 'exile');
    g.advanceTo('end');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield');
    g.expect.zone('Serra Angel', 'battlefield');
    expect(entersOf(g, mark, 'Grizzly Bears')).toBe(2);
    g.expect.invariants();
  });
});
