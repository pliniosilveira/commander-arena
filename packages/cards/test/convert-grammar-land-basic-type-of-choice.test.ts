import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// "Target land becomes the basic land type of your choice until end of turn." (Tideshaper Mystic, Shimmering Mirage, Mystic Compass): the type is chosen as the effect resolves, and the
// land is that basic land type in place of the land types it had (CR 305.7, 608.2d, 613.1d).
const SPELL = parsed(
  'SYNTHETIC Shimmer Shift',
  'Instant',
  'Target land becomes the basic land type of your choice until end of turn.',
  { manaCost: '{U}' },
);

describe('reads the wordings', () => {
  it.each([
    ['Instant', 'Target land becomes the basic land type of your choice until end of turn.'],
    [
      'Instant',
      'Target land becomes the basic land type of your choice until end of turn. Draw a card.',
    ],
    [
      'Artifact',
      '{1}, {T}: Target land becomes the basic land type of your choice until end of turn.',
    ],
    [
      'Land',
      '{T}: Add {C}.\n{T}: Target land you control becomes the basic land type of your choice until end of turn.',
    ],
    [
      'Creature — Merfolk Wizard',
      '{T}: Target land becomes the basic land type of your choice until end of turn. Activate only during your turn.',
    ],
  ])('%s: %s', (type, text) => {
    const card = parsed('SYNTHETIC Reader', type, text, {
      ...(type === 'Land' ? {} : { manaCost: '{1}{U}' }),
      ...(type.startsWith('Creature') ? { power: '1', toughness: '1' } : {}),
    });
    expect(JSON.stringify(card)).toContain('"chosenBasicLandType":true');
  });
});

const FILLER = Array.from({ length: 12 }, () => 'Mountain');
const game = () =>
  scenario()
    .define(SPELL)
    .seat(0)
    .hand(SPELL.name)
    .battlefield('Island')
    .library(...FILLER)
    .seat(1)
    .battlefield('Forest')
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('the chosen land type', () => {
  test('the land is that basic land type until end of turn, then it is a Forest again', () => {
    const g = game();
    g.act(0).cast(SPELL.name, { pay: true, targets: ['Forest'] });
    g.passAll();
    g.act(0).chooseOption('Swamp');
    g.expect.derived('Forest', { types: ['land'], subtypes: ['Swamp'] });
    g.advanceTo('precombatMain', { turn: 4 });
    g.expect.derived('Forest', { types: ['land'], subtypes: ['Forest'] });
  });

  test('it asks for one of the five basic land types', () => {
    const g = game();
    g.act(0).cast(SPELL.name, { pay: true, targets: ['Forest'] });
    g.passAll();
    expect(() => g.act(0).chooseOption('Desert')).toThrow();
    g.act(0).chooseOption('Island');
    g.expect.derived('Forest', { subtypes: ['Island'] });
  });
});
