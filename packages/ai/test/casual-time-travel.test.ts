// CasualAgent's answers to time travel (CR 701.56a) and to Clockspinning's counter change (CR 122.1, 608.2d): its own suspended cards lose time, and the game goes on.
import type { ChooseOptionDecision, GameView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { chooseCounterChangeOption } from '../src/casual-counter-change';
import { answer } from './casual-helpers';

const BEAR = 'SYNTHETIC Suspend Bear';
const STEP = 'SYNTHETIC Time Step';
const FILLER = ['Plains', 'Plains', 'Plains'] as const;

describe('time travel', () => {
  test('both answers are legal and finish the resolution', async () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...FILLER)
      .hand(STEP)
      .battlefield('Island', { count: 2 })
      .exile(BEAR, { label: 'mine', counters: { time: 3 } })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(STEP, { pay: true });
    g.passAll();
    for (let i = 0; i < 2 && g.state.pending?.kind === 'choosePermanent'; i++) {
      g.choose(await answer(g));
    }
    expect(g.state.pending?.kind).not.toBe('choosePermanent');
    expect(g.state.objects[g.id('mine')]?.counters.time).toBe(2);
  });
});

describe('chooseCounterChangeOption', () => {
  const asking = (options: string[]) =>
    ({ kind: 'chooseOption', seat: 0, source: 'o9', options }) as unknown as ChooseOptionDecision;
  const view = (zone: 'exile' | 'battlefield', player: number) =>
    ({
      stack: [{ id: 'o9', targets: [{ kind: 'object', id: 'o1' }] }],
      battlefield: zone === 'battlefield' ? [{ id: 'o1', controller: player }] : [],
      exile: zone === 'exile' ? [{ id: 'o1', owner: player }] : [],
    }) as unknown as GameView;
  const time = ['Remove a time counter', 'Put another time counter'];

  test("takes time off its own suspended card and adds it to an opponent's", () => {
    expect(chooseCounterChangeOption(view('exile', 0), asking(time))).toMatchObject({
      option: 'Remove a time counter',
    });
    expect(chooseCounterChangeOption(view('exile', 1), asking(time))).toMatchObject({
      option: 'Put another time counter',
    });
  });

  test('grows its own helpful counter and shrinks a harmful one', () => {
    const plus = ['Remove a +1/+1 counter', 'Put another +1/+1 counter'];
    const minus = ['Remove a -1/-1 counter', 'Put another -1/-1 counter'];
    expect(chooseCounterChangeOption(view('battlefield', 0), asking(plus))).toMatchObject({
      option: 'Put another +1/+1 counter',
    });
    expect(chooseCounterChangeOption(view('battlefield', 0), asking(minus))).toMatchObject({
      option: 'Remove a -1/-1 counter',
    });
    expect(chooseCounterChangeOption(view('battlefield', 1), asking(plus))).toMatchObject({
      option: 'Remove a +1/+1 counter',
    });
  });
});
