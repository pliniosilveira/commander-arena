// Group F of the Vampiric Bloodline deck: "Choose three target creature cards in your graveyard. Return two of them at random to the battlefield and put the other on the bottom of
// your library." (Sinister Waltz) as the `randomSplit` effect.
// Pins: CR 115.1 and 601.2c (exactly three targets of one slot), CR 608.2c (the instructions in order), CR 110.2a (the cards enter under the control of the spell's controller),
// CR 401.4 (the card goes to the bottom of its owner's library). The pick uses the game's seeded generator (no Math.random).
// Rule numbers are as the code nearby cites them; the CR text was not available to look them up.
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-random-split.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { isFeatureSupported, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const WALTZ = 'SYNTHETIC Random Waltz';
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const ZOMBIE = 'SYNTHETIC Plain Zombie';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
const CREATURES = [BEARS, ELVES, ZOMBIE] as const;

const game = (
  seed: number,
  mine: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
) =>
  mine(
    scenario()
      .seed(seed)
      .seat(0)
      .life(20)
      .library(...FILLER),
  )
    .seat(1)
    .life(20)
    .library(...FILLER)
    .at('precombatMain')
    .build();

const setup = (seed: number) =>
  game(seed, (b) =>
    b
      .hand(WALTZ)
      .battlefield('Swamp', { count: 2 })
      .graveyard(BEARS)
      .graveyard(ELVES)
      .graveyard(ZOMBIE),
  );

function leftover(seed: number): string {
  const g = setup(seed);
  g.act(0).cast(WALTZ, { targets: [BEARS, ELVES, ZOMBIE], pay: true });
  g.passAll();
  const onField = CREATURES.filter((n) => inZone(g, n, 'battlefield'));
  expect(onField).toHaveLength(2);
  const rest = CREATURES.filter((n) => !onField.includes(n));
  expect(rest).toHaveLength(1);
  const [only] = rest;
  if (only === undefined) throw new Error('no card left over');
  // The other goes to the bottom of the library of its owner.
  g.expect.zone(only, 'library', { seat: 0 });
  const library = g.state.seats[0]?.library ?? [];
  expect(library[library.length - 1]).toBe(g.id({ name: only, zone: 'library' }));
  g.expect.librarySize(0, FILLER.length + 1);
  for (const n of onField) g.expect.zone(n, 'battlefield', { seat: 0 });
  g.expect.zone(WALTZ, 'graveyard', { seat: 0 });
  g.expect.invariants();
  return only;
}

function inZone(g: ReturnType<typeof setup>, name: string, zone: 'battlefield'): boolean {
  try {
    g.expect.zone(name, zone, { seat: 0, count: 1 });
    return true;
  } catch {
    return false;
  }
}

describe('Sinister Waltz shape', () => {
  test('the card is valid and the effect is a supported feature', () => {
    expect(validateCard(syntheticCard(WALTZ))).toEqual([]);
    expect(isFeatureSupported('effect:randomSplit')).toBe(true);
  });

  test('randomSplit needs a target of the spell and a positive count', () => {
    const card = syntheticCard(WALTZ);
    const face = card.faces[0];
    const spell = face?.spell;
    if (face === undefined || spell === null || spell === undefined) throw new Error('no spell');
    const only = (effect: unknown) =>
      ({ ...card, faces: [{ ...face, spell: { ...spell, effect } }] }) as never;
    const base = {
      kind: 'randomSplit',
      objects: { kind: 'target', id: 't1' },
      count: 2,
      picked: 'battlefield',
      rest: 'libraryBottom',
    };
    expect(validateCard(only(base))).toEqual([]);
    expect(validateCard(only({ ...base, count: 0 })).length).toBeGreaterThan(0);
    expect(validateCard(only({ ...base, objects: { kind: 'this' } })).length).toBeGreaterThan(0);
  });
});

describe('Sinister Waltz: two of the three targets return at random, the other goes to the bottom of the library', () => {
  test('two creatures enter the battlefield under your control and one is at the bottom of your library', () => {
    leftover(1);
  });

  test('the pick is the game generator: the same seed gives the same card, and the seeds reach every card', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const first = leftover(seed);
      expect(leftover(seed)).toBe(first);
      seen.add(first);
    }
    expect([...seen].sort()).toEqual([...CREATURES].sort());
  });

  test('it needs three creature cards in your graveyard to be cast', () => {
    const g = game(1, (b) =>
      b.hand(WALTZ).battlefield('Swamp', { count: 2 }).graveyard(BEARS).graveyard(ELVES),
    );
    g.expect.illegal(0, { cast: WALTZ });
  });
});
