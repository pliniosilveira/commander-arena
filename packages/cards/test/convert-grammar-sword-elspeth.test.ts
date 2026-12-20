// Sword of Feast and Famine ("that player discards a card and you untap all lands you control") and Elspeth, Storm Slayer ("Those creatures gain flying until your next turn."). The REAL
// Oracle text (the golden corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 510.3a and 603.2 (the combat damage
// trigger), CR 701.9 (discard), CR 701.26a (untap), CR 611.2a and 611.2c (a continuous effect on the group the instruction before it named, until the controller's next turn),
// CR 613.1f, CR 606.3 (loyalty abilities).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const SWORD = real('Sword of Feast and Famine');
const ELSPETH = real('Elspeth, Storm Slayer');
const BEARS = 'Grizzly Bears';
const LIB = Array.from({ length: 10 }, () => 'Plains');

describe('Sword of Feast and Famine: the damaged player discards and you untap all lands you control', () => {
  test('the card is valid', () => {
    expect(validateCard(SWORD)).toEqual([]);
  });

  test('after combat damage the opponent discards their card and every land of the controller untaps', () => {
    const g = scenario({ seats: 2 })
      .define(SWORD)
      .seat(0)
      .library(...LIB)
      .battlefield(BEARS, { label: 'bears' })
      .battlefield(SWORD.name, { attachedTo: 'bears' })
      .battlefield('Forest', { label: 'f1', tapped: true })
      .battlefield('Forest', { label: 'f2', tapped: true })
      .battlefield('Forest', { label: 'f3', tapped: true })
      .seat(1)
      .library(...LIB)
      .hand('Island')
      .battlefield('Swamp', { label: 'swamp', tapped: true })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('bears');
    g.advanceTo('postcombatMain');
    if (g.state.pending?.kind === 'chooseCards') g.act(1).chooseCards('Island');
    g.expect.zone('Island', 'graveyard', { seat: 1 });
    expect(g.state.seats[1]?.life).toBe(36);
    for (const land of ['f1', 'f2', 'f3']) g.expect.tapped(land, false);
    // The opponent's land stays tapped: only the lands of the Sword's controller untap.
    g.expect.tapped('swamp', true);
    g.expect.invariants();
  });

  test('"that player untaps all lands they control" is not read', () => {
    expect(
      dropped(
        'Whenever equipped creature deals combat damage to a player, that player untaps all lands they control.',
        'artifact',
      ).text,
    ).toMatch(/untaps/);
  });
});

describe('Elspeth, Storm Slayer: 0: a +1/+1 counter on each creature you control; those creatures gain flying until your next turn', () => {
  const ZERO = ELSPETH.faces[0]?.abilities.findIndex(
    (a) => a.kind === 'activated' && JSON.stringify(a).includes('untilYourNextTurn'),
  );

  test('the card is valid', () => {
    expect(validateCard(ELSPETH)).toEqual([]);
    expect(ZERO).toBeGreaterThan(0);
  });

  test('the creatures get a counter and fly through the opponent turn, and lose flying on the next turn of Elspeth controller', () => {
    const g = scenario({ seats: 2 })
      .define(ELSPETH)
      .seat(0)
      .library(...LIB)
      .battlefield(ELSPETH.name, { counters: { loyalty: 5 } })
      .battlefield(BEARS)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(ELSPETH.name, { ability: ZERO ?? -1 });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 1 });
    g.expect.derived(BEARS, { keywords: ['flying'] });
    g.advanceTo('precombatMain', { turn: 4 });
    g.expect.derived(BEARS, { keywords: ['flying'] });
    g.advanceTo('upkeep', { turn: 5 });
    g.expect.derived(BEARS, { keywords: [] });
    g.expect.invariants();
  });
});
