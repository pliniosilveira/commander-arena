// Moon Girl and Devil Dinosaur and Katara, Bending Prodigy (voltron dinosaur deck, issue 947): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no
// override and is played through applyAction, at tables of three seats. Pins: CR 121.1 (the second card drawn each turn), CR 613.4b (layer 7b: base power and toughness set until end
// of turn), CR 611.2a (the duration), CR 613.1f (keywords gained), CR 603.4 (an intervening "if" is checked as the trigger would trigger and as it resolves), CR 701.67a and 701.67b
// (Waterbend: tap artifacts and creatures for the generic mana of the cost), CR 302.6 (summoning sickness does not matter for that tap), CR 118.3.
import { readFileSync } from 'node:fs';
import { type CardDefinition, getLegalActions, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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

const MOON = 'Moon Girl and Devil Dinosaur';
const KATARA = 'Katara, Bending Prodigy';
const BEARS = 'Grizzly Bears';
const moon = real(MOON);
const katara = real(KATARA);
const SIP = parsed('SYNTHETIC Parsed Sip', 'Sorcery', 'Draw a card.', {
  manaCost: '{U}',
  colors: ['U'],
});
const FLASH_SIP = parsed('SYNTHETIC Parsed Flash Sip', 'Instant', 'Draw a card.', {
  manaCost: '{U}',
  colors: ['U'],
});
const TRINKET = parsed('SYNTHETIC Parsed Trinket', 'Artifact', '', { manaCost: '{1}' });
const FILLER = Array.from({ length: 12 }, () => 'Island');

describe('both cards are valid and supported', () => {
  test('validateCard finds nothing', () => {
    expect(validateCard(moon)).toEqual([]);
    expect(validateCard(katara)).toEqual([]);
  });
});

describe('Moon Girl and Devil Dinosaur: the second card drawn each turn', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(moon)
      .define(SIP)
      .define(TRINKET)
      .define(FLASH_SIP)
      .seat(0)
      .library(...FILLER)
      .hand(SIP.name, SIP.name, SIP.name, TRINKET.name)
      .battlefield('Island', 'Island', 'Island', MOON)
      .seat(1)
      .library(...FILLER)
      .hand(FLASH_SIP.name)
      .battlefield('Island')
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('one card drawn changes nothing, the second makes it a 6/6 with trample until end of turn', () => {
    const g = board();
    g.expect.pt(MOON, 2, 2);
    g.act(0).cast(`${SIP.name}[0]`, { pay: true });
    g.passAll();
    g.expect.pt(MOON, 2, 2);
    g.act(0).cast(`${SIP.name}[0]`, { pay: true });
    // `passAll` resolves the spell and then the trigger of the second card it put on the stack.
    g.passAll();
    g.expect.pt(MOON, 6, 6);
    g.expect.derived(MOON, { keywords: ['trample'] });
    // A third card does not do it again, and the effect lasts to the end of the turn.
    g.act(0).cast(`${SIP.name}[0]`, { pay: true });
    g.passAll();
    g.expect.pt(MOON, 6, 6);
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt(MOON, 2, 2);
    g.expect.derived(MOON, { keywords: [] });
    g.expect.invariants();
  });

  test('a card an opponent draws is not "you draw"', () => {
    const g = board();
    g.act(0).cast(`${SIP.name}[0]`, { pay: true });
    g.passAll();
    g.act(0).pass();
    g.act(1).cast(FLASH_SIP.name, { pay: true });
    g.passAll();
    // Only the one card the controller drew: still not the second.
    g.expect.pt(MOON, 2, 2);
  });

  test('base power and toughness are set in layer 7b: counters and bonuses still apply (CR 613.4b, 613.4c)', () => {
    const g = scenario({ seats: 3 })
      .define(moon)
      .define(SIP)
      .seat(0)
      .library(...FILLER)
      .hand(SIP.name, SIP.name)
      .battlefield('Island', 'Island')
      .battlefield(MOON, { counters: { '+1/+1': 2 } })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(MOON, 4, 4);
    g.act(0).cast(`${SIP.name}[0]`, { pay: true });
    g.passAll();
    g.act(0).cast(`${SIP.name}[0]`, { pay: true });
    g.passAll();
    g.expect.pt(MOON, 8, 8);
  });

  test('an artifact entering draws a card', () => {
    const g = board();
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).cast(TRINKET.name, { pay: true });
    g.passAll();
    g.passAll();
    // The trinket leaves the hand and the trigger draws one card: the hand is as large as it was.
    expect(g.state.seats[0]?.hand.length).toBe(before);
  });
});

describe('Katara, Bending Prodigy', () => {
  const board = (tapped: boolean) =>
    scenario({ seats: 3 })
      .define(katara)
      .seat(0)
      .library(...FILLER)
      .battlefield(KATARA, { tapped })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('at the beginning of your end step she gets a +1/+1 counter if she is tapped', () => {
    const g = board(true);
    g.advanceTo('end');
    g.passAll();
    g.expect.counters(KATARA, { '+1/+1': 1 });
  });

  test('untapped she gets nothing (CR 603.4)', () => {
    const g = board(false);
    g.advanceTo('end');
    g.passAll();
    g.expect.counters(KATARA, {});
  });

  test('Waterbend {6}: six creatures and artifacts pay the whole cost, the sick ones too', () => {
    const g = scenario({ seats: 3 })
      .define(katara)
      .define(TRINKET)
      .seat(0)
      .library(...FILLER)
      .battlefield(KATARA)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b', fresh: true })
      .battlefield(TRINKET.name, { label: 'c' })
      .battlefield(TRINKET.name, { label: 'd' })
      .battlefield(BEARS, { label: 'e' })
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'theirs' })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    const offered = getLegalActions(g.state, 0).some(
      (a) => a.kind === 'activate' && a.object === g.id(KATARA),
    );
    expect(offered).toBe(true);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).activate(KATARA);
    const d = g.state.pending;
    expect(d?.kind === 'choosePermanent' && d.purpose).toBe('waterbendCost');
    expect(d?.kind === 'choosePermanent' ? d.max : 0).toBe(6);
    // Katara herself is an untapped creature: she may be tapped for her own cost.
    g.act(0).choosePermanents('a', 'b', 'c', 'd', 'e', KATARA);
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(hand + 1);
    g.expect.tapped(KATARA, true);
    g.expect.tapped('theirs', false);
    g.expect.invariants();
  });

  test('with five permanents and no mana the ability is not offered', () => {
    const g = scenario({ seats: 3 })
      .define(katara)
      .seat(0)
      .library(...FILLER)
      .battlefield(KATARA)
      .battlefield(BEARS)
      .battlefield(BEARS)
      .battlefield(BEARS)
      .battlefield(BEARS)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    const offered = getLegalActions(g.state, 0).some(
      (a) => a.kind === 'activate' && a.object === g.id(KATARA),
    );
    expect(offered).toBe(false);
  });
});
