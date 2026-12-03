// Issue 135 (New Blood): "As an additional cost to cast this spell, tap an untapped Vampire you control." and "Change the text of that creature by replacing all instances of one
// creature type with Vampire." (CR 118.3, 601.2b, 612.1, 612.2, 613.1c), read through the whole pipeline. The engine runs them in
// packages/engine/test/scenario-xx-text-change.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const NEW_BLOOD =
  'As an additional cost to cast this spell, tap an untapped Vampire you control.\nGain control of target creature. Change the text of that creature by replacing all instances of one creature type with Vampire.';

describe('New Blood', () => {
  test('the real text: a tap additional cost and gain control, then the text change of that creature', () => {
    const card = readAll(NEW_BLOOD, 'sorcery');
    expect(card.additionalCosts).toEqual([
      {
        kind: 'tapPermanents',
        filter: { subtypes: ['Vampire'], controller: 'you' },
        count: 1,
      },
    ]);
    expect(card.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'gainControl', objects: { kind: 'target', id: 't1' }, duration: 'permanent' },
        { kind: 'chooseCreatureType' },
        {
          kind: 'changeText',
          objects: { kind: 'target', id: 't1' },
          to: 'Vampire',
          duration: 'permanent',
        },
      ],
    });
  });

  test('another creature type is written (SYNTHETIC)', () => {
    const card = readAll(
      'Gain control of target creature. Change the text of that creature by replacing all instances of one creature type with Zombie.',
      'sorcery',
    );
    expect(JSON.stringify(card.spell?.effect)).toContain('"to":"Zombie"');
  });

  test.each([
    ['As an additional cost to cast this spell, tap two untapped Vampires you control.'],
    ['As an additional cost to cast this spell, tap another untapped Vampire you control.'],
    ['As an additional cost to cast this spell, tap an untapped Vampire.'],
    ['As an additional cost to cast this spell, tap an untapped Vampire you control or pay {2}.'],
  ])('a tap cost the engine does not run is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(`${text}\nDraw a card.`, 'sorcery').stoppedAt).toBeDefined();
  });

  test.each([
    [
      'Gain control of target creature. Change the text of that creature by replacing all instances of one creature type with Artifact.',
    ],
    [
      'Gain control of target creature. Change the text of that creature by replacing all instances of one color word with blue.',
    ],
    [
      'Gain control of target creature. Change the text of that creature by replacing all instances of one creature type with Vampire until end of turn.',
    ],
  ])('a text change the engine does not run is dropped (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'sorcery').stoppedAt).toBeDefined();
  });
});
