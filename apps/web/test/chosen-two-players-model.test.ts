/**
 * The web side of "As this creature enters, choose two players" (Sower of Discord, CR 614.12a, 607.2d) as pure models: the prompt, the words of the buttons (one for each pair),
 * the log words and the label of the permanent that remembers the players. No DOM.
 */
import { describe, expect, test } from 'vitest';
import { chosenLabel, optionText, purposeNoun } from '../src/game/chosen';
import { namedOptionPrompt, namedOptionRows } from '../src/ui/decisions/option-names';

describe('choose two players', () => {
  const ask = {
    purpose: 'twoPlayers',
    options: ['seat:0,seat:1', 'seat:0,seat:2', 'seat:1,seat:2'],
    sourceName: 'Sower of Discord',
    sourceOracleText: '',
    replacement: undefined,
  } as const;

  test('is worded, with a button for each pair', () => {
    expect(namedOptionPrompt(ask as never)).toBe('As Sower of Discord enters, choose two players.');
    expect(namedOptionRows(ask as never).map((r) => [r.option, r.label])).toEqual([
      ['seat:0,seat:1', 'Player 1 and player 2'],
      ['seat:0,seat:2', 'Player 1 and player 3'],
      ['seat:1,seat:2', 'Player 2 and player 3'],
    ]);
    expect(purposeNoun('twoPlayers')).toBe('two players');
    expect(optionText('twoPlayers', 'seat:1,seat:2')).toBe('player 2 and player 3');
  });

  test('the permanent shows the players it chose', () => {
    expect(chosenLabel({ chosen: { players: [0, 2] } })).toEqual({
      short: 'player 1 and player 3',
      title: 'Chosen players: player 1 and player 3',
      heading: 'Chosen players',
    });
  });
});
