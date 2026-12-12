// Canoptek Scarab Swarm: "When this creature enters, exile target player's graveyard. For each artifact or land card exiled this way, create a 1/1 colorless Insect artifact creature token with flying."
// The count is the engine's thisWay exiledArtifactOrLandCards (CR 608.2c, 404.1), run in packages/engine/test/scenario-xx-exile-graveyard-artifact-land.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  "When ~ enters, exile target player's graveyard. For each artifact or land card exiled this way, create a 1/1 colorless Insect artifact creature token with flying.";

describe('for each artifact or land card exiled this way, create a token', () => {
  test('lowers to an exile, then tokens counted by the artifact and land cards exiled', () => {
    const [ability] = readAll(TEXT, 'creature', ['Necron']).abilities;
    expect(JSON.stringify(ability)).toContain('"exiledArtifactOrLandCards"');
  });

  test('another kind of card is dropped, never half read (SYNTHETIC)', () => {
    const text = TEXT.replace('artifact or land', 'artifact or enchantment');
    expect(dropped(text, 'creature', ['Necron']).text).toBe(text);
  });
});
