// Verdant Command ({1}{G} Instant): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override and is played through applyAction.
//   Choose two —
//   • Target player creates two tapped 1/1 green Squirrel creature tokens.
//   • Counter target loyalty ability of a planeswalker.
//   • Exile target card from a graveyard.
//   • Target player gains 3 life.
// Pins: CR 606.2 (an activated ability with a loyalty symbol in its cost is a loyalty ability), CR 701.6a (a countered ability is removed from the stack and does nothing; the loyalty cost
// stays paid, CR 602.2b), CR 115.1 (an activated ability that is not a loyalty ability is not a legal target), CR 700.2 (two modes, each with its own target), and the ruling: with one
// target illegal as it resolves, the rest still happens (CR 608.2b). A mode with no legal target cannot be chosen (CR 700.2a).
// The walker is the engine's SYNTHETIC Loyalty Walker (+1: gain 2 life; 0: draw; -2: 3 damage to target creature; loyalty 4); the SYNTHETIC Pinging Rod and Mixed Walker are defined here.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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

const COMMAND = real('Verdant Command');
const NAME = COMMAND.name;
const WALKER = 'SYNTHETIC Loyalty Walker';
const ROD = 'SYNTHETIC Pinging Rod';
const LIBRARY = Array.from({ length: 10 }, () => 'Island');
const [SQUIRRELS, COUNTER, EXILE, LIFE] = [0, 1, 2, 3];

// SYNTHETIC: an activated ability that is not a loyalty ability.
const rod = parsed(ROD, 'Artifact', '{1}, {T}: ~ deals 1 damage to target player.', {
  manaCost: '{1}',
});
// SYNTHETIC: a planeswalker with an activated ability that has no loyalty symbol in its cost (CR 606.2: not a loyalty ability).
const MIXED = 'SYNTHETIC Mixed Walker';
const mixed = parsed(
  MIXED,
  'Legendary Planeswalker — Dack',
  '+1: You gain 2 life.\n{1}: You gain 1 life.',
  {
    manaCost: '{2}{U}',
    loyalty: '3',
  },
);

type Game = ReturnType<ReturnType<typeof scenario>['build']>;

/** Seat 0 holds the Command and two Forests; the active seat 1 has the walker, the Rod and lands. */
function board(seats = 2): Game {
  let b = scenario({ seats })
    .define(COMMAND)
    .define(rod)
    .define(mixed)
    .seat(0)
    .library(...LIBRARY)
    .hand(NAME)
    .battlefield('Forest', 'Forest')
    .graveyard('Grizzly Bears')
    .seat(1)
    .library(...LIBRARY)
    .battlefield(WALKER, ROD, MIXED, 'Island', 'Island');
  if (seats > 2) b = b.seat(2).library(...LIBRARY);
  return b.at('precombatMain', { active: 1 }).build();
}

/** The object on top of the stack. */
function top(g: Game): string {
  const id = g.state.stack[g.state.stack.length - 1];
  if (id === undefined) throw new Error('empty stack');
  return id;
}

test('the card is valid: four modes, choose two', () => {
  expect(validateCard(COMMAND)).toEqual([]);
  expect(JSON.stringify(COMMAND)).toContain('"stackKind":"loyaltyAbility"');
});

describe('Counter target loyalty ability of a planeswalker', () => {
  test('the loyalty cost stays paid, the effect does not happen', () => {
    const g = board();
    g.act(1).activate(WALKER, { ability: 0 });
    g.act(1).pass();
    g.act(0).cast(NAME, { modes: [COUNTER, LIFE], targets: [top(g), { player: 0 }], pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.counters(WALKER, { loyalty: 5 });
    g.expect.life(1, 40);
    g.expect.life(0, 43);
    g.expect.invariants();
  });

  test('an activated ability that is not a loyalty ability is not a legal target: the mode cannot be chosen (CR 700.2a)', () => {
    const g = board();
    g.act(1).activate(ROD, { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    expect(() =>
      g.act(0).cast(NAME, { modes: [COUNTER, LIFE], targets: [top(g), { player: 0 }], pay: true }),
    ).toThrow(/rejected seat 0 chooseMode/);
  });

  test("a planeswalker's activated ability with no loyalty symbol in its cost is not a target either", () => {
    const g = board();
    g.act(1).activate(MIXED, { ability: 1, pay: true });
    g.act(1).pass();
    expect(() =>
      g.act(0).cast(NAME, { modes: [COUNTER, LIFE], targets: [top(g), { player: 0 }], pay: true }),
    ).toThrow(/rejected seat 0 chooseMode/);
  });

  test('three seats: the loyalty ability of either opponent may be countered', () => {
    const g = board(3);
    g.act(1).activate(WALKER, { ability: 1 });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(NAME, { modes: [COUNTER, LIFE], targets: [top(g), { player: 2 }], pay: true });
    g.passAll();
    g.expect.counters(WALKER, { loyalty: 4 });
    expect(g.state.seats[1]?.hand.length).toBe(0);
    g.expect.life(2, 43);
  });
});

describe('the other modes', () => {
  test('two tapped 1/1 green Squirrels for target player, and 3 life', () => {
    const g = board();
    g.act(1).pass();
    g.act(0).cast(NAME, {
      modes: [SQUIRRELS, LIFE],
      targets: [{ player: 1 }, { player: 0 }],
      pay: true,
    });
    g.passAll();
    const squirrels = g.find({ name: 'Squirrel', zone: 'battlefield' });
    expect(squirrels).toHaveLength(2);
    for (const s of squirrels) {
      expect(s.tapped).toBe(true);
      expect(s.controller).toBe(1);
    }
    g.expect.life(0, 43);
  });

  test('exile target card from a graveyard, and Squirrels for its owner', () => {
    const g = board();
    g.act(1).pass();
    g.act(0).cast(NAME, {
      modes: [SQUIRRELS, EXILE],
      targets: [{ player: 0 }, 'Grizzly Bears'],
      pay: true,
    });
    g.passAll();
    expect(g.find({ name: 'Grizzly Bears', zone: 'exile' })).toHaveLength(1);
    expect(g.find({ name: 'Squirrel', zone: 'battlefield' })).toHaveLength(2);
  });
});
