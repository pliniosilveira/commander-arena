// Anikthea, Hand of Erebos: "Whenever Anikthea enters or attacks, exile up to one target non-Aura enchantment card from your graveyard. Create a token that's a copy of that card, except it's
// a 3/3 black Zombie creature in addition to its other types.", the real card imported from the golden corpus by the grammar alone and played through the engine, in two, three and four seat games.
// Pins: CR 115.1 (an up to one target of a graveyard), CR 400.7 (the exiled card is a new object), CR 707.9b (the exceptions are part of the copiable values of the token), CR 105.1 (the
// token is black instead of its other colors), CR 205.1b (Zombie and creature are added to its other types), CR 111.4 (a token).
import { readFileSync } from 'node:fs';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const load = (name: string) => {
  const found = cards.find((c) => c.name === name);
  if (found === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
};
const anikthea = load('Anikthea, Hand of Erebos');
const boon = load('Boon of the Spirit Realm');
const aura = load('Wild Growth');
const ANIKTHEA = anikthea.definition.name;
const BOON = boon.definition.name;
const AURA = aura.definition.name;

test('the real card is supported: nothing is left unread', () => {
  expect(anikthea.support.status, JSON.stringify(anikthea.support)).toBe('supported');
  expect(anikthea.support.unparsed).toEqual([]);
});

function game(seats: 2 | 3 | 4 = 2, graveyard: readonly string[] = [BOON, AURA]): ScenarioGame {
  let b = scenario({ seats })
    .define(anikthea.definition)
    .define(boon.definition)
    .define(aura.definition)
    .seat(0)
    .hand(ANIKTHEA)
    .battlefield('Plains', 'Swamp', 'Forest', 'Plains', 'Swamp')
    .graveyard(...graveyard)
    .library('Island', 'Island', 'Island', 'Island');
  for (let s = 1; s < seats; s++) b = b.seat(s as 1 | 2 | 3).library('Island', 'Island', 'Island');
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('played through the engine', () => {
  test('entering exiles the non-Aura enchantment card and creates a black 3/3 Zombie creature copy of it', () => {
    const g = game();
    g.act(0).cast(ANIKTHEA, { pay: true });
    g.passAll(); // Anikthea resolves; the trigger goes on the stack
    g.act(0).chooseTargets(BOON);
    g.passAll();
    g.expect.zone(BOON, 'exile', { seat: 0 });
    g.expect.zone(AURA, 'graveyard', { seat: 0 });
    const token = g.id({ name: BOON, zone: 'battlefield' });
    expect(g.state.objects[token]?.token).not.toBeNull();
    g.expect.derived(token, {
      types: ['enchantment', 'creature'],
      subtypes: ['Zombie'],
      colors: ['B'],
    });
    // 3/3 as the exception says, and +1/+1 from the copied ability of the Boon (its own blessing counter, put there as the token entered).
    g.expect.pt(token, 4, 4);
  });

  test('the Aura card is not a legal target', () => {
    const g = game(2, [AURA]);
    g.act(0).cast(ANIKTHEA, { pay: true });
    g.passAll();
    g.expect.zone(AURA, 'graveyard', { seat: 0 });
    g.expect.noObject(AURA, { zone: 'exile' });
  });

  test('attacking does the same', () => {
    const g = scenario()
      .define(anikthea.definition)
      .define(boon.definition)
      .define(aura.definition)
      .seat(0)
      .battlefield(ANIKTHEA)
      .graveyard(BOON, AURA)
      .library('Island', 'Island', 'Island', 'Island')
      .seat(1)
      .library('Island', 'Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(ANIKTHEA);
    g.passAll();
    g.act(0).chooseTargets(BOON);
    g.passAll();
    g.expect.zone(BOON, 'exile', { seat: 0 });
    expect(g.find({ name: BOON, zone: 'battlefield' })).toHaveLength(1);
  });

  test.each([3, 4] as const)(
    'in a %i-seat game the card of the controller graveyard is the one used',
    (seats) => {
      const g = game(seats);
      g.act(0).cast(ANIKTHEA, { pay: true });
      g.passAll();
      g.act(0).chooseTargets(BOON);
      g.passAll();
      g.expect.zone(BOON, 'exile', { seat: 0 });
      expect(g.find({ name: BOON, zone: 'battlefield' })).toHaveLength(1);
    },
  );
});
