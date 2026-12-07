// Regenerations Restored: "Vanishing 12 ... Whenever one or more time counters are removed from this enchantment, scry 1 and you gain 1 life. Then if this enchantment has no time
// counters on it, exile it. When you do, take an extra turn after this one.", read from its real Oracle text in the golden corpus and played in a three-seat game.
// Rules pinned: CR 122.1 (counters), 603.2 (the trigger fires once for one instance of removing, however many counters), 603.12 (a reflexive ability, created when the exile moved the
// permanent), 500.7 (the extra turn is taken directly after the current one), 702.63a (Vanishing: its own trigger sacrifices the permanent when the last counter is removed).
import { readFileSync } from 'node:fs';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const NAME = 'Regenerations Restored';
const cards = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const card = cards.find((candidate) => candidate.name === NAME);
if (card === undefined) throw new Error(`${NAME} is not in the golden corpus`);
const imported = importCard(fromGoldenCard(card as GoldenCard), undefined, NO_OVERRIDES);
const FILLER = Array.from({ length: 8 }, () => 'Plains');

describe('Regenerations Restored is read completely', () => {
  test('supported, nothing unparsed', () => {
    expect(imported.support.status).toBe('supported');
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
  });

  test('lowers to Vanishing 12 and a counters-removed trigger with a conditional exile and a reflexive extra turn', () => {
    const [keyword, triggered] = imported.definition.faces[0]?.abilities ?? [];
    expect(keyword).toMatchObject({ kind: 'keyword', keyword: { kind: 'vanishing', count: 12 } });
    expect(triggered).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'countersRemoved', what: { kind: 'this' }, counter: 'time' },
    });
    expect(JSON.stringify(triggered)).toContain(
      '{"kind":"reflexive","effect":{"kind":"extraTurn","player":{"kind":"you"}},"ifMoved":true,"carriesMoved":true}',
    );
  });
});

/** Answers what the upkeep asks until the stack is empty again: the order of the two triggers, the scry, and each pass. */
function settle(g: ScenarioGame, order: 'exileFirst' | 'sacrificeFirst'): void {
  for (let n = 0; n < 20; n += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') {
      const mine = d.triggers.findIndex((t) => JSON.stringify(t).includes('"countersRemoved"'));
      const others = d.triggers.map((_, index) => index).filter((index) => index !== mine);
      g.act(d.seat).orderTriggers(
        ...(order === 'exileFirst' ? [...others, mine] : [mine, ...others]),
      );
    } else if (d?.kind === 'arrangeCards') g.act(0).arrange({ top: ['top'] });
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
    else return;
  }
}

describe('Regenerations Restored in a three-seat game', () => {
  const board = (time: number) =>
    scenario({ seats: 3 })
      .define(imported.definition)
      .seat(0)
      .battlefield(NAME, { counters: { time } })
      .library('Island', { label: 'top' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('end', { active: 2, turn: 3 })
      .build();

  test('with counters left: the upkeep removes one, then scry 1 and 1 life, and nothing is exiled', () => {
    const g = board(3);
    g.advanceTo('upkeep', { turn: 'next' });
    settle(g, 'exileFirst');
    g.expect.zone(NAME, 'battlefield');
    expect(g.object(NAME).counters.time).toBe(2);
    expect(g.state.seats[0]?.life).toBe(41);
    expect(g.state.extraTurns ?? []).toEqual([]);
    g.expect.invariants();
  });

  test('the last counter: exile resolving first exiles it and creates the extra turn after this one', () => {
    const g = board(1);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(0);
    // Vanishing's sacrifice and this ability trigger together; the first one named goes on the stack first and resolves last, so this ability is named last.
    settle(g, 'exileFirst');
    g.expect.zone(NAME, 'exile');
    expect(g.state.extraTurns).toEqual([0]);
    expect(g.state.seats[0]?.life).toBe(41);
    g.expect.invariants();
  });

  test("Vanishing's sacrifice resolving first leaves nothing to exile: no extra turn (CR 400.7)", () => {
    const g = board(1);
    g.advanceTo('upkeep', { turn: 'next' });
    settle(g, 'sacrificeFirst');
    g.expect.zone(NAME, 'graveyard');
    expect(g.state.extraTurns ?? []).toEqual([]);
    expect(g.state.seats[0]?.life).toBe(41);
    g.expect.invariants();
  });
});
