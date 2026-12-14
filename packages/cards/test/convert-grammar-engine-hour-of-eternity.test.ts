// The Undead Unleashed deck, group 6: the REAL Oracle text of Hour of Eternity (the corpus's golden.jsonl, taken from the issue) goes through the grammar as a card with no override,
// is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. Pins: CR 107.3a and 601.2b (X is
// announced before the targets), CR 601.2c (X targets, all in your own graveyard), CR 608.2b (a target that is gone is skipped), CR 608.2c ("for each card exiled this way" is each card
// the exile moved, no more), CR 707.9b and 707.9d (the token copies the card, except it is a 4/4 black Zombie), CR 111.4 (a token), CR 400.7 (the card in exile is a new object, so the
// token is a copy of the card, not of what it was on the battlefield). The creature cards of the graveyard are real fixtures, except the one with an enters trigger (SYNTHETIC).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function goldenCard(name: string) {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return card;
}

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const imported = importCard(fromGoldenCard(goldenCard(name)), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

/** A card of the golden corpus with its text replaced, imported through the grammar. */
function withText(name: string, text: string) {
  const card = goldenCard(name);
  const [face] = card.faces;
  if (face === undefined) throw new Error(`${name} has no face`);
  return importCard(
    fromGoldenCard({ ...card, faces: [{ ...face, oracleText: text }] }),
    undefined,
    NO_OVERRIDES,
  );
}

const hour = real('Hour of Eternity');
const HOUR = hour.name;
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const ELVES = 'Llanowar Elves';
const BOLT = 'Lightning Bolt';
const PRIEST = 'SYNTHETIC Healing Priest';
const priest = parsed(
  PRIEST,
  'Creature — Human Cleric',
  'When this creature enters, you gain 2 life.',
  {
    manaCost: '{1}{W}',
    power: '1',
    toughness: '1',
  },
);

/** A card of seat 0's graveyard, and the permanent of seat 0's battlefield with that name (a token copy). */
const gy = (name: string) => ({ name, zone: 'graveyard' as const, seat: 0 });
const bf = (name: string) => ({ name, zone: 'battlefield' as const, seat: 0 });

/** Seat 0 holds Hour of Eternity with `islands` Islands, and `graveyard` in its graveyard; the other seats have a graveyard of their own. */
function start(graveyard: readonly string[], islands = 9, seats = 2) {
  let b = scenario({ seats })
    .define(hour)
    .define(priest)
    .seat(0)
    .hand(HOUR)
    .battlefield('Island', { count: islands })
    .graveyard(...graveyard)
    .seat(1)
    .graveyard(SPIDER, BEARS);
  if (seats > 2) b = b.seat(2).graveyard(ELVES);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Hour of Eternity: the card', () => {
  test('is valid and its AST is the engine shape: X targets, an exile, one copy for each card moved', () => {
    expect(validateCard(hour)).toEqual([]);
    const spell = hour.faces[0]?.spell;
    expect(spell?.x).toBe(true);
    expect(spell?.targets).toEqual([
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'graveyard', types: ['creature'], controller: 'you' },
        },
        countX: true,
      },
    ]);
    expect(spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'exile', objects: { kind: 'target', id: 't1' } },
        {
          kind: 'forEachObject',
          objects: { kind: 'moved' },
          effect: {
            kind: 'createToken',
            token: {
              kind: 'copyOf',
              object: { kind: 'moved' },
              setPt: { power: 4, toughness: 4 },
              setColors: ['B'],
              setCreatureTypes: ['Zombie'],
            },
            count: 1,
          },
        },
      ],
    });
  });
});

describe.each([2, 3])('Hour of Eternity, run as written (%i seats)', (seats) => {
  test('X = 2: two creature cards are exiled and each has a 4/4 black Zombie token copy', () => {
    const g = start([BEARS, SPIDER, ELVES], 9, seats);
    g.act(0).cast(HOUR);
    g.expect.pending('chooseX', 0);
    g.act(0).chooseX(2);
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets(gy(BEARS), gy(SPIDER));
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone(SPIDER, 'exile', { seat: 0 });
    g.expect.zone(ELVES, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(ELVES, 'battlefield', { seat: 0, count: 0 });
    g.expect.pt(bf(BEARS), 4, 4);
    g.expect.pt(bf(SPIDER), 4, 4);
    g.expect.derived(bf(BEARS), { types: ['creature'], subtypes: ['Zombie'], colors: ['B'] });
    g.expect.derived(bf(SPIDER), {
      types: ['creature'],
      subtypes: ['Zombie'],
      colors: ['B'],
      keywords: ['reach'],
    });
    g.expect.zone(HOUR, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test("the tokens are the caster's, and no other graveyard is touched (the targets are in your graveyard only)", () => {
    const g = start([BEARS], 9, seats);
    g.act(0).cast(HOUR);
    g.act(0).chooseX(1);
    g.act(0).chooseTargets(gy(BEARS));
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1, count: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 1 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 1, count: 1 });
    if (seats > 2) g.expect.zone(ELVES, 'graveyard', { seat: 2, count: 1 });
    g.expect.invariants();
  });

  test('X = 0 exiles nothing and makes nothing', () => {
    const g = start([BEARS], 9, seats);
    g.act(0).cast(HOUR);
    g.act(0).chooseX(0);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 0 });
    g.expect.zone(HOUR, 'graveyard', { seat: 0 });
  });

  test('X is at most the creature cards in your graveyard, and a card that is not a creature is no target', () => {
    const g = start([BEARS, BOLT], 9, seats);
    g.act(0).cast(HOUR);
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', min: 0, max: 1 });
  });

  test('the token is a copy of the card: its enters trigger fires (CR 707.9b, 603.6a)', () => {
    const g = start([PRIEST], 9, seats);
    g.act(0).cast(HOUR);
    g.act(0).chooseX(1);
    g.act(0).chooseTargets(gy(PRIEST));
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(PRIEST, 'battlefield', { seat: 0, count: 1 });
    g.expect.pt(bf(PRIEST), 4, 4);
    g.expect.life(0, 42);
    g.expect.invariants();
  });
});

/** The real card with its text and mana cost replaced, imported through the grammar. */
function withTextAndCost(text: string, manaCost: string) {
  const card = goldenCard('Hour of Eternity');
  const [face] = card.faces;
  if (face === undefined) throw new Error('Hour of Eternity has no face');
  return importCard(
    fromGoldenCard({ ...card, faces: [{ ...face, oracleText: text, manaCost }] }),
    undefined,
    NO_OVERRIDES,
  );
}

const COPY =
  "For each card exiled this way, create a token that's a copy of that card, except it's a 4/4 black Zombie.";

describe('texts that are not Hour of Eternity are dropped, never half run (SYNTHETIC)', () => {
  test('the X of the targets needs a cost that announces it (CR 107.3a)', () => {
    const imported = withTextAndCost(
      `Exile X target creature cards from your graveyard. ${COPY}`,
      '{U}{U}{U}',
    );
    expect(imported.support.status).not.toBe('supported');
  });

  test.each([
    `Exile X target creature cards from a graveyard. ${COPY}`,
    `Exile X target creature cards from an opponent's graveyard. ${COPY}`,
    `Exile X target creature cards from your graveyard until end of turn. ${COPY}`,
    `Exile up to X target creature cards from a graveyard. ${COPY}`,
    `Exile X target creature cards from your graveyard. For each card exiled this way, create a token that's a copy of that card, except it's a 4/4 black Zombie with flying and menace and a lot more.`,
  ])('%s', (text) => {
    const imported = withText('Hour of Eternity', text);
    expect(imported.support.status).not.toBe('supported');
  });
});
