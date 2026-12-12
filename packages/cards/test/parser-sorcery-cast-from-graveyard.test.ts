// Their Number Is Legion: "You may cast this card from your graveyard." on a sorcery is the card's own permission (CR 113.6b), not a clause of its spell.
import { describe, expect, test } from 'vitest';
import { readAll } from './parser-p5-helpers';

describe('"You may cast this card from your graveyard." on a sorcery', () => {
  test('is the static permission of the card', () => {
    const { abilities } = readAll(
      'Create two tapped 2/2 black Necron Warrior artifact creature tokens. Exile ~.\nYou may cast this card from your graveyard.',
      'sorcery',
      [],
    );
    // The spell's own effect is kept apart from its abilities.
    expect(abilities).toMatchObject([{ kind: 'static', static: { kind: 'castFromGraveyard' } }]);
  });
});
