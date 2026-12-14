// The Undead Unleashed deck, group 10: the REAL card of the owner's golden corpus (real Oracle text, `fixtures/corpus/golden.jsonl`) read through the grammar only, defined in an engine
// scenario and played through applyAction: Ghouls' Night Out ("For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control.
// They're black Zombies in addition to their other colors and types and they gain decayed."), with two and with three seats. The creature cards are real engine fixtures.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === "Ghouls' Night Out");
if (golden === undefined) throw new Error("Ghouls' Night Out is not in the golden corpus");
const GHOULS = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const NAME = GHOULS.definition.name;

describe("Ghouls' Night Out read", () => {
  test('supported, nothing left unparsed, validateCard is clean', () => {
    expect(GHOULS.support.status).toBe('supported');
    expect(GHOULS.support.unparsed).toEqual([]);
    expect(GHOULS.support.reasons).toEqual([]);
    expect(validateCard(GHOULS.definition)).toEqual([]);
  });
});

/** Seat 0 holds the card and {3}{B}{B}; each graveyard is the cards given, labelled by seat. */
function cast(graveyards: readonly (readonly string[])[]): ScenarioGame {
  let b = scenario({ seats: graveyards.length as 2 | 3 })
    .define(GHOULS.definition)
    .seat(0)
    .hand(NAME)
    .pool('BBBBB');
  const labels = ['ab', 'cd', 'ef'];
  graveyards.forEach((graveyard, seat) => {
    if (seat > 0) b = b.seat(seat as 1 | 2);
    for (const [i, name] of graveyard.entries()) {
      b = b.graveyard(name, { label: labels[seat]?.[i] ?? `x${seat}${i}` });
    }
    b = b.library('Swamp').library('Swamp');
  });
  const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
  g.act(0).cast(NAME, { pay: true });
  g.passAll();
  return g;
}

const controlled = (g: ScenarioGame, seat: number): string[] =>
  g.state.battlefield.flatMap((id) => {
    const obj = g.state.objects[id];
    const card = obj?.card == null ? undefined : g.state.cards[obj.card];
    const name = card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
    return obj !== undefined && obj.controller === seat ? [name] : [];
  });

describe("Ghouls' Night Out played in a game", () => {
  test('two seats: one creature card from each graveyard, black Zombies with decayed under the caster', () => {
    const g = cast([
      ['Grizzly Bears', 'Serra Angel'],
      ['Llanowar Elves', 'Giant Spider'],
    ]);
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('b');
    g.act(0).chooseCards('d');
    expect(controlled(g, 0).sort()).toEqual(['Giant Spider', 'Serra Angel']);
    g.expect.derived({ name: 'Giant Spider', zone: 'battlefield' } as never, {
      subtypes: ['Spider', 'Zombie'],
      colors: ['B', 'G'],
      keywords: ['decayed', 'reach'],
    });
    g.expect.derived({ name: 'Serra Angel', zone: 'battlefield' } as never, {
      colors: ['B', 'W'],
      keywords: ['decayed', 'flying', 'vigilance'],
    });
    g.expect.invariants();
  });

  test('three seats: a card of each of three graveyards, in turn order from the caster', () => {
    const g = cast([
      ['Grizzly Bears', 'Serra Angel'],
      ['Llanowar Elves', 'Giant Spider'],
      ['Grizzly Bears', 'Llanowar Elves'],
    ]);
    g.act(0).chooseCards('a');
    g.act(0).chooseCards('c');
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('f');
    expect(controlled(g, 0).sort()).toEqual(['Grizzly Bears', 'Llanowar Elves', 'Llanowar Elves']);
    expect(controlled(g, 1)).toEqual([]);
    expect(controlled(g, 2)).toEqual([]);
    g.expect.invariants();
  });

  test('an empty-handed graveyard is skipped and a single creature card is taken without a question', () => {
    const g = cast([['Grizzly Bears', 'Serra Angel'], ['Island'], ['Giant Spider']]);
    g.act(0).chooseCards('a');
    expect(controlled(g, 0).sort()).toEqual(['Giant Spider', 'Grizzly Bears']);
    g.expect.pending('priority', 0);
  });
});
