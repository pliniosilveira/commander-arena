// Copying spells, group of Judith (issue 948): "This spell can't be copied." and the copy lines that
// come with it (Display of Power, Choreographed Sparks, Spinerock Tyrant). CR 707.10; the rule number
// for "can't be copied" is unverified (the CR text is absent from this checkout).
import type { Ability } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { read, readAll, THIS } from './parser-p5-helpers';

const cantBeCopied: Ability = {
  kind: 'static',
  static: { kind: 'restriction', subject: THIS, restriction: 'cantBeCopied' },
};

describe('"This spell can\'t be copied."', () => {
  test('is a static ability of the spell itself', () => {
    const parsed = readAll("This spell can't be copied.\nDestroy target creature.", 'instant');
    expect(parsed.abilities).toEqual([cantBeCopied]);
    expect(parsed.spell?.effect?.kind).toBe('destroy');
  });

  test('on a creature it is "~ can\'t be copied."', () => {
    expect(readAll("~ can't be copied.", 'creature').abilities).toEqual([cantBeCopied]);
  });
});

describe('"Whenever you cast an instant or sorcery spell with a single target, you may copy it. If you do, those spells gain wither."', () => {
  const text =
    'Whenever you cast an instant or sorcery spell with a single target, you may copy it. If you do, those spells gain wither. You may choose new targets for the copy.';

  test('is a copy of the spell of the trigger that gives wither to both, with new targets', () => {
    const [ability] = readAll(text, 'creature').abilities;
    expect(ability).toEqual({
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        filter: {
          stackKind: 'spell',
          singleTarget: true,
          anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
        },
        by: 'you',
      },
      effect: {
        kind: 'copySpell',
        spell: { kind: 'triggerSubject' },
        newTargets: 'may',
        bothGain: [{ kind: 'wither' }],
      },
      optional: true,
    });
  });

  test('the same without the sentence about new targets keeps the same targets', () => {
    const [ability] = readAll(
      text.replace(' You may choose new targets for the copy.', ''),
      'creature',
    ).abilities;
    expect(ability?.kind === 'triggered' && ability.effect).toMatchObject({ newTargets: 'no' });
  });

  test('a spell of two targets is not this trigger', () => {
    const parsed = read(text.replace(' with a single target', ' with two targets'), 'creature');
    expect(parsed.abilities).toEqual([]);
    expect(parsed.unparsed).toHaveLength(1);
  });
});

describe('"Copy any number of target instant and/or sorcery spells." (Display of Power, CR 115.1, 707.10)', () => {
  const text =
    "This spell can't be copied.\nCopy any number of target instant and/or sorcery spells. You may choose new targets for the copies.";

  test('is a copy of every spell of a slot of any number of targets, with new targets', () => {
    const parsed = readAll(text, 'instant');
    expect(parsed.abilities).toEqual([cantBeCopied]);
    expect(parsed.spell).toEqual({
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'stack',
              stackKind: 'spell',
              anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
            },
          },
          anyNumber: true,
        },
      ],
      effect: { kind: 'copySpell', spell: { kind: 'target', id: 't1' }, newTargets: 'may' },
    });
  });

  test('the singular sentence about the new targets does not fit several copies', () => {
    const parsed = read(text.replace('copies', 'copy'), 'instant');
    expect(parsed.unparsed).toHaveLength(1);
  });
});

describe('Choreographed Sparks: copy a creature spell, and the copy has haste and a sacrifice (CR 707.10f, 613.1f)', () => {
  const quoted = '"At the beginning of the end step, sacrifice this token."';

  test('the copy of a target creature spell gives its token haste and an end step sacrifice', () => {
    const parsed = readAll(
      `Copy target creature spell you control. The copy gains haste and ${quoted}`,
      'instant',
    );
    expect(parsed.spell?.effect).toEqual({
      kind: 'copySpell',
      spell: { kind: 'target', id: 't1' },
      newTargets: 'no',
      permanentGains: [
        { kind: 'keyword', keyword: { kind: 'haste' } },
        {
          kind: 'triggered',
          trigger: { kind: 'endStep', whose: 'each' },
          effect: { kind: 'sacrifice', objects: { kind: 'this' } },
        },
      ],
    });
  });

  test('"Choose one or both" has the two copy modes', () => {
    const parsed = readAll(
      `This spell can't be copied.\nChoose one or both —\n• Copy target instant or sorcery spell you control. You may choose new targets for the copy.\n• Copy target creature spell you control. The copy gains haste and ${quoted}`,
      'instant',
    );
    expect(parsed.abilities).toEqual([cantBeCopied]);
    expect(parsed.spell?.chooseModes).toEqual({ min: 1, max: 2 });
    expect(parsed.spell?.modes).toHaveLength(2);
  });

  test('the sentence about the copy is read with a target spell only', () => {
    const parsed = read(`Draw a card. The copy gains haste and ${quoted}`, 'instant');
    expect(parsed.unparsed).not.toEqual([]);
  });
});

describe('"Copy target instant spell, sorcery spell, activated ability, or triggered ability." (Return the Favor, CR 707.10, 113.3b, 113.3c)', () => {
  test('is a copy of one target on the stack that is an instant, a sorcery or an ability, with new targets', () => {
    const parsed = readAll(
      'Copy target instant spell, sorcery spell, activated ability, or triggered ability. You may choose new targets for the copy.',
      'instant',
    );
    expect(parsed.spell).toEqual({
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'stack',
              anyOf: [
                { stackKind: 'spell', types: ['instant'] },
                { stackKind: 'spell', types: ['sorcery'] },
                { stackKind: 'ability' },
              ],
            },
          },
        },
      ],
      effect: { kind: 'copySpell', spell: { kind: 'target', id: 't1' }, newTargets: 'may' },
    });
  });
});
