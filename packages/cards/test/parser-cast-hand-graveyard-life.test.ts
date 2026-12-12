// Anrakyr the Traveller: "Whenever ~ attacks, you may cast an artifact spell from your hand or graveyard by paying life equal to its mana value rather than paying its mana cost."
// The engine's castFree over the hand with alsoGraveyard and lifeForMana (CR 608.2g, 118.9, 119.4); run in packages/engine/test/scenario-xx-cast-hand-or-graveyard-life.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  'Whenever ~ attacks, you may cast an artifact spell from your hand or graveyard by paying life equal to its mana value rather than paying its mana cost.';

describe('cast an artifact spell from the hand or graveyard by paying life', () => {
  test('lowers to castFree over the hand and graveyard for life', () => {
    const [ability] = readAll(TEXT, 'creature', []).abilities;
    const json = JSON.stringify(ability);
    expect(json).toContain('"castFree"');
    expect(json).toContain('"alsoGraveyard":true');
    expect(json).toContain('"lifeForMana":true');
    expect(json).toContain('"artifact"');
  });

  test('without "you may" the cast is no offer: dropped, never run as a choice (SYNTHETIC)', () => {
    const text = TEXT.replace('you may cast', 'cast');
    expect(dropped(text, 'creature', []).text).toContain('cast an artifact spell');
  });

  test('another place or another amount of life is dropped (SYNTHETIC)', () => {
    const text = TEXT.replace('hand or graveyard', 'hand');
    expect(dropped(text, 'creature', []).text).toContain('from your hand');
  });
});
