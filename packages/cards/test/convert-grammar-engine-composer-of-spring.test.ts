// Composer of Spring: "Constellation — Whenever an enchantment you control enters, you may put a land card from your hand onto the battlefield tapped. If you control six or more
// enchantments, instead you may put a creature or land card from your hand onto the battlefield tapped.", the real card imported from the golden corpus by the grammar alone and
// played through the engine, in two, three and four seat games.
// Pins: CR 603.2 (a trigger of an enchantment entering), CR 614.1a (the "instead" sentence replaces the first when its condition holds), CR 608.2d (the controller chooses the
// card), CR 110.2a (it enters under the controller's control), CR 205.2a (a creature or land card has either type).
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
const composer = load('Composer of Spring');
const courser = load('Courser of Kruphix');
const COMPOSER = composer.definition.name;
const COURSER = courser.definition.name;

test('the real card is supported: nothing is left unread', () => {
  expect(composer.support.status, JSON.stringify(composer.support)).toBe('supported');
  expect(composer.support.unparsed).toEqual([]);
});

/** Seat 0 has the Composer, `others` more enchantments (Coursers), a Courser to cast, and the cards in `hand`. */
function game(others: number, hand: readonly string[], seats: 2 | 3 | 4 = 2): ScenarioGame {
  let b = scenario({ seats })
    .define(composer.definition)
    .define(courser.definition)
    .seat(0)
    .hand(COURSER, ...hand)
    .battlefield(COMPOSER, 'Forest', 'Forest', 'Forest')
    .library('Island', 'Island', 'Island', 'Island');
  if (others > 0) b = b.battlefield(...Array.from({ length: others }, () => COURSER));
  for (let s = 1; s < seats; s++) b = b.seat(s as 1 | 2 | 3).library('Island', 'Island', 'Island');
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
}

function enter(g: ScenarioGame) {
  g.act(0).cast(COURSER, { pay: true });
  g.passAll(); // the enchantment creature resolves and enters; the trigger goes on the stack
  g.passAll(); // the trigger resolves: "you may"
}

describe('played through the engine', () => {
  test('with fewer than six enchantments a land may be put onto the battlefield tapped', () => {
    const g = game(1, ['Plains']);
    enter(g);
    g.act(0).accept();
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
    expect(g.object('Plains').tapped).toBe(true);
  });

  test('with fewer than six enchantments a creature card is not offered', () => {
    const g = game(1, ['Grizzly Bears']);
    enter(g);
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
  });

  test('with exactly five enchantments the creature card is still not offered', () => {
    const g = game(4, ['Grizzly Bears']);
    enter(g);
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
  });

  test('with six or more enchantments a creature card may be put onto the battlefield tapped, instead', () => {
    // Composer is a creature, not an enchantment: the Courser cast and four on the battlefield make five, so five others and the cast one make six.
    const g = game(5, ['Grizzly Bears']);
    enter(g);
    g.act(0).accept();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    expect(g.object('Grizzly Bears').tapped).toBe(true);
  });

  test('with six or more enchantments the controller chooses between the creature and the land', () => {
    const g = game(5, ['Grizzly Bears', 'Plains', 'Lightning Bolt']);
    enter(g);
    g.act(0).accept();
    g.act(0).chooseCards('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.zone('Plains', 'hand', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
  });

  test('with six or more enchantments a land may still be chosen', () => {
    const g = game(5, ['Plains']);
    enter(g);
    g.act(0).accept();
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
  });

  test('declined, nothing is put onto the battlefield', () => {
    const g = game(1, ['Plains']);
    enter(g);
    g.act(0).decline();
    g.expect.zone('Plains', 'hand', { seat: 0 });
  });

  test.each([3, 4] as const)(
    'in a %i-seat game only the enchantments of the controller count',
    (seats) => {
      const g = game(1, ['Grizzly Bears'], seats);
      enter(g);
      g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    },
  );
});
