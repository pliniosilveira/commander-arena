// The Mindskinner: its REAL Oracle text through the grammar with no override, played through applyAction. Damage a source of its controller would deal to an opponent is prevented and each
// opponent mills that many (CR 615.1, 615.5). Damage to permanents and to the controller is dealt.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table } from './convert-2500-g2-helpers';

const SKINNER = real('The Mindskinner');
const BALOTH = real('Frenzied Baloth');
const BOLT = spell('Bolt', 'This spell deals 3 damage to any target.');
const BEAR = creature('Bear', '', 2, 2);
const CARDS = [SKINNER, BALOTH, BOLT, BEAR];

const board = (mine: readonly string[]) =>
  table(CARDS, (b) =>
    b
      .seat(0)
      .battlefield(...mine)
      .hand(BOLT.name)
      .seat(1)
      .battlefield(BEAR.name),
  );
const life = (g: ReturnType<typeof board>, n: number) => g.state.seats[n]?.life ?? 0;
const yard = (g: ReturnType<typeof board>, n: number) => g.state.seats[n]?.graveyard.length ?? 0;

describe('The Mindskinner', () => {
  test('a bolt at one opponent: no damage, every opponent mills three', () => {
    const g = board([SKINNER.name]);
    g.act(0).cast(BOLT.name, { targets: [{ player: 1 }], pay: true });
    settle(g);
    expect([life(g, 1), life(g, 2)]).toEqual([40, 40]);
    expect([yard(g, 0), yard(g, 1), yard(g, 2)]).toEqual([1, 3, 3]);
  });

  test('damage to a creature and to its controller is dealt', () => {
    const g = board([SKINNER.name]);
    g.act(0).cast(BOLT.name, { targets: [BEAR.name], pay: true });
    settle(g);
    expect(yard(g, 2)).toBe(0);
    expect(yard(g, 1)).toBe(1);
  });

  test('its own combat damage is a mill of ten', () => {
    const g = board([SKINNER.name]);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: SKINNER.name, target: { player: 1 } }]);
    for (let i = 0; i < 30 && g.state.turn.step !== 'postcombatMain'; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'priority') g.act(d.seat).pass();
      else if (d?.kind === 'declareBlockers') g.act(d.seat).declareBlockers([]);
      else break;
    }
    expect(life(g, 1)).toBe(40);
    expect([yard(g, 1), yard(g, 2)]).toEqual([10, 10]);
  });

  test('damage that cannot be prevented is dealt, and the mill still happens', () => {
    const g = board([SKINNER.name, BALOTH.name]);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BALOTH.name, target: { player: 1 } }]);
    for (let i = 0; i < 30 && g.state.turn.step !== 'postcombatMain'; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'priority') g.act(d.seat).pass();
      else if (d?.kind === 'declareBlockers') g.act(d.seat).declareBlockers([]);
      else break;
    }
    expect(life(g, 1)).toBeLessThan(40);
    expect(yard(g, 2)).toBeGreaterThan(0);
  });
});
