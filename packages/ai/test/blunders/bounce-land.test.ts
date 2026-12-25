// Blunder suite (issue 624), the bounce land: "When this land enters, return a land you control to its owner's hand".
// Found by the blunder rate (tools/ai/blunder-rate.ts) in a precon game: with one untapped Plains on the battlefield the
// HeuristicAgent played its bounce land and returned the bounce land itself, turn after turn, so it never had a
// second land while it held three others.
//
// Convention of the blunder suite: see `abilities.test.ts`.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { playUntilPass } from './drive';

const BOUNCE = 'SYNTHETIC Bounce Land'; // enters tapped; returns a land you control; {T}: Add {G}{U}
const V5 = 'SYNTHETIC Vanilla 5/5'; // {5}
const LIBRARY = { count: 10 } as const;

/** Seat 0 in its precombat main phase with `lands` untapped and the bounce land as the only land in hand. */
function ownMain(lands: string[]) {
  return scenario()
    .seat(0)
    .battlefield(...lands)
    .hand(BOUNCE, V5)
    .library('Island', LIBRARY)
    .seat(1)
    .library('Island', LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
}

/** The names of the lands seat 0 controls. */
const lands = (g: ReturnType<typeof ownMain>): string[] =>
  g
    .view(0)
    .battlefield.filter((o) => o.controller === 0 && o.types.includes('land'))
    .map((o) => o.name)
    .sort();

describe('the land a bounce land returns', () => {
  test('with one untapped land, the other land goes back, never the bounce land itself', async () => {
    // Wrong to return the bounce land: the land play is spent and nothing changed. Returning the Plains keeps a land
    // that makes two mana, and the Plains is played again next turn.
    const g = ownMain(['Plains']);
    const played = await playUntilPass(g, 0);
    expect(played.actions.some((a) => a.kind === 'playLand')).toBe(true);
    expect(lands(g)).toEqual([BOUNCE]);
  });

  test('with several lands it still keeps the bounce land', async () => {
    const g = ownMain(['Plains', 'Forest', 'Island']);
    await playUntilPass(g, 0);
    expect(lands(g)).toContain(BOUNCE);
    expect(lands(g)).toHaveLength(3);
  });
});
