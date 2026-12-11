// Entwine (CR 702.42, unverified here: no CR text in this checkout): "You may choose all modes of this spell instead of just one. If you do, you pay an additional [cost]."
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-entwine.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';
import { chooseModesDecision } from './pending-helpers';

const CHARM = 'SYNTHETIC Entwined Charm'; // {R}, Entwine {2}, choose one of two
const TRIPLE = 'SYNTHETIC Entwined Triple'; // {R}, Entwine {1}, choose one of three

const game = (card: string, lands: number) =>
  scenario()
    .seat(0)
    .hand(card)
    .battlefield('Mountain', { count: lands })
    .library('Plains', 'Plains', 'Plains', 'Plains')
    .seat(1)
    .library('Plains', 'Plains', 'Plains', 'Plains')
    .build();

const tapped = (g: ScenarioGame): number =>
  g.find({ name: 'Mountain', zone: 'battlefield' }).filter((o) => o.tapped).length;

test.each([CHARM, TRIPLE])('%s is valid', (name) => {
  expect(validateCard(syntheticCard(name))).toEqual([]);
});

describe('choosing all the modes costs the entwine cost more', () => {
  test('one mode costs only the mana cost', () => {
    const g = game(CHARM, 4);
    g.act(0).cast(CHARM).modes(1).pay();
    expect(tapped(g)).toBe(1);
    g.passAll();
    g.expect.life(0, 43);
  });

  test('both modes cost {R}{2}, and both resolve', () => {
    const g = game(CHARM, 4);
    g.act(0)
      .cast(CHARM)
      .modes(0, 1)
      .targets([{ player: 0 }])
      .pay();
    expect(tapped(g)).toBe(3);
    g.passAll();
    g.expect.life(0, 43);
    g.expect.handSize(0, 1);
  });

  test('with three modes only a single mode or all three are offered', () => {
    const g = game(TRIPLE, 2);
    g.act(0).cast(TRIPLE);
    expect(chooseModesDecision(g).sets).toEqual([[0], [1], [2], [0, 1, 2]]);
  });
});

describe('only what the caster can pay is offered', () => {
  test('without the mana for the entwine cost the choice is one mode', () => {
    const g = game(CHARM, 2);
    g.act(0).cast(CHARM);
    expect(chooseModesDecision(g).sets).toEqual([[0], [1]]);
  });

  test('with the mana the entwined set is offered too', () => {
    const g = game(CHARM, 3);
    g.act(0).cast(CHARM);
    expect(chooseModesDecision(g).sets).toEqual([[0], [1], [0, 1]]);
  });

  test('an entwined set that was not offered is refused when answered anyway', () => {
    const g = game(CHARM, 2);
    g.act(0).cast(CHARM);
    expect(g.act(0).try.action({ kind: 'chooseModes', modes: [0, 1] }).ok).toBe(false);
  });
});

describe('validation', () => {
  const withKeyword = (keyword: object) =>
    ({
      ...syntheticCard(CHARM),
      faces: [
        {
          ...syntheticCard(CHARM).faces[0],
          abilities: [{ kind: 'keyword', keyword }],
        },
      ],
    }) as unknown as Parameters<typeof validateCard>[0];

  test.each([
    ['no cost', { kind: 'entwine', cost: [] }],
    ['a cost that is not mana', { kind: 'entwine', cost: [{ kind: 'payLife', amount: 2 }] }],
    ['an X in the cost', { kind: 'entwine', cost: [{ kind: 'mana', symbols: ['X'] }] }],
  ])('%s is refused', (_name, keyword) => {
    expect(validateCard(withKeyword(keyword)).length).toBeGreaterThan(0);
  });
});
