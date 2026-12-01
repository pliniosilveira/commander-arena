// Blunder suite (issue 624), abilities against the opponent's answer: in its first main phase the agent (seat 0)
// has spare mana and two sorcery-speed abilities, a +1/+1 counter for Grizzly Bears or a 1/1 Servo token, and the
// opponent's deck is known (SPEC A31): every card it may hold is the same answer. The ranking of the abilities plays
// each one out through the opponent's turn, where the opponent casts what it holds by a fixed rule (removal at the
// best creature, a wipe when behind, else a creature), so a counter on the creature its removal will kill is worth
// less than a token that stays, and nothing changes when the opponent holds no answer.
//
// Convention of the blunder suite: see `abilities.test.ts`.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { GROWTH_ALTAR, LIBRARY_LAMP, SERVO_WORKS } from './cards';
import { nameOf, playUntilPass } from './drive';

const WRATH = 'SYNTHETIC Wrath'; // Destroy all creatures.
const LIBRARY = { count: 10 } as const;

/**
 * Seat 0 in its precombat main phase with its land played: `mine` beside Grizzly Bears and `lands` Forests, nothing
 * in hand; the opponent at 20 with no creature, `landCount` `theirLands` untapped, and three `theirs` in hand and ten in its library.
 */
function main(
  mine: CardDefinition[],
  lands: number,
  theirs: string,
  theirLands: string,
  landCount = 4,
): ReturnType<ReturnType<typeof scenario>['build']> {
  let b = scenario();
  for (const d of mine) b = b.define(d);
  b = b.seat(0).battlefield(...mine.map((d) => d.name), 'Grizzly Bears');
  b = b.battlefield('Forest', { count: lands }).landsPlayed(1).library('Island', LIBRARY).seat(1);
  b = b.life(20).hand(theirs, theirs, theirs).battlefield(theirLands, { count: landCount });
  return b.library(theirs, LIBRARY).at('precombatMain', { active: 0 }).build();
}

/** The names of the permanents whose abilities the agent activated before it passed. */
async function used(g: ReturnType<typeof main>): Promise<string[]> {
  const played = await playUntilPass(g, 0);
  return played.actions.flatMap((a) => (a.kind === 'activate' ? [nameOf(g, a.object)] : []));
}

describe("a counter on the creature the opponent's removal will kill is worth less than a token", () => {
  test('every card the opponent may hold is Murder: the Servo is made, not a counter on Grizzly Bears', async () => {
    // Wrong to grow the Bears here: Murder kills them on the opponent's turn with the counter, and the Servo stays.
    const g = main([SERVO_WORKS, GROWTH_ALTAR], 2, 'Murder', 'Swamp', 3);
    expect(await used(g)).toEqual([SERVO_WORKS.name]);
  });

  test('the opponent holds only lands: the counter goes on Grizzly Bears', async () => {
    // Wrong to change the choice here: the opponent has no answer, so nothing it casts can take the counter away.
    const g = main([SERVO_WORKS, GROWTH_ALTAR], 2, 'Island', 'Swamp');
    expect(await used(g)).toEqual([GROWTH_ALTAR.name]);
  });
});

describe("a creature is not made into the opponent's wipe", () => {
  test('every card the opponent may hold is a Wrath: no Servo is made', async () => {
    // Wrong to make a Servo here: the opponent is behind on board and its Wrath kills the token on its turn.
    const g = main([SERVO_WORKS, LIBRARY_LAMP], 3, WRATH, 'Plains');
    expect(await used(g)).not.toContain(SERVO_WORKS.name);
  });

  test('the opponent holds only lands: the Servo is made', async () => {
    // Wrong to keep the mana here: the opponent has no answer, and the token adds to the board for good.
    const g = main([SERVO_WORKS, LIBRARY_LAMP], 3, 'Plains', 'Plains');
    expect(await used(g)).toContain(SERVO_WORKS.name);
  });
});
