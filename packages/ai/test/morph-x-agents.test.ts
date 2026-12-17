// The agents and a morph cost with an {X} (CR 702.37e, 107.3; Bane of the Living): turning a face-down permanent face up asks for X (a `chooseX` of purpose `turnFaceUp`), and every
// agent answers it legally so no game stalls; the Casual agent picks the X that shrinks what its opponents have without killing more of its own, or no X when nothing is gained.
// Cards are SYNTHETIC (the engine's synthetic-morph-x.ts).
import { applyAction, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, GreedyAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { answer, expectLegal } from './casual-helpers';
import { CTX } from './helpers';

const SWEEPER = 'SYNTHETIC Morph X Sweeper'; // {2}{B}{B} 4/3, morph {X}{B}{B}: all creatures get -X/-X
const HEALER = 'SYNTHETIC Megamorph X Healer'; // {2}{G} 2/2, megamorph {X}{G}: you gain X life
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
type Builder = ReturnType<typeof scenario>;

function asking(
  mine: (b: Builder) => Builder,
  theirs: (b: Builder) => Builder = (b) => b,
  card = SWEEPER,
  x = true,
) {
  const g = theirs(
    mine(
      scenario()
        .seat(0)
        .life(20)
        .library(...FILLER),
    )
      .seat(1)
      .life(20)
      .library(...FILLER),
  )
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).turnFaceUp(card);
  expect(g.state.pending?.kind).toBe(x ? 'chooseX' : 'payMana');
  return g;
}

const mine = (b: Builder) =>
  b.seat(0).battlefield('Swamp', { count: 5 }).seat(0).battlefield(SWEEPER, { faceDown: 'morph' });

describe('the agents answer the X of a morph cost', () => {
  test('the Casual agent shrinks enough to kill the small creatures of the opponent, and no more', async () => {
    const g = asking(mine, (b) => b.battlefield('Llanowar Elves').battlefield('Grizzly Bears'));
    const action = await answer(g);
    // X = 2 kills the 1/1 and the 2/2; X = 3 would kill its own creature (3 toughness face up) as well.
    expect(action).toEqual({ kind: 'chooseX', value: 2 });
    expectLegal(g, action);
  });

  test('the Casual agent does not shrink when it would only hurt itself', async () => {
    const g = asking(
      (b) => mine(b).seat(0).battlefield('Serra Angel'),
      (b) => b.battlefield('Wall of Stone'),
    );
    const action = await answer(g);
    expect(action).toEqual({ kind: 'chooseX', value: 0 });
    expectLegal(g, action);
  });

  test('a card whose X is something else gets all the X on offer', async () => {
    const g = asking(
      (b) =>
        b
          .seat(0)
          .battlefield('Forest', { count: 4 })
          .seat(0)
          .battlefield(HEALER, { faceDown: 'morph' }),
      (b) => b,
      HEALER,
    );
    const action = await answer(g);
    expect(action).toEqual({ kind: 'chooseX', value: 3 });
  });

  test('every agent answers legally', async () => {
    const g = asking(mine, (b) => b.battlefield('Grizzly Bears'));
    for (const agent of [
      new GreedyAgent({ seed: 3 }),
      new RandomLegalAgent({ seed: 4 }),
      new HeuristicAgent({ seed: 5 }),
    ]) {
      expectLegal(g, await answer(g, agent));
    }
  });
});

describe('a game with the face-down permanent', () => {
  test('two Casual agents play on: the creature is turned face up, X is answered and nothing stalls', async () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield('Swamp', { count: 5 })
      .battlefield(SWEEPER, { faceDown: 'morph' })
      .seat(1)
      .life(20)
      .library(...FILLER)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    let state = g.state;
    const agents = [new CasualAgent({ seed: 1 }), new CasualAgent({ seed: 2 })];
    let asked = false;
    for (let i = 0; i < 60 && state.pending !== null && state.result === null; i += 1) {
      const pending = state.pending;
      const view = getView(state, pending.seat);
      if (view.pending === null) throw new Error('the seat does not see its decision');
      if (pending.kind === 'chooseX' && pending.purpose === 'turnFaceUp') asked = true;
      const action = await agents[pending.seat]?.decide(view, view.pending, CTX);
      if (action === undefined) throw new Error('no agent');
      const result = applyAction(state, pending.seat, action);
      if (!result.ok) throw new Error(`${JSON.stringify(action)}: ${result.error}`);
      state = result.state;
    }
    const sweeper = Object.values(state.objects).find(
      (o) =>
        o.zone === 'battlefield' &&
        o.owner === 0 &&
        o.faceDown === undefined &&
        o.card !== null &&
        o.turnedUpX !== undefined,
    );
    expect(asked).toBe(true);
    expect(sweeper).toBeDefined();
  });
});
