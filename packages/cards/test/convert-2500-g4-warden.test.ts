// Warden of the Grove: its REAL Oracle text through the grammar with no override, played through applyAction. Endure X (CR 701.63): counters on the entering creature or a Spirit of that size.
import { applyAction, getLegalActions } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table } from './convert-2500-g2-helpers';

const WARDEN = real('Warden of the Grove');
const BEAR = creature('Bear', '', 2, 2, '{0}');
const KILL = spell('Kill', 'Destroy target creature.');

const objects = (g: ReturnType<typeof table>) =>
  g.state.battlefield.map((id) => g.state.objects[id]);
const nameOf = (g: ReturnType<typeof table>, card: `c${number}` | null | undefined) =>
  card == null
    ? undefined
    : g.state.definitions[g.state.cards[card]?.definition ?? -1]?.faces[0]?.name;
const bear = (g: ReturnType<typeof table>) =>
  objects(g).find((o) => nameOf(g, o?.card) === BEAR.name);
const spirits = (g: ReturnType<typeof table>) => objects(g).filter((o) => o?.card === null);

function enter(seats: number, counters: number) {
  const g = table(
    [WARDEN, BEAR, KILL],
    (b) =>
      b
        .seat(0)
        .battlefield(WARDEN.name, { counters: { '+1/+1': counters } })
        .hand(BEAR.name, KILL.name),
    seats,
  );
  g.act(0).cast(BEAR.name, { pay: true });
  for (let i = 0; i < seats; i += 1) g.act(i as 0).pass();
  return g;
}

function resolveTrigger(g: ReturnType<typeof table>, seats: number) {
  for (let i = 0; i < seats; i += 1) g.act(i as 0).pass();
}

describe('Warden of the Grove', () => {
  test.each([3, 4])('%i seats: the entering creature takes the counters', (seats) => {
    const g = enter(seats, 2);
    resolveTrigger(g, seats);
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    g.act(0).chooseOption('2 +1/+1 counters');
    settle(g);
    expect(bear(g)?.counters['+1/+1']).toBe(2);
    expect(spirits(g)).toHaveLength(0);
  });

  test('the computer players are offered only answers the engine takes (both options)', () => {
    const g = enter(3, 2);
    resolveTrigger(g, 3);
    const actions = getLegalActions(g.state, 0);
    const choices = actions.filter((a) => a.kind === 'chooseOption');
    expect(choices).toHaveLength(2);
    for (const action of choices) expect(applyAction(g.state, 0, action).ok).toBe(true);
  });

  test('or a white Spirit of that size', () => {
    const g = enter(3, 2);
    resolveTrigger(g, 3);
    g.act(0).chooseOption('a 2/2 white Spirit creature token');
    settle(g);
    expect(bear(g)?.counters['+1/+1'] ?? 0).toBe(0);
    expect(spirits(g)).toHaveLength(1);
  });

  test('a creature gone before it resolves leaves only the Spirit', () => {
    const g = enter(3, 2);
    g.act(0).cast(KILL.name, { targets: [BEAR.name], pay: true });
    settle(g);
    expect(bear(g)).toBeUndefined();
    expect(spirits(g)).toHaveLength(1);
  });

  test('a Warden gone before it resolves uses the counters it last had', () => {
    const g = enter(3, 3);
    g.act(0).cast(KILL.name, { targets: [WARDEN.name], pay: true });
    for (let i = 0; i < 3; i += 1) g.act(i as 0).pass();
    resolveTrigger(g, 3);
    g.act(0).chooseOption('3 +1/+1 counters');
    settle(g);
    expect(bear(g)?.counters['+1/+1']).toBe(3);
  });

  test('X is 0: nothing happens, no question', () => {
    const g = enter(3, 0);
    resolveTrigger(g, 3);
    expect(g.state.pending?.kind).toBe('priority');
    expect(spirits(g)).toHaveLength(0);
  });

  test('a counter at my end step', () => {
    const g = table([WARDEN], (b) => b.seat(0).battlefield(WARDEN.name));
    g.advanceTo('end');
    settle(g);
    expect(objects(g)[0]?.counters['+1/+1']).toBe(1);
  });
});
