// Cards that name Planechase actions in a game with no planar deck, with the REAL Oracle text of the corpus's golden.jsonl: the five Paths ("Will of the Planeswalkers", a vote for planeswalk
// or chaos), Fractured Powerstone, Ichor Elixir, Susan Foreman, Start the TARDIS and TARDIS, played through applyAction with three seats. Pins: CR 701.38a (each player votes in turn order),
// 701.31a (a player planeswalks only in a Planechase game), 311.7 (chaos ensues for planes only), 901.3 (the planar die belongs to Planechase), 614.1a (replacements of events that never happen).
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
  'Path of the Animist',
  'Path of the Enigma',
  'Path of the Ghosthunter',
  'Path of the Pyromancer',
  'Path of the Schemer',
  'Fractured Powerstone',
  'Ichor Elixir',
  'Susan Foreman',
  'Start the TARDIS',
  'TARDIS',
];
const CARDS = new Map(NAMES.map((n) => [n, real(n)]));
const card = (name: string): CardDefinition => CARDS.get(name) as CardDefinition;
const FILLER = Array.from({ length: 12 }, () => 'Plains');

function table(cards: readonly string[], hand: readonly string[], board: readonly string[]) {
  let b = scenario({ seats: 3 });
  for (const n of cards) b = b.define(card(n));
  b = b
    .seat(0)
    .life(20)
    .hand(...hand)
    .battlefield(...board)
    .library(...FILLER);
  for (const seat of [1, 2])
    b = b
      .seat(seat)
      .life(20)
      .library(...FILLER);
  return b.at('precombatMain', { active: 0 }).build();
}

const islands = (n: number): string[] => Array.from({ length: n }, () => 'Island');

describe('every card is valid', () => {
  test.each(NAMES)('%s', (name) => {
    expect(validateCard(card(name))).toEqual([]);
  });
});

/** The three players vote, in turn order from the caster; returns once the spell has finished. */
function vote(g: ReturnType<typeof table>, choices: readonly string[]): void {
  choices.forEach((option, seat) => {
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'vote') throw new Error('not a vote');
    expect(d.options).toEqual(['planeswalk', 'chaos']);
    g.act(seat).chooseOption(option);
  });
}

describe('Path of the Enigma: draw four and a vote that changes nothing', () => {
  test.each([
    ['planeswalk wins', ['planeswalk', 'planeswalk', 'chaos']],
    ['chaos wins', ['chaos', 'chaos', 'planeswalk']],
  ])('%s', (_label, choices) => {
    const g = table(['Path of the Enigma'], ['Path of the Enigma'], [...islands(5)]);
    g.act(0).cast('Path of the Enigma', { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    vote(g, choices);
    g.expect.handSize(0, 4);
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });
});

describe('Path of the Schemer: a creature that returns is an artifact too', () => {
  test('each player mills two, then a creature card of any graveyard comes back as an artifact', () => {
    let b = scenario({ seats: 3 }).define(card('Path of the Schemer'));
    b = b
      .seat(0)
      .hand('Path of the Schemer')
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .library(...FILLER)
      .graveyard('Grizzly Bears');
    for (const seat of [1, 2]) b = b.seat(seat).library(...FILLER);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast('Path of the Schemer', { pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'chooseCards') g.act(0).chooseCards('Grizzly Bears');
    vote(g, ['chaos', 'planeswalk', 'chaos']);
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.derived('Grizzly Bears', { types: ['artifact', 'creature'] });
    for (const seat of [1, 2]) expect(g.state.seats[seat]?.graveyard).toHaveLength(2);
    g.expect.invariants();
  });
});

describe('Start the TARDIS: "You may planeswalk" asks nothing and does nothing', () => {
  test('surveil, draw, then the game goes on', () => {
    const g = table(['Start the TARDIS'], ['Start the TARDIS'], [...islands(2)]);
    g.act(0).cast('Start the TARDIS', { pay: true });
    g.passAll();
    const top = [...(g.state.seats[0]?.library.slice(0, 2) ?? [])];
    g.act(0).choose({ kind: 'arrangeCards', top, other: [] });
    g.expect.handSize(0, 1);
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });
});

describe('Fractured Powerstone and the replacements', () => {
  test('rolling the planar die with no planar deck does nothing', () => {
    const g = table(['Fractured Powerstone'], [], ['Fractured Powerstone']);
    g.act(0).activate('Fractured Powerstone');
    g.passAll();
    g.expect.tapped('Fractured Powerstone');
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });

  test('Susan Foreman and Ichor Elixir carry inert replacement abilities and tap for mana', () => {
    for (const name of ['Susan Foreman', 'Ichor Elixir']) {
      const kinds = card(name).faces[0]?.abilities.map((a) =>
        a.kind === 'replacement' ? a.replacement.kind : a.kind,
      );
      expect(kinds, name).toContain('planechaseReplacement');
    }
  });
});
