// "~ deals 1 damage to target creature you don't control. When that creature dies this turn, you get an experience counter." (Kelsien, the Plague; CR 603.7, 603.7c, 700.4, 514.2): the
// grammar reads the sentence as a delayed triggered ability about the creature the target slot before it named, and the lowering gives the engine's `delayedDies`. And "~ gets +1/+1 for each
// experience counter you have." (CR 122.1, 613.4c) as the engine's static `experienceCounters`. The other lines are SYNTHETIC siblings and the near misses the grammar must not read.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const PING = '~ deals 1 damage to target creature you don’t control.';

describe('When that creature dies this turn, ...', () => {
  test('lowers to a delayedDies of the target after the instruction that names it', () => {
    const face = readAll(
      `${PING} When that creature dies this turn, you get an experience counter.`,
      'instant',
    );
    expect(face.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'dealDamage' },
        {
          kind: 'delayedDies',
          objects: { kind: 'target', id: 't1' },
          effect: { kind: 'gainExperience', player: { kind: 'you' }, amount: 1 },
        },
      ],
    });
  });

  test('another effect that names no target is read too (SYNTHETIC)', () => {
    const face = readAll(`${PING} When that creature dies this turn, you gain 2 life.`, 'instant');
    expect(JSON.stringify(face.spell?.effect)).toContain('"kind":"delayedDies"');
  });

  test('is not read: no target before it, no "this turn", an optional or targeting effect, two targets', () => {
    for (const text of [
      'When that creature dies this turn, you get an experience counter.',
      `${PING} When that creature dies, you get an experience counter.`,
      `${PING} When that creature dies this turn, you may get an experience counter.`,
      `${PING} When that creature dies this turn, destroy target creature.`,
      `${PING} When that creature dies this turn, if you control a creature, you get an experience counter.`,
      `${PING} When that creature dies this turn, you get an experience counter, where X is 2.`,
      'Destroy target creature. Destroy target creature. When that creature dies this turn, you get an experience counter.',
      '~ deals 1 damage to target player. When that creature dies this turn, you get an experience counter.',
    ]) {
      expect(dropped(text, 'instant').reason, text).toBeDefined();
    }
  });
});

describe('for each experience counter you have, in a static +N/+N', () => {
  test('lowers to the experience counters of the controller, with the step as the factor', () => {
    const one = readAll('~ gets +1/+1 for each experience counter you have.', 'creature');
    expect(one.abilities).toMatchObject([
      {
        kind: 'static',
        static: {
          kind: 'modifyPt',
          power: { kind: 'experienceCounters' },
          toughness: { kind: 'experienceCounters' },
        },
      },
    ]);
    const two = readAll('~ gets +2/+0 for each experience counter you have.', 'creature');
    expect(two.abilities).toMatchObject([
      {
        static: {
          power: { kind: 'experienceCounters', factor: 2 },
          toughness: 0,
        },
      },
    ]);
  });

  test('is not read: another player, another kind of counter, the plural', () => {
    for (const text of [
      '~ gets +1/+1 for each experience counter an opponent has.',
      '~ gets +1/+1 for each experience counter your opponents have.',
      '~ gets +1/+1 for each energy counter you have.',
      '~ gets +1/+1 for each experience counters you have.',
    ]) {
      expect(dropped(text, 'creature').reason, text).toBeDefined();
    }
  });
});
