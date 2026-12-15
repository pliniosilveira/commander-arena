// Arcane Artisan: the REAL Oracle text (the corpus's golden.jsonl, taken from issue 192) goes through the grammar as a card with no override, is defined in an engine scenario and is
// played through applyAction, so the nodes the parser writes for the real text are what the engine runs. The lines after it are SYNTHETIC near misses the grammar must leave unread.
// Pins: CR 701.13 and 402.1 (the player named chooses a card of their own hand and exiles it), CR 101.4 (three seats), CR 608.2c and 400.7j ("that card"), CR 707.2 and 111.2 (the token
// copy is made, owned and controlled by that player), CR 607.2a and 400.7 (the tokens the permanent created are remembered by it), CR 603.7 (the delayed exile at the next end step).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { read } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const ARTISAN_CARD = real('Arcane Artisan');
const ARTISAN = ARTISAN_CARD.name;
const BEARS = 'Grizzly Bears';
const DIVINATION = 'Divination';
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 12 }, () => 'Island');

function game(options: { seats?: 2 | 3; targetHand?: readonly string[] } = {}): ScenarioGame {
  const seats = options.seats ?? 2;
  const b = scenario({ seats }).define(ARTISAN_CARD);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  b.seat(0)
    .hand(BOLT)
    .battlefield(ARTISAN)
    .battlefield('Island', { count: 3 })
    .battlefield('Mountain');
  b.seat(1).hand(...(options.targetHand ?? []));
  return b.seat(0).at('precombatMain', { active: 0, turn: 3 }).build();
}

const inZone = (g: ScenarioGame, zone: string, seat: number) =>
  Object.values(g.state.objects).filter((o) => o.zone === zone && o.owner === seat);
const copies = (g: ScenarioGame, seat: number) =>
  inZone(g, 'battlefield', seat).filter((o) => o.token?.characteristics.name === BEARS);

describe('the card is supported', () => {
  test('both abilities are read and the card is valid', () => {
    expect(validateCard(ARTISAN_CARD)).toEqual([]);
    expect(ARTISAN_CARD.faces[0]?.abilities.map((a) => a.kind)).toEqual(['activated', 'triggered']);
  });
});

describe('{2}{U}, {T}: Target player draws a card, then exiles a card from their hand. ...', () => {
  test('the player named chooses; a creature card they exile gives them a token copy', () => {
    const g = game({ targetHand: [BEARS] });
    g.act(0).activate(ARTISAN, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('chooseCards');
    expect(g.state.pending?.seat).toBe(1);
    g.act(1).chooseCards(String(g.find({ name: BEARS, zone: 'hand', seat: 1 })[0]?.id));
    expect(g.find({ name: BEARS, zone: 'exile', seat: 1 })).toHaveLength(1);
    expect(copies(g, 1)).toHaveLength(1);
    expect(copies(g, 0)).toHaveLength(0);
    g.expect.invariants();
  });

  test('a card that is not a creature card is exiled and no token is made', () => {
    const g = game({ targetHand: [DIVINATION] });
    g.act(0).activate(ARTISAN, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(1).chooseCards(String(g.find({ name: DIVINATION, zone: 'hand', seat: 1 })[0]?.id));
    expect(g.find({ name: DIVINATION, zone: 'exile', seat: 1 })).toHaveLength(1);
    expect(inZone(g, 'battlefield', 1)).toHaveLength(0);
    g.expect.invariants();
  });

  test('with three seats the player named is the one who chooses', () => {
    const g = game({ seats: 3, targetHand: [BEARS] });
    g.act(0).activate(ARTISAN, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    // seat 2 held nothing: the card it drew is its whole hand, exiled without a question; seat 1 is untouched
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    expect(inZone(g, 'exile', 2)).toHaveLength(1);
    expect(inZone(g, 'hand', 1)).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('When ~ leaves the battlefield, exile all tokens created with it at the beginning of the next end step.', () => {
  test('its token is exiled at the next end step after it left', () => {
    const g = game({ targetHand: [BEARS] });
    g.act(0).activate(ARTISAN, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(1).chooseCards(String(g.find({ name: BEARS, zone: 'hand', seat: 1 })[0]?.id));
    g.act(0).cast(BOLT, { targets: [ARTISAN], pay: true });
    g.passAll();
    expect(copies(g, 1)).toHaveLength(1);
    g.advanceTo('end');
    g.passAll();
    expect(copies(g, 1)).toHaveLength(0);
    g.expect.invariants();
  });

  test('a token made after it left (its ability was still on the stack) is exiled too', () => {
    const g = game({ targetHand: [BEARS] });
    g.act(0).activate(ARTISAN, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(BOLT, { targets: [ARTISAN], pay: true });
    g.passAll();
    g.act(1).chooseCards(String(g.find({ name: BEARS, zone: 'hand', seat: 1 })[0]?.id));
    expect(copies(g, 1)).toHaveLength(1);
    g.advanceTo('end');
    g.passAll();
    expect(copies(g, 1)).toHaveLength(0);
    g.expect.invariants();
  });
});

describe('near misses stay unread, never half read (SYNTHETIC)', () => {
  const lead = '{2}{U}, {T}: Target player draws a card, then';
  test.each([
    `${lead} exiles two cards from their hand.`,
    `${lead} exiles a card from their graveyard. If a creature card is exiled this way, that player creates a token that's a copy of that card.`,
    // the token copy of a card no instruction before it exiled
    "{2}{U}, {T}: Target player draws a card. That player creates a token that's a copy of that card.",
  ])('%s', (text) => {
    const parsed = read(text, 'creature');
    expect(parsed.abilities).toEqual([]);
    expect(parsed.unparsed).toHaveLength(1);
  });

  test('the delayed exile of the tokens made "with it" waits for the next end step of any turn only', () => {
    const parsed = read(
      'When ~ leaves the battlefield, exile all tokens created with it at the beginning of your next end step.',
      'creature',
    );
    expect(parsed.abilities).toEqual([]);
    expect(parsed.unparsed).toHaveLength(1);
  });

  test('a reader of the tokens with no ability that makes them is refused with the line', () => {
    const parsed = read(
      'When ~ leaves the battlefield, exile all tokens created with it at the beginning of the next end step.',
      'creature',
    );
    expect(parsed.abilities).toEqual([]);
    expect(parsed.unparsed).toHaveLength(1);
  });
});
