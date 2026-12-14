// Trazyn the Infinite: "As long as ~ is on the battlefield, it has all activated abilities of all artifact cards in your graveyard." The engine's grantActivatedAbilitiesOfLinkedExile with
// yourGraveyard (CR 613.1f, 404.1); run in packages/engine/test/scenario-xx-graveyard-activated-abilities.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  'As long as ~ is on the battlefield, it has all activated abilities of all artifact cards in your graveyard.';

describe('it has all activated abilities of the artifact cards in your graveyard', () => {
  test('lowers to the graveyard grant on the permanent itself', () => {
    const json = JSON.stringify(readAll(TEXT, 'creature', []).abilities);
    expect(json).toContain('"grantActivatedAbilitiesOfLinkedExile"');
    expect(json).toContain('"yourGraveyard":true');
    expect(json).toContain('"artifact"');
  });

  test('all graveyards (Necrotic Ooze) lowers to the all-graveyards grant', () => {
    const json = JSON.stringify(
      readAll(
        'As long as ~ is on the battlefield, it has all activated abilities of all creature cards in all graveyards.',
        'creature',
        [],
      ).abilities,
    );
    expect(json).toContain('"grantActivatedAbilitiesOfLinkedExile"');
    expect(json).toContain('"allGraveyards":true');
    expect(json).not.toContain('"yourGraveyard"');
    expect(json).toContain('"creature"');
  });

  test('another graveyard or another kind of card is dropped (SYNTHETIC)', () => {
    expect(
      dropped(TEXT.replace('your graveyard', 'each graveyard'), 'creature', []).text,
    ).toContain('each graveyard');
    expect(dropped(TEXT.replace('artifact', 'land'), 'creature', []).text).toContain('land cards');
  });
});
