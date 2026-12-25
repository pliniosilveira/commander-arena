// The Eternal Bargain deck, group B: the REAL Oracle text of the six cards (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine
// scenario and played through applyAction. The corners of each mechanic are in the engine's `scenario-eternal-bargain-b.test.ts`.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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

const NAMES = [
  'Curse of Shallow Graves',
  'Hooded Horror',
  "Lim-Dûl's Vault",
  'Order of Succession',
  'Serene Master',
  'Tempt with Immortality',
];

describe('the six cards read as supported and valid', () => {
  for (const name of NAMES) {
    test(name, () => {
      expect(validateCard(real(name))).toEqual([]);
    });
  }
});

describe('Order of Succession: the direction, then each player takes a creature', () => {
  test('left: the caster takes the next player creature and the next player takes the caster one', () => {
    const order = real('Order of Succession');
    const g = scenario()
      .define(order)
      .seat(0)
      .hand(order.name)
      .battlefield('Island', { count: 4 })
      .battlefield('Grizzly Bears')
      .seat(1)
      .battlefield('Typhoid Rats')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(order.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('left');
    g.act(0).choosePermanents({ name: 'Typhoid Rats', seat: 1 });
    g.act(1).choosePermanents({ name: 'Grizzly Bears', seat: 0 });
    g.expect.zone('Typhoid Rats', 'battlefield', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });
});

describe('Tempt with Immortality: the offer of returns', () => {
  test('an opponent who accepts gets a creature back and the caster gets one more', () => {
    const tempt = real('Tempt with Immortality');
    const g = scenario()
      .define(tempt)
      .seat(0)
      .hand(tempt.name)
      .battlefield('Swamp', { count: 5 })
      .graveyard('Grizzly Bears', 'Typhoid Rats')
      .seat(1)
      .graveyard('Llanowar Elves')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(tempt.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Grizzly Bears');
    g.act(1).chooseCards('Llanowar Elves');
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 1 });
    g.expect.zone('Typhoid Rats', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Curse of Shallow Graves: the attacking player may create the Zombie', () => {
  const curse = real('Curse of Shallow Graves');
  const attacked = () => {
    const g = scenario({ seats: 3 })
      .define(curse)
      .seat(0)
      .library('Island', { count: 8 })
      .hand(curse.name)
      .battlefield('Swamp', { count: 3 })
      .seat(1)
      .library('Island', { count: 8 })
      .seat(2)
      .library('Island', { count: 8 })
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(curse.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('declareAttackers');
    g.act(2).attack('Grizzly Bears', { player: 1 });
    g.passAll();
    return g;
  };

  test('the attacking player is asked and gets a tapped Zombie on yes', () => {
    const g = attacked();
    g.expect.pending('confirmOptional', 2);
    g.act(2).accept();
    g.expect.zone('Zombie', 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('on no there is no token', () => {
    const g = attacked();
    g.act(2).decline();
    expect(g.state.battlefield).toHaveLength(5);
  });
});
