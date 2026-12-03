// Elven Empire (Kaldheim Commander), group A: Bounty of Skemfar, Sylvan Messenger and Roots of Wisdom. The REAL Oracle text of each card (the corpus's golden.jsonl) goes through the grammar
// as a card with no override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. Pins: CR
// 701.20a (reveal: every card is shown, the ones not taken stay in the library until they move), 608.2c and 608.2d (an instruction that depends on what an earlier one did, choices),
// 401.4 (cards put on the bottom of a library together: random order, or the order their owner chooses), 110.2a and 701.17a (mill). The rulings of Scryfall for these cards are in the
// pull request description (unverified here). The cards that stand in for the library are real engine fixtures plus a SYNTHETIC Elf.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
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

const bounty = real('Bounty of Skemfar');
const messenger = real('Sylvan Messenger');
const roots = real('Roots of Wisdom');

/** A SYNTHETIC Elf: the one creature type no fixture card of the engine has. */
const elf = importCard(
  syntheticCard({
    name: 'SYNTHETIC Elf',
    typeLine: 'Creature — Elf',
    manaCost: '{G}',
    power: '1',
    toughness: '1',
    colors: ['G'],
  }),
  undefined,
  NO_OVERRIDES,
).definition;
/** A SYNTHETIC Elf that is also a land, to show one card cannot be taken twice. */
const elfLand = importCard(
  syntheticCard({
    name: 'SYNTHETIC Elf Land',
    typeLine: 'Land Creature — Elf',
    power: '1',
    toughness: '1',
  }),
  undefined,
  NO_OVERRIDES,
).definition;

const FILL = Array.from({ length: 12 }, () => 'Plains');

describe('every card is valid', () => {
  test.each([bounty, messenger, roots])('$name passes validateCard', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Bounty of Skemfar', () => {
  test('reads as one lookAtTop: up to one land onto the battlefield tapped, up to one Elf into the hand', () => {
    expect(bounty.faces[0]?.spell?.effect).toEqual({
      kind: 'lookAtTop',
      count: 6,
      revealAll: true,
      take: {
        filter: { types: ['land'] },
        max: 1,
        to: 'battlefield',
        tapped: true,
        alsoHand: { subtypes: ['Elf'] },
      },
      rest: 'bottomRandom',
    });
  });

  const board = (top: readonly string[]) => {
    const b = scenario()
      .define(bounty)
      .define(elf)
      .define(elfLand)
      .seat(0)
      .hand(bounty.name)
      .battlefield('Forest', 'Forest', 'Forest');
    for (const [i, name] of top.entries()) b.library(name, { label: `t${i}` });
    b.library(...FILL);
    return b
      .seat(1)
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };
  const cast = (g: ReturnType<typeof board>) => {
    g.act(0).cast(bounty.name, { pay: true });
    g.passAll();
  };
  const SIX = ['Grizzly Bears', 'Island', elf.name, 'Mountain', 'Giant Spider', elf.name];

  test('the land goes onto the battlefield tapped, the Elf into the hand, the rest on the bottom', () => {
    const g = board(SIX);
    cast(g);
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('t3');
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('t2');
    g.expect.zone('Mountain', 'battlefield', { seat: 0 });
    g.expect.tapped('Mountain', true);
    g.expect.zone(elf.name, 'hand', { seat: 0, count: 1 });
    // Four cards are left of the six; they are all on the bottom of the library now, in some order.
    const library = g.state.seats[0]?.library ?? [];
    expect(library).toHaveLength(12 + 6 - 2);
    expect(library.slice(-4).sort()).toEqual(['t0', 't1', 't4', 't5'].map((l) => g.id(l)).sort());
    g.expect.invariants();
  });

  test('each part is optional: the player may take neither', () => {
    const g = board(SIX);
    cast(g);
    g.act(0).chooseCards();
    g.act(0).chooseCards();
    g.expect.zone('Island', 'library', { seat: 0 });
    g.expect.handSize(0, 0);
    g.expect.librarySize(0, 12 + 6);
    g.expect.invariants();
  });

  test('the Elf is chosen from the cards the land did not take, whatever its other types', () => {
    const g = board([elfLand.name, 'Island', elf.name, 'Grizzly Bears', 'Giant Spider', 'Forest']);
    cast(g);
    g.act(0).chooseCards('t0');
    // The Elf land has left the library: only the other Elf can be offered for the hand.
    const pending = g.state.pending;
    expect(pending?.kind).toBe('chooseCards');
    if (pending?.kind !== 'chooseCards') return;
    expect(pending.legal).toEqual([g.id('t2')]);
    g.act(0).chooseCards('t2');
    g.expect.zone(elfLand.name, 'battlefield', { seat: 0 });
    g.expect.zone(elf.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('with no land among the cards only the Elf question is asked', () => {
    const g = board([
      'Grizzly Bears',
      elf.name,
      'Giant Spider',
      'Serra Angel',
      'Sol Ring',
      'Lightning Bolt',
    ]);
    cast(g);
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('t1');
    g.expect.zone(elf.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('with neither kind among the cards nobody is asked and all of them go to the bottom', () => {
    const g = board([
      'Grizzly Bears',
      'Giant Spider',
      'Serra Angel',
      'Sol Ring',
      'Lightning Bolt',
      'Serra Angel',
    ]);
    cast(g);
    g.expect.pending('priority', 0);
    g.expect.librarySize(0, 12 + 6);
    g.expect.invariants();
  });

  test('a library of fewer than six cards reveals what it has', () => {
    const g = scenario()
      .define(bounty)
      .define(elf)
      .seat(0)
      .hand(bounty.name)
      .battlefield('Forest', 'Forest', 'Forest')
      .library('Island', { label: 'a' })
      .library(elf.name, { label: 'b' })
      .seat(1)
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(bounty.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('a');
    g.act(0).chooseCards('b');
    g.expect.zone('Island', 'battlefield', { seat: 0 });
    g.expect.zone(elf.name, 'hand', { seat: 0 });
    g.expect.librarySize(0, 0);
  });
});

describe('Sylvan Messenger', () => {
  test('reads as a reveal that puts every Elf into the hand and the rest on the bottom in a chosen order', () => {
    const effect = messenger.faces[0]?.abilities?.find((a) => a.kind === 'triggered');
    expect(JSON.stringify(effect)).toContain(
      JSON.stringify({
        kind: 'lookAtTop',
        count: 4,
        revealAll: true,
        take: { filter: { subtypes: ['Elf'] }, max: 1, to: 'hand', all: true },
        rest: 'bottomChosen',
      }),
    );
  });

  const board = (top: readonly string[]) => {
    const b = scenario().define(messenger).define(elf).seat(0).hand(messenger.name);
    b.battlefield('Forest', 'Forest', 'Forest', 'Forest');
    for (const [i, name] of top.entries()) b.library(name, { label: `t${i}` });
    b.library(...FILL);
    return b
      .seat(1)
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };

  test('every Elf of the top four goes to the hand with no question, the rest to the bottom in the order chosen', () => {
    const g = board([elf.name, 'Grizzly Bears', elf.name, 'Giant Spider', 'Island']);
    g.act(0).cast(messenger.name, { pay: true });
    g.passAll();
    g.expect.pending('arrangeCards', 0);
    // The two other cards of the four: Grizzly Bears (t1) and Giant Spider (t3); the player chooses to put the Spider lower.
    g.act(0).arrange({ top: [], other: ['t3', 't1'] });
    g.expect.zone(elf.name, 'hand', { seat: 0, count: 2 });
    const library = g.state.seats[0]?.library ?? [];
    expect(library.slice(-2)).toEqual([g.id('t3'), g.id('t1')]);
    g.expect.zone('Island', 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('with no Elf among the four the whole four go to the bottom', () => {
    const g = board(['Grizzly Bears', 'Giant Spider', 'Serra Angel', 'Sol Ring', 'Island']);
    g.act(0).cast(messenger.name, { pay: true });
    g.passAll();
    g.act(0).arrange({ top: [], other: ['t0', 't1', 't2', 't3'] });
    g.expect.handSize(0, 0);
    expect(g.state.seats[0]?.library.slice(-4)).toEqual(
      ['t0', 't1', 't2', 't3'].map((l) => g.id(l)),
    );
  });
});

describe('Roots of Wisdom', () => {
  test('reads as a mill, a return that must be made that starts what "if you can\'t" reads, and the draw', () => {
    const effect = roots.faces[0]?.spell?.effect;
    expect(effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'mill' },
        {
          kind: 'moveToZone',
          objects: { kind: 'choose', startsDid: true },
          to: 'hand',
        },
        {
          kind: 'conditional',
          condition: { kind: 'not', term: { kind: 'didPrevious' } },
          effect: { kind: 'draw' },
        },
      ],
    });
  });

  const board = (opts: {
    readonly top: readonly string[];
    readonly graveyard?: readonly string[];
  }) => {
    const b = scenario()
      .define(roots)
      .define(elf)
      .seat(0)
      .hand(roots.name)
      .battlefield('Forest', 'Forest');
    for (const name of opts.graveyard ?? []) b.graveyard(name, { label: `g-${name}` });
    for (const [i, name] of opts.top.entries()) b.library(name, { label: `t${i}` });
    b.library(...FILL);
    return b
      .seat(1)
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };
  const cast = (g: ReturnType<typeof board>) => {
    g.act(0).cast(roots.name, { pay: true });
    g.passAll();
  };

  test('the player must return a land or Elf card, one just milled or one already there, and no card is drawn', () => {
    const g = board({
      top: ['Grizzly Bears', 'Forest', 'Giant Spider', 'Serra Angel'],
      graveyard: [elf.name],
    });
    cast(g);
    // The graveyard has an Elf from before and a Forest from the mill: the choice is between them.
    const pending = g.state.pending;
    expect(pending?.kind).toBe('chooseCards');
    if (pending?.kind !== 'chooseCards') return;
    expect(pending.min).toBe(1);
    expect(pending.legal).toHaveLength(2);
    g.act(0).chooseCards('t1');
    g.expect.zone('Forest', 'hand', { seat: 0, count: 1 });
    // "If you can't" is false: a card was returned, so nothing is drawn.
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('with no land or Elf card in the graveyard after the mill the player draws a card instead', () => {
    const g = board({ top: ['Grizzly Bears', 'Giant Spider', 'Serra Angel', 'Island'] });
    cast(g);
    g.expect.pending('priority', 0);
    // The mill moved three nonland, non-Elf cards; nothing could be returned, so one card (the Island) was drawn.
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('the mill does not count as the thing done: with nothing to return the draw still happens when the mill moved cards', () => {
    const g = board({
      top: ['Grizzly Bears', 'Giant Spider', 'Serra Angel', 'Island'],
      graveyard: ['Lightning Bolt'],
    });
    cast(g);
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
  });

  test('a card milled that is a land is returned, and the draw is not made', () => {
    const g = board({ top: ['Island', 'Grizzly Bears', 'Giant Spider', 'Serra Angel'] });
    cast(g);
    // Only one card can be returned (the Island): the engine chooses.
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.expect.handSize(0, 1);
    // The fourth card was not milled and not drawn.
    g.expect.zone('Serra Angel', 'library', { seat: 0 });
    g.expect.zone('Giant Spider', 'graveyard', { seat: 0 });
  });

  test('the spell does not target', () => {
    expect(JSON.stringify(roots.faces[0]?.spell)).not.toContain('"target"');
  });
});
