// Validation of the batch `discarded` trigger with `firstTimeEachTurn` (Veronica, Dissident Scribe; CR 603.2c, 701.9a): "Whenever you discard one or more nonland cards for the first
// time each turn". It is a batch of the controller's own discards and reads card types only, so any other shape is refused with a message, never accepted and half run. The cards are
// SYNTHETIC (the fixtures of the Lorehold deck); the real card is read and played in packages/cards/test/convert-grammar-engine-junk-token.test.ts.
import { describe, expect, test } from 'vitest';
import { type CardDefinition, syntheticCard, validateCard } from '../src/index';

function withTrigger(trigger: unknown): CardDefinition {
  const card = syntheticCard('SYNTHETIC Doubting Seer');
  const [face] = card.faces;
  if (face === undefined) throw new Error('no face');
  const effect = { kind: 'draw', player: { kind: 'you' }, count: 1 };
  const abilities = face.abilities.map((a, i) =>
    i === 1 ? { kind: 'triggered', trigger, effect } : a,
  );
  return { ...card, faces: [{ ...face, abilities }] } as never;
}

const messages = (trigger: unknown) => validateCard(withTrigger(trigger)).map((i) => i.message);

describe('`discarded` with `firstTimeEachTurn`', () => {
  test('a batch of the controller, with or without a card type filter, is valid', () => {
    for (const trigger of [
      { kind: 'discarded', who: 'you', batch: true, firstTimeEachTurn: true },
      {
        kind: 'discarded',
        who: 'you',
        batch: true,
        firstTimeEachTurn: true,
        filter: { notTypes: ['land'] },
      },
      {
        kind: 'discarded',
        who: 'you',
        batch: true,
        firstTimeEachTurn: true,
        filter: { types: ['creature'] },
      },
    ]) {
      expect(messages(trigger), JSON.stringify(trigger)).toEqual([]);
    }
  });

  test('not a batch, not another player, not "another card": refused', () => {
    for (const trigger of [
      { kind: 'discarded', who: 'you', firstTimeEachTurn: true },
      { kind: 'discarded', who: 'opponent', batch: true, firstTimeEachTurn: true },
      { kind: 'discarded', who: 'any', batch: true, firstTimeEachTurn: true },
      { kind: 'discarded', who: 'you', batch: true, firstTimeEachTurn: true, another: true },
      { kind: 'discarded', who: 'you', batch: true, firstTimeEachTurn: false },
    ]) {
      expect(messages(trigger).join(' | '), JSON.stringify(trigger)).toContain(
        'firstTimeEachTurn must be true',
      );
    }
  });

  test('a filter that reads more than the card types is refused (only the types of an earlier card are kept)', () => {
    expect(
      messages({
        kind: 'discarded',
        who: 'you',
        batch: true,
        firstTimeEachTurn: true,
        filter: { subtypes: ['Goblin'] },
      }).join(' | '),
    ).toContain('reads card types only');
  });
});
