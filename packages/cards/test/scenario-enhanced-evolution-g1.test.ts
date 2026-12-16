// Enhanced Evolution deck (issue 198), group G1: Insatiable Hemophage and Archipelagore, read from their REAL Oracle text (the golden corpus) through the grammar with no override and
// played with the scenario DSL at three seats. Pins: CR 702.140c and 702.140d (Mutate: the merge, and "whenever this creature mutates"), CR 730.2 (the merged permanent has a component for
// each merge, which is what "the number of times ~ has mutated" counts), CR 603.3d and 107.3c (the number of targets is X as the ability goes on the stack), CR 502.3 and 611.2a ("don't
// untap during their controller's next untap step"). Rule text could be checked in the repository's CR file for 702.140 and 730.2 only; the count of mutations is not defined by the CR.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const HEMOPHAGE = real('Insatiable Hemophage');
const ARCHIPELAGORE = real('Archipelagore');
const HEMO = HEMOPHAGE.name;
const ARCHI = ARCHIPELAGORE.name;
const BEARS = 'Grizzly Bears';

const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

type Built = ReturnType<ReturnType<typeof scenario>['build']>;

/** Casts the card from the hand for its mutate cost onto `target`, puts it over it and resolves the spell; the triggers are then on the stack. */
function mutate(g: Built, card: string, target: string | { name: string; zone: 'battlefield' }) {
  g.act(0).cast(
    { name: card, zone: 'hand', nth: 0 },
    {
      alternative: 'mutate',
      targets: [target],
      pay: true,
    },
  );
  g.passAll();
  g.act(0).chooseOption('over');
}

describe('the cards are valid', () => {
  test.each([HEMOPHAGE, ARCHIPELAGORE])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Insatiable Hemophage: each opponent loses X life and you gain X life, X the times it has mutated', () => {
  const table = () =>
    scenario({ seats: 3 })
      .define(HEMOPHAGE)
      .seat(0)
      .hand(HEMO, HEMO)
      .battlefield('Swamp', { count: 8 })
      .battlefield(BEARS, { label: 'bears' })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .build();

  test('the first mutation: every opponent loses 1 and the controller gains 1', () => {
    const g = table();
    mutate(g, HEMO, 'bears');
    g.passAll();
    g.expect.life(0, 41);
    g.expect.life(1, 39);
    g.expect.life(2, 39);
    g.expect.invariants();
  });

  test('a creature that was cast, not mutated, does nothing', () => {
    const g = table();
    g.act(0).cast({ name: HEMO, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.life(1, 40);
    g.expect.life(2, 40);
  });

  test('a second mutation onto it counts two, for the trigger of each Hemophage (CR 702.140e)', () => {
    const g = table();
    mutate(g, HEMO, 'bears');
    g.passAll();
    mutate(g, HEMO, { name: HEMO, zone: 'battlefield' });
    g.passAll();
    // 1 for the first mutation; the merged permanent then has the ability of both cards, and each reads 2 for the second mutation: 1 + 2 + 2.
    g.expect.life(0, 45);
    g.expect.life(1, 35);
    g.expect.life(2, 35);
    g.expect.invariants();
  });
});

describe("Archipelagore: tap up to X target creatures, which don't untap during their controller's next untap step", () => {
  const table = () =>
    scenario({ seats: 3 })
      .define(ARCHIPELAGORE)
      .seat(0)
      .hand(ARCHI, ARCHI)
      .battlefield('Island', { count: 12 })
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Serra Angel', { label: 'angel' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Giant Spider', { label: 'spider' })
      .build();

  test('the first mutation: up to one target, and no more', () => {
    const g = table();
    mutate(g, ARCHI, 'bears');
    expect(() => g.act(0).chooseTargets('angel', 'spider')).toThrow();
  });

  test("the target is tapped and stays tapped through its controller's next untap step, then untaps", () => {
    const g = table();
    mutate(g, ARCHI, 'bears');
    g.act(0).chooseTargets('angel');
    g.passAll();
    g.expect.tapped('angel');
    g.expect.tapped('spider', false);
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.step('upkeep', { active: 1 });
    g.expect.tapped('angel');
    // The turn after seat 1's, and again at its next turn, it untaps.
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.step('upkeep', { active: 1 });
    g.expect.tapped('angel', false);
    g.expect.invariants();
  });

  test('up to X: none is a legal choice', () => {
    const g = table();
    mutate(g, ARCHI, 'bears');
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.tapped('angel', false);
    g.expect.tapped('spider', false);
  });

  test("the second mutation: creatures of two opponents, each kept tapped by its own controller's untap step", () => {
    const g = table();
    mutate(g, ARCHI, 'bears');
    g.act(0).chooseTargets();
    g.passAll();
    mutate(g, ARCHI, { name: ARCHI, zone: 'battlefield' });
    // Two triggers (the merged permanent has the ability of both cards), each for up to two targets (it has mutated twice).
    g.act(0).chooseTargets('angel', 'spider');
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.tapped('angel');
    g.expect.tapped('spider');
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.step('upkeep', { active: 1 });
    g.expect.tapped('angel');
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.step('upkeep', { active: 2 });
    g.expect.tapped('spider');
    g.expect.invariants();
  });
});
