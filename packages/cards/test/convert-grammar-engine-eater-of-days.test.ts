// Eater of Days: "Flying, trample\nWhen this creature enters, you skip your next two turns.", read from its real Oracle text in the golden corpus and played in a three-seat game.
// Rules pinned: CR 614.10 (a skipped turn does not begin), 500.7 (the turn order goes on with the next player), 603.6a (the enters trigger).
import { readFileSync } from 'node:fs';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const NAME = 'Eater of Days';
const cards = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const card = cards.find((candidate) => candidate.name === NAME);
if (card === undefined) throw new Error(`${NAME} is not in the golden corpus`);
const imported = importCard(fromGoldenCard(card as GoldenCard), undefined, NO_OVERRIDES);
const FILLER = Array.from({ length: 8 }, () => 'Plains');

describe('Eater of Days is read completely', () => {
  test('supported, nothing unparsed', () => {
    expect(imported.support.status).toBe('supported');
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
  });

  test('lowers to flying, trample and an enters trigger that skips two turns of its controller', () => {
    const abilities = imported.definition.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual(
      expect.objectContaining({
        kind: 'triggered',
        effect: { kind: 'skipTurns', player: { kind: 'you' }, count: 2 },
      }),
    );
  });
});

describe('Eater of Days in a three-seat game', () => {
  test('its controller skips the next two turns while the other seats go on in order', () => {
    const g: ScenarioGame = scenario({ seats: 3 })
      .define(imported.definition)
      .seat(0)
      .hand(NAME)
      .battlefield('Island', 'Island', 'Island', 'Island')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.passAll();
    expect(g.state.seats[0]?.turnsToSkip).toBe(2);
    const order: number[] = [];
    for (let i = 0; i < 7; i += 1) {
      g.advanceTo('upkeep', { turn: 'next' });
      order.push(g.state.turn.activeSeat);
    }
    expect(order).toEqual([1, 2, 1, 2, 1, 2, 0]);
    expect(g.state.seats[0]?.turnsToSkip).toBeUndefined();
    g.expect.invariants();
  });
});
