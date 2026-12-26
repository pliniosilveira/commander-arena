// The Doctor and historic cards of the ten-doctors group. The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are played at
// tables of three seats. Pins: CR 509.1b (restrictions), CR 603.12 (reflexive triggers), CR 613.4c (counts), CR 111.1 (tokens), CR 700.6 (historic).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { getView, validateCard } from '@commander-arena/engine';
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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const ACE = real('Ace, Fearless Rebel');
const BESSIE = real("Bessie, the Doctor's Roadster");
const THIRD = real('The Third Doctor');

const BEARS = 'Grizzly Bears';
const LIB = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains'];

const table = (...cards: CardDefinition[]) => {
  let s = scenario({ seats: 3 });
  for (const card of cards) s = s.define(card);
  for (let seat = 0; seat < 3; seat += 1) s.seat(seat as 0).library(...LIB);
  return s;
};

type G = ReturnType<ReturnType<typeof scenario>['build']>;
const names = (g: G) => getView(g.state, 0).battlefield.map((o) => o.name);

describe('Ace, Fearless Rebel', () => {
  test('sacrificing an artifact puts a counter on her and she fights the defending player’s creature', () => {
    const s = table(ACE);
    s.seat(0).battlefield('Ace, Fearless Rebel', 'Sol Ring');
    s.seat(1).battlefield(BEARS);
    s.seat(2).battlefield('Giant Spider');
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Ace, Fearless Rebel', { player: 1 });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    expect(names(g)).not.toContain(BEARS);
    expect(names(g)).toContain('Giant Spider');
    g.expect.counters('Ace, Fearless Rebel', { '+1/+1': 1 });
  });
});

describe("Bessie, the Doctor's Roadster", () => {
  test('another legendary creature can’t be blocked this turn', () => {
    const s = table(BESSIE, THIRD);
    s.seat(0).battlefield("Bessie, the Doctor's Roadster", 'The Third Doctor', BEARS, 'Giant Spider');
    s.seat(1).battlefield('Llanowar Elves');
    const g = s.at('precombatMain').build();
    g.act(0).activate("Bessie, the Doctor's Roadster");
    g.act(0).choosePermanents(BEARS, 'Giant Spider');
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(["Bessie, the Doctor's Roadster", 'The Third Doctor'], { player: 1 });
    g.passAll();
    g.advanceTo('declareBlockers', { block: false });
    expect(() =>
      g.act(1).declareBlockers([{ blocker: 'Llanowar Elves', attacker: 'The Third Doctor' }]),
    ).toThrow();
    g.act(1).declareBlockers([
      { blocker: 'Llanowar Elves', attacker: "Bessie, the Doctor's Roadster" },
    ]);
  });
});

describe('The Third Doctor', () => {
  test('counts the noncreature tokens you control', () => {
    const s = table(THIRD);
    s.seat(0)
      .hand('The Third Doctor')
      .battlefield('Forest', 'Forest', 'Island', 'Island', 'Plains');
    const g = s.at('precombatMain').build();
    g.act(0).cast('The Third Doctor', { pay: true });
    g.passAll();
    g.act(0).chooseOption(g.state.pending?.kind === 'chooseOption' ? (g.state.pending.options[2] ?? '') : '');
    g.passAll();
    expect(names(g)).toContain('Treasure');
    g.expect.pt('The Third Doctor', 3, 3);
  });
});
