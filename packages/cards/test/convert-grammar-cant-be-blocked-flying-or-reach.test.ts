// "~ can't be blocked except by creatures with flying or reach." (Signal Pest, Spire Tracer, Orchard Spirit; CR 509.1b, 702.9b, 702.17b). SYNTHETIC cards with the real wording, played
// through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const creature = (name: string, text: string, typeLine = 'Creature — Beast') =>
  parsed(`SYNTHETIC ${name}`, typeLine, text, {
    manaCost: '{1}{G}',
    colors: ['G'],
    power: '1',
    toughness: '4',
  });
const EVADER = creature(
  'Evader',
  "This creature can't be blocked except by creatures with flying or reach.",
);
const FLIER = creature('Flier', 'Flying');
const REACHER = creature('Reacher', 'Reach');
const BEAR = creature('Bear', '');
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

const status = (text: string) =>
  parseOnly(
    syntheticCard({
      name: 'SYNTHETIC X',
      typeLine: 'Creature — Fish',
      manaCost: '{2}{U}',
      oracleText: text,
      power: '2',
      toughness: '2',
    }),
  ).support.status;

describe('what is read', () => {
  test('flying or reach, and the lone flying wording as before', () => {
    expect(validateCard(EVADER)).toEqual([]);
    expect(status("This creature can't be blocked except by creatures with flying or reach.")).toBe(
      'supported',
    );
    expect(status("This creature can't be blocked except by creatures with flying.")).toBe(
      'supported',
    );
  });

  test.each([
    "This creature can't be blocked except by creatures with reach.",
    "This creature can't be blocked except by creatures with flying and reach.",
    "This creature can't be blocked except by creatures with flying or reach or trample.",
    "This creature can't be blocked except by creatures with flying or reach",
  ])('%s stays unread', (text) => {
    expect(status(text), text).not.toBe('supported');
  });
});

describe('in a game', () => {
  test('a flier and a reach creature can block it, a ground creature cannot', () => {
    const g = scenario()
      .define(EVADER)
      .define(FLIER)
      .define(REACHER)
      .define(BEAR)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(EVADER.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(FLIER.name, REACHER.name, BEAR.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([EVADER.name]);
    g.advanceTo('declareBlockers', { block: false });
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('expected declareBlockers');
    const a = g.id(EVADER.name);
    const can = d.candidates.filter((c) => c.canBlock.includes(a)).map((c) => c.blocker);
    expect(can.sort()).toEqual([g.id(FLIER.name), g.id(REACHER.name)].sort());
  });
});
