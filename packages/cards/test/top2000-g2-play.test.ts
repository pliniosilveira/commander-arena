// The last cards of the top 2,000, group 2: their REAL Oracle texts (the golden corpus) go through the grammar with no override and are played through applyAction.
import { readFileSync } from 'node:fs';
import type { CardDefinition, Seat } from '@commander-arena/engine';
import { checkInvariants, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const synthetic = (card: Parameters<typeof syntheticCard>[0]) =>
  importCard(syntheticCard(card), undefined, NO_OVERRIDES).definition;

const creature = (name: string, typeLine: string, power: string, toughness: string, text = '') =>
  synthetic({ name, manaCost: '{1}{G}', typeLine, oracleText: text, power, toughness });

const BEAR = creature('SYNTHETIC Bear', 'Creature — Bear', '2', '2');
const ELF = creature('SYNTHETIC Elf', 'Creature — Elf Scout', '1', '1');

function table(
  cards: readonly CardDefinition[],
  configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  seats = 3,
) {
  let s = scenario({ seats });
  for (const card of cards) s = s.define(card);
  for (let i = 0; i < seats; i += 1)
    s = s.seat(i).library(...Array.from({ length: 20 }, () => 'Plains'));
  return configure(s).at('precombatMain', { active: 0, turn: 3 }).build();
}

/** Answers ordering prompts and passes until nothing is on the stack. */
function settle(g: ScenarioGame): void {
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
    else return;
  }
}

const seatOf = (g: ScenarioGame, n: Seat) => {
  const s = g.state.seats[n];
  if (s === undefined) throw new Error(`no seat ${n}`);
  return s;
};

describe('Maha, Its Feathers Night', () => {
  const MAHA = real('Maha, Its Feathers Night');
  const PUMPED = creature('SYNTHETIC Pumped', 'Creature — Ox', '3', '4');
  const LORD = creature(
    'SYNTHETIC Lord',
    'Creature — Wizard',
    '2',
    '2',
    'Creatures you control get +0/+2.',
  );

  test('opposing creatures have base toughness 1, power unchanged; bonuses still apply', () => {
    const g = table([MAHA, BEAR, PUMPED, LORD], (b) =>
      b
        .seat(0)
        .battlefield(MAHA.name, BEAR.name)
        .seat(1)
        .battlefield(PUMPED.name)
        .seat(2)
        .battlefield(BEAR.name, LORD.name),
    );
    g.expect.pt(`${BEAR.name}[0]`, 2, 2);
    g.expect.pt(`${BEAR.name}[1]`, 2, 3);
    g.expect.pt(PUMPED.name, 3, 1);
    g.expect.pt(MAHA.name, 6, 5);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Leyline of the Guildpact', () => {
  const LEYLINE = real('Leyline of the Guildpact');
  const LAND = synthetic({
    name: 'SYNTHETIC Waste',
    typeLine: 'Land',
    oracleText: '{T}: Add {C}.',
  });

  test('your nonland permanents are all colors, your lands every basic land type; others are not', () => {
    const g = table([LEYLINE, BEAR, LAND], (b) =>
      b.seat(0).battlefield(LEYLINE.name, BEAR.name, LAND.name).seat(1).battlefield(BEAR.name),
    );
    const colors = ['W', 'U', 'B', 'R', 'G'];
    g.expect.derived(`${BEAR.name}[0]`, { colors });
    g.expect.derived(LEYLINE.name, { colors });
    g.expect.derived(`${BEAR.name}[1]`, { colors: ['G'] });
    g.expect.derived(LAND.name, {
      colors: [],
      subtypes: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'],
    });
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Allosaurus Shepherd', () => {
  const SHEPHERD = real('Allosaurus Shepherd');
  const PUMP = `${SHEPHERD.name}`;

  test('Elves you control become 5/5 Dinosaurs as well until end of turn; others do not', () => {
    const g = table([SHEPHERD, ELF, BEAR], (b) =>
      b
        .seat(0)
        .battlefield(PUMP, ELF.name, BEAR.name, ...Array.from({ length: 6 }, () => 'Forest'))
        .seat(1)
        .battlefield(ELF.name),
    );
    g.act(0).activate(SHEPHERD.name, { pay: true });
    settle(g);
    g.expect.pt(`${ELF.name}[0]`, 5, 5);
    g.expect.pt(SHEPHERD.name, 5, 5);
    g.expect.pt(BEAR.name, 2, 2);
    g.expect.pt(`${ELF.name}[1]`, 1, 1);
    g.expect.derived(`${ELF.name}[0]`, { subtypes: ['Elf', 'Scout', 'Dinosaur'] });
    g.expect.derived(`${ELF.name}[1]`, { subtypes: ['Elf', 'Scout'] });
    g.advanceTo('upkeep');
    g.expect.pt(`${ELF.name}[0]`, 1, 1);
    g.expect.derived(`${ELF.name}[0]`, { subtypes: ['Elf', 'Scout'] });
    expect(checkInvariants(g.state)).toEqual([]);
  });
});
