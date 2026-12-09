// Molecule Man (Doom Prevails deck): "Nonland cards in your hand have miracle {0}.", the real card read by the grammar alone and played through the engine, in two, three and four seat games.
// Pins: CR 702.94a (Miracle: reveal the first card drawn in a turn, then cast it for the miracle cost as the linked trigger resolves; 603.11), 613.1f and 604.3 (a static ability of a permanent
// gives an ability to cards in a hand), 118.9 (an alternative cost, here {0}), 107.3a (no {X} in the cost: X is 0), 608.2g (cast while resolving: no timing), 113.7a (the trigger exists
// independently of what gave the ability), 109.5 ("your hand" is the controller's), 121.1 (a card drawn).
// The card text is copied from the deck's issue (Scryfall Oracle text), so the test does not depend on the golden corpus.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const imported = importCard(
  fromGoldenCard({
    oracleId: null,
    name: 'Molecule Man',
    layout: 'normal',
    colorIdentity: [],
    edhrecRank: null,
    faces: [
      {
        name: 'Molecule Man',
        manaCost: '{6}',
        typeLine: 'Legendary Creature — Human Villain',
        oracleText:
          "Nonland cards in your hand have miracle {0}. (You may cast a card for its miracle cost when you draw it if it's the first card you drew this turn.)",
        power: '5',
        toughness: '5',
        loyalty: null,
        defense: null,
        colors: [],
      },
    ],
    source: 'deck-support workflow (Scryfall API), issue #83',
  } as unknown as GoldenCard),
  undefined,
  NO_OVERRIDES,
);
const MAN = imported.definition.name;
const BEARS = 'Grizzly Bears';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

test('the real card is supported: nothing is left unread', () => {
  expect(imported.support.status, JSON.stringify(imported.support)).toBe('supported');
  expect(imported.support.unparsed).toEqual([]);
});

test('the ability gives the nonland cards of the hand a miracle cost of {0}', () => {
  const ability = imported.definition.faces[0]?.abilities.find(
    (a) => a.kind === 'static' && a.static.kind === 'grantKeywordFromManaCost',
  );
  expect(ability).toMatchObject({
    kind: 'static',
    static: {
      kind: 'grantKeywordFromManaCost',
      what: { notTypes: ['land'] },
      grant: { kind: 'miracle', reduce: 0, cost: ['0'] },
    },
  });
});

function drawStep(seats: 2 | 3 | 4, top: string): ScenarioGame {
  let b = scenario({ seats })
    .define(imported.definition)
    .seat(0)
    .battlefield(MAN)
    .library(top)
    .library(...FILLER);
  for (let s = 1; s < seats; s++) b = b.seat(s as 1 | 2 | 3).library(...FILLER);
  const g = b.at('upkeep', { active: 0, turn: seats + 1 }).build();
  g.passAll();
  return g;
}

const purpose = (g: ScenarioGame) =>
  g.state.pending?.kind === 'confirmOptional' ? g.state.pending.purpose : g.state.pending?.kind;

describe.each([2, 3, 4] as const)('played through the engine with %i seats', (seats) => {
  test('the first card drawn, a nonland card, is revealed and cast for {0}, with no mana at all', () => {
    const g = drawStep(seats, BEARS);
    g.expect.pending('confirmOptional', 0);
    const d = g.state.pending;
    if (d?.kind !== 'confirmOptional') throw new Error('no question');
    expect(d.purpose).toBe('miracleReveal');
    expect(d.cost).toEqual([{ kind: 'mana', symbols: ['0'] }]);
    g.act(0).accept();
    g.expect.stack([`${BEARS} (ability)`]);
    g.passAll();
    expect(purpose(g)).toBe('miracle');
    g.act(0).accept();
    g.expect.stack([BEARS]);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('a land has no miracle: the draw asks nothing', () => {
    const g = drawStep(seats, 'Forest');
    g.expect.pending('priority', 0);
    g.expect.zone('Forest', 'hand', { seat: 0 });
  });

  test("the permanent of an opponent gives nothing: 'your hand' is its controller's (CR 109.5)", () => {
    let b = scenario({ seats })
      .seat(0)
      .library(BEARS)
      .library(...FILLER);
    b = b
      .seat(1)
      .define(imported.definition)
      .battlefield(MAN)
      .library(...FILLER);
    for (let s = 2; s < seats; s++) b = b.seat(s as 2 | 3).library(...FILLER);
    const g = b.at('upkeep', { active: 0, turn: seats + 1 }).build();
    g.passAll();
    g.expect.pending('priority', 0);
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });
});

test('declining the reveal leaves the card in the hand', () => {
  const g = drawStep(2, BEARS);
  g.act(0).decline();
  g.expect.pending('priority', 0);
  g.expect.zone(BEARS, 'hand', { seat: 0 });
  g.expect.noEvent({ kind: 'miracleRevealed' });
});

test('only the first card drawn in the turn can be revealed', () => {
  const g = scenario()
    .define(imported.definition)
    .seat(0)
    .hand('Divination')
    .battlefield(MAN)
    .battlefield('Island', { count: 3 })
    .library(BEARS)
    .library(BEARS)
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast('Divination', { pay: true });
  g.passAll();
  // Divination draws two cards: the first one is the miracle's, the second is drawn with no question.
  expect(purpose(g)).toBe('miracleReveal');
  g.act(0).accept();
  expect(purpose(g)).not.toBe('miracleReveal');
});

test('a card with {X} in its mana cost is cast for {0}: no X is announced and it is 0 (CR 107.3a)', () => {
  const blast = importCard(
    fromGoldenCard({
      oracleId: null,
      name: 'SYNTHETIC Blast',
      layout: 'normal',
      colorIdentity: ['R'],
      edhrecRank: null,
      faces: [
        {
          name: 'SYNTHETIC Blast',
          manaCost: '{X}{R}',
          typeLine: 'Sorcery',
          oracleText: 'SYNTHETIC Blast deals X damage to each opponent.',
          power: null,
          toughness: null,
          loyalty: null,
          defense: null,
          colors: ['R'],
        },
      ],
      source: 'SYNTHETIC test card',
    } as unknown as GoldenCard),
    undefined,
    NO_OVERRIDES,
  );
  expect(blast.support.status, JSON.stringify(blast.support)).toBe('supported');
  const g = scenario()
    .define(imported.definition)
    .define(blast.definition)
    .seat(0)
    .battlefield(MAN)
    .library('SYNTHETIC Blast')
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .at('upkeep', { active: 0, turn: 3 })
    .build();
  g.passAll();
  g.act(0).accept();
  g.passAll();
  expect(purpose(g)).toBe('miracle');
  g.act(0).accept();
  g.expect.stack(['SYNTHETIC Blast']);
  g.passAll();
  g.expect.zone('SYNTHETIC Blast', 'graveyard', { seat: 0 });
  expect(g.state.seats[1]?.life).toBe(40);
});
