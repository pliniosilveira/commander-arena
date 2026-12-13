// Khârn the Betrayer (issue 163): "~ attacks or blocks each combat if able.", "When you lose control of ~, draw two cards." and "If damage would be dealt to ~, prevent that damage and
// an opponent of your choice gains control of it." read through the whole pipeline (the name written as ~). The engine runs the lowered abilities in
// packages/engine/test/scenario-lose-control-betrayer.test.ts. CR 613.1b, 603.2, 615.1, 615.5.
import { describe, expect, test } from 'vitest';

import { read } from './parser-p5-helpers';

const LOSE = 'When you lose control of ~, draw two cards.';
const PREVENT =
  'If damage would be dealt to ~, prevent that damage and an opponent of your choice gains control of it.';

describe('When you lose control of ~', () => {
  test('is the losesControlOfThis trigger with the draw', () => {
    const parsed = read(LOSE, 'creature');
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'losesControlOfThis' },
        effect: { kind: 'draw', player: { kind: 'you' }, count: 2 },
      },
    ]);
  });

  test('not read: another permanent, an opponent, the past tense', () => {
    for (const text of [
      'When you lose control of another creature, draw two cards.',
      'When an opponent loses control of ~, draw two cards.',
      'When you lost control of ~, draw two cards.',
      'When you lose control of ~ to an opponent, draw two cards.',
    ]) {
      expect(read(text, 'creature').unparsed.length, text).toBeGreaterThan(0);
    }
  });
});

describe('If damage would be dealt to ~, prevent that damage and an opponent of your choice gains control of it', () => {
  test('is a preventDamageToThis that gives control', () => {
    const parsed = read(PREVENT, 'creature');
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'preventDamageToThis',
          subject: { kind: 'this' },
          scope: 'all',
          giveControlToOpponent: true,
        },
      },
    ]);
  });

  test('not read: you gain control, a duration, one kind of damage', () => {
    for (const text of [
      PREVENT.replace('an opponent of your choice', 'you'),
      PREVENT.replace('control of it.', 'control of it until end of turn.'),
      PREVENT.replace('If damage', 'If combat damage'),
    ]) {
      expect(read(text, 'creature').unparsed.length, text).toBeGreaterThan(0);
    }
  });
});

describe('~ attacks or blocks each combat if able', () => {
  test('is the two requirements of the permanent itself', () => {
    const parsed = read('~ attacks or blocks each combat if able.', 'creature');
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'restriction',
          subject: { kind: 'this' },
          restriction: 'attacksEachCombat',
        },
      },
      {
        kind: 'static',
        static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'mustBlock' },
      },
    ]);
  });
});

describe('the whole card', () => {
  test('all three abilities are read', () => {
    const parsed = read(
      `~ attacks or blocks each combat if able.\n${LOSE}\n${PREVENT}`,
      'creature',
    );
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toHaveLength(4);
  });
});
