// Triarch Stalker: "At the beginning of combat on your turn, choose an opponent." and "Creatures attacking the last chosen player have menace."
// The choice is the engine's choosePlayer with remember (CR 607.2d), the group its attackingChosenPlayer filter (CR 508.1b), run in packages/engine/test/scenario-xx-chosen-player-attackers-menace.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const CHOOSE = 'At the beginning of combat on your turn, choose an opponent.';
const GROUP = 'Creatures attacking the last chosen player have menace.';

describe('the last chosen player and the creatures attacking them', () => {
  test('"choose an opponent" that ends an ability is kept by the permanent', () => {
    const [ability] = readAll(CHOOSE, 'artifact', ['Vehicle']).abilities;
    expect(JSON.stringify(ability)).toContain('"remember":true');
  });

  test('"creatures attacking the last chosen player have menace" is a static grant', () => {
    const [ability] = readAll(GROUP, 'artifact', ['Vehicle']).abilities;
    const json = JSON.stringify(ability);
    expect(json).toContain('"attackingChosenPlayer":true');
    expect(json).toContain('"menace"');
  });

  test('a choice another sentence reads is not kept (SYNTHETIC)', () => {
    const text = 'When ~ enters, choose an opponent. That player loses 1 life.';
    const [ability] = readAll(text, 'artifact', ['Vehicle']).abilities;
    expect(JSON.stringify(ability)).not.toContain('"remember"');
  });

  test('another wording is dropped, never half read (SYNTHETIC)', () => {
    const text = 'Creatures attacking the last chosen opponent have menace.';
    expect(dropped(text, 'artifact', ['Vehicle']).text).toBe(text);
  });
});
