// Virtue and Valor deck (issue 139), group C: Aura statics and attachment triggers. Real Oracle text of the golden corpus, names replaced by ~.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('Careful Cultivation: "As long as enchanted permanent is a creature, it gets +1/+3 and has reach and ..." (CR 303.4b, 611.3a)', () => {
  const TEXT =
    'Enchant artifact or creature\nAs long as enchanted permanent is a creature, it gets +1/+3 and has reach and "{T}: Add {G}{G}."';
  test('reads as a static ability of the Aura under the host condition', () => {
    const { abilities } = readAll(TEXT, 'enchantment', ['Aura']);
    const json = JSON.stringify(abilities);
    expect(json).toContain('"kind":"objectMatches"');
    expect(json).toContain('"reach"');
  });
  test('"enchanted permanent is an artifact" is still refused', () => {
    expect(
      dropped(
        'Enchant artifact or creature\nAs long as enchanted permanent is an artifact, it gets +1/+3.',
        'enchantment',
        ['Aura'],
      ),
    ).toBeTruthy();
  });
});

describe('Daybreak Coronet: "Enchant creature with another Aura attached to it" (CR 303.4a, 702.5a)', () => {
  test('reads as an enchant ability whose filter needs another Aura on the creature', () => {
    const { abilities } = readAll(
      'Enchant creature with another Aura attached to it\nEnchanted creature gets +3/+3 and has first strike, vigilance, and lifelink.',
      'enchantment',
      ['Aura'],
    );
    expect(JSON.stringify(abilities)).toContain('"enchantedByOther":true');
  });
  test('"an Aura" (any, the Aura itself included) is refused, never guessed', () => {
    expect(
      dropped('Enchant creature with an Aura attached to it', 'enchantment', ['Aura']),
    ).toBeTruthy();
  });
});

describe('Timber Paladin: "As long as ~ is enchanted by exactly one Aura, it has base power and toughness 3/3." (CR 303.4, 613.4b)', () => {
  test('one, two and three or more Auras read as three statics on a count of attached Auras', () => {
    const { abilities } = readAll(
      [
        'As long as ~ is enchanted by exactly one Aura, it has base power and toughness 3/3.',
        'As long as ~ is enchanted by exactly two Auras, it has base power and toughness 5/5 and vigilance.',
        'As long as ~ is enchanted by three or more Auras, it has base power and toughness 10/10, vigilance, and trample.',
      ].join('\n'),
      'creature',
    );
    const json = JSON.stringify(abilities);
    expect(json).toContain('"cmp":"equal","value":1');
    expect(json).toContain('"cmp":"equal","value":2');
    expect(json).toContain('"cmp":"atLeast","value":3');
    expect(json).toContain('"attachedTo":{"kind":"source"}');
  });
  test('a number the grammar does not read is refused, never guessed', () => {
    expect(
      dropped(
        'As long as ~ is enchanted by exactly three Auras, it has base power and toughness 3/3.',
        'creature',
      ),
    ).toBeTruthy();
  });
});
