// The Blood Rites deck (issue 135), group C (counts and continuous effects): the real Oracle text of Carmen, Cruel Skymarcher, Pact of the Serpent, Radiant Destiny and Sorin, Lord of
// Innistrad goes through the grammar and is played through applyAction. The lowered nodes are what the engine runs; the opponent text is played with three seats.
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
  const card = cards.find((candidate) => candidate.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, `${name}: ${JSON.stringify(imported.support)}`).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const CARMEN = real('Carmen, Cruel Skymarcher');
const PACT = real('Pact of the Serpent');
const DESTINY = real('Radiant Destiny');
const SORIN = real('Sorin, Lord of Innistrad');

const vampire = (name: string, power: string, toughness: string, cost = '{1}{B}') =>
  parsed(name, 'Creature — Vampire', '', {
    manaCost: cost,
    power,
    toughness,
    colors: ['B'],
  });
const ELF = parsed('SYNTHETIC Elf', 'Creature — Elf', '', {
  manaCost: '{1}{G}',
  power: '1',
  toughness: '1',
  colors: ['G'],
});
const FILLER = Array.from({ length: 20 }, () => 'Island');

describe('Radiant Destiny: "As long as you have the city\'s blessing, they also have vigilance."', () => {
  const VAMP = vampire('SYNTHETIC Vampire', '2', '2');
  const THEIRS = vampire('SYNTHETIC Rival Vampire', '2', '2');
  const board = (blessing: boolean) => {
    const b = scenario()
      .define(DESTINY)
      .define(VAMP)
      .define(THEIRS)
      .define(ELF)
      .seat(0)
      .battlefield(DESTINY.name, { chosen: { creatureType: 'Vampire' } })
      .battlefield(VAMP.name)
      .battlefield(ELF.name);
    if (blessing) b.citysBlessing();
    return b.seat(1).battlefield(THEIRS.name).at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('the +1/+1 is unconditional and only for the chosen type you control', () => {
    const g = board(false);
    g.expect.pt(VAMP.name, 3, 3);
    g.expect.pt(ELF.name, 1, 1);
    g.expect.derived(VAMP.name, { keywords: [] });
    g.expect.invariants();
  });

  test("with the city's blessing the creatures of the type also have vigilance", () => {
    const g = board(true);
    g.expect.pt(VAMP.name, 3, 3);
    g.expect.derived(VAMP.name, { keywords: ['vigilance'] });
    g.expect.derived(ELF.name, { keywords: [] });
    g.expect.invariants();
  });

  test("an opponent's creatures of the type get neither", () => {
    const g = board(true);
    g.expect.pt(THEIRS.name, 2, 2);
    g.expect.derived(THEIRS.name, { keywords: [] });
  });

  test("an opponent's city's blessing gives nothing to my creatures", () => {
    const g = scenario()
      .define(DESTINY)
      .define(VAMP)
      .seat(0)
      .battlefield(DESTINY.name, { chosen: { creatureType: 'Vampire' } })
      .battlefield(VAMP.name)
      .seat(1)
      .citysBlessing()
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.derived(VAMP.name, { keywords: [] });
  });
});

describe('Pact of the Serpent: "Target player draws X cards and loses X life" in a three-seat game', () => {
  const VAMP = vampire('SYNTHETIC Vampire', '2', '2');
  const RIVAL = vampire('SYNTHETIC Rival Vampire', '2', '2');
  const board = () =>
    scenario({ seats: 3 })
      .define(PACT)
      .define(VAMP)
      .define(RIVAL)
      .define(ELF)
      .seat(0)
      .hand(PACT.name)
      .battlefield('Swamp', { count: 6 })
      .library(...FILLER)
      .seat(1)
      .battlefield(RIVAL.name)
      .library(...FILLER)
      .seat(2)
      .battlefield(VAMP.name, { count: 3 })
      .battlefield(ELF.name)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('the third seat draws and loses as many as the creatures of the chosen type it controls', () => {
    const g = board();
    g.act(0).cast(PACT.name, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.act(0).chooseOption('Vampire');
    g.passAll();
    g.expect.handSize(2, 3);
    g.expect.life(2, 37);
    g.expect.handSize(1, 0);
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  test('a seat with no creature of the chosen type draws and loses nothing', () => {
    const g = board();
    g.act(0).cast(PACT.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).chooseOption('Elf');
    g.passAll();
    // Seat 1 controls no Elf (the Elf is seat 2's): nothing is drawn and no life is lost.
    g.expect.handSize(1, 0);
    g.expect.life(1, 40);
    g.expect.invariants();
  });
});

describe('Carmen, Cruel Skymarcher: "return up to one target permanent card with mana value less than or equal to ~\'s power"', () => {
  const small = vampire('SYNTHETIC Small Vampire', '1', '1', '{1}');
  const big = vampire('SYNTHETIC Big Vampire', '3', '3', '{2}{B}');
  const board = () =>
    scenario()
      .define(CARMEN)
      .define(small)
      .define(big)
      .seat(0)
      .battlefield(CARMEN.name, { fresh: false })
      .graveyard(small.name, big.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test("a card whose mana value is at most Carmen's power returns to the battlefield", () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack(CARMEN.name, { player: 1 });
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets(small.name);
    g.passAll();
    g.expect.zone(small.name, 'battlefield', { seat: 0 });
    g.expect.zone(big.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a card whose mana value is above her power is not a legal target', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack(CARMEN.name, { player: 1 });
    expect(() => g.act(0).chooseTargets(big.name)).toThrow();
  });
});

describe('Sorin, Lord of Innistrad: "Destroy up to three target creatures and/or other planeswalkers. Return each card put into a graveyard this way ..." in a three-seat game', () => {
  const VAMP = vampire('SYNTHETIC Vampire', '2', '2');
  const walker = parsed('SYNTHETIC Walker', 'Planeswalker — Test', '', {
    manaCost: '{2}{U}',
    colors: ['U'],
    loyalty: '3',
  });
  const board = () =>
    scenario({ seats: 3 })
      .define(SORIN)
      .define(VAMP)
      .define(ELF)
      .define(walker)
      .seat(0)
      .battlefield(SORIN.name, { counters: { loyalty: 6 }, fresh: false })
      .library(...FILLER)
      .seat(1)
      .battlefield(VAMP.name)
      .library(...FILLER)
      .seat(2)
      .battlefield(ELF.name)
      .battlefield(walker.name)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('creatures and a planeswalker of two opponents come back under the controller of Sorin', () => {
    const g = board();
    g.act(0).activate(SORIN.name, { ability: 2 });
    g.act(0).chooseTargets(
      { name: VAMP.name, seat: 1, zone: 'battlefield' },
      { name: ELF.name, seat: 2, zone: 'battlefield' },
      { name: walker.name, seat: 2, zone: 'battlefield' },
    );
    g.passAll();
    g.expect.zone(VAMP.name, 'battlefield', { seat: 0 });
    g.expect.zone(ELF.name, 'battlefield', { seat: 0 });
    g.expect.zone(walker.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('Sorin himself is not a legal target ("other planeswalkers")', () => {
    const g = board();
    g.act(0).activate(SORIN.name, { ability: 2 });
    expect(() => g.act(0).chooseTargets(SORIN.name)).toThrow();
  });
});
