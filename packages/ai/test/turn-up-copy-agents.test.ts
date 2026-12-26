// The agents and a permanent that copies a creature as it is turned face up (Vesuvan Shapeshifter, CR 708.11, 707.9, 702.37e), on real engine states built with the scenario DSL: the
// Casual agent turns it up for its morph cost when there is a creature worth copying (a 0/0 is worth the best creature on the battlefield, and with none it is never turned up, it would
// die); answers the question of what it copies with the best face-up creature (a face-down one only when nothing else is there, none when it would be no better as it is); declines the
// upkeep ability that turns the copy face down again. Every agent's answer is one the engine accepts. The cards are SYNTHETIC.
import { type Action, applyAction } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { turnUpGain } from '../src/casual-face-down';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { answer, expectLegal } from './casual-helpers';
import { SHAPER, shaper } from './faceless-menace-cards';
import { askHeuristic } from './heuristic-helpers';

const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const SPIDER = 'Giant Spider';
const FILLER = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island'] as const;
type Builder = ReturnType<typeof scenario>;

/** Seat 0's main phase with the Shapeshifter face down (the morph way), two Islands to turn it up, and whatever `place` adds. */
function main(place: (b: Builder) => Builder, islands = 2): ScenarioGame {
  const b = scenario({ seats: 2 })
    .define(shaper)
    .seat(0)
    .life(20)
    .battlefield('Island', { count: islands })
    .battlefield(SHAPER, { faceDown: 'morph' })
    .library(...FILLER);
  return place(b)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

const viewOf = (g: ScenarioGame) => g.view(0);

describe('whether to turn the face-down Shapeshifter up', () => {
  test('its gain is that of the best creature it could copy, not of its own 0/0 body', () => {
    const g = main((b) => b.seat(1).battlefield(ANGEL).seat(0));
    const view = viewOf(g);
    const down = view.battlefield.find((o) => o.id === g.id(SHAPER));
    expect(down?.ifFaceUp).toMatchObject({ power: 0, toughness: 0 });
    expect(turnUpGain(down as never) ?? 0).toBeLessThan(0);
    expect(turnUpGain(down as never, view) ?? 0).toBeGreaterThan(1);
  });

  test('with no other creature it would die as it is turned up: the gain is a loss', () => {
    const g = main((b) => b);
    const view = viewOf(g);
    const down = view.battlefield.find((o) => o.id === g.id(SHAPER));
    expect(turnUpGain(down as never, view) ?? 0).toBeLessThan(0);
  });

  test('the Casual agent turns it up for its morph cost when there is a creature to copy', async () => {
    const g = main((b) => b.seat(1).battlefield(ANGEL).seat(0));
    const action = await answer(g);
    expect(action).toEqual({ kind: 'turnFaceUp', object: g.id(SHAPER) });
    expectLegal(g, action);
  });

  test('and never when it is alone: it would enter as a 0/0 and die', async () => {
    const g = main((b) => b);
    const action = await answer(g);
    expect(action.kind).not.toBe('turnFaceUp');
    expectLegal(g, action);
  });

  test('and not to copy a 1/1: the creature it turns into must be better than the 2/2 it is', async () => {
    const g = main((b) => b.seat(1).battlefield('SYNTHETIC Vanilla 1/1').seat(0));
    const action = await answer(g);
    expect(action.kind).not.toBe('turnFaceUp');
  });
});

describe('what it copies as it is turned face up', () => {
  async function questionAfterTurnUp(place: (b: Builder) => Builder): Promise<ScenarioGame> {
    const g = main(place);
    g.act(0).turnFaceUp(SHAPER, { pay: true });
    g.expect.pending('choosePermanent', 0);
    return g;
  }

  test('the best creature on the battlefield, whoever controls it', async () => {
    const g = await questionAfterTurnUp((b) =>
      b.battlefield(BEARS).seat(1).battlefield(ANGEL).seat(0),
    );
    const action = await answer(g);
    expect(action).toEqual({ kind: 'choosePermanents', objects: [g.id(ANGEL)] });
    expectLegal(g, action);
  });

  test('not the creature that is big only by its counters: a copy has none (CR 707.2)', async () => {
    const g = await questionAfterTurnUp((b) =>
      b
        .battlefield(BEARS, { counters: { '+1/+1': 8 } })
        .seat(1)
        .battlefield(ANGEL)
        .seat(0),
    );
    const action = await answer(g);
    expect(action).toEqual({ kind: 'choosePermanents', objects: [g.id(ANGEL)] });
    expectLegal(g, action);
  });

  test('a face-up creature before a face-down one, which is a 2/2 and nothing else in the view', async () => {
    const g = await questionAfterTurnUp((b) =>
      b.battlefield(SPIDER, { faceDown: 'morph' }).battlefield('SYNTHETIC Vanilla 1/1'),
    );
    const action = await answer(g);
    expect(action).toEqual({
      kind: 'choosePermanents',
      objects: [g.id('SYNTHETIC Vanilla 1/1')],
    });
    expectLegal(g, action);
  });

  test('a face-down creature when it is the only one: a 2/2 beats a 0/0 that dies', async () => {
    const g = await questionAfterTurnUp((b) => b.battlefield(SPIDER, { faceDown: 'morph' }));
    const action = await answer(g);
    expect(action).toEqual({ kind: 'choosePermanents', objects: [g.id(SPIDER)] });
    expectLegal(g, action);
  });
});

describe('the ability that turns the copy face down', () => {
  /** The Shapeshifter cast face up as a copy of the Angel, on turn 3; walked to the upkeep of turn 5, its controller's, with its ability resolved and the question pending. */
  function atUpkeep(): ScenarioGame {
    const g = scenario({ seats: 2 })
      .define(shaper)
      .seat(0)
      .hand(SHAPER)
      .battlefield('Island', { count: 5 })
      .battlefield(ANGEL)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(SHAPER, { pay: true });
    g.passAll();
    g.act(0).choosePermanents(ANGEL);
    g.advanceTo('upkeep', { turn: 5 });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    return g;
  }

  test('the Casual agent declines it and keeps the copy', async () => {
    const g = atUpkeep();
    const action = await answer(g);
    expect(action).toEqual({ kind: 'declineOptional' });
    expectLegal(g, action);
  });

  test('every agent answers it legally', async () => {
    const g = atUpkeep();
    for (const agent of [new RandomLegalAgent({ seed: 3 }), new HeuristicAgent({ seed: 5 })]) {
      const a: Action = await answer(g, agent);
      expect(applyAction(g.state, 0, a).ok, agent.name).toBe(true);
    }
  });
});

describe('every agent answers the question legally', () => {
  test('turning it up, then what it copies', async () => {
    for (const agent of [
      new RandomLegalAgent({ seed: 3 }),
      new CasualAgent({ seed: 4 }),
      new HeuristicAgent({ seed: 6 }),
    ]) {
      const g = main((b) => b.battlefield(BEARS).seat(1).battlefield(ANGEL).seat(0));
      g.act(0).turnFaceUp(SHAPER, { pay: true });
      const a = await answer(g, agent);
      expect(a.kind, agent.name).toBe('choosePermanents');
      expect(applyAction(g.state, 0, a).ok, agent.name).toBe(true);
    }
  });

  test('the Heuristic agent on a main phase with the face-down Shapeshifter answers legally', async () => {
    const g = main((b) => b.seat(1).battlefield(ANGEL).seat(0));
    const a = await askHeuristic(g);
    expect(applyAction(g.state, 0, a).ok).toBe(true);
  });
});
