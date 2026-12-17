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

// ---- 2. "counter all abilities your opponents control" (CR 701.6a, 113.3b, 113.3c, 605.3b)

const SILENCER = parsed(
  'SYNTHETIC Parsed Silencer',
  'Creature — Snake Wizard',
  'When ~ is turned face up, counter all abilities your opponents control.\nMorph {1}{U}',
  { manaCost: '{1}{U}', colors: ['U'], power: '2', toughness: '1' },
);
const HEALER = parsed(
  'SYNTHETIC Parsed Healer',
  'Creature — Cleric',
  '{T}: You gain 1 life.\nWhen ~ enters, you gain 1 life.',
  { manaCost: '{W}', colors: ['W'], power: '1', toughness: '1' },
);
const FLASHER = parsed(
  'SYNTHETIC Parsed Flash Healer',
  'Creature — Cleric',
  'Flash\nWhen ~ enters, you gain 1 life.',
  { manaCost: '{W}', colors: ['W'], power: '1', toughness: '1' },
);

describe('"counter all abilities your opponents control" (CR 701.6a, 113.3b, 113.3c)', () => {
  test('the noun carries the controller: the stack abilities of the opponents', () => {
    const turned = SILENCER.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(JSON.stringify(turned)).toContain('"controller":"opponent"');
    expect(JSON.stringify(turned)).toContain('"stackKind":"ability"');
  });

  test('every opponent’s activated ability on the stack is countered, mine is not (3 seats)', () => {
    const b = scenario({ seats: 3 }).define(SILENCER).define(HEALER);
    b.seat(0)
      .life(10)
      .library(...FILLER)
      .battlefield(HEALER.name, { label: 'mine' });
    b.battlefield(SILENCER.name, { faceDown: 'morph' }).battlefield('Island', 'Island');
    b.seat(1)
      .life(10)
      .library(...FILLER)
      .battlefield(HEALER.name, { label: 'one' });
    b.seat(2)
      .life(10)
      .library(...FILLER)
      .battlefield(HEALER.name, { label: 'two' });
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).activate('mine', { ability: 0, pay: true });
    g.act(0).pass();
    g.act(1).activate('one', { ability: 0, pay: true });
    g.act(1).pass();
    g.act(2).activate('two', { ability: 0, pay: true });
    g.act(2).pass();
    // Seat 0 has priority again with all three abilities on the stack: it turns the Silencer face up.
    g.act(0).turnFaceUp(SILENCER.name, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(11);
    expect(g.state.seats[1]?.life).toBe(10);
    expect(g.state.seats[2]?.life).toBe(10);
    g.expect.invariants();
  });

  test('a triggered ability of an opponent is countered too, and nothing else is: a spell stays', () => {
    const b = scenario({ seats: 3 }).define(SILENCER).define(FLASHER);
    b.seat(0)
      .life(10)
      .library(...FILLER);
    b.battlefield(SILENCER.name, { faceDown: 'morph' }).battlefield('Island', 'Island');
    b.seat(1)
      .life(10)
      .library(...FILLER)
      .hand(FLASHER.name)
      .battlefield('Plains');
    b.seat(2)
      .life(10)
      .library(...FILLER);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).pass();
    g.act(1).cast(FLASHER.name, { pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).pass();
    // The Flash Healer resolved and its enter trigger is on the stack, with the active player to get priority.
    expect(g.state.stack.length).toBe(1);
    g.act(0).turnFaceUp(SILENCER.name, { pay: true });
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(10);
    g.expect.zone(FLASHER.name, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });
});
