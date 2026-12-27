// Expropriate (CR 701.38a): the vote, the extra turns for the time votes and the control of a permanent of each money voter.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { creature, real, settle, zoneNames } from './convert-2500-g2-helpers';

const EXPROPRIATE = real('Expropriate');
const small = creature('Small', '', 1, 1);
const big = creature('Big', '', 5, 5, '{5}');
const mine = creature('Mine', '', 2, 2);

const cast = (votes: readonly ['time' | 'money', 'time' | 'money', 'time' | 'money']) => {
  const g = scenario({ seats: 3 })
    .define(EXPROPRIATE)
    .define(small)
    .define(big)
    .define(mine)
    .seat(0)
    .hand(EXPROPRIATE.name)
    .battlefield(...Array(9).fill('Island'), mine.name)
    .library('Plains', 'Plains', 'Plains', 'Plains')
    .seat(1)
    .battlefield(small.name, big.name)
    .library('Plains', 'Plains', 'Plains', 'Plains')
    .seat(2)
    .battlefield(small.name)
    .library('Plains', 'Plains', 'Plains', 'Plains')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(EXPROPRIATE.name, { pay: true });
  settle(g);
  for (const vote of votes) {
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    if (d !== null && d !== undefined) g.act(d.seat).chooseOption(vote);
  }
  return g;
};

const controlled = (g: ReturnType<typeof cast>, seat: number) =>
  g
    .view(0)
    .battlefield.filter((o) => o.controller === seat)
    .map((o) => o.name);

describe('Expropriate', () => {
  test('a money vote: the caster chooses a permanent the voter owns and gains control of it (CR 701.38a, 108.3)', () => {
    const g = cast(['time', 'money', 'time']);
    const d = g.state.pending;
    expect(d).toMatchObject({ kind: 'choosePermanent', seat: 0, gainsControl: true });
    if (d?.kind !== 'choosePermanent') return;
    expect(zoneNames(g, d.legal).sort()).toEqual([big.name, small.name].sort());
    const chosen = d.legal.find((id) => zoneNames(g, [id])[0] === big.name);
    g.act(0).choose({ kind: 'choosePermanents', objects: chosen === undefined ? [] : [chosen] });
    settle(g);
    expect(controlled(g, 0)).toContain(big.name);
    g.expect.zone(EXPROPRIATE.name, 'exile', { seat: 0 });
    expect(g.state.extraTurns?.length ?? 0).toBeGreaterThan(0);
    g.expect.invariants();
  });

  test('time votes give an extra turn each and no permanent is taken', () => {
    const g = cast(['time', 'time', 'time']);
    settle(g);
    expect(g.state.pending?.kind).toBe('priority');
    expect(controlled(g, 0)).not.toContain(big.name);
    expect(g.state.extraTurns?.length).toBe(3);
  });
});
