// "Morph {X}{B}{B}" and "When this creature is turned face up, all creatures get -X/-X until end of turn." through the grammar and the engine (CR 702.37e, 107.3): a SYNTHETIC card
// is parsed from the real shape of the lines (the text of Bane of the Living; the name is not), imported as supported, cast face down for {3}, and turned face up for an X the
// player announces, which the trigger reads. The engine side is in packages/engine/test/scenario-xx-morph-x.test.ts.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const SWEEPER = parsed(
  'SYNTHETIC Parsed Morph X Insect',
  'Creature — Insect',
  'Morph {X}{B}{B} (You may cast this card face down as a 2/2 creature for {3}. Turn it face up any time for its morph cost.)\nWhen this creature is turned face up, all creatures get -X/-X until end of turn.',
  { manaCost: '{2}{B}{B}', power: '4', toughness: '3', colors: ['B'] },
);

type Builder = ReturnType<typeof scenario>;

function game(place: (b: Builder) => Builder) {
  return place(scenario().seat(0).life(20))
    .library(...FILLER)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

describe('"Morph {X}{B}{B}" runs as written', () => {
  test('the lowering is the morph cost with the X in it, and the trigger reads the X paid', () => {
    expect(SWEEPER.faces[0]?.alternativeCosts).toEqual([
      { kind: 'morph', cost: [{ kind: 'mana', symbols: ['X', 'B', 'B'] }] },
    ]);
    expect(JSON.stringify(SWEEPER.faces[0]?.abilities)).toContain('"turnedUpX"');
  });

  test('cast face down for {3}, then turned face up for X = 2: the creatures of every player get -2/-2', () => {
    const g = game((b) =>
      b
        .define(SWEEPER)
        .hand(SWEEPER.name)
        .battlefield('Swamp', { count: 7 })
        .seat(0)
        .battlefield('Serra Angel')
        .seat(1)
        .battlefield('Grizzly Bears'),
    );
    g.act(0).cast(SWEEPER.name, { alternative: 'morph', pay: true });
    g.pass();
    g.pass();
    g.expect.pt(SWEEPER.name, 2, 2);
    g.act(0).turnFaceUp(SWEEPER.name, { x: 2, pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard');
    g.expect.pt('Serra Angel', 2, 2);
    g.expect.pt(SWEEPER.name, 2, 1);
    g.expect.invariants();
  });

  test('the X is limited by the mana, and nothing shrinks for X = 0', () => {
    const g = game((b) =>
      b
        .define(SWEEPER)
        .battlefield(SWEEPER.name, { faceDown: 'morph' })
        .battlefield('Swamp', { count: 3 })
        .seat(0)
        .battlefield('Grizzly Bears'),
    );
    g.act(0).turnFaceUp(SWEEPER.name);
    const d = g.state.pending;
    expect(d).toMatchObject({ kind: 'chooseX', purpose: 'turnFaceUp', min: 0, max: 1 });
    g.act(0).chooseX(0).payAuto();
    g.passAll();
    g.expect.pt('Grizzly Bears', 2, 2);
    g.expect.pt(SWEEPER.name, 4, 3);
  });
});
