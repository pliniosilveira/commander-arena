// "Splice onto Arcane {cost}" (CR 702.47a): the keyword line of the cards with splice. The line is the real Oracle line of Desperate Ritual (with and without its reminder text); the near
// misses are SYNTHETIC. The engine runs what is lowered in the scenario tests of the engine (scenario-splice.test.ts).
import { describe, expect, test } from 'vitest';

import { DECLARED_NEEDS } from '../src/convert/parser/index';
import { readAll, read as readFace, withoutFeature } from './parser-p5-helpers';

const REMINDER =
  "(As you cast an Arcane spell, you may reveal this card from your hand and pay its splice cost. If you do, add this card's effects to that spell.)";
const SPLICE = {
  kind: 'keyword',
  keyword: { kind: 'splice', onto: 'Arcane', cost: [{ kind: 'mana', symbols: ['1', 'R'] }] },
};

describe('"Splice onto Arcane {cost}" (CR 702.47a)', () => {
  test('the real line of Desperate Ritual, with and without the reminder text', () => {
    for (const text of [
      'Splice onto Arcane {1}{R}',
      `Splice onto Arcane {1}{R} ${REMINDER}`,
      'splice onto arcane {1}{R}',
    ]) {
      expect(readAll(text, 'instant').abilities, text).toEqual([SPLICE]);
    }
  });

  test('the whole text of Desperate Ritual is read: the mana, then the keyword', () => {
    const face = readAll(`Add {R}{R}{R}.\nSplice onto Arcane {1}{R} ${REMINDER}`, 'instant', [
      'Arcane',
    ]);
    expect(face.abilities).toEqual([SPLICE]);
    expect(face.spell?.effect).toEqual({
      kind: 'addMana',
      mana: { kind: 'fixed', mana: ['R', 'R', 'R'] },
    });
  });

  test('other qualities, costs and wordings are not read as it', () => {
    for (const line of [
      'Splice onto Arcane',
      'Splice onto Arcane {X}{R}',
      'Splice onto Arcane—Pay 2 life.',
      'Splice onto Instant or Sorcery {1}{U}',
      'Splice onto creature {1}{G}',
      'Splice onto Arcane {1}{R}.',
      'Splice onto Arcane {1}{R}, haste',
      'Splice {1}{R}',
    ]) {
      expect(readFace(line, 'instant').abilities, line).not.toContainEqual(SPLICE);
      expect(readFace(line, 'instant').abilities, line).toEqual([]);
    }
  });

  test('the line names the feature the engine lacks (D-068)', () => {
    const missing = withoutFeature('keyword:splice', 'Splice onto Arcane {1}{R}', 'instant');
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('keyword:splice');
    expect(DECLARED_NEEDS).toContain('keyword:splice');
  });
});
