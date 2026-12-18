// Bitter Feud (CR 614.12a, 607.2d, 614.1a): "As this enchantment enters, choose two players." and the doubling of the damage a source of one chosen player deals to the other or their
// permanents lower to the engine's `asEntersChoose` of `twoPlayers` and `damageDouble` of `betweenChosenPlayers` (run in packages/engine/test/scenario-xx-feud-two-players.test.ts).
import { describe, expect, test } from 'vitest';
import { readAll } from './parser-p5-helpers';

describe('"choose two players" and the damage between them', () => {
  test('Bitter Feud', () => {
    const card = readAll(
      'As ~ enters, choose two players.\nIf a source controlled by one of the chosen players would deal damage to the other chosen player or a permanent that player controls, that source deals double that damage to that player or permanent instead.',
      'enchantment',
    );
    expect(card.abilities).toEqual([
      { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'twoPlayers' } },
      {
        kind: 'replacement',
        replacement: { kind: 'damageDouble', sources: {}, recipients: 'betweenChosenPlayers' },
      },
    ]);
  });
});
