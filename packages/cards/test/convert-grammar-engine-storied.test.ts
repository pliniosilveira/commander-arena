// Storied and the enduring story, with the Oracle text of Dain, Lord of the Iron Hills as the task gave it. The card is built here as a SYNTHETIC card (its mana cost, power and
// toughness are made up; the Oracle text is the real one), goes through the grammar with no override, is defined in an engine scenario and is played through applyAction. The CR text of
// Storied was not available: the behavior follows the Scryfall rulings (unverified). Pins: CR 508.1d and 508.1h (the attack tax), CR 704.3 (a check with the state-based actions).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const NAME = 'Dain, Lord of the Iron Hills';
const TEXT =
  "Vigilance\nStoried (If you control three or more artifacts, legendaries, and/or Sagas, you have an enduring story for the rest of the game.)\nAs long as you have an enduring story, creatures can't attack you unless their controller pays {1} for each of those creatures.";
const card = parsed(NAME, 'Legendary Creature — Dwarf Noble', TEXT, {
  manaCost: '{3}{R}',
  power: '4',
  toughness: '4',
});

describe(NAME, () => {
  test('the AST is the engine shape', () => {
    expect(validateCard(card)).toEqual([]);
    expect(card.faces[0]?.abilities).toEqual([
      { kind: 'keyword', keyword: { kind: 'vigilance' } },
      { kind: 'keyword', keyword: { kind: 'storied' } },
      {
        kind: 'static',
        static: { kind: 'attackTax', cost: [{ kind: 'mana', symbols: ['1'] }] },
        condition: {
          kind: 'playerHasDesignation',
          player: { kind: 'you' },
          designation: 'enduringStory',
        },
      },
    ]);
  });

  const start = (mine: readonly string[]) =>
    scenario()
      .define(card)
      .seat(0)
      .library('Plains', { count: 4 })
      .battlefield(NAME, ...mine)
      .seat(1)
      .library('Plains', { count: 4 })
      .battlefield('Grizzly Bears', 'Mountain')
      .at('precombatMain', { active: 1, turn: 4 })
      .build();

  test('with two artifacts the opponent pays {1} to attack, and the story is shown as a designation', () => {
    const g = start(['Sol Ring', 'Sol Ring']);
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.state.seats[0]?.enduringStory).toBe(true);
    g.act(1).attack('Grizzly Bears');
    expect(g.state.pending).toMatchObject({
      kind: 'payMana',
      purpose: 'attackTax',
      totalCost: ['1'],
    });
  });

  test('with one artifact there is no story and the attack is free', () => {
    const g = start(['Sol Ring']);
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.state.seats[0]?.enduringStory).toBeUndefined();
    g.act(1).attack('Grizzly Bears');
    g.expect.pending('priority', 1);
  });
});
