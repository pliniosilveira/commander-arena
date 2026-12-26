// The crack-back estimate and attack triggers that tap a blocker (`afterTaps` in src/heuristic-crack-back.ts): an
// attacker that reads "Whenever this creature attacks, tap target creature" takes one blocker away, the one whose
// loss lets the most damage through. Found by the blunder rate in a precon game (Octopus Umbra): the agent counted
// a blocker that the opponent's attack tapped, and died. The tapper is a SYNTHETIC card of the blunder suite.
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { afterTaps } from '../src/heuristic-crack-back';
import { TAPPER_BRUTE } from './blunders/cards';

const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';

function board(theirs: string[]) {
  const view = scenario()
    .define(TAPPER_BRUTE)
    .seat(0)
    .battlefield(V1, V5)
    .library('Island', { count: 10 })
    .seat(1)
    .battlefield(...theirs)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build()
    .view(0);
  const side = (seat: number) =>
    view.battlefield.filter((o) => o.controller === seat && o.types.includes('creature'));
  return { view, attackers: side(1), blockers: side(0) };
}

test('an attacker that taps a creature as it attacks leaves one blocker fewer', () => {
  const { view, attackers, blockers } = board([TAPPER_BRUTE.name, V3]);
  expect(afterTaps(view, attackers, blockers)).toHaveLength(1);
});

test('attackers with no such trigger leave the blockers as they are', () => {
  const { view, attackers, blockers } = board([V5, V3]);
  expect(afterTaps(view, attackers, blockers)).toEqual(blockers);
});
