// Tromokratis (REAL, from the golden corpus): "Tromokratis has hexproof unless it's attacking or blocking." and "Tromokratis can't be blocked unless all creatures defending player
// controls block it." read through the grammar only and played through applyAction. CR 506.4, 509.1b, 611.3a. The blockers are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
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
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const KRAKEN = real('Tromokratis');
const SMALL = { manaCost: '{1}', power: '1', toughness: '1' } as const;
const BEAR_A = parsed('SYNTHETIC Bear A', 'Creature — Bear', '', SMALL);
const BEAR_B = parsed('SYNTHETIC Bear B', 'Creature — Bear', '', SMALL);

function attacked(): ScenarioGame {
  const g = scenario({ seats: 3 })
    .define(KRAKEN)
    .define(BEAR_A)
    .define(BEAR_B)
    .seat(0)
    .battlefield(KRAKEN.name)
    .seat(1)
    .battlefield(BEAR_A.name)
    .battlefield(BEAR_B.name)
    .seat(2)
    .at('precombatMain', { active: 0 })
    .build();
  return g;
}

const keywordsOf = (g: ScenarioGame) =>
  getView(g.state, 1).battlefield.find((o) => o.name === KRAKEN.name)?.keywords ?? [];

describe('Tromokratis', () => {
  test('has hexproof outside combat and not while attacking (CR 506.4, 611.3a)', () => {
    const g = attacked();
    expect(keywordsOf(g)).toContain('hexproof');
    g.advanceTo('declareAttackers');
    g.act(0).attack(KRAKEN.name, { player: 1 });
    g.advanceTo('declareBlockers');
    expect(keywordsOf(g)).not.toContain('hexproof');
  });

  test('is blocked only by every creature the defending player controls (CR 509.1b)', () => {
    const g = attacked();
    g.advanceTo('declareAttackers');
    g.act(0).attack(KRAKEN.name, { player: 1 });
    g.advanceTo('declareBlockers');
    expect(g.act(1).try.declareBlockers([{ blocker: BEAR_A.name, attacker: KRAKEN.name }]).ok).toBe(
      false,
    );
    expect(
      g.act(1).try.declareBlockers([
        { blocker: BEAR_A.name, attacker: KRAKEN.name },
        { blocker: BEAR_B.name, attacker: KRAKEN.name },
      ]),
    ).toMatchObject({ ok: true });
  });
});
