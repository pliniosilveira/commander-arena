// "~ deals X damage divided as you choose among any number of target creatures. Whenever a creature dealt damage this way dies this turn, populate." (Ghired's Belligerence; CR 603.7,
// 603.7c, 120.3, 615.6): the grammar reads the sentence as a delayed triggered ability about the creatures the damage of the sentence before it was really dealt to, and the lowering
// gives the engine's `delayedDies` with `ifDamageDealt`. The other lines are SYNTHETIC siblings and the near misses the grammar must not read.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const DIVIDED = '~ deals 3 damage divided as you choose among any number of target creatures.';
const SINGLE = '~ deals 2 damage to target creature.';

describe('Whenever a creature dealt damage this way dies this turn, ...', () => {
  test('after divided damage: a delayedDies of the targets, only those really damaged', () => {
    const face = readAll(
      `${DIVIDED} Whenever a creature dealt damage this way dies this turn, populate.`,
      'sorcery',
    );
    expect(face.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'dealDividedDamage', to: { kind: 'target', id: 't1' } },
        {
          kind: 'delayedDies',
          objects: { kind: 'target', id: 't1' },
          ifDamageDealt: true,
          effect: { kind: 'populate' },
        },
      ],
    });
  });

  test('after damage to one target, with an effect that names no target (SYNTHETIC)', () => {
    const face = readAll(
      `${SINGLE} Whenever a creature dealt damage this way dies this turn, you gain 2 life.`,
      'sorcery',
    );
    expect(face.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'dealDamage' },
        { kind: 'delayedDies', ifDamageDealt: true, effect: { kind: 'gainLife' } },
      ],
    });
  });

  test('is not read: nothing damaging before it, no "this turn", an optional or targeting effect, a test', () => {
    for (const text of [
      'Whenever a creature dealt damage this way dies this turn, populate.',
      'Destroy target creature. Whenever a creature dealt damage this way dies this turn, populate.',
      '~ deals 2 damage to target player. Whenever a creature dealt damage this way dies this turn, populate.',
      '~ deals 2 damage to any target. Whenever a creature dealt damage this way dies this turn, populate.',
      '~ deals 2 damage to target creature or planeswalker. Whenever a creature dealt damage this way dies this turn, populate.',
      `${SINGLE} Whenever a creature dealt damage this way dies, populate.`,
      `${SINGLE} Whenever a creature dealt damage this way dies this turn, you may populate.`,
      `${SINGLE} Whenever a creature dealt damage this way dies this turn, destroy target creature.`,
      `${SINGLE} Whenever a creature dealt damage this way dies this turn, if you control a creature, populate.`,
    ]) {
      expect(dropped(text, 'sorcery').reason, text).toBeDefined();
    }
  });
});
