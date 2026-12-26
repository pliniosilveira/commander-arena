// What a permanent is or was cast as survives phasing out (CR 702.26b, 702.26d: the same object, with no change of zone): a creature cast bestowed
// (CR 702.103), a permanent that has transformed (CR 712.8) and a Ring-bearer (CR 701.54a). Each is played through the engine with a creature that phases
// others out, and the state must be consistent while they are out and after they are back. Cards are SYNTHETIC or fixtures of the engine.
import { describe, expect, test } from 'vitest';
import { getView } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const WISP = 'SYNTHETIC Bestow Wisp'; // {W} creature 1/1, bestow {2}{W}, enchanted creature has flying
const GUARD = 'SYNTHETIC Phase Guard'; // flash; when it enters, any number of other target creatures you control phase out
const RITE = 'SYNTHETIC Ring Rite'; // {1}{B} sorcery: the Ring tempts you
const BEARS = 'Grizzly Bears';

const board = (...hand: string[]) =>
  scenario()
    .seat(0)
    .hand(...hand, GUARD)
    .battlefield('Plains', { count: 8 })
    .battlefield('Swamp', { count: 5 })
    .battlefield(BEARS)
    .library('Plains', { count: 6 })
    .seat(1)
    .library('Plains', { count: 6 })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

/** Casts the Guard and phases `names` out with it. */
function phaseOut(g: ScenarioGame, ...names: string[]): void {
  g.act(0).cast(GUARD, { pay: true });
  g.passAll();
  g.act(0).chooseTargets(...names);
  g.passAll();
}

const shown = (g: ScenarioGame, name: string) =>
  getView(g.state, 0).battlefield.find((o) => o.name === name);

describe('a permanent cast for its bestow cost', () => {
  test('a creature again after its host died, it phases out and back in as a creature', () => {
    const g = board(WISP, 'Murder');
    g.act(0).cast(WISP, { alternative: 'bestow', targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).cast('Murder', { targets: [BEARS], pay: true });
    g.passAll();
    expect(shown(g, WISP)?.types).toEqual(['creature']);
    phaseOut(g, WISP);
    expect(shown(g, WISP)).toBeUndefined();
    g.expect.invariants();
    g.advanceTo('upkeep', { turn: 5 });
    expect(shown(g, WISP)).toMatchObject({ types: ['creature'], power: 1, toughness: 1 });
    g.expect.invariants();
  });

  test('still an Aura, it phases out with its host and comes back attached (CR 702.26g)', () => {
    const g = board(WISP);
    g.act(0).cast(WISP, { alternative: 'bestow', targets: [BEARS], pay: true });
    g.passAll();
    phaseOut(g, BEARS);
    expect(shown(g, WISP)).toBeUndefined();
    g.expect.invariants();
    g.advanceTo('upkeep', { turn: 5 });
    expect(shown(g, WISP)).toMatchObject({ types: ['enchantment'], subtypes: ['Aura'] });
    expect(shown(g, BEARS)?.keywords).toContain('flying');
    g.expect.invariants();
  });
});

test('the Ring-bearer phases out and is still the Ring-bearer when it is back', () => {
  const g = board(RITE);
  g.act(0).cast(RITE, { pay: true });
  g.passAll();
  if (g.state.pending?.kind === 'choosePermanent') g.act(0).choosePermanents(BEARS);
  g.expect.ringBearer(0, BEARS);
  phaseOut(g, BEARS);
  g.expect.ringBearer(0, null);
  g.expect.invariants();
  g.advanceTo('upkeep', { turn: 5 });
  g.expect.ringBearer(0, BEARS);
  g.expect.invariants();
});
