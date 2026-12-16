// Prototype Portal: the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction.
// Pins: CR 607.2a (Linked Abilities: the card exiled with the permanent), CR 107.3a and 602.2b (the {X} of an activation cost, here defined by the text), CR 202.3 and 202.3e (mana value,
// an {X} of a mana cost counts 0 in exile), CR 707.2 and 111.4 (a token that is a copy), CR 603.6a (enters-the-battlefield abilities of the copy), CR 400.7 (a card that left exile is
// not linked any more). The cards of the hand are SYNTHETIC artifacts, named so.
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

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

const portal = real('Prototype Portal');
const PORTAL = portal.name;

// SYNTHETIC artifacts for the hand: mana value 1, 2 with an {X}, 4 with four symbols, and an artifact creature with an enters ability.
const TRINKET = 'SYNTHETIC Trinket';
const trinket = parsed(TRINKET, 'Artifact', '', { manaCost: '{1}' });
const XGADGET = 'SYNTHETIC X Gadget';
const xGadget = parsed(XGADGET, 'Artifact', '', { manaCost: '{X}{R}' });
const MULTI = 'SYNTHETIC Multi Idol';
const multi = parsed(MULTI, 'Artifact', '', { manaCost: '{2}{U}{U}' });
const BEETLE = 'SYNTHETIC Chime Beetle';
const beetle = parsed(BEETLE, 'Artifact Creature — Insect', 'When ~ enters, you gain 3 life.', {
  manaCost: '{2}{W}',
  power: '2',
  toughness: '2',
});
const SHATTERER = 'SYNTHETIC Shatterer';
const shatterer = parsed(SHATTERER, 'Instant', 'Destroy target artifact.', { manaCost: '{R}' });
const FILLER = Array.from({ length: 14 }, () => 'Plains');

const defineAll = (seats = 2) =>
  scenario({ seats }).define(portal).define(trinket).define(xGadget).define(multi).define(beetle);

/** Seat 0 has Prototype Portal in hand with plenty of Islands; the hand also holds the cards named. */
function start(hand: readonly string[], islands = 9) {
  return defineAll()
    .seat(0)
    .hand(PORTAL, ...hand, 'Grizzly Bears')
    .battlefield('Island', { count: islands })
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

type Game = ReturnType<typeof start>;

/** Casts the Portal and accepts the imprint; the card is chosen when the hand holds more than one artifact card (with one, it is the only choice). */
function imprint(g: Game, card: string): void {
  g.act(0).cast(PORTAL, { pay: true });
  g.passAll();
  g.act(0).accept();
  if (g.state.pending?.kind === 'chooseCards') g.act(0).chooseCards(card);
}

const islandsUntapped = (g: Game) =>
  getView(g.state, 0).battlefield.filter((o) => o.name === 'Island' && !o.tapped).length;

describe('the real card is valid', () => {
  test('Prototype Portal', () => {
    expect(validateCard(portal)).toEqual([]);
  });
});

describe('lowering', () => {
  test('the abilities are the linked exile from the hand and an activation whose X is the exiled card', () => {
    const [enters, activated] = portal.faces[0]?.abilities ?? [];
    expect(enters).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'moveToZone',
        objects: {
          kind: 'choose',
          filter: { zone: 'hand', types: ['artifact'], controller: 'you' },
        },
        to: 'exile',
        linked: true,
      },
    });
    expect(activated).toMatchObject({
      kind: 'activated',
      effect: {
        kind: 'createToken',
        token: { kind: 'copyOf', object: { kind: 'linkedExile' } },
      },
      xFromLinkedExile: true,
    });
  });

  test('X is defined by the text only for an {X} of the mana cost', () => {
    const noX = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC No X Portal',
        typeLine: 'Artifact',
        manaCost: '{4}',
        oracleText:
          'Imprint — When this artifact enters, you may exile an artifact card from your hand.\n{2}, {T}: Create a token that’s a copy of the exiled card. X is the mana value of that card.',
      }),
    );
    expect(noX.support.status).toBe('unsupported');
  });

  test('a face that reads "the exiled card" with no ability that exiles one is unsupported', () => {
    const lone = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Lone Portal',
        typeLine: 'Artifact',
        manaCost: '{4}',
        oracleText:
          '{X}, {T}: Create a token that’s a copy of the exiled card. X is the mana value of that card.',
      }),
    );
    expect(lone.support.status).toBe('unsupported');
  });
});

describe('Prototype Portal: "When this artifact enters, you may exile an artifact card from your hand."', () => {
  test('the player chooses an artifact card of the hand and it is exiled (CR 607.2a)', () => {
    const g = start([TRINKET, BEETLE]);
    imprint(g, TRINKET);
    g.expect.zone(TRINKET, 'exile', { seat: 0 });
    g.expect.zone(BEETLE, 'hand', { seat: 0 });
  });

  test('only artifact cards are offered: the lone artifact card is exiled and the other card stays', () => {
    const g = start([TRINKET]);
    imprint(g, TRINKET);
    g.expect.zone(TRINKET, 'exile', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
  });

  test('declining exiles nothing, and the ability then cannot be activated', () => {
    const g = start([TRINKET]);
    g.act(0).cast(PORTAL, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.expect.zone(TRINKET, 'hand', { seat: 0 });
    expect(g.act(0).try.activate(PORTAL).ok).toBe(false);
  });

  test('a hand with no artifact card exiles nothing (the Portal still enters)', () => {
    const g = start([]);
    g.act(0).cast(PORTAL, { pay: true });
    g.passAll();
    g.expect.zone(PORTAL, 'battlefield', { seat: 0 });
    expect(g.act(0).try.activate(PORTAL).ok).toBe(false);
  });
});

describe('Prototype Portal: "{X}, {T}: Create a token that\'s a copy of the exiled card. X is the mana value of that card."', () => {
  test('X is the mana value of the exiled card, not a choice: {1} for a mana value 1 card, then a token copy (CR 107.3a, 707.2, 111.4)', () => {
    const g = start([TRINKET]);
    imprint(g, TRINKET);
    const before = islandsUntapped(g);
    g.act(0).activate(PORTAL, { pay: true });
    // No chooseX question: X is not announced.
    expect(g.state.pending?.kind).toBe('priority');
    expect(before - islandsUntapped(g)).toBe(1);
    g.passAll();
    expect(g.find({ name: TRINKET, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    // The card itself stays exiled.
    g.expect.zone(TRINKET, 'exile', { seat: 0 });
  });

  test('a multi-symbol mana cost counts every symbol: {2}{U}{U} costs {4}', () => {
    const g = start([MULTI]);
    imprint(g, MULTI);
    const before = islandsUntapped(g);
    g.act(0).activate(PORTAL, { pay: true });
    expect(before - islandsUntapped(g)).toBe(4);
    g.passAll();
    expect(g.find({ name: MULTI, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });

  test('an {X} in the mana cost of the exiled card counts as 0 (CR 202.3e): {X}{R} costs {1}', () => {
    const g = start([XGADGET]);
    imprint(g, XGADGET);
    const before = islandsUntapped(g);
    g.act(0).activate(PORTAL, { pay: true });
    expect(before - islandsUntapped(g)).toBe(1);
    g.passAll();
    expect(g.find({ name: XGADGET, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });

  test('the ability is not offered when the mana for that X cannot be paid', () => {
    const g = start([MULTI], 4);
    imprint(g, MULTI);
    expect(g.act(0).try.activate(PORTAL).ok).toBe(false);
  });

  test('the token has the enters ability of the copied card, which triggers (CR 603.6a)', () => {
    const g = start([BEETLE]);
    imprint(g, BEETLE);
    g.act(0).activate(PORTAL, { pay: true });
    g.passAll();
    g.expect.life(0, 43);
    expect(g.find({ name: BEETLE, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });

  test('the token is made even if the Portal left the battlefield before the ability resolved', () => {
    const g = defineAll()
      .define(shatterer)
      .seat(0)
      .hand(PORTAL, TRINKET)
      .battlefield('Island', { count: 9 })
      .library(...FILLER)
      .seat(1)
      .hand(SHATTERER)
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    imprint(g, TRINKET);
    g.act(0).activate(PORTAL, { pay: true });
    // In response to the ability, the Portal is destroyed.
    g.act(0).pass();
    g.act(1).cast(SHATTERER, { targets: [{ name: PORTAL }], pay: true });
    g.passAll();
    g.expect.zone(PORTAL, 'graveyard', { seat: 0 });
    expect(g.find({ name: TRINKET, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });

  test('a card that left exile is no longer linked: the ability cannot be activated', () => {
    const g = start([TRINKET]);
    imprint(g, TRINKET);
    g.act(0).activate(PORTAL, { pay: true });
    g.passAll();
    expect(g.act(0).try.activate(PORTAL).ok).toBe(false);
  });
});

describe('Prototype Portal at a table of three', () => {
  test('a Portal of the second seat reads its own exile and its controller pays', () => {
    const g = defineAll(3)
      .seat(0)
      .library(...FILLER)
      .seat(1)
      .hand(PORTAL, TRINKET)
      .battlefield('Island', { count: 6 })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(PORTAL, { pay: true });
    g.passAll();
    g.act(1).accept();
    g.expect.zone(TRINKET, 'exile', { seat: 1 });
    g.act(1).activate(PORTAL, { pay: true });
    g.passAll();
    expect(g.find({ name: TRINKET, zone: 'battlefield', seat: 1 })).toHaveLength(1);
    expect(g.find({ name: TRINKET, zone: 'battlefield', seat: 0 })).toHaveLength(0);
    expect(g.find({ name: TRINKET, zone: 'battlefield', seat: 2 })).toHaveLength(0);
  });
});
