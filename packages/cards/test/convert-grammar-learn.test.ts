import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// Real wordings of Pop Quiz ("Draw a card. Learn."), Eyetwitch ("When this creature dies, learn.") and Overgrown Arch (CR 701.48a: Learn).
// No game here has cards outside the game, so learning is its other half: "You may discard a card. If you do, draw a card."
describe('"Learn." (CR 701.48a)', () => {
  const rummage = parsed(
    'SYNTHETIC Rummage',
    'Sorcery',
    'You may discard a card. If you do, draw a card.',
    {
      manaCost: '{1}',
    },
  );
  it('is the optional discard and draw of its second half', () => {
    const card = parsed('SYNTHETIC Quiz', 'Sorcery', 'Learn.', { manaCost: '{1}' });
    expect(card.faces[0]?.spell).toEqual(rummage.faces[0]?.spell);
  });
  it('reads a sentence after another instruction', () => {
    const card = parsed('SYNTHETIC Pop', 'Instant', 'Draw a card.\nLearn.', { manaCost: '{1}{U}' });
    expect(JSON.stringify(card)).toContain('"didPrevious"');
  });
  it('reads a trigger and an activated ability', () => {
    expect(
      JSON.stringify(
        parsed('SYNTHETIC Eye', 'Creature — Beast', 'Flying\nWhen SYNTHETIC Eye dies, learn.', {
          manaCost: '{2}{B}',
          power: '1',
          toughness: '1',
        }),
      ),
    ).toContain('"didPrevious"');
    expect(
      JSON.stringify(
        parsed(
          'SYNTHETIC Arch',
          'Artifact Creature — Wall',
          '{2}, Sacrifice SYNTHETIC Arch: Learn.',
          {
            manaCost: '{2}',
            power: '0',
            toughness: '3',
          },
        ),
      ),
    ).toContain('"didPrevious"');
  });
});

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const QUIZ = parsed('SYNTHETIC Quiz', 'Instant', 'Learn.', { manaCost: '{W}' });

describe('learning in play', () => {
  test('discarding a card draws one', () => {
    const g = scenario({ seats: 2 })
      .define(QUIZ)
      .seat(0)
      .hand('SYNTHETIC Quiz', 'Forest')
      .battlefield('Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('SYNTHETIC Quiz', { pay: true });
    g.passAll();
    // The optional discard is asked: take it.
    g.act(0).accept();
    g.expect.zone('Forest', 'graveyard');
    g.expect.handSize(0, 1);
  });
});
