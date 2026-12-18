// "Flip ~" (CR 710 Flip Cards, 710.4, 110.5): the effect that gives a permanent the flipped status. Only "~" (and "it" where the binding pass
// says it is "~") is read; the card text of Budoka Gardener is the real Oracle line of the golden corpus, the rest is SYNTHETIC. Not the coin of CR 705.
import { describe, expect, test } from 'vitest';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const FLIP = { kind: 'flip', objects: { kind: 'this' } };

describe('flip ~ (CR 710, 710.4)', () => {
  test('an activated ability of the permanent flips it', () => {
    expect(readAll('{2}: Flip ~.', 'creature').abilities).toEqual([
      { kind: 'activated', cost: [{ kind: 'mana', symbols: ['2'] }], effect: FLIP },
    ]);
  });

  test('a trigger of the permanent flips it, and "it" bound to "~" is the same', () => {
    expect(readAll('At the beginning of your upkeep, flip ~.', 'creature').abilities).toMatchObject(
      [{ kind: 'triggered', effect: FLIP }],
    );
    expect(readAll('{2}: Untap ~, then flip it.', 'creature').abilities).toMatchObject([
      {
        kind: 'activated',
        effect: { kind: 'sequence', effects: [{ kind: 'untap' }, FLIP] },
      },
    ]);
  });

  test('"flip this creature" after a land is put onto the battlefield (the real Budoka Gardener line)', () => {
    const parsed = readAll(
      '{T}: You may put a land card from your hand onto the battlefield. If you control ten or more lands, flip this creature.',
      'creature',
      ['Human', 'Monk'],
    );
    expect(parsed.abilities).toMatchObject([
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'moveToZone', to: 'battlefield' },
            {
              kind: 'conditional',
              condition: { kind: 'controlsAtLeast', filter: { types: ['land'] }, count: 10 },
              effect: FLIP,
            },
          ],
        },
      },
    ]);
  });

  test('the effect names its feature: without it the line is not read', () => {
    expect(withoutFeature('effect:flip', '{2}: Flip ~.', 'creature').stoppedAt).toBeDefined();
  });

  test.each(['{2}: Flip target creature.', '{2}: Flip all creatures.', '{2}: Flip ~ and ~.'])(
    '%s is not read as a flip of ~',
    (text) => {
      expect(read(text, 'creature').abilities).toEqual([]);
      expect(dropped(text, 'creature').stoppedAt).toBeDefined();
    },
  );

  test('"it" that is another permanent (the one whose entering caused the trigger) is not flipped', () => {
    expect(
      read('Whenever another creature enters under your control, flip it.', 'creature').abilities,
    ).toEqual([]);
  });

  test('"it" with nothing to point at is refused', () => {
    expect(read('{2}: Flip it.', 'creature').abilities).toEqual([]);
  });
});
