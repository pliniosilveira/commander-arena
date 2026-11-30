// Blunder suite (issue 624), a land held back in the first main phase: the agent keeps a land it does not
// need in hand while a creature of its can attack (`planLand`), and its sorcery-speed abilities must not
// wait for that land. Equipment equipped after combat adds nothing to the attack it was for.
//
// Convention of the blunder suite: see `abilities.test.ts`.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { nameOf, type Played, playUntilPass } from './drive';

const BLADE = 'SYNTHETIC Blade'; // Equipped creature gets +2/+0. Equip {1}
const BEARS = 'Grizzly Bears';
const V1 = 'SYNTHETIC Vanilla 1/1';
const V2 = 'SYNTHETIC Vanilla 2/2';
const LIBRARY = { count: 10 } as const;

/**
 * Seat 0 in its precombat main phase, no land played yet: Grizzly Bears can attack, the blade is on a tapped
 * 1/1 that cannot, three Forests are untapped and `hand` is in hand. The opponent has no creature.
 */
function ownMain(hand: string[]) {
  return scenario()
    .seat(0)
    .battlefield(V1, { tapped: true })
    .battlefield(BLADE, { attachedTo: V1 })
    .battlefield(BEARS, 'Forest', 'Forest', 'Forest')
    .hand(...hand)
    .library('Island', LIBRARY)
    .seat(1)
    .library('Island', LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
}

const equips = (g: ReturnType<typeof ownMain>, played: Played): string[] =>
  played.actions.flatMap((a) => (a.kind === 'activate' ? [nameOf(g, a.object)] : []));

describe('a land held back for combat does not stop a sorcery-speed ability', () => {
  test('nothing else in hand: the blade moves from the tapped 1/1 to Grizzly Bears before combat', async () => {
    // Wrong to pass here: the opponent has no creature, the held Forest's mana is not needed, and an equip
    // after combat adds nothing to the attack.
    const g = ownMain(['Forest']);
    expect(equips(g, await playUntilPass(g, 0))).toEqual([BLADE]);
  });

  test('after the planned 2/2, the last open Forest moves the blade to Grizzly Bears before combat', async () => {
    // Wrong to pass here: the plan's play-out never moves an attached Equipment, the held Forest's mana is
    // not needed, and an equip after combat adds nothing to the attack.
    const g = ownMain(['Forest', V2]);
    const played = await playUntilPass(g, 0);
    expect(played.cast).toEqual([V2]);
    expect(equips(g, played)).toEqual([BLADE]);
  });
});
