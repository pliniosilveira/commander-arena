// Sting, Bilbo's Sword ("When ~ enters, put a hone counter on ~ for each creature target opponent controls. Attach ~ to up to one target creature you control." and "(Each hone counter on an
// Equipment grants +1/+0 to equipped creature.)"): the REAL card of the golden corpus, read through the grammar only and played through applyAction on 3 and 4 seat tables.
// Rulings (from the task brief, not fetched here: unverified): the +1/+0 comes from the counter itself, not from an ability, applies only while the Equipment is attached, and works for hone
// counters on any Equipment. The CR text was not available in this session, so no rule number is cited for hone counters.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const card = cards.find((c) => c.name === "Sting, Bilbo's Sword");
if (card === undefined) throw new Error("Sting, Bilbo's Sword is not in the golden corpus");
const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
const STING = imported.definition;

const HERO = parsed('SYNTHETIC Hero', 'Creature — Human Knight', '', {
  power: '2',
  toughness: '2',
});
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', { power: '2', toughness: '2' });
const SWORD = parsed('SYNTHETIC Plain Sword', 'Artifact — Equipment', '', { manaCost: '{1}' });

const FILLER = Array.from({ length: 30 }, () => 'Island');

/** A table of `seats` players: seat 1 has two creatures, the last seat has one more, seat 0 has the Hero and the mana. */
const table = (seats: 3 | 4) => {
  let b = scenario({ seats }).define(STING).define(HERO).define(BEAR).define(SWORD);
  b = b
    .seat(0)
    .library(...FILLER)
    .hand(STING.name)
    .battlefield('Plains', { count: 3 })
    .battlefield(HERO.name);
  for (let s = 1; s < seats; s++) {
    b = b.seat(s as 1 | 2 | 3).library(...FILLER);
    if (s === 1) b = b.battlefield(BEAR.name, BEAR.name);
    if (s === seats - 1) b = b.battlefield(BEAR.name);
  }
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
};

describe("Sting, Bilbo's Sword: the grammar reads and the engine runs it", () => {
  test('supported', () => {
    expect(imported.support.status).toBe('supported');
  });

  test.each([3, 4] as const)(
    'at a %i seat table: a hone counter per creature the chosen opponent controls, then attached',
    (seats) => {
      const g = table(seats);
      g.act(0).cast(STING.name, { pay: true });
      g.passAll();
      g.act(0).chooseTargets({ player: 1 }, { name: HERO.name, seat: 0, zone: 'battlefield' });
      g.passAll();
      g.expect.counters(STING.name, { hone: 2 });
      g.expect.pt(HERO.name, 4, 2);
      g.expect.invariants();
    },
  );

  test('the target opponent matters: the last seat has one creature', () => {
    const g = table(4);
    g.act(0).cast(STING.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 3 }, { name: HERO.name, seat: 0, zone: 'battlefield' });
    g.passAll();
    g.expect.counters(STING.name, { hone: 1 });
    g.expect.pt(HERO.name, 3, 2);
  });

  test('up to one: with no creature chosen the counters are still put and Sting stays unattached', () => {
    const g = table(3);
    g.act(0).cast(STING.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.counters(STING.name, { hone: 2 });
    g.expect.pt(HERO.name, 2, 2);
  });

  test('the bonus is there only while attached, and hone counters on any Equipment give it', () => {
    const g = scenario({ seats: 3 })
      .define(SWORD)
      .define(HERO)
      .seat(0)
      .library(...FILLER)
      .battlefield(HERO.name, { label: 'My Hero' })
      .battlefield(SWORD.name, { label: 'Loose', counters: { hone: 3 } })
      .battlefield(SWORD.name, { label: 'Worn', attachedTo: 'My Hero', counters: { hone: 2 } })
      .seat(1)
      .library(...FILLER)
      .battlefield(HERO.name, { label: 'Their Hero', counters: { hone: 5 } })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    // Only the attached Equipment counts (2); the loose one and counters on a creature add nothing.
    g.expect.pt('My Hero', 4, 2);
    g.expect.pt('Their Hero', 2, 2);
    g.expect.invariants();
  });
});
