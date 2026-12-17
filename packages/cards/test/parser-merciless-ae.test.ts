// The Merciless Rage deck (issue 203), group A+E: the wordings read, with the engine nodes they lower to, and the near misses they must not read. The engine runs the real
// cards in convert-grammar-engine-merciless-ae.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('Bone Miser: "Whenever you discard a noncreature, nonland card" (CR 701.9a, 205.2)', () => {
  test('two excluded card types are a filter of both', () => {
    const parsed = readAll(
      'Whenever you discard a noncreature, nonland card, draw a card.',
      'creature',
    );
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: {
          kind: 'discarded',
          who: 'you',
          filter: { notTypes: ['creature', 'land'] },
        },
        effect: { kind: 'draw', count: 1, player: { kind: 'you' } },
      },
    ]);
  });

  test('other players and batches (SYNTHETIC)', () => {
    const opp = readAll(
      'Whenever an opponent discards a noncreature, nonland card, you gain 1 life.',
      'creature',
    );
    expect(opp.abilities[0]).toMatchObject({
      trigger: { who: 'opponent', filter: { notTypes: ['creature', 'land'] } },
    });
    const batch = readAll(
      'Whenever you discard one or more noncreature, nonland cards, you gain 1 life.',
      'creature',
    );
    expect(batch.abilities[0]).toMatchObject({
      trigger: { batch: true, filter: { notTypes: ['creature', 'land'] } },
    });
  });

  test.each([
    'Whenever you discard a noncreature nonland card, draw a card.',
    'Whenever you discard a noncreature, land card, draw a card.',
    'Whenever you discard a noncreature, nonland, nonartifact card, draw a card.',
    'Whenever you discard an noncreature, nonland card, draw a card.',
  ])('is not read: %s', (text) => {
    expect(dropped(text, 'creature')).toMatchObject({ reason: 'unrecognised' });
  });
});

describe('Call to the Netherworld: "target black creature card from your graveyard" (CR 105.1, 404.1)', () => {
  test("the real line: a black creature card of the controller's graveyard returns to the hand", () => {
    const parsed = readAll(
      'Return target black creature card from your graveyard to your hand.',
      'sorcery',
    );
    expect(parsed.spell).toEqual({
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'graveyard', types: ['creature'], colors: ['B'], controller: 'you' },
          },
        },
      ],
      effect: { kind: 'moveToZone', objects: { kind: 'target', id: 't1' }, to: 'hand' },
    });
  });

  test('another color and another type (SYNTHETIC)', () => {
    const red = readAll('Return target red card from your graveyard to your hand.', 'sorcery');
    expect(red.spell).toMatchObject({
      targets: [{ what: { filter: { colors: ['R'], zone: 'graveyard' } } }],
    });
    const green = readAll(
      'Return target green artifact card from your graveyard to your hand.',
      'sorcery',
    );
    expect(green.spell).toMatchObject({
      targets: [{ what: { filter: { colors: ['G'], types: ['artifact'] } } }],
    });
  });

  test.each([
    'Return target black or red creature card from your graveyard to your hand.',
    'Return target black and red creature card from your graveyard to your hand.',
    'Return target blackcreature card from your graveyard to your hand.',
    'Return target black black creature card from your graveyard to your hand.',
  ])('is not read: %s', (text) => {
    expect(dropped(text, 'sorcery')).toMatchObject({ reason: 'unrecognised' });
  });
});
