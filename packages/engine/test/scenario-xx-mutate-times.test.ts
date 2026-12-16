// "The number of times this creature has mutated" (`timesMutated`): a merged permanent has been mutated into once for each component beyond the first, because every mutating creature
// spell that resolves with a legal target adds one component (CR 702.140c, 730.2). Read by the "whenever this creature mutates" trigger (CR 702.140d) as the trigger goes on the stack
// (`upToAmount`, CR 603.3d, 107.3c) and as it resolves, at three seats so "each opponent" is every opponent. Cards are SYNTHETIC (src/cards/fixtures/synthetic-mutate.ts) except the
// real filler cards.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const LEECH = 'SYNTHETIC Mutate Leech'; // mutate {2}{B}: each opponent loses X life and you gain X life, X = times mutated
const BINDER = 'SYNTHETIC Mutate Binder'; // mutate {4}{U}: tap up to X target creatures, X = times mutated
const BEARS = 'Grizzly Bears';

type Built = ReturnType<ReturnType<typeof scenario>['build']>;

/** Casts a mutating spell onto `target` and resolves it, putting it over the target; the trigger of the new permanent is then on the stack. */
function mutateOnto(g: Built, card: string, target: string): void {
  // The card is the first one of the hand, the target (when it is the same card) the one on the battlefield.
  g.act(0).cast(
    { name: card, zone: 'hand', nth: 0 },
    {
      alternative: 'mutate',
      targets: [target === card ? { name: card, zone: 'battlefield' } : target],
      pay: true,
    },
  );
  g.passAll();
  g.act(0).chooseOption('over');
}

const table = () =>
  scenario({ seats: 3 })
    .seat(0)
    .hand(LEECH, LEECH)
    .battlefield('Swamp', { count: 6 })
    .battlefield(BEARS, { label: 'bears' })
    .seat(1)
    .battlefield('Serra Angel', { label: 'angel' })
    .seat(2)
    .battlefield('Giant Spider', { label: 'giant' })
    .build();

describe('the number of times a permanent has mutated (CR 702.140c, 730.2)', () => {
  test('the synthetic cards are valid', () => {
    for (const name of [LEECH, BINDER]) {
      expect(validateCard(syntheticCard(name))).toEqual([]);
    }
  });

  test('the first mutation counts one: every opponent loses 1 and the controller gains 1', () => {
    const g = table();
    mutateOnto(g, LEECH, 'bears');
    g.passAll();
    g.expect.life(0, 41);
    g.expect.life(1, 39);
    g.expect.life(2, 39);
    g.expect.invariants();
  });

  test('a second mutation onto the merged permanent counts two (the permanent has mutated twice)', () => {
    const g = table();
    mutateOnto(g, LEECH, 'bears');
    g.passAll();
    mutateOnto(g, LEECH, LEECH);
    g.passAll();
    // 1 from the first mutation; the merged permanent now has the trigger of each Leech (CR 702.140e), so the second mutation triggers both, each reading 2: 1 + 2 + 2.
    g.expect.life(0, 45);
    g.expect.life(1, 35);
    g.expect.life(2, 35);
    g.expect.invariants();
  });

  test('a permanent that was already merged when the game started counts its merge (scenario `merged`)', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(LEECH)
      .battlefield('Swamp', { count: 4 })
      .battlefield(BEARS, { label: 'bears', merged: ['old'] })
      .battlefield('Giant Spider', { label: 'old' })
      .seat(1)
      .seat(2)
      .build();
    mutateOnto(g, LEECH, 'bears');
    g.passAll();
    // Three components now: two mutations.
    g.expect.life(1, 38);
    g.expect.life(2, 38);
    g.expect.life(0, 42);
  });

  test('a creature that has not mutated reads 0', () => {
    // The synthetic Leech cast as an ordinary creature spell is not merged: no trigger, nothing is lost.
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(LEECH)
      .battlefield('Swamp', { count: 4 })
      .seat(1)
      .seat(2)
      .build();
    g.act(0).cast(LEECH, { pay: true });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(0, 40);
  });
});

describe('up to X targets, X the times mutated (CR 603.3d, 107.3c)', () => {
  const tapTable = () =>
    scenario({ seats: 3 })
      .seat(0)
      .hand(BINDER, BINDER)
      .battlefield('Island', { count: 12 })
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .battlefield('Serra Angel', { label: 'angel' })
      .seat(2)
      .battlefield('Giant Spider', { label: 'giant' })
      .build();

  test('the first mutation takes up to one target, and taps it', () => {
    const g = tapTable();
    mutateOnto(g, BINDER, 'bears');
    g.act(0).chooseTargets('angel');
    g.passAll();
    g.expect.tapped('angel');
    g.expect.tapped('giant', false);
    g.expect.invariants();
  });

  test('the first mutation cannot take two targets', () => {
    const g = tapTable();
    mutateOnto(g, BINDER, 'bears');
    expect(() => g.act(0).chooseTargets('angel', 'giant')).toThrow();
  });

  test('the second mutation takes up to two targets, one at each other seat', () => {
    const g = tapTable();
    mutateOnto(g, BINDER, 'bears');
    g.act(0).chooseTargets('angel');
    g.passAll();
    mutateOnto(g, BINDER, BINDER);
    // The merged permanent has the trigger of each Binder (CR 702.140e): two triggers, each for up to two targets (it has mutated twice).
    g.act(0).chooseTargets('angel', 'giant');
    g.act(0).chooseTargets('giant');
    g.passAll();
    g.expect.tapped('angel');
    g.expect.tapped('giant');
    g.expect.invariants();
  });

  test('none to X: it can also be put on the stack with no target', () => {
    const g = tapTable();
    mutateOnto(g, BINDER, 'bears');
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.tapped('angel', false);
    g.expect.tapped('giant', false);
  });
});
