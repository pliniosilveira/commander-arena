// Odric, Master Tactician: "Whenever Odric and at least three other creatures attack, you choose which creatures block this combat and how those creatures block." The trigger is the
// existing battalion rule (`attackBatch` with `includesSource`); the effect is `controlBlocks` limited to the combat. CR 508.1, 509.1, 509.1a, 603.2c.
import { describe, expect, test } from 'vitest';
import { read } from './parser-p5-helpers';

describe('Odric, Master Tactician: the real text', () => {
  test('the attack trigger lowers to controlBlocks for this combat', () => {
    const { abilities, unparsed } = read(
      'Whenever ~ and at least three other creatures attack, you choose which creatures block this combat and how those creatures block.',
      'creature',
    );
    expect(unparsed).toEqual([]);
    expect(abilities).toHaveLength(1);
    const ability = abilities[0];
    expect(ability?.kind).toBe('triggered');
    if (ability?.kind !== 'triggered') return;
    expect(ability.trigger).toMatchObject({
      kind: 'attackBatch',
      atLeast: 4,
      includesSource: true,
    });
    expect(ability.effect).toEqual({ kind: 'controlBlocks', duration: 'combat' });
  });

  test('"this turn" keeps the turn-long effect', () => {
    const { abilities } = read(
      'Whenever ~ and at least three other creatures attack, you choose which creatures block this turn and how those creatures block.',
      'creature',
    );
    const ability = abilities[0];
    if (ability?.kind !== 'triggered') throw new Error('not triggered');
    expect(ability.effect).toEqual({ kind: 'controlBlocks' });
  });

  test('another duration or a joined instruction is not read', () => {
    for (const text of [
      'Whenever ~ and at least three other creatures attack, you choose which creatures block this combat.',
      'Whenever ~ and at least three other creatures attack, you choose which creatures block next combat and how those creatures block.',
    ]) {
      expect(read(text, 'creature').unparsed.length, text).toBeGreaterThan(0);
    }
  });
});
