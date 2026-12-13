// The Gisa and Geralf deck: Tomb Tyrant (the REAL Oracle text of the golden corpus) goes through the grammar as a card with no override, is defined in an engine scenario and is played
// through applyAction. Pins: CR 404.1 and 205.3m (the Zombie creature cards counted in the graveyard), CR 602.5b (activate only during your turn and only if: read as the ability is
// activated, before the costs, so the creature sacrificed to pay does not count), CR 701.13 and 608.2c (the card is picked at random by the game's seeded generator, nobody choosing),
// CR 110.2a (it returns under the controller's control), CR 613.4c and 205.3m (the other Zombies you control get +1/+1).
import { readFileSync } from 'node:fs';
import { type CardDefinition, fixtureCard, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

/** A vanilla 2/2 creature card of the given name and creature types (a Grizzly Bears with another name and types, so nothing but the types differs). */
function vanilla(name: string, subtypes: readonly string[]): CardDefinition {
  const bears = fixtureCard('Grizzly Bears');
  const [face] = bears.faces;
  if (face === undefined) throw new Error('Grizzly Bears has no face');
  return {
    ...bears,
    name,
    faces: [{ ...face, name, subtypes: subtypes as typeof face.subtypes }],
  };
}

const tyrant = real('Tomb Tyrant');
const ZOMBIE_A = vanilla('Test Zombie A', ['Zombie']);
const ZOMBIE_B = vanilla('Test Zombie B', ['Zombie']);
const ZOMBIE_C = vanilla('Test Zombie C', ['Zombie']);
const ZOMBIE_D = vanilla('Test Zombie D', ['Zombie']);
const HUMAN = vanilla('Test Human', ['Human']);
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');
const ZOMBIES = [ZOMBIE_A.name, ZOMBIE_B.name, ZOMBIE_C.name, ZOMBIE_D.name];

/** Pays the cost with `sacrifice` as the creature given up (the cost asks which one when the Tyrant is not the only creature). */
function activate(g: ReturnType<typeof game>, sacrifice: string) {
  g.act(0).activate(tyrant.name, { ability: 1, pay: true });
  g.act(0).choosePermanents({ name: sacrifice, zone: 'battlefield', seat: 0 });
}

type Builder = ReturnType<typeof scenario>;

/** Tomb Tyrant with {2}{B} and a sacrificial Human on the battlefield, `yard` in the graveyard, at the main phase of `active`. */
function game(
  yard: readonly string[],
  opts: { active?: 0 | 1; seed?: number; sacrifice?: string } = {},
) {
  const b: Builder = scenario()
    .seed(opts.seed ?? 1)

    .define(tyrant)
    .define(ZOMBIE_A)
    .define(ZOMBIE_B)
    .define(ZOMBIE_C)
    .define(ZOMBIE_D)
    .define(HUMAN)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(tyrant.name, 'Swamp', 'Swamp', 'Swamp', opts.sacrifice ?? HUMAN.name)
    .graveyard(...yard)
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Swamp');
  return b.at('precombatMain', { active: opts.active ?? 0 }).build();
}

describe('Tomb Tyrant as the grammar reads it', () => {
  test('is supported and valid', () => {
    expect(validateCard(tyrant)).toEqual([]);
  });

  test('other Zombies you control get +1/+1, itself and the others do not', () => {
    const g = scenario()

      .define(tyrant)
      .define(ZOMBIE_A)
      .define(HUMAN)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(tyrant.name, ZOMBIE_A.name, HUMAN.name)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(ZOMBIE_A.name, 3, 3);
    g.expect.pt(HUMAN.name, 2, 2);
    g.expect.pt(tyrant.name, 3, 3);
  });
});

describe('the activation: during your turn, with at least three Zombie creature cards in your graveyard (CR 602.5b)', () => {
  test('offered with three Zombie creature cards in the graveyard', () => {
    const g = game([ZOMBIE_A.name, ZOMBIE_B.name, ZOMBIE_C.name]);
    g.expect.legal(0, { activate: tyrant.name, ability: 1 });
  });

  test('not with two', () => {
    const g = game([ZOMBIE_A.name, ZOMBIE_B.name]);
    g.expect.illegal(0, { activate: tyrant.name, ability: 1 });
  });

  test('cards that are not Zombie creature cards do not count', () => {
    const g = game([ZOMBIE_A.name, ZOMBIE_B.name, HUMAN.name, 'Lightning Bolt']);
    g.expect.illegal(0, { activate: tyrant.name, ability: 1 });
  });

  test("not on an opponent's turn", () => {
    const g = game([ZOMBIE_A.name, ZOMBIE_B.name, ZOMBIE_C.name], { active: 1 });
    g.expect.illegal(0, { activate: tyrant.name, ability: 1 });
  });

  test('the creature sacrificed to pay does not count: a Zombie sacrificed with two in the graveyard is not enough', () => {
    const g = game([ZOMBIE_A.name, ZOMBIE_B.name], { sacrifice: ZOMBIE_C.name });
    g.expect.illegal(0, { activate: tyrant.name, ability: 1 });
  });
});

describe('the effect: one Zombie creature card at random from the graveyard, onto the battlefield under your control', () => {
  const ELF = vanilla('Test Elf', ['Elf']);

  /** Activates with the Human as the sacrifice and lets the ability resolve; returns the Zombie cards that came back. */
  function run(yard: readonly string[], seed: number, sacrifice = HUMAN.name): string[] {
    const g = game(yard, { seed, sacrifice });
    activate(g, sacrifice);
    g.expect.stack([`${tyrant.name} (ability)`]);
    g.passAll();
    g.expect.invariants();
    return ZOMBIES.filter(
      (z) => g.find({ name: z, zone: 'battlefield', seat: 0 }).length === 1 && yard.includes(z),
    );
  }

  test('exactly one Zombie card returns, under your control; the others and the non-Zombie cards stay', () => {
    const yard = [ZOMBIE_A.name, ZOMBIE_B.name, ZOMBIE_C.name, ELF.name];
    const g = scenario()

      .define(tyrant)
      .define(ZOMBIE_A)
      .define(ZOMBIE_B)
      .define(ZOMBIE_C)
      .define(HUMAN)
      .define(ELF)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(tyrant.name, 'Swamp', 'Swamp', 'Swamp', HUMAN.name)
      .graveyard(...yard)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    activate(g, HUMAN.name);
    g.passAll();
    const back = [ZOMBIE_A, ZOMBIE_B, ZOMBIE_C].filter(
      (z) => g.find({ name: z.name, zone: 'battlefield', seat: 0 }).length === 1,
    );
    expect(back).toHaveLength(1);
    expect(g.find({ name: ELF.name, zone: 'graveyard', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: HUMAN.name, zone: 'graveyard', seat: 0 })).toHaveLength(1);
    g.expect.tapped(tyrant.name);
    g.expect.invariants();
  });

  test('the pick comes from the game seed: the same seed picks the same card, other seeds pick others', () => {
    const yard = [ZOMBIE_A.name, ZOMBIE_B.name, ZOMBIE_C.name];
    const picks = Array.from({ length: 12 }, (_, seed) => run(yard, seed + 1));
    expect(picks.every((p) => p.length === 1)).toBe(true);
    expect(run(yard, 5)).toEqual(run(yard, 5));
    expect(new Set(picks.map((p) => p[0])).size).toBeGreaterThan(1);
  });

  test('a Zombie sacrificed to pay is in the graveyard when the effect resolves and may be the card picked', () => {
    const yard = [ZOMBIE_A.name, ZOMBIE_B.name, ZOMBIE_C.name];
    // The sacrificed Zombie is a fourth candidate: over many seeds it comes back in some games, and another one does in the others.
    const returnedSacrificed = Array.from({ length: 40 }, (_, seed) => {
      const g = game(yard, { seed: seed + 1, sacrifice: ZOMBIE_D.name });
      activate(g, ZOMBIE_D.name);
      g.passAll();
      return g.find({ name: ZOMBIE_D.name, zone: 'battlefield', seat: 0 }).length === 1;
    });
    expect(returnedSacrificed.some(Boolean)).toBe(true);
    expect(returnedSacrificed.some((r) => !r)).toBe(true);
  });
});
