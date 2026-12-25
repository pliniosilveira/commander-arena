// The lines of the Peer Through Time morph and suspend cards through the grammar and the engine: a skipped untap step (CR 614.10), a morph cost that returns Islands (CR 702.37e, 118.3),
// "+2/-2 or -2/+2" (CR 608.2d) and "remove a time counter from it" of a suspended card that watches spells (CR 702.62b). The cards are SYNTHETIC: the lines have the real shape, the names
// do not. The engine side is in packages/engine/test/scenario-xx-morph-tide.test.ts.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const SAGE = parsed(
  'SYNTHETIC Parsed Tide Sage',
  'Creature — Illusion',
  "Morph—Return two Islands you control to their owner's hand. (You may cast this card face down as a 2/2 creature for {3}. Turn it face up any time for its morph cost.)\nWhen this creature is turned face up, draw two cards.",
  { manaCost: '{1}{U}', colors: ['U'], power: '1', toughness: '3' },
);
const ELEMENTAL = parsed(
  'SYNTHETIC Parsed Tide Elemental',
  'Creature — Elemental',
  'Morph {5}{U}{U}\nWhen this creature is turned face up, each opponent skips their next untap step.',
  { manaCost: '{4}{U}{U}', colors: ['U'], power: '5', toughness: '4' },
);
const SHAPER = parsed(
  'SYNTHETIC Parsed Tide Shaper',
  'Creature — Illusion',
  'Morph {2}{U}\nWhen this creature is turned face up, target creature gets +2/-2 or -2/+2 until end of turn.',
  { manaCost: '{1}{U}{U}', colors: ['U'], power: '2', toughness: '3' },
);
const WATCHER = parsed(
  'SYNTHETIC Parsed Tide Kraken',
  'Creature — Kraken',
  "This creature can't be blocked.\nSuspend 9—{2}{U}\nWhenever an opponent casts a spell, if this card is suspended, remove a time counter from it.",
  { manaCost: '{7}{U}{U}{U}', colors: ['U'], power: '6', toughness: '6' },
);

describe('the lines lower to engine abilities', () => {
  test('the morph cost returns two Islands', () => {
    expect(SAGE.faces[0]?.alternativeCosts).toEqual([
      {
        kind: 'morph',
        cost: [{ kind: 'mana', symbols: ['0'] }],
        turnUpReturn: { filter: { subtypes: ['Island'] }, count: 2 },
      },
    ]);
  });

  test('each opponent skips the next untap step', () => {
    expect(JSON.stringify(ELEMENTAL.faces[0]?.abilities)).toContain(
      '"skipNextUntapStep","player":{"kind":"eachOpponent"}',
    );
  });

  test('the pump is one of two, chosen as it resolves', () => {
    expect(JSON.stringify(SHAPER.faces[0]?.abilities)).toContain('"chooseOne"');
    expect(JSON.stringify(SHAPER.faces[0]?.abilities)).toContain('"+2/-2"');
  });

  test('the suspended card removes a counter from itself for an opponent’s spell, in exile', () => {
    expect(WATCHER.faces[0]?.abilities.at(-1)).toMatchObject({
      functionsIn: 'exile',
      interveningIf: { kind: 'thisSuspended' },
      effect: { kind: 'removeCounters', objects: { kind: 'this' }, counter: 'time' },
    });
  });
});

describe('the parsed abilities run', () => {
  const FILLER = Array.from({ length: 8 }, () => 'Plains');

  test('three seats: two Islands return, both opponents skip, the pump is chosen', () => {
    const g = scenario({ seats: 3 })
      .define(SAGE)
      .define(ELEMENTAL)
      .seat(0)
      .library(...FILLER)
      .battlefield(SAGE.name, { faceDown: 'morph' })
      .battlefield(ELEMENTAL.name, { faceDown: 'morph' })
      .battlefield('Island', { count: 9 })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).turnFaceUp(ELEMENTAL.name, { pay: true });
    g.passAll();
    expect(g.state.seats.map((s) => s.untapStepsToSkip ?? 0)).toEqual([0, 1, 1]);
    g.act(0).turnFaceUp(SAGE.name);
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error('expected the return');
    g.act(0).choose({ kind: 'choosePermanents', objects: d.legal.slice(0, 2) });
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(4);
    g.expect.invariants();
  });
});
