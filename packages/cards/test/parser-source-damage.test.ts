// "Whenever another source you control deals exactly 1 damage to a permanent or player, ~ deals 2 damage to that permanent or player." (Ghyrson Starn, Kelermorph) and
// "Whenever a red source you control deals damage to one or more permanents and/or players, put a +1/+1 counter on ~." (The Red Terror): the engine's `sourceDealsDamage`
// trigger and `triggerDamagedRecipient` selector (CR 120.2, 603.2c). The lines are the real Oracle text of the acceptance cards of the golden corpus, names replaced by ~;
// the other lines are SYNTHETIC siblings and near misses the grammar must not read.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('"Whenever another source you control deals exactly 1 damage to a permanent or player, ~ deals 2 damage to that permanent or player."', () => {
  test('the real line', () => {
    const parsed = readAll(
      'Whenever another source you control deals exactly 1 damage to a permanent or player, ~ deals 2 damage to that permanent or player.',
      'creature',
    );
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'sourceDealsDamage', by: 'you', another: true, exactly: 1 },
        effect: { kind: 'dealDamage', amount: 2, to: { kind: 'triggerDamagedRecipient' } },
      },
    ]);
  });

  test('a color and no amount (SYNTHETIC)', () => {
    const parsed = readAll(
      'Whenever a white source you control deals damage to a permanent or player, ~ deals 1 damage to that permanent or player.',
      'creature',
    );
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'sourceDealsDamage', by: 'you', colors: ['W'] },
        effect: { kind: 'dealDamage', amount: 1, to: { kind: 'triggerDamagedRecipient' } },
      },
    ]);
  });

  test.each([
    // "that permanent or player" outside a trigger that names a recipient is not a recipient.
    'When ~ enters, ~ deals 2 damage to that permanent or player.',
    '{T}: ~ deals 2 damage to that permanent or player.',
    // A batch has no recipient.
    'Whenever a red source you control deals damage to one or more permanents and/or players, ~ deals 2 damage to that permanent or player.',
  ])('is not read: %s', (text) => {
    expect(dropped(text, 'creature')).not.toBe(0);
  });
});

describe('"Whenever a red source you control deals damage to one or more permanents and/or players, put a +1/+1 counter on ~."', () => {
  test('the real line', () => {
    const parsed = readAll(
      'Whenever a red source you control deals damage to one or more permanents and/or players, put a +1/+1 counter on ~.',
      'creature',
    );
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'sourceDealsDamage', by: 'you', colors: ['R'], batch: true },
        effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 1 },
      },
    ]);
  });

  test.each([
    'Whenever a red source you control deals combat damage to one or more permanents and/or players, put a +1/+1 counter on ~.',
    'Whenever a red source you control deals exactly 1 damage to one or more permanents and/or players, put a +1/+1 counter on ~.',
    'Whenever a red source deals damage to one or more permanents and/or players, put a +1/+1 counter on ~.',
  ])('is not read: %s', (text) => {
    expect(dropped(text, 'creature')).not.toBe(0);
  });
});
