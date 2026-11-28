// CasualAgent and HeuristicAgent with a permanent that chose a player secretly (SYNTHETIC Stalking Cat, CR 701.20a, 602.2b, 608.2b): the agent picks an opponent when the creature enters, and
// when a creature of that player attacks it reveals the choice and exiles that creature; a creature of another opponent, or one that attacks a planeswalker, is left alone. The choice is read
// from the agent's own view only (`ObjectView.secretChoice`).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent } from '../src/index';
import { answer } from './casual-helpers';

const CAT = 'SYNTHETIC Stalking Cat';
const BEARS = 'Grizzly Bears';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';

const AGENTS = [
  ['CasualAgent', () => new CasualAgent({ seed: 1 })],
  ['HeuristicAgent', () => new HeuristicAgent({ seed: 1 })],
] as const;

/** Seat 0 has the Cat, with `chose` as its secret choice (made as it entered), and a planeswalker; seat 1 and seat 2 each have Bears. It is seat `active`'s declare attackers step. */
function game(chose: 1 | 2, active: 1 | 2, target: 'player' | 'walker') {
  const g = scenario({ seats: 3 })
    .seat(0)
    .hand(CAT)
    .battlefield('Plains', { count: 3 })
    .battlefield(WALKER, { label: 'walker' })
    .library('Plains', { count: 8 })
    .seat(1)
    .battlefield(BEARS, { label: 'b1' })
    .library('Plains', { count: 8 })
    .seat(2)
    .battlefield(BEARS, { label: 'b2' })
    .library('Plains', { count: 8 })
    .at('precombatMain', { active: 0, turn: 4 })
    .build();
  g.act(0).cast(CAT, { pay: true });
  g.passAll();
  g.passAll();
  g.act(0).chooseOption(`seat:${chose}`);
  while (g.state.turn.activeSeat !== active) g.advanceTo('precombatMain', { turn: 'next' });
  g.advanceTo('declareAttackers', { attack: false });
  g.act(active).declareAttackers([
    { attacker: `b${active}`, target: target === 'player' ? { player: 0 } : 'walker' },
  ]);
  while (g.deciding !== 0) g.pass();
  return g;
}

describe.each(AGENTS)('%s with a permanent that chose a player secretly', (_name, make) => {
  test('a creature of the chosen player attacks it: the agent reveals the choice and exiles that creature', async () => {
    const g = game(2, 2, 'player');
    const first = await answer(g, make());
    expect(first).toMatchObject({ kind: 'activate', object: g.id(CAT) });
    g.act(0).choose(first);
    const asked = await answer(g, make());
    expect(asked).toMatchObject({ kind: 'chooseTargets', targets: [{ id: g.id('b2') }] });
    g.act(0).choose(asked);
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 2 });
    g.expect.invariants();
  });

  test('a creature of another opponent attacks it: the one use is kept', async () => {
    const g = game(2, 1, 'player');
    const a = await answer(g, make());
    expect(a.kind).toBe('pass');
  });

  test('a creature of the chosen player attacks a planeswalker: not attacking you, so nothing is exiled', async () => {
    const g = game(2, 2, 'walker');
    const a = await answer(g, make());
    expect(a.kind).toBe('pass');
  });
});

test('the agent picks one of the opponents when the creature enters', async () => {
  const g = scenario({ seats: 3 })
    .seat(0)
    .hand(CAT)
    .battlefield('Plains', { count: 3 })
    .library('Plains', { count: 4 })
    .seat(1)
    .library('Plains', { count: 4 })
    .seat(2)
    .library('Plains', { count: 4 })
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(CAT, { pay: true });
  g.passAll();
  g.passAll();
  const a = await answer(g);
  expect(a.kind).toBe('chooseOption');
  if (a.kind === 'chooseOption') expect(['seat:1', 'seat:2']).toContain(a.option);
  g.act(0).choose(a);
  expect(g.view(0).battlefield.find((o) => o.id === g.id(CAT))?.secretChoice).toBeDefined();
  g.expect.invariants();
});
