// Boneyard Parley (issue 203, CR 700.3, 700.3c, 608.2d, 110.2a): the REAL card of the owner's golden corpus (real Oracle text, `fixtures/corpus/golden.jsonl`) read through the grammar
// only, defined in an engine scenario and played through applyAction. Nothing here is written from a masked or invented wording.
import { readFileSync } from 'node:fs';
import { getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { splitSentences } from '../src/convert/parser';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === 'Boneyard Parley');
if (golden === undefined) throw new Error('Boneyard Parley is not in the golden corpus');
const PARLEY = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const NAME = PARLEY.definition.name;
const TEXT =
  "Exile up to five target creature cards from graveyards. An opponent separates those cards into two piles. Put all cards from the pile of your choice onto the battlefield under your control and the rest into their owners' graveyards.";
const PILES_TEXT = TEXT.slice(TEXT.indexOf('An opponent'));

describe('the card reads', () => {
  test('as supported, with nothing left unparsed, and validateCard is clean', () => {
    expect(golden.faces[0]?.oracleText).toBe(TEXT);
    expect(PARLEY.support.status).toBe('supported');
    expect(PARLEY.support.unparsed).toEqual([]);
    expect(validateCard(PARLEY.definition)).toEqual([]);
  });

  test('as an exile of up to five creature cards of graveyards, then the cards exiled separated into piles', () => {
    expect(PARLEY.definition.faces[0]?.spell).toEqual({
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'graveyard', types: ['creature'] } },
          min: 0,
          max: 5,
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exile', objects: { kind: 'target', id: 't1' } },
          { kind: 'separateMovedPiles', objects: { kind: 'moved' } },
        ],
      },
    });
  });

  test('the two sentences of the piles are kept together by the sentence splitter, the first stays apart', () => {
    const first = TEXT.indexOf('An opponent');
    expect(splitSentences(TEXT, 0, TEXT.length)).toEqual([
      { start: 0, end: first - 1 },
      { start: first, end: TEXT.length },
    ]);
  });
});

describe('a different wording is not read (a card is supported or unsupported, never partly)', () => {
  const read = (text: string) =>
    importCard(
      fromGoldenCard({
        ...golden,
        faces: [{ ...(golden.faces[0] ?? ({} as never)), oracleText: text }],
      }),
      undefined,
      NO_OVERRIDES,
    );

  test('the same piles without an exile before them are not read', () => {
    expect(read(PILES_TEXT).support.status).toBe('unsupported');
    expect(read(`Draw a card. ${PILES_TEXT}`).support.status).toBe('unsupported');
  });

  test.each([
    [
      'one sentence missing',
      'Exile up to five target creature cards from graveyards. An opponent separates those cards into two piles.',
    ],
    [
      'the rest in the graveyard of the controller',
      'Exile up to five target creature cards from graveyards. An opponent separates those cards into two piles. Put all cards from the pile of your choice onto the battlefield under your control and the rest into your graveyard.',
    ],
    [
      'the controller separates',
      'Exile up to five target creature cards from graveyards. You separate those cards into two piles. Put all cards from the pile of your choice onto the battlefield under your control and the rest into their owners\u2019 graveyards.',
    ],
    [
      'the pile enters under its owner\u2019s control',
      'Exile up to five target creature cards from graveyards. An opponent separates those cards into two piles. Put all cards from the pile of your choice onto the battlefield and the rest into their owners\u2019 graveyards.',
    ],
  ])('%s', (_name, text) => {
    expect(read(text).support.status).toBe('unsupported');
  });
});

describe('Boneyard Parley played in a game', () => {
  const game = (seats = 2) => {
    const b = scenario({ seats })
      .define(PARLEY.definition)
      .seat(0)
      .hand(NAME)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .graveyard('Grizzly Bears', 'Lightning Bolt')
      .seat(1)
      .graveyard('Giant Spider', 'Serra Angel');
    if (seats > 2) b.seat(2);
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };
  const targets = [
    { name: 'Grizzly Bears', seat: 0 },
    { name: 'Giant Spider', seat: 1 },
    { name: 'Serra Angel', seat: 1 },
  ];

  test('an opponent separates the exiled cards, the controller takes a pile onto the battlefield and the rest go to their owners', () => {
    const g = game();
    g.act(0).cast(NAME, { pay: true, targets });
    g.passAll();
    g.expect.pending('chooseCards', 1);
    // The cards of both graveyards are in exile and public while they are separated (CR 700.3c).
    expect(getView(g.state, 1).pendingCards?.map((o) => o.name)).toEqual([
      'Grizzly Bears',
      'Giant Spider',
      'Serra Angel',
    ]);
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
    g.act(1).chooseCards('Giant Spider', 'Serra Angel');
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('pile1');
    g.expect.zone('Giant Spider', 'battlefield', { count: 1 });
    g.expect.zone('Serra Angel', 'battlefield', { count: 1 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('either pile may be empty (CR 700.3d)', () => {
    const g = game();
    g.act(0).cast(NAME, { pay: true, targets });
    g.passAll();
    g.act(1).chooseCards();
    g.act(0).chooseOption('pile2');
    for (const name of ['Grizzly Bears', 'Giant Spider', 'Serra Angel']) {
      g.expect.zone(name, 'battlefield', { count: 1 });
    }
  });

  test('with three players the controller chooses which opponent separates (CR 608.2d)', () => {
    const g = game(3);
    g.act(0).cast(NAME, { pay: true, targets });
    for (
      let i = 0;
      i < 9 && g.state.pending?.kind === 'priority' && g.state.stack.length > 0;
      i++
    ) {
      const holder = g.state.turn.prioritySeat;
      if (holder === null) break;
      g.act(holder).pass();
    }
    g.expect.pending('chooseOption', 0);
    expect(g.state.pending).toMatchObject({
      purpose: 'chooseOpponent',
      options: ['seat:1', 'seat:2'],
    });
    g.act(0).chooseOption('seat:2');
    g.expect.pending('chooseCards', 2);
    g.act(2).chooseCards({ name: 'Grizzly Bears', seat: 0 });
    g.act(0).chooseOption('pile1');
    g.expect.zone('Grizzly Bears', 'battlefield', { count: 1 });
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
    g.expect.zone('Serra Angel', 'graveyard', { seat: 1 });
  });

  test('no target: the spell does nothing', () => {
    const g = game();
    g.act(0).cast(NAME, { pay: true, targets: [] });
    g.passAll();
    g.expect.pending('priority' as never);
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
  });
});
