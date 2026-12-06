// Parsed text is only worth something if the engine runs it as written. These tests import SYNTHETIC cards through the grammar (never through a fixture), define them in an engine
// scenario and play them through applyAction: Madness with an {X} in its cost (CR 702.35a, 107.3a) and "If this spell's madness cost was paid, it deals X damage divided as you
// choose among those permanents and/or players instead" (CR 601.2d, 608.2c). The lines are the real ones of Avacyn's Judgment (golden corpus, acceptance card of issue 179);
// every name starts with "SYNTHETIC" and no real card's text is claimed. Three seats: the damage is divided among players of several seats.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const JUDGMENT = parsed(
  'SYNTHETIC Parsed Judgment',
  'Sorcery',
  "Madness {X}{R}\n~ deals 2 damage divided as you choose among any number of targets. If this spell's madness cost was paid, it deals X damage divided as you choose among those permanents and/or players instead.",
  { manaCost: '{1}{R}', colors: ['R'] },
);

describe("Avacyn's Judgment through the grammar", () => {
  test('the lowering: a madness cost with an X, a division that reads it, and an X spell', () => {
    const face = JUDGMENT.faces[0];
    expect(face?.alternativeCosts).toEqual([
      { kind: 'madness', cost: [{ kind: 'mana', symbols: ['X', 'R'] }] },
    ]);
    expect(face?.spell?.x).toBe(true);
    expect(face?.spell?.targets?.[0]?.divide).toEqual({
      total: 2,
      ifCastFor: { alternative: 'madness', total: { kind: 'x' } },
    });
    expect(face?.spell?.effect).toEqual({
      kind: 'dealDividedDamage',
      to: { kind: 'target', id: face?.spell?.targets?.[0]?.id },
    });
  });

  test('cast from the hand it divides 2 damage', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .define(JUDGMENT)
      .hand(JUDGMENT.name)
      .battlefield('Mountain', { count: 4 })
      .seat(1)
      .life(20)
      .seat(2)
      .life(20)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(JUDGMENT.name, {
      targets: [{ player: 1 }, { player: 2 }],
      divide: [1, 1],
      pay: true,
    });
    g.passAll();
    g.expect.life(1, 19);
    g.expect.life(2, 19);
  });

  test('discarded and cast for {X}{R} with X = 3 it divides 3 damage among three targets', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .hand('SYNTHETIC Mind Nibble')
      .battlefield('Swamp')
      .library(...FILLER)
      .seat(1)
      .life(20)
      .define(JUDGMENT)
      .hand(JUDGMENT.name)
      .battlefield('Mountain', { count: 4 })
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('SYNTHETIC Mind Nibble', { pay: true });
    g.passAll();
    g.act(1).accept();
    g.act(1).chooseX(3);
    g.act(1).try.action({
      kind: 'chooseTargets',
      targets: [
        { kind: 'player', seat: 0, specId: 't1', share: 1 },
        { kind: 'player', seat: 1, specId: 't1', share: 1 },
        { kind: 'player', seat: 2, specId: 't1', share: 1 },
      ],
    });
    g.act(1).payAuto();
    expect(getView(g.state, 0).stack[0]?.alternative).toBe('madness');
    g.passAll();
    g.expect.life(0, 19);
    g.expect.life(1, 19);
    g.expect.life(2, 19);
  });
});
