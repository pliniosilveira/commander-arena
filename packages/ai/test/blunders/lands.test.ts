// Blunder suite (issue 624), the land drop: which land the HeuristicAgent (seat 0) plays when its hand holds
// several, found in games against the Claude opponent (issue 624). A land whose mana ability may be activated
// only with enough lands (CR 602.5b) makes no mana before then.
//
// Convention of the blunder suite: see `abilities.test.ts`.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { type Played, playUntilPass } from './drive';

const TEMPLE = 'SYNTHETIC Temple'; // {T}: Add {C}{C}. Activate only if you control five or more lands.
const V1 = 'SYNTHETIC Vanilla 1/1'; // {1}
const V3 = 'SYNTHETIC Vanilla 3/3'; // {3}
const V5 = 'SYNTHETIC Vanilla 5/5'; // {5}
const LIBRARY = { count: 10 } as const;

/** Seat 0 in its precombat main phase, no land played yet, `lands` untapped and `hand` in hand. */
function ownMain(lands: string[], hand: string[]) {
  return scenario()
    .seat(0)
    .battlefield(...lands)
    .hand(...hand)
    .library('Island', LIBRARY)
    .seat(1)
    .library('Island', LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
}

/** The agent plays until it passes; the name of the land it played (read before it moved) and what it cast. */
async function play(g: ReturnType<typeof ownMain>): Promise<{ land: string } & Played> {
  const names = new Map((g.view(0).seats[0]?.hand ?? []).map((o) => [o.id, o.name]));
  const played = await playUntilPass(g, 0);
  const land = played.actions.find((a) => a.kind === 'playLand');
  return { ...played, land: land === undefined ? 'none' : (names.get(land.object) ?? '?') };
}

describe('a land that makes mana only with five or more lands', () => {
  test('as the third land it is not played over a Swamp that casts the 3/3', async () => {
    // Wrong to play the temple here: with three lands it makes no mana, so only the 1/1 is cast; the Swamp casts the 3/3.
    const g = ownMain(['Swamp', 'Swamp'], [TEMPLE, 'Swamp', V3, V1]);
    const played = await play(g);
    expect(played.land).toBe('Swamp');
    expect(played.cast).toContain(V3);
  });

  test('as the fifth land it is played: its two mana cast the 5/5 and the 1/1', async () => {
    // Wrong to play the Swamp here: five lands make the temple's {C}{C} usable, six mana cast both creatures.
    const g = ownMain(['Swamp', 'Swamp', 'Swamp', 'Swamp'], [TEMPLE, 'Swamp', V5, V1]);
    const played = await play(g);
    expect(played.land).toBe(TEMPLE);
    expect([...played.cast].sort()).toEqual([V1, V5].sort());
  });
});
