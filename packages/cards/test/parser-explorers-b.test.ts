// Explorers of the Deep deck (issue 136), group B: counters and amounts. Real Oracle text of the golden corpus, names replaced by ~.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('Wave Goodbye: "each creature without a +1/+1 counter on it" (CR 122.1)', () => {
  test('reads as a bounce of the creatures that have no such counter', () => {
    const { spell } = readAll(
      "Return each creature without a +1/+1 counter on it to its owner's hand.",
      'sorcery',
    );
    expect(JSON.stringify(spell)).toContain('"noCounter":"+1/+1"');
  });
  test('any kind of counter reads as true', () => {
    const { spell } = readAll(
      "Return each creature without a counter on it to its owner's hand.",
      'sorcery',
    );
    expect(JSON.stringify(spell)).toContain('"noCounter":true');
  });
  test('"without" of another suffix is still refused', () => {
    expect(
      dropped("Return each creature without a banana on it to its owner's hand.", 'sorcery'),
    ).toBeTruthy();
  });
});

describe('Ruinous Intrusion: "the mana value of the permanent exiled this way" (CR 202.3, 608.2c)', () => {
  test('is the target the exile instruction named, not the latest target', () => {
    const { spell } = readAll(
      'Exile target artifact or enchantment. Put X +1/+1 counters on target creature you control, where X is the mana value of the permanent exiled this way.',
      'instant',
    );
    expect(JSON.stringify(spell)).toContain(
      '"count":{"kind":"manaValueOf","of":{"kind":"target","id":"t1"}}',
    );
  });
  test('with no exile before it the phrase is refused, never guessed', () => {
    expect(
      dropped(
        'Put X +1/+1 counters on target creature you control, where X is the mana value of the permanent exiled this way.',
        'instant',
      ),
    ).toBeTruthy();
  });
});
