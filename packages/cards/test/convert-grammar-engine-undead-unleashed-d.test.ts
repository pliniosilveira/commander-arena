// The Undead Unleashed deck, groups 7 and 8: the REAL card of the owner's golden corpus (real Oracle text, `fixtures/corpus/golden.jsonl`) read through the grammar only, defined in an
// engine scenario and played through applyAction: Stitcher Geralf ("{2}{U}, {T}: Each player mills three cards. Exile up to two creature cards put into graveyards this way. Create an
// X/X blue Zombie creature token, where X is the total power of the cards exiled this way."), with two and with three seats. The cards that stand in for the libraries are real engine
// fixtures. Shadow Kin's first half ("You may exile a creature card from among the cards milled this way") is the same choice and is played in the engine's own scenario test.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === 'Stitcher Geralf');
if (golden === undefined) throw new Error('Stitcher Geralf is not in the golden corpus');
const GERALF = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const NAME = GERALF.definition.name;

describe('Stitcher Geralf read', () => {
  test('supported, nothing left unparsed, validateCard is clean', () => {
    expect(GERALF.support.status).toBe('supported');
    expect(GERALF.support.unparsed).toEqual([]);
    expect(GERALF.support.reasons).toEqual([]);
    expect(validateCard(GERALF.definition)).toEqual([]);
  });
});

/** Seat 0 controls the card and holds {2}{U}; each library is the cards given (top first, labelled by seat), then two cards never milled. */
function game(libraries: readonly (readonly string[])[]): ScenarioGame {
  let b = scenario({ seats: libraries.length as 2 | 3 })
    .define(GERALF.definition)
    .seat(0)
    .battlefield(NAME)
    .pool('UUC');
  const labels = ['abc', 'def', 'ghi'];
  libraries.forEach((library, seat) => {
    if (seat > 0) b = b.seat(seat as 1 | 2);
    for (const [i, name] of library.entries()) {
      b = b.library(name, { label: labels[seat]?.[i] ?? `x${seat}${i}` });
    }
    b = b.library('Swamp').library('Swamp');
  });
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
}

function activate(libraries: readonly (readonly string[])[]): ScenarioGame {
  const g = game(libraries);
  g.act(0).activate(NAME, { pay: true });
  g.passAll();
  return g;
}

const exiled = (g: ScenarioGame): string[] =>
  g.state.exile.map((id) => {
    const obj = g.state.objects[id];
    const card = obj?.card == null ? undefined : g.state.cards[obj.card];
    return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
  });

describe('Stitcher Geralf played in a game', () => {
  test('two seats: the Angel and the Elves exiled from the two graveyards make a 5/5 blue Zombie', () => {
    const g = activate([
      ['Grizzly Bears', 'Island', 'Serra Angel'],
      ['Llanowar Elves', 'Lightning Bolt', 'Forest'],
    ]);
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('c', 'd');
    expect(exiled(g).sort()).toEqual(['Llanowar Elves', 'Serra Angel']);
    g.expect.pt('Zombie', 5, 5);
    g.expect.tapped(NAME);
    g.expect.invariants();
  });

  test('three seats: a creature card of the third graveyard is a candidate too, and the token reads only what was exiled', () => {
    const g = activate([
      ['Grizzly Bears', 'Island', 'Island'],
      ['Llanowar Elves', 'Lightning Bolt', 'Forest'],
      ['Serra Angel', 'Plains', 'Mountain'],
    ]);
    g.act(0).chooseCards('g', 'a');
    expect(exiled(g).sort()).toEqual(['Grizzly Bears', 'Serra Angel']);
    g.expect.pt('Zombie', 6, 6);
    g.expect.invariants();
  });

  test('exiling nothing makes a 0/0 Zombie that is put into the graveyard at once', () => {
    const g = activate([
      ['Grizzly Bears', 'Island', 'Island'],
      ['Island', 'Island', 'Island'],
    ]);
    g.act(0).chooseCards();
    expect(exiled(g)).toEqual([]);
    g.expect.noObject('Zombie', { zone: 'battlefield' });
  });

  test('no creature card among the six: nobody is asked', () => {
    const g = activate([
      ['Island', 'Island', 'Island'],
      ['Forest', 'Forest', 'Forest'],
    ]);
    g.expect.pending('priority', 0);
    g.expect.noObject('Zombie', { zone: 'battlefield' });
  });
});
