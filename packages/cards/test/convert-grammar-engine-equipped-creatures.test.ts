// Long-Lost Lances ("During your turn, creatures you control that are equipped have first strike and vigilance.") and Sting, the Glinting Dagger ("Equipped creature has first strike
// as long as it's blocking or blocked by a Goblin or Orc."): the REAL cards of the golden corpus, read through the grammar only and played through applyAction on 3 and 4 seat tables.
// No ruling of either card could be read (Scryfall is not reachable from the sandbox): nothing below rests on one.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const LANCES = real('Long-Lost Lances');
const STING = real('Sting, the Glinting Dagger');
const HERO = parsed('SYNTHETIC Hero', 'Creature — Human Knight', '', {
  power: '2',
  toughness: '2',
});
const BYSTANDER = parsed('SYNTHETIC Bystander', 'Creature — Human Peasant', '', {
  power: '2',
  toughness: '2',
});
const GOBLIN = parsed('SYNTHETIC Goblin', 'Creature — Goblin', '', { power: '1', toughness: '4' });
const ORC = parsed('SYNTHETIC Orc', 'Creature — Orc', '', { power: '1', toughness: '4' });
const ELF = parsed('SYNTHETIC Elf', 'Creature — Elf', '', { power: '1', toughness: '4' });

const FILLER = Array.from({ length: 30 }, () => 'Island');

/** A table of `seats` players: seat 0 plays, and every other seat gets its own library. */
const table = (seats: 3 | 4, ...defs: CardDefinition[]) => {
  let b = scenario({ seats });
  for (const d of defs) b = b.define(d);
  b = b.seat(0).library(...FILLER);
  for (let s = 1; s < seats; s++) b = b.seat(s as 1 | 2 | 3).library(...FILLER);
  return b;
};

describe('Long-Lost Lances (equipped creatures you control have first strike and vigilance during your turn)', () => {
  test.each([3, 4] as const)(
    'at a %i seat table: only your equipped creatures, only during your turn',
    (seats) => {
      const g = table(seats, LANCES, HERO, BYSTANDER)
        .seat(0)
        .battlefield(LANCES.name, { attachedTo: 'My Hero' })
        .battlefield(HERO.name, { label: 'My Hero' })
        .battlefield(BYSTANDER.name)
        .seat(1)
        .battlefield(HERO.name, { label: 'Their Hero' })
        .at('precombatMain', { active: 0, turn: 1 })
        .build();
      g.expect.derived('My Hero', { keywords: ['firstStrike', 'vigilance'] });
      g.expect.derived(BYSTANDER.name, { keywords: [] });
      g.expect.derived('Their Hero', { keywords: [] });
      // On another player's turn the creatures have neither keyword (CR 611.3a: "During your turn").
      g.advanceTo('upkeep', { turn: 'next' });
      g.expect.derived('My Hero', { keywords: [] });
    },
  );

  test('an equipped creature an opponent controls does not get it, even with your Equipment on it', () => {
    const g = table(3, LANCES, HERO)
      .seat(0)
      .battlefield(LANCES.name, { attachedTo: 'Their Hero' })
      .seat(1)
      .battlefield(HERO.name, { label: 'Their Hero' })
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.derived('Their Hero', { keywords: [] });
  });

  test('a creature that is unequipped loses it', () => {
    const g = table(3, LANCES, HERO)
      .seat(0)
      .battlefield(LANCES.name)
      .battlefield(HERO.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.derived(HERO.name, { keywords: [] });
  });
});

describe("Sting, the Glinting Dagger (equipped creature has first strike while it's blocking or blocked by a Goblin or Orc)", () => {
  const fight = (seats: 3 | 4, mine: CardDefinition, theirs: CardDefinition, blockerSeat = 1) => {
    let b = table(seats, STING, HERO, mine, theirs)
      .seat(0)
      .battlefield(STING.name, { attachedTo: HERO.name })
      .battlefield(HERO.name);
    for (let s = 1; s < seats; s++) {
      b = b.seat(s as 1 | 2 | 3);
      if (s === blockerSeat) b = b.battlefield(theirs.name);
    }
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test.each([3, 4] as const)(
    'at a %i seat table: an equipped attacker blocked by a Goblin has first strike only once it is blocked',
    (seats) => {
      const g = fight(seats, ELF, GOBLIN, seats - 1);
      g.expect.derived(HERO.name, { keywords: ['haste'] });
      g.advanceTo('declareAttackers');
      g.act(0).attack(HERO.name, { player: seats - 1 });
      g.advanceTo('declareBlockers');
      g.expect.derived(HERO.name, { keywords: ['haste'] });
      g.act(seats - 1).declareBlockers([{ blocker: GOBLIN.name, attacker: HERO.name }]);
      g.expect.derived(HERO.name, { keywords: ['haste', 'firstStrike'] });
    },
  );

  test('an Orc counts too, and a creature of another type does not', () => {
    const orc = fight(3, ELF, ORC);
    orc.advanceTo('declareAttackers');
    orc.act(0).attack(HERO.name, { player: 1 });
    orc.advanceTo('declareBlockers');
    orc.act(1).declareBlockers([{ blocker: ORC.name, attacker: HERO.name }]);
    orc.expect.derived(HERO.name, { keywords: ['haste', 'firstStrike'] });

    const elf = fight(3, GOBLIN, ELF);
    elf.advanceTo('declareAttackers');
    elf.act(0).attack(HERO.name, { player: 1 });
    elf.advanceTo('declareBlockers');
    elf.act(1).declareBlockers([{ blocker: ELF.name, attacker: HERO.name }]);
    elf.expect.derived(HERO.name, { keywords: ['haste'] });
  });

  test('an equipped blocker blocking a Goblin has first strike', () => {
    const g = table(3, STING, HERO, GOBLIN)
      .seat(0)
      .battlefield(GOBLIN.name)
      .seat(1)
      .battlefield(STING.name, { attachedTo: HERO.name })
      .battlefield(HERO.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(GOBLIN.name, { player: 1 });
    g.advanceTo('declareBlockers');
    g.expect.derived(HERO.name, { keywords: ['haste'] });
    g.act(1).declareBlockers([{ blocker: HERO.name, attacker: GOBLIN.name }]);
    g.expect.derived(HERO.name, { keywords: ['haste', 'firstStrike'] });
  });

  test('the first strike decides the combat: the equipped creature kills the Goblin before it deals damage', () => {
    const big = parsed('SYNTHETIC Big Goblin', 'Creature — Goblin', '', {
      power: '3',
      toughness: '2',
    });
    const g = table(3, STING, HERO, big)
      .seat(0)
      .battlefield(STING.name, { attachedTo: HERO.name })
      .battlefield(HERO.name)
      .seat(1)
      .battlefield(big.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(HERO.name, { player: 1 });
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: big.name, attacker: HERO.name }]);
    g.advanceTo('postcombatMain');
    // The Hero (3/3 with Sting) struck first and killed the 3/2 Goblin; it took no damage.
    g.expect.zone(big.name, 'graveyard', { seat: 1 });
    g.expect.zone(HERO.name, 'battlefield', { seat: 0 });
  });

  test('with no combat the condition is false', () => {
    const g = table(3, STING, HERO)
      .seat(0)
      .battlefield(STING.name, { attachedTo: HERO.name })
      .battlefield(HERO.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.derived(HERO.name, { keywords: ['haste'] });
  });
});
