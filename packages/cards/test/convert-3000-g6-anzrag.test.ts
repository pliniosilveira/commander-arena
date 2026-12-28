// Ranks 2,500 to 3,000, group 6: Anzrag, the Quake-Mole. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, table } from './convert-2500-g2-helpers';

const ANZRAG = real('Anzrag, the Quake-Mole');
const WALL = creature('Wall', '', 0, 20, '{2}{W}');
const BEAR = creature('Bear', '', 2, 2, '{1}{G}');

const board = () =>
  table([ANZRAG, WALL, BEAR], (s) =>
    s
      .seat(0)
      .battlefield(
        ANZRAG.name,
        BEAR.name,
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Forest',
        'Forest',
        'Forest',
      )
      .seat(1)
      .battlefield(WALL.name),
  );

/** Passes until the engine asks for attackers. */
function toAttack(g: ReturnType<typeof board>) {
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'declareAttackers') return;
    if (d?.kind !== 'priority') throw new Error(`stuck at ${d?.kind}`);
    g.act(d.seat).pass();
  }
  throw new Error('no attack was asked');
}

/** Attacks seat 1 with Anzrag and returns at the block decision. */
function toBlocks(g: ReturnType<typeof board>) {
  g.act(0).attack(ANZRAG.name, { player: 1 });
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'declareBlockers') return;
    if (d?.kind !== 'priority') throw new Error(`stuck at ${d?.kind}`);
    g.act(d.seat).pass();
  }
}

describe('Anzrag, the Quake-Mole', () => {
  test('becoming blocked untaps your creatures and adds a combat phase', () => {
    const g = board();
    toAttack(g);
    toBlocks(g);
    g.act(1).declareBlockers([{ blocker: WALL.name, attacker: ANZRAG.name }]);
    settle(g);
    g.expect.tapped(ANZRAG.name, false);
    toAttack(g);
    expect(g.state.turn.phase).toBe('combat');
    g.act(0).attack(ANZRAG.name, { player: 1 });
    g.expect.invariants();
  });

  test('after its ability, a defender who can block must, in every combat of the turn', () => {
    const g = board();
    g.act(0).activate(ANZRAG.name).pay();
    settle(g);
    toAttack(g);
    toBlocks(g);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    g.act(1).declareBlockers([{ blocker: WALL.name, attacker: ANZRAG.name }]);
    settle(g);
    toAttack(g);
    toBlocks(g);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
  });
});
