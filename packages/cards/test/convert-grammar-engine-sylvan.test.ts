// Sylvan Library: "At the beginning of your draw step, you may draw two additional cards. If you do, choose two cards in your hand drawn this turn. For each of those cards, pay 4 life or put
// the card on top of your library." The REAL card of the golden corpus (real Oracle text), imported through the grammar only and played through applyAction.
// Pins: CR 121.1 (drawing, the cards drawn this turn), CR 400.7 (a card that changes zone is a new object), CR 608.2d (the player chooses), CR 119.4 (life can be paid only when the life
// total is at least the amount), CR 401.4 (a card put on top of a library), CR 504.1 (the draw step).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { DECLARED_NEEDS } from '../src/convert/parser/index';
import { real } from './agatha-helpers';
import { BLOCKED } from './blocked-features';
import { parsed } from './convert-grammar-helpers';
import { read, withoutFeature } from './parser-p5-helpers';

const SYLVAN = real('Sylvan Library');
const TEXT =
  'At the beginning of your draw step, you may draw two additional cards. If you do, choose two cards in your hand drawn this turn. For each of those cards, pay 4 life or put the card on top of your library.';

const card = (name: string, cost: string) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Bear', '', {
    manaCost: cost,
    power: '2',
    toughness: '2',
    colors: ['G'],
  });
const FIRST = card('First Bear', '{1}{G}');
const SECOND = card('Second Bear', '{2}{G}');
const THIRD = card('Third Bear', '{3}{G}');
const OLD = card('Old Bear', '{4}{G}');

describe('the parsed ability', () => {
  test('the card is valid', () => {
    expect(validateCard(SYLVAN)).toEqual([]);
  });

  test('a may draw of two cards, then the choice among the cards drawn this turn, then the payment for each', () => {
    expect(SYLVAN.faces[0]?.abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'draw', whose: 'you' },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'may', effect: { kind: 'draw', player: { kind: 'you' }, count: 2 } },
            {
              kind: 'conditional',
              condition: { kind: 'didPrevious' },
              effect: {
                kind: 'handCards',
                player: { kind: 'you' },
                count: 2,
                filter: { zone: 'hand', controller: 'you', drawnThisTurn: true },
              },
            },
            { kind: 'payLifeOrPutOnTop', objects: { kind: 'moved' }, life: 4 },
          ],
        },
      },
    ]);
  });
});

describe('the sentences the rules do not read', () => {
  test.each([
    ['another number of cards', TEXT.replace('choose two cards', 'choose three cards'), true],
    ['a different amount of life', TEXT.replace('pay 4 life', 'pay 2 life'), true],
  ])('%s is read', (_name, text, ok) => {
    expect(read(text, 'enchantment').unparsed.length === 0).toBe(ok);
  });

  test.each([
    ['the bottom of the library', TEXT.replace('on top of', 'on the bottom of')],
    ['mana instead of life', TEXT.replace('pay 4 life', 'pay {4}')],
    ['cards drawn last turn', TEXT.replace('drawn this turn', 'drawn last turn')],
    ['cards of the graveyard', TEXT.replace('in your hand drawn', 'in your graveyard drawn')],
    ['"it" for the card', TEXT.replace('put the card on top', 'put it on top')],
  ])('%s is not read: the whole ability is unsupported', (_name, text) => {
    const face = read(text, 'enchantment');
    expect(face.unparsed).toHaveLength(1);
    expect(face.abilities).toEqual([]);
  });
});

describe('the lines name the feature the engine lacks (D-068)', () => {
  test.each([
    ['selector:drawnThisTurn'],
    ['effect:payLifeOrPutOnTop'],
    ['effect:handCards'],
  ] as const)('without %s', (ref) => {
    const missing = withoutFeature(ref, TEXT, 'enchantment');
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain(ref);
  });

  test('a blocked line leaves the face with no ability (never half-executed)', () => {
    BLOCKED.clear();
    BLOCKED.add('effect:payLifeOrPutOnTop');
    try {
      expect(read(TEXT, 'enchantment').abilities).toEqual([]);
    } finally {
      BLOCKED.clear();
    }
  });

  test('the features the lowerings name are declared', () => {
    expect(DECLARED_NEEDS).toContain('selector:drawnThisTurn');
    expect(DECLARED_NEEDS).toContain('effect:payLifeOrPutOnTop');
  });
});

describe('played in a game', () => {
  /** Seat 0 has the real Sylvan Library and a hand of OLD; its draw step has drawn FIRST and the trigger waits to resolve. */
  function game(life = 20) {
    const g = scenario()
      .define(SYLVAN)
      .define(FIRST)
      .define(SECOND)
      .define(THIRD)
      .define(OLD)
      .seat(0)
      .life(life)
      .battlefield('Sylvan Library')
      .hand(OLD.name)
      .library(FIRST.name, SECOND.name, THIRD.name, 'Forest', 'Forest')
      .seat(1)
      .library('Plains', 'Plains')
      .at('postcombatMain', { active: 1, turn: 2 })
      .build();
    g.advanceTo('draw', { turn: 'next' });
    g.passAll();
    return g;
  }

  test('the extra cards are drawn, then two of the cards drawn this turn are chosen: the card already in hand is not among them', () => {
    const g = game();
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    expect(d.purpose).toBe('handChoice');
    expect(d.legal).toHaveLength(3);
    g.expect.handSize(0, 4);
    const old = g.find({ name: OLD.name, zone: 'hand', seat: 0 });
    expect(old).toHaveLength(1);
    expect(d.legal).not.toContain(old[0]?.id);
  });

  test('paying 4 life for one card and putting the other on top of the library', () => {
    const g = game();
    g.act(0).accept();
    g.act(0).chooseCards(SECOND.name, THIRD.name);
    g.act(0).accept();
    g.act(0).decline();
    g.expect.life(0, 16);
    g.expect.handSize(0, 3);
    g.expect.zone(SECOND.name, 'hand', { seat: 0 });
    g.expect.zone(THIRD.name, 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('not paying for either puts both on top of the library and costs nothing', () => {
    const g = game();
    g.act(0).accept();
    g.act(0).chooseCards(SECOND.name, THIRD.name);
    g.act(0).decline();
    g.act(0).decline();
    g.expect.life(0, 20);
    g.expect.handSize(0, 2);
    g.expect.zone(SECOND.name, 'library', { seat: 0 });
    g.expect.zone(THIRD.name, 'library', { seat: 0 });
  });

  test('a player with 3 life cannot pay and is not asked: both cards go back', () => {
    const g = game(3);
    g.act(0).accept();
    g.act(0).chooseCards(SECOND.name, THIRD.name);
    g.expect.pending('priority', 0);
    g.expect.life(0, 3);
    g.expect.handSize(0, 2);
  });

  test('declining the "may" draws nothing', () => {
    const g = game();
    g.act(0).decline();
    g.expect.pending('priority', 0);
    g.expect.handSize(0, 2);
    g.expect.life(0, 20);
  });
});
