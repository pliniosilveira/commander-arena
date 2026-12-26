// Thijarian Witness (the real card of the golden corpus): "Bear Witness — Whenever another creature dies, if it was attacking or blocking alone, exile it and investigate." Pins CR 506.5
// (attacking or blocking alone), 603.4 (intervening "if") and 603.10a (read from last-known information), at three seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const WITNESS = real('Thijarian Witness');
const BEAR = synthetic('SYNTHETIC Bear');
const WALL = synthetic('SYNTHETIC Wall', { power: 5, toughness: 9 });
const BOLT = synthetic('SYNTHETIC Kill', {
  types: ['instant'],
  manaCost: ['1'],
  power: null,
  toughness: null,
  spell: {
    targets: [
      { id: 'c', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 'c' } },
  },
});

function game() {
  let b = scenario({ seats: 3 });
  for (const c of [WITNESS, BEAR, WALL, BOLT]) b = b.define(c);
  b = b
    .seat(0)
    .battlefield(WITNESS.name, `${BEAR.name}`, `${BEAR.name}`, 'Island')
    .hand(BOLT.name)
    .library('Island', 'Island');
  b = b.seat(1).battlefield(WALL.name, BEAR.name).library('Island', 'Island');
  b = b.seat(2).library('Island', 'Island');
  return b.at('beginningOfCombat', { active: 0 }).build();
}

const clues = (g: ReturnType<typeof game>) => g.find({ name: 'Clue', zone: 'battlefield' }).length;

describe('Thijarian Witness', () => {
  test('a lone attacker that dies is exiled and you investigate', () => {
    const g = game();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([`${BEAR.name}[0]`], { player: 1 });
    g.passAll();
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: WALL.name, attacker: `${BEAR.name}[0]` }]);
    g.advanceTo('endOfCombat');
    g.passAll();
    expect(g.find({ name: BEAR.name, zone: 'exile' })).toHaveLength(1);
    expect(clues(g)).toBe(1);
    g.expect.invariants();
  });

  test('two attackers that die together were not alone', () => {
    const g = game();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([`${BEAR.name}[0]`, `${BEAR.name}[1]`], { player: 1 });
    g.passAll();
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([
      { blocker: WALL.name, attacker: `${BEAR.name}[0]` },
      { blocker: BEAR.name, attacker: `${BEAR.name}[1]` },
    ]);
    g.advanceTo('endOfCombat');
    g.passAll();
    expect(g.find({ name: BEAR.name, zone: 'exile' })).toHaveLength(0);
    expect(clues(g)).toBe(0);
  });

  test('a creature destroyed outside combat does not trigger', () => {
    const g = game();
    g.act(0).cast(BOLT.name, { pay: true, targets: [`${BEAR.name}[0]`] });
    g.passAll();
    expect(g.find({ name: BEAR.name, zone: 'exile' })).toHaveLength(0);
    expect(clues(g)).toBe(0);
  });
});
