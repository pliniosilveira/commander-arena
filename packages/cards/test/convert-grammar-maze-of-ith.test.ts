// "{T}: Untap target attacking creature. Prevent all combat damage that would be dealt to and dealt by that creature this turn." (Maze of Ith). The REAL Oracle text (the golden corpus's
// golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 608.2c ("that creature" is the target of the instruction before), CR 615.1
// (prevention effects), CR 510.1 (combat damage), and the card's rulings: it has no mana ability, and the creature is not removed from combat.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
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

const MAZE = real('Maze of Ith');
const BEARS = 'Grizzly Bears';
const LIB = Array.from({ length: 10 }, () => 'Forest');

/** Seat 1 attacks seat 0 with Bears; seat 0 has Maze of Ith and, when `block`, Bears of its own that block. */
function attackInto(block: boolean, maze: boolean) {
  let b = scenario({ seats: 2 })
    .define(MAZE)
    .seat(0)
    .library(...LIB)
    .battlefield(MAZE.name);
  if (block) b = b.battlefield(BEARS, { label: 'blocker' });
  const g = b
    .seat(1)
    .library(...LIB)
    .battlefield(BEARS, { label: 'attacker' })
    .at('precombatMain', { active: 1, turn: 4 })
    .build();
  g.advanceTo('declareAttackers');
  g.act(1).declareAttackers([{ attacker: 'attacker', target: { player: 0 } }]);
  g.advanceTo('declareBlockers');
  if (block) g.act(0).declareBlockers([{ blocker: 'blocker', attacker: 'attacker' }]);
  if (maze) {
    // The active player has priority first (CR 117.3b).
    g.act(1).pass();
    g.act(0).activate(MAZE.name, { targets: ['attacker'] });
    g.passAll();
  }
  return g;
}

describe('Maze of Ith: untap an attacker and prevent the combat damage dealt to and by it', () => {
  test('the card is valid and has no mana ability', () => {
    expect(validateCard(MAZE)).toEqual([]);
    expect(MAZE.faces[0]?.abilities.some((a) => a.kind === 'mana')).toBe(false);
  });

  test('an unblocked attacker is untapped, still attacking, and deals no combat damage', () => {
    const g = attackInto(false, true);
    g.expect.tapped('attacker', false);
    expect(g.state.combat?.attackers.length ?? 0).toBe(1);
    g.advanceTo('endOfCombat');
    expect(g.state.seats[0]?.life).toBe(40);
    g.expect.invariants();
  });

  test('a blocked attacker neither deals nor is dealt combat damage', () => {
    const g = attackInto(true, true);
    g.advanceTo('endOfCombat');
    expect(g.object('blocker').zone).toBe('battlefield');
    expect(g.object('attacker').zone).toBe('battlefield');
    expect(g.object('blocker').damage).toBe(0);
    expect(g.object('attacker').damage).toBe(0);
    g.expect.invariants();
  });

  test('without Maze of Ith the attacker deals its damage', () => {
    const g = attackInto(false, false);
    g.advanceTo('endOfCombat');
    expect(g.state.seats[0]?.life).toBe(38);
  });
});
