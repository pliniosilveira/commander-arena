// Blunder suite (issue 624), abilities before combat: in its first main phase the agent (seat 0) has spare mana
// and several activated abilities, and one of them changes the attack that follows (an Equipment moved onto the
// creature that can attack, a pump that can be used only now, evasion against the only blocker). The ranking of
// its abilities plays each one out with the agent's attack and the opponent's blocks, so an ability that wins the
// combat is not ranked below one that only adds to the board, and one that changes nothing in the combat is not
// preferred to one that does something. The play-out goes on through the opponent's attack, so a creature tapped
// for an ability is missing as a blocker there.
//
// Convention of the blunder suite: see `abilities.test.ts`.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { HASTE_SPURS, SCRY_ORB, SERVO_WORKS, STUDY_SAGE, WAR_DRUM } from './cards';
import { nameOf, playTurn, playUntilPass } from './drive';

const BLADE = 'SYNTHETIC Blade'; // Equipped creature gets +2/+0. Equip {1}
const BOOTS = 'SYNTHETIC Wing Boots'; // Equipped creature has flying and trample. Equip {1}
const BEARS = 'Grizzly Bears';
const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const LIBRARY = { count: 10 } as const;

/**
 * Seat 0 in its precombat main phase with its land played: two Servo Works, `mine` (Grizzly Bears untapped and
 * two Forests among them) and nothing in hand; the opponent at `life` with `theirs`.
 */
function ownMain(
  mine: { name: string; opts?: { tapped?: boolean; attachedTo?: string; fresh?: boolean } }[],
  theirs: string[],
  life: number,
  defs: CardDefinition[] = [],
  servos = 2,
) {
  let b = scenario().define(SERVO_WORKS);
  for (const d of defs) b = b.define(d);
  b = b.seat(0);
  for (let i = 0; i < servos; i += 1) b = b.battlefield(SERVO_WORKS.name);
  for (const m of mine)
    b = m.opts === undefined ? b.battlefield(m.name) : b.battlefield(m.name, m.opts);
  b = b.landsPlayed(1).library('Island', LIBRARY).seat(1).life(life);
  if (theirs.length > 0) b = b.battlefield(...theirs);
  return b.library('Island', LIBRARY).at('precombatMain', { active: 0 }).build();
}

const bears = [{ name: BEARS }, { name: 'Forest' }, { name: 'Forest' }];

/** The names of the permanents whose abilities the agent activated before it passed. */
async function used(g: ReturnType<typeof ownMain>): Promise<string[]> {
  const played = await playUntilPass(g, 0);
  return played.actions.flatMap((a) => (a.kind === 'activate' ? [nameOf(g, a.object)] : []));
}

describe('an ability that wins the combat comes before one that only adds to the board', () => {
  test('the blade moves from the tapped 1/1 to Grizzly Bears: 4 damage kills the opponent at 4', async () => {
    // Wrong to make a Servo here: the opponent has no creature, and the blade on the Bears wins the game now.
    const g = ownMain(
      [{ name: V1, opts: { tapped: true } }, { name: BLADE, opts: { attachedTo: V1 } }, ...bears],
      [],
      4,
    );
    expect((await used(g))[0]).toBe(BLADE);
  });

  test('the sorcery-speed drum pumps Grizzly Bears: 4 damage kills the opponent at 4', async () => {
    // Wrong to make a Servo here: the opponent has no creature, and the +2/+0 can only be had before combat.
    const g = ownMain([{ name: WAR_DRUM.name }, ...bears], [], 4, [WAR_DRUM]);
    expect((await used(g))[0]).toBe(WAR_DRUM.name);
  });

  test('the boots give Grizzly Bears flying over the 3/3: 2 damage kills the opponent at 2', async () => {
    // Wrong to make a Servo here: the 3/3 is the only blocker and cannot block a flier, so the game ends now.
    const g = ownMain([{ name: BOOTS }, ...bears], [V3], 2);
    expect((await used(g))[0]).toBe(BOOTS);
  });
});

describe('an ability that lets a creature attack is used before combat', () => {
  test('the haste spurs go on the 3/3 that came in this turn: it attacks into an empty board', async () => {
    // Wrong to scry or to wait here: the opponent has no creature, so the 3/3 deals 3 now and nothing is risked.
    const g = ownMain(
      [
        { name: HASTE_SPURS.name },
        { name: SCRY_ORB.name },
        { name: V3, opts: { fresh: true } },
        { name: 'Forest' },
      ],
      [],
      20,
      [HASTE_SPURS, SCRY_ORB],
      0,
    );
    expect((await used(g))[0]).toBe(HASTE_SPURS.name);
  });
});

describe('an ability that changes nothing in the combat is not preferred', () => {
  test('the blade would not let Grizzly Bears attack into the 5/5: the Servo is made', async () => {
    // Wrong to equip here: a 4/2 Bears still dies to the 5/5's block, so it stays home either way.
    const g = ownMain(
      [{ name: V1, opts: { tapped: true } }, { name: BLADE, opts: { attachedTo: V1 } }, ...bears],
      [V5],
      20,
      [],
      1,
    );
    expect(await used(g)).toEqual([SERVO_WORKS.name]);
  });

  test('no creature can attack: the drum is not used, the Servo is made', async () => {
    // Wrong to pump here: the Bears are tapped, so the +2/+0 ends with the turn and does nothing.
    const g = ownMain(
      [
        { name: WAR_DRUM.name },
        { name: BEARS, opts: { tapped: true } },
        { name: 'Forest' },
        { name: 'Forest' },
      ],
      [],
      4,
      [WAR_DRUM],
      1,
    );
    expect(await used(g)).toEqual([SERVO_WORKS.name]);
  });
});

/**
 * Seat 0 in its precombat main phase at `life`, with the Study Sage (its only creature) and an Island untapped and
 * nothing in hand; the opponent with `theirs` untapped. The agent plays its turn to the end step.
 */
async function sageTurn(life: number, theirs: string[]): Promise<string[]> {
  let b = scenario()
    .define(STUDY_SAGE)
    .seat(0)
    .life(life)
    .battlefield(STUDY_SAGE.name, 'Island')
    .landsPlayed(1)
    .library('Island', LIBRARY)
    .seat(1);
  if (theirs.length > 0) b = b.battlefield(...theirs);
  const g = b.library('Island', LIBRARY).at('precombatMain', { active: 0 }).build();
  const sage = g.id(STUDY_SAGE.name);
  const played = await playTurn(g);
  return played.flatMap(({ step, action }) =>
    action.kind === 'activate' && action.object === sage ? [step] : [],
  );
}

describe("the opponent's next attack is counted", () => {
  test('at 3 life against an untapped 3/3, the Study Sage stays untapped to block', async () => {
    // Wrong to draw here: the tapped Sage cannot block, and the 3/3 then attacks for exactly lethal.
    expect(await sageTurn(3, [V3])).toEqual([]);
  });

  test('at 3 life against no creature, the Study Sage draws', async () => {
    // Wrong to pass the turn without drawing: the opponent has nothing to attack with, so the tapped Sage costs nothing.
    expect(await sageTurn(3, [])).toHaveLength(1);
  });
});
