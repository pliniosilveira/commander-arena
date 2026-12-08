/**
 * The words of group G2 of the Everyone's Invited deck as pure models: "protection from Dogs" (Feline Sovereign, CR 702.16a, 205.3m) and the Coat of Arms count
 * ("+1/+1 for each other creature on the battlefield that shares a creature type with it", CR 205.3m). No DOM.
 */
import { describe, expect, test } from 'vitest';
import { lordWording } from '../src/game/static-text';

describe('the words of the Everyone’s Invited statics', () => {
  test('protection from a creature type is said in the plural', () => {
    expect(
      lordWording(
        {
          kind: 'grantKeyword',
          subject: { kind: 'attached' },
          keyword: { kind: 'protection', from: 'subtype', subtypes: ['Dog', 'Wolf'] },
        },
        { self: 'This Aura', subtypes: ['Aura'] } as never,
      ),
    ).toBe('Enchanted permanent has protection from Dogs and from Wolves');
  });

  test('the shared creature types count is a "for each"', () => {
    const words = lordWording(
      {
        kind: 'modifyPt',
        subject: { kind: 'attached' },
        power: { kind: 'sharedCreatureTypes' },
        toughness: { kind: 'sharedCreatureTypes' },
      },
      { self: 'This Aura', subtypes: ['Aura'] } as never,
    );
    expect(words).toContain(
      'gets +1/+1 for each other creature on the battlefield that shares a creature type with it',
    );
  });
});
