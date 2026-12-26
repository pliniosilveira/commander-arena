// A prepared permanent that phases out (CR 722.3c, 702.26b, 702.26d): the copy of its prepare spell stays in exile only while the permanent is on the battlefield, so it is gone while
// the permanent is phased out; the permanent keeps the designation and, as it phases in prepared, its controller creates a new copy. Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { checkInvariants, getLegalActions, getView } from '../src/index';
import { phaseInObjects, phaseOut, releasePhasedOut } from '../src/rules/phasing';
import type { GameState } from '../src/state/types';
import { scenario } from '../src/testing/index';

const CARD = 'SYNTHETIC Prepared Scout // Scout Tidings'; // enters prepared; its prepare spell is a sorcery, "You gain 2 life"
const SCOUT = 'Prepared Scout';
const GUARD = 'SYNTHETIC Phase Guard'; // flash; when it enters, any number of other target creatures you control phase out

const prepared = () => {
  const g = scenario()
    .seat(0)
    .hand(CARD, GUARD)
    .battlefield('Mountain', { count: 5 })
    .battlefield('Island', { count: 5 })
    .battlefield('Plains', { count: 5 })
    .library('Plains', { count: 6 })
    .seat(1)
    .library('Plains', { count: 6 })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(SCOUT, { pay: true });
  g.passAll();
  return g;
};
type Game = ReturnType<typeof prepared>;

const phaseOutScout = (g: Game) => {
  g.act(0).cast(GUARD, { pay: true });
  g.passAll();
  g.act(0).chooseTargets(SCOUT);
  g.passAll();
};
const copiesIn = (state: GameState) =>
  Object.values(state.objects).filter((o) => o.prepareOf !== undefined);
const castsOfCopy = (g: Game) => {
  const ids = copiesIn(g.state).map((o) => o.id);
  return getLegalActions(g.state, 0).filter(
    (a) => a.kind === 'castSpell' && ids.includes(a.object),
  );
};

describe('a prepared permanent and phasing (CR 722.3c)', () => {
  test('the copy is gone while it is phased out, and a new one can be cast once it is back', () => {
    const g = prepared();
    const first = copiesIn(g.state)[0]?.id;
    expect(first).toBeDefined();
    phaseOutScout(g);
    expect(copiesIn(g.state)).toEqual([]);
    expect(getView(g.state, 0).exile).toEqual([]);
    g.expect.invariants();

    g.advanceTo('precombatMain', { turn: 5 });
    expect(getView(g.state, 0).battlefield.find((o) => o.name === SCOUT)?.prepared).toBe(true);
    expect(copiesIn(g.state)).toHaveLength(1);
    expect(copiesIn(g.state)[0]?.id).not.toBe(first);
    g.expect.invariants();

    const before = getView(g.state, 0).seats[0]?.life ?? 0;
    expect(castsOfCopy(g)).toHaveLength(1);
    g.act(0).cast('Scout Tidings', { pay: true });
    g.passAll();
    expect(getView(g.state, 0).seats[0]?.life).toBe(before + 2);
    expect(copiesIn(g.state)).toEqual([]);
    g.expect.invariants();
  });

  test('one that was unprepared (its spell was cast) comes back unprepared, with no copy', () => {
    const g = prepared();
    g.act(0).cast('Scout Tidings', { pay: true });
    g.passAll();
    phaseOutScout(g);
    g.advanceTo('precombatMain', { turn: 5 });
    const scout = getView(g.state, 0).battlefield.find((o) => o.name === SCOUT);
    expect(scout).toBeDefined();
    expect(scout?.prepared).not.toBe(true);
    expect(copiesIn(g.state)).toEqual([]);
    g.expect.invariants();
  });

  test('phased in by an effect, or as the permanent that held it leaves, it gets its new copy too', () => {
    const g = prepared();
    const id = g.id(SCOUT);
    const byEffect = phaseInObjects(phaseOut(g.state, [id]), [id]);
    expect(copiesIn(byEffect)).toMatchObject([{ prepareOf: id, zone: 'exile' }]);
    expect(checkInvariants(byEffect)).toEqual([]);

    // The holder is an object that is not in the game any more, so what it held comes back at once.
    const held = phaseOut(g.state, [id], { source: 'gone' as typeof id, tapped: true });
    expect(copiesIn(held)).toEqual([]);
    const released = releasePhasedOut(held);
    if (released === null) throw new Error('nothing was released');
    expect(released.objects[id]?.tapped).toBe(true);
    expect(copiesIn(released)).toMatchObject([{ prepareOf: id, zone: 'exile' }]);
    expect(checkInvariants(released)).toEqual([]);
  });

  test('the state check still rejects a phased-out permanent that names a copy', () => {
    const g = prepared();
    const id = g.id(SCOUT);
    const copy = copiesIn(g.state)[0]?.id;
    const out = phaseOut(g.state, [id]);
    const scout = out.objects[id];
    if (scout === undefined || copy === undefined) throw new Error('no scout or no copy');
    const bad = {
      ...out,
      objects: { ...out.objects, [id]: { ...scout, prepareCopy: copy } },
    } as GameState;
    expect(checkInvariants(bad)).toEqual([
      expect.stringContaining('is phased out but still has a copy of its prepare spell'),
    ]);
  });
});
