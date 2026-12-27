// Shared helpers of the top 2,500 group 2 tests: the REAL card rows of the golden corpus through the grammar with no override, and SYNTHETIC cards for the other parts.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { expect } from 'vitest';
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
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

export function made(card: NonNullable<Parameters<typeof syntheticCard>[0]>): CardDefinition {
  const imported = importCard(syntheticCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, card.name).toEqual([]);
  expect(imported.support.status, card.name).toBe('supported');
  return imported.definition;
}

export const spell = (name: string, oracleText: string, manaCost = '{0}', type = 'Instant') =>
  made({ name: `SYNTHETIC ${name}`, manaCost, typeLine: type, oracleText });

export const creature = (
  name: string,
  oracleText: string,
  power = 2,
  toughness = 2,
  manaCost = '{0}',
) =>
  made({
    name: `SYNTHETIC ${name}`,
    manaCost,
    typeLine: 'Creature — Beast',
    oracleText,
    power: String(power),
    toughness: String(toughness),
  });

export function table(
  cards: readonly CardDefinition[],
  configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  seats = 3,
  active = 0,
): ScenarioGame {
  let s = scenario({ seats });
  for (const card of cards) s = s.define(card);
  for (let i = 0; i < seats; i += 1)
    s = s.seat(i).library(...Array.from({ length: 10 }, () => 'Plains'));
  return configure(s).at('precombatMain', { active, turn: 3 }).build();
}

/** Passes until the stack is empty, answering the trigger orders. */
export function settle(g: ScenarioGame): void {
  for (let i = 0; i < 200; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.act(d.seat).pass();
    else return;
  }
  throw new Error('the stack does not empty');
}

export const zoneNames = (g: ScenarioGame, ids: readonly string[]): string[] =>
  ids.map((id) => {
    const card = g.state.objects[id as never]?.card;
    const instance = card == null ? undefined : g.state.cards[card];
    const def = instance === undefined ? undefined : g.state.definitions[instance.definition];
    return def?.faces[0]?.name ?? '?';
  });
