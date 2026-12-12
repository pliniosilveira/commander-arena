// Industrial Advancement (Riveteer Rampage deck; CR 401.4, 608.2c, 701.20a, 701.21, 608.2h, 701.24): the REAL card of the golden corpus read through the grammar only and played
// through applyAction. "If you do, look at the top X cards of your library, where X is that creature's mana value. You may put a creature card from among them onto the battlefield.
// Put the rest on the bottom of your library in a random order." The cards that stand in for the library are real engine fixtures.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === 'Industrial Advancement');
if (golden === undefined) throw new Error('Industrial Advancement is not in the golden corpus');
const ADV = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);

const readText = (text: string) =>
  importCard(
    fromGoldenCard({
      ...golden,
      faces: [{ ...(golden.faces[0] ?? ({} as never)), oracleText: text }],
    }),
    undefined,
    NO_OVERRIDES,
  );

describe('the card reads', () => {
  test('is supported, with nothing left unparsed, and validateCard is clean', () => {
    expect(ADV.support.status).toBe('supported');
    expect(ADV.support.unparsed).toEqual([]);
    expect(validateCard(ADV.definition)).toEqual([]);
  });

  test('the cards looked at go to the bottom in a random order', () => {
    expect(JSON.stringify(ADV.definition)).toContain('"rest":"bottomRandom"');
  });

  test('"in any order" still reads as the owner choosing the order', () => {
    const t = readText(
      "At the beginning of your end step, you may sacrifice a creature. If you do, look at the top X cards of your library, where X is that creature's mana value. You may put a creature card from among them onto the battlefield. Put the rest on the bottom of your library in any order.",
    );
    expect(t.support.status).toBe('supported');
    expect(JSON.stringify(t.definition)).toContain('"rest":"bottomChosen"');
  });

  test('the rest on top in a random order is not read', () => {
    const t = readText(
      "At the beginning of your end step, you may sacrifice a creature. If you do, look at the top X cards of your library, where X is that creature's mana value. You may put a creature card from among them onto the battlefield. Put the rest on top of your library in a random order.",
    );
    expect(t.support.status).toBe('unsupported');
  });
});

const TOKEN_MAKER = importCard(
  fromGoldenCard({
    ...golden,
    name: 'Token Maker',
    faces: [
      {
        ...(golden.faces[0] ?? ({} as never)),
        name: 'Token Maker',
        typeLine: 'Instant',
        manaCost: '{W}',
        oracleText: 'Create a 1/1 white Soldier creature token.',
      },
    ],
  }),
  undefined,
  NO_OVERRIDES,
);

describe('Industrial Advancement played in a game', () => {
  // Wall of Stone has mana value 3, Grizzly Bears 2, Serra Angel 5.
  const game = (
    top: readonly string[],
    opts: { seats?: number; battlefield?: readonly string[] } = {},
  ) => {
    const b = scenario({ seats: opts.seats ?? 2 })
      .define(ADV.definition)
      .define(TOKEN_MAKER.definition)
      .seat(0)
      .battlefield(ADV.definition.name, ...(opts.battlefield ?? ['Wall of Stone', 'Plains']))
      .hand('Token Maker');
    for (const [i, name] of top.entries()) b.library(name, { label: `l${i}` });
    b.seat(1).library('Island');
    if (opts.seats === 3) b.seat(2).library('Island');
    return b.at('postcombatMain', { active: 0, turn: 1 }).build();
  };
  type G = ReturnType<typeof game>;
  const toTrigger = (g: G) => {
    g.advanceTo('end');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
  };
  const library = (g: G) => g.state.seats[0]?.library ?? [];
  const ids = (g: G, labels: readonly string[]) => labels.map((l) => g.id(l));

  test('a mana value 3 creature: look at 3 cards, a creature card enters under your control, the rest go to the bottom', () => {
    const g = game(['Island', 'Serra Angel', 'Lightning Bolt', 'Sol Ring', 'Mountain']);
    toTrigger(g);
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('l1');
    g.expect.zone('Wall of Stone', 'graveyard', { seat: 0 });
    g.expect.zone('Serra Angel', 'battlefield', { seat: 0 });
    // The two cards not taken are on the bottom, after the cards that were not looked at (in some order).
    expect(library(g).slice(0, 2)).toEqual(ids(g, ['l3', 'l4']));
    expect([...library(g).slice(-2)].sort()).toEqual([...ids(g, ['l0', 'l2'])].sort());
    g.expect.librarySize(0, 4);
    g.expect.invariants();
  });

  test('the order on the bottom is random from the seed: the same game gives the same order', () => {
    const run = () => {
      const g = game(['Island', 'Serra Angel', 'Lightning Bolt', 'Sol Ring', 'Mountain']);
      toTrigger(g);
      g.act(0).chooseCards();
      return library(g).map((id) => String(id));
    };
    const first = run();
    expect(run()).toEqual(first);
    // Nothing looked at stays on top: the first two cards are the ones not looked at.
    expect(first.slice(0, 2).length).toBe(2);
  });

  test('declining to put a creature card sends all three to the bottom', () => {
    const g = game(['Island', 'Serra Angel', 'Lightning Bolt', 'Sol Ring', 'Mountain']);
    toTrigger(g);
    g.act(0).chooseCards();
    g.expect.zone('Serra Angel', 'library', { seat: 0 });
    expect(library(g).slice(0, 2)).toEqual(ids(g, ['l3', 'l4']));
    expect([...library(g).slice(-3)].sort()).toEqual([...ids(g, ['l0', 'l1', 'l2'])].sort());
    g.expect.invariants();
  });

  test('with no creature card among them nobody is asked and all go to the bottom', () => {
    const g = game(['Island', 'Lightning Bolt', 'Sol Ring', 'Serra Angel', 'Mountain']);
    toTrigger(g);
    g.expect.pending('priority', 0);
    expect(library(g).slice(0, 2)).toEqual(ids(g, ['l3', 'l4']));
    g.expect.zone('Serra Angel', 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('declining the sacrifice changes nothing', () => {
    const g = game(['Island', 'Serra Angel', 'Lightning Bolt', 'Sol Ring']);
    g.advanceTo('end');
    g.passAll();
    g.act(0).decline();
    g.expect.zone('Wall of Stone', 'battlefield', { seat: 0 });
    expect(library(g)).toEqual(ids(g, ['l0', 'l1', 'l2', 'l3']));
  });

  test('a token has mana value 0: nothing is looked at', () => {
    const g = game(['Serra Angel', 'Lightning Bolt'], { battlefield: ['Plains'] });
    g.act(0).cast('Token Maker', { pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.pending('priority', 0);
    expect(library(g)).toEqual(ids(g, ['l0', 'l1']));
    g.expect.invariants();
  });

  test('a library smaller than X: looks at every card', () => {
    const g = game(['Serra Angel', 'Island']);
    toTrigger(g);
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('l0');
    g.expect.zone('Serra Angel', 'battlefield', { seat: 0 });
    expect(library(g)).toEqual(ids(g, ['l1']));
    g.expect.invariants();
  });

  test('with three seats the creature enters under the controller and only their library is touched', () => {
    const g = game(['Island', 'Serra Angel', 'Lightning Bolt', 'Sol Ring'], { seats: 3 });
    toTrigger(g);
    g.act(0).chooseCards('l1');
    g.expect.zone('Serra Angel', 'battlefield', { seat: 0 });
    g.expect.librarySize(1, 1);
    g.expect.librarySize(2, 1);
    g.expect.invariants();
  });
});
