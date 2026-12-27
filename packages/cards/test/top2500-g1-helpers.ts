// The last cards of the top 2,500, group 1: their REAL Oracle texts (the golden corpus) through the grammar with no override, on tables of synthetic cards.
import { readFileSync } from 'node:fs';
import type { CardDefinition, SeatId } from '@commander-arena/engine';
import { checkInvariants, getLegalActions, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

export function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

export const synthetic = (card: Parameters<typeof syntheticCard>[0]) =>
  importCard(syntheticCard(card), undefined, NO_OVERRIDES).definition;

export const creature = (name: string, typeLine: string, power: string, toughness: string, text = '') =>
  synthetic({ name, manaCost: '{1}{G}', typeLine, oracleText: text, power, toughness });

export const BEAR = creature('SYNTHETIC Bear', 'Creature — Bear', '2', '2');
export const ELF = creature('SYNTHETIC Elf', 'Creature — Elf Scout', '1', '1');

export function table(
  cards: readonly CardDefinition[],
  configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  seats = 3,
  active: SeatId = 0,
) {
  let s = scenario({ seats });
  for (const card of cards) s = s.define(card);
  s = configure(s);
  // Cards a test puts in a library stay on top: the filler goes under them.
  for (let i = 0; i < seats; i += 1)
    s = s.seat(i).library(...Array.from({ length: 20 }, () => 'Plains'));
  return s.at('precombatMain', { active, turn: 3 }).build();
}

/** Answers ordering prompts and passes until nothing is on the stack. */
export function settle(g: ScenarioGame): void {
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
    else return;
  }
}

export const seatOf = (g: ScenarioGame, n: SeatId) => {
  const s = g.state.seats[n];
  if (s === undefined) throw new Error(`no seat ${n}`);
  return s;
};

