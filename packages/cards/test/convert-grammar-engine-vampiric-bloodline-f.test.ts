// The Vampiric Bloodline deck, group F: the REAL Oracle text of Sinister Waltz (the corpus's golden.jsonl, taken from the issue) goes through the grammar as a card with no
// override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. Pins: CR 115.1 and
// 601.2c (exactly three targets), CR 608.2c (the instructions in order, "them" are the targets), CR 110.2a (the cards enter under your control), CR 401.4 (the other goes to the
// bottom of its owner's library); the pick comes from the game's seeded generator. Rule numbers are as the code nearby cites them; the CR text was not available.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const ZOMBIE = 'SYNTHETIC Plain Zombie';
const CREATURES = [BEARS, ELVES, ZOMBIE];

describe('Sinister Waltz: "Choose three target creature cards in your graveyard. Return two of them at random to the battlefield and put the other on the bottom of your library."', () => {
  const waltz = real('Sinister Waltz');
  const WALTZ = waltz.name;

  const start = (seed: number, graveyard: readonly string[]) =>
    scenario()
      .define(waltz)
      .seed(seed)
      .seat(0)
      .hand(WALTZ)
      .battlefield('Swamp', { count: 3 })
      .battlefield('Mountain', { count: 2 })
      .graveyard(...graveyard)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is valid and says exactly three targets and a randomSplit of them', () => {
    expect(validateCard(waltz)).toEqual([]);
    const spell = waltz.faces[0]?.spell;
    expect(spell?.targets).toEqual([expect.objectContaining({ id: 't1', min: 3, max: 3 })]);
    expect(spell?.effect).toEqual({
      kind: 'randomSplit',
      objects: { kind: 'target', id: 't1' },
      count: 2,
      picked: 'battlefield',
      rest: 'libraryBottom',
    });
  });

  test('two of the three return under your control and the other is at the bottom of your library, for several seeds', () => {
    const left = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const g = start(seed, CREATURES);
      g.act(0).cast(WALTZ, { targets: CREATURES, pay: true });
      g.passAll();
      const library = g.state.seats[0]?.library ?? [];
      const bottom = library[library.length - 1];
      const owner = CREATURES.filter((n) => {
        try {
          g.expect.zone(n, 'library', { seat: 0, count: 1 });
          return true;
        } catch {
          return false;
        }
      });
      expect(owner).toHaveLength(1);
      const [only] = owner;
      if (only === undefined || bottom === undefined) throw new Error('no card at the bottom');
      expect(bottom).toBe(g.id({ name: only, zone: 'library' }));
      left.add(only);
      for (const n of CREATURES.filter((c) => c !== only)) {
        g.expect.zone(n, 'battlefield', { seat: 0 });
      }
      g.expect.librarySize(0, FILLER.length + 1);
      g.expect.zone(WALTZ, 'graveyard', { seat: 0 });
      g.expect.invariants();
    }
    expect([...left].sort()).toEqual([...CREATURES].sort());
  });

  test('two cards in the graveyard are not enough: the spell needs three targets', () => {
    const g = start(1, [BEARS, ELVES]);
    expect(() => g.act(0).cast(WALTZ, { targets: [BEARS, ELVES], pay: true })).toThrow();
  });
});

describe('Dark Impostor: "This creature has all activated abilities of all creature cards exiled with it."', () => {
  const impostor = real('Dark Impostor');
  const IMPOSTOR = impostor.name;
  const PUMPER = 'SYNTHETIC Parsed Pumper';
  const pumper = parsed(PUMPER, 'Creature — Wizard', '{1}: ~ gets +1/+0 until end of turn.', {
    manaCost: '{1}',
    power: '1',
    toughness: '1',
  });

  const start = (theirs: readonly string[], opponents = 1) => {
    let b = scenario({ seats: opponents + 1 })
      .define(impostor)
      .define(pumper)
      .seat(0)
      .battlefield(IMPOSTOR)
      .battlefield('Swamp', { count: 2 })
      .battlefield('Mountain', { count: 6 })
      .library(...FILLER);
    for (let seat = 1; seat <= opponents; seat++) {
      b = b
        .seat(seat)
        .battlefield(...(seat === 1 ? theirs : []))
        .library(...FILLER);
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  /** Whether the Impostor has an ability after its own two (the one it was given). */
  const grants = (g: ReturnType<typeof start>): boolean => {
    try {
      g.expect.legal(0, { activate: IMPOSTOR, ability: 2 });
      return true;
    } catch {
      return false;
    }
  };

  test('the card is valid and links its exile ability to the static one', () => {
    expect(validateCard(impostor)).toEqual([]);
    const [exiler, reader] = impostor.faces[0]?.abilities ?? [];
    expect(JSON.stringify(exiler)).toContain('"linked":true');
    expect(reader).toMatchObject({
      kind: 'static',
      static: { kind: 'grantActivatedAbilitiesOfLinkedExile', subject: { kind: 'this' } },
    });
  });

  test('exiling a creature with a mana ability gives the Impostor that ability', () => {
    const g = start([ELVES]);
    expect(grants(g)).toBe(false);
    g.act(0).activate(IMPOSTOR, { targets: [ELVES], pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'exile', { seat: 1 });
    g.expect.counters(IMPOSTOR, { '+1/+1': 1 });
    g.act(0).tapForMana(IMPOSTOR);
    g.expect.pool(0, 'G');
    g.expect.invariants();
  });

  test('a non-mana activated ability of the exiled creature can be activated by the Impostor', () => {
    const g = start([PUMPER]);
    g.act(0).activate(IMPOSTOR, { targets: [PUMPER], pay: true });
    g.passAll();
    g.expect.zone(PUMPER, 'exile', { seat: 1 });
    g.expect.pt(IMPOSTOR, 3, 3);
    g.act(0).activate(IMPOSTOR, { ability: 2, pay: true });
    g.passAll();
    g.expect.pt(IMPOSTOR, 4, 3);
    g.expect.invariants();
  });

  test('a creature with no activated ability gives nothing, and the Impostor has no more abilities (3 opponents)', () => {
    const g = start([BEARS], 3);
    g.act(0).activate(IMPOSTOR, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    expect(grants(g)).toBe(false);
    g.expect.invariants();
  });
});
