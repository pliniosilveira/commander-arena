// Group D of the Faceless Menace deck (issue 202): six small grammar and engine additions, each read through the grammar from SYNTHETIC cards carrying the wording of the real card
// and played in an engine scenario through applyAction. Every card name starts with "SYNTHETIC"; no real card's text is claimed beyond the wording.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { read } from './parser-p5-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
const BEARS = 'Grizzly Bears'; // 2/2

type Builder = ReturnType<typeof scenario>;

// ---- 1. "Creatures with power greater than ~'s power can't block it." (CR 509.1b, 208.1)

const ASSASSIN = parsed(
  'SYNTHETIC Parsed Assassin',
  'Creature — Human Assassin',
  "Creatures with power greater than ~'s power can't block it.\nMegamorph {2}{B}\nWhen ~ is turned face up, destroy target creature with power 3 or less an opponent controls.",
  { manaCost: '{1}{B}', colors: ['B'], power: '2', toughness: '1' },
);

describe('"Creatures with power greater than ~\'s power can\'t block it" (CR 509.1b, 208.1)', () => {
  const game = (counters?: Record<string, number>) => {
    const b: Builder = scenario()
      .seat(0)
      .library(...FILLER);
    b.define(ASSASSIN).battlefield(ASSASSIN.name, counters ? { counters } : {});
    b.seat(1).library(...FILLER);
    b.battlefield('Raging Goblin').battlefield(BEARS).battlefield('SYNTHETIC Elf 3/3');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([ASSASSIN.name]);
    g.advanceTo('declareBlockers');
    return g;
  };
  const can = (g: ScenarioGame, blocker: string) => {
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('expected the blockers decision');
    return d.candidates.some(
      (c) => c.blocker === g.id(blocker) && c.canBlock.includes(g.id(ASSASSIN.name)),
    );
  };

  test('a creature with greater power cannot block it; equal or less power can', () => {
    const g = game();
    expect(can(g, 'Raging Goblin')).toBe(true); // 1 < 2
    expect(can(g, BEARS)).toBe(true); // 2 is not greater than 2
    expect(can(g, 'SYNTHETIC Elf 3/3')).toBe(false); // 3 > 2
  });

  test('its power as it is now: a +1/+1 counter makes it a 3/2 and the 3-power creature may block', () => {
    const g = game({ '+1/+1': 1 });
    expect(can(g, 'SYNTHETIC Elf 3/3')).toBe(true);
  });

  test('the whole card reads, and the other power comparisons stay as they were', () => {
    expect(
      read("Creatures with power less than ~'s power can't block it.", 'creature').unparsed,
    ).toEqual([]);
    expect(
      read("Creatures with power greater than ~'s power can't block.", 'creature').unparsed.length,
    ).toBeGreaterThan(0);
    expect(
      read("Creatures with power greater than 3 can't block it.", 'creature').unparsed.length,
    ).toBeGreaterThan(0);
  });
});
