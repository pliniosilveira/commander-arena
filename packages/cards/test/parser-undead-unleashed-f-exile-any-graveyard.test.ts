// The Undead Unleashed deck, group 13: "As an additional cost to cast this spell, you may exile any number of creature cards from your graveyard. This spell costs {2} less to cast for
// each card exiled this way." (Gorex, the Tombshell), the cost and the reduction. The lines are the real Oracle text of the golden corpus, with SYNTHETIC siblings and the near misses the
// grammar must not read. The engine runs what is lowered in packages/engine/test/scenario-undead-unleashed-f-exile-any-graveyard.test.ts.
import { describe, expect, test } from 'vitest';

import { dropped, readAll } from './parser-p5-helpers';

const COST =
  'As an additional cost to cast this spell, you may exile any number of creature cards from your graveyard.';
const REDUCTION = 'This spell costs {2} less to cast for each card exiled this way.';

const exileAny = (types?: readonly string[]) => ({
  kind: 'exileAnyFromGraveyard',
  filter: types === undefined ? {} : { types },
  linked: true,
});

describe('the real lines', () => {
  test('Gorex: the optional exile of any number of creature cards, linked, and {2} less for each', () => {
    const parsed = readAll(`${COST} ${REDUCTION}`, 'creature', ['Zombie', 'Turtle']);
    expect(parsed.additionalCosts).toEqual([exileAny(['creature'])]);
    expect(parsed.abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'costReduction',
          spells: { kind: 'this' },
          amount: { kind: 'multiple', factor: 2, of: { kind: 'exiledAsCost' } },
        },
      },
    ]);
  });
});

describe('siblings', () => {
  test('the cost alone, with or without "you may", and for another kind of card or any card', () => {
    expect(readAll(COST, 'creature').additionalCosts).toEqual([exileAny(['creature'])]);
    expect(
      readAll(
        'As an additional cost to cast this spell, exile any number of creature cards from your graveyard.',
        'creature',
      ).additionalCosts,
    ).toEqual([exileAny(['creature'])]);
    expect(
      readAll(
        'As an additional cost to cast this spell, you may exile any number of artifact cards from your graveyard.',
        'artifact',
      ).additionalCosts,
    ).toEqual([exileAny(['artifact'])]);
    expect(
      readAll(
        'As an additional cost to cast this spell, you may exile any number of cards from your graveyard.',
        'creature',
      ).additionalCosts,
    ).toEqual([exileAny()]);
  });
});

describe('near misses stay unread', () => {
  test.each([
    'As an additional cost to cast this spell, you may exile any number of creature cards from your hand.',
    'As an additional cost to cast this spell, you may exile any number of creatures from your graveyard.',
    'As an additional cost to cast this spell, you may exile any number of artifact or creature cards from your graveyard.',
    "As an additional cost to cast this spell, you may exile any number of creature cards from an opponent's graveyard.",
    'As an additional cost to cast this spell, you may exile any number of creature cards from your graveyard and sacrifice a land.',
    'As an additional cost to cast this spell, you may exile any number of creature cards from your graveyard or pay {4}.',
  ])('%s', (text) => {
    // Unread, or read and then flagged not runnable: never supported.
    expect(dropped(text, 'creature')).toBeDefined();
  });
});
