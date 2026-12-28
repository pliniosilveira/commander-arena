// Ranks 2,500 to 3,000, group 6: Skirge Familiar, whose mana ability discards a card (CR 605.1a, 701.9). Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, made, real, settle, table, zoneNames } from './convert-2500-g2-helpers';

const SKIRGE = real('Skirge Familiar');
const BOLT = made({
  name: 'SYNTHETIC Black Bolt',
  manaCost: '{B}',
  typeLine: 'Instant',
  oracleText: 'You gain 3 life.',
});
const A = creature('Spare A', '', 1, 1);
const B = creature('Spare B', '', 1, 1);

const board = (hand: string[], seats = 3) =>
  table(
    [SKIRGE, BOLT, A, B],
    (s) =>
      s
        .seat(0)
        .hand(...hand)
        .battlefield(SKIRGE.name),
    seats,
  );

const discards = (g: ReturnType<typeof board>) => {
  const d = g.state.pending;
  if (d?.kind !== 'priority') return [];
  return d.options.flatMap((o) => (o.kind === 'activateAbility' ? [o] : []));
};

describe('Skirge Familiar', () => {
  test('one option for each card of the hand, and the named card is discarded for {B}', () => {
    const g = board([BOLT.name, A.name, B.name]);
    const options = discards(g);
    expect(options).toHaveLength(3);
    const wanted = options.find((o) => zoneNames(g, [o.discard as string])[0] === B.name);
    if (wanted === undefined) throw new Error('no option');
    g.act(0).choose({
      kind: 'activateAbility',
      source: wanted.source,
      abilityIndex: wanted.abilityIndex,
      color: wanted.color,
      ...(wanted.discard === undefined ? {} : { discard: wanted.discard }),
    });
    g.expect.zone(B.name, 'graveyard');
    g.expect.pool(0, 'B');
    g.act(0).cast(BOLT.name, { pay: true });
    settle(g);
    g.expect.life(0, 43);
    g.expect.invariants();
  });

  test('a card must be named when there are several, and nothing is offered with an empty hand', () => {
    const g = board([A.name, B.name]);
    const [one] = discards(g);
    if (one === undefined) throw new Error('no option');
    const tried = g.act(0).try.action({
      kind: 'activateAbility',
      source: one.source,
      abilityIndex: one.abilityIndex,
      color: one.color,
    });
    expect(tried.ok).toBe(false);
    expect(discards(board([]))).toHaveLength(0);
  });

  test('can be activated again and again, and the payment planner never discards for a spell', () => {
    const g = board([BOLT.name, A.name, B.name]);
    const d = g.state.pending;
    const spell = g.state.seats[0]?.hand.find((id) => zoneNames(g, [id])[0] === BOLT.name);
    expect(
      d?.kind === 'priority' && d.options.some((o) => o.kind === 'castSpell' && o.object === spell),
    ).toBe(false);
    for (let i = 0; i < 2; i += 1) {
      const option = discards(g).find((o) => zoneNames(g, [o.discard as string])[0] !== BOLT.name);
      if (option === undefined) throw new Error('no option');
      g.act(0).choose({
        kind: 'activateAbility',
        source: option.source,
        abilityIndex: option.abilityIndex,
        color: option.color,
        ...(option.discard === undefined ? {} : { discard: option.discard }),
      });
    }
    g.expect.pool(0, 'BB');
  });
});
