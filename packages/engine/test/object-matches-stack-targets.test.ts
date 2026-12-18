// "if it targets you or a permanent you control" read on resolution (Emissary of Grudges, CR 115.1, 608.2b): an `objectMatches` of a target slot that names a spell or ability on the
// stack may carry the filters `targetsPlayer` and `targetsObject`. A slot that names a permanent has no targets to read, so the same condition is refused there.
// SYNTHETIC cards: defined here.
import { describe, expect, test } from 'vitest';
import type { Condition, Effect } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';

const T1 = { kind: 'target', id: 't1' } as const;

const READS_TARGETS: Condition = {
  kind: 'objectMatches',
  of: T1,
  filter: {
    anyOf: [
      { targetsPlayer: 'you' },
      { targetsObject: { zone: 'battlefield', controller: 'you' } },
    ],
  },
};

const RETARGET: Effect = {
  kind: 'conditional',
  condition: READS_TARGETS,
  effect: { kind: 'chooseNewTargets', spell: T1 },
};

const withSlot = (filter: object, effect: Effect = RETARGET) =>
  singleFace({
    name: 'SYNTHETIC Retargeter',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'SYNTHETIC: choose new targets for target spell if it targets you or a permanent you control.',
    spell: { targets: [{ id: 't1', what: { kind: 'object', filter } }], effect },
  });

describe('objectMatches reads what a target on the stack targets', () => {
  test('accepted for a target spell or ability', () => {
    expect(validateCard(withSlot({ zone: 'stack' }))).toEqual([]);
  });

  test('accepted for a target spell named by its stack kind', () => {
    expect(validateCard(withSlot({ stackKind: 'spell' }))).toEqual([]);
  });

  test('accepted together with the controller the permanent chose secretly', () => {
    const effect: Effect = {
      kind: 'conditional',
      condition: {
        kind: 'objectMatches',
        of: T1,
        filter: { ...READS_TARGETS.filter, controller: 'chosenPlayer' },
      },
      effect: { kind: 'chooseNewTargets', spell: T1 },
    };
    // Nothing chose a player here, which is its own issue; only the stack filters are the subject.
    const issues = validateCard(withSlot({ zone: 'stack' }, effect)).map((i) => i.message);
    expect(issues.join('\n')).not.toContain('only a spell or ability on the stack');
  });

  test('refused for a target permanent: it has no targets', () => {
    const issues = validateCard(withSlot({ zone: 'battlefield', types: ['creature'] }));
    expect(issues.map((i) => i.message).join('\n')).toContain(
      'only a spell or ability on the stack has targets chosen',
    );
  });

  test('refused for a target with no zone at all', () => {
    const issues = validateCard(withSlot({ types: ['creature'] }));
    expect(issues.map((i) => i.message).join('\n')).toContain(
      'only a spell or ability on the stack has targets chosen',
    );
  });
});
