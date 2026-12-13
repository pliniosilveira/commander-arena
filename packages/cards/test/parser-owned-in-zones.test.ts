// Crackling Drake (Prismari Performance deck, CR 604.3, 108.3, 400.3): "~'s power is equal to the total number of instant and sorcery cards you own in exile and in your graveyard."
// The real line first, then SYNTHETIC variants and the near misses the grammar must not read. The engine runs what is lowered in convert-grammar-engine-owned-in-zones.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, read, readAll } from './parser-p5-helpers';

describe('static.defines-pt over the cards you own in two zones (CR 604.3)', () => {
  test('the real line of Crackling Drake: one sum of an exile count and a graveyard count', () => {
    const { abilities } = readAll(
      "~'s power is equal to the total number of instant and sorcery cards you own in exile and in your graveyard.",
      'creature',
    );
    expect(abilities).toHaveLength(1);
    const ability = abilities[0];
    expect(ability).toMatchObject({
      kind: 'static',
      static: {
        kind: 'characteristicPt',
        power: {
          kind: 'sum',
          of: [
            { kind: 'countOf', filter: { zone: 'exile', controller: 'you' } },
            { kind: 'countOf', filter: { zone: 'graveyard', controller: 'you' } },
          ],
        },
      },
    });
    const { power } = (ability as unknown as { static: { power: { of: { filter: unknown }[] } } })
      .static;
    for (const part of power.of) {
      expect(part.filter).toMatchObject({
        anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
      });
    }
    expect((ability as unknown as { static: object }).static).not.toHaveProperty('toughness');
  });

  test('the order of the zones, one card type and "the number of" (SYNTHETIC)', () => {
    for (const line of [
      "~'s power is equal to the number of instant and sorcery cards you own in your graveyard and in exile.",
      "~'s power is equal to the number of creature cards you own in exile and in your graveyard.",
      "~'s power and toughness are each equal to the number of instant or sorcery cards you own in exile and in your graveyard.",
    ]) {
      expect(readAll(line, 'creature').abilities, line).toHaveLength(1);
    }
  });

  test.each([
    "~'s power is equal to the total number of instant and sorcery cards you own in exile.",
    "~'s power is equal to the total number of instant and sorcery cards you own in exile and in exile.",
    "~'s power is equal to the total number of instant and sorcery cards you own in exile and in your hand.",
    "~'s power is equal to the total number of instant and sorcery cards your opponents own in exile and in your graveyard.",
    "~'s power is equal to the total number of cards you own in exile and in your graveyard.",
    "~'s power is equal to the total number of instant and sorcery cards you own in exile and in your graveyard plus 1.",
  ])('"%s" is not read as a sum of two zones', (text) => {
    expect(JSON.stringify(read(text, 'creature').abilities)).not.toContain('"sum"');
    expect(dropped(text, 'creature')).toMatchObject({ reason: 'unrecognised' });
  });
});
