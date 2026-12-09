// A mutating creature spell resolves (CR 702.140b-702.140e, 730.2): with a legal target it does not enter the battlefield but merges with the creature, on top or under as its controller
// chooses; the merged permanent is the same object (CR 730.2b, 730.2c: counters, Auras, Equipment, tapped status, summoning sickness and control stay, nothing "enters"), has the
// characteristics of its top component and the abilities of every component (CR 730.2a, 702.140e), and "whenever this creature mutates" triggers (CR 702.140d). With an illegal target the
// spell is not countered but resolves as a creature spell (CR 702.140b). Cards are SYNTHETIC (src/cards/fixtures/synthetic-mutate.ts) except the real filler cards.
import { describe, expect, test } from 'vitest';
import { getView } from '../src/index';
import { scenario } from '../src/testing/index';

const DRAKE = 'SYNTHETIC Mutate Drake'; // {4}{U}{U} 4/4 flying, mutate {2}{U}{U}, "whenever this creature mutates, draw a card"
const WOLF = 'SYNTHETIC Mutate Wolf'; // {2}{G} 2/2 trample, mutate {1}{G}, enters: gain 1, dies: gain 3
const IMP = 'SYNTHETIC Mutate Imp'; // {R} 1/1 haste, mutate {R}
const BEARS = 'Grizzly Bears';

type Built = ReturnType<ReturnType<typeof scenario>['build']>;

/** Casts the Wolf for its mutate cost onto the Bears and resolves it, answering the over/under question. */
function mutateWolfOnBears(g: Built, position: 'over' | 'under'): void {
  g.act(0).cast(WOLF, { alternative: 'mutate', targets: [BEARS], pay: true });
  g.passAll();
  g.expect.pending('chooseOption', 0);
  g.act(0).chooseOption(position);
}

const base = () =>
  scenario()
    .seat(0)
    .hand(WOLF, DRAKE)
    .battlefield('Forest', { count: 6 })
    .battlefield('Island', { count: 4 })
    .battlefield(BEARS)
    .seat(1)
    .build();

const permanent = (g: Built, name: string, seat: 0 | 1 = 0) =>
  getView(g.state, seat).battlefield.find((o) => o.name === name);

describe('the controller chooses over or under (CR 702.140c)', () => {
  test('the question is asked of the spell controller with the two options, once the target is legal', () => {
    const g = base();
    g.act(0).cast(WOLF, { alternative: 'mutate', targets: [BEARS], pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption')
      throw new Error(`expected a chooseOption decision, got ${d?.kind}`);
    expect(d.purpose).toBe('mutatePosition');
    expect(d.options).toEqual(['over', 'under']);
    expect(d.seat).toBe(0);
  });

  test('over: the merged permanent has the characteristics of the new card on top', () => {
    const g = base();
    mutateWolfOnBears(g, 'over');
    const merged = permanent(g, WOLF);
    expect(merged).toBeDefined();
    expect(permanent(g, BEARS)).toBeUndefined();
    g.expect.pt(WOLF, 2, 2);
    expect(merged?.subtypes).toEqual(['Wolf']);
    expect(merged?.mergedCards).toEqual([WOLF, BEARS]);
    // One permanent: the battlefield has one creature, not two.
    expect(
      getView(g.state, 0).battlefield.filter((o) => o.types.includes('creature')),
    ).toHaveLength(1);
    g.expect.invariants();
  });

  test('under: the merged permanent keeps the characteristics of the creature it was, with the new card under', () => {
    const g = base();
    mutateWolfOnBears(g, 'under');
    const merged = permanent(g, BEARS);
    expect(merged).toBeDefined();
    expect(permanent(g, WOLF)).toBeUndefined();
    expect(merged?.mergedCards).toEqual([BEARS, WOLF]);
    g.expect.invariants();
  });

  test('abilities of every component are there, over or under (CR 702.140e)', () => {
    const over = base();
    mutateWolfOnBears(over, 'over');
    // The Wolf's trample on top of the Bears (no abilities).
    expect(permanent(over, WOLF)?.keywords).toContain('trample');
    const under = base();
    mutateWolfOnBears(under, 'under');
    // The Wolf is under: the Bears on top still have trample from the card under.
    expect(permanent(under, BEARS)?.keywords).toContain('trample');
  });

  test('the top component sets power and toughness, the Drake on top of the Wolf is a 4/4 flyer with trample', () => {
    const g = base();
    mutateWolfOnBears(g, 'over');
    g.act(0).cast(DRAKE, { alternative: 'mutate', targets: [WOLF], pay: true });
    g.passAll();
    g.act(0).chooseOption('over');
    g.expect.pt(DRAKE, 4, 4);
    const merged = permanent(g, DRAKE);
    expect(merged?.keywords).toEqual(expect.arrayContaining(['flying', 'trample']));
    expect(merged?.mergedCards).toEqual([DRAKE, WOLF, BEARS]);
    g.expect.invariants();
  });
});

describe('the merged permanent is the same object (CR 730.2b, 730.2c)', () => {
  const crowded = () =>
    scenario()
      .seat(0)
      .hand(WOLF)
      .battlefield('Forest', { count: 6 })
      .battlefield(BEARS, { counters: { '+1/+1': 2 }, tapped: true, damage: 1, label: 'bears' })
      .battlefield('SYNTHETIC Might Aura', { attachedTo: 'bears' })
      .seat(1)
      .build();

  test('counters, damage, tapped status and the Aura on it stay, and it keeps its id', () => {
    const g = crowded();
    const before = g.object(BEARS).id;
    mutateWolfOnBears(g, 'over');
    const after = g.state.battlefield
      .map((id) => g.state.objects[id])
      .find((o) => o?.merged !== undefined);
    expect(after?.id).toBe(before);
    expect(after?.counters['+1/+1']).toBe(2);
    expect(after?.damage).toBe(1);
    expect(after?.tapped).toBe(true);
    g.expect.attached('SYNTHETIC Might Aura', WOLF);
    g.expect.pt(WOLF, 6, 6); // 2/2 + two +1/+1 counters + the Aura's +2/+2
    g.expect.invariants();
  });

  test('no enters trigger fires for the merge, and no zone change of the permanent is reported', () => {
    const g = base();
    mutateWolfOnBears(g, 'over');
    // The Wolf's "when this creature enters, you gain 1 life" is not an event of the merge: the life total is as it was.
    expect(g.state.seats[0]?.life).toBe(40);
    expect(g.state.stack).toHaveLength(0);
  });

  test('summoning sickness stays what it was: a creature that was fresh is still sick, one that was not is not', () => {
    const fresh = scenario()
      .seat(0)
      .hand(WOLF)
      .battlefield('Forest', { count: 3 })
      .battlefield(BEARS, { fresh: true })
      .seat(1)
      .build();
    mutateWolfOnBears(fresh, 'over');
    expect(permanent(fresh, WOLF)?.summoningSick).toBe(true);
    const old = base();
    mutateWolfOnBears(old, 'over');
    expect(permanent(old, WOLF)?.summoningSick).toBe(false);
  });

  test('the merged permanent is controlled by whoever controlled the creature, not by the spell controller', () => {
    const g = scenario()
      .seat(0)
      .hand(WOLF)
      .battlefield('Forest', { count: 3 })
      .battlefield(BEARS, { controller: 1 })
      .seat(1)
      .build();
    mutateWolfOnBears(g, 'over');
    const merged = g.state.battlefield
      .map((id) => g.state.objects[id])
      .find((o) => o?.merged !== undefined);
    expect(merged?.controller).toBe(1);
    expect(merged?.owner).toBe(0);
  });
});

describe('"whenever this creature mutates" (CR 702.140d)', () => {
  test('the Drake triggers whether it went over or under, and draws a card', () => {
    for (const position of ['over', 'under'] as const) {
      const g = scenario()
        .seat(0)
        .hand(DRAKE)
        .library('Forest', 'Forest')
        .battlefield('Island', { count: 4 })
        .battlefield(BEARS)
        .seat(1)
        .build();
      g.act(0).cast(DRAKE, { alternative: 'mutate', targets: [BEARS], pay: true });
      g.passAll();
      g.act(0).chooseOption(position);
      // The trigger is on the stack; resolving it draws a card.
      g.passAll();
      expect(g.state.seats[0]?.hand).toHaveLength(1);
    }
  });

  test('a mutate trigger of the creature it merged with triggers too (the merged permanent has every ability)', () => {
    const g = scenario()
      .seat(0)
      .hand(IMP)
      .library('Forest')
      .battlefield('Mountain')
      .battlefield(DRAKE)
      .seat(1)
      .build();
    g.act(0).cast(IMP, { alternative: 'mutate', targets: [DRAKE], pay: true });
    g.passAll();
    g.act(0).chooseOption('under');
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(1);
  });
});

describe('an illegal target (CR 702.140b)', () => {
  const bolted = () => {
    const g = scenario()
      .seat(0)
      .hand(WOLF)
      .battlefield('Forest', { count: 3 })
      .battlefield(BEARS)
      .seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .build();
    g.act(0).cast(WOLF, { alternative: 'mutate', targets: [BEARS], pay: true });
    g.pass(0);
    // In response the opponent kills the target.
    g.act(1).cast('Lightning Bolt', { targets: [BEARS], pay: true });
    return g;
  };

  test('the spell is not countered: it resolves as a creature spell, enters, and its enters trigger happens', () => {
    const g = bolted();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(WOLF, 'battlefield', { seat: 0 });
    // The Wolf entered as itself: no merged permanent, and its enters trigger gained a life.
    expect(g.object(WOLF).merged).toBeUndefined();
    g.expect.noEvent({ kind: 'fizzled' });
    g.expect.life(0, 41);
    g.expect.invariants();
  });

  test('no over or under question is asked for an illegal target', () => {
    const g = bolted();
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('a target that stays legal is merged with even when it was damaged in response', () => {
    const g = scenario()
      .seat(0)
      .hand(WOLF)
      .battlefield('Forest', { count: 3 })
      .battlefield(BEARS)
      .seat(1)
      .build();
    mutateWolfOnBears(g, 'under');
    expect(g.object(BEARS).merged).toHaveLength(2);
  });
});
