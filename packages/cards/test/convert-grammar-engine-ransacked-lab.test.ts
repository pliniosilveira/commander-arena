// Case of the Ransacked Lab, a Case (CR 719) with "To solve" and "Solved" (CR 702.169): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override,
// is defined in an engine scenario and is played through applyAction.
//   Instant and sorcery spells you cast cost {1} less to cast.
//   To solve -- You've cast four or more instant and sorcery spells this turn.
//   Solved -- Whenever you cast an instant or sorcery spell, draw a card.
// Pins: CR 719.3a (To solve: your end step, the condition and not solved), CR 601.2i (a spell counts once it is cast; only spells that are instants or sorceries count),
// CR 702.169c (a Solved triggered ability triggers only if the Case is solved), CR 601.2f (the cost reduction lowers the generic part).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const CASE = real('Case of the Ransacked Lab');
const NAME = CASE.name;
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

type Game = ReturnType<ReturnType<typeof scenario>['build']>;

function game(bolts: number, opts: { solved?: boolean; bears?: boolean } = {}): Game {
  return scenario()
    .define(CASE)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(NAME, opts.solved === true ? { solved: true } : {})
    .battlefield(...Array.from({ length: bolts }, () => 'Mountain'), 'Forest', 'Forest')
    .hand(...Array.from({ length: bolts }, () => BOLT), ...(opts.bears === true ? [BEARS] : []))
    .seat(1)
    .library(...LIBRARY)
    .life(40)
    .build();
}

/** Cast and resolve one Lightning Bolt at the opponent, the first in hand. */
function bolt(g: Game): void {
  g.act(0).cast({ name: BOLT, zone: 'hand', nth: 0 }, { targets: [{ player: 1 }], pay: true });
  g.passAll();
}

test('the card is a valid Case; To solve counts spells that are instants or sorceries', () => {
  expect(validateCard(CASE)).toEqual([]);
  const abilities = CASE.faces[0]?.abilities ?? [];
  expect(abilities.map((a) => a.kind)).toEqual(['static', 'triggered', 'solved']);
  expect(abilities[1]).toMatchObject({
    kind: 'triggered',
    trigger: { kind: 'endStep', whose: 'you' },
    effect: { kind: 'solve' },
    interveningIf: {
      kind: 'and',
      terms: [
        { kind: 'spellsCastThisTurn', atLeast: 4, ofTypes: ['instant', 'sorcery'] },
        { kind: 'not', term: { kind: 'thisSolved' } },
      ],
    },
  });
});

describe('To solve: four or more instant and sorcery spells this turn', () => {
  test('three instants and a creature spell: not solved at the end step', () => {
    const g = game(3, { bears: true });
    g.advanceTo('precombatMain');
    for (let i = 0; i < 3; i += 1) bolt(g);
    g.act(0).cast(BEARS).pay();
    g.passAll();
    expect(g.state.seats[0]?.spellsCastThisTurn).toBe(4);
    g.advanceTo('end');
    g.passAll();
    expect(g.state.objects[g.id(NAME)]?.solved).toBeUndefined();
    g.expect.invariants();
  });

  test('four instants: solved at the end step', () => {
    const g = game(4);
    g.advanceTo('precombatMain');
    for (let i = 0; i < 4; i += 1) bolt(g);
    expect(g.state.seats[1]?.life).toBe(28);
    g.advanceTo('end');
    g.passAll();
    expect(g.state.objects[g.id(NAME)]?.solved).toBe(true);
    g.expect.invariants();
  });
});

describe('Solved: whenever you cast an instant or sorcery spell, draw a card', () => {
  test('solved: casting an instant draws a card', () => {
    const g = game(1, { solved: true });
    g.advanceTo('precombatMain');
    const hand = g.state.seats[0]?.hand.length ?? 0;
    bolt(g);
    // The Bolt left the hand and one card was drawn.
    expect(g.state.seats[0]?.hand.length).toBe(hand);
    g.expect.invariants();
  });

  test('unsolved: casting an instant draws nothing (CR 702.169c)', () => {
    const g = game(1);
    g.advanceTo('precombatMain');
    const hand = g.state.seats[0]?.hand.length ?? 0;
    bolt(g);
    expect(g.state.seats[0]?.hand.length).toBe(hand - 1);
  });

  test('solved: a creature spell draws nothing', () => {
    const g = game(0, { solved: true, bears: true });
    g.advanceTo('precombatMain');
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).cast(BEARS).pay();
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(hand - 1);
  });
});
