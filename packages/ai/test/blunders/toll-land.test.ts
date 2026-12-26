// Blunder suite (issue 624), the toll land: "When this land enters, sacrifice it unless you pay {1}" (Rupture Spire,
// Transguild Promenade). Found by the blunder rate (tools/ai/blunder-rate.ts) in precon games: the HeuristicAgent
// played it as its first land, and played it after tapping every land for a spell, with other lands in hand. Each
// time the land was sacrificed: the card and the land play of the turn for nothing.
//
// Convention of the blunder suite: see `abilities.test.ts`.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { playUntilPass } from './drive';

const TOLL = 'SYNTHETIC Toll Land'; // enters tapped; sacrifice it unless you pay {1}; {T}: Add {C}{C}
const V3 = 'SYNTHETIC Vanilla 3/3'; // {3}
const LIBRARY = { count: 10 } as const;

/** Seat 0 in its precombat main phase with `lands` untapped and `hand` in hand. */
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

type Game = ReturnType<typeof ownMain>;

/** The names of the lands seat 0 controls. */
const lands = (g: Game): string[] =>
  g
    .view(0)
    .battlefield.filter((o) => o.controller === 0 && o.types.includes('land'))
    .map((o) => o.name)
    .sort();

const graveyard = (g: Game): string[] => (g.view(0).seats[0]?.graveyard ?? []).map((o) => o.name);

describe('a land that is sacrificed unless {1} is paid', () => {
  test('as the first land it is not played: the Plains is', async () => {
    // Wrong to play the toll land: with no mana it is sacrificed as it enters.
    const g = ownMain([], [TOLL, 'Plains']);
    await playUntilPass(g, 0);
    expect(lands(g)).toEqual(['Plains']);
    expect(graveyard(g)).not.toContain(TOLL);
  });

  test('with a land to pay with, it is played and paid for', async () => {
    const g = ownMain(['Plains'], [TOLL]);
    await playUntilPass(g, 0);
    expect(lands(g)).toEqual(['Plains', TOLL].sort());
  });

  test('it is never played after every land was tapped for a spell', async () => {
    // Wrong to cast the 3/3 with all three lands and then play the toll land: nothing is left to pay {1}.
    const g = ownMain(['Plains', 'Plains', 'Plains'], [TOLL, V3]);
    await playUntilPass(g, 0);
    expect(graveyard(g)).not.toContain(TOLL);
  });
});
