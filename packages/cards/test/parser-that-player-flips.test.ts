// "That player flips a coin. If they lose the flip, counter that spell." (Planar Chaos) and "If you lose the flip, return that spell to its owner's hand. If you win the flip,
// copy that spell" (Krark, the Thumbless): CR 705.2, 701.6, 400.3. The engine runs the same shapes in packages/engine/test/scenario-coin-flip-other-player.test.ts.
// SYNTHETIC wording of an enchantment and a creature.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const PLANAR =
  'Whenever a player casts a spell, that player flips a coin. If they lose the flip, counter that spell.';
const KRARK =
  "Whenever you cast an instant or sorcery spell, flip a coin. If you lose the flip, return that spell to its owner's hand. If you win the flip, copy that spell, and you may choose new targets for the copy.";

describe('the flip of another player', () => {
  test('that player calls and flips, and the lost flip counters the spell', () => {
    expect(read(PLANAR, 'enchantment').unparsed).toEqual([]);
    const [ability] = readAll(PLANAR, 'enchantment').abilities;
    expect(ability?.kind).toBe('triggered');
    if (ability?.kind !== 'triggered' || ability.effect.kind !== 'sequence') return;
    const [flip, counter] = ability.effect.effects;
    expect(flip).toMatchObject({
      kind: 'chooseOne',
      chooser: { kind: 'controllerOf', of: { kind: 'triggerSubject' } },
    });
    expect(counter).toMatchObject({
      kind: 'conditional',
      condition: { kind: 'not', term: { kind: 'coinFlipWon' } },
      effect: { kind: 'counter', objects: { kind: 'triggerSubject' } },
    });
  });

  test('"they" after the controller\'s own flip is dropped, never half read', () => {
    expect(
      read(
        'Whenever a player casts a spell, flip a coin. If they lose the flip, counter that spell.',
        'enchantment',
      ).unparsed.length,
    ).toBeGreaterThan(0);
  });

  test('"you" after the flip of another player is dropped', () => {
    expect(
      read(
        'Whenever a player casts a spell, that player flips a coin. If you lose the flip, counter that spell.',
        'enchantment',
      ).unparsed.length,
    ).toBeGreaterThan(0);
  });
});

describe("return that spell to its owner's hand", () => {
  test('a lost flip returns the spell and a won flip copies it', () => {
    expect(read(KRARK, 'creature').unparsed).toEqual([]);
    const [ability] = readAll(KRARK, 'creature').abilities;
    if (ability?.kind !== 'triggered' || ability.effect.kind !== 'sequence') {
      throw new Error('expected a triggered sequence');
    }
    expect(ability.effect.effects[1]).toMatchObject({
      kind: 'conditional',
      effect: { kind: 'moveToZone', objects: { kind: 'triggerSubject' }, to: 'hand' },
    });
    expect(ability.effect.effects[2]).toMatchObject({
      kind: 'conditional',
      condition: { kind: 'coinFlipWon' },
      effect: { kind: 'copySpell', newTargets: 'may' },
    });
  });
});
