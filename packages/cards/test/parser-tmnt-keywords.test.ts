// The Teenage Mutant Ninja Turtles deck, keyword group: "Partner—Character select" (CR 702.124i), a name with an ampersand in "Partner with [name]" (CR 702.124j, Rocksteady and
// Bebop) and "Squad {cost}" (CR 702.157a). The lines are the real Oracle lines of the deck's cards (with the reminder text of the card where it has one); the near misses are
// SYNTHETIC. The engine runs what is lowered in the scenario tests of the engine (scenario-xx-squad.test.ts, scenario-xx-partner-character-select.test.ts).
import { describe, expect, test } from 'vitest';

import { DECLARED_NEEDS } from '../src/convert/parser/index';
import { readAll, read as readFace, withoutFeature } from './parser-p5-helpers';

const NOT_READ = (text: string) => {
  const parsed = readFace(text, 'creature');
  expect(parsed.abilities, text).toEqual([]);
  expect(parsed.unparsed, text).toHaveLength(1);
};

describe('"Partner—Character select" (CR 702.124i)', () => {
  test("the real lines of the Turtles and April O'Neil, with and without the reminder text", () => {
    for (const text of [
      'Partner—Character select',
      'Partner—Character select (You can have two commanders if both have this ability.)',
    ]) {
      expect(readAll(text, 'creature').abilities, text).toEqual([
        { kind: 'keyword', keyword: { kind: 'partnerCharacterSelect' } },
      ]);
    }
  });

  test('other partner lines and near misses are not read as it', () => {
    for (const line of [
      'Partner',
      'Partner—Friends forever',
      'Partner—Character',
      'Partner—Character select.',
      'Partner—Character select, flying',
      'Partner with Character select',
    ]) {
      expect(readFace(line, 'creature').abilities, line).not.toContainEqual({
        kind: 'keyword',
        keyword: { kind: 'partnerCharacterSelect' },
      });
    }
  });

  test('the line names the feature the engine lacks (D-068)', () => {
    const missing = withoutFeature(
      'keyword:partnerCharacterSelect',
      'Partner—Character select',
      'creature',
    );
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('keyword:partnerCharacterSelect');
    expect(DECLARED_NEEDS).toContain('keyword:partnerCharacterSelect');
  });
});

describe('"Partner with [name]" with an ampersand in the name (CR 702.124j)', () => {
  test('the real lines of Rocksteady and Bebop', () => {
    expect(readAll('Partner with Bebop, Skull & Crossbones', 'creature').abilities).toEqual([
      { kind: 'keyword', keyword: { kind: 'partnerWith', name: 'Bebop, Skull & Crossbones' } },
    ]);
    expect(
      readAll(
        'Partner with Bebop, Skull & Crossbones (When this creature enters, target player may put Bebop into their hand from their library, then shuffle.)',
        'creature',
      ).abilities,
    ).toEqual([
      { kind: 'keyword', keyword: { kind: 'partnerWith', name: 'Bebop, Skull & Crossbones' } },
    ]);
    expect(readAll('Partner with Rocksteady, Mutant Marauder', 'creature').abilities).toEqual([
      { kind: 'keyword', keyword: { kind: 'partnerWith', name: 'Rocksteady, Mutant Marauder' } },
    ]);
  });

  test('an ampersand does not make the name run on', () => {
    for (const line of [
      'Partner with Skull &',
      'Partner with & Crossbones',
      'Partner with Bebop & flying',
    ]) {
      expect(readFace(line, 'creature').abilities, line).not.toContainEqual({
        kind: 'keyword',
        keyword: { kind: 'partnerWith', name: expect.stringMatching(/&$|^&|& flying/) },
      });
    }
  });
});

describe('"Squad {cost}" (CR 702.157a)', () => {
  test('the real lines of Endless Foot Assault and Roadkill Rodney', () => {
    expect(readAll('Squad {1}{W}', 'enchantment').abilities).toEqual([
      {
        kind: 'keyword',
        keyword: { kind: 'squad', cost: [{ kind: 'mana', symbols: ['1', 'W'] }] },
      },
    ]);
    expect(readAll('Squad {3}', 'creature').abilities).toEqual([
      { kind: 'keyword', keyword: { kind: 'squad', cost: [{ kind: 'mana', symbols: ['3'] }] } },
    ]);
  });

  test('the reminder text is not part of the ability', () => {
    expect(
      readAll(
        'Squad {3} (As an additional cost to cast this spell, you may pay {3} any number of times. When this creature enters, create that many tokens that are copies of it.)',
        'creature',
      ).abilities,
    ).toEqual([
      { kind: 'keyword', keyword: { kind: 'squad', cost: [{ kind: 'mana', symbols: ['3'] }] } },
    ]);
  });

  test('the lines that are not squad are not read', () => {
    for (const line of [
      'Squad',
      'Squad {X}',
      'Squad—Pay 2 life.',
      'Squad {2}, squad {1}',
      'First strike, squad {1}',
      'squad {2}.',
    ]) {
      NOT_READ(line);
    }
  });

  test('the line names the feature the engine lacks (D-068)', () => {
    const missing = withoutFeature('keyword:squad', 'Squad {1}{W}', 'creature');
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('keyword:squad');
    expect(DECLARED_NEEDS).toContain('keyword:squad');
  });
});
