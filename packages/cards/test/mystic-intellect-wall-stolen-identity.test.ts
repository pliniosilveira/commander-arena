// Wall of Stolen Identity (issue 204, Mystic Intellect deck): "You may have this creature enter as a copy of any creature on the battlefield, except it's a Wall in addition to its other
// types and has defender. When you do, tap the copied creature and it doesn't untap during its controller's untap step for as long as you control this creature." The real card from the
// golden corpus, played through the scenario DSL with three players: `entersAsCopy` with `addSubtypes`, `gains` and `whenYouDo`, a reflexive ability made as the copy is made (CR 614.12,
// 707.9b, 603.12, 502.3, 611.2b). One test per ruling of 2019-08-23 that the engine can show. Other cards are SYNTHETIC or engine fixtures.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { read } from './parser-p5-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((candidate) => candidate.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const WALL = real('Wall of Stolen Identity');
const STEAL = parsed('SYNTHETIC Borrowed Loyalty', 'Sorcery', 'Gain control of target creature.', {
  manaCost: '{0}',
});
const SERRA = 'Serra Angel';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

const game = (options: { serraTapped?: boolean } = {}) =>
  scenario({ seats: 3 })
    .define(WALL)
    .define(STEAL)
    .seat(0)
    .hand(WALL.name, 'Unsummon')
    .battlefield('Island', { count: 5 })
    .library(...LIBRARY)
    .seat(1)
    .battlefield(SERRA, { tapped: options.serraTapped === true })
    .battlefield(BEARS)
    .library(...LIBRARY)
    .seat(2)
    .hand(STEAL.name)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();

/** Casts the Wall and copies Serra Angel; the reflexive ability is then on the stack. */
const castAndCopy = (g: ReturnType<typeof game>) => {
  g.act(0).cast(WALL.name, { pay: true });
  g.passAll();
  g.act(0).choosePermanents({ name: SERRA, seat: 1 });
};

const serra = (g: ReturnType<typeof game>) => g.id({ name: SERRA, seat: 1, zone: 'battlefield' });
const copy = (g: ReturnType<typeof game>) => g.id({ name: SERRA, seat: 0, zone: 'battlefield' });

describe('Wall of Stolen Identity', () => {
  test('the card is read whole', () => {
    expect(WALL.faces[0]?.abilities).toEqual([
      {
        kind: 'replacement',
        replacement: {
          kind: 'entersAsCopy',
          what: { types: ['creature'] },
          optional: true,
          duration: 'permanent',
          gains: [{ kind: 'defender' }],
          addSubtypes: ['Wall'],
          whenYouDo: {
            kind: 'sequence',
            effects: [
              { kind: 'tap', objects: { kind: 'moved' } },
              {
                kind: 'restrict',
                objects: { kind: 'moved' },
                restriction: 'doesntUntap',
                duration: 'forAsLongAsYouControlThis',
              },
            ],
          },
        },
      },
    ]);
  });

  test('it enters as a copy that is also a Wall with defender; the reflexive ability waits on the stack and players may act before it (rulings)', () => {
    const g = game();
    castAndCopy(g);
    g.expect.derived(copy(g), {
      subtypes: ['Angel', 'Wall'],
      keywords: ['defender', 'flying', 'vigilance'],
    });
    g.expect.pt(copy(g), 4, 4);
    expect(g.state.stack).toHaveLength(1);
    expect(g.state.objects[serra(g)]?.tapped).toBe(false);
    g.passAll();
    expect(g.state.objects[serra(g)]?.tapped).toBe(true);
    g.expect.invariants();
  });

  test("the copied creature doesn't untap during its controller's untap step while the Wall's controller controls the Wall", () => {
    const g = game();
    castAndCopy(g);
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(g.state.objects[serra(g)]?.tapped).toBe(true);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(g.state.objects[serra(g)]?.tapped).toBe(true);
  });

  test('declining the copy: no reflexive ability, and the 0/0 Wall dies', () => {
    const g = game();
    g.act(0).cast(WALL.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents();
    g.passAll();
    expect(g.state.objects[serra(g)]?.tapped).toBe(false);
    g.expect.zone(WALL.name, 'graveyard', { seat: 0 });
  });

  test('if the Wall leaves before the ability resolves, the creature is tapped but untaps as normal (ruling)', () => {
    const g = game();
    castAndCopy(g);
    g.act(0).cast('Unsummon', { pay: true, targets: [copy(g)] });
    g.pass(0).pass(1).pass(2);
    g.expect.zone(WALL.name, 'hand', { seat: 0 });
    g.passAll();
    expect(g.state.objects[serra(g)]?.tapped).toBe(true);
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.objects[serra(g)]?.tapped).toBe(false);
  });

  test("a tapped creature may be copied; it stays tapped through its controller's untap step (ruling)", () => {
    const g = game({ serraTapped: true });
    castAndCopy(g);
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.objects[serra(g)]?.tapped).toBe(true);
  });

  test('if another player gains control of the Wall the effect ends, and does not come back (ruling, CR 611.2b)', () => {
    const g = game();
    castAndCopy(g);
    g.passAll();
    // Seat 1's turn: Serra stays tapped. Then seat 2 takes the Wall in their own turn.
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(2);
    g.act(2).cast(STEAL.name, { pay: true, targets: [copy(g)] });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(g.state.objects[serra(g)]?.tapped).toBe(false);
  });
});

describe('the wording', () => {
  test.each([
    "You may have this creature enter as a copy of any creature on the battlefield, except it's a Wall in addition to its other types and has defender. When you do, tap the copied creature.",
    "You may have this creature enter as a copy of any creature on the battlefield, except it's a Wall in addition to its other types and has defender. When you do, tap the copied creature and it doesn't untap during its controller's next untap step.",
  ])('another wording is dropped, never half read (SYNTHETIC): %s', (text) => {
    const result = read(text, 'creature', ['Shapeshifter', 'Wall']);
    expect(result.unparsed, text).not.toHaveLength(0);
  });
});
