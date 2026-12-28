// Wand of Wonder, a REAL card of the golden corpus read through the grammar only (no override), played through applyAction on three and four seats: "{4}, {T}: Roll a d20. Each
// opponent exiles cards from the top of their library until they exile an instant or sorcery card, then shuffles the rest into their library. You may cast up to X instant and/or
// sorcery spells from among cards exiled this way without paying their mana costs." with the rows "1—9 | X is one.", "10—19 | X is two.", "20 | X is three." (CR 706.3a, 608.2g,
// 701.13, 701.24, 903.9b). The other cards are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { nextInt, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === 'Wand of Wonder');
if (golden === undefined) throw new Error('Wand of Wonder is not in the golden corpus');
const WAND = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const NAME = golden.name;

const BOLT = parsed('SYNTHETIC Gain Sorcery', 'Sorcery', 'You gain 3 life.');
const SALVE = parsed('SYNTHETIC Gain Instant', 'Instant', 'You gain 5 life.');
const DREGS = parsed('SYNTHETIC Gain Ritual', 'Sorcery', 'You gain 7 life.');
const BEAR = parsed('SYNTHETIC Quiet Trinket', 'Artifact', '');

/** Four seats' worth of libraries: each opponent has two cards to exile and shuffle back above their first instant or sorcery. */
const table = (seats: 3 | 4, seed: number): ScenarioGame => {
  const b = scenario({ seats })
    .seed(seed)
    .define(WAND.definition)
    .define(BOLT)
    .define(SALVE)
    .define(DREGS)
    .define(BEAR)
    .seat(0)
    .life(20)
    .library('Forest', 'Forest')
    .battlefield(NAME, 'Mountain', 'Mountain', 'Mountain', 'Mountain')
    .seat(1)
    .life(20)
    .library(BEAR.name, 'Forest', BOLT.name, 'Forest')
    .seat(2)
    .life(20)
    .library('Forest', SALVE.name, 'Forest', 'Forest');
  const all = seats === 4 ? b.seat(3).life(20).library(BEAR.name, DREGS.name, 'Forest') : b;
  return all.at('precombatMain', { active: 0, turn: 3 }).build();
};

/** Activates the Wand and resolves it up to the first question (or to the end); the natural roll. */
const activate = (g: ScenarioGame): number => {
  g.act(0).activate(NAME, { pay: true });
  g.passAll();
  const rolled = g.events.flatMap((e) => (e.kind === 'dieRolled' ? [e.result] : []));
  return rolled[0] as number;
};

const xOf = (roll: number): number => (roll === 20 ? 3 : roll >= 10 ? 2 : 1);

/** A seed whose first roll of a d20 falls in the row of `x`. */
const seedFor = (seats: 3 | 4, x: number): number => {
  for (let seed = 1; seed < 500; seed += 1) {
    const g = table(seats, seed);
    const [value] = nextInt(g.state.rng, 20);
    if (xOf(value + 1) === x) return seed;
  }
  throw new Error(`no seed for ${x}`);
};

const names = (g: ScenarioGame, ids: readonly number[]) =>
  ids.map((id) => {
    const card = g.state.objects[id as never]?.card;
    const instance = card === null || card === undefined ? undefined : g.state.cards[card];
    return instance === undefined ? '?' : g.state.definitions[instance.definition]?.name;
  });

/** Casts the first card offered until nothing more is asked; the number of spells cast. */
const castAll = (g: ScenarioGame): number => {
  let cast = 0;
  while (g.state.pending?.kind === 'chooseCards' && g.state.pending.purpose === 'cast') {
    g.act(0).chooseCards(g.state.pending.legal[0] as never);
    cast += 1;
  }
  g.passAll();
  return cast;
};

describe('Wand of Wonder read', () => {
  test('supported, nothing left unparsed, validateCard is clean', () => {
    expect(WAND.support.status).toBe('supported');
    expect(WAND.support.unparsed).toEqual([]);
    expect(validateCard(WAND.definition)).toEqual([]);
  });
});

describe('Wand of Wonder played (CR 706.3a, 608.2g, 701.13, 701.24)', () => {
  test.each([
    [3, 1],
    [3, 2],
    [4, 1],
    [4, 2],
    [4, 3],
  ] as const)('%i seats, a roll in the row of X = %i', (seats, x) => {
    const g = table(seats, seedFor(seats, x));
    const roll = activate(g);
    expect(xOf(roll)).toBe(x);
    // Only the instant and sorcery cards stay exiled, one for each opponent.
    expect(g.state.exile).toHaveLength(seats - 1);
    const offered =
      g.state.pending?.kind === 'chooseCards' ? names(g, g.state.pending.legal as never) : [];
    expect(offered.sort()).toEqual(
      (seats === 4 ? [DREGS.name, SALVE.name, BOLT.name] : [SALVE.name, BOLT.name]).sort(),
    );
    // The rest went back: every opponent's library holds all the other cards, shuffled.
    expect(g.state.seats[1 as never]?.library).toHaveLength(3);
    expect(g.state.seats[2 as never]?.library).toHaveLength(3);
    expect(g.events.filter((e) => e.kind === 'libraryShuffled')).toHaveLength(seats - 1);

    const cast = castAll(g);
    expect(cast).toBe(Math.min(x, seats - 1));
    expect(g.state.exile).toHaveLength(seats - 1 - cast);
    // Cards cast go to their owners' graveyards (CR 608.2n), not to the caster's.
    expect(g.state.seats[0 as never]?.graveyard).toHaveLength(0);
    expect(g.state.seats[0 as never]?.life).toBeGreaterThan(20);
  });

  test('the controller may cast none; the cards stay exiled', () => {
    const g = table(3, seedFor(3, 2));
    activate(g);
    g.act(0).chooseCards();
    g.passAll();
    expect(g.state.exile).toHaveLength(2);
    expect(g.state.seats[0 as never]?.life).toBe(20);
  });

  test('an opponent with no instant or sorcery exiles the whole library and shuffles it back', () => {
    const g = scenario({ seats: 3 })
      .define(WAND.definition)
      .define(BEAR)
      .define(BOLT)
      .seat(0)
      .library('Forest')
      .battlefield(NAME, 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(BEAR.name, 'Forest', 'Forest')
      .seat(2)
      .library(BOLT.name, 'Forest')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    activate(g);
    expect(g.state.seats[1 as never]?.library).toHaveLength(3);
    expect(g.state.exile).toHaveLength(1);
  });
});

describe('a commander among the rest (CR 903.9b)', () => {
  test.each([true, false])(
    'its owner is asked and may take it to the command zone (%s)',
    (take) => {
      const g = scenario({ seats: 3 })
        .define(WAND.definition)
        .define(BOLT)
        .define(SALVE)
        .seat(0)
        .library('Forest')
        .battlefield(NAME, 'Mountain', 'Mountain', 'Mountain', 'Mountain')
        .seat(1)
        .library('Grizzly Bears', { commander: true })
        .library('Forest', BOLT.name)
        .seat(2)
        .library(SALVE.name)
        .at('precombatMain', { active: 0, turn: 3 })
        .build();
      activate(g);
      const pending = g.state.pending;
      expect(pending?.kind).toBe('commanderZone');
      expect(pending?.seat).toBe(1);
      g.choose(1, { kind: take ? 'moveToCommandZone' : 'declineCommandZone' });
      expect(g.state.seats[1 as never]?.command).toHaveLength(take ? 1 : 0);
      expect(g.state.seats[1 as never]?.library).toHaveLength(take ? 1 : 2);
      // The effect goes on: both found cards are offered.
      expect(g.state.pending?.kind).toBe('chooseCards');
      expect(g.state.exile).toHaveLength(2);
    },
  );
});
