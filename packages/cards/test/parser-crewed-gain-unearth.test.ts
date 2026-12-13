// Ghost Ark: "Whenever ~ becomes crewed, each artifact creature card in your graveyard gains unearth {3} until end of turn."
// The trigger is the engine's becomesCrewed (CR 702.122e), the effect its gainUnearth (CR 702.84a); run in packages/engine/test/scenario-xx-crewed-gain-unearth.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  'Whenever ~ becomes crewed, each artifact creature card in your graveyard gains unearth {3} until end of turn.';

describe('whenever a Vehicle becomes crewed, graveyard cards gain unearth', () => {
  test('lowers to a becomesCrewed trigger and a gainUnearth effect', () => {
    const [ability] = readAll(TEXT, 'artifact', ['Vehicle']).abilities;
    const json = JSON.stringify(ability);
    expect(json).toContain('"becomesCrewed"');
    expect(json).toContain('"gainUnearth"');
  });

  test('another duration is dropped, never half read (SYNTHETIC)', () => {
    const text = TEXT.replace('until end of turn', 'until your next turn');
    expect(dropped(text, 'artifact', ['Vehicle']).text).toBe(text);
  });
});
