// tools/ai/blunders/wasted-play.ts: a play is 'wasted' when the turn ends the same without it, apart from what it
// cost. The "agent" is a fixed plan (cast this card, aim it there, attack or not), so the cases test the detector and
// never the HeuristicAgent. Cards: the engine's SYNTHETIC fixtures, Murder and Lightning Bolt.

import {
  type Action,
  type GameState,
  getLegalActions,
  getView,
  type SeatId,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import type { Decide } from './detectors.ts';
import { wastedPlay, worthTrying } from './wasted-play.ts';

const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const FLIER = 'SYNTHETIC Flier 1/1'; // flying
const MURDER = 'Murder'; // instant {1}{B}{B}: destroy target creature
const BOLT = 'Lightning Bolt'; // instant {R}: 3 damage to any target
const DUEL = 'SYNTHETIC Duel'; // {1}{G}: target creature you control fights target creature you don't control

/** Seat 0 in its first main phase with `hand`, five lands of `land`, and the creatures given (none is summoning sick). */
function position(
  hand: string,
  land: string,
  mine: readonly string[],
  theirs: readonly string[],
): GameState {
  return scenario()
    .seat(0)
    .hand(hand)
    .battlefield(land, { count: 5 })
    .battlefield(...mine)
    .library('Island', { count: 10 })
    .seat(1)
    .battlefield(...theirs)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build().state;
}

interface Aim {
  readonly name: string;
  readonly at: SeatId;
}

/**
 * An agent that casts `card` once, aims at the creatures `aims` in the order the engine asks, attacks with everything
 * when `attack` is set, and otherwise takes the first answer.
 */
function plan(card: string | null, aims: readonly Aim[] = [], attack = false): Decide {
  let cast = false;
  const left = [...aims];
  return async (state, seat) => {
    const legal = getLegalActions(state, seat).filter(
      (a) => a.kind !== 'concede' && a.kind !== 'cancel',
    );
    const view = getView(state, seat);
    const d = state.pending;
    if (d?.kind === 'priority') {
      if (cast || card === null) return { kind: 'pass' };
      cast = true;
      const hand = view.seats.find((s) => s.id === seat)?.hand ?? [];
      const id = hand.find((o) => o.name === card)?.id;
      return legal.find((a) => a.kind === 'castSpell' && a.object === id) ?? { kind: 'pass' };
    }
    if (d?.kind === 'declareAttackers') {
      const attacks = attack
        ? d.candidates.flatMap((c) =>
            c.targets[0] === undefined ? [] : [{ attacker: c.attacker, target: c.targets[0] }],
          )
        : [];
      return { kind: 'declareAttackers', attacks };
    }
    if (d?.kind === 'targets') {
      const aim = left[0];
      const id = view.battlefield.find((o) => o.name === aim?.name && o.controller === aim?.at)?.id;
      const aimed = legal.find(
        (a: Action) => id !== undefined && JSON.stringify(a).includes(`"${id}"`),
      );
      if (aimed !== undefined) {
        left.shift();
        return aimed;
      }
    }
    return legal[0] ?? { kind: 'pass' };
  };
}

test('damage that kills nothing and is gone at the end of the turn: the spell was wasted', async () => {
  const s = position(BOLT, 'Mountain', [], [V5]);
  const found = await wastedPlay(s, 0, plan(BOLT, [{ name: V5, at: 1 }]));
  expect(found.kind).toBe('wasted');
  expect(found.lost).toEqual([`${BOLT} left the hand`]);
});

test('damage that kills the creature is fine', async () => {
  const s = position(BOLT, 'Mountain', [], [V3]);
  expect((await wastedPlay(s, 0, plan(BOLT, [{ name: V3, at: 1 }]))).kind).toBe('fine');
});

test('a fight that only loses the creature of the agent: the spell and the creature were wasted', async () => {
  const s = position(DUEL, 'Forest', [V3], [V5]);
  const found = await wastedPlay(
    s,
    0,
    plan(DUEL, [
      { name: V3, at: 0 },
      { name: V5, at: 1 },
    ]),
  );
  expect(found.kind).toBe('wasted');
  expect(found.lost).toEqual([`${V3} left the battlefield`, `${DUEL} left the hand`]);
});

test('a fight the creature of the agent wins is fine', async () => {
  const s = position(DUEL, 'Forest', [V5], [V3]);
  const found = await wastedPlay(
    s,
    0,
    plan(DUEL, [
      { name: V5, at: 0 },
      { name: V3, at: 1 },
    ]),
  );
  expect(found.kind).toBe('fine');
});

test("a play that only cost something right away is 'self-harm', before the turn is played on", async () => {
  const s = position(MURDER, 'Swamp', [V3], [V5]);
  const found = await wastedPlay(s, 0, plan(MURDER, [{ name: V3, at: 0 }]));
  expect(found.kind).toBe('self-harm');
  expect(found.lost).toEqual([`${V3} left the battlefield`, `${MURDER} left the hand`]);
});

test('damage before an attack is fine when one block makes it count', async () => {
  // The 5/5 with 3 damage dies if it blocks the 3/3, and lives without the damage: that block tells the two turns apart.
  const s = position(BOLT, 'Mountain', [V3], [V5]);
  const found = await wastedPlay(s, 0, plan(BOLT, [{ name: V5, at: 1 }], true));
  expect(found.kind).toBe('fine');
});

test('damage before an attack is wasted when no block makes it count', async () => {
  // The 5/5 with 3 damage survives the 1/1 too, blocked or not, so the turn ends the same whatever the opponent does.
  const s = position(BOLT, 'Mountain', [V1], [V5]);
  const found = await wastedPlay(s, 0, plan(BOLT, [{ name: V5, at: 1 }], true));
  expect(found.kind).toBe('wasted');
  expect(found.lost).toEqual([`${BOLT} left the hand`]);
});

test('the blockers worth trying: one of each kind, and of the plain ones only the biggest', () => {
  const s = position(BOLT, 'Mountain', [], [V3, V3, V1, V5, FLIER, FLIER]);
  const view = getView(s, 1);
  const theirs = view.battlefield.filter((o) => o.controller === 1 && o.types.includes('creature'));
  const names = worthTrying(theirs).map((o) => o.name);
  expect(names.sort()).toEqual([FLIER, V5].sort());
});

test("removal on the opponent's commander is fine: where it goes is their choice, and either way it left", async () => {
  const s = scenario()
    .seat(0)
    .hand(MURDER)
    .battlefield('Swamp', { count: 5 })
    .library('Island', { count: 10 })
    .seat(1)
    .battlefield(V5, { commander: true })
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build().state;
  expect((await wastedPlay(s, 0, plan(MURDER, [{ name: V5, at: 1 }]))).kind).toBe('fine');
});

test('with eight cards in hand the spell is not a loss: without it a card is discarded at the end of the turn', async () => {
  const s = scenario()
    .seat(0)
    .hand(BOLT, ...Array.from({ length: 7 }, () => 'Island'))
    .battlefield('Mountain', { count: 5 })
    .library('Island', { count: 10 })
    .seat(1)
    .battlefield(V5)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build().state;
  expect((await wastedPlay(s, 0, plan(BOLT, [{ name: V5, at: 1 }]))).kind).toBe('fine');
});

test('doing nothing is not a play', async () => {
  const s = position(MURDER, 'Swamp', [V3], [V5]);
  expect((await wastedPlay(s, 0, plan(null))).kind).toBe('pass');
});
