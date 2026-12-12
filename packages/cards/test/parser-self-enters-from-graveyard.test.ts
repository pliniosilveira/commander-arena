// Canoptek Tomb Sentinel and Triarch Praetorian: "When ~ enters from a graveyard, ..." is the
// permanent alone entering from a graveyard (CR 603.6a, 400.7), not a batch or "or another".
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const artifact = (text: string) => readAll(text, 'artifact creature', ['Necron']).abilities;

describe('~ enters from a graveyard', () => {
  test('Triarch Praetorian draws two and loses two', () => {
    expect(
      artifact('When ~ enters from a graveyard, you draw two cards and you lose 2 life.'),
    ).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', fromGraveyard: true },
      },
    ]);
  });

  test('Canoptek Tomb Sentinel exiles up to one nonland permanent', () => {
    expect(
      artifact('When ~ enters from a graveyard, exile up to one target nonland permanent.'),
    ).toMatchObject([{ kind: 'triggered', trigger: { kind: 'entersBattlefield', fromGraveyard: true } }]);
  });

  test('a plain "enters" has no origin', () => {
    const [only] = artifact('When ~ enters, you draw a card.');
    expect(only).not.toHaveProperty('trigger.fromGraveyard');
  });

  test('an exile origin is dropped, never half read (SYNTHETIC)', () => {
    const text = 'When ~ enters from exile, you draw a card.';
    expect(dropped(text, 'artifact creature', ['Necron']).text).toBe(text);
  });
});
