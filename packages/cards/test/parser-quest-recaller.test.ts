// Arcade Gannon (Science! (Fallout) deck): "For Auld Lang Syne — Once during each of your turns, you may cast an artifact or Human spell from your graveyard with mana value less than or
// equal to the number of quest counters on ~." read through the whole pipeline: the engine's `playFromGraveyardOnceEachTurn` with `manaValueAtMost`. The engine runs it in
// packages/engine/test/scenario-quest-recaller.test.ts. The Oracle text is the one the deck's issue carries; rules text was not checked against the Comprehensive Rules (not in the repository).
import { describe, expect, test } from 'vitest';

import { read, readAll } from './parser-p5-helpers';

const LINE =
  'Once during each of your turns, you may cast an artifact or Human spell from your graveyard with mana value less than or equal to the number of quest counters on ~.';
const grave = (extra: Record<string, unknown>) => [
  { kind: 'static', static: { kind: 'playFromGraveyardOnceEachTurn', ...extra } },
];

describe('Arcade Gannon: once during each of your turns, cast an artifact or Human spell from your graveyard with mana value at most the quest counters on it', () => {
  test('the real line: the type disjunction and the amount of counters on the source', () => {
    expect(readAll(LINE, 'creature', ['Human', 'Doctor']).abilities).toEqual(
      grave({
        cast: { anyOf: [{ types: ['artifact'] }, { subtypes: ['Human'] }] },
        manaValueAtMost: { kind: 'countersOn', of: { kind: 'this' }, counter: 'quest' },
      }),
    );
  });

  test('the ability word before the dash is a label (the real card prints it)', () => {
    const parsed = read(`For Auld Lang Syne — ${LINE}`, 'creature', ['Human', 'Doctor']);
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toHaveLength(1);
  });

  test('without a limit, and in the other order (SYNTHETIC)', () => {
    expect(
      readAll(
        'Once during each of your turns, you may cast an artifact or Human spell from your graveyard.',
        'creature',
      ).abilities,
    ).toEqual(grave({ cast: { anyOf: [{ types: ['artifact'] }, { subtypes: ['Human'] }] } }));
    expect(
      readAll(
        'Once during each of your turns, you may cast a Human or artifact spell from your graveyard.',
        'creature',
      ).abilities,
    ).toEqual(grave({ cast: { anyOf: [{ subtypes: ['Human'] }, { types: ['artifact'] }] } }));
  });

  test.each([
    // no period, a plain number, another object's counters, two creature types, a repeated word, another zone
    LINE.slice(0, -1),
    LINE.replace('the number of quest counters on ~', '3'),
    LINE.replace('on ~', 'on target creature'),
    'Once during each of your turns, you may cast a Human or Elf spell from your graveyard.',
    'Once during each of your turns, you may cast an artifact or artifact spell from your graveyard.',
    LINE.replace('from your graveyard', 'from an opponent’s graveyard'),
    LINE.replace('from your graveyard', 'from your hand'),
  ])('is not read: %s', (text) => {
    expect(read(text, 'creature', ['Human']).abilities).toEqual([]);
  });
});
