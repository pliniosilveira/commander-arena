// Akroan Horse, Zedruu the Greathearted, Reverse the Sands and Benefactor's Draught (issue 226). The REAL Oracle texts (the golden corpus's golden.jsonl) go through the
// grammar with no override and are played at tables of three seats. Pins: CR 119.5, 119.7, 603.7, 608.2b, 608.2d, 613.1b, 701.12a and the rulings of 2013-09-15 (Akroan
// Horse), 2020-11-10 (Zedruu), 2004-12-01 (Reverse the Sands) and 2016-11-08 (Benefactor's Draught).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const HORSE = real('Akroan Horse');
const ZEDRUU = real('Zedruu the Greathearted');
const SANDS = real('Reverse the Sands');
const DRAUGHT = real("Benefactor's Draught");
const CARDS = [HORSE, ZEDRUU, SANDS, DRAUGHT];

const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');
const lands = (name: string, n: number) => Array.from({ length: n }, () => name);

const base = () => {
  let s = scenario({ seats: 3 });
  for (const card of CARDS) s = s.define(card);
  for (const seat of [0, 1, 2] as const) s = s.seat(seat).library(...LIBRARY);
  return s;
};

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('Akroan Horse', () => {
  test('its controller chooses an opponent, who gains control; its new controller’s opponents get Soldiers', () => {
    const g = base()
      .seat(0)
      .hand(HORSE.name)
      .battlefield(...lands('Plains', 4))
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(HORSE.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('seat:2');
    g.expect.zone(HORSE.name, 'battlefield', { seat: 2, count: 1 });
    g.advanceTo('upkeep', { turn: 5 });
    g.passAll();
    g.expect.zone('Soldier', 'battlefield', { seat: 0, count: 1 });
    g.expect.zone('Soldier', 'battlefield', { seat: 1, count: 1 });
    g.expect.noObject('Soldier', { seat: 2 });
  });
});

describe('Zedruu the Greathearted', () => {
  const game = () =>
    base()
      .seat(0)
      .battlefield(ZEDRUU.name, BEARS, 'Island', 'Mountain', 'Plains')
      .seat(1)
      .battlefield('Forest')
      .seat(2)
      .battlefield('Forest')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('gives a permanent to a target opponent, then pays off at the upkeep', () => {
    const g = game();
    g.act(0).activate(ZEDRUU.name, { targets: [{ player: 2 }, BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 2, count: 1 });
    g.advanceTo('upkeep', { turn: 6 });
    g.passAll();
    g.expect.life(0, 41);
    g.expect.handSize(0, 1);
  });

  test('a permanent you do not control is no legal target, and yourself is no opponent', () => {
    const g = base()
      .seat(0)
      .battlefield(ZEDRUU.name, 'Island', 'Mountain', 'Plains')
      .seat(1)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const activate = (player: 0 | 1, permanent: string) => () =>
      g.act(0).activate(ZEDRUU.name, { targets: [{ player }, permanent], pay: true });
    expect(activate(1, BEARS)).toThrow();
    expect(activate(0, 'Island')).toThrow();
  });
});

describe('Reverse the Sands', () => {
  const game = () =>
    base()
      .seat(0)
      .life(5)
      .hand(SANDS.name)
      .battlefield(...lands('Plains', 8))
      .seat(1)
      .life(30)
      .seat(2)
      .life(17)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the controller hands each player one of the life totals', () => {
    const g = game();
    g.act(0).cast(SANDS.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('life:30');
    g.act(0).chooseOption('life:5');
    g.expect.life(0, 30);
    g.expect.life(1, 5);
    g.expect.life(2, 17);
  });

  test('every player may keep their own total', () => {
    const g = game();
    g.act(0).cast(SANDS.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('life:5');
    g.act(0).chooseOption('life:30');
    g.expect.life(0, 5);
    g.expect.life(1, 30);
    g.expect.life(2, 17);
  });
});

describe("Benefactor's Draught", () => {
  test('untaps every creature, draws, and draws for each blocker an opponent controls this turn', () => {
    const g = base()
      .seat(0)
      .hand(DRAUGHT.name)
      .battlefield(BEARS, ...lands('Forest', 2))
      .seat(1)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(DRAUGHT.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(`${BEARS}[0]`, { player: 1 });
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: BEARS, attacker: `${BEARS}[0]` }]);
    g.passAll();
    g.expect.handSize(0, 2);
  });
});
