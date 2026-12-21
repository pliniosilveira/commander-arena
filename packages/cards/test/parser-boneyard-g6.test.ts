// Boneyard Mycodrax (Enhanced Evolution, CR 604.3, 208.2a, 400.3): "~'s power and toughness are each equal to the number of other creature cards in your graveyard."
// The real line first (the golden corpus holds the card), then SYNTHETIC variants and the near misses the grammar must not read. The engine runs what is lowered in
// packages/engine/test/scenario-xx-pt-cda-other-cards.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, read, readAll } from './parser-p5-helpers';

const REAL =
  "~'s power and toughness are each equal to the number of other creature cards in your graveyard.";

const OTHER_CREATURE_CARDS = {
  kind: 'countOf',
  filter: { zone: 'graveyard', controller: 'you', types: ['creature'], other: true },
};

describe('static.defines-pt over "other" cards of a graveyard (CR 604.3)', () => {
  test('the real line: both power and toughness count the creature cards that are not this card', () => {
    const { abilities } = readAll(REAL, 'creature');
    expect(abilities).toHaveLength(1);
    expect(abilities[0]).toMatchObject({
      kind: 'static',
      static: {
        kind: 'characteristicPt',
        power: OTHER_CREATURE_CARDS,
        toughness: OTHER_CREATURE_CARDS,
      },
    });
  });

  test('power alone, and the graveyard of the opponents (SYNTHETIC)', () => {
    const power = readAll(
      "~'s power is equal to the number of other creature cards in your graveyard.",
      'creature',
    ).abilities[0];
    expect(power).toMatchObject({ static: { power: OTHER_CREATURE_CARDS } });
    expect(power).not.toHaveProperty('static.toughness');
    const all = readAll(
      "~'s power and toughness are each equal to the number of other creature cards in all graveyards.",
      'creature',
    ).abilities[0];
    expect(all).toMatchObject({
      static: { power: { filter: { zone: 'graveyard', other: true, types: ['creature'] } } },
    });
  });

  test('without "other" the card itself counts, as before (CR 604.3a: it works in the graveyard too)', () => {
    const { abilities } = readAll(REAL.replace('other ', ''), 'creature');
    expect(JSON.stringify(abilities)).not.toContain('"other"');
  });

  test('a whole number added to the count of the other cards is a sum of the two (SYNTHETIC, CR 107.1)', () => {
    const { abilities } = readAll(
      "~'s power and toughness are each equal to the number of other creature cards in your graveyard plus one.",
      'creature',
    );
    expect(abilities[0]).toMatchObject({
      kind: 'static',
      static: {
        kind: 'characteristicPt',
        power: { kind: 'sum', of: [OTHER_CREATURE_CARDS, 1] },
        toughness: { kind: 'sum', of: [OTHER_CREATURE_CARDS, 1] },
      },
    });
  });

  test('"other" is also read in a counted amount of an instruction (SYNTHETIC)', () => {
    const parsed = read(
      'You gain life equal to the number of other creature cards in your graveyard.',
      'sorcery',
    );
    expect(parsed.unparsed).toEqual([]);
    expect(JSON.stringify(parsed)).toContain('"other":true');
  });

  test.each([
    "~'s power and toughness are each equal to the number of other creature cards.",
    "~'s power and toughness are each equal to the number of other cards.",
    "~'s power and toughness are each equal to the number of other other creature cards in your graveyard.",
    "~'s power and toughness are each equal to the number of other creature card in your graveyard.",
    "~'s power and toughness are each equal to the number of another creature cards in your graveyard.",
  ])('"%s" is not read', (text) => {
    expect(JSON.stringify(read(text, 'creature').abilities)).not.toContain('characteristicPt');
    expect(dropped(text, 'creature')).toMatchObject({ reason: 'unrecognised' });
  });
});
